'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),express=require('express');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-chat-error-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite')});
const db=require('../services/dbService'),legal=require('../services/legalService'),auth=require('../middleware/auth');
(async()=>{let server;const original=db.grantDailyFreeHeartsIfNeeded;try{
 const id='synthetic';db.createUser({id,hearts:50});legal.accept(id,{version:legal.version,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true,atLeast18:true});
 const app=express();app.use(express.json());app.use('/api/chat',require('../routes/chat'));app.use((err,req,res,next)=>res.status(500).json({success:false,error:'서버 오류'}));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 db.grantDailyFreeHeartsIfNeeded=()=>{throw Error('synthetic storage fault')};
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/chat/send',{method:'POST',headers:{Authorization:'Bearer '+auth.generateToken({userId:id}),'Content-Type':'application/json'},body:JSON.stringify({characterId:'chaewon',message:'synthetic',messageId:'synthetic'})});
 assert.equal(response.status,500);const body=await response.json();assert.equal(body.success,false);assert.equal(body.costDeducted,undefined);assert.equal(db.getUser(id).hearts,50);
 console.log('PASS unexpected chat failure reaches error middleware without asserting charge outcome');
 }finally{db.grantDailyFreeHeartsIfNeeded=original;if(server)await new Promise(r=>server.close(r));db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
