'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-report-retention-'));process.env.NODE_ENV='test';process.env.SQLITE_FILE=path.join(dir,'db.sqlite');process.env.DATABASE_FILE=path.join(dir,'legacy.json');
const db=require('../services/dbService'),reports=require('../services/aiReports'),sql=db.sql;
try{
 const at=Date.now()-366*86400000;
 sql.prepare("INSERT INTO ai_content_reports(id,user_id,character_id,message_id,category,detail,snapshot,created_at,updated_at) VALUES('r','u','c','m','quality','','{}',?,?)").run(at,at);
 sql.prepare("INSERT INTO ai_report_actions(report_id,actor,action,note,public_reply,created_at) VALUES('r','x','submitted','','',?)").run(at);
 sql.prepare("INSERT INTO ai_character_holds VALUES('c','r','x','review',?)").run(at);
 sql.exec("CREATE TRIGGER reject_report_prune BEFORE DELETE ON ai_content_reports BEGIN SELECT RAISE(ABORT,'fixture'); END");
 assert.throws(()=>reports.prune());assert.equal(sql.prepare("SELECT report_id FROM ai_character_holds WHERE character_id='c'").get().report_id,'r');assert.equal(sql.prepare('SELECT count(*) n FROM ai_report_actions').get().n,1);assert.equal(sql.prepare('SELECT count(*) n FROM ai_content_reports').get().n,1);
 sql.exec('DROP TRIGGER reject_report_prune');reports.prune();assert.equal(sql.prepare("SELECT report_id FROM ai_character_holds WHERE character_id='c'").get().report_id,'');assert.equal(sql.prepare('SELECT count(*) n FROM ai_report_actions').get().n,0);assert.equal(sql.prepare('SELECT count(*) n FROM ai_content_reports').get().n,0);
 console.log('PASS report retention: cleanup rolls back all related changes on failure and preserves active character hold');
}finally{sql.close();fs.rmSync(dir,{recursive:true,force:true});}
