'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const {stageRoomRewrite}=require('../services/archiveRoomRewrite');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),prefix='synthetic-test/conversations/',key=prefix+'original.azr';
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE aliases(old_id TEXT PRIMARY KEY,new_id TEXT);CREATE TABLE archive_objects(object_key TEXT PRIMARY KEY,sha256 TEXT,message_count INTEGER,verified_at INTEGER);CREATE TABLE archive_message_refs(user_id TEXT,character_id TEXT,message_id TEXT,object_key TEXT,entry_index INTEGER,PRIMARY KEY(user_id,character_id,message_id));CREATE TABLE conversation_messages(user_id TEXT,character_id TEXT,message_id TEXT,created_at INTEGER);CREATE TABLE room_deletions(user_id TEXT,character_id TEXT,deleted_at INTEGER);');
 const row=(user_id,character_id,message_id,created_at)=>({user_id,character_id,message_id,created_at,data:JSON.stringify({text:message_id})});
 const rows=[row('user','room','old',10),row('other','room','other',11),row('user','room','new',21),row('user','elsewhere','elsewhere',1)];
 const objects=new Map([[key,Buffer.from(JSON.stringify({version:2,messages:rows}))]]);
 db.prepare('INSERT INTO room_deletions VALUES(?,?,?)').run('user','room',20);db.prepare('INSERT INTO archive_objects VALUES(?,?,?,?)').run(key,hash(objects.get(key)),rows.length,1);
 rows.forEach((r,i)=>{db.prepare('INSERT INTO conversation_messages VALUES(?,?,?,?)').run(r.user_id,r.character_id,r.message_id,r.created_at);db.prepare('INSERT INTO archive_message_refs VALUES(?,?,?,?,?)').run(r.user_id,r.character_id,r.message_id,key,i);});
 const storage={hash,get:async k=>objects.get(k),putVerified:async(k,b)=>{objects.set(k,Buffer.from(b));return {sha256:hash(b)};}};
 return {db,storage,objects,args:{db,storage,prefix,key,subject:'user',characterId:'room'}};
}
(async()=>{
 let f=fixture();try{
  const originalEnv=process.env.NODE_ENV;
  process.env.NODE_ENV='production';
  await assert.rejects(stageRoomRewrite(f.args),/ISOLATED_TEST_ENV_REQUIRED/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4);
  assert.equal(f.objects.size,1,'production call must not write objects');
  if(originalEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=originalEnv;
  await assert.rejects(stageRoomRewrite({...f.args,prefix:'wrong/conversations/'}),/INVALID_REWRITE_INPUT|SYNTHETIC_STORAGE_REQUIRED/);
  await assert.rejects(stageRoomRewrite({...f.args,storage:require('../services/objectStorage')}),/SYNTHETIC_STORAGE_REQUIRED/,'test mode cannot use the real storage adapter');
  const result=await stageRoomRewrite(f.args);assert.deepEqual(result,{changed:true,removedEntries:1,oldObjectRetained:true});
  const refs=f.db.prepare('SELECT message_id,object_key,entry_index FROM archive_message_refs ORDER BY message_id').all();assert.deepEqual(refs.map(r=>r.message_id),['elsewhere','new','other']);
  for(const ref of refs){const body=JSON.parse(f.objects.get(ref.object_key).toString());assert.equal(body.messages[ref.entry_index].message_id,ref.message_id);assert(!body.messages.some(x=>x.message_id==='old'));}
  assert(f.objects.has(key),'old object must remain until safe cleanup is implemented');
 }finally{f.db.close();}
 f=fixture();try{
  f.db.prepare('UPDATE room_deletions SET deleted_at=0').run();
  assert.deepEqual(await stageRoomRewrite(f.args),{changed:false,removedEntries:0,oldObjectRetained:true},'unchanged no-op remains supported');
  const original=f.storage.get;f.storage.get=async k=>{const data=await original(k);f.db.prepare('UPDATE room_deletions SET deleted_at=20').run();return data;};
  await assert.rejects(stageRoomRewrite(f.args),/ARCHIVE_SNAPSHOT_CHANGED/,'a changed deletion boundary must invalidate a stale no-op');
  assert.equal(f.objects.size,1);assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4);
 }finally{f.db.close();}
 f=fixture();try{
  f.db.prepare('UPDATE archive_objects SET message_count=99 WHERE object_key=?').run(key);
  await assert.rejects(stageRoomRewrite(f.args),/ARCHIVE_COUNT_MISMATCH/);
  assert.equal(f.objects.size,1,'inconsistent catalog must not write a replacement');
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4);
 }finally{f.db.close();}
 f=fixture();try{
  const original=f.storage.putVerified;f.storage.putVerified=async(k,b)=>{const result=await original(k,b);f.db.prepare('UPDATE archive_objects SET message_count=99 WHERE object_key=?').run(key);return result;};
  await assert.rejects(stageRoomRewrite(f.args),/ARCHIVE_SNAPSHOT_CHANGED/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4,'concurrent catalog change must not move references');
 }finally{f.db.close();}
 f=fixture();try{
  const original=f.storage.putVerified;f.storage.putVerified=async(k,b)=>{const result=await original(k,b);f.db.prepare('UPDATE room_deletions SET deleted_at=30').run();return result;};
  await assert.rejects(stageRoomRewrite(f.args),/ARCHIVE_SNAPSHOT_CHANGED/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_objects').get().n,1,'aborted replacement is not catalogued');
 }finally{f.db.close();}
 f=fixture();try{
  f.storage.putVerified=async()=>{throw Error('offline');};await assert.rejects(stageRoomRewrite(f.args),/offline/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4);
 }finally{f.db.close();}
 f=fixture();try{
  f.db.exec("CREATE TRIGGER fail_move BEFORE UPDATE ON archive_message_refs BEGIN SELECT RAISE(ABORT,'injected'); END;");
  await assert.rejects(stageRoomRewrite(f.args),/injected/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4,'reference deletion rolls back with a failed move');
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_objects').get().n,1,'replacement catalog entry rolls back');
 }finally{f.db.close();}
 f=fixture();try{
  f.storage.putVerified=async()=>({sha256:'bad'});await assert.rejects(stageRoomRewrite(f.args),/REWRITE_VERIFY_FAILED/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4);
 }finally{f.db.close();}
 f=fixture();try{
  const original=f.storage.putVerified;f.storage.putVerified=async(k,b)=>{const result=await original(k,b);f.db.prepare('INSERT INTO aliases VALUES(?,?)').run('other','third-party');return result;};
  await assert.rejects(stageRoomRewrite(f.args),/ARCHIVE_SNAPSHOT_CHANGED/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,4,'other-account alias change must abort');
 }finally{f.db.close();}
 f=fixture();try{
  const original=f.storage.putVerified;f.storage.putVerified=async(k,b)=>{const result=await original(k,b);f.db.prepare('DELETE FROM archive_message_refs WHERE message_id=?').run('other');return result;};
  await assert.rejects(stageRoomRewrite(f.args),/ARCHIVE_SNAPSHOT_CHANGED/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,3,'only the independently removed reference changes');
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_objects').get().n,1);
 }finally{f.db.close();}
 console.log('PASS staged room rewrite: verified replacement, atomic references, mutation and upload failures preserve original');
})().catch(e=>{console.error(e);process.exitCode=1});
