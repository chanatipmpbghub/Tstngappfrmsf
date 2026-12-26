// Starts the app and draws the screen that the address asks for.
import { app } from './app.js';
import { openStore } from './store/db.js';
import { h, button } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { closeAllPanels, redrawPanels } from './ui/panel.js';
import { clearSticky, hideToast, stickyToast, toast } from './ui/toast.js';
import { openMenu } from './ui/menu.js';
import { backUp } from './ui/share.js';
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

const TABS = [['overview', 'Overview', 'overview'], ['cities', 'Plan', 'plan'], ['explore', 'Explore', 'explore']];
function tabs(screen) {
  const on = ['cities', 'day', 'ideas'].includes(screen) ? 'cities' : screen;
  return h('nav', { class: 'tabs', 'aria-label': 'Parts of the trip' }, TABS.map(([to, label, picture]) =>
    button(label, () => app.goTrip(to), { kind: 'tab', 'aria-current': to === on ? 'page' : null }, icon(picture, 21), h('span', {}, label))));
}

const PLAN = [['cities', 'Cities'], ['day', 'Days'], ['ideas', 'Ideas']];
const planParts = screen => h('div', { class: 'segments', role: 'group', 'aria-label': 'Parts of the plan' }, PLAN.map(([to, label]) =>
  button(label, () => app.goTrip(to, to === 'day' ? app.openDay?.id : undefined), { kind: 'segment', 'aria-pressed': String(to === screen) })));

function draw() {
  look();
  const { screen, dayId } = app.route, address = [app.trip?.id, screen, dayId].join('/');
  const same = shown === address, old = root.querySelector('.scroll'), scroll = same ? old?.scrollTop : 0;
  const key = same && root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  if (!same) { closeAllPanels(); if (shown) hideToast(); }

  const part = SCREENS[screen].render(app);
  if (screen === 'trips') root.replaceChildren(h('main', { class: 'scroll page' }, part.body));
  else {
    const head = h('header', { class: 'bar' }, button('Trips', () => app.go('#/'), { kind: 'plain back' }, icon('back', 22), 'Trips'), h('h1', { class: 'bar-title' }, app.trip.name),
      wide.matches && tabs(screen), h('span', { class: 'bar-end' }, button('Trip menu', openMenu, { kind: 'plain square', 'aria-label': 'Trip menu' }, icon('more', 24))));
    const top = [['cities', 'day', 'ideas'].includes(screen) && planParts(screen), part.top];
    const content = h('div', { class: 'content' }, part.body);
    if (wide.matches && part.map) root.replaceChildren(head, h('div', { class: 'split' },
      h('main', { class: 'side' }, top, h('div', { class: 'scroll' }, content)), h('div', { class: 'map-side' }, part.map, part.foot)));
    else root.replaceChildren(...[head, h('main', { class: 'fill' }, top, h('div', { class: 'scroll' }, part.map, content)), !wide.matches && tabs(screen)].filter(Boolean));
  }
  root.dataset.screen = screen;
  const now = root.querySelector('.scroll');
  if (scroll) now.scrollTop = scroll;
  if (key) root.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  document.title = app.trip ? app.trip.name + ' · Friendly Planner' : 'Friendly Planner';
  part.ready?.();
  shown = address;
  redrawPanels();
}

app.say = (text, { undo } = {}) => toast(text, undo && app.canUndo ? [['Undo', () => app.undo()]] : []);
app.sayUnsaved = () => stickyToast('Not saved. Your change is still on screen.', [['Try again', () => app.retry()], ['Back up now', () => backUp([app.trip])]]);
app.saySaved = () => { clearSticky(); toast('Saved.'); };
app.on(draw);
wide.addEventListener('change', draw);

try {
  await app.start(await openStore());
  document.body.dataset.ready = '';
} catch (e) {
  console.warn(e);
  root.replaceChildren(h('main', { class: 'page' }, h('h1', {}, 'Friendly Planner cannot start'), h('p', {}, 'This browser does not let the app save on this device. If you are in Private Browsing, open it in a normal tab.')));
}
