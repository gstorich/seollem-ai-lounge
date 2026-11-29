'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../notifications.js'),'utf8'),sent=[],events=[];let preference='0',sounds=0;
function Notification(title,options){sent.push({title,options});this.close=()=>{};}Notification.permission='granted';
function AudioContext(){sounds++;throw Error('disabled for synthetic test');}
const api={isConnected:()=>false},document={visibilityState:'hidden',getElementById:()=>null,addEventListener(){},hasFocus:()=>false};
const window={ApiClient:api,Notification,AudioContext,addEventListener(){},dispatchEvent:e=>events.push(e),focus(){},isSecureContext:true};
const context={window,document,navigator:{userAgent:'test'},Notification,localStorage:{getItem:k=>k==='azit_push_enabled'?preference:null,setItem(){}},setInterval(){},CustomEvent:class{constructor(type,opts){this.type=type;this.detail=opts.detail;}},Uint8Array,atob:s=>Buffer.from(s,'base64').toString('binary')};
vm.runInNewContext(source,context);
(async()=>{
 const char={id:'synthetic',name:'PRIVATE_NAME',avatar:'/avatars/private.jpg'};
 await window.AzitNotifications.notifyAiMessage(char,'PRIVATE_CHAT',{inActiveRoom:false});assert.equal(sent.length,0);assert.equal(sounds,0,'disabled setting suppresses sound too');
 preference='1';await window.AzitNotifications.notifyAiMessage(char,'PRIVATE_CHAT',{inActiveRoom:false});assert.equal(sent.length,1);assert.equal(sent[0].title,'아지트챗');assert.equal(sent[0].options.body,'대화 상대에게 새 메시지가 왔어요');assert(!JSON.stringify(sent).includes('PRIVATE_'));
 document.visibilityState='visible';document.hasFocus=()=>true;await window.AzitNotifications.notifyAiMessage(char,'PRIVATE_CHAT',{inActiveRoom:true});assert.equal(sent.length,1,'visible active room must not notify');
 Notification.permission='denied';await window.AzitNotifications.notifyAiMessage(char,'PRIVATE_CHAT',{inActiveRoom:false});assert.equal(sent.length,1);assert.equal(sounds,1,'denied browser permission suppresses sound');
 console.log('PASS notification privacy: opt-out and denied permission suppress alert/sound, fallback notification is generic, active room is quiet');
})().catch(e=>{console.error(e);process.exitCode=1;});
