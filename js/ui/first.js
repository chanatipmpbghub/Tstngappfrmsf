// The first page in a browser tab: how to put the app on the Home Screen, where it has its own place to save.
import { app } from '../app.js';
import { h, button } from './dom.js';
import { icon, scenery } from './icons.js';

const onHomeScreen = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const isFirstVisit = () => !onHomeScreen() && !app.settings.continueHere && !app.trips.length;

export const firstPage = () => h('div', { class: 'card empty first-page' }, scenery(),
  h('h1', {}, 'Put Friendly Planner on your Home Screen'),
  h('p', {}, 'Then it opens like any other app, also without internet, and keeps your trips safely in one place.'),
  h('ol', {},
    h('li', {}, icon('share', 22), h('span', {}, 'Tap Share. If you don’t see it, tap the three dots first.')),
    h('li', {}, icon('add', 22), h('span', {}, 'Choose Add to Home Screen. You may need to scroll down.')),
    h('li', {}, icon('home', 22), h('span', {}, 'Open Friendly Planner from your Home Screen.'))),
  h('p', { class: 'quiet' }, 'Trips you make in this browser do not show in the app on your Home Screen. You can move them with a backup file, in Settings.'),
  button('Continue here anyway', async () => { await app.set('continueHere', true); app.emit(); }, { kind: 'plain' }));
