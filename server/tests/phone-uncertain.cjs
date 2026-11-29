'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8'),start=html.indexOf("    let smsChallengeId = '';");const end=html.indexOf('    async function logoutPhoneAccount(',start);assert(start>0&&end>start);
async function scenario(error){
 const elements=new Map(),handlers={};function el(id){if(!elements.has(id))elements.set(id,{value:'',textContent:'',disabled:false,classList:{add(){},remove(){}},focus(){},addEventListener(event,fn){handlers[id+':'+event]=fn;}});return elements.get(id);}
 el('inputPhoneNumber').value='01012345678';let attempts=0,paused=false,reloads=0;const session=new Map();
 const api={isConnected:()=>true,sendOtp:async()=>({challengeId:'synthetic',retryAfter:60,message:'sent'}),flushState:async()=>{},pauseSync(){paused=true;},resumeSync(){paused=false;},verifyOtp:async()=>{attempts++;throw error;},loadState:async()=>{throw Error('must not load');}};
 const context={document:{getElementById:el},window:{location:{reload(){reloads++;}}},ApiClient:api,state:{verifiedPhone:''},serverStateReady:true,inputPhoneNumber:el('inputPhoneNumber'),clearAllTimers(){},saveAccountState(){},applyServerAccount(){},renderAccountHome(){},showToast(){},sessionStorage:{getItem:k=>session.get(k)||null,removeItem:k=>session.delete(k),setItem:(k,v)=>session.set(k,v)},Date,setInterval:()=>1,clearInterval(){}};
 vm.runInNewContext(html.slice(start,end),context);await handlers['btnSendSmsCode:click']();el('inputSmsCode').value='123456';await handlers['btnConfirmPhoneAuth:click']();
 return {el,handlers,session,get attempts(){return attempts;},get paused(){return paused;},get reloads(){return reloads;}};
}
(async()=>{
 for(const e of [new TypeError('network'),Object.assign(Error('server'),{status:503})]){const t=await scenario(e);assert(t.paused);assert(t.el('phoneAuthStatus').textContent.includes('결과를 확인하지 못했습니다'));assert.equal(t.el('btnConfirmPhoneAuth').textContent,'다시 연결하기');await t.handlers['btnConfirmPhoneAuth:click']();assert.equal(t.attempts,1);assert.equal(t.reloads,1);assert.equal(t.session.get('azit_phone_retry_after_uncertain'),'1');}
 const known=await scenario(Object.assign(Error('인증번호를 확인해주세요'),{status:400}));assert.equal(known.paused,false);assert.equal(known.el('phoneAuthStatus').textContent,'인증번호를 확인해주세요');assert.equal(known.reloads,0);
 console.log('PASS phone uncertainty: lost/5xx response pauses old account and asks reconnect; definite invalid code remains retryable');
})().catch(e=>{console.error(e);process.exitCode=1;});
