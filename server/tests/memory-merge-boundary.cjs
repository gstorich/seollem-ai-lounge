'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-memory-boundary-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const db=require('../services/dbService');
function save(user,room,label){const state=db.getConversationState(user,room);db.saveConversationState(user,room,{summary:label,state:{},addedNotes:{userFacts:[{id:label,sourceId:'fixture',text:label}]},retirements:[]},'reply_'+label,state.revision);}
(async()=>{try{
 const room='chaewon',phone='01000000001',guest='guest-one';db.createUser({id:phone,phone});db.createUser({id:guest});
 save(guest,room,'guest-untrusted');db.deleteRoom(phone,room);const cutoff=db.sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(phone,room).deleted_at;db.reopenRoom(phone,room);db.appendMessages(phone,room,[{id:'fixture',sender:'user',text:'new source',createdAt:cutoff+1}]);save(phone,room,'member-clean');
 // A guest summary can be newer than the member's deletion while still having
 // incorporated a conversation that the member deleted.
 db.sql.prepare('UPDATE conversation_state SET updated_at=updated_at+10000 WHERE user_id=?').run(guest);
 db.linkPhone(guest,phone);
 assert.equal(db.getConversationState(phone,room).memory.summary,'member-clean');
 assert.deepEqual(db.getConversationNotes(phone,room).map(n=>n.text),['member-clean']);
 assert(!db.getConversationStateHistory(phone,room).some(x=>x.summary==='guest-untrusted'));
 const phone2='01000000002',guest2='guest-two';db.createUser({id:phone2,phone:phone2});db.createUser({id:guest2});
 save(phone2,room,'member-untrusted');db.deleteRoom(guest2,room);const boundary=db.sql.prepare('SELECT deleted_at FROM room_deletions WHERE user_id=? AND character_id=?').get(guest2,room).deleted_at;db.reopenRoom(guest2,room);db.appendMessages(guest2,room,[{id:'fixture',sender:'user',text:'new source',createdAt:boundary+1}]);save(guest2,room,'guest-clean');
 db.sql.prepare('UPDATE conversation_state SET updated_at=? WHERE user_id=? AND character_id=?').run(boundary+1,guest2,room);
 db.sql.prepare('UPDATE conversation_state SET updated_at=? WHERE user_id=? AND character_id=?').run(boundary+10000,phone2,room);
 db.linkPhone(guest2,phone2);
 assert.equal(db.getConversationState(phone2,room).memory.summary,'guest-clean');
 assert.deepEqual(db.getConversationNotes(phone2,room).map(n=>n.text),['guest-clean']);
 assert(!db.getConversationStateHistory(phone2,room).some(x=>x.summary==='member-untrusted'));
 console.log('PASS memory merge: latest deletion controls which account summaries, notes and state history can survive');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
