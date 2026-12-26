// Routes (Valhalla), exchange rates (Frankfurter) and time zones (Open-Meteo).
import { ask, ServiceError } from './net.js';

const COSTING = { walk: 'pedestrian', bike: 'bicycle', car: 'auto', moto: 'auto' };
/** Ways of travelling for which a real route can be asked. Trains and buses have no free timetable. */
export const ROUTED = Object.keys(COSTING);
const near = p => ({ lat: Number(p.lat.toFixed(4)), lon: Number(p.lon.toFixed(4)) });

export async function route(mode, a, b, opts) {
  const json = JSON.stringify({ locations: [near(a), near(b)], costing: COSTING[mode], units: 'kilometers', directions_type: 'none' });
  const { time, length } = (await ask('valhalla', 'https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(json), opts))?.trip?.summary ?? {};
  if (!Number.isFinite(time) || !Number.isFinite(length)) throw new ServiceError('bad');
  return { mins: Math.round(time / 60), km: Math.round(length * 10) / 10 };
}

/** How much one unit of `from` is in `to`, and the date of that rate. */
export async function rateOf(from, to, opts) {
  if (from === to) return { rate: 1, date: null };
  const d = await ask('frankfurter', `https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to}`, { ttlDays: 1, ...opts });
  if (!(d?.rates?.[to] > 0)) throw new ServiceError('bad');
  return { rate: d.rates[to], date: d.date ?? null };
}

export async function zoneOf(lat, lon, opts) {
  const { timezone } = await ask('open-meteo', `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&timezone=auto`, opts) ?? {};
  try { new Intl.DateTimeFormat('en', { timeZone: timezone ?? '' }); } catch { throw new ServiceError('bad'); }
  return timezone;
}
