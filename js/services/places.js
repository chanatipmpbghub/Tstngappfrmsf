// Finding places: by name, and by kind in a part of the map. The sources are Photon and Overpass (both OpenStreetMap),
// Wikipedia and Overture Maps. Each knows places that the others do not.
import { boxAround, inside, middle, reach } from './archive.js';
import { KINDS, kindOf, kindWords, pictureOf } from './kinds.js';
import { ask, ServiceError } from './net.js';
import { overture } from './overture.js';
import { newPlace } from '../model/record.js';
import { km } from '../schedule/travel.js';

const today = o => o.today ?? new Date().toISOString().slice(0, 10);
/** A found place. what: its kind in plain words. icon: its picture on the map. Neither is kept in the trip. */
const place = (p, opts, { what = null, words = '', weight = 0 } = {}) => ({ ...newPlace({ ...p, checked: today(opts) }), what: what || null, icon: pictureOf(words), weight });
const link = (base, params) => base + '?' + new URLSearchParams(params);

/** What a short description is about: the words before "in", "of", "on"… */
const subject = d => d.split(/\s(?:in|of|on|at|near|by|from)\s/i)[0];
const NOT_A_PLACE = /\b(station|stop|railway|line|airport|district|ward|tambon|sub-?district|neighbou?rhood|city|town|village|municipality|province|prefecture|region|school|university|college|hospital|company|stable|office|headquarters|embassy|consulate|earthquake|bombing|raid|battle|fire|attack|disaster|accident|massacre|festival|celebration|event|ceremony|defunct|former|demolished|destroyed)\b/i;
const YEARS = /^\d{3,4}\s*[–-]\s*\d{2,4}\b/; // "1890–1923 …" is something that is gone

export const isPlaceToVisit = description =>
  !!description && !YEARS.test(description) && !NOT_A_PLACE.test(subject(description));

const INDOORS = /\b(museum|gallery|aquarium|theat(?:re|er)|shopping|department store|planetarium|library|indoor)\b/i;
const FOOD = /\b(market|food|restaurant|caf[eé]|coffee|tea|bar|brewery|bakery|eatery|beverage|dessert)\b/i;
const NATURE = /\b(park|gardens?|mountain|hill|lake|river|waterfall|beach|forest|island|zoo|cave|valley|viewpoint|trail|hot spring)\b/i;

export function categoryOf(tags, description) {
  const t = [tags.tourism, tags.leisure, tags.amenity, tags.natural].filter(Boolean).join(' ').replace('marketplace', 'market');
  const words = t + ' ' + subject(description ?? '');
  if (/\b(amusement|theme)[ _]park\b/i.test(words)) return 'Other';
  return INDOORS.test(words) ? 'Indoors' : FOOD.test(words) ? 'Food' : NATURE.test(words) ? 'Nature' : 'Other';
}

const TOWNS = ['place:city', 'place:town', 'place:village', 'place:island', 'boundary:national_park', 'leisure:nature_reserve'];

export async function searchPhoton(q, near, opts = {}) {
  const at = near ? { lat: near.lat, lon: near.lon } : {}, only = opts.towns ? TOWNS.map(t => '&osm_tag=' + t).join('') : '';
  const d = await ask('photon', link('https://photon.komoot.io/api/', { q, limit: near && !opts.towns ? 20 : 8, lang: 'en', ...at }) + only, opts);
  if (!Array.isArray(d?.features)) throw new ServiceError('bad');
  return d.features.filter(f => f.properties?.name && f.geometry?.coordinates).map(({ properties: p, geometry }) => place({
    name: p.name,
    lat: geometry.coordinates[1],
    lon: geometry.coordinates[0],
    category: categoryOf({ [p.osm_key]: p.osm_value }, ''),
    address: [[p.housenumber, p.street].filter(Boolean).join(' '), p.city ?? p.state, p.country].filter(Boolean).join(', '),
    source: 'photon'
  }, opts, { what: ['amenity', 'tourism', 'leisure', 'shop', 'natural', 'historic'].includes(p.osm_key) && p.osm_value !== 'yes' ? kindWords(p.osm_value) : null, words: p.osm_value ?? '' }));
}

async function wikipedia(params, opts) {
  const d = await ask('wikipedia', link('https://en.wikipedia.org/w/api.php', { format: 'json', formatversion: 2, origin: '*', action: 'query', ...params }), opts);
  if (!d || typeof d !== 'object' || d.error) throw new ServiceError('bad');
  return (d.query?.pages ?? []).filter(p => p.coordinates?.[0]);
}

const fromArticle = opts => p => place({
  name: p.title,
  lat: p.coordinates[0].lat,
  lon: p.coordinates[0].lon,
  category: categoryOf({}, p.description),
  address: p.description,
  source: 'wikipedia'
}, opts, { words: subject(p.description ?? ''), weight: 4 + Math.log2(p.length || 1) * 0.75 }); // a long article: well known

export async function searchWikipedia(q, near, opts = {}) {
  const where = near ? ` nearcoord:30km,${near.lat},${near.lon}` : '';
  const pages = await wikipedia({ generator: 'search', gsrsearch: q + where, gsrlimit: 8, prop: 'coordinates|description' }, opts);
  return pages.sort((a, b) => a.index - b.index).map(fromArticle(opts));
}

/** Names in the open file, in a part of the map. */
async function searchOverture(q, box, opts) {
  const wanted = plain(q), { places } = await overture(box, { ...opts, most: 2.5e6, onPart: undefined });
  return places.filter(p => plain(p.name).includes(wanted) || plain(p.local).includes(wanted)).slice(0, 60).map(fromOverture(opts));
}

/** Which service is asked first when searching by name. The next one is asked when it is down or finds nothing. */
export const SEARCH_ORDER = ['photon', 'wikipedia'];
const SEARCH = { photon: searchPhoton, wikipedia: searchWikipedia };

async function byName(q, near, opts) {
  let failure = null, answered = null;
  for (const from of SEARCH_ORDER) {
    opts.signal?.throwIfAborted();
    try {
      const places = await SEARCH[from](q, near, opts);
      if (places.length) return { places, from };
      answered ??= { places, from };
    } catch (e) {
      if (!(e instanceof ServiceError)) throw e;
      failure ??= e;
    }
  }
  if (answered) return answered;
  throw failure;
}

/**
 * Finds what the person typed: every place of a kind ("cafe", "วัด"), or places with that name.
 * @param {{ lat, lon, box?: object }|null} near box: the part of the map to look in
 * @param {object} opts As for ask(), and `towns` to find only cities, towns, islands and national parks
 * @returns {Promise<{ places, from, kind?: string, partial?: boolean, all?: boolean, box?: object }>}
 */
export async function search(q, near, opts = {}) {
  if (opts.towns || typeof near?.lat !== 'number') return byName(q, near?.lat === null ? null : near, opts);
  const kind = kindOf(q);
  if (kind) return { ...await (near.box ? placesIn(near.box, kind, opts) : placesAround(near, kind, opts)), from: 'kind', kind };
  const box = near.box ?? boxAround(near, 10), [named, file] = await Promise.allSettled([byName(q, near, opts), searchOverture(q, box, opts)]);
  opts.signal?.throwIfAborted();
  if (named.status === 'rejected' && !file.value?.length) throw named.reason;
  const wanted = plain(q), fits = p => { const l = [p.name, p.local].map(plain); return (l.includes(wanted) ? 2 : l.some(x => x.startsWith(wanted)) ? 1 : 0) + (inside(box, p) ? 1.5 : 0); };
  const places = join(named.value?.places ?? [], file.value ?? []).map(p => [p, fits(p)]).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  return { places: places.slice(0, 60), from: named.value?.from ?? 'overture' };
}

// ---- One kind of place in a part of the map ----

/** Known for more than their name: the longest articles first. */
export async function wikipediaIn(box, kind, opts = {}) {
  const at = middle(box), far = Math.round(Math.min(10, Math.max(0.5, reach(box))) * 1000);
  const pages = await wikipedia({ generator: 'geosearch', ggscoord: `${+at.lat.toFixed(4)}|${+at.lon.toFixed(4)}`, ggsradius: far, ggslimit: 50, prop: 'info|description|coordinates', colimit: 50 }, opts);
  return pages.filter(p => isPlaceToVisit(p.description) && KINDS[kind].wiki.test(subject(p.description))).sort((a, b) => b.length - a.length).map(fromArticle(opts));
}

export async function overpassIn(box, kind, opts = {}) {
  const find = KINDS[kind].osm.map(([key, values, also]) => `nwr["${key}"~"^(${values})$"]["name"]${also ? `["${also}"]` : ''};`).join('');
  const data = `[out:json][timeout:9][bbox:${[box.south, box.west, box.north, box.east].map(n => +n.toFixed(4)).join()}];(${find});out center tags 300;`;
  const d = await ask('overpass', link('https://overpass-api.de/api/interpreter', { data }), opts);
  if (!Array.isArray(d?.elements)) throw new ServiceError('bad');
  return d.elements.map(e => ({ t: e.tags ?? {}, p: e.center ?? e })).filter(({ t }) => t.name).map(({ t, p }) => {
    const word = [t.tourism, t.historic, t.waterway, t.natural, t.amenity, t.leisure, t.shop, t.boundary].find(w => w && w !== 'yes') ?? '';
    return place({
      name: t['name:en'] ?? t.name,
      local: t.name,
      lat: p.lat,
      lon: p.lon,
      category: categoryOf(t, ''),
      address: [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', '),
      source: 'osm'
    }, opts, { what: kindWords(word, t.amenity === 'place_of_worship' ? t.religion : null), words: [word, t.religion, t.cuisine].join(' ').replaceAll('_', ' '), weight: t.wikidata || t.wikipedia ? 4 : 2 });
  });
}

/** A place of the street map, from what its picture knows. */
export const fromMap = (t, [lon, lat]) => place({
  name: t['name:en'] ?? t.name_en ?? t.name, local: t.name, lat, lon, category: categoryOf({ amenity: t.class, tourism: t.subclass }, ''), source: 'osm'
}, {}, { what: t.class === 'place_of_worship' ? kindWords(t.class, t.subclass) : kindWords(t.subclass || t.class), words: [t.subclass, t.class].join(' ').replaceAll('_', ' ') });

const fromOverture = opts => p => {
  const path = p.path.split('>'), words = path.slice(-2).join(' ').replaceAll('_', ' ');
  return place({ ...p, category: categoryOf({}, words), source: 'overture' }, opts, { what: kindWords(path.at(-1)), words, weight: 1 + 1.5 * p.sure });
};
const NEAREST = 400;
async function overtureIn(box, kind, opts) {
  const pick = l => l.filter(KINDS[kind].test).slice(0, NEAREST).map(fromOverture(opts));
  const { places, all } = await overture(box, { ...opts, onPart: opts.onPart && (l => opts.onPart(pick(l))) });
  return Object.assign(pick(places), { all });
}

// ---- The two nearby sources together ----

const plain = name => (name ?? '').normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

/** The same place in two sources: the same name close by (cafés of a chain can be a street apart), or next to each other with one name inside the other. */
export function samePlace(a, b) {
  const far = km(a, b);
  if (far === null) return plain(a.name) === plain(b.name);
  const [x, y] = [[a.name, a.local], [b.name, b.local]].map(l => l.map(plain).filter(Boolean));
  if (far < (a.category === 'Food' || b.category === 'Food' ? 0.2 : 1) && x.some(n => y.includes(n))) return true;
  return far < 0.08 && x.some(n => y.some(m => Math.min(n.length, m.length) > 3 && (n.includes(m) || m.includes(n))));
}

/** Adds places from a second list. One that is already there only fills in what is missing. */
function join(first, second) {
  const all = first.map(p => ({ ...p })), size = 0.01, squares = new Map();
  const key = (p, x = 0, y = 0) => (Math.floor(p.lat / size) + y) + ',' + (Math.floor(p.lon / size / 2) + x), put = p => { const k = key(p); if (!squares.has(k)) squares.set(k, []); squares.get(k).push(p); };
  all.forEach(put);
  for (const p of second) {
    let same = null;
    for (let x = -1; x < 2 && !same; x++) for (let y = -1; y < 2 && !same; y++) same = squares.get(key(p, x, y))?.find(q => samePlace(p, q));
    if (!same) { const q = { ...p }; all.push(q); put(q); continue; }
    if (!same.local && p.local && p.local !== same.name) same.local = p.local;
    if (same.category === 'Other') same.category = p.category;
    same.address ??= p.address;
    same.what ??= p.what;
    same.weight = Math.max(same.weight, p.weight) + 0.5; // known in more than one place
  }
  return all;
}

const MOST = 300;
/** The best first: known places, then those near the middle. Only the first branches of a chain stay in front. */
function ranked(places, box) {
  const at = middle(box), size = reach(box), score = places.map(p => [p, p.weight - 1.5 * km(p, at) / size]).sort((a, b) => b[1] - a[1]), chains = new Map();
  for (const s of score) { const name = plain(s[0].name).slice(0, 10), n = chains.get(name) ?? 0; chains.set(name, n + 1); s[1] -= n * 1.5; }
  return score.sort((a, b) => b[1] - a[1]).slice(0, MOST).map(([p]) => p);
}

/**
 * The places of one kind in a part of the map.
 * @param {import('./archive.js').Box} box
 * @param {keyof KINDS} kind
 * @param {object} [opts] As for ask(), and onPart({ places, box }): called with the first answers while others are on their way
 * @returns {Promise<{ places: object[], partial: boolean, all: boolean, box }>} partial: a source did not answer. all: false when there was too much to read, so only the middle was
 */
export async function placesIn(box, kind, { onPart, ...opts } = {}) {
  const sources = [KINDS[kind].wiki && wikipediaIn, overpassIn, overtureIn].filter(Boolean), answers = sources.map(() => null);
  let left = sources.length, failure = null;
  const together = () => ranked(answers.filter(Boolean).reduce((all, l) => join(all, l), []).filter(p => inside(box, p)), box);
  const part = () => { if (left && onPart && !opts.signal?.aborted) { const places = together(); if (places.length) onPart({ places, box }); } };
  await Promise.all(sources.map(async (from, i) => {
    try { answers[i] = await from(box, kind, from === overtureIn && onPart ? { ...opts, onPart: l => { answers[i] = l; part(); } } : opts); } catch (e) { if (!(e instanceof ServiceError) && e.name !== 'AbortError') throw e; failure ??= e; }
    left--;
    part();
  }));
  opts.signal?.throwIfAborted();
  if (answers.every(a => !a)) throw failure;
  return { places: together(), partial: !!failure, all: answers.at(-1)?.all ?? true, box };
}

const FIRST_LOOKS = [6, 14, 25], ENOUGH = 15; // km around the middle
/** The same around a point. Where there is little nearby, it looks further. */
export async function placesAround(at, kind, opts = {}) {
  let box = boxAround(at, 10);
  try {
    for (const far of FIRST_LOOKS) {
      const wider = boxAround(at, far), { places, all } = await overture(wider, { ...opts, onPart: undefined });
      box = wider;
      if (!all || places.filter(KINDS[kind].test).length >= ENOUGH) break;
    }
  } catch (e) { if (!(e instanceof ServiceError)) throw e; }
  return placesIn(box, kind, opts);
}
