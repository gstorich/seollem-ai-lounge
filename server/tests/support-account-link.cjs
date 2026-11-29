'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'support-link-'));Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const db=require('../services/dbService'),ops=require('../services/operationsService');require('../services/journeyService');
try{
 db.createUser({id:'guest-fixture',hearts:50});const request='s_'+crypto.randomUUID(),rid='r_'+crypto.randomUUID();
 const ticket=ops.createTicket('guest-fixture','privacy_delete','test','body',request);ops.reply(ticket.id,'guest-fixture','followup',false,null,'guest-fixture',rid);
 db.sql.prepare('INSERT INTO journey_events(user_id,name,created_at) VALUES(?,?,?)').run('guest-fixture','entry_shown',Date.now());
 db.sql.prepare('INSERT INTO activity_events(user_id,event,created_at) VALUES(?,?,?)').run('guest-fixture','support_created',Date.now());
 const linked=db.linkPhone('guest-fixture','01000000001').user.id;assert.equal(linked,'01000000001');
 assert.equal(ops.getTicket(ticket.id,linked).messages.length,2);assert.equal(ops.getTicket(ticket.id,'other'),null);
 assert.equal(ops.createTicket(linked,'privacy_delete','test','body',request)._replayed,true);
 assert.equal(ops.reply(ticket.id,linked,'followup',false,null,linked,rid)._replayed,true);
 for(const t of ['support_tickets','support_request_receipts','support_reply_receipts','journey_events','activity_events'])assert.equal(db.sql.prepare(`SELECT count(*) n FROM ${t} WHERE user_id=?`).get(linked).n,1,t);
 console.log('PASS guest support tickets, retry receipts and activity survive phone account link without cross-account access');
} finally {db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
