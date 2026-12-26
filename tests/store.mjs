// node tests/store.mjs   Tests saving in Chromium, where IndexedDB is real.
import { createRequire } from 'node:module';
import path from 'node:path';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const web = await serve(path.join(import.meta.dirname, '..')), browser = await chromium.launch(), page = await browser.newPage();
page.on('console', m => console.log(m.text()));
await page.goto(web.url + 'README.md');

const failed = await page.evaluate(async () => {
  const { openStore } = await import('/js/store/db.js');
  const { japan } = await import('/tests/fixtures/japan.mjs');
  let bad = 0, n = 0;
  const ok = (name, is, detail = '') => { console.log((is ? 'ok   ' : 'FAIL ') + name, is ? '' : JSON.stringify(detail)); if (!is) bad++; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const fresh = () => openStore('friendly-planner-test-' + n++);
  const trip = (id = 'trip', more = {}) => ({ ...japan(), id, ...more });
  const at = i => new Date(Date.UTC(2027, 0, 1, 0, i)).toISOString();

  let s = await fresh();
  ok('a new store is empty', same(await s.trips(), []));
  await s.save(trip());
  await s.save(trip('b', { changed: '2027-01-01T00:00:00.000Z' }));
  ok('trips come back, the last changed first', same((await s.trips()).map(t => t.id), ['b', 'trip']));
  ok('a trip comes back the same', same(await s.trip('trip'), trip()));
  ok('an unknown trip is null', await s.trip('x') === null);

  await s.save(trip('trip', { name: 'New' }), { trip: trip(), why: 'Start of day', at: at(0) });
  const v = await s.versions('trip');
  ok('an earlier version keeps the old trip, the reason and the time', v.length === 1 && v[0].trip.name === 'Japan Spring' && v[0].why === 'Start of day' && v[0].at === at(0), v);

  let threw = false;
  try { await s.save(trip('trip', { name: 'Newer' }), { trip: { ...trip(), bad: () => {} }, why: 'x', at: at(1) }); } catch { threw = true; }
  ok('if the earlier version cannot be written, the trip is not changed either', threw && (await s.trip('trip')).name === 'New' && (await s.versions('trip')).length === 1);

  for (let i = 1; i <= 21; i++) await s.save(trip('trip', { name: 'n' + i }), { trip: trip('trip', { name: 'v' + i }), why: 'x', at: at(i) });
  await s.save(trip('b'), { trip: trip('b'), why: 'x', at: at(0) });
  const kept = await s.versions('trip');
  ok('only the newest 20 are kept, newest first', kept.length === 20 && kept[0].trip.name === 'v21' && kept[19].trip.name === 'v2', kept.map(x => x.trip.name));
  ok('another trip keeps its own', (await s.versions('b')).length === 1);
  ok('all versions together', (await s.versions()).length === 21);

  await s.save(trip('b'), { trip: trip('b', { name: 'same moment' }), why: 'y', at: at(0) });
  ok('two versions at the same moment are both kept', (await s.versions('b')).length === 2);

  await s.remove(trip('b'), at(5));
  ok('a deleted trip stays in earlier versions', await s.trip('b') === null && (await s.versions('b'))[0].why === 'Before deleting');

  await s.setSetting('home', 'THB');
  ok('settings', await s.setting('home') === 'THB' && await s.setting('nothing') === undefined);
  await s.cacheSet('u', { at: 1, data: [1] });
  ok('saved answers', same(await s.cacheGet('u'), { at: 1, data: [1] }));
  await s.cacheSetAll([['v', { at: 3, data: 1 }], ['w', { at: 3, data: 2 }]]);
  ok('several answers together', same(await s.cacheAll(['w', 'nothing', 'v']), [{ at: 3, data: 2 }, undefined, { at: 3, data: 1 }]));
  await s.cacheTrim(2);
  ok('newer answers stay', (await s.cacheGet('v')).data === 1);
  await s.cacheTrim(4);
  ok('old saved answers are cleared', await s.cacheGet('u') === undefined);

  const again = await openStore('friendly-planner-test-0');
  ok('everything is there after opening again', (await again.trip('trip')).name === 'n21');
  const z = await s.sizes();
  ok('the size of what is kept', z.trips > 1000 && z.versions > z.trips && z.answers < 100, z);
  const u = await s.usage();
  ok('usage is known or null', u === null || u.quota > 0);
  return bad;
}).catch(e => { console.log('FAIL', e.message); return 1; });
await browser.close();
web.close();
process.exit(failed ? 1 : 0);
