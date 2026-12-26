import assert from 'node:assert/strict';
import { japan, booked } from '../fixtures/japan.mjs';
import { drag, offline } from './d-cities.mjs';

const open = async (w, trip = japan(), route = 'day/d1') => { const p = await w.newPage(); await p.seed([trip]); await p.open(`#/t/${trip.id}/${route}`); return p; };
const change = (id, more, trip = japan()) => { const i = trip.items.find(x => x.id === id); Object.assign(i, more); return trip; };
const times = p => p.page.locator('.stop .time').allInnerTexts();
const names = p => p.page.locator('.stop [data-name]').allInnerTexts();
const pins = p => p.page.locator('.pin:not(.dot)').evaluateAll(l => l.map(e => e.getAttribute('aria-label')).sort());
const stop = (p, name) => p.page.locator('.stop', { hasText: name }).innerText();
const tapStop = async (p, name) => { await p.page.locator('.stop', { hasText: name }).getByRole('button').click(); await p.calm(); };

export default {
  async 'day 1 shows its times, travel and free time, in the list and on the map'(w) {
    const p = await open(w);
    assert.deepEqual(await times(p), ['09:00', '10:45', '12:40', '16:40']);
    const text = await p.text('.content');
    assert.match(text, /Fri 2 Apr, Tokyo[\s\S]*Travelling 1 h 20 min · Free 2 h 5 min[\s\S]*Senso-ji[\s\S]*1 h 30 min[\s\S]*Train, about 15 min[\s\S]*Ueno Park[\s\S]*Walk, about 25 min[\s\S]*Yanaka Ginza[\s\S]*Train, about 40 min[\s\S]*Free time, 2 h 5 min[\s\S]*Shibuya Sky[\s\S]*1 h 30 min, booked/);
    assert.deepEqual(await pins(p), ['1, Senso-ji', '2, Ueno Park', '3, Yanaka Ginza', '4, Shibuya Sky']);
    await p.shot('day');
    await p.tap('4, Shibuya Sky');
    await p.see('Locked at 16:40');
  },

  async 'changing the day changes list and map together'(w) {
    const p = await open(w);
    const pale = p.button('Kappabashi Street, Day 2').locator('.pin-mark');
    assert.ok(Number(await pale.evaluate(e => getComputedStyle(e).opacity)) < 0.5 && Number(await p.button('1, Senso-ji').locator('.pin-mark').evaluate(e => getComputedStyle(e).opacity)) === 1, 'the open day stands out');
    await p.tap(/^Day 2, /);
    await p.until(async () => (await names(p)).join() === 'Kappabashi Street', 'day 2 is listed');
    assert.deepEqual(await pins(p), ['1, Kappabashi Street']);
    assert.equal(await p.button(/^Day 2/).getAttribute('aria-pressed'), 'true');
    await p.tap('Cities');
    await p.tap('Days');
    assert.deepEqual(await names(p), ['Kappabashi Street'], 'the open day is remembered');
  },

  async 'dragging changes the order, or the day'(w) {
    const p = await open(w);
    await drag(p, '.stop[data-id=yanaka]', '.stop[data-id=ueno]');
    await p.see('Yanaka Ginza moved.');
    assert.deepEqual(await names(p), ['Senso-ji', 'Yanaka Ginza', 'Ueno Park', 'Shibuya Sky']);
    assert.deepEqual(await p.page.locator('.stop .number').allInnerTexts(), ['1', '2', '3', '4']);
    assert.deepEqual(await pins(p), ['1, Senso-ji', '2, Yanaka Ginza', '3, Ueno Park', '4, Shibuya Sky']);
    await p.page.locator('.scroll').first().evaluate(e => { e.scrollTop = 0; });
    await drag(p, '.stop[data-id=ueno]', '[data-zone=d2]');
    await p.see('Ueno Park moved to Day 2.');
    assert.equal((await names(p)).length, 3);
    assert.equal((await p.saved('trip')).items.find(i => i.id === 'ueno').dayId, 'd2');
  },

  async 'staying longer moves later times, but not a locked one'(w) {
    const p = await open(w);
    await tapStop(p, 'Ueno Park');
    assert.match(await p.text('dialog'), /Ueno Park[\s\S]*10:45 to 12:15[\s\S]*Stay for[\s\S]*1 h 30 min/);
    await p.shot('place');
    await p.tap('15 minutes more');
    await p.see('1 h 45 min');
    assert.deepEqual(await times(p), ['09:00', '10:45', '12:55', '16:40']);
    await p.tap('15 minutes less');
    await p.tap('Close');
    assert.deepEqual(await times(p), ['09:00', '10:45', '12:40', '16:40']);
  },

  async 'arriving late or with little time is said in words'(w) {
    const late = await open(w, change('yanaka', { mins: 225 }));
    assert.match(await stop(late, 'Shibuya Sky'), /16:40[\s\S]*You would arrive at 17:05, 25 min late/);
    await late.shot('day-late');
    await tapStop(late, 'Shibuya Sky');
    assert.match(await late.text('dialog'), /You would arrive at 17:05, 25 min late/);
    const tight = await open(w, change('yanaka', { mins: 190 }));
    assert.match(await stop(tight, 'Shibuya Sky'), /Only 10 min to spare/);
  },

  async 'locking asks for the time, and unlocking lets it move'(w) {
    const p = await open(w);
    await tapStop(p, 'Ueno Park');
    await p.page.getByLabel('Lock this time').click();
    assert.equal(await p.page.getByLabel('Locked time').inputValue(), '10:45');
    await p.fill('Locked time', '11:30');
    await p.tap('Save');
    await p.see('Locked at 11:30');
    assert.deepEqual((await p.saved('trip')).items.find(i => i.id === 'ueno').lock, { date: '2027-04-02', time: 690, tz: 'Asia/Tokyo' });
    assert.deepEqual(await times(p), ['09:00', '11:30', '13:25', '16:40']);
    await p.page.getByLabel('Lock this time').click();
    await p.until(async () => (await times(p)).join() === '09:00,10:45,12:40,16:40', 'it can move again');
  },

  async 'booking, price in another currency, number and notes'(w) {
    const p = await open(w);
    await tapStop(p, 'Ueno Park');
    await p.tap('Not booked');
    assert.match(await stop(p, 'Ueno Park'), /not booked/);
    await p.tap('Price, booking number, notes');
    await p.fill('Price', '1500');
    await p.choose('Currency', 'JPY');
    await p.see('About ฿314, at the rate of 24 Dec');
    await p.fill('Booking number', 'UE-7');
    await p.fill('Notes', 'Best photo spot near the entrance');
    await p.shot('edit');
    await p.tap('Save');
    await p.see('฿314, UE-7, Best photo spot near the entrance');
    const t = await p.saved('trip'), i = t.items.find(x => x.id === 'ueno');
    assert.deepEqual([i.booking.state, i.booking.number, i.notes, t.costs[0].cur, t.costs[0].of], ['todo', 'UE-7', 'Best photo spot near the entrance', 'JPY', { kind: 'item', id: 'ueno' }]);
  },

  async 'offline, the exchange rate can be typed'(w) {
    const p = await open(w);
    await offline(p);
    await tapStop(p, 'Ueno Park');
    await p.tap('Price, booking number, notes');
    await p.fill('Price', '1500');
    await p.choose('Currency', 'JPY');
    await p.see('The exchange rate is not known. Type it, or save again with internet.');
    await p.tap('Save');
    await p.see('Type how much 1 JPY is in THB.');
    await p.fill('1 JPY is how much THB?', '0.2');
    await p.see('About ฿300, at the rate of your own');
    await p.fill('Price', '-3');
    await p.tap('Save');
    await p.see('The price must be a number.');
    await p.fill('Price', '1500');
    await p.tap('Save');
    await p.until(async () => (await p.saved('trip')).costs[0]?.rate === 0.2, 'the typed rate is saved');
  },

  async 'the local name shows under the name'(w) {
    const t = japan();
    t.items[0].place.local = '浅草寺';
    const p = await open(w, t);
    await tapStop(p, 'Senso-ji');
    await p.see('浅草寺');
  },

  async 'moving with buttons, each with Undo'(w) {
    const p = await open(w);
    await tapStop(p, 'Senso-ji');
    assert.equal(await p.has('Move earlier'), false);
    await p.tap('Move later');
    assert.deepEqual((await names(p)).slice(0, 2), ['Ueno Park', 'Senso-ji']);
    await p.tap('Move earlier');
    await p.tap('Move to another day');
    await p.tap('Day 3, Sun 4 Apr');
    await p.see('Senso-ji moved to Day 3.');
    await p.tap('Undo');
    assert.equal((await names(p)).length, 4);
    await tapStop(p, 'Ueno Park');
    await p.tap('Move to Ideas');
    await p.see('Ueno Park moved to Ideas.');
    assert.equal((await names(p)).length, 3);
    await tapStop(p, 'Shibuya Sky');
    await p.tap('Remove');
    await p.see('Shibuya Sky removed. Your booking for Shibuya Sky is not cancelled. Do that yourself.');
    await p.tap('Undo');
    assert.deepEqual(await names(p), ['Senso-ji', 'Yanaka Ginza', 'Shibuya Sky']);
  },

  async 'after a journey of unknown length, times say about'(w) {
    const t = change('yanaka', {});
    t.journeys.push({ id: 'j', from: 'ueno', to: 'yanaka', mode: 'plane', own: {}, ticket: null });
    const p = await open(w, t);
    assert.deepEqual(await times(p), ['09:00', '10:45', 'about 12:15', '16:40']);
    assert.match(await p.text('.content'), /Airplane, time unknown/);
  },

  async 'the day’s start and notes, and an empty day'(w) {
    const p = await open(w);
    await p.tap('Start time and notes');
    await p.fill('The day starts at', '08:30');
    await p.fill('Notes', 'Bring cash');
    await p.tap('Save');
    await p.see('Bring cash');
    assert.equal((await times(p))[0], '08:30');
    await p.tap('Undo');
    await p.until(async () => (await times(p))[0] === '09:00' && !(await p.has('Bring cash')), 'one Undo takes both back');
    await p.tap(/^Day 3/);
    await p.see('Nothing planned yet. Add a place, or pick one from Ideas.');
    await p.tap('Add place');
    await p.until(() => p.page.evaluate(() => location.hash.endsWith('/explore')), 'Explore opens');
  },

  async 'with a hotel, the day begins and ends there'(w) {
    const p = await open(w, booked());
    const text = await p.text('.content');
    assert.match(text, /Leave Hotel in Asakusa at 08:50[\s\S]*Walk, about 10 min[\s\S]*Senso-ji[\s\S]*Walk, 22 min, you entered[\s\S]*Shibuya Sky[\s\S]*Train, about \d+ min[\s\S]*Hotel in Asakusa at \d\d:\d\d/);
    await p.tap(/^Day 5/);
    await p.see('Train, 10:00 to 12:30');
    await p.tap(/^Day 4/);
    await p.see('Leave Hotel in Asakusa at 09:00');
  },

  async 'a day trip and a day that no longer fits its ticket say so'(w) {
    const t = booked();
    t.days[2].town = { ...t.cities[1].place, id: 'x', name: 'Nikko', lat: 36.72, lon: 139.7 };
    t.days[2].id = 'd3';
    t.start = '2027-04-03';
    const p = await open(w, t, 'day/d3');
    await p.see('Day trip to Nikko');
    await p.tap(/^Day 1/);
    assert.match(await stop(p, 'Shibuya Sky'), /Booked for Fri 2 Apr\. Your plan says Sat 3 Apr\./);
  },

  async 'a place typed by hand can be moved on the map'(w) {
    const p = await open(w);
    await tapStop(p, 'Ueno Park');
    await p.tap('Change where it is');
    await p.until(() => p.page.evaluate(() => document.querySelector('dialog .map')?.dataset.mode === 'live'), 'the map is there');
    const box = await p.page.locator('dialog .map-frame').last().boundingBox();
    await p.page.mouse.move(box.x + 100, box.y + 100);
    await p.page.mouse.down();
    await p.page.mouse.move(box.x + 200, box.y + 100, { steps: 5 });
    await p.page.mouse.up();
    await p.page.waitForTimeout(300);
    await p.tap('Save');
    await p.see('Ueno Park has a new position.');
    assert.ok((await p.saved('trip')).items.find(i => i.id === 'ueno').place.lon < 139.77);
  }
};
