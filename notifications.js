(function(){
 const api=window.ApiClient;
 const supported=window.isSecureContext&&'Notification'in window&&'serviceWorker'in navigator&&'PushManager'in window;
 let config=null,epoch=0,noticeGeneration=0,polling=false,changeQueue=Promise.resolve();
 // The browser lock serializes subscription changes across tabs when available.
 function change(operation){const next=changeQueue.then(()=>navigator.locks?.request?navigator.locks.request('azit-push-subscription',operation):operation());changeQueue=next.catch(()=>{});return next;}
 function subscribe(options={}){return change(()=>options.onlyIfEnabled&&localStorage.getItem('azit_push_enabled')!=='1'?undefined:performSubscribe());}
 function unsubscribe(){noticeGeneration++;return change(performUnsubscribe);}
 const button=document.getElementById('btnBrowserNotifications'),status=document.getElementById('notificationStatus'),toggle=document.getElementById('allowFirstContact');
 function explain(text){if(status)status.textContent=text;}
 function keyBytes(key){return Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));}
 async function registration(){return navigator.serviceWorker.register('/notification-worker.js',{scope:'/'});}
 async function performSubscribe(){
   const reg=await registration();await navigator.serviceWorker.ready;
   const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(config.publicKey)});
   await api.request('/notifications/subscribe','POST',{subscription:sub.toJSON()});
   localStorage.setItem('azit_push_enabled','1');
   button.textContent='이 브라우저 알림 끄기';explain('새 메시지 알림이 켜져 있어요. 대화 내용은 알림에 표시하지 않아요.');
 }
 async function performUnsubscribe(){
   let serverFailed=false,deviceFailed=false;
   if(supported){const reg=await navigator.serviceWorker.getRegistration('/');const sub=await reg?.pushManager.getSubscription();
     if(sub){
       // Attempt both paths even if the network or the browser fails.
       const [server,device]=await Promise.allSettled([
         Promise.resolve().then(()=>api.request('/notifications/unsubscribe','POST',{endpoint:sub.endpoint},{signal:AbortSignal.timeout(5000)})),
         Promise.resolve().then(()=>sub.unsubscribe())
       ]);
       serverFailed=server.status==='rejected';
       deviceFailed=device.status==='rejected'||device.value!==true;
       if(serverFailed&&deviceFailed){const error=Error('알림을 끄지 못했습니다. 연결을 확인하고 다시 시도해주세요.');error.code='UNSUBSCRIBE_FAILED';throw error;}
     }}
   localStorage.setItem('azit_push_enabled','0');
   button.textContent='브라우저 알림 허용';
   explain(serverFailed?'이 기기의 알림은 꺼졌지만 서버 기록을 정리하지 못했어요. 연결 상태를 확인해주세요.':deviceFailed?'서버 알림은 꺼졌지만 브라우저 구독을 정리하지 못했어요. 브라우저 설정을 확인해주세요.':'이 브라우저 알림이 꺼져 있어요. 먼저 온 메시지는 대화 목록에서 확인할 수 있어요.');
 }
 async function initialize(){
   const generation=++epoch;
   if(toggle)toggle.disabled=true;
   try{
     const nextConfig=await api.request('/notifications');if(generation!==epoch)return;config=nextConfig;
     toggle.checked=config.enabled;
     toggle.disabled=false;
     if(!supported){button.disabled=true;explain(/iPhone|iPad/.test(navigator.userAgent)?'아이폰·아이패드는 홈 화면에 추가한 뒤 알림을 켜주세요.':'이 브라우저에서는 푸시 알림을 지원하지 않아요.');return;}
     button.disabled=!config.pushAvailable;
     if(!config.pushAvailable){explain('브라우저 알림을 준비 중이에요.');return;}
     if(Notification.permission==='granted'&&localStorage.getItem('azit_push_enabled')==='1')await subscribe({onlyIfEnabled:true});
     else{button.textContent='브라우저 알림 허용';explain(Notification.permission==='denied'?'브라우저의 사이트 설정에서 알림 차단을 해제해주세요.':'허용하면 사이트를 닫아도 새 메시지 알림을 받을 수 있어요.');}
   }catch{if(generation===epoch)explain('알림 설정을 확인하지 못했어요. 새로고침한 뒤 다시 시도해주세요.');}
 }
 button?.addEventListener('click',async()=>{
   if(!supported||!config?.pushAvailable)return;
   button.disabled=true;
   try{
     if(localStorage.getItem('azit_push_enabled')==='1')await unsubscribe();
     else{
       const permission=await Notification.requestPermission();
       if(permission==='granted')await subscribe();
       else explain('알림이 허용되지 않았어요. 대화 목록에서는 계속 확인할 수 있어요.');
     }
   }catch(error){explain(error.code==='UNSUBSCRIBE_FAILED'?error.message:'알림을 설정하지 못했어요. 브라우저 설정을 확인한 뒤 다시 시도해주세요.');}
   finally{button.disabled=false;}
 });
 toggle?.addEventListener('change',async()=>{
   const generation=epoch,desired=toggle.checked;
   toggle.disabled=true;
   try{await api.request('/notifications','PUT',{enabled:desired});if(generation===epoch){config.enabled=desired;toggle.checked=desired;toggle.disabled=false;}}
   catch{if(generation===epoch){explain('저장 결과를 확인하고 있어요.');await initialize();}}
 });
 async function poll(){
   if(polling||!api.isConnected()||document.visibilityState!=='visible')return;
   polling=true;const generation=epoch;
   try{const inbox=await api.request('/notifications/inbox?visible=1');if(generation===epoch)window.dispatchEvent(new CustomEvent('azit-contact-inbox',{detail:inbox.items}));}
   catch{}finally{polling=false;}
 }
 function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.28);
  } catch {}
 }
 async function notifyAiMessage(char, text, options) {
  if (options && options.inActiveRoom) {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible' && (!document.hasFocus || document.hasFocus())) {
      return;
    }
  }
  // The in-page path obeys the same opt-in and privacy rules as push.
  if (localStorage.getItem('azit_push_enabled') !== '1') return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const notificationEpoch=epoch,notificationVersion=noticeGeneration;
  const stillAllowed=()=>notificationEpoch===epoch&&notificationVersion===noticeGeneration&&localStorage.getItem('azit_push_enabled')==='1'&&Notification.permission==='granted';
  playNotificationSound();
  try {
    const title = '아지트챗';
    const body = '대화 상대에게 새 메시지가 왔어요';
    const icon = '/app-icon.png?v=20261022-identity';
    const tag = 'azit-msg-' + (char?.id || 'chat');
    const charId = char?.id;

    if ('serviceWorker' in navigator && navigator.serviceWorker.ready) {
      try {
        const reg = await navigator.serviceWorker.ready;
        if(!stillAllowed())return;
        if (reg && reg.showNotification) {
          await reg.showNotification(title, {
            body,
            icon,
            badge: '/notification-badge.png?v=20261022-identity',
            tag,
            renotify: true,
            data: { characterId: charId }
          });
          return;
        }
      } catch {}
    }

    if (stillAllowed() && typeof Notification === 'function') {
      const n = new Notification(title, {
        body,
        icon,
        tag,
        renotify: true
      });
      n.onclick = function() {
        if (typeof window !== 'undefined' && window.focus) window.focus();
        if (charId) window.dispatchEvent(new CustomEvent('azit-open-contact', { detail: charId }));
        n.close();
      };
    }
  } catch {}
 }
 window.AzitNotifications={logout:unsubscribe,subscribe,notifyAiMessage};
 window.addEventListener('azit-account-ready',()=>{initialize();poll();});
 window.addEventListener('storage',event=>{
   if(event.key!=='azit_push_enabled')return;
   noticeGeneration++;
   if(!button)return;
   if(event.newValue==='1'){button.textContent='이 브라우저 알림 끄기';explain('새 메시지 알림이 켜져 있어요. 대화 내용은 알림에 표시하지 않아요.');}
   else{button.textContent='브라우저 알림 허용';explain('이 브라우저 알림이 꺼져 있어요. 먼저 온 메시지는 대화 목록에서 확인할 수 있어요.');}
 });
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')poll();});
 navigator.serviceWorker?.addEventListener('message',event=>{
   if(event.data?.type==='azit-open-contact')window.dispatchEvent(new CustomEvent('azit-open-contact',{detail:event.data.characterId}));
 });
 setInterval(poll,30000);
})();
