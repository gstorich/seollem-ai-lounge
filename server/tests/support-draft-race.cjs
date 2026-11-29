'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../support.js'),'utf8'),elements=new Map(),button={dataset:{ticket:'one'}};
const el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',options:[{value:'account'}],before(){},focus(){},reset(){el('body').value='';},showModal(){this.open=true;},close(){this.open=false;}});return elements.get(id);};
el('category').value='account';el('subject').value='first';el('body').value='first body';const reply=data=>({ok:true,status:200,json:async()=>data});let resolveNew,resolveReply;
const context={document:{getElementById:el,querySelectorAll:()=>[button]},localStorage:{getItem:()=> 'token',setItem(){}},sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date,crypto,setInterval,clearInterval,fetch:async(url)=>{
 if(url==='/api/auth/me')return reply({user:{phone:true}});if(url.startsWith('/api/support/tickets?page'))return reply({items:[],total:0});
 if(url==='/api/support/tickets')return new Promise(r=>resolveNew=r);
 if(url==='/api/support/tickets/one')return reply({ticket:{subject:'one',status:'open',messages:[]}});
 if(url==='/api/support/tickets/one/replies')return new Promise(r=>resolveReply=r);
 throw Error('unexpected');}};
(async()=>{vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));
 const sending=el('newTicket').onsubmit({preventDefault(){},submitter:{disabled:false}});el('body').value='new draft';resolveNew(reply({ticket:{id:'one'}}));await sending;assert.equal(el('body').value,'new draft');assert.match(el('error').textContent,/접수됐습니다/);
 await button.onclick();el('followup').value='first reply';const follow=el('followupForm').onsubmit({preventDefault(){},submitter:{disabled:false}});el('followup').value='next reply';resolveReply(reply({success:true}));await follow;assert.equal(el('followup').value,'next reply');assert.match(el('detailError').textContent,/접수됐습니다/);
 console.log('PASS support drafts: successful in-flight submissions preserve subsequently edited input');
})().catch(e=>{console.error(e);process.exitCode=1});
