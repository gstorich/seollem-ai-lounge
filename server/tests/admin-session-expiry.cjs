'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-admin-expiry-'));
const salt=crypto.randomBytes(16).toString('hex');
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json'),ADMIN_PASSWORD_HASH:salt+':'+crypto.scryptSync('isolated-password',salt,64).toString('hex')});
const jwt=require('jsonwebtoken'),config=require('../config'),db=require('../services/dbService'),admin=require('../middleware/admin');
try{
 const claims={role:'admin',version:admin.passwordVersion()};
 const token=(extra,options={})=>jwt.sign({...claims,...extra},config.jwtSecret,{audience:'azit-admin',...options});
 const check=t=>admin.adminSession({headers:{cookie:admin.cookieName+'='+t}});
 assert(check(token({},{expiresIn:'1h'})),'normal expiring session remains valid');
 assert.equal(check(token({})),null,'missing expiration must fail');
 assert.equal(check(token({},{expiresIn:-1})),null,'expired session must fail');
 assert.equal(check(token({exp:Date.now()/1000+3600})),null,'fractional expiration must fail');
 console.log('PASS admin session requires integer expiry while preserving normal login');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
