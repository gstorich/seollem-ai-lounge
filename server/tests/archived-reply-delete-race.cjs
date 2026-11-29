'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-replay-race-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite')});
const db=require('../services/dbService'),archive=require('../services/conversationArchive'),turn=require('../services/generatedTurn'),policy=require('../services/contentAccess');
(async()=>{let release,started;const original=archive.hydrateRows;try{
 db.createUser({id:'synthetic',hearts:50});
 db.appendMessages('synthetic','chaewon',[{id:'reply_race',sender:'ai',text:'synthetic',createdAt:Date.now()-10}]);
 db.saveChatRequest('synthetic','race',{success:true,isAiGenerated:true,contentAudience:'general',contentPolicyVersion:policy.version,replyId:'reply_race',archivedReply:{characterId:'chaewon',messageId:'reply_race'}});
 const loaded=new Promise(r=>started=r);archive.hydrateRows=async()=>{started();await new Promise(r=>release=r);return [{text:'synthetic'}]};
 const req={user:db.getUser('synthetic')},res={code:200,status(n){this.code=n;return this},json(body){this.body=body;return this}};
 const pending=turn(req,res,{character:{id:'chaewon'},message:'synthetic',requestId:'race',kind:'chat',cost:3.7});await loaded;
 db.deleteRoom('synthetic','chaewon');db.reopenRoom('synthetic','chaewon');release();await pending;
 assert.equal(res.code,409);assert.equal(res.body.error,'REQUEST_EXPIRED');assert.equal(res.body.partnerReply,undefined);assert.equal(db.getUser('synthetic').hearts,50);
 console.log('PASS archived replay cannot reveal a reply after deletion during read');
 }finally{archive.hydrateRows=original;db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
