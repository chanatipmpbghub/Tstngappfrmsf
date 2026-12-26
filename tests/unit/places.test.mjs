import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isPlaceToVisit, categoryOf, searchPhoton, searchWikipedia, wikipediaIn, overpassIn, search, placesIn, samePlace } from '../../js/services/places.js';
import { archive, LISTING } from '../fixtures/overture.mjs';
import { boxAround } from '../../js/services/archive.js';

const file = n => fs.readFileSync(new URL('../fixtures/' + n, import.meta.url), 'utf8');
/** Answers every request with one recorded file and remembers the addresses asked. */
function recorded(name) {
  const urls = [];
  let t = 0;
  return { urls, today: '2026-12-26', now: () => t, sleep: async ms => { t += ms; }, fetchFn: async u => { urls.push(new URL(u)); return new Response(file(name)); } };
}
const asakusa = { lat: 35.7148, lon: 139.7967 };

test('places to visit are kept', () => {
  for (const d of ['Buddhist temple in Tokyo, Japan', 'Tokyo market street', 'Amusement park in Tokyo, Japan', 'Night market in Chiang Mai, Thailand', 'Shinto shrine in Asakusa district, Tokyo, Japan', 'Zoo in Taitō, Tokyo, Japan'])
    assert.equal(isPlaceToVisit(d), true, d);
});

test('events, stations, districts and things that are gone are dropped', () => {
  for (const d of ['Firebombing raid on Tokyo in the Pacific War', 'Earthquake in Japan', 'Metro station in Tokyo, Japan', 'Defunct sumo stable', 'District of Tokyo, Japan', 'Tambon in Thailand', 'Celebration in Thailand', "1890–1923 Japan's first skyscraper", 'Red-light district of Edo-period Japan', '', undefined])
    assert.equal(isPlaceToVisit(d), false, String(d));
});

test('each place gets a sensible category', () => {
  assert.equal(categoryOf({ tourism: 'museum' }, ''), 'Indoors');
  assert.equal(categoryOf({ leisure: 'park' }, ''), 'Nature');
  assert.equal(categoryOf({ amenity: 'marketplace' }, ''), 'Food');
  assert.equal(categoryOf({}, 'Night market in Chiang Mai, Thailand'), 'Food');
  assert.equal(categoryOf({}, 'Amusement park in Tokyo, Japan'), 'Other');
  assert.equal(categoryOf({}, 'Buddhist temple in Tokyo, Japan'), 'Other');
});

test('Photon answers become places with an address', async () => {
  const o = recorded('photon-ueno.json');
  const p = await searchPhoton('Ueno & zoo', asakusa, o);
  assert.deepEqual(p.map(x => x.name), ['Ueno Park', 'Ueno Zoo', 'Ueno Station']);
  assert.deepEqual([p[1].lat, p[1].lon, p[1].category, p[1].address, p[1].source, p[1].checked], [35.7164, 139.7713, 'Nature', '9-83 Ueno Koen, Taito, Japan', 'photon', '2026-12-26']);
  assert.notEqual(p[0].id, p[1].id);
  assert.equal(o.urls[0].searchParams.get('q'), 'Ueno & zoo');
  assert.equal(o.urls[0].searchParams.get('lat'), '35.7148');
});

test('Wikipedia search keeps only results with a position, in the order given', async () => {
  const o = recorded('wiki-search-ueno-zoo.json');
  const p = await searchWikipedia('ueno zoo', asakusa, o);
  assert.ok(p.some(x => x.name === 'Ueno Zoo'));
  assert.equal(p[0].name, 'Ueno Zoo');
  assert.ok(p.every(x => Number.isFinite(x.lat)));
  assert.equal(o.urls[0].searchParams.get('origin'), '*');
});

test('Wikipedia nearby drops what is not a place to visit and puts longer articles first', async () => {
  const p = await wikipediaIn(boxAround(asakusa, 5), 'sights', recorded('wiki-asakusa.json'));
  assert.deepEqual(p.slice(0, 3).map(x => x.name), ['Sensō-ji', 'Hanayashiki', 'Asakusa Shrine']);
  for (const bad of ['Asakusa', 'Asakusa Station', 'Azumazeki stable', 'Yoshiwara', 'Ryōunkaku', 'Bombing of Tokyo (10 March 1945)'])
    assert.ok(!p.some(x => x.name === bad), bad);
});

test('Overpass nearby keeps English and local names and skips places without one', async () => {
  const p = await overpassIn(boxAround({ lat: 18.788, lon: 98.985 }, 5), 'sights', recorded('overpass-chiangmai.json'));
  assert.deepEqual(p.map(x => [x.name, x.local, x.category]), [
    ['Wat Phra Singh', 'วัดพระสิงห์', 'Other'],
    ['Chiang Mai City Arts & Cultural Centre', null, 'Indoors'],
    ['Warorot Market', 'กาดหลวง', 'Food']]);
  assert.deepEqual([p[0].lat, p[0].lon], [18.7885, 98.9817]);
});

test('an answer without the expected parts is reported as bad', async () => {
  const o = { ...recorded('photon-ueno.json'), fetchFn: async () => new Response('{"error":"x"}') };
  await assert.rejects(searchPhoton('a', null, o), { kind: 'bad' });
  await assert.rejects(overpassIn(boxAround(asakusa, 5), 'sights', o), { kind: 'bad' });
});

test('Wikipedia with nothing nearby gives an empty list', async () => {
  const o = { ...recorded('photon-ueno.json'), fetchFn: async () => new Response('{"batchcomplete":true}') };
  assert.deepEqual(await wikipediaIn(boxAround(asakusa, 5), 'sights', o), []);
});

// ---- Which service answers ----

/** Answers by service. null means it is down. */
const services = table => { const o = { asked: [], sleep: async () => {}, now: () => Date.parse('2026-12-26'), online: () => true, today: '2026-12-26', fetchFn: async u => { const k = Object.keys(table).find(x => u.includes(x)); if (!u.includes('overturemaps')) o.asked.push(decodeURIComponent(u)); if (table[k] === null) throw new TypeError('failed'); return new Response(file(table[k])); } }; return o; };

test('search asks Photon first, and Wikipedia when Photon is down or knows nothing', async () => {
  const both = services({ photon: 'photon-ueno.json', wikipedia: 'wiki-search-ueno-zoo.json' });
  assert.deepEqual([(await search('Ueno Zoo', asakusa, both)).from, both.asked.length], ['photon', 1]);
  const r = await search('Ueno Zoo', asakusa, services({ photon: null, wikipedia: 'wiki-search-ueno-zoo.json' }));
  assert.equal(r.from, 'wikipedia');
  assert.ok(r.places.some(p => p.name === 'Ueno Zoo'));
  const empty = services({ photon: 'photon-ueno.json', wikipedia: 'wiki-search-ueno-zoo.json' }), real = empty.fetchFn;
  empty.fetchFn = async u => u.includes('photon') ? new Response('{"features":[]}') : real(u);
  assert.equal((await search('Ueno Zoo', asakusa, empty)).from, 'wikipedia');
});

test('search with both services down says so', () => assert.rejects(search('x', null, services({ photon: null, wikipedia: null })), { kind: 'down' }));

test('a cancelled search stops and asks nobody else', async () => {
  const o = services({ photon: null, wikipedia: 'wiki-search-ueno-zoo.json' }), stop = new AbortController();
  stop.abort();
  await assert.rejects(search('x', null, { ...o, signal: stop.signal }), { name: 'AbortError' });
  assert.equal(o.asked.length, 0);
});

test('a search for a city asks only for towns and islands', async () => {
  const o = services({ photon: 'photon-ueno.json' });
  await search('Kyoto', null, { ...o, towns: true });
  assert.match(o.asked[0], /osm_tag=place:city&osm_tag=place:town&osm_tag=place:village&osm_tag=place:island/);
});

// ---- Nearby, from two sources ----

const p = (name, lat, lon, more) => ({ name, local: null, lat, lon, category: 'Other', address: null, ...more });

test('the same place is recognised by its name, or by being next to it with a longer name', () => {
  assert.ok(samePlace(p('Sensō-ji', 35.7147, 139.7966), p('Senso-ji', 35.7151, 139.797)));
  assert.ok(samePlace(p('Wat Phra Singh', 18.7885, 98.9817), p('Wat Phra Singh Woramahaviharn', 18.7887, 98.9815)));
  assert.ok(!samePlace(p('Ueno Park', 35.7156, 139.773), p('Ueno Zoo', 35.7157, 139.7731)));
  assert.ok(!samePlace(p('Park', 35.7156, 139.773), p('Ueno Park', 35.73, 139.773)), 'a name inside another counts only next door');
  assert.ok(samePlace(p('x', 1, 1, { local: '浅草寺' }), p('Senso-ji', 1, 1, { local: '浅草寺' })));
});

test('an area joins one place from two sources into one, with both names', async () => {
  const wiki = { batchcomplete: true, query: { pages: [{ pageid: 1, title: 'Wat Phra Singh', length: 900, description: 'Buddhist temple in Chiang Mai, Thailand', coordinates: [{ lat: 18.78861, lon: 98.98194 }] }, { pageid: 2, title: 'Chiang Mai Zoo', length: 5000, description: 'Zoo in Chiang Mai, Thailand', coordinates: [{ lat: 18.81, lon: 98.95 }] }] } };
  const none = archive([{ name: 'Elsewhere', lat: 1, lon: 1 }]);
  const o = services({ overpass: 'overpass-chiangmai.json' }), real = o.fetchFn, parts = [];
  o.fetchFn = async (u, { headers } = {}) => u.includes('wikipedia') ? new Response(JSON.stringify(wiki)) : u.includes('?list-type') ? new Response(LISTING) : u.includes('overturemaps') ? new Response(none(headers.Range), { status: 206 }) : real(u);
  const r = await placesIn(boxAround({ lat: 18.788, lon: 98.985 }, 5), 'sights', { ...o, onPart: x => parts.push(x.places.length) });
  assert.equal(r.partial, false);
  assert.deepEqual(r.places.map(x => [x.name, x.local]), [['Chiang Mai Zoo', null], ['Wat Phra Singh', 'วัดพระสิงห์'], ['Chiang Mai City Arts & Cultural Centre', null], ['Warorot Market', 'กาดหลวง']]);
  assert.equal(r.places[1].address, 'Buddhist temple in Chiang Mai, Thailand');
  assert.ok(parts.length > 0, 'the first answer is shown before the others arrive');
});

test('an area with one source down gives the other and says so; with both down it fails', async () => {
  const one = await placesIn(boxAround(asakusa, 5), 'sights', services({ overpass: null, wikipedia: 'wiki-asakusa.json' }));
  assert.deepEqual([one.partial, one.places[0].name], [true, 'Sensō-ji']);
  await assert.rejects(placesIn(boxAround(asakusa, 5), 'sights', services({ overpass: null, wikipedia: null })), { name: 'ServiceError' });
});
