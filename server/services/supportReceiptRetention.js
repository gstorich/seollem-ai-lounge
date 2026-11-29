'use strict';
const RETENTION_MS=7*86400000;
function cleanup(sql,now=Date.now()) {
 const cutoff=now-RETENTION_MS;
 sql.exec('BEGIN IMMEDIATE');
 try {
  const tickets=sql.prepare('DELETE FROM support_request_receipts WHERE created_at<?').run(cutoff).changes;
  const replies=sql.prepare('DELETE FROM support_reply_receipts WHERE created_at<?').run(cutoff).changes;
  sql.exec('COMMIT');return {tickets,replies};
 } catch(e) {sql.exec('ROLLBACK');throw e;}
}
module.exports={cleanup,RETENTION_MS};
