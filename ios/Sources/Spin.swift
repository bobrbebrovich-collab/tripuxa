import SwiftUI

@MainActor enum Haptic {
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func good() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func bad() { UINotificationFeedbackGenerator().notificationOccurred(.error) }
}

/// Карта, которую можно крутить пальцем. Когда она заморожена, снизу нарастают сосульки.
/// Стороны рисуются один раз в картинки, дальше видеочип только поворачивает готовые слои, до 120 кадров в секунду.
struct SpinCard<Front: View, Back: View>: UIViewRepresentable {
    let size: CGSize, radius: CGFloat, edge: Color, label: String
    var hang: UIImage? = nil
    var from: Double = -26
    /// Меняется, когда меняется содержимое сторон: только тогда они перерисовываются.
    let token: String
    @ViewBuilder let front: () -> Front
    @ViewBuilder let back: () -> Back

    func makeUIView(context: Context) -> SpinUIView { SpinUIView(size: size, radius: radius, from: from) }
    func updateUIView(_ view: SpinUIView, context: Context) {
        let dark = context.environment.colorScheme == .dark
        view.accessibilityLabel = label
        guard view.token != "\(token)|\(dark)" else { return }
        view.token = "\(token)|\(dark)"
        view.show(front: shot(front()), back: shot(back()), hang: hang, edge: UIColor(edge))
    }
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: SpinUIView, context: Context) -> CGSize? { CGSize(width: proposal.width ?? size.width, height: size.height + 36) }
    private func shot(_ v: some View) -> CGImage? {
        let r = ImageRenderer(content: v.frame(width: size.width, height: size.height))
        r.scale = 3
        return r.cgImage
    }
}

final class SpinUIView: UIView, UIGestureRecognizerDelegate {
    var token = ""
    private var hanging = false
    private let body = CATransformLayer(), front = CALayer(), back = CALayer(), ice = CALayer(), shine = CAGradientLayer()
    private var edges: [CALayer] = []
    private let size: CGSize, radius: CGFloat
    private var link: CADisplayLink?
    private var y: (x: Double, v: Double), x: (x: Double, v: Double) = (0, 0)
    private var target = 0.0, free = false, held = false, last: CFTimeInterval = 0, grab = (y: 0.0, x: 0.0)
    private let feel = UIImpactFeedbackGenerator(style: .soft)

    init(size: CGSize, radius: CGFloat, from: Double) {
        self.size = size
        self.radius = radius
        y = (UIAccessibility.isReduceMotionEnabled ? 0 : from, 0)
        super.init(frame: .zero)
        isAccessibilityElement = true
        accessibilityTraits = .button
        accessibilityHint = tr("Перевернуть", "Turn over")
        var perspective = CATransform3DIdentity
        perspective.m34 = -1 / 900
        layer.sublayerTransform = perspective
        layer.addSublayer(body)
        // Толщина карты: несколько тонких слоёв между сторонами
        for z in stride(from: -1.5, through: 1.5, by: 0.75) { let l = CALayer(); l.zPosition = z; edges.append(l); body.addSublayer(l) }
        for (l, z) in [(front, 2.0), (back, -2.0)] { l.isDoubleSided = false; l.masksToBounds = true; l.contentsGravity = .resizeAspectFill; l.zPosition = z; body.addSublayer(l) }
        back.transform = CATransform3DMakeRotation(.pi, 0, 1, 0)
        ice.anchorPoint = CGPoint(x: 0.5, y: 0)
        ice.contentsGravity = .resize
        ice.isHidden = true
        body.addSublayer(ice)
        shine.colors = [UIColor.white.withAlphaComponent(0).cgColor, UIColor.white.withAlphaComponent(0.32).cgColor, UIColor.white.withAlphaComponent(0).cgColor]
        shine.locations = [0.34, 0.5, 0.66]
        shine.startPoint = CGPoint(x: 0, y: 0.35)
        shine.endPoint = CGPoint(x: 1, y: 0.65)
        front.addSublayer(shine)
        for l in edges + [front, back, shine, ice] { l.actions = ["position": NSNull(), "bounds": NSNull(), "contents": NSNull(), "transform": NSNull(), "backgroundColor": NSNull()] }
        body.actions = ["transform": NSNull(), "position": NSNull()]
        let pan = UIPanGestureRecognizer(target: self, action: #selector(drag))
        pan.delegate = self
        addGestureRecognizer(pan)
        addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(flip)))
    }
    required init?(coder: NSCoder) { fatalError("не используется") }

    func show(front f: CGImage?, back b: CGImage?, hang: UIImage?, edge: UIColor) {
        let live = front.contents != nil && window != nil && !UIAccessibility.isReduceMotionEnabled
        if live { for l in [front, back] { let fade = CATransition(); fade.type = .fade; fade.duration = 0.6; l.add(fade, forKey: "fade") } }
        front.contents = f
        back.contents = b
        // Сосульки растут сверху вниз и тают обратно
        if live, (hang == nil) != ice.isHidden {
            let grow = CASpringAnimation(keyPath: "transform.scale.y")
            grow.fromValue = hang == nil ? 1 : 0.02
            grow.toValue = hang == nil ? 0.02 : 1
            grow.damping = 16
            grow.stiffness = 60
            grow.duration = hang == nil ? 0.35 : 1.3
            grow.fillMode = .both
            grow.isRemovedOnCompletion = hang != nil
            ice.add(grow, forKey: "grow")
        } else { ice.removeAnimation(forKey: "grow") }
        if let hang { ice.contents = hang.cgImage; ice.isHidden = false } else if live { DispatchQueue.main.asyncAfter(deadline: .now() + 0.33) { [weak self] in if self?.hanging == false { self?.ice.isHidden = true } } } else { ice.isHidden = true }
        hanging = hang != nil
        edges.forEach { $0.backgroundColor = edge.cgColor }
        setNeedsLayout()
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        body.position = CGPoint(x: bounds.midX, y: hanging ? size.height / 2 + 18 : bounds.midY)
        let box = CGRect(origin: .zero, size: size)
        for l in edges + [front, back] { l.bounds = box; l.position = .zero; l.cornerRadius = radius; l.cornerCurve = .continuous }
        shine.frame = box
        ice.bounds = CGRect(x: 0, y: 0, width: size.width - 8, height: (size.width - 8) * 210 / 1020)
        ice.position = CGPoint(x: 0, y: size.height / 2 - 5)
        paint()
    }
    override func didMoveToWindow() { super.didMoveToWindow(); if window == nil { stop() } else { run() }
        #if DEBUG_TOUR
        if let angle = Tour.angle { stop(); y = (angle, 0); target = angle; paint() }
        #endif
    }
    override func accessibilityActivate() -> Bool { flip(); return true }
    /// Вертикальный жест остаётся прокрутке экрана.
    override func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
        guard let pan = g as? UIPanGestureRecognizer else { return true }
        let v = pan.velocity(in: self)
        return abs(v.x) > abs(v.y)
    }
    @objc private func flip() {
        free = false
        target = (target / 180).rounded() * 180 + 180
        feel.impactOccurred()
        if UIAccessibility.isReduceMotionEnabled { y = (target, 0); paint() } else { run() }
    }
    @objc private func drag(_ g: UIPanGestureRecognizer) {
        let d = g.translation(in: self)
        switch g.state {
        case .began: held = true; free = false; grab = (y.x, x.x); feel.prepare()
        case .changed: y = (grab.y + d.x * 0.62, 0); x = (max(-40, min(40, grab.x - d.y * 0.3)), 0); paint()
        case .ended, .cancelled, .failed: held = false; y.v = max(-1400, min(1400, g.velocity(in: self).x * 0.62)); free = true; run()
        default: break
        }
    }
    private func run() {
        guard link == nil, window != nil else { return }
        let l = CADisplayLink(target: self, selector: #selector(step))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
        l.add(to: .main, forMode: .common)
        last = CACurrentMediaTime()
        link = l
    }
    private func stop() { link?.invalidate(); link = nil }
    @objc private func step(_ l: CADisplayLink) {
        let now = l.targetTimestamp, dt = min(0.032, max(0.001, now - last))
        last = now
        if held { return }
        var more = false
        if free {
            // Свободное вращение с трением, затем мягкая остановка на ближайшей стороне
            y.x += y.v * dt
            y.v *= exp(-2.2 * dt)
            if abs(y.v) < 190 { free = false; target = ((y.x + y.v * 0.2) / 180).rounded() * 180; feel.impactOccurred(intensity: 0.6) }
            more = true
        } else { more = spring(&y, to: target, dt, 80, 13) }
        if spring(&x, to: 0, dt, 90, 13) { more = true }
        paint()
        if !more { stop() }
    }
    private func spring(_ s: inout (x: Double, v: Double), to: Double, _ dt: Double, _ k: Double, _ c: Double) -> Bool {
        s.v += (-k * (s.x - to) - c * s.v) * dt
        s.x += s.v * dt
        if abs(s.x - to) > 0.05 || abs(s.v) > 0.5 { return true }
        s = (to, 0)
        return false
    }
    private func paint() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        body.transform = CATransform3DRotate(CATransform3DMakeRotation(x.x * .pi / 180, 1, 0, 0), y.x * .pi / 180, 0, 1, 0)
        shine.transform = CATransform3DMakeTranslation(sin(y.x * .pi / 180) * size.width * 1.2, 0, 0)
        CATransaction.commit()
    }
}
