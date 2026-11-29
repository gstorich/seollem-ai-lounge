'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const {inspectDeletedRoomPrivacy}=require('../services/archivePrivacyInventory');
const db=new DatabaseSync(':memory:'),prefix='fixture/conversations/',key=prefix+'one.azr';
db.exec('CREATE TABLE aliases(old_id TEXT PRIMARY KEY,new_id TEXT);CREATE TABLE archive_objects(object_key TEXT PRIMARY KEY,sha256 TEXT);CREATE TABLE archive_message_refs(user_id TEXT,character_id TEXT,message_id TEXT,object_key TEXT,entry_index INTEGER);CREATE TABLE conversation_messages(user_id TEXT,character_id TEXT,message_id TEXT,created_at INTEGER);CREATE TABLE room_deletions(user_id TEXT,character_id TEXT,deleted_at INTEGER);');
const row=(user_id,character_id,message_id,created_at)=>({user_id,character_id,message_id,created_at,data:'{}'});
const rows=[row('old','r','deleted',10),row('current','r','new',21),row('current','other','other-room',1),row('other','r','other-user',1),row('old','r','orphan',9)];
const bytes=Buffer.from(JSON.stringify({version:2,messages:rows})),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
db.prepare('INSERT INTO aliases VALUES(?,?)').run('old','current');db.prepare('INSERT INTO room_deletions VALUES(?,?,?)').run('current','r',20);db.prepare('INSERT INTO archive_objects VALUES(?,?)').run(key,hash(bytes));
for(let i=0;i<4;i++){const x=rows[i];db.prepare('INSERT INTO archive_message_refs VALUES(?,?,?,?,?)').run(x.user_id,x.character_id,x.message_id,key,i);db.prepare('INSERT INTO conversation_messages VALUES(?,?,?,?)').run(x.user_id,x.character_id,x.message_id,x.created_at);}
const storage={hash,list:async()=>[key],get:async()=>bytes};
(async()=>{try{
 const args={db,storage,prefix,subject:'old',characterId:'r'},result=await inspectDeletedRoomPrivacy(args);
 assert.equal(result.subjectEntries,2);assert.equal(result.subjectReferences,1);assert.equal(result.unreferencedSubjectEntries,1);assert.equal(result.sharedObjects,1);
 assert(result.limitations.includes('concurrent_writes_not_excluded'));assert(!JSON.stringify(result).includes('"current"'));
 let changed=false;
 await assert.rejects(inspectDeletedRoomPrivacy({...args,storage:{...storage,get:async()=>{if(!changed){changed=true;db.prepare('UPDATE room_deletions SET deleted_at=? WHERE user_id=? AND character_id=?').run(25,'current','r');}return bytes;}}}),/ARCHIVE_INVENTORY_CHANGED/,'a changed deletion boundary invalidates the scan');
 db.prepare('UPDATE room_deletions SET deleted_at=? WHERE user_id=? AND character_id=?').run(20,'current','r');changed=false;
 await assert.rejects(inspectDeletedRoomPrivacy({...args,storage:{...storage,get:async()=>{if(!changed){changed=true;db.prepare('DELETE FROM archive_message_refs WHERE message_id=?').run('deleted');}return bytes;}}}),/ARCHIVE_INVENTORY_CHANGED/,'a reference removed during the scan invalidates the result');
 db.prepare('INSERT INTO archive_message_refs VALUES(?,?,?,?,?)').run('old','r','deleted',key,0);
 assert(db.prepare('SELECT 1 FROM conversation_messages WHERE user_id=? AND message_id=?').get('other','other-user'),'another account remains intact');
 await assert.rejects(inspectDeletedRoomPrivacy({...args,characterId:'other'}),/ROOM_DELETION_NOT_FOUND/);
 await assert.rejects(inspectDeletedRoomPrivacy({...args,storage:{...storage,list:async()=>{throw Error('offline');}}}),/offline/);
 db.exec('BEGIN; ROLLBACK;');
 console.log('PASS room inventory: snapshot boundary, aliases, shared and orphan messages; no writes or false erasure claim');
}finally{db.close();}})().catch(e=>{console.error(e);process.exitCode=1});
