import SwiftUI
import ImageIO

extension Color {
    static let accent = Color(light: 0x0077C2, dark: 0x43CDFB)
    static let page = Color(light: 0xF3F6F8, dark: 0x000000)
    static let surface = Color(light: 0xFFFFFF, dark: 0x1C1C1E)
    static let fill = Color(light: 0xE8EDF1, dark: 0x2C2C2E)
    static let good = Color(light: 0x14804A, dark: 0x4FD08D)
    static let bad = Color(light: 0xCF2E3A, dark: 0xFF7079)
    static let onAccent = Color(light: 0xFFFFFF, dark: 0x04202C)
    init(light: UInt32, dark: UInt32) { self.init(uiColor: UIColor { UIColor(hex: $0.userInterfaceStyle == .dark ? dark : light) }) }
    init(hex: String) { self.init(uiColor: UIColor(hex: UInt32(hex.replacingOccurrences(of: "#", with: ""), radix: 16) ?? 0x8A9AA5)) }
}
extension UIColor { convenience init(hex: UInt32) { self.init(red: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1) } }

// MARK: - Картинки

/// Картинки уменьшаются до нужного размера вне главного потока, поэтому прокрутка не дёргается.
enum Pictures {
    private static let cache: NSCache<NSString, UIImage> = { let c = NSCache<NSString, UIImage>(); c.totalCostLimit = 80 << 20; return c }()
    /// Предметы маленькие, поэтому читаются сразу, но только один раз.
    static func art(_ name: String) -> UIImage? {
        if let hit = cached("art:" + name, 0) { return hit }
        guard let image = Bundle.main.url(forResource: name, withExtension: "png").flatMap({ decode($0, 1020) }) else { return nil }
        cache.setObject(image, forKey: "art:\(name)@0" as NSString, cost: Int(image.size.width * image.size.height * 4))
        return image
    }
    /// Фото города лежит в приложении, фото места в макете тоже, остальное приходит из сети.
    static func url(_ name: String) -> URL? {
        if name.hasPrefix("dish:") {
            let n = String(name.dropFirst(5)), own = [n, n.dropLast() + "0", n.dropLast() + "1"].lazy.compactMap { Bundle.main.url(forResource: $0, withExtension: "webp", subdirectory: "dish") }.first
            return own ?? DISHES[String(n.dropLast(2))].flatMap { URL(string: "https://commons.wikimedia.org/wiki/Special:FilePath/\(API.escape($0[n.hasSuffix("1") ? 1 : 0]))?width=960") }
        }
        if name.hasPrefix("photo:") { return Bundle.main.url(forResource: String(name.dropFirst(6)), withExtension: nil, subdirectory: "photos") }
        if name.hasPrefix("http") { return URL(string: name) }
        if name.hasPrefix("/") { return API.server.flatMap { URL(string: $0.absoluteString + name) } }
        return Bundle.main.url(forResource: name, withExtension: "webp", subdirectory: "img")
    }
    static func cached(_ name: String, _ size: Int) -> UIImage? { cache.object(forKey: "\(name)@\(size)" as NSString) }
    static func load(_ name: String, _ size: Int) async -> UIImage? {
        if let hit = cached(name, size) { return hit }
        if name.hasPrefix("wd:") {
            guard let real = await Live.photo(String(name.dropFirst(3))), let image = await load(real, size) else { return nil }
            cache.setObject(image, forKey: "\(name)@\(size)" as NSString, cost: Int(image.size.width * image.size.height * 4))
            return image
        }
        guard let url = url(name) else { return nil }
        let image: UIImage?
        if url.isFileURL { image = await Task.detached(priority: .userInitiated) { decode(url, size) }.value } else {
            let data: Data
            if let own = await Task.detached(priority: .userInitiated, operation: { Vault.get(name) }).value { data = own } else {
                guard let (fresh, r) = try? await URLSession.shared.data(for: URLRequest(url: url, timeoutInterval: 15)), (r as? HTTPURLResponse)?.statusCode == 200 else { return nil }
                data = fresh
                Task.detached(priority: .utility) { Vault.put(name, fresh) }
            }
            image = await Task.detached(priority: .userInitiated) { CGImageSourceCreateWithData(data as CFData, nil).flatMap { decode($0, size) } }.value
        }
        if let image { cache.setObject(image, forKey: "\(name)@\(size)" as NSString, cost: Int(image.size.width * image.size.height * 4)) }
        return image
    }
    private static func decode(_ url: URL, _ size: Int) -> UIImage? { CGImageSourceCreateWithURL(url as CFURL, nil).flatMap { decode($0, size) } }
    private static func decode(_ source: CGImageSource, _ size: Int) -> UIImage? {
        let o: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceShouldCacheImmediately: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: size]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, o as CFDictionary).map { UIImage(cgImage: $0) }
    }
}
/// Снимки, которых нет в приложении: берутся с Wikimedia Commons, когда понадобятся.
private let DISHES = ["japanese": ["Tempura_01.jpg", "Bento_box_from_a_grocery_store.jpg"], "fish": ["Fish_stuffed_with_Thai_herbs.jpg", "Fish_stuffed_with_Thai_herbs.jpg"], "khachapuri": ["Old_Tbilisi,_Georgian_khachapuri,_Georgia.jpg", "Khinkali,_Restaurant_Aragvi.jpg"], "table": ["Barbieri_-_ViaSophia25668.jpg", "Barbieri_-_ViaSophia25668.jpg"], "beer": ["Bitburger_Glass.JPG", "Bitburger_Glass.JPG"], "cocktail": ["15-09-26-RalfR-WLC-0084.jpg", "15-09-26-RalfR-WLC-0072.jpg"], "nasi": ["Nasi_Goreng_Kampung_(11967588375).jpg", "Sate_Udang.JPG"], "khorovats": ["Barbecue_Armenian.jpg", "Shashlik.jpg"]]
struct Photo: View {
    let name: String?
    var size = 700
    var icon = "photo"
    @State private var image: UIImage?
    var body: some View {
        Color.fill.overlay {
            if let image = image ?? name.flatMap({ Pictures.cached($0, size) }) { Image(uiImage: image).resizable().scaledToFill() }
            else { Image(systemName: icon).font(.title2).foregroundStyle(.secondary) }
        }
        .clipped().accessibilityHidden(true)
        .task(id: name) { if let name, !name.isEmpty { image = await Pictures.load(name, size) } }
    }
}
// MARK: - Детали экранов

struct Press: ButtonStyle {
    var scale = 0.97
    func makeBody(configuration c: Configuration) -> some View { c.label.scaleEffect(c.isPressed ? scale : 1).opacity(c.isPressed ? 0.9 : 1).animation(.spring(duration: 0.25), value: c.isPressed) }
}
/// Белый блок со строками.
struct Group2<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View { VStack(spacing: 0) { content }.background(Color.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous)).clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous)) }
}
struct Rule: View { var body: some View { Divider().padding(.leading, 16) } }
struct Row: View {
    var icon: String? = nil
    let label: String
    var sub: String? = nil
    var value: String? = nil
    var strong = false
    var chevron = false
    var tint: Color = .primary
    var body: some View {
        HStack(spacing: 12) {
            if let icon { Image(systemName: icon).font(.system(size: 19)).foregroundStyle(tint == .primary ? Color.secondary : tint).frame(width: 26) }
            VStack(alignment: .leading, spacing: 1) { Text(label).foregroundStyle(tint).multilineTextAlignment(.leading); if let sub, !sub.isEmpty { Text(sub).font(.footnote).foregroundStyle(.secondary).lineLimit(2).multilineTextAlignment(.leading) } }
            Spacer(minLength: 8)
            if let value { Text(value).monospacedDigit().fontWeight(strong ? .semibold : .regular).foregroundStyle(strong ? Color.primary : Color.secondary).lineLimit(1).minimumScaleFactor(0.8) }
            if chevron { Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary) }
        }
        .padding(.horizontal, 16).padding(.vertical, 10).frame(minHeight: 52).contentShape(Rectangle())
    }
}
struct RowButton: View {
    var icon: String? = nil
    let label: String
    var sub: String? = nil
    var value: String? = nil
    var chevron = true
    var tint: Color = .primary
    let action: () -> Void
    var body: some View { Button(action: action) { Row(icon: icon, label: label, sub: sub, value: value, chevron: chevron, tint: tint) }.buttonStyle(Press(scale: 0.99)) }
}
struct LinkRow: View { let link: Partner; var body: some View { if let url = URL(string: link.url) { RowButton(label: link.name) { InApp.open(url) } } } }
struct Partners: View {
    let title: String, links: [Partner]
    var body: some View { VStack(alignment: .leading, spacing: 10) { Heading(title); Group2 { ForEach(links, id: \.self) { l in LinkRow(link: l); if l != links.last { Rule() } } } } }
}
struct Heading: View { let text: String; init(_ text: String) { self.text = text }; var body: some View { Text(text).font(.title3.bold()).frame(maxWidth: .infinity, alignment: .leading).accessibilityAddTraits(.isHeader) } }
struct Note: View { let text: String; init(_ text: String) { self.text = text }; var body: some View { Text(text).font(.footnote).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading) } }

/// Главная кнопка: сама показывает ожидание и сообщает об ошибке.
struct BigButton: View {
    @Environment(AppModel.self) private var app
    let title: String
    var soft = false
    var disabled = false
    let action: () async throws -> Void
    @State private var busy = false
    var body: some View {
        Button {
            busy = true
            Task { do { try await action() } catch { app.say(error) }; busy = false }
        } label: {
            ZStack { Text(title).opacity(busy ? 0 : 1); if busy { ProgressView().tint(soft ? Color.primary : Color.onAccent) } }
                .font(.body.weight(.semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, minHeight: 52).padding(.horizontal, 16)
                .foregroundStyle(soft ? Color.primary : Color.onAccent).background(soft ? Color.fill : Color.accent, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        }
        .buttonStyle(Press()).disabled(disabled || busy).opacity(disabled ? 0.45 : 1)
    }
}
struct ChipRow<T: Hashable>: View {
    let options: [(id: T, label: String)]
    let on: (T) -> Bool
    let pick: (T) -> Void
    var body: some View {
        ScrollView(.horizontal) { HStack(spacing: 8) { ForEach(options, id: \.id) { o in
            Button { UISelectionFeedbackGenerator().selectionChanged(); pick(o.id) } label: { Text(o.label).font(.subheadline.weight(.medium)).padding(.horizontal, 14).frame(height: 38).foregroundStyle(on(o.id) ? Color(uiColor: .systemBackground) : Color.primary).background(on(o.id) ? Color.primary : Color.surface, in: Capsule()) }
                .buttonStyle(Press()).accessibilityAddTraits(on(o.id) ? .isSelected : [])
        } } }.scrollIndicators(.hidden).scrollClipDisabled()
    }
}
/// Пометка у цены, которая дана для примера.
struct DemoTag: View { var body: some View { Text(tr("Демо", "Demo")).font(.caption2.weight(.semibold)).foregroundStyle(.secondary).padding(.horizontal, 6).padding(.vertical, 3).background(Color.fill, in: Capsule()).accessibilityLabel(tr("Цена для примера", "Sample price")) } }
/// Квадратная кнопка рядом с главной: сохранить или положить в поездку.
struct SideButton: View {
    let icon: String, label: String, action: () -> Void
    var body: some View { Button { Haptic.tap(); action() } label: { Image(systemName: icon).font(.title3.weight(.medium)).foregroundStyle(Color.accent).contentTransition(.symbolEffect(.replace)).frame(width: 54, height: 52).background(Color.surface, in: RoundedRectangle(cornerRadius: 15, style: .continuous)).shadow(color: .black.opacity(0.06), radius: 6, y: 2) }.buttonStyle(Press(scale: 0.92)).accessibilityLabel(label) }
}
struct Blank: View { let icon: String, title: String; var line = ""; var body: some View { ContentUnavailableView { Label(title, systemImage: icon) } description: { Text(line) } } }
struct Retry: View { let action: () -> Void; var body: some View { ContentUnavailableView { Label(tr("Не загрузилось", "Could not load"), systemImage: "wifi.exclamationmark") } actions: { Button(tr("Повторить", "Try again"), action: action).buttonStyle(.borderedProminent) } } }

/// Загрузка, ошибка и готовые данные одного запроса.
struct Loaded<T: Decodable, Content: View>: View {
    let path: String
    let type: T.Type
    @ViewBuilder let content: (T) -> Content
    @State private var data: T?
    @State private var failed = false
    init(_ path: String, as type: T.Type, @ViewBuilder content: @escaping (T) -> Content) { self.path = path; self.type = type; self.content = content }
    var body: some View {
        ZStack {
            if let data { content(data) } else if failed { Retry { Task { await load() } } } else { ProgressView().controlSize(.large).frame(maxWidth: .infinity, minHeight: 240) }
        }
        .task(id: path) { await load() }
    }
    private func load() async {
        failed = false
        do { data = try await API.get(path, as: T.self) } catch { if !Task.isCancelled { failed = data == nil } }
    }
}
/// Общая прокрутка экрана с фоном и полями.
struct Page<Content: View>: View {
    var gap: CGFloat = 20
    @ViewBuilder let content: Content
    var body: some View { ScrollView { LazyVStack(alignment: .leading, spacing: gap) { content }.padding(.horizontal, 20).padding(.vertical, 12).frame(maxWidth: 680).frame(maxWidth: .infinity) }.background(Color.page).scrollDismissesKeyboard(.interactively) }
}
/// Системная шторка с заголовком и крестиком.
struct SheetPage<Content: View, Foot: View>: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    var tall = false
    @ViewBuilder let content: Content
    @ViewBuilder let foot: Foot
    var body: some View {
        NavigationStack {
            Page(gap: 18) { content }
                .safeAreaInset(edge: .bottom) { foot.padding(.horizontal, 20).padding(.vertical, 10).frame(maxWidth: 680) }
                .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { dismiss() } label: { Image(systemName: "xmark") }.accessibilityLabel(tr("Закрыть", "Close")) } }
        }
        .presentationDetents(tall ? [.large] : [.medium, .large]).presentationDragIndicator(.visible).presentationBackground(Color.page)
    }
}
extension SheetPage where Foot == EmptyView { init(title: String, tall: Bool = false, @ViewBuilder content: () -> Content) { self.init(title: title, tall: tall, content: content, foot: { EmptyView() }) } }
extension View { func screen(_ title: String, large: Bool = false) -> some View { navigationTitle(title).navigationBarTitleDisplayMode(large ? .large : .inline) } }

let CURRENCIES = ["RUB", "USD", "EUR", "KZT", "UZS", "BYN", "GEL", "AMD", "TRY", "AED", "GBP", "UAH", "PLN", "CZK", "CHF", "ILS", "KGS", "AZN", "MDL", "CNY", "JPY", "KRW", "THB", "INR", "CAD", "AUD", "SEK", "NOK"]
