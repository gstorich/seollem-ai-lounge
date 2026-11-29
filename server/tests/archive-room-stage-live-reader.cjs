'use strict';
// Entirely isolated: temporary SQLite and in-memory object storage.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-stage-reader-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json'),AZIT_ARCHIVE_KEY:crypto.randomBytes(32).toString('hex')});
const db=require('../services/dbService'),storage=require('../services/objectStorage'),archive=require('../services/conversationArchive'),{stageRoomRewrite}=require('../services/archiveRoomRewrite');
const objects=new Map(),prefix='synthetic-test/conversations/';storage.configured=()=>true;storage.settings=()=>({prefix:'synthetic-test'});
storage.get=async key=>{if(!objects.has(key))throw Error('missing synthetic object');return Buffer.from(objects.get(key));};
storage.putVerified=async(key,bytes)=>{objects.set(key,Buffer.from(bytes));return {sha256:storage.hash(bytes)};};
(async()=>{try{
 db.createUser({id:'target'});db.createUser({id:'other'});
 db.appendMessages('target','room',[{id:'before',sender:'user',text:'before',createdAt:100}]);
 db.appendMessages('other','room',[{id:'preserve',sender:'user',text:'preserve',createdAt:101}]);
 assert.equal(await archive.archiveBatch(),2);const old=db.sql.prepare('SELECT object_key FROM archive_objects').get().object_key;
 db.deleteRoom('target','room');db.reopenRoom('target','room');
 const cutoff=db.sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get('target','room').deleted_at;
 db.appendMessages('target','room',[{id:'after',sender:'user',text:'after',createdAt:cutoff+1}]);
 // Force the retained other account to load its body from the shared object.
 db.sql.prepare("UPDATE conversation_messages SET data=? WHERE user_id='other'").run(JSON.stringify({sender:'user',archiveCold:true}));
 assert.equal((await archive.page('other','room')).messages[0].text,'preserve');
 let release;const originalGet=storage.get;let hold=true;storage.get=async key=>{if(hold){hold=false;await new Promise(resolve=>release=resolve);}return originalGet(key);};
 const inFlightRead=archive.page('other','room');assert.equal(typeof release,'function');
 const syntheticStorage={get:(...args)=>storage.get(...args),putVerified:(...args)=>storage.putVerified(...args),hash:storage.hash};
 const result=await stageRoomRewrite({db:db.sql,storage:syntheticStorage,prefix,key:old,subject:'target',characterId:'room'});
 assert.equal(result.changed,true);assert.equal(result.removedEntries,1);assert.equal(result.oldObjectRetained,true);
 release();assert.equal((await inFlightRead).messages[0].text,'preserve','reader using the old reference completes after remapping');
 assert.equal((await archive.page('other','room')).messages[0].text,'preserve','other account cold read survives remap');
 assert.deepEqual((await archive.page('target','room')).messages.map(x=>x.text),['after'],'reopened conversation remains visible');
 assert(objects.has(old),'old shared object remains until a separate safe cleanup protocol');
 console.log('PASS staged mixed-room rewrite: actual archive reader preserves another account and reopened room');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
