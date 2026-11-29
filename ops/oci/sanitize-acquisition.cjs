#!/usr/bin/env node
'use strict';
// Dry-run by default. Run only on an explicitly supplied database and after an
// independently verified backup. No identifiers or field contents are printed.
const {DatabaseSync}=require('node:sqlite');
const paths=new Set(['/','/guide','/about','/brand','/support','/privacy','/terms','/refund','/products','/verification','/billing','/safety','/policies']);
function safeReferrer(value){if(!value||typeof value!=='string')return null;try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.origin+'/':null;}catch{return null;}}
function safeLanding(value){if(!value||typeof value!=='string'||!value.startsWith('/')||value.startsWith('//'))return null;try{const u=new URL(value,'https://azitchat.com');return u.origin==='https://azitchat.com'&&paths.has(u.pathname)?u.pathname:null;}catch{return null;}}
function run(file,apply=false){
 if(!file||typeof file!=='string')throw Error('database path required');
 const db=new DatabaseSync(file,{readOnly:!apply,timeout:5000});
 let begun=false;const counts={siteVisits:0,acquisitions:0,accounts:0};
 try{
  if(apply){db.exec('BEGIN IMMEDIATE');begun=true;}
  for(const [table,key] of [['site_visits','siteVisits'],['user_acquisitions','acquisitions']]){
   const rows=db.prepare(`SELECT rowid,referrer,landing_path FROM ${table}`).all();
   const update=apply?db.prepare(`UPDATE ${table} SET referrer=?,landing_path=? WHERE rowid=?`):null;
   for(const row of rows){const ref=safeReferrer(row.referrer),land=safeLanding(row.landing_path);if(ref!==row.referrer||land!==row.landing_path){counts[key]++;if(update)update.run(ref,land,row.rowid);}}
  }
  const users=db.prepare("SELECT rowid,data FROM users WHERE json_type(data,'$.acquisition')='object'").all();
  const updateUser=apply?db.prepare('UPDATE users SET data=json_set(data,?,?) WHERE rowid=?'):null;
  for(const row of users){const data=JSON.parse(row.data),a=data.acquisition;let changed=false;
   for(const [key,sanitize] of [['referrer',safeReferrer],['landingPath',safeLanding]])if(Object.hasOwn(a,key)){const v=sanitize(a[key]);if(v!==a[key]){changed=true;if(updateUser)updateUser.run('$.acquisition.'+key,v,row.rowid);}}
   if(changed)counts.accounts++;
  }
  if(begun){db.exec('COMMIT');begun=false;}
  return counts;
 }catch(e){if(begun)db.exec('ROLLBACK');throw e;}finally{db.close();}
}
if(require.main===module){const args=process.argv.slice(2);if(!args[0]||args.some(x=>x.startsWith('--')&&x!=='--apply')){console.error('Usage: node sanitize-acquisition.cjs DATABASE [--apply]');process.exitCode=2;}else{try{console.log(JSON.stringify({mode:args.includes('--apply')?'apply':'dry-run',counts:run(args[0],args.includes('--apply'))}));}catch(e){console.error('Sanitization failed; inspect the database and restore from backup if necessary.');process.exitCode=1;}}}
module.exports={run};
