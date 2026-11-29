const db=require('./dbService');
// The latest committed match is authoritative even if a stale browser writes prevCharId.
function valid(user,id){
 if(!id||!(user.metCharIds||[]).includes(id)||user.savedRooms?.[id]||db.isRoomDeleted(user.id,id)||db.sql.prepare('SELECT 1 FROM conversation_messages WHERE user_id=? AND character_id=? LIMIT 1').get(user.id,id))return false;
 const chars=require('./characterService'),photos=require('../../matchPhotos');
 return Boolean(chars.isPublished(id)&&!photos.conflicts(chars.getCharacterById(id),photos.roomPhotoOwners(user.savedRooms,key=>chars.getCharacterById(key))));
}
function candidate(user){
 if(!user)return null;
 const pending=db.sql.prepare('SELECT character_id FROM pending_matches WHERE user_id=?').get(user.id);
 const id=pending?pending.character_id:user.prevCharId;
 return valid(user,id)?id:null;
}
function transfer(from,user){
 const rows=db.sql.prepare('SELECT character_id,created_at FROM pending_matches WHERE user_id IN (?,?) ORDER BY created_at DESC').all(from,user.id);
 if(!rows.length)return;
 const chosen=rows.find(row=>valid(user,row.character_id))||rows[0];
 db.sql.prepare('DELETE FROM pending_matches WHERE user_id IN (?,?)').run(from,user.id);
 db.sql.prepare('INSERT INTO pending_matches VALUES(?,?,?)').run(user.id,chosen.character_id,chosen.created_at);
}
function canRecover(user,characterId){return Boolean(characterId&&candidate(user)===characterId);}
function remember(userId,characterId){db.sql.prepare('INSERT INTO pending_matches VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET character_id=excluded.character_id,created_at=excluded.created_at').run(userId,characterId,Date.now());}
module.exports={candidate,canRecover,remember,transfer};
