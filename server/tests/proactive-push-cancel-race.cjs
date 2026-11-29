'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'azit-push-race-'));
Object.assign(process.env,{NODE_ENV:'test',SQLITE_FILE:path.join(dir,'db.sqlite'),DATABASE_FILE:path.join(dir,'legacy.json')});
const realNow=Date.now;Date.now=()=>Date.UTC(2026,9,22,4,0,0);
const db=require('../services/dbService'),store=require('../services/proactiveStore'),push=require('../services/pushService');
async function scenario(action){
 const user='fixture-'+action,room='room',message='message';db.createUser({id:user});
 db.appendMessages(user,room,[{id:message,sender:'ai',text:'synthetic',createdAt:Date.now(),unread:true}]);
 db.sql.prepare("INSERT INTO proactive_deliveries(user_id,character_id,message_id,created_at,push_status) VALUES(?,?,?,?,'pending')").run(user,room,message,Date.now());
 for(const endpoint of ['first','second'])db.sql.prepare('INSERT INTO push_subscriptions VALUES(?,?,?,?)').run(action+endpoint,user,JSON.stringify({endpoint:action+endpoint}),Date.now());
 let release,started,calls=0;const begun=new Promise(r=>started=r);
 const pending=push.deliverPending(async()=>{calls++;if(calls===1){started();await new Promise(r=>release=r);}});
 await begun;if(action==='optout')store.setEnabled(user,false);else if(action==='delete')db.deleteRoom(user,room);else if(action==='read'){const state=db.getUser(user);state.savedRooms[room].messages[0].unread=false;db.updateUser(user,{savedRooms:state.savedRooms});}else db.sql.prepare('UPDATE push_subscriptions SET user_id=? WHERE endpoint=?').run('different-account',action+'second');release();await pending;
 assert.equal(calls,1,'second device must not receive a push after cancellation or reassignment');
 assert.equal(db.sql.prepare('SELECT push_status FROM proactive_deliveries WHERE user_id=?').get(user).push_status,action==='rebind'?'done':'cancelled','late sender must not overwrite cancellation');
}
(async()=>{try{await scenario('optout');await scenario('delete');await scenario('read');await scenario('rebind');console.log('PASS push cancellation, read and device reassignment: stale devices do not receive pushes');}finally{Date.now=realNow;db.sql.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
