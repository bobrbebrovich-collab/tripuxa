# Tripuxa для iPhone

Нативное приложение на SwiftUI, iOS 17 и новее, без веб-страниц внутри.

- `Sources/` экраны и логика. `Spin.swift` крутит карту и блюда слоями Core Animation, до 120 кадров в секунду.
- `Resources/core.js` макет данных: тот же, что в веб-макете, собирается командой `npm run ios:core` и работает в JavaScriptCore. Цены, рейсы и отели в нём вымышлены, приложение об этом пишет.
- `build.sh` собирает на Mac с Xcode 26: `bash ios/build.sh phone` кладёт `ios/out/Tripuxa.ipa`, `bash ios/build.sh sim` собирает версию для симулятора.
- `.github/workflows/ios.yml` делает то же на GitHub, снимает экраны в симуляторе и складывает результат в ветку `ios-build`.

Настоящий сервер вместо макета: `TRIPUXA_SERVER=https://ваш-адрес bash ios/build.sh phone`.

IPA выходит без подписи. Подпишите его своим способом (AltStore, Sideloadly) или через аккаунт разработчика Apple.
