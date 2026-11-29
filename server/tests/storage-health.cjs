'use strict';
const assert=require('node:assert/strict'),{inspect,inspectDisks,inspectBackupRetention}=require('../services/storageHealth');
const now=Date.parse('2026-11-09T01:00:00Z');
function run(service,timer){return async unit=>unit.endsWith('.timer')?timer:service;}
const svc=(result,time,state='inactive')=>`Result=${result}\nExecMainExitTimestamp=${time}\nActiveState=${state}\n`;
(async()=>{
 let v=await inspect(run(svc('success','Mon 2026-11-09 00:55:00 UTC'),'ActiveState=active\n'),now);assert.equal(v.backup.state,'ok');assert.equal(v.archive.state,'ok');assert.equal(v.archive.lastCompletedAt,'2026-11-09T00:55:00.000Z');
 v=await inspect(run(svc('success','Sun 2026-11-08 16:00:00 UTC'),'ActiveState=active\n'),now);assert.equal(v.backup.state,'stale');assert.equal(v.archive.state,'stale');
 v=await inspect(run(svc('exit-code','Mon 2026-11-09 00:55:00 UTC'),'ActiveState=active\n'),now);assert.equal(v.archive.state,'failed');
 v=await inspect(run(svc('success','n/a','activating'),'ActiveState=active\n'),now);assert.equal(v.archive.state,'running');
 v=await inspect(run(svc('success','n/a'),'ActiveState=inactive\n'),now);assert.equal(v.backup.state,'timer_inactive');
 v=await inspect(run(svc('success','invalid'),'ActiveState=active\n'),now);assert.equal(v.backup.state,'unknown');assert.equal(v.backup.lastCompletedAt,null);
 v=await inspect(async()=>{throw Error('unavailable');},now);assert.equal(v.backup.state,'unknown');assert.equal(v.backup.timerActive,null);
 let disks=await inspectDisks(async dir=>({blocks:100,bavail:dir==='db'?20:4,bsize:1024}),{database:'db',backup:'backup'});assert.equal(disks.database.state,'warning');assert.equal(disks.database.usedPercent,80);assert.equal(disks.backup.state,'critical');
 disks=await inspectDisks(async dir=>({blocks:100,bavail:dir==='db'?21:10,bsize:1024}),{database:'db',backup:'backup'});assert.equal(disks.database.state,'ok');assert.equal(disks.backup.state,'critical');
 disks=await inspectDisks(async dir=>{if(dir==='db')throw Error('no access');return {blocks:100,bavail:14,bsize:1024};},{database:'db',backup:'backup'});assert.equal(disks.database.state,'unknown');assert.equal(disks.database.availableBytes,null);assert.equal(disks.backup.state,'warning');
 disks=await inspectDisks(async()=>({blocks:0,bavail:0,bsize:1024}),{database:'db'});assert.equal(disks.database.state,'unknown');
 const visited=[];await inspectDisks(async dir=>{visited.push(dir);return {blocks:100,bavail:20,bsize:1024};});assert(visited.includes('/var/backups/seollem-ai-lounge'),'inspect the actual backup mount rather than its parent');
 const marker=(at,local,remote)=>async()=>JSON.stringify({at,unrecognizedLocalFiles:local,unrecognizedRemoteObjects:remote});
 assert.equal((await inspectBackupRetention(marker('2026-11-09T00:55:00Z',0,0),now)).state,'ok');
 assert.equal((await inspectBackupRetention(marker('2026-11-09T00:55:00Z',1,0),now)).state,'review');
 assert.equal((await inspectBackupRetention(marker('2026-11-09T00:55:00Z',0,null),now)).state,'unknown');
 assert.equal((await inspectBackupRetention(marker('2026-11-08T00:00:00Z',1,0),now)).state,'stale');
 assert.equal((await inspectBackupRetention(marker('2026-11-10T00:00:00Z',0,0),now)).state,'unknown');
 assert.equal((await inspectBackupRetention(async()=>{throw Error('missing')},now)).state,'unknown');
 console.log('PASS storage health distinguishes healthy, stale, failed, running, disabled and unknown');
})().catch(e=>{console.error(e);process.exitCode=1;});
