'use strict';
// OTP hashes are useless once a challenge expires. Keep request metadata for
// seven days as disclosed, including the 24-hour abuse-control window.
const DAY=86400000;
function cleanup(sql,now=Date.now()){
  sql.exec('BEGIN IMMEDIATE');
  try {
    const expired=sql.prepare("UPDATE otp_challenges SET digest='' WHERE expires_at<? AND digest<>''").run(now).changes;
    const removed=sql.prepare('DELETE FROM otp_challenges WHERE created_at<?').run(now-7*DAY).changes;
    sql.exec('COMMIT');
    return {expired,removed};
  } catch(error) {sql.exec('ROLLBACK');throw error;}
}
function start(sql,{intervalMs=3600000}={}){
  const run=()=>{try{cleanup(sql);}catch{console.warn('[otp-retention] cleanup failed; will retry');}};
  run();const timer=setInterval(run,intervalMs);timer.unref();
  return ()=>clearInterval(timer);
}
module.exports={cleanup,start};
