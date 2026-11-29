'use strict';
const assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite'),{cleanup,RETENTION_MS}=require('../services/supportReceiptRetention');
const sql=new DatabaseSync(':memory:'),now=2000000000;
try {
 sql.exec('CREATE TABLE support_request_receipts(created_at INTEGER);CREATE TABLE support_reply_receipts(created_at INTEGER);CREATE TABLE support_messages(body TEXT);INSERT INTO support_messages VALUES(1);');
 for(const table of ['support_request_receipts','support_reply_receipts'])for(const t of [now-RETENTION_MS-1,now-RETENTION_MS,now])sql.prepare(`INSERT INTO ${table} VALUES(?)`).run(t);
 sql.exec("CREATE TRIGGER fail_reply BEFORE DELETE ON support_reply_receipts BEGIN SELECT RAISE(FAIL,'fixture'); END;");
 assert.throws(()=>cleanup(sql,now));assert.equal(sql.prepare('SELECT count(*) n FROM support_request_receipts').get().n,3);
 sql.exec('DROP TRIGGER fail_reply');assert.deepEqual(cleanup(sql,now),{tickets:1,replies:1});
 assert.equal(sql.prepare('SELECT count(*) n FROM support_messages').get().n,1);assert.deepEqual(cleanup(sql,now),{tickets:0,replies:0});
 console.log('PASS expired support receipts cleanup, boundary preservation and atomic rollback');
}finally{sql.close();}
