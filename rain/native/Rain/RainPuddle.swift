// RainPuddle.swift — 雨洼：删掉的文字不会消失
//
// 连续退格会合并成一段（2.5 秒内、位置相接）；单个错字直接“渗走”只计入雨量；
// 七天没捞起的片段自动蒸发。数据存在 Application Support/<bundle id>/Rain/puddle.json。

import Foundation
import Combine

struct RainFragment: Codable, Identifiable, Equatable {
    let id: UUID
    var text: String
    var date: Date
}

final class RainPuddle: ObservableObject {
    @Published private(set) var fragments: [RainFragment] = []
    /// 本次会话落下的总字数（包括渗走的错字）
    @Published private(set) var sessionVolume = 0

    static let lifetime: TimeInterval = 7 * 24 * 3600
    private var pending: (text: String, location: Int, date: Date)?
    private var commitWork: DispatchWorkItem?

    private let url: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let dir = base.appendingPathComponent(Bundle.main.bundleIdentifier ?? "Rain")
            .appendingPathComponent("Rain", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("puddle.json")
    }()

    init() {
        if let data = try? Data(contentsOf: url),
           let list = try? JSONDecoder().decode([RainFragment].self, from: data) {
            fragments = list.filter { -$0.date.timeIntervalSinceNow < Self.lifetime }
        }
    }

    /// 在 textView(_:shouldChangeTextIn:replacementString:) 里、文字真正被删除前调用。
    /// location 是被删范围的起点（删除后光标所在处）。
    func didDelete(_ text: String, at location: Int, now: Date = Date()) {
        sessionVolume += RainText.visibleCount(text)
        let len = (text as NSString).length
        if var p = pending, now.timeIntervalSince(p.date) < 2.5 {
            if location + len == p.location {          // 继续退格：接在前面
                p.text = text + p.text; p.location = location; p.date = now
                pending = p; scheduleCommit(); return
            } else if location == p.location {          // 向前删除：接在后面
                p.text += text; p.date = now
                pending = p; scheduleCommit(); return
            }
        }
        commit()
        pending = (text, location, now)
        scheduleCommit()
    }

    /// 撤销刚才的删除时，把对应片段从雨洼里取回
    func didUndoInsert(_ text: String) {
        if let p = pending, p.text == text { pending = nil; return }
        if let f = fragments.first, f.text == text, -f.date.timeIntervalSinceNow < 90 {
            fragments.removeFirst(); save()
        }
    }

    func commit() {
        commitWork?.cancel()
        guard let p = pending else { return }
        pending = nil
        guard p.text.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 else { return }
        fragments.insert(RainFragment(id: UUID(), text: p.text, date: p.date), at: 0)
        if fragments.count > 300 { fragments.removeLast(fragments.count - 300) }
        save()
    }

    /// 捞起：从雨洼取出，返回要插回文稿的文字
    @discardableResult
    func lift(_ f: RainFragment) -> String {
        fragments.removeAll { $0.id == f.id }
        save()
        return f.text
    }

    func evaporate(_ f: RainFragment) {
        fragments.removeAll { $0.id == f.id }
        save()
    }

    /// 越旧越淡：1 → 0.3
    func opacity(of f: RainFragment) -> Double {
        1 - min(1, -f.date.timeIntervalSinceNow / Self.lifetime) * 0.7
    }

    private func scheduleCommit() {
        commitWork?.cancel()
        let w = DispatchWorkItem { [weak self] in self?.commit() }
        commitWork = w
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5, execute: w)
    }

    private func save() {
        let list = fragments
        let url = self.url
        DispatchQueue.global(qos: .utility).async {
            if let data = try? JSONEncoder().encode(list) { try? data.write(to: url, options: .atomic) }
        }
    }
}
