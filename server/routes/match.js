const express = require('express');
const router = express.Router();
const characterService = require('../services/characterService');
const dbService = require('../services/dbService');
const { requireAuth } = require('../middleware/auth');
const { eligibility } = require('../services/matchAccess');
const matchPhotos = require('../../matchPhotos');
const crypto=require('node:crypto');
const { gzipSync } = require('node:zlib');
dbService.sql.exec('CREATE TABLE IF NOT EXISTS match_request_receipts(user_id TEXT NOT NULL,request_id TEXT NOT NULL,body_hash TEXT NOT NULL,result TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(user_id,request_id)); CREATE INDEX IF NOT EXISTS match_receipts_created ON match_request_receipts(created_at)');
const RECEIPT_TTL=24*60*60*1000;
const photoOwnersFor = user => matchPhotos.roomPhotoOwners(user.savedRooms,id=>characterService.getCharacterById(id));
const photoConflict = res => res.status(409).json({success:false,error:'MATCH_PHOTO_IN_USE',message:'대화 목록에 같은 프로필 사진의 상대가 있어요. 다른 상대를 소개받아 주세요.'});

let catalogResponse;
// Public profiles only. Always revalidate so pauses and safety holds take effect.
router.get('/characters', (req, res) => {
  const version = characterService.catalogVersion();
  if (req.query.version === version) return res.json({ success: true, version, unchanged: true });
  if (catalogResponse?.version !== version) {
    const json = JSON.stringify({ success: true, version, characters: characterService.getAllCharacters() });
    catalogResponse = { version, json, gzip: gzipSync(json) };
  }
  res.vary('Accept-Encoding');
  res.set('Cache-Control', 'public, no-cache');
  res.set('ETag', `W/"azit-catalog-${version}"`);
  res.type('application/json');
  if (req.acceptsEncodings('gzip', 'identity') === 'gzip') {
    res.set('Content-Encoding', 'gzip');
    return res.send(catalogResponse.gzip);
  }
  return res.send(catalogResponse.json);
});

router.get('/eligibility', requireAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, ...eligibility(req.user) });
});

// POST /api/match/request
router.post('/request', requireAuth, require('../services/legalService').requireAcceptance, (req, res) => {
  const user = req.user;
  const requestId=req.body.requestId;
  if(requestId!==undefined&&(typeof requestId!=='string'||!/^m_[0-9a-f-]{36}$/i.test(requestId)))return res.status(400).json({success:false,error:'INVALID_MATCH_REQUEST'});
  const bodyHash=requestId?crypto.createHash('sha256').update(JSON.stringify(req.body)).digest('hex'):null;
  if(requestId){
    const receipt=dbService.sql.prepare('SELECT body_hash,result FROM match_request_receipts WHERE user_id=? AND request_id=? AND created_at>?').get(user.id,requestId,Date.now()-RECEIPT_TTL);
    if(receipt){if(receipt.body_hash!==bodyHash)return res.status(409).json({success:false,error:'MATCH_REQUEST_CONFLICT',message:'요청 정보가 달라 다시 선택해주세요.'});return res.json(JSON.parse(receipt.result));}
  }
  const access = eligibility(user);
  if (!access.canMatch) return res.status(402).json({
    success: false, error: 'INSUFFICIENT_HEARTS', ...access,
    message: user.phone
      ? '대화를 시작할 하트가 부족합니다. 하트 충전 후 새로운 상대를 만나보세요.'
      : '휴대폰 번호를 연동하면 첫 인증 시 100하트를 받을 수 있습니다. 번호 연동 전에는 결제할 수 없습니다.'
  });
  const { filters, characterId } = req.body;
  if (characterId !== undefined && (typeof characterId !== 'string' || !characterService.isPublished(characterId))) {
    return res.status(400).json({ success: false, error: '대화 상대를 찾을 수 없습니다.' });
  }
  const selectionFilters=filters||user.matchFilter||{};
  const metIds=new Set([...(user.metCharIds||[]),...Object.keys(user.savedRooms||{})]);
  const allowRepeat=req.body.allowRepeat===true;
  const photoOwners=photoOwnersFor(user);
  let matchedChar=characterId?characterService.getCharacterById(characterId):characterService.findMatch(selectionFilters,[...metIds],photoOwners);
  if(matchedChar&&matchPhotos.conflicts(matchedChar,photoOwners))return photoConflict(res);
  // A response can be lost after selection but before the browser creates a room.
  // Permit an explicit retry only for that last selection, never a deleted or
  // previously active conversation.
  const recoverable=Boolean(characterId&&matchedChar&&require('../services/matchRecovery').canRecover(user,matchedChar.id));
  if(matchedChar&&metIds.has(matchedChar.id)&&!allowRepeat&&!recoverable)return res.status(409).json({success:false,error:'MATCH_ALREADY_MET',message:'이미 만난 상대입니다. 대화 목록에서 이어가세요.',metCharIds:[...metIds]});
  if(!matchedChar&&allowRepeat){
    const pool=characterService.getAllCharacters().filter(c=>characterService.matchesFilters(c,selectionFilters)&&metIds.has(c.id)&&!user.savedRooms?.[c.id]?.roomLeft&&c.id!==req.body.excludeCharacterId&&!matchPhotos.conflicts(c,photoOwners));
    const activity=require('../../roomList').activity;
    pool.sort((a,b)=>Number(Boolean(user.savedRooms?.[b.id]))-Number(Boolean(user.savedRooms?.[a.id]))||activity(user.savedRooms?.[a.id]||{})-activity(user.savedRooms?.[b.id]||{}));
    matchedChar=pool[0]||null;
  }
  if(!matchedChar){
    const eligible=characterService.getAllCharacters().filter(c=>characterService.matchesFilters(c,selectionFilters));
    return res.status(404).json({success:false,error:eligible.length?'MATCH_POOL_EXHAUSTED':'NO_MATCHING_CHARACTERS',message:eligible.length?'현재 조건에서 대화 목록의 사진과 겹치지 않는 새로운 상대가 없습니다. 조건을 바꾸거나 기존 대화를 이어가세요.':'조건에 맞는 공개 캐릭터가 없습니다. 매칭 조건을 바꿔주세요.'});
  }
  const repeated=metIds.has(matchedChar.id);
  if(repeated&&user.savedRooms?.[matchedChar.id]?.roomLeft)return res.status(400).json({success:false,error:'ROOM_LEFT',message:'종료된 대화는 다시 소개하지 않습니다. 다른 상대를 선택해주세요.'});

  const mode = matchedChar._matchMode || (characterId ? 'direct_choice' : 'random_repeat');
  metIds.add(matchedChar.id);
  const result={success:true,character:characterService.publicProfile(matchedChar),matchMode:mode,repeated,metCharIds:[...metIds],...access};
  // Commit the selected character and retry receipt together. A lost HTTP response
  // can then be replayed without consuming another character.
  dbService.transaction(()=>{
    if(dbService.recordMatchRecommendation)dbService.recordMatchRecommendation(user.id,matchedChar.id,mode,filters||user.matchFilter);
    dbService.reopenRoom(user.id,matchedChar.id);
    dbService.updateUser(user.id,{metCharIds:[...metIds],prevCharId:matchedChar.id});
    require('../services/matchRecovery').remember(user.id,matchedChar.id);
    if(requestId){
      dbService.sql.prepare('DELETE FROM match_request_receipts WHERE created_at<?').run(Date.now()-RECEIPT_TTL);
      dbService.sql.prepare('INSERT INTO match_request_receipts VALUES(?,?,?,?,?)').run(user.id,requestId,bodyHash,JSON.stringify(result),Date.now());
    }
  });
  return res.json(result);
});

// POST /api/match/recall-previous
router.post('/recall-previous', requireAuth, require('../services/legalService').requireAcceptance, (req, res) => {
  const user = req.user;
  const requestedId = typeof req.body.characterId === 'string' ? req.body.characterId : user.prevCharId;
  if (!requestedId || !(user.metCharIds || []).includes(requestedId)) {
    return res.status(400).json({ success: false, error: '이전에 만난 인연 정보가 없습니다.' });
  }

  if(require('../services/aiReports').isHeld(requestedId))return res.status(503).json({success:false,error:'CHARACTER_UNDER_REVIEW',message:'이 캐릭터는 답변 점검 중입니다. 하트는 차감되지 않았습니다.',costDeducted:0});
  const prevChar = characterService.getCharacterById(requestedId);
  if (!prevChar||!characterService.isPublished(requestedId)&&!user.savedRooms?.[requestedId]) {
    return res.status(404).json({ success: false, error: '상대방 정보를 찾을 수 없습니다.' });
  }

  if(matchPhotos.conflicts(prevChar,photoOwnersFor(user)))return photoConflict(res);

  // Cost: 20 hearts if not VIP
  const cost = 20;
  if (!user.isVipUnlimited && user.hearts < cost) {
    return res.status(402).json({
      success: false,
      error: 'INSUFFICIENT_HEARTS',
      message: `하트가 부족합니다. (필요: ${cost}개, 보유: ${user.hearts}개)`
    });
  }

  const debited = dbService.transaction(() => dbService.debit(user.id, cost, 'recall'));
  if (!debited) return res.status(402).json({ success: false, error: '하트가 부족합니다.' });
  const nextHearts = debited.hearts;
  dbService.reopenRoom(user.id,prevChar.id);

  return res.json({
    success: true,
    character: characterService.publicProfile(prevChar),
    heartsRemaining: nextHearts
  });
});

module.exports = router;
