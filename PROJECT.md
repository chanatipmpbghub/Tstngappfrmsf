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
- `js/ui`: one file per screen. Every screen draws from the same calculated view. A form that changes saved things wraps its `onSave` in `guarded()`, so it never overwrites another window.
- A printed time with `tz: null` is local time at a place whose time zone is not known yet. `shift: 1` on a locked time means after midnight, still part of the day before.
- `sw.js` keeps the app for use without internet. Every new file goes in its list; a test checks that.
- `tests/unit` runs in Node. The other tests open the app in Chromium with recorded answers, never the real services. `tests/whole-trip.mjs` is the promise of release 1 from start to end.
- `check.html` is not part of the app. It shows which services answer on the owner's iPhone, and is removed when that is known.

There is no build step and nothing to install. The app shares its web address with the owner's other app (repository `Jsttstngapp`, whose names start with `frameroll-`), so storage and cache names start with `friendly-planner`, and other names are never touched.
