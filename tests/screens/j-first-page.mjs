import assert from 'node:assert/strict';
import { japan } from '../fixtures/japan.mjs';

const fresh = async (w, before) => { const p = await w.newPage(); if (before) await p.page.addInitScript(before); await p.seed([], { continueHere: undefined }); await p.open('#/'); return p; };

export default {
  async 'a browser tab first shows how to put the app on the Home Screen'(w) {
    const p = await fresh(w);
    await p.see('Put Friendly Planner on your Home Screen');
    await p.see(/Tap Share/);
    await p.see(/Add to Home Screen/);
    assert.equal(await p.has('New trip'), false);
    await p.shot('first-page');
    await p.tap('Continue here anyway');
    await p.see('Plan your first trip');
    await p.page.reload();
    await p.see('Plan your first trip');
  },

  async 'the app on the Home Screen starts at once'(w) {
    const p = await fresh(w, () => Object.defineProperty(Navigator.prototype, 'standalone', { configurable: true, value: true }));
    await p.see('Plan your first trip');
    assert.equal(await p.has('Continue here anyway'), false);
  },

  async 'a tab that already holds trips is not stopped'(w) {
    const p = await w.newPage();
    await p.seed([japan()], { continueHere: undefined });
    await p.open('#/');
    await p.see('Japan Spring');
    assert.equal(await p.has('Continue here anyway'), false);
  }
};
