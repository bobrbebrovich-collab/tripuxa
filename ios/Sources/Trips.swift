import SwiftUI

private let KIND_ICON = ["sight": "mappin", "food": "fork.knife", "stay": "bed.double", "flight": "airplane", "transport": "tram", "event": "ticket", "other": "circle.dotted"]
struct TripsView: View {
    @Environment(AppModel.self) private var app
    @State private var create = false
    var body: some View {
        let past = app.trips.filter { ($0.end_date ?? "9") < Day.today }, next = app.trips.filter { !past.contains($0) }
        Page(gap: 12) {
            if !app.tripsLoaded { ProgressView().frame(maxWidth: .infinity, minHeight: 200) }
            else if app.trips.isEmpty { Blank(icon: "suitcase", title: tr("Поездок пока нет", "No trips yet"), line: tr("Соберите маршрут по дням или создайте пустую поездку.", "Build a day-by-day route or create an empty trip.")); BigButton(title: tr("Собрать маршрут", "Build a route")) { app.open(.planner(nil)) } }
            ForEach(next) { t in Button { app.open(.trip(t.id)) } label: { TripRow(trip: t) }.buttonStyle(Press()) }
            if !past.isEmpty { Heading(tr("Прошедшие", "Past")).padding(.top, 12); ForEach(past) { t in Button { app.open(.trip(t.id)) } label: { TripRow(trip: t) }.buttonStyle(Press()) } }
        }
        .screen(tr("Поездки", "Trips"), large: true).refreshable { await app.loadTrips() }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { create = true } label: { Image(systemName: "plus") }.accessibilityLabel(tr("Новая поездка", "New trip")) } }
        .sheet(isPresented: $create) { TripForm(trip: nil) {} }
    }
}

struct TripView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var trip: Trip?
    @State private var failed = false
    @State private var edit = false
    @State private var item: ItemEdit?
    @State private var askDelete = false
    private struct ItemEdit: Identifiable { let id = UUID(); let item: Item?; let day: Int? }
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
            .tour("item") { item = trip?.items?.first.map { ItemEdit(item: $0, day: $0.day) } }
            .sheet(item: $item) { e in if let trip { ItemForm(trip: trip, item: e.item, day: e.day) { Task { await load(); await app.loadTrips() } } } }
            .task { await load() }
    }
    private func load() async { failed = false; do { trip = try await API.get("/trips/\(id)", as: TripBox.self).trip } catch { failed = trip == nil } }
    @ViewBuilder private func content(_ trip: Trip) -> some View {
        let items = trip.items ?? [], spent = items.reduce(0) { $0 + ($1.cost ?? 0) }
        let count = trip.start_date.flatMap { s in trip.end_date.map { Day.between(s, $0) + 1 } } ?? ((items.compactMap(\.day).max() ?? -1) + 1)
        Page(gap: 22) {
            Photo(name: trip.place.photo, size: 1100, icon: "suitcase").frame(height: 190).clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            VStack(alignment: .leading, spacing: 8) {
                Text("\(Day.range(trip.start_date, trip.end_date)), \(plural(trip.travelers, "человек", "человека", "человек", "person", "people"))").foregroundStyle(.secondary)
                HStack(alignment: .firstTextBaseline) { Text(money(spent, trip.currency)).font(.title2.bold()).monospacedDigit(); if let b = trip.budget, b > 0 { Text(tr("из \(money(b, trip.currency))", "of \(money(b, trip.currency))")).foregroundStyle(.secondary) } }
                if let b = trip.budget, b > 0 { ProgressView(value: min(1, spent / b)).tint(spent > b ? Color.bad : Color.accent) }
            }
            ForEach(0..<max(0, count), id: \.self) { d in day(d, items.filter { $0.day == d }.sorted { ($0.time ?? "99") < ($1.time ?? "99") }, trip) }
            let loose = items.filter { $0.day == nil || $0.day! >= count }
            if !loose.isEmpty { section(tr("Без дня", "No day"), loose, nil) }
            BigButton(title: tr("Добавить", "Add"), soft: true) { item = ItemEdit(item: nil, day: nil) }
        }.refreshable { await load() }
    }
    private func day(_ d: Int, _ items: [Item], _ trip: Trip) -> some View { section(trip.start_date.map { Day.long(Day.add($0, d)) } ?? tr("День \(d + 1)", "Day \(d + 1)"), items, d) }
    private func section(_ title: String, _ items: [Item], _ d: Int?) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack { Heading(title.prefix(1).uppercased() + title.dropFirst()); if let d { Button { item = ItemEdit(item: nil, day: d) } label: { Image(systemName: "plus").fontWeight(.semibold).frame(width: 44, height: 32) }.accessibilityLabel(tr("Добавить в этот день", "Add to this day")) } }
            if items.isEmpty { Note(tr("Свободный день", "Free day")) } else { Group2 { ForEach(items) { i in Button { item = ItemEdit(item: i, day: i.day) } label: { ItemRow(item: i, currency: trip?.currency ?? "RUB") }.buttonStyle(Press(scale: 0.99)); if i != items.last { Rule() } } } }
        }
    }
    private func summary(_ t: Trip) -> String {
        let lines = (t.items ?? []).sorted { ($0.day ?? 99, $0.time ?? "99") < ($1.day ?? 99, $1.time ?? "99") }.map { i in [i.day.map { tr("День \($0 + 1)", "Day \($0 + 1)") }, i.time, i.title].compactMap { $0 }.joined(separator: " ") }
        return ([t.title, Day.range(t.start_date, t.end_date)] + lines).joined(separator: "\n")
    }
}
struct Done: Decodable {}
private struct ItemRow: View {
    let item: Item, currency: String
    var body: some View {
        HStack(spacing: 12) {
            if let time = item.time { Text(time).font(.subheadline.weight(.medium)).monospacedDigit().frame(width: 46, alignment: .leading) } else { Image(systemName: KIND_ICON[item.kind] ?? "mappin").foregroundStyle(.secondary).frame(width: 46, alignment: .leading) }
            VStack(alignment: .leading, spacing: 1) { Text(item.title).multilineTextAlignment(.leading).lineLimit(2); if let n = item.note, !n.isEmpty { Text(n).font(.footnote).foregroundStyle(.secondary).lineLimit(1) } }
            Spacer(minLength: 6)
            if item.booked { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.good).accessibilityLabel(tr("Забронировано", "Booked")) }
            if let c = item.cost, c > 0 { Text(money(c, currency)).font(.subheadline).monospacedDigit().foregroundStyle(.secondary) }
        }.foregroundStyle(Color.primary).padding(.horizontal, 16).padding(.vertical, 9).frame(minHeight: 52).contentShape(Rectangle())
    }
}
private func number(_ s: String) -> Double? { Double(s.replacingOccurrences(of: ",", with: ".").filter { !$0.isWhitespace }) }
private func text(_ n: Double?) -> String { n.map { $0 == $0.rounded() ? String(Int($0)) : String($0) } ?? "" }

private struct ItemForm: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let trip: Trip, item: Item?, day: Int?, done: () -> Void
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
                if let lat = item.lat, let lon = item.lon, let url = URL(string: "https://maps.apple.com/?daddr=\(lat),\(lon)") { Group2 { Link(destination: url) { Row(icon: "arrow.triangle.turn.up.right.diamond", label: tr("Маршрут в Картах", "Directions in Maps")) } } }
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

// MARK: - Маршрут

struct PlannerView: View {
    @Environment(AppModel.self) private var app
    @State var place: Place?
    @State private var days = 3
    @State private var pace = 1
    @State private var level = 1
    @State private var choose = false
    @State private var plan: Plan?
    init(place: Place?) { _place = State(initialValue: place) }
    var body: some View {
        @Bindable var app = app
        Page {
            if let plan, let place { result(plan, place) } else {
                Group2 { RowButton(label: tr("Город", "City"), value: place?.name.s ?? tr("Выберите", "Choose")) { choose = true }; Rule(); Stepper(value: $days, in: 1...14) { Text(daysText(days)).monospacedDigit() }.padding(.horizontal, 16).frame(minHeight: 52); Rule(); DatePicker(tr("Начало", "Start"), selection: $app.start, in: Calendar.current.startOfDay(for: .now)..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52); Rule(); PeopleRow() }
                VStack(alignment: .leading, spacing: 10) { Heading(tr("Темп", "Pace")); Picker("", selection: $pace) { Text(tr("Спокойный", "Easy")).tag(0); Text(tr("Обычный", "Normal")).tag(1); Text(tr("Плотный", "Full")).tag(2) }.pickerStyle(.segmented) }
                VStack(alignment: .leading, spacing: 10) { Heading(tr("Бюджет", "Budget")); Picker("", selection: $level) { Text(tr("Скромный", "Low")).tag(0); Text(tr("Средний", "Medium")).tag(1); Text(tr("Высокий", "High")).tag(2) }.pickerStyle(.segmented) }
                BigButton(title: tr("Собрать", "Build"), disabled: place == nil) {
                    guard let place else { return }
                    let made = try await API.call("POST", "/plan", ["place": place.id, "days": days, "travelers": app.people, "pace": pace, "level": level, "currency": app.currency], as: PlanBox.self).plan
                    Haptic.good(); withAnimation(.snappy) { plan = made }
                }
            }
        }
        .screen(tr("Маршрут", "Route")).sheet(isPresented: $choose) { PlacePicker(title: tr("Город", "City")) { place = $0 } }
    }
    @ViewBuilder private func result(_ plan: Plan, _ place: Place) -> some View {
        VStack(alignment: .leading, spacing: 4) { Text("\(place.name.s), \(daysText(days))").font(.title2.bold()); Text(plan.summary.isEmpty ? (plan.engine == "ai" ? tr("Маршрут составил ИИ из реальных мест.", "Created by AI from real places.") : tr("Собрано автоматически: рядом стоящие места в один день.", "Built automatically: nearby places share a day.")) : plan.summary).foregroundStyle(.secondary) }
        ForEach(Array(plan.days.enumerated()), id: \.offset) { n, d in
            VStack(alignment: .leading, spacing: 10) {
                Heading(d.title.isEmpty ? tr("День \(n + 1)", "Day \(n + 1)") : d.title)
                if d.items.isEmpty { Note(tr("Свободный день", "Free day")) } else { Group2 { ForEach(d.items, id: \.self) { i in Row(icon: i.kind == "food" ? "fork.knife" : "mappin", label: i.title, sub: i.note, value: i.time); if i != d.items.last { Rule() } } } }
            }
        }
        Group2 { Row(label: tr("Примерный бюджет", "Rough budget"), sub: tr("Без перелёта, по уровню цен в стране", "Flights not included"), value: money(plan.estimate.total, plan.estimate.currency), strong: true) }
        BigButton(title: tr("Сохранить поездку", "Save the trip")) {
            let s = Day.iso(app.start), t = try await app.createTrip(place: place, start: s, end: Day.add(s, days - 1), people: app.people, budget: plan.estimate.total, items: plan.days.flatMap { $0.items.map(\.item) })
            Haptic.good(); self.plan = nil; app.openTrip(t.id)
        }
        BigButton(title: tr("Изменить условия", "Change details"), soft: true) { withAnimation(.snappy) { self.plan = nil } }
    }
}
