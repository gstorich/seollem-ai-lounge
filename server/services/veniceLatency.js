'use strict';

// A single delayed second attempt can recover a stalled provider request.
// Limit speculative traffic across turns in this process.
function createVeniceLatency({ delayMs = 4000, cooldownMs = 30000, onHedge = () => {} } = {}) {
  let secondaryInFlight = false;
  let nextAllowedAt = 0;

  return async function run(send, signal, isUsable) {
    signal.throwIfAborted();
    const primary = new AbortController();
    const secondary = new AbortController();
    const startedAt = performance.now();
    let timer;
    let winner;
    let hedged = false;
    const execute = controller => Promise.resolve()
      .then(() => {
        const attempt = AbortSignal.any([signal, controller.signal]);
        attempt.throwIfAborted();
        return send(attempt);
      })
      .then(value => ({ value }), error => ({ error }));
    const unwrap = outcome => {
      signal.throwIfAborted();
      if (outcome.error) throw outcome.error;
      return outcome.value;
    };

    try {
      const first = execute(primary);
      const deadline = Symbol('hedge delay');
      const waiting = new Promise(resolve => { timer = setTimeout(() => resolve(deadline), delayMs); });
      const early = await Promise.race([first, waiting]);
      if (early !== deadline) return unwrap(early);
      if (signal.aborted || secondaryInFlight || performance.now() < nextAllowedAt) return unwrap(await first);

      hedged = true;
      secondaryInFlight = true;
      nextAllowedAt = performance.now() + cooldownMs;
      const second = execute(secondary).finally(() => { secondaryInFlight = false; });
      const leading = await Promise.race([
        first.then(outcome => ({ outcome, source: 'primary' })),
        second.then(outcome => ({ outcome, source: 'secondary' }))
      ]);
      if (leading.outcome.error?.providerBlocked || (!leading.outcome.error && isUsable(leading.outcome.value))) {
        winner = leading.source;
        return unwrap(leading.outcome);
      }
      const trailing = await (leading.source === 'primary' ? second : first);
      if (trailing.error?.providerBlocked || (!trailing.error && isUsable(trailing.value))) {
        winner = leading.source === 'primary' ? 'secondary' : 'primary';
        return unwrap(trailing);
      }
      // Keep the original request's normal validation or error when neither
      // response can be chosen as a usable draft.
      winner = 'primary';
      return unwrap(leading.source === 'primary' ? leading.outcome : trailing);
    } finally {
      clearTimeout(timer);
      primary.abort();
      secondary.abort();
      if (hedged) onHedge({ winner: winner || 'none', ms: Math.round(performance.now() - startedAt) });
    }
  };
}

const run = createVeniceLatency({
  onHedge: metric => console.info('[VeniceTail] ' + JSON.stringify(metric))
});
module.exports = { createVeniceLatency, run };
