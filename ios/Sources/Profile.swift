import SwiftUI

struct ProfileView: View {
    @Environment(AppModel.self) private var app
    @State private var pick = false
    @State private var auth = false
    var body: some View {
        @Bindable var app = app
        Page {
            if API.live {
                if let email = app.me?.email { Group2 { Row(icon: "person.crop.circle", label: app.me!.name.isEmpty ? email : app.me!.name, sub: app.me!.name.isEmpty ? nil : email); Rule(); RowButton(label: tr("Выйти", "Sign out"), chevron: false) { Task { do { _ = try await API.call("POST", "/auth/logout", [:], as: Done.self); app.me = nil; await app.loadTrips(); await app.loadWallet() } catch { app.say(error) } } } } }
                else { BigButton(title: tr("Войти или создать аккаунт", "Sign in or create an account")) { auth = true } }
            }
            Group2 { RowButton(icon: "heart", label: tr("Избранное", "Favourites"), value: app.favorites.isEmpty ? "" : "\(app.favorites.count)") { app.open(.favorites) } }
            Group2 {
                RowButton(icon: "airplane.departure", label: tr("Город вылета", "Home city"), value: app.home?.name.s ?? tr("Не выбран", "Not set")) { pick = true }; Rule()
                Picker("", selection: $app.currency) { ForEach(CURRENCIES, id: \.self) { Text($0).tag($0) } }.pickerRow(tr("Валюта", "Currency")); Rule()
                Picker("", selection: $app.lang) { Text("Русский").tag("ru"); Text("English").tag("en") }.pickerRow(tr("Язык", "Language")); Rule()
                Picker("", selection: $app.theme) { Text(tr("Как в системе", "System")).tag("auto"); Text(tr("Светлое", "Light")).tag("light"); Text(tr("Тёмное", "Dark")).tag("dark") }.pickerRow(tr("Оформление", "Appearance"))
            }
            Group2 { RowButton(icon: "info.circle", label: tr("Данные и источники", "Data and sources")) { app.open(.about) } }
        }
        .screen(tr("Профиль", "Profile"), large: true)
        .onChange(of: app.lang) { Task { await app.loadHome(); await app.loadTrips(); await app.loadWallet() } }
        .sheet(isPresented: $pick) { PlacePicker(title: tr("Город вылета", "Home city"), flights: true) { app.home = $0 } }
        .sheet(isPresented: $auth) { AuthSheet() }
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
struct FavoritesView: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        Page {
            let list = app.favorites.filter { $0.data.type == "place" }
            if list.isEmpty { Blank(icon: "heart", title: tr("В избранном пусто", "No favourites yet"), line: tr("Нажмите на сердце на странице города.", "Tap the heart on a city page.")) }
            else { Group2 { ForEach(list) { f in RowButton(label: f.data.title, value: f.data.sub) { app.open(.place(f.data.placeId)) }; if f.id != list.last?.id { Rule() } } } }
        }.screen(tr("Избранное", "Favourites"))
    }
}
private struct Credit: Decodable { let page: String; let title: String; let author: String; let license: String }
struct AboutView: View {
    @State private var credits = false
    private let sources = [("OpenStreetMap", "https://www.openstreetmap.org/copyright"), ("Overture Maps Foundation", "https://overturemaps.org"), ("Wikimedia Commons", "https://commons.wikimedia.org"), ("Wikipedia", "https://www.wikipedia.org"), ("MET Norway", "https://www.met.no/en"), ("ExchangeRate-API", "https://www.exchangerate-api.com"), ("Fluent Emoji, Microsoft", "https://github.com/microsoft/fluentui-emoji")]
    var body: some View {
        Page {
            Text(API.live ? tr("Мы храним почту, имя, поездки, избранное и операции тестового кошелька. Пароль хранится только в виде необратимого хеша.", "We store your email, name, trips, favourites and test wallet activity. Your password is kept only as an irreversible hash.") : tr("Поездки, отзывы и кошелёк хранятся только на этом телефоне. Удалите приложение, и они исчезнут.", "Trips, reviews and the wallet stay on this phone. Delete the app and they are gone."))
            Text(tr("Места и отели настоящие. Цен на билеты и жильё у нас своих нет: их показывает партнёр, а вы записываете и сравниваете.", "Places and hotels are real. We have no ticket or hotel prices of our own: the partner shows them, you write them down and compare."))
            Text(tr("Фото, часы и описание заведения приложение берёт с его сайта, когда вы открываете место. Если фото нет, показывает вид с улицы или пример блюда и подписывает это.", "The app takes photos, hours and descriptions from a place’s own website when you view it. If there is no photo, it shows a street view or a sample dish and says so."))
            Text(tr("Номера банковских карт мы не спрашиваем и не храним.", "We never ask for or store bank card numbers."))
            Group2 { RowButton(icon: "photo", label: tr("Авторы фото блюд", "Dish photo credits")) { credits = true } }
            Partners(title: tr("Источники", "Sources"), links: sources.map { Partner(name: $0.0, url: $0.1) })
        }.screen(tr("Данные и источники", "Data and sources"))
        .sheet(isPresented: $credits) { SheetPage(title: tr("Авторы фото", "Photo credits"), tall: true) { let list = Bundle.main.url(forResource: "credits", withExtension: "json", subdirectory: "dish").flatMap { try? JSONDecoder().decode([Credit].self, from: Data(contentsOf: $0)) } ?? []; Group2 { ForEach(list, id: \.page) { c in RowButton(label: c.title, sub: [c.author, c.license].filter { !$0.isEmpty }.joined(separator: ", ")) { if let u = URL(string: c.page) { InApp.open(u) } }; Rule() } } } }
    }
}
