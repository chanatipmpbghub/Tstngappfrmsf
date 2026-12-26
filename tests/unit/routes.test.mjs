import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, route, zoneOf } from '../../js/services/routes.js';

const answer = body => { const o = { urls: [], sleep: async () => {}, online: () => true, fetchFn: async u => { o.urls.push(new URL(u)); return new Response(JSON.stringify(body)); } }; return o; };
const a = { lat: 35.71481, lon: 139.79672 }, b = { lat: 35.7156, lon: 139.773 };

test('a walk of 1859.9 seconds is 31 minutes and 2.5 km', async () => {
  const o = answer({ trip: { summary: { time: 1859.9, length: 2.536 } } });
  assert.deepEqual(await route('walk', a, b, o), { mins: 31, km: 2.5 });
  const asked = JSON.parse(o.urls[0].searchParams.get('json'));
  assert.deepEqual([asked.costing, asked.locations[0], asked.units], ['pedestrian', { lat: 35.7148, lon: 139.7967 }, 'kilometers']);
});

test('each way of travelling asks for its own route, and a motorbike uses the car route', async () => {
  for (const [mode, costing] of [['bike', 'bicycle'], ['car', 'auto'], ['moto', 'auto']]) {
    const o = answer({ trip: { summary: { time: 60, length: 1 } } });
    await route(mode, a, b, o);
    assert.equal(JSON.parse(o.urls[0].searchParams.get('json')).costing, costing);
  }
});

test('an answer without a trip is bad', () => assert.rejects(route('walk', a, b, answer({ error: 'No path' })), { kind: 'bad' }));

test('the exchange rate with its date', async () => {
  const o = answer({ base: 'JPY', date: '2026-12-24', rates: { THB: 0.20938 } });
  assert.deepEqual(await rateOf('JPY', 'THB', o), { rate: 0.20938, date: '2026-12-24' });
  assert.equal(o.urls[0].href, 'https://api.frankfurter.dev/v1/latest?base=JPY&symbols=THB');
  assert.deepEqual(await rateOf('THB', 'THB', o), { rate: 1, date: null });
  assert.equal(o.urls.length, 1);
  await assert.rejects(rateOf('LAK', 'THB', answer({ message: 'not found' })), { kind: 'bad' });
});

test('the time zone of a place', async () => {
  const o = answer({ timezone: 'Asia/Tokyo' });
  assert.equal(await zoneOf(35.68123, 139.7671, o), 'Asia/Tokyo');
  assert.equal(o.urls[0].searchParams.get('latitude'), '35.68');
  await assert.rejects(zoneOf(1, 2, answer({ timezone: 'Not/AZone' })), { kind: 'bad' });
});
