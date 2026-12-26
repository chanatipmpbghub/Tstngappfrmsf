import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../js/model/commands.js';
import { checkTrip } from '../../js/model/record.js';
import { japan, booked, booking, place, NOW } from '../fixtures/japan.mjs';

const LATER = '2026-12-27T10:00:00.000Z';
const go = (t, name, args) => { const r = run(t, name, args, LATER); assert.deepEqual(checkTrip(r.trip), [], name); return r.trip; };
const itemsOf = (t, d) => t.items.filter(i => i.dayId === d).map(i => i.id);
const item = (t, id) => t.items.find(i => i.id === id);
const price = { est: 0, paid: null, cur: 'THB', rate: 1, rateDate: null };

test('a new place gets the usual stay for its kind and joins the end of the day', () => {
  const add = category => go(japan(), 'addItem', { place: place('x', 'X', 1, 1, category), dayId: 'd2' }).items.at(-1);
  assert.deepEqual([add('Indoors').mins, add('Food').mins, add('Other').mins], [90, 60, 60]);
  assert.deepEqual([add('Food').dayId, add('Food').booking.state, add('Food').lock], ['d2', 'none', null]);
});

test('the same place can be added twice, as two separate items', () => {
  const p = place('x', 'X', 1, 1);
  const t = go(go(japan(), 'addItem', { place: p, dayId: 'd2' }), 'addItem', { place: p, dayId: 'd3' });
  assert.notEqual(t.items.at(-1).id, t.items.at(-2).id);
  assert.notEqual(t.items.at(-1).place.id, t.items.at(-2).place.id);
});

test('stay length is kept between 5 minutes and 24 hours', () => {
  assert.equal(item(go(japan(), 'setMins', { itemId: 'ueno', mins: 0 }), 'ueno').mins, 5);
  assert.equal(item(go(japan(), 'setMins', { itemId: 'ueno', mins: 9999 }), 'ueno').mins, 1440);
});

test('a place is moved to the position asked for', () => {
  assert.deepEqual(itemsOf(go(japan(), 'moveItem', { itemId: 'yanaka', dayId: 'd1', index: 1 }), 'd1'), ['senso', 'yanaka', 'ueno', 'sky']);
  assert.deepEqual(itemsOf(go(japan(), 'moveItem', { itemId: 'senso', dayId: 'd1', index: 2 }), 'd1'), ['ueno', 'yanaka', 'senso', 'sky']);
  assert.deepEqual(itemsOf(go(japan(), 'moveItem', { itemId: 'senso', dayId: 'd6', index: 1 }), 'd6'), ['kinkaku', 'senso', 'nishiki']);
  assert.deepEqual(itemsOf(go(japan(), 'moveItem', { itemId: 'senso', dayId: 'd7', index: 99 }), 'd7'), ['senso']);
});

test('moving to another day keeps the lock with its date, the booking and the notes', () => {
  const before = item(japan(), 'sky');
  assert.deepEqual(item(go(japan(), 'moveItem', { itemId: 'sky', dayId: 'd3', index: 0 }), 'sky'), { ...before, dayId: 'd3' });
});

test('moving to where it already is changes nothing', () => {
  assert.equal(run(japan(), 'moveItem', { itemId: 'ueno', dayId: 'd1', index: 1 }, LATER).same, true);
  assert.equal(run(japan(), 'nudgeItem', { itemId: 'senso', by: -1 }, LATER).same, true);
  assert.equal(run(japan(), 'nudgeItem', { itemId: 'sky', by: 1 }, LATER).same, true);
  assert.deepEqual(itemsOf(go(japan(), 'nudgeItem', { itemId: 'ueno', by: -1 }), 'd1'), ['ueno', 'senso', 'yanaka', 'sky']);
});

test('own minutes return when a pair is put back together, and belong to one way of travelling', () => {
  let t = go(japan(), 'setOwn', { from: 'senso', to: 'ueno', mode: 'walk', mins: 22 });
  t = go(t, 'moveItem', { itemId: 'ueno', dayId: 'd2', index: 0 });
  t = go(t, 'moveItem', { itemId: 'ueno', dayId: 'd1', index: 1 });
  t = go(t, 'setMode', { from: 'senso', to: 'ueno', mode: 'train' });
  assert.equal(t.journeys.length, 1);
  assert.deepEqual([t.journeys[0].mode, t.journeys[0].own], ['train', { walk: 22 }]);
  t = go(t, 'setOwn', { from: 'senso', to: 'ueno', mode: 'walk', mins: null });
  assert.deepEqual([t.journeys[0].mode, t.journeys[0].own], ['walk', {}]);
});

test('own minutes must be a sensible number', () => {
  for (const mins of [-5, 0, NaN, 3.5, 99999]) assert.throws(() => run(japan(), 'setOwn', { from: 'senso', to: 'ueno', mode: 'walk', mins }, LATER), String(mins));
  assert.throws(() => run(japan(), 'setMode', { from: 'senso', to: 'ueno', mode: 'rocket' }, LATER));
  assert.throws(() => run(japan(), 'setMode', { from: 'senso', to: 'nowhere', mode: 'walk' }, LATER));
});

test('removing a place removes its journeys and price; moving it to Ideas keeps them', () => {
  const gone = go(booked(), 'removeItem', { itemId: 'senso' });
  assert.ok(!gone.journeys.some(j => j.id === 'j2'));
  assert.ok(!go(booked(), 'removeItem', { itemId: 'sky' }).costs.some(c => c.id === 'c2'));
  const kept = go(booked(), 'moveItem', { itemId: 'sky', dayId: null, index: 0 });
  assert.ok(kept.costs.some(c => c.id === 'c2'));
  assert.equal(itemsOf(kept, null)[0], 'sky');
});

test('removing a booked place says the booking is not cancelled', () => {
  assert.match(run(booked(), 'removeItem', { itemId: 'sky' }, LATER).note, /not cancelled/);
});

test('booking and visit are separate', () => {
  const t = go(japan(), 'setBooking', { itemId: 'ueno', state: 'booked' });
  assert.deepEqual([item(t, 'ueno').booking.state, item(t, 'ueno').visit.state], ['booked', 'to-visit']);
  assert.throws(() => run(japan(), 'setBooking', { itemId: 'ueno', state: 'maybe' }, LATER));
});

test('a price can be 0, can be changed, and can be taken away', () => {
  let t = go(japan(), 'saveDetails', { itemId: 'ueno', number: 'A', notes: 'n', cost: price });
  assert.deepEqual([t.costs.length, t.costs[0].est, t.costs[0].of], [1, 0, { kind: 'item', id: 'ueno' }]);
  const id = t.costs[0].id;
  t = go(t, 'saveDetails', { itemId: 'ueno', number: 'A', notes: 'n', cost: { ...price, est: 50 } });
  assert.deepEqual([t.costs.length, t.costs[0].est, t.costs[0].id], [1, 50, id]);
  t = go(t, 'saveDetails', { itemId: 'ueno', number: 'A', notes: 'n', cost: null });
  assert.equal(t.costs.length, 0);
});

test('a price below zero is refused', () => {
  assert.throws(() => run(japan(), 'saveCost', { name: 'x', type: 'other', ...price, est: -1 }, LATER));
});

test('one stay for each city: saving again replaces it', () => {
  const args = { cityId: 'tokyo', place: place('h', 'Inn', 35.7, 139.7), booking: booking('booked'), checkIn: '2027-04-02', checkOut: '2027-04-05', inTime: 900, outTime: null, cost: { ...price, est: 10 } };
  const t = go(booked(), 'saveStay', args), s = t.stays.filter(x => x.cityId === 'tokyo');
  assert.deepEqual([s.length, s[0].id, s[0].place.name, t.costs.filter(c => c.of.id === s[0].id).length], [1, 'asakusa', 'Inn', 1]);
  assert.throws(() => run(booked(), 'saveStay', { ...args, checkOut: '2027-04-01' }, LATER), /before/);
});

test('a ticket is kept with its journey, and removed with null', () => {
  const at = (time, tz) => ({ date: '2027-04-02', time, tz });
  const ticket = { number: '', provider: '', fromStop: '', toStop: '', terminal: '', dep: at(480, 'Asia/Bangkok'), arr: at(960, 'Asia/Tokyo'), booking: booking('booked') };
  let t = go(japan(), 'saveTicket', { from: 'home:out', to: 'city:tokyo', mode: 'plane', ticket, cost: null });
  assert.deepEqual([t.journeys[0].ticket, t.journeys[0].mode], [ticket, 'plane']);
  t = go(t, 'saveTicket', { from: 'home:out', to: 'city:tokyo', mode: 'plane', ticket: null, cost: null });
  assert.equal(t.journeys[0].ticket, null);
});

test('a ticket that arrives before it leaves is refused, counting time zones', () => {
  const T = (dep, arr) => ({ from: 'home:out', to: 'city:tokyo', mode: 'plane', cost: null, ticket: { number: '', provider: '', fromStop: '', toStop: '', terminal: '', dep, arr, booking: booking() } });
  assert.throws(() => run(japan(), 'saveTicket', T({ date: '2027-04-02', time: 600, tz: 'Asia/Tokyo' }, { date: '2027-04-02', time: 540, tz: 'Asia/Tokyo' }), LATER), /before/);
  // Leaves Tokyo 17:00 and lands in Honolulu at 05:30 the same day
  go(japan(), 'saveTicket', T({ date: '2027-04-02', time: 1020, tz: 'Asia/Tokyo' }, { date: '2027-04-02', time: 330, tz: 'Pacific/Honolulu' }));
});

test('saving a route time or a time zone is not an Undo step', () => {
  assert.equal(run(japan(), 'saveRoute', { key: 'k', mins: 5, km: 1, at: LATER }, LATER).silent, true);
  assert.equal(run(japan(), 'setZone', { cityId: 'tokyo', tz: 'Asia/Seoul' }, LATER).silent, true);
});

test('a place can get a new position on the map', () => {
  const { trip, note } = run(japan(), 'setItemPosition', { itemId: 'ueno', lat: 35.7, lon: 139.7 }, NOW), i = trip.items.find(x => x.id === 'ueno');
  assert.deepEqual([i.place.lat, i.place.lon, i.place.name, note], [35.7, 139.7, 'Ueno Park', 'Ueno Park has a new position.']);
  assert.throws(() => run(japan(), 'setItemPosition', { itemId: 'ueno', lat: 'x', lon: 1 }, NOW), /position/);
});

test('the start time and notes of a day are saved in one step', () => {
  const { trip, note } = run(japan(), 'saveDay', { dayId: 'd1', start: 510, notes: 'Bring cash' }, NOW);
  assert.deepEqual([trip.days[0].start, trip.days[0].notes, note], [510, 'Bring cash', 'Day saved.']);
  assert.throws(() => run(japan(), 'saveDay', { dayId: 'd1', start: 1440, notes: '' }, NOW), /time/);
  assert.equal(run(japan(), 'saveDay', { dayId: 'd1', start: 540, notes: '' }, NOW).same, true);
});

test('a journey can be taken out of the plan again, with its price', () => {
  const t = booked(), { trip, note } = run(t, 'removeJourney', { from: 'city:hakone', to: 'city:kyoto' }, NOW);
  assert.equal(trip.journeys.some(j => j.id === 'j1') || trip.costs.some(c => c.of.id === 'j1'), false);
  assert.equal(note, 'Journey removed. Your booking for Hikari 641 is not cancelled. Do that yourself.');
  assert.equal(run(t, 'removeJourney', { from: 'home:out', to: 'city:tokyo' }, NOW).same, true);
});
