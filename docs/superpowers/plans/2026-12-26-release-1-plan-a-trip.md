# Friendly Planner Release 1 (Plan a trip) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Home Screen web app in which a seven-day, three-city trip can be planned on an iPhone, sent to an iPad, opened there without internet, and shows the same plan.

**Architecture:** One trip record is changed only by named commands (pure functions). Pure schedule functions turn the record into dates, times, warnings and totals, and every screen draws from that one result. IndexedDB saves each change before the app says it is done; outside services sit behind small adapters with a cache and a fallback.

**Tech Stack:** HTML, CSS and JavaScript modules with no build step. MapLibre GL JS 6.23.1 copied into the repository. IndexedDB, service worker. Tests: Node 22 `node --test`, and Playwright with Chromium. No npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-26-friendly-planner-design.md`. Read it first. Exact button behaviour is in Part 5, error wording in Part 6, colours in Part 10. Tasks point to those tables instead of copying them.

## Global Constraints

- No build step and no runtime dependency except MapLibre GL JS in `vendor/`.
- `js/model` and `js/schedule` never touch the page, the clock, storage or the network. Today's date and time are passed in.
- Permanent random IDs. Never find anything by list position or day number.
- Dates and arrival times are calculated, never stored, except dates printed on real bookings and tickets.
- Text from outside or typed by the user goes in with `textContent`, never as HTML.
- Outside services receive only search words and positions, never the trip's name.
- At most one request a second to each service, one at a time. Results kept 30 days. Show each source's credit.
- Buttons at least 44 × 44 points. System font. Sizes in `rem` so text follows the device. Warnings use words, never colour alone. Every drag has a button alternative. Respect reduced motion.
- Colours exactly as in spec Part 10, as CSS variables, light and dark.
- App text in English, plain words, no em dashes.
- Storage and cache names start with `friendly-planner`. Never delete a cache with another prefix.
- Buttons belonging to Release 2 or 3 are not shown at all. No greyed-out placeholders. The tabs are Overview, Plan and Explore, and a trip always opens on Overview.
- Content security policy, as a meta tag on every page: `default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; manifest-src 'self'; img-src 'self' data: blob: https://tiles.openfreemap.org; connect-src 'self' https://tiles.openfreemap.org https://photon.komoot.io https://overpass-api.de https://en.wikipedia.org https://valhalla1.openstreetmap.de https://api.open-meteo.com https://api.frankfurter.dev`. A test page with these rules already drew a real map of Tokyo.
- Commit after each task. No model names in code, commits or pull requests.

## Decisions this plan makes

The spec leaves these open. They are choices, not facts, and the owner may change them.

1. **City-change days.** The journey between cities starts at the day's start time (or the ticket's departure). The first place begins after you arrive. On all other days the first place begins at the start time, and "Leave at" is worked out backwards, as the spec says.
2. **Getting there and getting home.** The spec has journeys only between cities, so a flight from home would have no place. Cities shows two extra rows, "Getting there" and "Getting home", each opening the normal travel and ticket panel. **This is an addition to the approved design.**
3. **Default way of travelling** for a new pair: Walk under 2 km, otherwise Train.
4. **Usual times without a route** (distance × 1.3, rounded to 5 minutes, at least 5): Walk 4.5 km/h; Bicycle 13 km/h + 2 min; Bus 15 km/h + 10 min; Train 26 km/h + 10 min; Car 20 km/h + 8 min, or 60 km/h + 8 min when over 30 km; Motorbike 24 km/h + 5 min, or 60 km/h + 5 min when over 30 km. Train and Bus over 30 km, and Airplane always, are Unknown.
5. **Usual stay:** Indoors 90 min, Nature 60, Food 60, everything else 60.
6. **Items without a price** are: each city without a stay price, and each place or ticketed journey marked Not booked or Booked that has no price. "Not needed" means no ticket, so it is not counted.
7. **Start trip early** changes the label to Travelling. It does not move any date.
8. **One stay per city** in this release. The date and time printed on a place's booking are its locked time, so they are typed once.
9. **Route times are saved inside the trip**, so an iPad without internet shows the same times as the iPhone. Saving one is not an Undo step.
10. **Deleting a trip** keeps its last copy in Settings, Earlier versions.

## Review Focus

1. **The same trip open in two iPad windows.** The second window must pick up the change, not overwrite it. (Task 9)
2. **Storage refuses a save** (full, or closed by iOS in the background). "Not saved" stays and the change remains on screen until a retry works. (Task 9)
3. **A locked place on a day whose date moved.** It is named as a conflict and keeps the time and date it was locked with. (Task 5)
4. **A slow search answer arriving after a newer one.** Only the newest search is shown. (Task 14)
5. **Very long names, and names with `<`, emoji or right-to-left text.** Shown as typed, wrapped or shortened, never breaking the layout or running as code. (Task 8)

---

## File Structure

| Path | Job |
|---|---|
| `index.html`, `style.css`, `manifest.webmanifest`, `sw.js`, `icon-*.png` | The page, look, Home Screen details, offline copy |
| `check.html`, `check.js` | The one-page service test for the owner's iPhone. Removed in Task 18 |
| `vendor/maplibre/` | `maplibre-gl.mjs`, `maplibre-gl-worker.mjs`, `maplibre-gl.css`, `LICENSE.txt` |
| `js/version.js` | `APP_VERSION = '1.0.0'`, `FORMAT = 1` |
| `js/model/record.js` | Record shapes, `newId`, `createTrip`, `checkTrip` |
| `js/model/commands.js` | Every command, and `run` |
| `js/model/history.js` | Undo |
| `js/schedule/dates.js` | Date and time zone sums |
| `js/schedule/travel.js` | Distance, estimates, labels |
| `js/schedule/plan.js` | City dates, days, times, warnings |
| `js/schedule/summary.js` | Conflicts, totals, status, `tripView` |
| `js/store/db.js`, `js/store/backup.js` | Saving and versions; backup file |
| `js/services/net.js` | Queue, wait after refusal, cache |
| `js/services/places.js` | Photon, Wikipedia, Overpass, and the merged search and nearby lists |
| `js/services/routes.js` | Valhalla, time zone, exchange rate |
| `js/services/maplinks.js` | Google Maps and Apple Maps addresses |
| `js/app.js` | State, `act`, undo, saving, routes in the address bar |
| `js/ui/dom.js`, `panel.js`, `toast.js`, `icons.js`, `drag.js` | Small shared pieces |
| `js/ui/map.js`, `js/ui/map-offline.js` | Live map, drawn map |
| `js/ui/trips.js`, `overview.js`, `cities.js`, `days.js`, `ideas.js`, `place.js`, `travel.js`, `explore.js`, `settings.js` | One per screen or panel |
| `tests/unit/*.test.mjs` | Node tests, one file per module |
| `tests/screens.mjs`, `tests/serve.mjs`, `tests/fixtures/` | Browser test for `phone` or `ipad`, tiny web server, recorded answers and the sample trip |

**The sample trip** (`tests/fixtures/japan.mjs`, exports `japan(): Trip`, a record written out in full with fixed IDs such as `d1`, so it does not depend on the commands) is used throughout: "Japan Spring", first day `2027-04-02`, home currency THB; Tokyo 3 nights, Hakone 1, Kyoto 2 (seven days, ends `2027-04-08`). Day 1: Senso-ji 90 min, Ueno Park 90, Yanaka Ginza 75, Shibuya Sky 90 locked at 16:40 and Booked. No stays, prices or journeys are entered: a test that needs one adds it. Positions: Senso-ji 35.7148, 139.7967; Ueno Park 35.7156, 139.7730; Yanaka Ginza 35.7276, 139.7653; Shibuya Sky 35.6585, 139.7022.

## The record

```js
// Minutes are whole numbers after local midnight. Dates are 'YYYY-MM-DD'. Order is array order.
Trip    { format:1, id, name, start:Date|null, early:Date|null, home:'THB', budget:number|null, notes:'',
          tz:string, cities:[City], days:[Day], items:[Item], stays:[Stay], journeys:[Journey],
          costs:[Cost], routes:{ [key]: {mins, km, at} }, created:ISO, changed:ISO, device:id }
City    { id, place:Place, nights:int>=1, tz:string|null }       // null = not known yet
Day     { id, cityId, start:540, notes:'', town:Place|null }     // town set = day trip
Item    { id, place:Place, dayId:id|null, mins:int, lock:Lock|null, booking:Booking, visit:{state:'to-visit',at:null}, notes:'' }
Lock    { date:Date|null, time:mins, tz }
Place   { id, name, local:string|null, lat, lon, category:'Indoors'|'Nature'|'Food'|'Other', address:string|null,
          source:'photon'|'wikipedia'|'osm'|'typed', checked:Date }
Booking { state:'none'|'todo'|'booked', number:'', provider:'', link:'' }
Stay    { id, cityId, place:Place, booking:Booking, checkIn:Date|null, checkOut:Date|null, inTime:mins|null, outTime:mins|null }
Journey { id, from:Ref, to:Ref, mode:Mode, own:mins|null, ticket:Ticket|null }
Ticket  { number:'', provider:'', fromStop:'', toStop:'', terminal:'', dep:Lock|null, arr:Lock|null, booking:Booking }
Cost    { id, of:{kind:'trip'|'item'|'stay'|'journey', id}, name:'', type:'stay'|'travel'|'food'|'ticket'|'shopping'|'other',
          est:number|null, paid:number|null, cur:'JPY', rate:number, rateDate:Date|null }  // rate = home per 1 cur
Mode = 'train'|'bus'|'car'|'moto'|'bike'|'walk'|'plane'
Ref  = itemId | 'city:<cityId>' | 'town:<dayId>' | 'home:out' | 'home:back'
```

A city with `n` nights has `n` days. The last city has one more, the trip's final day.

---

### Task 1: Service test page for the owner's iPhone

**Files:** Create `check.html`, `check.js`, `js/services/net.js`, `js/services/places.js`, `tests/serve.mjs`, `tests/unit/net.test.mjs`, `tests/unit/places.test.mjs`, `tests/fixtures/{photon-ueno,wiki-asakusa,wiki-search-ueno-zoo,overpass-chiangmai}.json`, `package.json`, `README.md`, `CLAUDE.md`, `PROJECT.md`, `CHANGELOG.md`

**Interfaces — Produces:**
- `ask(service:string, url:string, {signal, ttlDays=30, cache, fetchFn=fetch, now=Date.now, sleep}): Promise<any>`; throws `ServiceError` with `.kind` `'offline'|'busy'|'down'|'bad'`. `cache` is `{get(key), set(key, value)}`, both async.
- `searchPhoton(q, near:{lat,lon}|null, opts)`, `searchWikipedia(q, near, opts)`, `nearbyWikipedia(at, opts)`, `nearbyOverpass(at, opts)`, each `Promise<Place[]>`
- `isPlaceToVisit(description:string): boolean`, `categoryOf(tags:object, description:string): Place['category']`
- `serve(root): Promise<{url, close()}>` in `tests/serve.mjs`. It ignores everything after `?`: MapLibre asks for `maplibre-gl-worker.mjs?v=6.23.1`.

`package.json` holds only `{"name":"friendly-planner","private":true,"type":"module","scripts":{"test":"node --test tests/unit/*.test.mjs"}}`. Photon and Overpass fixtures are written by hand from their published formats, and say so in a `_note` field, because neither can be reached from the building environment. `CLAUDE.md` says: read `PROJECT.md` and the spec first; run `npm test`, `node tests/screens.mjs phone` and `node tests/screens.mjs ipad` before pushing; raise `APP_VERSION` and add a changelog entry per release; open a draft pull request into `main`, which the owner merges.

- [ ] **Step 1: Write the failing tests**

```js
test('one request at a time, a second apart', async () => { /* 3 asks to one service with a fake clock */ assert.deepEqual(startTimes, [0, 1000, 2000]); });
test('two services do not wait for each other', async () => assert.deepEqual(startTimes, [0, 0]));
test('a refusal waits for retry-after, then tries once more', async () => { /* 429 with retry-after: 16, then 200 */ assert.deepEqual(startTimes, [0, 16000]); });
test('second refusal gives busy', async () => assert.rejects(p, { kind: 'busy' }));
test('a saved answer younger than 30 days is used without asking', async () => assert.equal(calls, 0));
test('an old saved answer is used when the service is down', async () => assert.deepEqual(await p, saved));
test('no answer in 10 seconds gives down; not JSON gives bad', …);

for (const d of ['Buddhist temple in Tokyo, Japan', 'Tokyo market street', 'Amusement park in Tokyo, Japan', 'Night market in Chiang Mai, Thailand'])
  assert.equal(isPlaceToVisit(d), true, d);
for (const d of ['Firebombing raid on Tokyo in the Pacific War', 'Earthquake in Japan', 'Metro station in Tokyo, Japan', 'Defunct sumo stable', 'District of Tokyo, Japan', 'Tambon in Thailand', 'Celebration in Thailand', ''])
  assert.equal(isPlaceToVisit(d), false, d);
test('nearbyWikipedia drops non-places and ranks longer articles first', …);
test('nearbyOverpass keeps English and local names', () => assert.deepEqual([p.name, p.local], ['Wat Phra Singh', 'วัดพระสิงห์']));
```

- [ ] **Step 2:** Run `npm test`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement `net.js` and `places.js`.** Photon: `https://photon.komoot.io/api/?q=&limit=8&lang=en&lat=&lon=`. Wikipedia: `https://en.wikipedia.org/w/api.php` with `origin=*`, `formatversion=2`; nearby uses `generator=geosearch`, `ggsradius=5000`, `ggslimit=50`, `prop=info|description|coordinates`; search uses `generator=search` with `nearcoord:30km,lat,lon`. Overpass: `nwr["tourism"~"^(attraction|museum|viewpoint|zoo|aquarium|gallery|theme_park)$"]["name"](around:5000,lat,lon);out center tags 80;`.
- [ ] **Step 4: Build `check.html`.** One "Test everything" button. For Tokyo and for Chiang Mai it runs Photon ("Ueno Park", "Wat Phra Singh"), Overpass, Wikipedia nearby and search, Valhalla, Open-Meteo, Frankfurter and one OpenFreeMap file. Each line shows Works or Failed in words, the time taken, the number of results and the first ten names. A "Copy results" button copies it all as text. It uses only files from `js/services/` and its own.
- [ ] **Step 5:** Run `npm test`. Expected: PASS. Open the page in Playwright at 390 px wide with recorded answers and check that every line ends in Works or Failed.
- [ ] **Step 6: Commit, push, open a draft pull request.** Ask the owner to merge it, then turn on GitHub Pages (Settings, Pages, Deploy from a branch, `main`, `/ (root)`), open `https://chanatipmpbghub.github.io/Tstngappfrmsf/check.html` on the iPhone, tap Test everything and send back the copied text.

**Do not wait for the answer.** Tasks 2 to 13 do not depend on it. It decides one constant in Task 14.

### Task 2: Dates and time zones

**Files:** Create `js/schedule/dates.js`, `tests/unit/dates.test.mjs`

**Interfaces — Produces:** `addDays(date, n): Date`; `daysBetween(a, b): int`; `toUtc(date, mins, tz): int` (whole minutes since 1970); `fromUtc(utc, tz): {date, mins}`; `clock(mins): 'HH:MM'`; `length(mins): string`; `dayName(date): 'Fri 2 Apr'`; `range(a, b): '2 – 8 Apr'`

- [ ] **Step 1: Write the failing tests**

```js
assert.equal(addDays('2028-02-28', 1), '2028-02-29'); assert.equal(addDays('2027-02-28', 1), '2027-03-01');
assert.equal(daysBetween('2027-04-02', '2027-04-08'), 6);
assert.deepEqual(fromUtc(toUtc('2027-04-02', 540, 'Asia/Tokyo'), 'Asia/Bangkok'), { date: '2027-04-02', mins: 420 });
// Clocks go forward in London on 28 March 2027 at 01:00: 00:30 plus 60 minutes is 02:30
assert.equal(fromUtc(toUtc('2027-03-28', 30, 'Europe/London') + 60, 'Europe/London').mins, 150);
// 01:30 does not exist that night: it becomes 02:30. On 31 October 01:30 happens twice: the first is used
assert.equal(fromUtc(toUtc('2027-03-28', 90, 'Europe/London'), 'Europe/London').mins, 150);
assert.equal(length(45), '45 min'); assert.equal(length(60), '1 h'); assert.equal(length(90), '1 h 30 min');
assert.equal(range('2027-04-02', '2027-04-08'), '2 – 8 Apr'); assert.equal(range('2027-03-30', '2027-04-02'), '30 Mar – 2 Apr'); assert.equal(range('2027-12-30', '2028-01-02'), '30 Dec 2027 – 2 Jan 2028');
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement** with `Intl.DateTimeFormat` (`en-GB`, `hourCycle: 'h23'`), one saved formatter per zone.
- [ ] **Step 4:** Run it, also with `TZ=America/New_York` in front. Expected: PASS both times.
- [ ] **Step 5: Commit.**

### Task 3: The record, commands for trips, cities and days, and Undo

**Files:** Create `js/version.js`, `js/model/record.js`, `js/model/commands.js`, `js/model/history.js`, `tests/fixtures/japan.mjs`, `tests/unit/commands-cities.test.mjs`

**Interfaces — Produces:**
- `createTrip({name, start, home, tz, device}, now): Trip`; `newPlace(partial): Place`; `newId(): string`; `checkTrip(trip): string[]` (problems found; empty means sound; covers required fields, types, unknown links between IDs, duplicate IDs and the day count of each city)
- `run(trip, name, args, now): {trip, note}`; never changes its input; throws `Error('Unknown command')`. `note` is the toast text.
- `new History(limit=50)` with `.push(trip, note)`, `.undo(current): Trip|null`, `.canUndo`. Undo keeps the current `routes`.
- Commands and arguments: `renameTrip{name}`, `setStart{date}`, `startEarly{today}`, `setBudget{amount}`, `setNotes{text}`, `addCity{place}`, `setNights{cityId, nights}`, `removeCity{cityId}`, `cityToDayTrip{cityId}`, `moveCity{cityId, to}`, `addDayTrip{dayId, place}`, `removeDayTrip{dayId}`, `setDayStart{dayId, start}`, `setDayNotes{dayId, text}`, `setZone{cityId, tz}`

- [ ] **Step 1: Write the failing tests** on the sample trip

```js
test('adding a night adds a day at the end of that city; other cities keep their items', …);
test('removing a night moves that day\'s items to Ideas and the last city still has the final day', …);
test('setNights refuses less than 1', () => assert.throws(() => run(t, 'setNights', { cityId, nights: 0 }, now)));
test('Hakone to day trip: Tokyo has 4 nights, the trip still has 7 days, the day has town Hakone and keeps its items', …);
test('last city to day trip: the city before it takes the final day', …);
test('first city to day trip is refused', () => assert.throws(…));
test('removing a city moves its items to Ideas, and removes its days, stay, and journeys to and from it', …);
test('removing the last city gives the final day to the new last city', …);
test('moving the last city first moves the final day with the rule, and loses no item', …);
test('setStart from no date fills the date of locks that had none', …);
test('setStart does not change dates printed on stays, locks or tickets', …);
test('after each command: checkTrip is empty, the input is unchanged, and one undo returns the same record', () => {
  for (const [name, args] of everyCommand(trip)) { const before = structuredClone(trip); const r = run(trip, name, args, now);
    assert.deepEqual(trip, before); assert.deepEqual(checkTrip(r.trip), []); const h = new History(); h.push(trip, r.note); assert.deepEqual(h.undo(r.trip), before); } });
```

`everyCommand` lives in the fixture and must list every name in `commands.js`; a test compares the two lists, so later commands cannot be forgotten.

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** Each command works on a `structuredClone`. One helper, `fixDays(trip)`, restores "n nights = n days, last city one more" after every city command: it removes from the end of a city's days (items go to Ideas) and adds empty days at the end. A final day that changes city keeps its ID and items only for `cityToDayTrip`.
- [ ] **Step 4:** Run it. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 4: Commands for places, stays, journeys and costs

**Files:** Modify `js/model/commands.js`, `tests/fixtures/japan.mjs`. Create `tests/unit/commands-items.test.mjs`

**Interfaces — Produces:** `addItem{place, dayId, mins?}`, `moveItem{itemId, dayId, index}`, `nudgeItem{itemId, by:-1|1}`, `removeItem{itemId}`, `setMins{itemId, mins}`, `setLock{itemId, lock}`, `setBooking{itemId, state}`, `saveDetails{itemId, number, notes, cost:CostInput|null}`, `saveStay{cityId, place, booking, checkIn, checkOut, inTime, outTime, cost}`, `removeStay{cityId}`, `setMode{from, to, mode}`, `setOwn{from, to, mins}`, `saveTicket{from, to, ticket, cost}`, `saveCost{id?, name, type, est, paid, cur, rate, rateDate}`, `removeCost{id}`, `saveRoute{key, mins, km}`, and `CostInput = {est, paid, cur, rate, rateDate}`. `run` returns `silent: true` for `saveRoute` and `setZone`, which are not Undo steps.

- [ ] **Step 1: Write the failing tests**

```js
test('stay length stays between 5 minutes and 24 hours', …);
test('usual stay: Indoors 90, Food 60', …);
test('moving a place to another day keeps its lock, booking and notes', …);
test('own minutes return when a pair is put back together', () => { /* setOwn A→B 22, move B away, move it back */ assert.equal(own, 22); });
test('removing a place also removes its journeys and costs; moving it to Ideas keeps them', …);
test('setBooking does not touch visit', …);
test('saveDetails with cost null removes the price; a price of 0 is kept as 0', …);
test('nudge past either end changes nothing', …);
test('a lock from another day is not re-dated by moveItem', …);
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npm test`. Expected: PASS, including the every-command test from Task 3.
- [ ] **Step 5: Commit.**

### Task 5: Travel estimates and the times of a day

**Files:** Create `js/schedule/travel.js`, `js/schedule/plan.js`, `tests/unit/plan.test.mjs`

**Interfaces — Produces:**
- `km(a, b): number`; `routeKey(mode, a, b): string` (positions to 4 decimals; `moto` uses the `car` key); `defaultMode(km): Mode`
- `travel(trip, fromStop, toStop): {mode, mins:int|null, km, label:'Timetable'|'Estimate'|'From car route'|'You entered'|'Unknown', ticket}`. Order: ticket with both times ("You entered"), own minutes, saved route, usual speed, Unknown. `Timetable` is not produced in this release.
- `cityDates(trip): [{cityId, from, to, colour:0|1|2}]` with `from`/`to` null when the trip has no date
- `planDay(trip, dayId): DayPlan`

```js
DayPlan { dayId, number, date, cityId, title, rows:[Leg|Stop], leaveAt:mins|null, travelling:mins, free:mins, endsAt:mins, unknown:int }
Leg  { kind:'leg', from:Ref, to:Ref, travel, leave:mins, arrive:mins, about:bool, dayShift:int }
Stop { kind:'stop', itemId, n:int, arrive, leave, about:bool, free:mins, spare:mins|null, late:mins, locked:bool, dayShift:int }
```

- [ ] **Step 1: Write the failing tests**

```js
test('Day 1 with usual speeds', () => { const s = stops(planDay(japan(), 'd1'));
  assert.deepEqual(s.map(x => clock(x.arrive)), ['09:00', '10:45', '12:40', '16:40']); assert.equal(s[3].free, 125); });
// Train 15, Walk 25, Train 40; free time 2 h 5 min, travelling 1 h 20 min, no stay entered
test('a stay adds first and last journeys, and leaveAt is 09:00 minus the first', …);
test('arriving late at a lock: late is set, lock time unchanged, later places follow the real arrival', …);
test('14 minutes early gives spare 14; 15 minutes early gives spare null', …);
test('gap of 29 minutes is not free time, 30 is', …);
test('Unknown counts as 0, later rows are about, and the next lock ends that', …);
test('city-change day starts with the journey; first place begins after it', …);
test('ticket Tokyo 18:00 to Hakone 20:00 sets those times', …);
test('ticket leaving 23:00 and arriving 06:30 next day appears on both days; the second has the arrival', …);
test('Bangkok 08:00 to Tokyo 16:00 lasts 6 hours', …);
test('a stop passing midnight has dayShift 1', …);
test('a day trip travels to the town and back, and the hotel stays the same', …);
test('home:out with a ticket makes Day 1 start at its arrival', …);
test('a trip with no first day still has times, and its dates are null', …);
test('train at 30 km has an estimate, 30.1 km is Unknown; airplane is always Unknown', …);
test('motorbike with a saved car route says From car route', …);
test('Review Focus 3: moving the first day by one keeps the lock at 16:40 with its old date', …);
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement.** Build the list of stops first (`base → [town] → places → [town] → base`; on a city-change day `previous base → this base → places`), then walk it once in UTC minutes. Without a stay, the base is used only for city changes and day trips. A trip without a date uses 2001-01-01 in UTC for the sums and returns null dates. A city whose `tz` is null uses the city before it, then `trip.tz`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 6: Conflicts, totals, status, and the one view every screen reads

**Files:** Create `js/schedule/summary.js`, `tests/unit/summary.test.mjs`

**Interfaces — Produces:**
- `conflicts(trip): [{key, kind:'stay'|'place'|'journey', id, name, booked:Date, plan:Date|null}]`: booked stays whose dates differ from the city's; locks and tickets whose date differs from their day
- `newConflicts(before, after)`: those in `after` that were not in `before`
- `totals(trip): {about, paid, left:number|null, unpriced:int}` in home currency, rounded only for display
- `status(trip, today): 'Planning'|'Upcoming'|'Travelling'|'Completed'`; `countdown(trip, today): string|null`
- `backupDue(trip, lastBackup, today): boolean`
- `tripView(trip, today): {status, countdown, range, cities, days:[DayPlan], ideas, totals, conflicts}`

- [ ] **Step 1: Write the failing tests**

```js
test('one more night in Tokyo names the booked Kyoto hotel, once', …);
test('a stay marked Not booked is never a conflict', …);
test('total uses paid when there is one, else the estimate, in home currency', () => { /* ¥10,000 at 0.21 + paid ฿500 (est 900) */ assert.equal(about, 2600); });
test('unpriced counts by decision 6, and 0 counts as priced', …);
test('15 days before is Planning, 14 is Upcoming, first and last day Travelling, day after Completed, no date Planning', …);
test('started early is Travelling before the first day, and Completed after the end', …);
test('countdown: "starts in 97 days", "starts tomorrow", "Day 3 of 7", null when completed', …);
test('backup is due after 7 days with changes, 2 while travelling, never without changes', …);
test('after every command, dates in cities, days and range agree', …);
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `npm test` PASS.
- [ ] **Step 5: Commit.**

### Task 7: Saving, earlier versions and the backup file

**Files:** Create `js/store/db.js`, `js/store/backup.js`, `tests/unit/backup.test.mjs`, `tests/store.mjs` (runs in Chromium, where IndexedDB is real)

**Interfaces — Produces:**
- `openStore(name='friendly-planner'): Promise<Store>`, with tables `trips`, `versions` (key `[tripId, at]`), `settings`, `cache`
- `Store`: `trips()`, `trip(id)`, `save(trip, versionOf?:{trip, why})`, `remove(trip)`, `versions(tripId?)`, `setting(k)`, `setSetting(k, v)`, `cacheGet`, `cacheSet`, `usage(): Promise<{used, quota}|null>`
- `makeBackup(trips, now): string`; `readBackup(text): {trips, made} `, throws `BackupError` with `.reason` in plain words; `upgrade(data): data`

Backup shape: `{app:'friendly-planner', format:1, made:ISO, trips:[Trip], files:[]}`; `files` stays empty until tickets arrive in Release 2. Reasons: "This is not a Friendly Planner backup.", "The file is damaged.", "It was made by a newer version of the app. Update the app first."

- [ ] **Step 1: Write the failing tests**

```js
test('out and back gives the same trips', () => assert.deepEqual(readBackup(makeBackup([japan()], now)).trips, [japan()]));
test('cut-off file, other JSON, format 2, broken link between IDs: each throws its reason', …);
test('settings are never in a backup', …);
// tests/store.mjs, in Chromium
'trip and version copy are written together: if the version write fails, the trip is unchanged'
'21 versions of one trip keep the newest 20; another trip is untouched'
'a daily copy is made once per day, holding the trip as it was before that day\'s first change'
'a deleted trip stays in versions'
```

- [ ] **Step 2:** Run `npm test` and `node tests/store.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.** One read-write transaction covers `trips` and `versions`. The app asks `navigator.storage.persist()` once, after the first trip is saved, and ignores a refusal.
- [ ] **Step 4:** Run both. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 8: App shell, Trips and Settings

**Files:** Create `index.html`, `style.css`, `js/ui/{dom,panel,toast,icons,trips,settings}.js`, `js/app.js`, `tests/screens.mjs`

**Interfaces — Produces:**
- `h(tag, props, ...children): Element`. Strings become text nodes. It has no way to insert HTML.
- `openPanel({title, body, form?:{onSave}})`, `closePanel()`; a form panel with changes asks "Close without saving?" (Keep editing, Close). Focus moves into the panel and returns afterwards.
- `toast(text, {undo, sticky})`, announced to VoiceOver
- `app.act(name, args): Promise<void>`, `app.view(): TripView`, `app.on(fn)`, `app.go(route)`, `app.openDay` (the day Explore and Ideas add to)
- Routes: `#/`, `#/t/<id>/overview`, `/cities`, `/day/<dayId>`, `/ideas`, `/explore`

`act` runs the command, adds the names from `newConflicts` to the toast ("Check your booking: Guesthouse near Gion."), saves, then redraws.

- [ ] **Step 1: Write the failing screen tests.** `node tests/screens.mjs phone` uses Playwright's iPhone 13, `ipad` its iPad (gen 7) landscape. All outside addresses are answered from `tests/fixtures/`; any other address fails the test. Wait by polling `page.evaluate(fn)`, because the policy blocks waiting on a text expression. Tests are separate functions so `--only=<name>` can run a part.

```
trips: empty list says "Plan your first trip" and has one button
trips: New trip with only a name opens Plan, Cities; with a date shows the date there
trips: after a reload the trip is still there
trips: rename, duplicate (new IDs, "Japan Spring copy"), delete asks first
trips: Review Focus 5: names '<img src=x onerror=alert(1)>', 120 letters, '🗾', 'رحلة' show as typed; no sideways scroll; nothing runs
settings: currency, map app shown first, appearance (Automatic, Light, Dark)
every visible button is at least 44 × 44 and has a name
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement** to match the Main screen of the design (large title, first trip as a picture card, status label, New trip).
- [ ] **Step 4:** Run phone and ipad together. Expected: PASS. Look at the screenshots.
- [ ] **Step 5: Commit.**

### Task 9: Undo, "Not saved", and two windows

**Files:** Modify `js/app.js`, `js/ui/toast.js`, `tests/screens.mjs`

**Interfaces — Consumes:** `History`, `Store.save`, `newConflicts`. **Produces:** `app.undo(): Promise<void>`, and version copies with `why`: "Before changing the first day", "Before removing a city", "Before restoring", "Before deleting", "Start of day".

- [ ] **Step 1: Write the failing tests**

```
undo: change nights, tap Undo: the saved record equals the one before (after a reload too)
undo: 51 changes can be undone 50 times
Review Focus 2: when save fails, "Not saved" stays with "Try again" and "Back up now"; the change is still on screen; once saving works the message goes
Review Focus 1: two pages, same trip: a change in one shows in the other within a second; then a change in the other keeps both
Review Focus 1: a trip deleted in one window sends the other to Trips
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.** Saves run one after another. After each, a `BroadcastChannel('friendly-planner')` message carries the trip's ID; the other window reloads that trip and clears its own Undo. It also reloads when the app returns to the front.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit.**

### Task 10: Map, live and offline

**Files:** Create `vendor/maplibre/*`, `js/ui/map.js`, `js/ui/map-offline.js`. Modify `style.css`, `tests/screens.mjs`

**Interfaces — Produces:** `createMap(el, {onTap(id)}): {show({points:[{id, n, name, lat, lon, colour, faded}], lines:[{colour, dotted, ids}]}), destroy()}`. One map element is kept and moved between screens.

- [ ] **Step 1: Write the failing tests**

```
map: four numbered stops, in order, joined by a line; tapping stop 2 calls onTap with its ID
map: dark appearance uses the dark style
map: offline, on style failure, after 8 seconds without a style, or without WebGL: the drawn map shows, with "No internet. Stops are in their true positions, without streets."
map: back online, the live map returns without a reload
map: one stop, and two stops in the same place, both draw
map: offline positions keep true directions (stop west of another is drawn to its left; north is up)
map: credits OpenFreeMap, OpenMapTiles, OpenStreetMap are visible
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.** Styles `https://tiles.openfreemap.org/styles/positron` and `/dark`. Copy MapLibre with `npm pack maplibre-gl@6.23.1` and record the version in `vendor/maplibre/README.md`. The drawn map is SVG with a Mercator projection. Chromium needs `--use-angle=swiftshader --enable-unsafe-swiftshader`.
- [ ] **Step 4:** PASS. Also load the real map once and look at the picture.
- [ ] **Step 5: Commit.**

### Task 11: Plan, Cities

**Files:** Create `js/ui/cities.js`, `js/ui/drag.js`, `js/services/routes.js`, `tests/unit/routes.test.mjs`. Modify `tests/screens.mjs`

**Interfaces — Produces:**
- `sortable(listEl, {handle, onDrop(id, index, zoneId), zones?})`: starts at once on the handle, scrolls near the edges, cancels on Escape
- `zoneOf(lat, lon, opts): Promise<string>` (Open-Meteo `timezone=auto`); `rateOf(from, to, opts): Promise<{rate, date}>`; `route(mode, a, b, opts): Promise<{mins, km}>` (Valhalla `pedestrian`, `bicycle`, `auto`)
- `openStayForm(cityId)`, `openCitySearch({title, onPick})`

- [ ] **Step 1: Write the failing tests**

```
unit: Valhalla 1859.9 s gives 30 min and 2.5 km; a missing trip gives ServiceError 'bad'; Frankfurter JPY to THB gives 0.20938 and its date
cities: + on Tokyo: Kyoto's dates move by a day and the toast names the booked hotel
cities: − at one night opens "Hakone has only one night" with the three choices and texts of the design; the first city has only two
cities: "Make it a day trip from Tokyo" keeps the end date, 8 April
cities: Add city, Add day trip (choose town, then day)
cities: drag Kyoto above Hakone; then the same with Move earlier in the city's menu
cities: Stay form: Cancel changes nothing; Save shows the hotel; closing with typing asks
cities: a stay over 3 km further from the next day's first stop says so
cities: offline, Add city offers "Add it myself"
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement** to match the Cities and Nights screens. A new city's time zone is asked in the background and tried again when online.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit.**

### Task 12: Plan, Days and the place panel

**Files:** Create `js/ui/days.js`, `js/ui/place.js`. Modify `tests/screens.mjs`

**Interfaces — Consumes:** `DayPlan`, `sortable`, `createMap`. **Produces:** `openPlace(itemId)`.

- [ ] **Step 1: Write the failing tests**

```
days: Day 1 shows 09:00, 10:45, 12:40, 16:40, "Travelling 1 h 20 min · Free 2 h 5 min", and the free time row
days: changing day changes list and map together
days: drag Yanaka Ginza above Ueno Park renumbers list and map; drop on the "Day 2" chip moves it there
place: + on Stay for adds 15 min and later times move; the locked 16:40 does not
place: making the day too long shows "You would arrive at 17:05, 25 min late" in words
place: 10 minutes early shows "Only 10 min to spare"
place: Lock this time asks for the time, filled with the current arrival
place: Not needed, Not booked, Booked; Price form in another currency shows the baht amount; offline asks for the rate
place: the local name shows under the name when it is known
place: Move earlier, Move later, Move to Ideas, Remove, each with Undo; first place has no Move earlier
days: after an Unknown journey, times say "about"
days: day start time and notes can be changed; an empty day says "Nothing planned yet" with Add place
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement** to match the Days, Place and Edit screens.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit.**

### Task 13: How to travel, and ticket details

**Files:** Create `js/ui/travel.js`, `js/services/maplinks.js`, `tests/unit/maplinks.test.mjs`. Modify `js/app.js`, `tests/screens.mjs`

**Interfaces — Produces:** `openTravel(from:Ref, to:Ref)`; `googleRoute(a, b, mode)`, `appleRoute(a, b, mode)`, `googlePlace(p)`, `applePlace(p)`, each returning a URL string.

Google: `https://www.google.com/maps/dir/?api=1&origin=&destination=&travelmode=` (`transit`, `driving`, `bicycling`, `walking`; motorbike uses `driving`; airplane sends no mode). Apple: `https://maps.apple.com/?saddr=&daddr=&dirflg=` (`r`, `d`, `w`; bicycle, motorbike and airplane send none).

- [ ] **Step 1: Write the failing tests**

```
unit: the four links for Senso-ji to Ueno Park by train and on foot, exact strings; a name with & and Thai letters is encoded
travel: seven ways, each with minutes and its label; Bus over 30 km and Airplane say "Unknown" and "Check a map"
travel: choosing Walk changes later times; own minutes 22 shows "You entered" and survives a new route answer
travel: opening the panel asks Valhalla once for walk, bicycle and car, saves the answers, and the times then stay offline
travel: ticket form has Save and Cancel; 18:00 to 20:00 fixes the journey; an arrival before departure is refused in words
travel: opens from the line between two places, between two cities, and from Getting there and Getting home
travel: a flight Bangkok 23:55 to Tokyo 08:05 next day shows on both days
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.** Ticket times are typed in the local time of each end, and the form says which.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit.**

### Task 14: Explore and Ideas

**Files:** Create `js/ui/explore.js`, `js/ui/ideas.js`. Modify `js/services/places.js`, `tests/unit/places.test.mjs`, `tests/screens.mjs`

**Interfaces — Produces:** `search(q, near, opts): Promise<{places, from}>`, `nearby(at, opts): Promise<{places, partial:bool}>`, `SEARCH_ORDER = ['photon', 'wikipedia']`.

If the owner's results from Task 1 show that Photon fails on the iPhone, change `SEARCH_ORDER` to `['wikipedia']`. If Overpass fails there, remove it from `nearby`. Nothing else changes.

- [ ] **Step 1: Write the failing tests**

```
unit: Photon down gives Wikipedia's answer; both down throws 'down'
unit: nearby merges the same place from two sources (names equal ignoring accents and case, or under 80 m with one name inside the other) into one with both names
unit: nearby with one source down returns the other with partial true
explore: list numbers match map numbers; distance is from the nearest place on the open day
explore: All, Indoors, Nature, Food filter list and map together
explore: Add to Day 1 adds it and says so; Save to Ideas becomes Saved
explore: Review Focus 4: type "Ue", then "Ueno Zoo"; the answer to "Ue" arrives last and is not shown
explore: waits 400 ms after typing; one request for "Ueno Zoo"
explore: both down shows "Search isn't answering." with Try again and Add it myself
explore: Add it myself: name, move the map under a pin, Save; offline it uses the city's position and says so
explore: loading shows grey shapes
ideas: Add to Day, Remove with Undo, Recently viewed keeps the last 20 of this trip on this device, Save, Find more places
ideas: a trip with no city says "Add a city first"
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement** to match the Explore and Ideas screens.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit.**

### Task 15: Overview, costs, menu, backup and earlier versions

**Files:** Create `js/ui/overview.js`. Modify `js/ui/settings.js`, `js/ui/trips.js`, `tests/screens.mjs`

- [ ] **Step 1: Write the failing tests**

```
overview: map with one colour per city; range, "7 days, 3 cities", "about ฿…", "… items not priced"
overview: a city on the map opens its first day; a day row opens that day
overview: Add cost in yen shows baht; the total, budget bar and what is left change; over budget is said in words
menu: Start trip early, Back up or send, Notes, Duplicate, Rename, Change first day, Delete. No Calendar (Release 2)
menu: Change first day lists each booking that no longer fits, with its date and the new one, before Save
backup: uses the share sheet when files can be shared, otherwise downloads "Japan Spring 2026-12-26.json"
backup: the reminder line shows after 7 days with changes, and goes after a backup; cancelling the share sheet does not count
restore: a damaged and a newer file say "This file can't be opened" with the reason; nothing changes
restore: the same trip shows both dates, then Replace (old one is in Earlier versions) or Keep both (new IDs)
versions: Settings lists copies with time and reason; opening one restores it as one step that can be undone; a deleted trip can come back
storage: over 80% full shows a warning and what takes the most room
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement** to match the Overview screen.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit.**

### Task 16: Home Screen and offline copy

**Files:** Create `sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `tests/offline.mjs`. Modify `index.html`, `js/app.js`

`sw.js` keeps every file of the app in the cache `friendly-planner-<APP_VERSION>`, answers its own files from there while ignoring everything after `?`, and leaves other addresses alone. A test compares its file list with the files on disk, leaving out `check.*`, tests and documents. A new version waits until the owner taps Update on "A new version is ready."

- [ ] **Step 1: Write the failing tests** in `tests/offline.mjs`

```
the sample trip opens, can be edited and is saved with the network off, on a first visit that lasted only until the copy was ready
all other caches deleted by someone else, then opened online: the copy is repaired, and works offline again
updating deletes only older friendly-planner-* caches; a cache named frameroll-cache-v1 is still there
an update does not change the page until Update is tapped
in a browser tab the first page shows how to add to the Home Screen, with "Continue here anyway"; not when opened from the Home Screen
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.** Add-to-Home-Screen steps in words: tap Share, then Add to Home Screen. The icon is a simple mountain and sun in the app's colours, drawn as SVG and saved as PNG with Playwright.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit.**

### Task 17: iPad layout, dark mode, large text, VoiceOver

**Files:** Modify `style.css`, `js/ui/*.js`, `tests/screens.mjs`

- [ ] **Step 1: Write the failing tests**

```
ipad sideways: plan on the left, map always on the right, tabs at the top; upright: map above, wider cards
every screen, light and dark: text contrast at least 4.5 to 1 (3 to 1 for large text)
every screen at 200% text size: nothing cut off, no sideways scrolling
every screen by keyboard: each action can be reached and used without dragging; the focus ring is visible
reduced motion: panels appear without sliding
rows read as one sentence, for example "Stop 2, Ueno Park, 10:45, 1 h 30 min"
```

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.** Sideways means at least 900 px wide.
- [ ] **Step 4:** Run phone and ipad. PASS. Compare each screenshot with the design screens.
- [ ] **Step 5: Commit.**

### Task 18: The whole trip, and handing over

**Files:** Create `tests/whole-trip.mjs`. Delete `check.html`, `check.js`. Modify `README.md`, `PROJECT.md`, `CHANGELOG.md`

- [ ] **Step 1: Write the test for "Done when".** On the phone size, by tapping only: make the sample trip from nothing, with a flight there, three stays and one locked ticket. Save the backup. In a separate iPad browser with its own storage, load the app, restore the file, switch the network off, reload. The text of Overview, Cities and every day is equal on both.
- [ ] **Step 2:** Run it and fix what it finds, each fix with its own test in the owning file.
- [ ] **Step 3:** Run everything: `npm test`, `node tests/store.mjs`, `node tests/screens.mjs phone`, `node tests/screens.mjs ipad`, `node tests/offline.mjs`, `node tests/whole-trip.mjs`. Expected: no failures.
- [ ] **Step 4:** Remove the service test page once the owner's results are in. Write the changelog for 1.0.0, and in the README how to install, back up and move to iPad.
- [ ] **Step 5:** Push and open a draft pull request. It lists what only a real iPhone can show: adding to the Home Screen, offline after closing, sending the backup by AirDrop, dragging, VoiceOver.

### Task 19: Frameroll stops deleting the planner's offline copy

**Repository:** `chanatipmpbghub/Jsttstngapp`. Independent of the other tasks; finish it before the owner uses the planner for a real trip.

**Files:** Modify `sw.js`, `app.js` (`APP_VERSION` 7.7.0 to 7.7.1), `CHANGELOG.md`. Create `tests/cache.mjs`. Remove `docs/superpowers/specs/2026-12-26-friendly-planner-design.md` if the working branch still has it.

- [ ] **Step 1: Write the failing test.** Make caches `friendly-planner-1.0.0`, `frameroll-cache-v0` and `other`; install Frameroll's worker. Afterwards `friendly-planner-1.0.0` and `other` remain and `frameroll-cache-v0` is gone. With the network off, Frameroll still opens.
- [ ] **Step 2:** Run `node tests/cache.mjs`. Expected: FAIL, `friendly-planner-1.0.0` is gone.
- [ ] **Step 3:** In `activate`, change the filter to `x.startsWith('frameroll-') && x !== C`.
- [ ] **Step 4:** Run `node tests/cache.mjs`, `node tests/smoke.mjs phone` and `node tests/smoke.mjs ipad`. Expected: PASS.
- [ ] **Step 5:** Serve both apps from one address in two folders. Update each in turn; both still open offline.
- [ ] **Step 6:** Commit, push, open a draft pull request into `main`.
