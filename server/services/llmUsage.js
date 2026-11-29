'use strict';
// Per-turn LLM token accounting. Logs counts and an estimated cost only, never
// prompt or reply text. Prices are USD per 1M tokens (Gemini API list price;
// thinking tokens bill as output). Unknown models are counted without a cost.
const { AsyncLocalStorage } = require('node:async_hooks');
const store = new AsyncLocalStorage();
const PRICES = {
  'gemini-3.8-flash': { input: 0.75, cached: 0.075, output: 3.75 },
  'gemini-3.1-flash-lite': { input: 0.25, cached: 0.025, output: 1.5 },
  'gemini-3.1-flash-lite-preview': { input: 0.25, cached: 0.025, output: 1.5 }
};
const krwPerUsd = () => Number(process.env.USD_KRW) > 0 ? Number(process.env.USD_KRW) : 1450;
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;

function costUsd(model, u) {
  const p = PRICES[model];
  if (!p) return null;
  const cached = Math.min(u.cached, u.input);
  return ((u.input - cached) * p.input + cached * p.cached + (u.output + u.thoughts) * p.output) / 1e6;
}

function run(work) { return store.run([], work); }

// stage: writer | analysis | venice; usage: provider token counts.
function record(provider, model, usage) {
  const calls = store.getStore();
  if (!calls) return;
  const u = { input: count(usage.input), cached: count(usage.cached), output: count(usage.output), thoughts: count(usage.thoughts) };
  calls.push({ provider, model, ...u, usd: provider === 'gemini' ? costUsd(model, u) : null });
}

function summary() {
  const calls = store.getStore() || [];
  const byModel = {};
  let usd = 0, priced = true;
  for (const c of calls) {
    const m = byModel[c.model] ||= { calls: 0, input: 0, cached: 0, output: 0, thoughts: 0 };
    m.calls++; m.input += c.input; m.cached += c.cached; m.output += c.output; m.thoughts += c.thoughts;
    if (c.usd === null) priced = false; else usd += c.usd;
  }
  return { calls: calls.length, byModel, estimatedKrw: Math.round(usd * krwPerUsd() * 100) / 100, complete: priced };
}

module.exports = { run, record, summary, costUsd, PRICES };
