// Settings of this device.
import { app } from '../app.js';
import { APP_VERSION } from '../version.js';
import { h } from './dom.js';
import { openPanel } from './panel.js';
import { currencies, pickBox, segments } from './forms.js';
import { homeCurrency } from './trips.js';

export function openSettings() {
  const pick = key => async value => { await app.set(key, value); app.emit(); };
  openPanel({
    title: 'Settings',
    body: () => h('div', { class: 'stack' },
      pickBox('Currency for new trips', homeCurrency(), currencies(homeCurrency()), { onChange: e => app.set('home', e.target.value) }),
      segments('Map app shown first', [['google', 'Google Maps'], ['apple', 'Apple Maps']], app.settings.mapApp ?? 'google', pick('mapApp')),
      segments('Appearance', [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']], app.settings.look ?? 'auto', pick('look')),
      h('p', { class: 'quiet center' }, 'Friendly Planner ' + APP_VERSION))
  });
}
