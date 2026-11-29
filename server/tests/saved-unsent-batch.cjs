'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-unsent-batch-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'db.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),GEMINI_API_KEY:'',OPENAI_API_KEY:''});
const db=require('../services/dbService'),auth=require('../middleware/auth'),legal=require('../services/legalService'),llm=require('../services/llmService'),express=require('express');
(async()=>{let server;try{
 const id='synthetic-unsent';db.createUser({id});legal.accept(id,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 const app=express();app.use(express.json());app.use('/api/chat',require('../routes/chat'));app.use('/api/account',require('../routes/account'));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port+'/api',headers={'Content-Type':'application/json',Authorization:'Bearer '+auth.generateToken({userId:id})};let calls=0;
 llm.generateReply=async()=>{calls++;return {isAiGenerated:true,text:'합성 응답',roomLeft:false,memory:{summary:'',userFacts:[],characterFacts:[],sharedEvents:[],openThreads:[],agreements:[],state:{scene:'',characterEmotion:'',userEmotion:'',relationship:'',lastBeat:'',sourceIds:[]}}};};
 const messages=[{id:'saved-one',text:'첫 메시지'},{id:'saved-two',text:'다음 메시지'}],saved=messages.map(m=>({...m,sender:'user',awaitingReply:true,createdAt:Date.now()}));
 const save=await fetch(base+'/account/state',{method:'PUT',headers,body:JSON.stringify({savedRooms:{chaewon:{charId:'chaewon',messages:saved}}})});assert.equal(save.status,200);
 const room=await(await fetch(base+'/account/rooms/chaewon/messages',{headers})).json();assert.equal(room.messages.filter(m=>m.awaitingReply).length,2,'saved user messages can survive without an AI request');
 for(const m of messages){const status=await(await fetch(base+'/chat/requests/'+m.id+'?characterId=chaewon',{headers})).json();assert.equal(status.state,'unknown');}
 const before=db.getUser(id).hearts;assert.equal(calls,0);assert.equal(db.getUser(id).hearts,before,'readback must not generate or charge');
 const body=JSON.stringify({characterId:'chaewon',message:messages.map(m=>m.text).join('\n'),messageId:'saved-two',messages});
 const send=()=>fetch(base+'/chat/send',{method:'POST',headers,body});assert.equal((await send()).status,200);const after=db.getUser(id).hearts;assert.equal(after,before-3.7);assert.equal((await send()).status,200);assert.equal(db.getUser(id).hearts,after);assert.equal(calls,1,'same explicit batch must not generate or charge twice');
 let entered,release;const started=new Promise(r=>entered=r),held=new Promise(r=>release=r);llm.generateReply=async()=>{calls++;entered();await held;return {isAiGenerated:true,text:'경합 응답',roomLeft:false,memory:{summary:'',userFacts:[],characterFacts:[],sharedEvents:[],openThreads:[],agreements:[],state:{scene:'',characterEmotion:'',userEmotion:'',relationship:'',lastBeat:'',sourceIds:[]}}};};
 const old=fetch(base+'/chat/send',{method:'POST',headers,body:JSON.stringify({characterId:'chaewon',message:'경합 첫째',messageId:'race-one'})});await started;
 const resumed=fetch(base+'/chat/send',{method:'POST',headers,body:JSON.stringify({characterId:'chaewon',message:'경합 첫째\n경합 둘째',messageId:'race-two',messages:[{id:'race-one',text:'경합 첫째'},{id:'race-two',text:'경합 둘째'}]})});release();assert.equal((await old).status,200);assert.equal((await resumed).status,409,'a concurrently completed sibling must block a differently grouped retry');assert.equal(Math.round(db.getUser(id).hearts*10),Math.round(after*10)-37);assert.equal(calls,2,'different grouping must not produce a second response');
 console.log('PASS saved unsent batch: unknown receipt, no implicit charge and explicit same-batch replay safety');
}finally{if(server)await new Promise(r=>server.close(r));db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
