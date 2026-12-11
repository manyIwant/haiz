# 把 Rain 接进 iA Writer Clone

这 7 个文件只依赖系统框架：AppKit、AVFoundation、SwiftUI、Charts。部署目标 macOS 13，和你的 Info.plist 一致。把 `Rain/` 整个拖进 Xcode 工程（勾选 iAWriterClone target）即可。

下面的类名和属性名（`MainWindowController`、`textView`、`editorScrollView`、`editorContainer`、`topBar`、`bottomBar`、`ThemePalette.background / text / secondaryText / dimmedText / isDark`）是从你现在的 App 二进制里读出来的。如果源码里的名字不一样，按实际名字替换。

> 这些 Swift 文件是在 Linux 上写的，只做过语法检查，**还没有用 Xcode 编译过**。第一次编译时如果有类型报错，大多是 API 签名的小差异，照报错改就行。

## 1. 创建

```swift
// MainWindowController.swift
private var rain: RainController!

// 在 textView / editorScrollView / editorContainer 都建好之后：
rain = RainController(textView: textView, scrollView: editorScrollView, container: editorContainer)
rain.attach(to: window!)
rain.apply(RainTheme(palette: currentPalette))      // 见第 5 步
rain.onLevelChange = { [weak self] level in self?.rainBtn.title = "Rain · \(level.name)" }
rain.onStatus = { [weak self] text in self?.rhythmLabel.stringValue = text }
```

## 2. 转发两个文字回调

```swift
func textView(_ textView: NSTextView, shouldChangeTextIn range: NSRange, replacementString: String?) -> Bool {
    rain.textView(textView, willChange: range, replacement: replacementString)
    return true                       // 你原来的 smart pairs 等逻辑照旧
}

func textDidChange(_ notification: Notification) {
    // …原有的高亮、统计、预览刷新…
    rain.textDidChange()
}
```

如果你的 smart pairs 在 `shouldChangeTextIn` 里自己插入文字并返回 `false`，在插入前也调用一次 `rain.textView(_:willChange:replacement:)`。

## 3. 底栏放雨洼，顶栏放 Rain 按钮

```swift
bottomBar.addSubview(rain.puddleIndicator)             // 建议居中，宽 110 高 22
rain.puddleIndicator.translatesAutoresizingMaskIntoConstraints = false
NSLayoutConstraint.activate([
    rain.puddleIndicator.centerXAnchor.constraint(equalTo: bottomBar.centerXAnchor),
    rain.puddleIndicator.centerYAnchor.constraint(equalTo: bottomBar.centerYAnchor),
    rain.puddleIndicator.widthAnchor.constraint(equalToConstant: 110),
    rain.puddleIndicator.heightAnchor.constraint(equalToConstant: 22),
])

// 顶栏按钮，和 focusBtn / typewriterBtn 同样的样式
rainBtn = makeToolbarButton(symbol: "cloud.rain", tip: "Rain：打字的节奏会变成雨声 (⌘⌥R)", action: #selector(toggleRain))
@objc func toggleRain() { rain.toggleRain(); rainBtn.contentTintColor = rain.isRaining ? palette.caret : palette.toolbarIcon }
```

你的 App 会在打字时淡出顶栏和底栏。雨洼最好保持在 0.75 透明度，不跟着淡出，这样字落下去时看得见。

## 4. 菜单与快捷键（建议）

| 功能 | 快捷键 | 调用 |
| --- | --- | --- |
| 开始 / 停止下雨 | ⌘⌥R | `rain.toggleRain()` |
| 听雨（把当前段读成雨声） | ⌘J | `rain.listen()` |
| 雨洼 | ⌘⇧J | `rain.togglePuddle()` |
| 雨后（本次写作的天气） | ⌘⌥W | `rain.showReport()` |

## 5. 主题

```swift
extension RainTheme {
    init(palette p: ThemePalette) {
        self.init(background: p.background, text: p.text, secondaryText: p.secondaryText,
                  dimmedText: p.dimmedText, isDark: p.isDark)
    }
}
```

切换主题（⌘⇧D）时再调用一次 `rain.apply(...)`。窗上雨显示在滚动视图后面，所以 `RainController` 会把 `textView.drawsBackground` 和 `editorScrollView.drawsBackground` 都设成 `false`。你需要让 `editorContainer` 的背景（layer 的 backgroundColor）负责画纸色。

## 6. 偏好设置（可选）

在 `AppSettings` 里加 `rainVolume`、`rainGlass`、`rainCadence`、`rainFall`、`rainThunder` 这几项，分别对应：

- `rain.sound.volume`
- `rain.glass.isHidden`
- `rain.cadenceView.isHidden`
- 是否调用 `fallOverlay`（在 `dropIntoPuddle` 里加个开关）
- `rain.thunderEnabled`
