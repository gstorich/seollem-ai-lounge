(()=>{'use strict';
let ready=null,preparing=null,busy=false;
const request=(...args)=>ApiClient.request(...args);
async function sdk(){if(window.PortOne)return window.PortOne;await new Promise((resolve,reject)=>{const el=document.createElement('script');el.src='https://cdn.portone.io/v2/browser-sdk.js';el.onload=resolve;el.onerror=()=>reject(Error('본인확인 모듈을 불러오지 못했습니다.'));document.head.appendChild(el);});if(!window.PortOne)throw Error('본인확인 모듈을 불러오지 못했습니다.');return window.PortOne;}
async function prepare(){const owner=ApiClient.user?.id;if(!owner)return null;if(ready&&ready.owner===owner&&Date.now()<ready.expires)return ready;if(preparing)return preparing;
 preparing=(async()=>{const [legal,config]=await Promise.all([request('/legal/status'),request('/identity/config')]);if(!config.enabled)throw Error('본인확인 서비스를 준비하고 있습니다.');const [portone,data]=await Promise.all([sdk(),request('/identity/prepare','POST',{})]);if(ApiClient.user?.id!==owner)return null;return ready={owner,portone,data,legalAccepted:Boolean(legal.accepted),legalVersion:legal.version,expires:Date.now()+12*60*1000};})();try{return await preparing;}finally{preparing=null;}}
function track(id,stage){request('/identity/events','POST',{flowId:id,stage}).catch(()=>{});}
function clear(){try{sessionStorage.removeItem('azit-pending-identity');sessionStorage.removeItem('azit-direct-identity-return');sessionStorage.removeItem('azit-commerce-chat');}catch{}}
function launch(active,roomId){const id=active.data.identityVerificationId;try{sessionStorage.setItem('azit-pending-identity',id);sessionStorage.setItem('azit-direct-identity-return',id);if(roomId)sessionStorage.setItem('azit-commerce-chat',roomId);}catch{}track(id,'sdk_opened');try{return Promise.resolve(active.portone.requestIdentityVerification(active.data)).then(value=>({value}),error=>({error}));}catch(error){return Promise.resolve({error});}}
function start({save,onSuccess,onError,roomId}={}){
 if(busy)return;
 if(!ready||ready.owner!==ApiClient.user?.id||Date.now()>=ready.expires){ready=null;prepare().then(()=>onError?.('본인확인 준비가 완료됐어요. 버튼을 다시 눌러주세요.')).catch(e=>onError?.(e.message||'본인확인을 준비하지 못했습니다.'));return;}
 const active=ready;ready=null;busy=true;let outcome;
 // The provider opens synchronously from either the original click or the consent click.
 const consent=active.legalAccepted?(outcome=launch(active,roomId),Promise.resolve()):window.AzitLegal.ensure({legalVersion:active.legalVersion,onConfirm:()=>{if(!outcome)outcome=launch(active,roomId);}});
 Promise.resolve(consent).then(async()=>{if(!outcome)throw Error('본인확인을 시작하지 못했습니다. 다시 시도해주세요.');const response=await outcome;if(response.error)throw response.error;if(!response.value)throw Error('본인확인 결과를 받지 못했습니다.');if(response.value.code!==undefined)throw Error(response.value.message||'본인확인이 취소되었습니다.');if(ApiClient.user?.id!==active.owner)throw Error('계정이 바뀌어 인증 결과를 적용하지 않았습니다.');await save?.();const d=await request('/identity/complete','POST',{identityVerificationId:active.data.identityVerificationId});if(d.token){ApiClient.setToken(d.token);ApiClient.user=d.user;}clear();await onSuccess?.(d);}).catch(e=>{clear();onError?.(e.message||'본인확인을 완료하지 못했습니다.');}).finally(()=>{busy=false;if(!ApiClient.user?.phone)prepare().catch(()=>{});});
}
window.AzitDirectIdentity={prepare,start};
})();
