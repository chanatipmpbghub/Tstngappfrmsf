import assert from 'node:assert/strict';
import { japan } from '../fixtures/japan.mjs';

const TOKYO = [
  { id: 'a', n: 1, name: 'Senso-ji', lat: 35.7148, lon: 139.7967, colour: 0 }, { id: 'b', n: 2, name: 'Ueno Park', lat: 35.7156, lon: 139.7745, colour: 0 },
  { id: 'c', n: 3, name: 'Meiji Jingu', lat: 35.6764, lon: 139.6993, colour: 0 }, { id: 'd', n: 4, name: 'Shibuya Crossing', lat: 35.6595, lon: 139.7005, colour: 0 }];
const LINE = [{ colour: 0, ids: ['a', 'b', 'c', 'd'] }];

/** A page of our app with only a map on it. */
async function mapPage(w, { points = TOKYO, lines = LINE, before, patience } = {}) {
  const p = await w.newPage();
  await p.open('#/');
  if (before) await p.page.evaluate(before);
  await p.page.evaluate(async ([points, lines, patience]) => {
    const { createMap } = await import('/js/ui/map.js');
    window.tapped = [];
    window.map = createMap({ onTap: id => window.tapped.push(id), patience });
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:9;background:#fff';
    box.append(window.map.el);
    document.body.append(box);
    window.map.show({ points, lines });
  }, [points, lines, patience]);
  p.mode = m => p.until(() => p.page.evaluate(m => window.map.el.dataset.mode === m, m), 'the map is ' + m, 12000);
  p.pins = () => p.page.locator('.pin').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(); return { label: e.getAttribute('aria-label'), text: e.querySelector('.pin-mark').innerText, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  p.pixel = async (x, y) => {
    const png = await p.page.screenshot({ clip: { x: x - 3, y: y - 3, width: 6, height: 6 } });
    return p.page.evaluate(async src => {
      const i = new Image();
      i.src = src;
      await i.decode();
      const c = document.createElement('canvas').getContext('2d');
      c.drawImage(i, 0, 0);
      return [...c.getImageData(0, 0, 6, 6).data];
    }, 'data:image/png;base64,' + png.toString('base64'));
  };
  /** Is a dark green line drawn in the middle between two pins? */
  p.joined = async (i, j) => { const q = await p.pins(), d = await p.pixel((q[i].x + q[j].x) / 2, (q[i].y + q[j].y) / 2); return d.some((_, k) => k % 4 === 0 && Math.abs(d[k] - 36) < 30 && Math.abs(d[k + 1] - 89) < 30 && Math.abs(d[k + 2] - 74) < 30); };
  return p;
}
const NOTE = /^No internet\. Stops are in their true positions, without streets\.$/, DOWN = /^No street map right now\. Stops are in their true positions, without streets\.$/;

export default {
  async 'four numbered stops in order, joined by a line, and a tap says which'(w) {
    const p = await mapPage(w);
    await p.mode('live');
    assert.deepEqual((await p.pins()).map(x => [x.text, x.label]), [['1', '1, Senso-ji'], ['2', '2, Ueno Park'], ['3', '3, Meiji Jingu'], ['4', '4, Shibuya Crossing']]);
    await p.until(() => p.joined(1, 2), 'a line between stops 2 and 3');
    await p.tap('2, Ueno Park');
    assert.deepEqual(await p.page.evaluate(() => window.tapped), ['b']);
    for (const s of ['OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap']) await p.see(new RegExp(s));
    await p.shot('map-live');
  },

  async 'offline: the same stops and lines in their true directions, with the note'(w) {
    const p = await mapPage(w, { before: () => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); } });
    await p.mode('drawn');
    await p.see(NOTE);
    const [a, b, c, d] = await p.pins();
    assert.ok(b.x < a.x && c.x < b.x, 'west is left');
    assert.ok(c.y > b.y && d.y > c.y, 'north is up');
    assert.ok(await p.joined(1, 2), 'joined by a line');
    await p.tap('4, Shibuya Crossing');
    assert.deepEqual(await p.page.evaluate(() => window.tapped), ['d']);
    await p.see('Senso-ji');
    await p.shot('map-drawn');
    // back online: the live map returns by itself
    await p.page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }); window.dispatchEvent(new Event('online')); });
    await p.mode('live');
    assert.equal(await p.has(NOTE), false);
    // and when it goes away again, the drawn map comes back
    await p.page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); window.dispatchEvent(new Event('offline')); });
    await p.mode('drawn');
    await p.see(NOTE);
  },

  async 'when the map service is down or slow, or the device cannot draw it, the drawn map shows'(w) {
    w.net.answers.push([/openfreemap/, null]);
    const p = await mapPage(w);
    await p.see(DOWN);
    await p.mode('drawn');
    w.net.answers.splice(0, 9, [/openfreemap/, () => new Promise(() => {})]);
    const slow = await mapPage(w, { patience: 400 });
    await slow.see(DOWN);
    w.net.answers.splice(0, 9);
    const old = await mapPage(w, { before: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; } });
    await old.see(DOWN);
    assert.equal((await old.pins()).length, 4);
    w.errors.length = 0; // MapLibre reports the missing WebGL itself
  },

  async 'a journey between cities is a dotted line'(w) {
    const p = await mapPage(w, { points: TOKYO.map(t => ({ ...t, n: undefined })), lines: [{ ...LINE[0], dotted: true }] });
    await p.mode('live');
    const dark = async () => { const [, b, c] = await p.pins(); let n = 0; for (let i = 3; i <= 7; i++) { const d = await p.pixel(b.x + (c.x - b.x) * i / 10, b.y + (c.y - b.y) * i / 10); if (d.some((v, k) => k % 4 === 0 && v < 120 && d[k + 1] < 140)) n++; } return n; };
    await p.until(async () => await dark() >= 2, 'dots between the cities');
    await p.shot('map-dotted');
  },

  async 'the dark look uses the dark map'(w) {
    const p = await mapPage(w);
    await p.mode('live');
    assert.ok(w.net.asked.some(u => /styles\/positron/.test(u)));
    await p.page.evaluate(() => { document.documentElement.dataset.look = 'dark'; window.map.look(); });
    await p.until(() => w.net.asked.some(u => /styles\/dark/.test(u)), 'the dark style is asked for');
    await p.until(async () => (await p.pixel(20, 60))[0] < 60, 'the map is dark');
    assert.equal((await p.pins()).length, 4);
  },

  async 'the device turns dark while a trip is open: the map follows, and nothing breaks'(w) {
    const p = await w.newPage(), live = () => p.until(() => p.page.evaluate(() => document.querySelector('.map').dataset.mode === 'live'), 'the live map');
    await p.seed([japan()]);
    await p.open('#/t/trip/day/d1');
    await live();
    await p.page.emulateMedia({ colorScheme: 'dark' });
    await p.until(() => w.net.asked.some(u => /styles\/dark/.test(u)), 'the dark map is asked for');
    // changes made while the new map is on its way
    await p.page.evaluate(async () => { const { app } = await import('/js/app.js'); app.set('look', 'light'); app.emit(); app.set('look', 'dark'); app.emit(); await app.act('setMins', { itemId: 'senso', mins: 60 }); });
    await p.see('1 h');
    await live();
    assert.equal(await p.page.locator('.pin:not(.dot)').count(), 4);
    // the new map does not arrive: the drawn one takes over
    w.net.answers.push([/styles\/positron/, null]);
    await p.page.emulateMedia({ colorScheme: 'light' });
    await p.page.evaluate(async () => { const { app } = await import('/js/app.js'); app.set('look', 'auto'); app.emit(); });
    await p.see('No street map right now.', { exact: false });
    assert.equal(await p.page.locator('.pin:not(.dot)').count(), 4);
  },

  async 'one stop, two stops in one place, and none'(w) {
    const p = await mapPage(w, { points: [TOKYO[0]], lines: [] });
    await p.mode('live');
    assert.equal((await p.pins()).length, 1);
    const both = async () => { const [a, b] = await p.pins(); return b && Math.hypot(a.x - b.x, a.y - b.y) >= 14; };
    await p.page.evaluate(t => window.map.show({ points: [t, { ...t, id: 'z', n: 2, name: 'Shop in Senso-ji' }], lines: [{ colour: 0, ids: [t.id, 'z'] }] }), TOKYO[0]);
    await p.until(both, 'both can be seen');
    await p.page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); window.dispatchEvent(new Event('offline')); });
    await p.mode('drawn');
    assert.ok(await both());
    await p.page.evaluate(() => window.map.show({ points: [], lines: [] }));
    assert.equal((await p.pins()).length, 0);
  },

  async 'a journey over the date line takes the short way'(w) {
    const p = await mapPage(w, { points: [{ ...TOKYO[0] }, { id: 'h', n: 2, name: 'Honolulu', lat: 21.3, lon: -157.86, colour: 1 }], lines: [], before: () => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); } });
    await p.mode('drawn');
    const [t, h] = await p.pins();
    assert.ok(h.x > t.x, 'Honolulu is east of Tokyo');
  }
};
