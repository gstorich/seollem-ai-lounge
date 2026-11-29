const express = require('express');
const crypto = require('node:crypto');
const router = express.Router();
const db = require('../services/dbService');
const characters = require('../services/characterService');
const config = require('../config');
const generatedTurn = require('../services/generatedTurn');
const {requireAuth} = require('../middleware/auth');
router.use(requireAuth,require('../services/legalService').requireAcceptance);
// Express 4 does not catch rejected promises from async handlers.
const asyncRoute=handler=>(req,res,next)=>Promise.resolve().then(()=>handler(req,res,next)).catch(next);
function characterAndId(req,res) {
  const {characterId}=req.body;
  const requestId=req.body.messageId || crypto.randomUUID();
  if(typeof characterId!=='string'||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(requestId)||/^(?:reply_|system_)/.test(requestId)) {res.status(400).json({success:false,error:'요청 형식이 올바르지 않습니다.'});return null;}
  const character=characters.getCharacterById(characterId);
  if(!character){res.status(404).json({success:false,error:'대화 상대를 찾을 수 없습니다.'});return null;}
  if(db.isRoomDeleted(req.user.id,characterId)){res.status(409).json({success:false,error:'ROOM_DELETED',message:'삭제된 대화방입니다. 대화 목록에서 다시 확인해주세요.',costDeducted:0});return null;}
  if(require('../services/aiReports').isHeld(characterId)){res.status(503).json({success:false,error:'CHARACTER_UNDER_REVIEW',message:'이 캐릭터는 답변 점검 중입니다. 하트는 차감되지 않았습니다.',costDeducted:0});return null;}
  if(!characters.isPublished(characterId)&&!req.user.savedRooms?.[characterId]){res.status(404).json({success:false,error:'현재 공개되지 않은 캐릭터입니다.'});return null;}
  return {character,requestId};
}
// Read-only receipt recovery: never generate another response or debit hearts.
router.get('/requests/:id',asyncRoute(async(req,res)=>{
  res.set('Cache-Control','no-store');
  const db=require('../services/dbService'),id=req.user.id,requestId=req.params.id,characterId=req.query.characterId;
  if(!/^[a-zA-Z0-9_-]{1,100}$/.test(requestId)||typeof characterId!=='string')return res.status(400).json({success:false,error:'INVALID_REQUEST'});
  if(db.isRoomDeleted(id,characterId))return res.json({success:true,state:'unknown'});
  let receipt=db.getChatRequest(id,requestId);
  if(receipt?.batchRequestId)receipt=db.getChatRequest(id,receipt.batchRequestId);
  const unknown=()=>res.json({success:true,state:'unknown'});
  if(!receipt)return unknown();
  if(!require('../services/roomReceipt').isCurrent(db,id,characterId,receipt))return unknown();
  const row=receipt.replyId&&db.sql.prepare('SELECT * FROM conversation_messages WHERE user_id=? AND character_id=? AND message_id=?').get(db.resolveUserId(id),characterId,receipt.replyId);
  if(receipt.characterId!==characterId&&!row)return unknown();
  if(!receipt.success){
    if(receipt.status==='pending')return res.json({success:true,state:require('../services/generationLock').has(id)?'pending':'interrupted'});
    return res.json({success:true,state:'failed',failure:{error:receipt.error,message:receipt.message,systemMessage:receipt.systemMessage,safetyCategory:receipt.safetyCategory,costDeducted:0,heartsRemaining:db.getUser(id).hearts}});
  }
  if(!row||!receipt.isAiGenerated)return unknown();
  if(require('../services/aiReports').isHeld(characterId))return res.status(503).json({success:false,error:'CHARACTER_UNDER_REVIEW'});
  if(receipt.contentPolicyVersion!==require('../services/contentAccess').version)return res.status(409).json({success:false,error:'REPLY_POLICY_CHANGED'});
  if(receipt.contentAudience!=='general'&&!require('../services/contentAccess').verifiedAdult(db.getUser(id)))return res.status(403).json({success:false,error:'ADULT_VERIFICATION_REQUIRED'});
  try{
    const [message]=await require('../services/conversationArchive').hydrateRows([row]);
    // The remote read can overlap a room deletion, account merge or access
    // change; do not return the reply using the pre-read authorization state.
    if(db.resolveUserId(id)!==id||db.isRoomDeleted(id,characterId)||!require('../services/roomReceipt').isCurrent(db,id,characterId,receipt))return unknown();
    if(require('../services/aiReports').isHeld(characterId))return res.status(503).json({success:false,error:'CHARACTER_UNDER_REVIEW'});
    if(receipt.contentPolicyVersion!==require('../services/contentAccess').version)return res.status(409).json({success:false,error:'REPLY_POLICY_CHANGED'});
    if(receipt.contentAudience!=='general'&&!require('../services/contentAccess').verifiedAdult(db.getUser(id)))return res.status(403).json({success:false,error:'ADULT_VERIFICATION_REQUIRED'});
    const result={success:true,isAiGenerated:true,partnerReply:message.text,replyId:receipt.replyId,replyCreatedAt:message.createdAt,heartsRemaining:db.getUser(id).hearts,costDeducted:receipt.costDeducted,roomLeft:receipt.roomLeft,batchMessageIds:receipt.batchMessageIds,...(message.bubbles?{replyBubbles:message.bubbles}:{}),...(receipt.giftMessageId?{giftMessageId:receipt.giftMessageId}:{}),...(receipt.systemMessages?{systemMessages:receipt.systemMessages}:{})};
    return res.json({success:true,state:'completed',result});
  }catch{return res.status(503).json({success:false,error:'HISTORY_UNAVAILABLE'});}
}));
router.post('/send',asyncRoute(async(req,res)=>{
  const {message,chatHistory=[]}=req.body;
  if(typeof message!=='string'||!message.trim()||message.length>2000||!Array.isArray(chatHistory)||chatHistory.length>12||chatHistory.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>2000)) return res.status(400).json({success:false,error:'메시지 내용을 확인해주세요. (최대 2,000자)'});
  const value=characterAndId(req,res);if(!value)return;
  let userMessages;
  if(req.body.messages!==undefined){
    const batch=req.body.messages;
    if(!Array.isArray(batch)||!batch.length||batch.length>20||batch.some(m=>!m||typeof m.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(m.id)||/^(?:reply_|system_)/.test(m.id)||typeof m.text!=='string'||!m.text.trim())||new Set(batch.map(m=>m.id)).size!==batch.length||batch.at(-1).id!==value.requestId||batch.map(m=>m.text.trim()).join('\n')!==message.trim())return res.status(400).json({success:false,error:'메시지 묶음을 확인해주세요.'});
    userMessages=batch.map(m=>({id:m.id,text:m.text.trim()}));
  }
  return generatedTurn(req,res,{...value,message:message.trim(),kind:'chat',cost:config.heartsPerMessage,userMessage:{},userMessages});
}));
router.post('/general-continue',asyncRoute(async(req,res)=>{
  const {characterId,sourceRequestId,messageId}=req.body;
  if(typeof sourceRequestId!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(sourceRequestId)||typeof characterId!=='string')return res.status(400).json({success:false,error:'INVALID_REQUEST'});
  const expected='redirect_'+crypto.createHash('sha256').update(characterId+'|'+sourceRequestId).digest('hex');
  if(messageId!==expected)return res.status(400).json({success:false,error:'INVALID_REQUEST'});
  const value=characterAndId(req,res);if(!value)return;
  const receipt=db.getChatRequest(req.user.id,sourceRequestId);
  if(!receipt||receipt.success!==false||receipt.error!=='ADULT_VERIFICATION_REQUIRED'||receipt.characterId!==characterId||receipt.kind!=='chat'||!require('../services/roomReceipt').isCurrent(db,req.user.id,characterId,receipt))return res.status(409).json({success:false,error:'REQUEST_EXPIRED',costDeducted:0});
  if(require('../services/contentAccess').verifiedAdult(db.getUser(req.user.id)))return res.status(409).json({success:false,error:'IDENTITY_CHANGED',costDeducted:0});
  return generatedTurn(req,res,{...value,kind:'proactive',cost:0,message:'[서비스 내부 지시: 사용자의 발화가 아님] 이전의 차단된 메시지 내용은 모릅니다. 인증이나 제한을 언급하지 말고, 이전에 허용된 대화 맥락과 인물의 말투에 맞춰 성적이지 않은 일상 주제로 자연스럽게 한마디 이어가세요. 새로운 사실을 지어내지 마세요.'});
}));
router.post('/greeting',asyncRoute(async(req,res)=>{
  const value=characterAndId(req,res);if(!value)return;
  return generatedTurn(req,res,{...value,message:'새 대화가 연결되었습니다. 상대는 아직 아무 말도 하지 않은 낯선 사람입니다. 이 캐릭터의 고유 성향과 첫마디 연출에 따라 지금 보내고 싶은 짧은 첫 메시지를 쓰세요. 정중한 인사부터 할 필요는 없습니다. 반말 캐릭터는 처음부터 편하게 안녕, ㅎㅇ, 뭐해 등으로 짧게 말을 트세요. 사용자 신상·외모·이전 관계를 지어내지 마세요.',kind:'greeting',cost:0});
}));
router.post('/idle-followup',asyncRoute(async(req,res)=>{
  const value=characterAndId(req,res);if(!value)return;
  const idle=require('../services/idleFollowUp');
  const followUp=idle.state(req.user.id,value.character.id);
  if(!followUp.eligible||req.body.userMessageId!==followUp.userMessageId||req.body.lastReplyId!==followUp.lastReplyId)return res.json({success:true,skipped:true,costDeducted:0});
  return generatedTurn(req,res,{character:value.character,requestId:followUp.requestId,followUp,kind:'proactive',cost:0,message:'서버 요청: 사용자가 마지막 답변 뒤 아직 답장하지 않은 상황입니다. 실제 지난 대화와 캐릭터의 성격·말투를 참고해 자연스럽게 이어갈 짧은 연락 하나를 생성하세요. 답장을 재촉하거나 죄책감을 주지 말고 직전 표현·안부 질문을 반복하지 마세요. 연락을 원하지 않거나 대화가 끝났거나 적절히 이어갈 소재가 없으면 roomLeft:true로 표시하세요. 이 요청은 사용자의 새 발화가 아닙니다.'});
}));
router.post('/gift',asyncRoute(async(req,res)=>{
  const value=characterAndId(req,res);if(!value)return;
  const {giftKey,customMsg=''}=req.body;
  const gift=typeof giftKey==='string'&&Object.hasOwn(require('../services/gifts.json'),giftKey)?require('../services/gifts.json')[giftKey]:null;
  if(!gift||typeof customMsg!=='string'||customMsg.length>500)return res.status(400).json({success:false,error:'선물 정보를 확인해주세요.'});
  const message=gift.name+' 선물을 보냈습니다.'+(customMsg?' 메시지 카드: '+customMsg:'');
  return generatedTurn(req,res,{...value,message,kind:'gift',gift:{key:gift.key,name:gift.name,hasCustomMessage:Boolean(customMsg.trim())},cost:gift.cost,userMessage:{giftKey,mediaType:'gift',giftName:gift.name,giftImage:gift.image,messageCard:customMsg.trim()}});
}));
module.exports=router;
