'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),express=require('express');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-merge-response-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),JWT_SECRET:crypto.randomBytes(32).toString('hex')});
const db=require('../services/dbService'),auth=require('../middleware/auth');
(async()=>{let server;try{
 db.createUser({id:'synthetic'});db.verifyOtp=()=>{throw Object.assign(Error('ACCOUNT_MESSAGE_CONFLICT'),{code:'ACCOUNT_MESSAGE_CONFLICT'});};
 const app=express();app.use(express.json());app.use('/api/auth',require('../routes/auth'));server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/auth/verify-otp',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.generateToken({userId:'synthetic'})},body:JSON.stringify({phone:'01000000001',code:'123456',challengeId:'synthetic'})});
 const data=await response.json();assert.equal(response.status,409);assert.equal(data.code,'ACCOUNT_MESSAGE_CONFLICT');assert.match(data.error,/기록은 보존/);assert.match(data.error,/고객센터/);
 const event=db.sql.prepare("SELECT code,stage FROM commerce_events WHERE user_id=? AND flow='phone' ORDER BY id DESC LIMIT 1").get('synthetic');assert.equal(event.code,'ACCOUNT_MESSAGE_CONFLICT');assert.equal(event.stage,'verify_failed');
 console.log('PASS account merge conflict receives an actionable safe response');
}finally{if(server)await new Promise(resolve=>server.close(resolve));db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
