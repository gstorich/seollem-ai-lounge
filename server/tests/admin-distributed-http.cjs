'use strict';
const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),net=require('node:net'),{DatabaseSync}=require('node:sqlite');
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-admin-distributed-'));
const secret=crypto.randomBytes(48).toString('hex'),password=crypto.randomBytes(18).toString('hex'),salt=crypto.randomBytes(16).toString('hex'),hash=salt+':'+crypto.scryptSync(password,salt,64).toString('hex'),origin='https://example.test';
let child,db,base;
async function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>resolve(port));});});}
async function start(env){child=spawn(process.execPath,['server/server.js'],{cwd:root,env,stdio:'ignore'});for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,50));}throw Error('synthetic server did not start');}
async function stop(){if(child&&child.exitCode===null){const exit=new Promise(r=>child.once('exit',r));child.kill();await exit;}}
async function login(password,ip){return fetch(base+'/api/admin/session',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,'X-Azit-Admin':'1','X-Forwarded-For':ip},body:JSON.stringify({password})});}
(async()=>{try{
 const port=await freePort();base='http://127.0.0.1:'+port;
 const env={PATH:process.env.PATH,HOME:dir,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'test.sqlite'),JWT_SECRET:secret,ADMIN_PASSWORD_HASH:hash,ALLOWED_ORIGINS:origin,GEMINI_API_KEY:'',OPENAI_API_KEY:'',TYPESAFE_API_KEY:'',AZIT_R2_ENDPOINT:''};
 await start(env);for(let i=1;i<=30;i++)assert.equal((await login('wrong','192.0.2.'+i)).status,401);
 assert.equal((await login(password,'192.0.2.100')).status,429,'new source is blocked after distributed failures');
 await stop();await start(env);assert.equal((await login(password,'192.0.2.101')).status,429,'global limit persists across restart');
 db=new DatabaseSync(env.SQLITE_FILE);assert.equal(db.prepare('SELECT count(*) n FROM admin_login_failures').get().n,30);db.prepare('UPDATE admin_login_failures SET created_at=?').run(Date.now()-16*60000);
 assert.equal((await login(password,'192.0.2.102')).status,200,'login works again once failures expire');
 console.log('PASS real HTTP distributed admin failures remain blocked through restart and expire');
}finally{db?.close();await stop();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
