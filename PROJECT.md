# Friendly Planner: what matters

**For** one person planning their own trips on an iPhone and an iPad. They are not a programmer, so explain things in plain words.

**What they care about**

1. Planning at home is comfortable, and travelling with it is calm.
2. The plan is never lost.
3. A guess never looks like a fact: travel times say "Estimate", "You entered" or "Unknown".
4. It looks calm and Apple-like.

**How the code is organized**

- `js/model`: the trip record and the only commands that may change it. Pure functions.
- `js/schedule`: turns the record into dates, times, warnings and totals. Pure functions.
- `js/store`: saving on the device, earlier versions, the backup file.
- `js/services`: one small part for each outside service. All requests go through `net.js`.
- Finding places: `places.js` puts Overture Maps, OpenStreetMap (Overpass, Photon) and Wikipedia together. `kinds.js` is the one table of kinds: the words people type in English and Thai, and what each source calls them. `overture.js` reads the squares it needs out of one 20 GB file (through `archive.js`), from the middle outwards, at most 6 MB for one look, and keeps them for 30 days. Only the newest two months of that file exist, so its name is always asked first.
- A name is looked for within 60 km first (`named()` in `places.js`); the rest of the world only on request or when nothing is near, and the map never zooms out to it.
- The map: `map-style.js` is our own look (light and dark) for the free squares of OpenFreeMap. `notable.js` decides which known places show at which zoom, `around.js` reads them for the part on screen. Google's and Apple's own maps need a paid or registered account and a key, so they are only opened by their buttons.
- Explore (`explore.js`) asks one question at a time: a kind or a name, around a city or in the part of the map a hand moved to. The map never moves by itself after a hand moved it.
- `js/ui`: one file per screen. Every screen draws from the same calculated view. A form that changes saved things wraps its `onSave` in `guarded()`, so it never overwrites another window.
- A printed time with `tz: null` is local time at a place whose time zone is not known yet. `shift: 1` on a locked time means after midnight, still part of the day before.
- `sw.js` keeps the app for use without internet. Every new file goes in its list; a test checks that.
- `tests/unit` runs in Node. The other tests open the app in Chromium with recorded answers, never the real services. `tests/whole-trip.mjs` is the promise of release 1 from start to end.
- `check.html` is not part of the app. It shows which services answer on the owner's iPhone, and is removed when that is known.

There is no build step and nothing to install. The app shares its web address with the owner's other app (repository `Jsttstngapp`, whose names start with `frameroll-`), so storage and cache names start with `friendly-planner`, and other names are never touched.
