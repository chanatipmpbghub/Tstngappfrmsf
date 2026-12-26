import test from 'node:test';
import assert from 'node:assert/strict';
import { km, routeKey, travel, travelBy } from '../../js/schedule/travel.js';
import { planDay, cityDates, dateOfDay } from '../../js/schedule/plan.js';
import { clock } from '../../js/schedule/dates.js';
import { japan, booked, booking, place } from '../fixtures/japan.mjs';

const at = (date, time, tz = 'Asia/Tokyo') => ({ date, time, tz });
const ticket = (dep, arr, state = 'booked') => ({ number: '', provider: '', fromStop: '', toStop: '', terminal: '', dep, arr, booking: booking(state) });
const ride = (from, to, more) => ({ id: from + to, from, to, mode: null, own: {}, ticket: null, ...more });
const stops = p => p.rows.filter(r => r.kind === 'stop');
const legs = p => p.rows.filter(r => r.kind === 'leg');
const times = p => stops(p).map(s => clock(s.arrive));
const with_ = change => { const t = japan(); change(t); return t; };
const hotel = { id: 's', cityId: 'tokyo', place: place('h', 'Hotel', 35.711, 139.7935), booking: booking(), checkIn: null, checkOut: null, inTime: null, outTime: null };

test('Day 1 of the sample trip', () => {
  const p = planDay(japan(), 'd1');
  assert.deepEqual(times(p), ['09:00', '10:45', '12:40', '16:40']);
  assert.deepEqual(legs(p).map(l => [l.travel.mode, l.travel.mins, l.travel.label]), [['train', 15, 'Estimate'], ['walk', 25, 'Estimate'], ['train', 40, 'Estimate']]);
  assert.deepEqual([p.number, p.date, p.title, p.travelling, p.free, p.unknown, p.leaveAt], [1, '2027-04-02', 'Tokyo', 80, 125, 0, null]);
  assert.deepEqual(stops(p).map(s => s.free), [0, 0, 0, 125]);
  assert.deepEqual([stops(p)[3].locked, stops(p)[3].late, stops(p)[3].spare], [true, 0, null]);
  assert.deepEqual(stops(p).map(s => s.n), [1, 2, 3, 4]);
});

test('a stay adds the first and last journeys, and says when to leave', () => {
  const p = planDay(with_(t => { t.stays.push(hotel); }), 'd1');
  assert.equal(times(p)[0], '09:00');
  assert.deepEqual([legs(p)[0].from, legs(p).at(-1).to], ['city:tokyo', 'city:tokyo']);
  assert.equal(p.leaveAt, 540 - legs(p)[0].travel.mins);
  assert.equal(p.rows.length, 9);
});

test('arriving late at a locked time: the lock stays, later places follow the real arrival', () => {
  const t = with_(t => { t.items.find(i => i.id === 'yanaka').mins = 225; t.items.push({ ...t.items[0], id: 'extra', place: place('e', 'Shibuya Crossing', 35.6595, 139.7005), mins: 30 }); });
  const s = stops(planDay(t, 'd1'));
  assert.deepEqual([clock(s[3].arrive), s[3].late, s[3].free, clock(s[3].leave)], ['17:05', 25, 0, '18:35']);
  assert.equal(clock(s[4].arrive), '18:40');
});

test('under 15 minutes to spare is noted, 15 is not', () => {
  const spare = mins => stops(planDay(with_(t => { t.items.find(i => i.id === 'yanaka').mins = mins; }), 'd1'))[3].spare;
  assert.deepEqual([spare(186), spare(185), spare(200)], [14, null, 0]);
});

test('free time starts at 30 minutes', () => {
  const free = mins => planDay(with_(t => { t.items.find(i => i.id === 'yanaka').mins = mins; }), 'd1').free;
  assert.deepEqual([free(171), free(170)], [0, 30]);
});

test('an unknown travel time counts as nothing, and times after it say about until the next lock', () => {
  const p = planDay(with_(t => { t.journeys.push(ride('senso', 'ueno', { mode: 'plane' })); }), 'd1');
  assert.deepEqual(stops(p).map(s => s.about), [false, true, true, false]);
  assert.deepEqual([p.unknown, times(p)[1], legs(p)[0].travel.mins, legs(p)[0].travel.label], [1, '10:30', null, 'Unknown']);
});

test('a day that changes city starts with the journey, and the first place begins after it', () => {
  const t = with_(t => { t.journeys.push(ride('city:tokyo', 'city:hakone', { mode: 'train', own: { train: 120 } })); });
  const p = planDay(t, 'd4');
  assert.deepEqual([legs(p)[0].from, legs(p)[0].to, clock(legs(p)[0].leave), clock(legs(p)[0].arrive)], ['city:tokyo', 'city:hakone', '09:00', '11:00']);
  assert.ok(stops(p)[0].arrive > 660);
  assert.equal(p.leaveAt, 540);
});

test('a ticket sets the times of its journey', () => {
  const t = with_(t => { t.journeys.push(ride('city:tokyo', 'city:hakone', { ticket: ticket(at('2027-04-05', 1080), at('2027-04-05', 1200)) })); });
  const l = legs(planDay(t, 'd4'))[0];
  assert.deepEqual([clock(l.leave), clock(l.arrive), l.travel.mins, l.travel.label, l.fixed], ['18:00', '20:00', 120, 'You entered', true]);
});

test('an overnight train shows on both days, and the second day starts after it', () => {
  const t = with_(t => { t.journeys.push(ride('city:hakone', 'city:kyoto', { ticket: ticket(at('2027-04-05', 1380), at('2027-04-06', 390)) })); });
  const first = legs(planDay(t, 'd4')).at(-1), second = legs(planDay(t, 'd5'))[0];
  assert.deepEqual([first.to, clock(first.leave), first.dayShift, clock(first.arrive), first.arriveShift], ['city:kyoto', '23:00', 0, '06:30', 1]);
  assert.deepEqual([clock(second.leave), second.dayShift, clock(second.arrive), second.arriveShift], ['23:00', -1, '06:30', 0]);
  assert.equal(times(planDay(t, 'd5'))[0], '09:00', 'sightseeing does not start at dawn');
});

test('a flight that leaves on the first evening and lands the next morning', () => {
  const t = with_(t => { t.journeys.push(ride('home:out', 'city:tokyo', { ticket: ticket(at('2027-04-02', 1435, 'Asia/Bangkok'), at('2027-04-03', 485)) })); });
  const one = planDay(t, 'd1'), two = planDay(t, 'd2');
  assert.deepEqual([one.rows.at(-1).kind, clock(one.rows.at(-1).leave), one.rows.at(-1).arriveShift], ['leg', '23:55', 1]);
  assert.deepEqual([two.rows[0].kind, clock(two.rows[0].arrive), two.rows[0].dayShift], ['leg', '08:05', -1]);
  assert.equal(two.rows[0].travel.mins, 370);
});

test('time zones: Bangkok 08:00 to Tokyo 16:00 lasts 6 hours', () => {
  const t = with_(t => { t.journeys.push(ride('home:out', 'city:tokyo', { ticket: ticket(at('2027-04-02', 480, 'Asia/Bangkok'), at('2027-04-02', 960)) })); });
  const p = planDay(t, 'd1'), l = legs(p)[0];
  assert.deepEqual([l.travel.mins, clock(l.leave), clock(l.arrive)], [360, '08:00', '16:00']);
  assert.ok(stops(p)[0].arrive > 960, 'the first place waits for the flight');
});

test('the way home ends the last day, and a tight one is noted', () => {
  const t = with_(t => {
    t.items.find(i => i.id === 'nishiki').dayId = 'd7';
    t.journeys.push(ride('city:kyoto', 'home:back', { ticket: ticket(at('2027-04-08', 600), at('2027-04-08', 960, 'Asia/Bangkok')) }));
  });
  const last = planDay(t, 'd7').rows.at(-1);
  assert.deepEqual([last.to, last.late > 0], ['home:back', true]);
});

test('a stop after midnight belongs to the next date', () => {
  const s = stops(planDay(with_(t => { t.items.find(i => i.id === 'kappa').mins = 1000; t.items.push({ ...t.items[0], id: 'late', dayId: 'd2' }); }), 'd2'));
  assert.deepEqual([s[1].dayShift, clock(s[1].arrive) < '09:00'], [1, true]);
});

test('a day trip goes to the town and back to the same hotel', () => {
  const t = with_(t => { t.stays.push(hotel); t.days[2].town = place('k', 'Kamakura', 35.3192, 139.5467); t.items.find(i => i.id === 'kappa').dayId = 'd3'; t.items.find(i => i.id === 'kappa').place = place('b', 'Great Buddha', 35.3167, 139.5358); });
  const p = planDay(t, 'd3');
  assert.deepEqual(legs(p).map(l => [l.from, l.to]), [['city:tokyo', 'town:d3'], ['town:d3', 'kappa'], ['kappa', 'town:d3'], ['town:d3', 'city:tokyo']]);
  assert.equal(p.title, 'Kamakura');
});

test('an empty day has no rows; an empty day trip shows only the way there', () => {
  assert.deepEqual(planDay(japan(), 'd3').rows, []);
  assert.deepEqual(planDay(with_(t => { t.stays.push(hotel); }), 'd3').rows, []);
  assert.equal(planDay(with_(t => { t.days[2].town = place('k', 'Kamakura', 35.3192, 139.5467); }), 'd3').rows.length, 1);
});

test('a trip with no first day has times but no dates', () => {
  const t = with_(t => { t.start = null; t.items.find(i => i.id === 'sky').lock.date = null; });
  const p = planDay(t, 'd1');
  assert.deepEqual([p.date, times(p)], [null, ['09:00', '10:45', '12:40', '16:40']]);
  assert.deepEqual(cityDates(t).map(c => c.from), [null, null, null]);
});

test('dates of cities and days', () => {
  assert.deepEqual(cityDates(japan()).map(c => [c.cityId, c.from, c.to, c.colour]), [['tokyo', '2027-04-02', '2027-04-05', 0], ['hakone', '2027-04-05', '2027-04-06', 1], ['kyoto', '2027-04-06', '2027-04-08', 2]]);
  assert.deepEqual([dateOfDay(japan(), 'd4'), dateOfDay(japan(), 'd7')], ['2027-04-05', '2027-04-08']);
});

test('moving the first day keeps a locked time and its old date', () => {
  const t = with_(t => { t.start = '2027-04-03'; });
  assert.equal(times(planDay(t, 'd1'))[3], '16:40');
  assert.equal(t.items.find(i => i.id === 'sky').lock.date, '2027-04-02');
});

test('trains and buses have an estimate up to 30 km only, airplanes never', () => {
  const far = d => with_(t => { t.items[1].place = place('f', 'Far', 35.7148 + d / 111.195, 139.7967); });
  assert.equal(travelBy(far(29.9), 'senso', 'ueno', 'train').label, 'Estimate');
  assert.equal(travelBy(far(30.2), 'senso', 'ueno', 'train').label, 'Unknown');
  assert.equal(travelBy(far(30.2), 'senso', 'ueno', 'bus').mins, null);
  assert.equal(travelBy(far(100), 'senso', 'ueno', 'car').label, 'Estimate');
  assert.equal(travelBy(japan(), 'senso', 'ueno', 'plane').label, 'Unknown');
});

test('a saved route is used, and a motorbike says it comes from the car route', () => {
  const t = japan(), [a, b] = [t.items[0].place, t.items[1].place];
  t.routes[routeKey('moto', a, b)] = { mins: 11, km: 3.2, at: '' };
  t.routes[routeKey('walk', a, b)] = { mins: 31, km: 2.5, at: '' };
  assert.deepEqual([travelBy(t, 'senso', 'ueno', 'moto').mins, travelBy(t, 'senso', 'ueno', 'moto').label], [10, 'From car route']);
  assert.deepEqual([travelBy(t, 'senso', 'ueno', 'car').mins, travelBy(t, 'senso', 'ueno', 'car').label], [10, 'Estimate']);
  assert.deepEqual([travelBy(t, 'senso', 'ueno', 'walk').mins, travelBy(t, 'senso', 'ueno', 'bike').mins], [30, 15]);
});

test('own minutes win over a route', () => {
  assert.deepEqual((({ mode, mins, label }) => [mode, mins, label])(travel(booked(), 'senso', 'ueno')), ['walk', 22, 'You entered']);
});

test('a place without a position has unknown travel', () => {
  const t = with_(t => { t.items[1].place.lat = null; t.items[1].place.lon = null; });
  assert.equal(travel(t, 'senso', 'ueno').label, 'Unknown');
  assert.equal(km(t.items[0].place, t.items[1].place), null);
});

test('on a day that changes city, places in the old city come before the journey', () => {
  const t = with_(t => {
    t.stays.push(hotel);
    t.items.find(i => i.id === 'ueno').dayId = 'd4'; // listed before the museum in Hakone
    t.journeys.push(ride('city:tokyo', 'city:hakone', { ticket: ticket(at('2027-04-05', 1080), at('2027-04-05', 1200)) }));
  });
  const p = planDay(t, 'd4');
  assert.deepEqual(p.rows.map(r => r.kind === 'stop' ? r.itemId : r.from + '>' + r.to), ['city:tokyo>ueno', 'ueno', 'ueno>city:tokyo', 'city:tokyo>city:hakone', 'city:hakone>museum', 'museum']);
  assert.deepEqual(times(p), ['09:00', clock(1200 + p.rows[4].travel.mins)]);
  assert.ok(p.rows[3].free > 300, 'the time before the train is free time');
});

test('the same without a ticket or a stay: the journey follows the last place in the old city', () => {
  const p = planDay(with_(t => { t.items.find(i => i.id === 'ueno').dayId = 'd4'; }), 'd4');
  assert.deepEqual(p.rows.map(r => r.kind === 'stop' ? r.itemId : r.from + '>' + r.to), ['ueno', 'ueno>city:tokyo', 'city:tokyo>city:hakone', 'city:hakone>museum', 'museum']);
  assert.equal(times(p)[0], '09:00');
});

test('after an overnight train every place comes after the journey', () => {
  const t = with_(t => {
    t.items.find(i => i.id === 'ueno').dayId = 'd4';
    t.journeys.push(ride('city:tokyo', 'city:hakone', { ticket: ticket(at('2027-04-04', 1380), at('2027-04-05', 390)) }));
  });
  assert.equal(planDay(t, 'd4').rows[0].to, 'city:hakone');
});
