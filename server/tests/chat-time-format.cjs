'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');process.env.TZ='Asia/Seoul';
const html=fs.readFileSync(path.join(__dirname,'../../index.html'),'utf8'),match=html.match(/    function formatChatTime\(timestamp, fallback = ''\) \{[\s\S]*?\n    \}/);assert(match);const format=vm.runInNewContext('('+match[0].trim()+')');
assert.equal(format(Date.parse('2026-11-08T12:03:00Z'),'PM 9:03'),'오후 9:03');assert.equal(format(Date.parse('2026-11-08T00:04:00Z'),'AM 9:04'),'오전 9:04');assert.equal(format(null,'AM 09:04'),'오전 9:04');assert.equal(format(undefined,'PM 12:05'),'오후 12:05');assert.equal(format(undefined,'9:03 PM'),'오후 9:03');assert.equal(format(undefined,'<img src=x onerror=alert(1)>'),'');assert.equal(format(undefined,'AM 99:99'),'');assert.equal(format(undefined,''),'');
assert(html.includes('formatChatTime(options.createdAt, options.time)'));assert(html.includes('formatChatTime(lastMsg.createdAt, lastMsg.time)'));
console.log('PASS chat time: local clock, Korean AM/PM, legacy values and unsafe strings rejected');
