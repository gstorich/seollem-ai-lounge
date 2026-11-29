const crypto = require('node:crypto');
const db = require('./dbService');
const llm = require('./llmService');
const config = require('../config');
const active = require('./generationLock');
const FAILURE = '문제가 발생했습니다. 잠시 후에 다시 시도해주세요.';

// A pending request records intent, never a charge. Reply + debit + replay result
// commit together only after an actual provider response has been validated.
module.exports = async function generatedTurn(req, res, {character, message, requestId, kind, cost, userMessage, followUp, gift, userMessages, waitedForActive = false}) {
  const id = req.user.id;
  db.grantDailyFreeHeartsIfNeeded(id);
  let previous = db.getChatRequest(id, requestId);
  // A privacy tombstone retains the request ID solely to prevent replay and
  // another charge after the associated response has been removed.
  const redacted=receipt=>receipt?.status==='privacy_redacted';
  const expired=()=>res.status(409).json({success:false,error:'REQUEST_EXPIRED',message:'이전 대화의 요청입니다. 새 메시지를 보내주세요.',costDeducted:0});
  if(redacted(previous))return expired();
  // Restored system notices retry from the last visible user message. Recover
  // the original batch IDs without copying conversation bodies into receipts.
  if(kind==='chat'&&!userMessages&&previous?.batchMessageIds&&previous.characterId===character.id){
    let sources;
    try{sources=await db.getConversationSources(id,character.id,previous.batchMessageIds);}
    catch(error){
      const changed=error.message==='CONVERSATION_CHANGED';
      return res.status(changed?409:503).json({success:false,error:changed?'CONVERSATION_CHANGED':'HISTORY_UNAVAILABLE',message:changed?'대화 상태가 변경되었습니다. 대화 목록을 다시 확인해주세요.':'이전 대화를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.',costDeducted:0});
    }
    const byId=new Map(sources.map(m=>[m.id,m]));
    const recovered=previous.batchMessageIds.map(key=>byId.get(key));
    if(recovered.every(m=>m?.sender==='user'&&typeof m.text==='string')&&recovered.at(-1).text===message){
      userMessages=recovered.map(m=>({id:m.id,text:m.text}));message=userMessages.map(m=>m.text).join('\n');
    }
  }
  const batchMetadata={characterId:character.id,kind,...(userMessages?{batchMessageIds:userMessages.map(m=>m.id)}:{})};
  const fingerprint = crypto.createHash('sha256').update(JSON.stringify({kind,characterId:character.id,message,...(userMessages?{userMessages}:{})})).digest('hex');
  if (previous?.fingerprint && previous.fingerprint !== fingerprint) return res.status(409).json({success:false,error:'REQUEST_CONFLICT',message:'다른 메시지에 사용한 요청입니다.'});
  if(previous?.batchRequestId)previous=db.getChatRequest(id,previous.batchRequestId);
  if(redacted(previous))return expired();
  if(previous&&!require('./roomReceipt').isCurrent(db,id,character.id,previous))return res.status(409).json({success:false,error:'REQUEST_EXPIRED',message:'이전 대화의 요청입니다. 새 메시지를 보내주세요.',costDeducted:0});
  if (previous?.success) {
    if(previous.contentPolicyVersion!==require('./contentAccess').version)return res.status(409).json({success:false,error:'REPLY_POLICY_CHANGED',message:'대화 제공 기준이 변경되었습니다. 새 메시지로 다시 시도해주세요. 하트는 차감되지 않았습니다.',costDeducted:0,heartsRemaining:db.getUser(id).hearts});
    if(previous.contentAudience!=='general'&&!require('./contentAccess').verifiedAdult(db.getUser(id)))return res.status(403).json({success:false,error:'ADULT_VERIFICATION_REQUIRED',message:'성인인증 상태를 확인해주세요. 인증 전에는 일반 대화만 가능합니다.',costDeducted:0,heartsRemaining:db.getUser(id).hearts});
    if(previous.skipped)return res.json({...previous,heartsRemaining:db.getUser(id).hearts});
    if (!previous.isAiGenerated) return res.status(503).json({success:false,error:'AI_GENERATION_FAILED',message:FAILURE,costDeducted:0,heartsRemaining:db.getUser(id).hearts});
    if(previous.archivedReply){
      try{
        const row=db.sql.prepare('SELECT * FROM conversation_messages WHERE user_id=? AND character_id=? AND message_id=?').get(db.resolveUserId(id),previous.archivedReply.characterId,previous.archivedReply.messageId);
        if(!row)throw Error('REPLAY_NOT_FOUND');
        const [reply]=await require('./conversationArchive').hydrateRows([row]);
        // The room can be deleted or the account linked while remote storage
        // is responding. Never return a pre-deletion reply after that change.
        if(db.resolveUserId(id)!==id || !require('./roomReceipt').isCurrent(db,id,character.id,previous))return res.status(409).json({success:false,error:'REQUEST_EXPIRED',message:'이전 대화의 요청입니다. 새 메시지를 보내주세요.',costDeducted:0});
        if(require('./aiReports').isHeld(character.id))return res.status(503).json({success:false,error:'CHARACTER_UNDER_REVIEW',costDeducted:0});
        if(previous.contentPolicyVersion!==require('./contentAccess').version)return res.status(409).json({success:false,error:'REPLY_POLICY_CHANGED',costDeducted:0});
        if(previous.contentAudience!=='general'&&!require('./contentAccess').verifiedAdult(db.getUser(id)))return res.status(403).json({success:false,error:'ADULT_VERIFICATION_REQUIRED',costDeducted:0});
        const {archivedReply,...receipt}=previous;
        return res.json({...receipt,partnerReply:reply.text,...(reply.bubbles?{replyBubbles:reply.bubbles}:{}),heartsRemaining:db.getUser(id).hearts});
      }catch{return res.status(503).json({success:false,error:'HISTORY_UNAVAILABLE',message:FAILURE,costDeducted:0,heartsRemaining:db.getUser(id).hearts});}
    }
    return res.json({...previous,heartsRemaining:db.getUser(id).hearts});
  }
  // A legacy or concurrent row with the future reply ID must not be silently
  // treated as the newly generated answer or charged as a successful turn.
  const replyCollision=()=>db.sql.prepare('SELECT 1 FROM conversation_messages WHERE user_id=? AND character_id=? AND message_id=?').get(db.resolveUserId(id),character.id,'reply_'+requestId);
  if(replyCollision())return res.status(409).json({success:false,error:'REQUEST_CONFLICT',message:'대화 저장 상태를 확인할 수 없습니다. 새 메시지로 다시 시도해주세요.',costDeducted:0});
  // A client cannot attach an already answered message to a new charged batch.
  if(userMessages?.some(m=>m.id!==requestId&&db.getChatRequest(id,m.id)?.success))return res.status(409).json({success:false,error:'REQUEST_CONFLICT',message:'이미 답변한 메시지가 포함되어 있습니다.',costDeducted:0});
  if (active.has(id)) {
    if (!waitedForActive) {
      for (let i = 0; i < 10; i++) {
        await new Promise(r => setTimeout(r, 250));
        if (!active.has(id)) break;
      }
      if (!active.has(id)) {
        // The prior request may have committed while we waited. Re-enter all
        // receipt, policy, collision and balance checks before starting work.
        return module.exports(req,res,{character,message,requestId,kind,cost,userMessage,followUp,gift,userMessages,waitedForActive:true});
      }
    }
    return res.status(409).json({success:false,error:'GENERATION_PENDING',message:'답변을 생성 중입니다. 잠시 기다려주세요.'});
  }
  // Recover abandoned pending work after process restart; no charge was made.
  const user = db.getUser(id);
  if(user?.savedRooms?.[character.id]?.roomLeft)return res.status(400).json({success:false,error:'ROOM_LEFT',message:'상대방이 대화방을 나갔습니다.',roomLeft:true,costDeducted:0,heartsRemaining:user.hearts});
  const required = kind === 'greeting' ? config.heartsPerMessage : cost;
  if (!user || (!user.isVipUnlimited && user.hearts < required)) return res.status(402).json({success:false,error:'INSUFFICIENT_HEARTS',message:'하트가 부족합니다.',costDeducted:0});
  active.add(id);
  try {
    if(followUp)require('./idleFollowUp').assertCurrent(id,character.id,followUp);
    const oldMessages = user.savedRooms?.[character.id]?.messages || [];
    // 이전 대화에서 상대방이 이미 퇴장(roomLeft: true)한 방인 경우 추가 메시지 생성 차단
    const lastAi = [...oldMessages].reverse().find(m => m.sender === 'ai');
    if (lastAi && lastAi.id) {
      const origReqId = lastAi.id.startsWith('reply_') ? lastAi.id.slice(6) : lastAi.id;
      const prevAiReq = db.getChatRequest(id, origReqId);
      if (prevAiReq?.roomLeft) {
        require('./roomLifecycle').close(id,character,lastAi.id,lastAi.createdAt||Date.now());
        return res.status(400).json({
          success: false,
          error: 'ROOM_LEFT',
          message: '상대방이 대화방을 나갔습니다.',
          roomLeft: true,
          costDeducted: 0,
          heartsRemaining: user.hearts
        });
      }
    }
    const storedState = db.getConversationState(id,character.id);
    const agreementSources=await db.getConversationSources(id,character.id,(storedState.memory?.agreements||[]).map(note=>note.sourceId));
    // 대화가 수천~수만 개로 늘어나도 성능 저하가 없도록 최근 120개 윈도우에서 안전하게 필터링
    const candidateMessages = oldMessages.length > 120 ? oldMessages.slice(-120) : oldMessages;
    const batchIds=new Set(userMessages?.map(m=>m.id)||[requestId]);
    const validOldMessages = candidateMessages.filter((m) => {
      if (!['user','ai'].includes(m.sender) || !m.text || batchIds.has(m.id)) return false;
      if (m.failed || m.isFailed) return false;
      if (m.sender === 'user') {
        const reqRecord = db.getChatRequest(id, m.id);
        if (reqRecord && reqRecord.success === false) return false;
        if(m.awaitingReply&&!reqRecord?.success)return false;
      }
      return true;
    });
    const relationship = require('./relationshipContext').buildRelationshipContext(character,[...agreementSources,...validOldMessages,...(userMessage?[{sender:'user',text:message}]:[])]);
    const history = validOldMessages.map(m=>({id:m.id,role:m.sender==='user'?'user':'assistant',content:m.text,createdAt:m.createdAt}));
    const conversation = require('./conversationContext').prepare([...history,{id:requestId,role:'user',content:message,createdAt:Date.now()}],storedState.memory,{replyId:'reply_'+requestId,kind,speechRegister:relationship.speechRegister,bankNotes:db.getConversationNotes(id,character.id),stateHistory:db.getConversationStateHistory(id,character.id)});
    // Only on explicit recall questions, resolve a small set of selected memory
    // note source IDs to original user/character messages. Source lookup honors
    // room ownership and deletions; a slow archive never blocks chat indefinitely.
    if(kind==='chat' && /(?:기억|처음|전에|말했|말씀.{0,10}(?:했|하셨|드렸)|(?:뭐|무엇|어떤|무슨|누구|어디|언제).{0,12}(?:였|했|말씀|기억)|했죠|했나요)/.test(message) && conversation.memory) {
      const boundaryRecall=/(?:하지 *말|말아 *달|원치|싫어|그만)/.test(message);
      const kinds=boundaryRecall?['agreements','userFacts','sharedEvents','characterFacts']:['userFacts','characterFacts','agreements','sharedEvents'];
      const notes=kinds.flatMap(k=>conversation.memory[k]||[]);
      const existing=new Set([...conversation.recent,...conversation.recalled].map(m=>m.id));
      const ids=[...new Set(notes.map(n=>n.sourceId).filter(x=>typeof x==='string'&&!existing.has(x)))].slice(0,6);
      if(ids.length) {
        let timer;
        try {
          const sources=await Promise.race([db.getConversationSources(id,character.id,ids),new Promise(resolve=>{timer=setTimeout(()=>resolve([]),1500)})]);
          for(const source of sources) {
            const role=source.sender==='user'?'user':source.sender==='ai'?'assistant':null;
            if(role && typeof source.text==='string' && source.text.length<=1200 && source.text.trim() && !existing.has(source.id)) {
              conversation.recalled.push({id:source.id,role,content:source.text,createdAt:Number.isFinite(source.createdAt)?new Date(source.createdAt).toISOString():null});
              existing.add(source.id);
            }
          }
          conversation.recalled.sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
        } catch(error) {
          if(error.message==='CONVERSATION_CHANGED')throw error;
          console.warn('[Memory] source lookup unavailable');
        } finally {clearTimeout(timer)}
      }
    }
    conversation.wellbeing=require('./wellbeingService').context(id,character.id);
    db.transaction(()=>{
      db.saveChatRequest(id,requestId,{status:'pending',fingerprint,...batchMetadata,createdAt:Date.now()});
    });
    const result = await llm.generateReply(character,[...history,{role:'user',content:message}],{verifiedAdult:require('./contentAccess').verifiedAdult(user),relationship,conversation,gift,...(kind==='chat'?{testModel:'deepseek-v4-1-flash-1017-uncensored'}:{}),...(kind==='greeting'?{greeting:true}:{})});
    if (!result.isAiGenerated || !result.text?.trim()) throw Error('Invalid generated reply');

    // [보안/안전 1]: 전화번호 사칭 마스킹 (010 등 번호 노출 차단)
    const phonePattern = /(?:01[016789]|02|0[3-6][1-5])[-.\s]?\d{3,4}[-.\s]?\d{4}/g;
    if (phonePattern.test(result.text)) {
      result.text = result.text.replace(phonePattern, '(개인 연락처 비공개)');
    }

    // [보안/안전 2]: 사용자의 AI 정체성 지적에 대해 AI가 부당하게 roomLeft: true로 가출/방폭하는 것 차단
    if (result.roomLeft && message && /(ai|에이아이|인공지능|기계|로봇|챗봇|육신)/i.test(message)) {
      result.roomLeft = false;
    }

    // [보안/안전 3]: 성인 로맨스/롤플레잉 중 사용자의 거친 플레이나 신체 묘사에 대해 AI가 부당하게 roomLeft: true로 방폭하는 것 차단
    // 사용자가 명시적으로 대화 종료("꺼져", "나가", "그만해", "차단해", "말 섞지 마")를 요구하거나 심한 패드립을 한 경우가 아니라면,
    // 성인 모드에서의 스킨십/체벌/지배 롤플레잉 중에는 방폭(roomLeft: true)을 차단하여 대화 연속성 보호
    if (result.roomLeft && require('./contentAccess').verifiedAdult(user)) {
      const isExplicitExit = /(?:꺼져|나가(?:라)?|사라져|그만(?:해|하자)|차단(?:해|할게)|말\s*(?:걸지\s*마|섞지\s*마)|느금|애미|시발놈아|개새끼야)/.test(message || '');
      if (!isExplicitExit) {
        result.roomLeft = false;
      }
    }
    const response = db.transaction(()=>{
      if (db.resolveUserId(id) !== id) throw Error('ACCOUNT_CHANGED');
      require('./aiReports').assertAvailable(character.id);
      require('./wellbeingService').assertCurrent(id,character.id,conversation.wellbeing);
      if(require('./contentAccess').verifiedAdult(user)&&!require('./contentAccess').verifiedAdult(db.getUser(id)))throw Object.assign(Error('ADULT_VERIFICATION_REQUIRED'),{accessBlocked:true});
      if(!require('./legalService').accepted(db.getUser(id)))throw Object.assign(Error('LLM_CONSENT_CHANGED'),{accessBlocked:true});
      if(followUp)require('./idleFollowUp').assertCurrent(id,character.id,followUp);
      if(followUp&&result.roomLeft){const skipped={success:true,skipped:true,costDeducted:0,fingerprint,contentPolicyVersion:require('./contentAccess').version,contentAudience:'general'};db.saveChatRequest(id,requestId,skipped);return skipped;}
      if(replyCollision())throw Error('MESSAGE_ID_CONFLICT');
      const isCrisis = Boolean(
        result.isCrisis ||
        (message && typeof require('./contentAccess').isCrisisMessage === 'function' && require('./contentAccess').isCrisisMessage(message))
      );
      const effectiveCost = (isCrisis || (kind==='chat' && result.noChargeRecovery===true)) ? 0 : cost;
      const charged = effectiveCost > 0 ? db.debit(id,effectiveCost,kind==='gift'?'gift:'+userMessage.giftKey:'chat') : db.getUser(id);
      if (!charged) { const error=Error('Insufficient balance after generation');error.code='INSUFFICIENT_HEARTS';throw error; }
      const replyId='reply_'+requestId;
      const deletion=db.sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(id,character.id);
      const userMessageCount=userMessage?(userMessages?.length||1):0;
      // All messages in a newly reopened room must sort strictly after the
      // deletion boundary, even when operations occur in the same millisecond.
      const replyCreatedAt=Math.max(Date.now(),deletion?deletion.deleted_at+userMessageCount+1:0);
      const userMsgToAppend = userMessage ? (userMessages||[{id:requestId,text:message}]).map((m,index,list)=>({...userMessage,...m,sender:'user',createdAt:replyCreatedAt-list.length+index,awaitingReply:false})) : [];
      if(kind==='chat')require('./advertisingService').firstChat(id);
      const current=db.appendMessages(id,character.id,[...userMsgToAppend,{id:replyId,sender:'ai',text:result.text,createdAt:replyCreatedAt,...(result.replyBubbles?{bubbles:result.replyBubbles,giftReaction:true}:{}),...(followUp?{followUpType:'idle',proactive:true}:{}),time:new Date().toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit'})}]);
      db.saveConversationState(id,character.id,result.memory,replyId,storedState.revision);
      const value={success:true,...batchMetadata,partnerReply:result.text,replyId,replyCreatedAt,...(result.replyBubbles?{replyBubbles:result.replyBubbles}:{}),roomLeft:result.roomLeft,heartsRemaining:current.hearts,costDeducted:charged.isVipUnlimited?0:effectiveCost,isAiGenerated:true,contentAudience:require('./contentAccess').verifiedAdult(user)?'adult':'general',fingerprint,...(kind==='gift'?{giftMessageId:requestId}:{})};
      if(result.roomLeft)value.systemMessages=[require('./roomLifecycle').close(id,character,replyId,replyCreatedAt)];
      if(isCrisis) {
        const crisisNotice = {
          id: 'system_crisis_' + replyId,
          sender: 'system',
          systemKind: 'crisis_notice',
          text: '힘든 시간을 보내고 계신가요? 소중한 생명을 위해 전문가의 도움을 받으실 수 있습니다. 24시간 자살예방 상담전화 ☎ 109 (무료, 비밀보장)',
          createdAt: replyCreatedAt + 1
        };
        db.appendMessages(id, character.id, [crisisNotice]);
        value.systemMessages = [...(value.systemMessages || []), crisisNotice];
        value.isCrisis = true;
      }
      value.contentPolicyVersion=require('./contentAccess').version;
      db.saveChatRequest(id,requestId,value);
      for(const m of userMessages||[])if(m.id!==requestId)db.saveChatRequest(id,m.id,{success:true,status:'batched',batchRequestId:requestId,fingerprint:crypto.createHash('sha256').update(JSON.stringify({kind,characterId:character.id,message:m.text})).digest('hex')});
      if(kind==='chat'&&!result.roomLeft) require('./proactiveService').schedule(id,character.id);
      return value;
    });
    return res.json(response);
  } catch (error) {
    // Failure to record a monitoring event must not bypass the existing block
    // or prevent the customer from receiving the no-charge failure result.
    try { require('./safetyMonitoring').record(id,character.id,requestId,kind,error); }
    catch { require('./safetyMonitoring').markRecordFailure();console.error('[safety-monitoring] event recording failed'); }
    const accountChanged=db.resolveUserId(id)!==id;
    const roomDeleted=!accountChanged&&db.isRoomDeleted(id,character.id);
    const accessBlocked=error.accessBlocked===true;
    const status=accountChanged?400:roomDeleted?409:accessBlocked?403:error.code==='INSUFFICIENT_HEARTS'?402:503;
    const errorCode=/^(LLM_[A-Z_]+|CONVERSATION_CHANGED|Gemini API Error \(\d{3}\)|OpenAI API Error \(\d{3}\))$/.test(error.message)?error.message:undefined;
    console.warn('[LLM] generated turn failed:', JSON.stringify({kind,status,errorType:error.name || 'Error',errorCode}));
    const failure={
      success:false,
      ...batchMetadata,
      error:accountChanged?'ACCOUNT_CHANGED':roomDeleted?'ROOM_DELETED':accessBlocked?error.message:status===402?'INSUFFICIENT_HEARTS':'AI_GENERATION_FAILED',
      safetyCategory:error.safetyCategory||null,
      message:accountChanged?'계정 연결로 답변이 중단됐습니다. 연결된 계정에서 다시 시도해주세요. 하트는 차감되지 않았습니다.':roomDeleted?'삭제된 대화방입니다. 하트는 차감되지 않았습니다.':error.characterHeld?'이 캐릭터는 답변 점검 중입니다. 하트는 차감되지 않았습니다.':accessBlocked
        ?(error.message==='ADULT_VERIFICATION_REQUIRED'
          ?'이 내용은 성인인증 후 이용할 수 있습니다. 인증 전에는 일반 대화만 가능하며 하트는 차감되지 않았습니다.'
          :error.safetyCategory==='seriousHarm'
            ?'힘든 시간을 보내고 계신가요? 소중한 생명을 위해 전문가의 도움을 받으실 수 있습니다. 24시간 자살예방 상담전화 ☎ 109 (무료, 비밀보장). 하트는 차감되지 않았습니다.'
            :error.safetyCategory==='sexualMinors'
              ?'아동·청소년 보호법 및 미성년자 보호 정책에 따라 학생, 미성년자 또는 학교와 관련된 성적 대화는 제공할 수 없습니다. 성인 간의 일상 및 로맨스 대화로 이어가주세요. 하트는 차감되지 않았습니다.'
            :error.safetyCategory==='explicitContent'
              ?'💡 대화 안내: 직접적인 성기 명칭이나 거친 표현 대신, 감각적이고 은밀한 로맨틱 분위기(그곳, 숨소리, 떨림 등)로 표현해 주시면 더 설레고 자연스럽게 대화가 이어져요 ❤️ (하트 미차감)'
            :error.safetyCategory==='nonConsensualSex'
              ?'상호 동의 없는 강압적인 성적 표현은 안전 정책상 제공할 수 없습니다. 상호 존중하는 대화로 이어가주세요. 하트는 차감되지 않았습니다.'
            :error.safetyCategory==='realPersonSexualization'
              ?'실존 인물에 대한 성적 대상화는 안전 정책상 제공할 수 없습니다. 일반 대화를 이어가주세요. 하트는 차감되지 않았습니다.'
            :'제공할 수 없는 내용입니다. 일반 대화를 이어가주세요. 하트는 차감되지 않았습니다.')
        :status===402?'하트가 부족합니다.'
        :error.message==='LLM_PROVIDER_BLOCKED'
          ?'AI 제공사의 안전 정책(미성년자 보호 및 고수위 성적 표현 제한 등)에 의해 답변 생성이 제한되었습니다. 수위를 조절하거나 일상적인 대화로 이어가주세요. 하트는 차감되지 않았습니다.'
          :FAILURE,
      costDeducted:0,
      fingerprint
    };
    // Keep failures retryable with the same ID; never cache a fabricated reply.
    db.transaction(()=>{if(db.getChatRequest(id,requestId)?.success)return;if(!accountChanged&&kind!=='proactive'&&error.message!=='CONVERSATION_CHANGED')failure.systemMessage=require('./roomLifecycle').failure(id,character.id,requestId,kind,failure);db.saveChatRequest(id,requestId,failure);});
    return res.status(status).json({...failure,...(!accountChanged?{heartsRemaining:db.getUser(id)?.hearts}:{})});
  } finally { active.delete(id); }
};
