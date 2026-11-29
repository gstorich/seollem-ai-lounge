'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),start=html.indexOf("    chatInput.addEventListener('keydown', (e) => {"),end=html.indexOf("    chatInput.addEventListener('click',",start);assert(start>=0&&end>start);
let handler,send=[],prevented=0;const input={value:'한글',addEventListener:(name,fn)=>{assert.equal(name,'keydown');handler=fn;}};
vm.runInNewContext(html.slice(start,end),{chatInput:input,sendUserMessage:text=>send.push(text)});
const press=props=>handler({key:'Enter',shiftKey:false,isComposing:false,keyCode:13,preventDefault(){prevented++;},...props});
press({isComposing:true});press({keyCode:229});assert.equal(send.length,0);assert.equal(prevented,0,'IME can handle its own confirmation');press({shiftKey:true});assert.equal(send.length,0);press({});assert.deepEqual(send,['한글']);assert.equal(prevented,1);console.log('PASS Korean IME confirmation does not send; Enter after composition still sends');
