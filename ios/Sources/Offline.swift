import SwiftUI
import Network
import CryptoKit
import CoreLocation

/// Есть ли интернет. Экраны спрашивают Net.shared.on.
@MainActor @Observable final class Net {
    static let shared = Net()
    var on = true
    @ObservationIgnored private let monitor = NWPathMonitor()
    private init() { Self.watch(monitor) { ok in Task { @MainActor in if Net.shared.on != ok { Net.shared.on = ok } } } }
    nonisolated private static func watch(_ m: NWPathMonitor, _ got: @escaping @Sendable (Bool) -> Void) { m.pathUpdateHandler = { got($0.status != .unsatisfied) }; m.start(queue: DispatchQueue(label: "tripuxa.net")) }
}
/// Копии фото и описаний на телефоне: то, что уже видели или скачали, открывается без интернета.
enum Vault {
    private static let dir: URL = {
        var d = URL.applicationSupportDirectory.appending(path: "vault")
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        var v = URLResourceValues()
        v.isExcludedFromBackup = true
        try? d.setResourceValues(v)
        return d
    }()
    private static func file(_ key: String) -> URL { dir.appending(path: SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()) }
    static func get(_ key: String) -> Data? { try? Data(contentsOf: file(key)) }
    static func put(_ key: String, _ data: Data) { if data.count < 12 << 20 { try? data.write(to: file(key), options: .atomic) } }
    /// Не больше 300 МБ: лишним становится самое старое.
    static func trim() {
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey]
        var all = ((try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: Array(keys))) ?? []).compactMap { u in (try? u.resourceValues(forKeys: keys)).map { (u, $0.fileSize ?? 0, $0.contentModificationDate ?? .distantPast) } }.sorted { $0.2 < $1.2 }
        var total = all.reduce(0) { $0 + $1.1 }
        while total > 300 << 20, let old = all.first { try? FileManager.default.removeItem(at: old.0); total -= old.1; all.removeFirst() }
    }
}

/// Что нужно скачать, чтобы поездка работала без интернета.
struct OfflineSheet: View {
    @Environment(AppModel.self) private var app
    let trip: Trip
    @State private var done = 0
    @State private var total = 0
    @State private var finished = false
    @State private var language: Bool?
    @State private var pack: [String]?
    private var lang: String? { langOf(trip.place.cc).flatMap { $0 == app.lang ? nil : $0 } }
    var body: some View {
        SheetPage(title: tr("Без интернета", "Offline"), tall: true) {
            VStack(alignment: .leading, spacing: 10) {
                Heading(tr("Уже работает", "Already works"))
                Group2 {
                    Row(icon: "checkmark", label: tr("Поездка, места и отели города", "The trip, places and hotels")); Rule()
                    Row(icon: "checkmark", label: tr("Разговорник и адреса для водителя", "Phrasebook and driver addresses")); Rule()
                    Row(icon: "checkmark", label: tr("Тестовый кошелёк и перевод цен", "Test wallet and price conversion"), sub: (UserDefaults.standard.object(forKey: "ratesAt") as? Date).map { tr("Курс от ", "Rates from ") + $0.formatted(.dateTime.day().month().hour().minute().locale(locale)) }); Rule()
                    Row(icon: "checkmark", label: tr("Направление и расстояние до места", "Direction and distance to a place"))
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                Heading(tr("Скачать заранее", "Download in advance"))
                Group2 {
                    Row(icon: finished ? "checkmark" : "photo.on.rectangle", label: tr("Фото и описания мест", "Photos and descriptions"), value: total > 0 ? "\(done) / \(total)" : nil)
                    if let lang { Rule()
                        if !Interpreter.can(lang, app.lang) { Row(icon: "translate", label: langName(lang), sub: Interpreter.native ? tr("Без интернета этот язык не переводится, есть готовые фразы", "No offline translation for this language, use the ready phrases") : tr("Для перевода без интернета нужна iOS 18", "Offline translation needs iOS 18")) }
                        else if language == true { Row(icon: "checkmark", label: tr("Перевод: \(langName(lang))", "Translation: \(langName(lang))")) }
                        else { RowButton(icon: "translate", label: tr("Скачать перевод: \(langName(lang))", "Download \(langName(lang)) translation"), chevron: false) { pack = [lang, app.lang] } }
                        Rule(); Row(icon: Ear.offline(lang) ? "checkmark" : "mic.slash", label: Ear.offline(lang) ? tr("Голос на этом языке", "Speech in this language") : tr("Голос на этом языке только с интернетом", "Speech in this language needs internet"))
                    }
                }
            }
            Note(tr("Без интернета не откроются цены, отзывы и новые маршруты по карте. Их показывают сайты партнёров и Карты Apple.", "Prices, reviews and new map routes need internet: they come from partner sites and Apple Maps."))
        } foot: { BigButton(title: finished ? tr("Готово", "Done") : tr("Скачать фото и описания", "Download photos and descriptions"), disabled: finished) { try await download() } }
        .languagePack($pack) { ok in language = ok; if ok { Haptic.good() } }
        .task { if let lang, Interpreter.can(lang, app.lang) { language = await Interpreter.ready(lang, app.lang) } }
    }
    private func download() async throws {
        guard Net.shared.on else { throw APIError(code: "offline") }
        let items = (trip.items ?? []).filter { ["sight", "food", "stay"].contains($0.kind) }
        done = 0
        total = items.count
        for i in items {
            if let p = await i.poi(trip.place) { _ = await Shots.find(p); if let wd = p.wd { _ = await Live.wiki(wd) } }
            done += 1
        }
        _ = await Live.weather(trip.place)
        finished = true
        Haptic.good()
    }
}

/// Стрелка к месту. Работает по GPS и компасу, интернет не нужен.
@MainActor final class Compass: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var here: CLLocation?
    @Published var north = 0.0
    private let manager = CLLocationManager()
    func start() { manager.delegate = self; manager.requestWhenInUseAuthorization(); manager.startUpdatingLocation(); manager.startUpdatingHeading() }
    func stop() { manager.stopUpdatingLocation(); manager.stopUpdatingHeading() }
    nonisolated func locationManager(_ m: CLLocationManager, didUpdateLocations l: [CLLocation]) { let last = l.last; Task { @MainActor in here = last } }
    nonisolated func locationManager(_ m: CLLocationManager, didUpdateHeading h: CLHeading) { let v = h.trueHeading >= 0 ? h.trueHeading : h.magneticHeading; Task { @MainActor in north = v } }
    nonisolated func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}
    func turn(_ to: Spot) -> Double? {
        guard let c = here?.coordinate else { return nil }
        let r = Double.pi / 180, d = (to.lon - c.longitude) * r, y = sin(d) * cos(to.lat * r), x = cos(c.latitude * r) * sin(to.lat * r) - sin(c.latitude * r) * cos(to.lat * r) * cos(d)
        return atan2(y, x) / r - north
    }
}
struct Pointer: View {
    let to: Spot
    @StateObject private var compass = Compass()
    var body: some View {
        HStack(spacing: 14) {
            if let here = compass.here, let turn = compass.turn(to) {
                let m = here.distance(from: CLLocation(latitude: to.lat, longitude: to.lon))
                Image(systemName: "location.north.fill").font(.title).foregroundStyle(Color.accent).rotationEffect(.degrees(turn)).frame(width: 44, height: 44)
                VStack(alignment: .leading, spacing: 1) { Text(m < 1000 ? "\(Int(m)) \(tr("м", "m"))" : "\((m / 1000).formatted(.number.precision(.fractionLength(1)).locale(locale))) \(tr("км", "km"))").font(.title2.bold()).monospacedDigit(); Text(tr("по прямой, идите за стрелкой", "in a straight line, follow the arrow")).font(.footnote).foregroundStyle(.secondary) }
            } else { Image(systemName: "location.slash").font(.title2).foregroundStyle(.secondary).frame(width: 44, height: 44); Text(tr("Ищу вас по GPS", "Finding you by GPS")).foregroundStyle(.secondary) }
            Spacer(minLength: 0)
        }.onAppear { compass.start() }.onDisappear { compass.stop() }
    }
}
