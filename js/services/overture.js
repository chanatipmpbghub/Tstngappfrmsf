// Places from Overture Maps: a free, open file for the whole world, renewed every month, put together from
// Meta, Microsoft, Foursquare and others. There is no search service: the app reads the squares of the map it needs.
import { findIn, pointsIn, readHead, readList, tileId, tilesOf, unzip, ZOOM } from './archive.js';
import { ask, ServiceError } from './net.js';

const HOME = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/';
const MOST_SQUARES = 1000;  // about 55 km wide in Japan, 70 in Thailand
const MOST_BYTES = 6e6;    // for one look at the map; a square in the middle of Bangkok has 3 MB
const GAP = 65536;         // squares this close together in the file come in one request
const LONGEST = 2e6;       // and a request is not longer than this, except for one large square
const AT_ONCE = 4;
const KEEP = 3000;         // places of one square, the most certain first
const SURE = 0.5;
const USEFUL = /^(food_and_drink|lodging|cultural_and_historic|arts_and_entertainment|sports_and_recreation|geographic_entities|shopping|travel_and_transportation|services_and_business>agricultural_service>farm|lifestyle_services)/;
const WANTED = ['@name', 'names', 'confidence', 'taxonomy', 'addresses', 'operating_status', 'websites', 'phones', 'socials', 'emails'];
const PAGES = WANTED.slice(-4);

const bad = e => { if (e instanceof ServiceError || e?.name === 'AbortError') throw e; throw new ServiceError('bad', e?.message); };

/** The folder of the newest month. Only the last two are kept, so the name is asked again every few days. */
const newest = (opts, again) => ask('overture' + (opts.lane ?? ''), HOME + '?list-type=2&delimiter=/&prefix=tiles/', { ...opts, key: 'overture:file', gap: 0, ttlDays: again ? 0 : 3, read: async r => (await r.text()).match(/tiles\/\d[^/<]*\//g)?.sort().at(-1) });

let turn = 0;
/** One piece of the file. */
const piece = (url, from, length, opts) => ask(`overture-${opts.lane ?? ''}${turn++ % AT_ONCE}`, url, {
  ...opts, cache: null, gap: 0, timeout: 20000, headers: { Range: `bytes=${from}-${from + length - 1}` },
  read: async r => {
    if (r.status !== 206) { r.body?.cancel(); throw new ServiceError('bad', 'the whole file'); } // it has 20 GB
    return new Uint8Array(await r.arrayBuffer());
  }
});

const lists = new Map(); // the lists of squares, while the app is open
function remembered(key, make) {
  if (!lists.has(key)) lists.set(key, make().catch(e => { lists.delete(key); throw e; }));
  return lists.get(key);
}

const json = s => { try { return JSON.parse(s); } catch { return null; } };

/** What the app keeps of a square: [name, local name, lat, lon, path of kinds, how certain, address, how many ways there are to reach it: a sign of how well known it is]. */
function compact(points) {
  const out = [];
  for (const p of points) {
    if (!p['@name'] || !(p.confidence >= SURE) || (p.operating_status && p.operating_status !== 'open')) continue;
    const path = json(p.taxonomy)?.hierarchy?.join('>') ?? '';
    if (path && !USEFUL.test(path)) continue;
    const name = p['@name'], english = p.names?.includes('"common"') ? json(p.names)?.common?.en : null, a = json(p.addresses)?.[0], where = [a?.freeform, a?.locality].filter(Boolean).filter((x, i, l) => x !== name && !l.slice(0, i).some(y => y.includes(x)));
    out.push([english || name, english && english !== name ? name : null, +p.lat.toFixed(6), +p.lon.toFixed(6), path, +p.confidence.toFixed(2), where.join(', ') || null, PAGES.filter(k => p[k]).length]);
  }
  return out.sort((a, b) => b[5] - a[5]).slice(0, KEEP);
}

const open = ([name, local, lat, lon, path, sure, address, known]) => ({ name, local, lat, lon, path, sure, address, known });

/**
 * The places in a box, from the middle outwards.
 * @param {import('./archive.js').Box} box
 * @param {object} [opts] As for ask(), onPart(places), called as squares arrive, and onAll(places), called then and also at the end
 * @returns {Promise<{ places: { name, local, lat, lon, path, sure, address, known }[], all: boolean }>} all: the whole box was read
 */
export async function overture(box, { onPart, onAll, most = MOST_BYTES, ...opts } = {}) {
  const { tiles, all } = tilesOf(box, MOST_SQUARES), have = new Map(), sizes = new Map(), now = (opts.now ?? Date.now)(), nameOf = t => `overture2:${ZOOM}/${t.x}/${t.y}`;
  const result = done => { const places = tiles.flatMap(t => have.get(t) ?? []).map(open); onAll?.(places); return { places, all: done }; }, tell = onPart || onAll ? () => { const { places } = result(false); onPart?.(places); } : () => {};
  const saved = await (async c => c?.all ? c.all(tiles.map(nameOf)) : Promise.all(tiles.map(t => c?.get(nameOf(t)))))(opts.cache).catch(() => []);
  tiles.forEach((t, i) => { const s = saved[i]; if (s && now - s.at < 30 * 864e5) { have.set(t, s.data); sizes.set(t, s.size); } });
  const missing = tiles.filter(t => !have.has(t));
  if (!missing.length) return result(all);
  if (have.size) tell();

  /** @param {[tile, data, size][]} list */
  const keep = async list => {
    list.forEach(([t, data]) => have.set(t, data));
    const c = opts.cache, all = list.map(([t, data, size]) => [nameOf(t), { at: now, data, size }]);
    try { await (c?.setAll ? c.setAll(all) : Promise.all(all.map(([k, v]) => c?.set(k, v)))); } catch { /* read again next time */ }
  };
  const read = async again => {
    const url = HOME + (await newest(opts, again) ?? '') + 'places.pmtiles', memory = (opts.lane ?? '') + url;
    if (url === HOME + 'places.pmtiles') throw new ServiceError('bad', 'no file');
    const head = await remembered(memory, async () => readHead(await piece(url, 0, 16384, { ...opts, signal: undefined })).catch(bad));
    const found = [], empty = [];
    await Promise.all(missing.map(async t => {
      const id = tileId(ZOOM, t.x, t.y);
      let e = findIn(head.list, id);
      if (e?.run === 0) { const { offset, length } = e; e = findIn(await remembered(memory + offset, async () => readList(await piece(url, head.leaves + offset, length, { ...opts, signal: undefined })).catch(bad)), id); }
      if (e) found.push({ t, from: head.data + e.offset, length: e.length }); else empty.push([t, [], 0]);
    }));
    if (empty.length) await keep(empty);
    // the middle first, until there is enough; squares that are saved count too
    let sum = 0, enough = false;
    const load = new Map(found.map(f => [f.t, f])), take = [];
    for (const t of tiles) {
      const size = load.get(t)?.length ?? sizes.get(t) ?? 0;
      if (sum && sum + size > most) { enough = true; break; }
      sum += size;
      if (load.has(t)) take.push(load.get(t));
    }
    const runs = [];
    for (const f of take.sort((a, b) => a.from - b.from)) {
      const last = runs.at(-1), end = f.from + f.length;
      if (last && f.from - last.to <= GAP && end - last.from <= LONGEST) { last.to = end; last.parts.push(f); last.far = Math.min(last.far, f.t.far); } else runs.push({ from: f.from, to: end, parts: [f], far: f.t.far });
    }
    runs.sort((a, b) => a.far - b.far);
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let r; (r = runs.shift());) {
        const bytes = await piece(url, r.from, r.to - r.from, opts);
        const squares = [];
        for (const { t, from, length } of r.parts) squares.push([t, compact(pointsIn(await unzip(bytes.subarray(from - r.from, from - r.from + length)), 'place', t, WANTED)), length]);
        await keep(squares);
        if (runs.length) tell();
      }
    }));
    return result(all && !enough);
  };
  try { return await read(false).catch(e => { if (e.message !== 'HTTP 404') throw e; return read(true); }); } catch (e) { return e.kind === 'offline' && have.size ? result(false) : bad(e); }
}
