// What the independent review of release 1 found in the sums and the commands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../js/model/commands.js';
import { checkTrip, duplicateTrip } from '../../js/model/record.js';
import { planDay } from '../../js/schedule/plan.js';
import { travel } from '../../js/schedule/travel.js';
import { conflicts, status, totals } from '../../js/schedule/summary.js';
import { clock } from '../../js/schedule/dates.js';
import { amountOf } from '../../js/ui/forms.js';
import { japan, booked, booking, place } from '../fixtures/japan.mjs';

const LATER = '2026-12-27T10:00:00.000Z';
const step = (t, name, args) => { const r = run(t, name, args, LATER); assert.deepEqual(checkTrip(r.trip), [], name); return r; };
const go = (t, name, args) => step(t, name, args).trip;
const with_ = (f, change) => { const t = f(); change(t); return t; };
const row = (t, day, id) => planDay(t, day).rows.find(r => r.itemId === id);
const at = (date, time, tz = 'Asia/Tokyo') => ({ date, time, tz });
const ticket = (dep, arr, state = 'booked', number = 'TG 1') => ({ number, provider: '', fromStop: '', toStop: '', terminal: '', dep, arr, booking: booking(state) });
const price = { est: 2520, paid: null, cur: 'THB', rate: 1, rateDate: null };

// ---- Time zones that are not known yet ----

const unknownZone = () => with_(japan, t => { t.tz = 'Asia/Bangkok'; for (const c of t.cities) c.tz = null; t.items.find(i => i.id === 'sky').lock = null; });

test('a time locked before the zone is known means the local time there, also when the zone arrives', () => {
  const before = go(unknownZone(), 'setLock', { itemId: 'ueno', lock: { date: '2027-04-02', time: 660, tz: null } }), after = go(before, 'setZone', { cityId: 'tokyo', tz: 'Asia/Tokyo' });
  for (const t of [before, after]) assert.equal(clock(row(t, 'd1', 'ueno').arrive), '11:00');
  const late = with_(() => structuredClone(after), t => { t.items.find(i => i.id === 'senso').mins = 150; });
  assert.ok(row(late, 'd1', 'ueno').late > 0, 'being late is still noticed');
});

test('a ticket typed before the zone is known gets the right length when it arrives', () => {
  const t = go(unknownZone(), 'saveTicket', { from: 'home:out', to: 'city:tokyo', mode: 'plane', ticket: ticket(at('2027-04-02', 480, 'Asia/Bangkok'), at('2027-04-02', 960, null)), cost: null });
  const known = go(t, 'setZone', { cityId: 'tokyo', tz: 'Asia/Tokyo' }), leg = planDay(known, 'd1').rows[0];
  assert.deepEqual([leg.travel.mins, clock(leg.leave), clock(leg.arrive)], [360, '08:00', '16:00']);
});

test('while a zone is not known, a ticket that arrives earlier by the clock is allowed, and one a day earlier is not', () => {
  const save = arr => step(unknownZone(), 'saveTicket', { from: 'home:out', to: 'city:tokyo', mode: 'plane', ticket: ticket(at('2027-04-02', 600, 'Asia/Bangkok'), { ...arr, tz: null }), cost: null });
  save({ date: '2027-04-01', time: 1320 });
  assert.throws(() => save({ date: '2027-03-30', time: 1320 }), /arrives before it leaves/);
});

// ---- Tickets without dates ----

test('a flight typed before the first day is chosen lasts as long as it really does, and gets its dates with the first day', () => {
  let t = go(with_(japan, x => { x.start = null; x.items.find(i => i.id === 'sky').lock.date = null; }), 'saveTicket', { from: 'home:out', to: 'city:tokyo', mode: 'plane', ticket: ticket(at(null, 480, 'Asia/Bangkok'), at(null, 960)), cost: null });
  assert.equal(travel(t, 'home:out', 'city:tokyo').mins, 360);
  t = go(t, 'setStart', { date: '2027-04-02' });
  const { dep, arr } = t.journeys[0].ticket;
  assert.deepEqual([dep.date, arr.date], ['2027-04-02', '2027-04-02']);
  assert.deepEqual([planDay(t, 'd1').rows[0].leave, planDay(t, 'd1').rows[0].arrive], [480, 960]);
  assert.deepEqual(conflicts(go(t, 'setStart', { date: '2027-04-03' })).filter(c => c.kind === 'journey').map(c => [c.booked, c.plan]), [['Fri 2 Apr', 'Sat 3 Apr']]);
});

test('a night flight without dates leaves the day before the first day', () => {
  let t = go(with_(japan, x => { x.start = null; }), 'saveTicket', { from: 'home:out', to: 'city:tokyo', mode: 'plane', ticket: ticket(at(null, 1435, 'Asia/Bangkok'), at(null, 485)), cost: null });
  t = go(t, 'setStart', { date: '2027-04-02' });
  assert.deepEqual([t.journeys[0].ticket.dep.date, t.journeys[0].ticket.arr.date], ['2027-04-01', '2027-04-02']);
});

// ---- After midnight ----

test('a place locked after midnight belongs to the night of its day', () => {
  const night = lock => with_(japan, t => { const i = t.items.find(x => x.id === 'sky'); i.lock = lock; t.items.find(x => x.id === 'yanaka').mins = 600; });
  const t = night({ date: '2027-04-03', time: 15, tz: 'Asia/Tokyo', shift: 1 }), r = row(t, 'd1', 'sky');
  assert.deepEqual(checkTrip(t), []);
  assert.deepEqual([clock(r.arrive), r.dayShift, r.late], ['00:15', 1, 0]);
  assert.deepEqual(conflicts(t), []);
  assert.deepEqual(conflicts(go(t, 'setStart', { date: '2027-04-03' })).map(c => [c.booked, c.plan]), [['Sat 3 Apr', 'Sun 4 Apr']]);
  assert.equal(go(night({ date: null, time: 15, tz: 'Asia/Tokyo', shift: 1 }), 'setLock', { itemId: 'sky', lock: { date: '2027-04-03', time: 30, tz: null, shift: 1 } }).items.find(i => i.id === 'sky').lock.shift, 1);
  const undated = with_(() => t, x => { x.start = null; x.items.find(i => i.id === 'sky').lock.date = null; });
  assert.equal(go(undated, 'setStart', { date: '2027-04-02' }).items.find(i => i.id === 'sky').lock.date, '2027-04-03');
});

// ---- Days that disappear ----

const noted = (day, more) => with_(japan, t => { Object.assign(t.days.find(d => d.id === day), more); });

test('one night less: the notes of the final day move to the new final day, and the message says so', () => {
  const { trip, note } = step(noted('d7', { notes: 'Taxi 06:10, code 4471' }), 'setNights', { cityId: 'kyoto', nights: 1 });
  assert.equal(trip.days.at(-1).notes, 'Taxi 06:10, code 4471');
  assert.equal(note, 'Kyoto: 1 night. The notes of the last day are on Day 6.');
});

test('notes that are already on the new final day stay above', () => {
  const t = noted('d7', { notes: 'Taxi' });
  t.days.find(d => d.id === 'd6').notes = 'Pack';
  assert.equal(go(t, 'setNights', { cityId: 'kyoto', nights: 1 }).days.at(-1).notes, 'Pack\nTaxi');
});

test('a city added at the end takes over the notes and start time of the old final day', () => {
  const { trip, note } = step(noted('d7', { notes: 'Taxi 06:10', start: 360 }), 'addCity', { place: place('p', 'Kobe', 34.69, 135.19) });
  assert.deepEqual([trip.days.at(-1).notes, trip.days.at(-1).start], ['Taxi 06:10', 360]);
  assert.match(note, /The notes of the last day are on Day 8\./);
});

test('notes of a removed day in the middle go to the notes of the trip', () => {
  const t = noted('d3', { notes: 'Buy tickets' });
  t.notes = 'Visa';
  const { trip, note } = step(t, 'setNights', { cityId: 'tokyo', nights: 2 });
  assert.equal(trip.notes, 'Visa\nTokyo, Day 3: Buy tickets');
  assert.match(note, /The notes of Day 3 are in the notes of the trip\./);
});

test('removing a city keeps the notes of its days, and a day trip that goes is named', () => {
  const t = noted('d4', { notes: 'Onsen', town: place('p-od', 'Odawara', 35.25, 139.15) }), { trip, note } = step(t, 'removeCity', { cityId: 'hakone' });
  assert.equal(trip.notes, 'Hakone, Day 4: Onsen');
  assert.match(note, /The day trip to Odawara is gone\./);
});

test('making a city a day trip names the day trip it replaces, and does not hand on its times', () => {
  const t = noted('d4', { town: place('p-od', 'Odawara', 35.25, 139.15) });
  t.journeys.push({ id: 'jx', from: 'city:hakone', to: 'town:d4', mode: 'train', own: { train: 15 }, ticket: null });
  const { trip, note } = step(t, 'cityToDayTrip', { cityId: 'hakone' });
  assert.match(note, /The day trip to Odawara is gone\./);
  assert.ok(!trip.journeys.some(j => j.to === 'town:d4'));
});

// ---- Another hotel ----

const stay = (name, lat, lon) => ({ cityId: 'tokyo', place: { name, lat, lon, source: 'typed' }, booking: booking('todo'), checkIn: null, checkOut: null, cost: null });

test('own minutes to and from a hotel do not count for another hotel', () => {
  const near = go(go(japan(), 'saveStay', stay('Hotel in Asakusa', 35.711, 139.7935)), 'setOwn', { from: 'city:tokyo', to: 'senso', mode: 'walk', mins: 7 });
  const long = go(near, 'setOwn', { from: 'city:tokyo', to: 'city:hakone', mode: 'train', mins: 95 });
  const { trip, note } = step(long, 'saveStay', stay('Hotel Shinjuku', 35.69, 139.70));
  assert.equal(travel(trip, 'city:tokyo', 'senso').label, 'Estimate');
  assert.match(note, /The times you typed to and from the old hotel are gone\./);
  assert.equal(travel(trip, 'city:tokyo', 'city:hakone').mins, 95, 'the way to the next city stays');
  assert.equal(travel(go(long, 'saveStay', { ...stay('Hotel in Asakusa', 35.711, 139.7935), booking: booking('booked') }), 'city:tokyo', 'senso').mins, 7, 'booking the same hotel keeps them');
  assert.equal(travel(go(long, 'removeStay', { cityId: 'tokyo' }), 'city:tokyo', 'senso').label, 'Estimate');
});

// ---- Bookings and costs of journeys that left the plan ----

const reordered = state => go(with_(booked, t => { const j = t.journeys[0]; j.ticket.booking.state = state; }), 'moveCity', { cityId: 'kyoto', to: 0 });

test('a booked ticket that is on no day is named, also without dates', () => {
  assert.deepEqual(conflicts(reordered('booked')).filter(c => c.kind === 'journey').map(c => [c.name, c.booked, c.plan]), [['Hikari 641', 'Tue 6 Apr', null]]);
  const undated = with_(booked, t => { t.start = null; Object.assign(t.journeys[0].ticket, { dep: null, arr: null }); });
  assert.deepEqual(conflicts(undated), []);
  assert.deepEqual(conflicts(go(undated, 'moveCity', { cityId: 'kyoto', to: 0 })).map(c => [c.name, c.booked, c.plan]), [['Hikari 641', null, null]]);
});

test('the price of a journey that is on no day counts only when it is booked or paid', () => {
  const travelling = t => totals(t).byType.find(x => x.type === 'travel')?.about ?? 0;
  assert.deepEqual([travelling(booked()), travelling(reordered('todo')), travelling(reordered('booked'))], [2520, 0, 2520]);
  const paid = with_(() => reordered('todo'), t => { t.costs.find(c => c.id === 'c3').paid = 12000; });
  assert.equal(travelling(paid), 2520);
  assert.equal(conflicts(paid).filter(c => c.kind === 'journey').length, 1, 'and it can be found');
  const unpriced = t => totals(t).unpriced, without = t => with_(() => t, x => { x.costs = x.costs.filter(c => c.id !== 'c3'); });
  assert.equal(unpriced(without(reordered('todo'))), unpriced(without(booked())) - 1);
});

test('an overnight train counts as that night, so a hotel booked until the evening fits', () => {
  const t = with_(booked, x => {
    x.stays[0].checkOut = '2027-04-04';
    x.journeys.push({ id: 'jn', from: 'city:tokyo', to: 'city:hakone', mode: 'train', own: {}, ticket: ticket(at('2027-04-04', 1380), at('2027-04-05', 420)) });
  });
  assert.deepEqual(conflicts(t), []);
  t.stays[0].checkOut = '2027-04-03';
  assert.equal(conflicts(t).length, 1);
});

// ---- Small things that showed something wrong ----

test('started early belongs to one first day: not to a copy, and not to another date', () => {
  const t = go(japan(), 'startEarly', { today: '2027-03-31' });
  assert.equal(status(t, '2027-03-31'), 'Travelling');
  assert.equal(duplicateTrip(t, 'Copy', LATER).early, null);
  assert.equal(go(t, 'setStart', { date: '2028-04-02' }).early, null);
});

test('a comma in an amount: thousands, or a decimal', () => {
  const read = v => amountOf({ value: v });
  assert.deepEqual(['0,209', '1,500', '12,500,000', '1500.50', '1500,5', '1 500', '1,500.25', ''].map(read), [0.209, 1500, 12500000, 1500.5, 1500.5, 1500, 1500.25, null]);
  assert.throws(() => read('12 abc'), /must be a number/);
});
