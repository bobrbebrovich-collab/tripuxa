import SwiftUI
import WebKit

// MARK: - Страницы внутри приложения

/// Сайты открываются прямо в Tripuxa. Закрыли страницу и остались там же, где были.
@MainActor enum InApp {
    static func open(_ url: URL, closed: @escaping () -> Void = {}) {
        guard Net.shared.on else { NotificationCenter.default.post(name: .init("tripuxa.offline"), object: nil); return }
        guard url.scheme?.hasPrefix("http") == true, var top = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController else { UIApplication.shared.open(url); return }
        while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
        let page = WebPage(url: url)
        page.closed = closed
        let nav = UINavigationController(rootViewController: page)
        nav.modalPresentationStyle = .fullScreen
        nav.isToolbarHidden = false
        nav.view.tintColor = UIColor(Color.accent)
        nav.overrideUserInterfaceStyle = top.traitCollection.userInterfaceStyle
        top.present(nav, animated: true)
    }
}

/// Страница сайта: сверху название и адрес, снизу «назад», «вперёд» и «обновить».
final class WebPage: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var closed: () -> Void = {}
    private let web: WKWebView
    private let start: URL?
    private let name = UILabel(), host = UILabel(), bar = UIProgressView(progressViewStyle: .bar)
    private var watch: [NSKeyValueObservation] = [], files: [ObjectIdentifier: URL] = [:]
    private lazy var back = UIBarButtonItem(image: UIImage(systemName: "chevron.left"), primaryAction: UIAction { [weak self] _ in self?.goBack() })
    private lazy var forward = UIBarButtonItem(image: UIImage(systemName: "chevron.right"), primaryAction: UIAction { [weak self] _ in _ = self?.web.goForward() })
    private lazy var again = UIBarButtonItem(image: UIImage(systemName: "arrow.clockwise"), primaryAction: UIAction { [weak self] _ in self?.reload() })

    init(url: URL?, config: WKWebViewConfiguration? = nil) {
        let c = config ?? WKWebViewConfiguration()
        if config == nil { c.allowsInlineMediaPlayback = true }
        web = WKWebView(frame: .zero, configuration: c)
        start = url
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(Color.page)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.underPageBackgroundColor = UIColor(Color.page)
        for v in [web, bar] as [UIView] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
        bar.progressTintColor = UIColor(Color.accent)
        bar.trackTintColor = .clear
        NSLayoutConstraint.activate([
            // Сайт целиком между панелями: иначе они закрывают его кнопки
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor), web.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor), bar.leadingAnchor.constraint(equalTo: view.leadingAnchor), bar.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        name.font = .preferredFont(forTextStyle: .subheadline).bold
        host.font = .preferredFont(forTextStyle: .caption2)
        host.textColor = .secondaryLabel
        for l in [name, host] { l.textAlignment = .center; l.lineBreakMode = .byTruncatingTail }
        let title = UIStackView(arrangedSubviews: [name, host])
        title.axis = .vertical
        navigationItem.titleView = title
        navigationItem.hidesBackButton = true
        let close = UIBarButtonItem(image: UIImage(systemName: "xmark"), primaryAction: UIAction { [weak self] _ in self?.close() })
        close.accessibilityLabel = tr("Закрыть", "Close")
        navigationItem.leftBarButtonItem = close
        let more = UIBarButtonItem(image: UIImage(systemName: "ellipsis"), menu: UIMenu(children: [
            UIAction(title: tr("Поделиться", "Share"), image: UIImage(systemName: "square.and.arrow.up")) { [weak self] _ in if let u = self?.web.url { self?.share(u) } },
            UIAction(title: tr("Скопировать ссылку", "Copy link"), image: UIImage(systemName: "link")) { [weak self] _ in UIPasteboard.general.url = self?.web.url },
            UIAction(title: tr("Открыть в браузере", "Open in browser"), image: UIImage(systemName: "safari")) { [weak self] _ in if let u = self?.web.url ?? self?.start { UIApplication.shared.open(u) } }
        ]))
        more.accessibilityLabel = tr("Ещё", "More")
        navigationItem.rightBarButtonItem = more
        back.accessibilityLabel = tr("Назад", "Back")
        forward.accessibilityLabel = tr("Вперёд", "Forward")
        again.accessibilityLabel = tr("Обновить", "Reload")
        toolbarItems = [back, .fixedSpace(24), forward, .flexibleSpace(), again]
        watch = [
            web.observe(\.estimatedProgress) { [weak self] _, _ in MainActor.assumeIsolated { self?.refresh() } },
            web.observe(\.isLoading) { [weak self] _, _ in MainActor.assumeIsolated { self?.refresh() } },
            web.observe(\.title) { [weak self] _, _ in MainActor.assumeIsolated { self?.refresh() } },
            web.observe(\.url) { [weak self] _, _ in MainActor.assumeIsolated { self?.refresh() } },
            web.observe(\.canGoBack) { [weak self] _, _ in MainActor.assumeIsolated { self?.refresh() } },
            web.observe(\.canGoForward) { [weak self] _, _ in MainActor.assumeIsolated { self?.refresh() } }
        ]
        if let start { web.load(URLRequest(url: start)) }
        refresh()
    }
    private var pushed: Bool { navigationController?.viewControllers.first !== self }
    private func refresh() {
        let u = web.url ?? start, site = u?.host()?.replacingOccurrences(of: "www.", with: "", options: .anchored) ?? ""
        name.text = web.title?.isEmpty == false ? web.title : site
        // Человек платит на этой странице, поэтому адрес виден всегда, а незащищённый сайт назван прямо
        host.text = u?.scheme == "http" ? tr("Не защищено: ", "Not secure: ") + site : site
        back.isEnabled = web.canGoBack || pushed
        forward.isEnabled = web.canGoForward
        bar.setProgress(Float(web.estimatedProgress), animated: web.estimatedProgress > Double(bar.progress))
        bar.isHidden = !web.isLoading
    }
    private func goBack() { if web.canGoBack { web.goBack() } else if pushed { navigationController?.popViewController(animated: true) } }
    private func reload() {
        contentUnavailableConfiguration = nil
        web.isHidden = false
        if web.url == nil, let start { web.load(URLRequest(url: start)) } else { web.reload() }
    }
    private func close() {
        let done = (navigationController?.viewControllers.first as? WebPage)?.closed ?? closed
        dismiss(animated: true) { done() }
    }
    private func share(_ item: URL) {
        let s = UIActivityViewController(activityItems: [item], applicationActivities: nil)
        s.popoverPresentationController?.barButtonItem = navigationItem.rightBarButtonItem
        present(s, animated: true)
    }

    // MARK: Переходы

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, let scheme = url.scheme?.lowercased() else { return .cancel }
        if action.shouldPerformDownload { return .download }
        guard ["http", "https", "about", "blob", "data"].contains(scheme) else {
            if ["tel", "mailto", "sms"].contains(scheme) { if action.navigationType == .linkActivated { await UIApplication.shared.open(url) } } else { await openApp(url) }
            return .cancel
        }
        // Ссылку на другой сайт открываем сами, иначе iOS уведёт человека в чужое приложение
        if scheme.hasPrefix("http"), action.navigationType == .linkActivated, action.targetFrame?.isMainFrame == true, action.request.httpMethod == "GET", url.host() != webView.url?.host() {
            webView.load(action.request)
            return .cancel
        }
        return .allow
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy { response.canShowMIMEType ? .allow : .download }
    /// Оплата через приложение банка и похожие ссылки: только с согласия человека.
    private func openApp(_ url: URL) async {
        if await ask(tr("Открыть другое приложение?", "Open another app?"), ok: tr("Открыть", "Open"), cancel: tr("Остаться", "Stay")), await !UIApplication.shared.open(url) {
            _ = await ask(tr("Такого приложения нет на телефоне", "This app is not on your phone"), ok: "OK", cancel: nil)
        }
    }
    /// Новые окна сайта (вход, подтверждение оплаты) открываются следующим экраном.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        let page = WebPage(url: nil, config: configuration)
        navigationController?.pushViewController(page, animated: true)
        page.loadViewIfNeeded()
        return page.web
    }
    func webViewDidClose(_ webView: WKWebView) { if pushed { navigationController?.popViewController(animated: true) } else { close() } }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { contentUnavailableConfiguration = nil; web.isHidden = false }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        // Отмена и переход в загрузку ошибками не считаются
        if e.code == NSURLErrorCancelled || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        var c = UIContentUnavailableConfiguration.empty()
        c.image = UIImage(systemName: e.code == NSURLErrorNotConnectedToInternet ? "wifi.slash" : "exclamationmark.triangle")
        c.text = e.code == NSURLErrorNotConnectedToInternet ? tr("Нет интернета", "No internet") : tr("Сайт не открылся", "The site did not open")
        c.button = .borderless()
        c.button.title = tr("Повторить", "Try again")
        c.buttonProperties.primaryAction = UIAction { [weak self] _ in self?.reload() }
        web.isHidden = true
        contentUnavailableConfiguration = c
    }

    // MARK: Вопросы сайта

    private func ask(_ text: String, ok: String, cancel: String?) async -> Bool {
        guard view.window != nil, presentedViewController == nil else { return false }
        return await withCheckedContinuation { next in
            let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
            if let cancel { a.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in next.resume(returning: false) }) }
            a.addAction(UIAlertAction(title: ok, style: .default) { _ in next.resume(returning: true) })
            present(a, animated: true)
        }
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async { _ = await ask(message, ok: "OK", cancel: nil) }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool { await ask(message, ok: "OK", cancel: tr("Отмена", "Cancel")) }

    // MARK: Файлы: билет или ваучер можно сразу сохранить

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let dir = URL.temporaryDirectory.appending(path: UUID().uuidString)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let file = dir.appending(path: (suggestedFilename as NSString).lastPathComponent)
        files[ObjectIdentifier(download)] = file
        return file
    }
    func downloadDidFinish(_ download: WKDownload) { if let f = files.removeValue(forKey: ObjectIdentifier(download)) { share(f) } }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        files[ObjectIdentifier(download)] = nil
        Task { _ = await ask(tr("Файл не скачался", "The file did not download"), ok: "OK", cancel: nil) }
    }
}
private extension UIFont { var bold: UIFont { fontDescriptor.withSymbolicTraits(.traitBold).map { UIFont(descriptor: $0, size: 0) } ?? self } }
