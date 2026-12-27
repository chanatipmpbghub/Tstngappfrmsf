// node tests/goodbye.mjs [folder of momento]   Friendly Planner leaves a device, and the other app on the same web address keeps everything.
// The last version of the app comes from git. With the folder of the real other app, that one runs next to it; without, its saved things are made here.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from './serve.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const LAST = '1f6b8a0'; // version 1.2.0
const root = path.join(import.meta.dirname, '..'), real = process.argv[2];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost'] });

const p = (id, name) => ({ id, name, local: null, lat: 14.5, lon: 101.4, category: 'Food', address: null, source: 'typed', checked: '2026-12-26' });
const none = { state: 'none', number: '', provider: '', link: '' };
const TRIP = {
  format: 1, id: 'trip', name: 'Khaoyai <b>', start: '2027-02-20', early: null, home: 'THB', budget: null, notes: 'Bring a jacket', tz: 'Asia/Bangkok',
  cities: [{ id: 'k', place: p('pk', 'Khao Yai'), nights: 1, tz: 'Asia/Bangkok' }],
  days: ['d1', 'd2'].map(id => ({ id, cityId: 'k', start: 540, notes: '', town: null })),
  items: [['i1', 'd1', 'Midwinter Khaoyai', { ...none, state: 'booked', number: 'MW-7' }], ['i2', 'd2', 'The Palio', none], ['i3', null, 'PB Valley', none]].map(([id, dayId, name, booking]) => ({ id, place: p('p' + id, name), dayId, mins: 60, lock: null, booking, visit: { state: 'to-visit', at: null }, notes: '' })),
  stays: [{ id: 's1', cityId: 'k', place: p('ps', 'Kirimaya'), booking: { ...none, state: 'booked', number: 'KM-1' }, checkIn: '2027-02-20', checkOut: '2027-02-21', inTime: null, outTime: null }],
  journeys: [], costs: [], routes: {}, created: '2026-12-26T09:00:00.000Z', changed: '2026-12-26T09:00:00.000Z', device: 'test'
};

/** Everything the other app has on the device, as short sums. */
const others = page => page.evaluate(async () => {
  const sum = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).join('.');
  const words = async v => v instanceof Blob ? 'blob ' + await sum(await v.arrayBuffer()) : Array.isArray(v) ? '[' + (await Promise.all(v.map(words))).join() + ']' : v && typeof v === 'object' ? '{' + (await Promise.all(Object.entries(v).map(async ([k, x]) => k + ':' + await words(x)))).join() + '}' : String(v);
  const out = { local: JSON.stringify(localStorage) }, db = await new Promise((r, no) => { const q = indexedDB.open('frameroll'); q.onsuccess = () => r(q.result); q.onerror = no; });
  const all = f => new Promise(r => { const q = db.transaction('kv').objectStore('kv')[f](); q.onsuccess = () => r(q.result); }), keys = await all('getAllKeys'), values = await all('getAll');
  for (let i = 0; i < keys.length; i++) out['saved ' + keys[i]] = await sum(new TextEncoder().encode(await words(values[i])));
  db.close();
  for (const c of await caches.keys()) if (!c.startsWith('friendly-planner')) for (const r of await (await caches.open(c)).keys()) out[c + ' ' + new URL(r.url).pathname] = await sum(await (await (await caches.open(c)).match(r)).arrayBuffer());
  for (const r of await navigator.serviceWorker.getRegistrations()) if (!r.scope.includes('/planner/')) out['answers for ' + new URL(r.scope).pathname] = !!r.active;
  return out;
});
const ours = page => page.evaluate(async () => ({
  copies: (await caches.keys()).filter(n => n.startsWith('friendly-planner')), data: (await indexedDB.databases()).map(d => d.name).filter(n => n.startsWith('friendly-planner')),
  workers: (await navigator.serviceWorker.getRegistrations()).filter(r => r.scope.includes('/planner/')).length
}));

/** A device where both apps were used, with the last version of Friendly Planner on the web. */
async function device(trips = [TRIP]) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'friendly-planner-test-')), site = { planner: path.join(folder, 'last'), other: real ?? path.join(folder, 'other') };
  fs.mkdirSync(site.planner);
  execSync(`git archive ${LAST} index.html style.css sw.js manifest.webmanifest icon-192.png icon-512.png apple-touch-icon.png js vendor | tar -x -C "${site.planner}"`, { cwd: root });
  const web = await serve(site), context = await browser.newContext({ ...devices['iPad (gen 7) landscape'], deviceScaleFactor: 1 }), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  if (real) {
    const m = await context.newPage();
    m.on('pageerror', e => errors.push('the other app: ' + e.message));
    await m.goto(web.url + 'other/');
    await m.waitForFunction('ready');
    await m.setInputFiles('#file', ['icon-192.png', 'icon-512.png'].map(f => ({ name: f, mimeType: 'image/png', buffer: fs.readFileSync(path.join(site.planner, f)) })));
    await m.waitForFunction('pool.length===2');
    await m.evaluate(() => navigator.serviceWorker.ready);
    await m.waitForTimeout(3000); // it saves a moment later
    await m.close();
  }
  await page.goto(web.url + 'planner/style.css');
  if (!real) await page.evaluate(async () => {
    const db = await new Promise((r, no) => { const q = indexedDB.open('frameroll', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => r(q.result); q.onerror = no; });
    await new Promise(r => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(new Blob(['a photo']), 'media:1'); t.objectStore('kv').put({ N: 3 }, 'p:1'); t.oncomplete = r; });
    db.close();
    localStorage.setItem('frameroll', 'kept');
    await (await caches.open('frameroll-cache-v1')).put('/other/app.js', new Response('its code'));
  });
  await page.goto(web.url + 'planner/#/');
  await page.locator('body[data-ready]').waitFor();
  await page.evaluate(async l => { await navigator.serviceWorker.ready; const s = await (await import('/planner/js/store/db.js')).openStore(); for (const t of l) await s.save(t); }, trips);
  await page.goto(web.url + 'planner/?again#/');
  await page.locator('body[data-ready]').waitFor();
  const had = await ours(page);
  assert.deepEqual([had.copies, had.data, had.workers], [['friendly-planner-1.2.0'], ['friendly-planner'], 1], 'the app is on this device');
  return { page, context, web, errors, before: await others(page), close: () => { site.planner = root; } };
}
const until = async (test, what) => { for (const end = Date.now() + 8000; !await test().catch(() => false);) { if (Date.now() > end) throw new Error('Never happened: ' + what); await new Promise(r => setTimeout(r, 60)); } };

const tests = {
  async 'opening the app once more shows that it is closed, with the trips still there'(d) {
    d.close();
    await d.page.goto(d.web.url + 'planner/?third#/t/trip/overview');
    await d.page.getByRole('heading', { name: 'Friendly Planner is closed' }).waitFor();
    await until(async () => { const o = await ours(d.page); return !o.copies.length && !o.workers; }, 'the copy of the app is gone');
    assert.deepEqual((await ours(d.page)).data, ['friendly-planner'], 'trips stay until you say so');
    const text = await d.page.locator('main').innerText();
    for (const s of ['Khaoyai <b>', 'Sat 20 Feb', 'Midwinter Khaoyai', 'MW-7', 'Sun 21 Feb', 'The Palio', 'PB Valley', 'Kirimaya', 'KM-1', 'Bring a jacket']) assert.ok(text.includes(s), s + ' is missing in: ' + text);
    assert.deepEqual(await others(d.page), d.before);
  },

  async 'the button removes the trips and nothing of the other app'(d) {
    d.close();
    await d.page.goto(d.web.url + 'planner/?third');
    const button = d.page.getByRole('button', { name: 'Delete my trip from this device' });
    await button.waitFor();
    d.page.once('dialog', x => x.dismiss());
    await button.click();
    assert.deepEqual((await ours(d.page)).data, ['friendly-planner'], 'Cancel keeps them');
    d.page.once('dialog', x => x.accept());
    await button.click();
    await d.page.getByText('Nothing of Friendly Planner is left').waitFor();
    assert.deepEqual(await ours(d.page), { copies: [], data: [], workers: 0 });
    assert.deepEqual(await others(d.page), d.before);
    await d.page.reload();
    await d.page.getByText('Nothing of Friendly Planner is left').waitFor();
    assert.deepEqual((await ours(d.page)).data, [], 'looking makes nothing new');
  },

  async 'without trips there is nothing to ask'(d) {
    d.close();
    await d.page.goto(d.web.url + 'planner/?third');
    await d.page.getByText('Nothing of Friendly Planner is left').waitFor();
    assert.deepEqual(await ours(d.page), { copies: [], data: [], workers: 0 });
    assert.deepEqual(await others(d.page), d.before);
  },

  async 'a window of the other app that is open stays as it is'(d) {
    const m = await d.context.newPage();
    await m.goto(d.web.url + (real ? 'other/' : 'planner/style.css'));
    if (real) await m.waitForFunction('ready');
    await m.evaluate(() => { window.still = 'here'; });
    d.close();
    await d.page.goto(d.web.url + 'planner/?third');
    await d.page.getByRole('heading', { name: 'Friendly Planner is closed' }).waitFor();
    d.page.once('dialog', x => x.accept());
    await d.page.getByRole('button', { name: 'Delete my trip from this device' }).click();
    await d.page.getByText('Nothing of Friendly Planner is left').waitFor();
    if (!real) return;
    assert.equal(await m.evaluate(() => window.still), 'here', 'it was not loaded again');
    await m.reload();
    await m.waitForFunction('ready');
    assert.equal(await m.evaluate('pool.length'), 2, 'both photos are there');
  }
};

let bad = 0;
await Promise.all(Object.entries(tests).map(async ([name, run]) => {
  const d = await device(name.startsWith('without trips') ? [] : [TRIP]).catch(e => ({ broken: e }));
  try { if (d.broken) throw d.broken; await run(d); assert.deepEqual(d.errors, []); console.log('ok   ' + name + (real ? ' (with the real app)' : '')); }
  catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + e.message.slice(0, 900)); }
}));
await browser.close();
process.exit(bad ? 1 : 0);
