// Every question to an outside service goes through ask(): one at a time per service,
// a second apart, polite after a refusal, and answered from saved results when possible.

const GAP = 1000;           // time between two requests to one service
const LONGEST_WAIT = 30000; // longer than this and the person is told instead of kept waiting
const DAY = 86400000;

export class ServiceError extends Error {
  /** @param {'offline'|'busy'|'down'|'bad'} kind */
  constructor(kind, detail = '') {
    super(detail || kind);
    this.name = 'ServiceError';
    this.kind = kind;
  }
}

const lanes = new Map();
const laneOf = service => {
  if (!lanes.has(service)) lanes.set(service, { chain: Promise.resolve(), next: 0, failures: 0 });
  return lanes.get(service);
};

/** Returns the JSON answer. Throws ServiceError, or AbortError when cancelled. */
export async function ask(service, url, {
  signal, cache, ttlDays = 30, timeout = 10000,
  fetchFn = (...a) => fetch(...a), now = Date.now,
  sleep = ms => new Promise(r => setTimeout(r, ms)),
  online = () => globalThis.navigator?.onLine !== false
} = {}) {
  const saved = async () => { try { return await cache?.get(url); } catch { return undefined; } };
  const fresh = s => s && now() - s.at < ttlDays * DAY;

  const before = await saved();
  if (fresh(before)) return before.data;

  const lane = laneOf(service);
  const turn = lane.chain.then(async () => {
    signal?.throwIfAborted();
    const meanwhile = await saved();
    if (fresh(meanwhile)) return meanwhile.data;
    const data = await request(lane, url, { signal, timeout, fetchFn, now, sleep, online });
    try { await cache?.set(url, { at: now(), data }); } catch { /* an answer that cannot be saved is still an answer */ }
    return data;
  });
  lane.chain = turn.catch(() => {});

  try { return await turn; } catch (e) {
    if (e instanceof ServiceError && e.kind !== 'bad' && before) return before.data;
    throw e;
  }
}

async function request(lane, url, { signal, timeout, fetchFn, now, sleep, online }) {
  if (!online()) throw new ServiceError('offline');
  for (let attempt = 1; ; attempt++) {
    const wait = lane.next - now();
    if (wait > LONGEST_WAIT) throw new ServiceError('busy');
    if (wait > 0) await sleep(wait);
    signal?.throwIfAborted();
    lane.next = now() + GAP;

    let res;
    try { res = await fetchInTime(url, { signal, timeout, fetchFn, online }); } catch (e) {
      // Browsers hide some refusals and show them as plain failures, so every failure slows us down.
      if (e.kind === 'down') lane.next = now() + Math.min(LONGEST_WAIT, GAP * 2 ** ++lane.failures);
      throw e;
    }
    lane.failures = 0;
    if (res.status === 429) {
      const after = Number(res.headers.get('retry-after')) || 5;
      lane.next = now() + after * 1000;
      if (attempt > 1) throw new ServiceError('busy');
      continue;
    }
    if (!res.ok) throw new ServiceError('down', 'HTTP ' + res.status);
    try { return await res.json(); } catch { signal?.throwIfAborted(); throw new ServiceError('bad'); }
  }
}

async function fetchInTime(url, { signal, timeout, fetchFn, online }) {
  const stop = new AbortController(), cancel = () => stop.abort(signal.reason);
  signal?.addEventListener('abort', cancel, { once: true });
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => { reject(new ServiceError('down', 'no answer')); stop.abort(); }, timeout); });
  try {
    return await Promise.race([fetchFn(url, { signal: stop.signal }), late]);
  } catch (e) {
    signal?.throwIfAborted();
    if (e instanceof ServiceError) throw e;
    throw new ServiceError(online() ? 'down' : 'offline', e.message);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
