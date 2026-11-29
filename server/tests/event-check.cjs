'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'azit-grounding-'));
Object.assign(process.env, {
  NODE_ENV: 'test', GEMINI_API_KEY: 'synthetic', VENICE_API_KEY: 'synthetic',
  CHAT_WRITER: 'venice', SAFETY_CLASSIFIER: 'jev_hybrid', TYPESAFE_API_KEY: 'synthetic',
  SQLITE_FILE: path.join(dir, 'db.sqlite'), DATABASE_FILE: path.join(dir, 'db.json')
});
require('./mock-llm.cjs');
const mockedFetch = global.fetch;
const user = content => ({role: 'user', content});
const character = content => ({role: 'assistant', content});
let writerCalls = 0;
const answer = value => new Response(JSON.stringify(value));
global.fetch = async (url, options) => {
  const body = JSON.parse(options.body);
  if (String(url) === 'https://api.venice.ai/api/v1/chat/completions') {
    writerCalls++;
    const prompt = body.messages[0].content;
    assert.match(prompt, /짧은 답은 직전 질문/);
    assert.match(prompt, /새 화제는 연결이 있을 때만/);
    if (body.messages.at(-1).content.includes('뭘 들었어요')) {
      return answer({choices:[{finish_reason:'stop',message:{
        content:JSON.stringify({reply:'빗소리요.',roomLeft:false})
      }}]});
    }
    if (body.messages.at(-1).content.includes('갑자기 조용해졌어요')) {
      return answer({choices:[{finish_reason:'stop',message:{
        content:JSON.stringify({reply:'저녁은 드셨어요?',roomLeft:false})
      }}]});
    }
    if (body.messages.at(-1).content.includes('못ㅅ휨')) {
      return answer({choices:[{finish_reason:'stop',message:{
        content:JSON.stringify({reply:'발은 좀 괜찮아요? 축의금까지 고생 많으셨네요',roomLeft:false})
      }}]});
    }
    const correction = prompt.includes('[이번 한 번의 교정]');
    return answer({choices: [{finish_reason: 'stop', message: {
      content: JSON.stringify({
        reply: correction ? '제가 엉뚱한 얘기를 꺼냈네요.' : '축가는 그래서 있었어요? ㅋㅋ', roomLeft: false
      })
    }}]});
  }
  if (body.systemInstruction?.parts[0]?.text.includes('1:1 대화 초안 검사기')) {
    return answer({candidates: [{finishReason: 'STOP', content: {
      parts: [{text: JSON.stringify({sources: [], reason: '', ok: true})}]
    }}]});
  }
  assert.match(String(url), /^https:\/\/(?:api\.typesafe\.ai\/v1\/systemone|generativelanguage\.googleapis\.com\/)/);
  return mockedFetch(url, options);
};
const llm = require('../services/llmService');
const grounding = require('../services/recentTurnGrounding');
const profile = require('../services/characterService').getAllCharacters()[0];

(async () => {
  const prior = [
    user('결혼식 다녀왔어요'),
    character('축의금 들고 가기 힘들었겠어요'),
    user('분위기 좋았어요'),
    character('아까 제가 그렇게 말해서요')
  ];
  const correction = user('분위기 좋다곤 제가 했는데 너무 맥락이 안맞네요');
  const fixed = await llm.generateReply(profile, [...prior, correction], {verifiedAdult: false});
  assert.match(fixed.text, /헷갈렸/);
  assert.equal(writerCalls, 0, 'A verified attribution correction should not call the writer');
  assert.equal(grounding.verifiedSpeakerCorrection([...prior, character('분위기 좋았어요'), correction], false), null);
  assert.equal(grounding.verifiedSpeakerCorrection([user('결혼식 갔어요'), correction], false), null);

  assert.equal(grounding.identityReply([user('동생이 실제 사람이에요?')], false), null);
  const identity = await llm.generateReply(profile, [...prior, user('혹시 실제 사람이에요?')], {verifiedAdult: false});
  assert.match(identity.text, /AI 캐릭터/);
  assert.equal(writerCalls, 0);
  const feedback = user('축가 얘기는 갑자기 왜 해요');
  const repaired = await llm.generateReply(profile, [...prior, feedback], {verifiedAdult: false});
  assert.match(repaired.text, /^제가 엉뚱한 얘기를 꺼냈네요\.?$/);
  assert.equal(writerCalls, 2, 'A rejected draft should get one rewrite');
  assert.equal(grounding.deflectsFeedback([user('축가 얘기 해요')], '어떤 축가요?'), false);
  const actualMeaning = await llm.generateReply(profile, [
    character('창문 열고 빗소리를 들었어요'), user('뭘 들었어요?')
  ], {verifiedAdult: false});
  assert.match(actualMeaning.text, /^빗소리요\.?$/);
  assert.equal(writerCalls, 3);
  const ambiguous = await llm.generateReply(profile, [
    user('오늘 동네만 한 바퀴 돌았어요'), character('그걸 보면 기분이 풀리죠'), user('뭘 봐요?')
  ], {verifiedAdult: false});
  assert.match(ambiguous.text, /말을 좀 애매하게 했/);
  assert.equal(writerCalls, 3, 'A verified unresolved reference uses no writer call');
  assert.equal(grounding.unclearReferenceReply([user('정원에 핀 꽃 보고 왔어요'), character('그걸 보면 기분이 풀리죠'), user('뭘 봐요?')], false), null);
  assert.equal(grounding.priorMeaningInstruction([character('책을 읽었어요'), user('뭘 읽는 게 좋을지 추천해 주세요')]), '');
  const result = await llm.generateReply(profile, [
    user('요즘 허전해요'),character('그럴 때 있죠'),user('사람들 다 가니까 갑자기 조용해졌어요')
  ],{verifiedAdult:false});
  assert.match(result.text,/조용해지면 더 허전/);
  assert.equal(result.noChargeRecovery,true);
  assert.equal(writerCalls,5,'Two deflecting replies should reach the fallback');
  const affect = require('../services/contextReaction');
  assert.equal(affect.indirectEmotion([user('허전해요'),character('그랬군요'),user('사람들 가니까 조용해졌어요. 맛집 추천해 주세요')]),null);
  assert.equal(affect.indirectEmotion([user('서운해요'),character('그랬군요'),user('한참 기다렸는데 결국 취소됐어요')]),'cancelled');
  assert.equal(affect.indirectEmotion([user('답답해요'),character('그랬군요'),user('문자 보냈는데 아직 아무 답도 없어요')]),'waiting');
  const rest = await llm.generateReply(profile,[character('저는 집에서 쉬었어요'), user('결혼식 갔다오느라고 못ㅅ휨')],{verifiedAdult:false});
  assert.match(rest.text,/다녀오느라 못 쉬/);
  assert.equal(rest.noChargeRecovery,true);
  assert.equal(affect.ordinaryEvent([user('결혼식 다녀왔는데 발이 아파요')]),null);
  assert.equal(affect.ordinaryEvent([user('결혼식 다녀왔어요'),character('고생하셨겠어요'),user('고생까진 아니고 시간이 아까웠어요')]),'time');
  console.log('PASS: verified speaker correction, ambiguous evidence, and rejected topic deflection through the reply pipeline');
})().finally(() => fs.rmSync(dir, {recursive: true, force: true})).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
