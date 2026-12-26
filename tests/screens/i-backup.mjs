import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeBackup } from '../../js/store/backup.js';
import { japan, booked } from '../fixtures/japan.mjs';

const AT = '2026-12-20T08:00:00.000Z';
const old = (more = {}) => ({ ...booked(), created: '2026-12-01T08:00:00.000Z', changed: AT, ...more });
/** Gives the page a share sheet. window.answer decides what the person does with it. */
const share = p => p.page.addInitScript(() => {
  window.shared = [];
  Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, value: () => true });
  Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async ({ files }) => { if (window.answer === 'cancel') throw new DOMException('', 'AbortError'); window.shared.push([files[0].name, await files[0].text()]); } });
});
const noShare = p => p.page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, value: undefined }));
const give = async (p, text) => {
  const [chooser] = await Promise.all([p.page.waitForEvent('filechooser'), p.tap('Restore from a backup')]);
  await chooser.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
};
const versions = p => p.page.evaluate(async () => (await (await (await import('/js/store/db.js')).openStore()).versions()).map(v => [v.why, v.trip.name]));

export default {
  async 'back up with the share sheet; closing it does not count'(w) {
    const p = await w.newPage();
    await share(p);
    await p.seed([old()], { backups: { trip: '2026-12-15T08:00:00.000Z' } });
    await p.open('#/t/trip/overview');
    await p.see('Your last backup was 11 days ago.');
    await p.shot('reminder');
    await p.page.evaluate(() => { window.answer = 'cancel'; });
    await p.tap('Back up');
    await p.page.waitForTimeout(100);
    await p.see('Your last backup was 11 days ago.');
    await p.page.evaluate(() => { window.answer = 'send'; });
    await p.tap('Back up');
    await p.see('Backup of Japan Spring made.');
    assert.equal(await p.has('Your last backup'), false);
    const [[name, text]] = await p.page.evaluate(() => window.shared);
    assert.equal(name, 'Japan Spring 2026-12-26.json');
    assert.equal(JSON.parse(text).trips[0].id, 'trip');
    assert.doesNotMatch(text, /continueHere|recent/, 'settings of this device stay out');
  },

  async 'without a share sheet the file is downloaded'(w) {
    const p = await w.newPage();
    await noShare(p);
    await p.seed([old()]);
    await p.open('#/t/trip/overview');
    await p.see('This trip has no backup yet.');
    await p.tap('Trip menu');
    const [file] = await Promise.all([p.page.waitForEvent('download'), p.tap('Back up or send')]);
    assert.equal(file.suggestedFilename(), 'Japan Spring 2026-12-26.json');
    assert.equal(JSON.parse(fs.readFileSync(await file.path(), 'utf8')).trips.length, 1);
    assert.equal(await p.has('no backup yet'), false);
  },

  async 'all trips go in one file, and come back on an empty device'(w) {
    const p = await w.newPage();
    await noShare(p);
    await p.seed([old(), { ...japan(), id: 'b', name: 'Osaka' }]);
    await p.open('#/');
    await p.tap('Settings');
    const [file] = await Promise.all([p.page.waitForEvent('download'), p.tap('Back up all trips')]);
    assert.equal(file.suggestedFilename(), 'Friendly Planner 2026-12-26.json');
    const text = fs.readFileSync(await file.path(), 'utf8'), before = await p.savedAll();
    await p.page.evaluate(async () => { const s = await (await import('/js/store/db.js')).openStore(); for (const t of await s.trips()) await s.remove(t, '2026-12-26T09:00:00.000Z'); });
    await p.open('#/');
    await p.page.reload();
    await p.see('Plan your first trip');
    await p.tap('Settings');
    await give(p, text);
    await p.see('2 trips restored.');
    assert.deepEqual(await p.savedAll(), before);
    await p.tap('Close');
    await p.see('Osaka');
    await p.tap(/^Japan Spring/);
    await p.see('7 days, 3 cities');
    assert.equal(await p.has('no backup yet'), false);
  },

  async 'a file that cannot be used says why, and nothing changes'(w) {
    const p = await w.newPage();
    await p.seed([old()]);
    await p.open('#/');
    await p.tap('Settings');
    const newer = JSON.stringify({ ...JSON.parse(makeBackup([old()], AT)), format: 99 }), broken = JSON.parse(makeBackup([old({ name: 'Broken' })], AT));
    broken.trips[0].items[0].dayId = 'nowhere';
    for (const [text, why] of [['{"app":', 'The file is damaged.'], ['{"a":1}', 'This is not a Friendly Planner backup.'], [newer, 'It was made by a newer version of the app. Update the app first.'], [JSON.stringify(broken), 'The file is damaged.']]) {
      await give(p, text);
      await p.see('This file can’t be opened');
      await p.see(why);
      await p.tap('OK');
    }
    assert.deepEqual(await p.savedAll(), [old()]);
    assert.deepEqual(await versions(p), []);
  },

  async 'the same trip in two versions: both dates, then Replace or Keep both'(w) {
    const p = await w.newPage(), file = makeBackup([old({ name: 'From the file', changed: '2026-12-22T03:30:00.000Z' })], AT);
    await p.seed([old()]);
    await p.open('#/');
    await p.tap('Settings');
    await give(p, file);
    await p.see('You already have this trip');
    await p.see(/On this device: Japan Spring, changed Sun 20 Dec, 15:00/);
    await p.see(/In the file: From the file, changed Tue 22 Dec, 10:30/);
    await p.shot('restore');
    await p.tap('Keep both');
    await p.see('From the file restored.');
    let all = await p.savedAll();
    assert.deepEqual(all.map(t => t.name).sort(), ['From the file', 'Japan Spring']);
    assert.equal(all.find(t => t.id === 'trip').name, 'Japan Spring');
    const copy = all.find(t => t.id !== 'trip'), ids = JSON.stringify(old());
    assert.ok(!copy.items.some(i => ids.includes(`"${i.id}"`)), 'the copy has its own IDs');
    await give(p, file);
    await p.tap('Replace');
    await p.see('From the file restored.');
    assert.equal((await p.saved('trip')).name, 'From the file');
    assert.deepEqual(await versions(p), [['Before restoring a backup', 'Japan Spring']]);
    // the same file again has nothing new
    await give(p, file);
    await p.see('Everything in this file is already here.');
    assert.equal((await p.savedAll()).length, 2);
  },

  async 'earlier versions: go back to one, and undo that too'(w) {
    const p = await w.newPage();
    await p.seed([old()]);
    await p.open('#/t/trip/cities');
    await p.tap('Hakone, more choices');
    await p.tap('Remove Hakone');
    await p.see(/^Hakone removed/);
    await p.tap('Trips');
    await p.tap('Settings');
    await p.tap('Earlier versions');
    await p.tap(/^Japan Spring/);
    await p.see('Before removing a city');
    await p.shot('versions');
    await p.tap(/^Sat 26 Dec, 16:00/);
    await p.see('Go back to this copy?');
    await p.tap('Go back to this copy');
    await p.see('Japan Spring is back as it was.');
    assert.equal((await p.saved('trip')).cities.length, 3);
    await p.tap('Undo');
    await p.see('Undone.');
    assert.equal((await p.saved('trip')).cities.length, 2);
    assert.equal((await versions(p)).length, 2);
  },

  async 'a deleted trip can come back'(w) {
    const p = await w.newPage();
    await p.seed([old()]);
    await p.open('#/');
    await p.tap('Settings');
    await p.tap('Earlier versions');
    await p.see('No earlier versions yet. The app keeps one before big changes and one on each day you change a trip.');
    await p.open('#/t/trip/overview');
    await p.tap('Trip menu');
    await p.tap('Delete');
    await p.tap('Delete trip');
    await p.tap('Settings');
    await p.tap('Earlier versions');
    await p.see('Deleted, 1 copy');
    await p.tap(/^Japan Spring/);
    await p.tap(/^Sat 26 Dec, 16:00/);
    await p.tap('Go back to this copy');
    await p.see('Japan Spring is back.');
    await p.see('7 days, 3 cities');
  },

  async 'a nearly full device is said early, with what takes the most room'(w) {
    const p = await w.newPage();
    const room = usage => p.page.addInitScript(u => Object.defineProperty(StorageManager.prototype, 'estimate', { configurable: true, value: async () => ({ usage: u, quota: 1e9 }) }), usage);
    await room(790e6);
    await p.seed([old()]);
    await p.open('#/');
    assert.equal(await p.has('nearly full'), false);
    await room(810e6);
    await p.page.reload();
    await p.see(/The room for apps on this device is nearly full: 810 MB of 1 GB\./);
    await p.see(/Most of it is taken by other apps from the same web address \(810 MB\)\./);
    await p.shot('full');
  }
};
