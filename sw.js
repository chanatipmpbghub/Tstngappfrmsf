// The offline copy of Friendly Planner takes itself off the device. An installed app asks for this file when it opens, finds it changed, and this runs.
const COPY = 'friendly-planner-'; // the owner's other app has a copy too, under its own name

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => e.waitUntil((async () => {
  const windows = await self.clients.matchAll({ type: 'window' }); // only windows this folder answers for
  for (const n of await caches.keys()) if (n.startsWith(COPY)) await caches.delete(n);
  await registration.unregister();
  for (const w of windows) if (w.url.startsWith(registration.scope)) w.navigate(registration.scope + '?closed').catch(() => {});
})()));
