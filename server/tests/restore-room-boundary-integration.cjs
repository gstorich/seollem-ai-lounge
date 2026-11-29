'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net'),{spawn}=require('node:child_process'),{DatabaseSync,backup}=require('node:sqlite');
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-restore-integration-')),secret=crypto.randomBytes(32).toString('hex');
const env={...process.env,NODE_ENV:'test',HOST:'127.0.0.1',SQLITE_FILE:path.join(dir,'current.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json'),JWT_SECRET:secret,GEMINI_API_KEY:'',OPENAI_API_KEY:'',TYPESAFE_API_KEY:'',AZIT_R2_ENDPOINT:'',ALIGO_API_KEY:'',ALIGO_USER_ID:''};
Object.assign(process.env,env);const db=require('../services/dbService');require('../services/operationsService');require('../services/proactiveStore');
const {generateToken}=require('../middleware/auth'),{replayRoomBoundaries}=require('../services/restoreRoomBoundaryExperiment');let child,restored;
async function port(){return new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});}
async function stop(){if(child&&child.exitCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}}
(async()=>{try{
 const timestamp=Date.now()-2000;db.createUser({id:'synthetic-a'});db.createUser({id:'synthetic-b'});
 db.appendMessages('synthetic-a','chaewon',[{id:'old-a',sender:'user',text:'old synthetic',createdAt:timestamp}]);
 db.appendMessages('synthetic-b','chaewon',[{id:'other-b',sender:'user',text:'keep synthetic',createdAt:timestamp}]);
 const target=path.join(dir,'restored.sqlite'),reopenedTarget=path.join(dir,'reopened.sqlite');await backup(db.sql,target);await backup(db.sql,reopenedTarget);db.deleteRoom('synthetic-a','chaewon');
 restored=new DatabaseSync(target);const result=replayRoomBoundaries(db.sql,restored);assert.equal(result.replayedRoomBoundaries,1);restored.close();restored=null;
 const p=await port(),base='http://127.0.0.1:'+p;child=spawn(process.execPath,['server/server.js'],{cwd:root,env:{...env,PORT:String(p),SQLITE_FILE:target},stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,50));if(i===99)throw Error('synthetic server did not start');}
 async function get(route,id){const r=await fetch(base+'/api'+route,{headers:{Authorization:'Bearer '+generateToken({userId:id})}});return {status:r.status,data:await r.json()};}
 const a=await get('/account/state?compact=1','synthetic-a');assert.equal(a.status,200);assert(!a.data.savedRooms.chaewon);assert(a.data.deletedRoomIds.includes('chaewon'));
 assert.equal((await get('/account/rooms/chaewon/messages','synthetic-a')).status,404);
 const b=await get('/account/rooms/chaewon/messages','synthetic-b');assert.equal(b.status,200);assert.deepEqual(b.data.messages.map(m=>m.text),['keep synthetic']);
 const privacy=await fetch(base+'/api/account/export',{headers:{Authorization:'Bearer '+generateToken({userId:'synthetic-a'})}});assert.equal(privacy.status,200);const exported=await privacy.text();assert(!exported.includes('old synthetic'));assert(exported.includes('"type":"complete"'));
 await stop();db.reopenRoom('synthetic-a','chaewon');restored=new DatabaseSync(reopenedTarget);assert.equal(replayRoomBoundaries(db.sql,restored).replayedRoomBoundaries,1);restored.close();restored=null;
 child=spawn(process.execPath,['server/server.js'],{cwd:root,env:{...env,PORT:String(p),SQLITE_FILE:reopenedTarget},stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,50));if(i===99)throw Error('reopened synthetic server did not start');}
 const reopened=await get('/account/rooms/chaewon/messages','synthetic-a');assert.equal(reopened.status,200);assert.deepEqual(reopened.data.messages,[],'reopening must not reveal pre-deletion content');
 console.log('PASS restored synthetic app hides deleted room and preserves another account through actual APIs');
}finally{restored?.close();await stop();db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
