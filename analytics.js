(()=>{'use strict';
// Age verification is an internal operational flow, never an advertising signal.
if(location.pathname==='/verification/complete'||new URLSearchParams(location.search).get('intent')==='identity'||location.hash==='#identity')return;
let testTab=false;
try{testTab=/[?&](tester|test|operator)=1(?:&|$)/.test(location.search||'');if(testTab)sessionStorage.setItem('azit_test_tab','1');else testTab=sessionStorage.getItem('azit_test_tab')==='1';}catch{/* Storage may be unavailable; the explicit URL still applies. */}
const isTester = Boolean(
  (typeof localStorage !== 'undefined' && localStorage.getItem('azit_tester') === '1') ||
  (typeof document !== 'undefined' && /(?:^|;\s*)azit_tester=1/.test(document.cookie || '')) ||
  (typeof document !== 'undefined' && /(?:^|;\s*)(?:__Host-)?azit_admin=/.test(document.cookie || '')) ||
  testTab
);
if (isTester) {
  window.AzitAnalytics = { event: () => {} };
  return;
}
// Only explicitly named product actions are sent; never attach account or message data.
const allowed=new Set(['chat_message_sent','match_started','phone_verified','phone_login','gift_sent','support_created','open_charge']);
let ready=false,measurementId='',queue=[],enabling=null;
const choiceKey='azit_analytics_consent';
function event(name){if(!allowed.has(name)||localStorage.getItem(choiceKey)!=='granted'||navigator.doNotTrack==='1')return;if(ready)window.gtag('event',name,{send_to:measurementId});else{if(queue.length<30)queue.push(name);enable();}}
// GA and advertising share dataLayer. Remove only entries addressed to this
// measurement ID; do not clear advertising commands or unrelated tag state.
function discardPendingGa(){const layer=window.dataLayer;if(!measurementId||!Array.isArray(layer))return;for(let i=layer.length-1;i>=0;i--){const a=layer[i];if((a?.[0]==='event'&&a?.[2]?.send_to===measurementId)||(a?.[0]==='config'&&a?.[1]===measurementId))layer.splice(i,1);}}
// Leave the choice unset while chatting: optional measurement stays disabled.
// The prompt returns on the conversation list, and settings remain available.
function setChatView(inChat){const panel=document.getElementById('analyticsConsent');if(!panel)return;try{if(!localStorage.getItem(choiceKey))panel.hidden=Boolean(inChat);}catch{/* Optional consent must not block chat. */}}
window.AzitAnalytics={event,preferences:consent,setChatView};
if(!['/','/index.html','/products','/billing','/payment/complete'].includes(location.pathname))return;
// Recognize only our published campaign tokens, never arbitrary URL values or click IDs.
// This preserves manual acquisition reporting while keeping account/message data out of GA.
function campaignLocation(){
 // Only the allowlisted paths above reach this code. Preserve the actual page
 // for reports while stripping arbitrary query strings, fragments and IDs.
 const safePath=location.pathname==='/index.html'?'/':location.pathname;
 const url=new URL(safePath,location.origin),query=new URLSearchParams(location.search||'');
 const campaigns=new Set(['azit_purchase_kr_m40_70_v1','azit_purchase_kr_m50_69_v3']);
 const sources={google:['cpc','display'],facebook:['paid_social'],instagram:['paid_social']};
 const contents=new Set(['search_ai','search_character','meta_conversation','meta_character','meta_continue',...Array.from({length:10},(_,i)=>'ad'+String(i+1).padStart(2,'0'))]);
 const source=query.get('utm_source'),campaign=query.get('utm_campaign'),content=query.get('utm_content');
 if(!Object.hasOwn(sources,source)||!sources[source].includes(query.get('utm_medium'))||!campaigns.has(campaign)||!contents.has(content))return url.href;
 for(const key of ['utm_source','utm_medium','utm_campaign','utm_content'])url.searchParams.set(key,query.get(key));
 return url.href;
}
async function enable(){if(ready||localStorage.getItem(choiceKey)!=='granted'||navigator.doNotTrack==='1')return;if(enabling)return enabling;
 enabling=(async()=>{try{const signal=typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?AbortSignal.timeout(10000):null;const config=await(await fetch('/api/public-config',signal?{signal}:undefined)).json();if(localStorage.getItem(choiceKey)!=='granted'||navigator.doNotTrack==='1')return;if(!/^G-[A-Z0-9]{6,20}$/.test(config.gaMeasurementId||''))return;measurementId=config.gaMeasurementId;
 window['ga-disable-'+measurementId]=false;window.dataLayer=window.dataLayer||[];window.gtag=function(){window.dataLayer.push(arguments);};
 window.gtag('consent','default',{analytics_storage:'granted',ad_storage:localStorage.getItem('azit_ads_consent')==='granted'?'granted':'denied',ad_user_data:localStorage.getItem('azit_ads_consent')==='granted'?'granted':'denied',ad_personalization:'denied'});
 window.gtag('consent','update',{analytics_storage:'granted'});
 window.gtag('js',new Date());
 let referrer='';try{referrer=new URL(document.referrer).origin;}catch{}
 const pageLocation=campaignLocation();
 window.gtag('config',measurementId,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:pageLocation,page_referrer:referrer,page_title:'아지트챗',cookie_flags:'SameSite=Lax;Secure',cookie_expires:180*86400,cookie_update:false});
 window.gtag('event','page_view',{page_location:pageLocation,page_referrer:referrer,page_title:'아지트챗',send_to:measurementId});
 const script=document.createElement('script');script.async=true;script.src='https://www.googletagmanager.com/gtag/js?id='+measurementId;script.onerror=()=>{ready=false;discardPendingGa();script.remove?.();};document.head.appendChild(script);ready=true;queue.splice(0).forEach(event);
 }catch{/* Analytics must never interrupt chat. */}})();try{return await enabling;}finally{enabling=null;}}
function removeAnalyticsCookies(){for(const raw of document.cookie.split(';')){const name=raw.split('=')[0].trim();if(!/^_ga(?:_|$)/.test(name))continue;document.cookie=name+'=; Max-Age=0; path=/; SameSite=Lax; Secure';const parts=location.hostname.split('.');for(let i=0;i<parts.length-1;i++)document.cookie=name+'=; Max-Age=0; path=/; domain=.'+parts.slice(i).join('.')+'; SameSite=Lax; Secure';}}
function withdrawAnalytics(){queue=[];discardPendingGa();removeAnalyticsCookies();if(measurementId)window['ga-disable-'+measurementId]=true;if(typeof window.gtag==='function')window.gtag('consent','update',{analytics_storage:'denied'});}
function consent(){let panel=document.getElementById('analyticsConsent');if(panel){panel.hidden=false;return;}
 panel=document.createElement('section');panel.id='analyticsConsent';panel.setAttribute('aria-label','쿠키 사용 설정');panel.style.cssText='position:fixed;bottom:16px;left:16px;right:16px;max-width:460px;max-height:calc(50dvh - 32px);overflow-y:auto;box-sizing:border-box;margin:auto;z-index:99999;background:#fffdf7;border:1px solid #ded8c8;padding:18px;border-radius:16px;box-shadow:0 10px 40px #0002;font:16px/1.6 sans-serif;color:#243c30';panel.innerHTML='<strong style="font-size:16px">쿠키 사용 안내</strong><p style="margin:6px 0 10px">이용 분석과 광고 성과 측정에 선택 쿠키를 사용해요. 허용하지 않아도 대화할 수 있어요.</p><details style="margin-bottom:10px"><summary style="cursor:pointer;text-decoration:underline">수집 항목·설정 자세히 보기</summary><p>분석 허용 시 Google Analytics에 방문·기능 이용 정보를 보내요. 광고 측정까지 허용하면 Google·Meta에 광고 클릭 식별자와 방문·번호 인증·첫 대화·상품 확인·결제 정보를 보내요. 전화번호와 대화·문의 내용은 보내지 않으며 광고 개인화에 사용하지 않아요. 설정은 언제든 변경할 수 있어요. <a href="/privacy#cookies">개인정보 안내</a></p></details><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" data-choice="advertising" style="min-height:44px;flex:1;padding:8px;font:inherit;background:#55402a;color:#fff;border:0;border-radius:10px">모두 허용</button><button type="button" data-choice="granted" style="min-height:44px;flex:1;padding:8px;font:inherit;background:#eef3ef;color:#245d48;border:1px solid #9fb6a7;border-radius:10px">분석만</button><button type="button" data-choice="denied" style="min-height:44px;flex:1;padding:8px;font:inherit;background:transparent;color:#536158;border:1px solid #b4b4aa;border-radius:10px">허용 안 함</button></div>';
 panel.querySelectorAll('button').forEach(b=>b.onclick=()=>{const previous=localStorage.getItem(choiceKey);const selected=b.dataset.choice==='advertising'?'granted':b.dataset.choice;localStorage.setItem('azit_ads_consent',b.dataset.choice==='advertising'?'granted':'denied');localStorage.setItem(choiceKey,selected);window.dispatchEvent(new Event('azit-consent-change'));panel.hidden=true;if(selected==='denied')withdrawAnalytics();if(selected==='granted')enable();else if(previous==='granted'&&ready)location.reload();});document.body.appendChild(panel);
}
document.addEventListener('click',e=>{if(e.target.closest('[data-analytics-preferences]'))consent();if(e.target.closest('#btnOpenPaymentFooter,#btnOpenPaymentListFooter'))event('open_charge');});
window.addEventListener('azit-product-event',e=>event(e.detail));
// Preference changes in another tab must take effect here as well.
window.addEventListener('storage',e=>{
 if(e.key!==choiceKey)return;
 if(e.newValue==='granted'){enable();return;}
 withdrawAnalytics();
 if(ready)location.reload();
});
window.addEventListener('online',()=>{if(!ready)enable();});
if(sessionStorage.getItem('azit_support_submitted')==='1'){sessionStorage.removeItem('azit_support_submitted');event('support_created');}
if(!localStorage.getItem(choiceKey)&&navigator.doNotTrack!=='1')consent();else enable();
})();
