// Adding a place that search cannot find: a name, and a pin on the map.
import { app } from '../app.js';
import { CATEGORIES } from '../model/record.js';
import { h } from './dom.js';
import { segments, textBox } from './forms.js';
import { createMap } from './map.js';
import { openPanel } from './panel.js';

/** A map that moves under a fixed pin. read() gives the position under the pin, or null without streets. */
export function pinMap(at, zoom) {
  const map = createMap({ onTap: () => {} });
  map.show({ points: [], lines: [], aim: { ...(at ?? { lat: 15, lon: 100 }), zoom: at ? zoom : 2 } });
  const el = h('div', { class: 'aim' }, map.el, h('span', { class: 'aim-pin', 'aria-hidden': 'true' }));
  return { el, read: () => map.centre(), destroy: () => map.destroy() };
}

const known = p => p && p.lat !== null ? { lat: p.lat, lon: p.lon } : null;

/**
 * @param {{ near?: object|null, guess?: boolean, name?: string, kinds?: boolean, onSave: (place: object) => void }} p kinds: ask for Indoors, Nature or Food. guess: without internet, take the position of `near`
 */
export function openOwn({ near = null, guess = true, name = '', kinds = false, onSave }) {
  const box = textBox('Name', name), kind = kinds && segments('Kind of place', CATEGORIES.map(c => [c, c]), 'Other'), at = known(near), map = app.online ? pinMap(at, 13) : null;
  openPanel({
    title: 'Add it myself',
    body: h('div', { class: 'stack' }, box, kind,
      map ? [h('p', { class: 'quiet' }, 'Move the map until the pin is on the right spot.'), map.el]
        : h('p', { class: 'quiet' }, at && guess ? `No internet, so it goes in the middle of ${near.name}. You can move it later.` : 'No internet, so it is not on the map yet. You can find it later.')),
    form: {
      onSave() {
        const words = box.input.value.trim();
        if (!words) throw new Error('Type a name.');
        onSave({ name: words, category: kind?.value ?? 'Other', source: 'typed', ...((map?.read() ?? (guess && at)) || { lat: null, lon: null }) });
      }
    },
    onClose: () => map?.destroy()
  });
}
