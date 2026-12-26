// The three dots: things you do to a whole trip.
import { app } from '../app.js';
import { h, button } from './dom.js';
import { choose, openPanel } from './panel.js';
import { run } from '../model/commands.js';
import { conflicts } from '../schedule/summary.js';
import { dateBox, dateOf, longText, textBox } from './forms.js';
import { guarded } from './guard.js';
import { backUp } from './share.js';
import { clashWords } from './words.js';

export function openMenu() {
  const { trip, status } = app.view(), soon = trip.start && !trip.early && ['Planning', 'Upcoming'].includes(status);
  const items = [
    app.canUndo && ['Undo', () => app.undo(), null, app.lastStep],
    soon && ['Start trip early', () => app.act('startEarly', { today: app.today })],
    ['Back up or send', () => backUp([trip])],
    ['Notes', openNotes],
    ['Duplicate', () => app.duplicate()],
    ['Rename', rename],
    [trip.start ? 'Change first day' : 'Choose the first day', openStart],
    ['Delete', remove, 'danger']
  ].filter(Boolean);
  const panel = openPanel({
    title: app.trip.name,
    body: h('div', { class: 'card list' }, items.map(([label, run, kind, detail]) => button(label, () => { panel.close(); run(); }, { kind: 'line ' + (kind ?? ''), 'aria-label': label, 'aria-description': detail }, h('span', {}, label, detail && h('small', { class: 'clip' }, detail)))))
  });
}

function rename() {
  const name = textBox('Trip name', app.trip.name);
  openPanel({ title: 'Rename', body: name, form: { onSave: guarded(() => app.trip.name, () => app.act('renameTrip', { name: name.input.value })) } });
}

export function openNotes() {
  const notes = longText('Notes', app.trip.notes);
  openPanel({ title: 'Notes', body: notes, form: { onSave: guarded(() => app.trip.notes, () => app.act('setNotes', { text: notes.input.value.trim() })) } });
}

/** The one date you choose. All others follow from it. Bookings that would no longer fit are named before you save. */
export function openStart() {
  const date = dateBox('First day', app.trip.start), clashes = h('div', { class: 'stack', role: 'status' });
  const look = () => {
    const to = dateOf(date.input), list = to === app.trip.start ? [] : conflicts(run(app.trip, 'setStart', { date: to }, app.trip.changed).trip);
    clashes.replaceChildren(...list.length ? [h('p', { class: 'warning' }, 'These bookings will no longer fit:'),
      h('div', { class: 'card list' }, list.map(c => h('div', { class: 'line clash' }, h('span', {}, h('b', {}, c.name), h('small', {}, clashWords(c, 'will say'))))))] : []);
  };
  date.input.addEventListener('input', look);
  openPanel({ title: 'First day', body: h('div', { class: 'stack' }, date, clashes), form: { onSave: guarded(() => app.trip.start, () => app.act('setStart', { date: dateOf(date.input) })) } });
}

async function remove() {
  const { name } = app.trip;
  if (await choose({ title: `Delete ${name}?`, text: 'It leaves your list of trips. Bookings you made are not cancelled.', choices: [['Delete trip', true, 'danger'], ['Keep it', false]] })) await app.deleteTrip();
}
