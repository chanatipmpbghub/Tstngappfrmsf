// Finding places: by name (Photon, Wikipedia) and near a point (Wikipedia, OpenStreetMap through Overpass).
import { ask, ServiceError } from './net.js';
import { newPlace } from '../model/record.js';
import { km } from '../schedule/travel.js';

const today = o => o.today ?? new Date().toISOString().slice(0, 10);
const link = (base, params) => base + '?' + new URLSearchParams(params);

/** What a short description is about: the words before "in", "of", "on"… */
const subject = d => d.split(/\s(?:in|of|on|at|near|by|from)\s/i)[0];
const NOT_A_PLACE = /\b(station|stop|railway|line|airport|district|ward|tambon|sub-?district|neighbou?rhood|city|town|village|municipality|province|prefecture|region|school|university|college|hospital|company|stable|office|headquarters|embassy|consulate|earthquake|bombing|raid|battle|fire|attack|disaster|accident|massacre|festival|celebration|event|ceremony|defunct|former|demolished|destroyed)\b/i;
const YEARS = /^\d{3,4}\s*[–-]\s*\d{2,4}\b/; // "1890–1923 …" is something that is gone

export const isPlaceToVisit = description =>
  !!description && !YEARS.test(description) && !NOT_A_PLACE.test(subject(description));

const INDOORS = /\b(museum|gallery|aquarium|theat(?:re|er)|shopping|department store|planetarium|library|indoor)\b/i;
const FOOD = /\b(market|food|restaurant|caf[eé]|brewery|bakery|eatery)\b/i;
const NATURE = /\b(park|gardens?|mountain|hill|lake|river|waterfall|beach|forest|island|zoo|cave|valley|viewpoint|trail|hot spring)\b/i;

export function categoryOf(tags, description) {
  const t = [tags.tourism, tags.leisure, tags.amenity, tags.natural].filter(Boolean).join(' ').replace('marketplace', 'market');
  const words = t + ' ' + subject(description ?? '');
  if (/\b(amusement|theme)[ _]park\b/i.test(words)) return 'Other';
  return INDOORS.test(words) ? 'Indoors' : FOOD.test(words) ? 'Food' : NATURE.test(words) ? 'Nature' : 'Other';
}

export async function searchPhoton(q, near, opts = {}) {
  const at = near ? { lat: near.lat, lon: near.lon } : {};
  const only = opts.towns ? ['city', 'town', 'village', 'island'].map(t => '&osm_tag=place:' + t).join('') : '';
  const d = await ask('photon', link('https://photon.komoot.io/api/', { q, limit: 8, lang: 'en', ...at }) + only, opts);
  if (!Array.isArray(d?.features)) throw new ServiceError('bad');
  return d.features.filter(f => f.properties?.name && f.geometry?.coordinates).map(({ properties: p, geometry }) => newPlace({
    name: p.name,
    lat: geometry.coordinates[1],
    lon: geometry.coordinates[0],
    category: categoryOf({ [p.osm_key]: p.osm_value }, ''),
    address: [[p.housenumber, p.street].filter(Boolean).join(' '), p.city ?? p.state, p.country].filter(Boolean).join(', '),
    source: 'photon',
    checked: today(opts)
  }));
}

async function wikipedia(params, opts) {
  const d = await ask('wikipedia', link('https://en.wikipedia.org/w/api.php', { format: 'json', formatversion: 2, origin: '*', action: 'query', ...params }), opts);
  if (!d || typeof d !== 'object' || d.error) throw new ServiceError('bad');
  return (d.query?.pages ?? []).filter(p => p.coordinates?.[0]);
}

const fromArticle = opts => p => newPlace({
  name: p.title,
  lat: p.coordinates[0].lat,
  lon: p.coordinates[0].lon,
  category: categoryOf({}, p.description),
  address: p.description,
  source: 'wikipedia',
  checked: today(opts)
});

export async function searchWikipedia(q, near, opts = {}) {
  const where = near ? ` nearcoord:30km,${near.lat},${near.lon}` : '';
  const pages = await wikipedia({ generator: 'search', gsrsearch: q + where, gsrlimit: 8, prop: 'coordinates|description' }, opts);
  return pages.sort((a, b) => a.index - b.index).map(fromArticle(opts));
}

/** Which service is asked first when searching by name. The next one is asked when it is down or finds nothing. */
export const SEARCH_ORDER = ['photon', 'wikipedia'];
const SEARCH = { photon: searchPhoton, wikipedia: searchWikipedia };

/** @param {object} opts As for ask(), and `towns` to find only cities, towns and islands. @returns {Promise<{places, from}>} */
export async function search(q, near, opts = {}) {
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

export async function nearbyWikipedia(at, opts = {}) {
  const pages = await wikipedia({ generator: 'geosearch', ggscoord: `${at.lat}|${at.lon}`, ggsradius: 5000, ggslimit: 50, prop: 'info|description|coordinates', colimit: 50 }, opts);
  return pages.filter(p => isPlaceToVisit(p.description)).sort((a, b) => b.length - a.length).map(fromArticle(opts));
}

export async function nearbyOverpass(at, opts = {}) {
  const around = `(around:5000,${at.lat},${at.lon})`;
  const data = `[out:json][timeout:9];(nwr["tourism"~"^(attraction|museum|viewpoint|zoo|aquarium|gallery|theme_park)$"]["name"]${around};nwr["leisure"~"^(park|garden)$"]["name"]["wikidata"]${around};nwr["amenity"="marketplace"]["name"]${around};);out center tags 80;`;
  const d = await ask('overpass', link('https://overpass-api.de/api/interpreter', { data }), opts);
  if (!Array.isArray(d?.elements)) throw new ServiceError('bad');
  return d.elements.map(e => ({ t: e.tags ?? {}, p: e.center ?? e })).filter(({ t }) => t.name).map(({ t, p }) => newPlace({
    name: t['name:en'] ?? t.name,
    local: t.name,
    lat: p.lat,
    lon: p.lon,
    category: categoryOf(t, ''),
    address: [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', '),
    source: 'osm',
    checked: today(opts)
  }));
}

// ---- The two nearby sources together ----

const plain = name => (name ?? '').normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

/** The same place in two sources: the same name close by, or next to each other with one name inside the other. */
export function samePlace(a, b) {
  const far = km(a, b);
  if (far === null) return plain(a.name) === plain(b.name);
  const [x, y] = [[a.name, a.local], [b.name, b.local]].map(l => l.map(plain).filter(Boolean));
  if (far < 1 && x.some(n => y.includes(n))) return true;
  return far < 0.08 && x.some(n => y.some(m => Math.min(n.length, m.length) > 3 && (n.includes(m) || m.includes(n))));
}

/** Adds places from a second list. One that is already there only fills in what is missing. */
function join(first, second) {
  const all = first.map(p => ({ ...p }));
  for (const p of second) {
    const same = all.find(q => samePlace(p, q));
    if (!same) { all.push({ ...p }); continue; }
    if (!same.local && p.local && p.local !== same.name) same.local = p.local;
    if (same.category === 'Other') same.category = p.category;
    same.address ??= p.address;
  }
  return all;
}

/**
 * Places to visit around a point, the best known first.
 * @param {object} [opts] As for ask(), and onPart(places): called with the first answer while the other is still on its way.
 * @returns {Promise<{places: object[], partial: boolean}>} partial: one source did not answer
 */
export async function nearby(at, { onPart, ...opts } = {}) {
  const answers = [null, null];
  let left = 2, failure = null;
  await Promise.all([nearbyWikipedia, nearbyOverpass].map(async (from, i) => {
    try { answers[i] = await from(at, opts); } catch (e) { failure ??= e; }
    if (--left && answers[i]?.length) onPart?.(answers[i]);
  }));
  opts.signal?.throwIfAborted();
  if (!answers[0] && !answers[1]) throw failure;
  return { places: join(answers[0] ?? [], answers[1] ?? []), partial: !answers[0] || !answers[1] };
}
