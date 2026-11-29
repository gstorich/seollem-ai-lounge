'use strict';
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const fs=require('node:fs'),path=require('node:path'),config=require('../config');
const runFile=promisify(execFile);
const units={backup:{service:'seollem-backup.service',timer:'seollem-backup.timer',maxAgeMs:8*60*60*1000},archive:{service:'seollem-archive.service',timer:'seollem-archive.timer',maxAgeMs:20*60*1000}};
async function systemctl(unit){const {stdout}=await runFile('/usr/bin/systemctl',['show',unit,'-p','ActiveState','-p','Result','-p','ExecMainExitTimestamp'],{timeout:2500,maxBuffer:8192,env:{PATH:'/usr/bin:/bin',LC_ALL:'C',TZ:'UTC'}});return stdout;}
function parse(text){const result={};for(const line of String(text).split('\n')){const i=line.indexOf('=');if(i>0)result[line.slice(0,i)]=line.slice(i+1);}return result;}
async function inspect(run=systemctl,now=Date.now()){
 const entries=await Promise.all(Object.entries(units).map(async([name,unit])=>{
  try{
   const [s,t]=await Promise.all([run(unit.service),run(unit.timer)]),service=parse(s),timer=parse(t);
   const timestamp=service.ExecMainExitTimestamp&&service.ExecMainExitTimestamp!=='n/a'?Date.parse(service.ExecMainExitTimestamp):NaN;
   const valid=Number.isFinite(timestamp)&&timestamp<=now+60000;
   let state='unknown';
   if(timer.ActiveState!=='active')state=timer.ActiveState?'timer_inactive':'unknown';
   else if(service.ActiveState==='activating')state='running';
   else if(service.Result&&service.Result!=='success')state='failed';
   else if(service.Result==='success'&&valid)state=now-timestamp>unit.maxAgeMs?'stale':'ok';
   return [name,{state,lastResult:service.Result||null,lastCompletedAt:valid?new Date(timestamp).toISOString():null,timerActive:timer.ActiveState?timer.ActiveState==='active':null}];
  }catch{return [name,{state:'unknown',lastResult:null,lastCompletedAt:null,timerActive:null}];}
 }));
 return Object.fromEntries(entries);
}
async function inspectDisks(stat=fs.promises.statfs,paths={database:path.dirname(config.sqliteFile),backup:'/var/backups/seollem-ai-lounge'}){
 const entries=await Promise.all(Object.entries(paths).map(async([name,dir])=>{
  try{
   const s=await stat(dir),total=Number(s.blocks)*Number(s.bsize),free=Number(s.bavail)*Number(s.bsize);
   if(!Number.isSafeInteger(total)||!Number.isSafeInteger(free)||total<=0||free<0||free>total)throw Error('INVALID_DISK_STATS');
   // This volume is shared with backups and release files. Warn before their
   // growth leaves too little room for a snapshot or rollback.
   const usedPercent=(1-free/total)*100,state=usedPercent>=90?'critical':usedPercent>=80?'warning':'ok';
   return [name,{state,totalBytes:total,availableBytes:free,usedPercent:Math.round(usedPercent*10)/10}];
  }catch{return [name,{state:'unknown',totalBytes:null,availableBytes:null,usedPercent:null}];}
 }));
 return Object.fromEntries(entries);
}
async function inspectBackupRetention(read=fs.promises.readFile,now=Date.now()){
 try{
  const text=await read('/var/backups/azit-backup-status/status.json','utf8');
  if(typeof text!=='string'||text.length>4096)throw Error('INVALID_STATUS');
  const value=JSON.parse(text),at=Date.parse(value.at),local=value.unrecognizedLocalFiles,remote=value.unrecognizedRemoteObjects;
  if(!Number.isFinite(at)||at>now+60000||!Number.isSafeInteger(local)||local<0||!(remote===null||(Number.isSafeInteger(remote)&&remote>=0)))throw Error('INVALID_STATUS');
  return {state:now-at>units.backup.maxAgeMs?'stale':remote===null?'unknown':local||remote?'review':'ok',checkedAt:new Date(at).toISOString(),localFiles:local,remoteObjects:remote};
 }catch{return {state:'unknown',checkedAt:null,localFiles:null,remoteObjects:null};}
}
module.exports={inspect,inspectDisks,inspectBackupRetention};
