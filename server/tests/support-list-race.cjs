'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../support.js'),'utf8'),elements=new Map(),requests=[];
const el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',options:[{value:'account'}],before(){},focus(){},reset(){}});return elements.get(id);};
const reply=(status,data)=>({ok:status<400,status,json:async()=>data});let resolveSlow,mode='normal';
const context={document:{getElementById:el,querySelectorAll:()=>[]},localStorage:{getItem:()=> 'token',setItem(){}},sessionStorage:{setItem(){}},location:{search:''},URLSearchParams,Date,crypto,setInterval,clearInterval,fetch:async(url)=>{
 if(url==='/api/auth/me')return reply(200,{user:{phone:true}});
 if(url.startsWith('/api/support/tickets?page=')){requests.push(url);if(url.endsWith('=1')&&mode==='slow')return new Promise(r=>resolveSlow=r);if(url.endsWith('=1')&&mode==='failure')return reply(503,{error:'offline'});return reply(200,{items:[],total:100});}
 throw Error('unexpected');}};
(async()=>{
 vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));assert.match(el('pageLabel').textContent,/1 페이지/);
 mode='slow';const old=el('next').onclick();assert(resolveSlow);await el('refresh').onclick();resolveSlow(reply(200,{items:[],total:100}));await old;assert.match(el('pageLabel').textContent,/1 페이지/,'late result cannot replace current page');
 mode='failure';await el('next').onclick();assert.match(el('pageLabel').textContent,/1 페이지/);assert.equal(el('error').textContent,'offline');
 mode='normal';await el('next').onclick();assert.match(el('pageLabel').textContent,/2 페이지/);assert.equal(el('error').textContent,'');assert(requests.at(-1).endsWith('=1'),'failed navigation retries the same page');
 console.log('PASS support pagination: late response ignored, failed navigation retries same page');
})().catch(e=>{console.error(e);process.exitCode=1});
