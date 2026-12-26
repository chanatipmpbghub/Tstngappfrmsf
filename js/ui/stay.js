// Where you sleep in one city.
import { app } from '../app.js';
import { furtherFromNextStop } from '../schedule/summary.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { guarded } from './guard.js';
import { openPanel } from './panel.js';
import { dateBox, dateOf, segments, textBox, timeBox, timeOf } from './forms.js';
import { priceFields } from './price.js';
import { openSearch } from './search.js';

export function openStayForm(cityId) {
  const city = app.view().cities.find(c => c.id === cityId), old = city.stay, fixed = old?.booking.state === 'booked';
  let found = old && old.place.lat !== null ? old.place : null;
  const name = textBox('Hotel or address', old?.place.name ?? ''), where = h('p', { class: 'quiet' });
  const from = dateBox('Check in', fixed ? old.checkIn : city.from), to = dateBox('Check out', fixed ? old.checkOut : city.to), at = timeBox('From', old?.inTime), until = timeBox('Until', old?.outTime);
  const state = segments('Booking', [['none', 'Not needed'], ['todo', 'Not booked'], ['booked', 'Booked']], old?.booking.state ?? 'todo');
  const number = textBox('Booking number', old?.booking.number ?? '', { placeholder: 'None', autocapitalize: 'characters' });
  const price = priceFields(old && app.trip.costs.find(c => c.of.kind === 'stay' && c.of.id === old.id));
  const spot = () => found?.name === name.input.value.trim() ? found : null; // another name is another hotel
  const say = () => { const at = spot(); where.textContent = at ? 'On the map' + (at.address ? ': ' + at.address : '.') : `Not on the map. Journeys are counted from the middle of ${city.name}.`; };
  name.input.addEventListener('input', say);
  say();

  const find = () => openSearch({
    title: 'Find the hotel', label: 'Hotel or address', near: city.place.lat === null ? null : city.place, start: name.input.value, own: false,
    onPick: p => { found = p; name.input.value = p.name; name.input.dispatchEvent(new Event('input', { bubbles: true })); }
  });

  const panel = openPanel({
    title: 'Stay in ' + city.name,
    body: h('div', { class: 'stack' }, name, where, button('Find it on the map', find, {}, icon('search'), 'Find it on the map'),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, from), h('div', { class: 'grow' }, at)), h('div', { class: 'row' }, h('div', { class: 'grow' }, to), h('div', { class: 'grow' }, until)),
      state, number, price,
      old && button('Remove this stay', () => { panel.close(); app.act('removeStay', { cityId }); }, { kind: 'plainer danger' })),
    form: {
      onSave: guarded(() => { const s = app.trip.stays.find(x => x.cityId === cityId); return s && [s, app.trip.costs.find(c => c.of.id === s.id)]; }, async () => {
        const words = name.input.value.trim();
        if (!words) throw new Error('Type the name or address of the hotel.');
        const place = { ...(spot() ?? { lat: null, lon: null, source: 'typed' }), name: words };
        await app.act('saveStay', {
          cityId, place, booking: { ...old?.booking, state: state.value, number: number.input.value.trim() },
          checkIn: dateOf(from.input), checkOut: dateOf(to.input), inTime: timeOf(at.input), outTime: timeOf(until.input), cost: await price.read()
        }, (before, after) => { const far = furtherFromNextStop(before, after, cityId); return far && ` It is ${far.km} km further from ${far.name}, your first place the next morning.`; });
      })
    }
  });
}
