'use strict';
// Read-only comparison. This is a warning aid, not a deletion journal or a
// certification that restoring the backup is safe.
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');
function openReadOnly(file){
 if(typeof file!=='string'||!fs.statSync(file).isFile())throw Error('INVALID_DATABASE');
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  db.exec('PRAGMA query_only=ON');
  // Hold one SQLite read snapshot across every table comparison. Without it,
  // concurrent updates could mix old aliases with new deletion boundaries.
  db.exec('BEGIN');
  if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('DATABASE_INTEGRITY_FAILED');
  for(const table of ['users','aliases','room_deletions'])if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))throw Error('REQUIRED_TABLE_MISSING');
  return db;
 }catch(e){db.close();throw e;}
}
function compare(currentFile,restoreFile){
 const currentPath=fs.realpathSync(currentFile),restorePath=fs.realpathSync(restoreFile);
 const currentStat=fs.statSync(currentPath),restoreStat=fs.statSync(restorePath);
 // Different hard-link paths can point to the very same file. Comparing those
 // would misleadingly report no differences while examining only one backup.
 if(currentPath===restorePath||(currentStat.dev===restoreStat.dev&&currentStat.ino===restoreStat.ino))throw Error('DATABASES_MUST_DIFFER');
 const current=openReadOnly(currentFile);let restored;
 try{
  restored=openReadOnly(restoreFile);
  const aliases=db=>new Map(db.prepare('SELECT old_id,new_id FROM aliases').all().map(row=>[row.old_id,row.new_id]));
  const currentAliases=aliases(current),restoredAliases=aliases(restored);let aliasesChanged=0;
  for(const [id,target] of currentAliases)if(restoredAliases.get(id)!==target)aliasesChanged++;
  for(const id of restoredAliases.keys())if(!currentAliases.has(id))aliasesChanged++;
  const markers=db=>new Map(db.prepare('SELECT user_id,character_id,deleted_at,reopened_at FROM room_deletions').all().map(row=>[JSON.stringify([row.user_id,row.character_id]),[row.deleted_at,row.reopened_at]]));
  const currentMarkers=markers(current),restoredMarkers=markers(restored);let missingOrOlderDeletionMarkers=0,otherMarkerDifferences=0;
  for(const [id,live] of currentMarkers){const old=restoredMarkers.get(id);if(!old||old[0]<live[0])missingOrOlderDeletionMarkers++;else if(old[0]!==live[0]||old[1]!==live[1])otherMarkerDifferences++;}
  for(const id of restoredMarkers.keys())if(!currentMarkers.has(id))otherMarkerDifferences++;
  const currentUsers=new Set(current.prepare('SELECT id FROM users').all().map(row=>row.id));
  let backupOnlyUsers=0;
  for(const row of restored.prepare('SELECT id FROM users').iterate())if(!currentUsers.delete(row.id))backupOnlyUsers++;
  const currentOnlyUsers=currentUsers.size;
  const rightsTickets=db=>{
   if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='support_tickets'").get())return null;
   const cols=new Set(db.prepare('PRAGMA table_info(support_tickets)').all().map(c=>c.name));
   if(!['id','user_id','category','status','updated_at'].every(c=>cols.has(c)))return null;
   return new Map(db.prepare("SELECT id,user_id,category,status,updated_at FROM support_tickets WHERE category IN ('privacy_delete','privacy_stop')").all().map(r=>[r.id,JSON.stringify([r.user_id,r.category,r.status,r.updated_at])]));
  };
  const currentRights=rightsTickets(current),restoredRights=rightsTickets(restored);let missingOrChangedRightsRequests=null,backupOnlyRightsRequests=null;
  if(currentRights&&restoredRights){missingOrChangedRightsRequests=0;backupOnlyRightsRequests=0;for(const [id,state] of currentRights)if(restoredRights.get(id)!==state)missingOrChangedRightsRequests++;for(const id of restoredRights.keys())if(!currentRights.has(id))backupOnlyRightsRequests++;}
  // A restored snapshot can refer to old objects after a rewrite. Compare the
  // catalog without printing object keys; this does not query R2 availability.
  const archiveCatalog=db=>{
   const has=name=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
   if(!has('archive_objects')||!has('archive_message_refs'))return null;
   const objects=new Map(db.prepare('SELECT object_key,sha256 FROM archive_objects').all().map(r=>[r.object_key,r.sha256]));
   const referenced=new Set(db.prepare('SELECT DISTINCT object_key FROM archive_message_refs').all().map(r=>r.object_key));
   return {objects,referenced};
  };
  const currentArchive=archiveCatalog(current),restoredArchive=archiveCatalog(restored);
  let backupReferencedObjectsMissingFromCurrentCatalog=null,backupReferencedObjectsHashChanged=null,backupReferencedObjectsMissingFromBackupCatalog=null;
  if(currentArchive&&restoredArchive){
   backupReferencedObjectsMissingFromCurrentCatalog=0;backupReferencedObjectsHashChanged=0;backupReferencedObjectsMissingFromBackupCatalog=0;
   for(const key of restoredArchive.referenced){
    if(!restoredArchive.objects.has(key)){backupReferencedObjectsMissingFromBackupCatalog++;continue;}
    if(!currentArchive.objects.has(key))backupReferencedObjectsMissingFromCurrentCatalog++;
    else if(currentArchive.objects.get(key)!==restoredArchive.objects.get(key))backupReferencedObjectsHashChanged++;
   }
  }
  // A shared object can retain its key and hash while its references change.
  // Restoring old references could make previously removed messages visible.
  // Compare identities only in memory and report an aggregate count.
  const hasArchiveReferenceFields=db=>{
   if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='archive_message_refs'").get())return null;
   const cols=new Set(db.prepare('PRAGMA table_info(archive_message_refs)').all().map(c=>c.name));
   if(!['user_id','character_id','message_id','object_key','entry_index'].every(c=>cols.has(c)))return null;
   return true;
  };
  let backupReferencesNotInCurrent=null;
  if(hasArchiveReferenceFields(current)&&hasArchiveReferenceFields(restored)){
   backupReferencesNotInCurrent=0;
   const exists=current.prepare('SELECT 1 FROM archive_message_refs WHERE user_id IS ? AND character_id IS ? AND message_id IS ? AND object_key IS ? AND entry_index IS ? LIMIT 1');
   for(const r of restored.prepare('SELECT user_id,character_id,message_id,object_key,entry_index FROM archive_message_refs').iterate()){
    if(!exists.get(r.user_id,r.character_id,r.message_id,r.object_key,r.entry_index))backupReferencesNotInCurrent++;
   }
  }
  // A chat request receipt can contain an already generated reply, even after
  // its corresponding room or archive reference was removed. Compare opaque
  // values without logging contents or interpreting every change as a deletion.
  const hasReceiptFields=db=>{
   if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='chat_requests'").get())return false;
   const cols=new Set(db.prepare('PRAGMA table_info(chat_requests)').all().map(c=>c.name));
   return ['user_id','request_id','data'].every(c=>cols.has(c));
  };
  let backupReceiptsAbsentOrChangedInCurrent=null;
  if(hasReceiptFields(current)&&hasReceiptFields(restored)){
   backupReceiptsAbsentOrChangedInCurrent=0;
   const find=current.prepare('SELECT data FROM chat_requests WHERE user_id IS ? AND request_id IS ? LIMIT 1');
   for(const r of restored.prepare('SELECT user_id,request_id,data FROM chat_requests').iterate()){
    const live=find.get(r.user_id,r.request_id);
    if(!live||live.data!==r.data)backupReceiptsAbsentOrChangedInCurrent++;
   }
  }
  return {missingOrOlderDeletionMarkers,otherMarkerDifferences,aliasDifferences:aliasesChanged,backupOnlyUserRecords:backupOnlyUsers,currentOnlyUserRecords:currentOnlyUsers,missingOrChangedRightsRequests,backupOnlyRightsRequests,
   backupReferencedObjectsMissingFromCurrentCatalog,backupReferencedObjectsHashChanged,backupReferencedObjectsMissingFromBackupCatalog,backupReferencesNotInCurrent,backupReceiptsAbsentOrChangedInCurrent,
   limitations:['read_only_snapshot_comparison','archive_catalog_comparison_does_not_check_remote_object_availability','aliases_are_compared_without_identity_resolution','rights_ticket_comparison_does_not_prove_request_execution_or_capture_external_requests','does_not_check_other_stores','does_not_apply_deletions','not_a_restore_safety_certification']};
 }finally{if(restored)restored.close();current.close();}
}
module.exports={compare,openReadOnly};
if(require.main===module){try{if(process.argv.length!==4)throw Error('USAGE: check-restore-privacy <current-snapshot.sqlite> <restored-snapshot.sqlite>');console.log(JSON.stringify(compare(process.argv[2],process.argv[3]),null,2));}catch(e){console.error('Restore privacy comparison failed:',e.message);process.exitCode=1;}}
