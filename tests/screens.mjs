// node tests/screens.mjs phone|ipad [--only=words]   Opens the app in Chromium and uses it like a person.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { serve } from './serve.mjs';
import { fakeWeb } from './fake-web.mjs';
import { person } from './person.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const size = process.argv[2] ?? 'phone', only = process.argv.find(a => a.startsWith('--only='))?.slice(7);
const device = { phone: devices['iPhone 13'], ipad: devices['iPad (gen 7) landscape'] }[size];
const root = path.join(import.meta.dirname, '..'), shots = path.join(root, 'shots', size);
fs.mkdirSync(shots, { recursive: true });
if (!only) for (const f of fs.readdirSync(shots)) if (f.startsWith('FAILED ')) fs.rmSync(path.join(shots, f));

const files = fs.readdirSync(path.join(root, 'tests/screens')).filter(f => f.endsWith('.mjs')).sort();
const tests = [];
for (const f of files) for (const [name, run] of Object.entries((await import('./screens/' + f)).default)) tests.push({ name: f.replace('.mjs', '') + ': ' + name, run });

const web = await serve(root), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function world() {
  const context = await browser.newContext({ ...device, serviceWorkers: 'block', timezoneId: 'Asia/Bangkok', locale: 'en-GB', deviceScaleFactor: 1 });
  const net = await fakeWeb(context), errors = [];
  const w = {
    size, phone: size === 'phone', url: web.url, context, net, errors,
    async newPage(clock = '2026-12-26T09:00:00Z') {
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|WebGL/.test(m.text())) errors.push(m.text()); });
      await page.clock.setFixedTime(new Date(clock));
      return person(page, w, shots);
    }
  };
  return w;
}

let failed = 0;
const queue = tests.filter(t => !only || t.name.includes(only));
async function worker() {
  for (let t; (t = queue.shift());) {
    const w = await world(), began = Date.now();
    let why = '';
    try { await t.run(w); if (w.errors.length) why = 'errors on the page: ' + w.errors.join(' | '); if (w.net.unknown.length) why = 'asked unknown addresses: ' + w.net.unknown.join(' '); } catch (e) {
      why = e.message.split('\n').slice(0, 14).join('\n') + (w.errors.length ? '\npage: ' + w.errors.join(' | ') : '');
      for (const [i, pg] of w.context.pages().entries()) await pg.screenshot({ path: path.join(shots, `FAILED ${t.name.replace(/\W+/g, '-')} ${i}.png`) }).catch(() => {});
    }
    console.log((why ? 'FAIL ' : 'ok   ') + t.name + ' (' + ((Date.now() - began) / 1000).toFixed(1) + ' s)' + (why ? '\n     ' + why : ''));
    if (why) failed++;
    await w.context.close();
  }
}
await Promise.all(Array.from({ length: Number(process.env.WORKERS ?? 4) }, worker));
console.log(`${size}: ${failed} failed`);
await browser.close();
web.close();
process.exit(failed ? 1 : 0);
