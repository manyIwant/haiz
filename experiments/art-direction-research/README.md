# HAIZ APP · 艺术指导研究与原创设计提案「下文」

> 第三阶段 · 2026-12-05 · 状态：**提交审核**。只有得到认可，才进入完整资产制作与工程实现。
> 本目录是独立实验，没有修改正式 App、线上网站、Signal 实验、实验 002 或 Intelligence 研究分支。

## 打开方式

在仓库根目录运行 `python3 -m http.server 8123`，然后打开：

| 页面 | 地址 |
|---|---|
| 可浏览的提案（主文件） | `/experiments/art-direction-research/index.html` |
| **第三轮展示页** | `/experiments/art-direction-research/v3/index.html` |
| 第三轮 · 邮票工坊（可亲手操作，`?step=` 跳步，`?silent=1` 静音） | `v3/workshop.html` |
| 第三轮 · 四个系列 · 同一张版四种媒介 | `v3/series.html` |
| 第三轮 · 复刻实验 R1–R6（原件对照） | `v3/replicas.html` |
| **第二轮展示页** | `/experiments/art-direction-research/v2/index.html` |
| 第二轮 · 仪式原型（32 秒，`?t=秒` 冻结） | `v2/ritual.html` |
| 第二轮 · 第一辑邮票（雕刻引擎 0.2） | `v2/stamps.html` |
| 第二轮 · 信息确定性四通道 | `v2/certainty.html` |
| 关键屏原型（可播放、可拖动时间） | `/experiments/art-direction-research/proto/index.html?flow=intake` |
| 验证样本 | `samples/mark.html`、`samples/confirm.html`、`samples/numerals.html`、`samples/light.html` |

原型的 `flow` 可以是 `home`、`intake`、`notify`、`courses`、`zoom`、`focus`；加 `&t=秒` 冻结在某一刻，加 `&lamp=moon|jade|dusk` 换灯色。

## 内容

| 交付物 | 位置 |
|---|---|
| 精选参考档案（13 个案例 × 10 项） | `index.html#archive`，数据在 `data/cases.js`，纯文本版 `RESEARCH.md` |
| 研究报告与七条结论 | `index.html#findings` |
| 关键截图与动效分析（帧条） | `refs/`（46 张，已缩小） |
| 原创方向「下文」 | `index.html#concept`，摘要 `PROPOSAL.md` |
| 资产清单（11 项） | `index.html#assets` |
| App 关键屏 | `index.html#screens`，图片在 `shots/` |
| 动态分镜（6 组） | `index.html#boards` |
| 交互规范 | `index.html#spec` |
| 制作路线 | `index.html#road` |
| 未来信箱（重点方向） | `index.html#post` |
| HAIZ POST 邮票引擎与邮票库 | `future-post/stamp.js`、`future-post/gallery.html` |
| 邮票工坊（可上手） | `future-post/workshop.html` |
| 双联邮票：分离、显影、抵达、回信、重逢 | `future-post/diptych.html` |
| 重逢纹（三年积累的作品） | `future-post/rosette.html` |

## 研究方法与诚实说明

- 每个网站都用 Playwright 驱动的 Chromium 实际打开（桌面 1440×900，必要时 390×844 手机视口），滚动、移动鼠标、点击入口，全程录屏后抽帧。文章导出全文阅读。VIGA、TUMI 两段视频逐帧看完，每 3 秒抽一帧。
- **没有看到的**：Awwwards（Immersive Garden、Flighty 页面）与 Commarts（Times Two 页面）被本环境网络拦截（upstream request failed）；landing.love 停在 Cloudflare 验证页；SiteInspire 停在 Vercel 安全检查页；Mobbin、Refero 只看到公开首页，库需要登录。
- **部分看到的**：Unseen 第一次只看到入口门，后来用脚本点“Enter without audio”进入，截到 6 张进门后的画面，但进门后的录屏因脚本中途报错没有保存。Codrops 用 curl 会遇到 Cloudflare 验证，改用浏览器打开成功。
- **App 本身**：Not Boring、Flighty、Things 都是 iOS App，本环境不能安装，只看了官网展示的实机画面与演示视频；关于“手感”的判断来自这些公开演示与 Not Boring 的设计文章。
- 用户提到的“明信片投进碎纸机长成树”的 App 没有找到原作（Animade 的 plantable postcards 页面 404），没有当作已体验的参考。
- 截图、帧条只用于内部研究，版权归原作者。原始录屏较大，只放在项目文件里，不进仓库。

## 文件

```
index.html           可浏览的提案
PROPOSAL.md          方向摘要
RESEARCH.md          参考档案纯文本版（tools/report.mjs 生成）
data/cases.js        档案数据
kit/                 设计变量、三点标、时数字、三拍、声音、海口日光；fonts/ 为 Noto Sans SC 子集（SIL OFL 1.1）
proto/               关键屏原型（确定性时间线，分镜帧就是真实动画的截图）
samples/             四个验证样本
future-post/         未来信箱：邮票引擎、邮票库、工坊、双联、重逢纹
refs/                参考截图与帧条（缩小）
shots/               原型截帧（390×844 @2x）
tools/               font.py（取字体子集）、frames.mjs（截分镜帧）、report.mjs（生成 RESEARCH.md）
```

重新生成：`python3 tools/font.py`（改了文字后）· `node tools/frames.mjs`（改了原型后，需本地服务器）· `node tools/report.mjs`（改了档案后）。

所有示例中的人名、班级、通知内容均为虚构。

## 第三轮文件（`v3/`）

| 文件 | 作用 |
|---|---|
| `media.js` | WebGL2 媒介渲染器：雕版（抖动线雕）、孔版（网点 + Kubelka-Munk 叠色）、压印（法线 + 侧光 + 烫金）、蓝晒（曝光 + 水洗） |
| `plate.js` | 制版：15 主图、8 背景、6 版式、多套油墨；五层“版”（明暗、起伏、套色、第三墨、线稿） |
| `compose.js` | 智能 / 随机构图与系列规则；每条理由标注“实”或“候选”；spec 可复现（`haiz-post/0.3`） |
| `paper.js` | Verlet 纸张物理：齿孔连桥、撕裂、纤维 |
| `refs-cc0/` | 史密森尼国家邮政博物馆开放获取（CC0）原件 10 张 |
| `vendor/spectral.js` | spectral.js 3.0.0（MIT，附 LICENSE） |
| `shots/` | 工坊四种媒介逐步截图 |

授权原则：CC0 图像直接使用；MIT 代码随许可证引入；无许可证的代码只学习方法、自己实现。
