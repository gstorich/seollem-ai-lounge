require('dotenv').config({path:process.env.AZIT_STORAGE_ENV||'/etc/seollem-ai-lounge/storage.env',quiet:true});
async function run(archive){
 let count=0;
 for(let i=0;i<20;i++){const n=await archive.archiveBatch();count+=n;if(n<500)break;}
 let compacted=0;
 for(let i=0;i<20;i++){const n=await archive.compactBatch();compacted+=n;if(n<500)break;}
 // An idle run checks configuration but performs no remote read or write.
 return {archivedMessages:count,compactedMessages:compacted,verified:count+compacted>0?true:null};
}
if(require.main===module){run(require('../services/conversationArchive')).then(result=>console.log(JSON.stringify(result))).catch(e=>{console.error('Archive failed:',e.message);process.exitCode=1;});}
module.exports={run};
