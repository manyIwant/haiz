// RainViews.swift — 窗上雨、删字落雨、底栏雨洼

import AppKit
import QuartzCore

struct RainTheme {
    var background: NSColor
    var text: NSColor
    var secondaryText: NSColor
    var dimmedText: NSColor
    var rain: NSColor = NSColor(srgbRed: 0.098, green: 0.71, blue: 0.996, alpha: 1)   // #19B5FE，与光标同色
    var isDark: Bool
}

// MARK: - 窗上雨：放在编辑器滚动视图“后面”，正文栏内的雨滴自动减淡

final class RainGlassView: NSView {
    var intensity: Double = 0
    var raining = false
    var isDarkTheme = false { didSet { needsDisplay = true } }
    /// 正文栏在本视图坐标里的范围，栏内雨滴只显示 32%
    var textColumn: () -> NSRect = { .zero }

    private struct Drop { var x, y, r, vy, life: CGFloat; var sliding: Bool; var wobble: CGFloat }
    private var drops: [Drop] = []
    private var trails: [Drop] = []
    private var timer: Timer?
    private var last = CACurrentMediaTime()

    override var isFlipped: Bool { true }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        timer?.invalidate()
        guard window != nil else { return }
        for _ in 0..<40 { bead(near: nil) }
        let t = Timer(timeInterval: 1 / 60, repeats: true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    /// 键入时在光标附近（窗口坐标）补几颗
    func bead(near point: NSPoint?) {
        guard drops.count < 260, bounds.width > 0 else { return }
        var x = CGFloat.random(in: 0...bounds.width)
        if let p = point { x = convert(p, from: nil).x + CGFloat.random(in: -130...130) }
        drops.append(Drop(x: x, y: CGFloat.random(in: 0...(bounds.height * 0.95)), r: .random(in: 0.8...3.0),
                          vy: 0, life: 1, sliding: false, wobble: .random(in: 0...6)))
    }

    private func tick() {
        let now = CACurrentMediaTime()
        let dt = CGFloat(min(0.1, now - last)); last = now
        let r = CGFloat(intensity)
        if CGFloat.random(in: 0...1) < dt * (r * 38 + (raining ? 0.6 : 0)) { bead(near: nil) }
        for i in trails.indices.reversed() {
            trails[i].life -= dt / 5
            if trails[i].life <= 0 { trails.remove(at: i) }
        }
        for i in drops.indices.reversed() {
            var d = drops[i]
            if !d.sliding {
                d.r += dt * r * 0.35
                d.life -= dt * (r < 0.1 ? 0.05 : 0.006)
                if d.r > 3.3 && CGFloat.random(in: 0...1) < dt * 2 { d.sliding = true }
            } else {
                d.vy = min(160, d.vy + dt * 90)
                d.y += d.vy * dt
                d.x += sin((d.y + d.wobble * 40) / 22) * 0.25
                d.r -= dt * 0.12
                if CGFloat.random(in: 0...1) < dt * 8 {
                    trails.append(Drop(x: d.x, y: d.y - d.r, r: d.r * 0.35, vy: 0, life: 1, sliding: false, wobble: 0))
                }
            }
            if d.life <= 0 || d.y > bounds.height + 10 || d.r < 0.5 { drops.remove(at: i) } else { drops[i] = d }
        }
        if !drops.isEmpty || !trails.isEmpty { needsDisplay = true }
    }

    override func draw(_ dirtyRect: NSRect) {
        guard let ctx = NSGraphicsContext.current?.cgContext else { return }
        let col = textColumn()
        let fill = isDarkTheme ? NSColor(srgbRed: 0.80, green: 0.88, blue: 1, alpha: 1) : NSColor(srgbRed: 0.16, green: 0.27, blue: 0.39, alpha: 1)
        let hiAlpha: CGFloat = isDarkTheme ? 0.25 : 0.85
        for d in trails + drops {
            let inCol = d.x > col.minX - 8 && d.x < col.maxX + 8
            let a = min(1, d.life) * (inCol ? 0.32 : 1)
            let rect = d.sliding
                ? CGRect(x: d.x - d.r * 0.85, y: d.y - d.r * 1.25, width: d.r * 1.7, height: d.r * 2.5)
                : CGRect(x: d.x - d.r, y: d.y - d.r, width: d.r * 2, height: d.r * 2)
            ctx.setFillColor(fill.withAlphaComponent(0.13 * a).cgColor)
            ctx.fillEllipse(in: rect)
            ctx.setFillColor(NSColor.white.withAlphaComponent(hiAlpha * a).cgColor)
            let h = d.r * 0.32
            ctx.fillEllipse(in: CGRect(x: d.x - d.r * 0.35 - h, y: d.y - d.r * 0.35 - h, width: h * 2, height: h * 2))
        }
    }

    deinit { timer?.invalidate() }
}

// MARK: - 删字落雨：盖在窗口最上层，不接收点击

final class RainFallOverlay: NSView {
    var textFont: NSFont = .systemFont(ofSize: 18)
    var charColor: NSColor = .secondaryLabelColor
    var rainColor = NSColor(srgbRed: 0.098, green: 0.71, blue: 0.996, alpha: 1)

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override var isFlipped: Bool { false }
    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    /// from / to 都是窗口坐标。up = true 时从雨洼升回光标（捞起）。
    func fall(_ text: String, from start: NSPoint, to puddle: NSPoint, up: Bool = false, landed: @escaping () -> Void) {
        guard let layer = layer else { return }
        let chars = text.filter { !$0.isWhitespace }
        let n = min(14, chars.count)
        let picked: [Character] = n == 0 ? [] : (0..<n).map { chars[chars.index(chars.startIndex, offsetBy: $0 * chars.count / n)] }
        let size = textFont.pointSize
        let s = convert(start, from: nil), p = convert(puddle, from: nil)
        let scale = window?.backingScaleFactor ?? 2

        CATransaction.begin()
        CATransaction.setCompletionBlock(landed)
        for (k, c) in (picked.isEmpty ? [Character(" ")] : picked).enumerated() {
            let cw = c.unicodeScalars.first.map { $0.value > 0x3000 } == true ? size : size * 0.6
            let a = up ? p : NSPoint(x: s.x - CGFloat(n - k) * cw * 0.6, y: s.y)
            let b = up ? NSPoint(x: s.x + CGFloat(k) * cw, y: s.y) : NSPoint(x: p.x + .random(in: -7...7), y: p.y)
            let dur = up ? 0.7 : Double.random(in: 0.9...1.25)
            let delay = Double(k) * (up ? 0.04 : 0.055)

            let path = CGMutablePath()
            path.move(to: a)
            path.addQuadCurve(to: b, control: up ? NSPoint(x: b.x, y: a.y) : NSPoint(x: a.x, y: b.y))

            // 字
            let t = CATextLayer()
            t.string = c == " " ? "" : String(c)
            t.font = textFont
            t.fontSize = size
            t.foregroundColor = charColor.cgColor
            t.alignmentMode = .center
            t.contentsScale = scale
            t.bounds = CGRect(x: 0, y: 0, width: size * 1.2, height: size * 1.4)
            t.position = b
            t.opacity = 0
            layer.addSublayer(t)

            // 水滴
            let drop = CAShapeLayer()
            let r: CGFloat = 3.2
            let dp = CGMutablePath()
            dp.move(to: CGPoint(x: 0, y: r * 1.9))
            dp.addCurve(to: CGPoint(x: 0, y: -r), control1: CGPoint(x: r * 0.9, y: r * 0.6), control2: CGPoint(x: r, y: -r * 0.2))
            dp.addCurve(to: CGPoint(x: 0, y: r * 1.9), control1: CGPoint(x: -r, y: -r * 0.2), control2: CGPoint(x: -r * 0.9, y: r * 0.6))
            drop.path = dp
            drop.fillColor = rainColor.withAlphaComponent(0.85).cgColor
            drop.position = b
            drop.opacity = 0
            layer.addSublayer(drop)

            let move = CAKeyframeAnimation(keyPath: "position")
            move.path = path
            move.timingFunction = CAMediaTimingFunction(name: up ? .easeOut : .easeIn)

            let charFade = CAKeyframeAnimation(keyPath: "opacity")
            charFade.values = up ? [0, 0, 1] : [1, 0.6, 0]
            charFade.keyTimes = up ? [0, 0.45, 1] : [0, 0.45, 0.6]
            let spin = CABasicAnimation(keyPath: "transform.rotation.z")
            spin.toValue = CGFloat.random(in: -0.6...0.6)

            let dropFade = CAKeyframeAnimation(keyPath: "opacity")
            dropFade.values = up ? [0.85, 0.85, 0] : [0, 0, 0.85, 0.85]
            dropFade.keyTimes = up ? [0, 0.45, 0.55] : [0, 0.5, 0.6, 1]

            let jobs: [(CALayer, [CAAnimation])] = [(t, [charFade, spin]), (drop, [dropFade])]
            for (l, extra) in jobs {
                let g = CAAnimationGroup()
                g.animations = [move as CAAnimation] + extra
                g.duration = dur
                g.beginTime = CACurrentMediaTime() + delay
                g.fillMode = .both
                g.isRemovedOnCompletion = false
                l.add(g, forKey: "rain")
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + dur + delay + 0.1) {
                t.removeFromSuperlayer(); drop.removeFromSuperlayer()
            }
        }
        CATransaction.commit()
    }
}

// MARK: - 底栏雨洼：一汪随删字变大的小水面，落入时泛起涟漪

final class RainPuddleIndicator: NSView {
    var volume = 0 { didSet { label.stringValue = "\(volume) 字"; needsDisplay = true } }
    var rainColor = NSColor(srgbRed: 0.098, green: 0.71, blue: 0.996, alpha: 1)
    var onClick: (() -> Void)?
    let label = NSTextField(labelWithString: "0 字")

    override init(frame: NSRect) {
        super.init(frame: frame)
        wantsLayer = true
        label.font = .systemFont(ofSize: 11.5)
        label.textColor = .secondaryLabelColor
        label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 62),
            label.centerYAnchor.constraint(equalTo: centerYAnchor),
            label.trailingAnchor.constraint(equalTo: trailingAnchor),
        ])
        toolTip = "雨洼：删掉的文字会落在这里"
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    private var rx: CGFloat { 9 + min(19, log2(1 + CGFloat(volume)) * 1.8) }

    /// 水面中心（窗口坐标），落雨的终点
    var puddlePointInWindow: NSPoint { convert(NSPoint(x: 30, y: bounds.midY), to: nil) }

    override func draw(_ dirtyRect: NSRect) {
        let r = NSRect(x: 30 - rx, y: bounds.midY - 3.2, width: rx * 2, height: 6.4)
        let path = NSBezierPath(ovalIn: r)
        rainColor.withAlphaComponent(0.22).setFill(); path.fill()
        rainColor.withAlphaComponent(0.55).setStroke(); path.lineWidth = 1; path.stroke()
    }

    func ripple() {
        guard let layer = layer else { return }
        let ring = CAShapeLayer()
        ring.path = CGPath(ellipseIn: CGRect(x: -rx, y: -3.2, width: rx * 2, height: 6.4), transform: nil)
        ring.fillColor = nil
        ring.strokeColor = rainColor.cgColor
        ring.position = CGPoint(x: 30, y: bounds.midY)
        layer.addSublayer(ring)
        let scale = CABasicAnimation(keyPath: "transform.scale")
        scale.fromValue = 0.4; scale.toValue = 1.6
        let fade = CABasicAnimation(keyPath: "opacity")
        fade.fromValue = 0.9; fade.toValue = 0
        let g = CAAnimationGroup()
        g.animations = [scale, fade]; g.duration = 1; g.fillMode = .forwards; g.isRemovedOnCompletion = false
        ring.add(g, forKey: nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.05) { ring.removeFromSuperlayer() }
    }

    override func mouseDown(with event: NSEvent) { onClick?() }
}
