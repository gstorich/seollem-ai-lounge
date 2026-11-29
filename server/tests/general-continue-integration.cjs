const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const format=require('../services/chatPunctuation');
assert.equal(format('좋아요. 3.7하트 https://예시.한국/a. “네.” ㅋㅋ...'),'좋아요 3.7하트 https://예시.한국/a. “네.” ㅋㅋ...');
assert.equal(format('와, 진짜? 아니, ㅋㅋ\n“헐, 대박.” 10,000하트 3.7하트 https://example.com/a,b'), '와 진짜? 아니 ㅋㅋ\n“헐 대박.” 10,000하트 3.7하트 https://example.com/a,b');
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-api-only-')),base='http://127.0.0.1:19415/api';
const env={...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:'19415',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),JWT_SECRET:crypto.randomBytes(48).toString('hex'),GEMINI_API_KEY:'synthetic-test-key',OPENAI_API_KEY:'',CHAT_WRITER:'gemini'};
let child,logs='',sql,clientIp=0;
async function start(){child=spawn(process.execPath,['--require',path.join(__dirname,'mock-llm.cjs'),'server/server.js'],{cwd:root,env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,40));}throw Error(logs);}
async function stop(){if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited;}}
async function req(route,token,body,method=body===undefined?'GET':'POST'){const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json','X-Forwarded-For':'198.51.100.'+(++clientIp),...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await r.json();if(route==='/auth/guest'&&data.token)assert.equal((await req('/legal/accept',data.token,{version:'2026-11-14.1',atLeast18:true,termsAccepted:true,privacyAcknowledged:true,aiNoticeAcknowledged:true})).status,200);return {status:r.status,data};}
(async()=>{try{
 await start();sql=new DatabaseSync(env.SQLITE_FILE);
 const {data:guest}=await req('/auth/guest',null,{}),token=guest.token,id=guest.user.id,characterId='chaewon';
 const denied=await req('/chat/send',token,{characterId,message:'age-gate-input',messageId:'blocked'});assert.equal(denied.status,403);assert.equal(denied.data.error,'ADULT_VERIFICATION_REQUIRED');
 const messageId='redirect_'+crypto.createHash('sha256').update(characterId+'|blocked').digest('hex'),body={characterId,sourceRequestId:'blocked',messageId};
 const before=sql.prepare("SELECT count(*) n FROM ledger WHERE user_id=? AND reason='chat'").get(id).n;
 const reply=await req('/chat/general-continue',token,body);assert.equal(reply.status,200);assert.equal(reply.data.costDeducted,0);assert(reply.data.partnerReply);
 const replay=await req('/chat/general-continue',token,body);assert.equal(replay.status,200);assert.equal(replay.data.replyId,reply.data.replyId);assert.equal(sql.prepare("SELECT count(*) n FROM ledger WHERE user_id=? AND reason='chat'").get(id).n,before);
 assert.equal(sql.prepare('SELECT count(*) n FROM conversation_messages WHERE user_id=? AND message_id=?').get(id,'blocked').n,0,'Blocked input must not enter conversation');
 const invalid=await req('/chat/general-continue',token,{...body,sourceRequestId:'other'});assert.equal(invalid.status,400);
 console.log('PASS general continuation integration: verified gate, free safe AI reply, original blocked input omitted, idempotent replay');
}finally{await stop();sql?.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
