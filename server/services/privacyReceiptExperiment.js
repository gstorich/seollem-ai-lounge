'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
// Research only. This does not physically erase SQLite pages, archives or backups.
// A temporary path and NODE_ENV=test do not prove that the input is synthetic.
function redactAccountReceipts(db,userId){
 if(process.env.NODE_ENV!=='test')throw Error('ISOLATED_TEST_ENV_REQUIRED');
 const file=db.prepare('PRAGMA database_list').all().find(r=>r.name==='main')?.file;
 if(!file||!fs.realpathSync(file).startsWith(fs.realpathSync(os.tmpdir())+path.sep))throw Error('TEMP_DATABASE_REQUIRED');
 if(typeof userId!=='string'||!userId)throw Error('ACCOUNT_REQUIRED');
 db.exec('BEGIN IMMEDIATE');
 try{
  const rows=db.prepare('SELECT request_id,data FROM chat_requests WHERE user_id=?').all(userId);
  for(const row of rows){let value;try{value=JSON.parse(row.data);}catch{throw Error('INVALID_RECEIPT');}
   if(!value||typeof value!=='object'||Array.isArray(value))throw Error('INVALID_RECEIPT');
   if(value.status==='pending')throw Error('PENDING_REQUEST');
  }
  const update=db.prepare('UPDATE chat_requests SET data=? WHERE user_id=? AND request_id=?');
  for(const row of rows)update.run('{"status":"privacy_redacted","success":true}',userId,row.request_id);
  db.exec('COMMIT');return {receipts:rows.length,limitations:['synthetic_offline_only','not_physical_erasure','not_archives_or_backups','not_account_deletion']};
 }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
module.exports={redactAccountReceipts};
