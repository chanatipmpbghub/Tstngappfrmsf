// What the whole trip looks like: conflicts, totals, status, and the one view every screen reads.
import { addDays, dayName, daysBetween, range } from './dates.js';
import { cityDates, dateOfDay, nightAway, planDay } from './plan.js';
import { endpoint, km } from './travel.js';

const UPCOMING_FROM = 14; // days before the first day
const REMIND_AFTER = 7, REMIND_WHILE_TRAVELLING = 2; // days without a backup

const planned = trip => trip.days.map(d => planDay(trip, d.id));
const isOn = (days, j) => days.filter(d => d.rows.some(r => r.from === j.from && r.to === j.to));
/** Things that cost money or are booked stay in the sums, and can be found, when the plan no longer has them. */
const mustKeep = (trip, j) => j.ticket?.booking.state === 'booked' || trip.costs.some(c => c.of.id === j.id && c.paid !== null);

/**
 * Booked things whose printed dates differ from the plan. `plan` is null when it has no place in the plan,
 * and `booked` is null when it has no date.
 */
export function conflicts(trip, days = planned(trip)) {
  const out = [], add = (kind, id, name, booked, plan) => out.push({ key: kind + ':' + id, kind, id, name, booked, plan }), nameOf = j => j.ticket?.number || 'Your ticket';
  const off = trip.journeys.filter(j => mustKeep(trip, j) && !isOn(days, j).length).map(j => [j, j.ticket?.dep?.date]), addOff = () => off.forEach(([j, on]) => add('journey', j.id, nameOf(j), on ? dayName(on) : null, null));
  if (!trip.start) { addOff(); return out; }
  const dates = new Map(cityDates(trip).map((c, i) => [c.cityId, { ...c, away: nightAway(trip, i) }]));

  for (const s of trip.stays) {
    if (s.booking.state !== 'booked' || !s.checkIn || !s.checkOut) continue;
    const c = dates.get(s.cityId);
    if (s.checkIn !== c.from || (s.checkOut !== c.to && s.checkOut !== c.away)) add('stay', s.id, s.place.name, range(s.checkIn, s.checkOut), range(c.from, c.to));
  }
  for (const i of trip.items) {
    if (!i.lock?.date) continue;
    const plan = i.dayId && addDays(dateOfDay(trip, i.dayId), i.lock.shift ?? 0);
    if (plan ? plan !== i.lock.date : i.booking.state === 'booked') add('place', i.id, i.place.name, dayName(i.lock.date), plan && dayName(plan));
  }
  for (const j of trip.journeys) {
    const { dep, arr } = j.ticket ?? {}, on = isOn(days, j).map(d => d.date);
    if (dep?.date && arr?.date && on.length && !on.includes(dep.date) && !on.includes(arr.date)) add('journey', j.id, nameOf(j), dayName(dep.date), dayName(on.at(-1)));
  }
  addOff();
  return out;
}

export function newConflicts(before, after) {
  const known = new Set(conflicts(before).map(c => c.key));
  return conflicts(after).filter(c => !known.has(c.key));
}

/** The first place of the first morning in a city, when a new hotel is over 3 km further from it than the old one. */
export function furtherFromNextStop(before, after, cityId) {
  const days = after.days.filter(d => d.cityId === cityId), morning = after.cities[0].id === cityId ? days[0] : days[1];
  const first = morning && !morning.town && after.items.find(i => i.dayId === morning.id);
  if (!first) return null;
  const [old, now] = [before, after].map(t => km(endpoint(t, 'city:' + cityId), first.place));
  return old !== null && now !== null && now - old > 3 ? { km: Math.round(now - old), name: first.place.name } : null;
}

/** Rough cost in the home currency. Things without a price are counted, never treated as free. */
export function totals(trip, days = planned(trip)) {
  const used = trip.journeys.filter(j => mustKeep(trip, j) || isOn(days, j).length), out = new Set([...trip.items.filter(i => i.dayId === null), ...trip.journeys.filter(j => !used.includes(j))].map(x => x.id));
  const costs = trip.costs.filter(c => !out.has(c.of.id)), priced = new Set(costs.map(c => c.of.id));
  const sum = f => Math.round(costs.reduce((n, c) => n + (f(c) ?? 0) * c.rate, 0));
  const about = sum(c => c.paid ?? c.est), needsPrice = b => b && b.state !== 'none';
  const unpriced = trip.cities.filter(c => !priced.has(trip.stays.find(s => s.cityId === c.id)?.id)).length
    + trip.items.filter(i => i.dayId !== null && needsPrice(i.booking) && !priced.has(i.id)).length
    + used.filter(j => needsPrice(j.ticket?.booking) && !priced.has(j.id)).length;
  const byType = [...new Set(costs.map(c => c.type))].map(type => ({ type, about: sum(c => c.type === type ? c.paid ?? c.est : 0) })).filter(x => x.about > 0).sort((a, b) => b.about - a.about);
  return { about, paid: sum(c => c.paid), byType, left: trip.budget === null ? null : Math.round(trip.budget - about), unpriced };
}

const endOf = trip => trip.start && addDays(trip.start, Math.max(0, trip.days.length - 1));

export function status(trip, today) {
  const end = endOf(trip);
  if (!end) return 'Planning';
  if (today > end) return 'Completed';
  if (today >= trip.start || (trip.early && today >= trip.early)) return 'Travelling';
  return daysBetween(today, trip.start) <= UPCOMING_FROM ? 'Upcoming' : 'Planning';
}

export function countdown(trip, today) {
  if (!trip.start || status(trip, today) === 'Completed') return null;
  const n = daysBetween(today, trip.start);
  if (n <= 0) return `Day ${1 - n} of ${Math.max(1, trip.days.length)}`;
  if (status(trip, today) === 'Travelling') return 'started early';
  return n === 1 ? 'starts tomorrow' : `starts in ${n} days`;
}

/** @param {string|null} lastBackup when this trip was last put in a backup file */
export function backupDue(trip, lastBackup, today) {
  if (!trip.cities.length && !trip.items.length) return false;
  if (lastBackup && trip.changed <= lastBackup) return false;
  const wait = status(trip, today) === 'Travelling' ? REMIND_WHILE_TRAVELLING : REMIND_AFTER;
  return daysBetween((lastBackup ?? trip.created).slice(0, 10), today) >= wait;
}

/** Everything the screens show, worked out from one record at one moment. */
export function tripView(trip, today) {
  const dates = cityDates(trip), end = endOf(trip);
  const cities = trip.cities.map((c, i) => ({
    ...dates[i], id: c.id, name: c.place.name, place: c.place, nights: c.nights,
    range: dates[i].from && shortRange(dates[i].from, dates[i].to),
    stay: trip.stays.find(s => s.cityId === c.id) ?? null
  }));
  const days = trip.days.map(d => {
    const c = cities.find(x => x.id === d.cityId);
    return { ...planDay(trip, d.id), colour: c.colour, cityName: c.name, town: d.town, notes: d.notes, start: d.start };
  });
  return {
    trip, today, end, cities, days,
    status: status(trip, today), countdown: countdown(trip, today), range: trip.start && range(trip.start, end),
    ideas: trip.items.filter(i => i.dayId === null), totals: totals(trip, days), conflicts: conflicts(trip, days)
  };
}

/** "Mon 5 – Tue 6", with the month when it changes. */
function shortRange(a, b) {
  const [w1, d1, m1] = dayName(a).split(' '), [w2, d2, m2] = dayName(b).split(' ');
  return m1 === m2 ? `${w1} ${d1} – ${w2} ${d2}` : `${w1} ${d1} ${m1} – ${w2} ${d2} ${m2}`;
}
