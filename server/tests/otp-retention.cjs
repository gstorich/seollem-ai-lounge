'use strict';
const assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite'),{cleanup}=require('../services/otpRetention');
const db=new DatabaseSync(':memory:'),now=2000000000000,day=86400000;
db.exec('CREATE TABLE otp_challenges(id TEXT PRIMARY KEY, digest TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)');
const insert=db.prepare('INSERT INTO otp_challenges VALUES(?,?,?,?)');
insert.run('recent-active','hash',now+1000,now-1000);insert.run('recent-expired','hash',now-1,now-day);insert.run('boundary','hash',now,now-7*day);insert.run('old','hash',now-day,now-7*day-1);
assert.deepEqual(cleanup(db,now),{expired:2,removed:1});
const rows=db.prepare('SELECT id,digest FROM otp_challenges ORDER BY id').all().map(({id,digest})=>({id,digest}));
assert.deepEqual(rows,[{id:'boundary',digest:'hash'},{id:'recent-active',digest:'hash'},{id:'recent-expired',digest:''}]);
assert.deepEqual(cleanup(db,now),{expired:0,removed:0});
// An error in the delete step must roll back the digest changes too.
insert.run('rollback','hash',now-1,now-1000);db.exec("CREATE TRIGGER fail_retention BEFORE DELETE ON otp_challenges BEGIN SELECT RAISE(ABORT,'fixture'); END");insert.run('old2','hash',now-1,now-8*day);
assert.throws(()=>cleanup(db,now));assert.equal(db.prepare("SELECT digest FROM otp_challenges WHERE id='rollback'").get().digest,'hash');db.close();
console.log('PASS OTP retention: expired hashes removed, seven-day cutoff and abuse window preserved, transaction rollback');
