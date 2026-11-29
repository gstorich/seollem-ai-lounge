'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../support.js'),'utf8'),els=new Map(),posts=[];
const el=id=>{if(!els.has(id))els.set(id,{hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',options:[{value:'account'}],before(){},focus(){},reset(){},showModal(){this.open=true}});return els.get(id);};
const button={dataset:{ticket:'ticket1'}},response=x=>({ok:true,status:200,json:async()=>x});
const context={document:{getElementById:el,querySelectorAll:()=>[button]},localStorage:{getItem:()=> 'token',setItem(){}},sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date,crypto,setInterval,clearInterval,fetch:async(url,opt)=>{
 if(url==='/api/auth/me')return response({user:{phone:true}});
 if(url.startsWith('/api/support/tickets?page'))return response({items:[{id:'ticket1',subject:'test',status:'open',updated_at:1}],total:1});
 if(url==='/api/support/tickets/ticket1')return response({ticket:{subject:'test',status:'open',messages:[]}});
 if(url.endsWith('/replies')){posts.push(JSON.parse(opt.body));if(posts.length<3)throw Error('offline');return response({success:true});}throw Error('unexpected');}};
(async()=>{vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));await button.onclick();el('followup').value='first';const e={preventDefault(){},submitter:{disabled:false}};await el('followupForm').onsubmit(e);await el('followupForm').onsubmit(e);assert.equal(posts[0].requestId,posts[1].requestId);el('followup').value='changed';await el('followupForm').onsubmit(e);assert.notEqual(posts[1].requestId,posts[2].requestId);console.log('PASS reply retry reuses request ID and new text uses a new ID');})().catch(e=>{console.error(e);process.exitCode=1});
