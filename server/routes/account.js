const express = require('express');
const router = express.Router();
const db = require('../services/dbService');
const characters = require('../services/characterService');
const { requireAuth } = require('../middleware/auth');
router.use(requireAuth);
router.get('/export',require('express-rate-limit').rateLimit({windowMs:3600000,limit:5,keyGenerator:req=>req.user.id,standardHeaders:true,legacyHeaders:false,message:{error:'내려받기 요청이 많습니다. 한 시간 뒤 다시 시도해주세요.'}}),require('../services/accountExport').download);
const roomList=require('../../roomList');
function snapshot(user,compact=false,activeRoom='') {
  const dailyResult = db.grantDailyFreeHeartsIfNeeded(user.id);
  if (dailyResult.granted) {
    user = db.getUser(user.id) || user;
  }
  const candidate=require('../services/matchRecovery').candidate(user);
  return { success: true, user: { id: user.id, phone: user.phone, hearts: user.hearts,
    isVipUnlimited: user.isVipUnlimited, phoneBonusClaimed: user.phoneBonusClaimed, heartExpiry: db.getHeartSummary(user.id),
    dailyFreeAwarded: dailyResult.granted, dailyFreeAmount: dailyResult.amount || 0, dailyFreeDaysLeft: dailyResult.daysLeft ?? null,
    isAdult: require('../services/contentAccess').verifiedAdult(user), heartPrice: require('../config').heartPrice,
    firstPurchaseBonus: user.phone ? require('../services/paymentService').firstPurchaseBonus(user.id) : require('../config').firstPurchaseBonusPercent },
    savedRooms: Object.fromEntries(Object.entries(user.savedRooms||{}).map(([id,room])=>[id,compact&&id!==activeRoom?roomList.summary({...room,charId:id}):{...room,charId:id,messages:require('../services/messageDeliveryState').normalize(user.id,id,(room.messages||[]).slice(-40))}])), roomCharacters:Object.keys(user.savedRooms||{}).filter(id=>!compact||!characters.isPublished(id)).map(id=>characters.publicProfile(characters.getCharacterById(id))).filter(Boolean), metCharIds: user.metCharIds || [], matchFilter: user.matchFilter,
    deletedRoomIds:db.deletedRoomIds(user.id),roomLimit:roomList.MAX_ROOMS,
    unlockedMedia: user.unlockedMedia || {}, prevCharId: user.prevCharId || null, recoverableMatchId: candidate || null };
}
router.get('/hearts', (req,res) => {
  res.set('Cache-Control','no-store');
  db.grantDailyFreeHeartsIfNeeded(req.user.id);
  const user = db.getUser(req.user.id);
  res.json({success:true,hearts:user.hearts,summary:db.getHeartSummary(user.id),grants:db.getHeartGrants(user.id)});
});
router.get('/rooms/:id/messages',async(req,res)=>{res.set('Cache-Control','no-store');if(db.isRoomDeleted(req.user.id,req.params.id))return res.status(404).json({success:false,error:'ROOM_DELETED'});try{const result=await require('../services/conversationArchive').page(req.user.id,req.params.id,{before:req.query.before,limit:40});const {messages,...roomMetadata}=req.user.savedRooms?.[req.params.id]||{};res.json({success:true,...result,messages:require('../services/messageDeliveryState').normalize(req.user.id,req.params.id,result.messages),...(!req.query.before?{roomMetadata}:{})});}catch(e){res.status(e.status||503).json({success:false,error:e.status===400?'잘못된 조회 위치입니다.':'이전 대화를 불러오지 못했습니다. 다시 시도해주세요.'});}});
router.get('/sync',(req,res)=>{res.set('Cache-Control','no-store');const user=req.user,revision=db.sql.prepare('SELECT version FROM account_message_versions WHERE user_id=?').get(user.id)?.version||0,syncVersion=String(user.updatedAt)+':'+revision;if(req.query.after===syncVersion)return res.json({success:true,unchanged:true,syncVersion});res.json({...snapshot(user,req.query.compact==='1',req.query.room),syncVersion});});
router.get('/state', (req, res) => res.json(snapshot(req.user,req.query.compact==='1',req.query.room)));
const roomStrings = ['memorySummary', 'lastGreetingSlot'];
const roomNumbers = ['firstMetAt', 'photosSentCount', 'unreadCount', 'affection', 'turnCount', 'rudeStrikes', 'anger', 'updatedAt'];
const msgStrings = ['id', 'sender', 'text', 'time', 'systemKind', 'errorCode', 'requestId', 'requestKind', 'mediaType', 'mediaId', 'photoUrl', 'photoTitle', 'photoDesc', 'voiceText', 'durationText', 'giftEmoji', 'giftName', 'giftImage', 'giftBrand', 'messageCard'];
function sanitizeRooms(rooms, existingRooms = {}, ownerId = null) {
  if (!rooms || typeof rooms !== 'object' || Array.isArray(rooms) || Object.keys(rooms).length > 1250) throw new Error('Invalid rooms');
  const out = {};
  for (const [id, room] of Object.entries(rooms)) {
    if(room?.summaryOnly)continue;
    if (!characters.getCharacterById(id) || (!characters.isPublished(id) && !existingRooms[id]) || !room || !Array.isArray(room.messages) || room.messages.length > 2000) throw new Error('Invalid room');
    const deletion=ownerId?db.sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(db.resolveUserId(ownerId),id):null;
    const oldMessage=deletion?db.sql.prepare('SELECT created_at FROM conversation_messages WHERE user_id=? AND character_id=? AND message_id=?'):null;
    const existingAiIds = new Set((existingRooms[id]?.messages || []).filter(m => m.sender === 'ai').map(m => m.id));
    const clean = { charId: id, roomLeft:Boolean(existingRooms[id]?.roomLeft),partnerLeftAt:existingRooms[id]?.partnerLeftAt,partnerLeftReplyId:existingRooms[id]?.partnerLeftReplyId, messages: [], userFacts: Array.isArray(room.userFacts) ? room.userFacts.filter(f => typeof f === 'string').slice(-25).map(f => f.slice(0,500)) : [] };
    for (const key of roomStrings) if (typeof room[key] === 'string') clean[key] = room[key].slice(0,2000);
    for (const key of roomNumbers) if (Number.isFinite(room[key])) clean[key] = Math.max(0,room[key]);
    for (const key of ['warned', 'bookmarked']) clean[key] = Boolean(room[key]);
    for (const message of room.messages) {
      if (!message || typeof message.id !== 'string' || message.id.length > 140 || !['user','ai','system'].includes(message.sender)) throw new Error('Invalid message');
      // AI replies are created by the server's generation pipeline. Browser
      // animation fragments and forged new AI messages must never become history.
      // Existing canonical replies are accepted only for unread-state merging.
      if(message.sender==='ai' && !existingAiIds.has(message.id))continue;
      // Reserve server-owned reply and notice IDs against user-message collisions.
      if(message.sender==='user' && /^(?:reply_|system_)/.test(message.id))continue;
      if(message.sender==='system'){
        if(message.systemKind==='partner_left'){
          // Canonical server notices already survive merges; clients cannot forge a departure.
          continue;
        }
        if(!['generation_error','content_notice','delivery_pending'].includes(message.systemKind))throw Error('Invalid system notice');
      }
      const msg = {};
      for (const key of msgStrings) if (typeof message[key] === 'string') msg[key] = message[key].slice(0,key === 'text' ? 8000 : 2000);
      for (const key of ['photoUrl','giftImage']) if (msg[key] && !/^(avatars|gifts)\/[a-zA-Z0-9_.-]+$/.test(msg[key])) delete msg[key];
      // Legacy clients may encode a timestamp in the ID. Apply the same
      // future-time bound as explicit timestamps so old room data cannot
      // appear newer than a later room deletion.
      const inferredTime=Number((message.id.match(/^m_(\d{13})_/) || [])[1]);
      const requestedTime=Number.isFinite(message.createdAt)?message.createdAt:(inferredTime||Date.now());
      msg.createdAt=Math.min(Date.now(),Math.max(0,requestedTime));
      if(deletion){
        const existing=oldMessage.get(db.resolveUserId(ownerId),id,message.id);
        if((existing&&existing.created_at<=deletion.deleted_at)||msg.createdAt<=deletion.deleted_at)continue;
      }
      msg.awaitingReply = message.sender === 'user' && Boolean(message.awaitingReply);
      msg.isSecret = Boolean(message.isSecret);
      msg.unread = Boolean(message.unread);
      msg.cost = Number.isFinite(message.cost) ? Math.max(0,message.cost) : 0;
      clean.messages.push(msg);
    }
    out[id] = clean;
  }
  return out;
}
router.put('/state', (req, res) => {
  let rooms;
  try { rooms = sanitizeRooms(req.body.savedRooms || {}, db.getUser(req.user.id).savedRooms || {},req.user.id); }
  catch { return res.status(400).json({ success: false, error: '대화 저장 형식이 올바르지 않습니다.' }); }
  const user = db.transaction(() => {
    const user = db.getUser(req.user.id);
    const metCharIds = [...new Set([...(user.metCharIds || []), ...(Array.isArray(req.body.metCharIds) ? req.body.metCharIds : [])])].filter(id => characters.getCharacterById(id));
    const updates = { savedRooms: db.mergeRooms(user.savedRooms, rooms), metCharIds };
    const prevCharId = req.body.prevCharId;
    if (characters.getCharacterById(prevCharId)) updates.prevCharId = prevCharId;
    const filter = req.body.matchFilter;
    if (filter && typeof filter === 'object') updates.matchFilter = Object.fromEntries(['ages','traits','regions'].map(key => [key, Array.isArray(filter[key]) ? filter[key].filter(x => typeof x === 'string').slice(0,20) : []]));
    if (filter && ['female','male'].includes(filter.gender)) updates.matchFilter.gender = filter.gender;
    return db.updateUser(user.id, updates);
  });
  // Deliberately excludes client-supplied balances, phone, VIP, or bonuses.
  return res.json({ success: true, hearts: user.hearts, updatedAt: user.updatedAt,deletedRoomIds:db.deletedRoomIds(user.id),roomLimit:roomList.MAX_ROOMS });
});
router.delete('/rooms/:id', (req, res) => {
  if(!characters.getCharacterById(req.params.id))return res.status(404).json({success:false,error:'ROOM_NOT_FOUND'});
  db.deleteRoom(req.user.id,req.params.id);
  return res.json({ success: true });
});
module.exports = router;
