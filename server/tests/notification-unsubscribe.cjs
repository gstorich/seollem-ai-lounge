const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../notifications.js'),'utf8');
async function run(serverFail,deviceFail){
 let serverCalls=0,deviceCalls=0; const values=new Map([['azit_push_enabled','1']]);
 const button={textContent:'',addEventListener(){}};const status={textContent:''};
 const sub={endpoint:'private',unsubscribe(){deviceCalls++;if(deviceFail)throw Error('failed');return Promise.resolve(true)}};
 const serviceWorker={getRegistration:async()=>({pushManager:{getSubscription:async()=>sub}}),addEventListener(){}};
 const api={request(){serverCalls++;if(serverFail)throw Error('failed');return Promise.resolve({})},isConnected:()=>false};
 const window={ApiClient:api,isSecureContext:true,Notification:{},PushManager:{},addEventListener(){}};
 const context={window,navigator:{serviceWorker},document:{getElementById:id=>id==='btnBrowserNotifications'?button:id==='notificationStatus'?status:null,addEventListener(){}},localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},AbortSignal,setInterval(){},Promise};
 vm.runInNewContext(source,context);
 let error;try{await window.AzitNotifications.logout()}catch(e){error=e}
 assert.equal(serverCalls,1);assert.equal(deviceCalls,1);
 assert.equal(values.get('azit_push_enabled'),serverFail&&deviceFail?'1':'0');
 assert.equal(!!error,serverFail&&deviceFail);
 if(serverFail&&!deviceFail)assert.match(status.textContent,/서버 기록/);
 if(!serverFail&&deviceFail)assert.match(status.textContent,/브라우저 구독/);
}
(async()=>{for(const s of [false,true])for(const d of [false,true])await run(s,d);console.log('PASS notification unsubscribe: server/device failures independently handled');})().catch(e=>{console.error(e);process.exitCode=1});
