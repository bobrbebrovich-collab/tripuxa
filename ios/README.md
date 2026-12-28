# Tripuxa для iPhone

Нативное приложение на SwiftUI, iOS 17 и новее, без веб-страниц внутри.

- `Sources/` экраны и логика. `Spin.swift` крутит банковскую карту слоями Core Animation, до 120 кадров в секунду, и наращивает сосульки.
- `Sources/Live.swift` живые данные: курсы (open.er-api.com), погода (api.met.no), Википедия, Карты Apple, фото и часы с сайта заведения, когда человек открывает место.
- `Resources/core.js` данные без сервера, собираются командой `npm run ios:core` из `core/real.ts`. Места, отели, станции и прокат берутся из `server/data/places`, цен и рейсов там нет: их показывает партнёр, человек записывает и сравнивает.
- `Resources/dish/` фото блюд с Wikimedia Commons, страницы авторов в `credits.json`.
- `build.sh` собирает на Mac с Xcode 26: `bash ios/build.sh phone` кладёт `ios/out/Tripuxa.ipa`, `bash ios/build.sh sim` собирает версию для симулятора.
- `.github/workflows/ios.yml` делает то же на GitHub, снимает экраны в симуляторе и складывает результат в ветку `ios-build`.

С сервером (цены билетов и отелей через ключи партнёров, аккаунты): `TRIPUXA_SERVER=https://ваш-адрес bash ios/build.sh phone`.

IPA выходит без подписи. Подпишите его своим способом (AltStore, Sideloadly) или через аккаунт разработчика Apple.

## Цены

- Билеты на самолёт: `scripts/fares.ts` два раза в день берёт цены Aviasales (Travelpayouts Data API) и кладёт их в ветку `prices`, приложение читает файл направления оттуда. Нужен секрет репозитория `TRAVELPAYOUTS_TOKEN` (Settings, Secrets and variables, Actions). В приложение ключ не попадает.
- Пока секрета нет, а также для поездов, автобусов и жилья показываются примеры с пометкой «Демо» (`ios/core/fares.ts`).
