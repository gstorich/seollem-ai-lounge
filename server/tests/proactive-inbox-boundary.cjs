'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-proactive-boundary-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const db=require('../services/dbService'),store=require('../services/proactiveStore'),archive=require('../services/conversationArchive');
function delivery(user,room,id,at){db.appendMessages(user,room,[{id,sender:'ai',text:id,createdAt:at}]);db.sql.prepare("INSERT INTO proactive_deliveries(user_id,character_id,message_id,created_at,push_status) VALUES(?,?,?,?,'sent')").run(user,room,id,at);}
(async()=>{try{
 const user='fixture',room='room';db.createUser({id:user});delivery(user,room,'old',1);assert.equal((await store.inbox(user)).length,1);
 db.deleteRoom(user,room);assert.equal((await store.inbox(user)).length,0,'already-sent notifications cannot resurrect a deleted room');
 const cutoff=db.sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(user,room).deleted_at;db.reopenRoom(user,room);
 delivery(user,room,'new',cutoff+1);assert.deepEqual((await store.inbox(user)).map(x=>x.message.id),['new']);
 const other='race_room';delivery(user,other,'race',1);const original=archive.hydrateRows;let release,started;const begun=new Promise(r=>started=r);
 archive.hydrateRows=async rows=>{const data=await original(rows);started();await new Promise(r=>release=r);return data;};
 const pending=store.inbox(user);await begun;db.deleteRoom(user,other);release();const result=await pending;archive.hydrateRows=original;
 assert(!result.some(item=>item.message.id==='race'),'deletion during archive read removes the stale delivery');assert(result.some(item=>item.message.id==='new'));
 console.log('PASS proactive inbox: deleted-room and in-flight deletion deliveries are excluded');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
