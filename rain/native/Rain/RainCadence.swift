// RainCadence.swift — 雨痕：把每段的句长画成页边的雨痕，并给出节奏判断
//
// 句长的变异系数 CV = 标准差 / 平均值：
//   CV < 0.22  绵绵细雨：句子长得太整齐，读起来像念经
//   CV < 0.70  疏密有致：长短句交替，有呼吸
//   其余       忽骤忽疏：长短悬殊，留意最长的那一句

import AppKit

enum RainText {
    /// 汉字/假名/谚文按字计，拉丁文按词计
    static func units(_ s: String) -> Int {
        var n = 0, inWord = false
        for u in s.unicodeScalars {
            let v = u.value
            let cjk = (0x3400...0x9FFF).contains(v) || (0xF900...0xFAFF).contains(v)
                || (0x3040...0x30FF).contains(v) || (0xAC00...0xD7AF).contains(v)
            let latin = CharacterSet.alphanumerics.contains(u) && !cjk
            if cjk { n += 1; inWord = false }
            else if latin { if !inWord { n += 1 }; inWord = true }
            else { inWord = false }
        }
        return n
    }

    static func visibleCount(_ s: String) -> Int {
        s.unicodeScalars.filter { !CharacterSet.whitespacesAndNewlines.contains($0) }.count
    }
}

enum RainRhythm {
    case drizzle, balanced, squall

    var name: String { self == .drizzle ? "绵绵细雨" : self == .balanced ? "疏密有致" : "忽骤忽疏" }
    var advice: String {
        switch self {
        case .drizzle: return "句长太整齐，试一个很短或很长的句子"
        case .balanced: return "长短句交替，读起来有呼吸"
        case .squall: return "长短悬殊，留意最长的那一句"
        }
    }
}

struct RainSentence {
    let range: NSRange
    let units: Int
}

struct RainParagraph {
    let range: NSRange
    let sentences: [RainSentence]

    var rhythm: RainRhythm? {
        let u = sentences.map(\.units).filter { $0 > 0 }.map(Double.init)
        guard u.count >= 3 else { return nil }
        let mean = u.reduce(0, +) / Double(u.count)
        let sd = sqrt(u.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Double(u.count))
        let cv = sd / max(mean, 1)
        return cv < 0.22 ? .drizzle : cv < 0.7 ? .balanced : .squall
    }
}

enum RainCadence {
    private static let enders: Set<Character> = ["。", "！", "？", "!", "?", "…"]
    private static let closers: Set<Character> = ["”", "’", "」", "』", "）", ")", "\"", "'", "】", "》"]

    /// 按行切段（中文写作一行即一段），跳过标题、代码块与空行
    static func analyze(_ text: String) -> [RainParagraph] {
        var result: [RainParagraph] = []
        var fence = false
        let ns = text as NSString
        ns.enumerateSubstrings(in: NSRange(location: 0, length: ns.length), options: [.byLines]) { line, lineRange, _, _ in
            guard let line = line else { return }
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if trimmed.hasPrefix("```") { fence.toggle(); return }
            if fence || trimmed.isEmpty || line.range(of: "^#{1,6}\\s", options: .regularExpression) != nil { return }

            var sentences: [RainSentence] = []
            let chars = Array(line)
            var start = 0, i = 0, utf16Start = 0, utf16Pos = 0
            func push(_ endIndex: Int, _ endUTF16: Int) {
                let s = String(chars[start..<endIndex])
                sentences.append(RainSentence(range: NSRange(location: lineRange.location + utf16Start,
                                                             length: endUTF16 - utf16Start),
                                              units: RainText.units(s)))
                start = endIndex; utf16Start = endUTF16
            }
            while i < chars.count {
                let c = chars[i]
                utf16Pos += c.utf16.count
                let isLatinStop = c == "." && (i + 1 == chars.count || chars[i + 1].isWhitespace)
                if enders.contains(c) || isLatinStop {
                    while i + 1 < chars.count, enders.contains(chars[i + 1]) || closers.contains(chars[i + 1]) || chars[i + 1] == "." {
                        i += 1; utf16Pos += chars[i].utf16.count
                    }
                    push(i + 1, utf16Pos)
                }
                i += 1
            }
            if start < chars.count { push(chars.count, utf16Pos) }
            if !sentences.isEmpty { result.append(RainParagraph(range: lineRange, sentences: sentences)) }
        }
        return result
    }
}

/// 页边的雨痕。作为 NSTextView 的子视图加入，因此随文字一起滚动。
final class RainCadenceView: NSView, NSViewToolTipOwner {
    var paragraphs: [RainParagraph] = [] { didSet { needsDisplay = true; rebuildToolTips() } }
    var currentParagraph: Int? { didSet { if oldValue != currentParagraph { needsDisplay = true } } }
    var rainColor = NSColor(srgbRed: 0.098, green: 0.71, blue: 0.996, alpha: 1)
    var quietColor = NSColor.tertiaryLabelColor
    var monoColor = NSColor.secondaryLabelColor
    /// 点按某道雨痕：从那一段的那一句开始听雨
    var onListen: ((Int, Int) -> Void)?

    private weak var textView: NSTextView?
    private var streaks: [(rect: NSRect, para: Int, sentence: Int)] = []

    init(textView: NSTextView) {
        self.textView = textView
        super.init(frame: .zero)
        wantsLayer = true
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    override var isFlipped: Bool { true }

    /// 文字布局变化后调用：放到正文栏右侧 22pt 处
    func relayout() {
        guard let tv = textView, let container = tv.textContainer else { return }
        let x = tv.textContainerOrigin.x + container.size.width + 22
        frame = NSRect(x: x, y: 0, width: 44, height: tv.bounds.height)
        computeStreaks()
        needsDisplay = true
    }

    private func computeStreaks() {
        streaks.removeAll()
        guard let tv = textView, let lm = tv.layoutManager, let tc = tv.textContainer else { return }
        let origin = tv.textContainerOrigin
        for (pi, p) in paragraphs.enumerated() {
            let glyphs = lm.glyphRange(forCharacterRange: NSRange(location: p.range.location, length: min(1, p.range.length)), actualCharacterRange: nil)
            let top = lm.boundingRect(forGlyphRange: glyphs, in: tc).minY + origin.y + 6
            let gap = min(7, 40 / CGFloat(max(1, p.sentences.count)))
            for (si, s) in p.sentences.enumerated() {
                let h = max(4, min(130, CGFloat(s.units) * 2.1))
                streaks.append((NSRect(x: 2 + CGFloat(si) * gap - 1, y: top, width: 2, height: h), pi, si))
            }
        }
    }

    override func draw(_ dirtyRect: NSRect) {
        for s in streaks where s.rect.intersects(dirtyRect.insetBy(dx: 0, dy: -140)) {
            let p = paragraphs[s.para]
            let base = s.para == currentParagraph ? rainColor : (p.rhythm == .drizzle ? monoColor : quietColor)
            let r = s.para == currentParagraph ? s.rect.insetBy(dx: -0.2, dy: 0) : s.rect
            let path = NSBezierPath(roundedRect: r, xRadius: r.width / 2, yRadius: r.width / 2)
            NSGradient(starting: base, ending: base.withAlphaComponent(0.1))?.draw(in: path, angle: 90)
        }
    }

    override func hitTest(_ point: NSPoint) -> NSView? {
        let p = convert(point, from: superview)
        return streaks.contains { $0.rect.insetBy(dx: -4, dy: -2).contains(p) } ? self : nil
    }

    override func mouseDown(with event: NSEvent) {
        let p = convert(event.locationInWindow, from: nil)
        if let s = streaks.first(where: { $0.rect.insetBy(dx: -4, dy: -2).contains(p) }) {
            onListen?(s.para, s.sentence)
        }
    }

    override func resetCursorRects() {
        for s in streaks { addCursorRect(s.rect.insetBy(dx: -4, dy: -2), cursor: .pointingHand) }
    }

    private func rebuildToolTips() {
        removeAllToolTips()
        computeStreaks()
        for (i, s) in streaks.enumerated() {
            addToolTip(s.rect.insetBy(dx: -4, dy: -2), owner: self, userData: UnsafeMutableRawPointer(bitPattern: i + 1))
        }
    }

    func view(_ view: NSView, stringForToolTip tag: NSView.ToolTipTag, point: NSPoint, userData data: UnsafeMutableRawPointer?) -> String {
        guard let raw = data.map({ Int(bitPattern: $0) - 1 }), streaks.indices.contains(raw),
              let text = textView?.string as NSString? else { return "" }
        let s = streaks[raw], p = paragraphs[s.para], sentence = p.sentences[s.sentence]
        var body = text.substring(with: sentence.range)
        if body.count > 40 { body = String(body.prefix(40)) + "…" }
        let rhythm = p.rhythm.map { " · \($0.name)" } ?? ""
        return "\(sentence.units) 字 · 第 \(s.sentence + 1)/\(p.sentences.count) 句\(rhythm)\n\(body)\n点按，从这一句开始听雨"
    }
}
