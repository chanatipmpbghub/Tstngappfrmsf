// Plan, Cities: where you sleep, and for how long.
import { app } from '../app.js';
import { dayName } from '../schedule/dates.js';
import { travel, journeyOf } from '../schedule/travel.js';
import { h, button } from './dom.js';
import { sortable } from './drag.js';
import { icon } from './icons.js';
import { choose, openPanel } from './panel.js';
import { openStart } from './menu.js';
import { openCitySearch } from './search.js';
import { openStayForm } from './stay.js';
import { openTravel } from './travel.js';
import { BOOKING_WORDS, clashWords, count, dayWords, travelWords } from './words.js';

export function render() {
  const v = app.view(), { cities, days, trip } = v;
  if (!cities.length) return { map: cityMap(v), wideMap: true, body: [trip.start && h('p', { class: 'quiet' }, `Starts ${dayName(trip.start)}.`), h('div', { class: 'card pad stack center' }, h('h2', {}, 'Where do you want to go?'), h('p', { class: 'quiet' }, 'Add a city, a town or an island. You can change everything later.'), button('Add city', addCity, { kind: 'main' }, icon('plus'), 'Add city'))] };

  const list = h('div', { class: 'stack sort' }, cities.flatMap((c, i) => [cityCard(v, c, i), i < cities.length - 1 && journey(v, 'city:' + c.id, 'city:' + cities[i + 1].id)]));
  sortable(list, { onDrop: (cityId, to) => app.act('moveCity', { cityId, to }) });
  return {
    map: cityMap(v), wideMap: true,
    body: [
      trip.start ? h('p', { class: 'quiet' }, `Starts ${dayName(trip.start)}, ends ${dayName(v.end)}. Change the nights and later dates follow.`)
        : h('div', { class: 'stack' }, h('p', { class: 'quiet' }, 'No first day yet. Each city still keeps its nights.'), button('Choose the first day', openStart)),
      journey(v, 'home:out', 'city:' + cities[0].id, 'Getting there'),
      list,
      journey(v, 'city:' + cities.at(-1).id, 'home:back', 'Getting home'),
      h('div', { class: 'row' }, button('Add city', addCity, { kind: 'soft grow' }, icon('plus'), 'Add city'), days.some(d => !d.town) && button('Add day trip', addDayTrip, { kind: 'soft grow' }, icon('plus'), 'Add day trip'))
    ]
  };
}

/** Cities as dots, joined in the order you visit them. Tapping one opens its first day. */
export const cityMap = v => ({
  points: v.cities.map(c => ({ id: c.id, name: c.name, lat: c.place.lat, lon: c.place.lon, colour: c.colour })),
  lines: v.cities.slice(1).map((c, i) => ({ colour: c.colour, dotted: true, ids: [v.cities[i].id, c.id] })),
  onTap: id => app.goTrip('day', v.days.find(d => d.cityId === id)?.dayId)
});

function cityCard(v, c, i) {
  const nights = n => app.act('setNights', { cityId: c.id, nights: n }), clash = v.conflicts.find(x => x.kind === 'stay' && x.id === c.stay?.id);
  const trips = v.days.filter(d => d.cityId === c.id && d.town);
  return h('section', { class: 'card pad city', 'data-id': c.id, 'aria-label': c.name },
    h('div', { class: 'city-head' },
      h('span', { class: 'grip', 'data-grip': '', 'aria-hidden': 'true' }, icon('grip')),
      button(c.name + ' menu', () => cityMenu(c, i), { kind: 'city-name', 'aria-label': c.name + ', more choices' },
        h('span', {}, h('span', { class: 'city-title' }, h('span', { class: 'dot-mark', style: { '--pin': `var(--city-${c.colour})` } }), h('span', { 'data-name': '' }, c.name)), c.range && h('small', {}, c.range)), icon('more', 18)),
      h('div', { class: 'stepper' }, button('−' + c.id, () => c.nights > 1 ? nights(c.nights - 1) : askLastNight(c, i), { kind: 'step', 'aria-label': 'One night fewer in ' + c.name }, '−'),
        h('span', { class: 'step-value' }, count(c.nights, 'night')), button('+' + c.id, () => nights(c.nights + 1), { kind: 'step', 'aria-label': 'One night more in ' + c.name }, '+'))),
    c.place.lat === null && button('Not on the map yet', () => findCity(c), { kind: 'inset' }, h('span', {}, 'Not on the map yet'), h('b', {}, 'Find it')),
    button('stay' + c.id, () => openStayForm(c.id), { kind: 'inset', 'aria-label': c.stay ? `${c.stay.place.name}, ${BOOKING_WORDS[c.stay.booking.state]}` : 'Where will you stay in ' + c.name },
      h('span', {}, c.stay?.place.name ?? 'Where will you stay?'), h('b', { class: c.stay?.booking.state === 'todo' ? 'danger' : '' }, c.stay ? BOOKING_WORDS[c.stay.booking.state] : icon('plus', 18))),
    clash && h('p', { class: 'warning' }, clashWords(clash)),
    trips.map(d => { const words = `Day trip to ${d.town.name}, ${d.date ? dayName(d.date) : 'Day ' + d.number}`; return button(words, () => dayTripMenu(d), { kind: 'inset thin' }, h('span', {}, words), icon('next', 18)); }));
}

function journey(v, from, to, label) {
  const { trip } = v, j = journeyOf(trip, from, to), clash = j && v.conflicts.find(c => c.id === j.id), other = clash && clashWords(clash), planned = !label || j, t = planned && travel(trip, from, to);
  const words = label ? `${label}: ${planned ? travelWords(t) : 'add a flight or train'}` : travelWords(t);
  return button(from + to, () => openTravel(from, to), { kind: 'way', 'aria-label': [words, other].filter(Boolean).join(', ') }, icon(t?.mode ?? 'plane'), h('span', {}, words, other && h('span', { class: 'alarm' }, other)));
}

const addCity = () => openCitySearch({ title: 'Add city', onPick: place => app.act('addCity', { place }) });
const findCity = c => openCitySearch({ title: 'Find ' + c.name, own: false, onPick: place => app.act('setCityPlace', { cityId: c.id, place }) });

function addDayTrip() {
  openCitySearch({
    title: 'Add day trip',
    async onPick(place) {
      const days = app.view().days.filter(d => !d.town);
      const dayId = await choose({ title: 'Which day?', text: `You sleep in the same hotel and go to ${place.name} for the day.`, choices: days.map(d => [dayWords(d), d.dayId, null, d.cityName]) });
      if (dayId) await app.act('addDayTrip', { dayId, place });
    }
  });
}

async function dayTripMenu(d) {
  const what = await choose({ title: `Day trip to ${d.town.name}`, choices: [['Open this day', 'open'], ['Remove the day trip', 'remove', 'danger', 'Its places stay on that day.']] });
  if (what === 'open') app.goTrip('day', d.dayId);
  if (what === 'remove') app.act('removeDayTrip', { dayId: d.dayId });
}

function cityMenu(c, i) {
  const last = app.trip.cities.length - 1, move = to => app.act('moveCity', { cityId: c.id, to });
  const items = [
    i > 0 && ['Move earlier', () => move(i - 1)], i < last && ['Move later', () => move(i + 1)],
    ['Open its first day', () => app.goTrip('day', app.view().days.find(d => d.cityId === c.id)?.dayId)],
    i > 0 && c.nights === 1 && ['Make it a day trip from ' + app.trip.cities[i - 1].place.name, () => app.act('cityToDayTrip', { cityId: c.id })],
    ['Remove ' + c.name, () => app.act('removeCity', { cityId: c.id }), 'danger']
  ].filter(Boolean);
  const panel = openPanel({ title: c.name, body: h('div', { class: 'card list' }, items.map(([label, run, kind]) => button(label, () => { panel.close(); run(); }, { kind: 'line ' + (kind ?? '') }))) });
}

/** The last night of a city cannot just disappear, so the person chooses what should happen. */
async function askLastNight(c, i) {
  const before = app.trip.cities[i - 1]?.place.name;
  const what = await choose({
    title: `${c.name} has only one night`, text: 'What would you like to do?',
    choices: [before && ['Make it a day trip from ' + before, 'trip', null, `You sleep in ${before} that night instead. No dates move.`], ['Remove ' + c.name, 'remove', null, 'Its places go to Ideas. Later dates move.'], ['Keep one night', 'keep', null, 'Change nothing']].filter(Boolean)
  });
  if (what === 'trip') app.act('cityToDayTrip', { cityId: c.id });
  if (what === 'remove') app.act('removeCity', { cityId: c.id });
}
