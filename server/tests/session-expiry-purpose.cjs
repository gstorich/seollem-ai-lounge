'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-session-expiry-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json')});
const jwt=require('jsonwebtoken'),config=require('../config'),db=require('../services/dbService'),auth=require('../middleware/auth');
try{
 db.createUser({id:'fixture-user'});
 const check=token=>{let status=200,passed=false;const req={headers:{authorization:'Bearer '+token}},res={status(n){status=n;return this},json(){return this}};auth.requireAuth(req,res,()=>{passed=true});return {status,passed};};
 assert.equal(check(auth.generateToken({userId:'fixture-user'})).passed,true,'current session remains valid');
 assert.equal(check(jwt.sign({userId:'fixture-user'},config.jwtSecret,{expiresIn:'30d'})).passed,true,'legacy session with expiry remains valid');
 assert.equal(check(jwt.sign({userId:'fixture-user'},config.jwtSecret)).status,401,'sessions without expiry must fail');
 assert.equal(check(jwt.sign({userId:'fixture-user'},config.jwtSecret,{expiresIn:-1})).status,401,'expired session must fail');
 assert.equal(check(jwt.sign({userId:'fixture-user'},config.jwtSecret,{audience:'azit-guest-recovery',expiresIn:'1h'})).status,401,'recovery token cannot be used as an API session');
 assert.equal(check(jwt.sign({userId:'fixture-user',role:'admin'},config.jwtSecret,{expiresIn:'1h'})).status,401,'role-bearing tokens cannot be used as customer sessions');
 console.log('PASS customer session: expiry required, current and expiring legacy tokens accepted, other purposes rejected');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
