'use strict';

const normalize = text => text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

function verifiedSpeakerCorrection(history, casual) {
  const latest = history.at(-1);
  if (latest?.role !== 'user') return null;
  // Only resolve explicit first-person corrections with an exact earlier quote.
  const match = latest.content.match(/^(?:아니요?[, ]+)?[“"']?([^\n?!]{2,40}?)[”"']?\s*(?:라고\s*(?:말|얘기)?한\s*(?:건|거는)|다곤|고\s*한\s*(?:건|거는))\s*(?:제가|내가)\s*(?:했|말했|얘기했)(?:는데요?|어요|죠|어|습니다)(?=$|[,.!\s])/u);
  if (!match) return null;
  const phrase = normalize(match[1]);
  if (phrase.length < 4) return null;
  const earlier = history.slice(0, -1);
  const userSaidIt = earlier.some(turn => turn.role === 'user' && normalize(turn.content).includes(phrase));
  const characterAlsoSaidIt = earlier.some(turn => turn.role === 'assistant' && normalize(turn.content).includes(phrase));
  if (!userSaidIt || characterAlsoSaidIt) return null;
  return casual ? '아 맞아, 네가 한 말이었지. 내가 헷갈렸어.' : '아 맞아요, 하신 말씀이었죠. 제가 헷갈렸어요.';
}

function isDialogueFeedback(text) {
  return /(?:뜬금없|(?:맥락|앞뒤).{0,12}(?:안\s*맞|없|이상)|사람\s*같지\s*않|갑자기.{0,25}(?:얘기|이야기).{0,12}(?:왜|해요|나옴|나와|튀어나)|(?:얘기|이야기).{0,12}갑자기.{0,8}왜|왜.{0,25}(?:뜬금|그런\s*말))/u.test(text || '');
}

const instruction = '짧은 답은 직전 질문에 이어서 읽고, 연속 메시지는 마지막 설명이나 정정을 반영해 한 번에 답하세요. 상대가 말한 장면에 소품·행동을 지어내거나 평범한 말을 평가하지 마세요. 새 화제는 연결이 있을 때만 꺼내세요.';

const greetingInstruction = '20~40자 정도로 인사 한마디, 또는 인사와 내가 좋아하는 평범한 화제 하나만. 이름 소개나 질문은 꼭 자연스러울 때만. 처음 뵙겠네요·편하게 이야기 나눠요 같은 진행 멘트는 빼고 지금 톡하듯 말하세요. 상대의 취향·성격·외모를 추측하거나 어디서 본 것처럼 말하지 마세요.';

function identityReply(history, casual) {
  const latest = history.at(-1);
  if (latest?.role !== 'user') return null;
  const directQuestion = /^(?:혹시\s*)?(?:진짜\s*|실제\s*)?(?:사람(?:이에요|인가요|이세요|이야|이니|맞아요)|(?:너|당신)(?:는|은)?\s*(?:AI|인공지능)(?:야|예요|인가요|에요)?|(?:AI|인공지능)(?:인가요|야|예요|에요))\s*[?？.!]*$/iu;
  if (!directQuestion.test(latest.content.trim())) return null;
  return casual ? '난 AI 캐릭터야.' : '저는 AI 캐릭터예요.';
}

function priorMeaningInstruction(history) {
  const [previous, latest] = history.slice(-2);
  if (previous?.role !== 'assistant' || latest?.role !== 'user') return '';
  const question = latest.content.trim().match(/^(?:뭘|뭐를|무엇을)\s*(들|봐|봤|보|읽|말하|말했)[가-힣\s]{0,12}[?？.!]*$/u);
  if (!question) return '';
  const stem = {들: /들|듣/, 봐: /봐|보|봤/, 봤: /봐|보|봤/, 보: /봐|보|봤/}[question[1]] || new RegExp(question[1], 'u');
  if (!stem.test(previous.content)) return '';
  return '내가 직전에 쓴 말의 뜻을 묻고 있어요. 그 말과 앞선 두 발화에서 대상을 확인하고 짧게 답하세요. 뚜렷한 대상이 없으면 제가 말을 애매하게 했다고 바로잡으세요. 새 소품이나 경험을 지어내거나 다른 질문으로 넘기지 마세요.';
}

function unclearReferenceReply(history, casual) {
  if (!priorMeaningInstruction(history)) return null;
  const [event, previous, latest] = history.slice(-3);
  if (event?.role !== 'user') return null;
  // An isolated outing report names no sight or sound. Only resolve the
  // narrow case where the character then points to one without naming it.
  if (!/^(?:오늘|어제|아까)?\s*[가-힣 ]{2,28}(?:다녀왔|한 바퀴 돌았|산책했)(?:어요|습니다|어|네요)[.\s]*$/u.test(event.content.trim())) return null;
  if (!/^(?:그걸|그거(?:를)?|그런\s*건)\s*(?:오랜만에\s*)?(?:보면|들으면)(?:\s|,)/u.test(previous.content.trim())) return null;
  // Keep earlier concrete context available to the model. A first exchange
  // with only this report and a self-contained greeting has no such context.
  const earlier = history.slice(0, -3);
  if (earlier.length > 1 || earlier.some(turn => turn.role !== 'assistant' || !/^(?:안녕|오늘.{0,5}뭐|뭐\s*하)/u.test(turn.content))) return null;
  if (/\n/u.test(latest.content)) return null;
  return casual ? '내가 말을 좀 애매하게 했네.' : '제가 말을 좀 애매하게 했네요.';
}

function feedbackInstruction(history) {
  const latest = history.at(-1);
  if (latest?.role !== 'user' || !isDialogueFeedback(latest.content)) return '';
  return '상대가 내 직전 답을 지적했습니다. 무엇을 잘못 짚었는지 짧게 바로잡고, 웃음 표시나 새 질문 없이 마무리하세요.';
}

function deflectsFeedback(history, reply) {
  if (!feedbackInstruction(history)) return false;
  return /[?？]|(?:있었|없었)(?:어요|어)\s+(?:있었|없었)(?:어요|어)|ㅋ{2,}|ㅎ{2,}|반성하게\s*되/u.test(reply);
}

function feedbackReply(casual) {
  return casual ? '내가 얘기를 엉뚱하게 이어갔네.' : '제가 이야기를 엉뚱하게 이어갔네요.';
}

// An unconditional request to drop the current topic needs only an acknowledgement.
function stopTopicReply(text, casual = false) {
  if (typeof text !== 'string') return null;
  const stop = /^(?:이|그|저)\s*(?:얘기|이야기|주제)(?:는|를|은|을)?\s*(?:이제\s*)?(?:그만(?:해요|하자|해|하고\s*싶어요|하고\s*싶어|해\s*주세요|해\s*줘)?|하지\s*말(?:아요|아|자|아\s*주세요|아\s*줘))[.!\s]*(?:다른\s*(?:얘기|이야기|주제)(?:를|로)?\s*(?:해요|하자|하죠|넘어가요|넘어가자)[.!\s]*)?$/u;
  if (!stop.test(text.trim())) return null;
  return casual ? '알겠어. 그 얘기는 그만할게.' : '알겠어요. 그 얘기는 그만할게요.';
}

module.exports = { stopTopicReply, instruction, greetingInstruction, identityReply, priorMeaningInstruction, unclearReferenceReply, verifiedSpeakerCorrection, feedbackInstruction, deflectsFeedback, feedbackReply };
