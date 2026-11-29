'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8');
const start=html.indexOf("    const btnClosePhoneAuth = document.getElementById('btnClosePhoneAuth');");
const end=html.indexOf('    async function logoutPhoneAccount(',start);assert(start>0&&end>start);
const elements=new Map(),handlers={};
function el(id){if(!elements.has(id))elements.set(id,{value:'',textContent:'',disabled:false,hidden:false,classList:{add(name){if(name==='hidden')elements.get(id).hidden=true;},remove(name){if(name==='hidden')elements.get(id).hidden=false;}},focus(){},addEventListener(event,fn){handlers[id+':'+event]=fn;}});return elements.get(id);}
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
const verify=deferred(),load=deferred();let applied=0;
el('inputPhoneNumber').value='01012345678';
const api={isConnected:()=>true,sendOtp:async()=>({challengeId:'synthetic',retryAfter:60,message:'sent'}),flushState:async()=>{},pauseSync(){},resumeSync(){},verifyOtp:()=>verify.promise,loadState:()=>load.promise};
const context={document:{getElementById:el},window:{location:{reload(){throw Error('unexpected reload');}}},ApiClient:api,state:{verifiedPhone:''},serverStateReady:true,formatPhoneInput:s=>s,closePhoneAuthModal(){el('phoneAuthModal').classList.add('hidden')},clearAllTimers(){},saveAccountState(){},applyServerAccount(){applied++;},renderAccountHome(){},showToast(){},sessionStorage:{getItem:()=>null,removeItem(){},setItem(){}},location:{},Date,setInterval:()=>1,clearInterval(){}};
vm.runInNewContext(html.slice(start,end),context);
(async()=>{
 await handlers['btnSendSmsCode:click']();el('inputSmsCode').value='123456';
 const inflight=handlers['btnConfirmPhoneAuth:click']();await new Promise(setImmediate);
 handlers['btnClosePhoneAuth:click']();assert.equal(el('phoneAuthModal').hidden,false);assert(el('phoneAuthStatus').textContent.includes('처리 중'));
 verify.resolve({bonusAwarded:true});await new Promise(setImmediate);
 handlers['btnClosePhoneAuth:click']();assert.equal(el('phoneAuthModal').hidden,false,'account load must also keep modal open');
 load.resolve({user:{phone:'synthetic'}});await inflight;assert.equal(applied,1);assert.equal(el('phoneAuthModal').hidden,true);
 el('phoneAuthModal').hidden=false;handlers['btnClosePhoneAuth:click']();assert.equal(el('phoneAuthModal').hidden,true,'idle modal remains closable');
 console.log('PASS verification and account loading keep the old screen covered until the new state is applied');
})().catch(e=>{console.error(e);process.exitCode=1;});
