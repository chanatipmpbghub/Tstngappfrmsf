// The three dots: things you do to a whole trip.
import { app } from '../app.js';
import { h, button } from './dom.js';
import { choose, openPanel } from './panel.js';
import { dateBox, dateOf, textBox } from './forms.js';

export function openMenu() {
  const items = [
    ['Rename', rename],
    ['Duplicate', () => app.duplicate()],
    ['Delete', remove, 'danger']
  ];
  const panel = openPanel({
    title: app.trip.name,
    body: h('div', { class: 'card list' }, items.map(([label, run, kind]) => button(label, () => { panel.close(); run(); }, { kind: 'line ' + (kind ?? '') })))
  });
}

function rename() {
  const name = textBox('Trip name', app.trip.name);
  openPanel({ title: 'Rename', body: name, form: { onSave: () => app.act('renameTrip', { name: name.input.value }) } });
}

/** The one date you choose. All others follow from it. */
export function openStart() {
  const date = dateBox('First day', app.trip.start);
  openPanel({ title: 'First day', body: date, form: { onSave: () => app.act('setStart', { date: dateOf(date.input) }) } });
}

async function remove() {
  const { name } = app.trip;
  if (await choose({ title: `Delete ${name}?`, text: 'It leaves your list of trips. Bookings you made are not cancelled.', choices: [['Delete trip', true, 'danger'], ['Keep it', false]] })) await app.deleteTrip();
}
