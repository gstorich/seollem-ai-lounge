(function(root){
  'use strict';
  // Stable pacing per character; emotion and thinking are lightweight cues.
  function typingProfile(characterId){
    let hash=0;for(const ch of String(characterId||''))hash=(hash*31+ch.codePointAt(0))>>>0;
    return {msPerChar:45+(hash%21),typoHabit:hash%3};
  }
  function emotionBurst(text){return /헐|어머|대박|미쳤|설레|두근|화나|짜증|어떡|뭐야.{0,3}[!?]|[!?]{2,}|[ㅋㅎ]{4,}/u.test(String(text||''));}
  function needsThought(text){return /고민|어떻게\s*생각|어떡해야|어떻게\s*해야|진지하게|결정해야|걱정돼|어려운\s*문제|상담/u.test(String(text||''));}
  function typingDuration(text,random=Math.random,context={}){
    const content=String(text||'').trim();
    const characters=Array.from(content.replace(/\s/g,'')).length;
    const pauses=(content.match(/[,.!?。…\n]/g)||[]).length*50;
    const profile=typingProfile(context.characterId);
    const excited=emotionBurst(context.fullText||content);
    const multiplier=excited?0.60:1;
    const thought=needsThought(context.userText)?1200+random()*700:0;
    if(characters<=3&&!thought)return Math.round(Math.max(180,Math.min(350,160+characters*35+random()*50)));
    return Math.round(Math.min(10000,Math.max(600,400+characters*(profile.msPerChar+random()*10)*multiplier+pauses+thought)));
  }
  function remainingDelay(text,elapsed=0,random=Math.random,context={}){
    const spent = Math.max(0, elapsed);
    const target = typingDuration(text,random,context);
    const remaining = Math.max(0, target - spent);
    return Math.round(spent >= 2500 ? Math.min(150, remaining) : remaining);
  }
  // 첫인사(그리팅)는 대화방 진입 시 준비되는 즉시 바로 노출
  function greetingRemainingDelay(elapsed=0){
    return 0;
  }
  // Keep later bubbles distinct and retain variation by length and delivery tone.
  function subsequentBubbleDelay(text,random=Math.random,context={}){
    const characters = Array.from(String(text || '').trim().replace(/\s/g,'')).length;
    const profile = typingProfile(context.characterId);
    const fast = emotionBurst(context.fullText || text);
    const pace = (profile.msPerChar + random() * 10) * (fast ? 0.55 : 1);
    return Math.round(Math.min(fast ? 550 : 850, Math.max(fast ? 180 : 320, 225 + characters * pace * 0.45)));
  }
  // 실제 카카오톡처럼 1~3개의 자연스럽고 온전한 말풍선 호흡으로 분할 (상황에 따라 1개, 2개, 3개 가변)
  function splitIntoRealisticBubbles(text, options = {}) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    // 모델이 명시한 줄바꿈은 짧은 메시지라도 각각의 자연스러운 전송으로 표시합니다.
    if (raw.includes('\n')) {
      const lines=raw.split(/\r?\n+/).map(s=>s.trim()).filter(Boolean);
      if(lines.length>1) return lines.length<=3?lines:[lines[0],lines[1],lines.slice(2).join(' ')];
    }
    if (raw.length <= 20) return [raw];

    // 2. 명확한 종결 구두점(. ! ?) 뒤 공백 기준 분할 (상황에 따라 1~3개)
    // 말줄임표(...) 중간이나 감탄사 직후는 호흡이므로 자르지 않고, 온전한 단일 구두점 뒤에서만 분할
    const punctSplits = raw.split(/(?<=(?<!\.)[.!?~](?!\.))\s+/).map(s => s.trim()).filter(Boolean);
    if (punctSplits.length >= 2) {
      const result = [];
      for (const piece of punctSplits) {
        if (result.length === 0) {
          result.push(piece);
        } else if (result.length < 3 && result[result.length - 1].length >= 8 && piece.length >= 5) {
          result.push(piece);
        } else {
          result[result.length - 1] += ' ' + piece;
        }
      }
      if (result.length > 1) return result;
    }

    // 3. 구두점 없이 어절 단위로 긴 문장 (28자 이상)
    if (raw.length >= 28) {
      const endings = '(?:았어|었어|였어|겠어|했어|했네|하네|없네|있네|없어|있어|잖아|거든|이야|보자|하자|줄게|할게|갈게|올게|맞아|아냐|같아|끝내자|알았어|좋아|돼|마셔요|먹어요|있어요|없어요|좋아요|돼요|해요|했네요|하네요|없네요|있네요|했거든요|하거든요|있거든요|없거든요|거든요|이거든요|잖아요|인걸요|편이에요|편이죠|이에요|예요|시죠|텐데요|까요|답니다|랍니다|드려요|할게요|갈게요|올게요|볼게요|줄게요|맞아요|아니에요|같아요|좋겠어요|보세요|해보세요|있으세요|계세요)';
      const clauseSplits = raw.split(new RegExp('(?<=' + endings + ')\\s+')).map(s => s.trim()).filter(Boolean);
      if (clauseSplits.length >= 2) {
        const result = [];
        for (const piece of clauseSplits) {
          if (result.length === 0) {
            result.push(piece);
          } else if (result.length < 3 && result[result.length - 1].length >= 10 && piece.length >= 6) {
            result.push(piece);
          } else {
            result[result.length - 1] += ' ' + piece;
          }
        }
        if (result.length > 1) return result;
      }
      const endMatch = raw.match(/^(.{10,38}?(?:았어|었어|였어|겠어|했어|했네|하네|없네|있네|없어|있어|잖아|거든|이야|보자|하자|줄게|할게|갈게|올게|맞아|아냐|같아|끝내자|알았어|좋아|돼))\s+(.{6,})$/);
      if (endMatch) {
        return [endMatch[1].trim(), endMatch[2].trim()];
      }
    }

    // A long unpunctuated reply can still be sent in readable breaths.
    // Break only at whitespace, never inside a word, and preserve all text.
    if(raw.length>70){
      const parts=[];let remaining=raw;
      while(remaining.length>55&&parts.length<2){
        let cut=remaining.lastIndexOf(' ',45);
        if(cut<18)cut=remaining.indexOf(' ',45);
        if(cut<18||cut>=remaining.length-5)break;
        parts.push(remaining.slice(0,cut).trim());remaining=remaining.slice(cut).trim();
      }
      if(parts.length&&remaining){parts.push(remaining);return parts;}
    }
    return [raw];
  }
  function giftBubbleDelay(index,random=Math.random){return index===0?0:Math.round(90+random()*100);}
  const api={giftBubbleDelay,typingProfile,emotionBurst,needsThought,typingDuration,remainingDelay,greetingRemainingDelay,subsequentBubbleDelay,splitIntoRealisticBubbles};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AzitChatTiming=api;
})(typeof window==='object'?window:this);
