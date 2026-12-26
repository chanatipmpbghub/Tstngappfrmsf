// All known places in the part of the map on screen, for every map with streets. Explore finds them while it looks for one kind; the other screens ask here.
import { app } from '../app.js';
import { boxAround, middle } from '../services/archive.js';
import { overture } from '../services/overture.js';
import { asking } from '../services/online.js';

const STILL = 600;    // how long the map must stand still, in milliseconds
const FROM = 11;      // the zoom from which places are shown
const WIDEST = 15;    // km from the middle
const MOST = 6e6;     // bytes for one look; only a large city has that much
let places = [], key = '', timer, stop = null;

/** What the map shows now. */
export const known = () => places;
/** Explore has read this part of the map. */
export function keep(list) { places = list; key = ''; }

/** The map shows another part: reads the places there and tells them, unless that was done. */
export function lookAround(view, zoom, tell) {
  clearTimeout(timer);
  if (zoom < FROM || !app.online) return;
  timer = setTimeout(async () => {
    const at = middle(view), widest = boxAround(at, WIDEST), n = x => +x.toFixed(3), box = { south: n(Math.max(view.south, widest.south)), west: n(Math.max(view.west, widest.west)), north: n(Math.min(view.north, widest.north)), east: n(Math.min(view.east, widest.east)) };
    if (key === JSON.stringify(box)) return;
    key = JSON.stringify(box);
    stop?.abort();
    const mine = stop = new AbortController();
    try {
      const r = await overture(box, { ...asking(mine.signal), most: MOST });
      if (stop === mine) { places = r.places; tell(places); }
    } catch { if (stop === mine) key = ''; } // the map is still useful without them
  }, STILL);
}
