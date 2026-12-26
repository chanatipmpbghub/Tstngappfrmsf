// Explore: places of one kind in the part of the map on screen, and search by name.
import { app } from '../app.js';
import { boxAround, middle } from '../services/archive.js';
import { BUTTONS, KINDS, kindOf } from '../services/kinds.js';
import { placesAround, placesIn, search } from '../services/places.js';
import { asking } from '../services/online.js';
import { keep } from './around.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { addToDay, foundButtons, nearWords, openFound } from './found.js';
import { remember } from './ideas.js';
import { openOwn } from './own.js';
import { choose } from './panel.js';
import { failure, searchBox, waiting } from './search.js';
import { dayWords } from './words.js';

const STEP = 20;               // places in the list at a time; the others are dots on the map
const TYPED = 400, MOVED = 700; // how long to wait after the last letter, and after the map stood still
const WIDEST = 25;             // km from the middle, when the map shows a whole country

/**
 * What is asked, kept while you look at other screens. spot: a city. box: a part of the map, once a hand moved it, and view: all of that map.
 * words: what was typed. far: a name is looked for in the whole world. at: the part of the map shown last. now: the newest answer { key, kind: 'loading'|'found'|'failed', places, partial, all, box, why }.
 */
let state = { trip: null }, top, rest, input;

/** Forgets what belongs to one question: the length of the list, and looking farther away. */
const FRESH = { most: STEP, far: false };
const asked = () => state.words ? kindOf(state.words) : state.kind; // null: a name

export function render() {
  const v = app.view(), open = app.openDay, day = open && v.days.find(d => d.dayId === open.id);
  if (!day) return { map: { points: [], lines: [] }, wideMap: true, body: cityFirst() };
  if (state.trip !== app.trip.id) begin();
  const spots = spotsFor(v, day);
  if (!spots.some(s => s.id === state.spot?.id)) goTo(spots.find(s => s.id === (day.town ? 'town' : day.cityId)));
  state.spot = spots.find(s => s.id === state.spot.id);
  if (state.spot.lat === null) return { map: { points: [], lines: [] }, wideMap: true, top: null, body: h('div', { class: 'card pad stack center' }, h('p', {}, `${state.spot.name} is not on the map yet, so nothing can be found around it.`), button('Go to Cities', () => app.goTrip('cities'), { kind: 'main' })) };
  look();

  const now = state.now, all = now.places ?? [], shown = all.slice(0, state.most), left = all.length - shown.length, colour = v.cities.find(c => c.id === day.cityId).colour, kind = asked(), busy = now.kind === 'loading';
  for (const a of ['aria-label', 'placeholder']) input.setAttribute(a, state.box ? 'Search this part of the map' : 'Search in ' + state.spot.name);
  const chips = rest.querySelector('.filters'), at = chips?.scrollLeft;
  rest.replaceChildren(...[
    spots.length > 1 && h('div', { class: 'segments', role: 'group', 'aria-label': 'Where to look' }, spots.map(s => button(s.name, () => { goTo(s); app.emit(); }, { kind: 'segment', 'aria-pressed': String(!state.box && s.id === state.spot.id) }))),
    h('div', { class: 'filters slide', role: 'group', 'aria-label': 'Kind of place' }, BUTTONS.map(k => button(KINDS[k].label, () => pick(k), { kind: 'filter', 'aria-pressed': String(k === kind) })))
  ].filter(Boolean));
  if (at) rest.querySelector('.filters').scrollLeft = at;

  // a name: the part of the map with the best answers, and until they are there what is on screen now
  state.at = state.view ?? (kind ? state.box ?? now.box : now.view) ?? (kind ? null : state.at) ?? boxAround(state.spot, 6);
  const place = state.box ? 'this part of the map' : state.spot.name, name = !kind && now.kind === 'found' && `“${state.words}”`;

  return {
    top,
    map: {
      points: [...v.days.find(d => d === day).rows.filter(r => r.kind === 'stop').map(r => app.trip.items.find(i => i.id === r.itemId)).map(i => ({ id: i.id, name: i.place.name + ', Day ' + day.number, lat: i.place.lat, lon: i.place.lon, colour, faded: true })),
        ...shown.map((p, i) => ({ id: p.id, n: i + 1, name: p.name, lat: p.lat, lon: p.lon, colour }))],
      lines: [], places: all.slice(state.most),
      view: state.at,
      onTap: id => { const p = all.find(x => x.id === id); if (p) show(p); },
      onMove: moved
    },
    body: [
      button('For ' + dayWords(day), pickDay, { kind: 'plain day-pick', key: 'pick-day' }, `For ${dayWords(day)}, ${day.cityName}`, icon('next', 16)),
      state.box && button('Back to ' + state.spot.name, () => { goTo(state.spot); app.emit(); }, { kind: 'plain back-to', key: 'back-to' }, icon('back', 16), 'Back to ' + state.spot.name),
      busy && !all.length && waiting(4),
      now.kind === 'failed' && failure(now.why, again),
      now.kind === 'found' && !all.length && h('p', { class: 'card pad' }, state.words && !kind ? `Nothing found for “${state.words}”.` : state.box ? 'Nothing found in this part of the map. Move the map, or zoom out.' : `Nothing found around ${state.spot.name}. Move the map to look somewhere else.`),
      all.length > 0 && h('p', { class: 'quiet', role: 'status' }, busy ? 'Looking in this part of the map…' : name ? nameWords(all.length, now, name, place) : countWords(all.length), now.more ? ' Still looking…' : !busy && now.all === false && ' There is more here: zoom in to see it.'),
      shown.map((p, i) => card(p, i + 1, colour)),
      left > 0 && button('More places', () => { state.most += STEP; app.emit(); }, { kind: 'soft' }, `Show ${Math.min(STEP, left)} more`),
      name && !now.far && left <= 0 && button('Look farther away', () => { state.far = true; app.emit(); }, { kind: 'soft' }),
      button('Add it myself', addOwn, { kind: 'soft' }, icon('plus'), 'Add it myself'),
      now.partial && h('p', { class: 'quiet' }, 'Some places may be missing, because one of the sources isn’t answering.'),
      shown.length > 0 && h('p', { class: 'quiet' }, 'Places come from Wikipedia, OpenStreetMap and Overture Maps. Check opening hours before you go.')
    ]
  };
}

const places = n => `${n >= 300 ? 'The best 300' : n} ${n === 1 ? 'place' : 'places'}`;
const countWords = n => `${places(n)} ${state.box ? 'in this part of the map' : 'around ' + state.spot.name}.`;
const nameWords = (n, { near, far }, name, place) => !far ? `${places(n)} for ${name} near ${place}.` : near ? `${places(n)} for ${name}, ${near} of them near ${place}.` : `Nothing near ${place} is called ${name}. ${n === 1 ? 'This is' : 'These are'} farther away.`;

export const cityFirst = () => h('div', { class: 'card pad stack center' }, h('h2', {}, 'Add a city first'), h('p', { class: 'quiet' }, 'Then the app can show places around it.'), button('Go to Cities', () => app.goTrip('cities'), { kind: 'main' }));

function begin() {
  state.now?.stop?.abort();
  clearTimeout(state.timer);
  clearTimeout(state.still);
  state = { trip: app.trip.id, spot: null, kind: BUTTONS[0], words: '', box: null, view: null, at: null, ...FRESH, now: { key: null } };
  rest = h('div', { class: 'stack' });
  const search = searchBox('Search', typed);
  input = search.querySelector('input');
  top = h('div', { class: 'explore-top stack' }, search, rest);
}

/** Looks around a city again. */
function goTo(spot) { clearTimeout(state.still); Object.assign(state, { spot, box: null, view: null, at: null, ...FRESH }); }

/** One of the buttons for a kind. */
function pick(kind) {
  input.value = '';
  Object.assign(state, { kind, words: '', ...FRESH });
  app.emit();
}

function typed(text) {
  const words = text.trim().replace(/\s+/g, ' '), next = words.length < 2 ? '' : words;
  if (next === state.words) return;
  Object.assign(state, { words: next, ...FRESH, wait: TYPED });
  if (next && !kindOf(next)) state.view = null; // the results decide what the map shows
  app.emit();
}

/** A hand moved the map: look there, once it stands still. */
function moved(view) {
  const { lat, lon } = middle(view), widest = boxAround({ lat, lon }, WIDEST), n = x => +x.toFixed(3);
  state.view = view;
  clearTimeout(state.still);
  state.still = setTimeout(() => {
    state.box = { south: n(Math.max(view.south, widest.south)), west: n(Math.max(view.west, widest.west)), north: n(Math.min(view.north, widest.north)), east: n(Math.min(view.east, widest.east)) };
    state.part = widest.north < view.north || widest.east < view.east;
    Object.assign(state, FRESH);
    if (app.route.screen === 'explore' && app.trip?.id === state.trip) app.emit();
  }, MOVED);
}

/** Where you can look: the day's city, its day-trip town, and the city you leave that day. */
function spotsFor(v, day) {
  const n = v.cities.findIndex(c => c.id === day.cityId), first = v.days.find(d => d.cityId === day.cityId) === day, spot = c => ({ id: c.id, name: c.name, lat: c.place.lat, lon: c.place.lon });
  return [first && n > 0 && spot(v.cities[n - 1]), spot(v.cities[n]), day.town && { id: 'town', name: day.town.name, lat: day.town.lat, lon: day.town.lon }].filter(Boolean);
}

/** Asks what the screen is about, once for each question. */
function look() {
  const { spot, box, words } = state, kind = asked(), name = kind ? '' : words, about = JSON.stringify([kind, name]) + (state.far && name ? ' far' : ''), key = about + JSON.stringify(box ?? [spot.lat, spot.lon]);
  const before = state.now, back = before.kind === 'failed' && before.why === 'offline' && app.online;
  if (before.key === key && !back) return;
  before.stop?.abort();
  clearTimeout(state.timer);
  const stop = new AbortController(), mine = state.now = { key, about, stop, kind: 'loading', places: before.about === about && !back ? before.places : undefined };
  const tell = more => { if (state.now === mine) { Object.assign(mine, more); app.emit(); } };
  const found = (r, more = false) => tell({ kind: 'found', more, places: settled(mine.fresh ? mine.places : null, mine.places, r.places), box: r.box, view: r.view, near: r.near, far: r.far, partial: r.partial, all: r.all !== false && !(box && state.part), fresh: true });
  const ask = () => {
    const opts = { ...asking(stop.signal), onPart: r => found(r, true), onAll: l => { if (state.now === mine) keep(l); } };
    (name ? search(name, box ? { ...middle(box), box, name: spot.name } : spot, { ...opts, far: state.far }) : box ? placesIn(box, kind, opts) : placesAround(spot, kind, opts))
      .then(r => found(r), e => { if (e.name !== 'AbortError') tell({ kind: 'failed', why: e.kind ?? 'bad', places: undefined }); });
  };
  state.timer = setTimeout(ask, state.wait ?? 0);
  state.wait = 0;
}

const same = p => p.name + ',' + p.lat;
/** The same place keeps its ID when more answers arrive, and the list keeps its order once someone scrolls through it. */
function settled(shown, before, places) {
  const ids = new Map((before ?? []).map(p => [same(p), p.id])), next = places.map(p => ({ ...p, id: ids.get(same(p)) ?? p.id }));
  if (!shown?.length || !(document.querySelector('.scroll')?.scrollTop > 40)) return next;
  const had = new Map(shown.map((p, i) => [same(p), i]));
  return next.sort((a, b) => (had.get(same(a)) ?? 1e6) - (had.get(same(b)) ?? 1e6));
}

function again() { state.now = { key: null }; app.emit(); }

function card(p, n, colour) {
  return h('div', { class: 'card pad stack found' },
    button('found' + p.id, () => show(p), { kind: 'found-text', 'aria-label': [p.name, p.what, p.address, nearWords(p)].filter(Boolean).join(', ') }, h('span', { class: 'number', style: { '--pin': `var(--city-${colour})` } }, String(n)),
      h('span', {}, h('b', { 'data-name': '' }, p.name), (p.what || p.address) && h('small', {}, [p.what, p.address].filter(Boolean).join(' · ')), h('small', {}, nearWords(p)))),
    foundButtons(p));
}

function show(p) { remember(p); openFound(p); }

function addOwn() { openOwn({ near: state.box ? { ...middle(state.box), name: 'this part of the map' } : state.spot, name: asked() ? '' : state.words, kinds: true, onSave: addToDay }); }

async function pickDay() {
  const dayId = await choose({ title: 'Plan which day?', choices: app.view().days.map(d => [dayWords(d), d.dayId, null, d.cityName]) });
  if (!dayId) return;
  goTo(null);
  app.setOpenDay(dayId);
}
