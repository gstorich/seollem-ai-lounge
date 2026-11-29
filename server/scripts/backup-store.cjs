const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
require('dotenv').config({path:process.env.AZIT_STORAGE_ENV||'/etc/seollem-ai-lounge/storage.env',quiet:true});
const store=require('../services/objectStorage');
function canonicalDirectory(dir){try{return fs.realpathSync(dir);}catch(e){if(e.code==='ENOENT')return path.resolve(dir);throw e;}}
function rejectLiveRestoreTarget(target){
 if(typeof target!=='string'||!target.trim())throw Error('INVALID_RESTORE_TARGET');
 const parent=canonicalDirectory(path.dirname(path.resolve(target)));
 // Always stage outside the live DB directory, even if its DB is missing.
 // A missing production file must not make an unchecked restore publishable.
 const protectedDirs=[canonicalDirectory('/var/lib/seollem-ai-lounge')];
 if(process.env.SQLITE_FILE)protectedDirs.push(canonicalDirectory(path.dirname(path.resolve(process.env.SQLITE_FILE))));
 if(protectedDirs.some(dir=>{const relative=path.relative(dir,parent);return relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative));}))throw Error('RESTORE_TARGET_IN_LIVE_DATABASE_DIRECTORY');
}
async function rejectRestoreSidecars(target){
 for(const suffix of ['-wal','-shm','-journal']){
  try{await fsp.lstat(target+suffix);throw Error('RESTORE_SIDECAR_EXISTS');}
  catch(error){if(error.code!=='ENOENT')throw error;}
 }
}
async function upload(file){const stamp=new Date().toISOString().replace(/[:-]|\.\d{3}/g,''),prefix=store.settings().prefix+'/backups/'+stamp+'-'+crypto.randomBytes(4).toString('hex'),handle=await fsp.open(file,'r'),parts=[],whole=crypto.createHash('sha256');let position=0;
 try{for(let n=0;;n++){const buffer=Buffer.alloc(8*1024*1024),{bytesRead}=await handle.read(buffer,0,buffer.length,position);if(!bytesRead)break;const bytes=buffer.subarray(0,bytesRead);whole.update(bytes);const key=prefix+'/part-'+String(n).padStart(6,'0')+'.azr';const result=await store.putVerified(key,bytes);parts.push({key,bytes:bytesRead,sha256:result.sha256});position+=bytesRead;}}finally{await handle.close();}
 if(!position)throw Error('EMPTY_BACKUP');
 const manifest={version:1,createdAt:new Date().toISOString(),bytes:position,sha256:whole.digest('hex'),parts};const key=prefix+'/manifest.azr';await store.putVerified(key,Buffer.from(JSON.stringify(manifest)));return {key,bytes:position,parts:parts.length};}
async function restore(key,target){
 rejectLiveRestoreTarget(target);
 const prefix=store.settings().prefix+'/backups/';
 if(!key.startsWith(prefix)||!key.endsWith('/manifest.azr'))throw Error('INVALID_BACKUP_KEY');
 const m=JSON.parse((await store.get(key)).toString());
 if(!m||!Array.isArray(m.parts)||!m.parts.length||!Number.isSafeInteger(m.bytes)||m.bytes<=0)throw Error('INVALID_BACKUP_MANIFEST');
 const keys=new Set();let declaredBytes=0;
 for(const part of m.parts){
  if(!part||typeof part.key!=='string'||keys.has(part.key)||!Number.isSafeInteger(part.bytes)||part.bytes<=0||typeof part.sha256!=='string')throw Error('INVALID_BACKUP_MANIFEST');
  keys.add(part.key);declaredBytes+=part.bytes;
  if(!Number.isSafeInteger(declaredBytes)||declaredBytes>m.bytes)throw Error('INVALID_BACKUP_MANIFEST');
 }
 if(declaredBytes!==m.bytes)throw Error('INVALID_BACKUP_MANIFEST');
 await rejectRestoreSidecars(target);
 // Keep incomplete output under an unpredictable name in the same directory.
 // A hard link publishes it atomically and refuses to replace a destination.
 const temp=path.join(path.dirname(target),'.azit-restore-'+crypto.randomBytes(16).toString('hex'));
 const handle=await fsp.open(temp,'wx',0o600),whole=crypto.createHash('sha256');
 let bytes=0,closed=false;
 try{
  for(const part of m.parts){
   if(!part.key.startsWith(key.slice(0,key.lastIndexOf('/')+1)))throw Error('INVALID_BACKUP_PART');
   const data=await store.get(part.key);
   if(data.length!==part.bytes||store.hash(data)!==part.sha256)throw Error('BACKUP_PART_CHECKSUM');
   whole.update(data);await handle.writeFile(data);bytes+=data.length;
  }
  if(bytes!==m.bytes||whole.digest('hex')!==m.sha256)throw Error('BACKUP_CHECKSUM');
  // A different process may have created sidecars during the download. Never
  // publish this copy as verified in that case; do not touch those files.
  await rejectRestoreSidecars(target);
  await handle.sync();await handle.close();closed=true;
  // A matching checksum proves transfer fidelity, not that the bytes form an
  // intact SQLite database. Verify before publishing the restore as complete.
  const {DatabaseSync}=require('node:sqlite');let restored;
  try{
   // The published snapshot is self-contained. Immutable mode avoids SQLite
   // creating -wal/-shm files solely because the snapshot uses WAL mode.
   restored=new DatabaseSync(require('node:url').pathToFileURL(temp).href+'?immutable=1',{readOnly:true});
   restored.exec('PRAGMA query_only=ON');
   const checks=restored.prepare('PRAGMA integrity_check').all();
   if(checks.length!==1||checks[0].integrity_check!=='ok')throw Error('RESTORE_SQLITE_INTEGRITY_FAILED');
  }catch(error){throw Error('RESTORE_SQLITE_INTEGRITY_FAILED',{cause:error});}
  finally{restored?.close();}
  await rejectRestoreSidecars(target);
  await fsp.link(temp,target);
  // Transfer and SQLite checks do not establish that a snapshot is safe to
  // publish: newer privacy requests and external archives need review too.
  return {bytes,verified:true,sqliteIntegrity:'ok',restoreReady:false,
   pendingChecks:['privacy_requests_since_backup','room_deletions_and_account_changes_since_backup','external_conversation_archives','restoration_and_access_controls']};
 }finally{
  if(!closed)try{await handle.close();}catch{}
  try{await fsp.unlink(temp);}catch(error){if(error.code!=='ENOENT')throw Error('BACKUP_PARTIAL_CLEANUP_FAILED',{cause:error});}
 }
}
async function prune(onRetained=()=>{}){
 const prefix=store.settings().prefix+'/backups/',keys=await store.list(prefix),now=Date.now();let removed=0,retainedUnknown=0;
 if(!Array.isArray(keys)||new Set(keys).size!==keys.length||keys.some(key=>typeof key!=='string'||!key.startsWith(prefix)))throw Error('INVALID_BACKUP_LIST');
 for(const key of keys){
  // Only objects generated by upload() are eligible. Preserve unknown files,
  // malformed dates, and other prefixes for explicit operator review.
  const match=/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-[a-f0-9]{8}\/(?:manifest\.azr|part-\d{6}\.azr)$/.exec(key.slice(prefix.length));
  if(!match){retainedUnknown++;continue;}
  const at=Date.UTC(+match[1],+match[2]-1,+match[3],+match[4],+match[5],+match[6]);
  const stamp=match.slice(1,4).join('')+'T'+match.slice(4,7).join('')+'Z';
  if(!Number.isFinite(at)||new Date(at).toISOString().replace(/[:-]|\.\d{3}/g,'')!==stamp){retainedUnknown++;continue;}
  const age=(now-at)/86400000;
  if(age>(+match[4]===18?30:7)){await store.remove(key);removed++;}
 }
 onRetained(retainedUnknown);return removed;
}
module.exports={upload,restore,prune};
if(require.main===module)(async()=>{const [command,arg,target]=process.argv.slice(2);if(command==='upload'){const result=await upload(arg);let retainedUnknown=0;const removed=await prune(n=>{retainedUnknown=n});console.log(JSON.stringify({...result,removed,retainedUnknown}));}else if(command==='restore')console.log(JSON.stringify(await restore(arg,target)));else throw Error('Expected upload or restore');})().catch(e=>{console.error('Backup storage failed:',e.message);process.exitCode=1;});
