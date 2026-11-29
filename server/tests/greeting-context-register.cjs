'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-greeting-role-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'db.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),GEMINI_API_KEY:'synthetic-test-key',OPENAI_API_KEY:''});
require('./mock-llm.cjs');const fake=global.fetch,captured=[];global.fetch=async(url,options)=>{const p=JSON.parse(options.body);if(p.generationConfig?.responseSchema?.properties?.reply)captured.push(p);return fake(url,options)};
const llm=require('../services/llmService'),contexts=require('../services/conversationContext'),chars=require('../services/characterService'),behavior=require('../services/characterBehavior'),db=require('../services/dbService');
(async()=>{try{
 for(const timestamp of ['2026-11-07T09:00:00+09:00','2026-11-09T19:00:00+09:00']){const prompt=contexts.timeInstruction({generatedAt:Date.parse(timestamp)});assert(prompt.includes('Asia/Seoul'));assert(prompt.includes('요일만으로 정하지 마세요'));assert(prompt.includes('상대가 직접 말한 상황은 존중'));assert(!prompt.includes('주말에 맞는 여유'));}
 const all=chars.getAllCharacters(),polite=all.find(c=>behavior.getProfile(c).defaultRegister==='polite'),casual=all.find(c=>behavior.getProfile(c).defaultRegister==='casual');assert(polite&&casual);
 const totals=all.reduce((o,c)=>(o[behavior.getProfile(c).defaultRegister]=(o[behavior.getProfile(c).defaultRegister]||0)+1,o),{});assert(totals.polite>all.length*.75);assert(totals.casual>0&&totals.casual<all.length*.25);
 for(const c of all.filter(c=>!c.creatorDefinition))for(let i=0;i<20;i++){
  const card=behavior.buildDialogueCard(c,{greeting:true,seed:'fixture-'+i}),opening=card.match(/\[첫마디 연출\]\n([^\n]+)/)?.[1];assert(opening,'built-in character has an opening direction');
  assert(!/먼저\s*(?:말|인사)|말을?\s*걸었|프로필.*(?:보고|보다|훑어)|심심해서\s*말\s*걸/.test(opening),'opening direction must not invent who initiated or chose the match');
  assert(!/다들 바쁜 척|이 시간에 폰|방해는 아니/.test(opening),'opening direction must not presume other people or that the match interrupted the character');
  if(behavior.getProfile(c).defaultRegister==='polite')assert(!/반말/.test(opening),'opening direction must not override polite speech');
 }
 for(const c of [polite,casual]){
  const directive='새 대화가 연결되었습니다. 상대는 아직 아무 말도 하지 않은 낯선 사람입니다.',history=[{id:'greeting-fixture',role:'user',content:directive,createdAt:Date.now()}],conversation=contexts.prepare(history,null,{kind:'greeting',replyId:'reply_fixture'});const before=captured.length;
  const result=await llm.generateReply(c,history,{conversation,greeting:true});assert(result.isAiGenerated);
  const prompt=captured[before].systemInstruction.parts[0].text;assert(prompt.includes('누가 먼저 말을 걸었거나 상대를 선택했다는 설정 자체가 없습니다'));assert(prompt.includes('서비스 내부 지시이며 사용자가 보낸 메시지가 아닙니다'));
  assert(prompt.includes('상대에게서 메시지·톡·연락이 왔다고도 말하지 마세요'));assert(!prompt.includes('현재 시간대/장소의 현실감'));
  assert(!prompt.includes('내가 먼저 말 걸어줬으니까'));assert(!prompt.includes('프로필 보고 끌려서 먼저 말 걸었어요'));assert(!prompt.includes('서로 선택하고 연결된 관계'));
  assert(captured[before].contents.at(-1).parts[0].text.startsWith('[서비스 내부 생성 지시: 고객 발화가 아님]'));
  if(c===polite)assert(prompt.includes('첫 대화는 자연스러운 존댓말로 시작합니다'));else assert(prompt.includes('초면에 편한 반말을 쓸 수 있습니다'));
 }
 console.log('PASS greeting provider prompt distinguishes internal directive, neutral matching and stable majority-polite character profiles');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
