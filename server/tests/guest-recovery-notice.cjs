'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../apiClient.js'),'utf8');
async function scenario(oldToken,restored){
 const local=new Map(oldToken?[['seollem_auth_token','old-token']]:[]),session=new Map();
 const storage=m=>({getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});
 const window={location:{protocol:'https:',origin:'https://example.test',hostname:'example.test',pathname:'/',search:''},addEventListener(){},dispatchEvent(){}};
 const ctx={window,localStorage:storage(local),sessionStorage:storage(session),document:{cookie:'',referrer:''},navigator:{},URL,URLSearchParams,crypto:require('node:crypto').webcrypto,AbortSignal:{timeout:()=>({})},CustomEvent:class{},setTimeout,clearTimeout,console,fetch:async url=>({ok:true,json:async()=>({success:true,token:'new-token',restored,user:{id:'synthetic'}})})};
 vm.runInNewContext(source,ctx);await window.ApiClient.initGuest();return session.get('azit_account_unrestored');
}
(async()=>{assert.equal(await scenario(true,false),'1');assert.equal(await scenario(true,true),undefined);assert.equal(await scenario(false,false),undefined);assert.equal(await scenario(true,undefined),undefined);console.log('PASS existing-session loss is distinguished from recovery and first visit');})().catch(e=>{console.error(e);process.exitCode=1});
