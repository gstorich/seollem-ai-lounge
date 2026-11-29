'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const store=require('../services/objectStorage'),backup=require('../scripts/backup-store.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'azit-restore-failure-')),target=path.join(root,'restored.sqlite');
const prefix='synthetic/v1/backups/run/',part=Buffer.from('synthetic part'),hash=crypto.createHash('sha256').update(part).digest('hex');
store.settings=()=>({prefix:'synthetic/v1'});
store.get=async key=>{if(key===prefix+'manifest.azr')return Buffer.from(JSON.stringify({bytes:part.length*2,sha256:'unused',parts:[{key:prefix+'one',bytes:part.length,sha256:hash},{key:prefix+'two',bytes:part.length,sha256:hash}]}));if(key===prefix+'one')return part;throw Error('synthetic network outage');};
(async()=>{try{
 const oldSqlite=process.env.SQLITE_FILE;process.env.SQLITE_FILE=path.join(root,'live.sqlite');
 let remoteReads=0;const originalGet=store.get;store.get=async(...args)=>{remoteReads++;return originalGet(...args)};
 await assert.rejects(backup.restore(prefix+'manifest.azr',target),/RESTORE_TARGET_IN_LIVE_DATABASE_DIRECTORY/);assert.equal(remoteReads,0,'unsafe target is rejected before remote reads');
 const nested=path.join(root,'subdir');fs.mkdirSync(nested);await assert.rejects(backup.restore(prefix+'manifest.azr',path.join(nested,'stage.sqlite')),/RESTORE_TARGET_IN_LIVE_DATABASE_DIRECTORY/);assert.equal(remoteReads,0,'nested live directories must also be rejected before remote reads');
 const link=path.join(os.tmpdir(),'azit-restore-link-'+crypto.randomBytes(8).toString('hex'));fs.symlinkSync(root,link,'dir');
 try{await assert.rejects(backup.restore(prefix+'manifest.azr',path.join(link,'stage.sqlite')),/RESTORE_TARGET_IN_LIVE_DATABASE_DIRECTORY/);}finally{fs.unlinkSync(link);}
 if(oldSqlite===undefined)delete process.env.SQLITE_FILE;else process.env.SQLITE_FILE=oldSqlite;store.get=originalGet;
 const empty=path.join(root,'empty.sqlite');fs.writeFileSync(empty,'');let uploads=0;store.putVerified=async()=>{uploads++;throw Error('unexpected upload');};
 await assert.rejects(backup.upload(empty),/EMPTY_BACKUP/);assert.equal(uploads,0,'empty backup cannot publish a manifest');
 for(const invalid of [{bytes:0,sha256:crypto.createHash('sha256').digest('hex'),parts:[]},{bytes:part.length*2,parts:[{key:prefix+'one',bytes:part.length,sha256:hash},{key:prefix+'one',bytes:part.length,sha256:hash}]},{bytes:part.length+1,parts:[{key:prefix+'one',bytes:part.length,sha256:hash}]}]){
  store.get=async()=>Buffer.from(JSON.stringify(invalid));await assert.rejects(backup.restore(prefix+'manifest.azr',target),/INVALID_BACKUP_MANIFEST/);assert(!fs.existsSync(target));
 }
 const source=path.join(root,'source.sqlite'),fixture=new (require('node:sqlite').DatabaseSync)(source);fixture.exec("PRAGMA journal_mode=WAL; CREATE TABLE example(value TEXT); INSERT INTO example VALUES('synthetic');");fixture.close();const original=fs.readFileSync(source),objects=new Map();
 store.putVerified=async(key,data)=>{objects.set(key,Buffer.from(data));return {sha256:store.hash(data)};};store.get=async key=>objects.get(key);
 const uploaded=await backup.upload(source);store.get=async key=>{assert(!fs.existsSync(target),'unfinished restore must not appear under final name');return objects.get(key);};const restored=await backup.restore(uploaded.key,target);
 assert.equal(restored.verified,true);assert.equal(restored.sqliteIntegrity,'ok');assert.equal(restored.restoreReady,false);assert(restored.pendingChecks.includes('privacy_requests_since_backup'));assert(restored.pendingChecks.includes('external_conversation_archives'));assert.deepEqual(fs.readFileSync(target),original,'WAL-mode snapshot upload and restore remain compatible');for(const suffix of ['-wal','-shm','-journal'])assert(!fs.existsSync(target+suffix),'read-only validation creates no sidecars');fs.unlinkSync(target);
 store.get=async key=>{if(key!==uploaded.key&&!fs.existsSync(target))fs.writeFileSync(target,'created by another process');return objects.get(key);};
 await assert.rejects(backup.restore(uploaded.key,target),e=>e.code==='EEXIST');assert.equal(fs.readFileSync(target,'utf8'),'created by another process','concurrent destination must never be overwritten');fs.unlinkSync(target);
 store.get=async key=>objects.get(key);
 const corrupt=path.join(root,'corrupt.sqlite');fs.writeFileSync(corrupt,'invalid sqlite data');const corruptUpload=await backup.upload(corrupt);
 await assert.rejects(backup.restore(corruptUpload.key,target),/RESTORE_SQLITE_INTEGRITY_FAILED/);assert(!fs.existsSync(target),'matching checksum alone cannot publish an invalid database');
 store.get=async key=>{if(key===prefix+'manifest.azr')return Buffer.from(JSON.stringify({bytes:part.length*2,sha256:'unused',parts:[{key:prefix+'one',bytes:part.length,sha256:hash},{key:prefix+'two',bytes:part.length,sha256:hash}]}));if(key===prefix+'one')return part;throw Error('synthetic network outage');};
 await assert.rejects(backup.restore(prefix+'manifest.azr',target));assert(!fs.existsSync(target),'failed mid-restore must not leave a partial file that looks complete');
 store.get=async key=>key===prefix+'manifest.azr'?Buffer.from(JSON.stringify({bytes:part.length*2,sha256:'bad-checksum',parts:[{key:prefix+'one',bytes:part.length,sha256:hash},{key:prefix+'two',bytes:part.length,sha256:hash}]})):part;
 await assert.rejects(backup.restore(prefix+'manifest.azr',target),/BACKUP_CHECKSUM/);assert(!fs.existsSync(target),'checksum failure must remove output');
 fs.writeFileSync(target,'existing');await assert.rejects(backup.restore(prefix+'manifest.azr',target));assert.equal(fs.readFileSync(target,'utf8'),'existing','existing destination must never be overwritten or deleted');
 fs.unlinkSync(target);
 for(const suffix of ['-wal','-shm','-journal']){const sidecar=target+suffix;fs.writeFileSync(sidecar,'do-not-touch');await assert.rejects(backup.restore(prefix+'manifest.azr',target),/RESTORE_SIDECAR_EXISTS/);assert(!fs.existsSync(target));assert.equal(fs.readFileSync(sidecar,'utf8'),'do-not-touch');fs.unlinkSync(sidecar);}
 store.get=async key=>{if(key===prefix+'manifest.azr')return Buffer.from(JSON.stringify({bytes:part.length,sha256:hash,parts:[{key:prefix+'one',bytes:part.length,sha256:hash}]}));fs.writeFileSync(target+'-wal','concurrent');return part;};
 await assert.rejects(backup.restore(prefix+'manifest.azr',target),/RESTORE_SIDECAR_EXISTS/);assert(!fs.existsSync(target),'newly created partial restore is removed');assert.equal(fs.readFileSync(target+'-wal','utf8'),'concurrent','sidecar is not removed');
 assert(!fs.readdirSync(root).some(name=>name.startsWith('.azit-restore-')),'temporary restore files must be removed');
 console.log('PASS backup restore: interrupted output removed and existing destination preserved');
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
