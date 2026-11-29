'use strict';
// A transient database error in a timer must not terminate the API process.
function startRetention(label,prune,{schedule=setInterval,cancel=clearInterval,warn=console.warn}={}){
 const run=()=>{try{prune();}catch{warn(`[${label}] retention cleanup failed; will retry`);}};
 run();const timer=schedule(run,3600000);timer.unref?.();return ()=>cancel(timer);
}
module.exports={startRetention};
