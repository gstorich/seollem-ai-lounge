'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {run}=require('../../ops/oci/sanitize-acquisition.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-history-cleanup-')),file=path.join(dir,'test.sqlite');
try{
 let db=new DatabaseSync(file);db.exec('CREATE TABLE site_visits(id TEXT PRIMARY KEY, referrer TEXT, landing_path TEXT, utm_source TEXT, utm_campaign TEXT); CREATE TABLE user_acquisitions(user_id TEXT PRIMARY KEY, referrer TEXT, landing_path TEXT, utm_source TEXT, utm_campaign TEXT); CREATE TABLE users(id TEXT PRIMARY KEY,data TEXT)');
 const ref='https://search.example/path?q=SECRET#SECRET',landing='/?utm_campaign=campaign&token=SECRET';
 db.prepare('INSERT INTO site_visits VALUES(?,?,?,?,?)').run('a',ref,landing,'google','campaign');
 db.prepare('INSERT INTO user_acquisitions VALUES(?,?,?,?,?)').run('a',ref,landing,'google','campaign');
 db.prepare('INSERT INTO users VALUES(?,?)').run('a',JSON.stringify({id:'a',hearts:23.5,savedRooms:{test:{messages:[{id:'x',text:'unrelated'}]}},acquisition:{source:'google',campaign:'campaign',referrer:ref,landingPath:landing}}));db.close();
 assert.deepEqual(run(file),{siteVisits:1,acquisitions:1,accounts:1});
 db=new DatabaseSync(file,{readOnly:true});assert.equal(db.prepare('SELECT referrer FROM site_visits').get().referrer,ref,'dry run must not mutate');db.close();
 assert.deepEqual(run(file,true),{siteVisits:1,acquisitions:1,accounts:1});
 db=new DatabaseSync(file,{readOnly:true});for(const table of ['site_visits','user_acquisitions']){const r=db.prepare('SELECT * FROM '+table).get();assert.equal(r.referrer,'https://search.example/');assert.equal(r.landing_path,'/');assert.equal(r.utm_source,'google');assert.equal(r.utm_campaign,'campaign');}
 const user=JSON.parse(db.prepare('SELECT data FROM users').get().data);assert.equal(user.hearts,23.5);assert.equal(user.savedRooms.test.messages[0].text,'unrelated');assert.equal(user.acquisition.referrer,'https://search.example/');assert.equal(user.acquisition.landingPath,'/');db.close();
 assert.deepEqual(run(file),{siteVisits:0,acquisitions:0,accounts:0},'repeat must be idempotent');
 console.log('PASS historical sanitization: dry run, minimal changes, campaign and unrelated account state retained, idempotence');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
