const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite'),jwt=require('jsonwebtoken');
const root=path.resolve(__dirname,'../..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-admin-mfa-')),secret=crypto.randomBytes(48).toString('hex'),password=crypto.randomBytes(18).toString('hex'),salt=crypto.randomBytes(16).toString('hex'),hash=salt+':'+crypto.scryptSync(password,salt,64).toString('hex'),base='http://127.0.0.1:19449',origin='https://example.com';
const env={...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:'19449',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'test.sqlite'),JWT_SECRET:secret,ADMIN_PASSWORD_HASH:hash,ALLOWED_ORIGINS:origin,GEMINI_API_KEY:'',OPENAI_API_KEY:'',GA_MEASUREMENT_ID:'G-ZZZZZZ9999'};
let child,logs='',sql;
async function start(){child=spawn(process.execPath,['server/server.js'],{cwd:root,env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)return;}catch{}await new Promise(r=>setTimeout(r,50));}throw Error(logs);}
async function stop(){if(child&&child.exitCode===null){const exit=new Promise(r=>child.once('exit',r));child.kill();await exit;}}
async function req(route,{method='GET',body,token,cookie,headers={}}={}){const r=await fetch(base+'/api'+route,{method,headers:{'Content-Type':'application/json',Origin:origin,'X-Azit-Admin':'1',...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{Cookie:cookie}:{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});let d;try{d=await r.json();}catch{d={};}return {status:r.status,data:d,cookie:r.headers.get('set-cookie'),cache:r.headers.get('cache-control')};}
Object.assign(process.env,env);const mfa=require('../services/adminMfa'),mfaDb=require('../services/dbService');
(async()=>{try{
 const vector='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';for(const [seconds,expected]of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']])assert.equal(mfa.totp(vector,seconds,8),expected,'RFC 6238 SHA1 vector');
 await start();sql=new DatabaseSync(env.SQLITE_FILE);
 const cookieOf=r=>r.cookie.split(';')[0];
 assert.equal((await req('/admin/security/mfa')).status,401);
 const old=cookieOf(await req('/admin/session',{method:'POST',body:{password}}));assert.equal((await req('/admin/security/mfa',{cookie:old})).data.enabled,false);
 const setup=(body,headers={})=>req('/admin/security/mfa/setup',{method:'POST',cookie:old,body,headers});
 assert.equal((await setup({password},{Origin:'https://evil.example'})).status,403);
 assert.equal((await setup({password:'wrong'})).status,403);
 let pending=await setup({password});assert.equal(pending.status,200);assert.match(pending.data.secret,/^[A-Z2-7]{32}$/);assert(!sql.prepare('SELECT value FROM app_settings WHERE key=?').get('admin_mfa_pending').value.includes(pending.data.secret),'Enrollment secret encrypted at rest');
 assert.equal((await req('/admin/security/mfa/enable',{method:'POST',cookie:old,body:{password,code:'invalid'}})).status,400);
 const expired=JSON.parse(sql.prepare('SELECT value FROM app_settings WHERE key=?').get('admin_mfa_pending').value);expired.expiresAt=Date.now()-1;sql.prepare('UPDATE app_settings SET value=? WHERE key=?').run(JSON.stringify(expired),'admin_mfa_pending');
 assert.equal((await req('/admin/security/mfa/enable',{method:'POST',cookie:old,body:{password,code:mfa.totp(pending.data.secret)}})).status,400);
 pending=await setup({password});const firstCode=mfa.totp(pending.data.secret);
 const enabled=await req('/admin/security/mfa/enable',{method:'POST',cookie:old,body:{password,code:firstCode}});assert.equal(enabled.status,200);assert.equal(enabled.data.recoveryCodes.length,8);let cookie=cookieOf(enabled);
 const stored=sql.prepare('SELECT value FROM app_settings WHERE key=?').get('admin_mfa').value;assert(!stored.includes(pending.data.secret));for(const code of enabled.data.recoveryCodes)assert(!stored.includes(code));
 assert.equal((await req('/admin/overview',{cookie:old})).status,401,'Pre-enrollment session expires');
 const forged=jwt.sign({role:'admin',version:require('../middleware/admin').passwordVersion(),mfaVersion:mfa.version()},secret,{audience:'azit-admin',expiresIn:'1h'});assert.equal((await req('/admin/overview',{cookie:'__Host-azit_admin='+forged})).status,401,'Password-only claims cannot pass enrolled MFA');
 assert.equal((await req('/admin/overview',{cookie})).status,200);
 const login=body=>req('/admin/session',{method:'POST',body:{password,...body}});
 assert.equal((await login({})).status,401);assert.equal((await login({code:firstCode})).status,401,'Enrollment OTP cannot replay');
 const recovered=await login({code:enabled.data.recoveryCodes[0]});assert.equal(recovered.status,200);assert.equal((await login({code:enabled.data.recoveryCodes[0]})).status,401,'Recovery code is one use');
 const next=mfa.totp(pending.data.secret,(Math.floor(Date.now()/30000)+1)*30);const logged=await login({code:next});assert.equal(logged.status,200);cookie=cookieOf(logged);assert.equal((await login({code:next})).status,401,'TOTP cannot replay');
 const rotated=await req('/admin/security/mfa/recovery',{method:'POST',cookie,body:{password,code:enabled.data.recoveryCodes[1]}});assert.equal(rotated.status,200);const previousCookie=cookie;cookie=cookieOf(rotated);assert.equal((await req('/admin/overview',{cookie:previousCookie})).status,401);assert(!mfa.verify(enabled.data.recoveryCodes[2]),'Regeneration invalidates all previous recovery codes');
 await stop();await start();assert.equal((await req('/admin/security/mfa',{cookie})).data.enabled,true,'MFA survives restart');assert.equal((await req('/admin/overview',{cookie:old})).status,401);
 assert.equal((await req('/admin/security/mfa/disable',{method:'POST',cookie,body:{password:'wrong',code:rotated.data.recoveryCodes[0]}})).status,403);
 assert.equal((await req('/admin/security/mfa/disable',{method:'POST',cookie,body:{password}})).status,400);
 const disabled=await req('/admin/security/mfa/disable',{method:'POST',cookie,body:{password,code:rotated.data.recoveryCodes[0]}});assert.equal(disabled.status,200);const current=cookieOf(disabled);
 assert.equal((await req('/admin/overview',{cookie})).status,401);assert.equal((await req('/admin/overview',{cookie:old})).status,401,'Disable cannot revive old sessions');assert.equal((await req('/admin/overview',{cookie:current})).status,200);
 assert.equal((await req('/admin/session',{method:'DELETE',cookie:current})).status,200);assert.equal((await req('/admin/overview',{cookie:current})).status,401,'Logout revokes captured admin cookie');
 const passwordOnly=await login({});assert.equal(passwordOnly.status,200,'Existing password login works when MFA is disabled');
 let limited;for(let i=0;i<11;i++)limited=await req('/admin/security/mfa/setup',{method:'POST',cookie:cookieOf(passwordOnly),body:{password:'wrong'}});assert.equal(limited.status,429);
 const audits=sql.prepare('SELECT details FROM admin_audit').all().map(x=>x.details).join('');assert(!audits.includes(pending.data.secret));assert(!audits.includes(rotated.data.recoveryCodes[0]));
 console.log('PASS: RFC TOTP vectors, password recheck, CSRF, encrypted setup, expiry, enrollment, OTP/recovery replay denial, old-session revocation, durable MFA, recovery rotation, disable verification, logout revocation and attempt limits; no secrets in audit');
 }catch(e){console.error(e);console.error(logs.slice(-600));process.exitCode=1;}finally{sql?.close();await stop();mfaDb.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})();
