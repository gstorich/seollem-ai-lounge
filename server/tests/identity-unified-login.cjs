const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-identity-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'data.json'),PORTONE_MODE:'test',PORTONE_IDENTITY_PROVIDER:'INICIS_UNIFIED',PORTONE_IDENTITY_MID:'test-mid',PORTONE_IDENTITY_ENABLED:'true',PORTONE_STORE_ID:'test-store',PORTONE_IDENTITY_CHANNEL_KEY:'test-channel',PORTONE_V2_API_SECRET:'test-secret'});
const db=require('../services/dbService'),identity=require('../services/identityService');
let response;global.fetch=async()=>Response.json(response);
function proof(req,phone,birth='1990-01-01'){return {id:req.identityVerificationId,status:'VERIFIED',channel:{key:'test-channel',pgProvider:'INICIS_UNIFIED',pgMerchantId:'test-mid',type:'TEST'},verifiedCustomer:{phoneNumber:phone,birthDate:birth}};}
test('guest verification joins existing account without losing wallet and cannot be replayed into another account',async()=>{
 const member=db.createUser({id:'01000001234',phone:'01000001234',hearts:50});const guest=db.createUser({id:'guest-test',hearts:10});const request=identity.create(guest);response=proof(request,member.phone);const result=await identity.complete(guest,request.identityVerificationId);assert.equal(result.isAdult,true);assert.equal(db.getUser(member.id).hearts,50);assert.equal(db.resolveUserId(guest.id),member.id);assert.equal((await identity.complete(db.getUser(member.id),request.identityVerificationId)).verified,true);const other=db.createUser({id:'guest-other',hearts:0});await assert.rejects(identity.complete(other,request.identityVerificationId),/IDENTITY_NOT_FOUND/);
});
test('unverified result never binds phone and underage does not get adult access',async()=>{
 const g=db.createUser({id:'guest-second',hearts:0});let req=identity.create(g);response=proof(req,'01000001235');response.status='FAILED';await assert.rejects(identity.complete(g,req.identityVerificationId),/IDENTITY_MISMATCH/);assert.equal(db.getUser(g.id).phone,null);response=proof(req,'01000001235','2020-01-01');assert.equal((await identity.complete(g,req.identityVerificationId)).isAdult,false);assert.equal(db.getUser(db.resolveUserId(g.id)).phone,'01000001235');
});
process.on('exit',()=>{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});});
