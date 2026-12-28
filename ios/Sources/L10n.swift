import Foundation

// MARK: - Языки приложения

/// Русский и английский написаны прямо в коде, остальные лежат в l10n/<язык>.json: ключом служит английский текст.
enum L10n {
    static let all: [(code: String, name: String)] = [
        ("ru", "Русский"), ("en", "English"), ("be", "Беларуская"), ("uk", "Українська"), ("kk", "Қазақша"), ("uz", "Oʻzbekcha"), ("tr", "Türkçe"), ("de", "Deutsch"), ("fr", "Français"), ("es", "Español"), ("it", "Italiano"), ("pt", "Português"), ("pl", "Polski"), ("ar", "العربية"), ("zh", "简体中文"), ("ja", "日本語"), ("ko", "한국어"), ("hi", "हिन्दी")
    ]
    private static let regions = ["ru": "ru_RU", "en": "en_GB", "be": "be_BY", "uk": "uk_UA", "kk": "kk_KZ", "uz": "uz_Latn_UZ", "tr": "tr_TR", "de": "de_DE", "fr": "fr_FR", "es": "es_ES", "it": "it_IT", "pt": "pt_BR", "pl": "pl_PL", "ar": "ar_AE", "zh": "zh_Hans_CN", "ja": "ja_JP", "ko": "ko_KR", "hi": "hi_IN"]
    nonisolated(unsafe) private static var tables: [String: [String: String]] = [:]
    private static let lock = NSLock()

    static func has(_ code: String) -> Bool { regions[code] != nil }
    /// Язык телефона, если он есть в приложении.
    static func own(_ preferred: [String]) -> String { preferred.lazy.map { String($0.prefix(2)) }.first(where: has) ?? "en" }
    static func locale(_ code: String) -> Locale { Locale(identifier: regions[code] ?? "en_GB") }
    static func rtl(_ code: String) -> Bool { code == "ar" }
    static func table(_ code: String) -> [String: String] {
        lock.lock(); defer { lock.unlock() }
        if let t = tables[code] { return t }
        let t = Bundle.main.url(forResource: code, withExtension: "json", subdirectory: "l10n").flatMap { try? Data(contentsOf: $0) }.flatMap { try? JSONDecoder().decode([String: String].self, from: $0) } ?? [:]
        tables[code] = t
        return t
    }
    static func set(_ code: String, _ t: [String: String]) { lock.lock(); tables[code] = t; lock.unlock() }
    static func find(_ key: String, _ code: String) -> String { table(code)[key] ?? key }
    /// Форма слова после числа. В переводе формы разделены чертой, их число зависит от языка.
    static func count(_ n: Int, _ one: String, _ many: String, _ code: String) -> String {
        guard let forms = table(code)[many]?.components(separatedBy: "|") else { return "\(n) \(n == 1 ? one : many)" }
        let a = n % 10, b = n % 100, i: Int
        switch code {
        case "uk", "be": i = a == 1 && b != 11 ? 0 : (2...4).contains(a) && !(12...14).contains(b) ? 1 : 2
        case "pl": i = n == 1 ? 0 : (2...4).contains(a) && !(12...14).contains(b) ? 1 : 2
        case "ar": i = n == 1 ? 0 : (2...10).contains(n) ? 1 : 2
        default: i = n == 1 ? 0 : 1
        }
        let word = forms[min(i, forms.count - 1)]
        return ["zh", "ja", "ko"].contains(code) ? "\(n)\(word)" : "\(n) \(word)"
    }
}

/// Строка интерфейса со вставками. Вставки запоминаются отдельно, чтобы в другом языке встать на своё место: «{0} из 5».
struct Phrase: ExpressibleByStringInterpolation {
    struct StringInterpolation: StringInterpolationProtocol {
        var key = "", args: [String] = []
        init(literalCapacity: Int, interpolationCount: Int) { key.reserveCapacity(literalCapacity + interpolationCount * 3) }
        mutating func appendLiteral(_ s: String) { key += s }
        mutating func appendInterpolation<T>(_ v: T) { key += "{\(args.count)}"; args.append("\(v)") }
    }
    let key: String, args: [String]
    init(stringLiteral value: String) { key = value; args = [] }
    init(stringInterpolation s: StringInterpolation) { key = s.key; args = s.args }
    func fill(_ text: String) -> String { args.enumerated().reduce(text) { $0.replacingOccurrences(of: "{\($1.offset)}", with: $1.element) } }
}
func tr(_ ru: Phrase, _ en: Phrase) -> String {
    switch Prefs.lang {
    case "ru": ru.fill(ru.key)
    case "en": en.fill(en.key)
    default: en.fill(L10n.find(en.key, Prefs.lang))
    }
}
/// Для строк из таблиц, где текст лежит в переменной.
@_disfavoredOverload func tr(_ ru: String, _ en: String) -> String { Prefs.lang == "ru" ? ru : Prefs.lang == "en" ? en : L10n.find(en, Prefs.lang) }
