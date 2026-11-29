'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../../legal.js'),'utf8');
const button={disabled:false,textContent:''},error={textContent:''},close={},form={elements:{age:{checked:true},terms:{checked:true},privacy:{checked:true},ai:{checked:true}},querySelector:()=>button};
const dialog={style:{},setAttribute(){},addEventListener(){},querySelector(s){return s==='form'?form:s==='[data-close]'?close:error;},showModal(){},close(){},remove(){}};
let statusCalls=0,acceptCalls=0,failAccept=false;
const ApiClient={request:async route=>{if(route==='/legal/status'){statusCalls++;if(statusCalls===1)throw Error('temporary failure');return {version:'v1'};}if(route==='/legal/accept'){acceptCalls++;if(failAccept){failAccept=false;throw Error('accept failed');}return {success:true};}throw Error('unexpected route');}};
const context={window:{AzitJourney:{track(){}}},document:{createElement:()=>dialog,body:{appendChild(){}}},ApiClient,Promise,Error};
vm.runInNewContext(source,context);
(async()=>{
 const pending=context.window.AzitLegal.ensure();
 const submit=()=>form.onsubmit({preventDefault(){},target:form});
 await submit();assert.equal(statusCalls,1);assert.equal(acceptCalls,0);assert.equal(button.disabled,false);assert.equal(error.textContent,'temporary failure');
 failAccept=true;await submit();assert.equal(statusCalls,2);assert.equal(acceptCalls,1);assert.equal(button.disabled,false);
 await submit();await pending;assert.equal(statusCalls,3);assert.equal(acceptCalls,2);
 console.log('PASS legal: failed status and acceptance can be retried with fresh status; successful agreement resolves');
})().catch(e=>{console.error(e);process.exitCode=1;});
