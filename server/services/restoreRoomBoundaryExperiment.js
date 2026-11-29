'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
// Experimental offline-only building block. Not a privacy deletion tool:
// it never deletes remote objects, backups or account-level data. It has no
// CLI, route or scheduled job. Both inputs must be isolated SQLite copies.
function replayRoomBoundaries(current,restored){
 if(process.env.NODE_ENV!=='test')throw Error('ISOLATED_TEST_ENV_REQUIRED');
 if(!current||!restored||current===restored)throw Error('DISTINCT_SNAPSHOTS_REQUIRED');
 const file=db=>db.prepare('PRAGMA database_list').all().find(r=>r.name==='main')?.file;
 const a=file(current),b=file(restored);if(!a||!b||a===b)throw Error('DISTINCT_FILE_SNAPSHOTS_REQUIRED');
 const temp=fs.realpathSync(os.tmpdir())+path.sep;
 if(!fs.realpathSync(a).startsWith(temp)||!fs.realpathSync(b).startsWith(temp))throw Error('TEMP_SNAPSHOTS_REQUIRED');
 const as=fs.statSync(a),bs=fs.statSync(b);if(as.dev===bs.dev&&as.ino===bs.ino)throw Error('DISTINCT_FILE_SNAPSHOTS_REQUIRED');
 current.exec('BEGIN');let writing=false;
 try{
  restored.exec('BEGIN IMMEDIATE');writing=true;
  const same=(query)=>JSON.stringify(current.prepare(query).all())===JSON.stringify(restored.prepare(query).all());
  if(!same('SELECT old_id,new_id FROM aliases ORDER BY old_id'))throw Error('ALIAS_DIFFERENCES');
  if(!same('SELECT id FROM users ORDER BY id'))throw Error('ACCOUNT_DIFFERENCES');
  if(!same("SELECT id,user_id,category,status,updated_at FROM support_tickets WHERE category IN ('privacy_delete','privacy_stop') ORDER BY id"))throw Error('RIGHTS_REQUEST_DIFFERENCES');
  const live=current.prepare('SELECT user_id,character_id,deleted_at,reopened_at FROM room_deletions ORDER BY user_id,character_id').all();
  const previous=restored.prepare('SELECT user_id,character_id,deleted_at,reopened_at FROM room_deletions ORDER BY user_id,character_id').all();
  const key=r=>JSON.stringify([r.user_id,r.character_id]),latest=new Map(live.map(r=>[key(r),r])),old=new Map(previous.map(r=>[key(r),r]));
  for(const r of previous){const n=latest.get(key(r));if(!n||r.deleted_at>n.deleted_at||(r.deleted_at===n.deleted_at&&r.reopened_at>n.reopened_at))throw Error('INCOMPATIBLE_ROOM_BOUNDARIES');}
  const updates=live.filter(r=>{const p=old.get(key(r));return !p||p.deleted_at!==r.deleted_at||p.reopened_at!==r.reopened_at;});
  for(const r of updates){
   if(!Number.isSafeInteger(r.deleted_at)||!Number.isSafeInteger(r.reopened_at))throw Error('INVALID_ROOM_BOUNDARY');
   if(restored.prepare('SELECT 1 FROM conversation_messages WHERE user_id=? AND character_id=? AND created_at>? LIMIT 1').get(r.user_id,r.character_id,r.deleted_at))throw Error('RESTORED_ROOM_HAS_NEWER_MESSAGES');
   const row=restored.prepare('SELECT data FROM users WHERE id=?').get(r.user_id);if(!row)throw Error('ROOM_OWNER_MISSING');
   const user=JSON.parse(row.data);if(!user.savedRooms||typeof user.savedRooms!=='object'||Array.isArray(user.savedRooms))throw Error('INVALID_ACCOUNT_DATA');
   const room=user.savedRooms[r.character_id];
   if(room&&Array.isArray(room.messages)&&room.messages.some(m=>!Number.isFinite(m.createdAt)||m.createdAt>r.deleted_at))throw Error('RESTORED_ROOM_HAS_NEWER_MESSAGES');
   delete user.savedRooms[r.character_id];
   if(user.prevCharId===r.character_id)user.prevCharId=null;
   if(user.prevRoomSnapshot?.charId===r.character_id)delete user.prevRoomSnapshot;
   restored.prepare('UPDATE users SET data=? WHERE id=?').run(JSON.stringify(user),r.user_id);
   restored.prepare('INSERT INTO room_deletions VALUES(?,?,?,?) ON CONFLICT(user_id,character_id) DO UPDATE SET deleted_at=excluded.deleted_at,reopened_at=excluded.reopened_at').run(r.user_id,r.character_id,r.deleted_at,r.reopened_at);
   for(const table of ['conversation_memory_items','conversation_state_events','conversation_state','proactive_jobs'])restored.prepare(`DELETE FROM ${table} WHERE user_id=? AND character_id=?`).run(r.user_id,r.character_id);
   restored.prepare("UPDATE proactive_deliveries SET push_status='cancelled' WHERE user_id=? AND character_id=? AND push_status='pending'").run(r.user_id,r.character_id);
   restored.prepare('DELETE FROM pending_matches WHERE user_id=? AND character_id=?').run(r.user_id,r.character_id);
   restored.prepare('INSERT INTO account_message_versions(user_id,version) VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET version=version+1').run(r.user_id);
  }
  restored.exec('COMMIT');writing=false;current.exec('COMMIT');
  return {replayedRoomBoundaries:updates.length,limitations:['isolated_copies_only','not_account_deletion','not_remote_or_backup_erasure','not_restore_safety_certification']};
 }catch(error){if(writing)try{restored.exec('ROLLBACK');}catch{}try{current.exec('ROLLBACK');}catch{}throw error;}
}
module.exports={replayRoomBoundaries};
