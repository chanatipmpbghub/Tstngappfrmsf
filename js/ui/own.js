// Adding a place that search cannot find: a name, and a pin on the map.
import { app } from '../app.js';
import { CATEGORIES } from '../model/record.js';
import { h } from './dom.js';
import { segments, textBox } from './forms.js';
import { createMap } from './map.js';
import { openPanel } from './panel.js';

/** A map that moves under a fixed pin. read() gives the position under the pin, or null without streets. */
export function pinMap(at, zoom, onMode) {
  const map = createMap({ onTap: () => {}, onMode });
  map.show({ points: [], lines: [], aim: { ...(at ?? { lat: 15, lon: 100 }), zoom: at ? zoom : 2 } });
  const el = h('div', { class: 'aim' }, map.el, h('span', { class: 'aim-pin', 'aria-hidden': 'true' }));
  return { el, read: () => map.centre(), destroy: () => map.destroy() };
}

const known = p => p && p.lat !== null ? { lat: p.lat, lon: p.lon } : null;

/**
 * @param {{ near?: object|null, guess?: boolean, name?: string, kinds?: boolean, onSave: (place: object) => void }} p kinds: ask for Indoors, Nature or Food. guess: without internet, take the position of `near`
 */
export function openOwn({ near = null, guess = true, name = '', kinds = false, onSave }) {
  const box = textBox('Name', name), kind = kinds && segments('Kind of place', CATEGORIES.map(c => [c, c]), 'Other'), at = known(near), hint = h('p', { class: 'quiet', role: 'status' });
  let streets = app.online ? 'waiting' : 'none';
  const say = () => {
    hint.textContent = streets !== 'none' ? 'Move the map until the pin is on the right spot.'
      : (app.online ? 'No street map right now' : 'No internet') + (at && guess ? `, so it goes in the middle of ${near.name}. You can move it later.` : ', so it is not on the map yet. You can find it later.');
    if (map) map.el.hidden = streets === 'none';
  };
  const map = app.online ? pinMap(at, 13, mode => { streets = mode === 'live' ? 'live' : 'none'; say(); }) : null;
  say();
  openPanel({
    title: 'Add it myself',
    body: h('div', { class: 'stack' }, box, kind,
      hint, map?.el),
    form: {
      onSave() {
        const words = box.input.value.trim();
        if (!words) throw new Error('Type a name.');
        if (streets === 'waiting') throw new Error('The map is still on its way. Wait a moment, then save again.');
        onSave({ name: words, category: kind?.value ?? 'Other', source: 'typed', ...((map?.read() ?? (guess && at)) || { lat: null, lon: null }) });
      }
    },
    onClose: () => map?.destroy()
  });
}
