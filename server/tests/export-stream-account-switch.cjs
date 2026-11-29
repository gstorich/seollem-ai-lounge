'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../accountPrivacy.js'),'utf8');
async function scenario(change){
 let resume,started;const paused=new Promise(r=>resume=r),ready=new Promise(r=>started=r);let token='old',reads=0,writes=0,closed=0,aborted=0,cancelled=0,released=0;
 const button={disabled:false,addEventListener(_,fn){this.click=fn}},status={textContent:''};
 const reader={async read(){reads++;if(reads===1)return {done:false,value:new Uint8Array([1])};started();await paused;return {done:false,value:new Uint8Array([2])};},async cancel(){cancelled++;},releaseLock(){released++;}};
 const writable={async write(){writes++;},async close(){closed++;},async abort(){aborted++;}};
 if(!change)reader.read=async()=>reads++?{done:true}:{done:false,value:new Uint8Array([1])};
 const ctx={window:{showSaveFilePicker:async()=>({createWritable:async()=>writable})},document:{getElementById:id=>id==='btnExportHistory'?button:status},ApiClient:{getHeaders:()=>({Authorization:'Bearer '+token}),flushState:async()=>{}},fetch:async()=>({ok:true,body:{getReader:()=>reader}}),Date};
 vm.runInNewContext(source,ctx);const running=button.click();if(change){await ready;token='new';resume();}await running;
 assert.equal(button.disabled,false);assert.equal(released,1);
 if(change){assert.equal(writes,1);assert.equal(closed,0);assert.equal(aborted,1);assert.equal(cancelled,1);assert.match(status.textContent,/계정이 변경되어/);}
 else{assert.equal(writes,1);assert.equal(closed,1);assert.equal(aborted,0);assert.match(status.textContent,/저장했습니다/);}
}
(async()=>{await scenario(true);await scenario(false);console.log('PASS streamed export aborts on account change and closes normally otherwise');})().catch(e=>{console.error(e);process.exitCode=1;});
