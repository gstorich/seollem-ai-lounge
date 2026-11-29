'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),start=html.lastIndexOf("      window.addEventListener('pagehide', () => {"),end=html.indexOf('\n      });',start);
assert(start>=0&&end>start);let handler;const calls=[];
const state={activePendingDeliveries:{a:{},b:{}}},window={ApiClient:{flushState(){calls.push('flush');return Promise.resolve();}},addEventListener(name,fn){assert.equal(name,'pagehide');handler=fn;}};
vm.runInNewContext(html.slice(start,end+10),{state,window,flushPendingDeliveryForChar:id=>calls.push('delivery:'+id),saveAccountState:()=>calls.push('snapshot'),Object});
handler();assert.deepEqual(calls,['delivery:a','delivery:b','snapshot','flush'],'the final snapshot must be queued before the final flush');
console.log('PASS pagehide: pending replies and final account snapshot are queued before flush');
