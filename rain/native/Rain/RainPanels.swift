// RainPanels.swift — 雨洼面板与「雨后」报告（SwiftUI + Swift Charts，macOS 13+）

import SwiftUI
import Charts
import AppKit

private let rainBlue = Color(red: 0.098, green: 0.71, blue: 0.996)

// MARK: - 雨洼

struct RainPuddlePanel: View {
    @ObservedObject var puddle: RainPuddle
    var onLift: (RainFragment) -> Void
    @State private var copied: UUID?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text("雨洼").font(.system(size: 22, weight: .semibold))
                Text("这次落下 \(puddle.sessionVolume) 字 · 留下 \(puddle.fragments.count) 段")
                    .font(.system(size: 12.5)).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 20).padding(.top, 18).padding(.bottom, 10)

            if puddle.fragments.isEmpty {
                Text("还没有落雨。删掉的句子会落在这里，随时可以捞回来。")
                    .font(.system(size: 13)).foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity).padding(.vertical, 34)
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach(puddle.fragments) { f in
                            row(f)
                            Divider()
                        }
                    }
                }
                .frame(maxHeight: 420)
            }
            Divider()
            Text("删掉的句子不会消失，它们落在这里。单个错字会直接渗走；七天没捞起的，会慢慢蒸发。")
                .font(.system(size: 11.5)).foregroundStyle(.secondary)
                .padding(.horizontal, 20).padding(.vertical, 12)
        }
        .frame(width: 520)
    }

    private func row(_ f: RainFragment) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(f.text)
                .font(.custom("iA Writer Duo", size: 15))
                .lineLimit(3)
                .textSelection(.enabled)
            HStack(spacing: 8) {
                Text("\(f.date, style: .relative)前 · \(RainText.units(f.text)) 字")
                    .font(.system(size: 11.5)).foregroundStyle(.secondary)
                Spacer()
                Button("捞起") { onLift(f) }
                    .buttonStyle(.borderedProminent).tint(rainBlue)
                Button(copied == f.id ? "已复制" : "复制") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(f.text, forType: .string)
                    copied = f.id
                }
                Button("蒸发") { puddle.evaporate(f) }
            }
            .controlSize(.small)
        }
        .padding(.horizontal, 20).padding(.vertical, 12)
        .opacity(puddle.opacity(of: f))
    }
}

// MARK: - 雨后

struct RainReportView: View {
    let report: RainReport
    /// 疏密有致的段落数 / 有节奏判断的段落总数
    let balanced: (Int, Int)
    var onClose: () -> Void
    @State private var copied = false

    private struct Bar: Identifiable {
        let id: Int
        let date: Date
        let chars: Int
        var level: RainLevel { RainLevel(charsPerMinute: chars) }
    }

    private var bars: [Bar] {
        report.minutes.enumerated().map { Bar(id: $0.offset, date: report.start.addingTimeInterval(Double($0.offset) * 60), chars: $0.element.typed) }
    }

    private func color(_ l: RainLevel) -> Color {
        switch l {
        case .none: return .secondary.opacity(0.3)
        case .light: return rainBlue.opacity(0.32)
        case .moderate: return rainBlue.opacity(0.62)
        case .heavy: return rainBlue
        case .storm: return Color(red: 0.04, green: 0.43, blue: 0.65)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("雨后").font(.system(size: 40, weight: .semibold))
                    Text("\(report.start.formatted(.dateTime.month().day())) \(RainWeather.hm(report.start)) – \(RainWeather.hm(report.end))")
                        .font(.system(size: 13)).foregroundStyle(.secondary)
                }
                Spacer()
                Button(action: onClose) { Image(systemName: "xmark") }.buttonStyle(.borderless)
            }

            Text(report.poem)
                .font(.custom("iA Writer Duo", size: 17))
                .lineSpacing(6)
                .fixedSize(horizontal: false, vertical: true)

            Chart(bars) { b in
                BarMark(x: .value("时间", b.date, unit: .minute), y: .value("字", b.chars))
                    .foregroundStyle(color(b.level))
                    .cornerRadius(2)
                    .annotation(position: .top, alignment: .center) {
                        if b.id == report.peakIndex && b.chars > 0 {
                            Text("\(b.level.name) \(RainWeather.hm(b.date)) · \(b.chars) 字").font(.system(size: 11))
                        }
                    }
            }
            .chartYAxis(.hidden)
            .chartXAxis {
                AxisMarks(values: .automatic(desiredCount: 4)) { _ in
                    AxisValueLabel(format: .dateTime.hour().minute())
                }
            }
            .frame(height: 160)

            HStack(spacing: 14) {
                ForEach([RainLevel.light, .moderate, .heavy, .storm], id: \.rawValue) { l in
                    HStack(spacing: 5) {
                        RoundedRectangle(cornerRadius: 2).fill(color(l)).frame(width: 9, height: 9)
                        Text(l.name)
                    }
                }
            }
            .font(.system(size: 11.5)).foregroundStyle(.secondary)

            Grid(alignment: .leading, horizontalSpacing: 18, verticalSpacing: 12) {
                GridRow {
                    figure("\(report.rainMinutes) 分钟", "降雨时长")
                    figure("\(report.totalTyped) 字", "雨量")
                    figure("\(report.peakChars) 字/分", "最大雨势")
                    figure("\(report.totalDeleted) 字", "落进雨洼")
                    figure(balanced.1 > 0 ? "\(balanced.0)/\(balanced.1)" : "—", "段落疏密有致")
                }
            }

            HStack {
                Button(copied ? "已复制" : "复制这份天气") {
                    let text = "雨后 · \(RainWeather.hm(report.start))–\(RainWeather.hm(report.end))\n\(report.poem)"
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(text, forType: .string)
                    copied = true
                }
                .buttonStyle(.borderedProminent).tint(rainBlue)
                Button("继续写", action: onClose)
            }
        }
        .padding(30)
        .frame(width: 640)
    }

    private func figure(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Divider()
            Text(value).font(.system(size: 22, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
            Text(label).font(.system(size: 12)).foregroundStyle(.secondary)
        }
    }
}
