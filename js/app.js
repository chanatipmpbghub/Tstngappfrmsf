// The state of the app: which trip is open, how it changes, and how changes are saved.
// Nothing here draws anything. Screens listen with app.on().
import { run } from './model/commands.js';
import { createTrip, duplicateTrip, newId } from './model/record.js';
import { History } from './model/history.js';
import { newConflicts, status, tripView } from './schedule/summary.js';

/** Changes after which the trip as it was is kept as an earlier version. */
const KEEP_BEFORE = { setStart: 'Before changing the first day', removeCity: 'Before removing a city', cityToDayTrip: 'Before removing a city' };
const SCREENS = ['overview', 'cities', 'day', 'ideas', 'explore'];

/** Lets one window save at a time, so a change that was just made elsewhere is always seen. */
const alone = work => navigator.locks ? navigator.locks.request('friendly-planner-save', work) : work();

class App {
  store = null;
  /** @type {object[]} */ trips = [];
  /** @type {object|null} */ trip = null;
  route = { screen: 'trips' };
  settings = {};
  unsaved = false;
  /** Words when the room on this device is nearly full, or null. */
  roomWords = null;
  /** Changes to the new version of the app, when one is ready. */
  update = null;
  /** Set by the screens: say(text, { undo }) and sayUnsaved(). */
  say = () => {};
  sayUnsaved = () => {};
  saySaved = () => {};

  #listeners = new Set();
  #history = new History();
  #steps = [];            // changes waiting to be saved
  #saving = Promise.resolve();
  #known = new Map();     // trip ID → `changed` of the record we last read or wrote
  #lastNow = '';
  #openDays = new Map();
  #view = null;
  #channel = null;
  #turn = 0;

  async start(store) {
    this.store = store;
    for (const k of ['home', 'mapApp', 'look', 'device', 'backups', 'daily', 'recent', 'continueHere', 'openDays']) this.settings[k] = await store.setting(k);
    if (!this.settings.device) await this.set('device', newId());
    this.#openDays = new Map(Object.entries(this.settings.openDays ?? {}));
    if ('BroadcastChannel' in globalThis) {
      this.#channel = new BroadcastChannel('friendly-planner');
      this.#channel.onmessage = () => this.refresh();
    }
    addEventListener('hashchange', () => this.#follow());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { this.refresh(); if (this.unsaved) this.retry(); } });
    addEventListener('online', () => this.emit());
    addEventListener('offline', () => this.emit());
    await this.#follow();
  }

  on(f) { this.#listeners.add(f); return () => this.#listeners.delete(f); }
  emit() { this.#view = null; for (const f of [...this.#listeners]) f(); }

  // ---- Time ----

  /** Today's date on this device. */
  get today() { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); }
  /** The moment, always later than the last one asked and than the copy a change builds on, so two changes never look the same. */
  now(after = this.trip?.changed ?? '') {
    const last = after > this.#lastNow ? after : this.#lastNow, t = new Date().toISOString();
    return this.#lastNow = t > last ? t : new Date(Date.parse(last) + 1).toISOString();
  }
  get zone() { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
  get online() { return navigator.onLine !== false; }

  // ---- What is on screen ----

  /** Everything the screens show about the open trip. */
  view() {
    if (!this.trip) return null;
    if (!this.#view || this.#view.trip !== this.trip || this.#view.today !== this.today) this.#view = tripView(this.trip, this.today);
    return this.#view;
  }

  async go(route) {
    if (location.hash !== route) history.pushState(null, '', route);
    await this.#follow();
  }
  goTrip(screen, dayId) { return this.go(`#/t/${this.trip.id}/${screen}${dayId ? '/' + dayId : ''}`); }

  async #follow() {
    const turn = ++this.#turn, [, t, id, screen, dayId] = location.hash.split('/');
    const trip = t === 't' && id ? (this.trip?.id === id ? this.trip : await this.store.trip(id)) : null;
    const trips = trip ? this.trips : await this.store.trips();
    if (turn !== this.#turn) return; // the person already went somewhere else
    if (!trip) {
      this.trip = null;
      this.trips = trips;
      this.route = { screen: 'trips' };
      if (location.hash && location.hash !== '#/') history.replaceState(null, '', '#/');
    } else {
      if (this.trip?.id !== trip.id) { this.#open(trip); }
      this.route = { screen: SCREENS.includes(screen) ? screen : 'overview', dayId };
      if (this.route.screen === 'day') {
        if (!trip.days.some(d => d.id === dayId)) this.route.dayId = this.openDay?.id;
        if (this.route.dayId) this.#rememberDay(this.route.dayId); else this.route.screen = 'cities';
      }
    }
    this.emit();
  }

  #open(trip) {
    this.trip = trip;
    this.#known.set(trip.id, trip.changed);
    this.#history.clear();
  }

  /** The day that Explore and Ideas add to: the last one opened, today while travelling, or the first. */
  get openDay() {
    const days = this.trip?.days ?? [], seen = days.find(d => d.id === this.#openDays.get(this.trip.id));
    if (seen) return seen;
    return (status(this.trip ?? {}, this.today) === 'Travelling' && days.find(d => this.view().days.find(v => v.dayId === d.id)?.date === this.today)) || days[0] || null;
  }
  setOpenDay(dayId) { this.#rememberDay(dayId); this.emit(); }
  #rememberDay(dayId) {
    if (this.#openDays.get(this.trip.id) === dayId) return;
    this.#openDays.set(this.trip.id, dayId);
    this.set('openDays', Object.fromEntries(this.#openDays));
  }

  // ---- Changing the trip ----

  /**
   * Runs a command, shows the result at once, saves it, then says so. Throws words for the person.
   * @param {(before: object, after: object) => string|null|false} [more] Words to add to the message.
   */
  async act(name, args, more) {
    const before = this.trip, r = run(before, name, args, this.now());
    if (r.same) return;
    this.trip = r.trip;
    if (!r.silent) this.#history.push(before, r.note);
    this.emit();
    const saved = await this.#save({ before, after: r.trip, redo: t => run(t, name, args, this.now()).trip, why: KEEP_BEFORE[name] });
    if (saved && !r.silent) this.say(r.note + (more?.(before, r.trip) || '') + this.#check(newConflicts(before, r.trip)), { undo: true });
  }

  #check(list) { return list.length ? ` Check your booking: ${list.map(c => c.name).join(', ')}.` : ''; }

  get canUndo() { return this.#history.canUndo; }
  get lastStep() { return this.#history.last; }
  async undo() {
    const before = this.trip, old = before && this.#history.undo(before);
    if (!old) return;
    this.trip = { ...old, changed: this.now() };
    this.emit();
    if (await this.#save({ before, after: this.trip, redo: null })) this.say('Undone.', { undo: false });
  }

  /** Replaces the open trip with another copy of it, as one step that can be undone. */
  async replace(trip, why, note) {
    const before = this.trip;
    this.trip = { ...trip, id: before.id, changed: this.now() };
    this.#history.push(before, note);
    this.emit();
    if (await this.#save({ before, after: this.trip, redo: () => this.trip, why })) this.say(note, { undo: true });
  }

  async createTrip({ name, start, home }) {
    if (!name.trim()) throw new Error('A trip needs a name');
    const trip = createTrip({ name: name.trim(), start, home, tz: this.zone, device: this.settings.device }, this.now());
    await this.#add(trip);
    await this.go(`#/t/${trip.id}/cities`);
    navigator.storage?.persist?.().catch(() => {}); // the browser may refuse; the backup reminder covers that
  }

  /** Keeps a trip from a backup file: as it is, or as a second trip with IDs of its own. */
  async restore(trip, asCopy) {
    const kept = asCopy ? duplicateTrip(trip, trip.name, this.now()) : trip;
    await alone(async () => {
      const mine = await this.store.trip(kept.id);
      await this.store.save(kept, mine ? { trip: mine, why: 'Before restoring a backup', at: this.now() } : undefined);
    });
    await this.set('backups', { ...this.settings.backups, [kept.id]: kept.changed }); // it is in a file already
    this.#tell();
    await this.refresh();
  }

  /** Goes back to an earlier version. A trip that still exists changes as one step, so Undo works. */
  async bringBack({ trip }) {
    if (await this.store.trip(trip.id)) {
      await this.go(`#/t/${trip.id}/overview`);
      await this.replace(trip, 'Before going back to an earlier copy', `${trip.name} is back as it was.`);
    } else {
      await this.#add({ ...trip, changed: this.now(trip.changed) });
      await this.go(`#/t/${trip.id}/overview`);
      this.say(`${trip.name} is back.`);
    }
  }

  async duplicate() {
    const copy = duplicateTrip(this.trip, this.trip.name + ' copy', this.now());
    await this.#add(copy);
    await this.go(`#/t/${copy.id}/overview`);
    this.say(`${copy.name} is ready.`);
  }

  async #add(trip) {
    await this.store.save(trip);
    this.#known.set(trip.id, trip.changed);
    this.#tell();
  }

  async deleteTrip() {
    const { name } = this.trip;
    await this.#saving;
    await this.store.remove(this.trip, this.now());
    this.trip = null;
    this.#steps = [];
    this.#tell();
    await this.go('#/');
    this.say(`${name} deleted. A copy stays in Settings, Earlier versions.`);
  }

  // ---- Saving ----

  /** Saves changes one after another. Returns false when the device refuses; the change stays on screen and waits. */
  #save(step) { this.#steps.push(step); return this.retry(); }

  retry() {
    this.#saving = this.#saving.then(() => alone(() => this.#flush()));
    return this.#saving;
  }

  async #flush() {
    let merged = false;
    try {
      while (this.#steps.length) {
        const step = this.#steps[0], { id } = step.after, stored = await this.store.trip(id);
        let { before, after } = step;
        if (merged || !stored || stored.changed !== this.#known.get(id)) {
          // Another window changed this trip. Do our change again on top of theirs, so both are kept.
          merged = true;
          if (!stored) { this.#steps = []; await this.#lost(); break; }
          before = stored;
          try { if (!step.redo) throw new Error('An Undo cannot be done on another copy'); this.now(stored.changed); after = step.redo(stored); } catch {
            this.#steps.shift();
            this.#known.set(id, stored.changed);
            this.say('This trip was changed in another window, so your last step was left out.');
            if (this.trip?.id === id) { this.trip = stored; this.#history.clear(); }
            continue;
          }
        }
        const daily = this.settings.daily ?? {}, first = daily[id] !== this.today, why = step.why ?? (first ? 'Start of day' : null);
        await this.store.save(after, why ? { trip: before, why, at: this.now() } : undefined);
        this.#known.set(id, after.changed);
        this.#steps.shift();
        if (first) await this.set('daily', { ...daily, [id]: this.today });
        if (merged && this.trip?.id === id) this.trip = after;
        this.#tell();
      }
    } catch (e) {
      console.warn('Not saved', e);
      this.unsaved = true;
      this.sayUnsaved();
      return false;
    }
    if (merged) { this.#history.clear(); this.emit(); }
    if (this.unsaved) { this.unsaved = false; this.saySaved(); }
    return true;
  }

  async #lost() {
    const name = this.trip?.name;
    this.trip = null;
    await this.go('#/');
    this.say(`${name ?? 'This trip'} was deleted in another window.`);
  }

  #tell() { this.#channel?.postMessage('changed'); }

  /** Reads what another window saved. */
  async refresh() {
    await this.#saving;
    if (this.#steps.length) return;
    if (!this.trip) { this.trips = await this.store.trips(); this.emit(); return; }
    const { id } = this.trip, stored = await this.store.trip(id);
    if (this.trip?.id !== id || this.#steps.length) return;
    if (!stored) { await this.#lost(); return; }
    if (stored.changed === this.#known.get(id)) return;
    this.#open(stored);
    this.emit();
  }

  // ---- Settings of this device ----

  async set(key, value) {
    this.settings[key] = value;
    try { await this.store.setSetting(key, value); } catch (e) { console.warn('Setting not saved', e); }
  }
}

export const app = new App();
