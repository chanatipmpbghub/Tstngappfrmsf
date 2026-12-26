# Friendly Planner

A trip planner for iPhone and iPad that lives on your Home Screen. You name a trip, pick a first day and let it grow: cities, days, places, how you get from one to the next, and what it costs.

- Your trips stay on your device. There is no account.
- It opens without internet. Only search, street maps, routes and exchange rates need it.
- A guess never looks like a fact: a travel time says "Estimate", "You entered" or "Unknown".

## Put it on your Home Screen

1. Open `https://chanatipmpbghub.github.io/friendly-planner/` in Safari.
2. Tap Share. If you don't see it, tap the three dots first.
3. Choose Add to Home Screen.
4. Open Friendly Planner from the Home Screen, and make your trips there. The app on the Home Screen and the page in Safari each keep their own trips.

## Back up, and move a trip to the iPad

Each device keeps its own copy of your trips. They do not update each other, so make changes on one device and send the trip to the other.

1. On the iPhone, open the trip, tap the three dots, then **Back up or send**. Send the file by AirDrop, or save it in Files.
2. On the iPad, open Friendly Planner, then Settings, **Restore from a backup**, and choose the file.

**Back up all trips** in Settings puts every trip in one file. The app also keeps earlier versions of each trip by itself (Settings, **Earlier versions**), but those are on the same device. Only a backup file helps if the device is lost.

## Turning on the web address

Needed once. On GitHub: Settings, Pages, "Deploy from a branch", `main`, `/ (root)`, Save. After a minute or two the address above works.

`https://chanatipmpbghub.github.io/friendly-planner/check.html` tests whether the free map and search services answer on your device. It is not part of the app.

## More

- [The design](docs/superpowers/specs/2026-12-26-friendly-planner-design.md), with what comes in later releases
- [How release 1 was built](docs/superpowers/plans/2026-12-26-release-1-plan-a-trip.md)
- [What changed](CHANGELOG.md)

Maps and places: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data from [OpenStreetMap](https://www.openstreetmap.org/copyright). Places: [Overture Maps](https://overturemaps.org) (© OpenStreetMap contributors, © Overture Maps Foundation), OpenStreetMap and Wikipedia. Exchange rates: Frankfurter. Time zones: Open-Meteo.
