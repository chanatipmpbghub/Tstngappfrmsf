// Keeps a copy of the app on the device, so it opens without internet.
// VERSION is the same as in js/version.js. A test compares both, and FILES with the files on disk.
const VERSION = '1.2.0';
const FILES = [
  './', 'style.css', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'js/app.js',
  'js/main.js', 'js/offline.js', 'js/version.js', 'js/zones.js', 'js/model/commands.js', 'js/model/history.js',
  'js/model/record.js', 'js/schedule/dates.js', 'js/schedule/plan.js', 'js/schedule/summary.js', 'js/schedule/travel.js',
  'js/services/archive.js', 'js/services/kinds.js', 'js/services/maplinks.js', 'js/services/net.js', 'js/services/notable.js', 'js/services/online.js',
  'js/services/overture.js', 'js/services/places.js', 'js/services/routes.js', 'js/store/backup.js', 'js/store/db.js',
  'js/ui/around.js', 'js/ui/cities.js', 'js/ui/costs.js', 'js/ui/days.js', 'js/ui/dom.js', 'js/ui/drag.js', 'js/ui/explore.js', 'js/ui/first.js',
  'js/ui/forms.js', 'js/ui/found.js', 'js/ui/guard.js', 'js/ui/icons.js', 'js/ui/ideas.js', 'js/ui/map-offline.js',
  'js/ui/map-style.js', 'js/ui/map.js', 'js/ui/menu.js', 'js/ui/overview.js', 'js/ui/own.js', 'js/ui/panel.js', 'js/ui/place.js', 'js/ui/price.js',
  'js/ui/restore.js', 'js/ui/room.js', 'js/ui/search.js', 'js/ui/settings.js', 'js/ui/share.js', 'js/ui/stay.js',
  'js/ui/toast.js', 'js/ui/travel.js', 'js/ui/trips.js', 'js/ui/words.js', 'vendor/maplibre/maplibre-gl-worker.mjs',
  'vendor/maplibre/maplibre-gl.css', 'vendor/maplibre/maplibre-gl.mjs'
];
const PREFIX = 'friendly-planner-', CACHE = PREFIX + VERSION; // other apps on the same web address have caches too
const HOME = registration.scope, address = f => new URL(f, HOME).href, ours = new Set(FILES.map(address));

/** Fetches every file again, past the browser's own memory. All or nothing. */
const copy = async () => (await caches.open(CACHE)).addAll(FILES.map(f => new Request(address(f), { cache: 'reload' })));

async function repair() {
  const have = new Set((await (await caches.open(CACHE)).keys()).map(r => r.url));
  if ([...ours].some(f => !have.has(f))) await copy();
}

self.addEventListener('install', e => e.waitUntil(copy()));

// A new version waits here until the person taps Update, or until every window of the app is closed.
self.addEventListener('message', e => {
  if (e.data === 'update') self.skipWaiting();
  if (e.data === 'repair') e.waitUntil(repair().catch(() => {}));
});

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const file = e.request.url.split(/[?#]/)[0].replace(/\/index\.html$/, '/');
  if (e.request.method !== 'GET' || !ours.has(file)) return;
  e.respondWith((async () => await (await caches.open(CACHE)).match(file, { ignoreVary: true }) ?? fetch(e.request))());
});
