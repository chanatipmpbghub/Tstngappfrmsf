// One place of the plan: how long, when, booking, price, and where it stands in the day.
import { app } from '../app.js';
import { addDays, dayName, length } from '../schedule/dates.js';
import { shiftFor } from '../schedule/plan.js';
import { knownZone } from '../schedule/travel.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { longText, money, segments, textBox, timeBox, timeOf } from './forms.js';
import { applePlace, googlePlace } from '../services/maplinks.js';
import { mapButtons } from './travel.js';
import { pinMap } from './own.js';
import { guarded } from './guard.js';
import { choose, openPanel } from './panel.js';
import { priceFields } from './price.js';
import { timeWarning, timeWords } from './days.js';
import { BOOKING_WORDS, clashWords, dayWords } from './words.js';

const find = id => app.trip?.items.find(i => i.id === id);

export function openPlace(itemId) {
  if (!find(itemId)) return;
  const panel = openPanel({ title: find(itemId).place.name, body: () => find(itemId) ? body(find(itemId), () => panel.close()) : null });
}

function body(i, close) {
  const v = app.view(), day = v.days.find(d => d.dayId === i.dayId), row = day?.rows.find(r => r.itemId === i.id), itemId = i.id;
  const list = app.trip.items.filter(x => x.dayId === i.dayId), n = list.indexOf(i), cost = app.trip.costs.find(c => c.of.kind === 'item' && c.of.id === i.id), clash = v.conflicts.find(c => c.id === i.id);
  const warn = row && timeWarning(row), leave = act => () => { close(); app.act(...act); };
  const details = [cost && money(Math.round((cost.paid ?? cost.est) * cost.rate), app.trip.home), i.booking.number, i.notes].filter(Boolean).join(', ');

  const lock = h('input', { type: 'checkbox', class: 'switch', checked: !!i.lock, 'aria-label': 'Lock this time', 'data-key': 'lock', onClick: e => { if (i.lock) app.act('setLock', { itemId, lock: null }); else { e.preventDefault(); openLock(i, day, row); } } });
  return h('div', { class: 'stack' },
    h('div', {}, i.place.local && h('p', {}, i.place.local), i.place.address && h('p', { class: 'quiet' }, i.place.address),
      row && h('p', { class: 'quiet' }, `${timeWords(row.arrive, row.dayShift, row.about)} to ${timeWords(row.leave, row.leaveShift, false)}, ${dayWords(day)}`)),
    warn && h('p', { class: 'warning' }, warn + '.'),
    clash && h('p', { class: 'warning' }, clashWords(clash)),
    h('div', { class: 'card list' },
      h('div', { class: 'line wrap' }, h('b', {}, 'Stay for'), h('span', { class: 'stepper' },
        button('less', () => app.act('setMins', { itemId, mins: i.mins - 15 }), { kind: 'step', 'aria-label': '15 minutes less', disabled: i.mins <= 15 }, '−'), h('span', { class: 'step-value', 'aria-live': 'polite' }, length(i.mins)),
        button('more', () => app.act('setMins', { itemId, mins: i.mins + 15 }), { kind: 'step', 'aria-label': '15 minutes more' }, '+'))),
      day && h('label', { class: 'line' }, h('span', {}, h('b', {}, 'Lock this time'), h('small', {}, i.lock ? `Locked at ${timeWords(i.lock.time, i.lock.shift ?? 0)}` : 'For a ticket or a booking')), lock)),
    segments('Booking', Object.entries(BOOKING_WORDS), i.booking.state, state => app.act('setBooking', { itemId, state })),
    h('div', { class: 'card list' },
      button('details', () => openDetails(i, cost), { kind: 'line', 'aria-label': details || 'Price, booking number, notes' }, h('span', { class: 'clip' }, details || 'Price, booking number, notes'), icon('next', 18)),
      button('Change where it is', () => openPosition(i), { kind: 'line' }, h('span', {}, 'Change where it is'), icon('next', 18))),
    mapButtons(googlePlace(i.place), applePlace(i.place)),
    h('div', { class: 'pairs' },
      day && n > 0 && button('Move earlier', () => app.act('nudgeItem', { itemId, by: -1 }), { kind: 'plainer paper' }),
      day && n < list.length - 1 && button('Move later', () => app.act('nudgeItem', { itemId, by: 1 }), { kind: 'plainer paper' }),
      app.trip.days.length > (day ? 1 : 0) && button(day ? 'Move to another day' : 'Put on a day', () => pickDay(i, close), { kind: 'plainer paper' }),
      day && button('Move to Ideas', leave(['moveItem', { itemId, dayId: null, index: app.trip.items.length }]), { kind: 'plainer paper' }),
      button('Remove', leave(['removeItem', { itemId }]), { kind: 'plainer paper danger' })));
}

async function pickDay(i, close) {
  const days = app.view().days.filter(d => d.dayId !== i.dayId);
  const dayId = await choose({ title: 'Which day?', choices: days.map(d => [dayWords(d), d.dayId, null, d.cityName]) });
  if (dayId) { close(); app.act('moveItem', { itemId: i.id, dayId, index: app.trip.items.length }); }
}

function openLock(i, day, row) {
  const time = timeBox('Locked time', row.arrive), words = h('p', { class: 'quiet', role: 'status' }), shift = () => shiftFor(row, timeOf(time.input) ?? row.arrive), date = () => day.date && addDays(day.date, shift());
  const say = () => { words.textContent = `The time on your ticket or booking, in local time${day.date ? ', on ' + dayName(date()) : ''}. It stays at this time and date when the plan moves, and the app tells you when they no longer fit.`; };
  time.input.addEventListener('input', say);
  say();
  openPanel({
    title: 'Lock ' + i.place.name,
    body: h('div', { class: 'stack' }, time, words),
    form: {
      onSave() {
        const at = timeOf(time.input);
        if (at === null) throw new Error('Type the time.');
        return app.act('setLock', { itemId: i.id, lock: { date: date(), time: at, tz: knownZone(app.trip, 'city:' + day.cityId), shift: shift() } });
      }
    }
  });
}

function openDetails(i, cost) {
  const price = priceFields(cost), number = textBox('Booking number', i.booking.number, { placeholder: 'None', autocapitalize: 'characters' }), notes = longText('Notes', i.notes);
  openPanel({
    title: i.place.name,
    body: h('div', { class: 'stack' }, price, number, notes),
    form: { onSave: guarded(() => { const x = find(i.id); return x && [x.booking.number, x.notes, app.trip.costs.find(c => c.of.id === i.id)]; }, async () => app.act('saveDetails', { itemId: i.id, number: number.input.value.trim(), notes: notes.input.value.trim(), cost: await price.read() })) }
  });
}

function openPosition(i) {
  if (!app.online) { choose({ title: 'No internet', text: 'The map is needed to move a place. Try again when you are online.', choices: [['OK', true]] }); return; }
  const city = app.trip.cities.find(c => c.id === app.trip.days.find(d => d.id === i.dayId)?.cityId) ?? app.trip.cities[0], map = pinMap(i.place.lat !== null ? i.place : city?.place.lat != null ? city.place : null, 14);
  openPanel({
    title: i.place.name,
    body: h('div', { class: 'stack' }, h('p', { class: 'quiet' }, 'Move the map until the pin is on the right spot.'), map.el),
    form: {
      onSave() {
        const at = map.read();
        if (!at) throw new Error('The map is not there yet.');
        return app.act('setItemPosition', { itemId: i.id, ...at });
      }
    },
    onClose: () => map.destroy()
  });
}
