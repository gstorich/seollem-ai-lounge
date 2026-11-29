'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-message-merge-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),JWT_SECRET:crypto.randomBytes(32).toString('hex')});
const db=require('../services/dbService');
try{
 db.createUser({id:'first'});const member=db.linkPhone('first','01000000001').user;db.createUser({id:'second'});
 const one={id:'same-id',sender:'user',text:'member message',createdAt:100};db.appendMessages(member.id,'room',[one]);
 db.appendMessages('second','room',[{...one,text:'guest message'}]);const beforeMember=db.getUser(member.id).hearts,beforeGuest=db.getUser('second').hearts;
 assert.equal(db.reserveOtp({id:'fixture-otp',phone:'01000000001',sessionId:'second',ip:'synthetic',digest:'synthetic-digest'}),'ok');db.markOtp('fixture-otp','sent');
 assert.throws(()=>db.verifyOtp('fixture-otp','01000000001','second','synthetic-digest'),e=>e.code==='ACCOUNT_MESSAGE_CONFLICT');
 const otp=db.sql.prepare('SELECT status,attempts,digest FROM otp_challenges WHERE id=?').get('fixture-otp');assert.equal(otp.status,'sent');assert.equal(otp.attempts,0);assert.equal(otp.digest,'synthetic-digest','failed merge must not consume the challenge');
 assert.equal(db.resolveUserId('second'),'second');assert.equal(db.getUser(member.id).hearts,beforeMember);assert.equal(db.getUser('second').hearts,beforeGuest);
 const read=id=>JSON.parse(db.sql.prepare('SELECT data FROM conversation_messages WHERE user_id=? AND character_id=? AND message_id=?').get(id,'room','same-id').data);
 assert.equal(read(member.id).text,'member message');assert.equal(read('second').text,'guest message');
 db.sql.prepare('UPDATE conversation_messages SET data=? WHERE user_id=? AND character_id=? AND message_id=?').run(JSON.stringify(one),'second','room','same-id');
 assert(db.verifyOtp('fixture-otp','01000000001','second','synthetic-digest'));assert.equal(db.resolveUserId('second'),member.id);assert.equal(read(member.id).text,'member message');assert.equal(db.sql.prepare('SELECT status FROM otp_challenges WHERE id=?').get('fixture-otp').status,'consumed');
 db.createUser({id:'third'});const stub=JSON.stringify({sender:'user',archiveCold:true,topics:['synthetic']});
 const insert=db.sql.prepare('INSERT INTO conversation_messages VALUES(?,?,?,?,?)');insert.run(member.id,'cold-room','cold-id',stub,10);insert.run('third','cold-room','cold-id',stub,10);
 const ref=db.sql.prepare('INSERT INTO archive_message_refs VALUES(?,?,?,?,?)');ref.run(member.id,'cold-room','cold-id','object-a',0);ref.run('third','cold-room','cold-id','object-b',0);
 assert.throws(()=>db.linkPhone('third','01000000001'),e=>e.code==='ACCOUNT_MESSAGE_CONFLICT','identical stubs with different archive locations cannot prove identical messages');
 assert.equal(db.resolveUserId('third'),'third');assert.equal(db.sql.prepare('SELECT count(*) n FROM archive_message_refs WHERE character_id=?').get('cold-room').n,2);
 db.sql.prepare('UPDATE archive_message_refs SET object_key=? WHERE user_id=? AND character_id=?').run('object-a','third','cold-room');
 db.linkPhone('third','01000000001');assert.equal(db.resolveUserId('third'),member.id,'the same archived object and index may be merged');
 console.log('PASS account merge preserves conflicting messages and accepts identical records');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
