const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite'),jwt=require('jsonwebtoken');
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-privacy-')),secret=crypto.randomBytes(48).toString('hex'),password=crypto.randomBytes(18).toString('hex'),salt=crypto.randomBytes(16).toString('hex'),hash=salt+':'+crypto.scryptSync(password,salt,64).toString('hex'),base='http://127.0.0.1:19446',origin='https://example.com';
const env={...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:'19446',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'test.sqlite'),JWT_SECRET:secret,ADMIN_PASSWORD_HASH:hash,ALLOWED_ORIGINS:origin,GEMINI_API_KEY:'',OPENAI_API_KEY:'',GA_MEASUREMENT_ID:'G-ZZZZZZ9999'};
let child,logs='',sql;
async function start(){child=spawn(process.execPath,['server/server.js'],{cwd:root,env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,50));}throw Error(logs);}
async function stop(){if(child&&child.exitCode===null){const exit=new Promise(r=>child.once('exit',r));child.kill();await exit;}}
async function req(route,{method='GET',body,token,cookie,headers={}}={}){const r=await fetch(base+'/api'+route,{method,headers:{'Content-Type':'application/json',Origin:origin,'X-Azit-Admin':'1',...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{Cookie:cookie}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});let d;try{d=await r.json();}catch{d={};}return {status:r.status,data:d,cookie:r.headers.get('set-cookie'),cache:r.headers.get('cache-control')};}
(async()=>{try{
 await start();sql=new DatabaseSync(env.SQLITE_FILE);
 const a=(await req('/auth/guest',{method:'POST',body:{}})).data,b=(await req('/auth/guest',{method:'POST',body:{}})).data;
 const user=JSON.parse(sql.prepare('SELECT data FROM users WHERE id=?').get(a.user.id).data);user.savedRooms={chaewon:{messages:[],charId:'chaewon'}};sql.prepare('UPDATE users SET data=? WHERE id=?').run(JSON.stringify(user),a.user.id);
 for(let i=0;i<140;i++){const message={id:'export-'+i,sender:i%2?'ai':'user',text:'synthetic '+i,createdAt:1700000000000+Math.floor(i/2),secretPrompt:'DO_NOT_EXPORT'};sql.prepare('INSERT INTO conversation_messages VALUES(?,?,?,?,?)').run(a.user.id,'chaewon',message.id,JSON.stringify(message),message.createdAt);}
 assert.equal((await fetch(base+'/api/account/export')).status,401);
 const response=await fetch(base+'/api/account/export',{headers:{Authorization:'Bearer '+a.token}});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.match(response.headers.get('content-disposition'),/attachment/);const text=await response.text(),records=text.trim().split('\n').map(JSON.parse);assert.equal(records.filter(r=>r.type==='message').length,140);assert.equal(records.at(-1).messageCount,140);assert(!text.includes('DO_NOT_EXPORT'));assert(!text.includes('object_key'));
 const other=await fetch(base+'/api/account/export?userId='+encodeURIComponent(a.user.id),{headers:{Authorization:'Bearer '+b.token}});const ownRecords=(await other.text()).trim().split('\n').map(JSON.parse);assert.equal(ownRecords.at(-1).messageCount,0,'Query cannot select another account');
 assert.equal((await req('/support/tickets',{method:'POST',token:a.token,body:{category:'other',subject:'ordinary',body:'ordinary'}})).status,403);
 const created=await req('/support/tickets',{method:'POST',token:a.token,body:{category:'privacy_delete',subject:'synthetic privacy request',body:'verify the account and processing scope'}});assert.equal(created.status,201);const id=created.data.ticket.id;
 assert.equal((await req('/support/tickets/'+id,{token:b.token})).status,404);
 const login=await req('/admin/session',{method:'POST',body:{password}}),cookie=login.cookie.split(';')[0];
 assert.equal((await req('/admin/tickets/'+id+'/privacy-inventory',{token:a.token})).status,401);
 const inventory=await req('/admin/tickets/'+id+'/privacy-inventory',{cookie});assert.equal(inventory.status,200);assert.equal(inventory.cache,'no-store');assert.equal(inventory.data.inventory.counts.conversation_messages,140);assert(!JSON.stringify(inventory.data).includes('synthetic 0'));assert(!JSON.stringify(inventory.data).includes(a.user.id));
 const queue=await req('/admin/tickets?category=privacy',{cookie});assert.equal(queue.data.total,1);assert.equal(queue.data.items[0].id,id);
 assert.equal((await req('/admin/tickets/'+id,{method:'PATCH',cookie,body:{status:'closed'}})).status,400);
 await req('/admin/tickets/'+id+'/replies',{method:'POST',cookie,body:{body:'internal verification note',internal:true}});
 assert.equal((await req('/admin/tickets/'+id,{method:'PATCH',cookie,body:{status:'closed'}})).status,400);
 const acknowledgement=await req('/admin/tickets/'+id+'/replies',{method:'POST',cookie,body:{body:'Request scope is under review; data has not yet been deleted.'}});
 assert.equal(acknowledgement.data.ticket.status,'in_progress','an acknowledgement must not imply privacy work is completed');
 assert.equal((await req('/support/tickets/'+id,{token:a.token})).data.ticket.status,'in_progress');
 assert.equal((await req('/admin/tickets/'+id,{method:'PATCH',cookie,body:{status:'answered'}})).status,200,'operator may explicitly mark answered');
 assert.equal((await req('/admin/tickets/'+id,{method:'PATCH',cookie,body:{status:'closed'}})).status,200);
 // A new customer message reopens the case; an old response and note cannot close it.
 await req('/support/tickets/'+id+'/replies',{method:'POST',token:a.token,body:{body:'Please also review archived data.'}});
 assert.equal((await req('/admin/tickets/'+id,{method:'PATCH',cookie,body:{status:'closed'}})).status,400);
 await req('/admin/tickets/'+id+'/replies',{method:'POST',cookie,body:{body:'We are reviewing the archive.'}});
 assert.equal((await req('/admin/tickets/'+id,{method:'PATCH',cookie,body:{status:'closed'}})).status,400);
 await req('/admin/tickets/'+id+'/replies',{method:'POST',cookie,body:{body:'Archive review outcome documented.',internal:true}});
 assert.equal((await req('/admin/tickets/'+id,{method:'PATCH',cookie,body:{status:'closed'}})).status,200);
 assert.equal(sql.prepare('SELECT count(*) n FROM conversation_messages WHERE user_id=?').get(a.user.id).n,140,'Ticket closure cannot silently delete customer data');
 const mine=await req('/support/tickets/'+id,{token:a.token});assert(!JSON.stringify(mine).includes('internal verification note'));
 // A cold-store error must terminate the download rather than yield a false complete file.
 sql.prepare('UPDATE conversation_messages SET data=? WHERE user_id=? AND message_id=?').run(JSON.stringify({id:'export-0',sender:'user',archiveCold:true}),a.user.id,'export-0');
 let failed=false;try{const r=await fetch(base+'/api/account/export',{headers:{Authorization:'Bearer '+a.token}});const body=await r.text();failed=r.status>=500;assert(!body.includes('"type":"complete"'));}catch{failed=true;}assert(failed);
 console.log('PASS: private streamed export, complete pagination, field minimization, cross-account denial, honest archive failure, guest privacy requests, admin queue, outcome notice and internal-note isolation');
 }catch(e){console.error(e);console.error(logs.slice(-800));process.exitCode=1;}finally{sql?.close();await stop();fs.rmSync(dir,{recursive:true,force:true});}})();
