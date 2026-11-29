'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-catalog-conflict-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),AZIT_ARCHIVE_KEY:crypto.randomBytes(32).toString('hex')});
const db=require('../services/dbService'),storage=require('../services/objectStorage'),archive=require('../services/conversationArchive');
storage.configured=()=>true;let writes=0,inject=false;storage.putVerified=async(k,b)=>{writes++;if(inject)db.sql.prepare('INSERT INTO archive_objects VALUES(?,?,?,?)').run(k,'wrong',1,1);return {sha256:storage.hash(b)};};
(async()=>{try{
 db.createUser({id:'synthetic'});db.appendMessages('synthetic','room',[{id:'message',sender:'user',text:'synthetic',createdAt:100}]);archive.initialize();
 const rows=db.sql.prepare('SELECT * FROM conversation_messages ORDER BY rowid').all(),bytes=Buffer.from(JSON.stringify({version:2,messages:rows})),key=storage.settings().prefix+'/conversations/batches/'+storage.hash(bytes)+'.azr';
 db.sql.prepare('INSERT INTO archive_objects VALUES(?,?,?,?)').run(key,'wrong',rows.length,1);
 await assert.rejects(archive.archiveBatch(),/ARCHIVE_CATALOG_CONFLICT/);assert.equal(writes,0,'known conflict must abort before upload');
 db.sql.prepare('DELETE FROM archive_objects WHERE object_key=?').run(key);inject=true;
 await assert.rejects(archive.archiveBatch(),/ARCHIVE_CATALOG_CONFLICT/);assert.equal(db.sql.prepare('SELECT count(*) n FROM archive_message_refs').get().n,0,'concurrent catalog conflict cannot create references');
 db.sql.prepare('DELETE FROM archive_objects WHERE object_key=?').run(key);inject=false;assert.equal(await archive.archiveBatch(),1,'retry succeeds with consistent catalog');
 console.log('PASS archive rejects catalog conflicts before upload and before reference creation');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
