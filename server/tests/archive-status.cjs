const assert=require('node:assert/strict');
const {run}=require('../scripts/archive-conversations.cjs');
(async()=>{
 assert.deepEqual(await run({archiveBatch:async()=>0,compactBatch:async()=>0}),{archivedMessages:0,compactedMessages:0,verified:null});
 assert.deepEqual(await run({archiveBatch:async()=>1,compactBatch:async()=>0}),{archivedMessages:1,compactedMessages:0,verified:true});
 assert.deepEqual(await run({archiveBatch:async()=>0,compactBatch:async()=>1}),{archivedMessages:0,compactedMessages:1,verified:true});
 await assert.rejects(run({archiveBatch:async()=>{throw Error('storage unavailable')},compactBatch:async()=>0}),/storage unavailable/);
 console.log('PASS archive status: idle is unverified; real read/write verified; storage errors propagate');
})().catch(e=>{console.error(e);process.exitCode=1});
