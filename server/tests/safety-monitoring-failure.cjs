'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-safety-fail-'));Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json'),GEMINI_API_KEY:'',OPENAI_API_KEY:''});
const db=require('../services/dbService'),auth=require('../middleware/auth'),legal=require('../services/legalService'),llm=require('../services/llmService'),monitor=require('../services/safetyMonitoring'),express=require('express');
let server;
(async()=>{try{
 const id='fixture';db.createUser({id,hearts:50});legal.accept(id,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 llm.generateReply=async()=>{throw Object.assign(Error('ADULT_VERIFICATION_REQUIRED'),{accessBlocked:true,safetyStage:'input',safetyCategory:'adultTransition'});};monitor.record=()=>{throw Error('private failure details');};
 const app=express();app.use(express.json());app.use('/api/chat',require('../routes/chat'));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const response=await fetch(`http://127.0.0.1:${server.address().port}/api/chat/send`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.generateToken({userId:id})},body:JSON.stringify({characterId:'chaewon',message:'fixture text',messageId:'fixture-1'})});
 const result=await response.json();assert.equal(response.status,403);assert.equal(result.error,'ADULT_VERIFICATION_REQUIRED');assert.equal(result.costDeducted,0);assert.equal(db.getUser(id).hearts,50);assert.equal(db.getChatRequest(id,'fixture-1').success,false);
 const health=monitor.list().recordingHealth;assert.equal(health.failures,1);assert(health.lastFailureAt>=health.startedAt);assert.equal(health.scope,'current_process');assert(!JSON.stringify(health).includes('fixture'));
 console.log('PASS safety block and no-charge response survive monitoring failure');
}finally{if(server)await new Promise(r=>server.close(r));db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
