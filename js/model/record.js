// The shapes of the trip record. See "The record" in the Release 1 plan.
import { FORMAT } from '../version.js';

export const MODES = ['train', 'bus', 'car', 'moto', 'bike', 'walk', 'plane'];
export const BOOKING_STATES = ['none', 'todo', 'booked'];
export const COST_TYPES = ['stay', 'travel', 'food', 'ticket', 'shopping', 'other'];
export const CATEGORIES = ['Indoors', 'Nature', 'Food', 'Other'];
const SOURCES = ['photon', 'wikipedia', 'osm', 'overture', 'typed'];

export const newId = () => crypto.randomUUID();

/** Fills in what is missing, so every place has the same fields. */
export const newPlace = p => ({
  id: p.id ?? newId(),
  name: p.name,
  local: p.local && p.local !== p.name ? p.local : null,
  lat: p.lat ?? null,
  lon: p.lon ?? null,
  category: p.category ?? 'Other',
  address: p.address || null,
  source: p.source ?? 'typed',
  checked: p.checked ?? null
});

export const newBooking = (more = {}) => ({ state: 'none', number: '', provider: '', link: '', ...more });
const DAY_START = 540;
export const newDay = cityId => ({ id: newId(), cityId, start: DAY_START, notes: '', town: null });

export const createTrip = ({ name, start = null, home, tz, device }, now) => ({
  format: FORMAT, id: newId(), name, start, early: null, home, budget: null, notes: '', tz,
  cities: [], days: [], items: [], stays: [], journeys: [], costs: [], routes: {},
  created: now, changed: now, device
});

/** Whether a day with something on it is gone after a change. */
export const lostDay = (before, after) => before.days.some(d => !after.days.some(x => x.id === d.id) && (d.notes || d.town || d.start !== DAY_START || before.items.some(i => i.dayId === d.id)));

/** How many days a city must have: one for each night, and the last city one more. */
export const daysWanted = (trip, city) => city.nights + (city === trip.cities.at(-1) ? 1 : 0);

// ---- Checking a record, before it is saved from a backup file ----

const text = v => typeof v === 'string';
const orNull = f => v => v === null || f(v);
const oneOf = list => v => list.includes(v);
const whole = (min, max) => v => Number.isInteger(v) && v >= min && v <= max;
const amount = v => Number.isFinite(v) && v >= 0;
export const isDate = v => text(v) && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().startsWith(v);
const moment = v => text(v) && !Number.isNaN(Date.parse(v));
const between = (a, b) => v => Number.isFinite(v) && v >= a && v <= b;
const time = whole(0, 1439);
const filled = v => text(v) && v.trim() !== '';
const isObject = v => typeof v === 'object' && v !== null && !Array.isArray(v);
/** An object with exactly these fields, each passing its test. */
const shape = fields => v => isObject(v) && Object.entries(fields).every(([k, f]) => k in v && f(v[k]));
const table = f => v => isObject(v) && Object.values(v).every(f);

/** A printed time. tz is null while the time zone there is not known yet: then it means the local time there. */
const lock = shape({ date: orNull(isDate), time, tz: orNull(filled) });
/** A place's locked time. shift is 1 when it is after midnight and belongs to the evening of the day before. */
const placeLock = v => lock(v) && [undefined, 0, 1].includes(v.shift);
const booking = shape({ state: oneOf(BOOKING_STATES), number: text, provider: text, link: text });
const place = shape({ id: filled, name: filled, local: orNull(text), lat: orNull(between(-90, 90)), lon: orNull(between(-180, 180)), category: oneOf(CATEGORIES), address: orNull(text), source: oneOf(SOURCES), checked: orNull(isDate) });
const ticket = shape({ number: text, provider: text, fromStop: text, toStop: text, terminal: text, dep: orNull(lock), arr: orNull(lock), booking });
const own = v => table(whole(1, 10080))(v) && Object.keys(v).every(k => MODES.includes(k));

const TRIP = { format: v => v === FORMAT, id: filled, name: filled, start: orNull(isDate), early: orNull(isDate), home: v => text(v) && /^[A-Z]{3}$/.test(v), budget: orNull(amount), notes: text, tz: filled, routes: table(shape({ mins: whole(0, 100000), km: amount, at: text })), created: moment, changed: moment, device: text };
const LISTS = {
  cities: { id: filled, place, nights: whole(1, 365), tz: orNull(filled) },
  days: { id: filled, cityId: text, start: time, notes: text, town: orNull(place) },
  items: { id: filled, place, dayId: orNull(text), mins: whole(5, 1440), lock: orNull(placeLock), booking, visit: shape({ state: oneOf(['to-visit', 'visited', 'skipped']), at: orNull(text) }), notes: text },
  stays: { id: filled, cityId: text, place, booking, checkIn: orNull(isDate), checkOut: orNull(isDate), inTime: orNull(time), outTime: orNull(time) },
  journeys: { id: filled, from: text, to: text, mode: orNull(oneOf(MODES)), own, ticket: orNull(ticket) },
  costs: { id: filled, of: shape({ kind: oneOf(['trip', 'item', 'stay', 'journey']), id: text }), name: text, type: oneOf(COST_TYPES), est: orNull(amount), paid: orNull(amount), cur: v => text(v) && /^[A-Z]{3}$/.test(v), rate: v => Number.isFinite(v) && v > 0, rateDate: orNull(isDate) }
};

/** Whether a journey's end exists: a place on the trip, a city, a day-trip town, or home. */
export function refExists(trip, ref) {
  const [kind, id] = ref.includes(':') ? [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)] : ['item', ref];
  if (kind === 'home') return id === 'out' || id === 'back';
  if (kind === 'city') return trip.cities.some(c => c.id === id);
  if (kind === 'town') return trip.days.some(d => d.id === id && d.town);
  return kind === 'item' && trip.items.some(i => i.id === id);
}

/** Lists everything wrong with a record. An empty list means it is sound. */
export function checkTrip(trip) {
  if (!isObject(trip)) return ['not a trip'];
  const wrong = [];
  for (const [k, f] of Object.entries(TRIP)) if (!(k in trip) || !f(trip[k])) wrong.push(k);
  for (const [k, fields] of Object.entries(LISTS)) {
    if (!Array.isArray(trip[k])) { wrong.push(k); continue; }
    trip[k].forEach((x, i) => {
      if (!isObject(x)) wrong.push(`${k} ${i}`);
      else for (const [n, f] of Object.entries(fields)) if (!(n in x) || !f(x[n])) wrong.push(`${k} ${i} ${n}`);
    });
  }
  if (wrong.length) return wrong; // the links can only be followed when every part has its shape

  const lists = Object.keys(LISTS), ids = lists.flatMap(k => trip[k].map(x => x.id));
  if (new Set(ids).size !== ids.length) wrong.push('the same ID twice');
  const has = (list, id) => trip[list].some(x => x.id === id);
  for (const d of trip.days) if (!has('cities', d.cityId)) wrong.push('day without a city');
  for (const i of trip.items) if (i.dayId !== null && !has('days', i.dayId)) wrong.push('place on an unknown day');
  for (const s of trip.stays) if (!has('cities', s.cityId)) wrong.push('stay without a city');
  if (new Set(trip.stays.map(s => s.cityId)).size !== trip.stays.length) wrong.push('two stays in one city');
  for (const j of trip.journeys) if (!refExists(trip, j.from) || !refExists(trip, j.to)) wrong.push('journey to an unknown place');
  for (const c of trip.costs) if (!(c.of.kind === 'trip' ? c.of.id === trip.id : has(c.of.kind + 's', c.of.id))) wrong.push('price of an unknown thing');
  const order = trip.cities.flatMap(c => Array(daysWanted(trip, c)).fill(c.id));
  if (order.join() !== trip.days.map(d => d.cityId).join()) wrong.push('days do not match the nights');
  return wrong;
}

/** A copy of a trip with new IDs everywhere, so both can live side by side. */
export function duplicateTrip(trip, name, now) {
  const fresh = new Map(), renew = id => { if (!fresh.has(id)) fresh.set(id, newId()); return fresh.get(id); };
  const ref = r => r.startsWith('home:') ? r : r.includes(':') ? r.replace(/:(.*)$/s, (_, id) => ':' + renew(id)) : renew(r);
  const LINKS = { id: renew, cityId: renew, dayId: v => v && renew(v), from: ref, to: ref };
  const copy = v => Array.isArray(v) ? v.map(copy) : !isObject(v) ? v
    : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, LINKS[k] ? LINKS[k](x) : copy(x)]));
  return { ...copy({ ...trip, routes: {} }), routes: structuredClone(trip.routes), name, early: null, created: now, changed: now };
}
