'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../support.js'),'utf8'),elements=new Map(),calls=[];
const el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',options:[{value:'privacy_delete'}],before(){},focus(){},reset(){},showModal(){this.open=true}});return elements.get(id);};
el('category').value='privacy_delete';el('subject').value='subject';el('body').value='body';
const response=data=>({ok:true,status:200,json:async()=>data});let posts=0;
const context={document:{getElementById:el,querySelectorAll:()=>[]},localStorage:{getItem:()=> 'token',setItem(){}},sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date,crypto,setInterval,clearInterval,fetch:async(url,opt)=>{
 if(url==='/api/auth/me')return response({user:{phone:false}});
 if(url.startsWith('/api/support/tickets?page'))return response({items:[],total:0});
 if(url==='/api/support/tickets'){calls.push(JSON.parse(opt.body));if(++posts<3)throw Error('network');return response({ticket:{id:'fixture'}});}
 if(url==='/api/support/tickets/fixture')return response({ticket:{subject:'subject',status:'open',messages:[]}});
 throw Error('unexpected');}};
(async()=>{vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));const event={preventDefault(){},submitter:{disabled:false}};await el('newTicket').onsubmit(event);await el('newTicket').onsubmit(event);assert.equal(calls[0].requestId,calls[1].requestId);el('body').value='changed';await el('newTicket').onsubmit(event);assert.notEqual(calls[1].requestId,calls[2].requestId);console.log('PASS browser reuses request ID on uncertain retry and replaces it when content changes');})().catch(e=>{console.error(e);process.exitCode=1});
