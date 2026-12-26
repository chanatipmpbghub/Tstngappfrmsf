import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, run } from '../../js/model/commands.js';
import { createTrip, checkTrip } from '../../js/model/record.js';
import { History } from '../../js/model/history.js';
import { japan, booked, everyCommand, place, NOW } from '../fixtures/japan.mjs';

const LATER = '2026-12-27T10:00:00.000Z';
const go = (t, name, args) => { const r = run(t, name, args, LATER); assert.deepEqual(checkTrip(r.trip), [], name); return r.trip; };
const daysOf = (t, c) => t.days.filter(d => d.cityId === c).map(d => d.id);
const itemsOf = (t, d) => t.items.filter(i => i.dayId === d).map(i => i.id);
const nights = t => t.cities.map(c => [c.id, c.nights]);

test('a new trip is empty and sound', () => {
  const t = createTrip({ name: 'Nan', start: null, home: 'THB', tz: 'Asia/Bangkok', device: 'x' }, NOW);
  assert.deepEqual(checkTrip(t), []);
  assert.deepEqual([t.name, t.start, t.cities, t.days, t.changed], ['Nan', null, [], [], NOW]);
});

test('the first city gets one night and two days', () => {
  const t = go(createTrip({ name: 'Nan', start: null, home: 'THB', tz: 'Asia/Bangkok', device: 'x' }, NOW), 'addCity', { place: place('p', 'Nan', 18.78, 100.78) });
  assert.equal(t.cities[0].nights, 1);
  assert.equal(t.cities[0].tz, null);
  assert.equal(t.days.length, 2);
});

test('adding a city moves the final day to it, and keeps places planned on the old final day in Ideas', () => {
  const start = go(japan(), 'moveItem', { itemId: 'nezu', dayId: 'd7', index: 0 });
  const t = go(start, 'addCity', { place: place('p', 'Kobe', 34.69, 135.19) });
  assert.deepEqual(daysOf(t, 'kyoto'), ['d5', 'd6']);
  assert.equal(t.days.length, 8);
  assert.ok(itemsOf(t, null).includes('nezu'));
});

test('adding a night adds a day at the end of that city, and other cities keep their places', () => {
  const t = go(japan(), 'setNights', { cityId: 'tokyo', nights: 4 });
  assert.equal(daysOf(t, 'tokyo').length, 4);
  assert.deepEqual(daysOf(t, 'tokyo').slice(0, 3), ['d1', 'd2', 'd3']);
  assert.deepEqual(itemsOf(t, 'd4'), ['museum']);
  assert.equal(t.days.length, 8);
  assert.equal(t.days[4].id, 'd4');
});

test('removing nights moves the places of removed days to Ideas', () => {
  const r = run(japan(), 'setNights', { cityId: 'tokyo', nights: 1 }, LATER);
  assert.deepEqual(daysOf(r.trip, 'tokyo'), ['d1']);
  assert.deepEqual(itemsOf(r.trip, null).sort(), ['kappa', 'nezu']);
  assert.match(r.note, /Kappabashi Street is in Ideas/);
});

test('the last city always has the final day too', () => {
  const t = go(japan(), 'setNights', { cityId: 'kyoto', nights: 1 });
  assert.deepEqual(daysOf(t, 'kyoto'), ['d5', 'd6']);
});

test('fewer than one night, or a broken number, is refused', () => {
  for (const n of [0, -1, 1.5, NaN, '2']) assert.throws(() => run(japan(), 'setNights', { cityId: 'tokyo', nights: n }, LATER), String(n));
});

test('Hakone to a day trip: Tokyo has four nights, the trip still has seven days', () => {
  const t = go(booked(), 'cityToDayTrip', { cityId: 'hakone' });
  assert.deepEqual(nights(t), [['tokyo', 4], ['kyoto', 2]]);
  assert.deepEqual(t.days.map(d => d.id), ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7']);
  const d = t.days[3];
  assert.deepEqual([d.cityId, d.town.name, itemsOf(t, 'd4')], ['tokyo', 'Hakone', ['museum']]);
  assert.ok(!t.stays.some(s => s.cityId === 'hakone'));
  assert.ok(!t.journeys.some(j => j.from === 'city:hakone'));
});

test('the last city to a day trip: the city before it takes the final day', () => {
  let t = go(japan(), 'setNights', { cityId: 'kyoto', nights: 1 });
  t = go(t, 'cityToDayTrip', { cityId: 'kyoto' });
  assert.deepEqual(nights(t), [['tokyo', 3], ['hakone', 2]]);
  assert.deepEqual(daysOf(t, 'hakone'), ['d4', 'd5', 'd6']);
  assert.equal(t.days.find(d => d.id === 'd5').town.name, 'Kyoto');
  assert.equal(t.days.find(d => d.id === 'd6').town, null);
  assert.deepEqual(itemsOf(t, 'd6'), ['kinkaku', 'nishiki']);
});

test('a day trip is refused for the first city and for a city with more nights', () => {
  const one = go(japan(), 'setNights', { cityId: 'tokyo', nights: 1 });
  assert.throws(() => run(one, 'cityToDayTrip', { cityId: 'tokyo' }, LATER));
  assert.throws(() => run(japan(), 'cityToDayTrip', { cityId: 'kyoto' }, LATER));
});

test('removing a city keeps its places in Ideas and removes its days, stay, price and journeys', () => {
  const r = run(booked(), 'removeCity', { cityId: 'hakone' }, LATER), t = r.trip;
  assert.deepEqual(checkTrip(t), []);
  assert.ok(itemsOf(t, null).includes('museum'));
  assert.deepEqual([t.stays.length, t.journeys.map(j => j.id), t.costs.map(c => c.id)], [2, ['j2'], ['c1', 'c2', 'c4']]);
  assert.match(r.note, /booking/i, 'names the booked train that went with it');
});

test('removing the last city gives the final day to the new last city', () => {
  const t = go(japan(), 'removeCity', { cityId: 'kyoto' });
  assert.equal(daysOf(t, 'hakone').length, 2);
  assert.equal(t.days.length, 5);
});

test('removing the only city leaves its places in Ideas', () => {
  let t = go(japan(), 'removeCity', { cityId: 'kyoto' });
  t = go(go(t, 'removeCity', { cityId: 'hakone' }), 'removeCity', { cityId: 'tokyo' });
  assert.deepEqual([t.cities.length, t.days.length, itemsOf(t, null).length], [0, 0, 10]);
});

test('moving the last city first loses no place', () => {
  const t = go(japan(), 'moveCity', { cityId: 'kyoto', to: 0 });
  assert.deepEqual(t.cities.map(c => c.id), ['kyoto', 'tokyo', 'hakone']);
  assert.deepEqual(t.days.map(d => d.cityId), ['kyoto', 'kyoto', 'tokyo', 'tokyo', 'tokyo', 'hakone', 'hakone']);
  assert.equal(t.items.length, 10);
});

test('a first date gives locks without a date their day', () => {
  let t = { ...japan(), start: null };
  t.items.find(i => i.id === 'sky').lock.date = null;
  t = go(t, 'setStart', { date: '2027-05-01' });
  assert.equal(t.items.find(i => i.id === 'sky').lock.date, '2027-05-01');
});

test('a new first day does not change dates printed on bookings', () => {
  const t = go(booked(), 'setStart', { date: '2027-04-03' });
  assert.equal(t.items.find(i => i.id === 'sky').lock.date, '2027-04-02');
  assert.equal(t.stays[0].checkIn, '2027-04-02');
  assert.equal(t.journeys[0].ticket.dep.date, '2027-04-06');
});

test('an empty or blank name is refused', () => {
  assert.throws(() => run(japan(), 'renameTrip', { name: '   ' }, LATER));
  assert.equal(go(japan(), 'renameTrip', { name: '  Nan ' }).name, 'Nan');
});

test('an unknown command, city or place is refused', () => {
  assert.throws(() => run(japan(), 'explode', {}, LATER), /Unknown command/);
  assert.throws(() => run(japan(), 'constructor', {}, LATER), /Unknown command/);
  assert.throws(() => run(japan(), 'removeCity', { cityId: 'x' }, LATER));
  assert.throws(() => run(japan(), 'setMins', { itemId: 'x', mins: 5 }, LATER));
});

test('the list used below has every command', () => {
  assert.deepEqual([...new Set(everyCommand().map(c => c[0]))].sort(), Object.keys(COMMANDS).sort());
});

test('after every command: the record is sound, the input is untouched, one Undo returns the same record', () => {
  for (const start of [japan, booked]) for (const [name, args] of everyCommand()) {
    if (start === japan && (args.id === 'c4')) continue;
    const before = start(), copy = structuredClone(before), said = structuredClone(args);
    const r = run(before, name, args, LATER);
    assert.deepEqual(before, copy, name + ' changed its input');
    assert.deepEqual(args, said, name + ' changed its arguments');
    assert.deepEqual(checkTrip(r.trip), [], name);
    if (r.same) { assert.equal(r.trip, before); continue; }
    assert.equal(r.trip.changed, LATER, name);
    if (r.silent) continue;
    assert.ok(r.note, name + ' says nothing');
    const h = new History();
    h.push(before, r.note);
    assert.deepEqual(h.undo(r.trip), copy, name);
    assert.equal(h.canUndo, false);
  }
});

test('Undo keeps the last 50 steps, and keeps route times learned since', () => {
  const h = new History();
  let t = japan();
  for (let i = 1; i <= 51; i++) { const r = run(t, 'setBudget', { amount: i }, LATER); h.push(t, r.note); t = r.trip; }
  t = run(t, 'saveRoute', { key: 'k', mins: 5, km: 1, at: LATER }, LATER).trip;
  let n = 0;
  while (h.canUndo) { t = h.undo(t); n++; }
  assert.deepEqual([n, t.budget, Object.keys(t.routes)], [50, 1, ['k']]);
  assert.equal(h.undo(t), null);
});

test('checkTrip finds what is wrong', () => {
  const bad = change => { const t = booked(); change(t); return checkTrip(t).length > 0; };
  assert.ok(bad(t => { t.items[0].dayId = 'nowhere'; }), 'unknown day');
  assert.ok(bad(t => { t.days[0].cityId = 'nowhere'; }), 'unknown city');
  assert.ok(bad(t => { t.days.pop(); }), 'too few days');
  assert.ok(bad(t => { t.items[1].id = t.items[0].id; }), 'the same ID twice');
  assert.ok(bad(t => { t.journeys[0].to = 'city:nowhere'; }), 'journey to nowhere');
  assert.ok(bad(t => { t.costs[0].of.id = 'nowhere'; }), 'price of nothing');
  assert.ok(bad(t => { t.costs[0].rate = 0; }), 'no exchange rate');
  assert.ok(bad(t => { t.name = { html: 'x' }; }), 'name is not text');
  assert.ok(bad(t => { t.start = '2027-02-30'; }), 'a date that does not exist');
  assert.ok(bad(t => { t.items[0].place.lat = 900; }), 'position off the earth');
  assert.ok(bad(t => { delete t.items[0].booking; }), 'missing part');
  assert.ok(bad(t => { t.items = 'x'; }), 'not a list');
  assert.ok(bad(t => { t.items[0] = null; }), 'an empty entry');
  assert.ok(checkTrip(null).length > 0);
});

test('a removed day takes the journey to its day trip with it, and names a booked one', () => {
  let t = go(japan(), 'addDayTrip', { dayId: 'd7', place: place('n', 'Nara', 34.68, 135.8) });
  const ticket = { number: 'Kintetsu 1', provider: '', fromStop: '', toStop: '', terminal: '', dep: null, arr: null, booking: { state: 'booked', number: '', provider: '', link: '' } };
  t = go(t, 'saveTicket', { from: 'city:kyoto', to: 'town:d7', mode: 'train', ticket, cost: null });
  for (const [name, args] of [['addCity', { place: place('k', 'Kobe', 34.7, 135.2) }], ['setNights', { cityId: 'kyoto', nights: 1 }], ['moveCity', { cityId: 'kyoto', to: 0 }]]) {
    const r = run(t, name, args, LATER);
    assert.deepEqual([checkTrip(r.trip), r.trip.journeys.length], [[], 0], name);
    assert.match(r.note, /Kintetsu 1 is not cancelled/, name);
  }
});

test('a city typed without a position can be found on the map later, and keeps its places', () => {
  const t = japan(), { trip, note } = run(t, 'setCityPlace', { cityId: 'kyoto', place: { name: 'Kyoto', lat: 35.01, lon: 135.76, source: 'photon' } }, NOW), c = trip.cities[2];
  assert.deepEqual([c.id, c.place.id, c.place.lat, c.tz, note], ['kyoto', 'p-kyoto', 35.01, null, 'Kyoto is on the map now.']);
  assert.equal(trip.items.length, t.items.length);
});
