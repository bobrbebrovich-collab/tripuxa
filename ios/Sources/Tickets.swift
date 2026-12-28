import SwiftUI

private struct PlaceField: View {
    let label: String, place: Place?, action: () -> Void
    var body: some View { Button(action: action) { VStack(alignment: .leading, spacing: 1) { Text(label).font(.footnote).foregroundStyle(.secondary); Text(place?.name.s ?? tr("Выберите город", "Choose a city")).font(.title3.weight(.semibold)).foregroundStyle(place == nil ? Color.secondary : Color.primary) }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 16).frame(minHeight: 64).contentShape(Rectangle()) }.buttonStyle(Press(scale: 0.99)) }
}
struct PeopleRow: View {
    @Environment(AppModel.self) private var app
    var body: some View { @Bindable var app = app; Stepper(value: $app.people, in: 1...9) { Text(plural(app.people, "человек", "человека", "человек", "person", "people")).monospacedDigit() }.padding(.horizontal, 16).frame(minHeight: 52) }
}

struct FlightsView: View {
    @Environment(AppModel.self) private var app
    @State var to: Place?
    @State private var round = true
    @State private var ride = Ride.plane
    @State private var picking: Int?
    @State private var cheap: [Cheap] = []
    init(to: Place?) { _to = State(initialValue: to) }
    var body: some View {
        @Bindable var app = app
        Page {
            RidePicker(ride: $ride)
            Group2 {
                PlaceField(label: tr("Откуда", "From"), place: app.home) { picking = 0 }
                Rule()
                PlaceField(label: tr("Куда", "To"), place: to) { picking = 1 }
            }.overlay(alignment: .trailing) {
                Button { Haptic.tap(); withAnimation(.snappy) { let a = app.home; app.home = to; to = a } } label: { Image(systemName: "arrow.up.arrow.down").fontWeight(.semibold).foregroundStyle(Color.accent).frame(width: 44, height: 44).background(Color.fill, in: Circle()) }
                    .buttonStyle(Press(scale: 0.88)).padding(.trailing, 14).disabled(app.home == nil && to == nil).accessibilityLabel(tr("Поменять местами", "Swap"))
            }
            Group2 {
                DatePicker(tr("Туда", "Depart"), selection: $app.start, in: Calendar.current.startOfDay(for: .now)..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52)
                Rule()
                Toggle(tr("Обратно", "Return"), isOn: $round.animation(.snappy)).padding(.horizontal, 16).frame(minHeight: 52)
                if round { Rule(); DatePicker(tr("Дата обратно", "Return date"), selection: $app.end, in: app.start..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52) }
                Rule()
                PeopleRow()
            }
            BigButton(title: tr("Найти билеты", "Find tickets"), disabled: app.home == nil || to == nil || app.home == to) {
                guard let from = app.home, let to else { return }
                app.open(.flightResults(FlightQuery(from: from, to: to, depart: Day.iso(app.start), back: round ? Day.iso(max(app.start, app.end)) : nil, people: app.people, ride: ride)))
            }
            if !cheap.isEmpty {
                Heading(tr("Куда дешевле", "Cheapest from here"))
                Group2 { ForEach(cheap) { c in
                    RowButton(label: c.name.s, sub: Day.range(c.departAt, c.returnAt), value: money(c.price, app.currency)) {
                        guard let from = app.home, let to = app.destinations.first(where: { $0.place.iata == c.to })?.place else { return }
                        app.open(.flightResults(FlightQuery(from: from, to: to, depart: String(c.departAt.prefix(10)), back: c.returnAt.map { String($0.prefix(10)) }, people: app.people)))
                    }
                    if c.id != cheap.last?.id { Rule() }
                } }
            }
        }
        .screen(tr("Билеты", "Tickets"))
        .onChange(of: app.start) { if app.end < app.start { app.end = Calendar.current.date(byAdding: .day, value: 5, to: app.start)! } }
        .task(id: app.home?.iata) { if let code = app.home?.iata, !code.isEmpty { cheap = (try? await API.get("/flights/cheapest?from=\(code)&currency=\(app.currency)", as: CheapList.self))?.directions ?? [] } }
        .sheet(item: Binding(get: { picking.map { Pick(id: $0) } }, set: { picking = $0?.id })) { p in PlacePicker(title: p.id == 0 ? tr("Откуда", "From") : tr("Куда", "To"), flights: ride == .plane) { if p.id == 0 { app.home = $0 } else { to = $0 } } }
    }
    private struct Pick: Identifiable { let id: Int }
}

struct RidePicker: View { @Binding var ride: Ride; var body: some View { Picker("", selection: $ride) { ForEach(Ride.allCases, id: \.self) { Text($0.name).tag($0) } }.pickerStyle(.segmented) } }
extension FlightQuery {
    var title: String { "\(from.name.s) – \(to.name.s)" }
    var key: String { "\(ride.rawValue):\(from.id):\(to.id):\(depart):\(back ?? ""):\(people)" }
    /// Поезда и автобусы: поиск партнёра на ваши города и дату.
    var ground: [Partner] {
        var out = [Partner(name: tr("Яндекс Расписания", "Yandex Schedules"), url: API.query("https://rasp.yandex.ru/search/\(ride == .train ? "train" : "bus")/", ["fromName": from.name.ru, "toName": to.name.ru, "when": depart])), Partner(name: "Rome2Rio", url: "https://www.rome2rio.com/map/\(API.escape(from.name.en))/\(API.escape(to.name.en))")]
        if ["TH", "VN", "KH", "LA", "MY", "SG", "ID", "PH", "IN", "LK"].contains(to.cc) { func slug(_ s: String) -> String { s.lowercased().replacingOccurrences(of: " ", with: "-") }; out.insert(Partner(name: "12Go", url: API.query("https://12go.asia/en/travel/\(slug(from.name.en))/\(slug(to.name.en))", ["date": depart, "people": "\(people)"])), at: 0) }
        if let u = webURL("https://www.google.com/maps/dir/", ["api": "1", "origin": "\(from.lat),\(from.lon)", "destination": "\(to.lat),\(to.lon)", "travelmode": "transit"]) { out.append(Partner(name: tr("Google Карты", "Google Maps"), url: u.absoluteString)) }
        return out
    }
    func item(cost: Double?, note: String, url: String, time: String? = nil) -> JSON { ["kind": "flight", "title": title, "cost": cost.orNull, "note": note, "url": url.hasPrefix("http") ? url : "", "time": time.orNull, "day": 0, "ref": "ride:" + ride.rawValue] }
}
/// Билеты на выбранные даты. Цены сравниваются здесь же, партнёр открывается поверх экрана.
struct FlightResultsView: View {
    @Environment(AppModel.self) private var app
    let query: FlightQuery
    @State private var ride: Ride
    @State private var fast = false
    @State private var direct = false
    @State private var open: Offer?
    @State private var add: Add?
    private struct Add: Identifiable { let id = UUID(); let item: JSON }
    init(query: FlightQuery) { self.query = query; _ride = State(initialValue: query.ride) }
    private var q: FlightQuery { var q = query; q.ride = ride; return q }
    var body: some View {
        Page(gap: 16) {
            VStack(alignment: .leading, spacing: 2) { Text(q.title).font(.title2.bold()); Text("\(Day.range(q.depart, q.back)), \(plural(q.people, "человек", "человека", "человек", "person", "people"))").foregroundStyle(.secondary) }
            RidePicker(ride: $ride)
            if ride != .plane { quotes(q.ground) }
            else if (q.from.iata ?? "").isEmpty || (q.to.iata ?? "").isEmpty { Blank(icon: "airplane", title: tr("Здесь нет аэропорта", "No airport here"), line: tr("Посмотрите поезд или автобус.", "Check the train or the bus.")) }
            else { Loaded(API.query("/flights", ["from": q.from.iata, "to": q.to.iata, "depart": q.depart, "ret": q.back, "adults": "\(q.people)", "currency": app.currency]), as: FlightResult.self) { r in VStack(alignment: .leading, spacing: 14) { offers(r); quotes(r.links) } } }
        }
        .background(Color.page).screen(tr("Билеты", "Tickets"))
        .sheet(item: $open) { FlightSheet(offer: $0, query: q) }
        .sheet(item: $add) { AddSheet(place: q.to, start: q.depart, end: q.back, items: [$0.item]) }
    }
    private func quotes(_ links: [Partner]) -> some View {
        Quotes(key: q.key, links: links, currency: app.trips.first { $0.id == q.trip }?.currency ?? app.currency) { price, name in try await take(q.item(cost: price, note: name, url: links.first { $0.name == name }?.url ?? "")) }
    }
    private func take(_ item: JSON) async throws {
        guard let trip = q.trip else { add = Add(item: item); return }
        try await app.put(item, in: trip)
        Haptic.good(); app.say(tr("Билет в поездке", "The ticket is in your trip")); app.openTrip(trip)
    }
    @ViewBuilder private func offers(_ r: FlightResult) -> some View {
        if r.configured {
            let all = r.offers.filter { !direct || $0.transfers == 0 }.sorted { fast ? ($0.minutes ?? .max) < ($1.minutes ?? .max) : $0.price < $1.price }
            if !r.offers.isEmpty { ChipRow(options: [(id: 0, label: tr("Дешевле", "Cheapest")), (id: 1, label: tr("Быстрее", "Fastest")), (id: 2, label: tr("Прямые", "Direct"))], on: { $0 == 2 ? direct : fast == ($0 == 1) }) { i in withAnimation(.snappy) { if i == 2 { direct.toggle() } else { fast = i == 1 } } } }
            ForEach(all) { o in Button { open = o } label: { TicketView(offer: o) }.buttonStyle(Press(scale: 0.985)) }
            if all.isEmpty { Blank(icon: "airplane", title: tr("Билетов не нашлось", "No flights found"), line: tr("Посмотрите у партнёров на ваши даты.", "Check our partners for your dates.")) }
        }
    }
}
private func stops(_ n: Int) -> String { n == 0 ? tr("прямой", "direct") : plural(n, "пересадка", "пересадки", "пересадок", "stop", "stops") }
private struct Leg: View {
    let from: String, to: String, depart: String, arrive: String?, minutes: Int?, transfers: Int
    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 0) { Text(Day.time(depart)).font(.title3.weight(.semibold)); Text(from).font(.footnote).foregroundStyle(.secondary) }
            VStack(spacing: 3) { Text(minutes.map(duration) ?? "").font(.caption); Capsule().fill(Color.fill).frame(height: 2); Text(stops(transfers)).font(.caption) }.foregroundStyle(.secondary).frame(maxWidth: .infinity)
            VStack(alignment: .trailing, spacing: 0) { Text(arrive.map(Day.time) ?? " ").font(.title3.weight(.semibold)); Text(to).font(.footnote).foregroundStyle(.secondary) }
        }.monospacedDigit().foregroundStyle(Color.primary)
    }
}
private struct TicketView: View {
    let offer: Offer
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack { Text(money(offer.price, offer.currency)).font(.title3.bold()).monospacedDigit().foregroundStyle(Color.primary); Spacer(); Text(offer.airline.name).font(.footnote).foregroundStyle(.secondary).lineLimit(1) }
            Leg(from: offer.from, to: offer.to, depart: offer.departAt, arrive: offer.arriveAt, minutes: offer.minutes, transfers: offer.transfers)
            if let back = offer.returnAt { Leg(from: offer.to, to: offer.from, depart: back, arrive: offer.returnArriveAt, minutes: offer.returnMinutes, transfers: offer.returnTransfers ?? 0) }
        }.padding(16).background(Color.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}
private struct FlightSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let offer: Offer, query: FlightQuery
    @State private var add = false
    var body: some View {
        SheetPage(title: "\(query.from.name.s) – \(query.to.name.s)") {
            Text(money(offer.price, offer.currency)).font(.system(size: 38, weight: .bold)).monospacedDigit()
            VStack(alignment: .leading, spacing: 18) {
                Text(Day.long(offer.departAt)).font(.subheadline.weight(.medium))
                Leg(from: offer.from, to: offer.to, depart: offer.departAt, arrive: offer.arriveAt, minutes: offer.minutes, transfers: offer.transfers)
                if let back = offer.returnAt { Divider(); Text(Day.long(back)).font(.subheadline.weight(.medium)); Leg(from: offer.to, to: offer.from, depart: back, arrive: offer.returnArriveAt, minutes: offer.returnMinutes, transfers: offer.returnTransfers ?? 0) }
            }.padding(16).background(Color.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            Group2 { Row(icon: "airplane", label: offer.airline.name); Rule(); RowButton(icon: "suitcase", label: tr("Добавить в поездку", "Add to a trip")) { if let trip = query.trip { Task { do { try await app.put(item, in: trip); Haptic.good(); dismiss(); app.openTrip(trip) } catch { app.say(error) } } } else { add = true } } }
            Note(tr("Цена могла измениться. Точную покажет сайт партнёра.", "The price may have changed. The partner’s site shows the exact one."))
        } foot: { BigButton(title: tr("Купить на сайте партнёра", "Buy on the partner’s site"), disabled: offer.url == nil) { if let u = offer.url, let url = Pictures.url(u) { InApp.open(url) } } }
        .sheet(isPresented: $add) { AddSheet(place: query.to, start: query.depart, end: query.back, items: [item]) }
    }
    private var item: JSON { query.item(cost: offer.price, note: offer.airline.name, url: offer.url ?? "", time: Day.time(offer.departAt)) }
}
/// Куда добавить: в готовую поездку или в новую.
struct AddSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let place: Place, start: String?, end: String?, items: [JSON]
    var body: some View {
        SheetPage(title: tr("Добавить в поездку", "Add to a trip")) {
            if !app.trips.isEmpty { Group2 { ForEach(app.trips) { t in RowButton(icon: "suitcase", label: t.title, sub: Day.range(t.start_date, t.end_date), chevron: false) { save { for i in items { if ["flight", "stay", "transport"].contains(i["kind"] as? String ?? "") { try await app.put(i, in: t.id) } else { try await app.add([i], to: t) } }; return t } }; if t != app.trips.last { Rule() } } } }
        } foot: { BigButton(title: tr("Новая поездка: \(place.name.s)", "New trip: \(place.name.s)")) { _ = try await app.createTrip(place: place, start: start, end: end, people: app.people, items: items.map { i in var i = i; i["day"] = 0; return start == nil ? items[0] : i }); finish() } }
    }
    private func save(_ run: @escaping () async throws -> Trip) { Task { do { _ = try await run(); finish() } catch { app.say(error) } } }
    private func finish() { Haptic.good(); dismiss(); app.say(tr("Добавлено в поездку", "Added to the trip")) }
}

// MARK: - Жильё

struct StaysView: View {
    @Environment(AppModel.self) private var app
    @State var place: Place?
    @State private var choose = false
    init(place: Place?) { _place = State(initialValue: place) }
    var body: some View {
        @Bindable var app = app
        Page {
            Group2 { PlaceField(label: tr("Город", "City"), place: place) { choose = true } }
            Group2 {
                DatePicker(tr("Заезд", "Check-in"), selection: $app.start, in: Calendar.current.startOfDay(for: .now)..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                DatePicker(tr("Выезд", "Check-out"), selection: $app.end, in: Calendar.current.date(byAdding: .day, value: 1, to: app.start)!..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                PeopleRow()
            }
            BigButton(title: tr("Найти жильё", "Find stays"), disabled: place == nil) {
                guard let place else { return }
                let from = Day.iso(app.start), to = max(Day.iso(app.end), Day.add(from, 1))
                app.open(.stayResults(StayQuery(place: place, checkin: from, checkout: to, people: app.people)))
            }
        }
        .screen(tr("Жильё", "Stays"))
        .onChange(of: app.start) { if app.end <= app.start { app.end = Calendar.current.date(byAdding: .day, value: 5, to: app.start)! } }
        .sheet(isPresented: $choose) { PlacePicker(title: tr("Город", "City")) { place = $0 } }
    }
}
extension Stay {
    var kindName: String { ["hotel": tr("Отель", "Hotel"), "apartment": tr("Апартаменты", "Apartment"), "guest_house": tr("Гостевой дом", "Guest house"), "hostel": tr("Хостел", "Hostel")][type] ?? tr("Жильё", "Stay") }
    var caption: String { let k = "\(km.formatted(.number.precision(.fractionLength(1)).locale(locale))) \(tr("км от центра", "km from centre"))"; return [stars.map { "\(kindName) \(Int($0))★" } ?? kindName, k].joined(separator: ", ") }
}
private let AMENITIES: [String: (String, String, String)] = ["wifi": ("wifi", "Вайфай", "Wi-Fi"), "pool": ("figure.pool.swim", "Бассейн", "Pool"), "parking": ("parkingsign", "Парковка", "Parking"), "breakfast": ("cup.and.saucer", "Завтрак", "Breakfast"), "ac": ("snowflake", "Кондиционер", "Air conditioning")]
private let STAY_KINDS: [(id: String, ru: String, en: String)] = [("", "Все", "All"), ("hotel", "Отели", "Hotels"), ("apartment", "Апартаменты", "Apartments"), ("guest_house", "Гостевые дома", "Guest houses"), ("hostel", "Хостелы", "Hostels")]
extension StayQuery {
    /// Жильё города. Для городов вне нашей базы отели находят Карты Apple.
    func load(_ currency: String) async throws -> StayResult {
        let r = try await API.get(API.query("/stays", ["place": place.id, "checkin": checkin, "checkout": checkout, "adults": "\(people)", "currency": currency]), as: StayResult.self)
        if !r.stays.isEmpty { return r }
        return StayResult(configured: false, stays: await Live.apple(place, "hotels").map(stay), links: r.links)
    }
    func stay(_ p: Poi) -> Stay {
        let what = "\(p.nameLocal ?? p.name), \(place.name.en)"
        return Stay(id: p.id, name: p.name, type: p.sort ?? "", lat: p.lat, lon: p.lon, km: p.km ?? 0, stars: nil, rating: nil, reviews: nil, photo: p.photo, amenities: [], total: nil, currency: nil, links: [Partner(name: "Booking.com", url: API.query("https://www.booking.com/searchresults.html", ["ss": what, "checkin": checkin, "checkout": checkout, "group_adults": "\(people)", "no_rooms": "1"])), Partner(name: "Google Hotels", url: API.query("https://www.google.com/travel/search", ["q": what, "hl": Prefs.lang]))], nameLocal: p.nameLocal, website: p.website, phone: p.phone, address: p.address, wd: p.wd)
    }
    func key(_ s: Stay) -> String { "stay:\(s.id):\(checkin):\(checkout):\(people)" }
}
struct StayResultsView: View {
    @Environment(AppModel.self) private var app
    let query: StayQuery
    @State private var kind = ""
    @State private var result: StayResult?
    @State private var failed = false
    var body: some View {
        let n = Day.between(query.checkin, query.checkout)
        ZStack {
            if let r = result {
                let list = r.stays.filter { kind.isEmpty || $0.type == kind }.sorted { r.configured ? ($0.total ?? .infinity) < ($1.total ?? .infinity) : false }
                Page(gap: 22) {
                    VStack(alignment: .leading, spacing: 2) { Text(query.place.name.s).font(.title2.bold()); Text("\(Day.range(query.checkin, query.checkout)), \(nights(n))").foregroundStyle(.secondary) }
                    ChipRow(options: STAY_KINDS.filter { k in k.id.isEmpty || r.stays.contains { $0.type == k.id } }.map { (id: $0.id, label: tr($0.ru, $0.en)) }, on: { $0 == kind }) { i in withAnimation(.snappy) { kind = i } }
                    ForEach(list) { s in Button { app.open(.stay(s, query)) } label: { StayRow(stay: s, best: best(s), nights: n) }.buttonStyle(Press(scale: 0.985)) }
                    if list.isEmpty { Blank(icon: "bed.double", title: tr("Жильё не нашлось", "No stays found"), line: tr("Посмотрите у партнёров.", "Check our partners.")) }
                    Partners(title: tr("Весь город у партнёров", "The whole city with partners"), links: r.links)
                }
            } else if failed { Retry { Task { await load() } } } else { ProgressView().controlSize(.large) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.page).screen(tr("Жильё", "Stays")).task { if result == nil { await load() } }
    }
    private func load() async { failed = false; do { result = try await query.load(app.currency) } catch { failed = true } }
    private func best(_ s: Stay) -> Quote? { (app.quotes[query.key(s)] ?? [:]).values.min { $0.price < $1.price } }
}
private struct StayRow: View {
    let stay: Stay, best: Quote?, nights: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            PlacePhoto(poi: stay.poi).frame(height: 210).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)).padding(.bottom, 6)
            HStack(alignment: .top) { Text(stay.name).font(.title3.weight(.semibold)).multilineTextAlignment(.leading); Spacer(); if let r = stay.rating { Text(r.formatted(.number.precision(.fractionLength(1)).locale(locale))).font(.subheadline.bold()).foregroundStyle(Color.good) } }
            Text(stay.caption).font(.subheadline).foregroundStyle(.secondary)
            if let total = stay.total ?? best?.price, let c = stay.total == nil ? best?.currency : stay.currency { HStack(alignment: .firstTextBaseline, spacing: 6) { Text(money(total, c)).font(.title3.bold()).monospacedDigit(); Text(tr("за \(Tripuxa.nights(nights))", "for \(Tripuxa.nights(nights))")).font(.footnote).foregroundStyle(.secondary) } } else { Text(tr("Узнать цену", "Check the price")).font(.subheadline.weight(.medium)).foregroundStyle(Color.accent) }
        }.foregroundStyle(Color.primary).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
    }
}
struct StayPage: View {
    @Environment(AppModel.self) private var app
    let stay: Stay, query: StayQuery
    @State private var add = false
    private var trip: Trip? { app.trips.first { $0.id == query.trip } }
    private func item(_ cost: Double?, _ from: String) -> JSON { var j = stay.poi.item; j["kind"] = "stay"; j["day"] = 0; j["cost"] = (cost ?? stay.total).orNull; j["note"] = from; j["url"] = stay.links?.first { $0.name == from }?.url ?? stay.links?.first?.url ?? ""; return j }
    private func choose(_ cost: Double?, _ from: String) async throws {
        guard let id = query.trip else { add = true; return }
        try await app.put(item(cost, from), in: id)
        Haptic.good(); app.say(tr("Жильё в поездке", "The stay is in your trip")); app.openTrip(id)
    }
    var body: some View {
        let now = trip?.items?.contains { $0.kind == "stay" && $0.ref == stay.id } == true
        PoiPage(poi: stay.poi, place: query.place) {
            VStack(alignment: .leading, spacing: 10) {
                Text("\(Day.range(query.checkin, query.checkout)), \(nights(Day.between(query.checkin, query.checkout)))").foregroundStyle(.secondary)
                if let t = stay.total, let c = stay.currency { Text(money(t, c)).font(.system(size: 34, weight: .bold)).monospacedDigit() }
            }
            if !stay.amenities.isEmpty { Group2 { ForEach(stay.amenities, id: \.self) { a in if let x = AMENITIES[a] { Row(icon: x.0, label: tr(x.1, x.2)); if a != stay.amenities.last { Rule() } } } } }
            if let links = stay.links, !links.isEmpty { Quotes(key: query.key(stay), links: links, currency: trip?.currency ?? app.currency, pick: { try await choose($0, $1) }) }
        } foot: {
            if now { BigButton(title: tr("Выбрать другое жильё", "Choose another stay"), soft: true) { app.open(.stayResults(query)) } }
            else { BigButton(title: query.trip == nil ? tr("Добавить в поездку", "Add to the trip") : tr("Выбрать это жильё", "Choose this stay")) { try await choose(nil, "") } }
        }
        .sheet(isPresented: $add) { AddSheet(place: query.place, start: query.checkin, end: query.checkout, items: [item(best?.price, best?.name ?? "")]) }
    }
    private var best: (name: String, price: Double)? { (app.quotes[query.key(stay)] ?? [:]).filter { $0.value.currency == app.currency }.min { $0.value.price < $1.value.price }.map { ($0.key, $0.value.price) } }
}
