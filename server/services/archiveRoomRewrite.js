'use strict';
// Experimental building block: never removes the old object or backups.
// No route, timer or production job invokes this module.
const {buildArchivePrivacyManifest}=require('./archivePrivacyManifest');
const {planRoomRewrite,planRewrite}=require('./archiveRewritePlan');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

function snapshot(db,subject,prefix,key,characterId,scope){
 const manifest=buildArchivePrivacyManifest(db,subject,prefix);
 const owner=manifest.resolveOwner(subject.trim());
 const deletion=scope==='room'?db.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(owner,characterId):null;
 if(scope==='room'&&(!deletion||!Number.isSafeInteger(deletion.deleted_at)||deletion.deleted_at<0))throw Error('ROOM_DELETION_NOT_FOUND');
 const record=manifest.records.find(x=>x.key===key);
 if(!record)throw Error('ARCHIVE_OBJECT_NOT_CATALOGUED');
 const catalog=db.prepare('SELECT message_count FROM archive_objects WHERE object_key=?').get(key);
 if(!catalog||!Number.isSafeInteger(catalog.message_count)||catalog.message_count<0)throw Error('INVALID_ARCHIVE_COUNT');
 const refs=record.refs.slice().sort((a,b)=>a.entry_index-b.entry_index);
 // Aliases for other users can change how entries in this shared object are
 // interpreted too, even when the target user's alias set stays unchanged.
 const aliases=db.prepare('SELECT old_id,new_id FROM aliases ORDER BY old_id').all();
 const fingerprint=JSON.stringify({scope,aliases,ids:[...manifest.subjectIds].sort(),owner,deletedAt:deletion?.deleted_at,sha256:record.sha256,messageCount:catalog.message_count,refs});
 return {manifest,record,refs,messageCount:catalog.message_count,room:deletion?{characterId,deletedAt:deletion.deleted_at}:null,fingerprint};
}
function inTransaction(db,fn){
 db.exec('BEGIN IMMEDIATE');
 try{const result=fn();db.exec('COMMIT');return result;}catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
}
async function stageRewrite({db,storage,prefix,key,subject,characterId,scope}){
 // This unfinished operation changes archive references and writes objects.
 // It must not be invoked by an accidentally wired production route or job.
 // NODE_ENV alone cannot establish that test data or storage is synthetic.
 if(process.env.NODE_ENV!=='test')throw Error('ISOLATED_TEST_ENV_REQUIRED');
 if(!db||!storage||typeof storage.get!=='function'||typeof storage.putVerified!=='function'||typeof storage.hash!=='function'||typeof prefix!=='string'||!prefix.endsWith('/conversations/')||typeof key!=='string'||!key.startsWith(prefix)||!key.endsWith('.azr')||typeof subject!=='string'||!subject.trim()||!['room','account'].includes(scope)||(scope==='room'&&(typeof characterId!=='string'||!characterId)))throw Error('INVALID_REWRITE_INPUT');
 // NODE_ENV is not isolation: refuse persistent production databases and the
 // real object-storage adapter even if a caller accidentally sets test mode.
 const file=db.prepare('PRAGMA database_list').all().find(r=>r.name==='main')?.file;
 if(file&&!fs.realpathSync(file).startsWith(fs.realpathSync(os.tmpdir())+path.sep))throw Error('TEMP_DATABASE_REQUIRED');
 if(storage===require('./objectStorage')||prefix!=='synthetic-test/conversations/')throw Error('SYNTHETIC_STORAGE_REQUIRED');
 const initial=inTransaction(db,()=>snapshot(db,subject,prefix,key,characterId,scope));
 const bytes=await storage.get(key);
 if(!Buffer.isBuffer(bytes)||storage.hash(bytes)!==initial.record.sha256)throw Error('OBJECT_HASH_MISMATCH');
 let content;try{content=JSON.parse(bytes.toString('utf8'));}catch{throw Error('INVALID_OBJECT_CONTENT');}
 if(!Array.isArray(content?.messages)||content.messages.length!==initial.messageCount)throw Error('ARCHIVE_COUNT_MISMATCH');
 const plan=scope==='room'?planRoomRewrite(content,initial.refs,initial.manifest.subjectIds,initial.manifest.resolveOwner,initial.room):planRewrite(content,initial.refs,initial.manifest.subjectIds,initial.manifest.resolveOwner);
 if(!plan.removedEntries){
  // A concurrent deletion or alias update can turn a no-op into a rewrite
  // while the object is being read. Never report a stale no-op as current.
  inTransaction(db,()=>{if(snapshot(db,subject,prefix,key,characterId,scope).fingerprint!==initial.fingerprint)throw Error('ARCHIVE_SNAPSHOT_CHANGED');});
  return {changed:false,removedEntries:0,oldObjectRetained:true};
 }
 let nextKey=null,nextHash=null;
 if(plan.rewritten.messages.length){
  const nextBytes=Buffer.from(JSON.stringify(plan.rewritten));nextHash=storage.hash(nextBytes);
  nextKey=prefix+'rewrites/'+nextHash+'.azr';
  const written=await storage.putVerified(nextKey,nextBytes);
  if(!written||written.sha256!==nextHash)throw Error('REWRITE_VERIFY_FAILED');
 }
 inTransaction(db,()=>{
  const current=snapshot(db,subject,prefix,key,characterId,scope);
  if(current.fingerprint!==initial.fingerprint)throw Error('ARCHIVE_SNAPSHOT_CHANGED');
  if(nextKey){
   db.prepare('INSERT OR IGNORE INTO archive_objects(object_key,sha256,message_count,verified_at) VALUES(?,?,?,?)').run(nextKey,nextHash,plan.rewritten.messages.length,Date.now());
   const next=db.prepare('SELECT sha256,message_count FROM archive_objects WHERE object_key=?').get(nextKey);
   if(!next||next.sha256!==nextHash||next.message_count!==plan.rewritten.messages.length)throw Error('REWRITE_CATALOG_CONFLICT');
  }
  const remove=db.prepare('DELETE FROM archive_message_refs WHERE user_id=? AND character_id=? AND message_id=? AND object_key=? AND entry_index=?');
  const move=db.prepare('UPDATE archive_message_refs SET object_key=?,entry_index=? WHERE user_id=? AND character_id=? AND message_id=? AND object_key=? AND entry_index=?');
  for(const ref of plan.removedReferences)if(remove.run(ref.user_id,ref.character_id,ref.message_id,key,ref.entry_index).changes!==1)throw Error('ARCHIVE_REFERENCE_CHANGED');
  const oldByIdentity=new Map(initial.refs.map(ref=>[JSON.stringify([ref.user_id,ref.character_id,ref.message_id]),ref.entry_index]));
  for(const ref of plan.remapped){const oldIndex=oldByIdentity.get(JSON.stringify([ref.user_id,ref.character_id,ref.message_id]));if(!nextKey||move.run(nextKey,ref.entry_index,ref.user_id,ref.character_id,ref.message_id,key,oldIndex).changes!==1)throw Error('ARCHIVE_REFERENCE_CHANGED');}
 });
 return {changed:true,removedEntries:plan.removedEntries,oldObjectRetained:true};
}
const stageRoomRewrite=args=>stageRewrite({...args,scope:'room'});
// Synthetic experiment only: no proof of request authorization or physical
// deletion of the previous object, backups, receipts, or account records.
const stageAccountRewrite=args=>stageRewrite({...args,scope:'account'});
module.exports={stageRoomRewrite,stageAccountRewrite};
