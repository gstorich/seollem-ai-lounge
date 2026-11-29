'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../support.js'),'utf8');const handlers={},els=new Map(),calls=[];
const get=id=>{if(!els.has(id))els.set(id,{hidden:false,disabled:false,open:false,value:'',textContent:'',innerHTML:'',options:[{value:'privacy_access'}],before(){},focus(){},close(){this.open=false;},addEventListener(){}});return els.get(id)};
const storage=new Map([['seollem_auth_token','old']]);const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
let reloads=0,resolveDetail;const delayed=new Promise(r=>resolveDetail=r);const ok=data=>({ok:true,status:200,json:async()=>data});
const ticketButton={dataset:{ticket:'example'}};
const ctx={window:{addEventListener:(n,fn)=>handlers[n]=fn,location:{reload(){reloads++;}}},document:{getElementById:get,querySelectorAll:()=>[ticketButton]},localStorage,sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date,setInterval(){return 1},clearInterval(){},AbortSignal:{timeout:ms=>({ms})},fetch:async(url,options)=>{calls.push({url,options});if(url==='/api/auth/me')return ok({user:{phone:'synthetic'}});if(url==='/api/support/tickets?page=0')return ok({items:[],total:0});if(url==='/api/support/tickets/example')return delayed;if(url==='/api/auth/send-otp')throw Error('timeout');throw Error('unexpected');}};
vm.runInNewContext(source,ctx);
(async()=>{
 await new Promise(setImmediate);await new Promise(setImmediate);get('phone').value='01012345678';await get('sendForm').onsubmit({preventDefault(){}});
 assert.equal(calls.filter(c=>c.url==='/api/auth/send-otp').length,1);assert.equal(calls.at(-1).options.signal.ms,20000);assert.match(get('authStatus').textContent,/발송 여부를 확인하지 못했습니다/);
 const inFlight=ticketButton.onclick();get('workspace').hidden=false;get('ticketList').innerHTML='private';get('detailContent').innerHTML='private';get('ticketDetail').open=true;
 handlers.storage({key:'seollem_auth_token',newValue:'new',storageArea:localStorage});assert.equal(reloads,1);assert.equal(get('workspace').hidden,true);assert.equal(get('ticketList').innerHTML,'');assert.equal(get('detailContent').innerHTML,'');assert.equal(get('ticketDetail').open,false);
 resolveDetail(ok({ticket:{subject:'old private',messages:[]}}));await inFlight;assert.equal(get('detailContent').innerHTML,'');assert.notEqual(get('ticketTitle').textContent,'old private');
 console.log('PASS support timeout is uncertain and account changes hide prior private data before reload');
})().catch(e=>{console.error(e);process.exitCode=1;});
