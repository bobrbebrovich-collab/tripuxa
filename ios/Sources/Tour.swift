#if DEBUG_TOUR
import SwiftUI

/// Только в сборке для симулятора: открывает нужный экран, чтобы снять его. На телефон этот код не попадает.
@MainActor enum Tour {
    static var angle: Double? { ProcessInfo.processInfo.environment["ANGLE"].flatMap(Double.init) }
    static func run(_ app: AppModel) {
        let env = ProcessInfo.processInfo.environment
        if let theme = env["THEME"] { app.theme = theme }
        app.lang = env["LANGUAGE_CODE"] ?? "ru"
        app.currency = "RUB"
        UIView.setAnimationsEnabled(false)
        Task {
            await app.loadHome()
            guard let to = (app.destinations.first { $0.id == "istanbul" } ?? app.destinations.first)?.place else { return }
            let moscow = try? await API.get("/search?q=%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0", as: HitList.self).hits.compactMap(\.place).first { !($0.iata ?? "").isEmpty }
            if let moscow { app.home = moscow }
            let a = Day.add(Day.today, 21), b = Day.add(Day.today, 26)
            switch env["TOUR"] {
            case "place": app.homePath = [.place(to.id)]
            case "flights": app.homePath = [.flights(to)]
            case "tickets": app.homePath = [.flightResults(FlightQuery(from: app.home ?? to, to: to, depart: a, back: b, people: 2))]
            case "stays": app.homePath = [.stayResults(StayQuery(place: to, checkin: a, checkout: b, people: 2))]
            case "food", "dish", "build": app.homePath = [.explore(to, "food")]
            case "sights": app.homePath = [.explore(to, "sights")]
            case "transport": app.homePath = [.transport(to)]
            case "planner": app.homePath = [.planner(to)]
            case "trips": app.tab = .trips
            case "trip", "item": app.openTrip("demo")
            case "wallet", "pay", "topup", "swap", "op": app.tab = .wallet
            case "profile": app.tab = .profile
            default: break
            }
        }
    }
}
extension View {
    /// Открывает шторку экрана, если снимаем именно её.
    func tour(_ name: String, _ run: @escaping @MainActor () async -> Void) -> some View {
        task { guard ProcessInfo.processInfo.environment["TOUR"] == name else { return }; try? await Task.sleep(for: .seconds(4)); await run() }
    }
}
#else
import SwiftUI
extension View { func tour(_ name: String, _ run: @escaping @MainActor () async -> Void) -> some View { self } }
#endif
