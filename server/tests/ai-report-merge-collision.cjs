'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-report-merge-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_FILE:path.join(dir,'legacy.json'),SQLITE_FILE:path.join(dir,'db.sqlite'),JWT_SECRET:crypto.randomBytes(32).toString('hex')});
const db=require('../services/dbService'),reports=require('../services/aiReports');
try{
 db.createUser({id:'member-guest'});const member=db.linkPhone('member-guest','01000000001').user;
 db.createUser({id:'incoming'});db.createUser({id:'unrelated'});
 const add=db.sql.prepare("INSERT INTO ai_content_reports(id,user_id,character_id,message_id,category,detail,snapshot,created_at,updated_at) VALUES(?,?,?,?,?,'synthetic',?,1,1)");
 const snapshot=JSON.stringify({messages:[{id:'message',sender:'ai',text:'synthetic',target:true}]});
 add.run('existing',member.id,'character','message','quality',snapshot);add.run('incoming-report','incoming','character','message','quality',snapshot);add.run('incoming-other','incoming','character','other','quality',snapshot);add.run('unrelated-report','unrelated','character','message','quality',snapshot);
 db.linkPhone('incoming','01000000001');
 assert.equal(db.resolveUserId('incoming'),member.id);assert.equal(reports.mine(member.id).total,3);
 assert.deepEqual(new Set(reports.mine(member.id).items.map(r=>r.id)),new Set(['existing','incoming-report','incoming-other']));
 assert(reports.ownDetail('incoming-report',member.id));assert.equal(reports.ownDetail('incoming-report','unrelated'),null);
 assert.equal(reports.mine('unrelated').total,1,'unrelated account cannot see merged reports');
 assert.equal(db.sql.prepare('SELECT count(*) n FROM ai_content_reports').get().n,4,'no report is discarded');
 console.log('PASS phone account merge preserves colliding AI reports and account isolation');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}
