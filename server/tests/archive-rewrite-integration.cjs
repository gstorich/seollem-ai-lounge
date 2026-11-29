'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-rewrite-'));Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json'),AZIT_ARCHIVE_KEY:crypto.randomBytes(32).toString('hex')});
const db=require('../services/dbService'),storage=require('../services/objectStorage'),archive=require('../services/conversationArchive'),{planRewrite}=require('../services/archiveRewritePlan');
const objects=new Map();storage.configured=()=>true;storage.putVerified=async(key,bytes)=>{objects.set(key,Buffer.from(bytes));return {sha256:storage.hash(bytes)};};storage.get=async key=>{if(!objects.has(key))throw Error('missing');return objects.get(key);};
(async()=>{try{
 db.createUser({id:'erase'});db.createUser({id:'preserve'});
 for(const [user,id] of [['erase','e1'],['preserve','p1'],['erase','e2'],['preserve','p2']])db.appendMessages(user,'r',[{id,sender:'user',text:id,createdAt:100}]);
 await archive.archiveBatch();const old=db.sql.prepare('SELECT object_key FROM archive_objects').get().object_key;
 const content=JSON.parse((await storage.get(old)).toString());
 const refs=db.sql.prepare('SELECT a.*,m.created_at FROM archive_message_refs a JOIN conversation_messages m USING(user_id,character_id,message_id) WHERE a.object_key=?').all(old);
 const plan=planRewrite(content,refs,new Set(['erase']),id=>id);assert.equal(plan.removedEntries,2);
 const bytes=Buffer.from(JSON.stringify(plan.rewritten)),key='synthetic-new';const verified=await storage.putVerified(key,bytes);assert.equal(storage.hash(await storage.get(key)),verified.sha256);
 db.transaction(()=>{
  db.sql.prepare('INSERT INTO archive_objects VALUES(?,?,?,?)').run(key,verified.sha256,plan.rewritten.messages.length,Date.now());
  const update=db.sql.prepare('UPDATE archive_message_refs SET object_key=?,entry_index=? WHERE user_id=? AND character_id=? AND message_id=? AND object_key=? AND entry_index=?');
  for(const ref of plan.remapped){const original=refs.find(r=>r.user_id===ref.user_id&&r.message_id===ref.message_id);assert.equal(update.run(key,ref.entry_index,ref.user_id,ref.character_id,ref.message_id,old,original.entry_index).changes,1);}
  db.sql.prepare("DELETE FROM archive_message_refs WHERE user_id='erase'").run();db.sql.prepare("DELETE FROM conversation_messages WHERE user_id='erase'").run();
  db.sql.prepare("UPDATE conversation_messages SET data=json_object('sender','user','archiveCold',1) WHERE user_id='preserve'").run();
 });
 objects.delete(old);const page=await archive.page('preserve','r');assert.deepEqual(page.messages.map(x=>x.text).sort(),['p1','p2']);assert.equal((await archive.page('erase','r')).messages.length,0);
 assert(!bytes.toString().includes('"user_id":"erase"'));
 console.log('PASS synthetic mixed archive rewrite: verified replacement, remapped references and cold read preserve other account');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
