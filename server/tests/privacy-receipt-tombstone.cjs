'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-privacy-receipt-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'db.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),GEMINI_API_KEY:'',OPENAI_API_KEY:''});
const db=require('../services/dbService'),auth=require('../middleware/auth'),legal=require('../services/legalService'),llm=require('../services/llmService'),express=require('express');
(async()=>{let server;try{
 const id='privacy-fixture';db.createUser({id});legal.accept(id,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 const experiment=require('../services/privacyReceiptExperiment');
 db.createUser({id:'other-fixture'});
 db.sql.prepare('INSERT INTO ledger(user_id,delta,reason,created_at) VALUES(?,?,?,?)').run(id,-37,'chat',1);
 const ledgerBefore=db.sql.prepare('SELECT id,user_id,delta,reason,created_at FROM ledger WHERE user_id=? ORDER BY id').all(id);
 db.saveChatRequest('other-fixture','other',{success:true,partnerReply:'other private content'});
 db.saveChatRequest(id,'erased',{success:true,partnerReply:'private text',replyBubbles:['private text'],fingerprint:'private hash'});
 db.saveChatRequest(id,'batch-parent',{success:true,partnerReply:'private batch text'});
 db.saveChatRequest(id,'batch-child',{success:true,status:'batched',batchRequestId:'batch-parent'});
 db.saveChatRequest(id,'inflight',{status:'pending',partnerReply:'temporary content'});
 assert.throws(()=>experiment.redactAccountReceipts(db.sql,id),/PENDING_REQUEST/);
 assert.equal(db.getChatRequest(id,'erased').partnerReply,'private text','pending work must prevent partial rewrite');
 db.sql.prepare('DELETE FROM chat_requests WHERE user_id=? AND request_id=?').run(id,'inflight');
 assert.equal(experiment.redactAccountReceipts(db.sql,id).receipts,3);
 assert.equal(experiment.redactAccountReceipts(db.sql,id).receipts,3,'repeat is idempotent');
 assert.deepEqual(db.sql.prepare('SELECT id,user_id,delta,reason,created_at FROM ledger WHERE user_id=? ORDER BY id').all(id),ledgerBefore,'ledger must remain unchanged');
 assert.deepEqual(db.getChatRequest(id,'erased'),{status:'privacy_redacted',success:true});
 assert.equal(db.getChatRequest('other-fixture','other').partnerReply,'other private content');
 db.saveChatRequest(id,'legacy-pointer',{success:true,status:'batched',batchRequestId:'batch-parent'});
 process.env.NODE_ENV='production';assert.throws(()=>experiment.redactAccountReceipts(db.sql,id),/ISOLATED_TEST_ENV_REQUIRED/);process.env.NODE_ENV='test';
 const app=express();app.use(express.json());app.use('/api/chat',require('../routes/chat'));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 let calls=0;llm.generateReply=async()=>{calls++;throw Error('must not generate');};
 const base='http://127.0.0.1:'+server.address().port+'/api/chat',headers={'Content-Type':'application/json',Authorization:'Bearer '+auth.generateToken({userId:id})},before=db.getUser(id).hearts;
 for(const messageId of ['erased','batch-child','legacy-pointer']){
  const response=await fetch(base+'/send',{method:'POST',headers,body:JSON.stringify({characterId:'chaewon',message:'새 내용',messageId})});const data=await response.json();
  assert.equal(response.status,409);assert.equal(data.error,'REQUEST_EXPIRED');assert.equal(data.costDeducted,0);
  const check=await fetch(base+'/requests/'+messageId+'?characterId=chaewon',{headers});assert.equal((await check.json()).state,'unknown');
 }
 const batch=await fetch(base+'/send',{method:'POST',headers,body:JSON.stringify({characterId:'chaewon',message:'첫 내용\n둘째 내용',messageId:'new-request',messages:[{id:'erased',text:'첫 내용'},{id:'new-request',text:'둘째 내용'}]})});
 assert.equal(batch.status,409);assert.equal((await batch.json()).error,'REQUEST_CONFLICT');
 assert.equal(db.getUser(id).hearts,before);assert.equal(calls,0);
 console.log('PASS privacy receipt tombstones: no replay, batch reuse, generation or charge');
}finally{if(server)await new Promise(r=>server.close(r));db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
