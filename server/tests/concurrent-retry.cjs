'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-concurrent-retry-'));Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'db.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),GEMINI_API_KEY:'',OPENAI_API_KEY:''});
const db=require('../services/dbService'),auth=require('../middleware/auth'),legal=require('../services/legalService'),llm=require('../services/llmService'),express=require('express');
(async()=>{let server;try{
 const id='fixture-retry';db.createUser({id});legal.accept(id,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 let secondArrived,seen=0;const secondStarted=new Promise(r=>secondArrived=r);const app=express();app.use(express.json());app.use('/api/chat',(req,res,next)=>{if(++seen===2)secondArrived();next();});app.use('/api/chat',require('../routes/chat'));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port+'/api/chat/send',headers={'Content-Type':'application/json',Authorization:'Bearer '+auth.generateToken({userId:id})};
 let entered,release,calls=0;const started=new Promise(r=>entered=r),held=new Promise(r=>release=r);
 llm.generateReply=async()=>{calls++;entered();await held;return {isAiGenerated:true,text:'실제 생성 답변',roomLeft:false,memory:{summary:'',userFacts:[],characterFacts:[],sharedEvents:[],openThreads:[],agreements:[],state:{scene:'',characterEmotion:'',userEmotion:'',relationship:'',lastBeat:'',sourceIds:[]}}};};
 const body=JSON.stringify({characterId:'chaewon',message:'안녕하세요',messageId:'retry-race'}),send=()=>fetch(base,{method:'POST',headers,body}).then(async r=>({status:r.status,data:await r.json()}));
 const before=db.getUser(id).hearts,first=send();await started;const second=send();await secondStarted;release();const [a,b]=await Promise.all([first,second]);
 assert.equal(a.status,200);assert.equal(b.status,200,'simultaneous retry must replay committed result');assert.equal(a.data.replyId,b.data.replyId);assert.equal(calls,1,'only one provider call');assert.equal(db.getUser(id).hearts,before-3.7);assert.equal(db.getChatRequest(id,'retry-race').success,true,'committed receipt must not become failure');
 console.log('PASS concurrent retry: single provider call and charge; both responses replay one durable receipt');
}finally{if(server)await new Promise(r=>server.close(r));db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
