'use strict';
const assert=require('node:assert/strict'),express=require('express');
const opsPath=require.resolve('../services/operationsService'),authPath=require.resolve('../middleware/auth');
let writes=0,mode='tracking-fails';
require.cache[opsPath]={id:opsPath,filename:opsPath,loaded:true,exports:{categoryList:['privacy_delete'],createTicket(){if(mode==='write-fails')throw Error('sensitive database details');writes++;return {id:'fixture'};},track(){throw Error('private telemetry detail');},reply(){throw Error('sensitive reply error');}}};
require.cache[authPath]={id:authPath,filename:authPath,loaded:true,exports:{requireAuth:(req,res,next)=>{req.user={id:'fixture',phone:false};next();}}};
const app=express();app.use(express.json());app.use('/support',require('../routes/support'));const server=app.listen(0,'127.0.0.1',async()=>{try{
 const base=`http://127.0.0.1:${server.address().port}/support`;
 const send=async(url,body)=>{const r=await fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 const good=await send('/tickets',{category:'privacy_delete',subject:'test',body:'test'});assert.equal(good.status,201);assert.equal(good.data.success,true);assert.equal(writes,1);
 mode='write-fails';const bad=await send('/tickets',{category:'privacy_delete',subject:'test',body:'test'});assert.equal(bad.status,500);assert(!JSON.stringify(bad.data).includes('sensitive'));assert.equal(writes,1);
 const reply=await send('/tickets/fixture/replies',{body:'test'});assert.equal(reply.status,500);assert(!JSON.stringify(reply.data).includes('sensitive'));
 console.log('PASS support submission remains successful after tracking failure; unexpected errors do not expose details');
}catch(e){console.error(e);process.exitCode=1;}finally{server.close();}});
