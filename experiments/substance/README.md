# Afterword IV · Substance（App 线）

分支 `experiment/substance-app`，基于 #145（`claude/project-thread-haid3y`）。只是下文实验版（`space.haiz.app.afterword`）；正式版入口、`release.json`、液态底栏、侧栏和页面转场都没有改。

| 文档 | 内容 |
|---|---|
| [INVENTORY.md](INVENTORY.md) | 现有功能清单：每天用 / 偶尔用 / 重复 / 未验证 / 装饰 |
| [APPLE.md](APPLE.md) | Apple 资料里的原则，各自变成了哪个决定；没看到的也写明 |
| [PERFORMANCE.md](PERFORMANCE.md) | 真机报告复核、SwiftShader 分项测量、改了什么、需要你在手机上做什么 |
| [LAB.md](LAB.md) | 设计实验室四个实验：参考 → 复现 → 强化 → 进入 App 的路径 |
| [LEARNING-CONTRACT.md](LEARNING-CONTRACT.md) | 海中智能 → 学习页的稳定接口 |
| [ACCEPTANCE.md](ACCEPTANCE.md) | 独立验收 |
| [skill/SKILL.md](skill/SKILL.md) | 给后续模型用的设计 Skill |

## 今日首屏能看到什么（390×844，`?now=` 固定在 12 月 11 日周五）

| 时刻 | 课（看得到 / 总数） | 今天要做的（看得到 / 总数） | 页面总高 |
|---|---|---|---|
| 07:20 上学前 | 7/8 → **8/8** | 0/4 → **3/5** | 1680 → 1427 |
| 10:20 课间 | 5/6 → **8/8** | 0/4 → **2/5** | 1694 → 1468 |
| 15:30 下午课 | 3/3 → 3/3 | 2/4 → **3/5** | 1517 → 1447 |
| 19:10 晚上 | 1/1 → 已上完收成一行 | 4/4 → 4/5 | 1364 → 1370 |

「总数」从 4 变 5，是因为明早 07:40 前要交的背诵现在算今晚的事。360×800（vivo S10 的 CSS 尺寸）同样没有一个时刻变差。对比图在 `compare/today-*-before-after.jpg`。

## 截图

`compare/` 里都是 headless Chromium 软件渲染：今日前后对比（四个时刻）、暗色、低配档、桌面今日 / 学习 / 实验室、顶栏玻璃 vs 滚动边缘、实验室的玻璃三档 / 面板 / 展开。
