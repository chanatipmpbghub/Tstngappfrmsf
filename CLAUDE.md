# Working on Friendly Planner

- Read `PROJECT.md` first, then the design in `docs/superpowers/specs/`. The design was approved by the owner: ask before changing what it promises.
- Run `tests/all.sh` before pushing: every test, side by side, in about a minute. `tests/all.sh --only=words` runs only the screen tests with these words in their name.
- Raise `APP_VERSION` in `js/version.js` and `VERSION` in `sw.js` and add a `CHANGELOG.md` entry for each release.
- When a change is finished, tested and pushed, open a draft pull request into `main`. The owner merges it.
