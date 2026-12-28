import SwiftUI

private let TEST = { tr("Тестовый режим, деньги не настоящие", "Test mode. The money is not real, and you cannot pay in shops yet.") }
private let CATEGORIES: [(id: String, icon: String, ru: String, en: String)] = [("food", "fork.knife", "Еда", "Food"), ("stay", "bed.double", "Жильё", "Stay"), ("transport", "car", "Транспорт", "Transport"), ("shopping", "cart", "Покупки", "Shopping"), ("other", "ticket", "Другое", "Other")]
private func category(_ id: String?) -> (id: String, icon: String, ru: String, en: String) { CATEGORIES.first { $0.id == id } ?? CATEGORIES[4] }
/// Число из поля: запятая и точка равноправны, не больше двух знаков после них.
private func amount(_ s: String) -> Double { ((Double(s.replacingOccurrences(of: ",", with: ".")) ?? 0) * 100).rounded() / 100 }

private func art(_ name: String) -> UIImage? { Pictures.art(name) }
/// Золотой чип с контактными площадками.
private struct Chip: View {
    var body: some View {
        RoundedRectangle(cornerRadius: 7, style: .continuous).fill(LinearGradient(colors: [Color(hex: "#f8e3a4"), Color(hex: "#d3a648"), Color(hex: "#f3d88c"), Color(hex: "#b98a33")], startPoint: .topLeading, endPoint: .bottomTrailing))
            .overlay { Path { p in
                p.move(to: CGPoint(x: 0, y: 11)); p.addLine(to: CGPoint(x: 15, y: 11)); p.addLine(to: CGPoint(x: 15, y: 25)); p.addLine(to: CGPoint(x: 0, y: 25))
                p.move(to: CGPoint(x: 46, y: 11)); p.addLine(to: CGPoint(x: 31, y: 11)); p.addLine(to: CGPoint(x: 31, y: 25)); p.addLine(to: CGPoint(x: 46, y: 25))
                p.move(to: CGPoint(x: 15, y: 18)); p.addLine(to: CGPoint(x: 0, y: 18)); p.move(to: CGPoint(x: 31, y: 18)); p.addLine(to: CGPoint(x: 46, y: 18))
                p.move(to: CGPoint(x: 23, y: 0)); p.addLine(to: CGPoint(x: 23, y: 11)); p.move(to: CGPoint(x: 23, y: 25)); p.addLine(to: CGPoint(x: 23, y: 36))
                p.addRoundedRect(in: CGRect(x: 15, y: 11, width: 16, height: 14), cornerSize: CGSize(width: 4, height: 4))
            }.stroke(Color(hex: "#7d5a1c").opacity(0.75), lineWidth: 0.9) }
            .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).stroke(Color(hex: "#fff3cf").opacity(0.8), lineWidth: 0.7)).frame(width: 46, height: 36)
    }
}
struct BankCard: View {
    let wallet: Wallet?, name: String
    private var frozen: Bool { wallet?.frozen == true }
    private var base: some View {
        ZStack {
            LinearGradient(colors: frozen ? [Color(hex: "#69b9e8"), Color(hex: "#2f86c9"), Color(hex: "#1f5fa6")] : [Color(hex: "#19d3fb"), Color(hex: "#02aee6"), Color(hex: "#0081c6")], startPoint: .topLeading, endPoint: .bottomTrailing)
            if let globe = art("globe") { Image(uiImage: globe).resizable().frame(width: 318, height: 318).position(x: 262, y: 118).opacity(frozen ? 0.22 : 0.2) }
            RadialGradient(colors: [.white.opacity(0.34), .white.opacity(0)], center: UnitPoint(x: 0.12, y: 0), startRadius: 0, endRadius: 260)
        }
    }
    private var rim: some View { RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(LinearGradient(colors: [.white.opacity(0.75), .white.opacity(0.08), .black.opacity(0.18)], startPoint: .top, endPoint: .bottom), lineWidth: 1.2) }
    @ViewBuilder private var frost: some View { if frozen, let i = art("frost") { Image(uiImage: i).resizable() } }
    var body: some View {
        let w = wallet
        SpinCard(size: CGSize(width: 340, height: 214), radius: 20, edge: Color(hex: frozen ? "#bfe3f7" : "#0a86bd"), label: frozen ? tr("Карта Tripuxa, заморожена", "Tripuxa card, frozen") : tr("Карта Tripuxa", "Tripuxa card"), hang: frozen ? art("icicles") : nil, token: "\(frozen)|\(name)|\(w?.tail ?? "")|\(Prefs.lang)", front: {
            ZStack {
                base
                VStack(alignment: .leading, spacing: 0) {
                    HStack { Text("Tripuxa").font(.system(size: 22, weight: .heavy)); Spacer(); Image(systemName: "wave.3.right").font(.system(size: 21, weight: .semibold)).opacity(0.9) }
                    Chip().padding(.top, 18)
                    Spacer()
                    if let w { Text("••••  ••••  ••••  \(w.tail)").font(.system(size: 20, weight: .semibold, design: .rounded)).monospacedDigit().tracking(1).shadow(color: .black.opacity(0.28), radius: 0.5, y: 1) }
                    HStack(alignment: .lastTextBaseline) { Text(name.isEmpty ? tr("Дорожная карта", "Travel card") : name).lineLimit(1); Spacer(); Text(tr("тестовая", "test card")) }.font(.system(size: 13, weight: .medium)).opacity(0.92).padding(.top, 9)
                }.padding(.horizontal, 22).padding(.vertical, 19).foregroundStyle(.white)
                frost
                rim
            }
        }, back: {
            ZStack(alignment: .topLeading) {
                base
                LinearGradient(colors: [Color(white: 0.07), Color(white: 0.2), Color(white: 0.09)], startPoint: .top, endPoint: .bottom).frame(height: 42).offset(y: 24)
                VStack(alignment: .leading, spacing: 0) {
                    Spacer().frame(height: 82)
                    HStack(spacing: 0) { Color.white.opacity(0.92).overlay { VStack(spacing: 5) { ForEach(0..<5, id: \.self) { _ in Color(hex: "#9ed8f0").opacity(0.55).frame(height: 1.5) } } }.frame(width: 210, height: 36); Text("•••").font(.system(size: 16, weight: .bold)).foregroundStyle(Color(white: 0.15)).frame(width: 52, height: 36).background(.white) }
                    Spacer()
                    Text(tr("Тестовая карта. Настоящих денег на ней нет.", "Test card. It holds no real money.")).font(.system(size: 13, weight: .medium)).foregroundStyle(.white)
                }.padding(.horizontal, 20).padding(.bottom, 20)
                frost
                rim
            }
        }).frame(height: frozen ? 318 : 250).frame(maxWidth: .infinity)
    }
}

struct WalletView: View {
    @Environment(AppModel.self) private var app
    enum Sheet: String, Identifiable { case topup, pay, swap, month, offers, convert, limit, ops; var id: String { rawValue } }
    @State private var sheet: Sheet?
    @State private var op: WalletOp?
    @State private var opening = "RUB"
    var body: some View {
        Page(gap: 20) { if let s = app.wallet { if let w = s.wallet { opened(s, w) } else { closed(s) } } else { ProgressView().controlSize(.large).frame(maxWidth: .infinity, minHeight: 300) } }
            .screen(tr("Кошелёк", "Wallet"), large: true)
            .task { await app.loadWallet() }
            .tour("pay") { sheet = .pay }.tour("topup") { sheet = .topup }.tour("swap") { sheet = .swap }.tour("frozen") { freeze(true) }.tour("op") { op = app.wallet?.ops.first { $0.local != nil } }
            .refreshable { await app.loadWallet() }
            .sheet(item: $sheet) { which in if let s = app.wallet, let w = s.wallet { switch which {
                case .topup: TopUpSheet(w: w)
                case .pay: PaySheet(w: w, offers: s.offers)
                case .swap: SwapSheet(w: w)
                case .convert: ConvertSheet(main: w.main)
                case .limit: LimitSheet(w: w)
                case .month: MonthSheet(w: w)
                case .offers: OffersSheet(offers: s.offers)
                case .ops: OpsSheet(ops: s.ops)
            } } }
            .sheet(item: $op) { OpSheet(op: $0) }
    }
    @ViewBuilder private func opened(_ s: WalletState, _ w: Wallet) -> some View {
        Note(TEST())
        VStack(alignment: .leading, spacing: 2) { Text(cash(w.total, w.main)).font(.system(size: 40, weight: .bold)).monospacedDigit().contentTransition(.numericText()); if w.frozen { Label(tr("Карта заморожена", "The card is frozen"), systemImage: "snowflake").foregroundStyle(Color.accent) } }
        BankCard(wallet: w, name: app.me?.name ?? "")
        HStack(alignment: .top, spacing: 0) {
            act("plus", tr("Пополнить", "Top up")) { sheet = .topup }
            act("creditcard", tr("Оплатить", "Pay")) { if w.frozen { app.say(errorText(APIError(code: "card_frozen"))); Haptic.bad() } else { sheet = .pay } }
            act("arrow.up.arrow.down", tr("Обменять", "Exchange")) { sheet = .swap }
            act("snowflake", w.frozen ? tr("Разморозить", "Unfreeze") : tr("Заморозить", "Freeze"), on: w.frozen) { freeze(!w.frozen) }
        }
        if w.pockets.count > 1 { VStack(alignment: .leading, spacing: 10) { Heading(tr("Счета", "Accounts")); Group2 { ForEach(w.pockets, id: \.self) { p in Row(label: currencyName(p.currency), value: cash(p.balance, p.currency), strong: true); if p != w.pockets.last { Rule() } } } } }
        Group2 {
            RowButton(icon: "chart.bar", label: tr("Траты за месяц", "Spent this month"), value: cash(w.month.spent, w.main)) { sheet = .month }; Rule()
            RowButton(icon: "gauge.with.needle", label: tr("Лимит на день", "Daily limit"), value: w.dayLimit.map { cash($0, w.main) } ?? tr("Без лимита", "No limit")) { sheet = .limit }; Rule()
            if let best = s.offers.map(\.percent).max() { RowButton(icon: "percent", label: tr("Скидки по карте", "Card discounts"), value: tr("до \(Int(best))%", "up to \(Int(best))%")) { sheet = .offers }; Rule() }
            RowButton(icon: "globe", label: tr("Где работает моя карта", "Where my card works"), value: PayCard.of(app.card).name) { app.open(.cards) }; Rule()
            RowButton(icon: "coloncurrencysign.arrow.circlepath", label: tr("Перевести цену", "Convert a price")) { sheet = .convert }
        }
        HStack { Heading(tr("Операции", "Activity")); if s.ops.count > 6 { Button(tr("Все", "All")) { sheet = .ops }.fontWeight(.medium) } }
        if s.ops.isEmpty { Blank(icon: "creditcard", title: tr("Операций пока нет", "No activity yet"), line: tr("Пополните карту и попробуйте оплатить покупку в другой валюте.", "Top up the card and try paying in another currency.")) } else { OpList(ops: Array(s.ops.prefix(6))) { op = $0 } }
    }
    private func act(_ icon: String, _ label: String, on: Bool = false, _ run: @escaping () -> Void) -> some View {
        Button { Haptic.tap(); run() } label: { VStack(spacing: 7) { Image(systemName: icon).font(.system(size: 21, weight: .medium)).foregroundStyle(on ? Color.onAccent : Color.accent).frame(width: 54, height: 54).background(on ? Color.accent : Color.surface, in: Circle()); Text(label).font(.footnote.weight(.medium)).foregroundStyle(Color.primary).lineLimit(1).minimumScaleFactor(0.75) }.frame(maxWidth: .infinity) }.buttonStyle(Press(scale: 0.93))
    }
    private func freeze(_ on: Bool) { Task { do { let next = try await API.call("PATCH", "/wallet", ["frozen": on], as: WalletState.self); withAnimation(.spring(duration: 0.55)) { app.wallet = next }; Haptic.good(); AccessibilityNotification.Announcement(on ? tr("Карта заморожена. Оплата не пройдёт.", "The card is frozen. Payments will not go through.") : tr("Карта снова работает", "The card works again")).post() } catch { app.say(error) } } }
    @ViewBuilder private func closed(_ s: WalletState) -> some View {
        BankCard(wallet: nil, name: "")
        VStack(spacing: 8) { Text(tr("Одна карта на все поездки", "One card for every trip")).font(.title2.bold()); Text(s.mode == "soon" ? tr("Карту выпустит банк-партнёр. Пока она не готова, можно встать в список ожидания.", "A partner bank will issue the card. It is not ready yet, but you can join the waiting list.") : tr("Пополняйте в своей валюте, платите в местной и сразу видите, сколько ушло на поездку.", "Top up in your currency, pay in the local one and see what each trip costs.")).foregroundStyle(.secondary) }.multilineTextAlignment(.center).frame(maxWidth: .infinity)
        if API.live && app.me?.email == nil { BigButton(title: tr("Войти или создать аккаунт", "Sign in or create an account")) { app.tab = .profile } }
        else if s.mode == "soon" { if s.waiting { Row(icon: "checkmark.circle", label: tr("Вы в списке ожидания", "You are on the waiting list")) } else { BigButton(title: tr("Встать в список", "Join the list")) { try await app.wallet("POST", "/wait", [:]) } } }
        else { Group2 { Picker("", selection: $opening) { ForEach(CURRENCIES, id: \.self) { Text(currencyName($0)).tag($0) } }.pickerRow(tr("Основная валюта", "Main currency")) }.onAppear { opening = app.currency }; BigButton(title: tr("Открыть тестовую карту", "Open a test card")) { try await app.wallet("POST", "", ["currency": opening]) }; Note(TEST()) }
    }
}
extension AppModel { func wallet(_ method: String, _ path: String, _ body: JSON) async throws { wallet = try await API.call(method, "/wallet\(path)", body, as: WalletState.self) } }

// MARK: - Операции

extension WalletOp {
    var day: String { Day.iso(Day.moment(at)) }
    var icon: String { kind == "pay" ? Tripuxa.category(category).icon : kind == "swap" ? "arrow.up.arrow.down" : "plus" }
    var name: String { kind == "pay" ? title : kind == "swap" ? tr("Обмен валюты", "Currency exchange") : tr("Пополнение", "Top-up") }
}
private func category(of op: WalletOp) -> String { let c = category(op.category); return trText(c.ru, c.en) }
private func dayLabel(_ d: String) -> String { d == Day.today ? tr("Сегодня", "Today") : d == Day.add(Day.today, -1) ? tr("Вчера", "Yesterday") : Day.date(d).formatted(.dateTime.day().month(.wide).locale(locale)) }
private struct OpList: View {
    let ops: [WalletOp], open: (WalletOp) -> Void
    var body: some View {
        let days = ops.map(\.day).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        ForEach(days, id: \.self) { d in
            let list = ops.filter { $0.day == d }
            VStack(alignment: .leading, spacing: 6) { Text(dayLabel(d)).font(.footnote).foregroundStyle(.secondary).padding(.leading, 16); Group2 { ForEach(list) { o in Button { open(o) } label: { OpRow(op: o) }.buttonStyle(Press(scale: 0.99)); if o != list.last { Rule() } } } }
        }
    }
}
private struct OpRow: View {
    let op: WalletOp
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: op.icon).font(.system(size: 18)).foregroundStyle(.secondary).frame(width: 26)
            VStack(alignment: .leading, spacing: 1) { Text(op.name).lineLimit(1); let sub = [op.trip?.title, op.discount > 0 ? tr("Скидка \(cash(op.discount, op.currency))", "Discount \(cash(op.discount, op.currency))") : nil].compactMap { $0 }.joined(separator: ", "); if !sub.isEmpty { Text(sub).font(.footnote).foregroundStyle(.secondary).lineLimit(1) } }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 1) { Text(cash(op.amount, op.currency, sign: true)).fontWeight(.semibold).foregroundStyle(op.amount > 0 ? Color.good : Color.primary); if let l = op.local { Text(cash(l.amount, l.currency)).font(.footnote).foregroundStyle(.secondary) } }.monospacedDigit().lineLimit(1)
        }.foregroundStyle(Color.primary).padding(.horizontal, 16).padding(.vertical, 9).frame(minHeight: 56).contentShape(Rectangle())
    }
}
private struct OpsSheet: View {
    let ops: [WalletOp]
    @State private var kind = "all"
    @State private var op: WalletOp?
    var body: some View {
        let list = ops.filter { kind == "all" || $0.kind == kind }
        SheetPage(title: tr("Операции", "Activity"), tall: true) {
            ChipRow(options: [(id: "all", label: tr("Все", "All")), (id: "pay", label: tr("Покупки", "Purchases")), (id: "topup", label: tr("Пополнения", "Top-ups")), (id: "swap", label: tr("Обмен", "Exchange"))], on: { $0 == kind }) { kind = $0 }
            if list.isEmpty { Blank(icon: "creditcard", title: tr("Операций пока нет", "No activity yet")) } else { OpList(ops: list) { op = $0 } }
        }.sheet(item: $op) { OpSheet(op: $0) }
    }
}
private func perUnit(_ a: Double, _ from: String, _ b: Double, _ to: String) -> String {
    guard a > 0, b > 0 else { return "" }
    let r = b / a, flip = r < 0.1, v = flip ? 1 / r : r
    return "1 \(flip ? to : from) = \(v.formatted(.number.precision(.fractionLength(0...(v < 10 ? 4 : 2))).locale(locale))) \(flip ? from : to)"
}
private struct OpSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let op: WalletOp
    var body: some View {
        SheetPage(title: op.name) {
            Text(cash(op.amount, op.currency, sign: true)).font(.system(size: 40, weight: .bold)).monospacedDigit().foregroundStyle(op.amount > 0 ? Color.good : Color.primary).frame(maxWidth: .infinity)
            Group2 {
                Row(label: tr("Когда", "When"), value: "\(dayLabel(op.day)), \(Day.moment(op.at).formatted(.dateTime.hour().minute().locale(locale)))")
                if op.category != nil { Rule(); Row(label: tr("Категория", "Category"), value: category(of: op)) }
                if let l = op.local { Rule(); Row(label: op.kind == "pay" ? tr("Цена на месте", "Local price") : op.amount > 0 ? tr("Отдали", "You gave") : tr("Получили", "You got"), value: cash(l.amount, l.currency)); Rule(); Row(label: tr("Курс", "Rate"), value: perUnit(l.amount, l.currency, abs(op.amount) + op.discount, op.currency)) }
                if op.discount > 0 { Rule(); Row(label: tr("Скидка", "Discount"), value: cash(op.discount, op.currency)) }
                if let t = op.trip { Rule(); RowButton(label: tr("Поездка", "Trip"), value: t.title) { dismiss(); app.openTrip(t.id) } }
            }
        }
    }
}
private struct MonthSheet: View {
    let w: Wallet
    var body: some View {
        SheetPage(title: tr("Траты за месяц", "Spent this month")) {
            if w.month.by.isEmpty { Blank(icon: "creditcard", title: tr("Покупок пока нет", "No purchases yet")) } else {
                Text(cash(w.month.spent, w.main)).font(.system(size: 40, weight: .bold)).monospacedDigit().frame(maxWidth: .infinity)
                Group2 { ForEach(w.month.by, id: \.self) { b in let c = category(b.category); Row(icon: c.icon, label: trText(c.ru, c.en), value: cash(b.amount, w.main)); if b != w.month.by.last { Rule() } } }
                if w.month.saved > 0 { Group2 { Row(icon: "percent", label: tr("Сэкономлено на скидках", "Saved with discounts"), value: cash(w.month.saved, w.main)) } }
            }
        }
    }
}
private struct OffersSheet: View {
    let offers: [DiscountOffer]
    var body: some View { SheetPage(title: tr("Скидки по карте", "Card discounts")) { Group2 { ForEach(offers, id: \.self) { o in let c = category(o.category); Row(icon: c.icon, label: trText(c.ru, c.en), value: "\(Int(o.percent))%", strong: true); if o != offers.last { Rule() } } }; Note(tr("Примеры: договоров с партнёрами пока нет", "These are examples. There are no partner deals yet, so discounts apply to test purchases only.")) } }
}

// MARK: - Действия

/// Крупная сумма с выбором валюты. Клавиатура открывается сразу.
private struct AmountField: View {
    @Binding var text: String
    @Binding var currency: String
    var list: [String] = []
    var note = ""
    var bad = false
    @FocusState private var focus: Bool
    var body: some View {
        VStack(spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                TextField("0", text: $text).font(.system(size: 48, weight: .bold)).monospacedDigit().keyboardType(.decimalPad).multilineTextAlignment(.trailing).fixedSize().focused($focus)
                    .onChange(of: text) { _, v in let c = clean(v); if c != v { text = c } }
                if list.count > 1 { Menu { Picker("", selection: $currency) { ForEach(list, id: \.self) { Text("\($0), \(currencyName($0))").tag($0) } } } label: { HStack(spacing: 3) { Text(currency); Image(systemName: "chevron.down").font(.caption.bold()) }.font(.title2.weight(.semibold)).foregroundStyle(Color.accent) } } else { Text(currency).font(.title2.weight(.semibold)).foregroundStyle(.secondary) }
            }.frame(maxWidth: .infinity).contentShape(Rectangle()).onTapGesture { focus = true }
            if !note.isEmpty { Text(note).font(.subheadline).monospacedDigit().multilineTextAlignment(.center).foregroundStyle(bad ? Color.bad : Color.secondary).contentTransition(.numericText()) }
        }.padding(.vertical, 12).task { try? await Task.sleep(for: .milliseconds(350)); focus = true }
    }
    private func clean(_ s: String) -> String {
        var out = "", dot = false, after = 0
        for c in s where out.count < 11 { if c.isASCII && c.isNumber { if dot { if after == 2 { continue }; after += 1 }; out.append(c) } else if (c == "," || c == ".") && !dot && !out.isEmpty { dot = true; out.append(",") } }
        return out
    }
}
/// Повтор того же запроса после обрыва связи идёт с тем же ключом, поэтому деньги не спишутся дважды.
@MainActor private final class Once: ObservableObject {
    private var of = "", key = ""
    func body(_ b: JSON) -> JSON { let s = b.keys.sorted().map { "\($0)=\(b[$0]!)" }.joined(separator: "&"); if s != of { of = s; key = UUID().uuidString }; var b = b; b["key"] = key; return b }
}
@MainActor private func codes(_ app: AppModel, _ first: [String]) -> [String] { (first + CURRENCIES + app.rates.keys.sorted()).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }.filter { app.rates.isEmpty || app.rates[$0] != nil } }
@MainActor func convert(_ app: AppModel, _ n: Double, _ from: String, _ to: String) -> Double? { if from == to { return n }; guard let a = app.rates[from], let b = app.rates[to] else { return nil }; return n / a * b }
private let NO_RATES = { tr("Курс сейчас недоступен. Попробуйте позже.", "Rates are unavailable right now. Try again later.") }
private let MID = { UserDefaults.standard.object(forKey: "ratesAt") != nil || API.live ? tr("Среднерыночный курс, обновляется раз в день. У банка он будет немного другим.", "Mid-market rate, updated daily. A bank’s rate will differ slightly.") : tr("Нет связи, поэтому курс примерный.", "You are offline, so rates are approximate.") }

private struct TopUpSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let w: Wallet
    @State private var text = ""
    @StateObject private var once = Once()
    private var quick: [Double] { guard let unit = app.rates[w.main] else { return [] }; return [10.0, 50, 100].map { usd in let v = usd * unit, p = pow(10, floor(log10(v))); return [1.0, 2, 5, 10].map { $0 * p }.min { abs($0 - v) < abs($1 - v) }! } }
    var body: some View {
        let n = amount(text)
        SheetPage(title: tr("Пополнить", "Top up")) {
            AmountField(text: $text, currency: .constant(w.main))
            HStack(spacing: 8) { ForEach(quick, id: \.self) { v in Button(money(v, w.main)) { Haptic.tap(); text = String(Int(v)) }.font(.subheadline.weight(.medium)).padding(.horizontal, 14).frame(height: 38).background(Color.fill, in: Capsule()).buttonStyle(Press()) } }.frame(maxWidth: .infinity)
            Note(TEST())
        } foot: { BigButton(title: n > 0 ? tr("Пополнить на \(cash(n, w.main))", "Top up \(cash(n, w.main))") : tr("Пополнить", "Top up"), disabled: n <= 0) { try await app.wallet("POST", "/topup", once.body(["amount": n])); Haptic.good(); dismiss(); app.say(tr("Карта пополнена на \(cash(n, w.main))", "Topped up by \(cash(n, w.main))")) } }
    }
}
private struct PaySheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let w: Wallet, offers: [DiscountOffer]
    @State private var text = ""
    @State private var currency = ""
    @State private var title = ""
    @State private var kind = "food"
    @State private var tripId = ""
    @StateObject private var once = Once()
    private struct Price { let currency: String, sum: Double, off: Double }
    /// Тот же расчёт, что на сервере: сначала счёт в валюте покупки, если денег хватает, иначе основной по курсу.
    private func quote(_ n: Double) -> Price? {
        let percent = offers.first { $0.category == kind }?.percent ?? 0
        func price(_ to: String) -> Price? { guard let v = convert(app, n, currency, to) else { return nil }; let full = max(1, (v * 100).rounded()), off = floor(full * percent / 100); return Price(currency: to, sum: (full - off) / 100, off: off / 100) }
        guard n > 0 else { return nil }
        if let pocket = w.pockets.first(where: { $0.currency == currency }), let p = price(currency), p.sum <= pocket.balance { return p }
        return price(w.main)
    }
    var body: some View {
        let n = amount(text), cost = quote(n), left = w.pockets.first { $0.currency == cost?.currency }?.balance ?? 0, short = (cost?.sum ?? 0) > left
        let note = n > 0 && cost == nil ? NO_RATES() : cost == nil ? tr("Доступно \(cash(w.total, w.main))", "\(cash(w.total, w.main)) available") : short ? tr("Не хватает денег, на счёте \(cash(left, cost!.currency))", "Not enough money: \(cash(left, cost!.currency))") : tr("Спишется ", "You pay ") + cash(cost!.sum, cost!.currency) + (cost!.off > 0 ? tr(", скидка ", ", discount ") + cash(cost!.off, cost!.currency) : "")
        SheetPage(title: tr("Пробная покупка", "Test purchase"), tall: true) {
            AmountField(text: $text, currency: $currency, list: codes(app, [w.main, currencyOf(trip?.place.cc)].compactMap { $0 }), note: note, bad: short)
            ChipRow(options: CATEGORIES.map { (id: $0.id, label: trText($0.ru, $0.en)) }, on: { $0 == kind }) { kind = $0 }
            Group2 {
                TextField(tr("Что покупаете: ужин, музей, такси", "What you are buying: dinner, taxi"), text: $title).padding(.horizontal, 16).frame(minHeight: 52)
                if !app.trips.isEmpty { Rule(); Picker("", selection: $tripId) { Text(tr("Не записывать", "Do not add")).tag(""); ForEach(app.trips) { Text($0.title).tag($0.id) } }.pickerRow(tr("Записать в поездку", "Add to a trip")) }
            }
            Note(TEST())
        } foot: { BigButton(title: cost.map { tr("Оплатить \(cash($0.sum, $0.currency))", "Pay \(cash($0.sum, $0.currency))") } ?? tr("Оплатить", "Pay"), disabled: cost == nil || short || title.trimmingCharacters(in: .whitespaces).isEmpty) {
            var body: JSON = ["amount": n, "currency": currency, "title": title.trimmingCharacters(in: .whitespaces), "category": kind]
            if !tripId.isEmpty { body["tripId"] = tripId }
            try await app.wallet("POST", "/pay", once.body(body))
            Haptic.good(); dismiss()
            if let cost { app.say(tr("Оплачено: \(cash(cost.sum, cost.currency))", "Paid: \(cash(cost.sum, cost.currency))")) }
            if !tripId.isEmpty { await app.loadTrips() }
        } }
        .onAppear { guard currency.isEmpty else { return }; tripId = app.currentTrip?.id ?? ""; let local = currencyOf(app.currentTrip?.place.cc); currency = local.flatMap { app.rates[$0] != nil ? $0 : nil } ?? w.main }
    }
    private var trip: Trip? { app.trips.first { $0.id == tripId } ?? app.nextTrip }
}
private struct SwapSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let w: Wallet
    @State private var text = ""
    @State private var from = ""
    @State private var to = ""
    @StateObject private var once = Once()
    var body: some View {
        let n = amount(text), have = w.pockets.first { $0.currency == from }?.balance ?? 0, get = convert(app, n, from, to).map { floor($0 * 100 + 1e-6) / 100 }
        SheetPage(title: tr("Обменять", "Exchange"), tall: true) {
            AmountField(text: $text, currency: $from, list: w.pockets.map(\.currency), note: tr("Доступно \(from.isEmpty ? "" : cash(have, from))", "\(from.isEmpty ? "" : cash(have, from)) available"), bad: n > have)
            Group2 {
                Picker("", selection: $to) { ForEach(codes(app, [w.main]).filter { $0 != from }, id: \.self) { Text("\($0), \(currencyName($0))").tag($0) } }.pickerRow(tr("Получаете", "You get")); Rule()
                if let get, let one = convert(app, 1, from, to) { Row(label: get > 0 ? cash(get, to) : tr("Курс", "Rate"), value: perUnit(1, from, one, to)) } else { Row(icon: "info.circle", label: NO_RATES()) }
            }
            Note(MID())
        } foot: { BigButton(title: tr("Обменять", "Exchange"), disabled: (get ?? 0) <= 0 || n > have || from == to) { try await app.wallet("POST", "/swap", once.body(["amount": n, "from": from, "to": to])); Haptic.good(); dismiss(); app.say(tr("Обмен выполнен", "Exchange done")) } }
        .onAppear { guard from.isEmpty else { return }; from = w.main; let c = currencyOf(app.nextTrip?.place.cc); to = c.flatMap { app.rates[$0] != nil && $0 != w.main ? $0 : nil } ?? (w.main == "EUR" ? "USD" : "EUR") }
        .onChange(of: from) { old, new in if new == to { to = old } }
    }
}
struct ConvertSheet: View {
    @Environment(AppModel.self) private var app
    let main: String
    @State private var text = "100"
    @State private var from = ""
    @State private var to = ""
    var body: some View {
        let result = convert(app, amount(text), from, to)
        SheetPage(title: tr("Перевести цену", "Convert a price"), tall: true) {
            AmountField(text: $text, currency: $from, list: codes(app, [main]), note: convert(app, 1, from, to).map { perUnit(1, from, $0, to) } ?? NO_RATES())
            if let result, !to.isEmpty { Text(cash((result * 100).rounded() / 100, to)).font(.system(size: 40, weight: .bold)).monospacedDigit().contentTransition(.numericText()).frame(maxWidth: .infinity) }
            Group2 { Picker("", selection: $to) { ForEach(codes(app, [main]), id: \.self) { Text("\($0), \(currencyName($0))").tag($0) } }.pickerRow(tr("В валюту", "To")); Rule(); RowButton(icon: "arrow.up.arrow.down", label: tr("Поменять местами", "Swap"), chevron: false) { Haptic.tap(); swap(&from, &to) } }
            Note(MID())
        }
        .onAppear { guard from.isEmpty else { return }; to = main; let c = currencyOf(app.nextTrip?.place.cc); from = c.flatMap { app.rates[$0] != nil && $0 != main ? $0 : nil } ?? (main == "EUR" ? "USD" : "EUR") }
    }
}
private struct LimitSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let w: Wallet
    @State private var text = ""
    var body: some View {
        SheetPage(title: tr("Лимит на день", "Daily limit")) {
            AmountField(text: $text, currency: .constant(w.main), note: tr("Сегодня потрачено \(cash(w.spentToday, w.main)). День начинается заново в 00:00 по UTC.", "Spent today: \(cash(w.spentToday, w.main)). The day resets at 00:00 UTC."))
            if w.dayLimit != nil { BigButton(title: tr("Снять лимит", "Remove the limit"), soft: true) { try await app.wallet("PATCH", "", ["dayLimit": NSNull()]); dismiss() } }
        } foot: { BigButton(title: tr("Сохранить", "Save"), disabled: text.isEmpty) { try await app.wallet("PATCH", "", ["dayLimit": amount(text)]); Haptic.good(); dismiss() } }
        .onAppear { if let l = w.dayLimit { text = l == l.rounded() ? String(Int(l)) : String(l).replacingOccurrences(of: ".", with: ",") } }
    }
}

/// Валюта страны по её коду: та же таблица, что на сайте.
func currencyOf(_ cc: String?) -> String? { cc.flatMap { BY_COUNTRY[$0] } }
private let BY_COUNTRY: [String: String] = Dictionary(uniqueKeysWithValues: CURRENCY_TABLE.split(separator: "|").flatMap { x -> [(String, String)] in let p = x.split(separator: ":"); return p[1].split(separator: " ").map { (String($0), String(p[0])) } })
private let CURRENCY_TABLE = "EUR:AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK|USD:US EC SV PA PR TL|RUB:RU|KZT:KZ|UZS:UZ|BYN:BY|GEL:GE|AMD:AM|TRY:TR|AED:AE|GBP:GB|AZN:AZ|KGS:KG|TJS:TJ|TMT:TM|MDL:MD|UAH:UA|MNT:MN|CNY:CN|JPY:JP|KRW:KR|THB:TH|VND:VN|IDR:ID|MYR:MY|SGD:SG|PHP:PH|KHR:KH|LAK:LA|MMK:MM|INR:IN|LKR:LK|NPR:NP|MVR:MV|BDT:BD|PKR:PK|BTN:BT|HKD:HK|MOP:MO|TWD:TW|BND:BN|ILS:IL|JOD:JO|LBP:LB|SAR:SA|QAR:QA|OMR:OM|BHD:BH|KWD:KW|IQD:IQ|IRR:IR|EGP:EG|MAD:MA|TND:TN|DZD:DZ|LYD:LY|ZAR:ZA|NAD:NA|BWP:BW|KES:KE|TZS:TZ|UGX:UG|RWF:RW|ETB:ET|NGN:NG|GHS:GH|MUR:MU|SCR:SC|MGA:MG|ZMW:ZM|MZN:MZ|AOA:AO|CVE:CV|GMD:GM|XOF:SN CI ML BF BJ TG NE GW|XAF:CM GA CG TD CF GQ|CHF:CH LI|NOK:NO|SEK:SE|DKK:DK FO GL|ISK:IS|PLN:PL|CZK:CZ|HUF:HU|RON:RO|RSD:RS|MKD:MK|ALL:AL|BAM:BA|CAD:CA|MXN:MX|CUP:CU|DOP:DO|JMD:JM|BSD:BS|BBD:BB|TTD:TT|CRC:CR|GTQ:GT|HNL:HN|NIO:NI|BZD:BZ|HTG:HT|BRL:BR|ARS:AR|CLP:CL|PEN:PE|COP:CO|BOB:BO|UYU:UY|PYG:PY|AUD:AU KI NR TV|NZD:NZ CK|FJD:FJ|PGK:PG|WST:WS|TOP:TO|VUV:VU|XPF:PF NC|ANG:CW SX|AWG:AW|XCD:AG DM GD KN LC VC"
