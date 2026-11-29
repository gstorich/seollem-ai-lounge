(()=>{'use strict';const sent=new Set();
function consented(){try{return localStorage.getItem('azit_analytics_consent')==='granted'&&navigator.doNotTrack!=='1';}catch{return false;}}
async function track(name){if(!consented()||!window.ApiClient?.isConnected()||sent.has(name))return;sent.add(name);try{await ApiClient.request('/journey/events','POST',{name,measurementConsent:true});}catch{sent.delete(name);}}
window.AzitJourney={track};window.addEventListener('azit-consent-change',()=>{if(consented()&&!document.getElementById('firstVisitHome')?.hidden)track('entry_shown');});
window.addEventListener('azit-product-event',e=>{const names={match_started:'match_succeeded',chat_message_sent:'message_sent'};if(names[e.detail])track(names[e.detail]);});
})();
