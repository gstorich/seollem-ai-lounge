'use strict';
// Once a room has been deleted, a later explicit reopening must not make
// receipts from the earlier room visible or reusable.
function isCurrent(db,userId,characterId,receipt){
 const id=db.resolveUserId(userId);
 const marker=db.sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(id,characterId);
 if(!marker)return true;
 if(!receipt)return false;
 if(receipt.success&&!receipt.skipped){
  if(typeof receipt.replyId!=='string')return false;
  const row=db.sql.prepare('SELECT created_at FROM conversation_messages WHERE user_id=? AND character_id=? AND message_id=?').get(id,characterId,receipt.replyId);
  return Boolean(row&&Number.isSafeInteger(row.created_at)&&row.created_at>marker.deleted_at);
 }
 const created=receipt.createdAt??receipt.systemMessage?.createdAt;
 return Number.isSafeInteger(created)&&created>marker.deleted_at;
}
module.exports={isCurrent};
