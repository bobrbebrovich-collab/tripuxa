import SwiftUI
import Translation
import Speech
import AVFoundation
import Vision
import PhotosUI
import NaturalLanguage

// MARK: - Перевод на самом телефоне

/// Языки переводчика. Те, которых нет у Apple, открываются в Google Переводчике.
let LANGS = ["ru", "en", "tr", "ar", "zh", "ja", "ko", "th", "vi", "id", "hi", "fr", "de", "es", "it", "pt", "nl", "pl", "uk", "be", "cs", "sk", "el", "hy", "ka", "az", "kk", "ky", "uz", "tg", "tk", "mn", "bg", "ro", "hu", "sr", "hr", "bs", "sl", "mk", "sq", "sv", "no", "da", "fi", "is", "et", "lv", "lt", "ga", "mt", "he", "fa", "ur", "bn", "ta", "te", "ne", "si", "km", "lo", "my", "ms", "tl", "sw", "am", "af", "zu", "ca", "eu", "gl", "la", "eo"]
private let NATIVE: Set<String> = ["ru", "en", "tr", "ar", "zh", "ja", "ko", "th", "vi", "id", "hi", "fr", "de", "es", "it", "pt", "nl", "pl", "uk"]
private let VOICES = ["ru": "ru-RU", "en": "en-GB", "tr": "tr-TR", "ar": "ar-SA", "zh": "zh-CN", "ja": "ja-JP", "ko": "ko-KR", "th": "th-TH", "vi": "vi-VN", "id": "id-ID", "hi": "hi-IN", "fr": "fr-FR", "de": "de-DE", "es": "es-ES", "it": "it-IT", "pt": "pt-PT", "nl": "nl-NL", "pl": "pl-PL", "uk": "uk-UA", "cs": "cs-CZ", "sk": "sk-SK", "el": "el-GR", "hy": "hy-AM", "ka": "ka-GE", "az": "az-AZ", "kk": "kk-KZ", "uz": "uz-UZ", "bg": "bg-BG", "ro": "ro-RO", "hu": "hu-HU", "sr": "sr-RS", "hr": "hr-HR", "sl": "sl-SI", "sv": "sv-SE", "no": "nb-NO", "da": "da-DK", "fi": "fi-FI", "et": "et-EE", "lv": "lv-LV", "lt": "lt-LT", "he": "he-IL", "fa": "fa-IR", "ur": "ur-PK", "bn": "bn-IN", "ta": "ta-IN", "te": "te-IN", "ms": "ms-MY", "sw": "sw-KE", "ca": "ca-ES", "eu": "eu-ES", "gl": "gl-ES"]
func langName(_ code: String) -> String { let n = locale.localizedString(forLanguageCode: code) ?? code; return n.prefix(1).uppercased() + n.dropFirst() }
func langOf(_ cc: String?) -> String? { cc.flatMap { LANGUAGE[$0].map { String($0.prefix(2)) } ?? SPEAKS[$0] } }
/// Язык страны, для которой нет готового разговорника.
private let SPEAKS = ["RU": "ru", "BY": "ru", "UA": "uk", "KZ": "kk", "KG": "ky", "TJ": "tg", "TM": "tk", "AZ": "az", "MN": "mn", "PL": "pl", "NL": "nl", "BE": "nl", "LU": "fr", "MC": "fr", "SK": "sk", "HU": "hu", "RO": "ro", "MD": "ro", "BG": "bg", "RS": "sr", "ME": "sr", "HR": "hr", "BA": "bs", "SI": "sl", "MK": "mk", "AL": "sq", "XK": "sq", "SE": "sv", "NO": "no", "DK": "da", "FI": "fi", "IS": "is", "EE": "et", "LV": "lv", "LT": "lt", "CY": "el", "MT": "mt", "IL": "he", "IR": "fa", "PK": "ur", "BD": "bn", "IN": "hi", "NP": "ne", "LK": "si", "KH": "km", "LA": "lo", "MM": "my", "MY": "ms", "BN": "ms", "PH": "tl", "VN": "vi", "CN": "zh", "TW": "zh", "HK": "zh", "MO": "zh", "KR": "ko", "SA": "ar", "QA": "ar", "KW": "ar", "OM": "ar", "BH": "ar", "JO": "ar", "LB": "ar", "EG": "ar", "TN": "ar", "DZ": "ar", "MX": "es", "AR": "es", "CO": "es", "CL": "es", "PE": "es", "CU": "es", "DO": "es", "CR": "es", "PA": "es", "UY": "es", "EC": "es", "BO": "es", "BR": "pt", "KE": "sw", "TZ": "sw", "ET": "am", "SN": "fr", "CI": "fr"]
func googleTranslate(_ text: String, _ from: String?, _ to: String) -> URL? { webURL("https://translate.google.com/", ["sl": from ?? "auto", "tl": to, "text": text, "op": "translate"]) }

/// Перевод через интернет: открытый сервис MyMemory, ключ не нужен. Помогает, когда язык не скачан или Apple его не знает.
enum WebTranslator {
    private struct Reply: Decodable { struct Text: Decodable { let translatedText: String? }; let responseData: Text?; let responseStatus: Status? }
    private struct Status: Decodable { let code: Int; init(from d: Decoder) throws { let c = try d.singleValueContainer(); code = (try? c.decode(Int.self)) ?? Int((try? c.decode(String.self)) ?? "") ?? 0 } }
    /// Сервис берёт до 500 байт за раз: длинный текст режем по предложениям, а если надо, то и по словам.
    static func parts(_ text: String, _ limit: Int = 480) -> [String] {
        var out: [String] = [], now = ""
        func add(_ s: String) { if now.utf8.count + s.utf8.count > limit, !now.isEmpty { out.append(now); now = "" }; now += s }
        text.enumerateSubstrings(in: text.startIndex..., options: [.bySentences, .substringNotRequired]) { _, _, r, _ in
            let s = String(text[r])
            if s.utf8.count <= limit { add(s) } else { for w in s.split(separator: " ", omittingEmptySubsequences: false) { if w.utf8.count < limit { add(String(w) + " ") } else { for c in w { add(String(c)) } } } }
        }
        if !now.isEmpty { out.append(now) }
        return out.isEmpty ? [text] : out
    }
    private static func one(_ text: String, _ from: String, _ to: String) async throws -> String {
        let code = { (l: String) in l == "zh" ? "zh-CN" : l }, bare = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard bare.contains(where: \.isLetter) else { return text }
        guard let u = webURL("https://api.mymemory.translated.net/get", ["q": bare, "langpair": "\(code(from))|\(code(to))"]) else { throw APIError(code: "validation") }
        let (data, _) = try await URLSession.shared.data(for: URLRequest(url: u, timeoutInterval: 12)), r = try JSONDecoder().decode(Reply.self, from: data)
        let n = r.responseStatus?.code ?? 0
        guard n == 200, let t = r.responseData?.translatedText, !t.isEmpty else { throw APIError(code: n == 429 ? "too_much" : "no_language") }
        return t + (text.last == "\n" ? "\n" : "")
    }
    static func run(_ texts: [String], from: String, to: String) async throws -> [String] {
        var out: [String] = []
        for t in texts { var s: [String] = []; for p in parts(t) { try Task.checkCancellation(); s.append(try await one(p, from, to)) }; out.append(s.joined(separator: " ").replacingOccurrences(of: "\n ", with: "\n")) }
        return out
    }
}

/// Очередь переводов. Сами переводы делает система, см. InterpreterHost.
@MainActor @Observable final class Interpreter {
    /// Последний перевод пришёл через интернет.
    var web = false
    @ObservationIgnored var busy = false
    struct Job { let texts: [String]; let from: String?; let to: String; let done: CheckedContinuation<[String], Error> }
    var tick = 0
    @ObservationIgnored var jobs: [Job] = []
    static var native: Bool { if #available(iOS 18, *) { true } else { false } }
    static func can(_ a: String?, _ b: String) -> Bool { native && NATIVE.contains(b) && (a.map(NATIVE.contains) ?? true) }
    func callAsFunction(_ texts: [String], from: String?, to: String) async throws -> [String] {
        if texts.isEmpty || from == to { return texts }
        #if DEBUG_TOUR
        // Экран «words» проверяет настоящий перевод через интернет, без заготовок
        if ProcessInfo.processInfo.environment["TOUR"] == "words", let from {
            do { let r = try await WebTranslator.run(texts, from: from, to: to); web = true; NSLog("Tripuxa: перевод %@", r.joined(separator: " ")); return r } catch { NSLog("Tripuxa: перевод не вышел %@", "\(error)"); throw error }
        }
        // В симуляторе системного перевода нет, для снимка экрана хватает готовых пар
        let known = ["Akşam Menüsü": "Вечернее меню", "Mercimek çorbası": "Чечевичный суп", "Adana kebap": "Адана-кебаб", "Izgara levrek": "Сибас на гриле", "Çoban salatası": "Пастуший салат", "Künefe": "Кюнефе", "Türk kahvesi": "Кофе по-турецки", "Tüm fiyatlara KDV dahildir, servis ücreti ayrıca hesaba eklenir.": "НДС включён в цены, плата за обслуживание добавляется отдельно."]
        return texts.map { known[$0] ?? $0 }
        #else
        // Язык скачан: переводит сам телефон. Не скачан или Apple его не знает: сразу через интернет, без вопросов
        let source = from ?? Self.guess(texts)
        if source == to { return texts }
        let known = Self.can(source, to)
        var ready = false
        if known, let source { ready = await Self.ready(source, to) }
        if ready { do { let r = try await apple(texts, source, to); web = false; return r } catch { try Task.checkCancellation() } }
        var last: Error = APIError(code: "no_language")
        if let source { do { let r = try await WebTranslator.run(texts, from: source, to: to); web = true; return r } catch { try Task.checkCancellation(); last = error } }
        // Интернета нет или дневной запас кончился: система предложит скачать язык
        if known, !ready { let r = try await apple(texts, source, to); web = false; return r }
        throw last
        #endif
    }
    static func guess(_ texts: [String]) -> String? { let r = NLLanguageRecognizer(); r.processString(texts.joined(separator: "\n")); return (r.dominantLanguage?.rawValue).map { String($0.prefix(2)) }.flatMap { LANGS.contains($0) ? $0 : nil } }
    private func apple(_ texts: [String], _ from: String?, _ to: String) async throws -> [String] {
        try await withCheckedThrowingContinuation { jobs.append(Job(texts: texts, from: from, to: to, done: $0)); tick += 1 }
    }
    func fail() { let all = jobs; jobs = []; busy = false; all.forEach { $0.done.resume(throwing: CancellationError()) } }
    /// Готов ли язык к работе без интернета.
    static func ready(_ a: String, _ b: String) async -> Bool { if a == b { return true }; if #available(iOS 18, *) { return await LanguageAvailability().status(from: Locale.Language(identifier: a), to: Locale.Language(identifier: b)) == .installed }; return false }
}
@available(iOS 18, *) private struct InterpreterHost: ViewModifier {
    let it: Interpreter
    @State private var config: TranslationSession.Configuration?
    func body(content: Content) -> some View {
        content.onChange(of: it.tick) { if !it.busy { next() } }.onAppear { if !it.busy { next() } }.onDisappear { it.fail() }
            .translationTask(config) { session in
                // Пока идёт перевод, новую очередь не запускаем: иначе система оборвёт оба
                it.busy = true
                let from = config?.source, to = config?.target
                while let j = it.jobs.first, j.from.map(Locale.Language.init(identifier:)) == from, Locale.Language(identifier: j.to) == to {
                    it.jobs.removeFirst()
                    do {
                        let list = j.texts.enumerated().map { TranslationSession.Request(sourceText: $0.element, clientIdentifier: "\($0.offset)") }
                        var out = j.texts
                        for r in try await session.translations(from: list) { if let n = r.clientIdentifier.flatMap(Int.init), out.indices.contains(n) { out[n] = r.targetText } }
                        j.done.resume(returning: out)
                    } catch { j.done.resume(throwing: error) }
                }
                it.busy = false
                next()
            }
    }
    private func next() {
        guard let j = it.jobs.first else { return }
        let from = j.from.map(Locale.Language.init(identifier:)), to = Locale.Language(identifier: j.to)
        if config?.source == from, config?.target == to { config?.invalidate() } else { config = TranslationSession.Configuration(source: from, target: to) }
    }
}
@available(iOS 18, *) private struct PackHost: ViewModifier {
    @Binding var pair: [String]?
    let done: (Bool) -> Void
    @State private var config: TranslationSession.Configuration?
    func body(content: Content) -> some View {
        content.onChange(of: pair) { guard let p = pair else { return }; let c = TranslationSession.Configuration(source: Locale.Language(identifier: p[0]), target: Locale.Language(identifier: p[1])); if config?.source == c.source, config?.target == c.target { config?.invalidate() } else { config = c } }
            .translationTask(config) { session in guard pair != nil else { return }; do { try await session.prepareTranslation(); done(true) } catch { done(false) }; pair = nil }
    }
}
extension View {
    @ViewBuilder func interpreter(_ it: Interpreter) -> some View { if #available(iOS 18, *) { modifier(InterpreterHost(it: it)) } else { self } }
    /// Скачивание языка: система сама спросит согласие.
    @ViewBuilder func languagePack(_ pair: Binding<[String]?>, done: @escaping (Bool) -> Void) -> some View { if #available(iOS 18, *) { modifier(PackHost(pair: pair, done: done)) } else { self } }
}

// MARK: - Слух и голос

@MainActor enum Voice {
    static let speaker = AVSpeechSynthesizer()
    static func has(_ lang: String) -> Bool { AVSpeechSynthesisVoice(language: lang) != nil }
    static func say(_ text: String, _ lang: String) { let u = AVSpeechUtterance(string: text); u.voice = AVSpeechSynthesisVoice(language: lang); u.rate = 0.44; speaker.stopSpeaking(at: .immediate); try? AVAudioSession.sharedInstance().setCategory(.playback, options: .duckOthers); try? AVAudioSession.sharedInstance().setActive(true); speaker.speak(u) }
}
/// Слушает микрофон и отдаёт текст. Где телефон умеет, распознаёт без интернета.
@MainActor @Observable final class Ear {
    var text = ""
    var lang: String?
    @ObservationIgnored private let engine = AVAudioEngine()
    @ObservationIgnored private var request: SFSpeechAudioBufferRecognitionRequest?
    @ObservationIgnored private var task: SFSpeechRecognitionTask?
    @ObservationIgnored private var silence: Task<Void, Never>?
    @ObservationIgnored private var heard: ((String) -> Void)?
    static func offline(_ lang: String) -> Bool { SFSpeechRecognizer(locale: Locale(identifier: VOICES[lang] ?? lang))?.supportsOnDeviceRecognition ?? false }

    func start(_ code: String, heard: @escaping (String) -> Void) async throws {
        stop(send: false)
        guard await Self.allowed() else { throw APIError(code: "microphone") }
        guard let r = SFSpeechRecognizer(locale: Locale(identifier: VOICES[code] ?? code)), r.isAvailable else { throw APIError(code: "no_speech") }
        Voice.speaker.stopSpeaking(at: .immediate)
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker])
        try session.setActive(true, options: .notifyOthersOnDeactivation)
        let q = SFSpeechAudioBufferRecognitionRequest()
        q.shouldReportPartialResults = true
        q.addsPunctuation = true
        if r.supportsOnDeviceRecognition { q.requiresOnDeviceRecognition = true }
        guard engine.inputNode.outputFormat(forBus: 0).sampleRate > 0 else { throw APIError(code: "microphone") }
        Self.tap(engine.inputNode, q)
        engine.prepare()
        do { try engine.start() } catch { engine.inputNode.removeTap(onBus: 0); throw error }
        request = q
        text = ""
        lang = code
        self.heard = heard
        task = Self.listen(r, q) { [weak self] words, end in Task { @MainActor in self?.got(words, end, q) } }
        wait(6)
    }
    private func got(_ words: String?, _ end: Bool, _ q: SFSpeechAudioBufferRecognitionRequest) {
        guard q === request else { return }
        if let words, words != text { text = words; wait(1.7) }
        if end { stop(send: true) }
    }
    /// Человек замолчал: заканчиваем сами.
    private func wait(_ s: Double) { silence?.cancel(); silence = Task { try? await Task.sleep(for: .seconds(s)); if !Task.isCancelled { stop(send: true) } } }
    func stop(send: Bool) {
        guard request != nil else { return }
        silence?.cancel()
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
        lang = nil
        let said = text.trimmingCharacters(in: .whitespacesAndNewlines), h = heard
        heard = nil
        if send, !said.isEmpty { h?(said) }
    }
    // Эти вызовы приходят не с главного потока, поэтому живут отдельно от него
    nonisolated private static func tap(_ node: AVAudioInputNode, _ q: SFSpeechAudioBufferRecognitionRequest) { node.installTap(onBus: 0, bufferSize: 1024, format: node.outputFormat(forBus: 0)) { b, _ in q.append(b) } }
    nonisolated private static func listen(_ r: SFSpeechRecognizer, _ q: SFSpeechAudioBufferRecognitionRequest, _ got: @escaping @Sendable (String?, Bool) -> Void) -> SFSpeechRecognitionTask { r.recognitionTask(with: q) { result, error in got(result?.bestTranscription.formattedString, error != nil || result?.isFinal == true) } }
    nonisolated private static func allowed() async -> Bool {
        let speech = await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) } }
        return speech ? await AVAudioApplication.requestRecordPermission() : false
    }
}

// MARK: - Экран переводчика

struct TranslateView: View {
    @Environment(AppModel.self) private var app
    @State var place: Place?
    @State private var mine = "ru"
    @State private var other = "en"
    @State private var it = Interpreter()
    @State private var talk = false
    @State private var photo = false
    @State private var ready = false
    init(place: Place?) { _place = State(initialValue: place) }
    var body: some View {
        VStack(spacing: 0) {
            LangBar(mine: $mine, other: $other).padding(.horizontal, 20).padding(.vertical, 10)
            TextTranslate(it: it, mine: mine, other: other, place: place, talk: { talk = true }, photo: { photo = true })
        }
        .background(Color.page).interpreter(it).screen(tr("Переводчик", "Translator"))
        .fullScreenCover(isPresented: $talk) { Cover(title: tr("Разговор", "Conversation"), mine: $mine, other: $other) { TalkView(it: $0, mine: mine, other: other) } }
        .fullScreenCover(isPresented: $photo) { Cover(title: tr("Фото", "Photo"), mine: $mine, other: $other) { PhotoTranslate(it: $0, mine: mine, other: other, local: currencyOf(place?.cc)) } }
        .onAppear {
            guard !ready else { return }
            ready = true
            let own = String(Locale.preferredLanguages.first?.prefix(2) ?? "en"), last = UserDefaults.standard.string(forKey: "translateTo")
            mine = app.lang == "en" && LANGS.contains(own) ? own : app.lang
            if place == nil { place = app.currentTrip?.place ?? app.nextTrip?.place }
            other = [langOf(place?.cc), last, mine == "en" ? "ru" : "en"].compactMap { $0 }.first { $0 != mine } ?? "en"
        }
        .onChange(of: other) { if ready { UserDefaults.standard.set(other, forKey: "translateTo") } }
        .tour("photo") { photo = true }.tour("talk") { talk = true }
    }
}
/// Разговор и фото открываются на весь экран со своей очередью переводов.
private struct Cover<Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    @Binding var mine: String
    @Binding var other: String
    @ViewBuilder let content: (Interpreter) -> Content
    @State private var it = Interpreter()
    var body: some View {
        NavigationStack {
            VStack(spacing: 0) { LangBar(mine: $mine, other: $other).padding(.horizontal, 20).padding(.vertical, 10); content(it).frame(maxHeight: .infinity) }
                .background(Color.page).interpreter(it).screen(title)
                .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { dismiss() } label: { Image(systemName: "xmark") }.accessibilityLabel(tr("Закрыть", "Close")) } }
        }.overlay(alignment: .bottom) { ToastView() }
    }
}
private struct LangBar: View {
    @Binding var mine: String
    @Binding var other: String
    var body: some View {
        HStack(spacing: 4) {
            lang($mine)
            Button { Haptic.tap(); withAnimation(.snappy) { swap(&mine, &other) } } label: { Image(systemName: "arrow.left.arrow.right").fontWeight(.semibold).foregroundStyle(Color.accent).frame(width: 44, height: 44) }.accessibilityLabel(tr("Поменять языки", "Swap languages"))
            lang($other)
        }.background(Color.surface, in: Capsule())
    }
    private func lang(_ code: Binding<String>) -> some View {
        Menu { Picker("", selection: code) { ForEach(LANGS, id: \.self) { Text(langName($0)).tag($0) } } } label: { Text(langName(code.wrappedValue)).fontWeight(.semibold).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(Color.primary).frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle()) }
    }
}
private func explain(_ e: Error) -> String {
    switch (e as? APIError)?.code {
    case "microphone": tr("Разрешите микрофон и распознавание речи: Настройки, Tripuxa.", "Allow the microphone and speech recognition in Settings, Tripuxa.")
    case "no_speech": tr("Речь на этом языке телефон не распознаёт. Напишите текстом.", "The phone cannot recognise speech in this language. Type instead.")
    case "too_much": tr("На сегодня бесплатные переводы через интернет закончились. Скачайте язык, и телефон будет переводить сам.", "Free online translations are used up for today. Download the language and the phone will translate by itself.")
    case "no_language": tr("Этот язык переведёт Google Переводчик.", "Google Translate can handle this language.")
    default: tr("Перевести не получилось. Возможно, язык ещё не скачан, а интернета нет.", "Could not translate. The language may not be downloaded and there is no connection.")
    }
}

/// Живой разговор: нажали, сказали, телефон перевёл и произнёс.
private struct TalkView: View {
    @Environment(AppModel.self) private var app
    let it: Interpreter, mine: String, other: String
    private struct Said: Identifiable { let id = UUID(); let me: Bool; let text: String; var out: String?; let to: String }
    @State private var said: [Said] = []
    @State private var ear = Ear()
    @State private var big: Said?
    var body: some View {
        ScrollViewReader { scroll in
            ScrollView {
                LazyVStack(spacing: 12) {
                    if said.isEmpty && ear.lang == nil { Blank(icon: "bubble.left.and.bubble.right", title: tr("Говорите по очереди", "Take turns speaking")).padding(.top, 40) }
                    ForEach(said) { s in bubble(s).id(s.id) }
                    if ear.lang != nil { Text(ear.text.isEmpty ? tr("Слушаю…", "Listening…") : ear.text).font(.title3).foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.vertical, 8).id("now") }
                }.padding(.horizontal, 20).padding(.vertical, 12)
            }.onChange(of: said.count) { withAnimation { scroll.scrollTo(said.last?.id, anchor: .bottom) } }
        }
        .safeAreaInset(edge: .bottom) { HStack(spacing: 12) { mic(mine, true); mic(other, false) }.padding(.horizontal, 20).padding(.vertical, 12) }
        .onDisappear { ear.stop(send: false) }
        .task { if Tripuxa.shows("talk") { said = [Said(me: true, text: "Сколько стоит этот ковёр?", out: "Bu halı ne kadar?", to: "tr"), Said(me: false, text: "Sizin için bin beş yüz lira", out: "Для вас полторы тысячи лир", to: "ru")] } }
        .sheet(item: $big) { s in SheetPage(title: "") { Text(s.out ?? s.text).font(.system(size: 44, weight: .bold)).minimumScaleFactor(0.4).frame(maxWidth: .infinity, minHeight: 260).multilineTextAlignment(.center) } }
    }
    private func bubble(_ s: Said) -> some View {
        Button { if s.out != nil { big = s } } label: {
            VStack(alignment: .leading, spacing: 5) { Text(s.text).font(.subheadline).opacity(0.75); if let out = s.out { Text(out).font(.title3.weight(.semibold)) } else { ProgressView() } }
                .multilineTextAlignment(.leading).foregroundStyle(s.me ? Color.onAccent : Color.primary).padding(.horizontal, 16).padding(.vertical, 12).background(s.me ? Color.accent : Color.surface, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        }.buttonStyle(Press()).frame(maxWidth: .infinity, alignment: s.me ? .trailing : .leading).padding(s.me ? .leading : .trailing, 40)
            .contextMenu { if let out = s.out { Button(tr("Повторить вслух", "Say again"), systemImage: "speaker.wave.2") { Voice.say(out, VOICES[s.to] ?? s.to) }; Button(tr("Скопировать", "Copy"), systemImage: "doc.on.doc") { UIPasteboard.general.string = out } } }
    }
    private func mic(_ code: String, _ me: Bool) -> some View {
        let on = ear.lang == code
        return Button { Haptic.tap(); if on { ear.stop(send: true) } else { listen(code, me) } } label: {
            VStack(spacing: 6) { Image(systemName: on ? "waveform" : "mic.fill").font(.title2).symbolEffect(.variableColor.iterative, isActive: on).frame(height: 28); Text(langName(code)).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7) }
                .foregroundStyle(me || on ? Color.onAccent : Color.primary).frame(maxWidth: .infinity, minHeight: 84).background(on ? Color.bad : me ? Color.accent : Color.surface, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        }.buttonStyle(Press()).accessibilityLabel(tr("Говорить: \(langName(code))", "Speak \(langName(code))"))
    }
    private func listen(_ code: String, _ me: Bool) {
        let to = me ? other : mine
        Task { do { try await ear.start(code) { words in
            let s = Said(me: me, text: words, out: nil, to: to)
            said.append(s)
            Task {
                do {
                    let out = try await it([words], from: code, to: to)[0]
                    if let i = said.firstIndex(where: { $0.id == s.id }) { said[i].out = out }
                    Voice.say(out, VOICES[to] ?? to)
                } catch {
                    if let i = said.firstIndex(where: { $0.id == s.id }) { said.remove(at: i) }
                    app.say(explain(error))
                    if !Interpreter.can(code, to), let u = googleTranslate(words, code, to) { InApp.open(u) }
                }
            }
        } } catch { app.say(explain(error)); Haptic.bad() } }
    }
}
private struct Past: Codable, Hashable, Identifiable { let text: String; let out: String; let from: String; let to: String; var id: String { from + to + text } }
/// Текст: большое поле, перевод сразу под ним, снизу разговор, голос и камера.
private struct TextTranslate: View {
    @Environment(AppModel.self) private var app
    let it: Interpreter, mine: String, other: String, place: Place?
    let talk: () -> Void, photo: () -> Void
    @State private var text = ""
    @State private var out = ""
    @State private var note = ""
    @State private var back = false
    @State private var price = false
    @State private var ear = Ear()
    @State private var past: [Past] = (UserDefaults.standard.data(forKey: "translations")).flatMap { try? JSONDecoder().decode([Past].self, from: $0) } ?? []
    @FocusState private var focus: Bool
    private var from: String { back ? other : mine }
    private var to: String { back ? mine : other }
    var body: some View {
        Page(gap: 14) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top) {
                    TextField(tr("Текст", "Text"), text: ear.lang == nil ? $text : .constant(ear.text), axis: .vertical).font(.title2).lineLimit(3...10).focused($focus)
                    if !text.isEmpty { Button { text = ""; out = "" } label: { Image(systemName: "xmark.circle.fill").font(.title3).foregroundStyle(.tertiary).frame(width: 36, height: 32) }.accessibilityLabel(tr("Стереть", "Clear")) }
                }
                if text.isEmpty && ear.lang == nil { PasteButton(payloadType: String.self) { list in if let s = list.first { Task { @MainActor in text = s } } }.buttonBorderShape(.capsule).labelStyle(.titleAndIcon).tint(Color.accent) }
                if !out.isEmpty {
                    Divider()
                    Text(out).font(.title2.weight(.semibold)).foregroundStyle(Color.accent).textSelection(.enabled)
                    HStack(spacing: 26) {
                        Button { Voice.say(out, VOICES[to] ?? to) } label: { Image(systemName: "speaker.wave.2.fill") }.accessibilityLabel(tr("Произнести", "Speak"))
                        Button { UIPasteboard.general.string = out; Haptic.good(); app.say(tr("Скопировано", "Copied")) } label: { Image(systemName: "doc.on.doc") }.accessibilityLabel(tr("Скопировать", "Copy"))
                        ShareLink(item: out) { Image(systemName: "square.and.arrow.up") }.accessibilityLabel(tr("Поделиться", "Share"))
                    }.font(.title3)
                }
                if it.web, !out.isEmpty, note.isEmpty { Text(tr("Перевёл сервис MyMemory через интернет", "Translated online by MyMemory")).font(.caption).foregroundStyle(.secondary) }
                if !note.isEmpty { Note(note); if let u = googleTranslate(text, from, to) { Button("Google") { InApp.open(u) }.fontWeight(.medium) } }
            }.padding(18).background(Color.surface, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            if text.isEmpty {
                Group2 {
                    if let place, PHRASES[LANGUAGE[place.cc] ?? ""] != nil { RowButton(icon: "character.bubble", label: tr("Фразы", "Phrases"), value: place.name.s) { app.open(.phrases(place)) }; Rule() }
                    RowButton(icon: "banknote", label: tr("Перевести цену", "Convert a price")) { price = true }
                }
                if !past.isEmpty {
                    HStack { Heading(tr("Недавние", "Recent")); Button(tr("Очистить", "Clear")) { withAnimation { past = [] }; UserDefaults.standard.removeObject(forKey: "translations") } }.padding(.top, 8)
                    Group2 { ForEach(past.prefix(10)) { p in RowButton(label: p.out, sub: p.text, chevron: false) { text = p.text }; if p.id != past.prefix(10).last?.id { Rule() } } }
                }
            }
        }
        .safeAreaInset(edge: .bottom) {
            HStack(spacing: 0) {
                tool("bubble.left.and.bubble.right.fill", tr("Разговор", "Talk"), talk)
                Button { mic() } label: { Image(systemName: ear.lang == nil ? "mic.fill" : "waveform").font(.system(size: 27, weight: .medium)).symbolEffect(.variableColor.iterative, isActive: ear.lang != nil).foregroundStyle(Color.onAccent).frame(width: 76, height: 76).background(ear.lang == nil ? Color.accent : Color.bad, in: Circle()) }.buttonStyle(Press(scale: 0.92)).accessibilityLabel(tr("Сказать голосом", "Speak"))
                tool("camera.fill", tr("Фото", "Photo"), photo)
            }.padding(.horizontal, 20).padding(.vertical, 10)
        }
        .sheet(isPresented: $price) { ConvertSheet(main: app.currency) }
        .onDisappear { ear.stop(send: false) }
        .tour("words") { text = "Где ближайшая аптека?" }
        .task(id: [text, mine, other]) {
            let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
            note = ""
            guard !t.isEmpty else { out = ""; back = false; return }
            try? await Task.sleep(for: .milliseconds(450))
            if Task.isCancelled { return }
            // Вставили текст на чужом языке: переводим в обратную сторону, менять языки не нужно
            let r = NLLanguageRecognizer()
            r.languageConstraints = [NLLanguage(mine), NLLanguage(other)]
            r.processString(t)
            back = r.dominantLanguage?.rawValue.hasPrefix(other) == true && (r.languageHypotheses(withMaximum: 1).values.first ?? 0) > 0.85 && mine != other
            do {
                let r = try await it([t], from: from, to: to)[0]
                if Task.isCancelled { return }
                #if DEBUG_TOUR
                if r == t { return }
                #endif
                out = r
                try? await Task.sleep(for: .seconds(1.5))
                if !Task.isCancelled { keep(Past(text: t, out: r, from: from, to: to)) }
            } catch { if !Task.isCancelled { out = ""; note = explain(error) } }
        }
    }
    private func keep(_ p: Past) { past = Array(([p] + past.filter { $0.id != p.id }).prefix(20)); UserDefaults.standard.set(try? JSONEncoder().encode(past), forKey: "translations") }
    private func mic() {
        Haptic.tap()
        focus = false
        if ear.lang != nil { ear.stop(send: true); return }
        Task { do { try await ear.start(mine) { text = $0 } } catch { app.say(explain(error)); Haptic.bad() } }
    }
    private func tool(_ icon: String, _ label: String, _ run: @escaping () -> Void) -> some View { Button { Haptic.tap(); run() } label: { VStack(spacing: 6) { Image(systemName: icon).font(.title3).frame(height: 26); Text(label).font(.footnote.weight(.medium)) }.foregroundStyle(Color.primary).frame(maxWidth: .infinity, minHeight: 64).contentShape(Rectangle()) }.buttonStyle(Press()) }
}

// MARK: - Перевод по фото

/// Кусок текста на снимке: где стоит, под каким углом, на каком фоне.
struct Sign: Identifiable { let id = UUID(); var text: String; var out: String?; var tl: CGPoint; var w: CGFloat; var h: CGFloat; var angle: CGFloat; var line: CGFloat; var back = Color.white; var dark = true
    var center: CGPoint { CGPoint(x: tl.x + cos(angle) * w / 2 - sin(angle) * h / 2, y: tl.y + sin(angle) * w / 2 + cos(angle) * h / 2) }
}
enum Reader {
    /// Находит строки и склеивает те, что продолжают одно предложение: по одной строке перевод выходит кривым.
    static func read(_ image: CGImage, _ lang: String) throws -> [Sign] {
        let r = VNRecognizeTextRequest()
        r.recognitionLevel = .accurate
        r.usesLanguageCorrection = true
        r.automaticallyDetectsLanguage = true
        let known = try r.supportedRecognitionLanguages(), mine = known.filter { $0.hasPrefix(lang) } + known.filter { $0.hasPrefix("en") }
        if !mine.isEmpty { r.recognitionLanguages = mine }
        try VNImageRequestHandler(cgImage: image).perform([r])
        let W = CGFloat(image.width), H = CGFloat(image.height), pixels = Pixels(image)
        func p(_ q: CGPoint) -> CGPoint { CGPoint(x: q.x * W, y: (1 - q.y) * H) }
        var out: [Sign] = []
        for o in r.results ?? [] {
            guard let c = o.topCandidates(1).first, c.confidence > 0.3, c.string.contains(where: \.isLetter) || c.string.contains(where: \.isNumber) else { continue }
            let a = p(o.topLeft), b = p(o.topRight), d = p(o.bottomLeft), h = hypot(d.x - a.x, d.y - a.y)
            out.append(Sign(text: c.string, out: nil, tl: a, w: hypot(b.x - a.x, b.y - a.y), h: h, angle: atan2(b.y - a.y, b.x - a.x), line: h))
        }
        var all = join(out)
        for i in all.indices { let c = pixels.around(all[i]); all[i].back = Color(red: c.0, green: c.1, blue: c.2); all[i].dark = 0.3 * c.0 + 0.59 * c.1 + 0.11 * c.2 > 0.52 }
        return all
    }
    static func join(_ lines: [Sign]) -> [Sign] {
        var out: [Sign] = []
        for s in lines.sorted(by: { $0.tl.y < $1.tl.y }) {
            let i = out.lastIndex { b in
                let gap = (s.tl.y - b.tl.y) - b.h, same = min(s.line, b.line) / max(s.line, b.line) > 0.72, over = min(s.tl.x + s.w, b.tl.x + b.w) - max(s.tl.x, b.tl.x)
                guard same, gap > -0.5 * s.line, gap < 0.75 * s.line, over > 0.5 * min(s.w, b.w), abs(s.angle - b.angle) < 0.09, let end = b.text.last, let first = s.text.first else { return false }
                return !end.isNumber && !".!?:;".contains(end) && first.isLowercase
            }
            guard let i else { out.append(s); continue }
            var b = out[i]
            b.text = b.text.hasSuffix("-") ? b.text.dropLast() + s.text : b.text + " " + s.text
            let left = min(b.tl.x, s.tl.x)
            b.h = max(b.h, s.tl.y - b.tl.y + s.h)
            b.w = max(b.tl.x + b.w, s.tl.x + s.w) - left
            b.tl.x = left
            out[i] = b
        }
        return out
    }
    /// Цены в тексте: число рядом со знаком валюты или в конце строки меню.
    static func prices(_ texts: [String]) -> [Double] {
        guard let r = try? NSRegularExpression(pattern: "(?<![\\d.,:/-])(\\d{1,3}(?:[ .,\u{00a0}]\\d{3})+|\\d{1,7})(?:[.,](\\d{1,2}))?(?![\\d:%/-]|[.,]\\d)") else { return [] }
        var out: [Double] = []
        for t in texts {
            let ns = t as NSString, found = r.matches(in: t, range: NSRange(location: 0, length: ns.length)), sign = "([₺$€£¥฿₽₾֏₩₫₹円]|TL|TRY|EUR|USD|GBP|THB|JPY|AED|IDR|RP|KČ|CZK|GEL|AMD|UZS|MAD|DH|SGD|CHF|RUB)"
            for m in found {
                // Знак валюты вплотную к числу. Без него подходит только одно число в конце строки меню
                let before = ns.substring(to: m.range.location).uppercased(), after = ns.substring(from: m.range.upperBound).uppercased()
                let near = before.range(of: sign + "[ .\u{00a0}]?$", options: .regularExpression) != nil || after.range(of: "^[ \u{00a0}]?" + sign + "(?![A-Z])", options: .regularExpression) != nil
                let year = (1800...1999).contains(Int(ns.substring(with: m.range)) ?? 0), last = after.trimmingCharacters(in: CharacterSet(charactersIn: " -.,")).isEmpty
                guard near || (last && found.count == 1 && !year && t.contains(where: \.isLetter)) else { continue }
                let whole = ns.substring(with: m.range(at: 1)).filter(\.isNumber), part = m.range(at: 2).location == NSNotFound ? "" : "." + ns.substring(with: m.range(at: 2))
                if let v = Double(whole + part), v >= 1, !out.contains(v) { out.append(v) }
            }
        }
        return Array(out.prefix(30))
    }
}
/// Уменьшенная копия снимка, чтобы узнать цвет вокруг надписи.
private struct Pixels {
    let w: Int, h: Int, k: CGFloat
    var data: [UInt8]
    init(_ i: CGImage) {
        k = min(1, 500 / CGFloat(max(i.width, i.height)))
        w = max(1, Int(CGFloat(i.width) * k)); h = max(1, Int(CGFloat(i.height) * k))
        data = [UInt8](repeating: 255, count: w * h * 4)
        let w = w, h = h
        data.withUnsafeMutableBytes { b in CGContext(data: b.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h)) }
    }
    func around(_ s: Sign) -> (Double, Double, Double) {
        var r: [UInt8] = [], g: [UInt8] = [], b: [UInt8] = []
        for n in 0...16 { for side in [-0.12, 1.12] {
            let u = CGFloat(n) / 16 * s.w, v = CGFloat(side) * s.h, x = Int((s.tl.x + cos(s.angle) * u - sin(s.angle) * v) * k), y = Int((s.tl.y + sin(s.angle) * u + cos(s.angle) * v) * k)
            guard x >= 0, y >= 0, x < w, y < h else { continue }
            let i = (y * w + x) * 4
            r.append(data[i]); g.append(data[i + 1]); b.append(data[i + 2])
        } }
        func mid(_ a: [UInt8]) -> Double { a.isEmpty ? 1 : Double(a.sorted()[a.count / 2]) / 255 }
        return (mid(r), mid(g), mid(b))
    }
}
private struct PhotoTranslate: View {
    @Environment(AppModel.self) private var app
    let it: Interpreter, mine: String, other: String, local: String?
    @State private var image: UIImage?
    @State private var signs: [Sign] = []
    @State private var busy = false
    @State private var original = false
    @State private var note = ""
    @State private var picked: PhotosPickerItem?
    @State private var camera = false
    @State private var money = ""
    @State private var zoom = 1.0
    @State private var held = 1.0
    var body: some View {
        Page(gap: 16) {
            if let image {
                shot(image)
                if busy { HStack(spacing: 10) { ProgressView(); Text(tr("Читаю и перевожу", "Reading and translating")).foregroundStyle(.secondary) }.frame(maxWidth: .infinity) }
                else if !note.isEmpty { Note(note); if !signs.isEmpty, let u = googleTranslate(signs.map(\.text).joined(separator: "\n"), other, mine) { BigButton(title: tr("Открыть Google Переводчик", "Open Google Translate"), soft: true) { InApp.open(u) } } }
                else if !signs.isEmpty { Picker("", selection: $original) { Text(tr("Перевод", "Translation")).tag(false); Text(tr("Оригинал", "Original")).tag(true) }.pickerStyle(.segmented) }
                prices
                if signs.contains(where: { $0.out != nil }) { VStack(alignment: .leading, spacing: 10) { Heading(tr("Текст", "Text")); Group2 { ForEach(signs) { s in Row(label: s.out ?? s.text, sub: s.out == s.text ? nil : s.text); if s.id != signs.last?.id { Rule() } } } } }
            } else { Blank(icon: "text.viewfinder", title: tr("Меню, вывеска, ценник", "A menu, sign or price tag")).padding(.top, 30) }
        }
        .safeAreaInset(edge: .bottom) {
            HStack(spacing: 12) {
                if UIImagePickerController.isSourceTypeAvailable(.camera) { BigButton(title: tr("Снять", "Take a photo")) { camera = true } }
                PhotosPicker(selection: $picked, matching: .images) { Text(tr("Из галереи", "From library")).fontWeight(.semibold).foregroundStyle(Color.primary).frame(maxWidth: .infinity, minHeight: 52).background(Color.fill, in: RoundedRectangle(cornerRadius: 15, style: .continuous)) }
            }.padding(.horizontal, 20).padding(.vertical, 10)
        }
        .fullScreenCover(isPresented: $camera) { Camera { set($0) }.ignoresSafeArea() }
        .onChange(of: picked) { Task { if let d = try? await picked?.loadTransferable(type: Data.self), let i = UIImage(data: d) { set(i) } } }
        .onChange(of: [mine, other]) { if let image { set(image) } }
        .onAppear {
            guard money.isEmpty else { return }
            money = local ?? "USD"
            #if !DEBUG_TOUR
            if UIImagePickerController.isSourceTypeAvailable(.camera) { camera = true }
            #endif
        }
        .task { if Tripuxa.shows("photo"), let i = Pictures.art("menu") { set(i) } }
    }
    @ViewBuilder private var prices: some View {
        let list = Reader.prices(signs.map(\.text))
        if !list.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Heading(tr("Цены в вашей валюте", "Prices in your currency"))
                Group2 {
                    Picker("", selection: $money) { ForEach([money] + CURRENCIES.filter { $0 != money }, id: \.self) { Text(currencyName($0)).tag($0) } }.pickerRow(tr("Валюта на снимке", "Currency in the photo"))
                    ForEach(list, id: \.self) { v in if let mine = convert(app, v, money, app.currency) { Rule(); Row(label: cash(v, money), value: cash(mine.rounded(), app.currency), strong: true) } }
                }
            }
        }
    }
    private func shot(_ image: UIImage) -> some View {
        Image(uiImage: image).resizable().scaledToFit()
            .overlay { GeometryReader { g in
                let k = g.size.width / (image.size.width * image.scale)
                if !original { ForEach(signs) { s in if let out = s.out, out != s.text {
                    Text(out).font(.system(size: max(5, s.line * k * 0.8), weight: .medium)).minimumScaleFactor(0.25).lineLimit(max(1, Int((s.h / s.line).rounded()))).foregroundStyle(s.dark ? Color.black : Color.white)
                        .frame(width: s.w * k + 6, height: s.h * k + 4, alignment: .leading).background(s.back, in: RoundedRectangle(cornerRadius: 3))
                        .rotationEffect(.radians(s.angle)).position(x: s.center.x * k, y: s.center.y * k)
                } } }
            } }
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .scaleEffect(zoom).zIndex(1)
            .gesture(MagnifyGesture().onChanged { zoom = min(5, max(1, held * $0.magnification)) }.onEnded { _ in withAnimation(.spring) { if zoom < 1.15 { zoom = 1 } }; held = zoom })
            .onTapGesture(count: 2) { withAnimation(.spring) { zoom = zoom > 1 ? 1 : 2.4; held = zoom } }
            .accessibilityLabel(tr("Снимок с переводом", "Translated photo"))
    }
    private func set(_ i: UIImage) {
        // Снимок поворачивается как надо и уменьшается: так быстрее и точнее
        let k = min(1, 2400 / max(i.size.width * i.scale, i.size.height * i.scale)), size = CGSize(width: (i.size.width * i.scale * k).rounded(), height: (i.size.height * i.scale * k).rounded()), f = UIGraphicsImageRendererFormat()
        f.scale = 1
        f.opaque = true
        let flat = UIGraphicsImageRenderer(size: size, format: f).image { _ in i.draw(in: CGRect(origin: .zero, size: size)) }
        image = flat; signs = []; note = ""; busy = true; original = false; zoom = 1; held = 1
        Task {
            defer { busy = false }
            guard let cg = flat.cgImage else { return }
            let lang = other
            let found = (try? await Task.detached(priority: .userInitiated) { try Reader.read(cg, lang) }.value) ?? []
            guard image === flat else { return }
            signs = found
            if found.isEmpty { note = tr("Текст не нашёлся. Снимите ближе и ровнее.", "No text found. Move closer and hold steady."); return }
            do { let out = try await it(found.map(\.text), from: other, to: mine); if image === flat { for n in signs.indices where out.indices.contains(n) { signs[n].out = out[n] }; Haptic.good() } } catch { if image === flat { note = explain(error) } }
        }
    }
}
private struct Camera: UIViewControllerRepresentable {
    @Environment(\.dismiss) private var dismiss
    let took: (UIImage) -> Void
    func makeCoordinator() -> Hand { Hand(self) }
    func makeUIViewController(context: Context) -> UIImagePickerController { let c = UIImagePickerController(); c.sourceType = .camera; c.delegate = context.coordinator; return c }
    func updateUIViewController(_ c: UIImagePickerController, context: Context) {}
    final class Hand: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let of: Camera
        init(_ c: Camera) { of = c }
        func imagePickerController(_ p: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) { if let i = info[.originalImage] as? UIImage { of.took(i) }; of.dismiss() }
        func imagePickerControllerDidCancel(_ p: UIImagePickerController) { of.dismiss() }
    }
}

// MARK: - Описание места на языке человека

/// Переводит сам, если язык уже скачан. Иначе предлагает перевести.
struct AutoText: View {
    let text: String
    @State private var it = Interpreter()
    @State private var out: String?
    @State private var ask = false
    @State private var foreign = false
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(out ?? text).textSelection(.enabled)
            if foreign && out == nil { Button(tr("Перевести", "Translate")) { ask = true }.fontWeight(.medium) }
            if out != nil { Button(tr("Показать оригинал", "Show original")) { out = nil }.fontWeight(.medium) }
        }
        .interpreter(it).translator($ask, text)
        .task(id: text) {
            let r = NLLanguageRecognizer()
            r.processString(text)
            guard let from = r.dominantLanguage.map({ String($0.rawValue.prefix(2)) }), from != Prefs.lang else { return }
            foreign = true
            if Interpreter.can(from, Prefs.lang), await Interpreter.ready(from, Prefs.lang) { out = try? await it([text], from: from, to: Prefs.lang)[0] }
        }
    }
}
