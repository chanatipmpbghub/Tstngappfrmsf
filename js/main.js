// Starts the app and draws the screen that the address asks for.
import { app } from './app.js';
import { openStore } from './store/db.js';
import { h, button } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { closeAllPanels, holdForm, redrawPanels } from './ui/panel.js';
import { clearSticky, hideToast, stickyToast, toast } from './ui/toast.js';
import { createMap } from './ui/map.js';
import { drag } from './ui/drag.js';
import { findZones } from './zones.js';
import { keepOffline } from './offline.js';
import { openFound } from './ui/found.js';
import { openMenu } from './ui/menu.js';
import { roomWords } from './ui/room.js';
import { backUp } from './ui/share.js';
import { known, lookAround } from './ui/around.js';
import * as trips from './ui/trips.js';
import * as overview from './ui/overview.js';
import * as cities from './ui/cities.js';
import * as days from './ui/days.js';
import * as ideas from './ui/ideas.js';
import * as explore from './ui/explore.js';

const SCREENS = { trips, overview, cities, day: days, ideas, explore };
const root = document.getElementById('app');
let shown = null; // the address on screen, to keep the scroll position when only the content changes
const wide = matchMedia('(min-width: 900px)');

const look = () => { document.documentElement.dataset.look = app.settings.look ?? 'auto'; };
/** Large text gets lines of its own (data-big in style.css). When it is very large, or the screen is narrow, the top scrolls with the page. */
function textSize() {
  const size = parseFloat(getComputedStyle(document.documentElement).fontSize);
  document.documentElement.toggleAttribute('data-big', size > 20);
  return size;
}

const TABS = [['overview', 'Overview', 'overview'], ['cities', 'Plan', 'plan'], ['explore', 'Explore', 'explore']];
function tabs(screen) {
  const on = ['cities', 'day', 'ideas'].includes(screen) ? 'cities' : screen;
  return h('nav', { class: 'tabs', 'aria-label': 'Parts of the trip' }, TABS.map(([to, label, picture]) =>
    button(label, () => app.goTrip(to), { kind: 'tab', 'aria-current': to === on ? 'page' : null }, icon(picture, 21), h('span', {}, label))));
}

const PLAN = [['cities', 'Cities'], ['day', 'Days'], ['ideas', 'Ideas']];
const planParts = screen => h('div', { class: 'segments', role: 'group', 'aria-label': 'Parts of the plan' }, PLAN.map(([to, label]) =>
  button(label, () => app.goTrip(to, to === 'day' ? app.openDay?.id : undefined), { kind: 'segment', 'aria-pressed': String(to === screen) })));

/** The parts of the page that stay while their content changes: { kind, title, top, body, map, foot, scroll } */
let frame = null;
const map = createMap({ onTap: id => part.map?.onTap(id), onMove: view => part.map?.onMove?.(view), onView: (view, zoom) => { if (app.route.screen !== 'explore') lookAround(view, zoom, places => map.know(places)); }, onPlace: place => { ideas.remember(place); openFound(place); } });
let part = {};

function build(kind, screen) {
  if (kind === 'trips') {
    const body = h('main', { class: 'scroll page' });
    root.replaceChildren(body);
    return { kind, body, scroll: body };
  }
  const slot = c => h('div', { class: c }), f = { kind, title: h('h1', { class: 'bar-title' }), top: slot('top'), body: slot('content'), map: slot('map-slot'), foot: slot('foot'), scroll: slot('scroll') };
  const head = h('header', { class: 'bar' }, button('Trips', () => app.go('#/'), { kind: 'plain back' }, icon('back', 22), 'Trips'), f.title,
    kind === 'wide' && tabs(screen), h('span', { class: 'bar-end' }, button('Trip menu', openMenu, { kind: 'plain square', 'aria-label': 'Trip menu' }, icon('more', 24))));
  if (kind === 'wide') {
    f.scroll.append(f.body);
    root.replaceChildren(head, h('div', { class: 'split' }, h('main', { class: 'side' }, f.top, f.scroll), h('div', { class: 'map-side' }, f.map, f.foot)));
  } else {
    f.scroll.append(...kind === 'big' ? [f.top] : [], f.map, f.body);
    root.replaceChildren(head, h('main', { class: 'fill' }, kind !== 'big' && f.top, f.scroll), tabs(screen));
  }
  return f;
}

function draw() {
  if (drag.active) { drag.after = draw; return; }
  look();
  const { screen, dayId } = app.route, address = [app.trip?.id, screen, dayId].join('/'), size = textSize(), kind = screen === 'trips' ? 'trips' : wide.matches && size <= 24 ? 'wide' : size > 20 ? 'big' : 'tall';
  const same = shown === address && frame.kind === kind, key = same && root.contains(document.activeElement) ? document.activeElement.dataset.key : null, at = same ? frame.scroll.scrollTop : 0;
  if (shown !== address) { closeAllPanels(); if (shown) hideToast(); }

  part = SCREENS[screen].render();
  if (!same) frame = build(kind, screen);
  put(frame.body, part.body);
  if (frame.top) {
    frame.title.textContent = app.trip.name;
    put(frame.top, [['cities', 'day', 'ideas'].includes(screen) && planParts(screen), part.top]);
    put(frame.foot, kind === 'wide' ? part.foot : null);
    if (part.map && (kind === 'wide' || !part.wideMap)) {
      if (map.el.parentElement !== frame.map) frame.map.replaceChildren(map.el);
      map.look();
      map.know(known());
      map.show(part.map, !same);
    } else frame.map.replaceChildren();
  }
  root.dataset.screen = screen;
  if (at) frame.scroll.scrollTop = at;
  if (key) root.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  document.title = app.trip ? app.trip.name + ' · Friendly Planner' : 'Friendly Planner';
  if (!same) part.ready?.();
  shown = address;
  redrawPanels();
}
/** Shows these parts, unless exactly they are there already: taking a search box out would close the keyboard. */
function put(where, parts) {
  const next = [parts].flat(Infinity).filter(Boolean);
  if (next.length !== where.childNodes.length || next.some((n, i) => n !== where.childNodes[i])) where.replaceChildren(...next);
}

app.say = (text, { undo } = {}) => toast(text, undo && app.canUndo ? [['Undo', () => app.undo()]] : []);
app.sayUnsaved = () => stickyToast('Not saved. Your change is still on screen.', [['Try again', () => app.retry()], ['Back up now', () => backUp(app.unsavedTrips)]]);
app.saySaved = () => { clearSticky(); toast('Saved.'); };
app.holds = holdForm;
app.on(draw);
app.on(findZones);
wide.addEventListener('change', draw);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);

try {
  await app.start(await openStore());
  app.roomWords = await roomWords();
  if (app.roomWords) app.emit();
  document.body.dataset.ready = '';
  keepOffline();
  app.store.cacheTrim(Date.now() - 45 * 864e5).catch(() => {}); // answers this old are asked again anyway
} catch (e) {
  console.warn(e);
  root.replaceChildren(h('main', { class: 'page' }, h('h1', {}, 'Friendly Planner cannot start'), h('p', {}, 'This browser does not let the app save on this device. If you are in Private Browsing, open it in a normal tab.')));
}
