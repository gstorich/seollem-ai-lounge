'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-admin-global-'));Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const db=require('../services/dbService'),limit=require('../services/adminLoginFailures');
try{
 for(let i=0;i<29;i++){const client='synthetic-'+i;assert.equal(limit.blocked(client),false);limit.failure(client);}
 assert.equal(limit.blocked('new-client'),false);limit.failure('synthetic-29');assert.equal(limit.blocked('new-client'),true,'distributed failures must temporarily limit another source');
 db.sql.prepare('UPDATE admin_login_failures SET created_at=?').run(Date.now()-16*60000);assert.equal(limit.blocked('new-client'),false,'global lock expires');
 for(let i=0;i<5;i++)limit.failure('same-client');assert.equal(limit.blocked('same-client'),true);assert.equal(limit.blocked('other-client'),false);limit.success('same-client');assert.equal(limit.blocked('same-client'),false);
 console.log('PASS admin login limits distributed failures, expires lock and preserves per-source limits');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
