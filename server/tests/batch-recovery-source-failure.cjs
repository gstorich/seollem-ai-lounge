'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-batch-source-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite')});
const db=require('../services/dbService'),turn=require('../services/generatedTurn');
(async()=>{const original=db.getConversationSources;try{
 db.createUser({id:'synthetic',hearts:50});db.saveChatRequest('synthetic','request',{characterId:'chaewon',batchMessageIds:['first','request'],success:false});
 for(const [reason,status,code] of [['CONVERSATION_CHANGED',409,'CONVERSATION_CHANGED'],['storage offline',503,'HISTORY_UNAVAILABLE']]){
  db.getConversationSources=async()=>{throw Error(reason)};const res={code:200,status(n){this.code=n;return this},json(body){this.body=body;return this}};
  await turn({user:db.getUser('synthetic')},res,{character:{id:'chaewon'},message:'synthetic',requestId:'request',kind:'chat',cost:3.7});
  assert.equal(res.code,status);assert.equal(res.body.error,code);assert.equal(res.body.costDeducted,0);assert.equal(db.getUser('synthetic').hearts,50);
 }
 console.log('PASS batch source errors return controlled no-charge responses');
 }finally{db.getConversationSources=original;db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
