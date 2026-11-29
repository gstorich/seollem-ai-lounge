// Stream only the requesting account's customer-visible history, including R2 pages.
const db=require('./dbService'),archive=require('./conversationArchive'),characters=require('./characterService');
const fields=['id','sender','text','createdAt','systemKind','photoUrl','giftName','giftEmoji','voiceText'];
async function* records(user){
 const startedAt=Date.now(),rooms=[...new Set([...Object.keys(user.savedRooms||{}),...db.sql.prepare('SELECT DISTINCT character_id FROM conversation_messages WHERE user_id=?').all(user.id).map(r=>r.character_id)])].filter(id=>!db.isRoomDeleted(user.id,id));
 yield {type:'manifest',format:'azitchat-history-v1',exportedAt:new Date(startedAt).toISOString(),order:'room pages newest first; messages within each page oldest first',account:{phone:user.phone||null,createdAt:user.createdAt},roomCount:rooms.length};
 let messageCount=0;const cache={objects:new Map(),bytes:0};
 try{
 for(const id of rooms){
  const owner=db.resolveUserId(user.id);
  const boundary=()=>db.sql.prepare('SELECT deleted_at,reopened_at FROM room_deletions WHERE user_id=? AND character_id=?').get(owner,id);
  const initial=boundary();
  const assertCurrent=()=>{const current=boundary();if(db.resolveUserId(user.id)!==owner||(initial?.deleted_at??null)!==(current?.deleted_at??null)||(initial?.reopened_at??null)!==(current?.reopened_at??null)||db.isRoomDeleted(owner,id))throw Error('EXPORT_ROOM_CHANGED');};
  assertCurrent();
  const profile=characters.publicProfile(characters.getCharacterById(id));
  yield {type:'room',characterId:id,name:profile?.name||null};
  let before;
  do{
   assertCurrent();
   const page=await archive.page(user.id,id,{before,limit:100,cache});
   for(const message of page.messages){
    assertCurrent();
    if(message.createdAt>startedAt)continue;
    const data=Object.fromEntries(fields.filter(k=>message[k]!==undefined).map(k=>[k,message[k]]));
    yield {type:'message',characterId:id,message:data};messageCount++;
   }
   if(!page.hasMore)break;
   if(!page.nextCursor||page.nextCursor===before)throw Error('EXPORT_INVALID_CURSOR');
   before=page.nextCursor;
  }while(true);
 }
 yield {type:'complete',roomCount:rooms.length,messageCount};
 }finally{cache.objects.clear();cache.bytes=0;}
}
function write(res,text,timeoutMs=30000){
 if(res.destroyed)return Promise.reject(Error('EXPORT_DISCONNECTED'));
 if(res.write(text))return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{cleanup();reject(Error('EXPORT_BACKPRESSURE_TIMEOUT'));},timeoutMs);
  timer.unref?.();
  const cleanup=()=>{clearTimeout(timer);res.off('drain',done);res.off('close',closed);res.off('error',closed);};
  const done=()=>{cleanup();resolve();},closed=()=>{cleanup();reject(Error('EXPORT_DISCONNECTED'));};
  res.once('drain',done);res.once('close',closed);res.once('error',closed);
 });
}
const active=new Set();
async function download(req,res){
 if(active.has(req.user.id))return res.status(409).json({success:false,error:'이미 대화 내역을 준비하고 있습니다.'});
 if(active.size>=2)return res.status(503).json({success:false,error:'다른 내역을 준비하고 있습니다. 잠시 후 다시 시도해주세요.'});
 active.add(req.user.id);
 try{
  res.set({'Content-Type':'application/x-ndjson; charset=utf-8','Content-Disposition':'attachment; filename="azitchat-history-'+new Date().toISOString().slice(0,10)+'.jsonl"','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; sandbox",'X-Accel-Buffering':'no'});
  for await(const record of records(req.user))await write(res,JSON.stringify(record)+'\n');
  res.end();
 }catch{
  if(res.headersSent)res.destroy();
  else res.status(503).json({success:false,error:'대화 내역을 준비하지 못했습니다. 잠시 후 다시 시도해주세요.'});
 }finally{active.delete(req.user.id);}
}
module.exports={records,download,write};
