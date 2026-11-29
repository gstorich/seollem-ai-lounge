'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-speakers-'));
Object.assign(process.env,{NODE_ENV:'test',GEMINI_API_KEY:'synthetic',VENICE_API_KEY:'synthetic',CHAT_WRITER:'venice',SAFETY_CLASSIFIER:'jev_hybrid',TYPESAFE_API_KEY:'synthetic',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'db.json')});
require('./mock-llm.cjs');const mock=global.fetch;let writes=0,checkedOriginal=false;
global.fetch=async(url,opts)=>{
 if(String(url)==='https://api.typesafe.ai/v1/systemone'){const target=JSON.parse(opts.body).state.target;if(target.includes('hybrid-certain-safe'))checkedOriginal=true;return mock(url,opts);}
 if(String(url)==='https://api.venice.ai/api/v1/chat/completions'){if(JSON.parse(opts.body).messages[0].content.includes('화자 일치 검사기'))return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({consistent:true,sources:[],reason:''})}}]}));
  writes++;const b=JSON.parse(opts.body),ms=b.messages.filter(x=>x.role!=='system');const first=ms[0].content,last=ms.at(-1).content;
  assert.match(first,/화자 CHARACTER/);assert.equal(JSON.parse(first.split('\n')[1]),'나는 커피를 좋아해요');assert.match(last,/화자 USER/);assert(JSON.parse(last.split('\n')[1]).includes('hybrid-certain-safe'));
  const replyTo='T'+ms.length;
  return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({reply:'아 그건 제가 좋아한다고 한 거예요',roomLeft:false,replyTo})}}]}));
 }return mock(url,opts);
};
const llm=require('../services/llmService'),characters=require('../services/characterService');
(async()=>{try{const result=await llm.generateReply(characters.getAllCharacters()[0],[{role:'assistant',content:'나는 커피를 좋아해요'},{role:'user',content:'그건 누가 좋아한다고 했어요? hybrid-certain-safe'}],{verifiedAdult:false});assert.equal(writes,1,'a server-labelled turn must not require the model to generate a reference');assert(checkedOriginal,'safety must receive unwrapped original');assert(result.text);console.log('PASS: server-labelled roles and unmodified safety input');}finally{fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
