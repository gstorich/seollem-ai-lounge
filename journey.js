(()=>{'use strict';let sent=new Set(),owner=null;
function consented(){try{return localStorage.getItem('azit_analytics_consent')==='granted'&&navigator.doNotTrack!=='1';}catch{return false;}}
async function track(name){if(!consented()||!window.ApiClient?.isConnected())return;const current=window.ApiClient.user?.id;if(typeof current!=='string'||!current)return;if(current!==owner){owner=current;sent=new Set();}const pending=sent;if(pending.has(name))return;pending.add(name);try{await ApiClient.request('/journey/events','POST',{name,measurementConsent:true});}catch{pending.delete(name);}}
window.AzitJourney={track};window.addEventListener('azit-consent-change',()=>{if(consented()&&!document.getElementById('firstVisitHome')?.hidden)track('entry_shown');});
window.addEventListener('azit-product-event',e=>{const names={match_started:'match_succeeded',chat_message_sent:'message_sent'};if(names[e.detail])track(names[e.detail]);});
})();
