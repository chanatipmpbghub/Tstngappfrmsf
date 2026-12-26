import assert from 'node:assert/strict';
import { createTrip } from '../../js/model/record.js';
import { japan, booked } from '../fixtures/japan.mjs';

const open = async (w, trip = japan(), route = 'cities') => { const p = await w.newPage(); await p.seed([trip]); await p.open(`#/t/${trip.id}/${route}`); return p; };
export const offline = p => p.page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); window.dispatchEvent(new Event('offline')); });
/** Drags the handle inside one element to a point near another. */
export async function drag(p, from, to, { below = false, drop = true } = {}) {
  const grip = p.page.locator(`${from} [data-grip]`), target = p.page.locator(to);
  await grip.scrollIntoViewIfNeeded();
  const a = await grip.boundingBox(), b = await target.boundingBox(), y = below ? b.y + b.height - 4 : b.y + 4;
  await p.page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await p.page.mouse.down();
  await p.page.mouse.move(a.x + 10, (a.y + y) / 2, { steps: 4 });
  await p.page.mouse.move(b.x + b.width / 2, y, { steps: 4 });
  if (drop) await p.page.mouse.up();
  await p.calm();
}
const order = async p => (await p.page.locator('.city [data-name]').allInnerTexts());
const cityText = (p, name) => p.page.locator('.city', { hasText: name }).first().innerText();

export default {
  async 'a trip without a city offers one, and the city gets a date and a time zone'(w) {
    const p = await w.newPage(), trip = createTrip({ name: 'New', start: '2027-04-02', home: 'THB', tz: 'Asia/Bangkok', device: 'x' }, '2026-12-26T08:00:00.000Z');
    await p.seed([trip]);
    await p.open(`#/t/${trip.id}/cities`);
    await p.see('Where do you want to go?');
    assert.equal(await p.has('Add day trip'), false);
    await p.tap('Add city');
    await p.fill('City, town or island', 'Ueno');
    await p.tap(/^Ueno Park/);
    await p.see('Ueno Park added for 1 night.');
    await p.see(/Fri 2 – Sat 3/);
    const t = await p.until(async () => { const t = await p.saved(trip.id); return t.cities[0]?.tz && t; }, 'the time zone is saved');
    assert.equal(t.cities[0].tz, 'Asia/Tokyo');
    assert.ok(w.net.asked.some(u => /photon.*osm_tag=place:city/.test(u)), 'asked for towns only');
    assert.equal(await p.page.evaluate(async () => (await import('/js/app.js')).app.canUndo), true, 'Undo takes the city back, not the time zone');
  },

  async 'the list shows nights, dates, hotels and how you travel between'(w) {
    const p = await open(w, booked());
    const text = await p.text('.content');
    assert.match(text, /Starts Fri 2 Apr, ends Thu 8 Apr[\s\S]*Getting there[\s\S]*Tokyo[\s\S]*Fri 2 – Mon 5[\s\S]*3 nights[\s\S]*Hotel in Asakusa[\s\S]*Booked[\s\S]*Train, time unknown[\s\S]*Hakone[\s\S]*Not booked[\s\S]*Train, 10:00 to 12:30[\s\S]*Kyoto[\s\S]*Getting home/);
    await p.shot('cities');
  },

  async 'one more night moves later dates and names the bookings'(w) {
    const p = await open(w, booked());
    await p.tap('One night more in Tokyo');
    await p.see(/^Tokyo: 4 nights\. Check your booking: .*Guesthouse near Gion/);
    assert.match(await cityText(p, 'Kyoto'), /Wed 7 – Fri 9[\s\S]*Booked for 6 – 8 Apr\. Your plan says 7 – 9 Apr\./);
    await p.shot('cities-conflict');
    await p.tap('Undo');
    await p.see('Undone.');
    assert.match(await cityText(p, 'Kyoto'), /Tue 6 – Thu 8/);
  },

  async 'taking the last night asks what you want, and a day trip moves no dates'(w) {
    const p = await open(w);
    await p.tap('One night fewer in Hakone');
    await p.see('Hakone has only one night');
    const text = await p.text('dialog[open]');
    assert.match(text, /Make it a day trip from Tokyo\s+You sleep in Tokyo that night instead\. No dates move\.\s+Remove Hakone\s+Its places go to Ideas\. Later dates move\.\s+Keep one night\s+Change nothing/);
    await p.shot('nights');
    await p.tap('Make it a day trip from Tokyo');
    await p.see('Hakone is now a day trip from Tokyo.');
    assert.deepEqual(await order(p), ['Tokyo', 'Kyoto']);
    await p.see(/ends Thu 8 Apr/);
    await p.see('Day trip to Hakone, Mon 5 Apr');
    await p.tap('Day trip to Hakone, Mon 5 Apr');
    await p.tap('Remove the day trip');
    await p.see(/^Day trip to Hakone removed\./);
  },

  async 'the first city can only be removed or kept, and the only city can go too'(w) {
    const t = japan();
    t.cities[0].nights = 1;
    t.days.splice(1, 2);
    t.items.find(i => i.id === 'kappa').dayId = null;
    const p = await open(w, t);
    await p.tap('One night fewer in Tokyo');
    assert.equal(await p.has(/Make it a day trip/), false);
    await p.tap('Keep one night');
    assert.equal((await p.saved('trip')).cities.length, 3);
    await p.tap('One night fewer in Tokyo');
    await p.tap('Remove Tokyo');
    await p.see(/^Tokyo removed\. .* in Ideas\./);
    assert.deepEqual(await order(p), ['Hakone', 'Kyoto']);
  },

  async 'a day trip: choose the town, then the day'(w) {
    const p = await open(w);
    await p.tap('Add day trip');
    await p.fill('City, town or island', 'Ueno');
    await p.tap(/^Ueno Zoo/);
    await p.see('Which day?');
    await p.tap('Day 3, Sun 4 Apr');
    await p.see('Day trip to Ueno Zoo added.');
    assert.equal((await p.saved('trip')).days[2].town.name, 'Ueno Zoo');
    await p.see('Day trip to Ueno Zoo, Sun 4 Apr');
  },

  async 'cities change order by dragging, and by buttons in their menu'(w) {
    const p = await open(w);
    await drag(p, '.city[data-id=kyoto]', '.city[data-id=hakone]');
    await p.see(/^Kyoto moved\./);
    assert.deepEqual(await order(p), ['Tokyo', 'Kyoto', 'Hakone']);
    await p.tap('Hakone, more choices');
    await p.shot('city-menu');
    await p.tap('Move earlier');
    assert.deepEqual(await order(p), ['Tokyo', 'Hakone', 'Kyoto']);
    await p.tap('Tokyo, more choices');
    assert.equal(await p.has('Move earlier'), false);
    await p.tap('Close');
    // Escape while dragging changes nothing
    await drag(p, '.city[data-id=kyoto]', '.city[data-id=tokyo]', { drop: false });
    await p.shot('dragging');
    await p.page.keyboard.press('Escape');
    await p.page.mouse.up();
    assert.deepEqual(await order(p), ['Tokyo', 'Hakone', 'Kyoto']);
  },

  async 'where you stay: a form with Save and Cancel, found on the map or typed'(w) {
    const p = await open(w);
    await p.page.locator('.city', { hasText: 'Kyoto' }).getByRole('button', { name: /Where will you stay/ }).click();
    await p.fill('Hotel or address', 'Ueno');
    await p.tap('Find it on the map');
    await p.tap(/^Ueno Zoo/);
    assert.equal(await p.page.getByLabel('Hotel or address').inputValue(), 'Ueno Zoo');
    assert.equal(await p.page.getByLabel('Check in', { exact: true }).inputValue(), '2027-04-06');
    assert.equal(await p.page.getByLabel('Check out', { exact: true }).inputValue(), '2027-04-08');
    await p.tap('Cancel');
    assert.equal((await p.saved('trip')).stays.length, 0);

    await p.tap(/Where will you stay in Kyoto/);
    await p.fill('Hotel or address', 'Guesthouse');
    await p.tap('Close');
    await p.tap('Keep editing');
    await p.tap('Booked');
    await p.fill('Booking number', 'KY-1');
    await p.fill('Price', '10,000');
    await p.choose('Currency', 'JPY');
    await p.see('About ฿2,094, at the rate of 24 Dec');
    await p.shot('stay-form');
    await p.tap('Save');
    await p.see('Guesthouse saved.');
    const t = await p.saved('trip'), s = t.stays[0], c = t.costs[0];
    assert.deepEqual([s.place.name, s.place.lat, s.checkIn, s.checkOut, s.booking.state, s.booking.number], ['Guesthouse', null, '2027-04-06', '2027-04-08', 'booked', 'KY-1']);
    assert.deepEqual([c.est, c.paid, c.cur, c.rate, c.rateDate, c.type], [10000, null, 'JPY', 0.20938, '2026-12-24', 'stay']);
    assert.match(await cityText(p, 'Kyoto'), /Guesthouse[\s\S]*Booked/);
    // open again: everything is there; remove it
    await p.tap(/^Guesthouse/);
    assert.equal(await p.page.getByLabel('Price', { exact: true }).inputValue(), '10000');
    await p.tap('Remove this stay');
    await p.see(/^Guesthouse removed\. Your booking for Guesthouse is not cancelled/);
    assert.deepEqual([(await p.saved('trip')).stays.length, (await p.saved('trip')).costs.length], [0, 0]);
  },

  async 'a stay needs a name, and check-out after check-in'(w) {
    const p = await open(w, booked());
    await p.tap(/^Guesthouse near Gion/);
    await p.fill('Hotel or address', ' ');
    await p.tap('Save');
    await p.see('Type the name or address of the hotel.');
    await p.fill('Hotel or address', 'Inn');
    await p.fill('Check out', '2027-04-05');
    await p.tap('Save');
    await p.see('Check-out is before check-in');
    assert.equal((await p.saved('trip')).stays.find(s => s.cityId === 'kyoto').place.name, 'Guesthouse near Gion');
  },

  async 'a hotel much further from the next morning says so'(w) {
    const p = await open(w, booked());
    await p.page.evaluate(async () => { const { app } = await import('/js/app.js'); const s = app.trip.stays.find(x => x.cityId === 'kyoto'); window.old = s; });
    await p.tap(/^Guesthouse near Gion/);
    await p.fill('Hotel or address', 'Ueno');
    await p.tap('Find it on the map');
    await p.tap(/^Ueno Zoo/);
    await p.tap('Save');
    await p.see(/^Ueno Zoo saved\. It is \d+ km further from Kinkaku-ji, your first place the next morning\./);
  },

  async 'offline, a city can be typed, and found on the map later'(w) {
    const p = await open(w);
    await offline(p);
    await p.tap('Add city');
    await p.see('No internet, so search has to wait.');
    await p.tap('Add it myself');
    await p.fill('Name', 'Nara');
    await p.shot('own-offline');
    await p.tap('Save');
    await p.see('Nara added for 1 night.');
    const c = (await p.saved('trip')).cities[3];
    assert.deepEqual([c.place.name, c.place.lat], ['Nara', null]);
    await p.see('Not on the map yet');
    await p.page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }); window.dispatchEvent(new Event('online')); });
    await p.tap(/^Not on the map yet/);
    await p.fill('City, town or island', 'Ueno');
    await p.tap(/^Ueno Park/);
    await p.see('Ueno Park is on the map now.');
    assert.ok((await p.saved('trip')).cities[3].place.lat);
  },

  async 'the first day can be chosen from here'(w) {
    const p = await open(w, { ...japan(), start: null });
    await p.see('No first day yet. Each city still keeps its nights.');
    await p.tap('Choose the first day');
    await p.fill('First day', '2027-05-01');
    await p.tap('Save');
    await p.see(/Starts Sat 1 May/);
  }
};
