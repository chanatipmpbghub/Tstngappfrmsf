// Answers for the outside services, from recorded files, so the screen tests never use the internet.
import fs from 'node:fs';
import path from 'node:path';
import { archive, LISTING } from './fixtures/overture.mjs';
const file = n => fs.readFileSync(path.join(import.meta.dirname, 'fixtures', n), 'utf8');

const STYLE = (name, colour) => JSON.stringify({ version: 8, name, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sprite: 'https://tiles.openfreemap.org/sprites/ofm', sources: { t: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' } }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': colour } }, { id: 'l', type: 'line', source: 't' }] });

/** The open file of places, with these places in it. */
export const places = list => { const read = archive(list); return [/overturemaps/, (url, asked) => asked.headers().range ? read(asked.headers().range) : LISTING]; };
/** One picture and no letters, for the names and pictures on the map. */
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

/** The usual answers, by part of the address. A test can put its own in front. */
export const usual = [
  [/openfreemap\.org\/styles\/positron/, STYLE('light', '#EDEBE4')],
  [/openfreemap\.org\/styles\/dark/, STYLE('dark', '#222625')],
  [/sprites\/.*json/, JSON.stringify(Object.fromEntries(['cafe', 'place_of_worship'].map(k => [k, { x: 0, y: 0, width: 1, height: 1, pixelRatio: 1 }])))],
  [/sprites\/.*png/, PICTURE],
  [/fonts\//, Buffer.alloc(0)],
  places([{ name: 'Elsewhere', lat: 1, lon: 1 }]),
  [/photon/, file('photon-ueno.json')],
  [/overpass/, file('overpass-chiangmai.json')],
  [/wikipedia.*gsrsearch/, file('wiki-search-ueno-zoo.json')],
  [/wikipedia/, file('wiki-asakusa.json')],
  [/open-meteo/, '{"timezone":"Asia/Tokyo"}'],
  [/frankfurter/, '{"base":"JPY","date":"2026-12-24","rates":{"THB":0.20938}}'],
  [/valhalla/, '{"trip":{"summary":{"time":1859.9,"length":2.536}}}']
];

/**
 * @param answers a list of [pattern, body | null | function]. null means the service is down.
 * @returns {{asked: string[], unknown: string[], answers: Array}}
 */
export async function fakeWeb(context, answers = []) {
  const web = { asked: [], unknown: [], answers: [...answers] };
  await context.route(u => u.hostname !== 'localhost', async route => {
    const url = decodeURIComponent(route.request().url());
    web.asked.push(url);
    const hit = [...web.answers, ...usual].find(([p]) => p.test(url));
    if (!hit) { web.unknown.push(url); return route.abort(); }
    const body = typeof hit[1] === 'function' ? await hit[1](url, route.request()) : hit[1];
    if (body === null) return route.abort();
    await route.fulfill({ body, status: route.request().headers().range ? 206 : 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }).catch(() => {});
  });
  return web;
}
