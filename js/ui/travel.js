// How to get from one point to the next, and the ticket for it.
import { app } from '../app.js';
import { MODES, refExists } from '../model/record.js';
import { appleRoute, googleRoute } from '../services/maplinks.js';
import { asking } from '../services/online.js';
import { route, ROUTED } from '../services/routes.js';
import { clock, length } from '../schedule/dates.js';
import { endpoint, journeyOf, km, knownZone, routeKey, ticketMins, ticketOf, travel, travelBy } from '../schedule/travel.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { dateBox, dateOf, segments, textBox, timeBox, timeOf } from './forms.js';
import { openPanel } from './panel.js';
import { priceFields } from './price.js';
import { guarded } from './guard.js';
import { clashWords, MODE_NAMES } from './words.js';

const isHome = ref => ref.startsWith('home:');
const isLong = (from, to) => [from, to].every(r => /^(city|home):/.test(r));

export function openTravel(from, to) {
  const here = () => app.trip && refExists(app.trip, from) && refExists(app.trip, to), stop = new AbortController();
  const nameOf = ref => { const e = endpoint(app.trip, ref); return isLong(from, to) ? e.city ?? e.name : e.name; };
  openPanel({ title: `${nameOf(from)} to ${nameOf(to)}`, body: () => here() ? body(from, to) : null, onClose: () => stop.abort() });
  findRoutes(from, to, stop.signal);
}

function body(from, to) {
  const { trip } = app, now = travel(trip, from, to), j = journeyOf(trip, from, to), own = j?.own[now.mode], fixed = ticketMins(ticketOf(trip, j)) !== null, clash = j && app.view().conflicts.find(c => c.id === j.id);
  const ends = [from, to].map(r => ({ ...endpoint(trip, r), home: isHome(r) }));
  return h('div', { class: 'stack' },
    fixed && h('p', { class: 'card pad' }, h('b', {}, `Your ticket: ${clock(j.ticket.dep.time)} to ${clock(j.ticket.arr.time)}`), h('br'), h('small', {}, 'These times count, not the estimate.')),
    clash && h('p', { class: 'warning' }, clashWords(clash)),
    h('div', { class: 'card list' }, MODES.map(mode => {
      const t = travelBy(trip, from, to, mode), time = t.mins === null ? 'Unknown' : length(t.mins), says = t.mins === null ? 'Check a map' : t.label;
      return button(mode, () => app.act('setMode', { from, to, mode }), { kind: 'line mode', 'aria-pressed': String(mode === now.mode), 'aria-label': `${MODE_NAMES[mode]}, ${time}, ${says}` },
        icon(mode, 22), h('b', {}, MODE_NAMES[mode]), h('span', { class: 'mode-time' }, h('span', {}, time), h('small', {}, says)), h('span', { class: 'tick' }));
    })),
    mapButtons(googleRoute(...ends, now.mode), appleRoute(...ends, now.mode)),
    h('div', { class: 'card list' },
      button('own', () => openOwnTime(from, to, now.mode, own), { kind: 'line' }, h('span', {}, own ? `You entered ${length(own)}` : 'Type my own minutes'), icon('next', 18)),
      button('Ticket details', () => openTicket(from, to, now.mode), { kind: 'line' }, h('span', {}, 'Ticket details'), icon('next', 18)),
      j && (isHome(from) || isHome(to)) && button('Remove this journey', () => app.act('removeJourney', { from, to }), { kind: 'line danger' })));
}

/** Google Maps and Apple Maps, the favourite first. */
export function mapButtons(google, apple) {
  const link = (name, href) => h('a', { class: 'soft grow', href, target: '_blank', rel: 'noopener' }, name), both = [link('Google Maps', google), link('Apple Maps', apple)];
  return h('div', { class: 'row' }, app.settings.mapApp === 'apple' ? both.reverse() : both);
}

/** Asks for the real routes that are not in the trip yet, and saves them there, so that they also work without internet. */
async function findRoutes(from, to, signal) {
  const [a, b] = [from, to].map(r => endpoint(app.trip, r)), { id } = app.trip;
  if (km(a, b) === null || !app.online) return;
  for (const mode of ROUTED) {
    const key = routeKey(mode, a, b);
    if (app.trip?.id !== id || signal.aborted) return;
    if (app.trip.routes[key]) continue;
    try {
      const found = await route(mode, a, b, asking(signal));
      if (app.trip?.id === id && !app.trip.routes[key]) await app.act('saveRoute', { key, ...found, at: app.now() });
    } catch (e) {
      if (signal.aborted) return;
      console.info('No route', mode, e.message); // the estimate stays
      if (e.kind !== 'bad') return;
    }
  }
}

function openOwnTime(from, to, mode, own) {
  const box = (label, value) => textBox(label, value, { inputmode: 'numeric', placeholder: '0' }), hours = box('Hours', own >= 60 ? String(Math.floor(own / 60)) : ''), mins = box('Minutes', own ? String(own % 60) : '');
  const number = b => { const n = Number(b.input.value.trim() || 0); if (!Number.isInteger(n) || n < 0) throw new Error('Type whole numbers.'); return n; };
  const panel = openPanel({
    title: `${MODE_NAMES[mode]}: my own time`,
    body: h('div', { class: 'stack' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, hours), h('div', { class: 'grow' }, mins)),
      own && button('Back to the estimate', () => { panel.close(); app.act('setOwn', { from, to, mode, mins: null }); }, { kind: 'plainer paper' })),
    form: {
      onSave: guarded(() => journeyOf(app.trip, from, to)?.own, () => {
        const all = number(hours) * 60 + number(mins);
        if (!all) throw new Error('Type how long it takes.');
        return app.act('setOwn', { from, to, mode, mins: all });
      })
    }
  });
}

/** The day this journey is planned on, for a ticket without dates yet. */
function plannedDate(from, to) {
  const v = app.view(), on = v.days.find(d => d.rows.some(r => r.from === from && r.to === to));
  if (on) return on.date;
  return isHome(to) ? v.end : app.trip.start;
}

const zoneName = tz => tz.split('/').at(-1).replaceAll('_', ' ');

function openTicket(from, to, mode) {
  const { trip } = app, j = journeyOf(trip, from, to), old = j?.ticket, date = plannedDate(from, to);
  const line = (label, value, props) => textBox(label, value ?? '', props);
  const provider = line('Company', old?.provider), number = line('Train or flight number', old?.number, { autocapitalize: 'characters' }), fromStop = line('From station or airport', old?.fromStop), toStop = line('To station or airport', old?.toStop), terminal = line('Terminal or platform', old?.terminal);
  const when = (word, moment, tz) => {
    const on = dateBox(`${word} on`, moment ? moment.date : date), at = timeBox(`${word} at`, moment?.time);
    return { on, at, el: h('div', { class: 'stack' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, on), h('div', { class: 'grow' }, at)), h('p', { class: 'quiet' }, tz ? 'Local time in ' + zoneName(tz) : 'Local time there')), read: () => { const time = timeOf(at.input); return time === null ? null : { date: dateOf(on.input), time, tz }; } };
  };
  const dep = when('Leaves', old?.dep, old?.dep?.tz ?? knownZone(trip, from)), arr = when('Arrives', old?.arr, old?.arr?.tz ?? knownZone(trip, to));
  const state = segments('Booking', [['todo', 'Not booked'], ['booked', 'Booked']], old?.booking.state === 'booked' ? 'booked' : 'todo'), ref = line('Booking number', old?.booking.number, { placeholder: 'None', autocapitalize: 'characters' });
  const costOf = (t, x) => x && t.costs.find(c => c.of.kind === 'journey' && c.of.id === x.id), price = priceFields(costOf(trip, j));

  const panel = openPanel({
    title: 'Ticket',
    body: h('div', { class: 'stack' }, provider, number, dep.el, arr.el, fromStop, toStop, terminal, state, ref, price,
      old && button('Remove the ticket', () => { panel.close(); app.act('saveTicket', { from, to, mode, ticket: null, cost: null }); }, { kind: 'plainer paper danger' })),
    form: {
      onSave: guarded(() => { const x = journeyOf(app.trip, from, to); return [x?.ticket, costOf(app.trip, x)]; }, async () => {
        const [d, e] = [dep.read(), arr.read()], words = f => f.input.value.trim();
        if (!d !== !e) throw new Error('Type both times, or neither.');
        if (d && !d.date !== !e.date) throw new Error('Type both dates, or neither.');
        const ticket = { number: words(number), provider: words(provider), fromStop: words(fromStop), toStop: words(toStop), terminal: words(terminal), dep: d, arr: e, booking: { ...old?.booking, state: state.value, number: words(ref) } };
        await app.act('saveTicket', { from, to, mode, ticket, cost: await price.read() });
      })
    }
  });
}
