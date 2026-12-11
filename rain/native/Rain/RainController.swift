// RainController.swift — 把 Rain 的各部分接到一个 NSTextView 上
//
// 用法（见 INTEGRATION.md）：
//   rain = RainController(textView: textView, scrollView: editorScrollView, container: editorContainer)
//   rain.puddleIndicator 放进底栏；在 textView 代理里转发两个回调；工具栏加一个 Rain 按钮。

import AppKit
import SwiftUI

/// 全部在主线程使用
final class RainController: NSObject {
    let weather = RainWeather()
    let sound = RainSound()
    let puddle = RainPuddle()
    let glass = RainGlassView()
    let fallOverlay = RainFallOverlay(frame: .zero)
    let puddleIndicator = RainPuddleIndicator(frame: NSRect(x: 0, y: 0, width: 110, height: 22))
    private(set) var cadenceView: RainCadenceView

    private(set) var isRaining = false
    var thunderEnabled = true
    /// 每 0.4 秒回报一次雨级，可以显示在工具栏 Rain 按钮旁
    var onLevelChange: ((RainLevel) -> Void)?
    /// 当前段落的节奏判断（或听雨进度），可以显示在底栏
    var onStatus: ((String) -> Void)?

    private weak var textView: NSTextView?
    private weak var scrollView: NSScrollView?
    private var timer: Timer?
    private var lastTick = CACurrentMediaTime()
    private var lastThunder = Date.distantPast
    private var lastLevel = RainLevel.none
    private var pendingMarked: String?
    private var paragraphs: [RainParagraph] = []
    private var listenWork: [DispatchWorkItem] = []
    private var listening = false
    private var panel: NSPanel?
    private var popover: NSPopover?
    private var reportPanel: NSPanel?
    private var weatherToastShown = false

    init(textView: NSTextView, scrollView: NSScrollView, container: NSView) {
        self.textView = textView
        self.scrollView = scrollView
        self.cadenceView = RainCadenceView(textView: textView)
        super.init()

        // 窗上雨在滚动视图后面：需要文字视图与滚动视图都不画背景
        scrollView.drawsBackground = false
        textView.drawsBackground = false
        glass.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(glass, positioned: .below, relativeTo: scrollView)
        NSLayoutConstraint.activate([
            glass.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            glass.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            glass.topAnchor.constraint(equalTo: container.topAnchor),
            glass.bottomAnchor.constraint(equalTo: container.bottomAnchor),
        ])
        let g = glass
        g.textColumn = { [weak self, weak g] in
            guard let self, let glass = g, let tv = self.textView, let tc = tv.textContainer else { return .zero }
            let r = NSRect(origin: tv.textContainerOrigin, size: NSSize(width: tc.size.width, height: tv.bounds.height))
            return glass.convert(r, from: tv)
        }

        textView.addSubview(cadenceView)
        cadenceView.onListen = { [weak self] p, s in self?.listen(paragraph: p, from: s) }

        puddleIndicator.onClick = { [weak self] in self?.togglePuddle() }

        NotificationCenter.default.addObserver(self, selector: #selector(layoutChanged),
                                               name: NSView.frameDidChangeNotification, object: textView)
        textView.postsFrameChangedNotifications = true
        NotificationCenter.default.addObserver(self, selector: #selector(selectionChanged),
                                               name: NSTextView.didChangeSelectionNotification, object: textView)

        let t = Timer(timeInterval: 1 / 30, repeats: true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(t, forMode: .common)
        timer = t
        textDidChange()
    }

    /// 窗口出现后调用一次，把落雨层盖在最上面
    func attach(to window: NSWindow) {
        guard let content = window.contentView, fallOverlay.superview == nil else { return }
        fallOverlay.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(fallOverlay, positioned: .above, relativeTo: nil)
        NSLayoutConstraint.activate([
            fallOverlay.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            fallOverlay.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            fallOverlay.topAnchor.constraint(equalTo: content.topAnchor),
            fallOverlay.bottomAnchor.constraint(equalTo: content.bottomAnchor),
        ])
    }

    func apply(_ theme: RainTheme) {
        glass.isDarkTheme = theme.isDark
        fallOverlay.charColor = theme.secondaryText
        fallOverlay.rainColor = theme.rain
        cadenceView.rainColor = theme.rain
        cadenceView.quietColor = theme.dimmedText
        cadenceView.monoColor = theme.secondaryText
        cadenceView.needsDisplay = true
        puddleIndicator.label.textColor = theme.secondaryText
        if let f = textView?.font { fallOverlay.textFont = f }
    }

    // MARK: 开关

    func toggleRain() { setRaining(!isRaining) }

    func setRaining(_ on: Bool) {
        isRaining = on
        glass.raining = on
        sound.setRaining(on)
    }

    // MARK: 文字代理转发

    /// 在 textView(_:shouldChangeTextIn:replacementString:) 里调用（返回值仍由你决定）
    func textView(_ tv: NSTextView, willChange range: NSRange, replacement: String?) {
        let ns = tv.string as NSString
        let undoing = tv.undoManager?.isUndoing == true || tv.undoManager?.isRedoing == true

        // 输入法组字中：只记下候选，等组字结束再算
        if tv.hasMarkedText(), NSIntersectionRange(range, tv.markedRange()).length > 0 || range.location == tv.markedRange().location {
            pendingMarked = replacement
            return
        }

        if range.length > 0, range.location + range.length <= ns.length, !undoing {
            let removed = ns.substring(with: range)
            weather.noteDeleted(RainText.visibleCount(removed))
            puddle.didDelete(removed, at: range.location)
            puddleIndicator.volume = puddle.sessionVolume
            dropIntoPuddle(removed, at: range.location)
        }
        if let ins = replacement, !ins.isEmpty {
            if tv.undoManager?.isUndoing == true { puddle.didUndoInsert(ins) }
            else if isTyping { typed(ins) }
        }
    }

    /// 在 textDidChange(_:) 里调用
    func textDidChange() {
        guard let tv = textView else { return }
        if !tv.hasMarkedText(), let committed = pendingMarked {
            pendingMarked = nil
            typed(committed)
        }
        paragraphs = RainCadence.analyze(tv.string)
        cadenceView.paragraphs = paragraphs
        cadenceView.relayout()
        selectionChanged()
    }

    private var isTyping: Bool {
        guard let e = NSApp.currentEvent, e.type == .keyDown else { return false }
        return !e.modifierFlags.contains(.command)
    }

    private func typed(_ s: String) {
        let n = RainText.visibleCount(s)
        weather.noteTyped(max(n, s.contains("\n") ? 1 : 0))
        if s.rangeOfCharacter(from: CharacterSet(charactersIn: "。！？!?…")) != nil || s.hasSuffix(". ") {
            sound.drop(.sentenceEnd, pan: caretPan())
        } else if s.contains("\n") {
            sound.drop(.paragraph)
        } else {
            sound.drop(.key, pan: caretPan())
        }
        if let p = caretPointInWindow() { for _ in 0..<min(3, n) { glass.bead(near: p) } }
    }

    // MARK: 落雨与捞起

    private func caretPointInWindow(at location: Int? = nil) -> NSPoint? {
        guard let tv = textView, let lm = tv.layoutManager, let tc = tv.textContainer else { return nil }
        let loc = min(location ?? tv.selectedRange().location, (tv.string as NSString).length)
        let g = lm.glyphIndexForCharacter(at: max(0, loc - (loc == (tv.string as NSString).length && loc > 0 ? 1 : 0)))
        var r = lm.boundingRect(forGlyphRange: NSRange(location: g, length: 1), in: tc)
        if loc == (tv.string as NSString).length && loc > 0 { r.origin.x = r.maxX }
        r.origin.x += tv.textContainerOrigin.x
        r.origin.y += tv.textContainerOrigin.y
        return tv.convert(NSPoint(x: r.minX, y: r.midY), to: nil)
    }

    private func caretPan() -> Float {
        guard let p = caretPointInWindow(), let w = textView?.window?.frame.width, w > 0 else { return 0 }
        return Float(max(-0.7, min(0.7, p.x / w * 1.4 - 0.7)))
    }

    private func dropIntoPuddle(_ removed: String, at location: Int) {
        guard let start = caretPointInWindow(at: location), puddleIndicator.window != nil else { return }
        let target = puddleIndicator.puddlePointInWindow
        fallOverlay.fall(removed, from: start, to: target) { [weak self] in
            self?.puddleIndicator.ripple()
            self?.puddleIndicator.volume = self?.puddle.sessionVolume ?? 0
            self?.sound.drop(.puddle)
        }
    }

    func lift(_ f: RainFragment) {
        guard let tv = textView else { return }
        popover?.performClose(nil)
        let text = puddle.lift(f)
        let at = tv.selectedRange().location
        if tv.shouldChangeText(in: NSRange(location: at, length: 0), replacementString: text) {
            tv.textStorage?.replaceCharacters(in: NSRange(location: at, length: 0), with: text)
            tv.didChangeText()
        }
        tv.window?.makeFirstResponder(tv)
        if let end = caretPointInWindow(at: at) {
            fallOverlay.fall(text, from: end, to: puddleIndicator.puddlePointInWindow, up: true) {}
        }
    }

    func togglePuddle() {
        if let p = popover, p.isShown { p.performClose(nil); return }
        puddle.commit()
        let pop = NSPopover()
        pop.behavior = .transient
        pop.contentViewController = NSHostingController(rootView: RainPuddlePanel(puddle: puddle) { [weak self] f in self?.lift(f) })
        pop.show(relativeTo: puddleIndicator.bounds, of: puddleIndicator, preferredEdge: .maxY)
        popover = pop
    }

    // MARK: 雨痕与听雨

    @objc private func layoutChanged() { cadenceView.relayout() }

    @objc private func selectionChanged() {
        guard let tv = textView, !listening else { return }
        let loc = tv.selectedRange().location
        let idx = paragraphs.firstIndex { NSLocationInRange(loc, $0.range) || loc == NSMaxRange($0.range) }
        cadenceView.currentParagraph = idx
        if let i = idx, let r = paragraphs[i].rhythm { onStatus?("此段雨痕 \(r.name) · \(r.advice)") } else { onStatus?("") }
    }

    /// 把一段读成雨声：每个汉字一滴，逗号是停顿，句末一声“咚”——句子越长，音越低。
    func listen(paragraph: Int? = nil, from sentence: Int = 0) {
        if listening { stopListening(); if paragraph == nil { return } }
        guard let tv = textView else { return }
        let pi = paragraph ?? cadenceView.currentParagraph ?? (paragraphs.isEmpty ? nil : 0)
        guard let pi, paragraphs.indices.contains(pi) else { return }
        let p = paragraphs[pi], ns = tv.string as NSString
        sound.ensureRunning()
        listening = true
        var t: Double = 0.15
        for si in sentence..<p.sentences.count {
            let s = p.sentences[si], body = ns.substring(with: s.range), start = t
            schedule(at: start) { [weak self] in
                guard let self, let tv = self.textView else { return }
                tv.showFindIndicator(for: s.range)
                self.onStatus?("听雨 · 第 \(si + 1)/\(p.sentences.count) 句 · \(s.units) 字")
            }
            var prevLatin = false
            for ch in body.unicodeScalars {
                let v = ch.value
                if (0x3400...0x9FFF).contains(v) {
                    let f = Float.random(in: 1300...1800)
                    schedule(at: t) { [weak self] in self?.sound.drop(.tick(freq: f, gain: 0.03)) }
                    t += 0.125; prevLatin = false
                } else if CharacterSet.alphanumerics.contains(ch) {
                    if !prevLatin {
                        schedule(at: t) { [weak self] in self?.sound.drop(.tick(freq: 1400, gain: 0.03)) }
                        t += 0.21
                    }
                    prevLatin = true
                } else {
                    prevLatin = false
                    if "，、；：,;:—".unicodeScalars.contains(ch) {
                        schedule(at: t) { [weak self] in self?.sound.drop(.tick(freq: 700, gain: 0.015)) }
                        t += 0.26
                    }
                }
            }
            let f = Float(900 - Double(min(60, max(3, s.units))) / 60 * 620)
            let dur = Float(0.32 + Double(s.units) / 120)
            schedule(at: t) { [weak self] in self?.sound.drop(.plunk(freq: f, gain: 0.09, dur: dur)) }
            t += 0.55
        }
        schedule(at: t + 0.4) { [weak self] in self?.stopListening() }
    }

    func stopListening() {
        listenWork.forEach { $0.cancel() }
        listenWork.removeAll()
        listening = false
        selectionChanged()
    }

    private func schedule(at t: Double, _ body: @escaping () -> Void) {
        let w = DispatchWorkItem(block: body)
        listenWork.append(w)
        DispatchQueue.main.asyncAfter(deadline: .now() + t, execute: w)
    }

    // MARK: 雨后

    func showReport() {
        let rhythms = paragraphs.compactMap(\.rhythm)
        let balanced = (rhythms.filter { $0 != .drizzle }.count, rhythms.count)
        let host = NSHostingController(rootView: RainReportView(report: weather.report(), balanced: balanced) { [weak self] in
            guard let self, let p = self.reportPanel else { return }
            p.sheetParent?.endSheet(p)
            self.reportPanel = nil
        })
        let p = NSPanel(contentViewController: host)
        p.styleMask = [.titled, .fullSizeContentView]
        p.titlebarAppearsTransparent = true
        p.titleVisibility = .hidden
        reportPanel = p
        textView?.window?.beginSheet(p)
    }

    // MARK: 每帧

    private func tick() {
        let now = CACurrentMediaTime()
        let dt = min(0.1, now - lastTick); lastTick = now
        weather.step(dt: dt)
        let r = weather.intensity
        glass.intensity = r
        if isRaining {
            sound.setIntensity(r)
            if thunderEnabled, r > 0.82, Date().timeIntervalSince(lastThunder) > 75, Double.random(in: 0...1) < dt * 0.06 {
                lastThunder = Date(); sound.thunder()
            }
        }
        let level = weather.level
        if level != lastLevel { lastLevel = level; onLevelChange?(level) }
        // 写了 200 字以上、又停笔 4 分钟：雨停了，递上天气
        if !weatherToastShown, weather.typedThisSession > 200, Date().timeIntervalSince(weather.lastKey) > 240 {
            weatherToastShown = true
            showReport()
        }
    }

    deinit {
        timer?.invalidate()
        NotificationCenter.default.removeObserver(self)
    }
}
