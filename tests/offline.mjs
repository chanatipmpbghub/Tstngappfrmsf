// node tests/offline.mjs   The offline copy and updates, with the real service worker. Outside addresses are cut off.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from './serve.mjs';
import { japan } from './fixtures/japan.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const root = path.join(import.meta.dirname, '..');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] });

/** A copy of the app in a folder of its own at /planner/, so a test can change its files, and one page. */
async function world() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'friendly-planner-test-'));
  for (const f of ['index.html', 'style.css', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'js', 'vendor']) fs.cpSync(path.join(root, f), path.join(folder, f), { recursive: true });
  const web = await serve({ planner: folder }), context = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  const w = {
    folder, web, page, errors, url: web.url + 'planner/',
    async open(route = '#/') { await page.goto(w.url + route); await page.locator('body[data-ready]').waitFor(); },
    /** Waits until the whole copy is on the device and answers for this page. */
    copied: () => page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise(r => { navigator.serviceWorker.oncontrollerchange = r; }); }),
    caches: () => page.evaluate(async () => (await caches.keys()).sort()),
    count: name => page.evaluate(async n => (await (await caches.open(n)).keys()).length, name),
    seed: trip => page.evaluate(async t => { const s = await (await import('/planner/js/store/db.js')).openStore(); await s.save(t); }, trip),
    tap: name => page.getByRole('button', { name, exact: true }).first().click(),
    see: text => page.getByText(text).filter({ visible: true }).first().waitFor(),
    async cut() { web.close(); await context.setOffline(true); },
    async until(test, what) { for (const end = Date.now() + 8000; !await test();) { if (Date.now() > end) throw new Error('Never happened: ' + what); await page.waitForTimeout(50); } },
    release(from, to) { for (const f of ['sw.js', 'js/version.js']) { const file = path.join(folder, f), s = fs.readFileSync(file, 'utf8'); assert.ok(s.includes(from)); fs.writeFileSync(file, s.replaceAll(from, to)); } }
  };
  return w;
}
const VERSION = /APP_VERSION = '(.+?)'/.exec(fs.readFileSync(path.join(root, 'js/version.js'), 'utf8'))[1], CACHE = 'friendly-planner-' + VERSION;

const tests = {
  async 'after one visit the sample trip opens, changes and saves with the network off'(w) {
    await w.open();
    await w.seed(japan());
    await w.copied();
    await w.cut();
    await w.open('?from=home#/t/trip/overview');
    await w.see('7 days, 3 cities');
    await w.see('No internet. Stops are in their true positions, without streets.');
    await w.page.getByRole('button', { name: 'Plan', exact: true }).click();
    await w.tap('One night more in Tokyo');
    await w.see('4 nights');
    await w.page.reload();
    await w.see('4 nights');
  },

  async 'a copy that someone else deleted is made again when the app opens with internet'(w) {
    await w.open();
    await w.seed(japan());
    await w.copied();
    const all = await w.count(CACHE);
    assert.ok(all > 40, String(all));
    await w.page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
    await w.open('?again#/');
    await w.until(async () => (await w.caches()).includes(CACHE) && await w.count(CACHE) === all, 'the copy is whole again');
    // one file missing is noticed too
    await w.page.evaluate(async c => (await caches.open(c)).delete('/planner/js/zones.js'), CACHE);
    await w.open('?third#/');
    await w.until(async () => await w.count(CACHE) === all, 'the missing file is back');
    await w.cut();
    await w.open('#/t/trip/cities');
    await w.see('Hakone');
  },

  async 'nothing that another app saved is touched, also not by an update'(w) {
    await w.open();
    await w.page.evaluate(async () => {
      const db = await new Promise((r, no) => { const q = indexedDB.open('frameroll', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => r(q.result); q.onerror = no; });
      await new Promise(r => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(new Blob(['a photo']), 'media:1'); t.objectStore('kv').put({ N: 3 }, 'p:1'); t.oncomplete = r; });
      db.close();
      localStorage.setItem('frameroll', 'kept');
      await (await caches.open('frameroll-1')).put('/frameroll/app.js', new Response('its code'));
    });
    const others = () => w.page.evaluate(async () => {
      const db = await new Promise((r, no) => { const q = indexedDB.open('frameroll', 1); q.onsuccess = () => r(q.result); q.onerror = no; }), get = k => new Promise(r => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => r(q.result); });
      const all = [await (await get('media:1')).text(), await get('p:1'), localStorage.getItem('frameroll'), localStorage.length, await (await (await caches.open('frameroll-1')).match('/frameroll/app.js')).text()];
      db.close();
      return all;
    });
    const before = await others();
    await w.seed(japan());
    await w.copied();
    await w.open('?again#/t/trip/overview');
    await w.see('7 days, 3 cities');
    await w.page.evaluate(async () => { const s = await (await import('/planner/js/store/db.js')).openStore(); await s.cacheSet('x', { at: 1, data: 1 }); await s.cacheTrim(Date.now()); await s.remove(await s.trip('trip'), 2); });
    w.release(VERSION, '99.0.0');
    await w.open('?third#/');
    await w.tap('Continue here anyway');
    await w.tap('Update');
    await w.until(async () => !(await w.caches().catch(() => [CACHE])).includes(CACHE), 'the old copy is gone');
    await w.page.locator('body[data-ready]').waitFor();
    assert.deepEqual(await others(), before);
    assert.deepEqual((await w.page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => new URL(r.scope).pathname))), ['/planner/'], 'it only answers for its own folder');
  },

  async 'a new version waits for Update, and leaves the caches of other apps alone'(w) {
    await w.open();
    await w.copied();
    await w.page.getByRole('button', { name: 'Continue here anyway' }).click();
    await w.page.evaluate(async () => { await caches.open('frameroll-cache-v1'); await caches.open('friendly-planner-0.0.1'); });
    const version = async () => { await w.tap('Settings'); const text = await w.page.locator('dialog').innerText(); await w.tap('Close'); return /Friendly Planner (\d[\d.]*)/.exec(text)[1]; };
    w.release(VERSION, '99.0.0');
    await w.page.reload();
    await w.see('A new version is ready.');
    assert.equal(await version(), VERSION, 'the page did not change by itself');
    await w.page.reload();
    await w.see('A new version is ready.');
    assert.equal(await version(), VERSION, 'nor after opening it again');
    await w.tap('Update');
    await w.until(async () => await version().catch(() => null) === '99.0.0', 'the new version is on screen');
    assert.deepEqual(await w.caches(), ['frameroll-cache-v1', 'friendly-planner-99.0.0']);
    assert.equal(await w.page.getByText('A new version is ready.').count(), 0);
  }
};

const failed = (await Promise.all(Object.entries(tests).map(async ([name, run]) => {
  const w = await world();
  let why = null;
  try { await run(w); if (w.errors.length) why = 'errors on the page: ' + w.errors.join(' | '); } catch (e) { why = e.message; await w.page.screenshot({ path: path.join(root, 'shots', `FAILED offline ${name.slice(0, 30)}.png`) }).catch(() => {}); }
  console.log((why ? 'FAIL ' : 'ok   ') + name + (why ? '\n     ' + why : ''));
  await w.page.context().close();
  w.web.close();
  fs.rmSync(w.folder, { recursive: true });
  return why;
}))).filter(Boolean).length;
await browser.close();
process.exit(failed ? 1 : 0);
