import test from 'node:test';
import assert from 'node:assert/strict';
import { boxAround, inside } from '../../js/services/archive.js';
import { placesAround, placesIn, search, searchPhoton } from '../../js/services/places.js';
import { km } from '../../js/schedule/travel.js';
import { archive, LISTING } from '../fixtures/overture.mjs';

let n = 0;
/** All sources on a pretend web. A source that is null is down. */
function web({ file = [], osm = [], wiki = [], photon = [] } = {}) {
  const read = file && archive(file), w = { asked: [], saved: new Map() }, json = d => new Response(JSON.stringify(d));
  const of = (u, name) => u.includes(name) && w.asked.push(decodeURIComponent(u));
  w.opts = {
    now: () => 1e12, sleep: async () => {}, online: () => true, today: '2026-12-26', lane: 'area' + n++,
    cache: { get: async k => w.saved.get(k), set: async (k, v) => { w.saved.set(k, v); } },
    fetchFn: async (u, { headers } = {}) => {
      if (of(u, 'overturemaps')) { if (!file) throw new TypeError('down'); return headers ? new Response(read(headers.Range), { status: 206 }) : new Response(LISTING); }
      if (of(u, 'overpass')) { if (!osm) throw new TypeError('down'); return json({ elements: osm }); }
      if (of(u, 'wikipedia')) { if (!wiki) throw new TypeError('down'); return json({ query: { pages: wiki } }); }
      if (of(u, 'photon')) { if (!photon) throw new TypeError('down'); return json({ features: typeof photon === 'function' ? photon(new URL(u).searchParams) : photon }); }
      throw new Error('asked ' + u);
    }
  };
  return w;
}
const PARK = { lat: 14.44, lon: 101.37 };
const cafe = (name, lat, lon, more) => ({ name, lat, lon, path: 'food_and_drink>casual_eatery>cafe', ...more });
const node = (name, lat, lon, tags) => ({ type: 'node', id: lat * 1e6, lat, lon, tags: { name, ...tags } });
const article = (title, lat, lon, description, length = 5000) => ({ pageid: lat * 1e6, title, length, description, coordinates: [{ lat, lon }] });
const names = r => r.places.map(p => p.name);
const AMAZONS = Array.from({ length: 6 }, (_, i) => cafe('Café Amazon', 14.47 + i * 0.02, 101.37));
const CAFES = ['Yellow Submarine', 'Baimaibi', 'Khaoyai Bakery House', 'The Birder’s Lodge Café', 'Pirom', 'Midwinter Coffee'].map((name, i) => cafe(name, 14.46 + i * 0.02, 101.39, { sure: 0.8 }));

test('every café in the area is found, not only those with "café" in their name', async () => {
  const w = web({ file: [...AMAZONS, ...CAFES, { name: 'Steak House', lat: 14.47, lon: 101.38, path: 'food_and_drink>restaurant>meat_restaurant>steakhouse' }] });
  const r = await placesIn(boxAround(PARK, 20), 'cafes', w.opts);
  assert.equal(r.places.length, 12);
  assert.ok(!names(r).includes('Steak House'));
  // the branches of one chain do not push the others down
  assert.ok(names(r).slice(0, 7).filter(x => x === 'Café Amazon').length <= 2, names(r).join(', '));
  assert.deepEqual([r.places[0].category, r.places[0].source, r.places[0].what, r.places[0].icon], ['Food', 'overture', 'Café', 'cafe']);
});

test('the sources ask for the kind and the area, and a place in two of them is one place', async () => {
  const w = web({ file: [cafe('Pirom Cafe', 14.45, 101.37)], osm: [node('Pirom Café', 14.4501, 101.3701, { amenity: 'cafe' }), node('Sola', 14.46, 101.37, { amenity: 'cafe' })] });
  const r = await placesIn(boxAround(PARK, 10), 'cafes', w.opts);
  assert.deepEqual(names(r), ['Pirom Café', 'Sola']);
  const q = w.asked.find(u => /overpass/.test(u));
  assert.match(q, /\[bbox:14\.35\d*,101\.27\d*,14\.5\d*,101\.4\d*\]/);
  assert.match(q, /"amenity"~"\^\(cafe\)\$"/);
  assert.ok(!w.asked.some(u => /wikipedia/.test(u)), 'the encyclopedia knows no cafés');
});

test('sights: the known ones first, then the rest, all inside the area', async () => {
  const w = web({
    file: [{ name: 'Khao Yai Art Museum', lat: 14.5, lon: 101.38, path: 'arts_and_entertainment>museum>art_museum' }, { name: 'Tax office', lat: 14.5, lon: 101.38, path: 'services_and_business>office' }],
    osm: [node('Haew Suwat Waterfall', 14.433, 101.415, { waterway: 'waterfall', wikidata: 'Q1' }), node('Pha Diao Dai', 14.4, 101.4, { tourism: 'viewpoint' })],
    wiki: [article('Khao Yai National Park', 14.44, 101.37, 'National park in Thailand'), article('Khao Yai railway station', 14.45, 101.37, 'Railway station in Thailand'), article('Far temple', 15.4, 101.37, 'Buddhist temple in Thailand')]
  });
  const box = boxAround(PARK, 10), r = await placesIn(box, 'sights', w.opts);
  assert.deepEqual(names(r), ['Khao Yai National Park', 'Haew Suwat Waterfall', 'Khao Yai Art Museum', 'Pha Diao Dai']);
  assert.ok(r.places.every(p => inside(box, p)));
  assert.deepEqual([r.partial, r.all], [false, true]);
  assert.deepEqual(r.places.map(p => p.icon), ['park', 'attraction', 'museum', 'attraction']);
});

test('a source that is down is said, and only when all are down it fails', async () => {
  const r = await placesIn(boxAround(PARK, 10), 'cafes', web({ file: CAFES, osm: null }).opts);
  assert.deepEqual([r.partial, r.places.length > 2], [true, true]);
  const s = await placesIn(boxAround(PARK, 10), 'cafes', web({ file: null, osm: [node('Sola', 14.46, 101.37, { amenity: 'cafe' })] }).opts);
  assert.deepEqual([s.partial, names(s)], [true, ['Sola']]);
  await assert.rejects(placesIn(boxAround(PARK, 10), 'cafes', web({ file: null, osm: null }).opts), { kind: 'down' });
});

test('what is saved already is told first, while the rest is on its way', async () => {
  const w = web({ file: CAFES }), parts = [];
  await placesIn(boxAround({ lat: 14.46, lon: 101.39 }, 2), 'cafes', w.opts);
  const r = await placesIn(boxAround(PARK, 20), 'cafes', { ...w.opts, onPart: x => parts.push(names(x)) });
  assert.deepEqual([r.partial, r.places.length, parts[0]], [false, 6, ['Yellow Submarine', 'Baimaibi']]);
});

test('two branches of a chain in one street are two places, one park in two sources is one', async () => {
  const r = await placesIn(boxAround(PARK, 10), 'cafes', web({ file: [cafe('Café Amazon', 14.45, 101.37), cafe('Café Amazon', 14.454, 101.37), cafe('Café Amazon', 14.4501, 101.37)] }).opts);
  assert.equal(r.places.length, 2);
  const s = await placesIn(boxAround(PARK, 10), 'nature', web({ wiki: [article('Lumphini Park', 14.45, 101.37, 'Park in Bangkok, Thailand')], osm: [node('Lumphini Park', 14.454, 101.37, { leisure: 'park', wikidata: 'Q1' })] }).opts);
  assert.equal(s.places.length, 1);
});

test('where little is near the middle, the look goes further by itself', async () => {
  const far = Array.from({ length: 20 }, (_, i) => cafe('Far ' + i, 14.6 + i * 0.002, 101.4)), w = web({ file: far });
  const r = await placesAround(PARK, 'cafes', w.opts);
  assert.equal(r.places.length, 20);
  assert.ok(km(PARK, { lat: r.box.north, lon: PARK.lon }) > 20);
  assert.equal(w.asked.filter(u => /overpass/.test(u)).length, 1, 'only one question to the slower source');
  const near = await placesAround(PARK, 'cafes', web({ file: far.map(p => ({ ...p, lat: p.lat - 0.16 })) }).opts);
  assert.ok(km(PARK, { lat: near.box.north, lon: PARK.lon }) < 8, 'and not further than needed');
});

test('places just outside the first look do not count as enough', async () => {
  // squares of the file reach over the edge of the area
  const edge = Array.from({ length: 20 }, (_, i) => cafe('Edge ' + i, 14.4955 + i * 0.0001, 101.37)), beyond = Array.from({ length: 9 }, (_, i) => cafe('Beyond ' + i, 14.53 + i * 0.002, 101.37));
  assert.equal((await placesAround(PARK, 'cafes', web({ file: [...edge, ...beyond] }).opts)).places.length, 29);
});

test('a well-known place comes before others like it', async () => {
  const EAT = { path: 'food_and_drink>restaurant' }, file = [...Array.from({ length: 8 }, (_, i) => cafe('Noodles ' + 'abcdefgh'[i], 14.45 + i * 0.001, 101.37, EAT)), cafe('Midwinter Khaoyai', 14.5, 101.37, { ...EAT, websites: '["x"]', phones: '["x"]', socials: '["x"]' })];
  assert.equal((await placesIn(boxAround(PARK, 10), 'food', web({ file }).opts)).places[0].name, 'Midwinter Khaoyai');
});

test('typing a kind of place finds all of that kind around the city', async () => {
  const w = web({ file: [...AMAZONS, ...CAFES], photon: null });
  for (const q of ['cafe', 'กาแฟ']) {
    const r = await search(q, PARK, w.opts);
    assert.equal(r.kind, 'cafes');
    assert.ok(names(r).includes('Midwinter Coffee') && names(r).includes('Baimaibi'), names(r).join(', '));
  }
});

test('typing a name also finds it in the open file, close by first', async () => {
  const feature = (name, lat, lon) => ({ properties: { name, osm_key: 'amenity', osm_value: 'cafe' }, geometry: { coordinates: [lon, lat] } });
  const w = web({ file: [...AMAZONS.slice(0, 2), ...CAFES], photon: [feature('Pirom Bistro', 18.8, 98.98)] });
  assert.deepEqual(names(await search('pirom', PARK, w.opts)), ['Pirom']);
  assert.deepEqual(names(await search('pirom', PARK, { ...w.opts, far: true })), ['Pirom', 'Pirom Bistro']);
  assert.deepEqual(names(await search('Baimaibi', PARK, web({ file: CAFES, photon: null, wiki: null }).opts)), ['Baimaibi']);
  assert.deepEqual(names(await search('Pirom', PARK, web({ file: null, photon: [feature('Pirom Bistro', 18.8, 98.98)] }).opts)), ['Pirom Bistro']);
});

// What the owner saw: "Kirimaya" near Khao Yai also found villages in Guinea and Japan, and the map showed the whole world
const found = (name, lat, lon, value = 'hotel') => ({ properties: { name, osm_key: 'tourism', osm_value: value }, geometry: { coordinates: [lon, lat] } });
const WORLD = [found('Kirimaya', 9.9, -10.7, 'village'), found('Kirihara', 35.6, 139.7, 'village')], RESORTS = [found('Kirimaya Lakeside Khaoyai', 14.51, 101.43), found('Kirimaya Condo', 14.515, 101.42)];
/** Photon: with an area only what is inside it, otherwise the whole world. */
const photon = params => params.has('bbox') ? RESORTS : [...RESORTS, ...WORLD];

test('a name is looked for near the city, and the map shows only that part', async () => {
  const w = web({ photon, file: [cafe('Kirimaya Golf Resort & Spa', 14.514, 101.431, { path: 'lodging>resort' })] }), r = await search('Kirimaya', PARK, w.opts);
  assert.deepEqual(names(r).sort(), ['Kirimaya Condo', 'Kirimaya Golf Resort & Spa', 'Kirimaya Lakeside Khaoyai']);
  assert.deepEqual([r.near, r.far], [3, false]);
  assert.ok(r.places.every(p => inside(r.view, p)));
  assert.ok(km({ lat: r.view.south, lon: r.view.west }, { lat: r.view.north, lon: r.view.east }) < 12, 'the map stays close');
  assert.equal(w.asked.filter(u => /photon/.test(u)).length, 1);
  assert.match(w.asked.find(u => /photon/.test(u)), /bbox=100\.\d+,1[34]\.\d+,10[12]\.\d+,1[45]\.\d+/);
});

test('looking farther away adds the rest of the world after them, and the map stays', async () => {
  const w = web({ photon }), near = await search('Kirimaya', PARK, w.opts), r = await search('Kirimaya', PARK, { ...w.opts, far: true });
  assert.deepEqual(names(r), ['Kirimaya Lakeside Khaoyai', 'Kirimaya Condo', 'Kirimaya', 'Kirihara']);
  assert.deepEqual([r.near, r.far, r.view], [2, true, near.view]);
});

test('with nothing near, it looks farther by itself: the map goes to the next town, not to another continent', async () => {
  const only = l => p => p.has('bbox') ? [] : l;
  const next = await search('Phimai Park', PARK, web({ photon: only([found('Phimai Park', 15.22, 102.49), found('Phimai Park', 48.8, 2.3)]) }).opts);
  assert.deepEqual([next.near, next.far, inside(next.view, { lat: 15.22, lon: 102.49 }), inside(next.view, { lat: 48.8, lon: 2.3 })], [0, true, true, false]);
  const world = await search('Kirimaya', PARK, web({ photon: only(WORLD) }).opts);
  assert.deepEqual([world.near, names(world), world.view], [0, ['Kirimaya', 'Kirihara'], null]);
});

test('Midwinter is found however it is typed, also 20 km from the middle of the city', async () => {
  const FARM = [cafe('Midwinter Green', 14.6167, 101.4066, { path: 'food_and_drink>restaurant' }), cafe('Midwinter Khaoyai', 14.6171, 101.4068, { path: 'food_and_drink>restaurant' }), cafe('Khaoyai Bakery House', 14.5, 101.39)];
  for (const q of ['Midwinter Khaoyai', 'midwinter khao yai', 'Midwinter', 'Midwinter at Khao Yai']) {
    const r = await search(q, { ...PARK, name: 'Khao Yai National Park' }, web({ file: FARM }).opts);
    assert.deepEqual(names(r).sort(), ['Midwinter Green', 'Midwinter Khaoyai'], q);
  }
  for (const q of ['mid winter green', 'green midwinter']) assert.deepEqual(names(await search(q, PARK, web({ file: FARM }).opts)), ['Midwinter Green'], q);
  // the name as typed comes first
  assert.equal((await search('Midwinter Khaoyai', { ...PARK, name: 'Khao Yai' }, web({ file: FARM }).opts)).places[0].name, 'Midwinter Khaoyai');
  // the words in an address count, but come last, and what is called so in the first place comes before a part of it
  const l = names(await search('Midwinter Khaoyai', { ...PARK, name: 'Khao Yai' }, web({ file: [cafe('Taproom', 14.6171, 101.4068, { address: 'Midwinter Khaoyai, Pak Chong' }), cafe('Swimming Pool@Midwinter Khaoyai', 14.6191, 101.4068), ...FARM] }).opts));
  assert.deepEqual(l, ['Midwinter Khaoyai', 'Swimming Pool@Midwinter Khaoyai', 'Midwinter Green', 'Taproom']);
  assert.deepEqual(names(await search('Midwinter', PARK, web({ file: [cafe('Swimming Pool@Midwinter', 14.6191, 101.4068), ...FARM] }).opts)).at(-1), 'Swimming Pool@Midwinter');
  // the name of the city itself is a name too
  assert.ok(names(await search('khaoyai', { ...PARK, name: 'Khao Yai' }, web({ file: FARM }).opts)).includes('Khaoyai Bakery House'));
});

test('a search for a city also finds national parks, and more results are asked', async () => {
  const w = web();
  await searchPhoton('khao yai', null, { ...w.opts, towns: true });
  assert.match(w.asked[0], /osm_tag=boundary:national_park/);
  await searchPhoton('x', PARK, w.opts);
  assert.match(w.asked[1], /limit=20/);
});
