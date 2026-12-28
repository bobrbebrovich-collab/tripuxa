#!/bin/bash
# Открывает каждый экран в симуляторе и снимает его. Падение приложения считается ошибкой.
set -uo pipefail
OUT="${1:-/tmp/result}"; cd "$(dirname "$0")"; mkdir -p "$OUT"
ID=$(xcrun simctl list devices available | grep -E 'iPhone 1[67] Pro \(' | tail -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" -b >/dev/null
xcrun simctl status_bar "$ID" override --time 9:41 --batteryState charged --batteryLevel 100
xcrun simctl install "$ID" out/sim/Tripuxa.app
FAIL=0
shot() { # экран тема угол
  local name="$1-$2${3:+-$3}" t=0
  xcrun simctl terminate "$ID" app.tripuxa 2>/dev/null
  SIMCTL_CHILD_TOUR="$1" SIMCTL_CHILD_THEME="$2" SIMCTL_CHILD_ANGLE="${3:-}" xcrun simctl launch "$ID" app.tripuxa >/dev/null
  sleep "${WAIT:-11}"
  xcrun simctl io "$ID" screenshot --type=jpeg "$OUT/$name.jpg" 2>/dev/null
  xcrun simctl spawn "$ID" launchctl list > /tmp/apps.txt
  if grep -q app.tripuxa /tmp/apps.txt; then echo "$name: работает"; else echo "$name: УПАЛО"; FAIL=1; fi
}
WAIT=60 shot home light
for s in home place flights food trip search dish build item pay topup swap op; do shot $s light; done
shot wallet light 48; shot wallet light 180; shot dish light 40; shot wallet dark 80; shot pay dark; shot place dark
xcrun simctl spawn "$ID" log show --last 12m --style compact --predicate 'process == "Tripuxa" AND eventMessage CONTAINS "Tripuxa"' 2>/dev/null | grep -E 'Tripuxa( core)?: ' | head -40
find ~/Library/Logs/DiagnosticReports -name 'Tripuxa*' -exec cp {} "$OUT/" \; 2>/dev/null
exit $FAIL
