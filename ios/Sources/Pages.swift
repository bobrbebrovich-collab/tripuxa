import SwiftUI
import MapKit
import AVFoundation

// MARK: - Сравнение цен

struct Quote: Codable, Hashable { let price: Double; let currency: String; let at: Date }
/// Цены партнёров на одни и те же даты. Страница открывается внутри приложения, найденная цена остаётся в списке.
struct Quotes: View {
    @Environment(AppModel.self) private var app
    let key: String, links: [Partner]
    var currency = Prefs.currency
    var note = true
    var pick: ((Double, String) async throws -> Void)? = nil
    @State private var asking: Partner?
    @State private var text = ""
    private var saved: [String: Quote] { app.quotes[key] ?? [:] }
    var body: some View {
        let best = saved.filter { $0.value.currency == currency }.min { $0.value.price < $1.value.price }
        VStack(alignment: .leading, spacing: 10) {
            Heading(tr("Сравнить цены", "Compare prices"))
            Group2 { ForEach(links, id: \.self) { l in
                let q = saved[l.name]
                HStack(spacing: 0) {
                    Button { if let url = URL(string: l.url) { InApp.open(url) { text = ""; asking = l } } } label: {
                        HStack { VStack(alignment: .leading, spacing: 1) { Text(l.name).foregroundStyle(Color.primary); if let q { Text(tr("вы видели ", "you saw it ") + q.at.formatted(.dateTime.day().month(.abbreviated).hour().minute().locale(locale))).font(.footnote).foregroundStyle(.secondary) } }; Spacer(minLength: 8); if q == nil { Text(tr("Смотреть", "Open")).foregroundStyle(Color.accent) } }.padding(.leading, 16).padding(.vertical, 9).frame(minHeight: 54).contentShape(Rectangle())
                    }.buttonStyle(Press(scale: 0.99))
                    Button { text = q.map { String(Int($0.price)) } ?? ""; asking = l } label: { if let q { Text(money(q.price, q.currency)).fontWeight(.semibold).monospacedDigit().foregroundStyle(best?.key == l.name ? Color.good : Color.primary) } else { Image(systemName: "square.and.pencil").foregroundStyle(.secondary) } }
                        .padding(.horizontal, 14).frame(minHeight: 54).accessibilityLabel(tr("Записать цену", "Write down the price"))
                }
                if l != links.last { Rule() }
            } }
            if let best, let pick { BigButton(title: tr("Взять за \(money(best.value.price, currency)), \(best.key)", "Take it for \(money(best.value.price, currency)), \(best.key)")) { try await pick(best.value.price, best.key) } }
            if note { Note(tr("Партнёр покажет настоящую цену на ваши даты. Запишите её, и мы сравним.", "The partner shows the real price for your dates. Write it down and we will compare.")) }
        }
        .alert(tr("Какая цена на \(asking?.name ?? "")?", "What is the price on \(asking?.name ?? "")?"), isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }), presenting: asking) { l in
            TextField(currency, text: $text).keyboardType(.decimalPad)
            Button(tr("Сохранить", "Save")) { if let n = number(text), n > 0 { app.quotes[key, default: [:]][l.name] = Quote(price: n, currency: currency, at: .now); Haptic.good() } }
            Button(tr("Пропустить", "Skip"), role: .cancel) {}
        } message: { _ in Text(tr("Сумма за всех, \(currencyName(currency).lowercased())", "Total for everyone, \(currencyName(currency))")) }
    }
}

// MARK: - Отзывы

struct Review: Codable, Hashable { var stars: Int; var text: String; var at: Date }
struct Reviews: View {
    @Environment(AppModel.self) private var app
    let poi: Poi
    @State private var text = ""
    @FocusState private var focus: Bool
    private var what: String { [poi.nameLocal ?? poi.name, poi.address ?? ""].filter { !$0.isEmpty }.joined(separator: ", ") }
    var body: some View {
        let mine = app.reviews[poi.id]
        VStack(alignment: .leading, spacing: 10) {
            Heading(tr("Отзывы", "Reviews"))
            Group2 {
                if let u = webURL("https://www.google.com/maps/search/", ["api": "1", "query": what]) { RowButton(icon: "star.bubble", label: "Google", sub: tr("Оценки и отзывы гостей", "Guest ratings and reviews")) { InApp.open(u) }; Rule() }
                if let u = webURL("https://www.tripadvisor.\(Prefs.lang == "ru" ? "ru" : "com")/Search", ["q": poi.nameLocal ?? poi.name]) { RowButton(icon: "text.bubble", label: "Tripadvisor", sub: tr("Отзывы туристов", "Traveller reviews")) { InApp.open(u) }; Rule() }
                if let u = webURL("https://yandex.ru/maps/", ["text": what, "ll": "\(poi.lon),\(poi.lat)", "z": "17"]) { RowButton(icon: "map", label: tr("Яндекс Карты", "Yandex Maps"), sub: tr("Отзывы на русском", "Reviews in Russian")) { InApp.open(u) } }
            }
            VStack(alignment: .leading, spacing: 12) {
                HStack { Text(tr("Ваша оценка", "Your rating")).fontWeight(.medium); Spacer(); ForEach(1...5, id: \.self) { n in Button { Haptic.tap(); withAnimation(.snappy) { app.reviews[poi.id] = Review(stars: n, text: text, at: .now) } } label: { Image(systemName: n <= (mine?.stars ?? 0) ? "star.fill" : "star").font(.title3).foregroundStyle(n <= (mine?.stars ?? 0) ? Color(hex: "#f5a623") : Color.secondary).frame(width: 32, height: 40) }.accessibilityLabel(tr("\(n) из 5", "\(n) of 5")) } }
                if mine != nil {
                    TextField(tr("Пара слов: что понравилось, что нет", "A few words: what was good or bad"), text: $text, axis: .vertical).lineLimit(1...6).focused($focus).onChange(of: text) { app.reviews[poi.id]?.text = text }
                    Button { UIPasteboard.general.string = text; focus = false; if let u = webURL("https://www.google.com/maps/search/", ["api": "1", "query": what]) { InApp.open(u) }; if !text.isEmpty { app.say(tr("Текст скопирован, вставьте его в отзыв", "Text copied, paste it into the review")) } } label: { Text(tr("Опубликовать в Google", "Post on Google")).fontWeight(.medium) }
                    Note(tr("Отзыв сохранён на этом телефоне.", "Your review is saved on this phone."))
                }
            }.padding(16).background(Color.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }.onAppear { text = mine?.text ?? "" }
    }
}

// MARK: - Страница места, ресторана и отеля

struct PoiPage<Extra: View, Foot: View>: View {
    @Environment(AppModel.self) private var app
    let poi: Poi, place: Place
    @ViewBuilder let extra: Extra
    @ViewBuilder let foot: Foot
    @State private var site: Site?
    @State private var wiki: (text: String, url: URL?, photo: String?)?
    @State private var shot: Shot?
    @State private var more: [UIImage] = []
    @State private var translate = false
    @State private var show = false
    private var about: String? { wiki?.text ?? site?.about }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                VStack(alignment: .leading, spacing: 6) {
                    TabView { PlacePhoto(poi: poi); ForEach(Array(more.enumerated()), id: \.offset) { _, i in Color.fill.overlay { Image(uiImage: i).resizable().scaledToFill() }.clipped() } }
                        .tabViewStyle(.page(indexDisplayMode: more.isEmpty ? .never : .automatic)).frame(height: 330).id(more.count)
                    if let shot { Text(shot.caption).font(.caption).foregroundStyle(.secondary).padding(.horizontal, 20) }
                }
                VStack(alignment: .leading, spacing: 24) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(poi.name).font(.title.bold())
                        if let local = poi.nameLocal, local != poi.name { Text(local).foregroundStyle(.secondary) }
                        Text([poi.type, poi.distance, site?.price].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")).foregroundStyle(.secondary)
                    }
                    HStack(alignment: .top, spacing: 0) {
                        if let phone = poi.phone, let url = URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })") { act("phone", tr("Позвонить", "Call")) { UIApplication.shared.open(url) } }
                        act("arrow.triangle.turn.up.right.diamond", tr("Дорога", "Directions")) { app.open(.way(poi.name, [app.base(place), poi.spot])) }
                        act("character.bubble", tr("Водителю", "For the driver")) { show = true }
                        if let w = poi.website, let url = URL(string: w) { act("globe", tr("Сайт", "Website")) { InApp.open(url) } }
                    }
                    extra
                    if let about {
                        VStack(alignment: .leading, spacing: 10) {
                            Heading(tr("О месте", "About"))
                            Text(about).textSelection(.enabled)
                            HStack(spacing: 20) { if wiki == nil { Button(tr("Перевести", "Translate")) { translate = true } }; if let u = wiki?.url { Button(tr("Читать в Википедии", "Read on Wikipedia")) { InApp.open(u) } } }.fontWeight(.medium)
                        }.translator($translate, about)
                    }
                    if poi.isFood { food }
                    if let h = site?.hours ?? poi.hours.map({ [$0] }), !h.isEmpty { VStack(alignment: .leading, spacing: 10) { Heading(tr("Часы работы", "Opening hours")); Group2 { ForEach(h, id: \.self) { Row(label: $0); if $0 != h.last { Rule() } } } } }
                    VStack(alignment: .leading, spacing: 10) {
                        Heading(tr("На карте", "On the map"))
                        Button { app.open(.way(poi.name, [app.base(place), poi.spot])) } label: { Map(initialPosition: .camera(MapCamera(centerCoordinate: poi.spot.at, distance: 1100, pitch: 45)), interactionModes: []) { Marker(poi.name, coordinate: poi.spot.at).tint(Color.accent) }.mapStyle(.standard(elevation: .realistic)).frame(height: 200).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)).allowsHitTesting(false) }.buttonStyle(Press())
                        if let a = poi.address, !a.isEmpty { Text(a).foregroundStyle(.secondary).textSelection(.enabled) }
                    }
                    Reviews(poi: poi)
                }.padding(.horizontal, 20).padding(.bottom, 24)
            }
        }
        .background(Color.page).ignoresSafeArea(edges: .top).navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) { foot.padding(.horizontal, 20).padding(.vertical, 10) }
        .sheet(isPresented: $show) { DriverSheet(name: poi.nameLocal ?? poi.name, address: poi.address ?? "", cc: place.cc) }
        .task {
            shot = await Shots.find(poi)?.1
            async let page = Sites.shared.of(poi.website, name: poi.name)
            if let wd = poi.wd { wiki = await Live.wiki(wd) }
            site = await page
            var out: [UIImage] = []
            for u in (site?.photos ?? []).dropFirst(shot == .site ? 1 : 0).prefix(6) { if let i = await Pictures.load(u, 1000), Shots.good(i) { out.append(i) } }
            more = out
        }
    }
    @ViewBuilder private var food: some View {
        let taste = TASTE[poi.dishKey] ?? []
        if !taste.isEmpty || site?.menu != nil {
            VStack(alignment: .leading, spacing: 10) {
                Heading(tr("Что попробовать", "What to try"))
                Group2 {
                    ForEach(taste, id: \.0) { t in Row(label: tr(t.0, t.2), sub: tr(t.1, t.3)); if t.0 != taste.last?.0 || site?.menu != nil { Rule() } }
                    if let m = site?.menu, let url = URL(string: m) { RowButton(icon: "menucard", label: tr("Меню на сайте", "Menu on the website")) { InApp.open(url) } }
                }
                if !taste.isEmpty { Note(tr("Это типичные блюда такой кухни. Что есть сегодня, покажет меню.", "These are typical dishes of this cuisine. See the menu for what is on today.")) }
            }
        }
        if PHRASES[LANGUAGE[place.cc] ?? ""] != nil { Group2 { RowButton(icon: "character.bubble", label: tr("Фразы для ресторана", "Restaurant phrases"), sub: tr("Попросить столик, счёт, предупредить об аллергии", "Ask for a table, the bill, mention an allergy")) { app.open(.phrases(place)) } } }
    }
    private func act(_ icon: String, _ label: String, _ run: @escaping () -> Void) -> some View {
        Button { Haptic.tap(); run() } label: { VStack(spacing: 7) { Image(systemName: icon).font(.system(size: 20, weight: .medium)).foregroundStyle(Color.accent).frame(width: 52, height: 52).background(Color.surface, in: Circle()); Text(label).font(.footnote.weight(.medium)).foregroundStyle(Color.primary).lineLimit(1).minimumScaleFactor(0.8) }.frame(maxWidth: .infinity) }.buttonStyle(Press(scale: 0.93))
    }
}
struct SightPage: View {
    @Environment(AppModel.self) private var app
    let poi: Poi, place: Place
    @State private var add = false
    var body: some View {
        PoiPage(poi: poi, place: place) { EmptyView() } foot: { BigButton(title: app.picked.contains(poi) ? tr("Убрать из выбранного", "Remove from selection") : tr("Добавить в поездку", "Add to the trip"), soft: app.picked.contains(poi)) { if app.trips.isEmpty || app.picked.contains(poi) || !app.picked.isEmpty { app.toggle(poi, place) } else { add = true } } }
            .sheet(isPresented: $add) { AddSheet(place: place, start: nil, end: nil, items: [poi.item]) }
    }
}
extension Poi {
    var spot: Spot { Spot(name: name, lat: lat, lon: lon) }
    var type: String {
        let names: [String: (String, String)] = ["food": ("Ресторан", "Restaurant"), "cafe": ("Кофейня", "Café"), "bar": ("Бар", "Bar"), "nature": ("Природа", "Nature"), "shopping": ("Магазины", "Shopping"), "stations": ("Станция", "Station"), "rental": ("Аренда авто", "Car hire"), "hotels": ("Отель", "Hotel")]
        let sorts: [String: (String, String)] = ["museum": ("Музей", "Museum"), "gallery": ("Галерея", "Gallery"), "mosque": ("Мечеть", "Mosque"), "church": ("Церковь", "Church"), "temple": ("Храм", "Temple"), "palace": ("Дворец", "Palace"), "castle": ("Замок", "Castle"), "park": ("Парк", "Park"), "beach": ("Пляж", "Beach"), "hostel": ("Хостел", "Hostel"), "guest_house": ("Гостевой дом", "Guest house"), "apartment": ("Апартаменты", "Apartment"), "ferry_terminal": ("Паром", "Ferry"), "tower": ("Башня", "Tower"), "square": ("Площадь", "Square"), "bridge": ("Мост", "Bridge")]
        let base = sorts[sort ?? ""] ?? names[kind] ?? ("Место", "Sight")
        return tr(base.0, base.1)
    }
}

// MARK: - Язык на месте

let LANGUAGE = ["TR": "tr-TR", "JP": "ja-JP", "TH": "th-TH", "FR": "fr-FR", "ID": "id-ID", "IT": "it-IT", "AE": "ar-SA", "MA": "ar-SA", "CH": "de-DE", "DE": "de-DE", "AT": "de-DE", "ES": "es-ES", "PT": "pt-PT", "CZ": "cs-CZ", "AM": "hy-AM", "GE": "ka-GE", "UZ": "uz-UZ", "GB": "en-GB", "US": "en-GB", "SG": "en-GB", "GR": "el-GR", "MX": "es-ES", "AR": "es-ES", "BR": "pt-PT", "EG": "ar-SA"]
private let MEANING = [("Здравствуйте", "Hello"), ("Спасибо", "Thank you"), ("Сколько это стоит?", "How much is it?"), ("Можно картой?", "Can I pay by card?"), ("Столик на двоих, пожалуйста", "A table for two, please"), ("Счёт, пожалуйста", "The bill, please"), ("У меня аллергия на орехи", "I am allergic to nuts"), ("Где туалет?", "Where is the toilet?"), ("Отвезите меня сюда, пожалуйста", "Please take me here"), ("Помогите, нужен врач", "Help, I need a doctor")]
let PHRASES: [String: [String]] = [
    "tr-TR": ["Merhaba", "Teşekkür ederim", "Bu ne kadar?", "Kartla ödeyebilir miyim?", "İki kişilik masa, lütfen", "Hesap, lütfen", "Kuruyemişe alerjim var", "Tuvalet nerede?", "Beni buraya götürün, lütfen", "Yardım edin, doktora ihtiyacım var"],
    "ja-JP": ["こんにちは", "ありがとうございます", "これはいくらですか？", "カードで払えますか？", "二人です、席をお願いします", "お会計をお願いします", "ナッツアレルギーがあります", "トイレはどこですか？", "ここまでお願いします", "助けてください、医者が必要です"],
    "th-TH": ["สวัสดีครับ/ค่ะ", "ขอบคุณครับ/ค่ะ", "อันนี้ราคาเท่าไหร่", "จ่ายด้วยบัตรได้ไหม", "ขอโต๊ะสำหรับสองคน", "เช็คบิลด้วย", "ฉันแพ้ถั่ว", "ห้องน้ำอยู่ที่ไหน", "กรุณาพาฉันไปที่นี่", "ช่วยด้วย ฉันต้องการหมอ"],
    "fr-FR": ["Bonjour", "Merci", "Combien ça coûte ?", "Je peux payer par carte ?", "Une table pour deux, s’il vous plaît", "L’addition, s’il vous plaît", "Je suis allergique aux noix", "Où sont les toilettes ?", "Emmenez-moi ici, s’il vous plaît", "Aidez-moi, j’ai besoin d’un médecin"],
    "id-ID": ["Halo", "Terima kasih", "Berapa harganya?", "Bisa bayar pakai kartu?", "Meja untuk dua orang", "Minta bon", "Saya alergi kacang", "Di mana toilet?", "Tolong antar saya ke sini", "Tolong, saya butuh dokter"],
    "it-IT": ["Buongiorno", "Grazie", "Quanto costa?", "Posso pagare con la carta?", "Un tavolo per due, per favore", "Il conto, per favore", "Sono allergico alle noci", "Dov’è il bagno?", "Mi porti qui, per favore", "Aiuto, ho bisogno di un medico"],
    "ar-SA": ["مرحبا", "شكرا", "كم السعر؟", "هل يمكنني الدفع بالبطاقة؟", "طاولة لشخصين من فضلك", "الحساب من فضلك", "لدي حساسية من المكسرات", "أين الحمام؟", "خذني إلى هنا من فضلك", "ساعدوني، أحتاج إلى طبيب"],
    "de-DE": ["Guten Tag", "Danke", "Wie viel kostet das?", "Kann ich mit Karte zahlen?", "Einen Tisch für zwei, bitte", "Die Rechnung, bitte", "Ich bin allergisch gegen Nüsse", "Wo ist die Toilette?", "Bringen Sie mich bitte hierher", "Hilfe, ich brauche einen Arzt"],
    "es-ES": ["Hola", "Gracias", "¿Cuánto cuesta?", "¿Puedo pagar con tarjeta?", "Una mesa para dos, por favor", "La cuenta, por favor", "Soy alérgico a los frutos secos", "¿Dónde está el baño?", "Lléveme aquí, por favor", "Ayuda, necesito un médico"],
    "pt-PT": ["Olá", "Obrigado", "Quanto custa?", "Posso pagar com cartão?", "Uma mesa para dois, por favor", "A conta, por favor", "Sou alérgico a frutos secos", "Onde é a casa de banho?", "Leve-me aqui, por favor", "Ajuda, preciso de um médico"],
    "cs-CZ": ["Dobrý den", "Děkuji", "Kolik to stojí?", "Mohu platit kartou?", "Stůl pro dva, prosím", "Účet, prosím", "Mám alergii na ořechy", "Kde je toaleta?", "Odvezte mě sem, prosím", "Pomoc, potřebuji lékaře"],
    "hy-AM": ["Բարև Ձեզ", "Շնորհակալություն", "Ի՞նչ արժե", "Կարո՞ղ եմ քարտով վճարել", "Սեղան երկու հոգու համար, խնդրում եմ", "Հաշիվը, խնդրում եմ", "Ես ընկույզից ալերգիա ունեմ", "Որտե՞ղ է զուգարանը", "Տարեք ինձ այստեղ, խնդրում եմ", "Օգնեք, ինձ բժիշկ է պետք"],
    "ka-GE": ["გამარჯობა", "გმადლობთ", "რა ღირს?", "შემიძლია ბარათით გადახდა?", "მაგიდა ორისთვის, თუ შეიძლება", "ანგარიში, თუ შეიძლება", "თხილზე ალერგია მაქვს", "სად არის ტუალეტი?", "აქ წამიყვანეთ, თუ შეიძლება", "მიშველეთ, ექიმი მჭირდება"],
    "uz-UZ": ["Assalomu alaykum", "Rahmat", "Bu qancha turadi?", "Karta bilan toʻlasam boʻladimi?", "Ikki kishilik stol, iltimos", "Hisobni bering, iltimos", "Menda yongʻoqqa allergiya bor", "Hojatxona qayerda?", "Meni shu yerga olib boring, iltimos", "Yordam bering, menga shifokor kerak"],
    "el-GR": ["Γεια σας", "Ευχαριστώ", "Πόσο κοστίζει;", "Μπορώ να πληρώσω με κάρτα;", "Ένα τραπέζι για δύο, παρακαλώ", "Τον λογαριασμό, παρακαλώ", "Έχω αλλεργία στους ξηρούς καρπούς", "Πού είναι η τουαλέτα;", "Πηγαίνετέ με εδώ, παρακαλώ", "Βοήθεια, χρειάζομαι γιατρό"],
    "en-GB": ["Hello", "Thank you", "How much is it?", "Can I pay by card?", "A table for two, please", "The bill, please", "I am allergic to nuts", "Where is the toilet?", "Please take me here", "Help, I need a doctor"],
]
@MainActor private enum Voice {
    static let speaker = AVSpeechSynthesizer()
    static func has(_ lang: String) -> Bool { AVSpeechSynthesisVoice(language: lang) != nil }
    static func say(_ text: String, _ lang: String) { let u = AVSpeechUtterance(string: text); u.voice = AVSpeechSynthesisVoice(language: lang); u.rate = 0.42; speaker.stopSpeaking(at: .immediate); try? AVAudioSession.sharedInstance().setCategory(.playback, options: .duckOthers); speaker.speak(u) }
}
struct PhrasesView: View {
    let place: Place
    @State private var big: String?
    @State private var text = ""
    @State private var translate = false
    var body: some View {
        let lang = LANGUAGE[place.cc] ?? "", list = PHRASES[lang] ?? []
        Page {
            Group2 { TextField(tr("Напишите свою фразу", "Type your own phrase"), text: $text, axis: .vertical).lineLimit(1...4).padding(16); if !text.isEmpty { Rule(); RowButton(icon: "translate", label: tr("Перевести", "Translate"), chevron: false) { translate = true } } }.translator($translate, text)
            if list.isEmpty { Note(tr("Готовых фраз для этой страны пока нет.", "There are no ready phrases for this country yet.")) } else {
                Group2 { ForEach(Array(list.enumerated()), id: \.offset) { n, p in
                    HStack(spacing: 0) {
                        Button { big = p } label: { VStack(alignment: .leading, spacing: 2) { Text(p).font(.body.weight(.semibold)).foregroundStyle(Color.primary); Text(tr(MEANING[n].0, MEANING[n].1)).font(.footnote).foregroundStyle(.secondary) }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).padding(.leading, 16).padding(.vertical, 10).contentShape(Rectangle()) }.buttonStyle(Press(scale: 0.99))
                        if Voice.has(lang) { Button { Voice.say(p, lang) } label: { Image(systemName: "speaker.wave.2").foregroundStyle(Color.accent).frame(width: 52, height: 52) }.accessibilityLabel(tr("Произнести", "Speak")) }
                    }
                    if n < list.count - 1 { Rule() }
                } }
                Note(tr("Нажмите на фразу, чтобы показать её крупно.", "Tap a phrase to show it in large type."))
            }
        }.screen(tr("Разговорник", "Phrasebook"))
            .sheet(isPresented: Binding(get: { big != nil }, set: { if !$0 { big = nil } })) { SheetPage(title: "") { Text(big ?? "").font(.system(size: 46, weight: .bold)).minimumScaleFactor(0.5).frame(maxWidth: .infinity, minHeight: 260).multilineTextAlignment(.center) } }
    }
}
/// Адрес на местном языке крупно: показать водителю или прохожему.
struct DriverSheet: View {
    let name: String, address: String, cc: String
    var body: some View {
        let lang = LANGUAGE[cc] ?? "", ask = PHRASES[lang]?[8]
        SheetPage(title: tr("Показать водителю", "Show the driver")) {
            VStack(alignment: .leading, spacing: 14) { if let ask { Text(ask).font(.title3).foregroundStyle(.secondary) }; Text(name).font(.system(size: 34, weight: .bold)); if !address.isEmpty { Text(address).font(.title2) } }.textSelection(.enabled)
        } foot: { if let ask, Voice.has(lang) { BigButton(title: tr("Произнести", "Speak")) { Voice.say("\(ask). \(name). \(address)", lang) } } }
    }
}

// MARK: - Кухни

extension Poi {
    /// Какое фото и какие подсказки подходят кухне. table: кухня неизвестна.
    var dishKey: String {
        let c = ((cuisine ?? []).joined(separator: " ") + " " + name).lowercased()
        func has(_ words: String...) -> Bool { words.contains { c.contains($0) } }
        if kind == "cafe" { return has("bakery", "patisserie", "croissant") ? "croissant" : "coffee" }
        if kind == "bar" { return has("beer", "pub", "brew", "bier") ? "beer" : has("wine", "enot", "vino") ? "wine" : "cocktail" }
        if has("pizz") { return "pizza" }; if has("ital", "trattoria", "osteria", "ristorante") { return "pasta" }; if has("sushi") { return "sushi" }; if has("ramen", "noodle", "vietnam") { return "ramen" }; if has("japan", "tempura", "izakaya") { return "japanese" }
        if has("chin", "dumpling", "dim sum") { return "dumplings" }; if has("burger", "american") { return "burger" }; if has("steak", "barbecue", "grill") { return "steak" }; if has("seafood") { return "seafood" }; if has("fish", "balık") { return "fish" }
        if has("india", "curry") { return "curry" }; if has("thai") { return "padthai" }; if has("indones", "warung") { return "nasi" }; if has("turk", "kebab", "kebap", "doner", "ocakbaşı") { return "kebab" }; if has("arab", "leban", "falafel", "middle") { return "hummus" }
        if has("mexic", "taco") { return "taco" }; if has("french", "bistro", "brasserie") { return "french" }; if has("span", "tapas") { return "paella" }; if has("georg") { return "khachapuri" }; if has("russ") { return "borscht" }; if has("uzbek") { return "plov" }; if has("armen") { return "khorovats" }; if has("greek", "taverna") { return "greek" }; if has("portug") { return "portuguese" }; if has("czech") { return "czech" }; if has("morocc") { return "tagine" }; if has("vegan", "vegetar") { return "salad" }; if has("breakfast", "brunch") { return "breakfast" }
        return "table"
    }
    /// Два снимка на кухню, чтобы соседние строки не были одинаковыми.
    var dish: String { "\(dishKey)-\(id.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0xffff } % 2)" }
}
let TASTE: [String: [(String, String, String, String)]] = [
    "pizza": [("Маргарита", "Томаты, моцарелла, базилик", "Margherita", "Tomato, mozzarella, basil"), ("Кальцоне", "Закрытая пицца с начинкой внутри", "Calzone", "Folded pizza with the filling inside")],
    "pasta": [("Карбонара", "Паста с гуанчале, яйцом и сыром", "Carbonara", "Pasta with guanciale, egg and cheese"), ("Оссобуко", "Тушёная телячья голяшка", "Ossobuco", "Braised veal shank"), ("Тирамису", "Десерт с кофе и маскарпоне", "Tiramisu", "Coffee and mascarpone dessert")],
    "sushi": [("Нигири", "Рис с ломтиком рыбы", "Nigiri", "Rice topped with fish"), ("Сашими", "Сырая рыба без риса", "Sashimi", "Raw fish without rice"), ("Мисо", "Суп с тофу и водорослями", "Miso soup", "Soup with tofu and seaweed")],
    "ramen": [("Тонкоцу", "Густой бульон на свиных костях", "Tonkotsu", "Rich pork bone broth"), ("Гёдза", "Жареные пельмени", "Gyoza", "Pan-fried dumplings")],
    "japanese": [("Темпура", "Креветки и овощи в лёгком кляре", "Tempura", "Prawns and vegetables in light batter"), ("Якитори", "Шашлычки из курицы", "Yakitori", "Grilled chicken skewers")],
    "dumplings": [("Сяолунбао", "Паровые пельмени с бульоном", "Xiaolongbao", "Steamed soup dumplings"), ("Утка по-пекински", "С тонкими блинами и соусом", "Peking duck", "With thin pancakes and sauce")],
    "curry": [("Тикка масала", "Курица в томатном соусе со сливками", "Tikka masala", "Chicken in creamy tomato sauce"), ("Наан", "Лепёшка из печи", "Naan", "Oven-baked flatbread")],
    "padthai": [("Пад тай", "Жареная лапша с креветками", "Pad thai", "Stir-fried noodles with prawns"), ("Том ям", "Острый кислый суп", "Tom yum", "Hot and sour soup"), ("Манго со сладким рисом", "Десерт с кокосовым молоком", "Mango sticky rice", "Dessert with coconut milk")],
    "nasi": [("Наси горенг", "Жареный рис с яйцом", "Nasi goreng", "Fried rice with egg"), ("Сате", "Шашлычки с арахисовым соусом", "Satay", "Skewers with peanut sauce")],
    "kebab": [("Искендер", "Мясо на лепёшке с йогуртом", "İskender", "Meat on bread with yoghurt"), ("Адана", "Острый кебаб из рубленого мяса", "Adana", "Spicy minced meat kebab"), ("Кюнефе", "Горячий десерт с сыром и сиропом", "Künefe", "Hot cheese dessert in syrup")],
    "hummus": [("Хумус", "Паста из нута с кунжутом", "Hummus", "Chickpea and sesame dip"), ("Табуле", "Салат из петрушки с булгуром", "Tabbouleh", "Parsley and bulgur salad")],
    "taco": [("Такос аль пастор", "Лепёшки со свининой и ананасом", "Tacos al pastor", "Tortillas with pork and pineapple"), ("Гуакамоле", "Соус из авокадо", "Guacamole", "Avocado dip")],
    "french": [("Луковый суп", "С сырной корочкой", "Onion soup", "With a cheese crust"), ("Утка конфи", "Утиная ножка, томлёная в жире", "Duck confit", "Slow-cooked duck leg"), ("Крем-брюле", "Крем с хрустящей карамелью", "Crème brûlée", "Custard with crisp caramel")],
    "paella": [("Паэлья", "Рис с шафраном и морепродуктами", "Paella", "Saffron rice with seafood"), ("Пататас бравас", "Картофель с острым соусом", "Patatas bravas", "Potatoes with spicy sauce")],
    "khachapuri": [("Хачапури по-аджарски", "Лодочка с сыром и яйцом", "Adjarian khachapuri", "Bread boat with cheese and egg"), ("Хинкали", "Пельмени с бульоном, едят руками", "Khinkali", "Soup dumplings eaten by hand"), ("Чахохбили", "Курица с томатами и травами", "Chakhokhbili", "Chicken with tomato and herbs")],
    "borscht": [("Борщ", "Свекольный суп со сметаной", "Borscht", "Beetroot soup with sour cream"), ("Пельмени", "С мясом, со сметаной или бульоном", "Pelmeni", "Meat dumplings")],
    "plov": [("Плов", "Рис с мясом и морковью", "Plov", "Rice with meat and carrots"), ("Самса", "Пирожок из тандыра", "Samsa", "Pastry from a clay oven")],
    "khorovats": [("Хоровац", "Мясо на углях с овощами", "Khorovats", "Charcoal-grilled meat"), ("Долма", "Мясо с рисом в виноградных листьях", "Dolma", "Meat and rice in vine leaves")],
    "greek": [("Мусака", "Баклажаны с мясом и соусом", "Moussaka", "Aubergine with meat and sauce"), ("Сувлаки", "Шашлычки в лепёшке", "Souvlaki", "Skewers in pita")],
    "portuguese": [("Бакаляу", "Солёная треска", "Bacalhau", "Salted cod"), ("Паштел-де-ната", "Тарталетка с кремом", "Pastel de nata", "Custard tart")],
    "czech": [("Свичкова", "Говядина в сливочном соусе", "Svíčková", "Beef in cream sauce"), ("Трдельник", "Сладкое тесто с корицей", "Trdelník", "Sweet cinnamon pastry")],
    "tagine": [("Тажин", "Мясо, томлёное в глиняном горшке", "Tagine", "Slow-cooked clay pot stew"), ("Кускус", "По традиции в пятницу", "Couscous", "Traditionally on Fridays")],
]
