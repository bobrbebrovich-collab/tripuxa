import SwiftUI

@main struct TripuxaApp: App {
    @State private var app = AppModel()
    var body: some Scene { WindowGroup { Root().environment(app) } }
}

enum Tab: Hashable { case home, trips, wallet, profile }

/// Экраны, которые открываются поверх вкладки.
enum Route: Hashable {
    case place(String), flights(Place?), flightResults(FlightQuery), stays(Place?), stayResults(StayQuery)
    case explore(Place?, String), transport(Place?), planner(Place?), trip(String), favorites, about
}

struct Root: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        @Bindable var app = app
        TabView(selection: $app.tab) {
            Stack(path: $app.homePath) { HomeView() }.tabItem { Label(tr("Главная", "Home"), systemImage: "house") }.tag(Tab.home)
            Stack(path: $app.tripsPath) { TripsView() }.tabItem { Label(tr("Поездки", "Trips"), systemImage: "suitcase") }.tag(Tab.trips)
            Stack(path: $app.walletPath) { WalletView() }.tabItem { Label(tr("Кошелёк", "Wallet"), systemImage: "creditcard") }.tag(Tab.wallet)
            Stack(path: $app.profilePath) { ProfileView() }.tabItem { Label(tr("Профиль", "Profile"), systemImage: "person") }.tag(Tab.profile)
        }
        .id(app.lang)
        .tint(.accent)
        .environment(\.locale, locale)
        .preferredColorScheme(app.theme == "light" ? .light : app.theme == "dark" ? .dark : nil)
        .overlay(alignment: .bottom) { ToastView() }
        .task { await app.start() }
    }
}

struct Stack<Content: View>: View {
    @Binding var path: [Route]
    @ViewBuilder let content: Content
    var body: some View {
        NavigationStack(path: $path) {
            content.navigationDestination(for: Route.self) { route in
                switch route {
                case .place(let id): PlaceView(id: id)
                case .flights(let to): FlightsView(to: to)
                case .flightResults(let q): FlightResultsView(query: q)
                case .stays(let place): StaysView(place: place)
                case .stayResults(let q): StayResultsView(query: q)
                case .explore(let place, let kind): ExploreView(place: place, kind: kind)
                case .transport(let place): TransportView(place: place)
                case .planner(let place): PlannerView(place: place)
                case .trip(let id): TripView(id: id)
                case .favorites: FavoritesView()
                case .about: AboutView()
                }
            }
        }
    }
}

struct Toast: Equatable { let id = UUID(); let text: String }
struct ToastView: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        ZStack {
            if let toast = app.toast {
                Text(toast.text).font(.subheadline.weight(.medium)).multilineTextAlignment(.center)
                    .foregroundStyle(Color(uiColor: .systemBackground)).padding(.horizontal, 18).padding(.vertical, 12)
                    .background(Color.primary, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .padding(.horizontal, 30).padding(.bottom, 70)
                    .transition(.move(edge: .bottom).combined(with: .opacity)).id(toast.id)
                    .accessibilityAddTraits(.isStaticText)
            }
        }
        .animation(.spring(duration: 0.35), value: app.toast).allowsHitTesting(false)
        .task(id: app.toast?.id) {
            guard let id = app.toast?.id else { return }
            try? await Task.sleep(for: .seconds(2.6))
            if app.toast?.id == id { app.toast = nil }
        }
    }
}

/// Всё, что общее для экранов: настройки, поездки, кошелёк и черновик поиска.
@MainActor @Observable final class AppModel {
    var tab = Tab.home
    var homePath: [Route] = []
    var tripsPath: [Route] = []
    var walletPath: [Route] = []
    var profilePath: [Route] = []
    var toast: Toast?
    var trips: [Trip] = []
    var tripsLoaded = false
    var wallet: WalletState?
    var rates: [String: Double] = [:]
    var destinations: [Destination] = []
    var favorites: [Favorite] = []
    var me: Me?
    var failed = false
    // Черновик поиска общий для билетов, жилья и маршрута
    var start = Calendar.current.date(byAdding: .day, value: 21, to: .now)!
    var end = Calendar.current.date(byAdding: .day, value: 26, to: .now)!
    var people = 2

    var lang: String { didSet { save("lang", lang); Prefs.lang = lang } }
    var currency: String { didSet { save("currency", currency); Prefs.currency = currency } }
    var theme: String { didSet { save("theme", theme) } }
    var home: Place? { didSet { UserDefaults.standard.set(home.flatMap { try? JSONEncoder().encode($0) }, forKey: "home") } }

    init() {
        let d = UserDefaults.standard, ru = Locale.preferredLanguages.first?.hasPrefix("ru") ?? true
        lang = d.string(forKey: "lang") ?? (ru ? "ru" : "en")
        currency = d.string(forKey: "currency") ?? (ru ? "RUB" : "USD")
        theme = d.string(forKey: "theme") ?? "auto"
        home = d.data(forKey: "home").flatMap { try? JSONDecoder().decode(Place.self, from: $0) }
        Prefs.lang = lang
        Prefs.currency = currency
    }
    private func save(_ key: String, _ value: String) { UserDefaults.standard.set(value, forKey: key) }

    func start() async {
        #if DEBUG_TOUR
        Tour.run(self)
        #endif
        await loadHome()
        await loadTrips()
        await loadWallet()
        favorites = (try? await API.get("/favorites", as: FavoriteList.self))?.favorites ?? []
        rates = (try? await API.get("/rates", as: RateList.self))?.rates ?? [:]
        if API.live { me = (try? await API.get("/me", as: MeBox.self))?.user }
    }
    func loadHome() async {
        failed = false
        do { destinations = try await API.get("/destinations", as: DestinationList.self).destinations } catch { failed = destinations.isEmpty }
    }
    func loadTrips() async {
        if let list = try? await API.get("/trips", as: TripList.self) { trips = list.trips }
        tripsLoaded = true
    }
    func loadWallet() async { if let w = try? await API.get("/wallet", as: WalletState.self) { wallet = w } }

    func say(_ text: String) { toast = Toast(text: text) }
    func say(_ error: Error) { say(errorText(error)); Haptic.bad() }

    func open(_ route: Route) {
        switch tab {
        case .home: homePath.append(route)
        case .trips: tripsPath.append(route)
        case .wallet: walletPath.append(route)
        case .profile: profilePath.append(route)
        }
    }
    func openTrip(_ id: String) { tab = .trips; tripsPath = [.trip(id)] }

    var nextTrip: Trip? { let d = Day.today; return trips.first { $0.start_date != nil && ($0.end_date ?? $0.start_date!) >= d } ?? trips.first { $0.start_date == nil } }
    var currentTrip: Trip? { let d = Day.today; return trips.first { ($0.start_date ?? "9") <= d && d <= ($0.end_date ?? "") } }

    @discardableResult func createTrip(place: Place, title: String? = nil, start: String?, end: String?, people: Int, budget: Double? = nil, items: [JSON] = []) async throws -> Trip {
        let body: JSON = ["title": title ?? place.name.s, "place": place.ref, "start_date": start.orNull, "end_date": end.orNull, "travelers": people, "budget": budget.orNull, "currency": currency, "items": items]
        let trip = try await API.call("POST", "/trips", body, as: TripBox.self).trip
        await loadTrips()
        return trip
    }
    func add(_ items: [JSON], to trip: Trip) async throws {
        _ = try await API.call("POST", "/trips/\(trip.id)/items", ["items": items], as: TripBox.self)
        await loadTrips()
    }
    func like(_ place: Place, country: String) {
        let key = "place:\(place.id)", on = favorites.contains { $0.key == key }
        Haptic.tap()
        Task {
            do {
                let data: JSON = ["type": "place", "title": place.name.s, "sub": country, "photo": place.photo ?? "", "lat": place.lat, "lon": place.lon, "placeId": place.id, "url": "", "kind": ""]
                favorites = try await API.call(on ? "DELETE" : "PUT", "/favorites/\(API.escape(key))", on ? nil : data, as: FavoriteList.self).favorites
            } catch { say(error) }
        }
    }
}
