// How the street map looks: the colours people know from other maps, light and dark. The data is OpenStreetMap, in the layers of OpenMapTiles.

const LIGHT = {
  land: '#F6F3EA', homes: '#F0ECE1', business: '#F5ECDB', wood: '#CDE6BB', grass: '#DCEDC9', farm: '#EFF1DD', sand: '#F6EAC2', rock: '#E7E3D8', ice: '#F3F9FB', wet: '#D2E8DA', park: '#C3E5AE', parkEdge: '#9CCB85', water: '#93D2EF',
  care: '#F9E4E3', school: '#F1EAD3', pitch: '#C9E3B4', building: '#E7E1D4', buildingEdge: '#D9D2C3', runway: '#DEDCE6',
  road: '#FFFFFF', roadEdge: '#D8D1C2', main: '#FFE89F', mainEdge: '#E3C169', trunk: '#FFD978', trunkEdge: '#DDAE48', motorway: '#FFC252', motorwayEdge: '#D6942B', path: '#BDB4A2', rail: '#B5B2AB', ferry: '#5FA9CB', border: '#9C8FAA',
  text: '#2A2F2C', quiet: '#5D5A51', roadText: '#5D5A51', waterText: '#22698D', parkText: '#2C6A33', halo: '#FFFFFF'
};
const DARK = {
  land: '#1F2427', homes: '#242A2D', business: '#2A2B2B', wood: '#1D3529', grass: '#22392B', farm: '#252B24', sand: '#38331F', rock: '#2C3032', ice: '#33403F', wet: '#1E3632', park: '#1F402C', parkEdge: '#33613F', water: '#153C54',
  care: '#3A2A2C', school: '#2F2D24', pitch: '#26452F', building: '#2E3539', buildingEdge: '#3B4449', runway: '#343842',
  road: '#434D52', roadEdge: '#171B1D', main: '#645B3A', mainEdge: '#1B1B16', trunk: '#7A693A', trunkEdge: '#1D1B14', motorway: '#977A37', motorwayEdge: '#211C11', path: '#5B6569', rail: '#59605F', ferry: '#3F7C9B', border: '#8A8198',
  text: '#ECF0ED', quiet: '#AEB7B2', roadText: '#C3CAC5', waterText: '#7FBBDA', parkText: '#8FCB97', halo: '#171B1D'
};
/** The colour of a small place's name, by its picture. The rest are sights. */
const KINDS = [
  ['food', 'cafe restaurant fast_food bar beer ice_cream bakery sushi', '#9A4A06', '#F2B27A'], ['stay', 'lodging campsite', '#8A3B63', '#EBA5C6'], ['green', 'park garden mountain zoo golf picnic_site', '#2C6A33', '#8FCB97'],
  ['shop', 'shop grocery clothing_store gift alcohol_shop', '#1F5F96', '#8FC3F0'], ['travel', 'railway harbor ferry_terminal airport swimming', '#1B6272', '#86CBDD'], ['temple', 'place_of_worship religious_christian religious_muslim', '#6A5010', '#DDC27A']
];
export const nameColour = (dark, property) => ['match', ['get', property], ...KINDS.flatMap(([, icons, light, night]) => [icons.split(' '), dark ? night : light]), dark ? '#BDB8F2' : '#46419A'];

const NAME = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']];
/** The English name, and under it the one on the signs. */
const BOTH = ['case', ['all', ['has', 'name:nonlatin'], ['!=', ['get', 'name:nonlatin'], NAME]], ['format', NAME, {}, '\n', {}, ['get', 'name:nonlatin'], { 'font-scale': 0.82 }], ['format', NAME, {}]];
const is = (key, ...values) => values.length > 1 ? ['in', ['get', key], ['literal', values]] : ['==', ['get', key], values[0]];
const grow = (...stops) => ['interpolate', ['exponential', 1.4], ['zoom'], ...stops];
const even = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];

/**
 * @param {boolean} dark
 * @param {{ tiles: string[], maxzoom?: number, attribution?: string }} planet What the map service says about its squares
 * @param {number} size How large letters are on this device, 1 is normal
 * @returns A style for MapLibre
 */
export function mapStyle(dark, planet, size = 1) {
  const c = dark ? DARK : LIGHT, letters = n => Math.round(n * Math.min(1.5, size) * 10) / 10;
  const fill = (id, layer, filter, colour, more) => ({ id, type: 'fill', source: 'openmaptiles', 'source-layer': layer, ...(filter && { filter }), paint: { 'fill-color': colour, 'fill-antialias': false, ...more } });
  const line = (id, layer, filter, colour, width, more = {}, rest = {}) => ({ id, type: 'line', source: 'openmaptiles', 'source-layer': layer, ...(filter && { filter }), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': colour, 'line-width': width, ...more }, ...rest });
  const words = (id, layer, filter, colour, text, layout, rest = {}, paint = {}) => ({ id, type: 'symbol', source: 'openmaptiles', 'source-layer': layer, ...(filter && { filter }), layout: { 'text-font': ['Noto Sans Regular'], 'text-field': text, ...layout }, paint: { 'text-color': colour, 'text-halo-color': c.halo, 'text-halo-width': 1.4, ...paint }, ...rest });
  // a road and its edge: [zoom, width, …]. Ramps are thinner, tunnels paler.
  const ramp = stops => grow(...stops.flatMap(([z, w]) => [z, ['case', ['==', ['get', 'ramp'], 1], w * 0.6, w]])), seen = { 'line-opacity': ['match', ['get', 'brunnel'], 'tunnel', 0.45, 1] };
  const ROADS = [
    ['minor', is('class', 'minor', 'service', 'busway'), c.road, c.roadEdge, [[12.5, 0.4], [14, 2.2], [16, 7], [18, 18]], 12.5],
    ['middle', is('class', 'tertiary', 'secondary'), c.road, c.roadEdge, [[8, 0.4], [11, 1.4], [14, 4.5], [16, 10], [18, 24]], 8],
    ['main', is('class', 'primary'), c.main, c.mainEdge, [[7, 0.5], [11, 2], [14, 5.5], [16, 12], [18, 26]], 7],
    ['trunk', is('class', 'trunk'), c.trunk, c.trunkEdge, [[5, 0.6], [9, 1.6], [11, 2.6], [14, 6.5], [16, 13], [18, 28]], 5],
    ['motorway', is('class', 'motorway'), c.motorway, c.motorwayEdge, [[5, 0.8], [9, 2], [11, 3.2], [14, 7], [16, 14], [18, 30]], 5]
  ];
  const service = ['case', is('class', 'service'), 0.55, 1];
  const width = (id, stops, more) => id === 'minor' ? grow(...stops.flatMap(([z, w]) => [z, ['+', ['*', w, service], more(z)]])) : ramp(stops.map(([z, w]) => [z, w + more(z)]));
  const edge = z => z < 9 ? 0.6 : z < 13 ? 1 : 1.8;
  const place = (id, filter, sizes, colour, rest, layout) => words(id, 'place', filter, colour, BOTH, { 'text-size': even(...sizes.map((n, i) => i % 2 ? letters(n) : n)), 'text-max-width': 8, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99], ...layout }, rest);

  return {
    version: 8,
    name: dark ? 'Friendly Planner, dark' : 'Friendly Planner, light',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
    sources: { openmaptiles: { type: 'vector', tiles: planet.tiles, maxzoom: planet.maxzoom ?? 14, attribution: planet.attribution ?? '' } },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      fill('homes', 'landuse', is('class', 'residential', 'suburb', 'neighbourhood', 'quarter'), c.homes),
      fill('cover', 'landcover', null, ['match', ['get', 'class'], 'wood', c.wood, 'grass', c.grass, 'farmland', c.farm, 'sand', c.sand, 'rock', c.rock, 'ice', c.ice, 'wetland', c.wet, c.land], { 'fill-opacity': even(5, 0.6, 9, 0.9) }),
      fill('use', 'landuse', is('class', 'commercial', 'retail', 'industrial', 'hospital', 'school', 'university', 'college', 'kindergarten', 'pitch', 'playground', 'stadium', 'track', 'cemetery', 'zoo', 'theme_park'),
        ['match', ['get', 'class'], 'hospital', c.care, ['school', 'university', 'college', 'kindergarten'], c.school, ['pitch', 'playground', 'track', 'cemetery', 'stadium', 'zoo', 'theme_park'], c.pitch, c.business]),
      fill('park', 'park', ['==', ['geometry-type'], 'Polygon'], c.park, { 'fill-opacity': even(5, 0.75, 12, 0.55) }),
      line('park-edge', 'park', ['==', ['geometry-type'], 'Polygon'], c.parkEdge, even(8, 0.8, 14, 1.6), {}, { minzoom: 8 }),
      line('streams', 'waterway', ['!=', ['get', 'brunnel'], 'tunnel'], c.water, ['interpolate', ['exponential', 1.3], ['zoom'], 8, ['case', is('class', 'river'), 0.8, 0], 13, ['case', is('class', 'river'), 2, 0.8], 18, ['case', is('class', 'river'), 9, 4]]),
      fill('water', 'water', ['!=', ['get', 'brunnel'], 'tunnel'], c.water, { 'fill-antialias': true }),
      line('runways', 'aeroway', ['==', ['geometry-type'], 'LineString'], c.runway, grow(10, 0.6, 14, ['case', is('class', 'runway'), 14, 3], 18, ['case', is('class', 'runway'), 90, 22]), {}, { minzoom: 10 }),
      { ...fill('buildings', 'building', null, c.building, { 'fill-antialias': true, 'fill-outline-color': c.buildingEdge, 'fill-opacity': even(13.5, 0, 14.5, 1) }), minzoom: 13 },
      line('ferries', 'transportation', is('class', 'ferry'), c.ferry, 1.2, { 'line-dasharray': [4, 3] }),
      line('paths', 'transportation', ['all', is('class', 'path', 'track'), ['==', ['geometry-type'], 'LineString']], c.path, grow(13, 0.6, 18, 3), { 'line-dasharray': [2, 1.6] }, { minzoom: 13 }),
      ...ROADS.map(([id, filter, , colour, stops, minzoom]) => line(id + '-edge', 'transportation', ['all', filter, ['==', ['geometry-type'], 'LineString']], colour, width(id, stops, edge), seen, { minzoom })),
      ...ROADS.map(([id, filter, colour, , stops, minzoom]) => line(id + '-road', 'transportation', ['all', filter, ['==', ['geometry-type'], 'LineString']], colour, width(id, stops, () => 0), seen, { minzoom })),
      line('rails', 'transportation', is('class', 'rail', 'transit', 'aerialway'), c.rail, grow(10, 0.6, 14, 1.4, 18, 3), seen, { minzoom: 10 }),
      { ...line('sleepers', 'transportation', is('class', 'rail'), c.rail, grow(13, 3, 18, 9), { ...seen, 'line-dasharray': [0.15, 2.5] }, { minzoom: 13 }), layout: {} },
      line('regions', 'boundary', ['all', ['in', ['get', 'admin_level'], ['literal', [3, 4]]], ['!=', ['get', 'maritime'], 1]], c.border, even(4, 0.5, 12, 1.4), { 'line-dasharray': [3, 2.5], 'line-opacity': 0.55 }, { minzoom: 4 }),
      line('countries', 'boundary', ['all', is('admin_level', 2), ['!=', ['get', 'maritime'], 1]], c.border, even(2, 0.8, 10, 2.4), { 'line-opacity': 0.9 }),

      words('stream-names', 'waterway', null, c.waterText, NAME, { 'symbol-placement': 'line', 'text-size': letters(11.5), 'symbol-spacing': 400 }, { minzoom: 12 }),
      words('water-names', 'water_name', null, c.waterText, NAME, { 'text-font': ['Noto Sans Italic'], 'text-size': even(2, letters(12), 14, letters(14)), 'text-max-width': 7 }),
      words('road-names', 'transportation_name', ['!', is('class', 'path', 'track', 'ferry', 'rail')], c.roadText, NAME, { 'symbol-placement': 'line', 'text-size': even(12, letters(10.5), 17, letters(14)), 'symbol-spacing': 350 }, { minzoom: 12.5 }),
      { ...words('road-numbers', 'transportation_name', ['all', ['has', 'ref'], ['<=', ['get', 'ref_length'], 6], is('class', 'motorway', 'trunk', 'primary', 'secondary')], '#33322D', ['get', 'ref'], { 'symbol-placement': 'line', 'symbol-spacing': 450, 'icon-image': ['concat', 'road_', ['get', 'ref_length']], 'icon-rotation-alignment': 'viewport', 'text-rotation-alignment': 'viewport', 'text-size': 10 }, { minzoom: 8 }, { 'text-halo-width': 0 }) },
      words('numbers', 'housenumber', null, c.quiet, ['get', 'housenumber'], { 'text-size': letters(10) }, { minzoom: 17 }),
      words('peaks', 'mountain_peak', ['has', 'name'], c.parkText, ['format', NAME, {}, ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], ''], { 'font-scale': 0.85 }], { 'icon-image': 'mountain', 'icon-size': 0.8, 'text-size': letters(11), 'text-anchor': 'top', 'text-offset': [0, 0.8], 'text-max-width': 8, 'symbol-sort-key': ['get', 'rank'] }, { minzoom: 10 }),
      words('park-names', 'park', ['all', ['has', 'name'], ['==', ['geometry-type'], 'Point']], c.parkText, NAME, { 'text-font': ['Noto Sans Bold'], 'text-size': even(6, letters(10.5), 14, letters(13)), 'text-max-width': 8, 'symbol-sort-key': ['get', 'rank'] }, { minzoom: 6 }),
      words('airports', 'aerodrome_label', ['has', 'iata'], c.quiet, NAME, { 'icon-image': 'airport', 'text-size': letters(11.5), 'text-anchor': 'top', 'text-offset': [0, 0.8], 'text-max-width': 9 }, { minzoom: 9 }),
      place('hamlets', is('class', 'hamlet', 'isolated_dwelling', 'suburb', 'quarter', 'neighbourhood', 'island', 'islet'), [10, 10.5, 15, 13.5], c.quiet, { minzoom: 11, maxzoom: 17 }),
      place('villages', is('class', 'village'), [9, 10.5, 14, 14], c.text, { minzoom: 9.5, maxzoom: 17 }),
      place('towns', is('class', 'town'), [6, 11, 13, 16.5], c.text, { minzoom: 6.5, maxzoom: 16 }),
      place('regions-names', is('class', 'state', 'province'), [4, 10, 8, 13], c.quiet, { minzoom: 4.5, maxzoom: 9 }),
      place('cities', is('class', 'city'), [3, 11, 7, 15, 13, 21], c.text, { minzoom: 3, maxzoom: 15 }, { 'text-font': ['Noto Sans Bold'] }),
      place('country-names', is('class', 'country'), [1, 10, 6, 17], c.text, { maxzoom: 8 }, { 'text-font': ['Noto Sans Bold'] })
    ]
  };
}
