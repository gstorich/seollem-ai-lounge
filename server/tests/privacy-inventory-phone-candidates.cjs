'use strict';
const assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite'),{inventory}=require('../../ops/oci/privacy-inventory.cjs');
const db=new DatabaseSync(':memory:');
try{
 db.exec(`CREATE TABLE users(id TEXT,phone TEXT);CREATE TABLE aliases(old_id TEXT,new_id TEXT);CREATE TABLE otp_challenges(session_id TEXT,phone TEXT);
 INSERT INTO users VALUES('member','01012345678');INSERT INTO aliases VALUES('guest','member');
 INSERT INTO otp_challenges VALUES('guest','01012345678'),('unrelated-session','01012345678'),('other','01087654321');`);
 let r=inventory(db,'guest');assert.equal(r.counts.otp_challenges_by_session,1);assert.equal(r.counts.otp_challenges_by_verified_phone_candidates,2);assert(!JSON.stringify(r).includes('01012345678'));assert(r.limitations.includes('otp_phone_matches_are_candidates_not_ownership_proof'));
 db.exec("INSERT INTO users VALUES('guest','01099999999')");r=inventory(db,'guest');assert.equal(r.counts.otp_challenges_by_verified_phone_candidates,null,'ambiguous phone must be unknown');
 assert.equal(db.prepare('SELECT count(*) n FROM otp_challenges').get().n,3,'inventory must not change records');
 console.log('PASS phone-associated OTP candidates counted separately without exposing numbers or asserting ownership');
}finally{db.close();}
