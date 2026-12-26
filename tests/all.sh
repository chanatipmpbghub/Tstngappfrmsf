#!/bin/sh
# Every test, the parts side by side. Shows only what failed.
cd "$(dirname "$0")/.." && mkdir -p shots
rm -f shots/failed shots/*.log
run() { name=$1; shift; "$@" < /dev/null > "shots/$name.log" 2>&1 || { echo "FAILED: $*"; grep -v '^ok' "shots/$name.log" | tail -40; touch shots/failed; }; }
run unit npm test & run store node tests/store.mjs &
run offline node tests/offline.mjs &
run whole node tests/whole-trip.mjs &
run phone node tests/screens.mjs phone "$@" & run ipad node tests/screens.mjs ipad "$@" &
wait
[ ! -e shots/failed ] && echo "All passed: $(cat shots/store.log shots/offline.log shots/whole.log shots/phone.log shots/ipad.log | grep -c '^ok') checks and $(sed -n 's,.* pass ,,p' shots/unit.log) unit tests"
