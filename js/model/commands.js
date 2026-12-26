// Every way a trip can change. Each command works on a copy and returns the words for the toast.
// A command that returns false changed nothing. One that returns SILENT is not an Undo step.
import { addDays, toUtc } from '../schedule/dates.js';
import { ticketDates } from '../schedule/plan.js';
import { endpoint, km } from '../schedule/travel.js';
import { BOOKING_STATES, COST_TYPES, MODES, daysWanted, isDate, newBooking, newDay, newId, newPlace, refExists } from './record.js';

const SILENT = Symbol('silent');
const SAME_SPOT = 0.3; // km
const MOST_APART = 1560; // minutes between the clocks of any two places
const USUAL_STAY = { Indoors: 90, Nature: 60, Food: 60, Other: 60 };

const need = (ok, why) => { if (!ok) throw new Error(why); };
const find = (list, id, what) => { const x = list.find(y => y.id === id); need(x, 'Unknown ' + what); return x; };
const city = (t, id) => find(t.cities, id, 'city');
const day = (t, id) => find(t.days, id, 'day');
const item = (t, id) => find(t.items, id, 'place');
const listNames = names => names.length < 3 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
const nightsText = n => n === 1 ? '1 night' : n + ' nights';

/** " Kappabashi Street is in Ideas." or nothing. */
const wentToIdeas = moved => moved.length ? ` ${listNames(moved)} ${moved.length === 1 ? 'is' : 'are'} in Ideas.` : '';
const notCancelled = names => names.length ? ` Your booking for ${listNames(names)} is not cancelled. Do that yourself.` : '';

// ---- Keeping linked parts together ----

function dropCosts(t, kind, ids) {
  t.costs = t.costs.filter(c => c.of.kind !== kind || !ids.includes(c.of.id));
}

/** Removes journeys whose end no longer exists. Returns the names of booked ones. */
function dropLooseJourneys(t) {
  const gone = t.journeys.filter(j => !refExists(t, j.from) || !refExists(t, j.to));
  t.journeys = t.journeys.filter(j => !gone.includes(j));
  dropCosts(t, 'journey', gone.map(j => j.id));
  return gone.filter(j => j.ticket?.booking.state === 'booked').map(j => j.ticket.number || 'the journey');
}

function dropStay(t, cityId) {
  const s = t.stays.find(x => x.cityId === cityId);
  if (!s) return [];
  t.stays = t.stays.filter(x => x !== s);
  dropCosts(t, 'stay', [s.id]);
  return s.booking.state === 'booked' ? [s.place.name] : [];
}

/** Gives every city its days: one for each night, and the last city one more. Returns names moved to Ideas. */
function fixDays(t) {
  const days = [], moved = [];
  for (const c of t.cities) {
    const mine = t.days.filter(d => d.cityId === c.id), wanted = daysWanted(t, c);
    while (mine.length < wanted) mine.push(newDay(c.id));
    days.push(...mine.slice(0, wanted));
  }
  for (const i of t.items) if (i.dayId !== null && !days.some(d => d.id === i.dayId)) { i.dayId = null; moved.push(i.place.name); }
  t.days = days;
  return moved;
}

const tripGone = town => town ? ` The day trip to ${town.name} is gone.` : '';
const addLine = (text, line) => text ? text + '\n' + line : line;

/** What was typed on a removed day is kept: from the last day on the new last day, from other days in the notes of the trip. */
function keepNotes(t, old, left) {
  const last = t.days.at(-1), end = old.at(-1), numbers = [];
  let says = '';
  for (const d of old.filter(d => !t.days.includes(d))) {
    if (d === end && last) {
      if (!old.includes(last)) last.start = d.start;
      if (d.notes) { last.notes = addLine(last.notes, d.notes); says += ` The notes of the last day are on Day ${t.days.length}.`; }
    } else if (d.notes) {
      const n = old.indexOf(d) + 1;
      t.notes = addLine(t.notes, `${[...t.cities, left].find(c => c?.id === d.cityId).place.name}, Day ${n}: ${d.notes}`);
      numbers.push('Day ' + n);
    }
    says += tripGone(d.town);
  }
  return says + (numbers.length ? ` The notes of ${listNames(numbers)} are in the notes of the trip.` : '');
}

/** Restores the days, removes loose journeys, and says in words what else that changed. `left` is a city that was just removed. */
function settle(t, bookings = [], left = null) {
  const old = t.days, moved = fixDays(t);
  return wentToIdeas(moved) + keepNotes(t, old, left) + notCancelled([...bookings, ...dropLooseJourneys(t)]);
}

/** Minutes typed for the way to one hotel say nothing about another. Those to the next city stay. */
function forgetWays(t, cityId, was) {
  const ref = 'city:' + cityId, now = endpoint(t, ref), stay = t.stays.find(s => s.cityId === cityId);
  if (!(km(was, now) > SAME_SPOT) && (was.name === now.name || (stay && stay.place.lat !== null))) return '';
  const old = t.journeys.filter(j => (j.from === ref || j.to === ref) && ![j.from, j.to].every(r => /^(city|home):/.test(r)) && Object.keys(j.own).length);
  for (const j of old) j.own = {};
  return old.length ? ' The times you typed to and from the old hotel are gone.' : '';
}

function putItem(t, i, dayId, index) {
  t.items = t.items.filter(x => x !== i);
  const next = t.items.filter(x => x.dayId === dayId)[Math.max(0, index)];
  i.dayId = dayId;
  if (next) t.items.splice(t.items.indexOf(next), 0, i); else t.items.push(i);
}

function setCost(t, kind, id, input, type) {
  const old = t.costs.find(c => c.of.kind === kind && c.of.id === id);
  if (!input) { t.costs = t.costs.filter(c => c !== old); return; }
  const fields = costFields(input);
  if (old) Object.assign(old, fields); else t.costs.push({ id: newId(), of: { kind, id }, name: '', type, ...fields });
}

function costFields({ est, paid, cur, rate, rateDate }) {
  const fine = v => v === null || (Number.isFinite(v) && v >= 0);
  need(fine(est) && fine(paid) && (est !== null || paid !== null), 'A price must be a number, 0 or more');
  need(Number.isFinite(rate) && rate > 0, 'The exchange rate is missing');
  return { est, paid, cur, rate, rateDate: rateDate ?? null };
}

function journey(t, from, to) {
  need(refExists(t, from) && refExists(t, to), 'Unknown place');
  let j = t.journeys.find(x => x.from === from && x.to === to);
  if (!j) t.journeys.push(j = { id: newId(), from, to, mode: null, own: {}, ticket: null });
  return j;
}

// ---- The commands ----

export const COMMANDS = {
  renameTrip(t, { name }) {
    need(name?.trim(), 'A trip needs a name');
    t.name = name.trim();
    return 'Renamed to ' + t.name + '.';
  },

  setStart(t, { date }) {
    need(date === null || isDate(date), 'Not a date');
    if (date === t.start) return false;
    const first = t.start === null;
    t.start = date;
    t.early = null;
    if (first) {
      t.days.forEach((d, n) => { for (const i of t.items) if (i.dayId === d.id && i.lock && i.lock.date === null) i.lock.date = addDays(date, n + (i.lock.shift ?? 0)); });
      for (const { from, to, ticket } of t.journeys) {
        const on = ticket?.dep && ticket.arr && !ticket.dep.date && ticketDates(t, [from, to]);
        if (on) [ticket.dep.date, ticket.arr.date] = on;
      }
    }
    return date ? 'Every day has moved.' : 'The trip has no first day now.';
  },

  startEarly(t, { today }) { t.early = today; return 'Your trip has started.'; },
  setBudget(t, { amount }) { need(amount === null || (Number.isFinite(amount) && amount >= 0), 'Not an amount'); t.budget = amount; return 'Budget saved.'; },
  setNotes(t, { text }) { t.notes = text; return 'Notes saved.'; },

  addCity(t, { place }) {
    t.cities.push({ id: newId(), place: newPlace({ ...place, id: undefined }), nights: 1, tz: null });
    return `${place.name} added for 1 night.` + settle(t);
  },

  /** A city that was typed without internet gets its real position. */
  setCityPlace(t, { cityId, place }) {
    const c = city(t, cityId);
    c.place = newPlace({ ...place, id: c.place.id });
    c.tz = null;
    return `${place.name} is on the map now.`;
  },

  setNights(t, { cityId, nights }) {
    need(Number.isInteger(nights) && nights >= 1 && nights <= 365, 'A city needs at least one night');
    const c = city(t, cityId);
    if (c.nights === nights) return false;
    c.nights = nights;
    return `${c.place.name}: ${nightsText(nights)}.` + settle(t);
  },

  removeCity(t, { cityId }) {
    const c = city(t, cityId);
    t.cities = t.cities.filter(x => x !== c);
    return `${c.place.name} removed.` + settle(t, dropStay(t, cityId), c);
  },

  cityToDayTrip(t, { cityId }) {
    const c = city(t, cityId), n = t.cities.indexOf(c), before = t.cities[n - 1];
    need(before && c.nights === 1, 'Only a city with one night, after another city, can become a day trip');
    const mine = t.days.filter(d => d.cityId === cityId), old = mine[0].town;
    mine[0].town = null;
    const kept = dropLooseJourneys(t); // the ways of the day trip that this one replaces
    for (const d of mine) d.cityId = before.id;
    mine[0].town = c.place;
    before.nights += 1;
    t.cities.splice(n, 1);
    return `${c.place.name} is now a day trip from ${before.place.name}.` + tripGone(old) + settle(t, [...kept, ...dropStay(t, cityId)]);
  },

  moveCity(t, { cityId, to }) {
    const c = city(t, cityId), n = t.cities.indexOf(c), target = Math.max(0, Math.min(t.cities.length - 1, to));
    if (n === target) return false;
    t.cities.splice(n, 1);
    t.cities.splice(target, 0, c);
    return `${c.place.name} moved.` + settle(t);
  },

  addDayTrip(t, { dayId, place }) {
    day(t, dayId).town = newPlace({ ...place, id: undefined });
    return `Day trip to ${place.name} added.`;
  },

  removeDayTrip(t, { dayId }) {
    const d = day(t, dayId);
    if (!d.town) return false;
    const name = d.town.name;
    d.town = null;
    return `Day trip to ${name} removed. Its places are still on that day.` + notCancelled(dropLooseJourneys(t));
  },

  saveDay(t, { dayId, start, notes }) {
    need(Number.isInteger(start) && start >= 0 && start < 1440, 'Type the time the day starts');
    const d = day(t, dayId);
    if (d.start === start && d.notes === notes) return false;
    Object.assign(d, { start, notes });
    return 'Day saved.';
  },
  setZone(t, { cityId, tz }) { city(t, cityId).tz = tz; return SILENT; },

  addItem(t, { place, dayId = null, mins }) {
    if (dayId !== null) day(t, dayId);
    const p = newPlace({ ...place, id: undefined });
    t.items.push({ id: newId(), place: p, dayId, mins: mins ?? USUAL_STAY[p.category], lock: null, booking: newBooking(), visit: { state: 'to-visit', at: null }, notes: '' });
    return dayId === null ? `${p.name} saved to Ideas.` : `${p.name} added to Day ${t.days.findIndex(d => d.id === dayId) + 1}.`;
  },

  moveItem(t, { itemId, dayId, index }) {
    const i = item(t, itemId), from = i.dayId, order = () => t.items.filter(x => x.dayId === dayId).map(x => x.id).join();
    if (dayId !== null) day(t, dayId);
    const before = order();
    putItem(t, i, dayId, index);
    if (from === dayId && order() === before) return false;
    return `${i.place.name} moved` + (from === dayId ? '.' : dayId === null ? ' to Ideas.' : ` to Day ${t.days.findIndex(d => d.id === dayId) + 1}.`);
  },

  nudgeItem(t, { itemId, by }) {
    const i = item(t, itemId), list = t.items.filter(x => x.dayId === i.dayId), to = list.indexOf(i) + by;
    if (to < 0 || to >= list.length) return false;
    putItem(t, i, i.dayId, to);
    return `${i.place.name} moved ${by < 0 ? 'earlier' : 'later'}.`;
  },

  removeItem(t, { itemId }) {
    const i = item(t, itemId);
    t.items = t.items.filter(x => x !== i);
    dropCosts(t, 'item', [itemId]);
    const kept = dropLooseJourneys(t);
    if (i.booking.state === 'booked') kept.unshift(i.place.name);
    return `${i.place.name} removed.` + notCancelled(kept);
  },

  setItemPosition(t, { itemId, lat, lon }) {
    need(Math.abs(lat) <= 90 && Math.abs(lon) <= 180, 'Not a position');
    const i = item(t, itemId);
    Object.assign(i.place, { lat, lon });
    return `${i.place.name} has a new position.`;
  },

  setMins(t, { itemId, mins }) {
    const i = item(t, itemId), to = Math.max(5, Math.min(1440, Math.round(mins)));
    need(Number.isFinite(to), 'Not a number');
    if (i.mins === to) return false;
    i.mins = to;
    return 'Later times have moved.';
  },

  setLock(t, { itemId, lock }) {
    const i = item(t, itemId);
    if (!lock && !i.lock) return false;
    need(!lock || (Number.isInteger(lock.time) && lock.time >= 0 && lock.time < 1440), 'Not a time');
    i.lock = lock && { date: lock.date ?? null, time: lock.time, tz: lock.tz ?? null, ...(lock.shift ? { shift: 1 } : {}) };
    return i.place.name + (lock ? ' has a locked time.' : ' can move again.');
  },

  setBooking(t, { itemId, state }) {
    need(BOOKING_STATES.includes(state), 'Unknown booking state');
    const i = item(t, itemId);
    if (i.booking.state === state) return false;
    i.booking.state = state;
    return i.place.name + ': ' + { none: 'no booking needed.', todo: 'not booked yet.', booked: 'booked.' }[state];
  },

  saveDetails(t, { itemId, number, notes, cost }) {
    const i = item(t, itemId);
    i.booking.number = number;
    i.notes = notes;
    setCost(t, 'item', itemId, cost, 'ticket');
    return 'Saved.';
  },

  saveStay(t, { cityId, place, booking, checkIn, checkOut, inTime = null, outTime = null, cost }) {
    city(t, cityId);
    need(!checkIn || !checkOut || checkOut > checkIn, 'Check-out is before check-in');
    const old = t.stays.find(s => s.cityId === cityId), was = endpoint(t, 'city:' + cityId), s = old ?? { id: newId(), cityId };
    Object.assign(s, { place: newPlace({ ...place, id: old?.place.id }), booking: newBooking(booking), checkIn, checkOut, inTime, outTime });
    if (!old) t.stays.push(s);
    setCost(t, 'stay', s.id, cost, 'stay');
    return `${place.name} saved.` + forgetWays(t, cityId, was);
  },

  removeStay(t, { cityId }) {
    const s = t.stays.find(x => x.cityId === cityId);
    if (!s) return false;
    const was = endpoint(t, 'city:' + cityId), kept = dropStay(t, cityId);
    return `${s.place.name} removed.` + forgetWays(t, cityId, was) + notCancelled(kept);
  },

  setMode(t, { from, to, mode }) {
    need(MODES.includes(mode), 'Unknown way of travelling');
    const j = journey(t, from, to);
    if (j.mode === mode) return false;
    j.mode = mode;
    return 'Later times have moved.';
  },

  setOwn(t, { from, to, mode, mins }) {
    need(MODES.includes(mode), 'Unknown way of travelling');
    need(mins === null || (Number.isInteger(mins) && mins >= 1 && mins <= 10080), 'Type a number of minutes');
    const j = journey(t, from, to);
    j.mode = mode;
    if (mins === null) delete j.own[mode]; else j.own[mode] = mins;
    return mins === null ? 'Back to the estimate.' : 'Your own time is saved.';
  },

  saveTicket(t, { from, to, mode, ticket, cost }) {
    const j = journey(t, from, to), { dep, arr } = ticket ?? {};
    if (dep?.date && arr?.date) {
      const known = dep.tz && arr.tz, utc = m => toUtc(m.date, m.time, known ? m.tz : 'UTC');
      need(utc(arr) > utc(dep) - (known ? 0 : MOST_APART), 'It arrives before it leaves');
    }
    if (mode) j.mode = mode;
    j.ticket = ticket && { ...ticket, booking: newBooking(ticket.booking) };
    setCost(t, 'journey', j.id, cost, 'travel');
    return ticket ? 'Ticket saved.' : 'Ticket removed.';
  },

  removeJourney(t, { from, to }) {
    const j = t.journeys.find(x => x.from === from && x.to === to);
    if (!j) return false;
    t.journeys = t.journeys.filter(x => x !== j);
    dropCosts(t, 'journey', [j.id]);
    return 'Journey removed.' + notCancelled(j.ticket?.booking.state === 'booked' ? [j.ticket.number || 'the journey'] : []);
  },

  saveCost(t, { id, name, type, ...input }) {
    need(COST_TYPES.includes(type), 'Unknown type');
    const c = id ? find(t.costs, id, 'cost') : { id: newId(), of: { kind: 'trip', id: t.id } };
    Object.assign(c, { name: name.trim(), type }, costFields(input));
    if (!id) t.costs.push(c);
    return 'Cost saved.';
  },

  removeCost(t, { id }) { const c = find(t.costs, id, 'cost'); t.costs = t.costs.filter(x => x !== c); return 'Cost removed.'; },

  saveRoute(t, { key, mins, km, at }) { t.routes[key] = { mins, km, at }; return SILENT; }
};

/** Runs one command on a copy of the trip. @returns {{trip, note, silent?, same?}} */
export function run(trip, name, args, now) {
  if (!Object.hasOwn(COMMANDS, name)) throw new Error('Unknown command');
  const copy = structuredClone(trip), note = COMMANDS[name](copy, structuredClone(args));
  if (note === false) return { trip, note: null, same: true };
  copy.changed = now;
  return note === SILENT ? { trip: copy, note: null, silent: true } : { trip: copy, note };
}
