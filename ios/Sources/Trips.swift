import SwiftUI

private let KIND_ICON = ["sight": "mappin", "food": "fork.knife", "stay": "bed.double", "flight": "airplane", "transport": "tram", "event": "ticket", "other": "circle.dotted"]
struct TripsView: View {
    @Environment(AppModel.self) private var app
    @State private var create = false
    var body: some View {
        let past = app.trips.filter { ($0.end_date ?? "9") < Day.today }, next = app.trips.filter { !past.contains($0) }
        Page(gap: 12) {
            if !app.tripsLoaded { ProgressView().frame(maxWidth: .infinity, minHeight: 200) }
            else if app.trips.isEmpty { Blank(icon: "suitcase", title: tr("Поездок пока нет", "No trips yet")); BigButton(title: tr("Собрать поездку", "Build a trip")) { app.open(.planner(nil)) } }
            ForEach(next) { t in Button { app.open(.trip(t.id)) } label: { TripRow(trip: t) }.buttonStyle(Press()) }
            if !past.isEmpty { Heading(tr("Прошедшие", "Past")).padding(.top, 12); ForEach(past) { t in Button { app.open(.trip(t.id)) } label: { TripRow(trip: t) }.buttonStyle(Press()) } }
        }
        .screen(tr("Поездки", "Trips"), large: true).refreshable { await app.loadTrips() }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { create = true } label: { Image(systemName: "plus") }.accessibilityLabel(tr("Новая поездка", "New trip")) } }
        .sheet(isPresented: $create) { TripForm(trip: nil) {} }
    }
}

extension Trip {
    var count: Int { start_date.flatMap { s in end_date.map { Day.between(s, $0) + 1 } } ?? (((items ?? []).compactMap(\.day).max() ?? -1) + 1) }
    func stays() -> StayQuery { let s = start_date ?? Day.add(Day.today, 21); return StayQuery(place: place, checkin: s, checkout: max(end_date ?? "", Day.add(s, 1)), people: travelers, trip: id) }
    func tickets(from: Place, ride: Ride = .plane) -> FlightQuery { let s = start_date ?? Day.add(Day.today, 21); return FlightQuery(from: from, to: place, depart: s, back: end_date, people: travelers, ride: ride, trip: id) }
}
extension Item {
    var spot: Spot? { lat.flatMap { a in lon.map { Spot(name: title, lat: a, lon: $0) } } }
    /// Цена из примера: её нельзя показывать без пометки.
    var demo: Bool { url?.hasSuffix("#demo") == true }
    var ride: Ride? { ref.flatMap { Ride(rawValue: $0.replacingOccurrences(of: "ride:", with: "").replacingOccurrences(of: ":back", with: "")) } }
    /// Место из базы по ссылке в пункте. Свой пункт открывается как обычная точка.
    @MainActor func poi(_ place: Place) async -> Poi? {
        for k in kind == "food" ? ["food", "cafe", "bar"] : kind == "stay" ? ["hotels"] : ["sights", "nature", "shopping"] { if let ref, let hit = (try? await API.get(API.query("/pois", ["place": place.id, "kind": k]), as: PoiList.self))?.items.first(where: { $0.id == ref }) { return hit } }
        guard let lat, let lon else { return nil }
        return Poi(id: ref ?? id, name: title, nameLocal: nil, kind: kind == "food" ? "food" : kind == "stay" ? "hotels" : "sights", sort: "", lat: lat, lon: lon, km: nil, address: address, hours: nil, phone: nil, website: nil, cuisine: nil, photo: photo, rating: nil)
    }
}

/// Вся поездка на одном экране: билеты, жильё, транспорт, дни и расходы.
struct TripView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var trip: Trip?
    @State private var failed = false
    @State private var edit = false
    @State private var item: ItemEdit?
    @State private var change: Item?
    @State private var askDelete = false
    @State private var pickHome = false
    @State private var offline = false
    private struct ItemEdit: Identifiable { let id = UUID(); let item: Item?; let day: Int?; var kind = "sight" }
    var body: some View {
        ZStack { if let trip { content(trip) } else if failed { Retry { Task { await load() } } } else { ProgressView().controlSize(.large) } }
            .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.page)
            .screen(trip?.title ?? "")
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Menu {
                Button(tr("Изменить", "Edit"), systemImage: "pencil") { edit = true }
                if let trip { ShareLink(item: summary(trip)) { Label(tr("Поделиться", "Share"), systemImage: "square.and.arrow.up") } }
                Button(tr("Удалить поездку", "Delete the trip"), systemImage: "trash", role: .destructive) { askDelete = true }
            } label: { Image(systemName: "ellipsis.circle") }.accessibilityLabel(tr("Ещё", "More")) } }
            .confirmationDialog(tr("Удалить поездку навсегда?", "Delete this trip for good?"), isPresented: $askDelete, titleVisibility: .visible) { Button(tr("Удалить", "Delete"), role: .destructive) { Task { do { _ = try await API.call("DELETE", "/trips/\(id)", nil, as: Done.self); await app.loadTrips(); dismiss() } catch { app.say(error) } } } }
            .sheet(isPresented: $edit) { TripForm(trip: trip) { Task { await load() } } }
            .tour("item") { item = trip?.items?.first { $0.kind == "food" }.map { ItemEdit(item: $0, day: $0.day) } }
            .sheet(item: $item) { e in if let trip { ItemForm(trip: trip, item: e.item, day: e.day, start: e.kind) { reload() } } }
            .sheet(item: $change) { old in if let trip { ReplaceSheet(trip: trip, old: old) { reload() } } }
            .sheet(isPresented: $pickHome) { PlacePicker(title: tr("Откуда едете?", "Where from?")) { p in app.home = p; if let trip { app.open(.flightResults(trip.tickets(from: p))) } } }
            .sheet(isPresented: $offline) { if let trip { OfflineSheet(trip: trip) } }
            .tour("offline") { offline = true }
            .task { await load() }
            // Билет или жильё могли выбрать на другом экране
            .onChange(of: app.trips) { Task { await load() } }
    }
    private func load() async { failed = false; do { trip = try await API.get("/trips/\(id)", as: TripBox.self).trip } catch { failed = trip == nil } }
    private func reload() { Task { await load(); await app.loadTrips() } }
    private func drop(_ i: Item) { Task { do { trip = try await API.call("DELETE", "/trips/\(id)/items/\(i.id)", nil, as: TripBox.self).trip; Haptic.tap(); await app.loadTrips() } catch { app.say(error) } } }
    private func patch(_ i: Item, _ body: JSON) { Task { do { trip = try await API.call("PATCH", "/trips/\(id)/items/\(i.id)", body, as: TripBox.self).trip; Haptic.good(); await app.loadTrips() } catch { app.say(error) } } }

    @ViewBuilder private func content(_ trip: Trip) -> some View {
        let items = trip.items ?? [], plan = items.filter { !["flight", "stay", "transport"].contains($0.kind) }, count = trip.count
        Page(gap: 24) {
            Photo(name: trip.place.photo, size: 1100, icon: "suitcase").frame(height: 200).clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            Text("\(Day.range(trip.start_date, trip.end_date)), \(plural(trip.travelers, "человек", "человека", "человек", "person", "people"))").foregroundStyle(.secondary)
            part(tr("Билеты", "Tickets"), items.filter { $0.kind == "flight" }, trip, empty: tr("Выбрать билеты", "Choose tickets"), icon: "airplane") { tickets(trip, nil) }
            part(tr("Жильё", "Stay"), items.filter { $0.kind == "stay" }, trip, empty: tr("Выбрать жильё", "Choose a stay"), icon: "bed.double") { app.open(.stayResults(trip.stays())) }
            part(tr("Транспорт", "Transport"), items.filter { $0.kind == "transport" }, trip, empty: tr("Выбрать транспорт", "Choose transport"), icon: "tram") { app.open(.transport(trip.place, trip.id)) }
            ForEach(0..<max(0, count), id: \.self) { d in day(d, plan.filter { $0.day == d }.sorted { ($0.time ?? "99") < ($1.time ?? "99") }, trip) }
            let loose = plan.filter { $0.day == nil || $0.day! >= count }
            if !loose.isEmpty { VStack(alignment: .leading, spacing: 10) { Heading(tr("Без дня", "No day")); rows(loose, trip) } }
            BigButton(title: tr("Добавить места и рестораны", "Add places and food"), soft: true) { app.open(.explore(trip.place, "sights")) }
            Costs(trip: trip, items: items)
            Group2 {
                RowButton(icon: "translate", label: tr("Переводчик", "Translator")) { app.open(.translate(trip.place)) }; Rule()
                if PHRASES[LANGUAGE[trip.place.cc] ?? ""] != nil { RowButton(icon: "character.bubble", label: tr("Разговорник", "Phrasebook")) { app.open(.phrases(trip.place)) }; Rule() }
                RowButton(icon: "wifi.slash", label: tr("Без интернета", "Offline")) { offline = true }
            }
        }.refreshable { await load() }
    }
    private func tickets(_ trip: Trip, _ i: Item?) { if let from = app.home { app.open(.flightResults(trip.tickets(from: from, ride: i?.ride ?? ((from.iata ?? "").isEmpty || (trip.place.iata ?? "").isEmpty ? .train : .plane)))) } else { pickHome = true } }
    private func open(_ i: Item, _ trip: Trip) {
        switch i.kind {
        case "flight": tickets(trip, i)
        case "transport": app.open(.transport(trip.place, trip.id))
        case "stay": Task { let q = trip.stays(); if let s = try? await q.load(trip.currency).stays.first(where: { $0.id == i.ref }) { app.open(.stay(s, q)) } else if let p = await i.poi(trip.place) { app.open(.stay(q.stay(p), q)) } else { item = ItemEdit(item: i, day: i.day) } }
        default: Task { if let p = await i.poi(trip.place) { app.open(.poi(p, trip.place)) } else { item = ItemEdit(item: i, day: i.day) } }
        }
    }
    /// Билеты, жильё и транспорт. Нажатие открывает выбранное, там же его можно поменять.
    private func part(_ title: String, _ list: [Item], _ trip: Trip, empty: String, icon: String, choose: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack { Heading(title); if !list.isEmpty { Button(tr("Поменять", "Change"), action: choose).fontWeight(.medium) } }
            if list.isEmpty { Group2 { RowButton(icon: icon, label: empty, action: choose) } } else { rows(list, trip) }
        }
    }
    private func rows(_ list: [Item], _ trip: Trip) -> some View {
        Group2 { ForEach(list) { i in
            HStack(spacing: 0) {
                Button { open(i, trip) } label: { ItemRow(item: i, currency: trip.currency) }.buttonStyle(Press(scale: 0.99))
                Menu {
                    if let u = i.url, let url = URL(string: u), !u.isEmpty { Button(tr("Открыть у партнёра", "Open with the partner"), systemImage: "safari") { InApp.open(url) } }
                    if let s = i.spot { Button(tr("Дорога", "Directions"), systemImage: "arrow.triangle.turn.up.right.diamond") { app.open(.way(i.title, [i.kind == "stay" ? Spot(name: tr("Центр города", "City centre"), lat: trip.place.lat, lon: trip.place.lon) : app.base(trip.place), s])) } }
                    if ["sight", "food"].contains(i.kind) { Button(tr("Заменить", "Replace"), systemImage: "arrow.2.squarepath") { change = i } }
                    if ["flight", "stay"].contains(i.kind) { Button(i.booked ? tr("Ещё не куплено", "Not booked yet") : tr("Уже куплено", "Already booked"), systemImage: "checkmark.circle") { patch(i, ["booked": !i.booked]) } }
                    Button(tr("Изменить", "Edit"), systemImage: "pencil") { item = ItemEdit(item: i, day: i.day) }
                    Button(tr("Убрать", "Remove"), systemImage: "trash", role: .destructive) { drop(i) }
                } label: { Image(systemName: "ellipsis").foregroundStyle(.secondary).frame(width: 46, height: 52).contentShape(Rectangle()) }.accessibilityLabel(tr("Действия", "Actions"))
            }
            if i != list.last { Rule() }
        } }
    }
    private func day(_ d: Int, _ items: [Item], _ trip: Trip) -> some View {
        let title = trip.start_date.map { Day.long(Day.add($0, d)) } ?? tr("День \(d + 1)", "Day \(d + 1)"), spots = items.compactMap(\.spot)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 4) {
                Heading(title.prefix(1).uppercased() + title.dropFirst())
                if spots.count > 1 { Button { app.open(.way(title, spots)) } label: { Image(systemName: "map").fontWeight(.semibold).frame(width: 44, height: 32) }.accessibilityLabel(tr("День на карте", "Day on the map")) }
                Button { item = ItemEdit(item: nil, day: d) } label: { Image(systemName: "plus").fontWeight(.semibold).frame(width: 44, height: 32) }.accessibilityLabel(tr("Добавить в этот день", "Add to this day"))
            }
            if items.isEmpty { Note(tr("Свободный день", "Free day")) } else { rows(items, trip) }
        }
    }
    private func summary(_ t: Trip) -> String {
        let lines = (t.items ?? []).sorted { ($0.day ?? 99, $0.time ?? "99") < ($1.day ?? 99, $1.time ?? "99") }.map { i in [i.day.map { tr("День \($0 + 1)", "Day \($0 + 1)") }, i.time, i.title].compactMap { $0 }.joined(separator: " ") }
        return ([t.title, Day.range(t.start_date, t.end_date)] + lines).joined(separator: "\n")
    }
}
/// Расходы: что известно точно, сколько обычно уходит на месте и про что забывают.
private struct Costs: View {
    let trip: Trip, items: [Item]
    @State private var done: Set<String> = []
    private var extra: [(String, String, String)] { [("bag", tr("Багаж в билете", "Baggage in the ticket"), tr("В дешёвом тарифе часто только ручная кладь", "The cheapest fare often covers hand luggage only")), ("tax", tr("Сбор в отеле", "Hotel tax"), tr("Во многих городах туристический сбор берут на месте", "Many cities charge a tourist tax on arrival")), ("deposit", tr("Залог", "Deposit"), tr("Отель или прокат могут заморозить сумму на карте", "A hotel or car hire may hold money on your card")), ("fee", tr("Комиссия банка", "Bank fees"), tr("За оплату и снятие в другой валюте", "For paying and withdrawing in another currency")), ("net", tr("Связь", "Mobile data"), tr("Роуминг или местная сим-карта", "Roaming or a local SIM")), ("doc", tr("Виза и страховка", "Visa and insurance"), tr("Проверьте на сайте консульства", "Check the consulate website"))] }
    var body: some View {
        let sum = { (k: [String]) in items.filter { k.contains($0.kind) }.reduce(0) { $0 + ($1.cost ?? 0) } }, tickets = sum(["flight"]), stay = sum(["stay"]), all = items.reduce(0) { $0 + ($1.cost ?? 0) }, unknown = tr("не указано", "not set")
        VStack(alignment: .leading, spacing: 10) {
            HStack { Heading(tr("Расходы", "Costs")); if items.contains(where: { $0.demo && $0.cost != nil }) { DemoTag() } }
            Group2 {
                Row(label: tr("Билеты", "Tickets"), value: tickets > 0 ? money(tickets, trip.currency) : unknown); Rule()
                Row(label: tr("Жильё", "Stay"), value: stay > 0 ? money(stay, trip.currency) : unknown); Rule()
                if all > tickets + stay { Row(label: tr("Остальное", "Everything else"), value: money(all - tickets - stay, trip.currency)); Rule() }
                Row(label: tr("Уже известно", "Known so far"), value: money(all, trip.currency), strong: true)
                if let b = trip.budget, b > 0 { Rule(); Row(label: tr("Бюджет", "Budget"), sub: tr("На всех, без билетов", "For everyone, tickets not included"), value: money(b, trip.currency)) }
            }
        }
        VStack(alignment: .leading, spacing: 10) {
            Heading(tr("За что ещё возьмут деньги", "What else may cost money"))
            Group2 { ForEach(extra, id: \.0) { e in
                Button { Haptic.tap(); if !done.insert(e.0).inserted { done.remove(e.0) }; UserDefaults.standard.set(Array(done), forKey: "extra:" + trip.id) } label: { HStack(spacing: 12) { Image(systemName: done.contains(e.0) ? "checkmark.circle.fill" : "circle").font(.title3).foregroundStyle(done.contains(e.0) ? Color.good : Color.secondary).padding(.leading, 16); Row(label: e.1, sub: e.2).padding(.leading, -16) } }.buttonStyle(Press(scale: 0.99)).accessibilityAddTraits(done.contains(e.0) ? .isSelected : [])
                if e.0 != extra.last?.0 { Rule() }
            } }
        }.onAppear { done = Set(UserDefaults.standard.stringArray(forKey: "extra:" + trip.id) ?? []) }
    }
}
/// Замена места или ресторана на другое того же вида.
private struct ReplaceSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let trip: Trip, old: Item, done: () -> Void
    var body: some View {
        let used = Set((trip.items ?? []).compactMap(\.ref)), at = (old.lat ?? trip.place.lat, old.lon ?? trip.place.lon)
        SheetPage(title: tr("Заменить", "Replace"), tall: true) {
            PoiLoader(place: trip.place, kind: old.kind == "food" ? "food" : "sights") { items in
                let near = items.filter { !used.contains($0.id) }.sorted { hypot($0.lat - at.0, $0.lon - at.1) < hypot($1.lat - at.0, $1.lon - at.1) }.prefix(40)
                LazyVStack(spacing: 0) { ForEach(near) { p in PoiRow(poi: p) { Task { do { var j = p.item; j["cost"] = NSNull(); j["note"] = ""; j["booked"] = false; _ = try await API.call("PATCH", "/trips/\(trip.id)/items/\(old.id)", j, as: TripBox.self); Haptic.good(); dismiss(); done() } catch { app.say(error) } } }; Divider().padding(.leading, 114) } }
            }
        }
    }
}
struct Done: Decodable {}
struct ItemRow: View {
    let item: Item, currency: String
    /// Билеты и жильё: цена стоит под названием, чтобы не сжимать его.
    private var big: Bool { ["flight", "stay"].contains(item.kind) }
    var body: some View {
        HStack(spacing: 12) {
            if !big, let time = item.time { Text(time).font(.subheadline.weight(.medium)).monospacedDigit().frame(width: 46, alignment: .leading) } else { Image(systemName: item.ride?.icon ?? KIND_ICON[item.kind] ?? "mappin").foregroundStyle(.secondary).frame(width: 46, alignment: .leading) }
            VStack(alignment: .leading, spacing: 1) { Text(item.title).multilineTextAlignment(.leading).lineLimit(2); if let n = item.note, !n.isEmpty { Text(n).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.leading).lineLimit(2) }
                if big, let c = item.cost, c > 0 { HStack(spacing: 8) { Text(money(c, currency)).fontWeight(.semibold).monospacedDigit(); if item.demo { DemoTag() } }.padding(.top, 3) }
                if !item.booked && item.cost == nil && ["flight", "stay"].contains(item.kind) { Text(tr("Узнать цену", "Check the price")).font(.subheadline.weight(.medium)).foregroundStyle(Color.accent).padding(.top, 3) } }
            Spacer(minLength: 6)
            if item.booked { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.good).accessibilityLabel(tr("Забронировано", "Booked")) }
            if !big, let c = item.cost, c > 0 { if item.demo { DemoTag() }; Text(money(c, currency)).font(.subheadline).monospacedDigit().foregroundStyle(.secondary) }
        }.foregroundStyle(Color.primary).padding(.leading, 16).padding(.vertical, 9).frame(minHeight: 52).contentShape(Rectangle())
    }
}
func number(_ s: String) -> Double? { Double(s.replacingOccurrences(of: ",", with: ".").filter { !$0.isWhitespace }) }
private func text(_ n: Double?) -> String { n.map { $0 == $0.rounded() ? String(Int($0)) : String($0) } ?? "" }

private struct ItemForm: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let trip: Trip, item: Item?, day: Int?, start: String, done: () -> Void
    @State private var title = ""
    @State private var kind = "sight"
    @State private var on: Int?
    @State private var timed = false
    @State private var time = Day.date(Day.today)
    @State private var cost = ""
    @State private var note = ""
    @State private var booked = false
    private var kinds: [(String, String)] { [("sight", tr("Место", "Sight")), ("food", tr("Еда", "Food")), ("stay", tr("Жильё", "Stay")), ("flight", tr("Рейс", "Flight")), ("transport", tr("Транспорт", "Transport")), ("event", tr("Событие", "Event")), ("other", tr("Другое", "Other"))] }
    var body: some View {
        let count = trip.start_date.flatMap { s in trip.end_date.map { Day.between(s, $0) + 1 } } ?? max(1, (trip.items?.compactMap(\.day).max() ?? 0) + 1)
        SheetPage(title: item == nil ? tr("Добавить", "Add") : tr("Изменить", "Edit"), tall: true) {
            Group2 {
                TextField(tr("Название", "Name"), text: $title).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                Picker(tr("Тип", "Type"), selection: $kind) { ForEach(kinds, id: \.0) { Text($0.1).tag($0.0) } }.pickerRow(tr("Тип", "Type")); Rule()
                Picker(tr("День", "Day"), selection: $on) { Text(tr("Без дня", "No day")).tag(Int?.none); ForEach(0..<max(count, (on ?? 0) + 1), id: \.self) { d in Text(trip.start_date.map { Day.short(Day.add($0, d)) } ?? tr("День \(d + 1)", "Day \(d + 1)")).tag(Int?.some(d)) } }.pickerRow(tr("День", "Day")); Rule()
                Toggle(tr("Указать время", "Set a time"), isOn: $timed.animation(.snappy)).padding(.horizontal, 16).frame(minHeight: 52)
                if timed { Rule(); DatePicker(tr("Время", "Time"), selection: $time, displayedComponents: .hourAndMinute).padding(.horizontal, 16).frame(minHeight: 52) }
            }
            Group2 {
                HStack { Text(tr("Стоимость, \(trip.currency)", "Cost, \(trip.currency)")); TextField("0", text: $cost).keyboardType(.decimalPad).multilineTextAlignment(.trailing) }.padding(.horizontal, 16).frame(minHeight: 52); Rule()
                Toggle(tr("Забронировано", "Booked"), isOn: $booked).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                TextField(tr("Заметка", "Note"), text: $note, axis: .vertical).lineLimit(1...5).padding(.horizontal, 16).padding(.vertical, 14)
            }
            if let item {
                BigButton(title: tr("Удалить", "Delete"), soft: true) { _ = try await API.call("DELETE", "/trips/\(trip.id)/items/\(item.id)", nil, as: TripBox.self); dismiss(); done() }
            }
        } foot: { BigButton(title: tr("Сохранить", "Save"), disabled: title.trimmingCharacters(in: .whitespaces).isEmpty) {
            let c = Calendar.current.dateComponents([.hour, .minute], from: time)
            let body: JSON = ["title": title.trimmingCharacters(in: .whitespaces), "kind": kind, "day": on.orNull, "time": (timed ? String(format: "%02d:%02d", c.hour!, c.minute!) : nil).orNull, "cost": number(cost).orNull, "note": note, "booked": booked]
            if let item { _ = try await API.call("PATCH", "/trips/\(trip.id)/items/\(item.id)", body, as: TripBox.self) } else { _ = try await API.call("POST", "/trips/\(trip.id)/items", ["items": [body]], as: TripBox.self) }
            Haptic.good(); dismiss(); done()
        } }
        .onAppear {
            on = day
            kind = start
            guard let item else { return }
            title = item.title; kind = item.kind; cost = text(item.cost); note = item.note ?? ""; booked = item.booked
            if let t = item.time { let p = t.split(separator: ":").compactMap { Int($0) }; if p.count == 2 { timed = true; time = Calendar.current.date(bySettingHour: p[0], minute: p[1], second: 0, of: .now) ?? .now } }
        }
    }
}
extension View { func pickerRow(_ label: String) -> some View { HStack { Text(label); Spacer(); self.labelsHidden().tint(Color.secondary) }.padding(.leading, 16).padding(.trailing, 6).frame(minHeight: 52) } }

struct TripForm: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let trip: Trip?, done: () -> Void
    @State private var place: Place?
    @State private var title = ""
    @State private var dated = true
    @State private var start = Date.now
    @State private var end = Date.now
    @State private var people = 2
    @State private var budget = ""
    @State private var choose = false
    var body: some View {
        SheetPage(title: trip == nil ? tr("Новая поездка", "New trip") : tr("Поездка", "Trip"), tall: true) {
            Group2 {
                RowButton(label: tr("Город", "City"), value: place?.name.s ?? tr("Выберите", "Choose")) { choose = true }; Rule()
                TextField(place?.name.s ?? tr("Название", "Name"), text: $title).padding(.horizontal, 16).frame(minHeight: 52)
            }
            Group2 {
                Toggle(tr("Даты известны", "Dates are set"), isOn: $dated.animation(.snappy)).padding(.horizontal, 16).frame(minHeight: 52)
                if dated { Rule(); DatePicker(tr("Начало", "Start"), selection: $start, displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52); Rule(); DatePicker(tr("Конец", "End"), selection: $end, in: start..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52) }
            }
            Group2 {
                Stepper(value: $people, in: 1...20) { Text(plural(people, "человек", "человека", "человек", "person", "people")).monospacedDigit() }.padding(.horizontal, 16).frame(minHeight: 52); Rule()
                HStack { Text(tr("Бюджет, \(trip?.currency ?? app.currency)", "Budget, \(trip?.currency ?? app.currency)")); TextField("0", text: $budget).keyboardType(.numberPad).multilineTextAlignment(.trailing) }.padding(.horizontal, 16).frame(minHeight: 52)
            }
        } foot: { BigButton(title: tr("Сохранить", "Save"), disabled: place == nil) {
            guard let place else { return }
            let name = title.trimmingCharacters(in: .whitespaces), s = dated ? Day.iso(start) : nil, e = dated ? Day.iso(max(start, end)) : nil
            if let trip {
                _ = try await API.call("PATCH", "/trips/\(trip.id)", ["title": name.isEmpty ? place.name.s : name, "place": place.ref, "start_date": s.orNull, "end_date": e.orNull, "travelers": people, "budget": number(budget).orNull], as: TripBox.self)
                await app.loadTrips(); dismiss(); done()
            } else { let t = try await app.createTrip(place: place, title: name.isEmpty ? nil : name, start: s, end: e, people: people, budget: number(budget)); dismiss(); app.openTrip(t.id) }
            Haptic.good()
        } }
        .sheet(isPresented: $choose) { PlacePicker(title: tr("Город", "City")) { place = $0 } }
        .onAppear {
            guard place == nil else { return }
            start = app.start; end = app.end; people = app.people
            guard let trip else { return }
            place = trip.place; title = trip.title; people = trip.travelers; budget = text(trip.budget); dated = trip.start_date != nil
            if let s = trip.start_date { start = Day.date(s) }; if let e = trip.end_date { end = Day.date(e) }
        }
    }
}

// MARK: - Сборка поездки

/// Один экран на оба случая: человек выбрал места сам или хочет готовый план. На выходе целая поездка.
struct PlannerView: View {
    @Environment(AppModel.self) private var app
    @State var place: Place?
    @State private var days = 4
    @State private var pace = 1
    @State private var level = 1
    @State private var tickets = true
    @State private var stay = true
    @State private var move: Move? = .transit
    @State private var fill = true
    @State private var picking: Int?
    init(place: Place?) { _place = State(initialValue: place) }
    private struct Pick: Identifiable { let id: Int }
    /// Убранное только из этой поездки: в сохранённом оно остаётся.
    @State private var drop: Set<String> = []
    var body: some View {
        @Bindable var app = app
        let mine = app.saved(in: place).filter { !drop.contains($0.id) }
        Page {
            Group2 {
                RowButton(label: tr("Откуда", "From"), value: app.home?.name.s ?? tr("Выберите", "Choose")) { picking = 0 }; Rule()
                RowButton(label: tr("Куда", "To"), value: place?.name.s ?? tr("Выберите", "Choose")) { picking = 1 }; Rule()
                DatePicker(tr("Начало", "Start"), selection: $app.start, in: Calendar.current.startOfDay(for: .now)..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                Stepper(value: $days, in: 1...14) { Text(daysText(days)).monospacedDigit() }.padding(.horizontal, 16).frame(minHeight: 52); Rule()
                PeopleRow()
            }
            if !mine.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Heading(tr("Сохранённое", "Saved"))
                    Group2 {
                        ForEach(mine) { p in HStack { Text(p.name).lineLimit(1); Spacer(); Button { withAnimation { _ = drop.insert(p.id) } } label: { Image(systemName: "xmark").foregroundStyle(.secondary).frame(width: 44, height: 44) }.accessibilityLabel(tr("Убрать", "Remove")) }.padding(.leading, 16).padding(.trailing, 4).frame(minHeight: 52); Rule() }
                        Toggle(tr("Дополнить другими местами", "Fill in with more places"), isOn: $fill).padding(.horizontal, 16).frame(minHeight: 52)
                    }
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                Heading(tr("Что подобрать", "What to include"))
                Group2 {
                    Toggle(tr("Билеты", "Tickets"), isOn: $tickets).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                    Toggle(tr("Жильё", "Stay"), isOn: $stay).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                    Picker("", selection: $move) { Text(tr("Не нужен", "Not needed")).tag(Move?.none); ForEach(Move.allCases) { Text($0.name).tag(Move?.some($0)) } }.pickerRow(tr("Транспорт", "Transport"))
                }
            }
            VStack(alignment: .leading, spacing: 10) { Heading(tr("Темп", "Pace")); Picker("", selection: $pace) { Text(tr("Спокойный", "Easy")).tag(0); Text(tr("Обычный", "Normal")).tag(1); Text(tr("Плотный", "Full")).tag(2) }.pickerStyle(.segmented) }
            VStack(alignment: .leading, spacing: 10) { Heading(tr("Бюджет", "Budget")); Picker("", selection: $level) { Text(tr("Скромный", "Low")).tag(0); Text(tr("Средний", "Medium")).tag(1); Text(tr("Высокий", "High")).tag(2) }.pickerStyle(.segmented) }
        }
        .safeAreaInset(edge: .bottom) { BigButton(title: tr("Собрать поездку", "Build the trip"), disabled: place == nil) {
            guard let place else { return }
            let t = try await app.assemble(place: place, days: days, pace: pace, level: level, tickets: tickets, stay: stay, move: move, picks: mine, fill: fill || mine.isEmpty)
            Haptic.good(); app.openTrip(t.id)
        }.padding(.horizontal, 20).padding(.vertical, 10) }
        .screen(tr("Новая поездка", "New trip"))
        .sheet(item: Binding(get: { picking.map { Pick(id: $0) } }, set: { picking = $0?.id })) { p in PlacePicker(title: p.id == 0 ? tr("Откуда", "From") : tr("Куда", "To")) { if p.id == 0 { app.home = $0 } else { place = $0 } } }
    }
}
extension AppModel {
    /// Билеты и отель попадают в поездку без цены: её показывает партнёр на выбранные даты.
    func assemble(place: Place, days: Int, pace: Int, level: Int, tickets: Bool, stay: Bool, move: Move?, picks: [Poi], fill: Bool) async throws -> Trip {
        let from = Day.iso(start), to = Day.add(from, days - 1), own = picks.filter { $0.kind != "hotels" }
        var items: [JSON] = []
        await Live.fill(place)
        let plan = try? await API.call("POST", "/plan", ["place": place.id, "days": days, "travelers": people, "pace": pace, "level": level, "currency": currency], as: PlanBox.self).plan
        if own.isEmpty, let plan, plan.days.contains(where: { !$0.items.isEmpty }) { items = plan.days.flatMap { $0.items.map(\.item) } }
        else {
            var all = own
            if fill {
                let sights = ((try? await Live.pois(place, "sights")) ?? []).filter { !all.contains($0) }, food = ((try? await Live.pois(place, "food")) ?? []).filter { !all.contains($0) }
                all += sights.prefix(max(0, days * (pace + 2) - own.filter { !$0.isFood }.count)) + food.prefix(max(0, days * 2 - own.filter(\.isFood).count))
            }
            items = arrange(all, days, (place.lat, place.lon))
        }
        if tickets, let home, home.id != place.id {
            let ride: Ride = (home.iata ?? "").isEmpty || (place.iata ?? "").isEmpty ? .train : .plane, q = FlightQuery(from: home, to: place, depart: from, back: days > 1 ? to : nil, people: people, ride: ride), found = try? await q.load()
            let links = ride == .plane ? found?.links ?? [] : q.ground, offer = found?.exact == false ? nil : ride == .plane ? found?.offers.min { ($0.price ?? .infinity) < ($1.price ?? .infinity) } : found?.offers.first { Day.time($0.departAt) >= "07:00" } ?? found?.offers.first
            items.append(q.item(offer, links: links))
        }
        if stay {
            let q = StayQuery(place: place, checkin: from, checkout: max(to, Day.add(from, 1)), people: people)
            let list = (try? await q.load(currency).stays) ?? [], cheap = list.filter { ["hostel", "guest_house"].contains($0.type) && $0.km < 3 }, near = list.filter { $0.type == "hotel" && $0.km < 3 }
            let best = picks.first { $0.kind == "hotels" }.flatMap { p in list.first { $0.id == p.id } } ?? (level == 0 ? cheap.first : nil) ?? near.first { $0.website != nil } ?? near.first ?? list.first
            if let best { items.append(best.item) }
        }
        if let move { var j = move.item; j["day"] = 0; items.append(j) }
        return try await createTrip(place: place, start: from, end: to, people: people, budget: plan?.estimate.total, items: items)
    }
}
