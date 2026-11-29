const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../wellbeing.js'),'utf8');
const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',dataset:{},classList:{add(){}},setAttribute(){},addEventListener(){},dispatchEvent(){this.events=(this.events||0)+1},setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b},close(){}});return elements.get(id)};
let ready,rec,constructorFails=false;class Speech{constructor(){if(constructorFails)throw Error('unsupported');rec=this}start(){}stop(){}}
const document={documentElement:{dataset:{}},getElementById:get,createElement:()=>({setAttribute(){},innerHTML:'',showModal(){},close(){}}),body:{append(){}},querySelectorAll:()=>[],addEventListener:(name,fn)=>{if(name==='DOMContentLoaded')ready=fn}};
const context={document,window:{SpeechRecognition:Speech,speechSynthesis:{cancel(){}}},state:{currentChar:{id:'room1'}},localStorage:{getItem:()=>null,setItem(){}},confirm:()=>true,Event:class{},console};
vm.runInNewContext(source,context);ready();const input=get('chatInput');input.value='원래';input.selectionEnd=2;get('wbDictate').onclick();input.value='원래 직접 입력';input.selectionEnd=input.value.length;
rec.onresult({resultIndex:0,results:[Object.assign([{transcript:'말한 내용'}],{isFinal:true})]});assert.equal(input.value,'원래 직접 입력 말한 내용');assert.equal(input.events,1);
// Changing rooms while the recognition is pending must not insert into the new room.
context.state.currentChar={id:'room2'};rec.onresult({resultIndex:0,results:[Object.assign([{transcript:'다른 방'}],{isFinal:true})]});assert.equal(input.value,'원래 직접 입력 말한 내용');
rec.onend();assert.equal(get('wbVoiceStatus').textContent,'','a previous room must not leave misleading voice status');
get('wbDictate').onclick();rec.onend();assert.match(get('wbVoiceStatus').textContent,/인식된 말이 없어요/,'silence must not look like successful input');
get('wbDictate').onclick();rec.onerror({error:'not-allowed'});rec.onend();assert.match(get('wbVoiceStatus').textContent,/마이크 권한/,'permission help survives the end event');
get('wbDictate').onclick();rec.onresult({resultIndex:0,results:[Object.assign([{transcript:'다시 입력'}],{isFinal:true})]});rec.onend();assert.match(get('wbVoiceStatus').textContent,/입력된 글을 확인/);
input.value='오늘 오래된 문구 좋아요';input.setSelectionRange(3,9);get('wbDictate').onclick();rec.onresult({resultIndex:0,results:[Object.assign([{transcript:'새로운 문구'}],{isFinal:true})]});rec.onend();assert.equal(input.value,'오늘 새로운 문구 좋아요','recognized text replaces the currently selected text');assert.equal(input.selectionStart,9);assert.equal(input.selectionEnd,9);
constructorFails=true;assert.doesNotThrow(()=>get('wbDictate').onclick());assert.match(get('wbVoiceStatus').textContent,/직접 입력/,'constructor failure must give an alternative');constructorFails=false;
console.log('PASS voice input: preserve edits made while listening and reject stale room result');
