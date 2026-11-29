'use strict';
// GEMINI_MODEL writes replies; GEMINI_ANALYSIS_MODEL serves safety checks,
// memory recording and draft review.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-model-split-'));
Object.assign(process.env,{NODE_ENV:'test',GEMINI_API_KEY:'synthetic',GEMINI_MODEL:'writer-model',GEMINI_ANALYSIS_MODEL:'analysis-model',CHAT_WRITER:'gemini',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json')});
require('./mock-llm.cjs');const mocked=global.fetch;const calls=[];
global.fetch=async(url,options)=>{const u=String(url);if(u.startsWith('https://generativelanguage.googleapis.com/')){const model=decodeURIComponent(u.split('/models/')[1].split(':')[0]);const p=JSON.parse(options.body);calls.push({model,prompt:p.systemInstruction.parts[0].text});}return mocked(url,options);};
const llm=require('../services/llmService'),characters=require('../services/characterService');
(async()=>{try{
 await llm.generateReply(characters.getAllCharacters()[0],[{role:'user',content:'오늘 산책 다녀왔어요'}],{verifiedAdult:false,testModel:'x'});
 const writers=calls.filter(c=>c.prompt.startsWith('[서버 콘텐츠 접근 정책]'));
 const analysis=calls.filter(c=>!c.prompt.startsWith('[서버 콘텐츠 접근 정책]'));
 assert(writers.length>=1,'a writer call happened');
 assert(writers.every(c=>c.model==='writer-model'),'writer uses GEMINI_MODEL: '+writers.map(c=>c.model));
 assert(analysis.length>=1,'analysis calls happened');
 assert(analysis.every(c=>c.model==='analysis-model'),'analysis uses GEMINI_ANALYSIS_MODEL: '+analysis.map(c=>c.model+':'+c.prompt.slice(0,20)));
 console.log('gemini model split: ok',{writer:writers.length,analysis:analysis.length});process.exit(0);
}catch(e){console.error(e);process.exit(1);}})();
