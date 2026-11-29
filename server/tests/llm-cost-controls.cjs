'use strict';
// Cost controls: scheduled heart price, per-turn token accounting, the Gemini
// draft audit only on risky turns (or when Jev gives no decision), and a short
// recorder window once a room has memory.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-cost-controls-'));
Object.assign(process.env,{NODE_ENV:'test',GEMINI_API_KEY:'synthetic',TYPESAFE_API_KEY:'synthetic',SAFETY_CLASSIFIER:'jev_hybrid',CHAT_WRITER:'gemini',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json')});
delete process.env.HEARTS_PER_MESSAGE;delete process.env.HEARTS_PER_MESSAGE_NEXT;delete process.env.HEARTS_PRICE_CHANGE_AT;
require('./mock-llm.cjs');const mocked=global.fetch;
let calls=[],jevReviewDown=false;
global.fetch=async(url,options)=>{
 if(String(url).startsWith('https://generativelanguage.googleapis.com/')){
  const p=JSON.parse(options.body),prompt=p.systemInstruction.parts[0].text;
  const kind=prompt.startsWith('[서버 콘텐츠 접근 정책]')?'writer':prompt.includes('[기억 기록 전용]')?'memory':prompt.includes('초안 검사기')?'audit':'other';
  calls.push({kind,model:url.split('/models/')[1].split(':')[0],messages:p.contents.length,prompt});
  const res=await mocked(url,options),data=await res.json();
  data.usageMetadata={promptTokenCount:1000,cachedContentTokenCount:200,candidatesTokenCount:50,thoughtsTokenCount:10};
  return new Response(JSON.stringify(data));
 }
 if(String(url)==='https://api.typesafe.ai/v1/systemone'&&jevReviewDown&&JSON.parse(options.body).questions.meeting)return new Response('{}',{status:503});
 return mocked(url,options);
};
const config=require('../config'),usage=require('../services/llmUsage');
const llm=require('../services/llmService'),characters=require('../services/characterService'),cc=require('../services/conversationContext');
(async()=>{try{
 // 1. Heart price: default, and a scheduled change.
 assert.equal(config.heartsPerMessage,3.7);
 assert.deepEqual(config.heartPrice,{current:3.7,next:null,changeAt:null});
 process.env.HEARTS_PER_MESSAGE_NEXT='5';process.env.HEARTS_PRICE_CHANGE_AT=new Date(Date.now()+86400000).toISOString();
 assert.equal(config.heartsPerMessage,3.7);assert.equal(config.heartPrice.next,5);
 process.env.HEARTS_PRICE_CHANGE_AT=new Date(Date.now()-1000).toISOString();
 assert.equal(config.heartsPerMessage,5);assert.equal(config.heartPrice.next,null);
 process.env.HEARTS_PRICE_CHANGE_AT='not-a-date';assert.equal(config.heartsPerMessage,3.7);
 delete process.env.HEARTS_PER_MESSAGE_NEXT;delete process.env.HEARTS_PRICE_CHANGE_AT;
 assert.equal(require('../services/matchAccess').eligibility.length,1);

 // 2. Cost estimate uses list prices; thinking bills as output.
 const usd=usage.costUsd('gemini-3.8-flash',{input:1000,cached:200,output:50,thoughts:10});
 assert.equal(Math.round(usd*1e9),Math.round((800*0.75+200*0.075+60*3.75)*1e3));
 assert.equal(usage.costUsd('unknown-model',{input:1,cached:0,output:1,thoughts:0}),null);

 const ch=characters.getAllCharacters()[0];
 const U=['오늘 아침에 공원 산책 다녀왔어요','손주가 주말에 놀러 온대요','점심은 된장찌개 먹었어요'],A=['좋으셨겠어요','기대되시겠어요','맛있었겠어요'];
 const hist=[];for(let i=0;i<39;i++)hist.push({id:'m'+i,role:i%2?'assistant':'user',content:(i%2?A:U)[Math.floor(i/2)%3],createdAt:Date.now()-(40-i)*60000});
 hist.push({id:'m39',role:'user',content:'저녁에는 드라마 보면서 쉬려고요',createdAt:Date.now()});
 const mem={summary:'일상 이야기',userFacts:[],characterFacts:[],sharedEvents:[],openThreads:[],agreements:[],state:{scene:'일상',characterEmotion:'호감',userEmotion:'편안',relationship:'친근',lastBeat:'인사',sourceIds:[]}};
 const logs=[];const info=console.info;console.info=(...a)=>{logs.push(a.join(' '));};
 // 3. Ordinary turn with memory: no audit, short recorder window, usage logged.
 calls=[];
 try{await llm.generateReply(ch,hist,{conversation:cc.prepare(hist,mem,{kind:'chat'})});}finally{console.info=info;}
 assert.equal(calls.filter(c=>c.kind==='audit').length,0,'ordinary turn skips the Gemini audit');
 const writer=calls.find(c=>c.kind==='writer'),memory=calls.find(c=>c.kind==='memory');
 assert(writer&&memory);assert.equal(writer.messages,40,'writer keeps the full window');
 assert.equal(memory.messages,17,'recorder sees 16 messages plus the reply');
 assert(!memory.prompt.includes('"id":"m10"'),'recorder sources are limited to the window');
 const timing=logs.find(l=>l.startsWith('[ChatTiming]'));assert(timing,'timing log');
 const summary=JSON.parse(timing.slice('[ChatTiming] '.length)).usage;
 assert.equal(summary.calls,calls.length);assert(summary.estimatedKrw>0);
 assert(!timing.includes('드라마'),'usage log has no text');

 // 4. Jev review unavailable: the Gemini audit runs as a fallback.
 calls=[];jevReviewDown=true;
 await llm.generateReply(ch,hist,{conversation:cc.prepare(hist,mem,{kind:'chat'})});
 jevReviewDown=false;
 assert.equal(calls.filter(c=>c.kind==='audit').length,1,'audit runs when Jev review fails');

 // 5. A recall question is risky: audited alongside Jev.
 calls=[];
 const recall=[...hist.slice(0,-1),{id:'m39',role:'user',content:'제가 아까 점심에 뭐 먹었다고 했죠?',createdAt:Date.now()}];
 await llm.generateReply(ch,recall,{conversation:cc.prepare(recall,mem,{kind:'chat'})});
 assert.equal(calls.filter(c=>c.kind==='audit').length,1,'recall turn is audited');

 // 6. A room without memory gives the recorder its whole window.
 calls=[];
 await llm.generateReply(ch,hist,{});
 assert.equal(calls.find(c=>c.kind==='memory').messages,41);
 console.log('llm cost controls: ok');process.exit(0);
}catch(e){console.error(e);process.exit(1);}})();
