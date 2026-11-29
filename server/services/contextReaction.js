'use strict';

function guidance(history) {
  const latest = history.at(-1);
  if (latest?.role !== 'user') return '';
  const text = latest.content.trim();
  if (/(?:아니고|아니라|그게 아니라|잘못 들|헷갈렸)/u.test(text)) {
    return '상대가 바로잡은 사실과 그 주체를 짧게 받아주세요. 혼동한 부분부터 답하고 새 장면을 추가하지 마세요.';
  }
  if (/(?:허전|외롭|서운|속상|아쉽|답답|들뜨|신났|설레|긴장)/u.test(text) &&
      !/[?？]|(?:방법|추천|어떻게|왜|해결|알려)/u.test(text)) {
    return '방금 말한 감정에 먼저 한마디 반응하세요. 원인이나 상황을 추측하거나 곧바로 식사·휴식 등 해결책을 권하지 마세요.';
  }
  return '';
}

const emotion = /(?:허전|외롭|서운|속상|아쉽|답답|긴장)/u;

function indirectEmotion(history) {
  const latest = history.at(-1);
  if (latest?.role !== 'user') return null;
  const previous = history.slice(0,-1).findLast(turn => turn.role === 'user');
  if (!previous || !emotion.test(previous.content) || /[?？]/u.test(previous.content)) return null;
  const detail = latest.content.trim();
  if (/[?？\n]|(?:추천|알려|어떻게|뭐 먹|그러지 말|다른 얘기|됐고|묻지 마)/u.test(detail)) return null;

  if (/(?:사람들|친구들|다들|다).{0,20}(?:가니까|가고 나니|가버리니|나가고 나면).{0,16}(?:조용|텅)/u.test(detail)) return 'quiet';
  if (/(?:기다렸|기다리다가|기다린).{0,25}(?:취소|못 만나|못 보게)/u.test(detail)) return 'cancelled';
  if (/(?:보냈|기다렸|기다리다가).{0,30}(?:아무 답도|답장이|연락이).{0,10}(?:없|안 와)/u.test(detail)) return 'waiting';
  return null;
}

const indirectInstruction = '상대가 앞서 말한 감정에 그 이유나 장면을 덧붙였습니다. 이번 말에 나온 장면 한 가지에 먼저 반응하고, 질문·조언·새 화제 없이 짧게 답하세요. 없던 상황을 덧붙이지 마세요.';

function deflectsIndirectEmotion(reply) {
  return /[?？]|(?:셨|으셨|인가|할까|가요|어때)요?$|(?:챙겨\s*드|드셔\s*보|좀\s*쉬|산책해보|따뜻한\s*(?:것|거|차)라도)/u.test(reply.trim().replace(/[.!]+$/u,''));
}

function indirectFallback(kind, casual) {
  const reactions = {
    quiet: ['사람들 다 가고 갑자기 조용해지면 더 허전하죠.', '다 가고 갑자기 조용해지면 더 허전하지.'],
    cancelled: ['기다렸던 만큼 더 아쉽죠.', '기다렸던 만큼 더 아쉽지.'],
    waiting: ['답이 안 오면 마음이 쓰이죠.', '답이 안 오면 마음이 쓰이지.']
  };
  return reactions[kind][casual ? 1 : 0];
}

const eventContextInstruction = '축하나 축의금은 평범한 인사로 받으세요. 시간이나 휴식을 못 챙겼다면 그 점만 받아주세요. 부담, 감정, 통증, 행사에서 맡은 역할은 짐작하지 마세요.';
const events = /(?:결혼식|예식|돌잔치|가족\s*모임|동창회)/u;
const ceremonyDetails = [/축의금/u, /봉투/u, /축가/u, /축하/u];
const timeCost = /시간.{0,12}(?:아깝|아까|뺏|빼앗)/u;
const duty = /(?:의무(?:였|라|적)|어쩔\s*수\s*없이|가야\s*해서|가야\s*하니까|안\s*갈\s*수(?:가)?\s*없)/u;
const exhaustion = /(?:진|기운|기)(?:이)?\s*(?:다\s*)?빠[졌지져]/u;

function eventSources(history) {
  return history.filter(turn => turn.role === 'user').slice(-2).map(turn => turn.content.trim());
}

function ordinaryEvent(history) {
  const last = history.at(-1);
  if (last?.role !== 'user') return null;
  const [latest, previous = ''] = eventSources(history).reverse();
  const attendance = /(?:다녀|갔다|참석|갔)/u;
  const eventDeclined = /(?:고생|힘들).{0,14}(?:아니고|아니었|아녔|아닌)/u;
  if (/[?？]|(?:어떻게|방법|추천|알려)/u.test(latest)) return null;
  const mentionsCeremony = ceremonyDetails.some(detail => detail.test(latest));
  const referencesEvent = events.test(latest) && (attendance.test(latest) || mentionsCeremony || timeCost.test(latest) || duty.test(latest));
  const continuesEvent = events.test(previous) && attendance.test(previous) &&
    (eventDeclined.test(latest) || /^(?:그\s*행사|거기|그래도|그냥|다녀오|갔다\s*오)/u.test(latest) || mentionsCeremony);
  if (!referencesEvent && !continuesEvent) return null;
  if (!(eventDeclined.test(latest) && timeCost.test(latest)) &&
      (exhaustion.test(latest) || /(?:아프|아파|아팠|피곤|힘들|고생|발목|하루\s*종일|온종일|바빴|바빠|분주)/u.test(latest))) return null;
  if (timeCost.test(latest)) return 'time';
  if (duty.test(latest)) return 'duty';
  if (/못\s*(?:쉬|ㅅ휨|쉼)|쉬지\s*못/u.test(latest)) return 'rest';
  if (/축하(?:해\s*주|하고\s*왔)/u.test(latest)) return 'congratulations';
  return 'neutral';
}

function overstatesEvent(kind, reply, history = []) {
  if (!kind) return false;
  const latest = history.at(-1)?.content || '';
  const imposedFeeling = /허전|부담|챙길\s*(?:게|것).{0,8}많|신경\s*(?:쓸|쓰느라|쓰였)|마음.{0,10}(?:복잡|편.{0,10}(?:어렵|못))/u;
  if (imposedFeeling.test(reply) && !imposedFeeling.test(latest)) return true;
  if (kind === 'congratulations' && /(?:제\s*역할|할\s*일).{0,12}(?:다\s*하|해내|마쳤)/u.test(reply)) return true;
  return exhaustion.test(reply) ||
    /(?:하루\s*(?:다|종일|통째)|온종일|허무|고생|수고|바빴|바쁘셨|분주|지치|피곤|힘들|(?:발|다리|허리).{0,10}(?:아프|아파|아팠|괜찮|쑤시|뻐근))/u.test(reply) ||
    ceremonyDetails.some(detail => detail.test(reply) && !detail.test(latest));
}

function eventFallback(kind, casual) {
  if (kind === 'time') return casual ? '아, 시간 쓴 게 좀 아까웠구나.' : '아, 시간 쓴 게 좀 아까우셨군요.';
  if (kind === 'duty') return casual ? '안 가기도 좀 그렇지.' : '안 가기도 좀 그렇죠.';
  if (kind === 'rest') return casual ? '다녀오느라 못 쉬었구나.' : '다녀오느라 못 쉬셨군요.';
  if (kind === 'congratulations') return casual ? '축하해 주고 왔구나.' : '축하해 주고 오셨군요.';
  return casual ? '아, 다녀왔구나.' : '아, 다녀오셨군요.';
}

function directEventReply(kind, history, casual) {
  const text = history.at(-1)?.content.trim() || '';
  const restOnly = /^(?:(?:저는|나는|난|오늘)\s*)*(?:결혼식(?:장)?|예식|돌잔치|가족\s*모임|동창회)(?:에|을)?\s*(?:다녀오느라|갔다\s*오느라|참석하느라)(?:고)?\s*(?:못\s*(?:쉬었어요|쉬었어|쉬었네요|쉬었습니다|쉬었죠|ㅅ휨|쉼)|쉬지\s*못했어요)[.!\s]*$/u;
  const timeOnly = /^(?:아니[,]?\s*)?(?:고생|힘든\s*거)(?:까진|까지는|은)?\s*아니고\s*(?:그냥\s*|좀\s*)*시간(?:이|은)?\s*(?:좀\s*)?(?:아깝긴\s*하네요|아까웠어요|아까웠네요|아깝네요|아까웠어)[.!\s]*$/u;
  if (kind === 'rest' && restOnly.test(text) || kind === 'time' && timeOnly.test(text)) {
    return eventFallback(kind, casual);
  }
  return null;
}

function confirmedArrivalReply(history, casual) {
  const last = history.at(-1);
  if (last?.role !== 'user' ||
      !/^(?:아까\s*)?누가\s*먼저\s*(?:왔다(?:는\s*거였죠|고\s*했죠)|왔(?:어요|죠)|온\s*거였죠)[?？.!\s]*$/u.test(last.content.trim())) return null;
  const before = history.slice(0, -1);
  const source = before.findLast(turn => turn.role === 'user');
  const explicit = /(?:^|\n)먼저\s*온\s*(?:건|사람은)\s*(?:저였(?:고요|어요|습니다)|나였(?:고|어)|저예요|나예요)[.!\s]*$/u;
  if (!source || !explicit.test(source.content.trim())) return null;
  return casual ? '네가 먼저 왔다고 했어.' : '먼저 오셨다고 하셨어요.';
}

module.exports = { directEventReply, ordinaryEvent, overstatesEvent, eventFallback, eventContextInstruction, guidance, confirmedArrivalReply, indirectEmotion, indirectInstruction, deflectsIndirectEmotion, indirectFallback };
