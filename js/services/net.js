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

/**
 * Returns the answer, as JSON unless `read` takes something else out of it. Throws ServiceError, or AbortError when cancelled.
 * key: the name it is saved under. gap: the time until the next question to this service.
 */
export async function ask(service, url, {
  signal, cache, key = url, ttlDays = 30, timeout = 10000, gap = GAP, headers, read = r => r.json(),
  fetchFn = (...a) => fetch(...a), now = Date.now,
  sleep = ms => new Promise(r => setTimeout(r, ms)),
  online = () => globalThis.navigator?.onLine !== false
} = {}) {
  const saved = async () => { try { return await cache?.get(key); } catch { return undefined; } };
  const fresh = s => s && now() - s.at < ttlDays * DAY;

  const before = await saved();
  if (fresh(before)) return before.data;

  const lane = laneOf(service);
  const turn = lane.chain.then(async () => {
    signal?.throwIfAborted();
    const meanwhile = await saved();
    if (fresh(meanwhile)) return meanwhile.data;
    const data = await request(lane, url, { signal, timeout, gap, headers, read, fetchFn, now, sleep, online });
    try { await cache?.set(key, { at: now(), data }); } catch { /* an answer that cannot be saved is still an answer */ }
    return data;
  });
  lane.chain = turn.catch(() => {});

  try { return await turn; } catch (e) {
    if (e instanceof ServiceError && e.kind !== 'bad' && before) return before.data;
    throw e;
  }
}

async function request(lane, url, { signal, timeout, gap, headers, read, fetchFn, now, sleep, online }) {
  if (!online()) throw new ServiceError('offline');
  for (let attempt = 1; ; attempt++) {
    const wait = lane.next - now();
    if (wait > LONGEST_WAIT) throw new ServiceError('busy');
    if (wait > 0) await sleep(wait);
    signal?.throwIfAborted();
    lane.next = now() + gap;

    let res, data;
    try { [res, data] = await fetchInTime(url, { signal, timeout, headers, read, fetchFn, online }); } catch (e) {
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
    if (data === undefined) throw new ServiceError('bad');
    return data;
  }
}

/** The answer and what it holds, both within the time. What it holds is undefined when it cannot be read. */
async function fetchInTime(url, { signal, timeout, headers, read, fetchFn, online }) {
  const stop = new AbortController();
  let timer, cancel;
  const over = new Promise((_, reject) => {
    timer = setTimeout(() => { reject(new ServiceError('down', 'no answer')); stop.abort(); }, timeout);
    cancel = () => { reject(signal.reason); stop.abort(signal.reason); };
  });
  signal?.addEventListener('abort', cancel, { once: true });
  const both = async () => {
    const res = await fetchFn(url, { signal: stop.signal, ...(headers ? { headers } : {}) });
    if (!res.ok) return [res];
    try { return [res, await read(res)]; } catch (e) { if (e instanceof SyntaxError) return [res]; throw e; }
  };
  try {
    return await Promise.race([both(), over]);
  } catch (e) {
    signal?.throwIfAborted();
    if (e instanceof ServiceError) throw e;
    throw new ServiceError(online() ? 'down' : 'offline', e.message);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
