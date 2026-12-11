// RainSound.swift — 实时合成的雨声（不用任何音频素材）
//
// · 雨幕：两路独立白噪声 → 高通 → 随强度打开的低通，强度越大越亮越满
// · 雨身：低通噪声，只有大雨时才出现，给雨声“重量”
// · 雨点：泊松分布的小水泡音（Minnaert 气泡：正弦 + 快速上滑的音高 + 指数衰减）
// · 键入：每次输入一颗近处的水滴；句末一颗更低更重的；换段是屋檐落进铁皮桶
// · 远雷：持续暴雨时偶尔出现，低通的布朗噪声 + 多段包络

import AVFoundation
import os

enum RainDrop {
    case key, sentenceEnd, paragraph, puddle
    case tick(freq: Float, gain: Float)                 // 听雨用
    case plunk(freq: Float, gain: Float, dur: Float)    // 听雨句末用
}

private struct Voice {
    var f: Float, rise: Float, gain: Float, dur: Float, pan: Float
    var t: Float = 0, phase: Float = 0
}

private struct Synth {
    var sampleRate: Float = 48_000
    var target: Float = 0, r: Float = 0
    var raining = false
    var voices: [Voice] = []
    var rng: UInt64 = 0x9E3779B97F4A7C15
    // filter states: [L, R]
    var hpX: [Float] = [0, 0], hpY: [Float] = [0, 0]
    var lp: [Float] = [0, 0], body: [Float] = [0, 0], brown: Float = 0, thunderLP: Float = 0
    var thunderT: Float = -1

    mutating func rand() -> Float {
        rng ^= rng << 13; rng ^= rng >> 7; rng ^= rng << 17
        return Float(rng & 0xFFFFFF) / Float(0xFFFFFF)
    }
    mutating func noise() -> Float { rand() * 2 - 1 }

    mutating func add(_ v: Voice) {
        if voices.count > 96 { voices.removeFirst() }
        voices.append(v)
    }

    mutating func trigger(_ d: RainDrop, pan: Float) {
        switch d {
        case .key:
            add(Voice(f: 700 + rand() * 700, rise: 1.8, gain: 0.05 + r * 0.02, dur: 0.09, pan: pan))
        case .sentenceEnd:
            add(Voice(f: 380 + rand() * 140, rise: 1.6, gain: 0.09, dur: 0.28, pan: pan))
        case .paragraph:
            add(Voice(f: 250, rise: 1.35, gain: 0.08, dur: 0.55, pan: 0))
        case .puddle:
            add(Voice(f: 950 + rand() * 300, rise: 1.5, gain: 0.035, dur: 0.12, pan: 0))
        case let .tick(f, g):
            add(Voice(f: f, rise: 1.4, gain: g, dur: 0.05, pan: (rand() - 0.5) * 0.6))
        case let .plunk(f, g, dur):
            add(Voice(f: f, rise: 1.55, gain: g, dur: dur, pan: 0))
        }
    }

    /// 渲染一帧立体声
    mutating func sample() -> (Float, Float) {
        let sr = sampleRate
        r += (target - r) * 0.00002                 // 额外的样本级平滑，防止拉链声
        var outL: Float = 0, outR: Float = 0

        if raining {
            // 雨点（泊松过程）
            let lambda = 3 + r * 85
            if rand() < lambda / sr {
                add(Voice(f: 2200 + rand() * 3800, rise: 1.3,
                          gain: 0.004 + rand() * 0.018 * (0.4 + r),
                          dur: 0.02 + rand() * 0.03, pan: rand() * 1.6 - 0.8))
            }
            // 雨幕
            let cutoff = 1300 + r * 5200
            let a = 1 - exp(-2 * Float.pi * cutoff / sr)
            let hpA = exp(-2 * Float.pi * 450 / sr)
            let bA = 1 - exp(-2 * Float.pi * 320 / sr)
            let bed = 0.012 + pow(r, 1.4) * 0.2
            let bodyG = r * r * 0.16
            for ch in 0..<2 {
                let x = noise()
                let hp = hpA * (hpY[ch] + x - hpX[ch]); hpX[ch] = x; hpY[ch] = hp
                lp[ch] += a * (hp - lp[ch])
                body[ch] += bA * (x - body[ch])
                let s = lp[ch] * bed + body[ch] * bodyG * 2.2
                if ch == 0 { outL += s } else { outR += s }
            }
        }

        // 远雷
        if thunderT >= 0 {
            let t = thunderT
            let env: Float = t < 0.9 ? t / 0.9 * 0.22
                : t < 1.6 ? 0.22 - (t - 0.9) / 0.7 * 0.10
                : t < 2.3 ? 0.12 + (t - 1.6) / 0.7 * 0.14
                : 0.26 * exp(-(t - 2.3) / 1.6)
            brown = 0.995 * brown + 0.05 * noise()
            thunderLP += (1 - exp(-2 * Float.pi * 150 / sr)) * (brown - thunderLP)
            let s = thunderLP * env * 6
            outL += s; outR += s
            thunderT += 1 / sr
            if thunderT > 8 { thunderT = -1 }
        }

        // 水滴
        var i = 0
        while i < voices.count {
            var v = voices[i]
            let p = min(1, v.t / (v.dur * 0.55))
            let f = v.f * (1 + (v.rise - 1) * p)
            v.phase += 2 * Float.pi * f / sr
            if v.phase > 2 * Float.pi { v.phase -= 2 * Float.pi }
            let attack = min(1, v.t / 0.004)
            let s = sin(v.phase) * v.gain * attack * exp(-5 * v.t / v.dur)
            outL += s * (1 - max(0, v.pan))
            outR += s * (1 + min(0, v.pan))
            v.t += 1 / sr
            if v.t > v.dur * 1.2 { voices.remove(at: i) } else { voices[i] = v; i += 1 }
        }
        return (outL, outR)
    }
}

final class RainSound {
    private let engine = AVAudioEngine()
    private let reverb = AVAudioUnitReverb()
    private var source: AVAudioSourceNode?
    private let synth = OSAllocatedUnfairLock(initialState: Synth())

    var volume: Float {
        get { engine.mainMixerNode.outputVolume }
        set { engine.mainMixerNode.outputVolume = newValue }
    }

    var isRunning: Bool { engine.isRunning }

    init() {
        let sr = engine.outputNode.outputFormat(forBus: 0).sampleRate
        let rate = sr > 0 ? sr : 48_000
        guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2) else { return }
        synth.withLockUnchecked { $0.sampleRate = Float(rate); $0.voices.reserveCapacity(128) }

        let synth = self.synth
        let node = AVAudioSourceNode(format: format) { _, _, frameCount, abl -> OSStatus in
            let buffers = UnsafeMutableAudioBufferListPointer(abl)
            guard buffers.count >= 2,
                  let l = buffers[0].mData?.assumingMemoryBound(to: Float.self),
                  let r = buffers[1].mData?.assumingMemoryBound(to: Float.self) else { return noErr }
            synth.withLockUnchecked { s in
                for n in 0..<Int(frameCount) {
                    let (a, b) = s.sample()
                    l[n] = a; r[n] = b
                }
            }
            return noErr
        }
        source = node
        reverb.loadFactoryPreset(.mediumHall)
        reverb.wetDryMix = 22
        engine.attach(node)
        engine.attach(reverb)
        engine.connect(node, to: reverb, format: format)
        engine.connect(reverb, to: engine.mainMixerNode, format: format)
        engine.mainMixerNode.outputVolume = 0.6
    }

    /// 打开引擎（听雨和下雨都需要）
    func ensureRunning() {
        guard !engine.isRunning else { return }
        engine.prepare()
        try? engine.start()
    }

    /// 雨幕与雨点开关
    func setRaining(_ on: Bool) {
        if on { ensureRunning() }
        synth.withLockUnchecked { $0.raining = on }
    }

    func setIntensity(_ r: Double) {
        synth.withLockUnchecked { $0.target = Float(max(0, min(1, r))) }
    }

    func drop(_ d: RainDrop, pan: Float = 0) {
        guard engine.isRunning else { return }
        synth.withLockUnchecked { $0.trigger(d, pan: pan) }
    }

    func thunder() {
        guard engine.isRunning else { return }
        synth.withLockUnchecked { $0.thunderT = 0 }
    }

    func stop() {
        synth.withLockUnchecked { $0.raining = false }
        engine.pause()
    }
}
