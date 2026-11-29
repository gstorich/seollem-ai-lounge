'use strict';
// Only gate repeated unsolicited advice. Explicit new sleep concerns remain answerable.
function repeatedSleepAdvice(history,reply){
 const latest=history.filter(x=>x.role==='user').at(-1)?.content||'';
 if(/(?:잠|자야|자고|자러|안\s*잔|안\s*잤|자지\s*않|잘\s*(?:거|게|래|까)|주무|졸|피곤|수면|취침|쉬어야|쉬고\s*싶)/.test(latest))return false;
 const advice=/(?:얼른|어서|이제|일찍|늦기\s*전에|푹|편히|편하게|빨리).{0,18}(?:주무|자(?:요|러|야|세요|고)|쉬(?:어|세요|어요|고|시|는)|눈\s*(?:좀\s*)?붙)/;
 if(!advice.test(reply))return false;
 return history.filter(x=>x.role==='assistant').slice(-8).filter(x=>advice.test(x.content||'')).length>=1;
}
module.exports={repeatedSleepAdvice};
