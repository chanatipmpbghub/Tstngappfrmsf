import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBackup, readBackup, BackupError } from '../../js/store/backup.js';
import { booked, japan, NOW } from '../fixtures/japan.mjs';

const changed = f => { const d = JSON.parse(makeBackup([booked()], NOW)); f(d); return JSON.stringify(d); };
const refused = (text, reason) => assert.throws(() => readBackup(text), e => e instanceof BackupError && reason.test(e.reason), String(text).slice(0, 60));

test('out and back gives the same trips', () => {
  const r = readBackup(makeBackup([booked(), { ...japan(), id: 'other', name: '🗾 "quoted" <b>' }], NOW));
  assert.deepEqual(r.trips, [booked(), { ...japan(), id: 'other', name: '🗾 "quoted" <b>' }]);
  assert.equal(r.made, NOW);
});

test('a cut-off file is damaged', () => {
  const text = makeBackup([booked()], NOW);
  refused(text.slice(0, text.length / 2), /damaged/);
  refused('', /damaged/);
});

test('another kind of file is refused', () => {
  refused('{"app":"other"}', /not a Friendly Planner backup/);
  refused('[1,2]', /not a Friendly Planner backup/);
  refused('null', /not a Friendly Planner backup/);
});

test('a newer format says to update the app', () => refused(changed(d => { d.format = 2; }), /newer version/));

test('a broken link, a strange value or no trips at all is damaged', () => {
  refused(changed(d => { d.trips[0].items[0].dayId = 'nowhere'; }), /damaged/);
  refused(changed(d => { d.trips[0].name = { a: 1 }; }), /damaged/);
  refused(changed(d => { delete d.trips; }), /damaged/);
  refused(changed(d => { d.trips = []; }), /damaged/);
  refused(changed(d => { d.trips.push(d.trips[0]); }), /damaged/);
});
