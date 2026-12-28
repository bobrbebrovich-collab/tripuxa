#!/bin/bash
# Открывает каждый экран в симуляторе и снимает его. Падение приложения считается ошибкой.
set -uo pipefail
OUT="${1:-/tmp/result}"; cd "$(dirname "$0")"; mkdir -p "$OUT"
ID=$(xcrun simctl list devices available | grep -E 'iPhone 1[67] Pro \(' | tail -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" -b >/dev/null
xcrun simctl status_bar "$ID" override --time 9:41 --batteryState charged --batteryLevel 100
xcrun simctl install "$ID" out/sim/Tripuxa.app
FAIL=0
shot() { # экран тема
  xcrun simctl terminate "$ID" app.tripuxa 2>/dev/null
  SIMCTL_CHILD_TOUR="$1" SIMCTL_CHILD_THEME="$2" xcrun simctl launch "$ID" app.tripuxa >/dev/null
  sleep "${3:-5}"
  xcrun simctl io "$ID" screenshot --type=jpeg "$OUT/$1-$2.jpg" 2>/dev/null
  if xcrun simctl spawn "$ID" launchctl list | grep -q app.tripuxa; then echo "$1 $2: работает"; else echo "$1 $2: УПАЛО"; FAIL=1; fi
}
shot home light 12
for s in home place flights tickets stays food sights transport planner trips trip wallet profile; do shot $s light; done
for s in home tickets food trip wallet; do shot $s dark; done
xcrun simctl spawn "$ID" log show --last 6m --style compact --predicate 'process == "Tripuxa" AND eventMessage CONTAINS "Tripuxa"' 2>/dev/null | grep -E 'Tripuxa( core)?: ' | head -40
find ~/Library/Logs/DiagnosticReports -name 'Tripuxa*' -exec cp {} "$OUT/" \; 2>/dev/null
exit $FAIL
