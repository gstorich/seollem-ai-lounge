'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),express=require('express');
function fake(name,exports){const p=require.resolve('../'+name);require.cache[p]={id:p,filename:p,loaded:true,exports};}
let receipt={success:false,error:'ADULT_VERIFICATION_REQUIRED',characterId:'char1',kind:'chat'},adult=false,calls=[];
const db={getChatRequest:(id,key)=>key==='blocked'?receipt:null,getUser:()=>({}),isRoomDeleted:()=>false};
fake('services/dbService',db);fake('services/characterService',{getCharacterById:id=>id==='char1'?{id}:null,isPublished:()=>true});
fake('services/generatedTurn',async(req,res,value)=>{calls.push(value);return res.json({success:true,costDeducted:0});});
fake('services/legalService',{requireAcceptance:(req,res,next)=>next()});fake('middleware/auth',{requireAuth:(req,res,next)=>{req.user={id:'u1'};next();}});
fake('services/aiReports',{isHeld:()=>false});fake('services/contentAccess',{verifiedAdult:()=>adult});fake('services/roomReceipt',{isCurrent:()=>true});
const app=express();app.use(express.json());app.use('/chat',require('../routes/chat'));
(async()=>{const server=app.listen(0,'127.0.0.1');try{await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port+'/chat/general-continue';
 const messageId='redirect_'+crypto.createHash('sha256').update('char1|blocked').digest('hex');
 async function post(body){let r=await fetch(base,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}}
 let r=await post({characterId:'char1',sourceRequestId:'blocked',messageId});assert.equal(r.status,200);assert.equal(calls.length,1);assert.equal(calls[0].kind,'proactive');assert.equal(calls[0].cost,0);assert(calls[0].message.includes('차단된 메시지 내용은 모릅니다'));
 r=await post({characterId:'char1',sourceRequestId:'blocked',messageId:'redirect_fake'});assert.equal(r.status,400);
 receipt={success:false,error:'CONTENT_NOT_ALLOWED',characterId:'char1',kind:'chat'};r=await post({characterId:'char1',sourceRequestId:'blocked',messageId});assert.equal(r.status,409);
 receipt={success:false,error:'ADULT_VERIFICATION_REQUIRED',characterId:'char1',kind:'chat'};adult=true;r=await post({characterId:'char1',sourceRequestId:'blocked',messageId});assert.equal(r.status,409);assert.equal(calls.length,1);
 console.log('PASS general continuation: bound to blocked turn and room, no blocked content, no charge, deterministic replay and verified-state check');
 }finally{server.close();}})().catch(e=>{console.error(e);process.exitCode=1});
