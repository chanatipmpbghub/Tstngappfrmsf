import test from 'node:test';
import assert from 'node:assert/strict';
import { notable, without } from '../../js/services/notable.js';

const at = (name, lat, lon, path, more) => ({ name, local: null, lat, lon, path, sure: 0.9, known: 0, address: null, ...more });
const EAT = 'food_and_drink>restaurant', from = l => Object.fromEntries(l.map(p => [p.name, p.from]));

test('a well-known place shows from farther away than its neighbours', () => {
  const crowd = Array.from({ length: 12 }, (_, i) => at('Noodles ' + i, 14.617 + i * 0.0002, 101.4068, EAT));
  const z = from(notable([...crowd, at('Midwinter Khaoyai', 14.6171, 101.4068, EAT, { known: 4, sure: 0.92 })]));
  assert.ok(z['Midwinter Khaoyai'] <= 11, 'from ' + z['Midwinter Khaoyai']);
  assert.ok(crowd.every(p => z[p.name] > z['Midwinter Khaoyai']));
  assert.ok(crowd.every(p => z[p.name] <= 18), 'and from close by every place is there');
});

test('sights before food, and shops of a chain or services only from close by', () => {
  const z = from(notable([at('Wat', 14.6, 101.4, 'cultural_and_historic>religious_organization>place_of_worship>buddhist_place_of_worship'), at('Noodles', 14.6001, 101.4, EAT), at('7-Eleven', 14.7, 101.5, 'shopping>convenience_store', { known: 4 }), at('Tyres', 14.8, 101.6, 'travel_and_transportation>vehicle_service>tire_shop', { known: 4 })]));
  assert.ok(z.Wat < z.Noodles);
  assert.ok(z['7-Eleven'] >= 15);
  assert.equal(z.Tyres, undefined, 'a tyre shop is not for a trip');
});

test('a museum comes before a small gallery', () => {
  const z = from(notable([at('Gallery', 14.6, 101.4, 'arts_and_entertainment>art_gallery', { known: 2 }), at('Museum', 14.6001, 101.4, 'arts_and_entertainment>museum>history_museum', { known: 1 })]));
  assert.ok(z.Museum < z.Gallery, JSON.stringify(z));
});

test('at each zoom the places have room', () => {
  const many = Array.from({ length: 3000 }, (_, i) => at('P' + i, 14.4 + (i % 60) * 0.003, 101.3 + Math.floor(i / 60) * 0.003, EAT, { sure: 0.5 + (i * 7 % 50) / 100 }));
  const list = notable(many), px = (p, z) => { const s = 512 * 2 ** z; return [(p.lon + 180) / 360 * s, (0.5 - Math.asinh(Math.tan(p.lat * Math.PI / 180)) / 2 / Math.PI) * s]; };
  for (const z of [11, 13]) {
    const l = list.filter(p => p.from <= z).map(p => px(p, z));
    assert.ok(l.length > 5, l.length + ' at ' + z);
    for (const [i, a] of l.entries()) for (const b of l.slice(i + 1)) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 20, 'room at ' + z);
  }
});

test('a place that is on the map already is not drawn twice', () => {
  const list = [at('Wat Tha Maprang', 14.6, 101.4, ''), at('Noodles', 14.6, 101.4, EAT), at('วัดท่ามะปราง', 14.6003, 101.4002, '')];
  assert.deepEqual(without(list, [{ name: 'Wat Tha Maprang', local: 'วัดท่ามะปราง', lat: 14.6002, lon: 101.4001 }]).map(p => p.name), ['Noodles']);
  assert.equal(without(list, []).length, 3);
});
