import test from 'node:test';
import assert from 'node:assert/strict';
import { boxAround, tileId, tileOf, tilesOf } from '../../js/services/archive.js';
import { overture } from '../../js/services/overture.js';
import { KINDS, kindOf, pictureOf } from '../../js/services/kinds.js';
import { archive, LISTING, real } from '../fixtures/overture.mjs';

let n = 0;
/** The open file on a pretend web. `file` answers a Range header. */
function web(file, { listing = LISTING } = {}) {
  const w = { asked: [], ranges: [], saved: new Map(), listing };
  w.opts = {
    now: () => 1e12, sleep: async () => {}, online: () => true, lane: 'test' + n++,
    cache: { get: async k => w.saved.get(k), set: async (k, v) => { w.saved.set(k, structuredClone(v)); } },
    fetchFn: async (url, { headers } = {}) => {
      w.asked.push(url);
      if (!headers?.Range) return new Response(w.listing);
      w.ranges.push(headers.Range);
      const part = file(headers.Range, url);
      return part ? new Response(part, { status: 206 }) : new Response('', { status: 404 });
    }
  };
  return w;
}
const MUSI = { lat: 14.543, lon: 101.386 };
const cafe = (name, lat, lon, more) => ({ name, lat, lon, path: 'food_and_drink>casual_eatery>cafe', ...more });

test('squares of the map are numbered as in the file', () => {
  // from the reference reader of the file format
  assert.equal(tileId(14, 12806, 7522), 306997639);
  assert.equal(tileId(0, 0, 0), 0);
  const t = tileOf(MUSI);
  assert.deepEqual([t.x, t.y], [12806, 7522]);
});

test('a box at the edge of the world stays inside it', () => {
  for (const p of [{ lat: -17.7, lon: 179.99 }, { lat: 84.9, lon: 0 }, { lat: -17.7, lon: -179.99 }]) assert.ok(tilesOf(boxAround(p, 20), 1000).tiles.every(t => t.x >= 0 && t.x < 2 ** 14 && t.y >= 0 && t.y < 2 ** 14));
});

test('a real square near Khao Yai is read: names, positions, kinds', async () => {
  const w = web(real()), { places } = await overture(boxAround({ lat: 14.552, lon: 101.394 }, 0.3), w.opts);
  assert.ok(places.length > 20 && places.length < 53, places.length + ' places');
  assert.ok(places.every(p => Math.abs(p.lat - 14.543) < 0.03 && Math.abs(p.lon - 101.386) < 0.03), 'all in that square');
  assert.ok(places.every(p => p.name && p.sure >= 0.5));
  assert.ok(places.some(p => /^food_and_drink>/.test(p.path)));
  assert.match(w.asked[1], /tiles\/2026-12-16\.0\/places\.pmtiles$/, 'the newest file');
});

test('neighbouring squares come in one request, and never twice', async () => {
  const w = web(archive([0, 1, 2, 3].flatMap(i => [0, 1, 2].map(j => cafe(`C${i}${j}`, 14.5 + i * 0.02, 101.3 + j * 0.02)))));
  const { places, all } = await overture(boxAround({ lat: 14.53, lon: 101.32 }, 5), w.opts);
  assert.equal(places.length, 12);
  assert.equal(all, true);
  const before = w.ranges.length;
  assert.ok(before <= 4, before + ' requests for 12 squares');
  await overture(boxAround({ lat: 14.53, lon: 101.32 }, 4), w.opts);
  assert.equal(w.ranges.length, before, 'saved on the device');
});

test('in a big city it reads the squares in the middle first and stops at the limit', async () => {
  const crowd = (lat, lon) => Array.from({ length: 300 }, (_, i) => cafe(`Café ${lat} ${i} ` + Math.sin(i * lat).toString(36).slice(2) + Math.cos(i * lon).toString(36).slice(2), lat + i * 1e-5, lon));
  const w = web(archive([crowd(13.746, 100.534), crowd(13.746, 100.574), crowd(13.786, 100.534)].flat()));
  const { places, all } = await overture(boxAround({ lat: 13.746, lon: 100.534 }, 6), { ...w.opts, most: 1 });
  assert.deepEqual([places.length, all], [300, false]);
  assert.match(places[0].name, /^Café 13\.746/);
  const before = w.ranges.length;
  assert.equal((await overture(boxAround({ lat: 13.746, lon: 100.534 }, 6), { ...w.opts, most: 1 })).all, false);
  assert.equal(w.ranges.length, before, 'another look at the same place does not download more');
});

test('many squares are read and saved together, not one by one', async () => {
  const w = web(archive([cafe('One', 14.543, 101.386)])), calls = { all: 0, setAll: 0, get: 0, set: 0 };
  const cache = {
    get: async k => { calls.get++; return w.saved.get(k); }, set: async (k, v) => { calls.set++; w.saved.set(k, v); },
    all: async l => { calls.all++; return l.map(k => w.saved.get(k)); }, setAll: async l => { calls.setAll++; l.forEach(([k, v]) => w.saved.set(k, v)); }
  };
  await overture(boxAround(MUSI, 20), { ...w.opts, cache });
  assert.ok(w.saved.size > 200, w.saved.size + ' squares');
  assert.ok(calls.all + calls.setAll + calls.get + calls.set < 10, JSON.stringify(calls));
});

test('without internet, the squares that are saved are used, empty ones too', async () => {
  const w = web(archive([cafe('Saved', 14.543, 101.386)]));
  await overture(boxAround(MUSI, 4), w.opts);
  const before = w.asked.length, away = { ...w.opts, online: () => false };
  assert.deepEqual([(await overture(boxAround(MUSI, 4), away)).places.length, w.asked.length], [1, before]);
  assert.equal((await overture(boxAround(MUSI, 9), away)).places.length, 1, 'a larger area shows what is there');
  await assert.rejects(overture(boxAround({ lat: 1, lon: 1 }, 4), { ...web(() => null).opts, online: () => false }), { kind: 'offline' });
});

test('uncertain entries are left out, and an English name is preferred with the local one beside it', async () => {
  const w = web(archive([cafe('คาเฟ่ อเมซอน', 14.54, 101.38, { en: 'Café Amazon', address: '1 Thanarat Road' }), cafe('Maybe', 14.54, 101.38, { sure: 0.2 }), { name: 'No kind', lat: 14.54, lon: 101.38 }, { name: 'Tax office', lat: 14.54, lon: 101.38, path: 'services_and_business>professional_service>accountant' }]));
  const { places } = await overture(boxAround(MUSI, 2), w.opts);
  assert.deepEqual(places.map(p => [p.name, p.local, p.address]).sort(), [['Café Amazon', 'คาเฟ่ อเมซอน', '1 Thanarat Road'], ['No kind', null, null]]);
});

test('when a new month replaces the file, the new one is found', async () => {
  const file = archive([cafe('New', 14.543, 101.386)]), w = web((range, url) => url.includes('2027-01') ? file(range) : null);
  w.saved.set('overture:file', { at: 1e12, data: 'tiles/2026-12-16.0/' });
  w.listing = LISTING.replace('2026-11-18.0', '2027-01-20.0');
  const { places } = await overture(boxAround(MUSI, 1), w.opts);
  assert.deepEqual(places.map(p => p.name), ['New']);
});

test('a whole file instead of a piece is refused, and so is something else', async () => {
  const w = web(() => null);
  w.opts.fetchFn = async (u, { headers } = {}) => new Response(headers?.Range ? 'x'.repeat(50) : LISTING, { status: 200 });
  await assert.rejects(overture(boxAround(MUSI, 1), w.opts), { kind: 'bad' });
  await assert.rejects(overture(boxAround(MUSI, 1), web(() => Buffer.from('nonsense'.repeat(40))).opts), { kind: 'bad' });
});

// ---- Kinds of place ----

test('words for a kind of place are understood, in English and Thai', () => {
  for (const q of ['cafe', 'Cafes', 'café', 'coffee', 'Coffee shop', 'คาเฟ่', 'กาแฟ', 'ร้านกาแฟ', 'cafe near me']) assert.equal(kindOf(q), 'cafes', q);
  for (const [q, k] of [['restaurants', 'food'], ['ร้านอาหาร', 'food'], ['temple', 'temples'], ['วัด', 'temples'], ['น้ำตก', 'waterfalls'], ['Waterfalls', 'waterfalls'], ['hotel', 'hotels'], ['ที่เที่ยว', 'sights'], ['night market', 'markets'], ['จุดชมวิว', 'viewpoints'], ['mall', 'shopping'], ['beaches', 'beaches'], ['museum', 'museums']]) assert.equal(kindOf(q), k, q);
  for (const q of ['Cafe Amazon', 'Ueno Zoo', 'c', 'Temple Bar Dublin', 'Khao Yai', '']) assert.equal(kindOf(q), null, q);
});

test('each kind takes what belongs to it', () => {
  const fits = (kind, path, sure = 0.95) => KINDS[kind].test({ path, sure });
  assert.ok(fits('cafes', 'food_and_drink>casual_eatery>cafe'));
  assert.ok(fits('cafes', 'food_and_drink>non_alcoholic_beverage_venue>coffee_shop'));
  assert.ok(!fits('cafes', 'food_and_drink>restaurant>meat_restaurant>steakhouse'));
  assert.ok(!fits('cafes', 'food_and_drink>casual_eatery>cafe>internet_cafe'));
  assert.ok(!fits('cafes', 'food_and_drink>restaurant>cafeteria'));
  assert.ok(fits('cafes', 'food_and_drink>casual_eatery>cafe>animal_cafe'));
  assert.deepEqual(['coffee shop', 'alcoholic beverage venue winery', 'bar wine bar', 'place of worship buddhist place of worship'].map(pictureOf), ['cafe', 'alcohol_shop', 'bar', 'place_of_worship']);
  assert.ok(fits('food', 'food_and_drink>restaurant>asian_restaurant>southeast_asian_restaurant>thai_restaurant'));
  assert.ok(!fits('food', 'food_and_drink>alcoholic_beverage_venue>bar'));
  assert.ok(fits('sights', 'arts_and_entertainment>animal_attraction>zoo>petting_zoo'));
  assert.ok(!fits('sights', 'cultural_and_historic>historic_site'), 'mostly holiday villas in this source');
  assert.ok(!fits('sights', 'sports_and_recreation>park>national_park'), 'many double entries in this source');
  assert.ok(!fits('sights', 'arts_and_entertainment>museum', 0.6), 'a sight has to be certain');
  assert.ok(fits('temples', 'cultural_and_historic>place_of_worship>buddhist_place_of_worship'));
  assert.ok(fits('nature', 'geographic_entities>water_feature>waterfall'));
});

test('how well known a place is comes along: its own page, phone and social pages', async () => {
  const w = web(archive([cafe('Alone', 14.543, 101.386), { ...cafe('Known', 14.5431, 101.386), websites: '["https://a.example/"]', phones: '["+66"]', socials: '["https://b.example/"]' }])), all = [];
  const { places } = await overture(boxAround(MUSI, 1), { ...w.opts, onAll: l => all.push(l.length) });
  assert.deepEqual(places.map(p => [p.name, p.known]).sort(), [['Alone', 0], ['Known', 3]]);
  assert.equal(all.at(-1), 2, 'every place is told, for the map');
});
