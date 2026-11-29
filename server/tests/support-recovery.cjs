'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../support.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

async function scenario(meResult, restoredByDevice = false) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      hidden: false, disabled: false, textContent: '', innerHTML: '', value: '',
      options: [{ value: 'account', disabled: false }, { value: 'privacy_access', disabled: false }],
      before() {}, focus() {}, reset() {},
    });
    return elements.get(id);
  };
  const values = new Map([['seollem_auth_token', 'existing-token']]);
  const calls = [];
  let me = meResult;
  const response = (status, value) => ({ ok: status >= 200 && status < 300, status, json: async () => value });
  const context = {
    document: { getElementById: element, querySelectorAll: () => [] },
    localStorage: { getItem: k => values.get(k) || null, setItem: (k,v) => values.set(k,v) },
    sessionStorage: { setItem() {} }, location: { search: '' }, URLSearchParams, Date,
    fetch: async (url, options) => {
      calls.push({url, authorization: options.headers.Authorization});
      if (url === '/api/auth/me') {
        if (me === 'network') throw new TypeError('network failed');
        if (me === 'success') return response(200, { user: { phone: true } });
        return response(me, { error: '로그인 확인 실패' });
      }
      if (url === '/api/auth/guest') return response(200, { token: 'guest-token', restoredByDevice, user: { phone: false } });
      if (url.startsWith('/api/support/tickets')) return response(200, { items: [], total: 0 });
      throw Error('unexpected request');
    }, setInterval, clearInterval,
  };
  vm.runInNewContext(source, context);
  await flush(); await flush();
  return { calls, values, element, setMe(value) { me = value; } };
}
(async () => {
  for (const kind of [500, 'network']) {
    const t = await scenario(kind);
    assert.equal(t.values.get('seollem_auth_token'), 'existing-token', 'temporary errors must preserve account token');
    assert(!t.calls.some(x => x.url === '/api/auth/guest'), 'temporary errors must not create a guest');
    assert.equal(t.element('retryInit').hidden, false);
    assert(t.element('error').textContent);
    t.setMe('success'); await t.element('retryInit').onclick();
    assert.equal(t.values.get('seollem_auth_token'), 'existing-token');
    assert.equal(t.element('retryInit').hidden, true);
    assert.equal(t.element('workspace').hidden, false);
    assert(t.calls.some(x => x.url === '/api/auth/me' && x.authorization === 'Bearer existing-token'));
  }
  const expired = await scenario(401);
  assert(expired.calls.some(x => x.url === '/api/auth/guest'), 'expired login may request guest recovery');
  assert.equal(expired.values.get('seollem_auth_token'), 'guest-token');
  assert.match(expired.element('accountNotice').textContent, /이전 계정을 복구하지 못해 새 게스트/);
  const restored = await scenario(401, true);
  assert.equal(restored.element('accountNotice').textContent, '', 'verified recovery must not be described as a new guest');
  console.log('PASS support: transient errors preserve login, retry restores existing account, expired login can recover');
})().catch(e => { console.error(e); process.exitCode = 1; });
