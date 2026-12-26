import test from 'node:test';
import assert from 'node:assert/strict';
import { ask, ServiceError } from '../../js/services/net.js';

let n = 0;
/** A pretend clock and web. `answers` are used in order; the last one repeats. */
function world(...answers) {
  const w = { t: 0, starts: [], saved: new Map() };
  w.opts = {
    now: () => w.t,
    sleep: async ms => { w.t += ms; },
    cache: { get: async k => w.saved.get(k), set: async (k, v) => { w.saved.set(k, v); } },
    fetchFn: async () => {
      w.starts.push(w.t);
      const a = answers[Math.min(w.starts.length - 1, answers.length - 1)];
      if (a instanceof Error) throw a;
      return a();
    }
  };
  w.service = 'test-' + n++;
  return w;
}
const ok = data => () => new Response(JSON.stringify(data));
const DAY = 86400000;

test('one service gets one request at a time, a second apart', async () => {
  const w = world(ok(1));
  await Promise.all(['a', 'b', 'c'].map(u => ask(w.service, 'https://x/' + u, w.opts)));
  assert.deepEqual(w.starts, [0, 1000, 2000]);
});

test('two services do not wait for each other', async () => {
  const w = world(ok(1));
  await Promise.all([ask(w.service + 'a', 'https://x/a', w.opts), ask(w.service + 'b', 'https://y/b', w.opts)]);
  assert.deepEqual(w.starts, [0, 0]);
});

test('a refusal waits as long as the service asks, then tries once more', async () => {
  const w = world(() => new Response('slow down', { status: 429, headers: { 'retry-after': '16' } }), ok({ fine: true }));
  assert.deepEqual(await ask(w.service, 'https://x/a', w.opts), { fine: true });
  assert.deepEqual(w.starts, [0, 16000]);
});

test('a second refusal gives busy', async () => {
  const w = world(() => new Response('slow down', { status: 429 }));
  await assert.rejects(ask(w.service, 'https://x/a', w.opts), { name: 'ServiceError', kind: 'busy' });
  assert.equal(w.starts.length, 2);
});

test('after a refusal the next question also waits', async () => {
  const w = world(() => new Response('', { status: 429, headers: { 'retry-after': '600' } }), ok(2));
  await assert.rejects(ask(w.service, 'https://x/a', w.opts), { kind: 'busy' });
  assert.equal(w.starts.length, 1, 'does not make a person wait ten minutes');
  await assert.rejects(ask(w.service, 'https://x/b', w.opts), { kind: 'busy' });
  assert.equal(w.starts.length, 1, 'does not ask again too early');
  w.t = 601000;
  assert.equal(await ask(w.service, 'https://x/b', w.opts), 2);
});

test('a saved answer younger than 30 days is used without asking', async () => {
  const w = world(ok('new'));
  w.saved.set('https://x/a', { at: 0, data: 'saved' });
  w.t = 29 * DAY;
  assert.equal(await ask(w.service, 'https://x/a', w.opts), 'saved');
  assert.equal(w.starts.length, 0);
  w.t = 31 * DAY;
  assert.equal(await ask(w.service, 'https://x/a', w.opts), 'new');
  assert.equal(w.saved.get('https://x/a').data, 'new');
});

test('an old saved answer is used when the service is down', async () => {
  const w = world(new TypeError('failed'));
  w.saved.set('https://x/a', { at: 0, data: 'saved' });
  w.t = 90 * DAY;
  assert.equal(await ask(w.service, 'https://x/a', w.opts), 'saved');
});

test('each kind of failure has its own name', async () => {
  const w = world(new TypeError('failed'));
  await assert.rejects(ask(w.service, 'https://x/a', w.opts), { kind: 'down' });
  const e = world(() => new Response('oops', { status: 500 }));
  await assert.rejects(ask(e.service, 'https://x/a', e.opts), { kind: 'down' });
  const b = world(() => new Response('<html>not json'));
  await assert.rejects(ask(b.service, 'https://x/a', b.opts), { kind: 'bad' });
  const o = world(ok(1));
  await assert.rejects(ask(o.service, 'https://x/a', { ...o.opts, online: () => false }), { kind: 'offline' });
  assert.equal(o.starts.length, 0);
});

test('a service that never answers gives down', async () => {
  const w = world(() => new Promise(() => {}));
  await assert.rejects(ask(w.service, 'https://x/a', { ...w.opts, timeout: 20 }), { kind: 'down' });
});

test('a cancelled question is not sent, and the queue goes on', async () => {
  const w = world(ok('yes')), c = new AbortController();
  const first = ask(w.service, 'https://x/1', w.opts), second = ask(w.service, 'https://x/2', { ...w.opts, signal: c.signal }), third = ask(w.service, 'https://x/3', w.opts);
  c.abort();
  await assert.rejects(second, { name: 'AbortError' });
  assert.equal(await first, 'yes');
  assert.equal(await third, 'yes');
  assert.equal(w.starts.length, 2);
});

test('a cache that fails does not stop the answer', async () => {
  const w = world(ok('yes'));
  const cache = { get: async () => { throw new Error('closed'); }, set: async () => { throw new Error('full'); } };
  assert.equal(await ask(w.service, 'https://x/a', { ...w.opts, cache }), 'yes');
  assert.ok(new ServiceError('down') instanceof Error);
});

test('after each failure the next question waits longer, until one works', async () => {
  // Browsers hide some refusals: Wikipedia's "too many requests" looks like a plain failure.
  const w = world(new TypeError('a'), new TypeError('b'), new TypeError('c'), ok(1), ok(2));
  for (const u of ['1', '2', '3']) await assert.rejects(ask(w.service, 'https://x/' + u, w.opts), { kind: 'down' });
  await ask(w.service, 'https://x/4', w.opts);
  await ask(w.service, 'https://x/5', w.opts);
  assert.deepEqual(w.starts, [0, 2000, 6000, 14000, 15000]);
});

test('an answer that stops halfway ends the waiting, and the next question gets its turn', async () => {
  const w = world(), half = { ok: true, status: 200, headers: new Headers(), json: () => new Promise(() => {}) };
  let first = true;
  w.opts.fetchFn = async () => first ? (first = false, half) : new Response('"next"');
  const stuck = ask(w.service, 'https://x/a', { ...w.opts, timeout: 40 }), next = ask(w.service, 'https://x/b', w.opts);
  await assert.rejects(stuck, e => e.kind === 'down');
  assert.equal(await next, 'next');
});

test('cancelling works while the answer is still being read', async () => {
  const w = world(), stop = new AbortController();
  w.opts.fetchFn = async () => ({ ok: true, status: 200, headers: new Headers(), json: () => new Promise(() => {}) });
  const p = ask(w.service, 'https://x/a', { ...w.opts, signal: stop.signal });
  setTimeout(() => stop.abort(), 20);
  await assert.rejects(p, e => e.name === 'AbortError');
});
