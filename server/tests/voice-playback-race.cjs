'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../wellbeing.js'),'utf8'),utterances=[],messages=[];
function element(){return {attributes:{},classList:{add(){}},setAttribute(k,v){this.attributes[k]=v},addEventListener(k,fn){this[k]=fn},append(child){(this.children??=[]).push(child)}};}
const doc={documentElement:{dataset:{}},getElementById:()=>null,createElement:element,addEventListener(){}};
const synthesis={cancel(){},getVoices:()=>[],speak(u){utterances.push(u)}};
const window={speechSynthesis:synthesis,showToast:m=>messages.push(m)},context={window,document:doc,localStorage:{getItem:()=>'{"readAloud":true}'},SpeechSynthesisUtterance:class {constructor(text){this.text=text}},console};
vm.runInNewContext(source,context);
function makeButton(){const line=element();line.querySelector=()=>null;const bubble=element();bubble.parentNode=line;window.AzitWellbeing.decorateMessage({querySelector:()=>bubble},{sender:'ai',text:'시험 응답'});return line.children[0].children[0];}
const a=makeButton(),b=makeButton();a.click();const first=utterances[0];assert.equal(a.attributes['aria-pressed'],'true');
b.click();const second=utterances[1];assert.equal(a.attributes['aria-pressed'],'false');assert.equal(b.attributes['aria-pressed'],'true');
first.onerror();assert.deepEqual(messages,[],'cancelled playback must not report an error');assert.equal(b.attributes['aria-pressed'],'true');
b.click();b.click();const third=utterances[2];second.onend();assert.equal(b.attributes['aria-pressed'],'true','old completion must not reset restarted playback');third.onend();assert.equal(b.attributes['aria-pressed'],'false');
synthesis.getVoices=()=>{throw Error('voice list unavailable')};a.click();assert.equal(a.attributes['aria-pressed'],'false');assert.equal(messages.at(-1),'읽어주기를 시작하지 못했습니다.');
console.log('PASS voice playback cancellation: stale callbacks ignored and startup failure handled');
