'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-export-pressure-'));Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const db=require('../services/dbService'),{write}=require('../services/accountExport');
function response(){const r=new EventEmitter();r.destroyed=false;r.write=()=>false;return r;}
(async()=>{try{
 let r=response(),p=write(r,'synthetic',1000);r.emit('drain');await p;assert.equal(r.listenerCount('close'),0);
 r=response();p=write(r,'synthetic',1000);r.emit('close');await assert.rejects(p,/EXPORT_DISCONNECTED/);assert.equal(r.listenerCount('drain'),0);
 r=response();const keepAlive=setTimeout(()=>{},100);await assert.rejects(write(r,'synthetic',10),/EXPORT_BACKPRESSURE_TIMEOUT/);clearTimeout(keepAlive);assert.equal(r.listenerCount('drain'),0);assert.equal(r.listenerCount('close'),0);assert.equal(r.listenerCount('error'),0);
 r=response();r.write=()=>true;await write(r,'synthetic',10);
 console.log('PASS stalled export backpressure times out, while active and disconnected writes clean up listeners');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
