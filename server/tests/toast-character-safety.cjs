'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
for(const file of ['index.html','seollem_chat_standalone.html']){
 const html=fs.readFileSync(path.join(__dirname,'../..',file),'utf8');
 const start=html.indexOf('    function escapeHtml('),end=html.indexOf('    // =========================================================================',start);assert(start>=0&&end>start);
 const safeCalls=html.match(/showToast\(`'\$\{escapeHtml\(char\.name\)\}'님과의 대화방을 나갔습니다\.`\)/g)||[];assert.equal(safeCalls.length,2);
 let result;const document={createElement(){return {set textContent(v){this.value=String(v)},get innerHTML(){return this.value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}};}};
 const context={document,char:{name:'<img src=x onerror=alert(1)>'},showToast(value){result=value;}};
 vm.runInNewContext(html.slice(start,end)+'\n'+safeCalls[0],context);
 assert(!result.includes('<img'));assert(result.includes('&lt;img'));assert(result.endsWith('님과의 대화방을 나갔습니다.'));
}
console.log('PASS room-exit toast escapes untrusted character names in both clients');
