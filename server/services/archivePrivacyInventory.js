'use strict';
const {buildArchivePrivacyManifest}=require('./archivePrivacyManifest');
const {scanArchives}=require('./archivePrivacyScan');
const crypto=require('node:crypto');
function fingerprint(db,manifest,room){
 const aliases=db.prepare('SELECT old_id,new_id FROM aliases ORDER BY old_id,new_id').all();
 const records=manifest.records.map(r=>({key:r.key,sha256:r.sha256,refs:r.refs.map(ref=>JSON.stringify(ref)).sort()})).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 return crypto.createHash('sha256').update(JSON.stringify({aliases,records,subjectIds:[...manifest.subjectIds].sort(),room})).digest('hex');
}
function snapshot(db,subject,prefix,characterId){
 db.exec('BEGIN');
 try{
  const manifest=buildArchivePrivacyManifest(db,subject,prefix,{allowOrphanRefs:true});let room;
  if(characterId!==undefined){
   const owner=manifest.resolveOwner(subject.trim());
   const deletion=db.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(owner,characterId);
   if(!deletion||!Number.isSafeInteger(deletion.deleted_at)||deletion.deleted_at<0)throw Error('ROOM_DELETION_NOT_FOUND');
   room={characterId,deletedAt:deletion.deleted_at};
  }
  const signature=fingerprint(db,manifest,room);db.exec('COMMIT');return {manifest,room,signature};
 }catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
}
// The database transaction creates a consistent read snapshot. R2 is examined
// afterwards to avoid holding a SQLite read transaction across network calls.
// Writers remain active, so callers must treat the result as point-in-time
// inventory and never as authorization to delete or proof of full erasure.
async function inspectArchivePrivacy({db,storage,prefix,subject}) {
 const {manifest,signature}=snapshot(db,subject,prefix);
 const result=await scanArchives({storage,prefix,...manifest});
 if(snapshot(db,subject,prefix).signature!==signature)throw Error('ARCHIVE_INVENTORY_CHANGED');
 return {...result,limitations:[...result.limitations,'database_snapshot_precedes_remote_scan','concurrent_writes_not_excluded']};
}
// The deletion boundary is read in the same database snapshot as the archive
// references. It is never accepted from callers and is not a deletion permit.
async function inspectDeletedRoomPrivacy({db,storage,prefix,subject,characterId}) {
 if(typeof characterId!=='string'||!characterId||characterId.length>200)throw Error('INVALID_ROOM_SCOPE');
 const {manifest,room,signature}=snapshot(db,subject,prefix,characterId);
 const result=await scanArchives({storage,prefix,...manifest,room});
 if(snapshot(db,subject,prefix,characterId).signature!==signature)throw Error('ARCHIVE_INVENTORY_CHANGED');
 return {...result,limitations:[...result.limitations,'database_snapshot_precedes_remote_scan','concurrent_writes_not_excluded']};
}
module.exports={inspectArchivePrivacy,inspectDeletedRoomPrivacy};
