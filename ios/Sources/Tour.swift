#if DEBUG_TOUR
import SwiftUI

/// Только в сборке для симулятора: открывает нужный экран, чтобы снять его. На телефон этот код не попадает.
@MainActor enum Tour {
    static let env = ProcessInfo.processInfo.environment
    static var angle: Double? { env["ANGLE"].flatMap(Double.init) }
    /// Сколько прошло от запуска процесса до первого экрана: попадает в журнал съёмки.
    private static func logLaunch() {
        var info = kinfo_proc(), size = MemoryLayout<kinfo_proc>.stride, key: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
        guard sysctl(&key, 4, &info, &size, nil, 0) == 0 else { return }
        let t = info.kp_proc.p_un.__p_starttime
        NSLog("Tripuxa: %@ первый экран через %.1f с", env["TOUR"] ?? "", Date().timeIntervalSince1970 - Double(t.tv_sec) - Double(t.tv_usec) / 1e6)
    }
    static func run(_ app: AppModel) {
        logLaunch()
        if let theme = env["THEME"] { app.theme = theme }
        app.lang = env["LANGUAGE_CODE"] ?? "ru"
        app.currency = "RUB"
        app.card = "ru"
        Task {
            await app.loadHome()
            await app.loadTrips()
            guard let to = (app.destinations.first { $0.id == "istanbul" } ?? app.destinations.first)?.place else { return }
            let moscow = try? await API.get("/search?q=%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0", as: HitList.self).hits.compactMap(\.place).first { !($0.iata ?? "").isEmpty }
            if let moscow { app.home = moscow }
            let trip: Trip
            if let t = app.trips.first { trip = t } else {
                app.start = Day.date(Day.add(Day.today, 21))
                guard let t = try? await app.assemble(place: to, days: 4, pace: 1, level: 1, tickets: true, stay: true, move: .transit, picks: [], fill: true) else { return }
                trip = t
            }
            let stays = trip.stays(), name = env["TOUR"] ?? "", q = trip.tickets(from: app.home ?? to)
            func poi(_ kind: String, _ test: (Poi) -> Bool) async -> Poi? { (try? await Live.pois(to, kind))?.first(where: test) }
            UserDefaults.standard.set(name == "full" ? "satellite" : "scheme", forKey: "mapLook")
            switch name {
            case "place": app.homePath = [.place(to.id)]
            case "flights": app.homePath = [.flights(to, .plane)]
            case "tickets", "ticket", "near": app.homePath = [.flightResults(q)]
            case "bus": if let a = app.destinations.first(where: { $0.id == "istanbul" })?.place, let b = app.destinations.first(where: { $0.id == "antalya" })?.place { app.homePath = [.flightResults(FlightQuery(from: a, to: b, depart: q.depart, back: nil, people: 1, ride: .bus))] }
            case "saved": for p in ((try? await Live.pois(to, "food")) ?? []).prefix(3) where !app.saved.contains(where: { $0.id == p.id }) { app.toggle(p, to) }; app.homePath = [.saved]
            case "train": if let a = app.destinations.first(where: { $0.id == "paris" })?.place, let b = app.destinations.first(where: { $0.id == "barcelona" })?.place { app.homePath = [.flightResults(FlightQuery(from: a, to: b, depart: q.depart, back: q.back, people: 1, ride: .train))] }
            case "stays": app.homePath = [.stayResults(stays)]
            case "hotel": if let s = try? await stays.load("RUB").stays.first(where: { $0.website != nil }) { app.homePath = [.stay(s, stays)] }
            case "food", "map", "full": app.homePath = [.explore(to, "food")]
            case "picked": for p in (try? await Live.pois(to, "food"))?.prefix(3) ?? [] where !app.saved.contains(where: { $0.id == p.id }) { app.toggle(p, to) }; app.homePath = [.explore(to, "food")]
            case "sights": app.homePath = [.explore(to, "sights")]
            case "cards": app.homePath = [.cards]
            case "world": if let p = try? await API.get("/search?q=\(API.escape("Белград"))", as: HitList.self).hits.first?.place { app.homePath = [.place(p.id)] }
            case "far": if let p = try? await API.get("/search?q=\(API.escape("Шанхай"))", as: HitList.self).hits.first?.place { app.homePath = [.explore(p, "sights")] }
            case "table": if let p = await poi("food", { $0.phone != nil && $0.email != nil }) { app.homePath = [.poi(p, to)] }
            case "room": if let s = try? await stays.load("RUB").stays.first(where: { $0.phone != nil }) { var free = stays; free.trip = nil; app.homePath = [.stay(s, free)] }
            case "dish", "review": if let p = await poi("food", { $0.website != nil && $0.dishKey != "table" }) { app.homePath = [.poi(p, to)] }
            case "sight": if let p = await poi("sights", { $0.wd != nil && $0.photo != nil }) { app.homePath = [.poi(p, to)] }
            case "way": if let p = await poi("sights", { ($0.km ?? 0) > 1 }) { app.homePath = [.way(p.name, [app.base(to), p.spot])] }
            case "talk", "words", "photo": app.homePath = [.translate(to)]
            case "phrases": app.homePath = [.phrases(to)]
            case "transport": app.homePath = [.transport(to, nil)]
            case "taxi": app.homePath = [.transport(to, trip.id)]
            case "planner": for p in (try? await Live.pois(to, "sights"))?.prefix(3) ?? [] where !app.saved.contains(where: { $0.id == p.id }) { app.toggle(p, to) }; app.homePath = [.planner(to)]
            case "trips": app.tab = .trips
            case "trip", "trip2", "trip3", "item", "offline": app.openTrip(trip.id)
            case "wallet", "frozen", "pay", "topup", "swap", "op": app.tab = .wallet
            case "profile": app.tab = .profile
            case "about": app.homePath = [.about]
            // Сайт партнёра внутри приложения: web-booking, web-ostrovok, web-rome2rio…
            case let web where web.hasPrefix("web-"):
                var links = trip.tickets(from: app.home ?? to, ride: .train).ground
                for card in ["ru", "intl"] { app.card = card; links += (try? await stays.load("RUB"))?.links ?? []; links += (try? await q.load())?.links ?? [] }
                let site = web.dropFirst(4)
                if let l = links.first(where: { $0.url.contains(site) }), let u = URL(string: l.url) { NSLog("Tripuxa: %@", l.url); InApp.open(u) } else { NSLog("Tripuxa: нет ссылки %@", String(site)) }
            default: break
            }
            // Нижняя часть длинных экранов
            if let far = ["trip2": 900.0, "trip3": 2600, "review": 1500][name] { try? await Task.sleep(for: .seconds(7)); scroll(far) }
        }
    }
    private static func scroll(_ y: Double) {
        func find(_ v: UIView) -> [UIScrollView] { (v as? UIScrollView).map { [$0] } ?? v.subviews.flatMap(find) }
        let all = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows).flatMap(find).filter { $0.window != nil && $0.bounds.height > 500 }
        if let s = all.max(by: { $0.contentSize.height < $1.contentSize.height }) { s.setContentOffset(CGPoint(x: 0, y: min(y, max(0, s.contentSize.height - s.bounds.height + 80))), animated: false) }
    }
}
extension View {
    /// Открывает шторку экрана, если снимаем именно её.
    func tour(_ name: String, _ run: @escaping @MainActor () async -> Void) -> some View {
        task { guard Tour.env["TOUR"] == name else { return }; try? await Task.sleep(for: .seconds(4)); await run() }
    }
}
func shows(_ name: String) -> Bool { ProcessInfo.processInfo.environment["TOUR"] == name }
#else
import SwiftUI
func shows(_ name: String) -> Bool { false }
extension View { func tour(_ name: String, _ run: @escaping @MainActor () async -> Void) -> some View { self } }
#endif
