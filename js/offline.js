// The copy of the app on this device, and new versions of it. sw.js does the work.
import { app } from './app.js';
import { toast } from './ui/toast.js';

const HOUR = 3600e3;

export async function keepOffline() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const before = sw.controller;
  let asked = false, last = Date.now();

  const offer = update => {
    if (!app.update && app.route.screen !== 'trips') toast('A new version is ready.', [['Update', update]]);
    app.update = update;
    app.emit();
  };
  const reload = async () => { if (await app.retry()) location.reload(); };
  // When another window took the new version, this one still shows the old one until you say so
  sw.addEventListener('controllerchange', () => { if (asked) reload(); else if (before) offer(reload); });

  try {
    const reg = await sw.register('sw.js', { updateViaCache: 'none' });
    const look = () => { if (reg.waiting && reg.active) offer(() => { asked = true; reg.waiting?.postMessage('update'); }); };
    look();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', look));
    if (app.online) reg.active?.postMessage('repair');
    // An app on the Home Screen can stay open for weeks, so it looks for a new version when it comes back to the front
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < HOUR) return;
      last = Date.now();
      reg.update().catch(() => {});
    });
  } catch (e) { console.info('No offline copy', e.message); }
}
