'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-otp-race-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json')});
const db=require('../services/dbService');
try{
 const base={phone:'01000000000',sessionId:'synthetic',ip:'synthetic',digest:'synthetic'};
 assert.equal(db.reserveOtp({...base,id:'old'}),'ok');
 db.sql.prepare('UPDATE otp_challenges SET created_at=? WHERE id=?').run(Date.now()-61000,'old');
 assert.equal(db.reserveOtp({...base,id:'new'}),'ok');
 assert.equal(db.markOtp('old','sent','late'),false,'late success must not revive superseded code');
 assert.equal(db.sql.prepare('SELECT status FROM otp_challenges WHERE id=?').get('old').status,'superseded');
 assert.equal(db.markOtp('new','sent','ok'),true);
 assert.equal(db.markOtp('new','failed'),false,'late failure must not cancel an already sent request');
 db.sql.prepare("UPDATE otp_challenges SET status='pending',expires_at=? WHERE id=?").run(Date.now()-1,'new');
 assert.equal(db.markOtp('new','sent'),false,'expired pending requests cannot become sent');
 console.log('PASS OTP late provider response cannot revive superseded or expired requests');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
