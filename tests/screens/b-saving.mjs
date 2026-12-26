import assert from 'node:assert/strict';
import { japan } from '../fixtures/japan.mjs';

const act = (p, name, args) => p.page.evaluate(async ([n, a]) => (await import('/js/app.js')).app.act(n, a), [name, args]);
const plain = ({ changed, ...t }) => t;
const breakSaving = p => p.page.evaluate(() => { const put = IDBObjectStore.prototype.put; window.mend = () => { IDBObjectStore.prototype.put = put; }; IDBObjectStore.prototype.put = () => { throw new DOMException('No room', 'QuotaExceededError'); }; });

export default {
  async 'Undo brings the saved trip back exactly'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/cities');
    const before = plain(await p.saved('trip'));
    await act(p, 'setNights', { cityId: 'tokyo', nights: 1 });
    assert.notDeepEqual(plain(await p.saved('trip')), before);
    await p.tap('Undo');
    await p.see('Undone.');
    assert.deepEqual(plain(await p.saved('trip')), before);
    await p.page.reload();
    await p.page.locator('body[data-ready]').waitFor();
    assert.deepEqual(plain(await p.saved('trip')), before);
  },

  async '51 changes can be undone 50 times'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/cities');
    const left = await p.page.evaluate(async () => {
      const { app } = await import('/js/app.js');
      for (let i = 1; i <= 51; i++) await app.act('setBudget', { amount: i });
      let n = 0;
      while (app.canUndo) { await app.undo(); n++; }
      return [n, app.trip.budget];
    });
    assert.deepEqual(left, [50, 1]);
    assert.equal((await p.saved('trip')).budget, 1);
  },

  async 'when saving fails, the change stays on screen and the message stays until it is saved'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/cities');
    await breakSaving(p);
    await act(p, 'renameTrip', { name: 'Not on disk' });
    await p.see('Not on disk');
    await p.see('Not saved. Your change is still on screen.');
    assert.equal((await p.saved('trip')).name, 'Japan Spring');
    await act(p, 'setBudget', { amount: 5 });
    await p.tap('Try again');
    await p.see(/^Not saved/);
    await p.page.waitForTimeout(100);
    await p.shot('not-saved');
    const [file] = await Promise.all([p.page.waitForEvent('download'), p.tap('Back up now')]);
    assert.match(file.suggestedFilename(), /^Not on disk 2026-12-26\.json$/);
    const text = await (await import('node:fs')).promises.readFile(await file.path(), 'utf8');
    assert.match(text, /Not on disk/, 'the backup holds what is on screen');
    await p.page.evaluate(() => window.mend());
    await p.tap('Try again');
    await p.see('Saved.');
    const t = await p.saved('trip');
    assert.deepEqual([t.name, t.budget], ['Not on disk', 5]);
  },

  async 'two windows: a change in one shows in the other, and both changes are kept'(w) {
    const a = await w.newPage(), b = await w.newPage();
    await a.seed([japan()]);
    await a.open('#/t/trip/cities');
    await b.open('#/t/trip/cities');
    await act(a, 'renameTrip', { name: 'From A' });
    await b.see('From A');
    await act(b, 'setBudget', { amount: 900 });
    await a.until(() => a.page.evaluate(async () => (await import('/js/app.js')).app.trip.budget === 900), 'A shows the change of B');
    const t = await a.saved('trip');
    assert.deepEqual([t.name, t.budget], ['From A', 900]);
    assert.equal(await a.page.evaluate(async () => (await import('/js/app.js')).app.canUndo), false, 'A cannot undo over the change of B');
  },

  async 'two windows changing at the same moment both keep their change'(w) {
    const a = await w.newPage(), b = await w.newPage();
    await a.seed([japan()]);
    await a.open('#/t/trip/cities');
    await b.open('#/t/trip/cities');
    await Promise.all([act(a, 'renameTrip', { name: 'From A' }), act(b, 'setBudget', { amount: 900 }), act(a, 'setNotes', { text: 'also A' }), act(b, 'setNights', { cityId: 'tokyo', nights: 1 })]);
    const facts = t => [t.name, t.budget, t.notes, t.cities.find(c => c.id === 'tokyo').nights], want = ['From A', 900, 'also A', 1];
    await a.until(async () => JSON.stringify(facts(await a.saved('trip'))) === JSON.stringify(want), 'all four changes are saved');
    for (const x of [a, b]) await x.until(() => x.page.evaluate(async want => { const { app } = await import('/js/app.js'), t = app.trip; return JSON.stringify([t.name, t.budget, t.notes, t.cities.find(c => c.id === 'tokyo').nights]) === want; }, JSON.stringify(want)), 'both windows show all four');
  },

  async 'a trip deleted in one window sends the other to Trips'(w) {
    const a = await w.newPage(), b = await w.newPage();
    await a.seed([japan()]);
    await a.open('#/t/trip/overview');
    await b.open('#/t/trip/cities');
    await a.tap('Trip menu');
    await a.tap('Delete');
    await a.tap('Delete trip');
    await b.see('Japan Spring was deleted in another window.');
    await b.see('Plan your first trip');
    assert.equal((await b.savedAll()).length, 0);
  },

  async 'earlier versions are kept before big changes and once a day'(w) {
    const p = await w.newPage();
    await p.seed([japan()]);
    await p.open('#/t/trip/cities');
    await act(p, 'renameTrip', { name: 'One' });
    await act(p, 'renameTrip', { name: 'Two' });
    await act(p, 'setStart', { date: '2027-05-01' });
    await act(p, 'removeCity', { cityId: 'kyoto' });
    const why = await p.page.evaluate(async () => (await (await (await import('/js/store/db.js')).openStore()).versions('trip')).map(v => [v.why, v.trip.name]));
    assert.deepEqual(why.reverse(), [['Start of day', 'Japan Spring'], ['Before changing the first day', 'Two'], ['Before removing a city', 'Two']]);
  }
};
