'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../support.js'),'utf8');let now=100000,interval,visibilityHandler;
class Clock extends Date{static now(){return now;}}
const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',options:[{value:'privacy_access'}],before(){},focus(){}});return elements.get(id)};
const response=data=>({ok:true,status:200,json:async()=>data});
const ctx={document:{visibilityState:'visible',getElementById:get,querySelectorAll:()=>[],addEventListener:(name,fn)=>{if(name==='visibilitychange')visibilityHandler=fn;}},localStorage:{getItem:()=> 'guest',setItem(){}},sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date:Clock,setInterval(fn){interval=fn;return 1;},clearInterval(){},fetch:async url=>{if(url==='/api/auth/me')return response({user:{phone:false}});if(url==='/api/support/tickets?page=0')return response({items:[],total:0});if(url==='/api/auth/send-otp')return response({challengeId:'synthetic',retryAfter:60,message:'sent'});throw Error('unexpected');}};
vm.runInNewContext(source,ctx);
(async()=>{await new Promise(setImmediate);get('phone').value='01012345678';await get('sendForm').onsubmit({preventDefault(){}});assert.equal(get('sendCode').textContent,'60초 후 재발송');now+=30000;interval();assert.equal(get('sendCode').textContent,'30초 후 재발송');now+=35000;visibilityHandler();assert.equal(get('sendCode').disabled,false);assert.equal(get('sendCode').textContent,'인증번호 받기');console.log('PASS support resend countdown uses elapsed time after background suspension');})().catch(e=>{console.error(e);process.exitCode=1;});
