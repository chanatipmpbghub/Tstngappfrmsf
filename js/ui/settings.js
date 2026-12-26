// Settings of this device.
import { app } from '../app.js';
import { APP_VERSION } from '../version.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { openPanel } from './panel.js';
import { currencies, pickBox, segments } from './forms.js';
import { openVersions, restoreFile } from './restore.js';
import { backUp } from './share.js';
import { homeCurrency } from './trips.js';

export function openSettings() {
  const pick = key => async value => { await app.set(key, value); app.emit(); };
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onChange: async () => { const [f] = file.files; file.value = ''; if (f) await restoreFile(f); } });
  const line = (label, run) => button(label, run, { kind: 'line' }, h('span', {}, label), icon('next', 18));
  openPanel({
    title: 'Settings',
    body: () => h('div', { class: 'stack' },
      pickBox('Currency for new trips', homeCurrency(), currencies(homeCurrency()), { onChange: e => app.set('home', e.target.value) }),
      segments('Map app shown first', [['google', 'Google Maps'], ['apple', 'Apple Maps']], app.settings.mapApp ?? 'google', pick('mapApp')),
      segments('Appearance', [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']], app.settings.look ?? 'auto', pick('look')),
      app.roomWords && h('p', { class: 'warning' }, app.roomWords),
      h('div', { class: 'card list' }, app.trips.length > 0 && line('Back up all trips', () => backUp(app.trips)), line('Restore from a backup', () => file.click()), line('Earlier versions', openVersions)), file,
      h('p', { class: 'quiet center' }, 'Friendly Planner ' + APP_VERSION))
  });
}
