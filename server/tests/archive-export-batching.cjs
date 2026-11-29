'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-export-batching-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json'),AZIT_R2_ENDPOINT:'',AZIT_R2_PREFIX:'synthetic/v1'});
const db=require('../services/dbService'),store=require('../services/objectStorage'),archive=require('../services/conversationArchive'),exp=require('../services/accountExport');let reads=0;const objects=new Map();store.configured=()=>true;store.putVerified=async(k,b)=>{objects.set(k,Buffer.from(b));return {sha256:store.hash(b)}};store.get=async k=>{reads++;if(!objects.has(k))throw Error('offline');return objects.get(k);};
(async()=>{try{
 db.createUser({id:'fixture'});const messages=Array.from({length:1000},(_,i)=>({id:'m'+String(i).padStart(4,'0'),sender:'user',text:'synthetic',createdAt:1700000000000+i}));db.appendMessages('fixture','room',messages);
 assert.equal(await archive.archiveBatch(),500);assert.equal(await archive.archiveBatch(),500);assert.equal(await archive.compactBatch(1000),880);
 reads=0;let cursor;do{const p=await archive.page('fixture','room',{before:cursor,limit:100});cursor=p.nextCursor;if(!p.hasMore)break;}while(true);const reads100=reads;
 reads=0;let ids=new Set(),done;for await(const record of exp.records(db.getUser('fixture'))){if(record.type==='message')ids.add(record.message.id);if(record.type==='complete')done=record;}
 assert.equal(ids.size,1000);assert.equal(done.messageCount,1000);assert.equal(reads,2,'contiguous 500-message objects are each read once');assert(reads<reads100,'larger bounded export pages reduce repeat reads');console.log(`PASS export batching: complete 1000-message history; synthetic object reads ${reads100} -> ${reads}`);
 const cache={objects:new Map(),bytes:0},hot=await archive.page('fixture','room',{limit:100,cache}),first=await archive.page('fixture','room',{before:hot.nextCursor,limit:100,cache});const ref=db.sql.prepare("SELECT object_key FROM archive_message_refs WHERE user_id='fixture' AND message_id='m0879'").get();const original=db.sql.prepare('SELECT sha256 FROM archive_objects WHERE object_key=?').get(ref.object_key).sha256;assert(cache.objects.has(ref.object_key));
 db.sql.prepare('UPDATE archive_objects SET sha256=? WHERE object_key=?').run('invalid-hash',ref.object_key);
 await assert.rejects(archive.page('fixture','room',{before:first.nextCursor,limit:100,cache}),/ARCHIVE_UNAVAILABLE/,'changed catalog digest must invalidate previously verified cache');
 db.sql.prepare('UPDATE archive_objects SET sha256=? WHERE object_key=?').run(original,ref.object_key);
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
