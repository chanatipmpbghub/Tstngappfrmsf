// Settings of this device.
import { app } from '../app.js';
import { APP_VERSION } from '../version.js';
import { h, button } from './dom.js';
import { openPanel } from './panel.js';
import { currencies, pickBox } from './forms.js';
import { homeCurrency } from './trips.js';

/** A row of choices of which one is on. */
export const choice = (label, options, now, onPick) => h('div', { class: 'field', role: 'group', 'aria-label': label }, h('span', {}, label),
  h('div', { class: 'segments' }, options.map(([value, text]) => button(text, () => onPick(value), { kind: 'segment', 'aria-pressed': String(value === now) }))));

export function openSettings() {
  const pick = key => async value => { await app.set(key, value); app.emit(); };
  openPanel({
    title: 'Settings',
    body: () => h('div', { class: 'stack' },
      pickBox('Currency for new trips', homeCurrency(), currencies(homeCurrency()), { onChange: e => app.set('home', e.target.value) }),
      choice('Map app shown first', [['google', 'Google Maps'], ['apple', 'Apple Maps']], app.settings.mapApp ?? 'google', pick('mapApp')),
      choice('Appearance', [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']], app.settings.look ?? 'auto', pick('look')),
      h('p', { class: 'quiet center' }, 'Friendly Planner ' + APP_VERSION))
  });
}
