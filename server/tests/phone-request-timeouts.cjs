'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../apiClient.js'),'utf8');
const deadlines=[],calls=[];const window={location:{protocol:'https:',origin:'https://example.test',hostname:'example.test',pathname:'/',search:''},addEventListener(){},dispatchEvent(){}};
const store=new Map([['seollem_auth_token','synthetic']]);
const ctx={window,localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},document:{cookie:'',referrer:''},navigator:{},URL,URLSearchParams,crypto:require('node:crypto').webcrypto,AbortSignal:{timeout(ms){deadlines.push(ms);return {deadline:ms};}},CustomEvent:class{},setTimeout:f=>{queueMicrotask(f);return 1;},clearTimeout(){},fetch:async(url,options)=>{calls.push({url,signal:options.signal});throw Object.assign(Error('timed out'),{name:'TimeoutError'});},console};
vm.runInNewContext(source,ctx);
(async()=>{
 for(const [method,args] of [['sendOtp',['01012345678']],['verifyOtp',['01012345678','123456','challenge']]]){const before=calls.length;await assert.rejects(window.ApiClient[method](...args));assert.equal(calls.length-before,1,'OTP outcome must not be retried automatically');assert.equal(calls.at(-1).signal.deadline,20000);}
 const before=calls.length;await assert.rejects(window.ApiClient.loadState());assert.equal(calls.length-before,3);assert(calls.slice(before).every(c=>c.signal.deadline===15000));
 let count=calls.length;await assert.rejects(window.ApiClient.request('/legal/status'),/안내 확인 결과를 확인하지 못했습니다/);assert.equal(calls.length-count,3);assert(calls.slice(count).every(c=>c.signal.deadline===15000));
 count=calls.length;await assert.rejects(window.ApiClient.request('/legal/accept','POST',{version:'test'}),/안내 확인 결과를 확인하지 못했습니다/);assert.equal(calls.length-count,1,'an uncertain acceptance is retried only by the user');assert.equal(calls.at(-1).signal.deadline,15000);
 count=calls.length;await assert.rejects(window.ApiClient.request('/notifications'));assert.equal(calls.length-count,3);assert(calls.slice(count).every(c=>c.signal.deadline===10000));
 count=calls.length;await assert.rejects(window.ApiClient.request('/notifications','PUT',{enabled:false}));assert.equal(calls.length-count,1,'an uncertain preference change is not replayed');assert.equal(calls.at(-1).signal.deadline,10000);
 count=calls.length;await assert.rejects(window.ApiClient.request('/notifications/inbox?visible=1'));assert.equal(calls.length-count,3);assert(calls.slice(count).every(c=>c.signal.deadline===10000));
 count=calls.length;await assert.rejects(window.ApiClient.request('/account/rooms/fixture','DELETE'));assert.equal(calls.length-count,1,'a deletion with unknown outcome must not be replayed');assert.equal(calls.at(-1).signal.deadline,15000);
 assert.equal(store.get('seollem_auth_token'),'synthetic');console.log('PASS OTP timeouts do not replay or replace the session; state fetch retries are bounded');
})().catch(e=>{console.error(e);process.exitCode=1;});
