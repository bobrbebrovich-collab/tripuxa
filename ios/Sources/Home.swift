import SwiftUI

struct HomeView: View {
    @Environment(AppModel.self) private var app
    @State private var search = false
    private let services: [(String, String, String, Route)] = [
        ("airplane", "Билеты", "Tickets", .flights(nil)), ("hotel", "Жильё", "Stays", .stays(nil)), ("classical_building", "Места", "Sights", .explore(nil, "sights")), ("spaghetti", "Рестораны", "Food", .explore(nil, "food")), ("taxi", "Транспорт", "Transport", .transport(nil, nil)),
    ]
    var body: some View {
        Page(gap: 24) {
            Button { search = true } label: {
                HStack(spacing: 10) { Image(systemName: "magnifyingglass").fontWeight(.semibold); Text(tr("Город или страна", "City or country")); Spacer() }
                    .foregroundStyle(.secondary).padding(.horizontal, 16).frame(height: 52).background(Color.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }.buttonStyle(Press())
            HStack(alignment: .top, spacing: 0) { ForEach(services, id: \.0) { s in
                Button { app.open(s.3) } label: { VStack(spacing: 5) { Obj(name: s.0).frame(width: 50, height: 50); Text(tr(s.1, s.2)).font(.caption.weight(.medium)).foregroundStyle(Color.primary).lineLimit(1).minimumScaleFactor(0.8) }.frame(maxWidth: .infinity) }.buttonStyle(Press(scale: 0.9))
            } }
            if let trip = app.nextTrip { Button { app.openTrip(trip.id) } label: { TripRow(trip: trip) }.buttonStyle(Press()) }
            RowButton(icon: "point.topleft.down.to.point.bottomright.curvepath", label: tr("Собрать поездку целиком", "Build a whole trip")) { app.open(.planner(nil)) }.background(Color.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            RowButton(icon: "translate", label: tr("Переводчик", "Translator"), sub: tr("Голос, текст, фото и цены", "Voice, text, photos and prices")) { app.open(.translate(nil)) }.background(Color.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            if !Net.shared.on { Label(tr("Нет интернета. Поездки, места, фразы и карта-стрелка работают.", "You are offline. Trips, places, phrases and the pointer still work."), systemImage: "wifi.slash").font(.footnote).foregroundStyle(.secondary) }
            Heading(tr("Популярное", "Popular"))
            if app.failed { Retry { Task { await app.loadHome() } } }
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 14)], spacing: 18) { ForEach(app.destinations.filter { $0.place.photo != nil }.prefix(12)) { d in
                Button { app.open(.place(d.id)) } label: {
                    VStack(alignment: .leading, spacing: 2) { Photo(name: d.place.photo, size: 620).aspectRatio(0.86, contentMode: .fit).clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous)).padding(.bottom, 5); Text(d.place.name.s).font(.body.weight(.semibold)).foregroundStyle(Color.primary); Text(d.country.s).font(.footnote).foregroundStyle(.secondary) }
                }.buttonStyle(Press())
            } }
        }
        .screen(tr("Куда поедем?", "Where to?"), large: true)
        .refreshable { await app.loadHome(); await app.loadTrips() }
        .tour("search") { search = true }
        .sheet(isPresented: $search) { PlacePicker(title: tr("Куда поедем?", "Where to?")) { app.open(.place($0.id)) } }
    }
}

struct TripRow: View {
    let trip: Trip
    private var when: String {
        guard let s = trip.start_date else { return "" }
        let n = Day.between(Day.today, s)
        return n > 0 ? tr("через \(daysText(n))", "in \(daysText(n))") : (trip.end_date ?? s) >= Day.today ? tr("сейчас", "now") : ""
    }
    var body: some View {
        HStack(spacing: 13) {
            Photo(name: trip.place.photo, size: 200, icon: "suitcase").frame(width: 58, height: 58).clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            VStack(alignment: .leading, spacing: 2) { Text(trip.title).font(.body.weight(.semibold)).foregroundStyle(Color.primary).lineLimit(1); Text(Day.range(trip.start_date, trip.end_date)).font(.subheadline).foregroundStyle(.secondary) }
            Spacer()
            Text(when).font(.subheadline.weight(.medium)).foregroundStyle(Color.accent)
        }
        .padding(10).background(Color.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

/// Поиск города. Без запроса показывает популярные.
struct PlacePicker: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let title: String
    var flights = false
    let pick: (Place) -> Void
    @State private var text = ""
    @State private var hits: [Hit] = []
    @State private var searched = false
    private var rows: [(Place, String)] { text.isEmpty ? app.destinations.map { ($0.place, $0.country.s) }.filter { !flights || !($0.0.iata ?? "").isEmpty } : hits.compactMap { h in h.place.map { ($0, h.country?.s ?? "") } }.filter { !flights || !($0.0.iata ?? "").isEmpty } }
    var body: some View {
        NavigationStack {
            List(rows, id: \.0.id) { place, country in
                Button { dismiss(); pick(place) } label: { HStack { Text(place.name.s).foregroundStyle(Color.primary); Spacer(); Text(country).foregroundStyle(.secondary) }.contentShape(Rectangle()) }.listRowBackground(Color.surface)
            }
            .scrollContentBackground(.hidden).background(Color.page)
            .overlay { if searched && rows.isEmpty && !text.isEmpty { ContentUnavailableView.search(text: text) } }
            .searchable(text: $text, placement: .navigationBarDrawer(displayMode: .always), prompt: tr("Город", "City")).autocorrectionDisabled()
            .screen(title).toolbar { ToolbarItem(placement: .topBarTrailing) { Button { dismiss() } label: { Image(systemName: "xmark") }.accessibilityLabel(tr("Закрыть", "Close")) } }
            .task(id: text) {
                let q = text.trimmingCharacters(in: .whitespaces)
                searched = false
                guard !q.isEmpty else { hits = []; return }
                if API.live { try? await Task.sleep(for: .milliseconds(180)); if Task.isCancelled { return } }
                if let r = try? await API.get("/search?q=\(API.escape(q))", as: HitList.self), !Task.isCancelled { hits = r.hits; searched = true }
            }
        }.presentationDragIndicator(.visible)
    }
}
