'use strict';
// Read-only aggregate inventory. Subject arrives via stdin, never via argv.
// It does not delete data, prove erasure or inspect database backups.
const fs=require('node:fs'),{DatabaseSync}=require('node:sqlite');
require('../../server/node_modules/dotenv').config({path:process.env.AZIT_STORAGE_ENV||'/etc/seollem-ai-lounge/storage.env',quiet:true});
const storage=require('../../server/services/objectStorage');
const {inspectArchivePrivacy}=require('../../server/services/archivePrivacyInventory');
(async()=>{
 const subject=fs.readFileSync(0,'utf8').trim();
 if(!subject || subject.length>200 || !storage.configured()) throw Error('INVALID_INPUT_OR_STORAGE');
 const db=new DatabaseSync(process.env.AZIT_INVENTORY_DB||'/var/lib/seollem-ai-lounge/seollem.sqlite',{readOnly:true});
 try {
  const result=await inspectArchivePrivacy({db,storage,prefix:storage.settings().prefix+'/conversations/',subject});
  console.log(JSON.stringify(result));
 } finally {db.close();}
})().catch(()=>{console.error('Archive inventory failed; check read-only database and storage access.');process.exitCode=1;});
