import SwiftUI
import PhotosUI

/// Профиль: кто вы, что сохранили и купили, настройки.
struct ProfileView: View {
    @Environment(AppModel.self) private var app
    @AppStorage("name") private var name = ""
    @State private var pick = false
    @State private var auth = false
    @State private var rename = false
    @State private var photo: PhotosPickerItem?
    @State private var face: UIImage?
    private static let file = URL.documentsDirectory.appending(path: "avatar.jpg")
    private var bookings: Int { app.trips.flatMap { $0.items ?? [] }.filter { ["flight", "stay"].contains($0.kind) }.count }
    var body: some View {
        @Bindable var app = app
        Page(gap: 22) {
            HStack(spacing: 16) {
                PhotosPicker(selection: $photo, matching: .images) {
                    ZStack { if let face { Image(uiImage: face).resizable().scaledToFill() } else { Color.accent; if let c = name.first { Text(String(c).uppercased()).font(.system(size: 32, weight: .semibold)).foregroundStyle(Color.onAccent) } else { Image(systemName: "person.fill").font(.system(size: 30)).foregroundStyle(Color.onAccent) } } }
                        .frame(width: 76, height: 76).clipShape(Circle())
                        .overlay(alignment: .bottomTrailing) { Image(systemName: "camera.fill").font(.caption2).foregroundStyle(Color.primary).frame(width: 26, height: 26).background(Color.surface, in: Circle()).shadow(color: .black.opacity(0.12), radius: 3) }
                }.accessibilityLabel(tr("Сменить фото", "Change photo"))
                Button { rename = true } label: { VStack(alignment: .leading, spacing: 3) { HStack(spacing: 6) { Text(name.isEmpty ? tr("Ваше имя", "Your name") : name).font(.title2.bold()).foregroundStyle(name.isEmpty ? Color.secondary : Color.primary).lineLimit(1); Image(systemName: "pencil").font(.subheadline).foregroundStyle(.secondary) }; if let e = app.me?.email { Text(e).font(.subheadline).foregroundStyle(.secondary) } else if let h = app.home { Text(h.name.s).font(.subheadline).foregroundStyle(.secondary) } } }
                Spacer(minLength: 0)
            }
            HStack(spacing: 0) {
                stat(app.trips.count, tr("Поездки", "Trips")) { app.tab = .trips }
                stat(Set(app.trips.map(\.place.cc)).count, tr("Страны", "Countries")) { app.tab = .trips }
                stat(app.reviews.count, tr("Отзывы", "Reviews")) { app.open(.myReviews) }
            }.padding(.vertical, 14).background(Color.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            Group2 {
                RowButton(icon: "bookmark", label: tr("Сохранённое", "Saved"), value: count(app.saved.count + app.favorites.count)) { app.open(.saved) }; Rule()
                RowButton(icon: "ticket", label: tr("Билеты и жильё", "Tickets and stays"), value: count(bookings + app.bookings.count)) { app.open(.bookings) }; Rule()
                RowButton(icon: "star", label: tr("Мои отзывы", "My reviews"), value: count(app.reviews.count)) { app.open(.myReviews) }; Rule()
                RowButton(icon: "translate", label: tr("Переводчик", "Translator")) { app.open(.translate(nil)) }
            }
            Group2 {
                RowButton(icon: "airplane.departure", label: tr("Город вылета", "Home city"), value: app.home?.name.s ?? tr("Не выбран", "Not set")) { pick = true }; Rule()
                setting("banknote", tr("Валюта", "Currency")) { Picker("", selection: $app.currency) { ForEach(CURRENCIES, id: \.self) { Text($0).tag($0) } } }; Rule()
                RowButton(icon: "creditcard", label: tr("Моя карта", "My card"), value: PayCard.of(app.card).name) { app.open(.cards) }; Rule()
                setting("globe", tr("Язык", "Language")) { Picker("", selection: $app.lang) { ForEach(L10n.all, id: \.code) { Text($0.name).tag($0.code) } } }; Rule()
                setting("circle.lefthalf.filled", tr("Оформление", "Appearance")) { Picker("", selection: $app.theme) { Text(tr("Как в системе", "System")).tag("auto"); Text(tr("Светлое", "Light")).tag("light"); Text(tr("Тёмное", "Dark")).tag("dark") } }
            }
            Group2 {
                RowButton(icon: "info.circle", label: tr("Данные и источники", "Data and sources")) { app.open(.about) }
                if API.live { Rule(); if app.me?.email != nil { RowButton(icon: "rectangle.portrait.and.arrow.right", label: tr("Выйти", "Sign out"), chevron: false) { Task { do { _ = try await API.call("POST", "/auth/logout", [:], as: Done.self); app.me = nil; await app.loadTrips(); await app.loadWallet() } catch { app.say(error) } } } } else { RowButton(icon: "person", label: tr("Войти", "Sign in")) { auth = true } } }
            }
            Text("Tripuxa \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")").font(.footnote).foregroundStyle(.tertiary).frame(maxWidth: .infinity)
        }
        .screen(tr("Профиль", "Profile"), large: true)
        .onAppear { if face == nil { face = UIImage(contentsOfFile: Self.file.path()) } }
        .onChange(of: app.lang) { Task { await app.loadHome(); await app.loadTrips(); await app.loadWallet() } }
        .onChange(of: photo) { Task { if let d = try? await photo?.loadTransferable(type: Data.self), let raw = UIImage(data: d) { let k = 400 / min(raw.size.width, raw.size.height), w = raw.size.width * k, h = raw.size.height * k, i = UIGraphicsImageRenderer(size: CGSize(width: 400, height: 400)).image { _ in raw.draw(in: CGRect(x: (400 - w) / 2, y: (400 - h) / 2, width: w, height: h)) }; face = i; try? i.jpegData(compressionQuality: 0.85)?.write(to: Self.file) } } }
        .alert(tr("Ваше имя", "Your name"), isPresented: $rename) { TextField(tr("Имя", "Name"), text: $name).textContentType(.givenName); Button(tr("Готово", "Done")) {} }
        .sheet(isPresented: $pick) { PlacePicker(title: tr("Город вылета", "Home city")) { app.home = $0 } }
        .sheet(isPresented: $auth) { AuthSheet() }
    }
    private func count(_ n: Int) -> String { n == 0 ? "" : "\(n)" }
    private func stat(_ n: Int, _ label: String, _ go: @escaping () -> Void) -> some View { Button(action: go) { VStack(spacing: 2) { Text("\(n)").font(.title2.bold()).monospacedDigit().foregroundStyle(Color.primary); Text(label).font(.footnote).foregroundStyle(.secondary) }.frame(maxWidth: .infinity).contentShape(Rectangle()) }.buttonStyle(Press()) }
    private func setting(_ icon: String, _ label: String, @ViewBuilder _ picker: () -> some View) -> some View { HStack(spacing: 12) { Image(systemName: icon).font(.system(size: 19)).foregroundStyle(.secondary).frame(width: 26); Text(label); Spacer(); picker().labelsHidden().tint(Color.secondary) }.padding(.leading, 16).padding(.trailing, 6).frame(minHeight: 52) }
}
/// Места, еда, жильё и города, которые человек отложил. Поездку из них можно собрать, но не обязательно.
struct SavedView: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        let cities = app.saved.reduce(into: [Place]()) { a, s in if !a.contains(where: { $0.id == s.place.id }) { a.append(s.place) } }, liked = app.favorites.filter { $0.data.type == "place" }
        Page(gap: 22) {
            if cities.isEmpty && liked.isEmpty { Blank(icon: "bookmark", title: tr("Пока пусто", "Nothing saved")) }
            ForEach(cities, id: \.id) { city in
                VStack(alignment: .leading, spacing: 4) {
                    HStack { Heading(city.name.s); Button(tr("Собрать поездку", "Build a trip")) { app.open(.planner(city)) }.fontWeight(.medium) }
                    ForEach(app.saved(in: city)) { p in PoiRow(poi: p, on: true, toggle: { withAnimation { app.toggle(p, city) } }) { open(p, city) } }
                }
            }
            if !liked.isEmpty { VStack(alignment: .leading, spacing: 10) { Heading(tr("Города", "Cities")); Group2 { ForEach(liked) { f in RowButton(label: f.data.title, value: f.data.sub) { app.open(.place(f.data.placeId)) }; if f.id != liked.last?.id { Rule() } } } } }
        }.screen(tr("Сохранённое", "Saved"))
    }
    private func open(_ p: Poi, _ city: Place) {
        guard p.kind == "hotels" else { app.open(.poi(p, city)); return }
        let from = Day.iso(app.start), q = StayQuery(place: city, checkin: from, checkout: max(Day.iso(app.end), Day.add(from, 1)), people: app.people)
        Task { let s = (try? await q.load(app.currency))?.stays.first { $0.id == p.id } ?? q.stay(p); app.open(.stay(s, q)) }
    }
}
/// Билеты и жильё из всех поездок.
struct BookingsView: View {
    @Environment(AppModel.self) private var app
    @State private var open: Booking?
    var body: some View {
        let list = app.trips.map { t in (t, (t.items ?? []).filter { ["flight", "stay"].contains($0.kind) }) }.filter { !$0.1.isEmpty }
        Page(gap: 22) {
            if !app.bookings.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Heading(tr("Запросы брони", "Booking requests"))
                    Group2 { ForEach(app.bookings) { b in RowButton(icon: b.stay ? "bed.double" : "fork.knife", label: b.poi.name, sub: "\(b.when), \(b.state)") { open = b }; if b != app.bookings.last { Rule() } } }
                }
            }
            if list.isEmpty && app.bookings.isEmpty { Blank(icon: "ticket", title: tr("Билетов пока нет", "No tickets yet")); BigButton(title: tr("Найти билеты", "Find tickets")) { app.open(.flights(nil, .plane)) } }
            ForEach(list, id: \.0.id) { t, items in
                VStack(alignment: .leading, spacing: 10) {
                    Heading(t.title)
                    Group2 { ForEach(items) { i in Button { app.openTrip(t.id) } label: { ItemRow(item: i, currency: t.currency) }.buttonStyle(Press(scale: 0.99)); if i != items.last { Rule() } } }
                }
            }
        }.screen(tr("Билеты и жильё", "Tickets and stays")).sheet(item: $open) { BookingSheet(id: $0.id) }
    }
}
struct ReviewsView: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        let list = app.reviews.sorted { $0.value.at > $1.value.at }
        Page(gap: 12) {
            if list.isEmpty { Blank(icon: "star", title: tr("Отзывов пока нет", "No reviews yet")) }
            ForEach(list, id: \.key) { id, r in
                VStack(alignment: .leading, spacing: 6) {
                    HStack { Text(r.name ?? tr("Место", "Place")).font(.headline); Spacer(); Menu { Button(tr("Удалить", "Delete"), systemImage: "trash", role: .destructive) { withAnimation { app.reviews[id] = nil } } } label: { Image(systemName: "ellipsis").foregroundStyle(.secondary).frame(width: 40, height: 30) }.accessibilityLabel(tr("Действия", "Actions")) }
                    HStack(spacing: 2) { ForEach(1...5, id: \.self) { n in Image(systemName: n <= r.stars ? "star.fill" : "star").font(.footnote).foregroundStyle(n <= r.stars ? Color(hex: "#f5a623") : Color.secondary) }; Text(r.at.formatted(.dateTime.day().month().year().locale(locale))).font(.footnote).foregroundStyle(.secondary).padding(.leading, 6) }
                    if !r.text.isEmpty { Text(r.text) }
                }.padding(16).frame(maxWidth: .infinity, alignment: .leading).background(Color.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
        }.screen(tr("Мои отзывы", "My reviews"))
    }
}
struct AuthSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var create = true
    @State private var email = ""
    @State private var password = ""
    @State private var name = ""
    var body: some View {
        SheetPage(title: create ? tr("Создать аккаунт", "Create account") : tr("Войти", "Sign in"), tall: true) {
            Picker("", selection: $create) { Text(tr("Новый", "New")).tag(true); Text(tr("Уже есть", "I have one")).tag(false) }.pickerStyle(.segmented)
            Group2 {
                if create { TextField(tr("Имя", "Name"), text: $name).textContentType(.name).padding(.horizontal, 16).frame(minHeight: 52); Rule() }
                TextField(tr("Эл. почта", "Email"), text: $email).textContentType(.username).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled().padding(.horizontal, 16).frame(minHeight: 52); Rule()
                SecureField(tr("Пароль, не короче 8 символов", "Password, at least 8 characters"), text: $password).textContentType(create ? .newPassword : .password).padding(.horizontal, 16).frame(minHeight: 52)
            }
        } foot: { BigButton(title: create ? tr("Создать аккаунт", "Create account") : tr("Войти", "Sign in"), disabled: !email.contains("@") || password.count < (create ? 8 : 1)) {
            let body: JSON = create ? ["email": email, "password": password, "name": name] : ["email": email, "password": password]
            app.me = try await API.call("POST", create ? "/auth/register" : "/auth/login", body, as: MeBox.self).user
            await app.loadTrips(); await app.loadWallet(); Haptic.good(); dismiss()
        } }
    }
}
private struct Credit: Decodable { let page: String; let title: String; let author: String; let license: String }
struct AboutView: View {
    @State private var credits = false
    private let sources = [("OpenStreetMap", "https://www.openstreetmap.org/copyright"), ("Overture Maps Foundation", "https://overturemaps.org"), ("Wikimedia Commons", "https://commons.wikimedia.org"), ("Wikipedia", "https://www.wikipedia.org"), ("MET Norway", "https://www.met.no/en"), ("ExchangeRate-API", "https://www.exchangerate-api.com"), ("Aviasales", "https://www.aviasales.ru"), ("FlixBus", "https://global.flixbus.com"), ("Mobility Database", "https://mobilitydatabase.org"), ("transport.data.gouv.fr", "https://transport.data.gouv.fr"), ("peatus.ee", "https://peatus.ee")]
    var body: some View {
        Page {
            Text(API.live ? tr("Мы храним почту, имя, поездки, избранное и операции тестового кошелька. Пароль хранится только в виде необратимого хеша.", "We store your email, name, trips, favourites and test wallet activity. Your password is kept only as an irreversible hash.") : tr("Поездки, отзывы и кошелёк хранятся только на этом телефоне. Удалите приложение, и они исчезнут.", "Trips, reviews and the wallet stay on this phone. Delete the app and they are gone."))
            Text(tr("Места, отели и расписания настоящие. Цены на самолёт взяты из недавних поисков на Aviasales. Цены на поезда, автобусы и жильё показывают сами сервисы.", "Places, hotels and timetables are real. Flight prices come from recent Aviasales searches. Train, bus and hotel prices are shown by the services themselves."))
            Text(tr("Фото, часы и описание заведения приложение берёт с его сайта, когда вы открываете место. Если фото нет, показывает вид с улицы или пример блюда и подписывает это.", "The app takes photos, hours and descriptions from a place’s own website when you view it. If there is no photo, it shows a street view or a sample dish and says so."))
            Text(tr("Если язык не скачан, текст для перевода уходит в сервис MyMemory. Со скачанным языком всё остаётся на телефоне.", "If a language is not downloaded, the text goes to the MyMemory service for translation. With a downloaded language everything stays on the phone."))
            Text(tr("Номера банковских карт мы не спрашиваем и не храним.", "We never ask for or store bank card numbers."))
            Group2 { RowButton(icon: "photo", label: tr("Авторы фото блюд", "Dish photo credits")) { credits = true } }
            Partners(title: tr("Источники", "Sources"), links: sources.map { Partner(name: $0.0, url: $0.1) })
        }.screen(tr("Данные и источники", "Data and sources"))
        .sheet(isPresented: $credits) { SheetPage(title: tr("Авторы фото", "Photo credits"), tall: true) { let list = Bundle.main.url(forResource: "credits", withExtension: "json", subdirectory: "dish").flatMap { try? JSONDecoder().decode([Credit].self, from: Data(contentsOf: $0)) } ?? []; Group2 { ForEach(list, id: \.page) { c in RowButton(label: c.title, sub: [c.author, c.license].filter { !$0.isEmpty }.joined(separator: ", ")) { if let u = URL(string: c.page) { InApp.open(u) } }; Rule() } } } }
    }
}
