'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-push-merge-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const db=require('../services/dbService'),store=require('../services/proactiveStore');
(async()=>{try{
 const phone='01000000001',guest='fixture-guest';db.createUser({id:phone,phone});db.createUser({id:guest});
 const insert=db.sql.prepare('INSERT INTO proactive_deliveries(user_id,character_id,message_id,created_at,push_status,attempts,next_attempt) VALUES(?,?,?,?,?,?,?)');
 const dest=Number(insert.run(phone,'room','same',10,'done',1,30).lastInsertRowid),src=Number(insert.run(guest,'room','same',11,'pending',2,40).lastInsertRowid);
 db.sql.prepare('INSERT INTO push_delivery_receipts VALUES(?,?)').run(dest,'member-device');db.sql.prepare('INSERT INTO push_delivery_receipts VALUES(?,?)').run(src,'guest-device');
 store.setEnabled(guest,false);
 db.linkPhone(guest,phone);
 const rows=db.sql.prepare('SELECT * FROM proactive_deliveries WHERE user_id=?').all(phone);assert.equal(rows.length,1);
 assert.equal(rows[0].push_status,'cancelled','opted-out delivery cannot be revived');assert.equal(store.preferences(phone).enabled,0);
 assert.deepEqual(db.sql.prepare('SELECT endpoint FROM push_delivery_receipts WHERE delivery_id=? ORDER BY endpoint').all(rows[0].id).map(x=>x.endpoint),['guest-device','member-device']);
 assert.equal(db.sql.prepare('SELECT count(*) n FROM push_delivery_receipts WHERE delivery_id=?').get(src).n,0);
 console.log('PASS account merge: duplicate proactive delivery preserves receipts and opt-out');
}finally{db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
