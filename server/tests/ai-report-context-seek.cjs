'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-report-seek-'));Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json'),AZIT_R2_ENDPOINT:''});
const db=require('../services/dbService'),archive=require('../services/conversationArchive'),reports=require('../services/aiReports');
(async()=>{try{
 db.createUser({id:'fixture'});archive.initialize();const messages=Array.from({length:10},(_,i)=>({id:'m'+String(i).padStart(2,'0'),sender:i===5?'ai':'user',text:'fixture '+i,createdAt:1000}));db.appendMessages('fixture','room',messages);
 const result=await reports.create('fixture',{characterId:'room',messageId:'m05',category:'quality',detail:''});const report=reports.get(result.report.id);
 assert.deepEqual(report.messages.map(m=>m.id),['m01','m02','m03','m04','m05','m06','m07'],'same-timestamp context must preserve strict ordering');assert.equal(report.messages.filter(m=>m.target).length,1);
 for(const op of ['<','>']){const order=op==='<'?'DESC':'',boundary=op==='<'?'AND created_at>?':'';const plan=db.sql.prepare(`EXPLAIN QUERY PLAN SELECT * FROM conversation_messages WHERE user_id=? AND character_id=? ${boundary} AND (created_at,message_id)${op}(?,?) ORDER BY created_at ${order},message_id ${order} LIMIT 4`).all(...(op==='<'?['fixture','room',-1,1000,'m05']:['fixture','room',1000,'m05'])).map(x=>x.detail).join('\n');assert(plan.includes(`(created_at,message_id)${op}`),'cursor tuple must bound the index scan');}
 console.log('PASS report context seek: same-timestamp neighbors preserved and both directions use indexed bounds');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
