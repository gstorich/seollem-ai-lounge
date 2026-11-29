'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),express=require('express');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-status-race-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite')});
const db=require('../services/dbService'),archive=require('../services/conversationArchive'),legal=require('../services/legalService'),auth=require('../middleware/auth'),policy=require('../services/contentAccess');
(async()=>{let server,release,started;const original=archive.hydrateRows;try{
 const id='synthetic';db.createUser({id,hearts:50});legal.accept(id,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 db.appendMessages(id,'chaewon',[{id:'reply_race',sender:'ai',text:'synthetic',createdAt:Date.now()-10}]);
 db.saveChatRequest(id,'race',{success:true,isAiGenerated:true,characterId:'chaewon',contentAudience:'general',contentPolicyVersion:policy.version,replyId:'reply_race'});
 const loaded=new Promise(r=>started=r);archive.hydrateRows=async()=>{started();await new Promise(r=>release=r);return [{text:'synthetic'}]};
 const app=express();app.use('/api/chat',require('../routes/chat'));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const request=fetch('http://127.0.0.1:'+server.address().port+'/api/chat/requests/race?characterId=chaewon',{headers:{Authorization:'Bearer '+auth.generateToken({userId:id})}});await loaded;
 db.deleteRoom(id,'chaewon');db.reopenRoom(id,'chaewon');release();const response=await request,body=await response.json();
 assert.equal(response.status,200);assert.equal(body.state,'unknown');assert.equal(body.result,undefined);assert.equal(db.getUser(id).hearts,50);
 const id2='synthetic-held';db.createUser({id:id2,hearts:50});legal.accept(id2,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 db.appendMessages(id2,'chaewon',[{id:'reply_held',sender:'ai',text:'synthetic',createdAt:Date.now()}]);db.saveChatRequest(id2,'held',{success:true,isAiGenerated:true,characterId:'chaewon',contentAudience:'general',contentPolicyVersion:policy.version,replyId:'reply_held'});
 const reports=require('../services/aiReports'),wasHeld=reports.isHeld;let held=false;reports.isHeld=()=>held;
 try{const loaded2=new Promise(r=>started=r);const waiting=fetch('http://127.0.0.1:'+server.address().port+'/api/chat/requests/held?characterId=chaewon',{headers:{Authorization:'Bearer '+auth.generateToken({userId:id2})}});await loaded2;held=true;release();const result=await waiting;assert.equal(result.status,503);assert.equal((await result.json()).error,'CHARACTER_UNDER_REVIEW');}finally{reports.isHeld=wasHeld;}
 console.log('PASS status recovery respects deletion and review changes during a delayed read');
 }finally{archive.hydrateRows=original;if(server)await new Promise(r=>server.close(r));db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
