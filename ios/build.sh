#!/bin/bash
# Собирает приложение на Mac: bash ios/build.sh phone  → ios/out/Tripuxa.ipa (без подписи)
#                             bash ios/build.sh sim    → ios/out/sim/Tripuxa.app для симулятора
# TRIPUXA_SERVER=https://… подключает настоящий сервер вместо макета данных.
set -euo pipefail
cd "$(dirname "$0")"
KIND="${1:-phone}"
if [ "$KIND" = phone ]; then SDK=iphoneos; TARGET=arm64-apple-ios17.0; EXTRA=(); APP=out/phone/Payload/Tripuxa.app
else SDK=iphonesimulator; TARGET=$(uname -m)-apple-ios17.0-simulator; EXTRA=(-D DEBUG_TOUR); APP=out/sim/Tripuxa.app; fi
rm -rf "$APP"; mkdir -p "$APP/img" "$APP/places" "$APP/dish"
xcrun --sdk $SDK swiftc -swift-version 5 -parse-as-library -O -whole-module-optimization -module-name Tripuxa -target $TARGET -sdk "$(xcrun --sdk $SDK --show-sdk-path)" ${EXTRA[@]+"${EXTRA[@]}"} Sources/*.swift -o "$APP/Tripuxa"
cp Resources/Info.plist Resources/core.js Resources/globe.png Resources/frost.png Resources/icicles.png "$APP/"
cp ../server/data/places/*.json Resources/cities.json "$APP/places/"
cp -R Resources/l10n "$APP/l10n"
cp Resources/dish/* "$APP/dish/"
[ "$KIND" = phone ] || cp Resources/test/menu.png "$APP/"
for f in ../client/public/img/*.webp; do case "$f" in *-s.webp) ;; *) cp "$f" "$APP/img/";; esac; done
xcrun actool Resources/Assets.xcassets --compile "$APP" --platform $SDK --minimum-deployment-target 17.0 --target-device iphone --app-icon AppIcon --output-partial-info-plist out/icon.plist >/dev/null
/usr/libexec/PlistBuddy -c "Merge out/icon.plist" "$APP/Info.plist"
[ -z "${TRIPUXA_SERVER:-}" ] || /usr/libexec/PlistBuddy -c "Set :TripuxaServer $TRIPUXA_SERVER" "$APP/Info.plist"
plutil -lint "$APP/Info.plist"
if [ "$KIND" = phone ]; then (cd out/phone && rm -f ../Tripuxa.ipa && zip -qry ../Tripuxa.ipa Payload); ls -la out/Tripuxa.ipa; else codesign -s - --force "$APP"; fi
