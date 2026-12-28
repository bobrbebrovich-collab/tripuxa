import SwiftUI
import MapKit

struct PlaceView: View {
    @Environment(AppModel.self) private var app
    let id: String
    var body: some View {
        Loaded("/places/\(API.escape(id))", as: PlaceInfo.self) { info in PlaceBody(info: info) }.background(Color.page)
    }
}
/// Страница снимка с автором и лицензией.
private func credit(_ photo: String?) -> URL? { photo.flatMap { $0.contains("Special:FilePath/") ? URL(string: $0.replacingOccurrences(of: "Special:FilePath/", with: "File:").components(separatedBy: "?")[0]) : nil } }
private struct PlaceBody: View {
    @Environment(AppModel.self) private var app
    let info: PlaceInfo
    @State private var weather: [Weather] = []
    private var liked: Bool { app.favorites.contains { $0.key == "place:\(info.place.id)" } }
    var body: some View {
        let p = info.place
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                Photo(name: p.photo, size: 1300, icon: "building.2").frame(height: 300).frame(maxWidth: .infinity)
                    .overlay(alignment: .bottomTrailing) { if let u = credit(p.photo) { Button { InApp.open(u) } label: { Text("Wikimedia Commons").font(.caption2).foregroundStyle(.white).padding(.horizontal, 8).padding(.vertical, 4).background(.black.opacity(0.35), in: Capsule()) }.padding(10).accessibilityLabel(tr("Автор фото", "Photo credit")) } }
                VStack(alignment: .leading, spacing: 22) {
                    VStack(alignment: .leading, spacing: 4) { Text(p.name.s).font(.largeTitle.bold()); Text(info.country.s).foregroundStyle(.secondary); if let line = info.line { Text(line.s).padding(.top, 4) } }
                    Group2 {
                        RowButton(icon: "airplane", label: tr("Билеты", "Tickets")) { app.open(.flights(p, .plane)) }; Rule()
                        RowButton(icon: "bed.double", label: tr("Жильё", "Stays")) { app.open(.stays(p)) }; Rule()
                        RowButton(icon: "fork.knife", label: tr("Рестораны", "Food")) { app.open(.explore(p, "food")) }; Rule()
                        RowButton(icon: "building.columns", label: tr("Места", "Sights")) { app.open(.explore(p, "sights")) }; Rule()
                        RowButton(icon: "tram", label: tr("Транспорт", "Transport")) { app.open(.transport(p, nil)) }
                    }
                    if let s = PayCard.of(app.card).hint(p.cc) { Group2 { RowButton(icon: "creditcard.trianglebadge.exclamationmark", label: s) { app.open(.cards) } } }
                    if PHRASES[LANGUAGE[p.cc] ?? ""] != nil { Group2 { RowButton(icon: "character.bubble", label: tr("Разговорник", "Phrasebook")) { app.open(.phrases(p)) } } }
                    if !weather.isEmpty {
                        Heading(tr("Погода", "Weather"))
                        ScrollView(.horizontal) { HStack(spacing: 18) { ForEach(weather) { w in VStack(spacing: 7) { Text(Day.short(w.date)).font(.caption).foregroundStyle(.secondary); Image(systemName: w.icon).font(.title3).foregroundStyle(Color.accent).frame(height: 26); Text("\(Int(w.max.rounded()))°").fontWeight(.semibold).monospacedDigit(); Text("\(Int(w.min.rounded()))°").font(.footnote).foregroundStyle(.secondary).monospacedDigit() } } } }.scrollIndicators(.hidden)
                        Note(tr("Прогноз MET Norway", "Forecast by MET Norway"))
                    }
                    if !info.highlights.isEmpty {
                        Heading(tr("Что посмотреть", "What to see"))
                        Group2 { ForEach(info.highlights, id: \.self) { h in RowButton(icon: h.kind == "food" ? "fork.knife" : h.kind == "nature" ? "leaf" : "mappin", label: h.name.s) { app.open(.poi(h.poi, p)) }; if h != info.highlights.last { Rule() } } }
                    }
                }.padding(.horizontal, 20).padding(.bottom, 24)
            }
        }
        .ignoresSafeArea(edges: .top)
        .safeAreaInset(edge: .bottom) { BigButton(title: tr("Собрать поездку", "Build a trip")) { app.open(.planner(p)) }.padding(.horizontal, 20).padding(.vertical, 10) }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { app.like(p, country: info.country.s) } label: { Image(systemName: liked ? "heart.fill" : "heart") }.accessibilityLabel(tr("В избранное", "Favourite")) } }
        .navigationBarTitleDisplayMode(.inline)
        .task { await Live.fill(p) }
        .task { weather = API.live ? (try? await API.get("/places/\(API.escape(p.id))/weather", as: WeatherList.self))?.days ?? [] : await Live.weather(p) }
    }
}
extension Weather { var icon: String { symbol.contains("snow") ? "cloud.snow" : symbol.contains("thunder") ? "cloud.bolt.rain" : symbol.contains("rain") || symbol.contains("sleet") ? "cloud.rain" : symbol.contains("clear") ? "sun.max" : symbol.contains("fair") || symbol.contains("partly") ? "cloud.sun" : "cloud" } }

extension Highlight { var poi: Poi { Poi(id: "h:\(lat),\(lon)", name: name.s, nameLocal: name.en, kind: kind == "sight" ? "sights" : kind, sort: "", lat: lat, lon: lon, km: nil, address: nil, hours: nil, phone: nil, website: nil, cuisine: nil, photo: nil, rating: nil) } }

// MARK: - Рестораны и места

let POI_KINDS: [(id: String, ru: String, en: String)] = [("sights", "Места", "Sights"), ("food", "Рестораны", "Restaurants"), ("cafe", "Кофейни", "Cafés"), ("bar", "Бары", "Bars"), ("nature", "Природа", "Nature"), ("shopping", "Магазины", "Shopping")]
/// Список мест города с загрузкой и ошибкой.
struct PoiLoader<Content: View>: View {
    let place: Place, kind: String
    @ViewBuilder let content: ([Poi]) -> Content
    @State private var items: [Poi]?
    @State private var failed = false
    var body: some View {
        ZStack {
            if let items { if items.isEmpty { Blank(icon: "mappin.slash", title: tr("Здесь пока пусто", "Nothing here yet")) } else { content(items) } }
            else if failed { Retry { Task { await load() } } } else { ProgressView().controlSize(.large).frame(maxWidth: .infinity, minHeight: 240) }
        }.task(id: place.id + kind) { items = nil; await load(); if let items { await Shots.ahead(items.prefix(16)) } }
    }
    private func load() async { failed = false; do { let r = try await Live.pois(place, kind); if !Task.isCancelled { items = r } } catch { failed = !Task.isCancelled } }
}
struct ExploreView: View {
    @Environment(AppModel.self) private var app
    @State var place: Place?
    @State var kind: String
    @State private var choose = false
    @State private var map = false
    @State private var full = false
    init(place: Place?, kind: String) { _place = State(initialValue: place); _kind = State(initialValue: kind) }
    var body: some View {
        ZStack {
            if let place {
                let mine = app.saved(in: place)
                PoiLoader(place: place, kind: kind) { items in
                    if map { PoiMap(place: place, items: items, full: $full) }
                    else { Page(gap: 0) { ForEach(items) { p in PoiRow(poi: p, on: mine.contains(p), toggle: { app.toggle(p, place) }) { app.open(.poi(p, place)) }.task { if let i = items.firstIndex(of: p), i % 4 == 0 { await Shots.ahead(items[min(i + 4, items.count)..<min(i + 12, items.count)]) } }; Divider().padding(.leading, 114) } } }
                }
                .safeAreaInset(edge: .top) { ChipRow(options: POI_KINDS.map { (id: $0.id, label: trText($0.ru, $0.en)) }, on: { $0 == kind }) { kind = $0 }.padding(.horizontal, 20).shadow(color: .black.opacity(0.1), radius: 8, y: 2).padding(.vertical, 8).frame(height: full ? 0 : nil).clipped() }
                .toolbar(full ? .hidden : .visible, for: .navigationBar, .tabBar)
                .onChange(of: map) { if !map { full = false } }
                .tour("map") { map = true }
                .tour("full") { map = true; full = true }
            } else { PlaceChooser(place: $place) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.page)
        .screen(place?.name.s ?? tr("Места", "Places"))
        .toolbar { if place != nil { ToolbarItemGroup(placement: .topBarTrailing) {
            Button { withAnimation(.snappy) { map.toggle() } } label: { Image(systemName: map ? "list.bullet" : "map") }.accessibilityLabel(map ? tr("Список", "List") : tr("Карта", "Map"))
            Button { choose = true } label: { Image(systemName: "magnifyingglass") }.accessibilityLabel(tr("Сменить город", "Change city"))
        } } }
        .sheet(isPresented: $choose) { PlacePicker(title: tr("Выберите город", "Choose a city")) { place = $0 } }
    }
}
/// Экран без города: сразу предлагает популярные.
struct PlaceChooser: View {
    @Environment(AppModel.self) private var app
    @Binding var place: Place?
    @State private var search = false
    var body: some View {
        Page {
            Heading(tr("Выберите город", "Choose a city"))
            BigButton(title: tr("Найти город", "Find a city"), soft: true) { search = true }
            Group2 { ForEach(app.destinations.prefix(10)) { d in RowButton(label: d.place.name.s, value: d.country.s) { place = d.place }; Rule() } }
        }.sheet(isPresented: $search) { PlacePicker(title: tr("Выберите город", "Choose a city")) { place = $0 } }
    }
}
struct PoiRow: View {
    let poi: Poi
    var on = false
    var toggle: (() -> Void)? = nil
    let open: () -> Void
    var body: some View {
        HStack(spacing: 14) {
            Button(action: open) {
                HStack(spacing: 14) {
                    PlacePhoto(poi: poi).frame(width: 100, height: 84).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    VStack(alignment: .leading, spacing: 3) { Text(poi.name).font(.body.weight(.semibold)).foregroundStyle(Color.primary).lineLimit(2); Text(poi.caption).font(.subheadline).foregroundStyle(.secondary).lineLimit(2) }.multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                }.contentShape(Rectangle())
            }.buttonStyle(Press(scale: 0.985))
            if let toggle { Button(action: toggle) { Image(systemName: on ? "bookmark.fill" : "bookmark").font(.system(size: 21, weight: .medium)).foregroundStyle(Color.accent).contentTransition(.symbolEffect(.replace)).frame(width: 44, height: 44) }.accessibilityLabel(tr("Сохранить", "Save")).accessibilityAddTraits(on ? .isSelected : []) }
        }.padding(.vertical, 10)
    }
}
private let CUISINE: [String: (String, String)] = ["pizza": ("Пицца", "Pizza"), "pasta": ("Итальянская кухня", "Italian"), "sushi": ("Суши", "Sushi"), "ramen": ("Лапша и супы", "Noodles"), "japanese": ("Японская кухня", "Japanese"), "dumplings": ("Китайская кухня", "Chinese"), "burger": ("Бургеры", "Burgers"), "steak": ("Мясо на гриле", "Grill"), "seafood": ("Морепродукты", "Seafood"), "fish": ("Рыба", "Fish"), "curry": ("Индийская кухня", "Indian"), "padthai": ("Тайская кухня", "Thai"), "nasi": ("Индонезийская кухня", "Indonesian"), "kebab": ("Турецкая кухня", "Turkish"), "hummus": ("Ближневосточная кухня", "Middle Eastern"), "taco": ("Мексиканская кухня", "Mexican"), "french": ("Французская кухня", "French"), "paella": ("Испанская кухня", "Spanish"), "khachapuri": ("Грузинская кухня", "Georgian"), "borscht": ("Русская кухня", "Russian"), "plov": ("Узбекская кухня", "Uzbek"), "khorovats": ("Армянская кухня", "Armenian"), "greek": ("Греческая кухня", "Greek"), "portuguese": ("Португальская кухня", "Portuguese"), "czech": ("Чешская кухня", "Czech"), "tagine": ("Марокканская кухня", "Moroccan"), "salad": ("Вегетарианская кухня", "Vegetarian"), "breakfast": ("Завтраки", "Breakfast")]
extension Poi {
    var distance: String { guard let km else { return "" }; return km < 1 ? "\(max(50, Int((km * 1000 / 50).rounded() * 50))) \(tr("м от центра", "m from centre"))" : "\(km.formatted(.number.precision(.fractionLength(1)).locale(locale))) \(tr("км от центра", "km from centre"))" }
    var about: String { kind == "food" ? CUISINE[dishKey].map { trText($0.0, $0.1) } ?? type : type }
    var caption: String { [rating.map { "★ \($0.formatted(.number.precision(.fractionLength(1)).locale(locale)))" }, about, distance].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ") }
}
/// Вид карты. Выбор запоминается для всех карт приложения.
enum MapLook: String, CaseIterable { case scheme, satellite, hybrid, traffic
    var name: String { switch self { case .scheme: tr("Схема", "Map"); case .satellite: tr("Спутник", "Satellite"); case .hybrid: tr("Гибрид", "Hybrid"); case .traffic: tr("Пробки", "Traffic") } }
    var icon: String { switch self { case .scheme: "map"; case .satellite: "globe.europe.africa"; case .hybrid: "square.2.layers.3d"; case .traffic: "car.2" } }
    func style(points: Bool = true) -> MapStyle {
        let p: PointOfInterestCategories = points ? .all : .excludingAll
        return switch self { case .scheme: .standard(elevation: .realistic, pointsOfInterest: p); case .satellite: .imagery(elevation: .realistic); case .hybrid: .hybrid(elevation: .realistic, pointsOfInterest: p); case .traffic: .standard(elevation: .realistic, pointsOfInterest: p, showsTraffic: true) }
    }
}
/// Слои и карта на весь экран.
struct MapTools: View {
    @Binding var look: MapLook
    @Binding var full: Bool
    var body: some View {
        VStack(spacing: 10) {
            Menu { Picker("", selection: $look) { ForEach(MapLook.allCases, id: \.self) { Label($0.name, systemImage: $0.icon).tag($0) } } } label: { button("square.3.layers.3d") }.accessibilityLabel(tr("Слои", "Layers"))
            Button { Haptic.tap(); withAnimation(.spring(duration: 0.35)) { full.toggle() } } label: { button(full ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right") }.accessibilityLabel(full ? tr("Свернуть карту", "Exit full screen") : tr("На весь экран", "Full screen"))
        }.padding(12)
    }
    private func button(_ icon: String) -> some View { Image(systemName: icon).font(.body.weight(.semibold)).foregroundStyle(Color.primary).frame(width: 46, height: 46).background(.regularMaterial, in: Circle()).shadow(color: .black.opacity(0.12), radius: 5, y: 2) }
}
/// Карта с метками. Нажали на метку: снизу фото и название, оттуда страница места.
private struct PoiMap: View {
    @Environment(AppModel.self) private var app
    let place: Place, items: [Poi]
    @Binding var full: Bool
    @AppStorage("mapLook") private var look = MapLook.scheme
    @State private var selected: String?
    var body: some View {
        let mine = app.saved(in: place)
        Map(initialPosition: .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon), latitudinalMeters: 5000, longitudinalMeters: 5000)), selection: $selected) {
            ForEach(items.prefix(90)) { p in Marker(p.name, systemImage: mine.contains(p) ? "bookmark.fill" : p.isFood ? "fork.knife" : "mappin", coordinate: p.spot.at).tint(mine.contains(p) ? Color.good : Color(hex: "#0077c2")).tag(p.id) }
            UserAnnotation()
        }
        .mapStyle(look.style(points: false)).mapControls { MapUserLocationButton(); MapCompass(); MapScaleView() }
        .overlay(alignment: .topLeading) { MapTools(look: $look, full: $full) }
        .safeAreaInset(edge: .bottom) { if let p = items.first(where: { $0.id == selected }) {
            PoiRow(poi: p, on: mine.contains(p), toggle: { app.toggle(p, place) }) { app.open(.poi(p, place)) }.padding(.horizontal, 12).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous)).padding(.horizontal, 12).padding(.bottom, 8).transition(.move(edge: .bottom).combined(with: .opacity))
        } }
        .animation(.spring(duration: 0.3), value: selected)
    }
}

/// Раскладывает выбранное по дням: соседние места в один день, еда к обеду и ужину.
func arrange(_ items: [Poi], _ days: Int, _ center: (Double, Double)) -> [JSON] {
    var rest = items.filter { !$0.isFood }, walk: [Poi] = [], at = center
    func far(_ p: Poi) -> Double { hypot(p.lat - at.0, (p.lon - at.1) * cos(at.0 * .pi / 180)) }
    while let i = rest.indices.min(by: { far(rest[$0]) < far(rest[$1]) }) { let p = rest.remove(at: i); at = (p.lat, p.lon); walk.append(p) }
    let food = items.filter(\.isFood), meals = ["13:00", "19:00", "16:30", "21:00"]
    var out: [JSON] = []
    for d in 0..<days {
        for (n, p) in walk[(walk.count * d / days)..<(walk.count * (d + 1) / days)].enumerated() { let m = min(1350, 600 + n * 90 + (n >= 2 ? 60 : 0)); var j = p.item; j["day"] = d; j["time"] = String(format: "%02d:%02d", m / 60, m % 60); out.append(j) }
        for (n, p) in food.enumerated().filter({ $0.offset % days == d }).map(\.element).enumerated() { var j = p.item; j["day"] = d; j["time"] = meals[n % meals.count]; out.append(j) }
    }
    return out
}

// MARK: - Транспорт

/// Чем ездить по городу. Выбор хранится в поездке.
enum Move: String, CaseIterable, Identifiable { case transit, taxi, car
    var id: String { rawValue }
    var name: String { switch self { case .transit: tr("Общественный транспорт", "Public transport"); case .taxi: tr("Такси", "Taxi"); case .car: tr("Аренда авто", "Car hire") } }
    var short: String { switch self { case .transit: tr("Транспорт", "Transit"); case .taxi: tr("Такси", "Taxi"); case .car: tr("Аренда", "Car hire") } }
    var icon: String { switch self { case .transit: "tram"; case .taxi: "car.side"; case .car: "key" } }
    var item: JSON { ["kind": "transport", "title": name, "ref": "move:" + rawValue] }
}
struct TransportView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State var place: Place?
    let trip: String?
    @State private var move = Move.transit
    @State private var airport: Spot?
    init(place: Place?, trip: String? = nil) { _place = State(initialValue: place); self.trip = trip }
    private var current: Trip? { app.trips.first { $0.id == trip } }
    var body: some View {
        ZStack { if let place {
            let base = app.base(place), from = current?.start_date ?? Day.iso(app.start), to = max(current?.end_date ?? Day.iso(app.end), Day.add(from, 1))
            Page {
                Picker("", selection: $move) { ForEach(Move.allCases) { Text($0.short).tag($0) } }.pickerStyle(.segmented)
                if let airport {
                    Group2 {
                        RowButton(icon: "airplane.arrival", label: tr("Из аэропорта", "From the airport"), sub: "\(airport.name) – \(base.name)") { app.open(.way(tr("Из аэропорта", "From the airport"), [airport, base])) }
                        if move == .transit, let u = transit(airport, base) { Rule(); RowButton(icon: "tram", label: tr("На общественном транспорте", "By public transport")) { InApp.open(u) } }
                    }
                }
                switch move {
                case .transit: Loaded("/transport/local?place=\(API.escape(place.id))", as: LineList.self) { r in stations(r.stations ?? [], place, base) }
                case .taxi:
                    VStack(alignment: .leading, spacing: 10) {
                        Heading(tr("Вызвать", "Order a ride"))
                        Group2 { ForEach(taxis(base), id: \.self) { l in LinkRow(link: l); if l != taxis(base).last { Rule() } } }
                    }
                case .car: Loaded(API.query("/transport/cars", ["place": place.id, "from": from, "to": to]), as: CarList.self) { r in
                    VStack(alignment: .leading, spacing: 20) {
                        Text(Day.range(from, to)).foregroundStyle(.secondary)
                        Partners(title: tr("Аренда авто", "Car hire"), links: r.links)
                    }
                }
                }
            }.safeAreaInset(edge: .bottom) { if let trip { BigButton(title: tr("Выбрать: \(move.name.lowercased())", "Choose \(move.name.lowercased())")) { try await app.put(move.item, in: trip); Haptic.good(); dismiss() }.padding(.horizontal, 20).padding(.vertical, 10) } }
            .task(id: place.id) { airport = await Live.airport(place) }
        } else { PlaceChooser(place: $place) } }.background(Color.page).screen(tr("Транспорт", "Transport"))
        .onAppear { if let r = current?.items?.first(where: { $0.kind == "transport" })?.ref, let m = Move(rawValue: r.replacingOccurrences(of: "move:", with: "")) { move = m } }
    }
    private func transit(_ a: Spot, _ b: Spot) -> URL? { webURL("https://www.google.com/maps/dir/", ["api": "1", "origin": "\(a.lat),\(a.lon)", "destination": "\(b.lat),\(b.lon)", "travelmode": "transit"]) }
    @ViewBuilder private func stations(_ list: [Poi], _ place: Place, _ base: Spot) -> some View {
        let near = list.sorted { hypot($0.lat - base.lat, $0.lon - base.lon) < hypot($1.lat - base.lat, $1.lon - base.lon) }.prefix(8)
        VStack(alignment: .leading, spacing: 10) {
            Heading(tr("Станции рядом", "Stations nearby"))
            if near.isEmpty { Note(tr("Станции для этого города не найдены.", "No stations found for this city.")) }
            else { Group2 { ForEach(near) { s in RowButton(icon: s.sort == "ferry_terminal" ? "ferry" : "tram", label: s.name, sub: s.distance) { app.open(.way(s.name, [base, s.spot])) }; if s.id != near.last?.id { Rule() } } } }
        }
    }
    private func taxis(_ to: Spot) -> [Partner] { [
        Partner(name: "Uber", url: API.query("https://m.uber.com/ul/", ["action": "setPickup", "pickup": "my_location", "dropoff[latitude]": "\(to.lat)", "dropoff[longitude]": "\(to.lon)", "dropoff[nickname]": to.name]).replacingOccurrences(of: "[", with: "%5B").replacingOccurrences(of: "]", with: "%5D")),
        Partner(name: tr("Яндекс Go", "Yandex Go"), url: "https://3.redirect.appmetrica.yandex.com/route?end-lat=\(to.lat)&end-lon=\(to.lon)&appmetrica_tracking_id=1178268795219780156"),
    ] }
}
