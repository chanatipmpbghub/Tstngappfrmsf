// Sending a file out of the app: the share sheet on iPhone and iPad, a download elsewhere.
import { app } from '../app.js';
import { makeBackup } from '../store/backup.js';
import { h } from './dom.js';
import { toast } from './toast.js';

/** @returns {Promise<boolean>} false when the person closed the share sheet. */
export async function sendFile(name, text) {
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } // refused for another reason: download instead
  }
  const link = h('a', { href: URL.createObjectURL(file), download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return true;
}

/** "Japan Spring 2026-12-26.json", without signs that a file name cannot have. */
const fileName = (trips, today) => `${(trips.length === 1 && trips[0].name.replace(/[^\p{L}\p{N}\p{M} -]/gu, '').replace(/ +/g, ' ').trim().slice(0, 40)) || 'Friendly Planner'} ${today}.json`;

/** Makes a backup file of these trips and remembers when, for the reminder on Overview. */
export async function backUp(trips) {
  const at = app.now();
  if (!await sendFile(fileName(trips, app.today), makeBackup(trips, at))) return false;
  await app.set('backups', { ...app.settings.backups, ...Object.fromEntries(trips.map(t => [t.id, at])) });
  toast(trips.length === 1 ? `Backup of ${trips[0].name} made.` : `Backup of ${trips.length} trips made.`);
  app.emit();
  return true;
}
