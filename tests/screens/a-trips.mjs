import assert from 'node:assert/strict';
import { japan, booked } from '../fixtures/japan.mjs';

export default {
  async 'an empty list says what to do and has one big button'(w) {
    const p = await w.newPage();
    await p.seed();
    await p.open();
    await p.see('Plan your first trip');
    await p.shot('trips-empty');
    await p.tap('New trip');
    await p.see('Trip name');
  },

  async 'a new trip with only a name opens Plan, Cities'(w) {
    const p = await w.newPage();
    await p.seed();
    await p.open();
    await p.tap('New trip');
    await p.fill('Trip name', '  Japan Spring ');
    await p.tap('Save');
    await p.until(() => p.page.evaluate(() => /#\/t\/.+\/cities$/.test(location.hash)), 'the Cities screen');
    const [t] = await p.savedAll();
    assert.deepEqual([t.name, t.start, t.home], ['Japan Spring', null, 'THB']);
    await p.page.reload();
    await p.see('Japan Spring');
  },

  async 'a new trip can have a first day and another currency'(w) {
    const p = await w.newPage();
    await p.seed();
    await p.open();
    await p.tap('New trip');
    await p.fill('Trip name', 'Japan Spring');
    await p.fill('First day (you can leave this open)', '2027-04-02');
    await p.choose('Your currency', 'EUR');
    await p.tap('Save');
    await p.see(/2 Apr/);
    const [t] = await p.savedAll();
    assert.deepEqual([t.start, t.home], ['2027-04-02', 'EUR']);
  },

  async 'a trip without a name is not made'(w) {
    const p = await w.newPage();
    await p.seed();
    await p.open();
    await p.tap('New trip');
    await p.tap('Save');
    await p.see('A trip needs a name');
    assert.equal((await p.savedAll()).length, 0);
  },

  async 'closing a form with typing asks first'(w) {
    const p = await w.newPage();
    await p.seed();
    await p.open();
    await p.tap('New trip');
    await p.fill('Trip name', 'Half');
    await p.tap('Close');
    await p.see('Close without saving?');
    await p.tap('Keep editing');
    assert.equal(await p.page.getByLabel('Trip name').inputValue(), 'Half');
    await p.page.keyboard.press('Escape');
    await p.tap('Close without saving');
    assert.equal(await p.has('Trip name'), false);
  },

  async 'the list shows status, dates and what is next'(w) {
    const p = await w.newPage();
    const old = { ...japan(), id: 'old', name: 'Nan road trip', start: '2026-11-03' }, idea = { ...japan(), id: 'idea', name: 'Chiang Mai weekend', start: null };
    await p.seed([old, idea, japan()]);
    await p.open();
    await p.see('Japan Spring');
    const text = await p.text('main');
    assert.match(text, /Japan Spring[\s\S]*Planning[\s\S]*2 – 8 Apr · 7 days · starts in 97 days[\s\S]*Chiang Mai weekend[\s\S]*No date yet · 1 idea saved[\s\S]*Nan road trip[\s\S]*Completed/);
    await p.shot('trips');
    await p.tap(/Japan Spring/);
    await p.until(() => p.page.evaluate(() => location.hash === '#/t/trip/overview'), 'Overview');
  },

  async 'rename, duplicate and delete'(w) {
    const p = await w.newPage();
    await p.seed([booked()]);
    await p.open('#/t/trip/overview');
    await p.tap('Trip menu');
    await p.shot('menu');
    await p.tap('Rename');
    await p.fill('Trip name', 'Japan 2027');
    await p.tap('Save');
    await p.until(async () => (await p.saved('trip')).name === 'Japan 2027', 'the new name is saved');
    await p.tap('Trip menu');
    await p.tap('Duplicate');
    const all = await p.until(async () => { const a = await p.savedAll(); return a.length === 2 && a; }, 'a second trip');
    const copy = all.find(t => t.id !== 'trip');
    assert.equal(copy.name, 'Japan 2027 copy');
    assert.ok(!copy.cities.some(c => c.id === 'tokyo'));
    await p.see('Japan 2027 copy is ready.');
    await p.tap('Trip menu');
    await p.tap('Delete');
    await p.see('Delete Japan 2027 copy?');
    await p.tap('Keep it');
    assert.equal((await p.savedAll()).length, 2);
    await p.tap('Trip menu');
    await p.tap('Delete');
    await p.tap('Delete trip');
    await p.until(async () => (await p.savedAll()).length === 1, 'the copy is gone');
    await p.until(() => p.page.evaluate(() => location.hash === '#/'), 'back to Trips');
  },

  async 'strange names are shown as typed and break nothing'(w) {
    const p = await w.newPage();
    const names = ['<img src=x onerror=alert(1)>', 'W'.repeat(120), '🗾 ทริปญี่ปุ่น', 'رحلة إلى اليابان'];
    let alerts = 0;
    p.page.on('dialog', d => { alerts++; d.dismiss(); });
    await p.seed(names.map((name, i) => ({ ...japan(), id: 't' + i, name })));
    await p.open();
    for (const n of names) await p.see(n);
    const fits = () => p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.scroll')].every(e => e.scrollWidth <= e.clientWidth));
    assert.ok(await fits(), 'the list scrolls sideways');
    for (const [i, n] of names.entries()) {
      await p.open(`#/t/t${i}/overview`);
      await p.see(n);
      assert.ok(await fits(), n + ' scrolls sideways');
    }
    assert.equal(alerts, 0);
    await p.shot('strange-name');
  },

  async 'an address of a trip that does not exist goes to Trips'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/nothing/overview');
    await p.see('Trips');
    await p.see('Japan Spring');
    await p.open('#/some/nonsense');
    await p.see('Japan Spring');
  },

  async 'settings: currency, map app, appearance'(w) {
    const p = await w.newPage();
    await p.seed();
    await p.open();
    await p.tap('Settings');
    await p.choose('Currency for new trips', 'JPY');
    await p.tap('Dark');
    assert.equal(await p.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(18, 20, 19)');
    await p.tap('Apple Maps');
    await p.shot('settings');
    await p.page.reload();
    await p.page.locator('body[data-ready]').waitFor();
    assert.equal(await p.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(18, 20, 19)', 'dark is remembered');
    await p.tap('Settings');
    assert.equal(await p.page.getByLabel('Currency for new trips').inputValue(), 'JPY');
    assert.equal(await p.button('Apple Maps').getAttribute('aria-pressed'), 'true');
    await p.tap('Automatic');
    assert.equal(await p.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(245, 244, 241)');
  }
};
