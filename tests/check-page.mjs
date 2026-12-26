// node tests/check-page.mjs [live]   Opens the service test page. "live" asks the real services.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(import.meta.dirname, '..'), live = process.argv[2] === 'live';
const web = await serve(root), browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const file = n => fs.readFileSync(path.join(root, 'tests/fixtures', n), 'utf8');
if (!live) await page.route(u => u.hostname !== 'localhost', r => {
  const u = r.request().url();
  const body = /photon/.test(u) ? file('photon-ueno.json') : /overpass/.test(u) ? file('overpass-chiangmai.json') : /gsrsearch/.test(u) ? file('wiki-search-ueno-zoo.json') : /wikipedia/.test(u) ? file('wiki-asakusa.json')
    : /open-meteo/.test(u) ? '{"timezone":"Asia/Tokyo"}' : /frankfurter/.test(u) ? '{"rates":{"THB":0.2}}' : null;
  return body ? r.fulfill({ body, headers: { 'access-control-allow-origin': '*' } }) : r.abort();
});
await page.goto(web.url + 'check.html');
await page.click('#go');
for (let i = 0; i < 160 && await page.evaluate(() => document.getElementById('copy').hidden); i++) await page.waitForTimeout(250);
const lines = await page.$$eval('#list li', l => l.map(x => x.textContent));
console.log(lines.join('\n'));
fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
await page.screenshot({ path: path.join(root, 'shots/check.png'), fullPage: true });
const settled = lines.length === 11 && lines.every(l => /Works|Failed/.test(l));
const right = live || (lines.filter(l => /Works/.test(l)).length === 9 && /Failed: down/.test(lines[7]));
console.log(errors.length || !settled || !right ? 'FAIL ' + errors : 'ok');
await browser.close();
web.close();
process.exit(errors.length || !settled || !right ? 1 : 0);
