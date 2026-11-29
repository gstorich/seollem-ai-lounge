'use strict';
const assert=require('node:assert/strict'),{startRetention}=require('../services/retentionWorker');
let tries=0,callback,unref=false,cancelled=false,logs=[];
const stop=startRetention('fixture',()=>{tries++;if(tries===1)throw Error('secret fixture content');},{schedule:(fn,ms)=>{assert.equal(ms,3600000);callback=fn;return {unref(){unref=true;}}},cancel:()=>{cancelled=true;},warn:message=>logs.push(message)});
assert.equal(tries,1);assert(unref);assert.equal(logs.length,1);assert(!logs[0].includes('secret'));callback();assert.equal(tries,2);assert.equal(logs.length,1);stop();assert(cancelled);
console.log('PASS retention worker: failure contained and sanitized, next interval retries, timer can stop');
