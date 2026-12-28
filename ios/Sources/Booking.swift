import SwiftUI
import MessageUI

// MARK: - Карты мира

/// Карта человека. От неё зависят предупреждения и сервисы, которые примут оплату.
struct PayCard: Identifiable, Hashable {
    let id: String, brand: String
    /// Страны, где карту точно ждут. Пусто: карта международная.
    var home: Set<String> = []
    var title: String { id == "ru" ? tr("Мир и карты банков России", "Mir and Russian bank cards") : id == "by" ? tr("Белкарт и карты банков Беларуси", "Belkart and Belarusian bank cards") : name }
    var name: String { id == "ru" ? tr("Мир", "Mir") : id == "by" ? tr("Белкарт", "Belkart") : id == "kg" ? tr("Элкарт", "Elcart") : brand }
    /// Страны, которые стоит показать, даже если туда ещё не собирались.
    var lands: [String] { home.sorted() + (id == "ru" ? Self.mir.sorted() + Self.qr.keys.sorted() : Self.near[id]?.sorted() ?? []) }
    static let all = [
        PayCard(id: "intl", brand: "Visa, Mastercard"), PayCard(id: "amex", brand: "American Express"), PayCard(id: "unionpay", brand: "UnionPay"), PayCard(id: "jcb", brand: "JCB"), PayCard(id: "diners", brand: "Diners Club, Discover"),
        PayCard(id: "ru", brand: "Мир", home: ["RU", "BY"]), PayCard(id: "by", brand: "Белкарт", home: ["BY"]), PayCard(id: "uz", brand: "Humo, Uzcard", home: ["UZ"]), PayCard(id: "kg", brand: "Элкарт", home: ["KG"]), PayCard(id: "am", brand: "ArCa", home: ["AM"]),
        PayCard(id: "in", brand: "RuPay", home: ["IN", "AE", "SG", "NP", "BT", "MU", "MV"]), PayCard(id: "tr", brand: "Troy", home: ["TR"]), PayCard(id: "sa", brand: "mada", home: ["SA"]), PayCard(id: "ca", brand: "Interac", home: ["CA"]), PayCard(id: "br", brand: "Elo", home: ["BR"]), PayCard(id: "vn", brand: "NAPAS", home: ["VN"]), PayCard(id: "th", brand: "Thai QR, PromptPay", home: ["TH"]), PayCard(id: "pk", brand: "PayPak", home: ["PK"]), PayCard(id: "ng", brand: "Verve", home: ["NG"]),
    ]
    static func of(_ id: String) -> PayCard { all.first { $0.id == id } ?? all[0] }
    /// Карта, которую чаще всего выпускают в стране телефона.
    static func usual(_ land: String?) -> String { land == "RU" ? "ru" : land == "BY" ? "by" : land == "CN" ? "unionpay" : "intl" }

    /// «Не везде» только там, где карту берут в большинстве мест. Берут в меньшинстве: честное «нет».
    enum Works { case yes, maybe, no }
    // «Мир» за границей: без оговорок только здесь. В Казахстане, Армении, Вьетнаме, Таджикистане и ещё нескольких странах
    // его обслуживают один-два банка, для человека в магазине это «нет»
    private static let mir: Set<String> = ["CU"]
    private static let asia: Set<String> = ["CN", "HK", "MO", "TW", "SG", "MY", "TH", "JP", "KR", "VN", "ID", "PH", "LA", "KH", "MN"]
    private static let amex: Set<String> = ["GB", "IE", "CA", "AU", "NZ", "JP", "SG", "HK", "TW", "KR", "TH", "FR", "IT", "ES", "PT", "GR", "DE", "AT", "CH", "NL", "BE", "SE", "NO", "DK", "FI", "MX", "BR", "AR", "AE", "IL"]
    private static let jcb: Set<String> = ["KR", "TW", "HK", "MO", "SG", "TH", "ID", "VN", "PH", "MY", "CN", "US"]
    private static let diners: Set<String> = ["CA", "MX", "GB", "IE", "DE", "AT", "CH", "IT", "ES", "HR", "IN", "BR", "AR", "CL", "CO", "EC", "PE", "AE", "TR"]
    private static let near = ["unionpay": asia, "amex": amex.union(["US"]), "jcb": jcb.union(["JP"]), "diners": diners.union(["US", "JP", "CN", "KR"])]
    private static let shut: Set<String> = ["RU", "CU", "IR", "KP", "SY"]
    /// Оплата по QR из приложения российского банка: страна и банки. По данным АТОР, май 2026.
    private static let qr: [String: [String]] = ["TR": ["ВТБ", "МТС Банк"], "TH": ["Сбер", "МТС Банк"], "VN": ["ВТБ", "Сбер", "МТС Банк"], "CN": ["ВТБ"], "EG": ["ВТБ"], "KG": [], "TJ": [], "UZ": []]
    func works(_ cc: String) -> Works {
        if home.contains(cc) { return .yes }
        switch id {
        case "ru": return Self.mir.contains(cc) ? .yes : .no
        case "by": return .maybe
        case "unionpay": return Self.asia.contains(cc) ? .yes : .maybe
        case "intl": return Self.shut.contains(cc) ? .no : .yes
        case "amex": return cc == "US" ? .yes : Self.amex.contains(cc) ? .maybe : .no
        case "jcb": return cc == "JP" ? .yes : Self.jcb.contains(cc) ? .maybe : .no
        case "diners": return ["US", "JP", "CN", "KR"].contains(cc) ? .yes : Self.diners.contains(cc) ? .maybe : .no
        default: return .no
        }
    }
    /// Карту не берут, но платить с неё можно по QR.
    func code(_ cc: String) -> String? {
        guard id == "ru", let banks = Self.qr[cc] else { return nil }
        if banks.isEmpty { return tr("Можно по QR в приложении банка", "You can pay by QR in your bank’s app") }
        // По Турции источники спорят: банки и АТОР пишут, что платить можно, Т—Ж и туристы, что платёж часто не проходит
        let names = banks.map { Prefs.lang == "ru" || Prefs.lang == "be" || Prefs.lang == "uk" ? $0 : ["ВТБ": "VTB", "Сбер": "Sber", "МТС Банк": "MTS Bank"][$0] ?? $0 }.joined(separator: ", ")
        if cc == "TR" { return tr("QR часто не проходит: \(names)", "QR payments often fail: \(names)") }
        return tr("Можно по QR, но не во всех местах: \(names)", "You can pay by QR, though not everywhere: \(names)")
    }
    /// Одна строка на странице города. Молчим, если карта там обычная.
    func hint(_ cc: String) -> String? {
        switch works(cc) {
        case .yes: nil
        case .maybe: tr("\(title): принимают не везде, возьмите запасную карту или наличные", "\(title): not accepted everywhere, bring a spare card or cash")
        case .no where code(cc) != nil: "\(title): \(tr("картой не заплатить", "cards are not accepted")). \(code(cc)!)"
        case .no: tr("\(title): здесь не работает, нужны наличные или другая карта", "\(title): does not work here, bring cash or another card")
        }
    }
}
/// Моя карта и страны, где она работает.
struct CardsView: View {
    @Environment(AppModel.self) private var app
    private var lands: [(String, String)] {
        let card = PayCard.of(app.card), own = app.trips.map(\.place.cc) + card.lands + app.destinations.map(\.place.cc)
        let list = own.reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        // Сначала где карта работает, потом где не везде, потом где выручит QR
        let sorted = [PayCard.Works.yes, .maybe, .no].flatMap { w in list.filter { card.works($0) == w } }.enumerated().sorted { a, b in let x = card.works(a.element) == .no && card.code(a.element) == nil, y = card.works(b.element) == .no && card.code(b.element) == nil; return x == y ? a.offset < b.offset : !x }.map(\.element)
        return sorted.prefix(60).map { ($0, locale.localizedString(forRegionCode: $0) ?? $0) }
    }
    var body: some View {
        @Bindable var app = app
        let card = PayCard.of(app.card)
        Page(gap: 22) {
            Group2 { Picker("", selection: $app.card) { ForEach(PayCard.all) { Text($0.title).tag($0.id) } }.pickerRow(tr("Моя карта", "My card")) }
            VStack(alignment: .leading, spacing: 10) {
                Heading(tr("Где работает", "Where it works"))
                Group2 { ForEach(lands, id: \.0) { cc, name in
                    HStack { VStack(alignment: .leading, spacing: 2) { Text(name); if let q = card.code(cc) { Text(q).font(.footnote).foregroundStyle(.secondary) } }; Spacer(); mark(card.works(cc)) }.padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: 50)
                    if cc != lands.last?.0 { Rule() }
                } }
                Note(tr("Правила меняются. Перед поездкой уточните в своём банке.", "Rules change. Check with your bank before the trip."))
            }
        }.screen(tr("Моя карта", "My card"))
    }
    @ViewBuilder private func mark(_ w: PayCard.Works) -> some View {
        switch w {
        case .yes: Label(tr("Да", "Yes"), systemImage: "checkmark.circle.fill").foregroundStyle(Color.good)
        case .maybe: Label(tr("Не везде", "Not everywhere"), systemImage: "questionmark.circle").foregroundStyle(Color.secondary)
        case .no: Label(tr("Нет", "No"), systemImage: "xmark.circle").foregroundStyle(Color.secondary)
        }
    }
}

// MARK: - Запрос брони самому заведению

/// Бронь без посредников: приложение пишет заведению на его языке, отвечает оно само.
struct Booking: Codable, Hashable, Identifiable {
    enum Status: String, Codable { case sent, confirmed, declined, cancelled }
    var id = UUID().uuidString
    let poi: Poi, place: Place
    var from: Date, to: Date?
    var people: Int
    var name: String
    var note = ""
    var status = Status.sent
    var at = Date.now
    var stay: Bool { to != nil }
    var when: String { let d = Day.range(Day.iso(from), to.map(Day.iso)); return stay ? d : "\(d), \(from.formatted(.dateTime.hour().minute().locale(locale)))" }
    var state: String { switch status { case .sent: tr("Ждём ответа", "Waiting for a reply"); case .confirmed: tr("Подтверждено", "Confirmed"); case .declined: tr("Нет мест", "Not available"); case .cancelled: tr("Отменено", "Cancelled") } }
    var item: JSON {
        var j = poi.item
        j["kind"] = stay ? "stay" : "food"; j["note"] = "\(when), \(state)"; j["day"] = 0; j["url"] = poi.website ?? ""
        if !stay { j["time"] = Day.clock(from) }
        return j
    }
}
extension Day { static func clock(_ d: Date) -> String { let c = Calendar.current.dateComponents([.hour, .minute], from: d); return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0) } }

/// Готовые письма: слова на языке заведения, ниже то же по-английски.
enum Letter {
    // привет, стол, номер, дата, время, заезд, выезд, гостей, имя, цена, подтвердите, отмена
    private static let WORDS: [String: [String]] = [
        "en": ["Hello!", "I would like to book a table.", "I would like to book a room.", "Date", "Time", "Check-in", "Check-out", "Guests", "Name", "Please send me the price.", "Please confirm the booking.", "I have to cancel my booking. Sorry and thank you."],
        "ru": ["Здравствуйте!", "Хочу забронировать стол.", "Хочу забронировать номер.", "Дата", "Время", "Заезд", "Выезд", "Гостей", "Имя", "Напишите, пожалуйста, цену.", "Пожалуйста, подтвердите бронь.", "Мне нужно отменить бронь. Извините и спасибо."],
        "uk": ["Вітаю!", "Хочу забронювати стіл.", "Хочу забронювати номер.", "Дата", "Час", "Заїзд", "Виїзд", "Гостей", "Ім’я", "Напишіть, будь ласка, ціну.", "Будь ласка, підтвердьте бронювання.", "Мені потрібно скасувати бронювання. Вибачте і дякую."],
        "tr": ["Merhaba!", "Masa rezervasyonu yapmak istiyorum.", "Oda rezervasyonu yapmak istiyorum.", "Tarih", "Saat", "Giriş", "Çıkış", "Kişi sayısı", "İsim", "Lütfen fiyatı yazar mısınız?", "Lütfen rezervasyonu onaylayın.", "Rezervasyonumu iptal etmem gerekiyor. Özür dilerim, teşekkürler."],
        "de": ["Guten Tag!", "Ich möchte einen Tisch reservieren.", "Ich möchte ein Zimmer reservieren.", "Datum", "Uhrzeit", "Anreise", "Abreise", "Gäste", "Name", "Bitte nennen Sie mir den Preis.", "Bitte bestätigen Sie die Reservierung.", "Ich muss meine Reservierung leider stornieren. Vielen Dank."],
        "fr": ["Bonjour !", "Je souhaite réserver une table.", "Je souhaite réserver une chambre.", "Date", "Heure", "Arrivée", "Départ", "Personnes", "Nom", "Merci de m’indiquer le prix.", "Merci de confirmer la réservation.", "Je dois annuler ma réservation. Désolé et merci."],
        "es": ["¡Hola!", "Quisiera reservar una mesa.", "Quisiera reservar una habitación.", "Fecha", "Hora", "Entrada", "Salida", "Personas", "Nombre", "Por favor, indíqueme el precio.", "Por favor, confirme la reserva.", "Tengo que cancelar mi reserva. Disculpe y gracias."],
        "it": ["Buongiorno!", "Vorrei prenotare un tavolo.", "Vorrei prenotare una camera.", "Data", "Ora", "Arrivo", "Partenza", "Persone", "Nome", "Mi può indicare il prezzo, per favore?", "Per favore, confermi la prenotazione.", "Devo annullare la prenotazione. Mi scuso e grazie."],
        "pt": ["Olá!", "Gostaria de reservar uma mesa.", "Gostaria de reservar um quarto.", "Data", "Hora", "Entrada", "Saída", "Pessoas", "Nome", "Por favor, informe o preço.", "Por favor, confirme a reserva.", "Preciso cancelar a minha reserva. Desculpe e obrigado."],
        "pl": ["Dzień dobry!", "Chcę zarezerwować stolik.", "Chcę zarezerwować pokój.", "Data", "Godzina", "Przyjazd", "Wyjazd", "Liczba osób", "Imię", "Proszę o podanie ceny.", "Proszę o potwierdzenie rezerwacji.", "Muszę odwołać rezerwację. Przepraszam i dziękuję."],
        "cs": ["Dobrý den!", "Chci rezervovat stůl.", "Chci rezervovat pokoj.", "Datum", "Čas", "Příjezd", "Odjezd", "Počet osob", "Jméno", "Napište mi prosím cenu.", "Prosím o potvrzení rezervace.", "Musím zrušit rezervaci. Omlouvám se a děkuji."],
        "nl": ["Goedendag!", "Ik wil graag een tafel reserveren.", "Ik wil graag een kamer reserveren.", "Datum", "Tijd", "Aankomst", "Vertrek", "Personen", "Naam", "Kunt u mij de prijs laten weten?", "Wilt u de reservering bevestigen?", "Ik moet mijn reservering annuleren. Excuses en bedankt."],
        "el": ["Γεια σας!", "Θα ήθελα να κλείσω τραπέζι.", "Θα ήθελα να κλείσω δωμάτιο.", "Ημερομηνία", "Ώρα", "Άφιξη", "Αναχώρηση", "Άτομα", "Όνομα", "Παρακαλώ στείλτε μου την τιμή.", "Παρακαλώ επιβεβαιώστε την κράτηση.", "Πρέπει να ακυρώσω την κράτησή μου. Συγγνώμη και ευχαριστώ."],
        "ar": ["مرحبا!", "أود حجز طاولة.", "أود حجز غرفة.", "التاريخ", "الوقت", "تاريخ الوصول", "تاريخ المغادرة", "عدد الضيوف", "الاسم", "يرجى إرسال السعر.", "يرجى تأكيد الحجز.", "أحتاج إلى إلغاء الحجز. آسف وشكرا لكم."],
        "ja": ["こんにちは。", "席を予約したいです。", "部屋を予約したいです。", "日付", "時間", "チェックイン", "チェックアウト", "人数", "名前", "料金を教えてください。", "予約の確認をお願いします。", "予約をキャンセルさせてください。申し訳ありません。"],
        "zh": ["您好！", "我想预订餐位。", "我想预订房间。", "日期", "时间", "入住", "退房", "人数", "姓名", "请告诉我价格。", "请确认预订。", "我需要取消预订。抱歉，谢谢。"],
        "ko": ["안녕하세요!", "테이블을 예약하고 싶습니다.", "객실을 예약하고 싶습니다.", "날짜", "시간", "체크인", "체크아웃", "인원", "이름", "가격을 알려 주세요.", "예약을 확인해 주세요.", "예약을 취소해야 합니다. 죄송하고 감사합니다."],
        "th": ["สวัสดี", "ต้องการจองโต๊ะ", "ต้องการจองห้องพัก", "วันที่", "เวลา", "เช็คอิน", "เช็คเอาท์", "จำนวนคน", "ชื่อ", "กรุณาแจ้งราคา", "กรุณายืนยันการจอง", "ต้องการยกเลิกการจอง ขออภัยและขอบคุณ"],
        "vi": ["Xin chào!", "Tôi muốn đặt bàn.", "Tôi muốn đặt phòng.", "Ngày", "Giờ", "Nhận phòng", "Trả phòng", "Số khách", "Tên", "Vui lòng cho tôi biết giá.", "Vui lòng xác nhận đặt chỗ.", "Tôi cần hủy đặt chỗ. Xin lỗi và cảm ơn."],
        "id": ["Halo!", "Saya ingin memesan meja.", "Saya ingin memesan kamar.", "Tanggal", "Jam", "Check-in", "Check-out", "Jumlah tamu", "Nama", "Mohon informasikan harganya.", "Mohon konfirmasi pemesanan.", "Saya perlu membatalkan pemesanan. Maaf dan terima kasih."],
    ]
    private static let LAND = ["RU": "ru", "BY": "ru", "KZ": "ru", "KG": "ru", "UZ": "ru", "TJ": "ru", "UA": "uk", "TR": "tr", "DE": "de", "AT": "de", "CH": "de", "LI": "de", "FR": "fr", "MC": "fr", "SN": "fr", "BE": "fr", "LU": "fr", "ES": "es", "MX": "es", "AR": "es", "CO": "es", "CL": "es", "PE": "es", "CU": "es", "DO": "es", "CR": "es", "PA": "es", "UY": "es", "EC": "es", "BO": "es", "PY": "es", "VE": "es", "GT": "es", "IT": "it", "SM": "it", "PT": "pt", "BR": "pt", "PL": "pl", "CZ": "cs", "NL": "nl", "GR": "el", "CY": "el", "EG": "ar", "MA": "ar", "TN": "ar", "JO": "ar", "SA": "ar", "KW": "ar", "OM": "ar", "BH": "ar", "LB": "ar", "JP": "ja", "CN": "zh", "TW": "zh", "KR": "ko", "TH": "th", "VN": "vi", "ID": "id"]
    static func lang(_ cc: String) -> String { LAND[cc] ?? "en" }
    private static func text(_ b: Booking, _ code: String, cancel: Bool) -> String {
        let w = WORDS[code] ?? WORDS["en"]!, f = Date.FormatStyle.dateTime.day().month(.wide).year().locale(Locale(identifier: code))
        var out = [w[0], cancel ? w[11] : b.stay ? w[2] : w[1], ""]
        if let to = b.to { out += ["\(w[5]): \(b.from.formatted(f))", "\(w[6]): \(to.formatted(f))"] } else { out += ["\(w[3]): \(b.from.formatted(f))", "\(w[4]): \(Day.clock(b.from))"] }
        out += ["\(w[7]): \(b.people)", "\(w[8]): \(b.name)"]
        if !cancel { out += [""] + (b.stay ? [w[9]] : []) + [w[10]] }
        return out.joined(separator: "\n")
    }
    /// Полный текст: местный язык, английский и пожелания человека.
    static func full(_ b: Booking, cancel: Bool = false) -> String {
        let own = lang(b.place.cc)
        var parts = [text(b, own, cancel: cancel)]
        if own != "en" { parts.append(text(b, "en", cancel: cancel)) }
        if !cancel, !b.note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { parts.insert(b.note, at: 1) }
        return parts.joined(separator: "\n\n")
    }
    static func subject(_ b: Booking) -> String { "\(b.stay ? "Room" : "Table") booking, \(Day.iso(b.from)), \(b.name)" }
}

/// Письмо пишется прямо в приложении, если на телефоне настроена почта.
struct MailSheet: UIViewControllerRepresentable {
    let to: String, subject: String, text: String
    let done: (Bool) -> Void
    func makeUIViewController(context: Context) -> MFMailComposeViewController {
        let c = MFMailComposeViewController()
        c.setToRecipients([to]); c.setSubject(subject); c.setMessageBody(text, isHTML: false)
        c.mailComposeDelegate = context.coordinator
        return c
    }
    func updateUIViewController(_ c: MFMailComposeViewController, context: Context) {}
    func makeCoordinator() -> Box { Box(done) }
    final class Box: NSObject, MFMailComposeViewControllerDelegate {
        let done: (Bool) -> Void
        init(_ done: @escaping (Bool) -> Void) { self.done = done }
        func mailComposeController(_ c: MFMailComposeViewController, didFinishWith result: MFMailComposeResult, error: Error?) { done(result == .sent) }
    }
}

/// Как связаться с местом: почта, WhatsApp, звонок, сайт. Показываем только то, что у него есть.
struct Contact: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var phase
    let booking: Booking
    var cancel = false
    let sent: () -> Void
    @State private var mail = false
    @State private var left = false
    @State private var ask = false
    private var text: String { Letter.full(booking, cancel: cancel) }
    private var phone: String? { booking.poi.phone.map { $0.filter { $0.isNumber || $0 == "+" } }.flatMap { $0.count > 6 ? $0 : nil } }
    private var chat: URL? { phone.flatMap { $0.hasPrefix("+") ? webURL("https://wa.me/\($0.dropFirst())", ["text": text]) : nil } }
    private var hasChat: Bool { URL(string: "whatsapp://send").map { UIApplication.shared.canOpenURL($0) } ?? false }
    static func able(_ p: Poi) -> Bool { p.email != nil || p.phone != nil || p.website != nil }
    var body: some View {
        Group2 {
            if let e = booking.poi.email { RowButton(icon: "envelope", label: tr("Отправить письмо", "Send an email"), sub: e) { if MFMailComposeViewController.canSendMail() { mail = true } else if let u = URL(string: API.query("mailto:\(e)", ["subject": Letter.subject(booking), "body": text])) { go(u) } }; if phone != nil || booking.poi.website != nil { Rule() } }
            if let chat, hasChat { RowButton(icon: "message", label: tr("Написать в WhatsApp", "Message on WhatsApp"), sub: phone) { go(chat) }; Rule() }
            if let phone, let u = URL(string: "tel:\(phone)") { RowButton(icon: "phone", label: tr("Позвонить", "Call"), sub: phone) { go(u) }; if booking.poi.website != nil { Rule() } }
            if let w = booking.poi.website, let u = URL(string: w) { RowButton(icon: "globe", label: tr("Забронировать на сайте", "Book on the website"), sub: u.host()) { UIPasteboard.general.string = text; app.say(tr("Текст запроса скопирован", "Request text copied")); ask = true; InApp.open(u) } }
        }
        .sheet(isPresented: $mail) { MailSheet(to: booking.poi.email ?? "", subject: Letter.subject(booking), text: text) { ok in mail = false; if ok { sent() } }.ignoresSafeArea() }
        .onChange(of: phase) { if phase == .active, left { left = false; ask = true } }
        .alert(cancel ? tr("Вы предупредили об отмене?", "Did you tell them about the cancellation?") : tr("Запрос отправлен?", "Was the request sent?"), isPresented: $ask) { Button(tr("Да", "Yes")) { sent() }; Button(tr("Нет", "No"), role: .cancel) {} }
    }
    private func go(_ u: URL) { left = true; UIApplication.shared.open(u) { ok in if !ok { Task { @MainActor in left = false; UIPasteboard.general.string = text; app.say(tr("Не открылось, текст запроса скопирован", "Could not open it, the request text is copied")) } } } }
}

/// Форма брони: стол в ресторане или номер в отеле.
struct BookSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let poi: Poi, place: Place
    var stay: StayQuery? = nil
    var links: [Partner] = []
    @AppStorage("name") private var name = ""
    @State private var from = Date.now
    @State private var to = Date.now
    @State private var people = 2
    @State private var note = ""
    @State private var show = false
    @FocusState private var focus: Bool
    private var booking: Booking { Booking(poi: poi, place: place, from: from, to: stay == nil ? nil : to, people: people, name: name.trimmingCharacters(in: .whitespaces), note: note) }
    private var ready: Bool { !name.trimmingCharacters(in: .whitespaces).isEmpty }
    var body: some View {
        SheetPage(title: poi.name, tall: true) {
            if stay != nil, !links.isEmpty { Partners(title: tr("Сразу с оплатой", "Book and pay now"), links: links) }
            if Contact.able(poi) {
                VStack(alignment: .leading, spacing: 10) {
                    Heading(stay == nil ? tr("Забронировать стол", "Book a table") : tr("Напрямую у отеля", "Directly with the hotel"))
                    Group2 {
                        if stay == nil { DatePicker(tr("Когда", "When"), selection: $from, in: Date.now...).padding(.horizontal, 16).frame(minHeight: 52); Rule() }
                        else {
                            DatePicker(tr("Заезд", "Check-in"), selection: $from, in: Calendar.current.startOfDay(for: .now)..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                            DatePicker(tr("Выезд", "Check-out"), selection: $to, in: Day.date(Day.add(Day.iso(from), 1))..., displayedComponents: .date).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                        }
                        Stepper(value: $people, in: 1...20) { Text(plural(people, "человек", "человека", "человек", "person", "people")).monospacedDigit() }.padding(.horizontal, 16).frame(minHeight: 52); Rule()
                        TextField(tr("Ваше имя", "Your name"), text: $name).textContentType(.name).focused($focus).padding(.horizontal, 16).frame(minHeight: 52); Rule()
                        TextField(tr("Пожелания", "Notes"), text: $note, axis: .vertical).lineLimit(1...4).focused($focus).padding(16)
                    }
                }
                VStack(alignment: .leading, spacing: 10) {
                    Heading(tr("Как отправить", "How to send"))
                    Contact(booking: booking) { app.bookings.insert(booking, at: 0); Haptic.good(); app.say(tr("Запрос сохранён в профиле", "The request is saved in your profile")); dismiss() }.disabled(!ready).opacity(ready ? 1 : 0.5)
                    Note(ready ? tr("Заведение ответит вам само. Бронь действует после его подтверждения.", "They will reply to you directly. The booking is valid once they confirm it.") : tr("Сначала впишите имя", "Enter your name first"))
                    DisclosureGroup(tr("Текст запроса", "Request text"), isExpanded: $show) { Text(Letter.full(booking)).font(.subheadline).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8) }.padding(16).background(Color.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
            }
            if stay == nil, let u = webURL("https://www.google.com/maps/search/", ["api": "1", "query": [poi.nameLocal ?? poi.name, poi.address ?? "", place.name.en].filter { !$0.isEmpty }.joined(separator: ", ")]) { Group2 { RowButton(icon: "map", label: tr("Открыть в Google Картах", "Open in Google Maps")) { InApp.open(u) } } }
        }
        .onAppear {
            people = stay?.people ?? app.people
            if let stay { from = Day.date(stay.checkin); to = Day.date(stay.checkout) } else {
                let day = app.trips.first { $0.place.id == place.id && ($0.start_date ?? "") > Day.today }?.start_date.map(Day.date) ?? Calendar.current.date(byAdding: .day, value: 1, to: .now)!
                from = Calendar.current.date(bySettingHour: 19, minute: 0, second: 0, of: day) ?? day
            }
        }
        .onChange(of: from) { if stay != nil, to <= from { to = Day.date(Day.add(Day.iso(from), 1)) } }
    }
}

/// Отправленный запрос: чем закончилось, отмена и поездка.
struct BookingSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var cancel = false
    @State private var add = false
    private var b: Booking? { app.bookings.first { $0.id == id } }
    var body: some View {
        SheetPage(title: tr("Запрос брони", "Booking request"), tall: true) {
            if let b {
                VStack(alignment: .leading, spacing: 4) { Text(b.poi.name).font(.title2.bold()); Text(b.when).foregroundStyle(.secondary); Text("\(plural(b.people, "человек", "человека", "человек", "person", "people")), \(b.name)").foregroundStyle(.secondary) }
                VStack(alignment: .leading, spacing: 10) {
                    Heading(b.state)
                    if b.status == .sent || b.status == .declined || b.status == .confirmed {
                        Group2 {
                            if b.status != .confirmed { RowButton(icon: "checkmark.circle", label: tr("Мне подтвердили", "They confirmed"), chevron: false) { set(.confirmed) }; Rule() }
                            if b.status != .declined { RowButton(icon: "xmark.circle", label: tr("Мест нет", "They are full"), chevron: false) { set(.declined) }; Rule() }
                            RowButton(icon: "suitcase", label: tr("Добавить в поездку", "Add to a trip")) { add = true }
                        }
                    }
                }
                if b.status == .sent || b.status == .confirmed {
                    VStack(alignment: .leading, spacing: 10) {
                        Heading(cancel ? tr("Предупредить об отмене", "Tell them you cancel") : tr("Связаться", "Contact"))
                        Contact(booking: b, cancel: cancel) { if cancel { set(.cancelled) } }.id(cancel)
                        if !cancel { Button(tr("Отменить бронь", "Cancel the booking"), role: .destructive) { withAnimation { cancel = true } }.padding(.top, 4) }
                    }
                }
                Button(tr("Удалить из списка", "Remove from the list"), role: .destructive) { dismiss(); app.bookings.removeAll { $0.id == id } }
            }
        }
        .sheet(isPresented: $add) { if let b { AddSheet(place: b.place, start: Day.iso(b.from), end: b.to.map(Day.iso), items: [b.item]) } }
    }
    private func set(_ s: Booking.Status) { Haptic.good(); if let i = app.bookings.firstIndex(where: { $0.id == id }) { withAnimation { app.bookings[i].status = s } } }
}
