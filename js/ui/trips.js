// The list of trips: the first thing you see.
import { app } from '../app.js';
import { status, countdown } from '../schedule/summary.js';
import { addDays, dateParts, range } from '../schedule/dates.js';
import { h, button } from './dom.js';
import { icon, scenery } from './icons.js';
import { openPanel } from './panel.js';
import { currencies, dateBox, dateOf, pickBox, textBox } from './forms.js';
import { firstPage, isFirstVisit } from './first.js';
import { openSettings } from './settings.js';

const ORDER = ['Travelling', 'Upcoming', 'Planning', 'Completed'];
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function describe(trip, today) {
  if (!trip.start) { const n = trip.items.filter(i => i.dayId === null).length; return 'No date yet' + (n ? ` · ${count(n, 'idea')} saved` : ''); }
  const end = addDays(trip.start, Math.max(0, trip.days.length - 1)), year = dateParts(end).y;
  const when = range(trip.start, end) + (year !== dateParts(today).y && !range(trip.start, end).includes(String(year)) && status(trip, today) === 'Completed' ? ' ' + year : '');
  return [when, trip.days.length && count(trip.days.length, 'day'), countdown(trip, today)].filter(Boolean).join(' · ');
}

const sorted = (trips, today) => {
  const rank = t => ORDER.indexOf(status(t, today)) + (t.start ? 0 : 0.5);
  return [...trips].sort((a, b) => rank(a) - rank(b) || (status(a, today) === 'Completed' ? -1 : 1) * (a.start ?? '').localeCompare(b.start ?? ''));
};

export function render() {
  if (isFirstVisit()) return { body: firstPage() };
  const today = app.today, trips = sorted(app.trips, today);
  const card = (t, first) => {
    const s = status(t, today), words = describe(t, today);
    return button(t.name, () => app.go(`#/t/${t.id}/overview`), { kind: 'card trip' + (first ? ' first' : ''), key: t.id }, first && scenery(),
      h('span', { class: 'trip-text' }, h('span', { class: 'trip-name' }, t.name), h('span', { class: 'badge' + (s === 'Completed' ? ' quiet' : '') }, s), h('small', {}, words)));
  };
  return {
    body: [
      h('header', { class: 'page-head' }, h('h1', {}, 'Trips'), h('span', {},
        button('Settings', openSettings, { kind: 'plain square', 'aria-label': 'Settings' }, icon('settings', 22)),
        trips.length > 0 && button('+', openNewTrip, { kind: 'plain square', 'aria-label': 'Add a trip' }, icon('plus', 24)))),
      app.update && h('div', { class: 'card pad reminder' }, h('span', {}, 'A new version is ready.'), button('Update', app.update, { kind: 'soft' })),
      app.roomWords && h('p', { class: 'warning' }, app.roomWords),
      trips.length ? h('div', { class: 'stack trips' }, trips.map((t, i) => card(t, i === 0)))
        : h('div', { class: 'card empty' }, scenery(), h('h2', {}, 'Plan your first trip'), h('p', {}, 'Give it a name. You can add the first day, cities and places whenever you like.')),
      button('New trip', openNewTrip, { kind: 'main wide' }, icon('plus'), 'New trip')
    ]
  };
}

const guessCurrency = () => ({ 'Asia/Bangkok': 'THB', 'Asia/Tokyo': 'JPY', 'Europe/London': 'GBP' })[app.zone] ?? (app.zone.startsWith('Europe/') ? 'EUR' : 'USD');
export const homeCurrency = () => app.settings.home ?? guessCurrency();

export function openNewTrip() {
  const name = textBox('Trip name', '', { placeholder: 'Japan Spring', enterkeyhint: 'done' }), start = dateBox('First day (you can leave this open)', null);
  const home = pickBox('Your currency', homeCurrency(), currencies(homeCurrency()));
  openPanel({
    title: 'New trip',
    body: h('div', { class: 'stack' }, name, start, home),
    form: { onSave: () => app.createTrip({ name: name.input.value, start: dateOf(start.input), home: home.input.value }) }
  });
}
