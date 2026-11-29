'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const {buildArchivePrivacyManifest}=require('../services/archivePrivacyManifest'),{scanArchives}=require('../services/archivePrivacyScan');
const {inspectArchivePrivacy}=require('../services/archivePrivacyInventory');
const db=new DatabaseSync(':memory:'),prefix='fixture/conversations/',key=prefix+'batch.azr';
db.exec('CREATE TABLE aliases(old_id TEXT PRIMARY KEY,new_id TEXT);CREATE TABLE archive_objects(object_key TEXT PRIMARY KEY,sha256 TEXT);CREATE TABLE archive_message_refs(user_id TEXT,character_id TEXT,message_id TEXT,object_key TEXT,entry_index INTEGER);CREATE TABLE conversation_messages(user_id TEXT,character_id TEXT,message_id TEXT,created_at INTEGER);');
const rows=[{user_id:'old',character_id:'r',message_id:'a',created_at:1,data:'{}'},{user_id:'other',character_id:'r',message_id:'b',created_at:2,data:'{}'}],bytes=Buffer.from(JSON.stringify({version:2,messages:rows})),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
db.prepare('INSERT INTO aliases VALUES(?,?)').run('old','middle');db.prepare('INSERT INTO aliases VALUES(?,?)').run('middle','current');db.prepare('INSERT INTO archive_objects VALUES(?,?)').run(key,hash(bytes));
for(let i=0;i<rows.length;i++){let x=rows[i];db.prepare('INSERT INTO archive_message_refs VALUES(?,?,?,?,?)').run(x.user_id,x.character_id,x.message_id,key,i);db.prepare('INSERT INTO conversation_messages VALUES(?,?,?,?)').run(x.user_id,x.character_id,x.message_id,x.created_at);}
(async()=>{try{
 const m=buildArchivePrivacyManifest(db,'middle',prefix);assert.deepEqual([...m.subjectIds].sort(),['current','middle','old']);
 const result=await scanArchives({storage:{hash,list:async()=>[key],get:async()=>bytes},prefix,...m});assert.equal(result.subjectEntries,1);assert.equal(result.sharedObjects,1);assert(!JSON.stringify(result).includes('current'));
 const snapshotResult=await inspectArchivePrivacy({db,storage:{hash,list:async()=>[key],get:async()=>bytes},prefix,subject:'current'});
 assert.equal(snapshotResult.subjectEntries,1);assert(snapshotResult.limitations.includes('concurrent_writes_not_excluded'));
 assert(!JSON.stringify(snapshotResult).includes('"old"'));assert(!JSON.stringify(snapshotResult).includes('"current"'));
 let changed=false;await assert.rejects(inspectArchivePrivacy({db,storage:{hash,list:async()=>{if(!changed){changed=true;db.prepare('INSERT INTO aliases VALUES(?,?)').run('unrelated-old','unrelated-new');}return [key]},get:async()=>bytes},prefix,subject:'current'}),/ARCHIVE_INVENTORY_CHANGED/,'database changes during remote scan cannot yield a stable result');
 db.prepare('DELETE FROM aliases WHERE old_id=?').run('unrelated-old');
 await assert.rejects(inspectArchivePrivacy({db,storage:{hash,list:async()=>{throw Error('offline')},get:async()=>bytes},prefix,subject:'current'}),/offline/);
 db.exec('BEGIN; ROLLBACK;'); // Network failure must not leave a transaction open.
 db.prepare('DELETE FROM conversation_messages WHERE message_id=?').run('a');assert.throws(()=>buildArchivePrivacyManifest(db,'current',prefix),/INCOMPLETE_ARCHIVE_REFERENCE/);
 const orphan=await inspectArchivePrivacy({db,storage:{hash,list:async()=>[key],get:async()=>bytes},prefix,subject:'current'});assert.equal(orphan.orphanReferences,1);assert.equal(orphan.subjectEntries,1);assert(orphan.limitations.includes('no_deletion_performed'));
 const tampered=Buffer.from(JSON.stringify({version:2,messages:[{...rows[0],message_id:'mismatch'},rows[1]]}));db.prepare('UPDATE archive_objects SET sha256=? WHERE object_key=?').run(hash(tampered),key);
 await assert.rejects(inspectArchivePrivacy({db,storage:{hash,list:async()=>[key],get:async()=>tampered},prefix,subject:'current'}),/ARCHIVE_REFERENCE_MISMATCH/);db.prepare('UPDATE archive_objects SET sha256=? WHERE object_key=?').run(hash(bytes),key);
 db.prepare('DELETE FROM archive_message_refs WHERE message_id=?').run('a');db.prepare('INSERT INTO aliases VALUES(?,?)').run('current','old');assert.throws(()=>buildArchivePrivacyManifest(db,'current',prefix),/INVALID_ALIAS_CHAIN/);
 console.log('PASS read-only snapshot manifest: alias chain, shared object, dangling reference and alias cycle');
}finally{db.close();}})().catch(e=>{console.error(e);process.exitCode=1});
