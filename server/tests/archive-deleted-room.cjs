'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-archive-delete-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),AZIT_ARCHIVE_KEY:crypto.randomBytes(32).toString('hex')});
const db=require('../services/dbService'),storage=require('../services/objectStorage'),archive=require('../services/conversationArchive');
const objects=new Map();let release,started=false;
storage.configured=()=>true;
storage.putVerified=async(key,plain)=>{objects.set(key,Buffer.from(plain));if(!started){started=true;await new Promise(resolve=>release=resolve);}return {sha256:storage.hash(plain)};};
(async()=>{try{
 db.createUser({id:'fixture'});
 db.appendMessages('fixture','room',[{id:'old',sender:'user',text:'old',createdAt:100}]);
 const pending=archive.archiveBatch();assert(release);
 db.deleteRoom('fixture','room');release();
 assert.equal(await pending,0,'deletion during upload must prevent old message reference');
 assert.equal(await archive.archiveBatch(),0,'deleted messages must not be archived on retry');
 db.reopenRoom('fixture','room');
 assert.equal(await archive.archiveBatch(),0,'reopening must not archive pre-deletion history');
 const deletedAt=db.sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get('fixture','room').deleted_at;
 db.appendMessages('fixture','room',[{id:'new',sender:'user',text:'new',createdAt:deletedAt+1}]);
 assert.equal(await archive.archiveBatch(),1,'new conversation can be archived');
 const refs=db.sql.prepare('SELECT message_id FROM archive_message_refs WHERE user_id=?').all('fixture');
 assert.deepEqual(refs.map(r=>r.message_id),['new']);
 // The earlier upload can still exist as an unreferenced object: cleanup is separate.
 assert([...objects.values()].some(bytes=>bytes.toString().includes('"message_id":"old"')));
 console.log('PASS deleted room archive: old rows excluded on retry and reopen; in-flight upload remains a separate orphan-cleanup concern');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
