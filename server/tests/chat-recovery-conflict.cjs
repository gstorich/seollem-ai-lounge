'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('    async function fetchLLMResponse('),end=html.indexOf('    function openPhotoLightbox(',start);assert(start>=0&&end>start);
let failed=0,synced=0,toast=0;const state={currentChar:{id:'a'},messages:[],affection:0};
const window={ApiClient:{user:{id:'owner'},isConnected:()=>true},showToast(){toast++;}},ApiClient={sendMessage:async()=>{throw Object.assign(Error('changed'),{code:'REQUEST_CONFLICT',status:409});}};
const ctx={state,window,ApiClient,markUserMessageFailed(){failed++;},syncServerConversations(){synced++;}};vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
(async()=>{const result=await ctx.fetchLLMResponse('첫째\n둘째','two',0,[{requestId:'one',text:'첫째'},{requestId:'two',text:'둘째'}]);assert.equal(result.failed,true);assert.equal(failed,0,'concurrent completion cannot be labelled as a failed message');assert.equal(synced,1);assert.equal(toast,1);console.log('PASS recovered batch conflict: refresh without false failed badges');})().catch(e=>{console.error(e);process.exitCode=1});
