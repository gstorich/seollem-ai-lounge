'use strict';
const {planRewrite,planRoomRewrite}=require('./archiveRewritePlan');
// Read-only inventory, never deletion. list/get must enumerate and authenticate
// every object. Callers must keep the reference snapshot consistent with the
// scan, and must not treat the result as proof about backups or other stores.
async function scanArchives({storage,prefix,subjectIds,resolveOwner,records,room}){
 if(!storage||typeof storage.list!=='function'||typeof storage.get!=='function'||typeof storage.hash!=='function'||typeof prefix!=='string'||!prefix.endsWith('/conversations/')||!Array.isArray(records))throw Error('INVALID_SCAN_INPUT');
 // Validate the subject even when the object store is empty. Otherwise an
 // invalid identity or incomplete alias set would be reported as a clean scan.
 const empty={version:2,messages:[]};
 if(room!==undefined)planRoomRewrite(empty,[],subjectIds,resolveOwner,room);
 else planRewrite(empty,[],subjectIds,resolveOwner);
 const index=new Map();
 for(const record of records){
  if(!record||typeof record.key!=='string'||!record.key.startsWith(prefix)||index.has(record.key)||typeof record.sha256!=='string'||!Array.isArray(record.refs))throw Error('INVALID_SCAN_MANIFEST');
  index.set(record.key,record);
 }
 const listed=await storage.list(prefix);
 if(!Array.isArray(listed)||new Set(listed).size!==listed.length||listed.some(key=>typeof key!=='string'||!key.startsWith(prefix)||!key.endsWith('.azr')))throw Error('INVALID_STORAGE_LIST');
 const keys=new Set(listed);
 for(const key of index.keys())if(!keys.has(key))throw Error('REFERENCED_OBJECT_MISSING');
 let objectsWithSubject=0,subjectEntries=0,unreferencedObjects=0,objectsWithoutCatalog=0,sharedObjects=0,subjectReferences=0,unreferencedEntries=0,unreferencedSubjectEntries=0,orphanReferences=0;
 for(const key of listed){
  const bytes=await storage.get(key),record=index.get(key);
  if(!Buffer.isBuffer(bytes))throw Error('INVALID_OBJECT_CONTENT');
  if(record&&storage.hash(bytes)!==record.sha256)throw Error('OBJECT_HASH_MISMATCH');
  let content;try{content=JSON.parse(bytes.toString('utf8'));}catch{throw Error('INVALID_OBJECT_CONTENT');}
  const refs=(record?.refs||[]).map(ref=>{
   if(ref.created_at!==null)return ref;
   const entry=content.messages?.[ref.entry_index];
   if(!entry||!Number.isSafeInteger(entry.created_at))throw Error('INCOMPLETE_ARCHIVE_REFERENCE');
   orphanReferences++;
   return {...ref,created_at:entry.created_at};
  });
  const plan=room===undefined?planRewrite(content,refs,subjectIds,resolveOwner):planRoomRewrite(content,refs,subjectIds,resolveOwner,room);
  // A batch can contain both live references and unreferenced messages. Count
  // entries, not just wholly unreferenced objects, to avoid missing them.
  unreferencedEntries+=content.messages.length-refs.length;
  unreferencedSubjectEntries+=plan.removedEntries-plan.removedReferences.length;
  if(!refs.length)unreferencedObjects++;
  if(!record)objectsWithoutCatalog++;
  if(plan.removedEntries){objectsWithSubject++;subjectEntries+=plan.removedEntries;subjectReferences+=plan.removedReferences.length;if(plan.rewritten.messages.length)sharedObjects++;}
 }
 return {objectsScanned:listed.length,objectsWithSubject,subjectEntries,subjectReferences,unreferencedEntries,unreferencedSubjectEntries,sharedObjects,unreferencedObjects,objectsWithoutCatalog,orphanReferences,limitations:['read_only','snapshot_and_list_completeness_required','orphan_reference_timestamp_taken_from_authenticated_object','backups_and_other_stores_not_inspected','no_deletion_performed']};
}
module.exports={scanArchives};
