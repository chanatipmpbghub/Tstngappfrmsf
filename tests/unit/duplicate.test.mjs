import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateTrip, checkTrip } from '../../js/model/record.js';
import { tripView } from '../../js/schedule/summary.js';
import { booked } from '../fixtures/japan.mjs';

test('a copy has new IDs everywhere, sound links, and shows the same plan', () => {
  const t = booked(), c = duplicateTrip(t, 'Copy', '2027-01-01T00:00:00.000Z');
  assert.deepEqual(checkTrip(c), []);
  const ids = x => JSON.stringify(x).match(/"(?:id|cityId|dayId|from|to)":"[^"]+"/g);
  assert.deepEqual(ids(c).filter(i => ids(t).includes(i)), []);
  assert.deepEqual([c.name, c.created], ['Copy', '2027-01-01T00:00:00.000Z']);
  const plan = x => { const v = tripView(x, '2026-12-26'); return [v.range, v.totals, v.days.map(d => d.rows.map(r => [r.kind, r.arrive, r.leave])), v.conflicts.length]; };
  assert.deepEqual(plan(c), plan(t));
});

test('a name that looks like an ID is left alone', () => {
  const t = booked();
  t.notes = 'tokyo';
  t.items[0].notes = 'senso';
  const c = duplicateTrip(t, 'x', '2027-01-01T00:00:00.000Z');
  assert.deepEqual([c.notes, c.items[0].notes], ['tokyo', 'senso']);
});
