'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../support.js'),'utf8'),elements=new Map(),buttons=[{dataset:{ticket:'one'}},{dataset:{ticket:'two'}}];
const el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',options:[{value:'account'}],before(){},focus(){},reset(){},showModal(){this.open=true;},close(){this.open=false;}});return elements.get(id);};
const reply=data=>({ok:true,status:200,json:async()=>data}),ticket=subject=>({ticket:{subject,status:'open',messages:[]}});let pending=[],resolveSend;
const context={document:{getElementById:el,querySelectorAll:()=>buttons},localStorage:{getItem:()=> 'token',setItem(){}},sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date,crypto,setInterval,clearInterval,fetch:async(url)=>{
 if(url==='/api/auth/me')return reply({user:{phone:true}});
 if(url.startsWith('/api/support/tickets?page'))return reply({items:[],total:0});
 if(url==='/api/support/tickets/two/replies')return new Promise(resolve=>resolveSend=resolve);
 if(url==='/api/support/tickets/one')return new Promise(resolve=>pending.push(resolve));
 if(url==='/api/support/tickets/two')return reply(ticket('second'));
 throw Error('unexpected');}};
(async()=>{
 vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));
 const old=buttons[0].onclick();await buttons[1].onclick();assert.equal(el('ticketTitle').textContent,'second');pending.shift()(reply(ticket('first')));await old;assert.equal(el('ticketTitle').textContent,'second','stale response cannot replace newer ticket');
 const delayed=buttons[0].onclick();el('closeDetail').onclick();pending.shift()(reply(ticket('first')));await delayed;assert.equal(el('ticketDetail').open,false,'closing the dialog cancels pending display');
 await buttons[1].onclick();el('followup').value='message';const sending=el('followupForm').onsubmit({preventDefault(){},submitter:{disabled:false}});assert(resolveSend);el('closeDetail').onclick();resolveSend(reply({success:true}));await sending;assert.equal(el('ticketDetail').open,false,'late reply confirmation cannot reopen a closed dialog');
 console.log('PASS support detail: stale requests cannot replace a newer ticket or reopen a closed dialog');
})().catch(e=>{console.error(e);process.exitCode=1});
