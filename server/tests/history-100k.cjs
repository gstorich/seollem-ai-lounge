'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-history-scale-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'test.sqlite')});
const db=require('../services/dbService'),archive=require('../services/conversationArchive'),store=require('../services/objectStorage');
(async()=>{try{
 db.createUser({id:'synthetic-scale'});db.createUser({id:'synthetic-other'});archive.initialize();
 const insert=db.sql.prepare('INSERT INTO conversation_messages(user_id,character_id,message_id,data,created_at) VALUES(?,?,?,?,?)');
 db.sql.exec('BEGIN');try{for(let i=0;i<100000;i++){const id='m'+String(i).padStart(6,'0'),t=1700000000000+Math.floor(i/4);insert.run('synthetic-scale','room',id,JSON.stringify({id,sender:i%2?'ai':'user',text:'synthetic',createdAt:t}),t);}db.sql.exec('COMMIT');}catch(e){db.sql.exec('ROLLBACK');throw e;}
 const seen=new Set();let cursor,pages=0;const start=Date.now();for(;;){const result=await archive.page('synthetic-scale','room',{before:cursor,limit:100});pages++;assert(result.messages.length<=100);for(const m of result.messages){assert(!seen.has(m.id),'duplicate across page boundary');seen.add(m.id);}if(!result.hasMore)break;assert(result.nextCursor&&result.nextCursor!==cursor);cursor=result.nextCursor;}
 assert.equal(seen.size,100000);assert.equal((await archive.page('synthetic-other','room')).messages.length,0);console.log(JSON.stringify({messages:seen.size,pages,elapsedMs:Date.now()-start,scope:'synthetic local SQLite; no external archive reads'}));
 if(process.argv.includes('--cold')){
  const objects=new Map();let reads=0;store.configured=()=>true;store.putVerified=async(key,bytes)=>{objects.set(key,Buffer.from(bytes));return {sha256:store.hash(bytes)}};store.get=async key=>{reads++;if(!objects.has(key))throw Error('unavailable');return objects.get(key)};
  let archived=0;for(;;){const n=await archive.archiveBatch();archived+=n;if(n<500)break;}assert.equal(archived,100000);
  let compacted=0;for(;;){const n=await archive.compactBatch(5000);compacted+=n;if(n<5000)break;}assert.equal(compacted,99880);
  const before=reads,coldSeen=new Set(),pageSize=40;let next,p=0;const coldStart=Date.now();for(;;){const r=await archive.page('synthetic-scale','room',{before:next,limit:pageSize});p++;for(const m of r.messages){assert(!coldSeen.has(m.id));coldSeen.add(m.id);}if(!r.hasMore)break;next=r.nextCursor;}
  assert.equal(coldSeen.size,100000);assert.equal((await archive.page('synthetic-other','room')).messages.length,0);console.log(JSON.stringify({messages:coldSeen.size,pageSize,pages:p,objects:objects.size,compacted,simulatedReads:reads-before,elapsedMs:Date.now()-coldStart,scope:'synthetic in-memory object storage; no external API'}));
 }
 }finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
