'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-seek-'));Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json'),AZIT_R2_ENDPOINT:''});
const db=require('../services/dbService'),archive=require('../services/conversationArchive');
(async()=>{try{
 db.createUser({id:'fixture'});archive.initialize();const insert=db.sql.prepare('INSERT INTO conversation_messages(user_id,character_id,message_id,data,created_at) VALUES(?,?,?,?,?)');
 db.transaction(()=>{for(let i=0;i<1003;i++){const id='m'+String(i).padStart(5,'0'),at=100+Math.floor(i/7);insert.run('fixture','room',id,JSON.stringify({id,sender:'user',text:id,createdAt:at}),at);}});
 let cursor,seen=[];do{const result=await archive.page('fixture','room',{before:cursor,limit:40});seen.push(...result.messages.map(m=>m.id));cursor=result.nextCursor;if(!result.hasMore)break;assert(cursor);}while(true);
 assert.equal(seen.length,1003);assert.equal(new Set(seen).size,1003,'same timestamp messages must not be skipped or duplicated');
 const expected=Array.from({length:1003},(_,i)=>'m'+String(i).padStart(5,'0'));assert.deepEqual(seen,[...expected].reverse().reduce((a,id,i,all)=>{if(i%40===0)a.push(all.slice(i,i+40).reverse());return a;},[]).flat());
 const plan=db.sql.prepare(`EXPLAIN QUERY PLAN SELECT * FROM conversation_messages WHERE user_id=? AND character_id=? AND created_at>COALESCE((SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?),-1) AND (created_at,message_id)<(?,?) ORDER BY created_at DESC,message_id DESC LIMIT ?`).all('fixture','room','fixture','room',200,'m00999',41).map(x=>x.detail).join('\n');
 assert.match(plan,/conversation_room_page.*created_at.*</,'older pages must use cursor as an index range');console.log('PASS archive seek: 1003 messages with timestamp ties paginate exactly and cursor bounds index scan');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
