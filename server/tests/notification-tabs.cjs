const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../notifications.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
async function scenario(first){
 let lock=Promise.resolve(),release,started;const begun=new Promise(r=>started=r),logs=[],data=new Map([['azit_push_enabled','1']]);let device=true,server=true;const tabs=[];
 const sub={endpoint:'private',toJSON:()=>({}),unsubscribe:async()=>{device=false;return true}};
 const reg={pushManager:{getSubscription:async()=>device?sub:null,subscribe:async()=>{device=true;return sub}}};
 const locks={request(name,fn){assert.equal(name,'azit-push-subscription');const next=lock.then(fn);lock=next.catch(()=>{});return next}};
 const api={isConnected:()=>false,request:async path=>{if(path==='/notifications')return{enabled:true,pushAvailable:true,publicKey:'AA'};if(path==='/notifications/subscribe'||path==='/notifications/unsubscribe'){logs.push(path);if(path===first){started();await new Promise(r=>release=r)}server=path==='/notifications/subscribe'}return{}}};
 function makeTab(){const handlers={};const button={textContent:'',disabled:false,addEventListener:(n,f)=>handlers[n]=f},status={textContent:''},toggle={addEventListener(){}};const window={ApiClient:api,isSecureContext:true,Notification:{},PushManager:{},addEventListener:(n,f)=>handlers[n]=f};
 const localStorage={getItem:k=>data.get(k),setItem(k,v){data.set(k,v);for(const other of tabs)if(other!==handlers)other.storage?.({key:k,newValue:v})}};
 const serviceWorker={register:async()=>reg,ready:Promise.resolve(reg),getRegistration:async()=>reg,addEventListener(){}};
 vm.runInNewContext(source,{window,navigator:{serviceWorker,locks},document:{getElementById:id=>id==='btnBrowserNotifications'?button:id==='notificationStatus'?status:toggle,addEventListener(){}},Notification:{permission:'granted'},localStorage,AbortSignal,setInterval(){},Promise});tabs.push(handlers);return {handlers,button};}
 const a=makeTab(),b=makeTab();
 // Prepare tab B without automatic subscription, then allow tab A to create the race.
 data.set('azit_push_enabled','0');b.handlers['azit-account-ready']();await tick();data.set('azit_push_enabled','1');
 if(first==='/notifications/subscribe'){
  a.handlers['azit-account-ready']();await begun;const done=b.handlers.click();await tick();assert(!logs.includes('/notifications/unsubscribe'));release();await done;
 }else{
  const done=b.handlers.click();await begun;a.handlers['azit-account-ready']();await tick();release();await done;await tick();
  assert(!logs.includes('/notifications/subscribe'),'queued automatic registration must honor opt-out');
 }
 assert.equal(server,false);assert.equal(device,false);assert.equal(data.get('azit_push_enabled'),'0');assert.equal(a.button.textContent,'브라우저 알림 허용');
}
(async()=>{await scenario('/notifications/subscribe');await scenario('/notifications/unsubscribe');console.log('PASS notification tabs: subscription changes serialized and delayed auto-enable respects opt-out');})().catch(e=>{console.error(e);process.exitCode=1});
