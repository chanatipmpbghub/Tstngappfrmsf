import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { APP_VERSION } from '../../js/version.js';

const root = path.join(import.meta.dirname, '../..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const { VERSION, FILES } = vm.runInNewContext(read('sw.js') + ';({ VERSION, FILES })', { self: { addEventListener() {} }, registration: { scope: 'http://localhost/' }, URL });

test('the offline copy holds every file of the app, and nothing else', () => {
  const disk = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(root, path.join(f.parentPath, f.name)));
  const app = disk.filter(f => !/^(\.|tests\/|docs\/|shots\/|node_modules\/|check\.|package|sw\.js)|\.(md|txt)$/.test(f)).map(f => f === 'index.html' ? './' : f);
  assert.deepEqual([...FILES].sort(), app.sort());
});

test('the version is the same everywhere', () => {
  assert.equal(VERSION, APP_VERSION);
  assert.match(read('CHANGELOG.md'), new RegExp(`^## ${APP_VERSION.replaceAll('.', '\\.')}\\b`, 'm'));
});

test('the manifest names the app, starts in its own folder, and its icons have the size they say', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.deepEqual([m.name, m.start_url, m.scope, m.display], ['Friendly Planner', './', './', 'standalone']);
  const size = f => { const b = fs.readFileSync(path.join(root, f)); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
  assert.deepEqual(m.icons.map(i => [size(i.src), i.sizes]), [['192x192', '192x192'], ['512x512', '512x512']].map(([a, b]) => [a, b]));
  assert.equal(size('apple-touch-icon.png'), '180x180');
});
