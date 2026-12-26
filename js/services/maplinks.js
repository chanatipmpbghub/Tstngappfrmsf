// Addresses that open a place or a journey in Google Maps or Apple Maps.
const GOOGLE = { train: 'transit', bus: 'transit', car: 'driving', moto: 'driving', bike: 'bicycling', walk: 'walking' };
const APPLE = { train: 'r', bus: 'r', car: 'd', walk: 'w' };

const position = p => p.lat === null ? null : `${p.lat},${p.lon}`;
/** Where a journey begins or ends. Home is left out, so the map app starts where you are. */
const end = p => p.home ? null : position(p) ?? p.name;
const link = (base, params) => base + Object.entries(params).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');

export const googleRoute = (a, b, mode) => link('https://www.google.com/maps/dir/?', { api: '1', origin: end(a), destination: end(b), travelmode: GOOGLE[mode] });
export const appleRoute = (a, b, mode) => link('https://maps.apple.com/?', { saddr: end(a), daddr: end(b), dirflg: APPLE[mode] });
/** With an address Google finds the place itself, with its opening hours. Without one, only the exact spot is sure. */
export const googlePlace = p => link('https://www.google.com/maps/search/?', { api: '1', query: p.address ? p.name + ', ' + p.address : position(p) ?? p.name });
export const applePlace = p => link('https://maps.apple.com/?', { q: p.name, ll: position(p) });
