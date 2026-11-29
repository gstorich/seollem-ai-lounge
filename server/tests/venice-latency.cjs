const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { createVeniceLatency } = require('../services/veniceLatency');

const valid = value => typeof value === 'string' && value.startsWith('valid');
const signal = () => AbortSignal.timeout(500);
const make = (delayMs = 15) => createVeniceLatency({ delayMs, cooldownMs: 1000 });

(async () => {
  let attempts = 0;
  const fast = make(100);
  assert.equal(await fast(async () => { attempts++; return 'valid primary'; }, signal(), valid), 'valid primary');
  assert.equal(attempts, 1);

  const throttled = make();
  let slowAborted = false;
  attempts = 0;
  async function slowThenFast(s) {
    if (++attempts === 1) {
      try { return await delay(150, 'valid primary', {signal:s}); }
      catch (error) { slowAborted = s.aborted; throw error; }
    }
    return 'valid secondary';
  }
  assert.equal(await throttled(slowThenFast, signal(), valid), 'valid secondary');
  assert.equal(attempts, 2);
  await new Promise(resolve => setImmediate(resolve));
  assert(slowAborted);
  attempts = 0;
  assert.equal(await throttled(slowThenFast, signal(), valid), 'valid primary');
  assert.equal(attempts, 1, 'Per-process cooldown limits additional provider calls');

  attempts = 0;
  const invalidRace = make();
  assert.equal(await invalidRace(s => ++attempts === 1
    ? delay(35, 'valid primary', {signal:s}) : Promise.resolve('bad draft'), signal(), valid), 'valid primary');

  attempts = 0;
  const blocked = make();
  const refusal = Object.assign(Error('LLM_INCOMPLETE_RESPONSE'), {providerBlocked:true});
  await assert.rejects(blocked(async () => { attempts++; throw refusal; }, signal(), valid), e => e === refusal);
  assert.equal(attempts, 1);

  let started = 0;
  const outerAbort = new AbortController();
  const cancelled = make(300)(s => {
    started++;
    return delay(150, 'valid primary', {signal:s});
  }, outerAbort.signal, valid);
  outerAbort.abort();
  await assert.rejects(cancelled, {name:'AbortError'});
  assert.equal(started, 0);
  console.log('PASS: fast path, delayed alternate, cancellation, valid output, provider refusal and cooldown');
})().catch(error => { console.error(error); process.exitCode = 1; });
