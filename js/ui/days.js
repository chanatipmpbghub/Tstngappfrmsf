// Plan, Days: one day as a list of times, with the map above.
import { app } from '../app.js';
import { clock, dayName, length } from '../schedule/dates.js';
import { endpoint, journeyOf } from '../schedule/travel.js';
import { h, button } from './dom.js';
import { sortable } from './drag.js';
import { icon } from './icons.js';
import { longText, timeBox, timeOf } from './forms.js';
import { guarded } from './guard.js';
import { openPanel } from './panel.js';
import { openPlace } from './place.js';
import { openStayForm } from './stay.js';
import { openTravel } from './travel.js';
import { BOOKING_WORDS, clashWords, dayWords, travelWords } from './words.js';

/** "16:40", "about 15:10", "00:30 next day". */
export const timeWords = (mins, shift, about) => (about ? 'about ' : '') + clock(mins) + (shift > 0 ? ' next day' : shift < 0 ? ' the day before' : '');

/** What is wrong with arriving here, in words, or null. */
export function timeWarning(row, target) {
  if (row.late) return `You would arrive at ${timeWords(row.arrive, row.dayShift)}, ${length(row.late)} late`;
  return row.spare !== null ? (row.spare ? `Only ${length(row.spare)} to spare` : 'No time to spare') + (target ? ` before ${target}` : '') : null;
}

export function render() {
  const v = app.view(), day = v.days.find(d => d.dayId === app.route.dayId), item = id => app.trip.items.find(i => i.id === id), at = ref => endpoint(app.trip, ref);
  const zones = new Map();
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Days' }, v.days.map(d => {
    const words = d.date ? dayName(d.date) : d.cityName, b = button('chip' + d.dayId, () => app.goTrip('day', d.dayId), { kind: 'chip', 'data-zone': d.dayId, 'aria-label': `Day ${d.number}, ${words}`, 'aria-pressed': String(d === day), style: { '--pin': `var(--city-${d.colour})` } }, `Day ${d.number}`, h('br'), d.date ? words.split(' ').slice(0, 2).join(' ') : words);
    if (d !== day) zones.set(d.dayId, b);
    return b;
  }));

  const list = h('div', { class: 'day-list sort' }, day.leaveAt !== null && h('p', { class: 'edge' }, icon('home', 18), `Leave ${at(day.rows[0].from).name} at ${timeWords(day.leaveAt, day.rows[0].dayShift)}`),
    day.rows.map(r => [r.free > 0 && h('p', { class: 'free' }, 'Free time, ' + length(r.free)), r.kind === 'leg' ? leg(v, r) : stop(v, r, item(r.itemId))]), home(day, at));
  sortable(list, { zones: () => [...zones.values()], onDrop: (itemId, index, zone) => app.act('moveItem', { itemId, dayId: zone ?? day.dayId, index: zone ? app.trip.items.length : index }) });
  const empty = !app.trip.items.some(i => i.dayId === day.dayId);

  return {
    map: dayMap(v, day, item, at),
    top: chips,
    ready() { const b = chips.querySelector('[aria-pressed=true]'); chips.scrollLeft = b.offsetLeft - chips.clientWidth / 2 + b.offsetWidth / 2; },
    body: [
      h('div', {}, h('h2', {}, (day.date ? dayName(day.date) : 'Day ' + day.number) + ', ' + day.cityName), day.town && h('p', { class: 'quiet' }, 'Day trip to ' + day.town.name),
        h('p', { class: 'quiet' }, `Travelling ${length(day.travelling)} · Free ${length(day.free)}` + (day.unknown ? `, ${day.unknown === 1 ? 'one journey' : day.unknown + ' journeys'} not counted` : ''))),
      day.notes && h('p', { class: 'card pad notes' }, day.notes),
      day.rows.length > 0 && list,
      empty && h('p', { class: 'card pad center quiet' }, 'Nothing planned yet. Add a place, or pick one from Ideas.'),
      h('div', { class: 'row' }, button('Add place', () => app.goTrip('explore'), { kind: 'soft grow' }, icon('plus'), 'Add place'), button('Start time and notes', () => openDay(day), { kind: 'plainer grow edge-line' }))
    ],
    foot: facts(day, item, at)
  };
}

function stop(v, r, i) {
  const clash = v.conflicts.find(c => c.kind === 'place' && c.id === i.id), sub = length(i.mins) + (i.booking.state === 'none' ? '' : ', ' + BOOKING_WORDS[i.booking.state].toLowerCase());
  const time = i.lock ? timeWords(i.lock.time, i.lock.shift ?? 0) : timeWords(r.arrive, r.dayShift, r.about), warn = timeWarning(r), other = clash && clashWords(clash);
  return h('div', { class: 'card stop', 'data-id': i.id },
    button('stop' + i.id, () => openPlace(i.id), { kind: 'stop-main', 'aria-label': [`Stop ${r.n}`, i.place.name, time, sub, i.lock && 'locked', warn, other].filter(Boolean).join(', ') },
      h('span', { class: 'number', style: { '--pin': `var(--city-${v.days.find(d => d.dayId === i.dayId).colour})` } }, String(r.n)), h('span', { class: 'time' }, time), h('span', { class: 'stop-text' }, h('b', { 'data-name': '' }, i.place.name), h('small', {}, sub), warn && h('span', { class: 'alarm' }, warn), other && h('span', { class: 'alarm' }, other)),
      i.lock && icon('lock', 18)),
    h('span', { class: 'grip', 'data-grip': '', 'aria-hidden': 'true' }, icon('grip', 18)));
}

function leg(v, r) {
  const j = journeyOf(app.trip, r.from, r.to), clash = j && v.conflicts.find(c => c.id === j.id), other = clash && clashWords(clash);
  const words = travelWords(r.travel, r), wrong = r.late ? `It leaves ${length(r.late)} before you can be there` : r.spare !== null ? timeWarning(r) : null;
  return button(r.from + r.to, () => openTravel(r.from, r.to), { kind: 'way', 'aria-label': [words, wrong, other].filter(Boolean).join(', ') }, icon(r.travel.mode), h('span', {}, words, wrong && h('span', { class: 'alarm' }, wrong), other && h('span', { class: 'alarm' }, other)));
}

/** Where the day ends, when it ends with a journey. */
function home(day, at) {
  const r = day.rows.at(-1);
  return r?.kind === 'leg' && !r.to.startsWith('home:') && h('p', { class: 'edge' }, icon('home', 18), `${at(r.to).name} at ${timeWords(r.arrive, r.arriveShift, r.about || r.travel.mins === null)}`);
}

/** The chosen day in its colour with numbers. Other days in the same city are small and pale. */
function dayMap(v, day, item, at) {
  const stops = day.rows.filter(r => r.kind === 'stop').map(r => ({ id: r.itemId, n: r.n, ...spot(item(r.itemId).place), colour: day.colour })), city = v.cities.find(c => c.id === day.cityId);
  const ends = [city.stay && 'city:' + city.id, day.town && 'town:' + day.dayId].filter(Boolean).map(ref => ({ id: ref, ...spot(at(ref)), colour: day.colour })), shown = [...stops, ...ends], ids = new Set(shown.map(p => p.id));
  const legs = day.rows.filter(r => r.kind === 'leg' && ids.has(r.from) && ids.has(r.to));
  const others = v.days.filter(d => d !== day && d.cityId === day.cityId).flatMap(d => app.trip.items.filter(i => i.dayId === d.dayId).map(i => ({ id: i.id, ...spot(i.place), name: `${i.place.name}, Day ${d.number}`, colour: day.colour, faded: true })));
  return {
    points: [...others, ...shown], lines: legs.map(r => ({ colour: day.colour, ids: [r.from, r.to] })),
    aim: city.place.lat === null ? null : { ...spot(city.place), zoom: 11 },
    onTap(id) {
      if (id.startsWith('city:')) openStayForm(city.id);
      else if (id.startsWith('town:')) return;
      else if (item(id).dayId === day.dayId) openPlace(id); else app.goTrip('day', item(id).dayId);
    }
  };
}
const spot = ({ name, lat, lon }) => ({ name, lat, lon });

/** On a wide screen: four facts under the map. */
function facts(day, item, at) {
  const locked = day.rows.find(r => r.kind === 'stop' && r.locked), city = app.view().cities.find(c => c.id === day.cityId);
  const fact = (name, words) => h('div', { class: 'card fact' }, h('small', {}, name), h('b', {}, words));
  return h('div', { class: 'facts' }, fact('Travelling', length(day.travelling)), fact('Free time', length(day.free)), fact('First fixed time', locked ? timeWords(item(locked.itemId).lock.time, item(locked.itemId).lock.shift ?? 0) : 'None'), fact('Start and end', city.stay ? at('city:' + city.id).name : 'No hotel yet'));
}

function openDay(day) {
  const start = timeBox('The day starts at', day.start), notes = longText('Notes', day.notes);
  openPanel({ title: dayWords(day), body: h('div', { class: 'stack' }, start, notes), form: { onSave: guarded(() => { const d = app.trip.days.find(x => x.id === day.dayId); return d && [d.start, d.notes]; }, () => app.act('saveDay', { dayId: day.dayId, start: timeOf(start.input), notes: notes.input.value.trim() })) } });
}
