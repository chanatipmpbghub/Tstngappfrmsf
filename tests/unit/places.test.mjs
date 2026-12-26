import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isPlaceToVisit, categoryOf, searchPhoton, searchWikipedia, nearbyWikipedia, nearbyOverpass } from '../../js/services/places.js';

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
  const p = await nearbyWikipedia(asakusa, recorded('wiki-asakusa.json'));
  assert.deepEqual(p.slice(0, 3).map(x => x.name), ['Sensō-ji', 'Hanayashiki', 'Asakusa Shrine']);
  for (const bad of ['Asakusa', 'Asakusa Station', 'Azumazeki stable', 'Yoshiwara', 'Ryōunkaku', 'Bombing of Tokyo (10 March 1945)'])
    assert.ok(!p.some(x => x.name === bad), bad);
});

test('Overpass nearby keeps English and local names and skips places without one', async () => {
  const p = await nearbyOverpass({ lat: 18.788, lon: 98.985 }, recorded('overpass-chiangmai.json'));
  assert.deepEqual(p.map(x => [x.name, x.local, x.category]), [
    ['Wat Phra Singh', 'วัดพระสิงห์', 'Other'],
    ['Chiang Mai City Arts & Cultural Centre', null, 'Indoors'],
    ['Warorot Market', 'กาดหลวง', 'Food']]);
  assert.deepEqual([p[0].lat, p[0].lon], [18.7885, 98.9817]);
});

test('an answer without the expected parts is reported as bad', async () => {
  const o = { ...recorded('photon-ueno.json'), fetchFn: async () => new Response('{"error":"x"}') };
  await assert.rejects(searchPhoton('a', null, o), { kind: 'bad' });
  await assert.rejects(nearbyOverpass(asakusa, o), { kind: 'bad' });
});

test('Wikipedia with nothing nearby gives an empty list', async () => {
  const o = { ...recorded('photon-ueno.json'), fetchFn: async () => new Response('{"batchcomplete":true}') };
  assert.deepEqual(await nearbyWikipedia(asakusa, o), []);
});
