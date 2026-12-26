// Plan, Ideas: places without a day, and places you looked at.
import { app } from '../app.js';
import { samePlace } from '../services/places.js';
import { h, button } from './dom.js';
import { cityFirst } from './explore.js';
import { dayNumber, inTrip, nearWords, saveIdea } from './found.js';
import { icon } from './icons.js';
import { openPlace } from './place.js';

const KEEP = 20;

/** Notes, on this device only, that a place was looked at. */
export function remember(place) {
  const { id } = app.trip, all = app.settings.recent ?? {}, list = [place, ...(all[id] ?? []).filter(p => !samePlace(p, place))].slice(0, KEEP);
  app.set('recent', { ...all, [id]: list });
}

export function render() {
  const v = app.view(), n = dayNumber(app.openDay?.id), recent = (app.settings.recent?.[app.trip.id] ?? []).filter(p => !inTrip(p));
  const map = { points: v.ideas.map(i => ({ id: i.id, name: i.place.name, lat: i.place.lat, lon: i.place.lon, colour: 0 })), lines: [], onTap: openPlace };
  if (!v.cities.length && !v.ideas.length) return { map, wideMap: true, body: cityFirst() };
  return {
    map, wideMap: true,
    body: [
      h('p', { class: 'quiet' }, 'Places you like that have no day yet.'),
      v.ideas.map(i => h('div', { class: 'card pad stack' },
        button('idea' + i.id, () => openPlace(i.id), { kind: 'found-text', 'aria-label': i.place.name + ', details' }, h('span', {}, h('b', {}, i.place.name), h('small', {}, [i.place.category === 'Other' ? null : i.place.category, nearWords(i.place)].filter(Boolean).join(' · ')))),
        h('div', { class: 'row' },
          n > 0 && button('add' + i.id, () => app.act('moveItem', { itemId: i.id, dayId: app.openDay.id, index: app.trip.items.length }), { kind: 'soft grow', 'aria-label': `Add ${i.place.name} to Day ${n}` }, 'Add to Day ' + n),
          button('remove' + i.id, () => app.act('removeItem', { itemId: i.id }), { kind: 'plainer grow', 'aria-label': 'Remove ' + i.place.name }, 'Remove')))),
      !v.ideas.length && h('p', { class: 'card pad center quiet' }, 'No ideas yet. Save places from Explore, and they wait here.'),
      recent.length > 0 && [h('h2', { class: 'gap' }, 'Recently viewed'), h('div', { class: 'card list' }, recent.map(p => h('div', { class: 'line' }, h('span', {}, p.name), button('recent' + p.name, () => saveIdea(p), { kind: 'plain square-wide', 'aria-label': 'Save ' + p.name }, 'Save'))))],
      button('Find more places', () => app.goTrip('explore'), { kind: 'soft' }, icon('plus'), 'Find more places')
    ]
  };
}
