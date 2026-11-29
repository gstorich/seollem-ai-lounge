'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-gen-link-'));Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'db.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),GEMINI_API_KEY:'',OPENAI_API_KEY:''});
const db=require('../services/dbService'),auth=require('../middleware/auth'),legal=require('../services/legalService'),llm=require('../services/llmService'),express=require('express');
(async()=>{let server;try{
 const id='fixture-guest',phone='01000009377';db.createUser({id});legal.accept(id,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 const app=express();app.use(express.json());app.use('/api/chat',require('../routes/chat'));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port+'/api/chat/send',headers={'Content-Type':'application/json',Authorization:'Bearer '+auth.generateToken({userId:id})};
 let entered,release;const started=new Promise(r=>entered=r),held=new Promise(r=>release=r);
 llm.generateReply=async()=>{entered();await held;return {isAiGenerated:true,text:'fixture response',roomLeft:false,memory:{summary:'',userFacts:[],characterFacts:[],sharedEvents:[],openThreads:[],agreements:[],state:{scene:'',characterEmotion:'',userEmotion:'',relationship:'',lastBeat:'',sourceIds:[]}}};};
 const pending=fetch(base,{method:'POST',headers,body:JSON.stringify({characterId:'chaewon',message:'hello',messageId:'link-pending'})});await started;
 db.linkPhone(id,phone);const before=db.getUser(phone).hearts;release();const response=await pending,data=await response.json();
 assert.equal(data.error,'ACCOUNT_CHANGED');assert.equal(data.costDeducted,0);assert(!('heartsRemaining' in data));assert.equal(db.getUser(phone).hearts,before);assert.equal(db.getChatRequest(phone,'link-pending').success,false);assert(!db.getUser(phone).savedRooms.chaewon?.messages.some(m=>m.id==='reply_link-pending'||m.id==='system_error_link-pending'));
 // The linked account may retry while the old provider request is still in flight.
 const id2='fixture-guest-2',phone2='01000009378';db.createUser({id:id2});legal.accept(id2,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 let startedOld,releaseOld,calls=0;const oldStarted=new Promise(r=>startedOld=r),oldHeld=new Promise(r=>releaseOld=r);
 llm.generateReply=async()=>{if(++calls===1){startedOld();await oldHeld;}return {isAiGenerated:true,text:'fixture response',roomLeft:false,memory:{summary:'',userFacts:[],characterFacts:[],sharedEvents:[],openThreads:[],agreements:[],state:{scene:'',characterEmotion:'',userEmotion:'',relationship:'',lastBeat:'',sourceIds:[]}}};};
 const body=JSON.stringify({characterId:'chaewon',message:'hello',messageId:'link-race'}),old=fetch(base,{method:'POST',headers:{...headers,Authorization:'Bearer '+auth.generateToken({userId:id2})},body});await oldStarted;db.linkPhone(id2,phone2);
 const newResponse=await fetch(base,{method:'POST',headers:{...headers,Authorization:'Bearer '+auth.generateToken({userId:phone2})},body});assert.equal(newResponse.status,200);const charged=db.getUser(phone2).hearts;releaseOld();assert.equal((await old).status,400);assert.equal(db.getUser(phone2).hearts,charged);assert.equal(db.getChatRequest(phone2,'link-race').success,true,'late failure must not overwrite linked account success');
 console.log('PASS in-flight phone link: honest retry notice, no charge or cross-account publication; late result cannot overwrite successful retry');
}finally{if(server)await new Promise(r=>server.close(r));db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
