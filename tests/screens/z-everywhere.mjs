// Rules that hold on every screen and in every panel. Each one is visited once and checked for all of them.
import assert from 'node:assert/strict';
import { booked } from '../fixtures/japan.mjs';

/** Where it is, then what to tap to get there. */
const PLACES = {
  trips: ['#/'], overview: ['#/t/trip/overview'], cities: ['#/t/trip/cities'], day: ['#/t/trip/day/d1'], ideas: ['#/t/trip/ideas'], explore: ['#/t/trip/explore'],
  settings: ['#/', 'Settings'], 'new trip': ['#/', 'New trip'], versions: ['#/', 'Settings', 'Earlier versions'],
  menu: ['#/t/trip/overview', 'Trip menu'], 'first day': ['#/t/trip/overview', 'Trip menu', 'Change first day'], delete: ['#/t/trip/overview', 'Trip menu', 'Delete'], cost: ['#/t/trip/overview', 'Add cost'], budget: ['#/t/trip/overview', 'Set a budget'],
  stay: ['#/t/trip/cities', /^Hotel in Asakusa/], 'city menu': ['#/t/trip/cities', 'Hakone, more choices'], nights: ['#/t/trip/cities', 'One night fewer in Hakone'], 'add city': ['#/t/trip/cities', 'Add city'],
  place: ['#/t/trip/day/d1', /^Stop 1/], details: ['#/t/trip/day/d1', /^Stop 1/, 'Price, booking number, notes'], 'day form': ['#/t/trip/day/d1', 'Start time and notes'],
  travel: ['#/t/trip/day/d1', /^Train, about/], 'own time': ['#/t/trip/day/d1', /^Train, about/, 'Type my own minutes'], ticket: ['#/t/trip/day/d1', /^Train, about/, 'Ticket details'],
  found: ['#/t/trip/explore', /^Hanayashiki/], own: ['#/t/trip/explore', 'Add it myself'], 'which day': ['#/t/trip/explore', /^For Day/]
};

// These run in the page. They look at the top panel when one is open, otherwise at the whole page.

const buttons = () => {
  const area = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('#app');
  return [...area.querySelectorAll('button, a, select, input, textarea')].filter(e => e.offsetParent && !e.closest('.maplibregl-ctrl')).map(e => {
    const r = e.getBoundingClientRect(), name = e.getAttribute('aria-label') || e.textContent.trim();
    return r.width < 43.9 || r.height < 43.9 || !name ? `${name || 'no name'} ${Math.round(r.width)}x${Math.round(r.height)}` : null;
  }).filter(Boolean);
};

/** Text that is hard to read against what is behind it. */
const pale = look => {
  document.documentElement.dataset.look = look;
  const area = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('#app');
  const box = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = c => { box.clearRect(0, 0, 1, 1); box.fillStyle = c; box.fillRect(0, 0, 1, 1); const [r, g, b, a] = box.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1), light = c => { const [r, g, b] = c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const behind = e => { const layers = []; for (let x = e; x; x = x.parentElement) { const c = rgba(getComputedStyle(x).backgroundColor); if (c[3]) layers.push(c); if (c[3] === 1) break; } return layers.reverse().reduce((b, f) => over(f, b), [255, 255, 255, 1]); };
  const bad = new Set(), walk = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const e = n.parentElement, s = getComputedStyle(e);
    if (!n.data.trim() || !e.getClientRects().length || s.visibility === 'hidden' || e.closest(':disabled, .maplibregl-ctrl, option')) continue;
    const back = behind(e), front = over(rgba(s.color), back), [a, b] = [light(front), light(back)].sort((x, y) => y - x), size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    const ratio = (a + 0.05) / (b + 0.05);
    if (ratio < (large ? 3 : 4.5)) bad.add(`${look}: “${n.data.trim().slice(0, 30)}” ${ratio.toFixed(2)}`);
  }
  document.documentElement.dataset.look = 'light';
  return [...bad];
};

/** Text that does not fit at the size on screen now. */
const cut = () => {
  const area = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('#app'), out = new Set();
  for (const e of area.querySelectorAll('*')) {
    if (!e.getClientRects().length || e.closest('.map, .aim, svg, option, .chips, .slide')) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect(), say = () => `${e.tagName.toLowerCase()}.${e.className} “${(e.textContent || e.value || '').trim().slice(0, 30)}”`;
    if (r.width && (r.left < -1 || r.right > innerWidth + 1)) out.add(say() + ` beside the screen: ${Math.round(r.left)} to ${Math.round(r.right)}`);
    if (s.display === 'inline' || e.matches('input, select, textarea, .meter *')) continue;
    if (e.scrollWidth > e.clientWidth + 1) out.add(say() + ` ${e.scrollWidth} wide in ${e.clientWidth}`);
    if (/hidden|clip/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) out.add(say() + ` ${e.scrollHeight} high in ${e.clientHeight}`);
  }
  return [...out].slice(0, 12);
};

const checks = Object.fromEntries(Object.entries(PLACES).map(([name, [route, ...taps]]) => [name + ': buttons, contrast, large text, keyboard', async w => {
  const p = await w.newPage();
  await p.seed([booked()]);
  await p.open(route);
  if (name === 'explore' || route.endsWith('explore')) await p.see('Hanayashiki');
  for (const t of taps) await p.tap(t);
  assert.deepEqual(await p.page.evaluate(buttons), [], 'small, or without a name');
  for (const look of ['light', 'dark']) assert.deepEqual(await p.page.evaluate(pale, look), [], 'hard to read');
  const look = l => p.page.evaluate(async l => { const { app } = await import('/js/app.js'); await app.set('look', l); app.emit(); }, l);
  await look('dark');
  await p.page.waitForTimeout(150);
  await p.shot('dark ' + name);
  await look('light');

  // The keyboard reaches everything, and shows where it is
  const reach = () => {
    const area = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('#app'), all = [...area.querySelectorAll('button, a, select, input, textarea, [tabindex="0"]')].filter(e => e.offsetParent && !e.disabled);
    const e = document.activeElement, ring = x => { const s = x && getComputedStyle(x); return !!s && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; };
    return { all: all.length, at: all.indexOf(e), ring: ring(e) || ring(e.closest('.search')) || getComputedStyle(e, '::before').outlineStyle === 'solid', name: e.getAttribute('aria-label') || e.textContent.slice(0, 40) };
  };
  await p.page.evaluate(() => document.activeElement?.blur());
  const { all } = await p.page.evaluate(reach), seen = new Set(), bare = new Set();
  for (let i = 0; i < all * 4 + 10 && seen.size < all; i++) {
    await p.page.keyboard.press('Tab');
    const now = await p.page.evaluate(reach);
    if (now.at < 0) continue;
    seen.add(now.at);
    if (!now.ring) bare.add(now.name);
  }
  assert.equal(seen.size, all, 'reached with the Tab key');
  assert.deepEqual([...bare], [], 'no ring around it');

  for (const size of ['125%', '144%', '200%']) { // a larger text size, the largest usual one, and one of those for poor sight
    await p.page.evaluate(async size => { document.documentElement.style.fontSize = size; (await import('/js/app.js')).app.emit(); }, size);
    await p.calm();
    await p.shot(`large ${size} ${name}`);
    const out = await p.page.evaluate(cut);
    // Long names on one line may end in dots at the usual sizes: the full name is one tap away, and VoiceOver reads all of it
    assert.deepEqual(size === '125%' ? out.filter(t => !/^h1\.bar-title|^small\. .* wide in/.test(t)) : out, [], 'does not fit at ' + size);
  }
}]));

export default {
  ...checks,

  async 'rows read as one sentence'(w) {
    const p = await w.newPage();
    await p.seed([booked()]);
    await p.open('#/t/trip/day/d1');
    const names = await p.page.locator('.content button').evaluateAll(l => l.map(e => e.getAttribute('aria-label') ?? e.textContent));
    assert.deepEqual(names.filter(n => /^Stop|^Walk/.test(n)).slice(0, 3), ['Walk, about 10 min', 'Stop 1, Senso-ji, 09:00, 1 h 30 min', 'Walk, 22 min, you entered']);
    assert.ok(names.includes('Stop 4, Shibuya Sky, 16:40, 1 h 30 min, booked, locked'));
  },

  async 'reduced motion: panels appear without sliding'(w) {
    const p = await w.newPage(), moving = () => p.page.evaluate(() => getComputedStyle(document.querySelector('dialog')).animationName);
    await p.seed([booked()]);
    await p.open('#/');
    await p.tap('Settings');
    assert.equal(await moving(), 'rise');
    await p.page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await moving(), 'none');
  },

  async 'sideways the plan is on the left and the map on the right; upright the map is above'(w) {
    const p = await w.newPage(), box = sel => p.page.locator(sel).first().boundingBox();
    await p.seed([booked()]);
    await p.page.setViewportSize({ width: 1080, height: 810 });
    for (const screen of ['overview', 'cities', 'day/d1', 'ideas', 'explore']) {
      await p.open('#/t/trip/' + screen);
      const [map, list, tabs] = [await box('.map-frame'), await box('.content'), await box('.tabs')];
      assert.ok(map.x >= list.x + list.width - 1 && map.width > 600 && map.height > 500, screen + ': the map is large, on the right');
      assert.ok(tabs.y < 60, screen + ': tabs at the top');
    }
    await p.page.setViewportSize({ width: 810, height: 1080 });
    await p.open('#/t/trip/day/d1');
    const [map, card, tabs] = [await box('.map-frame'), await box('.stop'), await box('.tabs')];
    assert.ok(map.y + map.height <= card.y && map.width === 810, 'the map is above');
    assert.ok(card.width > 600, 'wider cards');
    assert.ok(tabs.y > 900, 'tabs at the bottom');
    await p.shot('upright');
  },

  async 'on the large map the stops have their names, and names never cover each other'(w) {
    const p = await w.newPage();
    await p.seed([booked()]);
    await p.page.setViewportSize({ width: 1080, height: 810 });
    await p.open('#/t/trip/day/d1');
    await p.until(() => p.page.evaluate(() => document.querySelector('.map').dataset.mode === 'live'), 'the live map');
    const names = async () => p.page.locator('.map .pin-label').allInnerTexts();
    await p.until(async () => (await names()).length > 0, 'names');
    assert.deepEqual((await names()).sort(), ['Senso-ji', 'Shibuya Sky', 'Ueno Park', 'Yanaka Ginza']);
    const boxes = await p.page.locator('.map .pin-label, .map .pin-name, .map .pin-mark').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1, 'two cover each other');
    await p.shot('day-names');
    // less room: every stop is still on the map
    await p.page.setViewportSize({ width: 920, height: 810 });
    const inside = () => p.page.evaluate(() => { const f = document.querySelector('.map-frame').getBoundingClientRect(); return [...document.querySelectorAll('.pin:not(.dot)')].every(e => { const r = e.getBoundingClientRect(); return r.left >= f.left && r.right <= f.right; }); });
    await p.until(inside, 'all stops are inside the smaller map', 2000);
  }
};
