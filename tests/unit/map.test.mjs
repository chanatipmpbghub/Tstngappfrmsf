import test from 'node:test';
import assert from 'node:assert/strict';
import { located, project, sideSteps } from '../../js/ui/map-offline.js';

const at = (lat, lon) => ({ lat, lon });

test('directions are true and everything is inside the picture', () => {
  const p = project([at(35.7, 139.8), at(35.7, 139.7), at(35.6, 139.7)], 390, 210);
  assert.ok(p[1].x < p[0].x && Math.abs(p[1].y - p[0].y) < 1e-9 && p[2].y > p[1].y);
  assert.ok(p.every(q => q.x >= 39.9 && q.x <= 350.1 && q.y >= 39.9 && q.y <= 170.1));
});

test('distances keep their shape: the same number of metres is the same length both ways', () => {
  const p = project([at(60, 10), at(60, 10.2), at(60.1, 10)], 1000, 1000); // at 60 degrees north one degree of longitude is half as long
  assert.ok(Math.abs((p[1].x - p[0].x) / (p[0].y - p[2].y) - 1) < 0.01);
});

test('one stop is in the middle, no stops give nothing', () => {
  assert.deepEqual(project([at(1, 2)], 390, 210), [{ x: 195, y: 105 }]);
  assert.deepEqual(project([], 390, 210), []);
});

test('places without a position are left out, and the date line is crossed the short way', () => {
  assert.deepEqual(located([at(35, 139), at(null, null), at(21, -157), at(35, 139)]).map(p => p.lon), [139, 203, 139]);
});

test('stops in one place step aside', () => assert.deepEqual(sideSteps([at(1, 1), at(2, 2), at(1, 1), at(1, 1)]), [0, 0, 1, 2]));
