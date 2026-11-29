'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-receipt-merge-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),JWT_SECRET:crypto.randomBytes(32).toString('hex')});
const db=require('../services/dbService');
try{
 db.createUser({id:'first'});const member=db.linkPhone('first','01000000001').user;db.createUser({id:'second'});
 const receipt={success:true,partnerReply:'synthetic response',costDeducted:3.7,fingerprint:'same'};
 db.saveChatRequest(member.id,'same',receipt);db.saveChatRequest('second','same',receipt);db.saveChatRequest('second','only-guest',{success:true,partnerReply:'other'});
 const before=db.getUser(member.id).hearts;db.linkPhone('second','01000000001');
 assert.deepEqual(db.getChatRequest(member.id,'same'),receipt);assert(db.getChatRequest(member.id,'only-guest'));
 assert.equal(db.sql.prepare('SELECT count(*) n FROM chat_requests WHERE user_id=? AND request_id=?').get(member.id,'same').n,1);
 assert.equal(db.getUser(member.id).hearts,before,'deduplication never debits or credits hearts');
 db.createUser({id:'third'});db.saveChatRequest('third','same',{...receipt,partnerReply:'different'});
 assert.throws(()=>db.linkPhone('third','01000000001'));
 assert.equal(db.resolveUserId('third'),'third','a conflict rolls back the complete account merge');
 assert.equal(db.getChatRequest('third','same').partnerReply,'different');assert.equal(db.getChatRequest(member.id,'same').partnerReply,'synthetic response');
 console.log('PASS account merge deduplicates identical receipts and rolls back differing ones');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
