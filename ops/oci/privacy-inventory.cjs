'use strict';
// Read-only inventory for an authenticated privacy request. This is NOT deletion.
// Subject identifier is read from stdin, never logged or placed in argv.
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');
function inventory(db,subject){
 if(typeof subject!=='string'||!subject.trim()||subject.length>200)throw Error('INVALID_SUBJECT');
 const has=name=>Boolean(db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').get('table',name));
 if(!has('users')||!has('aliases'))throw Error('INCOMPLETE_DATABASE');
 const ids=new Set([subject.trim()]),edges=db.prepare('SELECT old_id,new_id FROM aliases').all();let changed=true;
 while(changed){changed=false;for(const row of edges){if(ids.has(row.old_id)||ids.has(row.new_id)){for(const id of [row.old_id,row.new_id])if(!ids.has(id)){ids.add(id);changed=true;if(ids.size>10000)throw Error('ALIAS_LIMIT');}}}}
 const list=[...ids],marks=list.map(()=>'?').join(',');
 const count=(table,column='user_id')=>has(table)?db.prepare(`SELECT count(*) n FROM ${table} WHERE ${column} IN (${marks})`).get(...list).n:null;
 const refs=count('archive_message_refs');let objects=null,shared=null;
 if(has('archive_message_refs')){
  const result=db.prepare(`SELECT count(*) objects,sum(CASE WHEN other>0 THEN 1 ELSE 0 END) shared FROM (SELECT object_key,sum(CASE WHEN user_id NOT IN (${marks}) THEN 1 ELSE 0 END) other FROM archive_message_refs WHERE object_key IN (SELECT object_key FROM archive_message_refs WHERE user_id IN (${marks})) GROUP BY object_key)`).get(...list,...list);
  objects=result.objects;shared=result.shared||0;
 }
 const directTables=['account_message_versions','room_deletions','conversation_messages','archive_message_refs','conversation_state','conversation_memory_items','conversation_state_events','chat_requests','match_request_receipts','pending_matches','match_recommendations','heart_wallets','heart_grants','ledger','support_tickets','support_request_receipts','support_reply_receipts','ai_content_reports','wellbeing_records','push_subscriptions','contact_preferences','proactive_jobs','proactive_deliveries','user_acquisitions','site_visits','legal_acceptance_events','activity_events','ad_context','ad_events','adult_test_access','journey_events','identity_requests','commerce_events','payment_orders','safety_events'];
 const counts={accountRows:count('users','id'),aliases:ids.size-1,referencedObjects:objects,objectsWithOtherReferencedAccounts:shared};
 for(const name of directTables) counts[name]=count(name);
 const linked=(table,column,parent,parentId)=>has(table)&&has(parent)?db.prepare(`SELECT count(*) n FROM ${table} WHERE ${column} IN (SELECT ${parentId} FROM ${parent} WHERE user_id IN (${marks}))`).get(...list).n:null;
 counts.support_messages=linked('support_messages','ticket_id','support_tickets','id');
 counts.ai_report_actions=linked('ai_report_actions','report_id','ai_content_reports','id');
 counts.ai_character_holds=linked('ai_character_holds','report_id','ai_content_reports','id');
 counts.ad_deliveries=linked('ad_deliveries','event_id','ad_events','id');
 counts.push_delivery_receipts=linked('push_delivery_receipts','delivery_id','proactive_deliveries','id');
 counts.payment_receipts=linked('payment_receipts','order_id','payment_orders','id');
 counts.payment_refunds=linked('payment_refunds','order_id','payment_orders','id');
 counts.otp_challenges_by_session=count('otp_challenges','session_id');
 // A phone number can have been reassigned or used by unrelated sessions.
 // Count candidates separately; never infer that all of them belong to this
 // account or delete them on the basis of this count.
 counts.otp_challenges_by_verified_phone_candidates=null;
 const columns=table=>new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map(c=>c.name));
 if(has('otp_challenges')&&columns('users').has('phone')&&columns('otp_challenges').has('phone')){
  const phones=db.prepare(`SELECT DISTINCT phone FROM users WHERE id IN (${marks}) AND phone IS NOT NULL`).all(...list).map(r=>r.phone);
  if(phones.length===1&&typeof phones[0]==='string'&&/^010\d{8}$/.test(phones[0]))counts.otp_challenges_by_verified_phone_candidates=db.prepare('SELECT count(*) n FROM otp_challenges WHERE phone=?').get(phones[0]).n;
 }
 counts.admin_audit_target_user=count('admin_audit','target');
 counts.admin_audit_target_ticket=linked('admin_audit','target','support_tickets','id');
 counts.admin_audit_target_report=linked('admin_audit','target','ai_content_reports','id');
 counts.commerce_cases=has('commerce_cases')&&has('commerce_events')?db.prepare(`SELECT count(*) n FROM commerce_cases c WHERE EXISTS (SELECT 1 FROM commerce_events e WHERE e.user_id IN (${marks}) AND e.flow=c.flow AND e.flow_id=c.flow_id)`).get(...list).n:null;
 counts.device_profiles=has('device_profiles')?db.prepare(`SELECT count(*) n FROM device_profiles WHERE initial_user_id IN (${marks}) OR current_user_id IN (${marks})`).get(...list,...list).n:null;
 // Schema additions with a direct user_id must be reviewed, not silently ignored.
 const unknown=[];
 const unknownIdentity=[];
 const knownIdentityFields={users:['phone'],aliases:['old_id','new_id'],otp_challenges:['phone','session_id'],device_profiles:['device_id'],site_visits:['device_id'],user_acquisitions:['device_id'],adult_test_access:['phone']};
 for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
  const quoted=name.replace(/"/g,'""');
  const fields=db.prepare(`PRAGMA table_info("${quoted}")`).all().map(c=>c.name);
  if(fields.includes('user_id')&&!directTables.includes(name)) unknown.push(name);
  const unexpected=fields.filter(field=>['phone','session_id','device_id','old_id','new_id'].includes(field)&&!(knownIdentityFields[name]||[]).includes(field));
  if(unexpected.length)unknownIdentity.push({table:name,fields:unexpected.sort()});
 }
 return {mode:'read_only_inventory',counts,unclassifiedUserIdTables:unknown.sort(),unclassifiedIdentityFields:unknownIdentity.sort((a,b)=>a.table.localeCompare(b.table)),limitations:['identity_field_detection_is_name_based_not_exhaustive','archive_objects_may_contain_unreferenced_entries','linked_records_may_be_shared_or_legally_retained','device_links_do_not_prove_all_activity_belongs_to_account','otp_phone_matches_are_candidates_not_ownership_proof','other_phone_and_embedded_json_relationships_not_inventoried','remote_objects_and_backups_not_inspected','other_data_stores_and_legal_holds_require_review','no_deletion_performed']};
}
if(require.main===module){
 try{const input=fs.readFileSync(0,'utf8').trim(),file=process.env.AZIT_INVENTORY_DB||'/var/lib/seollem-ai-lounge/seollem.sqlite';const db=new DatabaseSync(file,{readOnly:true});try{db.exec('BEGIN');console.log(JSON.stringify(inventory(db,input)));db.exec('ROLLBACK')}finally{db.close()}}
 catch{console.error('Inventory failed; check input and read-only database access.');process.exitCode=1;}
}
module.exports={inventory};
