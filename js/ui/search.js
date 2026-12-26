// Finding a place by its name. The same search serves cities, hotels and Explore.
import { app } from '../app.js';
import { search } from '../services/places.js';
import { asking } from '../services/online.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { openPanel } from './panel.js';
import { openOwn } from './own.js';

const WAIT = 400; // after the last letter

/**
 * Asks while the person types, and only ever tells about the newest question.
 * `near` may be a function, when the city can change.
 * @param {(state: { kind: 'idle'|'loading'|'found'|'failed', q: string, places?: object[], why?: string }) => void} tell
 */
export function createSearch({ near, towns = false }, tell) {
  let timer, stop = null, q = '';
  async function ask() {
    const words = q, mine = stop = new AbortController();
    try {
      const { places } = await search(words, typeof near === 'function' ? near() : near, { ...asking(mine.signal), towns });
      if (mine === stop) tell({ kind: 'found', q: words, places });
    } catch (e) {
      if (mine === stop) tell({ kind: 'failed', q: words, why: e.kind ?? 'bad' });
    }
  }
  return {
    type(text, wait = WAIT) {
      const next = text.trim().replace(/\s+/g, ' ');
      if (next === q && wait) return;
      q = next;
      clearTimeout(timer);
      stop?.abort();
      stop = null;
      if (q.length < 2) { tell({ kind: 'idle', q }); return; }
      if (!app.online) { tell({ kind: 'failed', q, why: 'offline' }); return; }
      tell({ kind: 'loading', q });
      timer = setTimeout(ask, wait);
    },
    again() { this.type(q, 0); },
    end() { clearTimeout(timer); stop?.abort(); stop = null; }
  };
}

export const searchBox = (label, onType, value = '') => h('label', { class: 'search' }, icon('search'), h('input', { type: 'search', 'aria-label': label, placeholder: label, value, autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'search', 'data-key': 'search', onInput: e => onType(e.target.value), onKeydown: e => { if (e.key === 'Enter') e.target.blur(); } }));

/** Grey shapes while an answer is on its way. */
export const waiting = (n = 3) => h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading' }, Array.from({ length: n }, () => h('div', { class: 'card waiting' })));

/** What to say when search does not answer. */
export const failure = (why, again) => h('div', { class: 'card pad stack' }, h('p', { role: 'status' }, why === 'offline' ? 'No internet, so search has to wait.' : 'Search isn’t answering.'),
  why !== 'offline' && button('Try again', again));

/**
 * A panel to find one place.
 * @param {{ title: string, label: string, near?: object|null, towns?: boolean, start?: string, own?: boolean, onPick: (place: object) => void }} p own: whether the person may type it instead
 */
export function openSearch({ title, label, near = null, towns, start = '', own = true, onPick }) {
  const out = h('div', { class: 'stack' }), pick = place => { panel.close(); onPick(place); };
  const mine = () => own && button('Add it myself', () => openOwn({ near, guess: !towns, name: finder.q ?? '', onSave: pick }), { kind: 'soft' }, icon('plus'), 'Add it myself');
  const finder = createSearch({ near, towns }, s => {
    finder.q = s.q;
    out.replaceChildren(...[
      s.kind === 'idle' && h('p', { class: 'quiet' }, 'Type at least two letters.'),
      s.kind === 'loading' && waiting(),
      s.kind === 'failed' && failure(s.why, () => finder.again()),
      s.kind === 'found' && (s.places.length ? h('div', { class: 'card list' }, s.places.slice(0, 40).map(p => button(`${p.name}, ${p.address ?? ''}`, () => pick(p), { kind: 'line', 'aria-label': [p.name, p.what, p.address].filter(Boolean).join(', ') }, h('span', {}, h('b', {}, p.name), (p.what || p.address) && h('small', {}, [p.what, p.address].filter(Boolean).join(' · '))))))
        : h('p', { class: 'card pad' }, `Nothing found for “${s.q}”.`)),
      s.kind !== 'loading' && (s.kind !== 'idle' || !app.online) && mine()
    ].filter(Boolean));
  });
  const box = searchBox(label, t => finder.type(t), start);
  const panel = openPanel({ title, body: h('div', { class: 'stack tall' }, box, out), onClose: () => finder.end() });
  if (!app.online) out.replaceChildren(failure('offline'), mine() || ''); else if (start.trim().length > 1) finder.type(start, 1);
  box.querySelector('input').focus();
}

export const openCitySearch = ({ title, near = app.trip.cities.at(-1)?.place, own, onPick }) =>
  openSearch({ title, label: 'City, town or island', near: near?.lat === null ? null : near, towns: true, own, onPick });
