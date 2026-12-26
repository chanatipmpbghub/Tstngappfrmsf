// The state of the app: which trip is open, how it changes, and how changes are saved.
// Nothing here draws anything. Screens listen with app.on().
import { run } from './model/commands.js';
import { createTrip, duplicateTrip, lostDay, newId } from './model/record.js';
import { History } from './model/history.js';
import { newConflicts, status, tripView } from './schedule/summary.js';

/** Changes after which the trip as it was is kept as an earlier version. */
const KEEP_BEFORE = { setStart: 'Before changing the first day', removeCity: 'Before removing a city', cityToDayTrip: 'Before removing a city' };
/** Said when something new cannot be written. A change of the open trip has its own message, which stays. */
export const NOT_KEPT = 'This device could not save it, so nothing has changed. Make some room, then try again.';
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
  /** Set by the screens: true when a form with typed words is open, and going back must wait for an answer. */
  holds = () => false;
  /** How long a save may take before the person is told, in milliseconds. */
  patience = 5000;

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
  #address = '';

  async start(store) {
    this.store = store;
    for (const k of ['home', 'mapApp', 'look', 'device', 'backups', 'daily', 'recent', 'continueHere', 'openDays']) this.settings[k] = await store.setting(k);
    if (!this.settings.device) await this.set('device', newId());
    this.#openDays = new Map(Object.entries(this.settings.openDays ?? {}));
    if ('BroadcastChannel' in globalThis) {
      this.#channel = new BroadcastChannel('friendly-planner');
      this.#channel.onmessage = () => this.refresh();
    }
    addEventListener('hashchange', () => { if (location.hash !== this.#address && this.holds()) history.pushState(null, '', this.#address || '#/'); else this.#follow(); });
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
    const waiting = this.#waiting().get(id), trip = t === 't' && id ? (this.trip?.id === id ? this.trip : waiting ?? await this.store.trip(id)) : null;
    const trips = trip ? this.trips : await this.#allTrips();
    if (turn !== this.#turn) return; // the person already went somewhere else
    if (!trip) {
      this.trip = null;
      this.trips = trips;
      this.route = { screen: 'trips' };
      if (location.hash && location.hash !== '#/') history.replaceState(null, '', '#/');
    } else {
      if (this.trip?.id !== trip.id) this.#open(trip, !waiting);
      this.route = { screen: SCREENS.includes(screen) ? screen : 'overview', dayId };
      if (this.route.screen === 'day') {
        if (!trip.days.some(d => d.id === dayId)) this.route.dayId = this.openDay?.id;
        if (this.route.dayId) this.#rememberDay(this.route.dayId); else this.route.screen = 'cities';
      }
    }
    this.#address = location.hash;
    this.emit();
  }

  /** @param {boolean} stored false for a trip with a change that is not on the device yet */
  #open(trip, stored = true) {
    this.trip = trip;
    if (stored) this.#known.set(trip.id, trip.changed);
    this.#history.clear();
  }

  /** Trip ID → the trip with its newest change, for changes that are not on the device yet. */
  #waiting() { return new Map(this.#steps.map(s => [s.after.id, s.after])); }
  /** The trips to put in a backup file while saving does not work. */
  get unsavedTrips() { return this.#steps.length ? [...this.#waiting().values()] : [this.trip].filter(Boolean); }

  async #allTrips() {
    const before = this.#waiting(), trips = await this.store.trips(), after = this.#waiting();
    return trips.map(t => [before.get(t.id), after.get(t.id)].reduce((a, b) => b?.changed > a.changed ? b : a, t));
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
    const saved = this.#save({ before, after: r.trip, redo: t => run(t, name, args, this.now()).trip, why: KEEP_BEFORE[name] ?? (lostDay(before, r.trip) ? 'Before removing a day' : undefined) });
    this.emit(); // after the save has begun, so that a fault in drawing never costs a change
    if (await saved && !r.silent) this.say(r.note + (more?.(before, r.trip) || '') + this.#check(newConflicts(before, r.trip)), { undo: true });
  }

  #check(list) { return list.length ? ` Check your booking: ${list.map(c => c.name).join(', ')}.` : ''; }

  get canUndo() { return this.#history.canUndo; }
  get lastStep() { return this.#history.last; }
  async undo() {
    const before = this.trip, old = before && this.#history.undo(before);
    if (!old) return;
    this.trip = { ...old, changed: this.now() };
    const saved = this.#save({ before, after: this.trip, redo: null });
    this.emit();
    if (await saved) this.say('Undone.', { undo: false });
  }

  /** Replaces the open trip with another copy of it, as one step that can be undone. */
  async replace(trip, why, note) {
    const before = this.trip;
    this.trip = { ...trip, id: before.id, changed: this.now() };
    this.#history.push(before, note);
    const saved = this.#save({ before, after: this.trip, redo: () => this.trip, why });
    this.emit();
    if (await saved) this.say(note, { undo: true });
  }

  async createTrip({ name, start, home }) {
    if (!name.trim()) throw new Error('A trip needs a name');
    const trip = createTrip({ name: name.trim(), start, home, tz: this.zone, device: this.settings.device }, this.now());
    try { await this.#add(trip); } catch (e) { console.warn('Not saved', e); throw new Error(NOT_KEPT); }
    await this.go(`#/t/${trip.id}/cities`);
    navigator.storage?.persist?.().catch(() => {}); // the browser may refuse; the backup reminder covers that
  }

  /** Does something that writes to the device, or says that it could not. */
  async #kept(work) {
    try { await work(); return true; } catch (e) { console.warn('Not saved', e); this.say(NOT_KEPT); return false; }
  }

  /** Keeps a trip from a backup file: as it is, or as a second trip with IDs of its own. Fails when the device refuses. */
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
      if (!await this.#kept(() => this.#add({ ...trip, changed: this.now(trip.changed) }))) return;
      await this.go(`#/t/${trip.id}/overview`);
      this.say(`${trip.name} is back.`);
    }
  }

  async duplicate() {
    const copy = duplicateTrip(this.trip, this.trip.name + ' copy', this.now());
    if (!await this.#kept(() => this.#add(copy))) return;
    await this.go(`#/t/${copy.id}/overview`);
    this.say(`${copy.name} is ready.`);
  }

  async #add(trip) {
    await this.store.save(trip);
    this.#known.set(trip.id, trip.changed);
    this.#tell();
  }

  async deleteTrip() {
    const { id, name } = this.trip;
    await this.#saving;
    if (!await this.#kept(() => this.store.remove(this.trip, this.now()))) return;
    this.trip = null;
    this.#steps = this.#steps.filter(s => s.after.id !== id);
    if (!this.#steps.length) this.#allSaved();
    this.#tell();
    await this.go('#/');
    this.say(`${name} deleted. A copy stays in Settings, Earlier versions.`);
  }

  // ---- Saving ----

  /** Saves changes one after another. Returns false when the device refuses; the change stays on screen and waits. */
  #save(step) { this.#steps.push(step); return this.retry(); }

  retry() {
    const late = setTimeout(() => this.#notSaved(), this.patience);
    this.#saving = this.#saving.then(() => alone(() => this.#flush())).catch(e => { console.warn('Not saved', e); this.#notSaved(); return false; }).finally(() => clearTimeout(late));
    return this.#saving;
  }
  #notSaved() { this.unsaved = true; this.sayUnsaved(); }
  #allSaved() { if (this.unsaved) { this.unsaved = false; this.saySaved(); } }

  async #flush() {
    const merged = new Set(); // trips that another window changed too
    try {
      while (this.#steps.length) {
        const step = this.#steps[0], { id } = step.after, stored = await this.store.trip(id);
        let { before, after } = step;
        if (merged.has(id) || !stored || stored.changed !== this.#known.get(id)) {
          // Another window changed this trip. Do our change again on top of theirs, so both are kept.
          merged.add(id);
          if (!stored) {
            this.#steps = this.#steps.filter(s => s.after.id !== id);
            if (this.trip?.id === id) await this.#lost(); else this.say(`${after.name} was deleted in another window.`);
            continue;
          }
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
        if (merged.has(id) && this.trip?.id === id) this.trip = after;
        this.#tell();
      }
    } catch (e) {
      console.warn('Not saved', e);
      this.#notSaved();
      return false;
    }
    if (merged.size) { this.#history.clear(); this.emit(); }
    this.#allSaved();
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
    if (!this.trip) { this.trips = await this.#allTrips(); this.emit(); return; }
    if (this.#steps.length) return;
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
