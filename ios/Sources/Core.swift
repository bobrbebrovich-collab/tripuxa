import Foundation
import JavaScriptCore

typealias JSON = [String: Any]
extension Optional { var orNull: Any { self.map { $0 as Any } ?? NSNull() } }

/// Настройки, которые нужны вне экранов: язык текстов и валюта цен.
enum Prefs {
    nonisolated(unsafe) static var lang = "ru"
    nonisolated(unsafe) static var currency = "RUB"
    nonisolated(unsafe) static var card = "intl"
}
var locale: Locale { L10n.locale(Prefs.lang) }

struct APIError: Error { let code: String }
func errorText(_ e: Error) -> String {
    switch (e as? APIError)?.code {
    case "card_frozen": tr("Карта заморожена. Сначала разморозьте её.", "The card is frozen. Unfreeze it first.")
    case "low_balance": tr("На счёте не хватает денег.", "There is not enough money in the account.")
    case "card_limit": tr("Покупка больше вашего лимита на сегодня.", "This is over your limit for today.")
    case "bad_credentials": tr("Неверная почта или пароль.", "Wrong email or password.")
    case "email_taken": tr("Эта почта уже зарегистрирована.", "This email is already registered.")
    case "rate_limited": tr("Слишком много запросов. Подождите минуту.", "Too many requests. Wait a minute.")
    case "validation": tr("Проверьте введённые данные.", "Check what you entered.")
    case "offline": tr("Нет связи. Проверьте интернет.", "No connection. Check your internet.")
    default: tr("Не получилось. Попробуйте ещё раз.", "That did not work. Try again.")
    }
}

/// Один вход для данных. Если в Info.plist задан TripuxaServer, запросы идут на него.
/// Иначе отвечает встроенное ядро core.js с настоящими местами и отелями. Цен у него нет: их показывает партнёр.
enum API {
    static let server = (Bundle.main.object(forInfoDictionaryKey: "TripuxaServer") as? String).flatMap { $0.isEmpty ? nil : URL(string: $0) }
    static var live: Bool { server != nil }

    static func get<T: Decodable>(_ path: String, as type: T.Type) async throws -> T { try await call("GET", path, nil, as: type) }
    static func call<T: Decodable>(_ method: String, _ path: String, _ body: JSON?, as type: T.Type) async throws -> T {
        let data = try body.map { try JSONSerialization.data(withJSONObject: $0) }
        let (status, reply) = live ? try await remote(method, path, data) : try await Demo.shared.call(method, path, data)
        if status >= 400 { throw APIError(code: (try? JSONDecoder().decode(Failure.self, from: reply))?.error.code ?? "internal") }
        do { return try JSONDecoder().decode(T.self, from: reply) } catch { NSLog("Tripuxa: %@ %@: %@", method, path, String(describing: error)); throw error }
    }
    static func query(_ path: String, _ q: [String: String?]) -> String {
        path + "?" + q.compactMap { k, v in v.map { "\(k)=\(escape($0))" } }.sorted().joined(separator: "&")
    }
    static func escape(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }

    private struct Failure: Decodable { struct Inner: Decodable { let code: String }; let error: Inner }
    private static func remote(_ method: String, _ path: String, _ body: Data?) async throws -> (Int, Data) {
        guard let url = URL(string: server!.absoluteString + "/api" + path) else { throw APIError(code: "validation") }
        var r = URLRequest(url: url, timeoutInterval: 60)
        r.httpMethod = method
        r.httpBody = body
        if body != nil { r.setValue("application/json", forHTTPHeaderField: "content-type") }
        r.setValue(Prefs.lang, forHTTPHeaderField: "x-lang")
        r.setValue(Prefs.currency, forHTTPHeaderField: "x-currency")
        do {
            let (data, response) = try await URLSession.shared.data(for: r)
            return ((response as? HTTPURLResponse)?.statusCode ?? 500, data)
        } catch is URLError { throw APIError(code: "offline") }
    }
}

/// Данные внутри приложения. Работают на своей очереди, экран не ждёт.
final class Demo: @unchecked Sendable {
    static let shared = Demo()
    private let queue = DispatchQueue(label: "tripuxa.core", qos: .userInitiated)
    private var context: JSContext?
    private let file = URL.documentsDirectory.appending(path: "demo.json")

    private func start() -> JSContext? {
        if let context { return context }
        guard let c = JSContext(), let url = Bundle.main.url(forResource: "core", withExtension: "js"), let code = try? String(contentsOf: url, encoding: .utf8) else { return nil }
        let file = self.file
        let load: @convention(block) () -> String? = { try? String(contentsOf: file, encoding: .utf8) }
        let save: @convention(block) (String) -> Void = { try? $0.write(to: file, atomically: true, encoding: .utf8) }
        c.setObject(load, forKeyedSubscript: "nativeLoad" as NSString)
        c.setObject(save, forKeyedSubscript: "nativeSave" as NSString)
        let city: @convention(block) (String) -> String? = { id in Bundle.main.url(forResource: id, withExtension: "json", subdirectory: "places").flatMap { try? String(contentsOf: $0, encoding: .utf8) } }
        c.setObject(city, forKeyedSubscript: "nativeFile" as NSString)
        c.exceptionHandler = { _, e in NSLog("Tripuxa core: %@", e?.toString() ?? "") }
        c.evaluateScript(code)
        context = c
        return c
    }
    func setRates(_ rates: [String: Double]) {
        guard let data = try? JSONSerialization.data(withJSONObject: rates), let text = String(data: data, encoding: .utf8) else { return }
        queue.async { _ = self.start()?.objectForKeyedSubscript("tripuxaRates")?.call(withArguments: [text]) }
    }
    /// Настоящие цены направления. Пишутся в ту же очередь, поэтому следующий запрос их уже видит.
    func setFares(_ route: String, _ json: String) { queue.async { _ = self.start()?.objectForKeyedSubscript("tripuxaFares")?.call(withArguments: [route, json]) } }
    /// Места города, скачанные сейчас: файл из ветки places или ответы Википедии.
    func setRides(_ city: String, _ json: String) { queue.async { _ = self.start()?.objectForKeyedSubscript("tripuxaRides")?.call(withArguments: [city, json]) } }
    func setPlaces(_ id: String, _ json: String) { queue.async { _ = self.start()?.objectForKeyedSubscript("tripuxaPlaces")?.call(withArguments: [id, json]) } }
    func setWiki(_ p: Place, _ json: String) { queue.async { _ = self.start()?.objectForKeyedSubscript("tripuxaWiki")?.call(withArguments: [p.id, p.lat, p.lon, json]) } }
    func call(_ method: String, _ path: String, _ body: Data?) async throws -> (Int, Data) {
        let lang = Prefs.lang, currency = Prefs.currency, text = body.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        return try await withCheckedThrowingContinuation { (next: CheckedContinuation<(Int, Data), Error>) in
            queue.async {
                guard let c = self.start(), let run = c.objectForKeyedSubscript("tripuxa"), !run.isUndefined else { return next.resume(throwing: APIError(code: "internal")) }
                var answer: (Int, Data)?
                let done: @convention(block) (Int, String) -> Void = { answer = ($0, Data($1.utf8)) }
                // Внутри нет таймеров, поэтому к возврату из вызова ответ уже есть
                run.call(withArguments: [method, path, text, lang, currency, unsafeBitCast(done, to: AnyObject.self)])
                if let answer { next.resume(returning: answer) } else { next.resume(throwing: APIError(code: "internal")) }
            }
        }
    }
}

// MARK: - Данные

/// Название на двух языках кода и на языке приложения, если он другой.
struct Txt: Codable, Hashable { let ru: String; let en: String; var my: String? = nil; var ml: String? = nil
    var s: String { Prefs.lang == "ru" ? ru : Prefs.lang != "en" && ml == Prefs.lang ? my ?? en : trText(ru, en) }
}
struct Place: Codable, Hashable, Identifiable {
    let id: String; let name: Txt; let cc: String; let lat: Double; let lon: Double
    var iata: String?; var photo: String?; var wd: String? = nil
    var ref: JSON { ["id": id, "name": ["ru": name.ru, "en": name.en], "cc": cc, "lat": lat, "lon": lon, "iata": iata ?? "", "photo": photo ?? "", "wd": wd ?? ""] }
}
struct Destination: Codable, Identifiable { let place: Place; let country: Txt; let line: Txt; let months: [Int]; let tags: [String]; var id: String { place.id } }
struct DestinationList: Codable { let destinations: [Destination] }
struct Hit: Decodable { let type: String; let place: Place?; let country: Txt? }
struct HitList: Decodable { let hits: [Hit] }
struct Highlight: Codable, Hashable { let name: Txt; let lat: Double; let lon: Double; let kind: String }
struct PlaceInfo: Decodable { let place: Place; let country: Txt; let line: Txt?; let highlights: [Highlight] }
struct Weather: Decodable, Identifiable { let date: String; let max: Double; let min: Double; let symbol: String; var id: String { date } }
struct WeatherList: Decodable { let days: [Weather] }

struct Partner: Codable, Hashable { let name: String; let url: String }
struct Airline: Codable, Hashable { let code: String; let name: String }
struct Offer: Codable, Hashable, Identifiable {
    let id: String; let price: Double?; let currency: String; let airline: Airline; let from: String; let to: String; let departAt: String
    let returnAt: String?; let arriveAt: String?; let returnArriveAt: String?; let transfers: Int; let returnTransfers: Int?; let minutes: Int?; let returnMinutes: Int?; let url: String?
}
struct FlightResult: Decodable { let configured: Bool; let offers: [Offer]; let links: [Partner]; let place: Place?; let demo: Bool?; let exact: Bool?; var near: [Offer]? = nil; var back: [Offer]? = nil; var reach: Bool? = nil }
struct FareDay: Decodable, Hashable { let date: String; let price: Double?; var trips: Int? = nil }
struct FareDays: Decodable { let demo: Bool; let days: [FareDay] }
enum Ride: String, CaseIterable, Hashable { case plane, train, bus
    var name: String { switch self { case .plane: tr("Самолёт", "Plane"); case .train: tr("Поезд", "Train"); case .bus: tr("Автобус", "Bus") } }
    var icon: String { switch self { case .plane: "airplane"; case .train: "tram.fill"; case .bus: "bus.fill" } }
}
/// trip: из какой поездки открыли поиск. Выбранное вернётся в неё.
struct FlightQuery: Hashable { let from: Place; let to: Place; let depart: String; let back: String?; let people: Int; var ride = Ride.plane; var trip: String? = nil; /// Обратная дорога: через сколько дней после выезда.
    var after: Int? = nil }
struct Cheap: Decodable, Identifiable { let to: String; let name: Txt; let price: Double; let departAt: String; let returnAt: String?; var id: String { to } }
struct CheapList: Decodable { let directions: [Cheap] }

struct Stay: Codable, Hashable, Identifiable {
    let id: String; let name: String; let type: String; let lat: Double; let lon: Double; let km: Double; let stars: Double?; let rating: Double?; let reviews: Int?
    let photo: String?; let amenities: [String]; let total: Double?; let currency: String?; let links: [Partner]?
    var nameLocal: String? = nil; var website: String? = nil; var phone: String? = nil; var address: String? = nil; var wd: String? = nil; var demo: Bool? = nil; var email: String? = nil
    var poi: Poi { Poi(id: id, name: name, nameLocal: nameLocal, kind: "hotels", sort: type, lat: lat, lon: lon, km: km, address: address, hours: nil, phone: phone, website: website, cuisine: nil, photo: photo, rating: rating, wd: wd, email: email) }
}
struct StayResult: Decodable { let configured: Bool; let stays: [Stay]; let links: [Partner] }
struct StayQuery: Hashable { let place: Place; let checkin: String; let checkout: String; let people: Int; var trip: String? = nil }

struct Poi: Codable, Hashable, Identifiable {
    let id: String; let name: String; let nameLocal: String?; let kind: String; let sort: String?; let lat: Double; let lon: Double; let km: Double?
    let address: String?; let hours: String?; let phone: String?; let website: String?; let cuisine: [String]?; let photo: String?; let rating: Double?; var wd: String? = nil; var email: String? = nil
    var isFood: Bool { ["food", "cafe", "bar"].contains(kind) }
    var item: JSON { ["kind": isFood ? "food" : "sight", "title": name, "lat": lat, "lon": lon, "address": address ?? "", "photo": photo ?? "", "ref": id] }
}
struct PoiList: Decodable { let items: [Poi] }
struct Line: Decodable, Hashable { let mode: String; let ref: String; let name: String; let color: String? }
struct LineList: Decodable { let lines: [Line]; let stations: [Poi]?; let offices: [Poi]? }
struct CarList: Decodable { let links: [Partner] }

struct Item: Codable, Hashable, Identifiable {
    let id: String; let kind: String; let title: String; let day: Int?; let time: String?; let note: String?; let lat: Double?; let lon: Double?; let address: String?; let cost: Double?; let booked: Bool; let booking_code: String?; let url: String?; let photo: String?; let ref: String?
}
struct Trip: Codable, Hashable, Identifiable {
    let id: String; let title: String; let place: Place; let start_date: String?; let end_date: String?; let travelers: Int; let budget: Double?; let currency: String
    let items: [Item]?; let items_count: Int?; let spent: Double?
}
struct TripList: Decodable { let trips: [Trip] }
struct TripBox: Decodable { let trip: Trip }

struct PlanItem: Decodable, Hashable { let kind: String; let title: String; let day: Int; let time: String; let note: String; let lat: Double; let lon: Double; let ref: String
    var item: JSON { ["kind": kind, "title": title, "day": day, "time": time.isEmpty ? NSNull() : time, "note": note, "lat": lat, "lon": lon, "ref": ref] } }
struct PlanDay: Decodable { let title: String; let items: [PlanItem] }
struct Estimate: Decodable { let currency: String; let total: Double; let perDay: Double }
struct Plan: Decodable { let engine: String; let days: [PlanDay]; let estimate: Estimate; let summary: String }
struct PlanBox: Decodable { let plan: Plan }

struct Favorite: Decodable, Identifiable { struct Info: Decodable { let title: String; let sub: String; let photo: String; let placeId: String; let type: String }; let key: String; let data: Info; var id: String { key } }
struct FavoriteList: Decodable { let favorites: [Favorite] }
struct RateList: Decodable { let rates: [String: Double] }
struct Me: Decodable { let email: String?; let name: String }
struct MeBox: Decodable { let user: Me? }

struct Cash: Decodable, Hashable { let amount: Double; let currency: String }
struct WalletOp: Decodable, Hashable, Identifiable {
    struct TripRef: Decodable, Hashable { let id: String; let title: String }
    let id: String; let kind: String; let currency: String; let amount: Double; let discount: Double; let title: String; let category: String?; let local: Cash?; let trip: TripRef?; let at: String
}
struct Pocket: Decodable, Hashable { let currency: String; let balance: Double }
struct ByCategory: Decodable, Hashable { let category: String; let amount: Double }
struct Month: Decodable, Hashable { let spent: Double; let saved: Double; let by: [ByCategory] }
struct Wallet: Decodable, Hashable { let main: String; let total: Double; let frozen: Bool; let dayLimit: Double?; let spentToday: Double; let tail: String; let pockets: [Pocket]; let month: Month }
struct DiscountOffer: Decodable, Hashable { let category: String; let percent: Double }
struct WalletState: Decodable { let mode: String; let waiting: Bool; let offers: [DiscountOffer]; let wallet: Wallet?; let ops: [WalletOp] }

// MARK: - Форматы

func money(_ n: Double, _ currency: String) -> String { n.formatted(.currency(code: currency).locale(locale).presentation(.narrow).precision(.fractionLength(0))) }
/// Точная сумма: копейки видны, только когда они есть.
func cash(_ n: Double, _ currency: String, sign: Bool = false) -> String {
    let whole = (n * 100).rounded().truncatingRemainder(dividingBy: 100) == 0
    return (sign && n > 0 ? "+" : n < 0 ? "−" : "") + abs(n).formatted(.currency(code: currency).locale(locale).presentation(.narrow).precision(.fractionLength(whole ? 0 : 2)))
}
func currencyName(_ code: String) -> String { let n = locale.localizedString(forCurrencyCode: code) ?? code; return n.prefix(1).uppercased() + n.dropFirst() }
func plural(_ n: Int, _ one: String, _ few: String, _ many: String, _ en: String, _ ens: String) -> String {
    if Prefs.lang != "ru" { return L10n.count(n, en, ens, Prefs.lang) }
    let a = n % 10, b = n % 100
    return "\(n) \(a == 1 && b != 11 ? one : (2...4).contains(a) && !(12...14).contains(b) ? few : many)"
}
func nights(_ n: Int) -> String { plural(n, "ночь", "ночи", "ночей", "night", "nights") }
func daysText(_ n: Int) -> String { plural(n, "день", "дня", "дней", "day", "days") }
func duration(_ m: Int) -> String { m >= 60 ? "\(m / 60) \(tr("ч", "h"))" + (m % 60 > 0 ? " \(m % 60) \(tr("мин", "min"))" : "") : "\(m) \(tr("мин", "min"))" }

/// Даты без времени живут строкой ГГГГ-ММ-ДД и не зависят от часового пояса.
enum Day {
    private static func parts(_ s: String) -> DateComponents { let p = s.prefix(10).split(separator: "-").compactMap { Int($0) }; return p.count == 3 ? DateComponents(year: p[0], month: p[1], day: p[2], hour: 12) : DateComponents() }
    static func date(_ s: String) -> Date { Calendar.current.date(from: parts(s)) ?? .now }
    static func iso(_ d: Date) -> String { let c = Calendar.current.dateComponents([.year, .month, .day], from: d); return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!) }
    static var today: String { iso(.now) }
    static func add(_ s: String, _ n: Int) -> String { iso(Calendar.current.date(byAdding: .day, value: n, to: date(s))!) }
    static func between(_ a: String, _ b: String) -> Int { Calendar.current.dateComponents([.day], from: date(a), to: date(b)).day ?? 0 }
    static func short(_ s: String) -> String { date(s).formatted(.dateTime.day().month(.abbreviated).locale(locale)) }
    static func long(_ s: String) -> String { date(s).formatted(.dateTime.day().month(.wide).weekday(.wide).locale(locale)) }
    static func range(_ a: String?, _ b: String?) -> String { guard let a else { return tr("Без дат", "No dates yet") }; guard let b, b != a else { return short(a) }; return "\(short(a)) – \(short(b))" }
    /// Время из «2027-02-01T18:45:00» как есть: это местное время аэропорта.
    static func time(_ s: String) -> String { String(s.dropFirst(11).prefix(5)) }
    static func moment(_ s: String) -> Date { (try? Date(s, strategy: .iso8601.year().month().day().time(includingFractionalSeconds: true))) ?? (try? Date(s, strategy: .iso8601)) ?? .now }
}
