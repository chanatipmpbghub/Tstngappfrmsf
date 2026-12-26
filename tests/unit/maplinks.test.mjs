import test from 'node:test';
import assert from 'node:assert/strict';
import { applePlace, appleRoute, googlePlace, googleRoute } from '../../js/services/maplinks.js';

const senso = { name: 'Senso-ji', address: 'Asakusa, Taito, Japan', lat: 35.7148, lon: 139.7967 }, ueno = { name: 'Ueno Park', address: null, lat: 35.7156, lon: 139.773 };
const G = 'https://www.google.com/maps/dir/?api=1&origin=35.7148%2C139.7967&destination=35.7156%2C139.773', A = 'https://maps.apple.com/?saddr=35.7148%2C139.7967&daddr=35.7156%2C139.773';

test('a journey opens in Google Maps with the same way of travelling', () => {
  const by = m => googleRoute(senso, ueno, m);
  assert.deepEqual(['train', 'bus', 'car', 'moto', 'bike', 'walk', 'plane'].map(by), ['&travelmode=transit', '&travelmode=transit', '&travelmode=driving', '&travelmode=driving', '&travelmode=bicycling', '&travelmode=walking', ''].map(x => G + x));
});

test('a journey opens in Apple Maps, which has no bicycle or motorbike in its links', () => {
  const by = m => appleRoute(senso, ueno, m);
  assert.deepEqual(['train', 'bus', 'car', 'moto', 'bike', 'walk', 'plane'].map(by), ['&dirflg=r', '&dirflg=r', '&dirflg=d', '', '', '&dirflg=w', ''].map(x => A + x));
});

test('an end without a position uses its name, and home is left out so that the map app starts where you are', () => {
  assert.equal(googleRoute({ name: 'Home', lat: null, lon: null, home: true }, { name: 'ร้าน A & B', lat: null, lon: null }, 'car'), 'https://www.google.com/maps/dir/?api=1&destination=%E0%B8%A3%E0%B9%89%E0%B8%B2%E0%B8%99%20A%20%26%20B&travelmode=driving');
  assert.equal(appleRoute({ name: 'Home', lat: null, lon: null, home: true }, ueno, 'plane'), 'https://maps.apple.com/?daddr=35.7156%2C139.773');
});

test('a place opens by its name, near its address or position', () => {
  assert.equal(googlePlace(senso), 'https://www.google.com/maps/search/?api=1&query=Senso-ji%2C%20Asakusa%2C%20Taito%2C%20Japan');
  assert.equal(googlePlace(ueno), 'https://www.google.com/maps/search/?api=1&query=35.7156%2C139.773');
  assert.equal(applePlace(senso), 'https://maps.apple.com/?q=Senso-ji&ll=35.7148%2C139.7967');
  assert.equal(applePlace({ name: 'Nara', address: null, lat: null, lon: null }), 'https://maps.apple.com/?q=Nara');
});
