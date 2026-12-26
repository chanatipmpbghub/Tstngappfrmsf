// node tests/whole-trip.mjs   "Done when" of release 1: a seven-day trip with three cities is planned on an iPhone by tapping only,
// sent to an iPad as a file, opened there with the internet off, and shows the same plan.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { serve } from './serve.mjs';
import { fakeWeb } from './fake-web.mjs';
import { person } from './person.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const root = path.join(import.meta.dirname, '..'), shots = path.join(root, 'shots');
fs.mkdirSync(shots, { recursive: true });
const web = await serve(root), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] });

async function device(name, more) {
  const context = await browser.newContext({ ...devices[name], timezoneId: 'Asia/Bangkok', locale: 'en-GB', deviceScaleFactor: 1, ...more }), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-26T09:00:00Z'));
  return { ...person(page, { url: web.url }, shots), context, errors };
}

/** What the search service answers for each name. */
const WORLD = {
  Tokyo: ['place', 'city', 35.6812, 139.7671], Hakone: ['place', 'town', 35.2324, 139.1069], Kyoto: ['place', 'city', 35.0116, 135.7681],
  'Hotel in Asakusa': ['tourism', 'hotel', 35.711, 139.7935], 'Hakone Ryokan': ['tourism', 'hotel', 35.2333, 139.103], 'Guesthouse near Gion': ['tourism', 'guest_house', 35.0037, 135.7788],
  'Senso-ji': ['amenity', 'place_of_worship', 35.7148, 139.7967], 'Ueno Park': ['leisure', 'park', 35.7156, 139.773], 'Yanaka Ginza': ['tourism', 'attraction', 35.7276, 139.7653], 'Shibuya Sky': ['tourism', 'viewpoint', 35.6585, 139.7022],
  'Kappabashi Street': ['tourism', 'attraction', 35.714, 139.7885], 'Hakone Open-Air Museum': ['tourism', 'museum', 35.2446, 139.0503], 'Fushimi Inari': ['amenity', 'place_of_worship', 34.9671, 135.7727], 'Nishiki Market': ['amenity', 'marketplace', 35.005, 135.7649], 'Nezu Shrine': ['amenity', 'place_of_worship', 35.7202, 139.7607]
};
const photon = url => { const q = new URL(url).searchParams.get('q'), [osm_key, osm_value, lat, lon] = WORLD[q]; return JSON.stringify({ features: [{ type: 'Feature', properties: { name: q, osm_key, osm_value, type: osm_key === 'place' ? 'city' : 'house', country: 'Japan' }, geometry: { type: 'Point', coordinates: [lon, lat] } }] }); };

let phone, ipad;
try {
  // ---- On the iPhone ----
  phone = await device('iPhone 13', { serviceWorkers: 'block' });
  await fakeWeb(phone.context, [[/photon/, photon]]);
  const p = phone, search = async (label, name) => { await p.fill(label, name); await p.tap(new RegExp('^' + name)); };
  await p.open('#/');
  await p.tap('Continue here anyway');
  await p.tap('New trip');
  await p.fill('Trip name', 'Japan Spring');
  await p.fill('First day (you can leave this open)', '2027-04-02');
  await p.choose('Your currency', 'THB');
  await p.tap('Save');
  for (const city of ['Tokyo', 'Hakone', 'Kyoto']) { await p.tap('Add city'); await search('City, town or island', city); await p.see(`${city} added for 1 night.`, { exact: false }); }
  await p.tap('One night more in Tokyo');
  await p.tap('One night more in Tokyo');
  await p.tap('One night more in Kyoto');
  await p.see('Starts Fri 2 Apr, ends Thu 8 Apr.', { exact: false });

  await p.tap('Getting there: add a flight or train');
  await p.tap(/^Airplane/);
  await p.tap('Ticket details');
  await p.fill('Company', 'Thai Airways');
  await p.fill('Train or flight number', 'TG 682');
  await p.fill('Leaves on', '2027-04-01');
  await p.fill('Leaves at', '23:55');
  await p.fill('Arrives on', '2027-04-02');
  await p.fill('Arrives at', '08:05');
  await p.tap('Booked');
  await p.fill('Price', '12000');
  await p.choose('Currency', 'THB');
  await p.tap('Save');
  await p.see('Ticket saved.');
  await p.tap('Close');

  for (const [city, hotel, price, state] of [['Tokyo', 'Hotel in Asakusa', '30000', 'Booked'], ['Hakone', 'Hakone Ryokan', '18000', 'Not booked'], ['Kyoto', 'Guesthouse near Gion', '16000', 'Booked']]) {
    await p.tap('Where will you stay in ' + city);
    await p.tap('Find it on the map');
    await search('Hotel or address', hotel);
    await p.fill('Price', price);
    await p.choose('Currency', 'JPY');
    await p.see(/^About ฿/);
    await p.tap(state);
    await p.tap('Save');
    await p.see(hotel);
  }

  await p.tap('Explore');
  for (const [day, ...names] of [['Day 1, Fri 2 Apr', 'Senso-ji', 'Ueno Park', 'Yanaka Ginza', 'Shibuya Sky'], ['Day 2, Sat 3 Apr', 'Kappabashi Street'], ['Day 4, Mon 5 Apr', 'Hakone Open-Air Museum'], ['Day 5, Tue 6 Apr', 'Fushimi Inari'], ['Day 6, Wed 7 Apr', 'Nishiki Market']]) {
    if (!day.startsWith('Day 1')) { await p.page.locator('input[type=search]').fill(''); await p.tap(/^For Day/); await p.tap(day); }
    for (const name of names) {
      await p.page.locator('input[type=search]').fill(name);
      await p.page.locator('.found', { hasText: name }).getByRole('button', { name: /^Add to Day/ }).click();
      await p.see(`${name} added to ${day.split(',')[0]}.`, { exact: false });
    }
  }
  await p.page.locator('input[type=search]').fill('Nezu Shrine');
  await p.page.locator('.found', { hasText: 'Nezu Shrine' }).getByRole('button', { name: 'Save to Ideas' }).click();
  await p.see('Nezu Shrine saved to Ideas.');

  await p.tap('Plan');
  await p.tap('Days');
  await p.tap(/^Day 1, /);
  await p.tap(/^Stop 4, Shibuya Sky/);
  await p.page.getByLabel('Lock this time').click();
  await p.fill('Locked time', '16:40');
  await p.tap('Save');
  await p.see('Locked at 16:40');
  await p.tap('Booked');
  await p.tap('Price, booking number, notes');
  await p.fill('Price', '2200');
  await p.choose('Currency', 'JPY');
  await p.fill('Booking number', 'SKY-1');
  await p.tap('Save');
  await p.tap('Close');
  await p.tap(/^Train, about/); // the real walking, cycling and driving times join the trip
  await p.until(async () => Object.keys((await p.savedAll())[0].routes).length >= 3, 'the routes are saved');
  await p.tap(/^Walk/);
  await p.tap('Close');

  await p.tap('Overview');
  await p.tap('Set a budget');
  await p.fill('Budget for the whole trip, in THB', '50000');
  await p.tap('Save');
  await p.see('2 – 8 Apr');
  await p.see('7 days, 3 cities');
  await p.tap('Trip menu');
  const [file] = await Promise.all([p.page.waitForEvent('download'), p.tap('Back up or send')]);
  assert.equal(file.suggestedFilename(), 'Japan Spring 2026-12-26.json');

  /** The words of every screen of the plan. */
  const read = async d => {
    const [trip] = await d.savedAll(), out = {};
    for (const screen of ['overview', 'cities', ...trip.days.map(x => 'day/' + x.id)]) {
      await d.page.evaluate(r => { location.hash = r; }, `#/t/${trip.id}/${screen}`);
      await d.until(() => d.page.evaluate(s => document.querySelector('#app').dataset.screen === s.split('/')[0] && location.hash.endsWith(s), screen), screen);
      await d.calm();
      out[screen.replace(/day\/.*/, () => 'day ' + (Object.keys(out).length - 1))] = (await d.text('.content')).replace(/\s*\n\s*/g, '\n');
    }
    return out;
  };
  const plan = await read(phone), day = plan['day 1'];
  assert.equal(new Set(Object.values(plan)).size, 9, 'nine different screens');
  for (const words of ['Airplane, left 23:55 the day before, arrives 08:05', 'Senso-ji', 'Shibuya Sky\n1 h, booked', '16:40', 'Hotel in Asakusa at']) assert.ok(day.includes(words), `day 1 says “${words}”:\n${day}`);
  assert.match(plan.overview, /about ฿[\d,]+\n/);
  assert.match(plan['day 4'], /Hakone Ryokan/);
  await p.shot('whole phone');

  // ---- On the iPad, with its own storage ----
  ipad = await device('iPad (gen 7) landscape');
  await ipad.open('#/');
  await ipad.tap('Continue here anyway');
  await ipad.tap('Settings');
  const [chooser] = await Promise.all([ipad.page.waitForEvent('filechooser'), ipad.tap('Restore from a backup')]);
  await chooser.setFiles(await file.path().then(f => ({ name: file.suggestedFilename(), mimeType: 'application/json', buffer: fs.readFileSync(f) })));
  await ipad.see('Japan Spring restored.');
  await ipad.page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise(r => { navigator.serviceWorker.oncontrollerchange = r; }); });
  web.close();
  await ipad.context.setOffline(true);
  await ipad.page.reload();
  await ipad.page.locator('body[data-ready]').waitFor();
  await ipad.tap(/^Japan Spring/);
  assert.deepEqual(await read(ipad), plan, 'the iPad shows the same plan');
  await ipad.shot('whole ipad');
  assert.deepEqual([...phone.errors, ...ipad.errors], []);
  console.log('ok   the whole trip, from the iPhone to an iPad without internet');
} catch (e) {
  console.log('FAIL the whole trip\n     ' + e.message);
  for (const [n, d] of Object.entries({ phone, ipad })) await d?.page.screenshot({ path: path.join(shots, `FAILED whole ${n}.png`) }).catch(() => {});
  process.exitCode = 1;
}
await browser.close();
web.close();
