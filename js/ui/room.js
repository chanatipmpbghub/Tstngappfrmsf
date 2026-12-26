// Warns before the room on this device runs out. Everything from the same web address shares that room.
import { app } from '../app.js';

const FULL = 0.8;
const size = n => n >= 1e9 ? (n / 1e9).toFixed(1).replace('.0', '') + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';

/** Words about the room, or null while there is enough. */
export async function roomWords() {
  const room = await app.store.usage();
  if (!room || room.used / room.quota < FULL) return null;
  const { trips, versions, answers } = await app.store.sizes(), rest = Math.max(0, room.used - trips - versions - answers);
  const [name, most] = [['your trips', trips], ['earlier versions of your trips', versions], ['saved search answers', answers], ['other apps from the same web address', rest]].sort((a, b) => b[1] - a[1])[0];
  return `The room for apps on this device is nearly full: ${size(room.used)} of ${size(room.quota)}. Most of it is taken by ${name} (${size(most)}).`;
}
