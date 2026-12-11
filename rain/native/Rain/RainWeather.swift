// RainWeather.swift — Rain 的“天气模型”
// 把打字节奏变成 0…1 的降雨强度，并按分钟记录本次写作的雨量，用来生成「雨后」报告。

import Foundation

enum RainLevel: Int, CaseIterable {
    case none, light, moderate, heavy, storm

    var name: String { ["无雨", "小雨", "中雨", "大雨", "暴雨"][rawValue] }

    /// 实时强度（0…1）对应的雨级
    init(intensity r: Double) {
        if r < 0.04 { self = .none }
        else if r < 0.30 { self = .light }
        else if r < 0.60 { self = .moderate }
        else if r < 0.85 { self = .heavy }
        else { self = .storm }
    }

    /// 每分钟字数对应的雨级（满强度 = 每秒 3 字 = 每分钟 180 字）
    init(charsPerMinute c: Int) {
        if c < 6 { self = .none }
        else if c < 54 { self = .light }
        else if c < 108 { self = .moderate }
        else if c < 153 { self = .heavy }
        else { self = .storm }
    }
}

struct RainMinute: Codable {
    var typed = 0
    var deleted = 0
}

struct RainReport {
    let start: Date
    let end: Date
    let minutes: [RainMinute]
    let rainMinutes: Int
    let totalTyped: Int
    let totalDeleted: Int
    let peakIndex: Int
    let peakChars: Int
    let poem: String
}

final class RainWeather {
    /// 平滑后的降雨强度 0…1
    private(set) var intensity: Double = 0
    private(set) var minutes: [RainMinute] = []
    let sessionStart: Date

    private var log: [(Date, Int)] = []
    private(set) var lastKey = Date.distantPast
    private(set) var typedThisSession = 0

    /// 满强度对应的每秒字数
    var fullRate: Double = 3
    /// 停笔多久后雨开始收（秒）
    var idleCutoff: TimeInterval = 15

    init(start: Date = Date()) {
        sessionStart = start
    }

    var level: RainLevel { RainLevel(intensity: intensity) }

    func noteTyped(_ count: Int, at now: Date = Date()) {
        guard count > 0 else { return }
        log.append((now, count))
        lastKey = now
        typedThisSession += count
        minutes[bucket(at: now)].typed += count
    }

    func noteDeleted(_ count: Int, at now: Date = Date()) {
        guard count > 0 else { return }
        minutes[bucket(at: now)].deleted += count
    }

    var deletedThisSession: Int { minutes.reduce(0) { $0 + $1.deleted } }

    /// 每帧调用。上升慢（云在聚），下降更慢（雨在收）。
    func step(dt: Double, now: Date = Date()) {
        log.removeAll { now.timeIntervalSince($0.0) > 5 }
        let rate = Double(log.reduce(0) { $0 + $1.1 }) / 5
        var target = min(1, rate / fullRate)
        if now.timeIntervalSince(lastKey) > idleCutoff { target = 0 }
        let tau = target > intensity ? 4.0 : 9.0
        intensity += (target - intensity) * (1 - exp(-dt / tau))
    }

    @discardableResult
    private func bucket(at now: Date) -> Int {
        let i = max(0, Int(now.timeIntervalSince(sessionStart) / 60))
        while minutes.count <= i { minutes.append(RainMinute()) }
        return i
    }

    // MARK: 雨后

    func report(now: Date = Date()) -> RainReport {
        bucket(at: now)
        let cs = minutes.map(\.typed)
        let peak = cs.indices.max(by: { cs[$0] < cs[$1] }) ?? 0
        let rainy = cs.filter { $0 >= 6 }.count
        let total = cs.reduce(0, +)
        let deleted = deletedThisSession

        var poem = "今天还没有下雨。写下第一句，云就会聚起来。"
        if let first = cs.firstIndex(where: { $0 >= 6 }), let last = cs.lastIndex(where: { $0 >= 6 }) {
            var count = [Int](repeating: 0, count: 5)
            cs.forEach { count[RainLevel(charsPerMinute: $0).rawValue] += 1 }
            let mode = (1...4).max(by: { count[$0] < count[$1] }) ?? 1
            var storms = 0
            for i in cs.indices where RainLevel(charsPerMinute: cs[i]) == .storm
                && (i == 0 || RainLevel(charsPerMinute: cs[i - 1]) != .storm) { storms += 1 }
            let cn = ["零", "一", "两", "三", "四", "五", "六", "七", "八", "九", "十"]
            let lastEnd = sessionStart.addingTimeInterval(Double(last + 1) * 60)
            let still = now.timeIntervalSince(lastEnd) < 120
            poem = "\(Self.hm(sessionStart.addingTimeInterval(Double(first) * 60))) 落雨，以\(RainLevel(rawValue: mode)!.name)为主"
            if storms > 0 { poem += "，间有\(cn[min(10, storms)])阵暴雨" }
            poem += "。" + (still ? "雨还在下" : "\(Self.hm(lastEnd)) 雨歇")
            poem += "。纸上多了 \(total) 字，雨洼里落着 \(deleted) 字。"
        }
        return RainReport(start: sessionStart, end: now, minutes: minutes, rainMinutes: rainy,
                          totalTyped: total, totalDeleted: deleted, peakIndex: peak,
                          peakChars: cs.isEmpty ? 0 : cs[peak], poem: poem)
    }

    static func hm(_ d: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        return f.string(from: d)
    }
}
