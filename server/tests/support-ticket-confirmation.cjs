'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../support.js'),'utf8');
async function scenario(mode){
 const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',options:[{value:'privacy_delete'}],before(){},focus(){},reset(){el('body').value='';el('subject').value='';},showModal(){this.open=true}});return elements.get(id);};
 el('category').value='privacy_delete';el('subject').value='subject';el('body').value='message';let lists=0,posts=0;
 const response=(status,data)=>({ok:status<400,status,json:async()=>data});
 const context={document:{getElementById:el,querySelectorAll:()=>[]},localStorage:{getItem:()=> 'token',setItem(){}},sessionStorage:{setItem(){if(mode==='storage-fails')throw Error('blocked');}},location:{search:''},URLSearchParams,Date,crypto,setInterval,clearInterval,fetch:async(url)=>{
  if(url==='/api/auth/me')return response(200,{user:{phone:false}});
  if(url.startsWith('/api/support/tickets?page')){lists++;return lists>1&&mode==='list-fails'?response(503,{error:'offline'}):response(200,{items:[],total:0});}
  if(url==='/api/support/tickets'){posts++;return response(200,{ticket:{id:'fixture'}});}
  if(url==='/api/support/tickets/fixture')return mode==='detail-fails'?response(503,{error:'offline'}):response(200,{ticket:{subject:'subject',status:'open',messages:[]}});
  throw Error('unexpected');}};
 vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));
 await el('newTicket').onsubmit({preventDefault(){},submitter:{disabled:false}});
 assert.equal(posts,1);assert.equal(el('body').value,'');
 if(mode==='detail-fails')assert.match(el('error').textContent,/문의는 접수됐습니다/);
 else if(mode==='list-fails')assert.match(el('detailError').textContent,/문의는 접수됐습니다/);
 else assert.equal(el('ticketDetail').open,true,'receipt opens despite unavailable session storage');
}
(async()=>{for(const mode of ['list-fails','detail-fails','storage-fails'])await scenario(mode);console.log('PASS accepted support ticket remains confirmed despite reload or session-storage failure');})().catch(e=>{console.error(e);process.exitCode=1});
