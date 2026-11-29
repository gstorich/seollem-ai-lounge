'use strict';
// Read-only bridge from one SQLite snapshot to archivePrivacyScan. This does
// not stop writers, prove the object listing is complete, or delete anything.
function buildArchivePrivacyManifest(db,subject,prefix,{allowOrphanRefs=false}={}) {
  if(typeof subject!=='string'||!subject.trim()||subject.length>200||typeof prefix!=='string'||!prefix.endsWith('/conversations/')) throw Error('INVALID_MANIFEST_INPUT');
  const aliases=new Map();
  for(const row of db.prepare('SELECT old_id,new_id FROM aliases').all()) {
    if(typeof row.old_id!=='string'||!row.old_id||typeof row.new_id!=='string'||!row.new_id||aliases.has(row.old_id)) throw Error('INVALID_ALIAS');
    aliases.set(row.old_id,row.new_id);
  }
  function resolveOwner(id) {
    const seen=new Set();
    while(aliases.has(id)) {
      if(seen.has(id)||seen.size>=10000) throw Error('INVALID_ALIAS_CHAIN');
      seen.add(id);id=aliases.get(id);
    }
    return id;
  }
  const root=resolveOwner(subject.trim()), subjectIds=new Set([root,subject.trim()]);
  for(const id of aliases.keys()) if(resolveOwner(id)===root) subjectIds.add(id);
  const records=db.prepare('SELECT object_key,sha256 FROM archive_objects').all().map(row=>({key:row.object_key,sha256:row.sha256,refs:[]}));
  const index=new Map();
  for(const record of records) {
    if(typeof record.key!=='string'||!record.key.startsWith(prefix)||index.has(record.key)) throw Error('INVALID_ARCHIVE_CATALOG');
    index.set(record.key,record);
  }
  const refs=db.prepare(`SELECT a.user_id,a.character_id,a.message_id,a.object_key,a.entry_index,m.created_at
    FROM archive_message_refs a LEFT JOIN conversation_messages m
    ON a.user_id=m.user_id AND a.character_id=m.character_id AND a.message_id=m.message_id`).all();
  for(const ref of refs) {
    if(!index.has(ref.object_key)||(!Number.isSafeInteger(ref.created_at)&&!(allowOrphanRefs&&ref.created_at===null))) throw Error('INCOMPLETE_ARCHIVE_REFERENCE');
    index.get(ref.object_key).refs.push(ref);
  }
  return {records,subjectIds,resolveOwner};
}
module.exports={buildArchivePrivacyManifest};
