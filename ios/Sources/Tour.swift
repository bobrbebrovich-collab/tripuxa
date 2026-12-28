#if DEBUG_TOUR
import SwiftUI

/// Только в сборке для симулятора: открывает нужный экран, чтобы снять его. На телефон этот код не попадает.
@MainActor enum Tour {
    static func run(_ app: AppModel) {
        let env = ProcessInfo.processInfo.environment
        if let theme = env["THEME"] { app.theme = theme }
        app.lang = env["LANGUAGE_CODE"] ?? "ru"
        app.currency = "RUB"
        UIView.setAnimationsEnabled(false)
        Task {
            await app.loadHome()
            func place(_ id: String) -> Place { (app.destinations.first { $0.id == id } ?? app.destinations[0]).place }
            let moscow = try? await API.get("/search?q=%D0%9C%D0%BE%D1%81%D0%BA%D0%B2%D0%B0", as: HitList.self).hits.compactMap(\.place).first { !($0.iata ?? "").isEmpty }
            if let moscow { app.home = moscow }
            let to = place("istanbul"), a = Day.add(Day.today, 21), b = Day.add(Day.today, 26)
            switch env["TOUR"] {
            case "place": app.homePath = [.place(to.id)]
            case "flights": app.homePath = [.flights(to)]
            case "tickets": app.homePath = [.flightResults(FlightQuery(from: app.home ?? to, to: to, depart: a, back: b, people: 2))]
            case "stays": app.homePath = [.stayResults(StayQuery(place: to, checkin: a, checkout: b, people: 2))]
            case "food": app.homePath = [.explore(to, "food")]
            case "sights": app.homePath = [.explore(to, "sights")]
            case "transport": app.homePath = [.transport(to)]
            case "planner": app.homePath = [.planner(to)]
            case "trips": app.tab = .trips
            case "trip": app.openTrip("demo")
            case "wallet": app.tab = .wallet
            case "profile": app.tab = .profile
            default: break
            }
        }
    }
}
#endif
