// Reads map squares out of one very large file on the web (PMTiles, version 3), a few pieces at a time,
// and the points inside a square (Mapbox Vector Tile, version 2). Pure functions; asking the web is up to the caller.

export const ZOOM = 14; // the only size of square the app reads: about 2.4 km wide at the equator

// ---- Boxes and squares ----

const KM = 111.32; // one degree of latitude
const wide = lat => KM * Math.max(0.01, Math.cos(lat * Math.PI / 180));

/** @typedef {{ south: number, west: number, north: number, east: number }} Box */
/** @returns {Box} */
export const boxAround = ({ lat, lon }, km) => ({ south: Math.max(-85, lat - km / KM), north: Math.min(85, lat + km / KM), west: lon - km / wide(lat), east: lon + km / wide(lat) });
export const middle = b => ({ lat: (b.south + b.north) / 2, lon: (b.west + b.east) / 2 });
export const inside = (b, p) => p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east;
/** From the middle to a corner, in km. */
export const reach = b => Math.hypot((b.north - b.south) * KM, (b.east - b.west) * wide(middle(b).lat)) / 2;

/** The square a point is in, and where in it: px and py from 0 to 1. */
export function tileOf({ lat, lon }) {
  const n = 2 ** ZOOM, r = lat * Math.PI / 180, x = (lon + 180) / 360 * n, y = (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n;
  return { x: Math.floor(x), y: Math.floor(y), px: x - Math.floor(x), py: y - Math.floor(y) };
}

const place = (x, y) => ({ lon: x / 2 ** ZOOM * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** ZOOM))) * 180 / Math.PI });

/** The squares of a box, those in the middle first, at most `most`. */
export function tilesOf(box, most) {
  const a = tileOf({ lat: box.north, lon: box.west }), b = tileOf({ lat: box.south, lon: box.east }), c = tileOf(middle(box)), cx = c.x + c.px, cy = c.y + c.py;
  const half = Math.ceil(Math.sqrt(most)), out = []; // no more than needed, also when the whole world is on screen
  for (let x = Math.max(0, a.x, c.x - half); x <= Math.min(2 ** ZOOM - 1, b.x, c.x + half); x++) for (let y = Math.max(a.y, c.y - half); y <= Math.min(b.y, c.y + half); y++) out.push({ x, y, far: Math.hypot(x + 0.5 - cx, y + 0.5 - cy) });
  return { tiles: out.sort((p, q) => p.far - q.far).slice(0, most), all: (b.x - a.x + 1) * (b.y - a.y + 1) <= Math.min(most, out.length) };
}

/** The number of a square in the file: squares next to each other mostly have numbers next to each other (a Hilbert curve). */
export function tileId(z, x, y) {
  let id = (4 ** z - 1) / 3;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const right = x & s ? 1 : 0, low = y & s ? 1 : 0;
    id += s * s * (3 * right ^ low);
    if (!low) [x, y] = right ? [s - 1 - y, s - 1 - x] : [y, x];
  }
  return id;
}

// ---- The file ----

const varints = b => { let p = 0; return () => { let n = 0, m = 1, c; do { c = b[p++]; if (c === undefined) throw new Error('cut off'); n += (c & 127) * m; m *= 128; } while (c & 128); return n; }; };

/** The start of the file: where its parts are, and its first list of squares. */
export async function readHead(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), at = o => Number(v.getBigUint64(o, true));
  if (new TextDecoder().decode(bytes.subarray(0, 7)) !== 'PMTiles' || bytes[7] !== 3) throw new Error('not the expected file');
  return { leaves: at(40), data: at(56), list: await readList(bytes.subarray(at(8), at(8) + at(16))) };
}

/** A list of squares, or of further lists (run is 0). Offsets count from the start of their part of the file. */
export async function readList(zipped) {
  const next = varints(await unzip(zipped)), list = Array.from({ length: next() }, () => ({}));
  let id = 0;
  for (const e of list) e.id = id += next();
  for (const e of list) e.run = next();
  for (const e of list) e.length = next();
  list.forEach((e, i) => { const o = next(); e.offset = o ? o - 1 : list[i - 1].offset + list[i - 1].length; });
  return list;
}

export function findIn(list, id) {
  let a = 0, b = list.length - 1;
  while (a < b) { const m = Math.ceil((a + b) / 2); if (list[m].id <= id) a = m; else b = m - 1; }
  const e = list[a];
  return e && e.id <= id && (e.run === 0 || id < e.id + e.run) ? e : null;
}

export const unzip = async bytes => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

// ---- A square ----

/** Goes through the fields of one message: each(number, value). A value is a number or a piece of bytes. */
function fields(b, each) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 0;
  const next = () => { let n = 0, m = 1, c; do { c = b[p++]; if (c === undefined) throw new Error('cut off'); n += (c & 127) * m; m *= 128; } while (c & 128); return n; };
  while (p < b.length) {
    const tag = next(), kind = tag % 8;
    let value;
    if (kind === 0) value = next();
    else if (kind === 1) { value = v.getFloat64(p, true); p += 8; } else if (kind === 5) { value = v.getFloat32(p, true); p += 4; } else if (kind === 2) { const n = next(); value = b.subarray(p, p += n); } else throw new Error('unknown field');
    each(Math.floor(tag / 8), value);
  }
}

const text = new TextDecoder();
const unzigzag = n => n % 2 ? -(n + 1) / 2 : n / 2;

/**
 * The points in a layer of a square. Only the wanted properties are read, because most of a square is not needed.
 * @returns {{ lat, lon, [property: string]: string|number }[]}
 */
export function pointsIn(bytes, layer, { x, y }, wanted) {
  const out = [];
  fields(bytes, (n, part) => {
    if (n !== 3) return;
    const keys = [], values = [], features = [];
    let name = '', extent = 4096;
    fields(part, (k, v) => { if (k === 1) name = text.decode(v); else if (k === 2) features.push(v); else if (k === 3) keys.push(text.decode(v)); else if (k === 4) values.push(v); else if (k === 5) extent = v; });
    if (name !== layer) return;
    const read = new Map(), value = i => {
      if (!read.has(i)) fields(values[i], (k, v) => read.set(i, k === 1 ? text.decode(v) : k === 6 ? unzigzag(v) : v));
      return read.get(i);
    };
    for (const f of features) {
      const p = {};
      let type = 0, shape = null, tags = null;
      fields(f, (k, v) => { if (k === 2) tags = v; else if (k === 3) type = v; else if (k === 4) shape = v; });
      if (type !== 1 || !shape || !tags) continue;
      const where = varints(shape);
      where(); // "go to"
      Object.assign(p, place(x + unzigzag(where()) / extent, y + unzigzag(where()) / extent));
      for (let t = 0, both = numbers(tags); t < both.length; t += 2) { const key = keys[both[t]]; if (wanted.includes(key)) p[key] = value(both[t + 1]); }
      out.push(p);
    }
  });
  return out;
}

function numbers(b) {
  const out = [];
  for (let p = 0; p < b.length;) { let n = 0, m = 1, c; do { c = b[p++]; n += (c & 127) * m; m *= 128; } while (c & 128); out.push(n); }
  return out;
}
