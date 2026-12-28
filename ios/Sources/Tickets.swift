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
    @State private var ride: Ride
    @State private var picking: Int?
    @State private var cheap: [Cheap] = []
    init(to: Place?, ride: Ride) { _to = State(initialValue: to); _ride = State(initialValue: ride) }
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

/// Самолёт, поезд, автобус: крупно и со значком.
struct RidePicker: View {
    @Binding var ride: Ride
    @Namespace private var space
    var body: some View {
        HStack(spacing: 0) { ForEach(Ride.allCases, id: \.self) { r in
            Button { UISelectionFeedbackGenerator().selectionChanged(); withAnimation(.snappy(duration: 0.25)) { ride = r } } label: {
                VStack(spacing: 5) { Image(systemName: r.icon).font(.title3.weight(.medium)).frame(height: 24); Text(r.name).font(.footnote.weight(.semibold)) }
                    .foregroundStyle(ride == r ? Color.onAccent : Color.primary).frame(maxWidth: .infinity, minHeight: 62)
                    .background { if ride == r { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.accent).matchedGeometryEffect(id: "on", in: space) } }.contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityAddTraits(ride == r ? .isSelected : [])
        } }.padding(4).background(Color.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}
/// Направления, у которых на сайте Lux Express есть своя страница.
private let LUX: Set<String> = ["kaunas-warsaw", "parnu-riga", "parnu-viljandi", "riga-daugavpils", "riga-klaipeda", "riga-liepaja", "riga-parnu", "riga-st-petersburg", "riga-tallinn", "riga-tartu", "riga-vilnius", "riga-warsaw", "st-petersburg-helsinki", "st-petersburg-riga", "st-petersburg-tallinn", "suwalki-vilnius", "tallinn-haapsalu", "tallinn-kardla", "tallinn-kuressaare", "tallinn-narva", "tallinn-parnu", "tallinn-riga", "tallinn-st-petersburg", "tallinn-tartu", "tallinn-vilnius", "tallinn-voru", "tallinn-warsaw", "tartu-narva", "tartu-parnu", "tartu-riga", "tartu-viljandi", "vilnius-riga", "vilnius-suwalki", "vilnius-tallinn", "vilnius-warsaw", "warsaw-kaunas", "warsaw-riga", "warsaw-tallinn", "warsaw-vilnius"]
extension FlightQuery {
    /// Код аэропорта или название вокзала.
    func point(_ code: String, _ city: Place) -> String { code.isEmpty ? city.name.s : code }
    var title: String { "\(from.name.s) – \(to.name.s)" }
    func path(_ base: String, _ more: [String: String?] = [:]) -> String {
        API.query(base, ["from": from.iata, "to": to.iata, "a": from.id, "alat": "\(from.lat)", "alon": "\(from.lon)", "acc": from.cc, "b": to.id, "blat": "\(to.lat)", "blon": "\(to.lon)", "bcc": to.cc, "depart": depart, "ret": back, "adults": "\(people)", "currency": Prefs.currency, "ride": ride.rawValue, "card": Prefs.card].merging(more) { $1 })
    }
    @MainActor func load() async throws -> FlightResult { await Live.fares(self); return try await API.get(path("/flights"), as: FlightResult.self) }
    /// Поезда и автобусы: поиск партнёра на ваши города и дату. Сначала сервисы, где маршрут уже подставлен.
    var ground: [Partner] {
        func slug(_ s: String) -> String { s.lowercased().replacingOccurrences(of: " ", with: "-") }
        let cis = ["RU", "BY", "KZ", "UZ", "KG", "AM", "GE", "AZ", "TJ", "MD"], asia = ["TH", "VN", "KH", "LA", "MY", "SG", "ID", "PH", "IN", "LK"], europe = ["FR", "DE", "IT", "ES", "PT", "CH", "AT", "CZ", "BE", "NL", "PL", "HU", "SK", "GB", "IE", "DK", "SE", "NO", "FI", "HR", "SI", "GR", "RO", "BG", "RS", "LT", "LV", "EE", "LU"]
        let both = [from.cc, to.cc], train = ride == .train
        func inside(_ list: [String]) -> Bool { both.allSatisfy(list.contains) }
        var out: [Partner] = []
        if both.contains(where: cis.contains) { out.append(Partner(name: tr("Яндекс Расписания", "Yandex Schedules"), url: API.query("https://rasp.yandex.ru/search/\(train ? "train" : "bus")/", ["fromName": from.name.ru, "toName": to.name.ru, "when": depart]))) }
        if asia.contains(to.cc) { out.append(Partner(name: "12Go", url: API.query("https://12go.asia/en/travel/\(slug(from.name.en))/\(slug(to.name.en))", ["date": depart, "people": "\(people)"]))) }
        if inside(europe) { out.append(Partner(name: "Omio", url: train ? "https://www.omio.com/trains/\(API.escape(slug(from.name.en)))/\(API.escape(slug(to.name.en)))" : "https://www.omio.com/")) }
        // Lux Express: страница маршрута, где уже подставлены города
        let lux = [slug(from.name.en), slug(to.name.en)].map { $0 == "saint-petersburg" ? "st-petersburg" : $0 }.joined(separator: "-")
        if !train, LUX.contains(lux) { out.append(Partner(name: "Lux Express", url: "https://luxexpress.eu/\(["ru", "lv", "lt", "pl"].contains(Prefs.lang) ? Prefs.lang : "en")/routes/\(lux)/")) }
        out.append(Partner(name: "Rome2Rio", url: "https://www.rome2rio.com/map/\(API.escape(from.name.en))/\(API.escape(to.name.en))"))
        if let u = webURL("https://www.google.com/maps/dir/", ["api": "1", "origin": "\(from.lat),\(from.lon)", "destination": "\(to.lat),\(to.lon)", "travelmode": "transit"]) { out.append(Partner(name: tr("Google Карты", "Google Maps"), url: u.absoluteString)) }
        // Перевозчики страны: город и дату выбирают уже на сайте
        if train {
            if inside(["RU"]) { out.append(Partner(name: tr("РЖД", "Russian Railways"), url: "https://www.rzd.ru/")) }
            if inside(["BY"]) { out.append(Partner(name: tr("Белорусская железная дорога", "Belarusian Railway"), url: "https://pass.rw.by/")) }
            if inside(["US"]) { out.append(Partner(name: "Amtrak", url: "https://www.amtrak.com/")) }
            if inside(["IT"]) { out.append(Partner(name: "Trenitalia", url: "https://www.trenitalia.com/")) }
            if inside(["DE"]) { out.append(Partner(name: "Deutsche Bahn", url: "https://www.bahn.de/")) }
            if inside(["FR"]) { out.append(Partner(name: "SNCF Connect", url: "https://www.sncf-connect.com/")) }
            if inside(["ES"]) { out.append(Partner(name: "Renfe", url: "https://www.renfe.com/")) }
            if inside(["GB"]) { out.append(Partner(name: "National Rail", url: "https://www.nationalrail.co.uk/")) }
            if inside(["TR"]) { out.append(Partner(name: "TCDD", url: "https://ebilet.tcddtasimacilik.gov.tr/")) }
        } else {
            if inside(europe + ["TR", "UA"]) || inside(["US", "CA", "MX"]) { out.append(Partner(name: "FlixBus", url: "https://www.flixbus.com/")) }
            if inside(["TR"]) { out.append(Partner(name: "obilet", url: "https://www.obilet.com/")) }
            if inside(["IN"]) { out.append(Partner(name: "redBus", url: "https://www.redbus.in/")) }
        }
        return out
    }
    var reversed: FlightQuery { FlightQuery(from: to, to: from, depart: back ?? depart, back: nil, people: people, ride: ride, trip: trip, after: back.map { Day.between(depart, $0) }) }
    func item(_ o: Offer?, links: [Partner]) -> JSON {
        let url = (o?.url).flatMap { $0.hasPrefix("http") ? $0 : nil } ?? links.first?.url ?? ""
        return ["kind": "flight", "title": title, "cost": (o?.price).orNull, "note": [Day.range(o?.departAt ?? depart, o?.returnAt ?? back), o?.airline.name ?? ride.name].joined(separator: ", "), "url": url, "time": o.map { Day.time($0.departAt) }.orNull, "day": after ?? 0, "ref": "ride:" + ride.rawValue + (after == nil ? "" : ":back")]
    }
}
/// Билеты на выбранные даты: цены уже найдены, соседние дни видны сверху.
struct FlightResultsView: View {
    @Environment(AppModel.self) private var app
    @State private var q: FlightQuery
    @State private var result: FlightResult?
    @State private var days: [FareDay] = []
    @State private var failed = false
    @State private var fast = false
    @State private var direct = false
    @State private var open: Offer?
    init(query: FlightQuery) { _q = State(initialValue: query) }
    var body: some View {
        ZStack {
            Page(gap: 16) {
                VStack(alignment: .leading, spacing: 2) { Text(q.title).font(.title2.bold()); Text("\(Day.range(q.depart, q.back)), \(plural(q.people, "человек", "человека", "человек", "person", "people"))").foregroundStyle(.secondary) }
                RidePicker(ride: $q.ride)
                if days.contains(where: { $0.price != nil || ($0.trips ?? 0) > 0 }) { strip }
                if let r = result { offers(r) } else if failed { Retry { Task { await load() } } } else { ProgressView().controlSize(.large).frame(maxWidth: .infinity, minHeight: 260) }
            }
        }
        .background(Color.page).screen(tr("Билеты", "Tickets"))
        .onChange(of: q.ride) { result = nil; days = [] }
        .task(id: q) { await load() }
        .sheet(item: $open) { FlightSheet(offer: $0, query: $0.departAt.hasPrefix(q.back ?? "-") && result?.back?.contains($0) == true ? q.reversed : q, links: links) }
        .tour("ticket") { for _ in 0..<40 where open == nil { open = result?.offers.first; try? await Task.sleep(for: .milliseconds(500)) } }
    }
    private var links: [Partner] { q.ride == .plane ? result?.links ?? [] : q.ground }
    private func load() async {
        failed = false
        let ask = q, from = max(Day.today, Day.add(q.depart, -2))
        do { let r = try await ask.load(); if ask == q { withAnimation(.easeOut(duration: 0.2)) { result = r } } } catch { if ask == q, !Task.isCancelled { result = nil; failed = true } }
        let d = (try? await API.get(ask.path("/flights/calendar", ["start": from, "count": "14"]), as: FareDays.self))?.days ?? []
        if ask == q { days = d }
    }
    private var strip: some View {
        let low = days.compactMap(\.price).min()
        return ScrollView(.horizontal) { HStack(spacing: 8) { ForEach(days, id: \.date) { d in
            let on = d.date == q.depart
            Button { UISelectionFeedbackGenerator().selectionChanged(); let n = q.back.map { Day.between(q.depart, $0) }; q = FlightQuery(from: q.from, to: q.to, depart: d.date, back: n.map { Day.add(d.date, $0) }, people: q.people, ride: q.ride, trip: q.trip) } label: {
                VStack(spacing: 3) { Text(Day.short(d.date)).font(.caption).opacity(0.75); Text(d.price.map { money($0, app.currency) } ?? d.trips.flatMap { $0 > 0 ? plural($0, "рейс", "рейса", "рейсов", "trip", "trips") : nil } ?? "–").font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(on ? Color.onAccent : d.price != nil && d.price == low ? Color.good : Color.primary) }
                    .foregroundStyle(on ? Color.onAccent : Color.primary).padding(.horizontal, 12).frame(minWidth: 82, minHeight: 54).background(on ? Color.accent : Color.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }.buttonStyle(Press()).accessibilityAddTraits(on ? .isSelected : [])
        } } }.scrollIndicators(.hidden).scrollClipDisabled()
    }
    @ViewBuilder private func offers(_ r: FlightResult) -> some View {
        let land = q.ride != .plane, order = { (a: Offer, b: Offer) in fast ? (a.minutes ?? .max) < (b.minutes ?? .max) : land ? a.departAt < b.departAt : (a.price ?? .infinity) < (b.price ?? .infinity) }
        let all = r.offers.filter { land || !direct || $0.transfers == 0 }.sorted(by: order)
        if !r.offers.isEmpty {
            HStack {
                ChipRow(options: [(id: 0, label: land ? tr("Раньше", "Earliest") : tr("Дешевле", "Cheapest")), (id: 1, label: tr("Быстрее", "Fastest"))] + (q.ride == .plane ? [(id: 2, label: tr("Прямые", "Direct"))] : []), on: { $0 == 2 ? direct : fast == ($0 == 1) }) { i in withAnimation(.snappy) { if i == 2 { direct.toggle() } else { fast = i == 1 } } }
            }
            if r.exact == false { Text(tr("Ближайшие даты", "Nearest dates")).font(.headline) }
        }
        ForEach(all) { o in Button { open = o } label: { TicketView(offer: o, query: q, dates: r.exact == false) }.buttonStyle(Press(scale: 0.985)) }
        if all.isEmpty { Blank(icon: q.ride.icon, title: !land ? tr("Цены на эти даты смотрите у партнёров", "See partners for prices on these dates") : r.reach == false ? tr("Здесь лучше самолётом", "Better to fly") : tr("Расписание смотрите у партнёров", "See partners for the timetable")); if land, r.reach == false { BigButton(title: tr("Показать самолёты", "Show flights")) { withAnimation { q.ride = .plane } } } }
        if let near = r.near?.filter({ !direct || $0.transfers == 0 }), !near.isEmpty {
            Heading(tr("Соседние даты", "Nearby dates")).padding(.top, 6)
            ForEach(near) { o in Button { open = o } label: { TicketView(offer: o, query: q, dates: true) }.buttonStyle(Press(scale: 0.985)) }
        }
        if let back = r.back, !back.isEmpty {
            Heading(tr("Обратно", "Return")).padding(.top, 6)
            ForEach(back.sorted(by: order)) { o in Button { open = o } label: { TicketView(offer: o, query: q.reversed) }.buttonStyle(Press(scale: 0.985)) }
        }
        if land, !all.isEmpty { Note(tr("Это расписание перевозчиков. Цену и места показывает их сайт.", "This is the carriers’ timetable. Their site shows prices and seats.")) }
        Partners(title: all.isEmpty ? tr("Поискать у партнёров", "Search with partners") : land ? tr("Другие сервисы", "Other services") : tr("Проверить цену", "Check the price"), links: links)
    }
}
private func stops(_ n: Int) -> String { n == 0 ? tr("прямой", "direct") : plural(n, "пересадка", "пересадки", "пересадок", "stop", "stops") }
private struct Leg: View {
    let from: String, to: String, depart: String, arrive: String?, minutes: Int?, transfers: Int
    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 0) { Text(Day.time(depart)).font(.title3.weight(.semibold)); Text(from.isEmpty ? " " : from).font(.footnote).foregroundStyle(.secondary).lineLimit(1) }
            VStack(spacing: 3) { Text(minutes.map(duration) ?? "").font(.caption); Capsule().fill(Color.fill).frame(height: 2); Text(from.isEmpty ? " " : stops(transfers)).font(.caption) }.foregroundStyle(.secondary).frame(maxWidth: .infinity)
            VStack(alignment: .trailing, spacing: 0) { Text(arrive.map(Day.time) ?? " ").font(.title3.weight(.semibold)); Text(to.isEmpty ? " " : to).font(.footnote).foregroundStyle(.secondary) }
        }.monospacedDigit().foregroundStyle(Color.primary)
    }
}
private struct TicketView: View {
    let offer: Offer
    let query: FlightQuery
    var dates = false
    var body: some View {
        let ride = query.ride, from = query.point(offer.from, query.from), to = query.point(offer.to, query.to)
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) { Text(offer.price.map { money($0, offer.currency) } ?? offer.airline.name).font(.title3.bold()).monospacedDigit().lineLimit(1).foregroundStyle(Color.primary); Spacer(); Image(systemName: ride.icon).font(.footnote); if offer.price != nil { Text(offer.airline.name).font(.footnote).lineLimit(1) } }.foregroundStyle(.secondary)
            if dates { Text(Day.range(offer.departAt, offer.returnAt)).font(.subheadline.weight(.medium)).foregroundStyle(Color.primary) }
            Leg(from: from, to: to, depart: offer.departAt, arrive: offer.arriveAt, minutes: offer.minutes, transfers: offer.transfers)
            if let back = offer.returnAt { Leg(from: to, to: from, depart: back, arrive: offer.returnArriveAt, minutes: offer.returnMinutes, transfers: offer.returnTransfers ?? 0) }
        }.padding(16).background(Color.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}
private struct FlightSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let offer: Offer, query: FlightQuery, links: [Partner]
    @State private var add = false
    var body: some View {
        SheetPage(title: query.title, tall: true) {
            HStack(alignment: .firstTextBaseline, spacing: 10) { Text(offer.price.map { money($0, offer.currency) } ?? offer.airline.name).font(.system(size: offer.price == nil ? 28 : 38, weight: .bold)).monospacedDigit(); Spacer(); Text(plural(query.people, "человек", "человека", "человек", "person", "people")).foregroundStyle(.secondary) }
            VStack(alignment: .leading, spacing: 18) {
                let from = query.point(offer.from, query.from), to = query.point(offer.to, query.to)
                Text(Day.long(offer.departAt)).font(.subheadline.weight(.medium))
                Leg(from: from, to: to, depart: offer.departAt, arrive: offer.arriveAt, minutes: offer.minutes, transfers: offer.transfers)
                if let back = offer.returnAt { Divider(); Text(Day.long(back)).font(.subheadline.weight(.medium)); Leg(from: to, to: from, depart: back, arrive: offer.returnArriveAt, minutes: offer.returnMinutes, transfers: offer.returnTransfers ?? 0) }
            }.padding(16).background(Color.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            Group2 { Row(icon: query.ride.icon, label: offer.airline.name) }
            if offer.price == nil { Note(tr("Цену покажет сайт перевозчика, оплата там же, внутри приложения.", "The carrier’s site shows the price. You pay there without leaving the app.")) }
            Partners(title: tr("Проверить цену", "Check the price"), links: links)
        } foot: {
            HStack(spacing: 10) {
                if query.trip != nil { BigButton(title: tr("Выбрать", "Choose")) { try await take() } }
                else {
                    BigButton(title: tr("Купить", "Buy"), disabled: page == nil) { if let page { InApp.open(page) } }
                    SideButton(icon: "suitcase", label: tr("В поездку", "Add to a trip")) { add = true }
                }
            }
        }
        .sheet(isPresented: $add) { AddSheet(place: query.to, start: query.depart, end: query.back, items: [item]) }
    }
    private var page: URL? { (offer.url.flatMap { $0.hasPrefix("http") ? $0 : nil } ?? links.first?.url).flatMap(Pictures.url) }
    private var item: JSON { query.item(offer, links: links) }
    private func take() async throws { guard let trip = query.trip else { return }; try await app.put(item, in: trip); Haptic.good(); dismiss(); app.openTrip(trip) }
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
        await Live.fill(place)
        let r = try await API.get(API.query("/stays", ["place": place.id, "checkin": checkin, "checkout": checkout, "adults": "\(people)", "currency": currency, "card": Prefs.card]), as: StayResult.self)
        if !r.stays.isEmpty { return r }
        return StayResult(configured: false, stays: await Live.apple(place, "hotels").map(stay), links: r.links)
    }
    func stay(_ p: Poi) -> Stay {
        let what = "\(p.nameLocal ?? p.name), \(place.name.en)"
        return Stay(id: p.id, name: p.name, type: p.sort ?? "", lat: p.lat, lon: p.lon, km: p.km ?? 0, stars: nil, rating: nil, reviews: nil, photo: p.photo, amenities: [], total: nil, currency: nil, links: [Partner(name: "Booking.com", url: API.query("https://www.booking.com/searchresults.html", ["ss": what, "checkin": checkin, "checkout": checkout, "group_adults": "\(people)", "no_rooms": "1"])), Partner(name: "Google Hotels", url: API.query("https://www.google.com/travel/search", ["q": what, "hl": Prefs.lang]))], nameLocal: p.nameLocal, website: p.website, phone: p.phone, address: p.address, wd: p.wd)
    }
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
                    ChipRow(options: STAY_KINDS.filter { k in k.id.isEmpty || r.stays.contains { $0.type == k.id } }.map { (id: $0.id, label: trText($0.ru, $0.en)) }, on: { $0 == kind }) { i in withAnimation(.snappy) { kind = i } }
                    ForEach(list) { s in Button { app.open(.stay(s, query)) } label: { StayRow(stay: s, nights: n) }.buttonStyle(Press(scale: 0.985)) }
                    if list.isEmpty { Blank(icon: "bed.double", title: tr("Жильё не нашлось", "No stays found"), line: "") }
                    Partners(title: tr("Весь город", "The whole city"), links: r.links)
                }
            } else if failed { Retry { Task { await load() } } } else { ProgressView().controlSize(.large) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.page).screen(tr("Жильё", "Stays")).task { if result == nil { await load() } }
    }
    private func load() async { failed = false; do { result = try await query.load(app.currency) } catch { failed = true } }
}
private struct StayRow: View {
    let stay: Stay, nights: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            PlacePhoto(poi: stay.poi).frame(height: 210).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)).padding(.bottom, 6)
            HStack(alignment: .top) { Text(stay.name).font(.title3.weight(.semibold)).multilineTextAlignment(.leading); Spacer(); if let r = stay.rating { Text(r.formatted(.number.precision(.fractionLength(1)).locale(locale))).font(.subheadline.bold()).foregroundStyle(Color.good) } }
            Text(stay.caption).font(.subheadline).foregroundStyle(.secondary)
            if let total = stay.total, let c = stay.currency { HStack(alignment: .firstTextBaseline, spacing: 6) { Text(money(total, c)).font(.title3.bold()).monospacedDigit(); Text(tr("за \(Tripuxa.nights(nights))", "for \(Tripuxa.nights(nights))")).font(.footnote).foregroundStyle(.secondary); } } else { Text(tr("Узнать цену", "Check the price")).font(.subheadline.weight(.medium)).foregroundStyle(Color.accent) }
        }.foregroundStyle(Color.primary).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
    }
}
struct StayPage: View {
    @Environment(AppModel.self) private var app
    let stay: Stay, query: StayQuery
    @State private var add = false
    @State private var book = false
    private var trip: Trip? { app.trips.first { $0.id == query.trip } }
    private var item: JSON { stay.item }
    var body: some View {
        let now = trip?.items?.contains { $0.kind == "stay" && $0.ref == stay.id } == true, saved = app.saved.contains { $0.id == stay.id }
        PoiPage(poi: stay.poi, place: query.place) {
            VStack(alignment: .leading, spacing: 4) {
                if let t = stay.total, let c = stay.currency { HStack(alignment: .firstTextBaseline, spacing: 10) { Text(money(t, c)).font(.system(size: 34, weight: .bold)).monospacedDigit() } }
                Text("\(Day.range(query.checkin, query.checkout)), \(nights(Day.between(query.checkin, query.checkout)))").foregroundStyle(.secondary)
            }
            if !stay.amenities.isEmpty { Group2 { ForEach(stay.amenities, id: \.self) { a in if let x = AMENITIES[a] { Row(icon: x.0, label: trText(x.1, x.2)); if a != stay.amenities.last { Rule() } } } } }
            if let links = stay.links, !links.isEmpty { Partners(title: tr("Проверить цену", "Check the price"), links: links) }
            if query.trip != nil, Contact.able(stay.poi) { Group2 { RowButton(icon: "envelope", label: tr("Написать отелю", "Write to the hotel")) { book = true } } }
        } foot: {
            HStack(spacing: 10) {
                if let id = query.trip {
                    if now { BigButton(title: tr("Выбрать другое", "Choose another"), soft: true) { app.open(.stayResults(query)) } }
                    else { BigButton(title: tr("Выбрать", "Choose")) { try await app.put(item, in: id); Haptic.good(); app.openTrip(id) } }
                } else {
                    BigButton(title: tr("Забронировать", "Book")) { book = true }
                    SideButton(icon: "suitcase", label: tr("В поездку", "Add to a trip")) { add = true }
                }
                SideButton(icon: saved ? "bookmark.fill" : "bookmark", label: tr("Сохранить", "Save")) { app.toggle(stay.poi, query.place) }
            }
        }
        .sheet(isPresented: $book) { BookSheet(poi: stay.poi, place: query.place, stay: query, links: stay.links ?? []) }.tour("room") { book = true }
        .sheet(isPresented: $add) { AddSheet(place: query.place, start: query.checkin, end: query.checkout, items: [item]) }
    }
}
extension Stay {
    var item: JSON { var j = poi.item; j["kind"] = "stay"; j["day"] = 0; j["cost"] = total.orNull; j["note"] = caption; j["url"] = links?.first?.url ?? ""; return j }
}
