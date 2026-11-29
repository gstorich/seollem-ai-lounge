const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../notifications.js'),'utf8');
async function run(failSubscribe){
 let finish,started;const begun=new Promise(r=>started=r);let subscribed=false,device=true;const log=[],values=new Map([['azit_push_enabled','1']]);
 const sub={endpoint:'private',toJSON:()=>({}),unsubscribe:async()=>{log.push('device-off');device=false;return true}};
 const reg={pushManager:{getSubscription:async()=>device?sub:null,subscribe:async()=>sub}};
 const serviceWorker={register:async()=>reg,ready:Promise.resolve(reg),getRegistration:async()=>reg,addEventListener(){}};
 const api={request:async route=>{if(route==='/notifications')return{enabled:true,pushAvailable:true,publicKey:'AA'};if(route==='/notifications/subscribe'){log.push('subscribe-start');started();await new Promise(r=>finish=r);if(failSubscribe)throw Error('offline');subscribed=true;log.push('subscribe-end');}if(route==='/notifications/unsubscribe'){log.push('server-off');subscribed=false;}return{}},isConnected:()=>false};
 const handlers={};const button={textContent:'',addEventListener:(name,fn)=>handlers[name]=fn};const status={textContent:''},toggle={addEventListener(){}};
 const window={ApiClient:api,isSecureContext:true,Notification:{},PushManager:{},addEventListener:(name,fn)=>handlers[name]=fn};
 const ctx={window,navigator:{serviceWorker},document:{getElementById:id=>id==='btnBrowserNotifications'?button:id==='notificationStatus'?status:toggle,addEventListener(){}},localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},Notification:{permission:'granted'},AbortSignal,setInterval(){},Promise};
 vm.runInNewContext(source,ctx);handlers['azit-account-ready']();await begun;
 const click=handlers.click();await new Promise(r=>setImmediate(r));assert(!log.includes('server-off'),'unsubscription waits for registration');finish();await click;
 assert.equal(subscribed,false);assert.equal(device,false);assert.equal(values.get('azit_push_enabled'),'0');assert.equal(log.at(-1),'device-off');
}
(async()=>{await run(false);await run(true);console.log('PASS notification ordering: opt-out follows delayed registration success or failure');})().catch(e=>{console.error(e);process.exitCode=1});
