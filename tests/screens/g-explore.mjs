import assert from 'node:assert/strict';
import { createTrip } from '../../js/model/record.js';
import { japan } from '../fixtures/japan.mjs';
import { places } from '../fake-web.mjs';
import { layer } from '../fixtures/overture.mjs';
import { offline } from './d-cities.mjs';

const open = async (w, trip = japan(), route = 'explore') => { const p = await w.newPage(); await p.seed([trip]); await p.open(`#/t/${trip.id}/${route}`); return p; };
const found = p => p.page.locator('.found').evaluateAll(l => l.map(e => e.querySelector('.number').innerText + ', ' + e.querySelector('[data-name]').innerText));
const pins = p => p.page.locator('.pin:not(.dot)').evaluateAll(l => l.map(e => e.getAttribute('aria-label')));
const byNumber = l => [...l].sort((a, b) => parseInt(a) - parseInt(b));
const card = (p, name) => p.page.locator('.found', { hasText: name }).first();
const feature = (name, lat, lon) => ({ type: 'Feature', properties: { name, osm_key: 'tourism', osm_value: 'attraction', country: 'Japan' }, geometry: { type: 'Point', coordinates: [lon, lat] } });
const answer = (...names) => JSON.stringify({ features: names.map((n, i) => feature(n, 35.71 + i / 100, 139.77)) });

const cafe = (name, lat, lon) => ({ name, lat, lon, path: 'food_and_drink>casual_eatery>cafe' });
const CAFES = [cafe('Kissa Hana', 35.70, 139.77), cafe('Fuglen', 35.705, 139.775), cafe('Bear Pond', 35.69, 139.76), cafe('Turret Coffee', 35.695, 139.78)];
/** Moves the map with a hand, by a part of its width. */
async function pull(p, part) {
  const box = await p.page.locator('.map-live').first().boundingBox(), y = box.y + box.height * 0.8, from = box.x + box.width * (part < 0 ? 0.9 : 0.1), to = from + box.width * part;
  await p.page.mouse.move(from, y);
  await p.page.mouse.down();
  for (let i = 1; i <= 8; i++) await p.page.mouse.move(from + (to - from) * i / 8, y);
  await p.page.waitForTimeout(150); // standing still, so the map does not roll on
  await p.page.mouse.up();
}
const pinAt = (p, name) => p.page.locator(`.pin[aria-label$="${name}"]`).evaluate(e => e.getBoundingClientRect().x);

export default {
  async 'places near the city, numbered alike in the list and on the map'(w) {
    w.net.answers.push([/overpass/, '{"elements":[]}']);
    const p = await open(w);
    await p.see('Sensō-ji');
    const list = await found(p);
    assert.deepEqual(list, ['1, Sensō-ji', '2, Hanayashiki', '3, Asakusa Shrine', '4, Kappabashi-dori']);
    assert.deepEqual(byNumber(await pins(p)), byNumber(list));
    assert.match(await card(p, 'Hanayashiki').innerText(), /km from Senso-ji|m from Senso-ji/);
    assert.match(await p.text('.content'), /Wikipedia, OpenStreetMap and Overture Maps/);
    await p.shot('explore');
  },

  async 'the buttons for a kind change list and map together'(w) {
    w.net.answers.push(places([...CAFES, { name: 'Taito Museum', lat: 35.712, lon: 139.78, path: 'arts_and_entertainment>museum' }]));
    const p = await open(w);
    await p.see('Taito Museum');
    await p.tap('Cafés');
    await p.see('Kissa Hana');
    const cafes = await found(p);
    assert.ok(cafes.length > 3 && !cafes.some(c => /Museum|Sensō-ji/.test(c)), cafes.join());
    assert.deepEqual(byNumber(await pins(p)), byNumber(cafes));
    assert.equal(await p.button('Cafés').getAttribute('aria-pressed'), 'true');
    await p.tap('Sights');
    await p.see('Taito Museum');
    assert.ok((await found(p)).some(c => /Sensō-ji/.test(c)));
  },

  async 'typing cafe shows many cafés around, not one chain'(w) {
    w.net.answers.push(places([...Array.from({ length: 8 }, (_, i) => cafe('Café Amazon', 35.69 + i * 0.006, 139.77)), ...CAFES]), [/photon.*q=cafe/, answer('Café Amazon')]);
    const p = await open(w);
    await p.see('Sensō-ji');
    await p.page.getByLabel('Search in Tokyo').fill('cafe');
    await p.see('Kissa Hana');
    const first = (await found(p)).slice(0, 6);
    assert.ok(first.filter(x => /Amazon/.test(x)).length <= 2, first.join());
    await p.see('12 places around Tokyo.');
    await p.shot('explore-cafe');
    // a button takes over from the words
    await p.tap('Sights');
    await p.see('Sensō-ji');
    assert.equal(await p.page.getByLabel('Search in Tokyo').inputValue(), '');
  },

  async 'the list follows the map when a hand moves it, and Back returns'(w) {
    const east = Array.from({ length: 6 }, (_, i) => ({ name: 'East Museum ' + i, lat: 35.68 + i * 0.004, lon: 139.90, path: 'arts_and_entertainment>museum' }));
    let slow = null;
    w.net.answers.push(places([...east, ...Array.from({ length: 16 }, (_, i) => ({ name: 'Middle Museum ' + i, lat: 35.66 + i * 0.002, lon: 139.765, path: 'arts_and_entertainment>museum' }))]), [/wikipedia/, '{"batchcomplete":true}'], [/overpass/, () => slow ?? '{"elements":[]}']);
    const p = await open(w);
    await p.see('Middle Museum 0');
    assert.equal((await found(p)).length, 16, 'the east is outside the first look');
    await p.until(() => p.page.evaluate(() => document.querySelector('.map').dataset.mode === 'live'), 'the live map');
    await pull(p, -0.6);
    await p.see('East Museum 0');
    await p.see(/places in this part of the map/);
    const x = await pinAt(p, 'East Museum 0');
    slow = new Promise(() => {}); // the next answers take long: the list stays until something new comes
    await pull(p, -0.05);
    await p.see(/in this part of the map\. Still looking…$/);
    assert.ok((await found(p)).length > 3, 'the old list stays meanwhile');
    slow = null;
    assert.ok(Math.abs(await pinAt(p, 'East Museum 0') - x) < 60, 'the map does not jump');
    await p.shot('explore-moved');
    // leaving and coming back shows the same part of the map
    await p.tap('Overview');
    await p.page.locator('#app[data-screen="overview"]').waitFor();
    await p.tap('Explore');
    await p.see('East Museum 0');
    await p.tap('Back to Tokyo');
    await p.see('Middle Museum 0');
    assert.ok(!(await found(p)).some(f => /East/.test(f)));
  },

  async 'Back right after a move is not undone'(w) {
    const p = await open(w);
    await p.see('Sensō-ji');
    await p.until(() => p.page.evaluate(() => document.querySelector('.map').dataset.mode === 'live'), 'the live map');
    await pull(p, -0.4);
    await p.see('Back to Tokyo');
    await pull(p, -0.1);
    await p.tap('Back to Tokyo');
    await p.page.waitForTimeout(1000);
    assert.equal(await p.has('Back to Tokyo'), false);
  },

  async 'a long list is shown in steps, and the rest are dots on the map'(w) {
    w.net.answers.push(places(Array.from({ length: 50 }, (_, i) => cafe('Kissa ' + String.fromCharCode(65 + i % 26) + i, 35.66 + i * 0.001, 139.77))));
    const p = await open(w);
    await p.tap('Cafés');
    await p.see('50 places around Tokyo.');
    assert.deepEqual([(await found(p)).length, (await pins(p)).length], [20, 20]);
    await p.tap('Show 20 more');
    assert.equal((await found(p)).length, 40);
    await p.tap('Show 10 more');
    assert.deepEqual([(await found(p)).length, await p.has('Show 10 more')], [50, false]);
  },

  async 'a place on the map of a day can be tapped and added'(w) {
    const grid = Array.from({ length: 144 }, (_, i) => [{ name: 'Tiny Temple', class: 'place_of_worship', subclass: 'buddhist', rank: 1 }, { px: (i % 12 + 0.5) / 12, py: (Math.floor(i / 12) + 0.5) / 12 }]);
    w.net.answers.push([/planet\/x\//, layer('poi', grid)]);
    const p = await open(w, { ...japan(), items: japan().items.filter(i => i.id === 'senso') }, 'day/d1');
    await p.until(() => p.page.evaluate(() => document.querySelector('.map').dataset.mode === 'live'), 'the live map');
    const box = await p.page.locator('.map-live').first().boundingBox();
    await p.until(async () => { await p.page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.4); return p.has('Buddhist temple', { exact: false }); }, 'a panel about the temple');
    await p.shot('map-place');
    await p.tap('Add to Day 1');
    await p.see('Tiny Temple added to Day 1.');
    assert.equal((await p.saved('trip')).items.at(-1).place.source, 'osm');
  },

  async 'the map of a day shows the known places around it'(w) {
    const grid = Array.from({ length: 49 }, (_, i) => ({ name: 'Midwinter ' + i, lat: 35.7148 + (i % 7 - 3) * 0.002, lon: 139.7967 + (Math.floor(i / 7) - 3) * 0.002, path: 'food_and_drink>restaurant' }));
    w.net.answers.push(places(grid));
    const p = await open(w, { ...japan(), items: japan().items.filter(i => i.id === 'senso') }, 'day/d1');
    await p.until(() => p.page.evaluate(() => document.querySelector('.map').dataset.mode === 'live'), 'the live map');
    const box = await p.page.locator('.map-live').first().boundingBox();
    let n = 0;
    await p.until(async () => { n++; await p.page.mouse.click(box.x + box.width * (0.2 + n % 5 * 0.03), box.y + box.height * (0.3 + n % 7 * 0.03)); return p.page.locator('dialog').count(); }, 'a panel about a restaurant');
    await p.see('Restaurant', { exact: false });
    await p.tap('Add to Day 1');
    await p.until(async () => (await p.saved('trip')).items.length === 2, 'it is saved');
    assert.equal((await p.saved('trip')).items.at(-1).place.source, 'overture');
  },

  async 'the open file is down: the other sources still answer'(w) {
    w.net.answers.push([/overturemaps/, null]);
    const p = await open(w);
    await p.see('Sensō-ji');
    await p.see('Some places may be missing, because one of the sources isn’t answering.');
  },

  async 'add to the open day, or save to Ideas'(w) {
    const p = await open(w);
    await p.see('Hanayashiki');
    await card(p, 'Hanayashiki').getByRole('button', { name: 'Add to Day 1' }).click();
    await p.see('Hanayashiki added to Day 1.');
    await card(p, 'Hanayashiki').getByText('On Day 1').waitFor();
    await card(p, 'Asakusa Shrine').getByRole('button', { name: 'Save to Ideas' }).click();
    await p.see('Asakusa Shrine saved to Ideas.');
    await card(p, 'Asakusa Shrine').getByText('Saved').first().waitFor();
    const t = await p.saved('trip');
    assert.equal(t.items.find(i => i.place.name === 'Hanayashiki').dayId, 'd1');
    assert.deepEqual([t.items.at(-1).dayId, t.items.at(-1).place.source], [null, 'wikipedia']);
    // choosing another day changes the city and where places go
    await p.tap(/^For Day 1/);
    await p.tap('Day 6, Wed 7 Apr');
    await p.see(/^For Day 6, Wed 7 Apr, Kyoto/);
  },

  async 'on a day that changes city, both cities can be explored'(w) {
    const p = await open(w, japan(), 'day/d5');
    await p.tap('Add place');
    assert.equal(await p.button('Kyoto').getAttribute('aria-pressed'), 'true');
    await p.tap('Hakone');
    await p.until(() => w.net.asked.some(u => /wikipedia.*ggscoord=35\.2324\|139\.1069/.test(u)), 'places near Hakone are asked');
  },

  async 'a name is looked for near the city, and the map stays there'(w) {
    const near = answer('Kirimaya Resort', 'Kirimaya Condo'), world = JSON.stringify({ features: [...JSON.parse(near).features, feature('Kirimaya', 9.9, -10.7), feature('Kiripaka', -35.6, 174.4)] });
    w.net.answers.push([/photon.*bbox/, near], [/photon/, world]);
    const p = await open(w);
    await p.see('Sensō-ji');
    await p.until(() => p.page.evaluate(() => document.querySelector('.map').dataset.mode === 'live'), 'the live map');
    await p.page.getByLabel('Search in Tokyo').fill('Kirimaya');
    await p.see('2 places for “Kirimaya” near Tokyo.', { exact: false });
    assert.deepEqual(await found(p), ['1, Kirimaya Resort', '2, Kirimaya Condo']);
    const apart = () => p.page.evaluate(() => { const [a, b] = ['Kirimaya Resort', 'Kirimaya Condo'].map(n => document.querySelector(`.pin[aria-label$="${n}"]`).getBoundingClientRect()); return Math.hypot(a.x - b.x, a.y - b.y); });
    assert.ok(await apart() > 40, 'the two are 1 km apart, and that can be seen: ' + await apart());
    await p.shot('explore-name');
    await p.tap('Look farther away');
    await p.see('4 places for “Kirimaya”, 2 of them near Tokyo.', { exact: false });
    assert.ok(await apart() > 40, 'the map did not zoom out to the world: ' + await apart());
    assert.equal(await p.page.getByRole('button', { name: 'Look farther away' }).count(), 0);
  },

  async 'a name that is only far away says so, and the map stays at the city'(w) {
    w.net.answers.push([/photon.*bbox/, '{"features":[]}'], [/photon/, JSON.stringify({ features: [feature('Kirimaya', 9.9, -10.7)] })], [/wikipedia.*gsrsearch/, '{"query":{"pages":[]}}']);
    const p = await open(w);
    await p.see('Sensō-ji');
    await p.page.getByLabel('Search in Tokyo').fill('Kirimaya');
    await p.see('Nothing near Tokyo is called “Kirimaya”. This is farther away.', { exact: false });
    assert.deepEqual(await found(p), ['1, Kirimaya']);
    const box = await p.page.locator('.map-frame').first().boundingBox(), x = (await p.page.locator('.pin.faded').first().boundingBox()).x;
    assert.ok(x > box.x && x < box.x + box.width, 'the stops of the day are still on screen');
  },

  async 'search waits until you stop typing and asks once'(w) {
    const p = await open(w);
    await p.see('Sensō-ji');
    const box = p.page.getByLabel('Search in Tokyo');
    await box.click();
    await box.pressSequentially('Ueno Zoo', { delay: 30 });
    await p.see('Ueno Zoo');
    const asked = w.net.asked.filter(u => /photon/.test(u));
    assert.equal(asked.length, 1);
    assert.match(asked[0], /q=Ueno\+Zoo&/);
    assert.deepEqual(byNumber(await pins(p)), byNumber(await found(p)));
    assert.equal(await p.page.evaluate(() => document.activeElement.type), 'search', 'the keyboard stays');
    await box.fill('');
    await p.see('Sensō-ji');
  },

  async 'an older answer that arrives late is never shown'(w) {
    let late;
    w.net.answers.push([/photon.*q=Ue&/, () => new Promise(r => { late = () => r(answer('Wrong')); })], [/photon.*q=Ueno/, answer('Ueno Zoo')]);
    const p = await open(w);
    await p.see('Sensō-ji');
    await p.page.getByLabel('Search in Tokyo').fill('Ue');
    await p.until(() => late, 'the first question is asked');
    await p.page.getByLabel('Search in Tokyo').fill('Ueno Zoo');
    await p.see('Ueno Zoo');
    late();
    await p.page.waitForTimeout(300);
    assert.deepEqual(await found(p), ['1, Ueno Zoo']);
  },

  async 'when search is down, it says so and offers to add it yourself'(w) {
    w.net.answers.push([/photon|wikipedia|overpass|overturemaps/, null]);
    const p = await open(w);
    await p.see('Search isn’t answering.');
    await p.button('Try again').waitFor();
    await p.shot('explore-down');
    await p.page.getByLabel('Search in Tokyo').fill('Grandma’s house');
    await p.see('Search isn’t answering.');
    await p.tap('Add it myself');
    assert.equal(await p.page.getByLabel('Name', { exact: true }).inputValue(), 'Grandma’s house');
    await p.tap('Food');
    await p.until(() => p.page.evaluate(() => document.querySelector('dialog .map')?.dataset.mode === 'live'), 'the map is there');
    await p.shot('own');
    await p.tap('Save');
    await p.see('Grandma’s house added to Day 1.');
    const i = (await p.saved('trip')).items.at(-1);
    assert.deepEqual([i.place.category, i.place.source, Math.abs(i.place.lat - 35.68) < 0.02], ['Food', 'typed', true]);
  },

  async 'offline, a typed place goes to the middle of the city and says so'(w) {
    const p = await open(w, japan(), 'cities');
    await offline(p);
    await p.tap('Explore');
    await p.see('No internet, so search has to wait.');
    await p.tap('Add it myself');
    await p.see('No internet, so it goes in the middle of Tokyo. You can move it later.');
    await p.tap('Save');
    await p.see('Type a name.');
    await p.fill('Name', 'Noodle shop');
    await p.tap('Save');
    await p.see('Noodle shop added to Day 1.');
    assert.equal((await p.saved('trip')).items.at(-1).place.lat, 35.6812);
  },

  async 'grey shapes while loading, and the first answer does not wait for the second'(w) {
    let wiki;
    w.net.answers.push([/wikipedia/, () => new Promise(r => { wiki = r; })], [/overpass/, () => new Promise(() => {})]);
    const p = await open(w);
    await p.page.getByLabel('Loading').waitFor();
    await p.until(() => wiki, 'Wikipedia is asked');
    wiki(JSON.stringify({ query: { pages: [{ pageid: 1, title: 'Asakusa Shrine', length: 5, description: 'Shinto shrine in Tokyo', coordinates: [{ lat: 35.71, lon: 139.79 }] }] } }));
    await p.see('Asakusa Shrine');
  },

  async 'one source missing is said'(w) {
    w.net.answers.push([/overpass/, null]);
    const p = await open(w);
    await p.see('Some places may be missing, because one of the sources isn’t answering.');
  },

  async 'a place you looked at waits in Ideas, on this device'(w) {
    const p = await open(w);
    await p.see('Hanayashiki');
    await p.tap(/^Hanayashiki/);
    await p.see('Amusement park in Tokyo, Japan');
    await p.button('Google Maps').waitFor();
    await p.shot('found');
    await p.tap('Close');
    await p.tap('Plan');
    await p.tap('Ideas');
    await p.see('Recently viewed');
    await p.tap('Save Hanayashiki');
    await p.see('Hanayashiki saved to Ideas.');
    assert.equal(await p.has('Recently viewed'), false, 'a saved place is no longer in the list');
    const kept = await p.page.evaluate(async () => { const { app } = await import('/js/app.js'), { remember } = await import('/js/ui/ideas.js'); for (let i = 0; i < 25; i++) remember({ name: 'P' + i, lat: i, lon: i, category: 'Other' }); return app.settings.recent[app.trip.id].map(p => p.name); });
    assert.deepEqual([kept.length, kept[0]], [20, 'P24']);
  },

  async 'ideas: add to the open day, remove with Undo, find more'(w) {
    const p = await open(w, japan(), 'ideas');
    await p.see('Places you like that have no day yet.');
    await p.see('Nezu Shrine');
    await p.shot('ideas');
    await p.tap('Remove Nezu Shrine');
    await p.see('No ideas yet. Save places from Explore, and they wait here.');
    await p.tap('Undo');
    await p.tap('Add Nezu Shrine to Day 1');
    await p.see('Nezu Shrine moved to Day 1.');
    assert.equal((await p.saved('trip')).items.find(i => i.id === 'nezu').dayId, 'd1');
    await p.tap('Find more places');
    await p.until(() => p.page.evaluate(() => location.hash.endsWith('/explore')), 'Explore');
  },

  async 'a trip without a city asks for one first'(w) {
    const trip = createTrip({ name: 'New', home: 'THB', tz: 'Asia/Bangkok', device: 'x' }, '2026-12-26T08:00:00.000Z');
    const p = await open(w, trip);
    await p.see('Add a city first');
    await p.tap('Go to Cities');
    await p.see('Where do you want to go?');
    await p.tap('Ideas');
    await p.see('Add a city first');
  }
};
