import SwiftUI
import MapKit

struct PlaceView: View {
    @Environment(AppModel.self) private var app
    let id: String
    var body: some View {
        Loaded("/places/\(API.escape(id))", as: PlaceInfo.self) { info in PlaceBody(info: info) }.background(Color.page)
    }
}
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
                VStack(alignment: .leading, spacing: 22) {
                    VStack(alignment: .leading, spacing: 4) { Text(p.name.s).font(.largeTitle.bold()); Text(info.country.s).foregroundStyle(.secondary); if let line = info.line { Text(line.s).padding(.top, 4) } }
                    Group2 {
                        RowButton(icon: "airplane", label: tr("Билеты", "Flights")) { app.open(.flights(p)) }; Rule()
                        RowButton(icon: "bed.double", label: tr("Жильё", "Stays")) { app.open(.stays(p)) }; Rule()
                        RowButton(icon: "fork.knife", label: tr("Рестораны", "Food")) { app.open(.explore(p, "food")) }; Rule()
                        RowButton(icon: "building.columns", label: tr("Места", "Sights")) { app.open(.explore(p, "sights")) }; Rule()
                        RowButton(icon: "tram", label: tr("Транспорт", "Transport")) { app.open(.transport(p)) }
                    }
                    if !weather.isEmpty {
                        Heading(tr("Погода", "Weather"))
                        ScrollView(.horizontal) { HStack(spacing: 18) { ForEach(weather) { w in VStack(spacing: 7) { Text(Day.short(w.date)).font(.caption).foregroundStyle(.secondary); Image(systemName: w.icon).font(.title3).foregroundStyle(Color.accent).frame(height: 26); Text("\(Int(w.max.rounded()))°").fontWeight(.semibold).monospacedDigit(); Text("\(Int(w.min.rounded()))°").font(.footnote).foregroundStyle(.secondary).monospacedDigit() } } } }.scrollIndicators(.hidden)
                        if !API.live { Note(tr("Макет: погода вымышлена.", "Mock-up: the weather is invented.")) }
                    }
                    if !info.highlights.isEmpty {
                        Heading(tr("Что посмотреть", "What to see"))
                        Group2 { ForEach(info.highlights, id: \.self) { h in Row(icon: h.kind == "food" ? "fork.knife" : h.kind == "nature" ? "leaf" : "mappin", label: h.name.s); if h != info.highlights.last { Rule() } } }
                    }
                }.padding(.horizontal, 20).padding(.bottom, 24)
            }
        }
        .ignoresSafeArea(edges: .top)
        .safeAreaInset(edge: .bottom) { BigButton(title: tr("Собрать маршрут", "Build a route")) { app.open(.planner(p)) }.padding(.horizontal, 20).padding(.vertical, 10) }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { app.like(p, country: info.country.s) } label: { Image(systemName: liked ? "heart.fill" : "heart") }.accessibilityLabel(tr("В избранное", "Favourite")) } }
        .navigationBarTitleDisplayMode(.inline)
        .task { weather = (try? await API.get("/places/\(API.escape(p.id))/weather", as: WeatherList.self))?.days ?? [] }
    }
}
extension Weather { var icon: String { symbol.contains("snow") ? "cloud.snow" : symbol.contains("thunder") ? "cloud.bolt.rain" : symbol.contains("rain") || symbol.contains("sleet") ? "cloud.rain" : symbol.contains("clear") ? "sun.max" : symbol.contains("fair") || symbol.contains("partly") ? "cloud.sun" : "cloud" } }

// MARK: - Рестораны и места

let POI_KINDS: [(id: String, ru: String, en: String)] = [("sights", "Места", "Sights"), ("food", "Рестораны", "Restaurants"), ("cafe", "Кофейни", "Cafés"), ("bar", "Бары", "Bars"), ("nature", "Природа", "Nature"), ("shopping", "Магазины", "Shopping")]
struct ExploreView: View {
    @Environment(AppModel.self) private var app
    @State var place: Place?
    @State var kind: String
    @State private var choose = false
    @State private var map = false
    @State private var picked: [Poi] = []
    @State private var open: Poi?
    @State private var build = false
    init(place: Place?, kind: String) { _place = State(initialValue: place); _kind = State(initialValue: kind) }
    var body: some View {
        ZStack {
            if let place {
                Loaded(API.query("/pois", ["place": place.id, "kind": kind]), as: PoiList.self) { r in
                    if r.items.isEmpty { Blank(icon: "mappin.slash", title: tr("Здесь пока пусто", "Nothing here yet"), line: tr("Попробуйте другой раздел.", "Try another section.")) }
                    else if map { PoiMap(place: place, items: r.items, open: $open) }
                    else { Page(gap: 0) { ForEach(r.items) { p in PoiRow(poi: p, on: picked.contains(p), toggle: { toggle(p) }) { open = p }; Divider().padding(.leading, 88) } } }
                }
                .safeAreaInset(edge: .top) { ChipRow(options: POI_KINDS.map { (id: $0.id, label: tr($0.ru, $0.en)) }, on: { $0 == kind }) { kind = $0 }.padding(.horizontal, 20).padding(.vertical, 8).background(Color.page) }
                .safeAreaInset(edge: .bottom) { if !picked.isEmpty { BigButton(title: tr("Собрать поездку: \(picked.count)", "Build a trip: \(picked.count)")) { build = true }.padding(.horizontal, 20).padding(.vertical, 10).transition(.move(edge: .bottom).combined(with: .opacity)) } }
                .animation(.spring(duration: 0.35), value: picked.isEmpty)
            } else { PlaceChooser(place: $place) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.page)
        .screen(place?.name.s ?? tr("Места", "Places"))
        .toolbar { if place != nil { ToolbarItemGroup(placement: .topBarTrailing) {
            Button { withAnimation(.snappy) { map.toggle() } } label: { Image(systemName: map ? "list.bullet" : "map") }.accessibilityLabel(map ? tr("Список", "List") : tr("Карта", "Map"))
            Button { choose = true } label: { Image(systemName: "magnifyingglass") }.accessibilityLabel(tr("Сменить город", "Change city"))
        } } }
        .sheet(isPresented: $choose) { PlacePicker(title: tr("Выберите город", "Choose a city")) { place = $0; picked = [] } }
        .tour("dish") { open = try? await API.get("/pois?place=istanbul&kind=food", as: PoiList.self).items.first { $0.look.name != "plate" } }
        .tour("build") { picked = Array(((try? await API.get("/pois?place=istanbul&kind=food", as: PoiList.self).items) ?? []).prefix(5)); build = true }
        .sheet(item: $open) { p in PoiSheet(poi: p, on: picked.contains(p)) { toggle(p) } }
        .sheet(isPresented: $build) { if let place { BuildSheet(place: place, items: $picked) } }
    }
    private func toggle(_ p: Poi) { Haptic.tap(); if let i = picked.firstIndex(of: p) { picked.remove(at: i) } else { picked.append(p) } }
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
private struct PoiRow: View {
    let poi: Poi, on: Bool, toggle: () -> Void, open: () -> Void
    var body: some View {
        HStack(spacing: 14) {
            Button(action: open) {
                HStack(spacing: 14) {
                    if let photo = poi.photo, !photo.isEmpty { Photo(name: photo, size: 220, icon: "mappin").frame(width: 74, height: 74).clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous)) }
                    else { let l = poi.look; Obj(name: l.name).padding(11).frame(width: 74, height: 74).background(Color(hex: l.color).opacity(0.16), in: RoundedRectangle(cornerRadius: 15, style: .continuous)) }
                    VStack(alignment: .leading, spacing: 3) { Text(poi.name).font(.body.weight(.semibold)).foregroundStyle(Color.primary).lineLimit(2).multilineTextAlignment(.leading); Text(poi.caption).font(.subheadline).foregroundStyle(.secondary).lineLimit(1) }
                    Spacer(minLength: 0)
                }.contentShape(Rectangle())
            }.buttonStyle(Press(scale: 0.985))
            Button(action: toggle) { Image(systemName: on ? "checkmark.circle.fill" : "plus.circle").font(.system(size: 27)).foregroundStyle(Color.accent).contentTransition(.symbolEffect(.replace)).frame(width: 44, height: 44) }.accessibilityLabel(tr("Выбрать", "Select")).accessibilityAddTraits(on ? .isSelected : [])
        }.padding(.vertical, 10)
    }
}
extension Poi {
    var distance: String { guard let km else { return "" }; return km < 1 ? "\(Int((km * 1000 / 50).rounded() * 50)) \(tr("м от центра", "m from centre"))" : "\(km.formatted(.number.precision(.fractionLength(1)).locale(locale))) \(tr("км от центра", "km from centre"))" }
    var caption: String { [rating.map { "★ \($0.formatted(.number.precision(.fractionLength(1)).locale(locale)))" }, distance.isEmpty ? nil : distance].compactMap { $0 }.joined(separator: ", ") }
    /// Предмет и цвет: блюдо для ресторана, символ для места. Та же таблица, что на сайте.
    var look: (name: String, color: String) {
        let c = ((cuisine ?? []).joined(separator: " ") + " " + name).lowercased()
        func has(_ words: String...) -> Bool { words.contains { c.contains($0) } }
        switch kind {
        case "cafe": return ("hot_beverage", "#9a5f3e")
        case "bar": return has("beer", "pub", "brew") ? ("beer_mug", "#dd9a1c") : has("wine", "enot") ? ("wine_glass", "#c02f78") : ("cocktail_glass", "#5fae3a")
        case "food":
            if has("pizz", "пицц") { return ("pizza", "#e2532f") }; if has("ital", "trattoria", "osteria") { return ("spaghetti", "#d9432f") }; if has("sushi", "суши") { return ("sushi", "#f0593c") }
            if has("ramen", "noodle", "vietnam", "asian", "korean") { return ("steaming_bowl", "#d4274f") }; if has("japan") { return ("bento_box", "#7a5cd6") }; if has("chin", "dumpling") { return ("dumpling", "#d98a2b") }; if has("burger", "american") { return ("hamburger", "#e08a1e") }
            if has("steak", "grill", "barbecue") { return ("cut_of_meat", "#c8324a") }; if has("seafood") { return ("shrimp", "#ef6a3a") }; if has("fish", "balık") { return ("fish", "#1d86d8") }; if has("india", "thai", "curry", "halal") { return ("curry_rice", "#e8811c") }
            if has("turk", "kebab", "kebap", "doner", "arab", "falafel") { return ("stuffed_flatbread", "#5f9a34") }; if has("mexic", "taco") { return ("taco", "#dfa31f") }; if has("french", "bakery") { return ("croissant", "#c97b34") }; if has("span", "tapas") { return ("shallow_pan_of_food", "#e0a020") }
            if has("georg", "russ", "local", "region") { return ("pot_of_food", "#d9692a") }; if has("vegan", "vegetar", "greek") { return ("green_salad", "#3f9b4b") }; if has("breakfast", "brunch") { return ("cooking", "#7b63c9") }
            return ("plate", "#8a6fd1")
        case "shopping": return ("shopping_bags", "#2f8fd8")
        case "nature": return ("deciduous_tree", "#3c9a4a")
        default:
            switch sort ?? "" {
            case "museum", "gallery": return ("framed_picture", "#c47a2c")
            case "mosque": return ("mosque", "#d18a1f")
            case "church": return ("church", "#a9683c")
            case "temple": return ("hindu_temple", "#dd8a1f")
            case "castle", "palace", "fort": return ("castle", "#a83bb0")
            case "beach": return ("beach_with_umbrella", "#d8a02a")
            case "park", "garden": return ("deciduous_tree", "#3c9a4a")
            case "tower": return ("tokyo_tower", "#df5a36")
            default: return ("classical_building", "#2f7fc4")
            }
        }
    }
}
private struct PoiMap: View {
    let place: Place, items: [Poi]
    @Binding var open: Poi?
    @State private var selected: String?
    var body: some View {
        Map(initialPosition: .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon), latitudinalMeters: 6000, longitudinalMeters: 6000)), selection: $selected) {
            ForEach(items.prefix(80)) { p in Marker(p.name, systemImage: p.isFood ? "fork.knife" : "mappin", coordinate: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon)).tint(Color.accent).tag(p.id) }
        }.onChange(of: selected) { _, id in open = items.first { $0.id == id }; selected = nil }
    }
}
/// Подробности. У еды сверху карточка, которую можно крутить.
private struct PoiSheet: View {
    @Environment(\.dismiss) private var dismiss
    let poi: Poi, on: Bool, toggle: () -> Void
    var body: some View {
        SheetPage(title: poi.isFood ? "" : poi.name, tall: true) {
            if poi.isFood {
                let l = poi.look, color = Color(hex: l.color)
                SpinCard(size: CGSize(width: 240, height: 300), radius: 28, edge: color.mix(0.4), label: poi.name, object: Pictures.object(l.name), from: -200, token: poi.id, front: { color }, back: {
                    ZStack { color; VStack(spacing: 10) { Text(poi.name).font(.title2.bold()); Text(poi.distance).font(.callout) }.foregroundStyle(.white).multilineTextAlignment(.center).padding(22) }
                }).frame(height: 336)
                Text(poi.name).font(.title2.bold()).frame(maxWidth: .infinity).multilineTextAlignment(.center)
            } else if let photo = poi.photo, !photo.isEmpty { Photo(name: photo, size: 1200).frame(height: 230).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)) }
            Group2 {
                if !poi.distance.isEmpty || !(poi.address ?? "").isEmpty { Row(icon: "location", label: poi.distance.isEmpty ? poi.address ?? "" : poi.distance, sub: poi.distance.isEmpty ? nil : poi.address); Rule() }
                if let h = poi.hours, !h.isEmpty { Row(icon: "clock", label: h); Rule() }
                if let phone = poi.phone, let url = URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })") { Link(destination: url) { Row(icon: "phone", label: phone) }; Rule() }
                if let site = poi.website, let url = URL(string: site), url.scheme?.hasPrefix("http") == true { Link(destination: url) { Row(icon: "globe", label: url.host() ?? site) }; Rule() }
                if let url = URL(string: "https://maps.apple.com/?daddr=\(poi.lat),\(poi.lon)") { Link(destination: url) { Row(icon: "arrow.triangle.turn.up.right.diamond", label: tr("Маршрут в Картах", "Directions in Maps")) } }
            }
        } foot: { BigButton(title: on ? tr("Убрать", "Remove") : tr("Добавить в поездку", "Add to the trip"), soft: on) { toggle(); dismiss() } }
    }
}
extension Color { func mix(_ k: Double) -> Color { var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0; UIColor(self).getRed(&r, green: &g, blue: &b, alpha: &a); return Color(red: r * (1 - k), green: g * (1 - k), blue: b * (1 - k)) } }

/// Раскладывает выбранное по дням: соседние места в один день, еда к обеду и ужину.
private func arrange(_ items: [Poi], _ days: Int, _ center: (Double, Double)) -> [JSON] {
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
private struct BuildSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let place: Place
    @Binding var items: [Poi]
    @State private var days = 3
    @State private var start = Date.now
    var body: some View {
        SheetPage(title: place.name.s, tall: true) {
            HStack(spacing: 26) {
                Button { days -= 1 } label: { Image(systemName: "minus").frame(width: 50, height: 50).background(Color.fill, in: Circle()) }.disabled(days <= 1).accessibilityLabel(tr("Меньше дней", "Fewer days"))
                VStack(spacing: 0) { Text("\(days)").font(.system(size: 60, weight: .bold)).monospacedDigit().contentTransition(.numericText(value: Double(days))); Text(daysText(days).drop { !$0.isLetter }).foregroundStyle(.secondary) }.frame(minWidth: 110)
                Button { days += 1 } label: { Image(systemName: "plus").frame(width: 50, height: 50).background(Color.fill, in: Circle()) }.disabled(days >= 14).accessibilityLabel(tr("Больше дней", "More days"))
            }.font(.title3.weight(.semibold)).buttonStyle(Press(scale: 0.9)).frame(maxWidth: .infinity).animation(.snappy, value: days)
            Group2 { DatePicker(tr("Начало", "Start"), selection: $start, in: Date.now..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52) }
            Group2 { ForEach(items) { p in HStack { Text(p.name).lineLimit(1); Spacer(); Button { items.removeAll { $0 == p }; if items.isEmpty { dismiss() } } label: { Image(systemName: "xmark").foregroundStyle(.secondary).frame(width: 44, height: 44) }.accessibilityLabel(tr("Убрать", "Remove")) }.padding(.leading, 16).padding(.trailing, 4).frame(minHeight: 52); if p != items.last { Rule() } } }
        } foot: { BigButton(title: tr("Собрать", "Build"), disabled: items.isEmpty) {
            let from = Day.iso(start), trip = try await app.createTrip(place: place, start: from, end: Day.add(from, days - 1), people: app.people, items: arrange(items, days, (place.lat, place.lon)))
            Haptic.good(); items = []; dismiss(); app.openTrip(trip.id)
        } }
        .onAppear { start = app.start; days = max(1, min(14, max((items.filter { !$0.isFood }.count + 3) / 4, (items.filter(\.isFood).count + 1) / 2))) }
    }
}

// MARK: - Транспорт

struct TransportView: View {
    @State var place: Place?
    init(place: Place?) { _place = State(initialValue: place) }
    var body: some View {
        ZStack { if let place {
            Page {
                Loaded("/transport/local?place=\(API.escape(place.id))", as: LineList.self) { r in
                    VStack(alignment: .leading, spacing: 10) {
                        Heading(tr("По городу", "Around the city"))
                        if r.lines.isEmpty { Note(tr("Линии для этого города не найдены.", "No lines found for this city.")) }
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 62), spacing: 10)], spacing: 10) { ForEach(r.lines, id: \.self) { l in Text(l.ref.isEmpty ? l.name : l.ref).font(.body.bold()).lineLimit(1).minimumScaleFactor(0.6).foregroundStyle(.white).padding(.horizontal, 6).frame(maxWidth: .infinity, minHeight: 44).background(Color(hex: l.color ?? "#8a9aa5"), in: RoundedRectangle(cornerRadius: 11, style: .continuous)) } }
                        if !API.live { Note(tr("Макет: список линий условный.", "Mock-up: the list of lines is made up.")) }
                    }
                }
                if let url = URL(string: "https://maps.apple.com/?q=\(API.escape(place.name.s))&dirflg=r") { Group2 { Link(destination: url) { Row(icon: "map", label: tr("Маршруты в Картах", "Routes in Maps"), chevron: true) } } }
                Loaded(API.query("/transport/cars", ["place": place.id, "from": Day.today, "to": Day.add(Day.today, 3)]), as: CarList.self) { r in Partners(title: tr("Аренда авто", "Car hire"), links: r.links) }
            }
        } else { PlaceChooser(place: $place) } }.background(Color.page).screen(place?.name.s ?? tr("Транспорт", "Transport"))
    }
}
