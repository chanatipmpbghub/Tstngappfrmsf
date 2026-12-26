// Which places the map shows at which zoom: the best known first, and more of them from closer by, as people know it from other maps.
import { KINDS } from './kinds.js';
import { plain } from './places.js';
import { km } from '../schedule/travel.js';

const FARTHEST = 9, CLOSEST = 18; // zooms
const is = (...kinds) => p => kinds.some(k => KINDS[k].test(p));
/** [what it is, how much it counts, the zoom it shows from]. The first that fits. What fits nothing (offices, garages…) is not for a trip. */
const CLASSES = [
  [is('groceries'), 0, 16], [p => />art_gallery/.test(p.path), 1.8, 12],
  [is('sights', 'nature', 'museums', 'viewpoints', 'beaches', 'waterfalls'), 3, FARTHEST],
  [is('parks', 'markets'), 2.5, 11], [is('temples'), 2.2, 11],
  [p => /shopping_mall|department_store|>airport$|train_station/.test(p.path), 2, 11],
  [is('food', 'cafes', 'bakeries', 'desserts', 'bars'), 1.5, 11], [is('hotels', 'spas'), 0.8, 13],
  [p => /^food_and_drink|^arts_and_entertainment|^cultural_and_historic|^geographic_entities|agricultural_service>farm/.test(p.path), 1.2, 12],
  [is('shopping'), 0.5, 15], [p => /^shopping/.test(p.path), 0, 16]
];
const room = z => z < 12 ? 46 : z < 14 ? 34 : 30; // points between two places

/**
 * @param {{ name, lat, lon, path, sure: number, known?: number }[]} places As overture() gives them
 * @returns {object[]} The places for a trip, the best first, each with `from`: the zoom of the map from which there is room for it
 */
export function notable(places) {
  const branches = new Map(), rated = [];
  for (const p of places) {
    const kind = CLASSES.find(([fits]) => fits(p));
    if (!kind) continue;
    const vague = p.sure < 0.6 && !p.known;
    rated.push([p, kind[1] + (p.known ?? 0) / 2 + (p.sure - 0.5) * 2, vague ? Math.max(kind[2], 15) : kind[2]]);
  }
  rated.sort((a, b) => b[1] - a[1]);
  for (const r of rated) { const name = plain(r[0].name).slice(0, 10), n = branches.get(name) ?? 0; branches.set(name, n + 1); r[1] -= Math.min(n, 4) * 0.7; }
  rated.sort((a, b) => b[1] - a[1]);

  const taken = Array.from({ length: CLOSEST + 1 }, () => new Map()), out = [];
  for (const [p, , first] of rated) {
    const x = (p.lon + 180) / 360, y = 0.5 - Math.asinh(Math.tan(p.lat * Math.PI / 180)) / 2 / Math.PI;
    const cell = z => { const s = 512 * 2 ** z / room(z); return [x * s, y * s]; };
    const free = z => {
      const [cx, cy] = cell(z);
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [a, b] of taken[z].get((Math.floor(cx) + i) + ',' + (Math.floor(cy) + j)) ?? []) if (Math.hypot(a - cx, b - cy) < 1) return false;
      return true;
    };
    let from = first;
    while (from < CLOSEST && !free(from)) from++;
    for (let z = from; z <= CLOSEST; z++) { const c = cell(z), k = Math.floor(c[0]) + ',' + Math.floor(c[1]); if (!taken[z].has(k)) taken[z].set(k, []); taken[z].get(k).push(c); }
    out.push({ ...p, from });
  }
  return out;
}

const SIZE = 0.005; // degrees, about 500 m
/** The places that are not among the others already: the same name, close by. */
export function without(places, others) {
  const squares = new Map(), key = (p, i = 0, j = 0) => (Math.floor(p.lat / SIZE) + i) + ',' + (Math.floor(p.lon / SIZE) + j), names = p => [p.name, p.local].map(plain).filter(Boolean);
  for (const o of others) { const k = key(o); if (!squares.has(k)) squares.set(k, []); squares.get(k).push({ lat: o.lat, lon: o.lon, names: names(o) }); }
  const there = p => { const l = names(p); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (squares.get(key(p, i, j))?.some(o => o.names.some(n => l.includes(n)) && km(o, p) < 0.3)) return true; return false; };
  return squares.size ? places.filter(p => !there(p)) : places;
}
