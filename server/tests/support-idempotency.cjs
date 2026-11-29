'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'support-retry-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const ops=require('../services/operationsService'),{DatabaseSync}=require('node:sqlite');
try{
 const id='s_'+crypto.randomUUID(),first=ops.createTicket('fixture-user','privacy_delete','subject','body',id),replay=ops.createTicket('fixture-user','privacy_delete','subject','body',id);
 assert.equal(first.id,replay.id);assert.equal(replay._replayed,true);
 assert.throws(()=>ops.createTicket('fixture-user','privacy_delete','subject','changed',id),e=>e.status===409);
 const other=ops.createTicket('other-user','privacy_delete','subject','body',id);assert.notEqual(first.id,other.id);
 const replyId='r_'+crypto.randomUUID();
 const reply=ops.reply(first.id,'fixture-user','followup',false,null,'fixture-user',replyId);
 const retried=ops.reply(first.id,'fixture-user','followup',false,null,'fixture-user',replyId);
 assert.equal(reply.messages.length,2);assert.equal(retried.messages.length,2);assert.equal(retried._replayed,true);
 assert.throws(()=>ops.reply(first.id,'fixture-user','changed',false,null,'fixture-user',replyId),e=>e.status===409);
 assert.equal(ops.reply(first.id,'other-user','followup',false,null,'other-user',replyId),null);
 const check=new DatabaseSync(path.join(dir,'db.sqlite'),{readOnly:true});assert.equal(check.prepare('SELECT count(*) n FROM support_tickets').get().n,2);assert.equal(check.prepare('SELECT count(*) n FROM support_messages').get().n,3);check.close();
 console.log('PASS ticket retry returns one committed record, rejects altered payload and isolates accounts');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
