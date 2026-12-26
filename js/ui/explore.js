// Explore: places near the city you are planning, and search by name.
import { app } from '../app.js';
import { nearby } from '../services/places.js';
import { asking } from '../services/online.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { addToDay, foundButtons, nearWords, openFound } from './found.js';
import { remember } from './ideas.js';
import { openOwn } from './own.js';
import { choose } from './panel.js';
import { createSearch, failure, searchBox, waiting } from './search.js';
import { dayWords } from './words.js';

const FILTERS = ['All', 'Indoors', 'Nature', 'Food'], MOST = 30;
/** What is on screen, kept while you look at other screens. near: around the city; hits: found by name, or null. */
let state = { trip: null }, top, rest, finder;

export function render() {
  const v = app.view(), open = app.openDay, day = open && v.days.find(d => d.dayId === open.id);
  if (!day) return { map: { points: [], lines: [] }, wideMap: true, body: cityFirst() };
  if (state.trip !== app.trip.id) begin();
  const spots = spotsFor(v, day);
  if (!spots.some(s => s.id === state.spot?.id)) state.spot = spots.find(s => s.id === (day.town ? 'town' : day.cityId));
  state.spot = spots.find(s => s.id === state.spot.id);
  if (state.spot.lat === null) return { map: { points: [], lines: [] }, wideMap: true, top: null, body: h('div', { class: 'card pad stack center' }, h('p', {}, `${state.spot.name} is not on the map yet, so nothing can be found around it.`), button('Go to Cities', () => app.goTrip('cities'), { kind: 'main' })) };
  look();

  const now = state.hits ?? state.near, all = now.places ?? [], shown = all.filter(p => state.filter === 'All' || p.category === state.filter).slice(0, MOST), colour = v.cities.find(c => c.id === day.cityId).colour;
  const input = top.querySelector('input');
  for (const a of ['aria-label', 'placeholder']) input.setAttribute(a, 'Search in ' + state.spot.name);
  rest.replaceChildren(...[
    spots.length > 1 && h('div', { class: 'segments', role: 'group', 'aria-label': 'Where to look' }, spots.map(s => button(s.name, () => { state.spot = s; finder.again(); app.emit(); }, { kind: 'segment', 'aria-pressed': String(s.id === state.spot.id) }))),
    h('div', { class: 'filters', role: 'group', 'aria-label': 'Kind of place' }, FILTERS.map(f => button(f, () => { state.filter = f; app.emit(); }, { kind: 'filter', 'aria-pressed': String(f === state.filter) })))
  ].filter(Boolean));

  return {
    top,
    map: {
      points: [...v.days.find(d => d === day).rows.filter(r => r.kind === 'stop').map(r => app.trip.items.find(i => i.id === r.itemId)).map(i => ({ id: i.id, name: i.place.name + ', Day ' + day.number, lat: i.place.lat, lon: i.place.lon, colour, faded: true })),
        ...shown.map((p, i) => ({ id: p.id, n: i + 1, name: p.name, lat: p.lat, lon: p.lon, colour }))],
      lines: [], aim: { lat: state.spot.lat, lon: state.spot.lon, zoom: 12 },
      onTap: id => { const p = shown.find(x => x.id === id); if (p) show(p); }
    },
    body: [
      button('For ' + dayWords(day), pickDay, { kind: 'plain day-pick', key: 'pick-day' }, `For ${dayWords(day)}, ${day.cityName}`, icon('next', 16)),
      now.kind === 'loading' && waiting(4),
      now.kind === 'failed' && failure(now.why, again),
      now.kind === 'found' && !shown.length && h('p', { class: 'card pad' }, state.hits ? `Nothing found for “${state.hits.q}”.` : `Nothing found here${state.filter === 'All' ? '' : ' for ' + state.filter}.`),
      shown.map((p, i) => card(p, i + 1, colour)),
      button('Add it myself', addOwn, { kind: 'soft' }, icon('plus'), 'Add it myself'),
      now.partial && h('p', { class: 'quiet' }, 'Some places may be missing, because one of the two sources isn’t answering.'),
      shown.length > 0 && h('p', { class: 'quiet' }, 'Places come from Wikipedia and OpenStreetMap. Check opening hours before you go.')
    ]
  };
}

export const cityFirst = () => h('div', { class: 'card pad stack center' }, h('h2', {}, 'Add a city first'), h('p', { class: 'quiet' }, 'Then the app can show places around it.'), button('Go to Cities', () => app.goTrip('cities'), { kind: 'main' }));

function begin() {
  finder?.end();
  state = { trip: app.trip.id, spot: null, filter: 'All', near: { key: null }, hits: null };
  finder = createSearch({ near: () => state.spot }, s => { state.hits = s.kind === 'idle' ? null : s; app.emit(); });
  rest = h('div', { class: 'stack' });
  top = h('div', { class: 'explore-top stack' }, searchBox('Search', t => finder.type(t)), rest);
}

/** Where you can look: the day's city, its day-trip town, and the city you leave that day. */
function spotsFor(v, day) {
  const n = v.cities.findIndex(c => c.id === day.cityId), first = v.days.find(d => d.cityId === day.cityId) === day, spot = c => ({ id: c.id, name: c.name, lat: c.place.lat, lon: c.place.lon });
  return [first && n > 0 && spot(v.cities[n - 1]), spot(v.cities[n]), day.town && { id: 'town', name: day.town.name, lat: day.town.lat, lon: day.town.lon }].filter(Boolean);
}

/** Asks for places around the spot, once for each spot. */
function look() {
  const { lat, lon } = state.spot, key = lat + ',' + lon, back = state.near.kind === 'failed' && state.near.why === 'offline' && app.online;
  if (state.near.key === key && !back) return;
  state.near.stop?.abort();
  const stop = new AbortController(), mine = state.near = { key, kind: 'loading', stop }, tell = more => { if (state.near === mine) { Object.assign(mine, more); app.emit(); } };
  nearby(state.spot, { ...asking(stop.signal), onPart: places => tell({ kind: 'found', places: named(places) }) })
    .then(r => tell({ kind: 'found', places: named(r.places), partial: r.partial }), e => { if (e.name !== 'AbortError') tell({ kind: 'failed', why: e.kind ?? 'bad' }); });
}
/** Keeps the same ID for the same place when the second answer arrives. */
const named = places => places.map(p => ({ ...p, id: state.near.places?.find(q => q.name === p.name && q.lat === p.lat)?.id ?? p.id }));

function again() { if (state.hits) finder.again(); else { state.near = { key: null }; app.emit(); } }

function card(p, n, colour) {
  return h('div', { class: 'card pad stack found' },
    button('found' + p.id, () => show(p), { kind: 'found-text', 'aria-label': [p.name, p.address, nearWords(p)].filter(Boolean).join(', ') }, h('span', { class: 'number', style: { '--pin': `var(--city-${colour})` } }, String(n)),
      h('span', {}, h('b', { 'data-name': '' }, p.name), p.address && h('small', {}, p.address), h('small', {}, nearWords(p)))),
    foundButtons(p));
}

function show(p) { remember(p); openFound(p); }

function addOwn() { openOwn({ near: state.spot, name: state.hits?.q ?? '', kinds: true, onSave: addToDay }); }

async function pickDay() {
  const dayId = await choose({ title: 'Plan which day?', choices: app.view().days.map(d => [dayWords(d), d.dayId, null, d.cityName]) });
  if (!dayId) return;
  state.spot = null;
  app.setOpenDay(dayId);
}
