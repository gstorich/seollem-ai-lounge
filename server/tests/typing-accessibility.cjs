'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
for(const file of ['index.html','seollem_chat_standalone.html']){
 const html=fs.readFileSync(path.join(__dirname,'../..',file),'utf8');
 assert.match(html,/<span id="typingAnnouncement" class="sr-only" role="status" aria-live="polite" aria-atomic="true"><\/span>/);
 const start=html.indexOf('    function showTypingIndicator('),end=html.indexOf('    function updateHeaderDefaultStatus()',start);
 assert(start>=0&&end>start);
 let updates=0,text='';const announcement={get textContent(){return text;},set textContent(v){text=v;updates++;}},classes=new Set(['hidden']);
 const row={classList:{remove:x=>classes.delete(x),add:x=>classes.add(x)}},badge={textContent:''};
 const context={document:{getElementById:id=>id==='typingAnnouncement'?announcement:null},liveActionRow:row,typingStateBadge:badge,scrollToBottom(){}};
 vm.runInNewContext(html.slice(start,end)+'\nshowTypingIndicator("상대가 입력 중"); showTypingIndicator("상대가 입력 중");',context);
 assert.equal(text,'상대가 입력 중');assert.equal(updates,1,'unchanged status is not announced twice');assert(!classes.has('hidden'));
 vm.runInNewContext(html.slice(start,end)+'\nhideTypingIndicator();',context);assert.equal(text,'');assert(classes.has('hidden'));
}
console.log('PASS typing status announces changes without replaying identical status or history');
