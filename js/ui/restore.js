// Bringing trips back: from a backup file, or from an earlier version on this device.
import { app, NOT_KEPT } from '../app.js';
import { readBackup } from '../store/backup.js';
import { addDays, range } from '../schedule/dates.js';
import { h, button } from './dom.js';
import { icon } from './icons.js';
import { choose, openPanel } from './panel.js';
import { toast } from './toast.js';
import { count, momentWords } from './words.js';

/** Reads the whole file and checks it before anything on this device changes. */
export async function restoreFile(file) {
  let trips;
  try { ({ trips } = readBackup(await file.text())); } catch (e) {
    await choose({ title: 'This file can’t be opened', text: e.reason ?? 'It could not be read.', choices: [['OK', true]] });
    return;
  }
  const back = [];
  let same = 0, refused = false;
  for (const trip of trips) {
    const mine = await app.store.trip(trip.id);
    if (mine?.changed === trip.changed) { same++; continue; }
    const how = mine ? await choose({
      title: 'You already have this trip',
      text: h('span', { class: 'two-lines' }, h('span', {}, `On this device: ${mine.name}, changed ${momentWords(mine.changed)}`), h('span', {}, `In the file: ${trip.name}, changed ${momentWords(trip.changed)}`)),
      choices: [['Replace', 'replace', null, 'The one on this device stays in Earlier versions'], ['Keep both', 'both', null, 'The one in the file becomes a second trip'], ['Skip', null]]
    }) : 'add';
    if (!how) continue;
    try { await app.restore(trip, how === 'both'); } catch (e) { console.warn('Not restored', e); refused = true; break; }
    back.push(trip.name);
  }
  if (refused) await choose({ title: 'Not restored', text: NOT_KEPT, choices: [['OK', true]] });
  if (back.length) toast(back.length === 1 ? `${back[0]} restored.` : `${back.length} trips restored.`);
  else if (!refused && same === trips.length) toast('Everything in this file is already here.');
}

const about = t => [t.start && range(t.start, addDays(t.start, Math.max(0, t.days.length - 1))), `${count(t.days.length, 'day')}, ${count(t.cities.length, 'city', 'cities')}`].filter(Boolean).join(' · ');

/** Earlier versions, by trip. */
export async function openVersions() {
  const all = await app.store.versions(), here = new Map((await app.store.trips()).map(t => [t.id, t.name])), byTrip = Map.groupBy ? Map.groupBy(all, v => v.tripId) : all.reduce((m, v) => m.set(v.tripId, [...m.get(v.tripId) ?? [], v]), new Map());
  openPanel({
    title: 'Earlier versions',
    body: all.length ? h('div', { class: 'card list' }, [...byTrip].map(([id, list]) => { const name = here.get(id) ?? list[0].trip.name, copies = count(list.length, 'copy', 'copies'); return button(id, () => openCopies(name, list), { kind: 'line', 'aria-label': `${name}, ${copies}` }, h('span', {}, h('b', {}, name), h('small', {}, here.has(id) ? copies : 'Deleted, ' + copies)), icon('next', 18)); }))
      : h('p', {}, 'No earlier versions yet. The app keeps one before big changes and one on each day you change a trip.')
  });
}

function openCopies(name, list) {
  openPanel({
    title: name,
    body: h('div', { class: 'stack' }, h('p', { class: 'quiet' }, 'The newest 20 copies are kept. Choose one to go back to it.'),
      h('div', { class: 'card list' }, list.map(v => { const when = momentWords(v.at); return button(String(v.n), () => goBack(v, when), { kind: 'line', 'aria-label': `${when}, ${v.why}, ${about(v.trip)}` }, h('span', {}, h('b', {}, when), h('small', {}, v.why), h('small', {}, about(v.trip))), icon('next', 18)); })))
  });
}

async function goBack(version, when) {
  if (await choose({ title: 'Go back to this copy?', text: `${version.trip.name} becomes as it was on ${when}. The trip as it is now is kept too.`, choices: [['Go back to this copy', true], ['Not now', false]] })) await app.bringBack(version);
}
