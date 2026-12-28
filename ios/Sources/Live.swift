import SwiftUI
import MapKit
import Translation

func webURL(_ base: String, _ q: [String: String]) -> URL? { URL(string: API.query(base, q)) }

/// Перевод текста системным переводчиком iOS.
extension View {
    @ViewBuilder func translator(_ on: Binding<Bool>, _ text: String) -> some View { if #available(iOS 17.4, *) { translationPresentation(isPresented: on, text: text) } else { onChange(of: on.wrappedValue) { if on.wrappedValue, let u = webURL("https://translate.google.com/", ["sl": "auto", "tl": Prefs.lang, "text": text]) { on.wrappedValue = false; InApp.open(u) } } } }
}

// MARK: - Живые данные

enum Live {
    private static func json(_ url: String) async throws -> Any {
        guard let u = URL(string: url) else { throw APIError(code: "validation") }
        do {
            let (data, r) = try await URLSession.shared.data(for: URLRequest(url: u, timeoutInterval: 15))
            guard (r as? HTTPURLResponse)?.statusCode == 200 else { throw APIError(code: "internal") }
            Vault.put(url, data)
            return try JSONSerialization.jsonObject(with: data)
        } catch is URLError {
            // Без сети годится сохранённая копия
            if let old = Vault.get(url) { return try JSONSerialization.jsonObject(with: old) }
            throw APIError(code: "offline")
        }
    }
    /// Курсы раз в 12 часов. Без сети остаются последние сохранённые.
    static func rates() async -> [String: Double]? {
        let d = UserDefaults.standard, old = d.dictionary(forKey: "rates") as? [String: Double]
        if let at = d.object(forKey: "ratesAt") as? Date, let old, Date.now.timeIntervalSince(at) < 12 * 3600 { return old }
        guard let j = try? await json("https://open.er-api.com/v6/latest/USD") as? JSON, let raw = j["rates"] as? JSON else { return old }
        let fresh = raw.compactMapValues { ($0 as? NSNumber)?.doubleValue }
        d.set(fresh, forKey: "rates")
        d.set(Date.now, forKey: "ratesAt")
        return fresh
    }
    /// Цены Aviasales по направлению. Файлы обновляет GitHub два раза в день; нет файла, значит, остаются примеры.
    @MainActor static func fares(_ q: FlightQuery) async {
        if !API.live, q.ride != .plane { return await rides([q.from] + (q.back == nil ? [] : [q.to])) }
        guard !API.live, q.ride == .plane, let a = q.from.iata, let b = q.to.iata, !a.isEmpty, !b.isEmpty, priced["\(a)-\(b)"].map({ Date.now.timeIntervalSince($0) > 3600 }) ?? true else { return }
        priced["\(a)-\(b)"] = .now
        guard let j = try? await json("https://raw.githubusercontent.com/bobrbebrovich-collab/tripuxa/prices/\(a)-\(b).json"), let d = try? JSONSerialization.data(withJSONObject: j), let text = String(data: d, encoding: .utf8) else { return }
        Demo.shared.setFares("\(a)-\(b)", text)
    }
    @MainActor private static var priced: [String: Date] = [:]
    /// Расписание поездов и автобусов из города: открытые данные перевозчиков из ветки rides.
    @MainActor private static func rides(_ cities: [Place]) async {
        for c in cities where priced["rides:" + c.id].map({ Date.now.timeIntervalSince($0) > 6 * 3600 }) ?? true {
            guard let j = try? await json("https://raw.githubusercontent.com/bobrbebrovich-collab/tripuxa/rides/\(API.escape(c.id)).json"), let d = try? JSONSerialization.data(withJSONObject: j), let text = String(data: d, encoding: .utf8) else { continue }
            priced["rides:" + c.id] = .now
            Demo.shared.setRides(c.id, text)
        }
    }
    /// Рестораны, отели и достопримечательности города. Популярные города собраны заранее и лежат в ветке places,
    /// для остальных статьи рядом находит Википедия, а рестораны Карты Apple.
    @MainActor static func fill(_ place: Place) async {
        guard !API.live else { return }
        if let task = filling[place.id] { return await task.value }
        let task = Task { @MainActor in
            var ready = Bundle.main.url(forResource: place.id, withExtension: "json", subdirectory: "places") != nil
            if !ready, let j = try? await json("https://raw.githubusercontent.com/bobrbebrovich-collab/tripuxa/places/\(place.id).json"), let d = try? JSONSerialization.data(withJSONObject: j), let text = String(data: d, encoding: .utf8) { Demo.shared.setPlaces(place.id, text); ready = true }
            // На курортах в базе мало мест: добираем из Википедии
            if ready, let known = try? await API.get("/pois?place=\(API.escape(place.id))&kind=sights", as: PoiList.self).items, known.count > 24 { return }
            let full = ready
            async let food = full ? [] : apple(place, "food")
            var pages: [Any] = [], more: JSON = [:]
            for _ in 0..<3 {
                var q: [String: String] = ["action": "query", "format": "json", "generator": "search", "gsrsearch": "nearcoord:12km,\(place.lat),\(place.lon)", "gsrsort": "incoming_links_desc", "gsrlimit": "150", "gsrnamespace": "0", "prop": "pageprops|coordinates|description|pageimages|langlinks", "ppprop": "wikibase_item", "colimit": "max", "piprop": "thumbnail", "pithumbsize": "960", "pilimit": "max", "lllang": Prefs.lang, "lllimit": "max"]
                for (k, v) in more { q[k] = "\(v)" }
                guard let r = try? await json(API.query("https://en.wikipedia.org/w/api.php", q)) as? JSON else { break }
                pages.append(r)
                guard let next = r["continue"] as? JSON else { break }
                more = next
            }
            if let d = try? JSONSerialization.data(withJSONObject: pages), let text = String(data: d, encoding: .utf8), !pages.isEmpty { Demo.shared.setWiki(place, text) }
            let list = await food
            if !list.isEmpty, let d = try? JSONEncoder().encode(["food": list.map(Known.init)]), let text = String(data: d, encoding: .utf8) { Demo.shared.setPlaces(place.id, text) }
            // Ничего не пришло: без сети. Когда она появится, спросим снова
            if pages.isEmpty { filling[place.id] = nil }
        }
        filling[place.id] = task
        await task.value
    }
    @MainActor private static var filling: [String: Task<Void, Never>] = [:]
    /// Место из Карт Apple в том виде, в каком его хранит база.
    private struct Known: Encodable {
        let id: String, name: String, sort: String, lat: Double, lon: Double, km: Double, address: String, phone: String?, website: String?, fame = 1
        init(_ p: Poi) { id = p.id; name = p.name; sort = p.sort ?? ""; lat = p.lat; lon = p.lon; km = p.km ?? 0; address = p.address ?? ""; phone = p.phone; website = p.website }
    }
    /// Фото города, для которого в списке нет готового: Викиданные, потом статья Википедии.
    static func photo(_ id: String) async -> String? {
        if let j = try? await json("https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&property=P18&entity=\(id)") as? JSON, let c = ((j["claims"] as? JSON)?["P18"] as? [JSON])?.first, let f = ((c["mainsnak"] as? JSON)?["datavalue"] as? JSON)?["value"] as? String, f.range(of: "\\.(svg|gif|tiff?)$|flag|coat of|map", options: [.regularExpression, .caseInsensitive]) == nil {
            return "https://commons.wikimedia.org/wiki/Special:FilePath/\(API.escape(f.replacingOccurrences(of: " ", with: "_")))?width=960"
        }
        return await wiki(id)?.photo
    }
    /// Прогноз норвежской метеослужбы, сутки по местному солнечному времени.
    static func weather(_ p: Place) async -> [Weather] {
        guard let j = try? await json(String(format: "https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=%.3f&lon=%.3f", p.lat, p.lon)) as? JSON, let list = (j["properties"] as? JSON)?["timeseries"] as? [JSON] else { return [] }
        var days: [(String, [Double], String, Int)] = []
        let shift = (p.lon / 15).rounded() * 3600
        for x in list {
            guard let t = x["time"] as? String, let data = x["data"] as? JSON, let temp = (((data["instant"] as? JSON)?["details"] as? JSON)?["air_temperature"] as? NSNumber)?.doubleValue else { continue }
            let local = Day.moment(t).addingTimeInterval(shift).ISO8601Format(), day = String(local.prefix(10)), hour = Int(local.dropFirst(11).prefix(2)) ?? 0
            let symbol = (((data["next_6_hours"] ?? data["next_1_hours"]) as? JSON)?["summary"] as? JSON)?["symbol_code"] as? String
            if days.last?.0 != day { days.append((day, [], symbol ?? "cloudy", 99)) }
            days[days.count - 1].1.append(temp)
            if let symbol, abs(hour - 13) < days[days.count - 1].3 { days[days.count - 1].2 = symbol; days[days.count - 1].3 = abs(hour - 13) }
        }
        return days.filter { $0.1.count > 2 }.prefix(8).map { Weather(date: $0.0, max: $0.1.max()!, min: $0.1.min()!, symbol: $0.2) }
    }
    /// Рассказ о месте из Википедии на языке приложения.
    static func wiki(_ id: String) async -> (text: String, url: URL?, photo: String?)? {
        guard let j = try? await json("https://www.wikidata.org/wiki/Special:EntityData/\(id).json") as? JSON, let e = ((j["entities"] as? JSON)?[id] as? JSON)?["sitelinks"] as? JSON else { return nil }
        for lang in Prefs.lang == "en" ? ["en"] : ["be", "uk", "kk"].contains(Prefs.lang) ? [Prefs.lang, "ru", "en"] : [Prefs.lang, "en"] {
            guard let title = (e["\(lang)wiki"] as? JSON)?["title"] as? String, let s = try? await json("https://\(lang).wikipedia.org/api/rest_v1/page/summary/\(API.escape(title.replacingOccurrences(of: " ", with: "_")))") as? JSON, let text = s["extract"] as? String, !text.isEmpty else { continue }
            let page = ((s["content_urls"] as? JSON)?["mobile"] as? JSON)?["page"] as? String
            return (text.replacingOccurrences(of: "\\s+([,.;:)])", with: "$1", options: .regularExpression), page.flatMap(URL.init), (s["originalimage"] as? JSON)?["source"] as? String)
        }
        return nil
    }
    /// Города вне нашей базы: места и отели берутся из Карт Apple.
    static func apple(_ place: Place, _ kind: String) async -> [Poi] {
        let types: [MKPointOfInterestCategory] = switch kind { case "food": [.restaurant]; case "cafe": [.cafe, .bakery]; case "bar": [.nightlife, .brewery, .winery]; case "shopping": [.store]; case "nature": [.park, .beach, .nationalPark]; case "hotels": [.hotel]; case "stations": [.publicTransport]; case "rental": [.carRental]; default: [.museum, .theater, .zoo, .aquarium, .stadium] }
        let c = CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon), r = MKLocalPointsOfInterestRequest(center: c, radius: 6000)
        r.pointOfInterestFilter = MKPointOfInterestFilter(including: types)
        guard let found = try? await MKLocalSearch(request: r).start() else { return [] }
        return found.mapItems.compactMap { m in
            guard let name = m.name else { return nil }
            let at = m.placemark.coordinate, km = CLLocation(latitude: at.latitude, longitude: at.longitude).distance(from: CLLocation(latitude: c.latitude, longitude: c.longitude)) / 1000
            return Poi(id: "am:\(at.latitude),\(at.longitude)", name: name, nameLocal: nil, kind: kind, sort: "", lat: at.latitude, lon: at.longitude, km: km, address: [m.placemark.thoroughfare, m.placemark.subThoroughfare].compactMap { $0 }.joined(separator: " "), hours: nil, phone: m.phoneNumber, website: m.url?.absoluteString, cuisine: nil, photo: nil, rating: nil, wd: nil)
        }.sorted { ($0.km ?? 0) < ($1.km ?? 0) }
    }
    static func pois(_ place: Place, _ kind: String) async throws -> [Poi] {
        await fill(place)
        let own = try await API.get(API.query("/pois", ["place": place.id, "kind": kind]), as: PoiList.self).items
        return own.isEmpty ? await apple(place, kind) : own
    }
    static func airport(_ place: Place) async -> Spot? {
        let r = MKLocalSearch.Request()
        r.naturalLanguageQuery = "\(place.name.en) airport \(place.iata ?? "")"
        r.pointOfInterestFilter = MKPointOfInterestFilter(including: [.airport])
        r.region = MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: place.lat, longitude: place.lon), latitudinalMeters: 90_000, longitudinalMeters: 90_000)
        guard let m = try? await MKLocalSearch(request: r).start().mapItems.first else { return nil }
        return Spot(name: m.name ?? tr("Аэропорт", "Airport"), lat: m.placemark.coordinate.latitude, lon: m.placemark.coordinate.longitude)
    }
}

// MARK: - Сайт заведения

/// То, что заведение само отдаёт для предпросмотра ссылки: фото, описание, часы, меню.
struct Site: Codable { var photos: [String] = []; var about: String?; var hours: [String]?; var menu: String?; var price: String? }
actor Sites {
    static let shared = Sites()
    private let file = URL.cachesDirectory.appending(path: "sites.json")
    private lazy var known: [String: Site] = (try? JSONDecoder().decode([String: Site].self, from: Data(contentsOf: file))) ?? [:]
    private var running: [String: Task<Site?, Never>] = [:]
    func of(_ website: String?, name: String) async -> Site? {
        guard let website, let url = URL(string: website.replacingOccurrences(of: "http://", with: "https://")), let host = url.host(), !["facebook.com", "instagram.com", "fbf.bz", "tripadvisor", "google."].contains(where: host.contains) else { return nil }
        if let hit = known[website] { return hit }
        if let task = running[website] { return await task.value }
        let task = Task.detached(priority: .utility) { await Sites.read(url, name) }
        running[website] = task
        let site = await task.value
        running[website] = nil
        if let site { known[website] = site; try? JSONEncoder().encode(known).write(to: file) }
        return site
    }
    private static func plain(_ s: String) -> String { s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).replacingOccurrences(of: "ı", with: "i") }
    private static func all(_ pattern: String, _ s: String, _ group: Int = 1) -> [String] {
        guard let r = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive, .dotMatchesLineSeparators]) else { return [] }
        return r.matches(in: s, range: NSRange(s.startIndex..., in: s)).compactMap { Range($0.range(at: group), in: s).map { String(s[$0]) } }
    }
    private static func text(_ s: String) -> String {
        var t = s.replacingOccurrences(of: "<[^>]*>", with: " ", options: .regularExpression)
        for (a, b) in ["&nbsp;": " ", "&quot;": "\"", "&#39;": "’", "&#039;": "’", "&rsquo;": "’", "&apos;": "’", "&ndash;": "–", "&mdash;": "–", "&#8211;": "–", "&#8217;": "’", "&eacute;": "é", "&amp;": "&"] { t = t.replacingOccurrences(of: a, with: b) }
        return t.replacingOccurrences(of: "&[#\\w]+;", with: "", options: .regularExpression).replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
    }
    private static func meta(_ html: String, _ names: String...) -> String? {
        for n in names { if let tag = all("(<meta[^>]+(?:property|name)=[\"']\(n)[\"'][^>]*>)", html).first, let v = all("content=\"([^\"]*)\"", tag).first ?? all("content='([^']*)'", tag).first, !v.isEmpty { return text(v) } }
        return nil
    }
    private static func read(_ url: URL, _ name: String) async -> Site? {
        var r = URLRequest(url: url, timeoutInterval: 8)
        r.setValue("text/html", forHTTPHeaderField: "accept")
        guard let (data, reply) = try? await URLSession.shared.data(for: r) else { return nil }
        guard (reply as? HTTPURLResponse)?.statusCode == 200 else { return Site() }
        return parse(String(decoding: data.prefix(700_000), as: UTF8.self), reply.url ?? url, name)
    }
    static func parse(_ html: String, _ base: URL, _ name: String) -> Site {
        let title = text(all("<title[^>]*>(.*?)</title>", html).first ?? "")
        let about = meta(html, "og:description", "description", "twitter:description")
        // Адрес мог сменить владельца: сверяем название с заголовком страницы и доменом
        let words = plain(name).split { !$0.isLetter && !$0.isNumber }.map(String.init).filter { $0.count > 3 && !["hotel", "restaurant", "cafe", "hostel", "resort", "house", "grand"].contains($0) }, place = plain("\(title) \(meta(html, "og:title", "og:site_name") ?? "") \(base.host() ?? "") \(about ?? "")")
        if plain(title).range(of: "casino|bahis|betting|porn|escort|for sale|domain|coming soon|denied|just a moment|not found", options: .regularExpression) != nil || !(words.isEmpty || words.contains { place.contains($0) }) { return Site() }
        var site = Site()
        let tagged = [meta(html, "og:image:secure_url", "og:image", "twitter:image")].compactMap { $0 } + all("\"image\"\\s*:\\s*\\[?\\s*\"([^\"]+)\"", html).map { $0.replacingOccurrences(of: "\\/", with: "/") }
        let inline = all("<img[^>]+?(?:data-src|data-lazy-src|src)=[\"']([^\"']+\\.(?:jpe?g|webp)[^\"']*)[\"']", html) + all("background(?:-image)?:\\s*url\\([\"']?([^\"')]+\\.(?:jpe?g|webp))", html)
        for s in (tagged + inline).prefix(24) {
            guard !s.hasPrefix("data:"), s.range(of: "logo|icon|sprite|placeholder|avatar|flag|\\.svg|\\.gif", options: [.regularExpression, .caseInsensitive]) == nil, let u = URL(string: s.replacingOccurrences(of: "&amp;", with: "&").replacingOccurrences(of: " ", with: "%20"), relativeTo: base)?.absoluteString.replacingOccurrences(of: "http://", with: "https://"), !site.photos.contains(u) else { continue }
            site.photos.append(u)
            if site.photos.count == 8 { break }
        }
        if let about, about.count > 45 { site.about = String(about.prefix(600)) }
        let hours = all("\"openingHours\"\\s*:\\s*\\[([^\\]]+)\\]", html).first.map { all("\"([^\"]+)\"", $0) } ?? all("\"openingHours\"\\s*:\\s*\"([^\"]+)\"", html)
        if !hours.isEmpty { site.hours = Array(hours.prefix(7)) }
        if let p = all("\"priceRange\"\\s*:\\s*\"([^\"]{1,24})\"", html).first { site.price = text(p) }
        let links = all("(<a[^>]+href=[\"'][^\"'#]+[\"'][^>]*>.{0,160}?</a>)", html)
        site.menu = links.first { plain(text($0)).range(of: "^(our |the )?(menu|menus|carta|la carte|speisekarte|меню|food menu|cardapio|ementa)( |$)", options: .regularExpression) != nil }.flatMap { all("href=[\"']([^\"']+)[\"']", $0).first }.flatMap { URL(string: $0.replacingOccurrences(of: "&amp;", with: "&"), relativeTo: base)?.absoluteString }
        return site
    }
}

// MARK: - Фото места

/// Откуда снимок. Подпись видна на странице места: человек должен понимать, что именно на фото.
enum Shot { case own, site, street, sky, dish
    var caption: String { switch self { case .own: tr("Фото: Wikimedia Commons", "Photo: Wikimedia Commons"); case .site: tr("Фото с сайта заведения", "Photo from the place’s own site"); case .street: tr("Вид с улицы, Карты Apple", "Street view, Apple Maps"); case .sky: tr("Вид сверху, Карты Apple", "Aerial view, Apple Maps"); case .dish: tr("Фото для примера, снято не здесь", "Sample photo, not taken here") } }
}
@MainActor enum Shots {
    private static var known: [String: (UIImage, Shot)] = [:]
    static func hit(_ id: String) -> (UIImage, Shot)? { known[id] }
    /// Свой снимок, потом сайт заведения. Нет ни того, ни другого: у еды фото блюда, у остального вид на само здание.
    static func find(_ p: Poi) async -> (UIImage, Shot)? {
        if let hit = known[p.id] { return hit }
        // Список и загрузка наперёд могут попросить одно и то же фото: ищем его один раз
        if let now = going[p.id] { return await now.value }
        let task = Task { await search(p) }
        going[p.id] = task
        let r = await task.value
        going[p.id] = nil
        return r
    }
    private static var going: [String: Task<(UIImage, Shot)?, Never>] = [:]
    /// Фото следующих строк грузим заранее, по четыре сразу: к прокрутке они уже готовы.
    static func ahead(_ list: some Sequence<Poi>) async {
        let need = list.filter { known[$0.id] == nil && going[$0.id] == nil }
        for i in stride(from: 0, to: need.count, by: 4) {
            if Task.isCancelled { return }
            await withTaskGroup(of: Void.self) { g in for p in need[i..<min(i + 4, need.count)] { g.addTask { _ = await find(p) } } }
        }
    }
    private static func search(_ p: Poi) async -> (UIImage, Shot)? {
        var out: (UIImage, Shot)?
        if let name = p.photo, !name.isEmpty, let i = await Pictures.load(name, 900) { out = (i, .own) }
        if out == nil, let site = await Sites.shared.of(p.website, name: p.name) { for u in site.photos.prefix(4) { if let i = await Pictures.load(u, 900), good(i) { out = (i, .site); break } } }
        // Кухня известна: пример блюда. Неизвестна: сначала вид с улицы
        if out == nil, p.isFood, p.dishKey != "table" { out = await Pictures.load("dish:" + p.dish, 900).map { ($0, .dish) } }
        if out == nil { out = await view(p, sky: !p.isFood) }
        if out == nil, p.isFood { out = await Pictures.load("dish:" + p.dish, 900).map { ($0, .dish) } }
        if Task.isCancelled && out == nil { return nil }
        if known.count > 160 { known.removeAll() }
        // Без сети запасное фото не запоминаем: с сетью найдётся настоящее
        if let out, out.1 == .own || out.1 == .site || Net.shared.on { known[p.id] = out }
        return out
    }
    /// Пока ищется настоящее фото, показываем вид с карты, чтобы не держать пустой квадрат.
    static func quick(_ p: Poi) async -> UIImage? { p.isFood ? await Pictures.load("dish:" + p.dish, 900) : await view(p, sky: true)?.0 }
    static func good(_ i: UIImage) -> Bool { let w = i.size.width * i.scale, h = i.size.height * i.scale; return max(w, h) >= 420 && w / h < 2.8 && w / h > 0.5 && i.cgImage?.alphaInfo != .premultipliedLast }
    private static func view(_ p: Poi, sky: Bool) async -> (UIImage, Shot)? {
        let c = CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon), size = CGSize(width: 420, height: 300)
        if let scene = try? await MKLookAroundSceneRequest(coordinate: c).scene {
            let o = MKLookAroundSnapshotter.Options()
            o.size = size
            if let s = try? await MKLookAroundSnapshotter(scene: scene, options: o).snapshot { return (s.image, .street) }
        }
        guard sky else { return nil }
        let o = MKMapSnapshotter.Options()
        o.camera = MKMapCamera(lookingAtCenter: c, fromDistance: 420, pitch: 50, heading: 25)
        o.preferredConfiguration = MKImageryMapConfiguration(elevationStyle: .realistic)
        o.size = size
        return (try? await MKMapSnapshotter(options: o).start()).map { ($0.image, .sky) }
    }
}
struct PlacePhoto: View {
    let poi: Poi
    @State private var found: UIImage?
    @State private var early: UIImage?
    @State private var empty = false
    var body: some View {
        Color.fill.overlay { if let i = found ?? Shots.hit(poi.id)?.0 ?? early { Image(uiImage: i).resizable().scaledToFill().transition(.opacity) } else if empty { Image(systemName: poi.isFood ? "fork.knife" : "building.2").font(.title2).foregroundStyle(.secondary) } else { ProgressView() } }
            .clipped().accessibilityHidden(true)
            .task(id: poi.id) { empty = false; let r = await Shots.find(poi)?.0; if Task.isCancelled { return }; withAnimation(.easeOut(duration: 0.2)) { found = r; empty = r == nil } }
            .task(id: poi.id) {
                early = nil
                try? await Task.sleep(for: .seconds(0.4))
                guard !Task.isCancelled, found == nil, Shots.hit(poi.id) == nil else { return }
                let r = await Shots.quick(poi)
                if !Task.isCancelled, found == nil { withAnimation(.easeOut(duration: 0.2)) { early = r } }
            }
    }
}

// MARK: - Карта и дорога

struct Spot: Hashable, Codable { let name: String; let lat: Double; let lon: Double; var at: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: lat, longitude: lon) } }
/// Дорога по карте прямо в приложении: точки по порядку, линия, время и повороты.
struct WayView: View {
    fileprivate static let location = CLLocationManager()
    let title: String, spots: [Spot]
    @State private var car = false
    @State private var fromMe = false
    @State private var legs: [MKRoute] = []
    @State private var busy = true
    @State private var steps = false
    @State private var full = false
    @AppStorage("mapLook") private var look = MapLook.scheme
    @State private var camera = MapCameraPosition.automatic
    private var minutes: Int { Int((legs.reduce(0) { $0 + $1.expectedTravelTime } / 60).rounded(.up)) }
    private var km: Double { legs.reduce(0) { $0 + $1.distance } / 1000 }
    var body: some View {
        Map(position: $camera) {
            ForEach(Array(spots.enumerated()), id: \.offset) { n, s in
                Annotation(s.name, coordinate: s.at) { Text("\(n + 1)").font(.subheadline.bold()).foregroundStyle(.white).frame(width: 30, height: 30).background(Color(hex: "#0077c2"), in: Circle()).overlay(Circle().stroke(.white, lineWidth: 2)).shadow(radius: 2) }
            }
            ForEach(legs, id: \.self) { MapPolyline($0.polyline).stroke(Color(hex: "#0a84ff"), style: StrokeStyle(lineWidth: 6, lineCap: .round, lineJoin: .round)) }
            UserAnnotation()
        }
        .mapStyle(look.style()).mapControls { MapUserLocationButton(); MapCompass(); MapScaleView() }
        .overlay(alignment: .topLeading) { MapTools(look: $look, full: $full) }
        .toolbar(full ? .hidden : .visible, for: .navigationBar, .tabBar)
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 12) {
                if !busy && legs.isEmpty, let last = spots.last { Pointer(to: last) } else { HStack(alignment: .firstTextBaseline) {
                    if busy { ProgressView() } else { Text(duration(max(1, minutes))).font(.title2.bold()).monospacedDigit(); Text("\(km.formatted(.number.precision(.fractionLength(1)).locale(locale))) \(tr("км", "km"))").foregroundStyle(.secondary) }
                    Spacer()
                    if !legs.isEmpty { Button(tr("По шагам", "Steps")) { steps = true }.fontWeight(.medium) }
                } }
                if !full { Picker("", selection: $car) { Text(tr("Пешком", "Walk")).tag(false); Text(tr("На машине", "Drive")).tag(true) }.pickerStyle(.segmented)
                if spots.count <= 2 { Toggle(tr("От меня", "From my location"), isOn: $fromMe) } }
            }.padding(16).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous)).padding(.horizontal, 12).padding(.bottom, 8)
        }
        .screen(title)
        .onChange(of: fromMe) { if fromMe { WayView.location.requestWhenInUseAuthorization() } }
        .task(id: [car, fromMe]) { await build() }
        .sheet(isPresented: $steps) { SheetPage(title: tr("По шагам", "Steps")) { ForEach(Array(legs.enumerated()), id: \.offset) { n, leg in if legs.count > 1 { Heading(spots[n + 1].name) }; Group2 { ForEach(leg.steps.filter { !$0.instructions.isEmpty }, id: \.self) { s in Row(label: s.instructions, value: s.distance < 1000 ? "\(Int(s.distance)) \(tr("м", "m"))" : "\((s.distance / 1000).formatted(.number.precision(.fractionLength(1)).locale(locale))) \(tr("км", "km"))"); Rule() } } } } }
    }
    private func build() async {
        busy = true
        var points = spots.map { MKMapItem(placemark: MKPlacemark(coordinate: $0.at)) }, out: [MKRoute] = []
        if fromMe, let last = points.last { points = [MKMapItem.forCurrentLocation(), last] }
        for (a, b) in zip(points, points.dropFirst()).prefix(9) {
            let r = MKDirections.Request()
            r.source = a
            r.destination = b
            r.transportType = car ? .automobile : .walking
            if let way = try? await MKDirections(request: r).calculate().routes.first { out.append(way) }
            if Task.isCancelled { return }
        }
        legs = out
        busy = false
    }
}
