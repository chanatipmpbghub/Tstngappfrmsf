// Answers for the outside services, from recorded files, so the screen tests never use the internet.
import fs from 'node:fs';
import path from 'node:path';
const file = n => fs.readFileSync(path.join(import.meta.dirname, 'fixtures', n), 'utf8');

const STYLE = (name, colour) => JSON.stringify({ version: 8, name, sources: { t: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap' } }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': colour } }, { id: 'l', type: 'line', source: 't' }] });

/** The usual answers, by part of the address. A test can put its own in front. */
export const usual = [
  [/openfreemap\.org\/styles\/positron/, STYLE('light', '#EDEBE4')],
  [/openfreemap\.org\/styles\/dark/, STYLE('dark', '#222625')],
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
    const body = typeof hit[1] === 'function' ? await hit[1](url) : hit[1];
    if (body === null) return route.abort();
    await route.fulfill({ body, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }).catch(() => {});
  });
  return web;
}
