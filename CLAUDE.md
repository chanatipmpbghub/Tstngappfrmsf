# Working on Friendly Planner

- Read `PROJECT.md` first, then the design in `docs/superpowers/specs/`. The design was approved by the owner: ask before changing what it promises.
- Run `npm test` before pushing, and `node tests/screens.mjs phone` and `node tests/screens.mjs ipad` once they exist (they can run at the same time).
- Raise `APP_VERSION` in `js/version.js` and add a `CHANGELOG.md` entry for each release.
- When a change is finished, tested and pushed, open a draft pull request into `main`. The owner merges it.
