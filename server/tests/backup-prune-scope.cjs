'use strict';
const assert=require('node:assert/strict'),store=require('../services/objectStorage'),backup=require('../scripts/backup-store.cjs');
(async()=>{const original={settings:store.settings,list:store.list,remove:store.remove,now:Date.now};try{
 const prefix='synthetic/backups/',deleted=[];store.settings=()=>({prefix:'synthetic'});store.remove=async key=>deleted.push(key);Date.now=()=>Date.parse('2026-11-09T00:00:00Z');
 const old=prefix+'20261031T120000Z-a1b2c3d4/part-000001.azr',daily=prefix+'20261001T180000Z-a1b2c3d4/manifest.azr';
 const preserve=[prefix+'20261102T120000Z-a1b2c3d4/manifest.azr',prefix+'20261020T180000Z-a1b2c3d4/manifest.azr',prefix+'20261001T120000Z-not-backup/manifest.azr',prefix+'20261001T120000Z-a1b2c3d4/unrelated.txt',prefix+'20261340T120000Z-a1b2c3d4/manifest.azr'];
 store.list=async()=>[old,daily,...preserve];let unknown=-1;assert.equal(await backup.prune(n=>{unknown=n}),2);assert.equal(unknown,3);assert.deepEqual(deleted,[old,daily]);
 deleted.length=0;store.list=async()=>[old,'outside/synthetic'];await assert.rejects(backup.prune(),/INVALID_BACKUP_LIST/);assert.deepEqual(deleted,[],'invalid listing cannot result in partial deletion');
 store.list=async()=>[old,old];await assert.rejects(backup.prune(),/INVALID_BACKUP_LIST/);assert.deepEqual(deleted,[]);
 console.log('PASS backup pruning only touches canonical expired backup objects');
 }finally{Object.assign(store,{settings:original.settings,list:original.list,remove:original.remove});Date.now=original.now;}})().catch(e=>{console.error(e);process.exitCode=1});
