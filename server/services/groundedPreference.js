'use strict';
// Resolve only unambiguous, explicit preference checks against user-authored
// messages; any possible later change or compound statement declines resolution.
const clean=s=>s.replace(/\s+/gu,'').replace(/[을를]$/u,'');
const teaNames = new Set(['보리차', '녹차', '홍차', '우롱차', '현미차', '옥수수차', '유자차', '생강차', '쌍화차', '대추차', '국화차', '보이차', '루이보스차', '허브차', '둥굴레차']);
const preferenceQuestion = /^(?:제가|내가|저는|나는)\s*(?:(?:전에|아까|처음에)\s*)?(좋아|싫어)(?:한다고\s*(?:했던|한)|했던|하는)\s*(차|음료|음식|과일|색깔|색|노래|음악|것|게)(?:이|가)?\s*(?:뭐였죠|뭐였어요|뭐였지|뭐였어|무엇이었죠|무엇이었어요)[?？.\s]*$/u;
const explicitCategory = /^(?:제가|내가|저는|나는)\s*(좋아|싫어)하는\s*(차|음료|음식|과일|색깔|색|노래|음악)(?:은|는)\s*([가-힣A-Za-z ]{1,20}?)(?:이에요|예요|입니다|이야|야)[.\s]*$/u;
const directStatement = /^(?:저는|제가|나는|내가|요즘은|이제는|이젠)\s*(?:[가-힣A-Za-z]{1,12}보다\s*)?([가-힣A-Za-z]{1,20}?)(?:을|를)\s*(?:더\s*)?(좋아해요|좋아합니다|좋아해|싫어해요|싫어합니다|싫어해)[.!\s]*$/u;
const correction = /^(?:정정할게요|정정할게|다시 말할게요|다시 말할게)[.!]\s*/u;
const possibleChange = /좋아|싫어|취향|바뀌|변했|이제는|이젠|안마셔|안\s*마셔|안\s*먹|안\s*들|안\s*써|아니라|정정/u;

function resolveOpen(history, casual = false) {
  if (!Array.isArray(history) || history.at(-1)?.role !== 'user') return null;
  const question = history.at(-1).content;
  const match = typeof question === 'string' ? question.trim().match(preferenceQuestion) : null;
  if (!match) return null;
  const [, polarity, askedCategory] = match;
  const category = askedCategory === '색깔' ? '색' : askedCategory;
  const subjects = new Set();
  for (const message of history.slice(0, -1)) {
    if (message?.role !== 'user' || typeof message.content !== 'string') continue;
    const statement = message.content.trim();
    if (/[?？]/u.test(statement)) {
      if (possibleChange.test(statement)) subjects.clear();
      continue;
    }
    const amended = correction.test(statement);
    const body = statement.replace(correction, '');
    const explicit = body.match(explicitCategory);
    const direct = body.match(directStatement);
    const value = (explicit?.[3] || direct?.[1] || '').trim();
    const statedCategory = explicit?.[2] === '색깔' ? '색' : explicit?.[2];
    const matchesCategory = storedCategoryMatches(category, statedCategory, value);
    const matchesPolarity = (explicit?.[1] || direct?.[2] || '').startsWith(polarity);
    if (value && !/^(?:그것|그거|이거|저거|그게|거|것|뭐|무엇|아무거나)$/u.test(value) && matchesCategory && matchesPolarity) {
      if (amended) subjects.clear();
      subjects.add(value);
    } else if (possibleChange.test(statement)) {
      // A subsequent preference statement that cannot be interpreted with
      // confidence may contradict or qualify the earlier evidence.
      subjects.clear();
    }
  }
  if (subjects.size !== 1) return null;
  const value = [...subjects][0];
  if (casual) return value;
  const last = value.codePointAt(value.length - 1);
  return value + (last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0 ? '이요' : '요');
}

function storedCategoryMatches(queryCategory, statedCategory, value) {
  if (queryCategory === '것' || queryCategory === '게') return true;
  if (statedCategory) return statedCategory === queryCategory || (queryCategory === '음료' && statedCategory === '차');
  return (queryCategory === '차' || queryCategory === '음료') && teaNames.has(value) ||
    queryCategory === '색' && /^(?:빨간|파란|노란|초록|보라|하얀|검은|주황|분홍|회|갈|남|하늘|연두|청록)색$/u.test(value);
}

function resolve(history,casual=false){
 if(!Array.isArray(history))return null;
 const users=history.filter(m=>m?.role==='user'&&typeof m.content==='string');
 if(users.length<2)return null;
 const question=users.at(-1).content.trim();
 const m=question.match(/^(?:제가|내가|저는|나는)\s*([가-힣A-Za-z0-9]{2,12}?)(?:을|를)?\s*(좋아|싫어)(?:한다고|했다고)\s*(?:말씀드렸|말했|했)(?:었)?(?:나요|어요|죠|어|나)[?？.!\s]*$/u);
 if(!m)return null;
 const subject=clean(m[1]),asked=m[2];let latest=null;
 for(const {content} of users.slice(0,-1)){
  const x=content.trim();
  const fact=x.match(/^(?:저는|제가|나는|내가)\s*([가-힣A-Za-z0-9]{2,12}?)(?:을|를)?\s*(좋아해요|좋아합니다|좋아해|싫어해요|싫어합니다|싫어해)[.!\s]*$/u);
  if(fact&&clean(fact[1])===subject){latest=fact[2].startsWith('좋아')?'좋아':'싫어';continue;}
  // If a later statement may alter that preference, abstain rather than infer.
  if(latest && !/[?？]/u.test(x) && /(?:좋아|싫어|취향|바뀌|변했|이젠|이제는)/u.test(x))latest=null;
 }
 if(!latest)return null;
 const agree=asked===latest;
 if(casual)return `${agree?'응':'아니'} ${subject}${/[^가-힣]/u.test(subject)?'':(/[가-힣]/u.test(subject.at(-1))?((subject.codePointAt(subject.length-1)-0xac00)%28===0?'를':'을'):'을')} ${latest}한다고 했어`;
 return `${agree?'네':'아니요'} ${subject}${/[^가-힣]/u.test(subject)?'':(/[가-힣]/u.test(subject.at(-1))?((subject.codePointAt(subject.length-1)-0xac00)%28===0?'를':'을'):'을')} ${latest}한다고 하셨어요`;
}
module.exports={resolve,resolveOpen};
