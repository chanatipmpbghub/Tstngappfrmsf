// The open file of places (Overture Maps) for the tests: a small real piece of it, and one built from a list.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { tileId, tileOf } from '../../js/services/archive.js';

export const LISTING = '<?xml version="1.0"?><ListBucketResult><CommonPrefixes><Prefix>tiles/2026-11-18.0/</Prefix></CommonPrefixes><CommonPrefixes><Prefix>tiles/2026-12-16.0/</Prefix></CommonPrefixes></ListBucketResult>';

/** Answers a Range header from parts of a file: [[from, Buffer]]. */
export const ranged = parts => header => {
  const [from, to] = header.match(/\d+/g).map(Number), part = parts.find(([at, b]) => at <= from && from < at + b.length);
  return part && part[1].subarray(from - part[0], to + 1 - part[0]);
};

/** One real square near Khao Yai, recorded on 26 Dec 2026. */
export const real = () => ranged(JSON.parse(fs.readFileSync(new URL('./overture-khaoyai.json', import.meta.url), 'utf8')).parts.map(([at, b]) => [at, Buffer.from(b, 'base64')]));

const varint = n => { const o = []; do { o.push(n % 128 + (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(o); };
const field = (n, bytes) => Buffer.concat([varint(n * 8 + 2), varint(bytes.length), bytes]), zigzag = n => n < 0 ? -n * 2 - 1 : n * 2;
const value = v => typeof v === 'number' ? Buffer.concat([varint(3 * 8 + 1), (b => (b.writeDoubleLE(v), b))(Buffer.alloc(8))]) : field(1, Buffer.from(v));

/** A list of { name, lat, lon, path: 'food_and_drink>casual_eatery>cafe', sure, address?, en? } as the file the app reads. */
export function archive(places) {
  const tiles = new Map();
  for (const p of places) { const t = tileOf(p), id = tileId(14, t.x, t.y); if (!tiles.has(id)) tiles.set(id, []); tiles.get(id).push([p, t]); }
  const ids = [...tiles.keys()].sort((a, b) => a - b), bodies = ids.map(id => zlib.gzipSync(square(tiles.get(id))));
  let off = 0;
  const offs = bodies.map(b => { const o = off; off += b.length; return o; });
  const dir = zlib.gzipSync(Buffer.concat([varint(ids.length), ...ids.map((id, i) => varint(id - (ids[i - 1] ?? 0))), ...ids.map(() => varint(1)), ...bodies.map(b => varint(b.length)), ...offs.map(o => varint(o + 1))]));
  const head = Buffer.alloc(127);
  head.write('PMTiles');
  head[7] = 3;
  for (const [at, v] of [[8, 127], [16, dir.length], [40, 127 + dir.length], [56, 127 + dir.length], [64, off]]) head.writeBigUInt64LE(BigInt(v), at);
  head[96] = 1; head[97] = 2; head[98] = 2; head[99] = 1; head[100] = 14; head[101] = 14;
  return ranged([[0, Buffer.concat([head, dir, ...bodies])]]);
}

function square(list) {
  return layer('place', list.map(([p, t]) => [{ ...Object.fromEntries(['websites', 'phones', 'socials'].filter(k => p[k]).map(k => [k, p[k]])), '@name': p.name, names: JSON.stringify({ primary: p.name, ...(p.en ? { common: { en: p.en } } : {}) }), confidence: p.sure ?? 0.95, addresses: JSON.stringify([{ freeform: p.address, country: 'TH' }]), ...(p.path ? { taxonomy: JSON.stringify({ primary: p.path.split('>').at(-1), hierarchy: p.path.split('>') }) } : {}) }, t]));
}

/** One layer of a square, from [properties, { px, py }]. px and py are positions in the square, from 0 to 1. */
export function layer(name, list) {
  const keys = [], values = [], at = (l, v) => { if (!l.includes(v)) l.push(v); return l.indexOf(v); };
  const features = list.map(([props, t]) => {
    const tags = Buffer.concat(Object.entries(props).flatMap(([k, v]) => [varint(at(keys, k)), varint(at(values, v))]));
    return field(2, Buffer.concat([field(2, tags), varint(3 * 8), varint(1), field(4, Buffer.concat([varint(9), varint(zigzag(Math.round(t.px * 4096))), varint(zigzag(Math.round(t.py * 4096)))]))]));
  });
  return field(3, Buffer.concat([field(1, Buffer.from(name)), ...features, ...keys.map(k => field(3, Buffer.from(k))), ...values.map(v => field(4, value(v))), varint(5 * 8), varint(4096), varint(15 * 8), varint(2)]));
}
