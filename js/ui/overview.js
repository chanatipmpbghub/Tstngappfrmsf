// Overview: the whole trip on one screen.
import { app } from '../app.js';
import { dayName, daysBetween } from '../schedule/dates.js';
import { backupDue } from '../schedule/summary.js';
import { cityMap } from './cities.js';
import { openBudget, openCost, TYPE_NAMES } from './costs.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { money } from './forms.js';
import { openNotes, openStart } from './menu.js';
import { openPlace } from './place.js';
import { backUp } from './share.js';
import { openStayForm } from './stay.js';
import { openTravel } from './travel.js';
import { clashWords, count, localDate } from './words.js';

export function render() {
  const v = app.view(), { trip, days, cities, totals: t } = v;
  const reminder = backupLine(trip), notes = trip.notes && button('notes', openNotes, { kind: 'card pad notes', 'aria-label': 'Notes: ' + trip.notes }, trip.notes);
  if (!cities.length) return { map: cityMap(v), wideMap: true, body: [reminder, h('div', { class: 'card pad stack center' }, h('h2', {}, 'Where do you want to go?'), h('p', { class: 'quiet' }, 'Add your first city, and the whole trip shows here.'), button('Go to Cities', () => app.goTrip('cities'), { kind: 'main' })), notes] };
  return {
    map: cityMap(v),
    body: [
      reminder,
      h('div', { class: 'headline' },
        h('div', {}, h('h2', {}, v.range ?? 'No first day yet'), h('small', {}, `${count(days.length, 'day')}, ${count(cities.length, 'city', 'cities')}`), h('small', {}, [v.status, v.countdown].filter(Boolean).join(' · '))),
        h('div', {}, h('h2', { class: 'sum' }, trip.costs.length ? 'about ' + money(t.about, trip.home) : 'No prices yet'), t.unpriced > 0 && h('small', {}, `${count(t.unpriced, 'item')} not priced`), t.paid > 0 && h('small', {}, money(t.paid, trip.home) + ' paid so far'))),
      !trip.start && button('Choose the first day', openStart, { kind: 'soft' }),
      v.conflicts.length > 0 && clashes(trip, v.conflicts),
      h('div', { class: 'card list' }, days.map(dayRow)),
      costs(trip, t),
      notes
    ]
  };
}

/** Bookings whose dates are not the ones in the plan, also those that are on no day any more. */
function clashes(trip, list) {
  const open = {
    stay: id => openStayForm(trip.stays.find(s => s.id === id).cityId), place: openPlace,
    journey: id => { const { from, to } = trip.journeys.find(j => j.id === id); openTravel(from, to); }
  };
  return h('section', { class: 'card pad stack clashes', 'aria-label': 'Bookings that no longer fit' }, h('h3', {}, 'Bookings that no longer fit'),
    h('div', {}, list.map(c => button(c.key, () => open[c.kind](c.id), { kind: 'line', 'aria-label': `${c.name}, ${clashWords(c)}` }, h('span', {}, h('b', {}, c.name), h('small', {}, clashWords(c))), icon('next', 18)))));
}

function backupLine(trip) {
  const last = app.settings.backups?.[trip.id];
  if (!backupDue(trip, last ?? null, app.today)) return null;
  return h('div', { class: 'card pad reminder' }, h('span', {}, last ? `Your last backup was ${count(daysBetween(localDate(last), app.today), 'day')} ago.` : 'This trip has no backup yet.'), button('Back up', () => backUp([app.trip]), { kind: 'soft' }));
}

function dayRow(d) {
  const names = app.trip.items.filter(i => i.dayId === d.dayId).map(i => i.place.name).join(', '), [weekday, number] = d.date ? dayName(d.date).split(' ') : ['Day', d.number], where = d.town ? `${d.cityName}, day trip to ${d.town.name}` : d.cityName;
  return button('day' + d.dayId, () => app.goTrip('day', d.dayId), { kind: 'day-row', 'aria-label': [`Day ${d.number}`, where, d.date && dayName(d.date), names || 'nothing planned yet'].filter(Boolean).join(', ') },
    h('span', { class: 'day-mark', style: { '--pin': `var(--city-${d.colour})` } }, h('span', {}, weekday), h('b', {}, String(number))),
    h('span', { class: 'day-text' }, h('b', {}, `Day ${d.number}, ${where}`), h('small', {}, names || 'Nothing planned yet')), icon('next', 18));
}

function costs(trip, t) {
  const say = n => money(n, trip.home), top = t.byType[0]?.about || 1, own = trip.costs.filter(c => c.of.kind === 'trip'), over = t.left !== null && t.left < 0;
  return h('section', { class: 'card pad stack costs', 'aria-label': 'Costs' },
    h('div', { class: 'card-head' }, h('h3', {}, 'Costs'), button('Add cost', () => openCost(), { kind: 'plain' })),
    trip.budget !== null && h('div', { class: 'budget' + (over ? ' over' : '') }, bar(trip.budget ? t.about / trip.budget : 1), h('p', { class: over ? 'alarm' : 'quiet' }, over ? `${say(-t.left)} over your budget of ${say(trip.budget)}` : `${say(t.left)} left of ${say(trip.budget)}`)),
    t.byType.map(x => h('div', { class: 'cost-row' }, h('span', {}, TYPE_NAMES[x.type]), bar(x.about / top), h('span', {}, say(x.about)))),
    own.length > 0 && h('div', { class: 'own-costs' }, h('p', { class: 'quiet' }, 'Costs you added'), own.map(c => { const name = c.name || TYPE_NAMES[c.type], price = say(Math.round((c.paid ?? c.est) * c.rate)); return button('cost' + c.id, () => openCost(c.id), { kind: 'line', 'aria-label': `${name}, ${price}` }, h('span', {}, name), h('span', {}, price)); })),
    button(trip.budget === null ? 'Set a budget' : 'Change the budget', openBudget, { kind: 'plainer' }));
}

const bar = part => h('span', { class: 'meter', 'aria-hidden': 'true' }, h('span', { style: { width: Math.min(100, Math.round(part * 100)) + '%' } }));
