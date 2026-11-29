'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),planner=require('../../pendingRecovery');
const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('    function offerPendingRecovery('),end=html.indexOf('    async function renderRoomMessagesWithPagination(',start);assert(start>=0&&end>start);
const items=new Map();function el(){return {children:[],isConnected:false,setAttribute(){},append(...v){this.children.push(...v)},remove(){this.isConnected=false;if(this.id)items.delete(this.id)}};}
const document={createElement:el,getElementById:id=>items.get(id)||null},chatContainer={appendChild(e){e.isConnected=true;items.set(e.id,e)}};
const state={currentChar:{id:'char',name:'합성'},messages:[{id:'one',sender:'user',text:'첫째',awaitingReply:true},{id:'two',sender:'user',text:'둘째',awaitingReply:true}],roomLeft:false,isAiBusy:false,isGreetingPending:false,pendingUserMessages:[],retryUiEpoch:1};
let calls=0,retries=[],mode='unknown',releases=[];const window={AzitPendingRecovery:planner,ApiClient:{user:{id:'owner'}},AzitRoomEpoch:{get:()=>1}};
const ApiClient={request:async()=>{calls++;if(mode==='held')await new Promise(r=>releases.push(r));return {state:mode==='held'?'unknown':mode}}};
let syncs=0;const context={state,window,document,chatContainer,ApiClient,AbortSignal,JSON,userTurnInFlight:false,scrollToBottom(){},syncServerConversations(){syncs++;},async retryGeneratedReply(...args){retries.push(args);},heartCost:()=>3.7};vm.createContext(context);vm.runInContext(html.slice(start,end),context);
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 context.offerPendingRecovery('char',false);await tick();const panel=items.get('pendingRecoveryNotice');assert(panel);const [text,button]=panel.children;assert.match(text.textContent,/3\.7하트/);assert.equal(button.textContent,'답변 다시 요청하기');assert.equal(calls,2);assert.equal(retries.length,0,'status checks never request generation');
 await button.onclick();assert.equal(calls,4,'the state must be checked again on user action');assert.equal(retries.length,1);assert.equal(retries[0][2],'two');assert.equal(retries[0][3].length,2);
 mode='pending';context.offerPendingRecovery('char',false);await tick();assert.match(items.get('pendingRecoveryNotice').children[0].textContent,/처리 중/);assert.equal(retries.length,1);
 mode='completed';context.offerPendingRecovery('char',false);await tick();assert.equal(syncs,1);assert.equal(retries.length,1,'completed requests must refresh, never generate again');
 mode='held';context.offerPendingRecovery('char',false);await tick();const stale=items.get('pendingRecoveryNotice');window.ApiClient.user.id='other';releases.forEach(r=>r());await tick();assert.equal(stale.isConnected,false);assert.equal(retries.length,1,'late status cannot trigger a retry for another account');
 console.log('PASS pending recovery UI: read-only checks, explicit retry, batch IDs and account switch');
})().catch(e=>{console.error(e);process.exitCode=1});
