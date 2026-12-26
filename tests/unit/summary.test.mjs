import test from 'node:test';
import assert from 'node:assert/strict';
import { conflicts, newConflicts, totals, status, countdown, backupDue, tripView, furtherFromNextStop } from '../../js/schedule/summary.js';
import { run } from '../../js/model/commands.js';
import { createTrip } from '../../js/model/record.js';
import { japan, booked, booking, place, everyCommand, NOW } from '../fixtures/japan.mjs';

const LATER = '2026-12-27T10:00:00.000Z';
const go = (t, name, args) => run(t, name, args, LATER).trip;
const with_ = (f, change) => { const t = f(); change(t); return t; };

test('the sample trip with bookings has no conflict', () => assert.deepEqual(conflicts(booked()), []));

test('one more night in Tokyo names the booked hotel and train after it, with both dates', () => {
  const after = go(booked(), 'setNights', { cityId: 'tokyo', nights: 4 }), c = conflicts(after);
  assert.deepEqual(c.map(x => [x.kind, x.name, x.booked, x.plan]), [
    ['stay', 'Hotel in Asakusa', '2 – 5 Apr', '2 – 6 Apr'],
    ['stay', 'Guesthouse near Gion', '6 – 8 Apr', '7 – 9 Apr'],
    ['journey', 'Hikari 641', 'Tue 6 Apr', 'Wed 7 Apr']]);
  assert.equal(newConflicts(booked(), after).length, 3);
  assert.deepEqual(newConflicts(after, go(after, 'setBudget', { amount: 5 })), []);
});

test('a stay marked Not booked is never a conflict', () => {
  assert.ok(!conflicts(go(booked(), 'setStart', { date: '2027-05-01' })).some(c => c.name === 'Hakone Ryokan'));
});

test('a locked place on a day with another date is named', () => {
  const c = conflicts(go(japan(), 'setStart', { date: '2027-04-03' }));
  assert.deepEqual(c.map(x => [x.kind, x.name, x.booked, x.plan]), [['place', 'Shibuya Sky', 'Fri 2 Apr', 'Sat 3 Apr']]);
});

test('a booked place moved to Ideas, and a booked ticket that is no longer used, are named', () => {
  assert.deepEqual(conflicts(go(japan(), 'moveItem', { itemId: 'sky', dayId: null, index: 0 })).map(x => [x.name, x.plan]), [['Shibuya Sky', null]]);
  const c = conflicts(go(booked(), 'moveCity', { cityId: 'kyoto', to: 0 })).find(x => x.kind === 'journey');
  assert.deepEqual([c.name, c.plan], ['Hikari 641', null]);
});

test('a trip without dates has no conflicts', () => assert.deepEqual(conflicts(go(booked(), 'setStart', { date: null })), []));

test('the total uses what was paid, otherwise the estimate, in the home currency', () => {
  // ¥10,000 at 0.21 = 2,100; ticket 500 paid (900 estimated); train ¥12,000 = 2,520; insurance 2,000
  const { byType, ...sums } = totals(booked());
  assert.deepEqual(sums, { about: 7120, paid: 500, left: null, unpriced: 2 });
  assert.equal(totals(with_(booked, t => { t.budget = 7000; })).left, -120);
});

test('items without a price are counted, 0 is a price, and Not needed is not counted', () => {
  assert.equal(totals(japan()).unpriced, 4, 'three stays and Shibuya Sky');
  const free = go(japan(), 'saveDetails', { itemId: 'sky', number: '', notes: '', cost: { est: 0, paid: null, cur: 'THB', rate: 1, rateDate: null } });
  assert.equal(totals(free).unpriced, 3);
  assert.equal(totals(go(japan(), 'setBooking', { itemId: 'ueno', state: 'todo' })).unpriced, 5);
});

test('the price of a place in Ideas is not in the total', () => {
  assert.equal(totals(go(booked(), 'moveItem', { itemId: 'sky', dayId: null, index: 0 })).about, 6620);
});

test('the status follows the dates', () => {
  const s = today => status(japan(), today);
  assert.deepEqual(['2027-03-18', '2027-03-19', '2027-04-01', '2027-04-02', '2027-04-08', '2027-04-09'].map(s), ['Planning', 'Upcoming', 'Upcoming', 'Travelling', 'Travelling', 'Completed']);
  assert.equal(status(with_(japan, t => { t.start = null; }), '2027-04-02'), 'Planning');
  const early = with_(japan, t => { t.early = '2027-03-31'; });
  assert.deepEqual([status(early, '2027-03-30'), status(early, '2027-03-31'), status(early, '2027-04-09')], ['Upcoming', 'Travelling', 'Completed']);
});

test('the countdown in words', () => {
  const c = today => countdown(japan(), today);
  assert.deepEqual(['2026-12-26', '2027-04-01', '2027-04-04', '2027-04-09'].map(c), ['starts in 97 days', 'starts tomorrow', 'Day 3 of 7', null]);
  assert.equal(countdown(with_(japan, t => { t.start = null; }), '2027-04-02'), null);
  assert.equal(countdown(with_(japan, t => { t.early = '2027-04-01'; }), '2027-04-01'), 'started early');
});

test('a backup is due after 7 days with changes, 2 while travelling, never without changes', () => {
  const changed = at => with_(japan, t => { t.changed = at; });
  assert.equal(backupDue(japan(), null, '2027-01-01'), false);
  assert.equal(backupDue(japan(), null, '2027-01-02'), true);
  assert.equal(backupDue(changed('2027-01-05T10:00:00.000Z'), '2027-01-01T10:00:00.000Z', '2027-01-07'), false);
  assert.equal(backupDue(changed('2027-01-05T10:00:00.000Z'), '2027-01-01T10:00:00.000Z', '2027-01-08'), true);
  assert.equal(backupDue(changed('2027-01-01T10:00:00.000Z'), '2027-01-01T10:00:00.000Z', '2027-03-08'), false);
  assert.equal(backupDue(changed('2027-04-03T10:00:00.000Z'), '2027-04-02T10:00:00.000Z', '2027-04-04'), true);
  assert.equal(backupDue(createTrip({ name: 'x', home: 'THB', tz: 'UTC', device: '' }, NOW), null, '2027-06-01'), false, 'nothing in it yet');
});

test('the view holds everything a screen needs', () => {
  const v = tripView(booked(), '2026-12-26');
  assert.deepEqual([v.status, v.range, v.days.length, v.ideas.map(i => i.id), v.cities.map(c => [c.name, c.stay?.place.name, c.nights])], ['Planning', '2 – 8 Apr', 7, ['nezu'], [['Tokyo', 'Hotel in Asakusa', 3], ['Hakone', 'Hakone Ryokan', 1], ['Kyoto', 'Guesthouse near Gion', 2]]]);
  assert.deepEqual([v.cities[1].range, v.days[3].colour, v.days[0].cityName], ['Mon 5 – Tue 6', 1, 'Tokyo']);
});

test('a trip with no city, or no date, can still be shown', () => {
  const empty = tripView(createTrip({ name: 'x', start: '2027-04-02', home: 'THB', tz: 'UTC', device: '' }, NOW), '2026-12-26');
  assert.deepEqual([empty.range, empty.days, empty.totals.about, empty.countdown], ['2 Apr', [], 0, 'starts in 97 days']);
  assert.equal(tripView(with_(japan, t => { t.start = null; }), '2026-12-26').range, null);
});

test('after every command the dates in cities, days and range agree', () => {
  for (const [name, args] of everyCommand()) {
    if (args.id === 'c4') continue;
    const v = tripView(run(booked(), name, args, LATER).trip, '2026-12-26');
    if (!v.trip.start || !v.days.length) continue;
    for (const c of v.cities) assert.equal(v.days.find(d => d.cityId === c.id).date, c.from, name);
    assert.equal(v.cities.at(-1).to, v.days.at(-1).date, name);
    assert.equal(v.end, v.days.at(-1).date, name);
  }
});

test('two bookings with the same name are two conflicts', () => {
  const t = with_(japan, x => { x.items.push({ ...x.items.find(i => i.id === 'sky'), id: 'sky2', place: place('p44', 'Shibuya Sky', 35.6585, 139.7022), booking: booking('booked') }); });
  assert.equal(conflicts(go(t, 'setStart', { date: '2027-04-03' })).length, 2);
});

test('a new hotel much further from the first place of the next morning is named', () => {
  const t = booked(), far = structuredClone(t), near = structuredClone(t);
  Object.assign(far.stays.find(s => s.cityId === 'kyoto').place, { lat: 34.9, lon: 135.7 });
  Object.assign(near.stays.find(s => s.cityId === 'kyoto').place, { lat: 35.0, lon: 135.77 });
  assert.deepEqual(furtherFromNextStop(t, far, 'kyoto'), { km: 10, name: 'Kinkaku-ji' }); // d5 is the day of arrival, so the first morning is d6
  assert.equal(furtherFromNextStop(t, near, 'kyoto'), null);
  assert.equal(furtherFromNextStop(t, far, 'hakone'), null);
});

test('the total by type, the largest first, without places in Ideas', () => {
  assert.deepEqual(totals(booked()).byType, [{ type: 'travel', about: 2520 }, { type: 'stay', about: 2100 }, { type: 'other', about: 2000 }, { type: 'ticket', about: 500 }]);
  assert.deepEqual(totals(japan()).byType, []);
});
