// The one-page service test. Removed before release 1 is finished.
import { ask } from './js/services/net.js';
import { searchPhoton, searchWikipedia, nearbyWikipedia, nearbyOverpass } from './js/services/places.js';

const TOKYO = { lat: 35.7148, lon: 139.7967 }, CHIANG_MAI = { lat: 18.788, lon: 98.985 };
const route = { locations: [{ lat: 35.7148, lon: 139.7967 }, { lat: 35.7156, lon: 139.773 }], costing: 'pedestrian' };
const names = async p => { const l = await p; return { n: l.length, text: l.slice(0, 10).map(x => x.name).join(', ') }; };

const TESTS = [
  ['Search (Photon), Ueno Park', () => names(searchPhoton('Ueno Park', TOKYO))],
  ['Search (Photon), Wat Phra Singh', () => names(searchPhoton('Wat Phra Singh', CHIANG_MAI))],
  ['Attractions (Overpass), Tokyo', () => names(nearbyOverpass(TOKYO))],
  ['Attractions (Overpass), Chiang Mai', () => names(nearbyOverpass(CHIANG_MAI))],
  ['Attractions (Wikipedia), Tokyo', () => names(nearbyWikipedia(TOKYO))],
  ['Attractions (Wikipedia), Chiang Mai', () => names(nearbyWikipedia(CHIANG_MAI))],
  ['Search (Wikipedia), Ueno Zoo', () => names(searchWikipedia('Ueno Zoo', TOKYO))],
  ['Walking route (Valhalla)', async () => { const d = await ask('valhalla', 'https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(route))); return { n: 1, text: Math.round(d.trip.summary.time / 60) + ' min' }; }],
  ['Time zone (Open-Meteo)', async () => { const d = await ask('open-meteo', 'https://api.open-meteo.com/v1/forecast?latitude=35.7&longitude=139.8&timezone=auto'); return { n: 1, text: d.timezone }; }],
  ['Exchange rate (Frankfurter)', async () => { const d = await ask('frankfurter', 'https://api.frankfurter.dev/v1/latest?base=JPY&symbols=THB'); return { n: 1, text: '1 JPY = ' + d.rates.THB + ' THB' }; }],
  ['Map (OpenFreeMap)', async () => { const d = await ask('openfreemap', 'https://tiles.openfreemap.org/styles/positron'); return { n: d.layers.length, text: 'style loaded' }; }]
];

const $ = id => document.getElementById(id);
let lines = [];

async function run([name, test]) {
  const li = document.createElement('li'), result = document.createElement('small');
  li.append(name, result);
  result.textContent = 'Testing…';
  $('list').append(li);
  const start = performance.now();
  try {
    const { n, text } = await test();
    result.textContent = `${n ? 'Works' : 'Failed: empty answer'}, ${n} found, ${((performance.now() - start) / 1000).toFixed(1)} s: ${text}`;
    if (!n) result.className = 'failed';
  } catch (e) {
    result.className = 'failed';
    result.textContent = `Failed: ${e.kind ?? e.name} (${e.message}), ${((performance.now() - start) / 1000).toFixed(1)} s`;
  }
  return `${name}: ${result.textContent}`;
}

$('go').addEventListener('click', async () => {
  $('go').disabled = true;
  $('copy').hidden = true;
  $('list').replaceChildren();
  lines = await Promise.all(TESTS.map(run));
  $('go').disabled = false;
  $('copy').hidden = false;
  $('said').textContent = 'Finished. Tap Copy results and paste them to Claude.';
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText([navigator.userAgent, ...lines].join('\n'));
    $('said').textContent = 'Copied.';
  } catch {
    $('said').textContent = 'Copying did not work. A screenshot is fine too.';
  }
});
