import assert from 'node:assert/strict';
import { createTrip } from '../../js/model/record.js';
import { japan } from '../fixtures/japan.mjs';
import { offline } from './d-cities.mjs';

const open = async (w, trip = japan(), route = 'explore') => { const p = await w.newPage(); await p.seed([trip]); await p.open(`#/t/${trip.id}/${route}`); return p; };
const found = p => p.page.locator('.found').evaluateAll(l => l.map(e => e.querySelector('.number').innerText + ', ' + e.querySelector('[data-name]').innerText));
const pins = p => p.page.locator('.pin:not(.dot)').evaluateAll(l => l.map(e => e.getAttribute('aria-label')));
const byNumber = l => [...l].sort((a, b) => parseInt(a) - parseInt(b));
const card = (p, name) => p.page.locator('.found', { hasText: name }).first();
const feature = (name, lat, lon) => ({ type: 'Feature', properties: { name, osm_key: 'tourism', osm_value: 'attraction', country: 'Japan' }, geometry: { type: 'Point', coordinates: [lon, lat] } });
const answer = (...names) => JSON.stringify({ features: names.map((n, i) => feature(n, 35.71 + i / 100, 139.77)) });

export default {
  async 'places near the city, numbered alike in the list and on the map'(w) {
    w.net.answers.push([/overpass/, '{"elements":[]}']);
    const p = await open(w);
    await p.see('Sensō-ji');
    const list = await found(p);
    assert.deepEqual(list, ['1, Sensō-ji', '2, Hanayashiki', '3, Asakusa Shrine', '4, Kappabashi-dori']);
    assert.deepEqual(byNumber(await pins(p)), byNumber(list));
    assert.match(await card(p, 'Hanayashiki').innerText(), /km from Senso-ji|m from Senso-ji/);
    assert.match(await p.text('.content'), /Wikipedia and OpenStreetMap/);
    await p.shot('explore');
  },

  async 'the filters change list and map together'(w) {
    const p = await open(w);
    await p.see('Sensō-ji');
    const all = (await found(p)).length;
    await p.tap('Food');
    const food = await found(p);
    assert.ok(food.length > 0 && food.length < all);
    assert.ok(food.some(n => /Kappabashi|Market/.test(n)));
    assert.deepEqual(byNumber(await pins(p)), byNumber(food));
    assert.equal(await p.button('Food').getAttribute('aria-pressed'), 'true');
    await p.tap('All');
    assert.equal((await found(p)).length, all);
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
    w.net.answers.push([/photon|wikipedia|overpass/, null]);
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
    await p.see('Some places may be missing, because one of the two sources isn’t answering.');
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
