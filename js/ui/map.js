// The map: streets when there is internet, and a drawn map of the same stops when there is not.
import { h, svg } from './dom.js';
import { located, project, sideSteps } from './map-offline.js';
import { mapStyle, nameColour } from './map-style.js';
import { notable, without } from '../services/notable.js';
import { fromFile, fromMap } from '../services/places.js';
import { pictureOf } from '../services/kinds.js';

const PLANET = 'https://tiles.openfreemap.org/planet'; // says where the squares of the map are this week
const OFFLINE = 'No internet.', DOWN = 'No street map right now.', REST = ' Stops are in their true positions, without streets.';
const CREDIT = '<a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a>';
const NAMES_FROM = 500; // points wide
const AGAIN = 60000; // after a failure, ask the map service again at most once a minute
const FINGER = 16; // how far from a small place a tap may be, in points
/** The places of the street map worth a picture, the most useful for a trip first. Of food and hotels the open file knows more. Shops and doctors only from close by: a town has too many. The rest (benches, bins, offices…) never. */
const FIRST = ['attraction museum art_gallery castle monument zoo aquarium amusement_park theatre', 'place_of_worship park garden stadium music cinema campsite picnic_site swimming harbor ferry_terminal railway'].map(l => l.split(' '));
const MORE = 'cafe restaurant bar beer ice_cream bakery fast_food lodging golf'.split(' ');
const CLOSE = 'grocery shop clothing_store gift alcohol_shop hospital pharmacy library'.split(' ');
const CREDITS = 5000; // how long the credits stay open on a small map, in milliseconds
const KNOWN_FROM = 9; // the zoom from which known places are shown

let library;
let planet; // what the map service said about its squares
async function squares() {
  if (planet) return planet;
  const r = await fetch(PLANET);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = await r.json();
  if (!Array.isArray(d?.tiles)) throw new Error('no squares');
  return planet = d;
}
const load = () => library ??= import('../../vendor/maplibre/maplibre-gl.mjs').catch(e => { library = null; throw e; });
const isDark = () => { const { look } = document.documentElement.dataset; return look === 'dark' || (look !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); };
const letterSize = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
const colourOf = n => getComputedStyle(document.documentElement).getPropertyValue('--city-' + n).trim();

/**
 * @typedef {{ id: string, n?: number, name: string, lat: number, lon: number, colour: number, faded?: boolean }} Pin A faded pin does not decide what the map shows. With n a numbered stop, without it a dot with its name.
 * @typedef {{ south: number, west: number, north: number, east: number }} Box
 * @param {{ onTap: (id: string) => void, onPlace?: (place: object) => void, onMove?: (view: Box) => void, onView?: (view: Box, zoom: number) => void, onMode?: (mode: 'live'|'drawn') => void, patience?: number }} options
 *   onTap: a pin or one of the `places`. onPlace: a place of the street map itself, or a known one. onMove: a hand moved the map. onView: another part is on screen, whoever moved it. onMode: the streets came, or did not. patience: how long to wait for them, in milliseconds
 * @returns {{ el: HTMLElement, show(data: { points: Pin[], lines: { colour: number, dotted?: boolean, ids: string[] }[], aim?: { lat, lon, zoom }, view?: Box, places?: { id, name, lat, lon, icon }[] }, fresh?: boolean): void, know(places: object[]): void, centre(): { lat, lon }|null, look(): void, destroy(): void }}
 */
export function createMap({ onTap, onPlace, onMove, onView, onMode, patience = 8000 }) {
  const note = h('p', { class: 'map-note', role: 'status', hidden: true }), live = h('div', { class: 'map-live' }), drawn = h('div', { class: 'map-drawn' });
  const empty = h('p', { class: 'map-empty', hidden: true }, 'Places you add appear here.');
  const el = h('div', { class: 'map', 'data-mode': 'drawn' }, note, h('div', { class: 'map-frame', role: 'group', 'aria-label': 'Map' }, drawn, live, empty));
  let map = null, gl = null, ready = false, styled = false, markers = [], data = { points: [], lines: [] }, fitted = '', seen = '', dark = null, timer, failedAt = -Infinity, starting = false, over = false, known = [], notables = [], street = [], drawnKnown = '';

  const pin = p => h('button', { type: 'button', class: 'pin' + (p.n ? '' : ' dot') + (p.faded ? ' faded' : ''), 'aria-label': p.n ? `${p.n}, ${p.name}` : p.name, style: { '--pin': `var(--city-${p.colour})` }, onClick: () => onTap(p.id) },
    h('span', { class: 'pin-mark' }, p.n ? String(p.n) : ''), !p.n && !p.faded && h('span', { class: 'pin-name' }, p.name));

  // ---- Drawn ----

  function draw() {
    const { clientWidth: w, clientHeight: t } = drawn, points = located(data.points), steps = sideSteps(points);
    if (!w || !t) return;
    const at = new Map(project(points, w, t, 40, points.filter(p => !p.faded)).map((q, i) => [points[i].id, { ...q, x: q.x + steps[i] * 18 }]));
    const lines = data.lines.map(l => svg('polyline', { points: l.ids.map(id => at.get(id)).filter(Boolean).map(q => q.x + ',' + q.y).join(' '), fill: 'none', stroke: colourOf(l.colour), 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...(l.dotted ? { 'stroke-dasharray': '1 7' } : {}) }));
    const pins = points.map(p => {
      const q = at.get(p.id), b = pin(p);
      b.style.left = q.x + 'px';
      b.style.top = q.y + 'px';
      return b;
    });
    drawn.replaceChildren(svg('svg', { width: w, height: t, 'aria-hidden': 'true' }, lines), ...pins, ...names(points, at, w, t).map(n => label(n, n.x, n.y)));
  }

  const label = ({ name, side }, x, y) => h('span', { class: 'pin-label ' + side, style: { left: x + 'px', top: y + 'px' }, 'aria-hidden': 'true' }, name);

  /** Where the names of numbered stops fit. One that would cover another name or stop is left out; the number is still there. */
  function names(points, at, w, t) {
    const long = p => Math.min(p.name.length * 7.5 + 8, w * 0.45), mark = p => { const q = at.get(p.id); return { id: p.id, x: q.x - 13, y: q.y - 13, long: 26, high: 26 }; };
    const taken = [...points.map(mark), ...points.filter(p => !p.n && !p.faded).map(p => { const q = at.get(p.id); return { x: q.x - long(p) / 2, y: q.y + 9, long: long(p), high: 20 }; })], out = [];
    for (const p of points.filter(p => p.n)) {
      const q = at.get(p.id), size = long(p);
      const boxes = { left: { x: q.x - 18 - size, y: q.y - 10 }, right: { x: q.x + 18, y: q.y - 10 }, below: { x: q.x - size / 2, y: q.y + 15 }, above: { x: q.x - size / 2, y: q.y - 35 } };
      const free = b => b.x >= 2 && b.y >= 2 && b.x + size <= w - 2 && b.y + 20 <= t - 2 && !taken.some(o => o.id !== p.id && b.x < o.x + o.long && o.x < b.x + size && b.y < o.y + o.high && o.y < b.y + 20);
      const side = [...(q.x > w / 2 ? ['left', 'right'] : ['right', 'left']), 'below', 'above'].find(s => free(boxes[s]));
      if (!side) continue;
      taken.push({ ...boxes[side], long: size, high: 20 });
      out.push({ id: p.id, name: p.name, side, x: { left: q.x - 18, right: q.x + 18 }[side] ?? q.x, y: { below: q.y + 25, above: q.y - 25 }[side] ?? q.y });
    }
    return out;
  }

  function useDrawn(why) {
    clearTimeout(timer);
    el.dataset.mode = 'drawn';
    el.classList.toggle('settled', true);
    note.textContent = why ? why + REST : '';
    note.hidden = !why;
    draw();
    onMode?.('drawn');
  }

  // ---- Live ----

  function fail(e) {
    if (over || (ready && styled)) return;
    failedAt = Date.now();
    starting = false;
    stop();
    useDrawn(navigator.onLine === false ? OFFLINE : DOWN);
    if (e) console.warn('Map', e.message ?? e);
  }

  function stop() {
    markers.forEach(m => m.remove());
    markers = [];
    try { map?.remove(); } catch { /* it never finished starting */ }
    map = null;
    ready = false;
    styled = false;
    fitted = seen = drawnKnown = '';
    street = [];
    live.replaceChildren();
  }

  async function start() {
    if (map || starting || over || !(located(data.points).length || data.aim || data.view)) return;
    if (navigator.onLine === false) { useDrawn(OFFLINE); return; }
    if (Date.now() - failedAt < AGAIN) return;
    starting = true;
    draw(); // the stops are there at once; the streets come underneath when they arrive
    timer = setTimeout(() => fail(new Error('too slow')), patience);
    try {
      const [lib] = await Promise.all([load(), squares()]);
      gl = lib;
      if (over || !starting) return;
      dark = isDark();
      const c = located(data.points)[0] ?? data.aim ?? { lat: (data.view.south + data.view.north) / 2, lon: (data.view.west + data.view.east) / 2 };
      map = new gl.Map({ container: live, style: mapStyle(dark, planet, letterSize()), center: [c.lon, c.lat], zoom: c.zoom ?? 11, maxZoom: 18, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: live.clientWidth < 500 }, fadeDuration: 0 });
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.on('error', e => fail(e.error)); // a missing picture later on is no reason to leave the map
      map.on('moveend', e => {
        nameStops();
        if (!ready) return;
        const view = onScreen();
        onView?.(view, map.getZoom());
        if (!e.originalEvent) return; // the app moved it
        seen = words(view);
        onMove?.(view);
      });
      map.on('idle', () => { if (ready && styled) knownPlaces(); }); // the squares are there, and with them the places of the street map
      map.on('click', tapped);
      map.on('style.load', () => {
        clearTimeout(timer);
        starting = false;
        ready = true;
        styled = true;
        el.dataset.mode = 'live';
        el.classList.add('settled');
        note.hidden = true;
        drawn.replaceChildren();
        drawnKnown = '';
        paint();
        onView?.(onScreen(), map.getZoom());
        setTimeout(() => live.querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show'), CREDITS);
        onMode?.('live');
      });
    } catch (e) { fail(e); }
  }

  function onScreen() {
    const b = map.getBounds(), round = 360 * Math.round(map.getCenter().lng / 360);
    return { south: b.getSouth(), west: b.getWest() - round, north: b.getNorth(), east: b.getEast() - round };
  }

  const feature = (l, at) => ({ type: 'Feature', properties: { colour: colourOf(l.colour), dotted: !!l.dotted }, geometry: { type: 'LineString', coordinates: l.ids.map(id => at.get(id)).filter(Boolean) } });

  // ---- Small places: those of the street map, those that are known there, and those that were found ----

  function smallPlaces() {
    const size = letterSize(), land = dark ? '#171B1D' : '#FFFFFF';
    const text = { 'text-font': ['Noto Sans Regular'], 'text-size': Math.min(18, 11.5 * size), 'text-anchor': 'top', 'text-offset': [0, 0.9], 'text-max-width': 8, 'text-optional': true };
    const paint = { 'text-color': nameColour(dark, 'icon'), 'text-halo-color': land, 'text-halo-width': 1.3, 'icon-opacity': dark ? 0.85 : 1 };
    const under = map.getLayer('ways') ? 'ways' : undefined;
    // of the layers the last one gets its room first: what was found, then the sights of the street map, then the known places
    const street = (id, filter) => map.addLayer({
      id, type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', minzoom: 13, filter: ['all', ['has', 'name'], filter],
      layout: { 'icon-image': ['coalesce', ['image', ['get', 'class']], ['image', 'dot_10']], 'icon-size': 0.85, 'symbol-sort-key': ['+', ['match', ['get', 'class'], ...FIRST.flatMap((l, i) => [l, i * 1000]), 3000], ['get', 'rank']], 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']], ...text }, paint: { ...paint, 'text-color': nameColour(dark, 'class') }
    }, under), oneOf = l => ['in', ['get', 'class'], ['literal', l]];
    if (map.getSource('openmaptiles') && !map.getLayer('street-places')) {
      street('street-more', ['any', oneOf(MORE), ['all', ['>=', ['zoom'], 16], oneOf(CLOSE)]]);
      if (onPlace) {
        map.addSource('known', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: CREDIT });
        map.addLayer({ id: 'known', type: 'symbol', source: 'known', minzoom: KNOWN_FROM, filter: ['>=', ['zoom'], ['get', 'from']], layout: { 'icon-image': ['coalesce', ['image', ['get', 'icon']], ['image', 'dot_10']], 'icon-size': 0.85, 'symbol-sort-key': ['get', 'order'], 'text-field': ['get', 'name'], ...text }, paint }, under);
      }
      street('street-places', oneOf(FIRST.flat()));
    }
    knownPlaces();
    if (!data.places) { // no list of found places here, and no credits for them
      for (const l of ['found', 'found-dots']) if (map.getLayer(l)) map.removeLayer(l);
      if (map.getSource('found')) map.removeSource('found');
      return;
    }
    const places = { type: 'FeatureCollection', features: data.places.map((p, i) => ({ type: 'Feature', properties: { id: p.id, name: p.name, icon: p.icon ?? 'attraction', order: i }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) };
    if (map.getSource('found')) { map.getSource('found').setData(places); return; }
    map.addSource('found', { type: 'geojson', data: places, attribution: CREDIT });
    map.addLayer({ id: 'found-dots', type: 'circle', source: 'found', paint: { 'circle-radius': 4 * size, 'circle-color': colourOf(0), 'circle-stroke-width': 1.5, 'circle-stroke-color': land } }, under);
    map.addLayer({ id: 'found', type: 'symbol', source: 'found', layout: { 'icon-image': ['coalesce', ['image', ['get', 'icon']], ['image', 'dot_10']], 'symbol-sort-key': ['get', 'order'], 'text-field': ['get', 'name'], ...text }, paint }, under);
  }

  /** Draws the known places that are not on the map already as a stop, a found place, or a place of the street map. */
  function knownPlaces() {
    const source = map.getSource('known');
    if (!source) return;
    if (map.getZoom() >= 13) street = map.querySourceFeatures('openmaptiles', { sourceLayer: 'poi', filter: ['all', ['has', 'name'], ['in', ['get', 'class'], ['literal', [...FIRST.flat(), ...MORE]]]] }).filter(f => f.geometry.type === 'Point')
      .map(({ properties: t, geometry: { coordinates: [lon, lat] } }) => ({ name: t['name:en'] ?? t.name_en ?? t.name, local: t.name, lat, lon }));
    const list = without(notables, [...located(data.points), ...(data.places ?? []), ...street]), what = [notables.length, notables[0]?.name, list.length, list[0]?.name, data.places?.length, data.places?.[0]?.name].join('|');
    if (what === drawnKnown) return;
    drawnKnown = what;
    const at = new Map(notables.map((p, i) => [p, i]));
    source.setData({ type: 'FeatureCollection', features: list.map(p => ({ type: 'Feature', properties: { n: at.get(p), name: p.name, icon: p.icon, from: p.from, order: at.get(p) }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) });
  }

  /** A tap next to a small place counts too. Of several, the nearest. */
  function tapped(e) {
    if (e.originalEvent.target.closest('.pin') || !ready || !styled) return;
    const { x, y } = e.point, layers = ['found', 'found-dots', ...(onPlace ? ['street-places', 'known', 'street-more'] : [])].filter(l => map.getLayer(l));
    const hits = map.queryRenderedFeatures([[x - FINGER, y - FINGER], [x + FINGER, y + FINGER]], { layers }).filter(f => f.geometry.type === 'Point');
    const far = f => { const q = map.project(f.geometry.coordinates); return Math.hypot(q.x - x, q.y - y) + (f.source === 'found' ? 0 : FINGER / 2); }, [hit] = hits.sort((a, b) => far(a) - far(b));
    if (!hit) return;
    if (hit.source === 'found') onTap(hit.properties.id); else onPlace(hit.source === 'known' ? fromFile(notables[hit.properties.n]) : fromMap(hit.properties, hit.geometry.coordinates));
  }

  const words = view => Object.values(view).map(n => n.toFixed(4)).join();

  function paint() {
    const points = located(data.points), at = new Map(points.map(p => [p.id, [p.lon, p.lat]])), steps = sideSteps(points);
    const lines = { type: 'FeatureCollection', features: data.lines.map(l => feature(l, at)).filter(f => f.geometry.coordinates.length > 1) };
    if (!styled) { /* other colours are on their way, and then this is painted again */ } else if (map.getSource('ways')) map.getSource('ways').setData(lines);
    else {
      map.addSource('ways', { type: 'geojson', data: lines });
      const look = { 'line-color': ['get', 'colour'], 'line-width': 3 }, layout = { 'line-cap': 'round', 'line-join': 'round' };
      map.addLayer({ id: 'ways', type: 'line', source: 'ways', filter: ['!', ['get', 'dotted']], layout, paint: look });
      map.addLayer({ id: 'ways-dotted', type: 'line', source: 'ways', filter: ['get', 'dotted'], layout, paint: { ...look, 'line-dasharray': [0.1, 2.4] } });
    }
    if (styled) smallPlaces();
    markers.forEach(m => m.remove());
    markers = points.map((p, i) => new gl.Marker({ element: pin(p), offset: [steps[i] * 18, 0] }).setLngLat([p.lon, p.lat]).addTo(map));
    fit(points);
    nameStops();
  }

  /** On a large map with streets the stops have names too. They are placed again after the map moved. */
  function nameStops() {
    const { clientWidth: w, clientHeight: t } = live;
    live.querySelectorAll('.pin-label').forEach(e => e.remove());
    if (!ready || w < NAMES_FROM) return;
    const points = located(data.points), steps = sideSteps(points), at = new Map(points.map((p, i) => { const q = map.project([p.lon, p.lat]); return [p.id, { x: q.x + steps[i] * 18, y: q.y }]; }));
    for (const n of names(points, at, w, t)) { const q = at.get(n.id); markers[points.findIndex(p => p.id === n.id)].getElement().append(label(n, n.x - q.x + 22, n.y - q.y + 22)); }
  }

  function fit(all) {
    const points = all.some(p => !p.faded) ? all.filter(p => !p.faded) : [];
    const key = points.map(p => p.lat.toFixed(4) + ',' + p.lon.toFixed(4)).sort().join(' ');
    if (!live.clientWidth) return;
    if (data.view) {
      const { south, west, north, east } = data.view;
      if (seen === words(data.view)) return;
      seen = words(data.view);
      map.resize();
      map.fitBounds([[west, south], [east, north]], { padding: 0, animate: false });
      return;
    }
    if (!points.length && data.aim && fitted !== 'aim') { fitted = 'aim'; map.resize(); map.jumpTo({ center: [data.aim.lon, data.aim.lat], zoom: data.aim.zoom }); }
    if (!points.length || key === fitted) return;
    fitted = key;
    const x = points.map(p => p.lon), y = points.map(p => p.lat), edge = Math.min(56, live.clientHeight / 4);
    map.resize();
    map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: edge, maxZoom: 14, animate: false });
  }

  // ---- Together ----

  const online = () => { failedAt = -Infinity; start(); }, offline = () => { starting = false; stop(); useDrawn(OFFLINE); };
  addEventListener('online', online);
  addEventListener('offline', offline);
  let width = 0;
  const size = new ResizeObserver(() => {
    if (!ready) { draw(); return; }
    map.resize();
    if (width !== drawn.clientWidth) { width = drawn.clientWidth; fitted = seen = ''; } // turned, or another window size
    fit(located(data.points));
    nameStops();
  });
  size.observe(drawn);

  return {
    el,
    show(next, fresh) {
      data = next;
      if (fresh) fitted = seen = '';
      empty.hidden = !!(located(data.points).length || data.aim || data.view);
      if (ready) paint(); else { draw(); start(); }
    },
    /** The known places in this part of the map, as overture() gives them. */
    know(places) {
      if (places === known) return;
      known = places;
      notables = notable(places).map(p => ({ ...p, icon: pictureOf(p.path.split('>').slice(-2).join(' ').replaceAll('_', ' ')) }));
      drawnKnown = '';
      if (ready && styled) knownPlaces();
    },
    /** The middle of the map, when the streets are shown. */
    centre() { if (!ready) return null; const { lat, lng } = map.getCenter().wrap(); return { lat, lon: lng }; },
    /** The appearance changed. */
    look() {
      if (!map || !ready) { draw(); return; }
      if (dark === isDark()) return;
      dark = isDark();
      styled = false;
      clearTimeout(timer);
      timer = setTimeout(() => fail(new Error('too slow')), patience);
      map.setStyle(mapStyle(dark, planet, letterSize()), { diff: false });
    },
    destroy() { over = true; size.disconnect(); removeEventListener('online', online); removeEventListener('offline', offline); clearTimeout(timer); stop(); el.remove(); }
  };
}
