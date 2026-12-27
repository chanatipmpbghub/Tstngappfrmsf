// Takes Friendly Planner off this device, and nothing else. The owner's other app lives on the same web address, so everything here goes by our own names and our own folder.
const DATA = 'friendly-planner', COPY = 'friendly-planner-', HERE = new URL('./', location.href).href;
const $ = id => document.getElementById(id), done = q => new Promise((r, no) => { q.onsuccess = () => r(q.result); q.onerror = () => no(q.error); });

/** The offline copy of the app. The trips are not in it. */
async function removeCopy() {
  for (const r of await navigator.serviceWorker?.getRegistrations() ?? []) if (r.scope === HERE) await r.unregister();
  for (const n of await globalThis.caches?.keys() ?? []) if (n.startsWith(COPY)) await caches.delete(n);
}

/** The saved trips, or null when nothing was ever saved here. */
async function saved() {
  if (!(await indexedDB.databases()).some(d => d.name === DATA)) return null;
  const db = await done(indexedDB.open(DATA));
  try { return db.objectStoreNames.contains('trips') ? await done(db.transaction('trips').objectStore('trips').getAll()) : []; } finally { db.close(); }
}

async function removeTrips() {
  const q = indexedDB.deleteDatabase(DATA);
  q.onblocked = () => { $('say').textContent = 'Friendly Planner is still open in another window. Close that window and this finishes by itself.'; };
  await done(q);
}

const date = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const line = (name, x) => '- ' + [name, x.booking?.number && 'booking ' + x.booking.number, x.notes].filter(Boolean).join(', ');

/** One trip as plain text, to keep somewhere else. */
function words(t) {
  const out = [t.name], items = id => t.items.filter(i => i.dayId === id).map(i => line(i.place.name, i));
  if (t.notes) out.push(t.notes);
  t.days.forEach((d, i) => out.push('', [t.start ? date(plus(t.start, i)) : 'Day ' + (i + 1), t.cities.find(c => c.id === d.cityId)?.place.name].filter(Boolean).join(', '), ...d.notes ? [d.notes] : [], ...items(d.id)));
  const more = (title, l) => { if (l.length) out.push('', title, ...l); };
  more('Ideas', items(null));
  more('Hotels', t.stays.map(s => line([s.place.name, s.checkIn && date(s.checkIn) + ' to ' + date(s.checkOut)].filter(Boolean).join(', '), s)));
  more('Tickets', t.journeys.filter(j => j.ticket).map(({ ticket: k }) => line([k.provider, k.number, k.fromStop && k.toStop && k.fromStop + ' to ' + k.toStop, k.dep?.date && date(k.dep.date)].filter(Boolean).join(', '), k)));
  return out.join('\n');
}

function gone() {
  $('trips').hidden = true;
  $('say').textContent = 'Nothing of Friendly Planner is left on this device. Your other apps are as they were.';
  $('icon').hidden = false;
}

async function start() {
  await removeCopy();
  const trips = await saved();
  if (!trips?.length) { if (trips) await removeTrips(); return gone(); }
  const what = trips.length === 1 ? 'my trip' : `my ${trips.length} trips`;
  $('say').textContent = 'The app is off this device. What you planned is still here. Copy it if you want to keep it, then delete it.';
  $('text').textContent = trips.map(words).join('\n\n\n');
  $('remove').textContent = `Delete ${what} from this device`;
  $('trips').hidden = false;
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('text').textContent); $('copy').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('text')); $('copy').textContent = 'Now tap Copy in the menu'; }
  };
  $('remove').onclick = async () => {
    if (!confirm(`Delete ${what.replace('my', 'your')}? This can't be undone.`)) return;
    try { await removeTrips(); gone(); } catch { $('say').textContent = 'It could not be deleted right now. Open this page again and try once more.'; }
  };
}
start().catch(() => { $('say').textContent = 'This device did not say what is left. Open this page again in a moment.'; });
