'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const elements=new Map(),pending=[];
function element(id){if(!elements.has(id))elements.set(id,{id,open:false,hidden:false,disabled:false,textContent:'',innerHTML:'',value:'',checked:false,events:{},addEventListener(type,fn){this.events[type]=fn;},showModal(){this.open=true;},close(){this.open=false;this.events.close?.();},replaceChildren(){},classList:{toggle(){}}});return elements.get(id);}
const document={getElementById:element,querySelectorAll:()=>[],cookie:''};
const fetch=(url,options)=>new Promise((resolve,reject)=>pending.push({url,options,resolve:data=>resolve({ok:true,status:200,json:async()=>data}),reject}));
let source=fs.readFileSync('admin.js','utf8');const boot="api('/session').then(()=>{markTester();$('login').hidden=true;$('app').hidden=false;load();}).catch(()=>{});";assert(source.includes(boot));source=source.replace(boot,'globalThis.detailTest={openTicket,openCustomer,openConversation};');
const context={document,fetch,console,URL,crypto:require('node:crypto').webcrypto,localStorage:{setItem(){}},window:{confirm:()=>true}};vm.runInNewContext(source,context);
const ticket=id=>({ticket:{subject:id,user_id:'user',category:'chat',status:'open',created_at:1,messages:[]}});
const find=(url)=>{const i=pending.findIndex(x=>x.url===url);assert(i>=0,'missing '+url);return pending.splice(i,1)[0];};
(async()=>{
 let a=context.detailTest.openTicket('a'),b=context.detailTest.openTicket('b');find('/api/admin/tickets/b').resolve(ticket('B'));await b;assert.equal(element('detailTitle').textContent,'B');find('/api/admin/tickets/a').resolve(ticket('A'));await a;assert.equal(element('detailTitle').textContent,'B','older ticket response cannot overwrite newer selection');
 const c=context.detailTest.openTicket('c');element('detail').close();find('/api/admin/tickets/c').resolve(ticket('C'));await c;assert.equal(element('detail').open,false,'closing invalidates pending response');
 const d=context.detailTest.openTicket('d');find('/api/admin/tickets/d').resolve(ticket('D'));await d;element('reply').value='hello';element('internal').checked=false;const button={disabled:false};const send=element('replyForm').onsubmit({preventDefault(){},submitter:button});const post=find('/api/admin/tickets/d/replies');
 const e=context.detailTest.openTicket('e');find('/api/admin/tickets/e').resolve(ticket('E'));await e;post.resolve({success:true});await send;assert.equal(element('detailTitle').textContent,'E');assert(!pending.some(x=>x.url==='/api/admin/tickets/d'),'late reply completion does not reopen previous ticket');
 const cust=context.detailTest.openCustomer('one');const t=context.detailTest.openTicket('f');find('/api/admin/tickets/f').resolve(ticket('F'));await t;find('/api/admin/customers/one').resolve({customer:{}});await cust;assert.equal(element('detailTitle').textContent,'F');assert(!pending.some(x=>x.url.includes('conversations?userId=')),'stale customer read stops early');
 console.log('PASS admin detail ordering, close, and late reply navigation');
})().catch(e=>{console.error(e);process.exitCode=1});
