# HAIZ 折光 / REFRACTION

独立实验，暂不建议日用。基于 #149 的 d14a53a5a352cdca4da91781837be72ba9156db9，保留 Substance 的今日、错题本、课程、年轮和印票流程。代码版本 415ffd3。主站从 main 发布，本实验只提供本地入口。没有迁移正式版身份或修改后端。Android 使用 space.haiz.app.refraction，独立应用数据，关闭正式更新通道。浏览器请用独立端口，浏览器存储按源隔离。

## 构建与入口

完整检出仓库，在根目录执行。测试环境为 Node 24、JDK 21、Android SDK 36，ANDROID_HOME 指向本地 SDK。网页版与 APK 共用编译输出，各自打包前重新构建。

```sh
git switch experiment/app-liquid-glass-native
cd native
npm ci
npm ci --prefix web
npm --prefix web test

# Debug，产物在 android/app/build/outputs/apk/debug/app-debug.apk
npm run build
(cd android && ./gradlew :app:assembleDebug)

# 浏览器需保留 ORT 与 3D 资源
npm run web
node scripts/prepare-www.mjs --web
python3 -m http.server 5298 --directory www --bind 127.0.0.1
```

- [创建本机身份](http://127.0.0.1:5298/)或[体验示例数据](http://127.0.0.1:5298/?demo=1#/today)。demo=1 仅在没有上次身份时创建示例。
- [光学试验台](http://127.0.0.1:5298/glass.html)也在「我 → 高级与关于」中。斜线底图可停，颜色用 Sweep 切换，帧率计显示页面 rAF。保存、滑动清除只读写 refraction.test。此页包含下表组件、GlassCounter 及 GlassCarousel。
- 本次 Debug 文件 SHA-256 为 cb288025dfa8f2a5372fbbde7e12fd8ad754ad30e41f4e15555d21a78c4fcc25，已通过 apksigner verify。不同开发机的 debug 签名会不同。

## 依赖与组件

[官方文档](https://liquidglass.onemorethink.dev/docs) 标记 v3.4 Beta。本次按 [上游源码](https://github.com/bilalgursen/liquid-glass/tree/7780238992b64e7938f45a8273a42c84c7e68f1c/src/components/liquid-glass) 复制，未用 npm 同名库。40 个源码文件经 diff -qr 核对，着色器、弹簧、回退均未改动。MIT © 2026 Bilal Abdullah Gürşen，见 web/LICENSE.liquid-glass 和包内 LiquidGlass-LICENSE.txt。React 与 React DOM 19.3.1、Tailwind CSS 4.3.5 使用 MIT，@ui-sdk/core 与 react 同为 0.1.0-beta.13，Apache-2.0。附 Refraction-dependencies.txt。版本锁在 web/package-lock.json。HAIZ 自有作品仍按仓库原有许可。官方 Skill 安装于项目外的独立工作区。

| 场景 | 使用和边界 |
|---|---|
| 全局 | 按最新反馈保留原 Dock 及搜索、长按、专注控制，侧轨只改实验名称判断。原导航材质不计作官方玻璃。按钮 Press、工具栏 GlassSearch、通知 Popover、账户 Menu Grow、Toast 处理其他公共操作。|
| 页面尾部 | 所有 PageHost 共用一个无指针事件的底部渐隐层，位于导航下方。IntersectionObserver 观察原有底部留白，最后 120px 内衰减到零，短页自动隐藏，减少动态效果时关闭过渡。独立登录、弹层、内嵌场景不叠加。|
| 今日与课表 | 日期 Dialog Rise、Date Reel、快速新增 Popover Unfold、Input、截止时间、Dropdown Open、Checkbox、WeekPicker 使用 GlassTabs 内置 Lens Travel。导入仍需预览确认。|
| 学习与成长 | Search、Accordion、Tabs、Select、RangeSlider、导出 ActionButton Merge。保留原课件、手动批改、年轮、周数据与图表。|
| 信箱 | GlassBadge Flow，Date Reel、Input、Select、Dialog、SlideToConfirm Drag 和 sweepPage。原有三种抵达条件、邮票、工坊手动印制及历史记录继续使用。|
| 其他 | 设置 Switch、身份字段、登录选择、教师表单、专注时间等复用适配器。GlassCard 和 Button Group 在基准页可体验。长文、文件、复杂编辑器、部分原生日期、地图、画境和旧设计实验室保留专用交互。|

## 验收与回归

第一轮逐页检查发现学习、个人页等宽度越界及输入边框冲突。修正布局、Date Reel 输入样式和主题同步。第二轮处理登录背景自带表单、窄屏试验台、日期与储存，随后按反馈恢复原导航并复测滚动。7 组对比图均为左侧 Afterword，右侧折光。

[今日](refraction/compare/today.png) · [课表](refraction/compare/schedule.png) · [学习](refraction/compare/study.png) · [成长](refraction/compare/growth.png) · [信箱](refraction/compare/post.png) · [校园](refraction/compare/campus.png) · [我](refraction/compare/me.png)

- TypeScript、Vite、Capacitor 同步和 Gradle Debug 构建通过。99 项 Node 测试通过 98 项，线上更新清单测试默认跳过。原有两项检查正式包名的测试已调整为检查折光包名和启动名称。
- Chrome 390×844 触摸视口检查 17 条主路由及校园社团、地图，共 19 个页面。每页核对起始、距底 60px、触底三个位置。短页无羽化，所有页末强度为零。网页启动后可在临时目录安装 playwright@1.61，拷入 refraction/check.mjs，安装 Chromium 后运行 node check.mjs，或用 CHROME 指定浏览器路径。
- 实际操作覆盖创建本地身份、添加定时待办并刷新、四主页切换、打开信箱、填写并滑动寄信、显示在途信、桌面快捷搜索、深色及无 WebGL2 加减少动态效果。基准页验证时段、保存、浮层、菜单、弹窗及波前。未逐一完成所有组件的触摸和异常路径。
- macOS Safari 实际打开今日并展开和收回待办。远程自动化未开启，未采集 Safari 帧时间。另用 Playwright WebKit 检查 7 个主要页面。Android 15 ARM64 模拟器安装与覆盖本实验包成功，WebView 124 完成本地身份创建、今日、学习、我和滑动复测。未测试 Android 实机或 iOS Safari / WKWebView，未验证跨天真实送达、完整手工印刷、生产账号、在线资源下载和所有导入导出组合。

## 性能

单次本地运行，样本身份，非设备总体结论。通过 HTMLCanvasElement.getContext 记录不同 WebGL2 对象并计数 draw 调用。rAF 每 500ms 尝试切换路由，约 6.5 秒，另行滚动今日列表约 6.5 秒。时间为毫秒，堆为浏览器估计值。视频另录。

| 指标 | macOS Chrome for Testing 151，Apple M5 Metal | Android Chrome 124，模拟器 SwiftShader |
|---|---:|---:|
| 首次内容绘制 FCP | 236 | 767 |
| 初始 WebGL2 对象 / 静置 2 秒新增绘制 | 3 / 0 | 2 / 0 |
| 切页 FPS | 59.2 | 4.1 |
| 切页 p50 / p95 / p99 | 16.7 / 17.7 / 32.3 | 33.4 / 750 / 1800 |
| 切页超过 50ms 帧数 | 1 / 385 | 13 / 27 |
| 滚动 FPS | 59.9 | 20.7 |
| 滚动 p50 / p95 / p99 | 16.7 / 17.6 / 17.7 | 33.4 / 133.3 / 216.6 |
| JS 堆初始 → 切页后 → 滚动后，MB | 20.3 → 13.7 → 20.1 | 68 → 68 → 68 |

- 最终 Vite 输出 64.9 MiB，基线 63.9 MiB。所有 JS，包括独立入口，从 1671 KiB / 29 块到 2538 KiB / 37 块。完整 Web 预览另含校园、WASM 等资源。开发环境以 now 参数固定到周五并插入 120 条测试待办，8236px 页面滚动 7 秒，Chrome 60.0 FPS，p95 为 17.7ms，JS 堆 35.3 MB。
- 普通玻璃共享主渲染器，滑杆、开关、复选框另用共享控件渲染器，每个控件有自己的画布。静置绘制计数不变仅说明被监测的 GL 调用停止。两端切页后均回到 10 个 DOM canvas，上下文数未继续增长。强制丢失一个上下文后，进入学习页可建立新上下文并继续绘制，旧对象仍是 lost。未证实原位完全恢复，也没有长期泄漏结论。
- Android 模拟器 host GPU 初测出现透明画布，切换 SwiftShader 后可见。最终包模拟器启动 Activity 885ms，进程 PSS 约 86 MiB，Activity 时间不等于首屏可操作。前轮软件渲染的 WebView gfxinfo 260 帧中 251 帧卡顿。模拟器未达日用要求。沿用官方 WebGL2 不可用回退和系统减少动态效果。没有为仍然暴露 WebGL2 的慢 GPU 强制替换材质，低性能设备的自动降级仍需验证。
