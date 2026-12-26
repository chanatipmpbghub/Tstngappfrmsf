// Turns the trip record into dates and into the times of one day. Nothing here is stored.
import { addDays, daysBetween, fromUtc, toUtc } from './dates.js';
import { NO_DATE, endpoint, journeyOf, km, ticketMins, ticketOf, travel, zoneOfCity } from './travel.js';

const FREE_FROM = 30;    // minutes: shorter gaps are not worth calling free time
const NIGHT_UNTIL = 300; // 05:00
const TIGHT_UNDER = 15;  // minutes to spare before a locked time

export function dateOfDay(trip, dayId) {
  return trip.start && addDays(trip.start, trip.days.findIndex(d => d.id === dayId));
}

export function cityDates(trip) {
  let n = 0;
  return trip.cities.map((c, i) => {
    const from = trip.start && addDays(trip.start, n);
    n += c.nights;
    return { cityId: c.id, from, to: from && addDays(from, c.nights), colour: i % 3 };
  });
}

/** The journey that brings you to a city, as [from, to], or null when there is none. */
export function wayInto(trip, cityIndex) {
  const to = 'city:' + trip.cities[cityIndex].id;
  if (cityIndex > 0) return ['city:' + trip.cities[cityIndex - 1].id, to];
  return journeyOf(trip, 'home:out', to) && ['home:out', to];
}

const wayHome = trip => { const from = 'city:' + trip.cities.at(-1).id; return journeyOf(trip, from, 'home:back') && [from, 'home:back']; };

/**
 * The moments printed on a ticket. If its dates do not match the day it is needed on,
 * its times are used on that day (summary.js reports the difference).
 */
function ticketMoments(trip, [from, to], date, anchor) {
  const ticket = ticketOf(trip, journeyOf(trip, from, to)), mins = ticketMins(ticket);
  if (mins === null) return null;
  const { dep, arr } = ticket;
  if (trip.start && dep.date && arr.date) {
    const leave = toUtc(dep.date, dep.time, dep.tz);
    if (dep.date === date || arr.date === date) return { leave, arrive: leave + mins, leaveDate: dep.date, arriveDate: arr.date };
  }
  const known = anchor === 'dep' ? toUtc(date, dep.time, dep.tz) : toUtc(date, arr.time, arr.tz) - mins;
  return { leave: known, arrive: known + mins, leaveDate: fromUtc(known, dep.tz).date, arriveDate: fromUtc(known + mins, arr.tz).date };
}

const firstDayOf = (trip, city) => trip.days.findIndex(d => d.cityId === city.id);

/** The dates a ticket without dates gets from the day it is planned on: [leaves, arrives], or null when it is on no day. */
export function ticketDates(trip, way) {
  const is = w => !!w && w.join() === way.join(), city = trip.cities.find((_, i) => is(wayInto(trip, i)));
  const n = city ? firstDayOf(trip, city) : trip.cities.length && is(wayHome(trip)) ? trip.days.length - 1 : trip.days.findIndex(d => planDay(trip, d.id).rows.some(r => r.from === way[0] && r.to === way[1]));
  const t = n >= 0 && ticketMoments(trip, way, addDays(trip.start, n), city ? 'arr' : 'dep');
  return t ? [t.leaveDate, t.arriveDate] : null;
}

/** The date you leave a city in the evening when you sleep on the way to the next one, or null. */
export function nightAway(trip, cityIndex) {
  const next = trip.cities[cityIndex + 1], date = next && addDays(trip.start, firstDayOf(trip, next)), t = next && ticketMoments(trip, wayInto(trip, cityIndex + 1), date, 'arr');
  return t && t.arriveDate === date && t.leaveDate === addDays(date, -1) ? t.leaveDate : null;
}

/** The long journeys that begin or end this day: which come first, and which close it. */
function longJourneys(trip, dayIndex, dates) {
  const first = [], last = [], date = dates[dayIndex];
  const put = (way, expected, anchor) => {
    const t = ticketMoments(trip, way, dates[expected] ?? date, anchor);
    if (!t) { if (expected === dayIndex) (anchor === 'dep' ? last : first).push({ way, t }); return; }
    if (t.arriveDate === date && anchor === 'arr') first.push({ way, t });
    else if (t.leaveDate === date) last.push({ way, t });
  };
  trip.cities.forEach((c, i) => { const way = wayInto(trip, i); if (way) put(way, firstDayOf(trip, c), 'arr'); });
  const home = wayHome(trip);
  if (home) put(home, trip.days.length - 1, 'dep');
  return { first, last };
}

/** Everything one day shows. See DayPlan in the Release 1 plan. */
export function planDay(trip, dayId) {
  const index = trip.days.findIndex(d => d.id === dayId), day = trip.days[index], city = trip.cities.find(c => c.id === day.cityId);
  const dates = trip.days.map((_, n) => addDays(trip.start ?? NO_DATE, n)), date = dates[index];
  const here = zoneOfCity(trip, city.id), lockOf = i => toUtc(addDays(date, i.lock.shift ?? 0), i.lock.time, i.lock.tz ?? here);
  const items = trip.items.filter(i => i.dayId === dayId), base = 'city:' + city.id, town = day.town ? 'town:' + dayId : null;
  const { first, last } = longJourneys(trip, index, dates);

  // The order of the day: journeys (go) and places (stop)
  const early = stopsBeforeLeaving(trip, first, items), steps = [], go = (...way) => steps.push({ go: way }), stop = n => steps.push({ stop: items[n], n });
  const stops = (a, b) => { for (let n = a; n < b; n++) { if (n > a) go(items[n - 1].id, items[n].id); stop(n); } };
  if (early) {
    const old = first[0].way[0];
    if (stayIn(trip, old)) go(old, items[0].id);
    stops(0, early);
    go(items[early - 1].id, old);
  }
  for (const x of first) go(...x.way);
  if (town) go(base, town);
  if (items.length > early) {
    const door = town ?? (first.length || stayIn(trip, base) ? base : null);
    if (door) go(door, items[early].id);
    stops(early, items.length);
    if (town) { go(items.at(-1).id, town); go(town, base); } else if (stayIn(trip, base) || last.length) go(items.at(-1).id, base);
  }
  for (const x of last) go(...x.way);

  // Walk through the day in universal time
  const rows = [], moments = new Map([...first, ...last].filter(x => x.t).map(x => [x.way.join('>'), x.t]));
  const local = (utc, tz) => { const l = fromUtc(utc, tz); return { mins: l.mins, shift: daysBetween(date, l.date) }; };
  const fixedOf = way => moments.get(way.join('>')) ?? (isShort(way) ? ticketMoments(trip, way, date, 'dep') : null);
  const target = items[0]?.lock ? lockOf(items[0]) : toUtc(date, day.start, here);
  let now = startOfDay(), about = false, travelling = 0, free = 0, unknown = 0;

  function startOfDay() {
    let sum = 0;
    for (const { go: way } of steps) {
      if (!way) break;
      const fixed = fixedOf(way);
      if (fixed) return fixed.leave - sum;
      sum += travel(trip, ...way).mins ?? 0;
    }
    return first.length && !early ? toUtc(date, day.start, here) : target - sum;
  }

  function goTo(way) {
    const t = travel(trip, ...way), fixed = fixedOf(way), from = zoneAt(way[0], t.ticket?.dep), to = zoneAt(way[1], t.ticket?.arr);
    let late = 0, spare = null, gap = 0;
    if (fixed) {
      if (rows.length) { late = Math.max(0, now - fixed.leave); gap = Math.max(0, fixed.leave - now); spare = !late && gap < TIGHT_UNDER ? gap : null; }
      if (!late) { now = fixed.leave; about = false; }
    }
    const leave = local(now, from), arrival = now + (t.mins ?? 0), arrive = local(arrival, to);
    if (leave.shift === 0) travelling += t.mins ?? 0;
    if (gap >= FREE_FROM) free += gap;
    const row = { kind: 'leg', from: way[0], to: way[1], travel: t, leave: leave.mins, dayShift: leave.shift, arrive: arrive.mins, arriveShift: arrive.shift, about, late, spare, free: gap >= FREE_FROM ? gap : 0, fixed: !!fixed };
    if (t.mins === null) { about = true; unknown++; }
    rows.push(row);
    now = arrival;
  }

  function stopAt(i, n) {
    const lock = i.lock ? lockOf(i) : null, opens = lock ?? (n === 0 ? target : null);
    const gap = opens === null ? 0 : opens - now, waited = rows.length ? Math.max(0, gap) : 0;
    const late = lock === null ? 0 : Math.max(0, -gap), spare = lock !== null && rows.length && gap >= 0 && gap < TIGHT_UNDER ? gap : null;
    if (gap > 0) now = opens;
    if (lock !== null && !late) about = false;
    const open = waited >= FREE_FROM ? waited : 0, arrive = local(now, here), leave = local(now + i.mins, here);
    free += open;
    rows.push({ kind: 'stop', itemId: i.id, n: n + 1, arrive: arrive.mins, dayShift: arrive.shift, leave: leave.mins, leaveShift: leave.shift, about, free: open, spare, late, locked: !!i.lock });
    now += i.mins;
  }

  function zoneAt(ref, printed) { return printed?.tz ?? endpoint(trip, ref).tz; }

  for (const s of steps) if (s.go) goTo(s.go); else stopAt(s.stop, s.n);

  const lastRow = rows.at(-1), firstStop = rows.findIndex(r => r.kind === 'stop'), start = rows.slice(0, Math.max(0, firstStop));
  const canSayWhen = start.length > 0 && (first.length && !early || start.every(r => r.travel.mins !== null));
  return {
    dayId, number: index + 1, date: trip.start ? date : null, cityId: city.id, title: day.town?.name ?? city.place.name, rows,
    leaveAt: canSayWhen ? rows[0].leave : null,
    travelling, free, unknown,
    endsAt: lastRow ? (lastRow.kind === 'leg' ? lastRow.arrive + 1440 * lastRow.arriveShift : lastRow.leave + 1440 * lastRow.leaveShift) : day.start
  };
}

/** 1 when a time typed for a stop means the night after its day, such as 00:30 for a bar, otherwise 0. */
export function shiftFor(row, time) {
  const at = row.arrive + 1440 * row.dayShift;
  return (row.dayShift > 0 || time < NIGHT_UNTIL) && Math.abs(time + 1440 - at) < Math.abs(time - at) ? 1 : 0;
}

const stayIn = (trip, ref) => trip.stays.some(s => 'city:' + s.cityId === ref);

/** On a day that changes city: how many places at the start of the list are still in the old city. */
function stopsBeforeLeaving(trip, first, items) {
  const way = first.length === 1 && first[0].way[0].startsWith('city:') ? first[0].way : null;
  if (!way || first[0].t && first[0].t.leaveDate !== first[0].t.arriveDate) return 0;
  const [old, next] = way.map(r => endpoint(trip, r)), n = items.findIndex(i => !(km(i.place, old) < km(i.place, next)) || i.place.lat === null);
  return n < 0 ? items.length : n;
}

/** A journey between places or a day-trip town, not one between cities or home. */
const isShort = way => !way.every(r => /^(city|home):/.test(r));
