'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite'),{stageAccountRewrite}=require('../services/archiveRoomRewrite');
process.env.NODE_ENV='test';const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),prefix='synthetic-test/conversations/',key=prefix+'source.azr';
function fixture(){const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE aliases(old_id TEXT PRIMARY KEY,new_id TEXT);CREATE TABLE archive_objects(object_key TEXT PRIMARY KEY,sha256 TEXT,message_count INTEGER,verified_at INTEGER);CREATE TABLE archive_message_refs(user_id TEXT,character_id TEXT,message_id TEXT,object_key TEXT,entry_index INTEGER,PRIMARY KEY(user_id,character_id,message_id));CREATE TABLE conversation_messages(user_id TEXT,character_id TEXT,message_id TEXT,created_at INTEGER);');db.prepare('INSERT INTO aliases VALUES(?,?)').run('former','member');const rows=[['former','a','x',1],['other','a','y',2],['member','b','z',3]].map(([user_id,character_id,message_id,created_at])=>({user_id,character_id,message_id,created_at,data:JSON.stringify({text:message_id})}));const objects=new Map([[key,Buffer.from(JSON.stringify({version:2,messages:rows}))]]);db.prepare('INSERT INTO archive_objects VALUES(?,?,?,?)').run(key,hash(objects.get(key)),3,1);rows.forEach((r,i)=>{const user=r.user_id==='former'?'member':r.user_id;db.prepare('INSERT INTO conversation_messages VALUES(?,?,?,?)').run(user,r.character_id,r.message_id,r.created_at);db.prepare('INSERT INTO archive_message_refs VALUES(?,?,?,?,?)').run(user,r.character_id,r.message_id,key,i);});const storage={hash,get:async k=>objects.get(k),putVerified:async(k,b)=>{objects.set(k,Buffer.from(b));return {sha256:hash(b)};}};return {db,objects,storage,args:{db,storage,prefix,key,subject:'member'}};}
(async()=>{let f=fixture();try{const result=await stageAccountRewrite(f.args);assert.equal(result.removedEntries,2);assert(result.oldObjectRetained);const refs=f.db.prepare('SELECT user_id,message_id,object_key,entry_index FROM archive_message_refs').all();assert.equal(refs.length,1);assert.equal(refs[0].user_id,'other');const data=JSON.parse(f.objects.get(refs[0].object_key));assert.equal(data.messages[refs[0].entry_index].message_id,'y');assert(!data.messages.some(m=>['member','former'].includes(m.user_id)));assert(f.objects.has(key),'original object is explicitly retained');}finally{f.db.close();}
 f=fixture();try{const put=f.storage.putVerified;f.storage.putVerified=async(k,b)=>{const out=await put(k,b);f.db.prepare('INSERT INTO aliases VALUES(?,?)').run('other','third');return out;};await assert.rejects(stageAccountRewrite(f.args),/ARCHIVE_SNAPSHOT_CHANGED/);assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,3);}finally{f.db.close();}
 f=fixture();try{
  const put=f.storage.putVerified;
  // An upload can succeed remotely while its acknowledgement fails. No DB
  // reference may move until verification succeeds; retry must remain safe.
  f.storage.putVerified=async(k,b)=>{await put(k,b);throw Error('SIMULATED_LOST_ACK');};
  await assert.rejects(stageAccountRewrite(f.args),/SIMULATED_LOST_ACK/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_message_refs WHERE object_key=?').get(key).n,3);
  assert.equal(f.db.prepare('SELECT count(*) n FROM archive_objects').get().n,1);
  f.storage.putVerified=put;
  assert.equal((await stageAccountRewrite(f.args)).removedEntries,2);
  const survivor=f.db.prepare('SELECT object_key,entry_index FROM archive_message_refs WHERE user_id=?').get('other');
  assert.equal(JSON.parse(f.objects.get(survivor.object_key)).messages[survivor.entry_index].message_id,'y');
  assert(f.objects.has(key));
 }finally{f.db.close();}
 console.log('PASS synthetic account rewrite stages shared-object replacement and aborts on alias changes; original retained');})().catch(e=>{console.error(e);process.exitCode=1});
