(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.AzitPendingRecovery=factory();})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 // Candidate planning and receipt inspection only; never sends messages or charges.
 // The last visible contiguous user turns may not be the original API batch.
 function candidates(messages,{hasOlder=false}={}){
  if(!Array.isArray(messages))return {state:'invalid',messages:[]};
  const found=[];let total=0,hitStart=true;
  for(let i=messages.length-1;i>=0;i--){
   const m=messages[i];
   if(!m||m.sender!=='user'||m.awaitingReply!==true||m.failed||m.isFailed||m.mediaType){hitStart=false;break;}
   if(typeof m.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(m.id)||typeof m.text!=='string'||!m.text.trim())return {state:'invalid',messages:[]};
   total+=m.text.trim().length+(found.length?1:0);
   if(found.length>=20||total>2000)return {state:'too_many',messages:[]};
   found.unshift({id:m.id,text:m.text.trim()});
  }
  if(!found.length)return {state:'none',messages:[]};
  if(hitStart&&hasOlder)return {state:'incomplete_history',messages:[]};
  if(new Set(found.map(m=>m.id)).size!==found.length)return {state:'invalid',messages:[]};
  return {state:'candidate',messages:found};
 }
 function classify(candidate,receipts){
  if(candidate?.state!=='candidate'||!Array.isArray(receipts)||receipts.length!==candidate.messages.length)return 'unavailable';
  const states=receipts.map(r=>r?.state);
  if(states.some(s=>!['unknown','interrupted','pending','completed','failed'].includes(s)))return 'unavailable';
  // A completed batch may cover several IDs. Refresh canonical history before
  // considering any unknown sibling, and never retry automatically.
  if(states.includes('completed'))return 'refresh';
  if(states.includes('pending'))return 'waiting';
  if(states.includes('failed'))return 'failed';
  return 'unconfirmed';
 }
 async function inspect({messages,hasOlder=false,readReceipt,isCurrent}){
  if(typeof readReceipt!=='function'||typeof isCurrent!=='function'||!isCurrent())return {state:'stale'};
  const candidate=candidates(messages,{hasOlder});
  if(candidate.state!=='candidate')return {state:candidate.state};
  try{
   const receipts=await Promise.all(candidate.messages.map(m=>{if(!isCurrent())throw Error('STALE');return readReceipt(m.id);}));
   if(!isCurrent())return {state:'stale'};
   return {state:classify(candidate,receipts),candidate};
  }catch{return {state:isCurrent()?'unavailable':'stale'};}
 }
 return {candidates,classify,inspect};
});
