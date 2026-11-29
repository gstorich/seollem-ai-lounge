'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
const giftMarkup=html.slice(html.indexOf('id="giftModal"'),html.indexOf('<!-- Photo Lightbox Modal'));
assert.match(giftMarkup,/가상 선물/);assert.match(giftMarkup,/실제 상품·교환권이 발송되거나 배송되지 않습니다/);
assert(!giftMarkup.includes('id="giftOrderExpiry"'));assert(!giftMarkup.includes('id="giftOrderUsage"'));assert(!giftMarkup.includes('기프티콘 주문'));
const renderer=html.slice(html.indexOf('    function appendMessage('),html.indexOf('    function escapeHtml(',html.indexOf('    function appendMessage(')));
assert(renderer.includes('실제 교환·배송 불가'));assert(!renderer.includes('8809-XXXX-7721'));assert(renderer.includes('escapeHtml(options.messageCard'));assert(renderer.includes('messageCard: options.messageCard'));
console.log('PASS gift disclosure: simulated goods labeled, fake voucher details removed, message card escaped and preserved');
