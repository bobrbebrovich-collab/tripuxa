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
  local name="$1-$2${3:+-$3}" t=0 code=ru
  if [ "${1#*@}" != "$1" ]; then code="${1#*@}"; fi
  xcrun simctl terminate "$ID" app.tripuxa 2>/dev/null
  SIMCTL_CHILD_TOUR="${1%%@*}" SIMCTL_CHILD_LANGUAGE_CODE="$code" SIMCTL_CHILD_THEME="$2" SIMCTL_CHILD_ANGLE="${3:-}" xcrun simctl launch "$ID" app.tripuxa >/dev/null
  sleep "${WAIT:-24}"
  xcrun simctl io "$ID" screenshot --type=jpeg "$OUT/$name.jpg" 2>/dev/null
  # Пустой экран запуска весит около 60 КБ: ждём ещё и пишем об этом, чтобы отличить медленный запуск от зависания
  while [ "$(stat -f%z "$OUT/$name.jpg")" -lt 70000 ] && [ $t -lt 4 ]; do
    t=$((t + 1)); echo "$name: пусто, жду ещё 20 с ($t)"; sleep 20
    xcrun simctl io "$ID" screenshot --type=jpeg "$OUT/$name.jpg" 2>/dev/null
  done
  xcrun simctl spawn "$ID" launchctl list > /tmp/apps.txt
  if grep -q app.tripuxa /tmp/apps.txt; then echo "$name: работает"; else echo "$name: УПАЛО"; FAIL=1; fi
}
WAIT=60 shot home light
for s in ${ONLY:-}; do WAIT=60 shot "$s" light; done
if [ "${PART:-1}" = 1 ]; then
  for s in home profile trip trip2 trip3 hotel stays dish review food frozen; do shot $s light; done
  shot frozen dark; shot frozen light 38; shot trip dark
fi
if [ "${PART:-2}" = 2 ]; then
  for s in tickets ticket bus train way map full talk words; do shot $s light; done
  WAIT=100 shot photo light; shot photo dark
fi
if [ "${PART:-3}" = 3 ]; then
  for s in flights saved picked planner sight offline transport phrases place item pay; do shot $s light; done
  shot home dark; shot dish dark; shot wallet light 180
fi
xcrun simctl spawn "$ID" log show --last 20m --style compact --predicate 'process == "Tripuxa" AND eventMessage CONTAINS "Tripuxa"' 2>/dev/null | grep -E 'Tripuxa( core)?: ' | head -40
find ~/Library/Logs/DiagnosticReports -name 'Tripuxa*' -exec cp {} "$OUT/" \; 2>/dev/null
exit $FAIL
