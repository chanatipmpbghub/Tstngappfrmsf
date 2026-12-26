// A place that search found: how it is described, and whether the trip has it already.
import { app } from '../app.js';
import { samePlace } from '../services/places.js';
import { applePlace, googlePlace } from '../services/maplinks.js';
import { endpoint, km } from '../schedule/travel.js';
import { h, button } from './dom.js';
import { openPanel } from './panel.js';
import { mapButtons } from './travel.js';

const SOURCES = { wikipedia: 'Wikipedia', osm: 'OpenStreetMap', photon: 'OpenStreetMap, found with Photon', overture: 'Overture Maps', typed: 'Typed by you' };
const far = d => d < 0.95 ? Math.max(10, Math.round(d * 100) * 10) + ' m' : (d < 10 ? d.toFixed(1) : Math.round(d)) + ' km';

export const inTrip = place => app.trip.items.find(i => samePlace(i.place, place));
export const dayNumber = dayId => app.trip.days.findIndex(d => d.id === dayId) + 1;

/** "850 m from Ueno Park": from the nearest place on the open day, or from the middle of its city. */
export function nearWords(place) {
  const day = app.openDay, on = app.trip.items.filter(i => i.dayId === day?.id && !samePlace(i.place, place)).map(i => [km(i.place, place), i.place.name]).filter(([d]) => d !== null).sort((a, b) => a[0] - b[0])[0];
  if (on) return `${far(on[0])} from ${on[1]}`;
  if (!day) return null;
  const c = app.trip.cities.find(x => x.id === day.cityId), base = day.town ? endpoint(app.trip, 'town:' + day.id) : c.place, d = km(base, place);
  return d === null ? null : `${far(d)} from the middle of ${base.name}`;
}

export const addToDay = place => app.act('addItem', { place, dayId: app.openDay.id });
export const saveIdea = place => app.act('addItem', { place, dayId: null });

/** Add to the open day and Save to Ideas, or where the place already is. */
export function foundButtons(place) {
  const mine = inTrip(place), n = dayNumber(app.openDay?.id), key = place.id ?? place.name;
  if (mine?.dayId) return h('div', { class: 'row' }, h('span', { class: 'have grow' }, 'On Day ' + dayNumber(mine.dayId)));
  return h('div', { class: 'row' },
    n > 0 && button('add' + key, () => mine ? app.act('moveItem', { itemId: mine.id, dayId: app.openDay.id, index: app.trip.items.length }) : addToDay(place), { kind: 'soft grow' }, 'Add to Day ' + n),
    mine ? h('span', { class: 'have grow' }, 'Saved') : button('save' + key, () => saveIdea(place), { kind: 'plainer grow edge-line' }, 'Save to Ideas'));
}

export function openFound(place) {
  openPanel({
    title: place.name,
    body: () => app.trip && h('div', { class: 'stack' },
      h('div', {}, place.local && h('p', {}, place.local), place.address && h('p', {}, place.address), h('p', { class: 'quiet' }, [place.what ?? (place.category === 'Other' ? null : place.category), nearWords(place)].filter(Boolean).join(' · '))),
      foundButtons(place), mapButtons(googlePlace(place), applePlace(place)), h('p', { class: 'quiet' }, 'From ' + SOURCES[place.source] + '.'))
  });
}
