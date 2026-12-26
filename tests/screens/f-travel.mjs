import assert from 'node:assert/strict';
import { japan, booked } from '../fixtures/japan.mjs';
import { offline } from './d-cities.mjs';

const open = async (w, trip = japan(), route = 'day/d1') => { const p = await w.newPage(); await p.seed([trip]); await p.open(`#/t/${trip.id}/${route}`); return p; };
const times = p => p.page.locator('.stop .time').allInnerTexts();
const ways = async p => Object.fromEntries((await p.page.locator('dialog[open] .mode').evaluateAll(l => l.map(e => [e.querySelector('b').innerText, e.querySelector('.mode-time').innerText.replace(/\s+/g, ' ')]))));
const routes = w => w.net.asked.filter(u => /valhalla/.test(u)).map(u => /costing":"(\w+)/.exec(u)[1]);

export default {
  async 'seven ways, each with a time and an honest label'(w) {
    const p = await open(w);
    await p.tap('Train, about 40 min');
    await p.see('Yanaka Ginza to Shibuya Sky');
    await p.until(async () => routes(w).length === 3, 'three routes are asked', 9000);
    await p.until(async () => Object.keys((await p.saved('trip')).routes).length === 3, 'the routes are saved in the trip');
    assert.deepEqual(await ways(p), { Train: '40 min Estimate', Bus: '1 h Estimate', Car: '30 min Estimate', Motorbike: '30 min From car route', Bicycle: '30 min Estimate', Walk: '30 min Estimate', Airplane: 'Unknown Check a map' });
    assert.deepEqual(routes(w).sort(), ['auto', 'bicycle', 'pedestrian']);
    await p.shot('travel');
    // nothing is asked twice, and the times stay without internet
    await p.tap('Close');
    await offline(p);
    await p.tap('Train, about 40 min');
    assert.equal((await ways(p)).Car, '30 min Estimate');
    assert.equal(routes(w).length, 3);
    assert.equal(await p.page.evaluate(async () => (await import('/js/app.js')).app.canUndo), false, 'saving a route is not an Undo step');
  },

  async 'choosing another way changes later times'(w) {
    const p = await open(w);
    await p.tap('Train, about 15 min');
    await p.tap(/^Airplane/);
    assert.equal((await times(p))[1], 'about 10:30');
    assert.equal(await p.button(/^Airplane/).last().getAttribute('aria-pressed'), 'true');
    await p.tap('Undo');
    assert.equal((await times(p))[1], '10:45');
  },

  async 'your own minutes win over every estimate'(w) {
    let answer;
    w.net.answers.push([/valhalla/, () => new Promise(r => { answer = r; })]);
    const p = await open(w);
    await p.tap('Walk, about 25 min');
    await p.tap('Type my own minutes');
    await p.fill('Minutes', '22');
    await p.tap('Save');
    await p.see('You entered');
    assert.equal((await ways(p)).Walk, '22 min You entered');
    await p.until(() => answer, 'a route is asked');
    answer('{"trip":{"summary":{"time":7200,"length":9}}}');
    await p.until(async () => Object.keys((await p.saved('trip')).routes).length > 0, 'the route arrived');
    assert.equal((await ways(p)).Walk, '22 min You entered');
    await p.tap('Close');
    assert.equal((await times(p))[2], '12:37');
    await p.tap('Walk, 22 min, you entered');
    await p.tap('You entered 22 min');
    await p.fill('Minutes', '0');
    await p.tap('Save');
    await p.see('Type how long it takes.');
    await p.tap('Back to the estimate');
    await p.until(async () => /Estimate/.test((await ways(p)).Walk), 'the estimate is back');
  },

  async 'far journeys: bus and train are unknown, with links to both map apps'(w) {
    const p = await open(w, japan(), 'cities');
    await p.tap('Train, time unknown');
    const all = await ways(p);
    assert.deepEqual([all.Train, all.Bus, all.Airplane], Array(3).fill('Unknown Check a map'));
    const google = await p.button('Google Maps').getAttribute('href'), apple = await p.button('Apple Maps').getAttribute('href');
    assert.match(google, /origin=35\.6812%2C139\.7671&destination=35\.2324%2C139\.1069&travelmode=transit$/);
    assert.match(apple, /dirflg=r$/);
    assert.equal(await p.button('Google Maps').getAttribute('target'), '_blank');
  },

  async 'the ticket form fixes the times, says whose local time it is, and refuses the impossible'(w) {
    const p = await open(w, japan(), 'cities');
    await p.tap('Train, time unknown', 1);
    await p.tap('Ticket details');
    await p.see('Hakone to Kyoto');
    await p.fill('Company', 'JR');
    await p.fill('Train or flight number', 'Hikari 641');
    assert.equal(await p.page.getByLabel('Leaves on').inputValue(), '2027-04-06');
    await p.fill('Leaves at', '18:00');
    await p.tap('Save');
    await p.see('Type both times, or neither.');
    await p.fill('Arrives at', '17:00');
    await p.tap('Save');
    await p.see('It arrives before it leaves');
    await p.fill('Arrives at', '20:00');
    await p.see('Local time in Tokyo');
    await p.fill('Price', '12000');
    await p.tap('Booked');
    await p.shot('ticket');
    await p.tap('Save');
    await p.see('Ticket saved.');
    await p.see('Your ticket: 18:00 to 20:00');
    await p.tap('Close');
    await p.see('Train, 18:00 to 20:00');
    const j = (await p.saved('trip')).journeys[0];
    assert.deepEqual([j.ticket.dep, j.ticket.arr, j.ticket.booking.state, j.ticket.number], [{ date: '2027-04-06', time: 1080, tz: 'Asia/Tokyo' }, { date: '2027-04-06', time: 1200, tz: 'Asia/Tokyo' }, 'booked', 'Hikari 641']);
    // Cancel changes nothing
    await p.tap('Train, 18:00 to 20:00');
    await p.tap('Ticket details');
    await p.fill('Company', 'x');
    await p.tap('Cancel');
    assert.equal((await p.saved('trip')).journeys[0].ticket.provider, 'JR');
    await p.tap('Ticket details');
    await p.tap('Remove the ticket');
    await p.until(async () => (await p.saved('trip')).journeys[0].ticket === null, 'the ticket is gone');
  },

  async 'a night flight there shows on the day it leaves and the day it lands'(w) {
    const p = await open(w, japan(), 'cities');
    await p.tap('Getting there: add a flight or train');
    await p.see('Home to Tokyo');
    await p.tap('Ticket details');
    await p.see('Local time in Bangkok');
    await p.fill('Leaves on', '2027-04-02');
    await p.fill('Leaves at', '23:55');
    await p.fill('Arrives on', '2027-04-03');
    await p.fill('Arrives at', '08:05');
    await p.tap('Save');
    await p.tap('Close');
    await p.see('Getting there: Airplane, 23:55 to 08:05');
    await p.tap('Days');
    await p.see('Airplane, 23:55 to 08:05 next day');
    await p.tap(/^Day 2, /);
    await p.see('Airplane, left 23:55 the day before, arrives 08:05');
    await p.tap('Cities');
    await p.tap(/^Getting there/);
    await p.tap('Remove this journey');
    await p.see('Getting there: add a flight or train');
  },

  async 'the way home can be chosen too'(w) {
    const p = await open(w, booked(), 'cities');
    await p.tap('Getting home: add a flight or train');
    await p.tap(/^Train/);
    await p.tap('Close');
    await p.see('Getting home: Train, time unknown');
    await p.tap('Days');
    await p.tap(/^Day 7/);
    await p.see('Train, time unknown');
  },

  async 'a place opens in both map apps, your favourite first'(w) {
    const p = await w.newPage();
    await p.seed([japan()], { mapApp: 'apple' });
    await p.open('#/t/trip/day/d1');
    await p.page.locator('.stop', { hasText: 'Senso-ji' }).getByRole('button').click();
    assert.deepEqual(await p.page.locator('dialog a').allInnerTexts(), ['Apple Maps', 'Google Maps']);
    assert.match(await p.button('Apple Maps').getAttribute('href'), /^https:\/\/maps\.apple\.com\/\?q=Senso-ji&ll=/);
  }
};
