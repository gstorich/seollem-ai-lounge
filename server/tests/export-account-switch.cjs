'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../accountPrivacy.js'),'utf8');
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
async function scenario(stage){
 const gate=deferred(),button={disabled:false,addEventListener(_,fn){this.click=fn}},status={textContent:''};let token='old',fetches=0,downloads=0,aborts=0;
 const file={createWritable:async()=>{if(stage==='writable')await gate.promise;return {abort:async()=>{aborts++;}}}};
 const window={...(stage==='picker'||stage==='writable'?{showSaveFilePicker:async()=>{if(stage==='picker')await gate.promise;return file;}}:{})};
 const ctx={window,document:{getElementById:id=>id==='btnExportHistory'?button:status,createElement:()=>({click(){downloads++},remove(){}}),body:{appendChild(){}}},ApiClient:{getHeaders:()=>({Authorization:'Bearer '+token}),flushState:async()=>{if(stage==='flush')await gate.promise;}},fetch:async()=>{fetches++;return {ok:true,body:{pipeTo:async()=>{downloads++;}},blob:async()=>{if(stage==='blob')await gate.promise;return {};}}},URL:{createObjectURL:()=>'',revokeObjectURL(){}},Date,setTimeout(){}};
 vm.runInNewContext(source,ctx);const running=button.click();await new Promise(setImmediate);token='new';gate.resolve();await running;
 assert.match(status.textContent,/계정이 변경되어/);assert.equal(downloads,0);assert.equal(button.disabled,false);
 if(stage==='picker'||stage==='flush')assert.equal(fetches,0);if(stage==='writable')assert.equal(aborts,1);
}
(async()=>{for(const stage of ['picker','flush','blob','writable'])await scenario(stage);console.log('PASS export stops before saving when account changes during picker, sync, download or file setup');})().catch(e=>{console.error(e);process.exitCode=1;});
