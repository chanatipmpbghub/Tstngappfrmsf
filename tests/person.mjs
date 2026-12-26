// Uses a page like a person: small words for the tests.
import path from 'node:path';

/** Small words for the tests: p.tap('New trip'), p.see('Day 1'). */
export function person(page, w, shots) {
  const by = (name, where = page) => typeof name === 'string' ? where.getByRole('button', { name, exact: true }).or(where.getByRole('link', { name, exact: true })) : where.getByRole('button', { name }).or(where.getByRole('link', { name }));
  /** What a finger can reach: the top panel when one is open. */
  const top = async () => await page.locator('dialog[open]').count() ? page.locator('dialog[open]').last() : page;
  const p = {
    page,
    /** Puts trips and settings on the device before the app opens. */
    async seed(trips = [], settings = {}) {
      await page.goto(w.url + 'README.md');
      await page.evaluate(async ([trips, settings]) => {
        const { openStore } = await import('/js/store/db.js');
        const s = await openStore();
        for (const t of trips) await s.save(t);
        for (const [k, v] of Object.entries({ continueHere: true, home: 'THB', ...settings })) await s.setSetting(k, v);
      }, [trips, settings]);
    },
    async open(route = '#/') { await page.goto(w.url + route); await page.locator('body[data-ready]').waitFor(); await p.calm(); },
    calm: () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)))),
    /** Waits for a button a finger can reach, so also for a form that is just closing. */
    async tap(name, nth = 0) {
      const spot = await p.until(async () => { const b = by(name, await top()).nth(nth); return await b.count() && b; }, 'a button to tap: ' + name);
      await spot.click();
      await p.calm();
    },
    async fill(label, value) { await (await top()).getByLabel(label, { exact: true }).and(page.locator('input, textarea')).fill(value); },
    async choose(label, value) { await (await top()).getByLabel(label, { exact: true }).and(page.locator('select')).selectOption(value); },
    async see(text, more = {}) { await page.getByText(text, { exact: typeof text === 'string', ...more }).first().waitFor({ state: 'visible' }); },
    has: text => page.getByText(text).filter({ visible: true }).count().then(n => n > 0),
    button: by,
    text: (sel = 'body') => page.locator(sel).first().innerText(),
    /** The saved trip, straight from the device. */
    saved: id => page.evaluate(async id => (await (await import('/js/store/db.js')).openStore()).trip(id), id),
    savedAll: () => page.evaluate(async () => (await (await import('/js/store/db.js')).openStore()).trips()),
    shot: name => page.screenshot({ path: path.join(shots, name + '.png'), animations: 'disabled' }),
    async until(test, what, ms = 5000) {
      const end = Date.now() + ms;
      for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) throw new Error('Never happened: ' + what); await page.waitForTimeout(40); }
    }
  };
  return p;
}
