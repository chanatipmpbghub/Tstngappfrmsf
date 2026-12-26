# Working on Friendly Planner

- Read `PROJECT.md` first, then the design in `docs/superpowers/specs/`. The design was approved by the owner: ask before changing what it promises.
- Run `tests/all.sh` before pushing: every test, side by side, in about a minute. `tests/all.sh --only=words` runs only the screen tests with these words in their name.
- Raise `APP_VERSION` in `js/version.js` and `VERSION` in `sw.js` and add a `CHANGELOG.md` entry for each release.
- When a change is finished, tested and pushed, open a pull request into `main` and merge it, both without asking (the owner gave standing permission, also for future work). Only merge when `tests/all.sh` passes and the pull request is this session's own; otherwise leave it open and say why. Merging publishes the app, so tell the owner afterwards what is live.
- Never harm the owner's other app (momento, repository `Jsttstngapp`). Both live on one web address and share its storage. Every database, cache, lock, channel and `localStorage` name here starts with `friendly-planner`; never delete or list-and-clear anything else, never ask for the whole address in the service worker, and never change the other repository as part of work on this one. The test "nothing that another app saved is touched" guards this: extend it when the app starts to save in a new way.
