// Finds the time zone of each new city, quietly, and again when the internet returns.
import { app } from './app.js';
import { zoneOf } from './services/routes.js';
import { asking } from './services/online.js';

const tried = new Map(); // city ID → when it last failed
const AGAIN = 60000;
let busy = false;

export async function findZones() {
  if (busy || !app.trip || !app.online) return;
  const { id } = app.trip, city = app.trip.cities.find(c => !c.tz && c.place.lat !== null && Date.now() - (tried.get(c.id) ?? -Infinity) >= AGAIN);
  if (!city) return;
  busy = true;
  try {
    const tz = await zoneOf(city.place.lat, city.place.lon, asking()), now = app.trip?.id === id && app.trip.cities.find(c => c.id === city.id);
    if (now && !now.tz && now.place.lat === city.place.lat) await app.act('setZone', { cityId: city.id, tz });
  } catch (e) {
    tried.set(city.id, Date.now());
    console.info('Time zone not known yet', e.message);
  } finally { busy = false; }
  findZones();
}
