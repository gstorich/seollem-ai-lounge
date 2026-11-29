'use strict';
// Restrict machine-composed replies to explicit, positive, source-backed acts.
function validate(value,records,question=''){
 if(/[\n;；]|(?:그리고|그런데|하지만|왜|어디|언제|무엇|뭐라고|어떻게)/.test(question))return null;
 if(!value||value.ok!==true||!['USER','OTHER'].includes(value.actor)||!['USER','OTHER'].includes(value.recipient)||value.actor===value.recipient)return null;
 if(typeof value.sourceId!=='string'||typeof value.quote!=='string'||typeof value.other!=='string')return null;
 const index=records.findIndex(r=>r.id===value.sourceId&&r.role==='user'),src=records[index];
 if(!src||!value.quote.trim()||value.quote.length>200||!src.content.includes(value.quote)||!(/^[가-힣A-Za-z]{1,12}$/.test(value.other))||!value.quote.includes(value.other))return null;
 if(/^(?:나|저|내|너|저희|우리|상대|사람)$/.test(value.other))return null;
 if(/[?？]/.test(src.content)||/(?:했죠|했나요|맞나요)\s*[.!]?\s*$/.test(src.content))return null;
 if(records.slice(index+1).some(r=>r.role==='user'&&/(?:아니|아뇨|정정|반대|사줬|사주었|선물|추천|줬|주었)/.test(r.content)))return null;
 const other=value.other.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const fromUser=new RegExp('(?:제가|저는|내가|나는).{0,80}'+other+'(?:에게|한테|께)');
 const toUser=new RegExp(other+'(?:이|가|께서).{0,80}(?:제게|저에게|저한테|나에게|나한테)');
 if(value.actor==='USER'&&!fromUser.test(value.quote))return null;
 if(value.actor==='OTHER'&&!toUser.test(value.quote))return null;
 const statement=value.quote.replace(/^(?:아니요|아뇨|아니)[,\s]*(?:(?:제가|내가)\s*아니라\s*)?/,'');
 const sourceStatement=src.content.replace(/^(?:아니요|아뇨|아니)[,\s]*(?:(?:제가|내가)\s*아니라\s*)?/,'');
 if(/(?:지만|는데|그러나|반면|그리고|반대로|대신|말고|아닌|다고|라고|라며|이라며|했다는|들었|주장|안\s|못\s|않|없|아니|달라고|부탁|요청|시켰|하려|으면|다면|할\s*뻔|가정|상상|같아|것\s*같)/.test(sourceStatement))return null;
 if(/[?!？"“”‘’]|(?:안\s|못\s|않|없|아니|달라|달라고|부탁|요청|시켰|하려|으면|다면|할\s*뻔|할\s*거|할게|가정|상상|같아|것\s*같|지만|는데|그러나|반면|그리고|반대로|후에|대신|말고|아닌|다고|라고|라며|이라며|했다는|들었|주장)/.test(statement))return null;
 if(!/(?:사줬|사주었|선물했|선물한|선물해\s*줬|추천했|추천한|추천해\s*줬|주었|줬어요|주셨어)/.test(statement))return null;
 const actions=[[/사(?:줬|주|준)/,/사(?:줬|주|준)/],[/추천|권유/,/추천|권유/],[/선물|(?:누구에게|누구한테).{0,12}(?:준|줬|주었)/,/선물|(?:준|줬|주었)/]];
 if(!actions.some(([q,s])=>q.test(question)&&s.test(statement)))return null;
 return {actor:value.actor,recipient:value.recipient,other:value.other,sourceId:value.sourceId};
}
function particle(s){const n=s.charCodeAt(s.length-1);return n>=0xac00&&n<=0xd7a3&&(n-0xac00)%28?'이':'가';}
function fallback(frame,casual=false){
 if(!frame)return null;const who=frame.other;
 if(frame.actor==='OTHER')return casual?`${who}${particle(who)} 해준 거지.`:`${who}${particle(who)} 해준 거죠.`;
 return casual?`${who}에게 해준 거지.`:`${who}에게 해주신 거죠.`;
}
module.exports={validate,fallback};
