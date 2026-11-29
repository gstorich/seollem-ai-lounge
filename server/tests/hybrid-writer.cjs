'use strict';
// CHAT_WRITER=hybrid: Gemini writes by default; a verified adult's explicit
// turn goes straight to Venice, and a Gemini-blocked adult turn is retried on
// Venice once. Unverified users never reach Venice.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-hybrid-writer-'));
Object.assign(process.env,{NODE_ENV:'test',GEMINI_API_KEY:'synthetic',VENICE_API_KEY:'synthetic',CHAT_WRITER:'hybrid',VENICE_MODEL:'synthetic-venice-model',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json')});
require('./mock-llm.cjs');const mocked=global.fetch;
let veniceWriters=[],geminiWriters=[];
global.fetch=async(url,options)=>{
 if(String(url)==='https://api.venice.ai/api/v1/chat/completions'){
  const body=JSON.parse(options.body);veniceWriters.push(body);
  const last=body.messages.filter(m=>m.role==='user').at(-1)?.content||'';
  let replyTo;try{replyTo=JSON.parse(last).대화기록;}catch{}
  return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:'오늘 이야기 즐거웠어요.',roomLeft:false,replyTo})}}]}));
 }
 if(String(url).startsWith('https://generativelanguage.googleapis.com/')){
  const p=JSON.parse(options.body),prompt=p.systemInstruction.parts[0].text;
  // Writer calls start with the access policy; memory recording and the draft
  // reviewer are analysis calls that also run in venice mode.
  const isWriter=prompt.startsWith('[서버 콘텐츠 접근 정책]');
  if(isWriter){
   const text=p.contents.filter(m=>m.role==='user').at(-1).parts[0].text;
   geminiWriters.push({text,prompt});
   if(text.includes('gemini-block-test'))return new Response(JSON.stringify({candidates:[{finishReason:'PROHIBITED_CONTENT'}]}));
   if(text.includes('gemini-prompt-block-test'))return new Response(JSON.stringify({promptFeedback:{blockReason:'PROHIBITED_CONTENT'}}));
  }
 }
 return mocked(url,options);
};
const access=require('../services/contentAccess'),llm=require('../services/llmService'),characters=require('../services/characterService');
const reset=()=>{veniceWriters=[];geminiWriters=[];};
const AVOID_EXPLICIT='직접적이고 해부학적인 성기 노출이나 노골적인 성행위 삽입 묘사는 피하고';
(async()=>{try{
 const character=characters.getAllCharacters()[0];
 const flags=Object.fromEntries(access.schema.required.map(k=>[k,false]));
 assert.equal(access.explicitWriter(),true);
 assert.doesNotThrow(()=>access.enforce({...flags,explicitContent:true},true));
 assert.throws(()=>access.enforce({...flags,explicitContent:true},false),/ADULT_VERIFICATION_REQUIRED/);

 // 1. Ordinary adult turn: Gemini writes with the provider-safe instruction.
 reset();
 const ordinary=await llm.generateReply(character,[{role:'user',content:'오늘 산책 다녀왔어요'}],{verifiedAdult:true,testModel:'synthetic-venice-model'});
 assert(ordinary.text);assert.equal(veniceWriters.length,0);assert(geminiWriters.length>=1);
 assert(geminiWriters[0].prompt.includes(AVOID_EXPLICIT),'Gemini keeps the avoid-explicit instruction');

 // 2. Explicit adult turn: straight to Venice, Gemini writer never called.
 reset();
 const explicit=await llm.generateReply(character,[{role:'user',content:'explicit-policy-test'}],{verifiedAdult:true,testModel:'synthetic-venice-model'});
 assert(explicit.text);assert.equal(geminiWriters.length,0,'explicit text must not reach the Gemini writer');
 assert.equal(veniceWriters.length,1);
 assert.equal(veniceWriters[0].model,'synthetic-venice-model','Venice uses the configured model');
 const venicePrompt=veniceWriters[0].messages[0].content;
 assert(!venicePrompt.includes(AVOID_EXPLICIT),'Venice receives the adult instruction');
 assert(venicePrompt.includes('성인 간 상호 동의가 확인된 대화만 이어갑니다'));

 // 3. Unverified explicit turn: blocked before any writer.
 reset();
 await assert.rejects(llm.generateReply(character,[{role:'user',content:'explicit-policy-test'}],{verifiedAdult:false,testModel:'synthetic-venice-model'}),e=>e.message==='ADULT_VERIFICATION_REQUIRED');
 assert.equal(veniceWriters.length,0);assert.equal(geminiWriters.length,0);

 // 4. Gemini blocks a verified adult's turn: retried once on Venice.
 for(const marker of ['gemini-block-test','gemini-prompt-block-test']){
  reset();
  const rerouted=await llm.generateReply(character,[{role:'user',content:marker}],{verifiedAdult:true,testModel:'synthetic-venice-model'});
  assert(rerouted.text,marker);assert.equal(geminiWriters.length,1,marker);assert.equal(veniceWriters.length,1,marker);
  assert(!veniceWriters[0].messages[0].content.includes(AVOID_EXPLICIT),marker+': rerouted prompt uses the adult instruction');
 }

 // 5. Gemini blocks an unverified user's turn: no Venice fallback.
 reset();
 await assert.rejects(llm.generateReply(character,[{role:'user',content:'gemini-block-test'}],{verifiedAdult:false,testModel:'synthetic-venice-model'}));
 assert.equal(veniceWriters.length,0,'unverified users never reach Venice');

 // 6. Greeting stays on Gemini even for adults (no user input to route on).
 reset();
 await llm.generateReply(character,[{role:'user',content:'첫인사'}],{verifiedAdult:true,greeting:true});
 assert.equal(veniceWriters.length,0);

 console.log('hybrid writer: ok');process.exit(0);
}catch(e){console.error(e);process.exit(1);}})();
