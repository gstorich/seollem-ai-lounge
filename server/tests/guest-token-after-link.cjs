'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-guest-token-'));Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const db=require('../services/dbService');require('../services/operationsService');require('../services/journeyService');
const {generateToken,requireAuth,optionalAuth}=require('../middleware/auth');
function invoke(middleware,token){let status=200,next=false;const req={headers:{authorization:'Bearer '+token}},res={status(n){status=n;return this;},json(){return this;}};middleware(req,res,()=>{next=true;});return {status,next,user:req.user};}
try{
 db.createUser({id:'synthetic-guest'});const old=generateToken({userId:'synthetic-guest'});assert.equal(invoke(requireAuth,old).next,true);
 const linked=db.linkPhone('synthetic-guest','01000000001').user;assert.equal(db.resolveUserId('synthetic-guest'),linked.id,'data alias still resolves for migration');assert.equal(db.getUser('synthetic-guest'),null,'authentication lookup must not resolve data aliases');
 assert.equal(invoke(requireAuth,old).status,401,'old guest credential must not inherit member access');assert.equal(invoke(optionalAuth,old).user,undefined,'optional authentication must not restore from old credential');
 const member=generateToken({userId:linked.id});assert.equal(invoke(requireAuth,member).user.id,linked.id);assert.equal(invoke(optionalAuth,member).user.id,linked.id);
 console.log('PASS pre-link guest token cannot authenticate as linked account; issued member token works');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
