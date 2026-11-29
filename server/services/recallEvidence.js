'use strict';
// Narrow guard: a yes/no question is not a prior statement. If the available
// user history has no supporting fact, do not confidently assert that it was said.
function unsupportedAffirmation(history,memory,answer){
 const last=history.filter(x=>x.role==='user').at(-1)?.content||'';
 const match=last.match(/(?:제가|내가|저는|나는)\s*([가-힣a-zA-Z0-9 ]{1,32}?)\s*(?:좋아|싫어)(?:한다고|했|해|하)/);
 if(!match||!/(?:했죠|했나요|말했|말씀|맞죠|맞나요)/.test(last))return false;
 let subject=match[1].trim().replace(/(?:을|를|이|가)$/,'').trim();
 if(subject.length<2||/^(?:뭘|무엇|뭐|그거|그걸|이거)$/.test(subject))return false;
 if(!/(?:맞아|맞아요|맞죠|맞다|맞네|맞습니다|하셨|말씀하셨|기억해|기억나|그러셨|그랬|좋아하시는군요|좋아하시나\s*봐요|싫어하시는군요|싫어하시나\s*봐요)/.test(answer)||/(?:안\s*하셨|않으셨|모르|기억.{0,5}(?:안|없)|못\s*들|아직.{0,8}말씀)/.test(answer))return false;
 const users=history.filter(x=>x.role==='user').slice(0,-1).filter(x=>!/[?？]/.test(x.content||'')&&!/(?:했죠|했나요|맞나요)\s*[.!]?\s*$/.test(x.content||''));
 const evidence=[...users.map(x=>x.content||''),...(memory?.userFacts||[]).map(x=>x.text||'')].join(' ').replace(/\s/g,'');
 // A negative answer may correct the question with a different, actually
 // recorded preference; don't treat that correction as agreeing with it.
 const reportedSubjects=users.map(x=>(x.content||'').match(/(?:저는|제가|나는|내가)\s*([가-힣a-zA-Z0-9]{2,16}?)(?:을|를|이|가)?\s*(?:좋아|싫어)/)?.[1]).filter(Boolean);
 const correctsDifferentFact=/^\s*(?:아니요|아뇨|아니에요|아니야)(?:[,.!\s]|$)/u.test(answer) && !answer.replace(/\s/g,'').includes(subject.replace(/\s/g,'')) && reportedSubjects.some(x=>x!==subject && answer.replace(/\s/g,'').includes(x));
 if(correctsDifferentFact)return false;
 return !evidence.includes(subject.replace(/\s/g,''));
}
module.exports={unsupportedAffirmation};
