'use strict';
// This fixture must only run against a local test DB and with providers disabled.
if(process.env.NODE_ENV!=='test'||process.env.HOST!=='127.0.0.1'||!process.env.SQLITE_FILE||process.env.GEMINI_API_KEY||process.env.OPENAI_API_KEY||process.env.TYPESAFE_API_KEY||process.env.AZIT_R2_ENDPOINT)throw Error('ISOLATED_TEST_ENV_REQUIRED');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const parent=fs.realpathSync(path.dirname(process.env.SQLITE_FILE)),temp=fs.realpathSync(os.tmpdir());
if(parent===temp||!parent.startsWith(temp+path.sep)||fs.existsSync(process.env.SQLITE_FILE))throw Error('FRESH_TEMP_DATABASE_REQUIRED');
const llm=require('../../services/llmService');
llm.generateReply=async(_character,history)=>{if(history.at(-1)?.content==='합성 답변 오류')throw Error('SYNTHETIC_PROVIDER_FAILURE');return {isAiGenerated:true,text:'안녕하세요 반가워요',roomLeft:false,memory:{summary:'',userFacts:[],characterFacts:[],sharedEvents:[],openThreads:[],agreements:[],state:{scene:'',characterEmotion:'',userEmotion:'',relationship:'',lastBeat:'',sourceIds:[]}}};};
require('../../server');
