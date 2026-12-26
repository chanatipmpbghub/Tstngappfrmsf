// What the independent review of release 1 found on the screens and in saving.
import assert from 'node:assert/strict';
import { japan, booked, booking, place } from '../fixtures/japan.mjs';

const inApp = (p, f, arg) => p.page.evaluate(f, arg);
const act = (p, name, args) => inApp(p, async ([n, a]) => (await import('/js/app.js')).app.act(n, a), [name, args]);
const breakSaving = p => inApp(p, () => { const put = IDBObjectStore.prototype.put; window.mend = () => { IDBObjectStore.prototype.put = put; }; IDBObjectStore.prototype.put = () => { throw new DOMException('No room', 'QuotaExceededError'); }; });
const nights = async p => (await p.saved('trip')).cities[0].nights;
const why = p => inApp(p, async () => (await (await (await import('/js/store/db.js')).openStore()).versions('trip')).map(v => v.why));
const warning = 'This device could not save it, so nothing has changed. Make some room, then try again.';

export default {
  // ---- Saving ----

  async 'after Not saved, leaving the trip and coming back keeps the change, on screen and on the device'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/cities');
    await breakSaving(p);
    await p.tap('One night more in Tokyo');
    await act(p, 'renameTrip', { name: 'New name' });
    await p.see(/^Not saved/);
    await p.tap('Trips');
    await p.see('New name');
    const [file] = await Promise.all([p.page.waitForEvent('download'), p.tap('Back up now')]);
    assert.match(file.suggestedFilename(), /^New name/);
    await p.tap(/^New name/);
    await p.tap('Plan');
    await p.see('4 nights');
    await inApp(p, () => window.mend());
    await p.tap('Try again');
    await p.see('Saved.');
    await p.see('4 nights');
    assert.equal(await nights(p), 4);
    await act(p, 'setNotes', { text: 'x' });
    const t = await p.saved('trip');
    assert.deepEqual([t.cities[0].nights, t.name, t.notes], [4, 'New name', 'x']);
  },

  async 'deleting one trip keeps a change of another one that still waits to be saved'(w) {
    const p = await w.newPage(), other = { ...japan(), id: 'other', name: 'Other', cities: [], days: [], items: [] };
    await p.seed([japan(), other]);
    await p.open('#/t/trip/cities');
    await breakSaving(p);
    await p.tap('One night more in Tokyo');
    await p.see(/^Not saved/);
    await p.tap('Trips');
    await p.tap(/^Other/);
    await p.tap('Trip menu');
    await p.tap('Delete');
    await p.tap('Delete trip');
    await p.until(async () => (await p.savedAll()).length === 1 || p.has(/^Not saved/), 'deleted, or still waiting');
    await inApp(p, () => window.mend());
    await p.tap('Try again');
    await p.until(async () => await nights(p) === 4, 'the change is saved');
  },

  async 'a save that never ends says Not saved, and Saved when it does end'(w) {
    const p = await w.newPage(), other = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/cities');
    await other.open('#/');
    await inApp(other, () => { navigator.locks.request('friendly-planner-save', () => new Promise(r => { window.letGo = r; })); });
    await inApp(p, async () => { (await import('/js/app.js')).app.patience = 200; });
    await p.tap('One night more in Tokyo');
    await p.see('Not saved. Your change is still on screen.');
    await inApp(other, () => window.letGo());
    await p.see('Tokyo: 4 nights.');
    assert.ok(!await p.has(/^Not saved/));
    assert.equal(await nights(p), 4);
  },

  async 'a change is saved even when drawing it goes wrong'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/cities');
    await inApp(p, async () => { const { app } = await import('/js/app.js'); const off = app.on(() => { off(); throw new Error('drawing'); }); await app.act('setNotes', { text: 'kept' }).catch(() => {}); });
    await p.until(async () => (await p.saved('trip')).notes === 'kept', 'the change is saved');
  },

  async 'with a full device: copy, restore, delete and a new trip say so in plain words'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/overview');
    await breakSaving(p);
    await p.tap('Trip menu');
    await p.tap('Duplicate');
    await p.see(warning);
    await inApp(p, () => { const d = IDBObjectStore.prototype.delete; window.mendDelete = () => { IDBObjectStore.prototype.delete = d; }; IDBObjectStore.prototype.delete = () => { throw new DOMException('No room', 'QuotaExceededError'); }; });
    await p.tap('Trip menu');
    await p.tap('Delete');
    await p.tap('Delete trip');
    await p.see(warning);
    assert.equal((await p.savedAll()).length, 1);
    await p.see('Japan Spring');
    await p.tap('Trips');
    await p.tap('New trip');
    await p.fill('Trip name', 'Italy');
    await p.tap('Save');
    await p.see(warning);
    await p.tap('Cancel');
    await p.tap('Settings');
    const [chooser] = await Promise.all([p.page.waitForEvent('filechooser'), p.tap('Restore from a backup')]);
    await chooser.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(await inApp(p, async t => JSON.parse((await import('/js/store/backup.js')).makeBackup([t], t.changed)), { ...japan(), id: 'new', name: 'From a file' }))) });
    await p.see('Not restored');
    await p.see(warning);
  },

  async 'a day with something on it that disappears is kept as an earlier version'(w) {
    const p = await w.newPage(), t = japan();
    t.days.at(-1).notes = 'Taxi 06:10, code 4471';
    await p.seed([t]);
    await p.open('#/t/trip/cities');
    await act(p, 'renameTrip', { name: 'Once' }); // the first change of the day keeps a version anyway
    await p.tap('One night fewer in Kyoto');
    await p.see('Kyoto: 1 night. The notes of the last day are on Day 6.');
    assert.equal((await why(p))[0], 'Before removing a day');
  },

  // ---- Bookings that no longer fit ----

  async 'a ticket whose date no longer fits says so on the day, in Cities, in its panel and on Overview'(w) {
    const p = await w.newPage(), words = 'The ticket is for Tue 6 Apr. Your plan says Wed 7 Apr.';
    await p.seed([booked()]);
    await p.open('#/t/trip/cities');
    assert.ok(!await p.has(/The ticket is for/));
    await p.tap('One night more in Tokyo');
    await p.see(words);
    await p.shot('ticket-clash');
    await p.tap(new RegExp('^Train, 10:00 to 12:30, .*' + words));
    await p.page.locator('dialog[open]').getByText(words).waitFor();
    await p.tap('Close');
    await p.tap('Days');
    await p.tap(/^Day 6, Wed 7 Apr/);
    await p.page.locator('.way', { hasText: words }).waitFor();
    await p.tap('Overview');
    await p.see('Bookings that no longer fit');
    await p.shot('clashes');
    await p.tap(/^Hikari 641, The ticket is for/);
    await p.see('Your ticket: 10:00 to 12:30');
    await p.tap('Close');
    await p.tap(/^Hotel in Asakusa, Booked for 2 – 5 Apr\. Your plan says 2 – 6 Apr\./);
    await p.see('Stay in Tokyo');
  },

  async 'a booked ticket that is on no day any more can be opened from Overview, and removed'(w) {
    const p = await w.newPage();
    await p.seed([booked()]);
    await p.open('#/t/trip/overview');
    await act(p, 'moveCity', { cityId: 'kyoto', to: 0 });
    await p.tap(/^Hikari 641, .*It has no day in your plan/);
    await p.tap('Ticket details');
    await p.tap('Remove the ticket');
    await p.see('Ticket removed.');
    await p.until(async () => !await p.has(/^Hikari 641/), 'it is gone from Overview');
    assert.ok(!(await p.saved('trip')).costs.some(c => c.of.kind === 'journey'));
  },

  // ---- Facts that were guesses ----

  async 'before the time zone is known, a locked time and a ticket are kept as local time'(w) {
    w.net.answers.push([/open-meteo/, null]);
    const p = await w.newPage(), t = japan();
    for (const c of t.cities) c.tz = null;
    await p.seed([t]);
    await p.open('#/t/trip/day/d1');
    await p.tap(/^Stop 2, Ueno Park/);
    await p.page.getByLabel('Lock this time').click();
    await p.fill('Locked time', '11:00');
    await p.tap('Save');
    await p.see('Locked at 11:00');
    assert.equal((await p.saved('trip')).items.find(i => i.id === 'ueno').lock.tz, null);
    await p.tap('Close');
    await p.tap('Cities');
    await p.tap('Getting there: add a flight or train');
    await p.tap('Ticket details');
    await p.see('Local time in Bangkok');
    await p.see('Local time there');
    await p.fill('Leaves at', '08:00');
    await p.fill('Arrives at', '16:00');
    await p.tap('Save');
    await p.see('Ticket saved.');
    const { dep, arr } = (await p.saved('trip')).journeys[0].ticket;
    assert.deepEqual([dep.tz, arr.tz], ['Asia/Bangkok', null]);
  },

  async 'another name for the hotel is another place, until it is found on the map'(w) {
    const p = await w.newPage(), t = booked();
    t.stays[0].place.address = '1-2-3 Asakusa';
    await p.seed([t]);
    await p.open('#/t/trip/cities');
    await p.tap(/^Hotel in Asakusa/);
    await p.see('On the map: 1-2-3 Asakusa');
    await p.fill('Hotel or address', 'Hotel Shinjuku');
    await p.see('Not on the map. Journeys are counted from the middle of Tokyo.');
    await p.fill('Hotel or address', 'Hotel in Asakusa');
    await p.see('On the map: 1-2-3 Asakusa');
    await p.fill('Hotel or address', 'Hotel Shinjuku');
    await p.tap('Save');
    const s = async () => (await p.saved('trip')).stays[0].place;
    await p.until(async () => (await s()).name === 'Hotel Shinjuku', 'saved');
    const { lat, lon, address } = await s();
    assert.deepEqual([lat, lon, address], [null, null, null]);
  },

  async 'a bar after midnight can be locked at the time the app offers'(w) {
    const p = await w.newPage(), t = japan(), bar = t.items.find(i => i.id === 'sky');
    bar.lock = null;
    t.items.find(i => i.id === 'yanaka').mins = 645;
    await p.seed([t]);
    await p.open('#/t/trip/day/d1');
    await p.see('00:05 next day');
    await p.tap(/^Stop 4, Shibuya Sky/);
    await p.page.getByLabel('Lock this time').click();
    await p.see(/in local time, on Sat 3 Apr\./);
    await p.fill('Locked time', '23:30');
    await p.see(/in local time, on Fri 2 Apr\./);
    await p.fill('Locked time', '00:30');
    await p.tap('Save');
    await p.see('Locked at 00:30 next day');
    assert.ok(!await p.has(/late/));
    assert.deepEqual((await p.saved('trip')).items.find(i => i.id === 'sky').lock, { date: '2027-04-03', time: 30, tz: 'Asia/Tokyo', shift: 1 });
    await p.tap('Close');
    await p.see('00:30 next day');
  },

  async 'adding a place yourself without a street map says where it goes'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    let come;
    w.net.answers.push([/styles\/positron/, () => new Promise(r => { come = r; })]);
    await p.open('#/t/trip/explore');
    await p.tap('Add it myself');
    await p.fill('Name', 'Café');
    await p.tap('Save');
    await p.see('The map is still on its way. Wait a moment, then save again.');
    w.net.answers.unshift([/styles\/positron/, null]);
    come(null);
    await p.see('No street map right now, so it goes in the middle of Tokyo. You can move it later.');
    await p.tap('Save');
    await p.see('Café added to Day 1.', { exact: false });
  },

  // ---- Forms ----

  async 'a form that is open while another window changes the same thing asks first'(w) {
    const a = await w.newPage(), b = await w.newPage(), menuNotes = async p => { await p.tap('Trip menu'); await p.tap('Notes'); };
    await a.seed([japan()]);
    await a.open('#/t/trip/cities');
    await b.open('#/t/trip/cities');
    await menuNotes(b);
    await b.fill('Notes', 'from B');
    await act(a, 'setNotes', { text: 'from A' });
    await b.tap('Save');
    await b.see('Changed in another window');
    await b.shot('both-windows');
    await b.tap('Keep the other one');
    await b.until(async () => await b.page.locator('dialog[open]').count() === 0, 'closed');
    assert.equal((await b.saved('trip')).notes, 'from A');
    await menuNotes(b);
    await b.fill('Notes', 'B again');
    await act(a, 'renameTrip', { name: 'Other thing' });
    await b.tap('Save');
    await b.see('Notes saved.');
    const t = await b.saved('trip');
    assert.deepEqual([t.notes, t.name], ['B again', 'Other thing']);
    await menuNotes(b);
    await b.fill('Notes', 'mine');
    await act(a, 'setNotes', { text: 'A again' });
    await b.tap('Save');
    await b.tap('Save mine');
    await b.until(async () => (await b.saved('trip')).notes === 'mine', 'mine is saved');
  },

  async 'every other form asks too'(w) {
    const a = await w.newPage(), b = await w.newPage();
    await a.seed([booked()]);
    await a.open('#/t/trip/cities');
    await b.open('#/t/trip/cities');
    const price = { est: 1, paid: null, cur: 'THB', rate: 1, rateDate: null };
    const t = await a.saved('trip'), stay = t.stays[0], train = t.journeys[0];
    const forms = [
      [async () => { await b.tap('Days'); await b.tap('Start time and notes'); await b.fill('Notes', 'b'); }, 'saveDay', { dayId: 'd1', start: 600, notes: 'a' }],
      [async () => { await b.tap(/^Stop 2, Ueno Park/); await b.tap('Price, booking number, notes'); await b.fill('Notes', 'b'); }, 'saveDetails', { itemId: 'ueno', number: 'A', notes: 'a', cost: null }],
      [async () => { await b.tap('Close'); await b.tap('Cities'); await b.tap(/^Hotel in Asakusa/); await b.fill('Booking number', 'b'); }, 'saveStay', { ...stay, booking: booking('booked', 'a'), cost: price }],
      [async () => { await b.tap(/^Train, 10:00/); await b.tap('Ticket details'); await b.fill('Company', 'b'); }, 'saveTicket', { from: train.from, to: train.to, mode: 'train', ticket: { ...train.ticket, provider: 'a' }, cost: price }],
      [async () => { await b.tap('Close'); await b.tap('Overview'); await b.tap(/^Other, /); await b.fill('What is it for?', 'b'); }, 'saveCost', { id: 'c4', name: 'a', type: 'other', ...price }]
    ];
    for (const [open, name, args] of forms) {
      await open();
      await act(a, name, args);
      await b.tap('Save');
      await b.see('Changed in another window');
      await b.tap('Keep the other one');
      await b.until(async () => !await b.has('Changed in another window'), name + ' closed');
    }
  },

  async 'going back asks before typed words are lost, and stays on the screen'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/cities');
    await p.tap('Overview');
    await p.tap('Trip menu');
    await p.tap('Notes');
    await p.fill('Notes', 'typed');
    await inApp(p, () => history.back());
    await p.see('Close without saving?');
    await p.tap('Keep editing');
    assert.equal(await p.page.getByRole('textbox', { name: 'Notes', exact: true }).inputValue(), 'typed');
    await inApp(p, () => history.back());
    await p.see('Close without saving?');
    await inApp(p, () => history.back());
    await p.until(async () => !await p.has('Close without saving?'), 'back once more closes the question');
    await inApp(p, () => history.back());
    await p.tap('Close without saving');
    await p.until(async () => await p.page.locator('dialog[open]').count() === 0, 'closed');
    assert.match(p.page.url(), /overview$/);
    await inApp(p, () => history.back());
    await p.until(() => /cities$/.test(p.page.url()), 'the next one goes back');
    assert.equal(await p.page.locator('#app').getAttribute('data-screen'), 'cities');
  },

  async 'very long words never push a screen wider'(w) {
    const long = 'W'.repeat(120), p = await w.newPage(), t = booked();
    for (const x of [...t.cities, ...t.stays, ...t.items]) x.place.name = long;
    t.journeys[0].ticket.number = long;
    t.days[0].town = place('p-town', long, 35.7, 139.8);
    t.name = t.notes = t.days[0].notes = long;
    t.costs.at(-1).name = long;
    t.start = '2027-04-03'; // names the bookings too
    w.net.answers.push([/wikipedia/, null], [/overpass/, JSON.stringify({ elements: [{ type: 'node', id: 1, lat: 35.01, lon: 135.77, tags: { name: long, tourism: 'museum', wikidata: 'Q1' } }] })]);
    await p.seed([t]);
    const wide = () => p.page.evaluate(() => [...document.querySelectorAll('.scroll, .page, .panel-body, .top, .content, .foot')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => `${e.className}: ${e.scrollWidth} in ${e.clientWidth}`));
    const fits = async where => { await p.calm(); assert.deepEqual(await wide(), [], where); };
    for (const s of ['overview', 'cities', 'day/d1', 'day/d5', 'ideas', 'explore']) {
      await p.open('#/t/trip/' + s);
      if (s === 'explore') await p.page.locator('.found').first().waitFor();
      await fits(s);
    }
    await p.open('#/t/trip/day/d1');
    await p.page.locator('.stop-main').first().click();
    await fits('place');
    await p.tap('Close');
    await p.page.locator('.way').first().click();
    await fits('travel');
    await p.tap('Close');
    await p.tap('Trip menu');
    await fits('menu');
  }
};
