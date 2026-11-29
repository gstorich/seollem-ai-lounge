'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../../analytics.js'),'utf8');
const turn=()=>new Promise(r=>setImmediate(r));
async function setup(){
 const values=new Map([['azit_analytics_consent','granted'],['azit_ads_consent','granted']]),scripts=[],resolvers=[],handlers={},reloads={count:0},buttons=['advertising','granted','denied'].map(choice=>({dataset:{choice}}));let panel;
 const context={URL,URLSearchParams,Event:class{},navigator:{doNotTrack:'0'},location:{pathname:'/',origin:'https://azitchat.com',hostname:'azitchat.com',search:'',hash:'',reload(){reloads.count++}},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},sessionStorage:{getItem:()=>null,removeItem(){}},document:{referrer:'',cookie:'',addEventListener(){},getElementById:()=>panel,createElement(tag){if(tag==='section'){panel={style:{},setAttribute(){},querySelectorAll:()=>buttons};return panel;}return {};},body:{appendChild(){}},head:{appendChild:s=>scripts.push(s.src)}},addEventListener:(name,fn)=>handlers[name]=fn,dispatchEvent(){},fetch:()=>new Promise(resolve=>resolvers.push(resolve))};
 context.window=context;vm.runInNewContext(source,context);await turn();return {context,values,scripts,resolvers,buttons,handlers,reloads};
}
(async()=>{
 const x=await setup();assert.equal(x.resolvers.length,1);x.context.AzitAnalytics.event('chat_message_sent');x.context.AzitAnalytics.preferences();x.buttons[2].onclick();
 x.resolvers[0]({json:async()=>({gaMeasurementId:'G-ABCDEF1234'})});await turn();await turn();
 assert.equal(x.values.get('azit_analytics_consent'),'denied');assert.equal(x.scripts.length,0,'revocation before config returns must prevent tag loading');assert(!x.context.dataLayer,'no page view should be queued after withdrawal');
 x.context.AzitAnalytics.preferences();x.buttons[1].onclick();await turn();assert.equal(x.resolvers.length,2);x.resolvers[1]({json:async()=>({gaMeasurementId:'G-ABCDEF1234'})});await turn();await turn();
 assert.equal(x.scripts.length,1);assert(!x.context.dataLayer.some(args=>args[0]==='event'&&args[1]==='chat_message_sent'),'events queued before withdrawal must not be replayed on new consent');
 const y=await setup();y.context.AzitAnalytics.preferences();y.buttons[1].onclick();y.buttons[1].onclick();assert.equal(y.resolvers.length,1,'concurrent enable calls must share a single config request');y.resolvers[0]({json:async()=>({gaMeasurementId:'G-ABCDEF1234'})});await turn();await turn();assert.equal(y.scripts.length,1,'concurrent enable must load one tag');
 const z=await setup();z.resolvers[0]({json:async()=>({gaMeasurementId:'G-ABCDEF1234'})});await turn();await turn();z.values.set('azit_analytics_consent','denied');z.handlers.storage({key:'azit_analytics_consent',newValue:'denied'});assert.equal(z.context['ga-disable-G-ABCDEF1234'],true);assert.equal(z.reloads.count,1);assert(z.context.dataLayer.some(args=>args[0]==='consent'&&args[1]==='update'&&args[2].analytics_storage==='denied'));
 console.log('PASS analytics: in-flight consent withdrawal, cleared event queue, re-consent, deduplicated tag loading, cross-tab withdrawal');
})().catch(e=>{console.error(e);process.exitCode=1;});
