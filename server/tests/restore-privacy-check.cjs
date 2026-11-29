'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{DatabaseSync}=require('node:sqlite'),{compare,openReadOnly}=require('../scripts/check-restore-privacy.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'restore-privacy-')),live=path.join(dir,'current.sqlite'),old=path.join(dir,'old.sqlite');
function create(file){const db=new DatabaseSync(file);db.exec('CREATE TABLE users(id TEXT); CREATE TABLE aliases(old_id TEXT,new_id TEXT); CREATE TABLE room_deletions(user_id TEXT,character_id TEXT,deleted_at INTEGER,reopened_at INTEGER)');return db;}
try{
 const current=create(live),backup=create(old);
 current.exec("INSERT INTO users VALUES('current'),('new-account'); INSERT INTO aliases VALUES('guest','current'); INSERT INTO room_deletions VALUES('current','room',20,21),('current','newroom',30,0)");
 backup.exec("INSERT INTO users VALUES('current'),('removed'); INSERT INTO aliases VALUES('guest','removed'); INSERT INTO room_deletions VALUES('current','room',10,11),('removed','other',1,0)");current.close();backup.close();
 const before=fs.readFileSync(old),result=compare(live,old);
 assert.equal(result.missingOrOlderDeletionMarkers,2);assert.equal(result.otherMarkerDifferences,1);assert.equal(result.aliasDifferences,1);assert.equal(result.backupOnlyUserRecords,1);assert.equal(result.currentOnlyUserRecords,1);assert(!JSON.stringify(result).includes('new-account'));assert(fs.readFileSync(old).equals(before));
 assert(!JSON.stringify(result).includes('"current"'));assert.throws(()=>compare(live,live),/DATABASES_MUST_DIFFER/);
 const hardlink=path.join(dir,'same-hardlink.sqlite');fs.linkSync(live,hardlink);assert.throws(()=>compare(live,hardlink),/DATABASES_MUST_DIFFER/,'different hard-link paths must not be treated as independent snapshots');
 const same=path.join(dir,'same.sqlite');fs.copyFileSync(live,same);const unchanged=compare(live,same);assert.equal(unchanged.missingOrOlderDeletionMarkers,0);assert.equal(unchanged.otherMarkerDifferences,0);assert.equal(unchanged.aliasDifferences,0);assert.equal(unchanged.backupOnlyUserRecords,0);assert.equal(unchanged.currentOnlyUserRecords,0);assert(unchanged.limitations.includes('not_a_restore_safety_certification'));
 assert.equal(unchanged.missingOrChangedRightsRequests,null,'missing support schema is unknown, not zero');
 const a=new DatabaseSync(live),b=new DatabaseSync(old);for(const db of [a,b])db.exec('CREATE TABLE support_tickets(id TEXT,user_id TEXT,category TEXT,status TEXT,updated_at INTEGER)');
 a.exec("INSERT INTO support_tickets VALUES('new','u1','privacy_delete','open',30),('changed','u1','privacy_stop','closed',20),('same','u1','privacy_delete','open',10),('owner-change','u1','privacy_delete','open',11),('other','u1','chat','open',10)");
 b.exec("INSERT INTO support_tickets VALUES('changed','u1','privacy_stop','open',10),('same','u1','privacy_delete','open',10),('owner-change','u2','privacy_delete','open',11),('old-only','u1','privacy_delete','closed',1)");a.close();b.close();
 const rights=compare(live,old);assert.equal(rights.missingOrChangedRightsRequests,3);assert.equal(rights.backupOnlyRightsRequests,1);assert(!JSON.stringify(rights).includes('old-only'));assert(!JSON.stringify(rights).includes('u1'));assert(rights.limitations.includes('rights_ticket_comparison_does_not_prove_request_execution_or_capture_external_requests'));
 assert.equal(rights.backupReferencedObjectsMissingFromCurrentCatalog,null,'missing archive schema must remain unknown');
 const ca=new DatabaseSync(live),ba=new DatabaseSync(old);for(const db of [ca,ba])db.exec('CREATE TABLE archive_objects(object_key TEXT,sha256 TEXT); CREATE TABLE archive_message_refs(object_key TEXT)');
 ca.exec("INSERT INTO archive_objects VALUES('shared','same'),('changed','new')");
 ba.exec("INSERT INTO archive_objects VALUES('shared','same'),('changed','old'),('removed','x'); INSERT INTO archive_message_refs VALUES('shared'),('changed'),('removed'),('uncatalogued'),('removed')");ca.close();ba.close();
 const archives=compare(live,old);assert.equal(archives.backupReferencedObjectsMissingFromCurrentCatalog,1);assert.equal(archives.backupReferencedObjectsHashChanged,1);assert.equal(archives.backupReferencedObjectsMissingFromBackupCatalog,1);assert(!JSON.stringify(archives).includes('uncatalogued'));assert(archives.limitations.includes('archive_catalog_comparison_does_not_check_remote_object_availability'));
 assert.equal(archives.backupReferencesNotInCurrent,null,'incomplete reference schema must not appear clean');
 const ra=new DatabaseSync(live),rb=new DatabaseSync(old);for(const db of [ra,rb])db.exec('DROP TABLE archive_message_refs; CREATE TABLE archive_message_refs(user_id TEXT,character_id TEXT,message_id TEXT,object_key TEXT,entry_index INTEGER)');
 ra.exec("INSERT INTO archive_message_refs VALUES('person','room','kept','shared',0),('person','room','moved','shared',3)");
 rb.exec("INSERT INTO archive_message_refs VALUES('person','room','kept','shared',0),('person','room','deleted','shared',1),('person','room','moved','shared',2)");ra.close();rb.close();
 const references=compare(live,old);assert.equal(references.backupReferencesNotInCurrent,2,'detect removed and moved references even when object hash is unchanged');assert(!JSON.stringify(references).includes('person'));assert(!JSON.stringify(references).includes('deleted'));
 assert.equal(references.backupReceiptsAbsentOrChangedInCurrent,null,'missing receipt schema is unknown');
 const rc=new DatabaseSync(live),ro=new DatabaseSync(old);for(const db of [rc,ro])db.exec('CREATE TABLE chat_requests(user_id TEXT,request_id TEXT,data TEXT,PRIMARY KEY(user_id,request_id))');
 rc.exec("INSERT INTO chat_requests VALUES('private-person','kept','same'),('private-person','changed','redacted')");
 ro.exec("INSERT INTO chat_requests VALUES('private-person','kept','same'),('private-person','changed','secret reply'),('private-person','removed','secret reply')");rc.close();ro.close();
 const receipts=compare(live,old);assert.equal(receipts.backupReceiptsAbsentOrChangedInCurrent,2);assert(!JSON.stringify(receipts).includes('secret reply'));assert(!JSON.stringify(receipts).includes('private-person'));
 const changing=path.join(dir,'changing.sqlite'),writer=create(changing);writer.exec('PRAGMA journal_mode=WAL');writer.exec("INSERT INTO users VALUES('before')");const reader=openReadOnly(changing);writer.exec("INSERT INTO users VALUES('after'); INSERT INTO room_deletions VALUES('after','room',40,0)");assert.equal(reader.prepare('SELECT count(*) n FROM users').get().n,1,'the read snapshot does not mix in concurrent account writes');assert.equal(reader.prepare('SELECT count(*) n FROM room_deletions').get().n,0,'the same snapshot covers deletion boundaries');reader.close();writer.close();
 const invalid=path.join(dir,'invalid.sqlite'),db=new DatabaseSync(invalid);db.close();assert.throws(()=>compare(live,invalid),/REQUIRED_TABLE_MISSING/);
 console.log('PASS restore privacy comparison reports mismatches without personal identifiers or writes');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
