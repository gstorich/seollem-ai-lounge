'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-otp-once-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json')});
const db=require('../services/dbService');
try{
 const phone='01000000001',guest='synthetic-guest',id='synthetic-challenge',digest='synthetic-digest';
 db.createUser({id:guest});db.appendMessages(guest,'room',[{id:'synthetic-message',sender:'user',text:'fixture',createdAt:100}]);
 assert.equal(db.reserveOtp({id,phone,sessionId:guest,ip:'synthetic',digest}),'ok');
 assert.equal(db.markOtp(id,'sent'),true);
 const result=db.verifyOtp(id,phone,guest,digest);assert(result);assert.equal(result.bonusAwarded,true);
 const balance=result.user.hearts;
 assert.equal(db.verifyOtp(id,phone,guest,digest),false,'consumed verification cannot replay');
 assert.equal(db.getUser(result.user.id).hearts,balance,'replay must not award hearts again');
 assert.equal(db.sql.prepare("SELECT count(*) n FROM ledger WHERE user_id=? AND reason='phone_bonus'").get(result.user.id).n,1);
 assert.equal(db.sql.prepare('SELECT count(*) n FROM conversation_messages WHERE user_id=? AND message_id=?').get(result.user.id,'synthetic-message').n,1);
 console.log('PASS consumed OTP cannot replay a bonus or duplicate the transferred message');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
