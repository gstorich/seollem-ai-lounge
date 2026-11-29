'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8');
const start=html.indexOf("    let smsChallengeId = '';");const end=html.indexOf('    async function logoutPhoneAccount(',start);assert(start>0&&end>start);
const elements=new Map(),handlers={};function el(id){if(!elements.has(id))elements.set(id,{value:'',textContent:'',disabled:false,classList:{add(){},remove(){}},focus(){},addEventListener(event,fn){handlers[id+':'+event]=fn;}});return elements.get(id);}
el('inputPhoneNumber').value='01012345678';el('inputSmsCode').value='123456';let verifications=0,loads=0,paused=false,applied=0;
const api={isConnected:()=>true,sendOtp:async()=>({challengeId:'synthetic',retryAfter:60,message:'sent'}),flushState:async()=>{},pauseSync(){paused=true;},resumeSync(){paused=false;},verifyOtp:async()=>{verifications++;return {bonusAwarded:true};},loadState:async()=>{loads++;if(loads===1)throw Error('synthetic outage');return {user:{phone:'synthetic'}};}};
const context={document:{getElementById:el},window:{},ApiClient:api,state:{verifiedPhone:''},serverStateReady:true,inputPhoneNumber:el('inputPhoneNumber'),closePhoneAuthModal(){},clearAllTimers(){},saveAccountState(){},applyServerAccount(){applied++;},renderAccountHome(){},showToast(){},sessionStorage:{getItem:()=>null,removeItem(){}},location:{},Date,setInterval:()=>1,clearInterval(){}};context.window=context;
vm.runInNewContext(html.slice(start,end),context);
(async()=>{
 await handlers['btnSendSmsCode:click']();el('inputSmsCode').value='123456';
 await handlers['btnConfirmPhoneAuth:click']();assert.equal(verifications,1);assert.equal(loads,1);assert.equal(paused,true,'stale guest state must remain paused after committed verification');assert(el('phoneAuthStatus').textContent.includes('인증은 완료'));assert.equal(el('btnConfirmPhoneAuth').textContent,'계정 다시 불러오기');
 el('inputSmsCode').value='';await handlers['btnConfirmPhoneAuth:click']();assert.equal(verifications,1,'recovery must not reuse consumed OTP');assert.equal(loads,2);assert.equal(applied,1);assert.equal(paused,false);assert.equal(el('phoneAuthStatus').textContent,'');
 console.log('PASS phone recovery: committed OTP is not repeated, stale guest sync is paused, retry restores verified account');
})().catch(e=>{console.error(e);process.exitCode=1;});
