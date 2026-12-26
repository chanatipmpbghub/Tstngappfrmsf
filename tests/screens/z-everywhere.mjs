// Rules that hold on every screen. Screens are added here as they are built.
import assert from 'node:assert/strict';
import { booked } from '../fixtures/japan.mjs';

export const SCREENS = {
  trips: '#/', overview: '#/t/trip/overview', cities: '#/t/trip/cities', day: '#/t/trip/day/d1', ideas: '#/t/trip/ideas', explore: '#/t/trip/explore'
};
/** Opens a screen, and the panel behind a button when given. */
export const PANELS = { settings: ['#/', 'Settings'], 'new trip': ['#/', 'New trip'], menu: ['#/t/trip/overview', 'Trip menu'],
  place: ['#/t/trip/day/d1', /^Stop 1/], details: ['#/t/trip/day/d1', /^Stop 1/, 'Price, booking number, notes'], 'day form': ['#/t/trip/day/d1', 'Start time and notes'],
  travel: ['#/t/trip/day/d1', /^Train, about/], 'own time': ['#/t/trip/day/d1', /^Train, about/, 'Type my own minutes'], ticket: ['#/t/trip/day/d1', /^Train, about/, 'Ticket details'],
  found: ['#/t/trip/explore', /^Hanayashiki/], own: ['#/t/trip/explore', 'Add it myself'], 'which day': ['#/t/trip/explore', /^For Day/],
  cost: ['#/t/trip/overview', 'Add cost'], budget: ['#/t/trip/overview', 'Set a budget'], 'first day': ['#/t/trip/overview', 'Trip menu', 'Change first day'], versions: ['#/', 'Settings', 'Earlier versions']
};

export default {
  async 'every button is at least 44 by 44 points and has a name'(w) {
    const p = await w.newPage();
    await p.seed([booked()]);
    const small = async where => assert.deepEqual(await p.page.evaluate(() => [...(document.querySelector('dialog[open]:last-of-type') ?? document).querySelectorAll('button, a, select, input, textarea')].filter(e => e.offsetParent).map(e => {
      const r = e.getBoundingClientRect(), name = e.getAttribute('aria-label') || e.textContent.trim();
      return r.width < 43.9 || r.height < 43.9 || !name ? `${name || 'no name'} ${Math.round(r.width)}x${Math.round(r.height)}` : null;
    }).filter(Boolean)), [], where);
    for (const [name, route] of Object.entries(SCREENS)) { await p.open(route); await small(name); }
    for (const [name, [route, ...taps]] of Object.entries(PANELS)) { await p.open('#/'); await p.open(route); await p.page.reload(); await p.page.locator('body[data-ready]').waitFor(); for (const t of taps) await p.tap(t); await small(name); }
  }
};
