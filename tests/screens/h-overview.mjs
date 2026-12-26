import assert from 'node:assert/strict';
import { createTrip } from '../../js/model/record.js';
import { japan, booked } from '../fixtures/japan.mjs';

const open = async (w, trip = booked(), settings) => { const p = await w.newPage(); await p.seed([trip], settings); await p.open('#/t/trip/overview'); return p; };
const hash = p => p.page.evaluate(() => location.hash);
const total = p => p.text('.sum');

export default {
  async 'the whole trip on one screen'(w) {
    const p = await open(w);
    await p.see('2 – 8 Apr');
    await p.see('7 days, 3 cities');
    await p.see('about ฿7,120');
    await p.see('2 items not priced');
    const colours = await p.page.locator('.pin-mark').evaluateAll(l => l.map(e => getComputedStyle(e).backgroundColor));
    assert.equal(new Set(colours).size, 3, 'one colour for each city');
    assert.equal(await p.button(/^Day \d, /).count(), 7);
    assert.match(await p.button(/^Day 1, /).getAttribute('aria-label'), /^Day 1, Tokyo, Fri 2 Apr, Senso-ji, Ueno Park, Yanaka Ginza, Shibuya Sky$/);
    await p.see('Nothing planned yet');
    await p.shot('overview');
    await p.tap(/^Day 6, /);
    await p.see('Wed 7 Apr, Kyoto');
    await p.tap('Overview');
    await p.tap('Kyoto');
    assert.equal(await hash(p), '#/t/trip/day/d5');
  },

  async 'a trip with nothing in it yet shows where to begin'(w) {
    const p = await open(w, { ...createTrip({ name: 'New', home: 'THB', tz: 'Asia/Bangkok', device: 'x' }, '2026-12-26T08:00:00.000Z'), id: 'trip' });
    await p.see('Where do you want to go?');
    await p.tap('Go to Cities');
    assert.equal(await hash(p), '#/t/trip/cities');
  },

  async 'a trip without a first day keeps its days and offers to choose one'(w) {
    const p = await open(w, { ...japan(), start: null });
    await p.see('No first day yet');
    assert.match(await p.button(/^Day 1, /).getAttribute('aria-label'), /^Day 1, Tokyo, Senso-ji/);
    await p.tap('Choose the first day');
    await p.fill('First day', '2027-04-02');
    await p.tap('Save');
    await p.see('2 – 8 Apr');
  },

  async 'a cost in yen joins the total in baht, and the budget says what is left in words'(w) {
    const p = await open(w);
    await p.tap('Set a budget');
    await p.fill('Budget for the whole trip, in THB', '8,000');
    await p.tap('Save');
    await p.see('฿880 left of ฿8,000');
    await p.tap('Add cost');
    await p.tap('Save');
    await p.see('Type the price.');
    await p.fill('What is it for?', 'Kimono');
    await p.choose('Type', 'shopping');
    await p.fill('Price', '5000');
    await p.choose('Currency', 'JPY');
    await p.see(/^About ฿1,047/);
    await p.tap('Paid');
    await p.shot('cost');
    await p.tap('Save');
    await p.see('about ฿8,167');
    await p.see('฿167 over your budget of ฿8,000');
    await p.see('฿1,547 paid so far');
    assert.match(await p.text('.costs'), /Travel\s+฿2,520\s+Stays\s+฿2,100\s+Other\s+฿2,000\s+Shopping\s+฿1,047\s+Tickets\s+฿500/);
    await p.shot('overview-over');
    await p.tap('Kimono, ฿1,047');
    assert.equal(await p.page.getByLabel('Price', { exact: true }).inputValue(), '5000');
    await p.tap('Remove this cost');
    await p.see('Cost removed.');
    await p.see('about ฿7,120');
    await p.tap('Undo');
    await p.see('about ฿8,167');
    await p.tap('Change the budget');
    await p.fill('Budget for the whole trip, in THB', '');
    await p.tap('Save');
    await p.button('Set a budget').waitFor();
  },

  async 'the menu holds what you do to a whole trip'(w) {
    const p = await open(w);
    await p.tap('Trip menu');
    const items = async () => (await p.page.locator('dialog .line').allInnerTexts()).map(t => t.split('\n')[0]);
    assert.deepEqual(await items(), ['Start trip early', 'Back up or send', 'Notes', 'Duplicate', 'Rename', 'Change first day', 'Delete']);
    await p.shot('menu');
    await p.tap('Notes');
    await p.fill('Notes', 'Bring the rail pass');
    await p.tap('Save');
    await p.see('Bring the rail pass');
    await p.tap('Trip menu');
    await p.tap('Start trip early');
    await p.see('Your trip has started.');
    await p.see('Travelling · started early');
    await p.tap('Trip menu');
    assert.deepEqual((await items()).slice(0, 2), ['Undo', 'Back up or send']);
    await p.see('Your trip has started.');
    await p.tap('Undo');
    await p.see('Planning · starts in 97 days');
    // every step can be taken back, long after its message went away
    await p.tap('Trip menu');
    await p.see('Notes saved.');
    await p.tap('Undo');
    await p.until(async () => (await p.saved('trip')).notes === '', 'the notes are gone too');
    await p.tap('Trip menu');
    assert.equal((await items())[0], 'Start trip early');
  },

  async 'changing the first day names every booking that no longer fits, before you save'(w) {
    const p = await open(w);
    await p.tap('Trip menu');
    await p.tap('Change first day');
    assert.equal(await p.has('no longer fit'), false);
    await p.fill('First day', '2027-04-03');
    await p.see('These bookings will no longer fit:');
    const list = (await p.page.locator('dialog .clash').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
    assert.deepEqual(list, ['Hotel in Asakusa Booked for 2 – 5 Apr. Your plan will say 3 – 6 Apr.', 'Guesthouse near Gion Booked for 6 – 8 Apr. Your plan will say 7 – 9 Apr.', 'Shibuya Sky Booked for Fri 2 Apr. Your plan will say Sat 3 Apr.', 'Hikari 641 The ticket is for Tue 6 Apr. Your plan will say Wed 7 Apr.']);
    await p.shot('first-day');
    assert.equal((await p.saved('trip')).start, '2027-04-02', 'nothing changed yet');
    await p.fill('First day', '2027-04-02');
    assert.equal(await p.has('no longer fit'), false);
    await p.fill('First day', '2027-04-03');
    await p.tap('Save');
    await p.see('3 – 9 Apr');
    assert.equal(await total(p), 'about ฿7,120');
  }
};
