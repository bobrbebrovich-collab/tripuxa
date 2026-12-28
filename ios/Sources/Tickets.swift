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
    @State private var picking: Int?
    @State private var cheap: [Cheap] = []
    init(to: Place?) { _to = State(initialValue: to) }
    var body: some View {
        @Bindable var app = app
        Page {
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
            BigButton(title: tr("Найти билеты", "Find flights"), disabled: app.home == nil || to == nil || app.home == to) {
                guard let from = app.home, let to else { return }
                app.open(.flightResults(FlightQuery(from: from, to: to, depart: Day.iso(app.start), back: round ? Day.iso(max(app.start, app.end)) : nil, people: app.people)))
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
            DemoNote()
        }
        .screen(tr("Билеты", "Flights"))
        .onChange(of: app.start) { if app.end < app.start { app.end = Calendar.current.date(byAdding: .day, value: 5, to: app.start)! } }
        .task(id: app.home?.iata) { if let code = app.home?.iata, !code.isEmpty { cheap = (try? await API.get("/flights/cheapest?from=\(code)&currency=\(app.currency)", as: CheapList.self))?.directions ?? [] } }
        .sheet(item: Binding(get: { picking.map { Pick(id: $0) } }, set: { picking = $0?.id })) { p in PlacePicker(title: p.id == 0 ? tr("Откуда", "From") : tr("Куда", "To"), flights: true) { if p.id == 0 { app.home = $0 } else { to = $0 } } }
    }
    private struct Pick: Identifiable { let id: Int }
}

struct FlightResultsView: View {
    @Environment(AppModel.self) private var app
    let query: FlightQuery
    @State private var fast = false
    @State private var direct = false
    @State private var open: Offer?
    var body: some View {
        Loaded(API.query("/flights", ["from": query.from.iata, "to": query.to.iata, "depart": query.depart, "ret": query.back, "adults": "\(query.people)", "currency": app.currency]), as: FlightResult.self) { r in
            let all = r.offers.filter { !direct || $0.transfers == 0 }.sorted { fast ? ($0.minutes ?? .max) < ($1.minutes ?? .max) : $0.price < $1.price }
            Page(gap: 12) {
                VStack(alignment: .leading, spacing: 2) { Text("\(query.from.name.s) – \(query.to.name.s)").font(.title2.bold()); Text("\(Day.range(query.depart, query.back)), \(plural(query.people, "человек", "человека", "человек", "person", "people"))").foregroundStyle(.secondary) }
                if !r.offers.isEmpty { ChipRow(options: [(id: 0, label: tr("Дешевле", "Cheapest")), (id: 1, label: tr("Быстрее", "Fastest")), (id: 2, label: tr("Прямые", "Direct"))], on: { $0 == 2 ? direct : fast == ($0 == 1) }) { i in withAnimation(.snappy) { if i == 2 { direct.toggle() } else { fast = i == 1 } } } }
                ForEach(all) { o in Button { open = o } label: { TicketView(offer: o) }.buttonStyle(Press(scale: 0.985)) }
                if all.isEmpty { Blank(icon: "airplane", title: r.configured ? tr("Билетов не нашлось", "No flights found") : tr("Цены пока не подключены", "Prices are not connected yet"), line: tr("Посмотрите у партнёров на ваши даты.", "Check our partners for your dates.")) }
                Partners(title: tr("Посмотреть у партнёров", "Check with partners"), links: r.links).padding(.top, 10)
                DemoNote()
            }
        }
        .background(Color.page).screen(tr("Билеты", "Flights"))
        .sheet(item: $open) { FlightSheet(offer: $0, query: query) }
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
    @Environment(\.openURL) private var openURL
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
            Group2 { Row(icon: "airplane", label: offer.airline.name); Rule(); RowButton(icon: "suitcase", label: tr("Добавить в поездку", "Add to a trip")) { add = true } }
            Note(API.live ? tr("Цена могла измениться. Точную покажет сайт партнёра.", "The price may have changed. The partner’s site shows the exact one.") : tr("Макет: рейс и цена вымышлены.", "Mock-up: the flight and price are invented."))
        } foot: { BigButton(title: tr("Купить на сайте партнёра", "Buy on the partner’s site"), disabled: offer.url == nil) { if let u = offer.url, let url = Pictures.url(u) { openURL(url) } } }
        .sheet(isPresented: $add) { AddSheet(place: query.to, start: query.depart, end: query.back, items: [["kind": "flight", "title": "\(query.from.name.s) – \(query.to.name.s)", "cost": offer.price, "time": Day.time(offer.departAt), "note": offer.airline.name]]) }
    }
}
/// Куда добавить: в готовую поездку или в новую.
struct AddSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let place: Place, start: String?, end: String?, items: [JSON]
    var body: some View {
        SheetPage(title: tr("Добавить в поездку", "Add to a trip")) {
            if !app.trips.isEmpty { Group2 { ForEach(app.trips) { t in RowButton(icon: "suitcase", label: t.title, sub: Day.range(t.start_date, t.end_date), chevron: false) { save { try await app.add(items, to: t); return t } }; if t != app.trips.last { Rule() } } } }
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
            DemoNote()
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
struct StayResultsView: View {
    @Environment(AppModel.self) private var app
    let query: StayQuery
    @State private var sort = 0
    @State private var open: Stay?
    var body: some View {
        let n = Day.between(query.checkin, query.checkout)
        Loaded(API.query("/stays", ["place": query.place.id, "checkin": query.checkin, "checkout": query.checkout, "adults": "\(query.people)", "currency": app.currency]), as: StayResult.self) { r in
            let list = r.stays.sorted { a, b in sort == 0 ? (a.total ?? .infinity) < (b.total ?? .infinity) : sort == 1 ? (a.rating ?? 0) > (b.rating ?? 0) : a.km < b.km }
            Page(gap: 12) {
                VStack(alignment: .leading, spacing: 2) { Text(query.place.name.s).font(.title2.bold()); Text("\(Day.range(query.checkin, query.checkout)), \(nights(n))").foregroundStyle(.secondary) }
                ChipRow(options: [(id: 0, label: tr("Дешевле", "Cheapest")), (id: 1, label: tr("Рейтинг", "Rating")), (id: 2, label: tr("Ближе к центру", "Closest"))], on: { $0 == sort }) { i in withAnimation(.snappy) { sort = i } }
                ForEach(list) { s in Button { open = s } label: { StayRow(stay: s, nights: n) }.buttonStyle(Press(scale: 0.985)) }
                if list.isEmpty { Blank(icon: "bed.double", title: tr("Жильё не нашлось", "No stays found"), line: tr("Попробуйте другие даты.", "Try other dates.")) }
                Partners(title: tr("Посмотреть у партнёров", "Check with partners"), links: r.links).padding(.top, 10)
                DemoNote()
            }
        }
        .background(Color.page).screen(tr("Жильё", "Stays"))
        .sheet(item: $open) { StaySheet(stay: $0, query: query) }
    }
}
private struct StayRow: View {
    let stay: Stay, nights: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let photo = stay.photo, !photo.isEmpty { Photo(name: photo, size: 900, icon: "bed.double").frame(height: 160).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous)) }
            HStack(alignment: .top) { Text(stay.name).font(.body.weight(.semibold)).multilineTextAlignment(.leading); Spacer(); if let r = stay.rating { Text(r.formatted(.number.precision(.fractionLength(1)).locale(locale))).font(.subheadline.bold()).foregroundStyle(Color.good) } }
            Text(stay.caption).font(.subheadline).foregroundStyle(.secondary)
            if let total = stay.total, let c = stay.currency { HStack(alignment: .firstTextBaseline, spacing: 6) { Text(money(total, c)).font(.title3.bold()).monospacedDigit(); Text(tr("за \(Tripuxa.nights(nights))", "for \(Tripuxa.nights(nights))")).font(.footnote).foregroundStyle(.secondary) } } else { Text(tr("Цена на сайте партнёра", "Price on the partner’s site")).font(.footnote).foregroundStyle(.secondary) }
        }.foregroundStyle(Color.primary).frame(maxWidth: .infinity, alignment: .leading).padding(16).background(Color.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}
private struct StaySheet: View {
    let stay: Stay, query: StayQuery
    @State private var add = false
    var body: some View {
        SheetPage(title: stay.name, tall: true) {
            if let photo = stay.photo, !photo.isEmpty { Photo(name: photo, size: 1200, icon: "bed.double").frame(height: 220).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)) }
            VStack(alignment: .leading, spacing: 4) { if let t = stay.total, let c = stay.currency { Text(money(t, c)).font(.system(size: 34, weight: .bold)).monospacedDigit() }; Text(stay.caption).foregroundStyle(.secondary); if let r = stay.rating { Text("★ \(r.formatted(.number.precision(.fractionLength(1)).locale(locale)))" + (stay.reviews.map { ", " + plural($0, "отзыв", "отзыва", "отзывов", "review", "reviews") } ?? "")) } }
            if !stay.amenities.isEmpty { Group2 { ForEach(stay.amenities, id: \.self) { a in if let x = AMENITIES[a] { Row(icon: x.0, label: tr(x.1, x.2)); if a != stay.amenities.last { Rule() } } } } }
            if let links = stay.links, !links.isEmpty { Partners(title: tr("Забронировать", "Book"), links: links) }
            DemoNote()
        } foot: { BigButton(title: tr("Добавить в поездку", "Add to a trip")) { add = true } }
        .sheet(isPresented: $add) { AddSheet(place: query.place, start: query.checkin, end: query.checkout, items: [["kind": "stay", "title": stay.name, "lat": stay.lat, "lon": stay.lon, "cost": stay.total.orNull]]) }
    }
}
