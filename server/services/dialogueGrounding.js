'use strict';
// A character must not assert it disturbed or detained the user unless the
// user said so; merely being tired or having work is not that evidence.
function ungroundedInterference(history,reply){
 const user=history.filter(m=>m.role==='user').map(m=>m.content||'').join('\n');
 if(/(?:방해|붙잡|귀찮|시간\s*뺏|시간\s*빼앗)/.test(user))return false;
 return /(?:제가|내가|저\s*때문에|저희가).{0,24}(?:방해(?:했|한|했나|하는)|붙잡(?:았|고\s*있|아|은)|시간을?\s*(?:뺏|빼앗))/.test(reply);
}
function ungroundedPreparation(history,reply){
 const user=history.filter(m=>m.role==='user').map(m=>m.content||'').join('\n');
 if(/(?:준비|옷\s*갈아|씻고|씻었|일어났|일어나서)/.test(user))return false;
 return /(?:출근\s*준비|준비\s*중|준비하고\s*계|준비하시는|준비하셨|(?:잘|잠잘)\s*준비(?:를)?\s*하)/.test(reply);
}
function falseSleepEvent(history,reply){
 const latest=history.filter(m=>m.role==='user').at(-1)?.content||'';
 if(!/(?:안\s*잔|안\s*잤|자지\s*않)/.test(latest))return false;
 return /(?:재운|재웠|깨운|깨웠|주무시던|자고\s*있던)/.test(reply);
}
function sleepDuringFeedback(history,reply){
 const latest=history.filter(m=>m.role==='user').at(-1)?.content||'';
 if(!/(?:대화|답변|메시지|메세지|말투|질문|대답|문장|화자|헷갈)/.test(latest))return false;
 if(/(?:잠|자다|자요|자고|주무|수면)/.test(latest))return false;
 return /(?:잠들|잠자|잠을|자러|주무|숙면|취침|잘게|자야|잘 *시간|쉬러 *가|마무리.{0,12}(?:쉬|자|가))/.test(reply);
}
function isClearStatement(latest){
 if(typeof latest!=='string'||/[?？]|(?:뭐|무엇|왜|어떤|누가|누구|언제|어디|어떻게|궁금|알려|여쭤|물어)/.test(latest))return false;
 return /(?:제가|저는|내가|나는)/.test(latest)&&/(?:사줬|사주었|추천했|선물했|만났|먹었|마셨|봤어|봤어요|다녀왔|좋아해|싫어해|했어요|했습니다|했어)/.test(latest);
}
function falseQuestionAssumption(history,reply){
 const latest=history.filter(m=>m.role==='user').at(-1)?.content||'';
 if(!isClearStatement(latest))return false;
 return /(?:왜|어째서).{0,20}(?:궁금해|물어|질문|여쭈)|(?:그걸|이걸).{0,10}왜.{0,12}(?:물|궁금)|왜.{0,20}(?:얘기|이야기)(?:야|예요|죠|하)|왜.{0,25}(?:나온|나왔|나오)|(?:갑자기|뜬금없이).{0,5}웬/.test(reply);
}
function userPerspectiveLeak(history,reply){
 const user=history.filter(m=>m.role==='user'),latest=user.at(-1)?.content||'';
 if(!/(?:누가.{0,20}누구|누가.{0,20}(?:한테|에게)|누구.{0,20}누구)/.test(latest))return false;
 const prior=user.slice(0,-1).slice(-6).map(m=>m.content||'').join('\n');
 if(/(?:아니요|아뇨|아니|제가\s*아니라)/.test(prior) && /(?:제가|내가).{0,24}정정(?:했|하였|한\s*거)/.test(reply))return true;
 if(!/(?:제게|저에게|저한테|나에게|나한테)/.test(prior))return false;
 return /(?:가|이|께서)\s*(?:제게|저에게|저한테|나에게|나한테)/.test(reply);
}
module.exports={ungroundedInterference,ungroundedPreparation,falseSleepEvent,userPerspectiveLeak,sleepDuringFeedback,falseQuestionAssumption,isClearStatement};
