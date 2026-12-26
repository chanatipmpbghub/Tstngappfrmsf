// Getting from one point to the next: distance, usual speeds, and honest labels.
import { toUtc } from './dates.js';

export const NO_DATE = '2001-01-01'; // stands in for the first day of a trip without dates
const FAR = 30;  // km: beyond this there is no honest guess for trains and buses
const WALK = 2;  // km: under this, walking is suggested
const DETOUR = 1.3;
/** Speed in km/h and minutes added for waiting or parking. `far` is the speed over 30 km. */
const USUAL = {
  walk: { speed: 4.5, extra: 0, far: 4.5 },
  bike: { speed: 13, extra: 2, far: 13 },
  bus: { speed: 15, extra: 10 },
  train: { speed: 26, extra: 10 },
  car: { speed: 20, extra: 8, far: 60 },
  moto: { speed: 24, extra: 5, far: 60 }
};
const rad = x => x * Math.PI / 180;
const round5 = m => Math.max(5, Math.round(m / 5) * 5);

/** Straight distance in km, or null when either position is not known. */
export function km(a, b) {
  if ([a?.lat, a?.lon, b?.lat, b?.lon].some(v => v === null || v === undefined)) return null;
  const s = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(s));
}

const point = p => p.lat.toFixed(4) + ',' + p.lon.toFixed(4);
/** The name under which a route's time is saved in the trip. Motorbikes use the car's route. */
export const routeKey = (mode, a, b) => [mode === 'moto' ? 'car' : mode, point(a), point(b)].join('|');
export const defaultMode = d => d !== null && d < WALK ? 'walk' : 'train';

/** What a journey's end is: { name, lat, lon, tz }. A city means where you stay, or its centre. */
export function endpoint(trip, ref) {
  const cut = ref.indexOf(':'), kind = cut < 0 ? 'item' : ref.slice(0, cut), id = ref.slice(cut + 1);
  if (kind === 'home') return { name: 'Home', lat: null, lon: null, tz: trip.tz };
  if (kind === 'city') {
    const c = trip.cities.find(x => x.id === id), stay = trip.stays.find(s => s.cityId === id);
    const p = stay && stay.place.lat !== null ? stay.place : c.place;
    return { name: stay?.place.name ?? c.place.name, city: c.place.name, lat: p.lat, lon: p.lon, tz: zoneOfCity(trip, id) };
  }
  if (kind === 'town') {
    const d = trip.days.find(x => x.id === id);
    return { name: d.town.name, lat: d.town.lat, lon: d.town.lon, tz: zoneOfCity(trip, d.cityId) };
  }
  const i = trip.items.find(x => x.id === id), d = trip.days.find(x => x.id === i.dayId);
  return { name: i.place.name, lat: i.place.lat, lon: i.place.lon, tz: d ? zoneOfCity(trip, d.cityId) : trip.tz };
}

/** A city's time zone. While it is not known yet, the city before it is the best guess. */
export function zoneOfCity(trip, cityId) {
  for (let n = trip.cities.findIndex(c => c.id === cityId); n >= 0; n--) if (trip.cities[n].tz) return trip.cities[n].tz;
  return trip.tz;
}

/** The zone where a journey's end is, or null while it is only a guess. */
export function knownZone(trip, ref) {
  if (ref.startsWith('home:')) return trip.tz;
  const [kind, id] = ref.includes(':') ? ref.split(':') : ['item', ref], dayId = kind === 'town' ? id : trip.items.find(i => i.id === id)?.dayId;
  const cityId = kind === 'city' ? id : trip.days.find(d => d.id === dayId)?.cityId;
  return trip.cities.find(c => c.id === cityId)?.tz ?? null;
}

export const journeyOf = (trip, from, to) => trip.journeys.find(j => j.from === from && j.to === to) ?? null;

/** A journey's ticket. Times printed without a known zone get the best guess of today, which is never stored. */
export function ticketOf(trip, j) {
  const fill = (m, ref) => m && { ...m, tz: m.tz ?? endpoint(trip, ref).tz };
  return j?.ticket ? { ...j.ticket, dep: fill(j.ticket.dep, j.from), arr: fill(j.ticket.arr, j.to) } : null;
}

/** Minutes between the two times on a ticket from ticketOf(), or null when it has no times, or impossible ones. */
export function ticketMins(ticket) {
  const { dep, arr } = ticket ?? {};
  if (!dep || !arr) return null;
  const between = (a, b) => toUtc(b, arr.time, arr.tz) - toUtc(a, dep.time, dep.tz);
  if (dep.date && arr.date) return between(dep.date, arr.date) > 0 ? between(dep.date, arr.date) : null;
  return (between(NO_DATE, NO_DATE) % 1440 + 1440) % 1440;
}

/** The time for one way of travelling, whatever is chosen. */
export function travelBy(trip, from, to, mode) {
  const a = endpoint(trip, from), b = endpoint(trip, to), d = km(a, b), own = journeyOf(trip, from, to)?.own[mode];
  const result = (mins, label) => ({ mode, mins, km: d, label });
  if (own) return result(own, 'You entered');
  if (d === null || mode === 'plane') return result(null, 'Unknown');
  const route = trip.routes[routeKey(mode, a, b)], usual = USUAL[mode];
  if (route) return result(round5(route.mins), mode === 'moto' ? 'From car route' : 'Estimate');
  if (d > FAR && !usual.far) return result(null, 'Unknown');
  return result(round5(usual.extra + d * DETOUR / (d > FAR ? usual.far : usual.speed) * 60), 'Estimate');
}

/** The journey as planned: the ticket's own times first, then the chosen way. */
export function travel(trip, from, to) {
  const j = journeyOf(trip, from, to), a = endpoint(trip, from), b = endpoint(trip, to);
  const mode = j?.mode ?? (from.startsWith('home:') || to.startsWith('home:') ? 'plane' : defaultMode(km(a, b)));
  const ticket = ticketOf(trip, j), fixed = ticketMins(ticket);
  return fixed === null ? { ...travelBy(trip, from, to, mode), ticket } : { mode, mins: fixed, km: km(a, b), label: 'You entered', ticket };
}
