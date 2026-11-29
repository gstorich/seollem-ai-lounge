'use strict';
// Pure planning only: this module does not upload, change references or delete.
// The caller must supply a complete, authenticated object and a consistent
// snapshot of every reference to it, including each referenced row's timestamp.
function planRewriteInternal(content,refs,subjectIds,resolveOwner,room){
 if(!content||![1,2].includes(content.version)||!Array.isArray(content.messages)||!Array.isArray(refs)||!(subjectIds instanceof Set)||!subjectIds.size||typeof resolveOwner!=='function')throw Error('INVALID_REWRITE_INPUT');
 // Unknown envelope fields might themselves contain personal information.
 // Never copy them into a replacement under an unverified schema.
 if(Object.keys(content).some(key=>key!=='version'&&key!=='messages'))throw Error('UNSUPPORTED_ARCHIVE_ENVELOPE');
 const canonical=id=>{const value=resolveOwner(id);if(typeof value!=='string'||!value)throw Error('UNRESOLVED_ARCHIVE_OWNER');return value;};
 for(const id of subjectIds)if(typeof id!=='string'||!id||!subjectIds.has(canonical(id)))throw Error('INCOMPLETE_SUBJECT_ALIASES');
 const entries=content.messages,byIndex=new Map(),refIdentities=new Set();
 for(const entry of entries){
  if(!entry||typeof entry.user_id!=='string'||!entry.user_id||typeof entry.character_id!=='string'||!entry.character_id||typeof entry.message_id!=='string'||!entry.message_id||!Number.isSafeInteger(entry.created_at)||typeof entry.data!=='string')throw Error('INVALID_ARCHIVE_ENTRY');
  // A future or unknown field could carry data belonging to the subject even
  // on a different owner's entry. Do not silently copy unreviewed schema.
  if(Object.keys(entry).some(key=>!['user_id','character_id','message_id','created_at','data'].includes(key)))throw Error('UNSUPPORTED_ARCHIVE_ENTRY');
  if(subjectIds.has(entry.user_id)!==subjectIds.has(canonical(entry.user_id)))throw Error('INCOMPLETE_SUBJECT_ALIASES');
 }
 for(const ref of refs){
  const i=ref.entry_index;
  if(!Number.isSafeInteger(i)||i<0||i>=entries.length||byIndex.has(i))throw Error('INVALID_ARCHIVE_REFERENCE');
  const entry=entries[i];
  if(typeof ref.user_id!=='string'||canonical(entry.user_id)!==canonical(ref.user_id)||entry.character_id!==ref.character_id||entry.message_id!==ref.message_id||entry.created_at!==ref.created_at)throw Error('ARCHIVE_REFERENCE_MISMATCH');
  if(subjectIds.has(entry.user_id)!==subjectIds.has(ref.user_id))throw Error('INCOMPLETE_SUBJECT_ALIASES');
  const identity=JSON.stringify([canonical(ref.user_id),ref.character_id,ref.message_id]);
  if(refIdentities.has(identity))throw Error('DUPLICATE_ARCHIVE_REFERENCE');
  refIdentities.add(identity);
  byIndex.set(i,ref);
 }
 const kept=[],remapped=[],removedReferences=[];let removedEntries=0;
 entries.forEach((entry,i)=>{
  const ref=byIndex.get(i);
  if(subjectIds.has(entry.user_id)&&(!room||(entry.character_id===room.characterId&&entry.created_at<=room.deletedAt))){removedEntries++;if(ref)removedReferences.push(ref);return;}
  const nextIndex=kept.length;kept.push(entry);
  if(ref)remapped.push({...ref,entry_index:nextIndex});
 });
 return {rewritten:{...content,messages:kept},remapped,removedReferences,removedEntries};
}
function planRewrite(content,refs,subjectIds,resolveOwner){
 return planRewriteInternal(content,refs,subjectIds,resolveOwner,null);
}
function planRoomRewrite(content,refs,subjectIds,resolveOwner,room){
 if(!room||typeof room.characterId!=='string'||!room.characterId||!Number.isSafeInteger(room.deletedAt)||room.deletedAt<0||Object.keys(room).some(k=>k!=='characterId'&&k!=='deletedAt'))throw Error('INVALID_ROOM_SCOPE');
 return planRewriteInternal(content,refs,subjectIds,resolveOwner,room);
}
module.exports={planRewrite,planRoomRewrite};
