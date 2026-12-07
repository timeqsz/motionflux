# 结构化导演分镜脚本 · `Motion.md`（`motion-md-1`）

`Motion.md` 是面向 AI Agent 与人类导演的可执行分镜契约：用一份结构化 Markdown 同时锁定**镜头帧预算、重叠转场、3D 模型与运镜、程序化音效节拍点与文案阅读密度**，可直接通过 CLI 校验、编译为 Stage 工程（[stage/README.md](../stage/README.md)），或一步审计并渲染为母带视频。

---

## 1. 标准工作流

```sh
# 1. 初始化空白 Stage 底座与 Motion.md（默认 2D，传 --3d 预挂载 WebGL/Three.js 画布）
node scripts/motion.mjs init work/demo --aspect 16:9 --fps 60 --duration 180
node scripts/motion.mjs init work/demo-3d --3d --aspect 16:9 --fps 60 --duration 180

# 2. 校验分镜预算、音效与文案阅读速率（COPY_TOO_DENSE 预警）
node scripts/motion.mjs plan work/demo/Motion.md --out work/demo/stage.plan.json

# 3. 将编写好的 Motion.md 编译为完整可定制 Stage 工程
node scripts/motion.mjs compile work/demo/Motion.md --out work/demo-stage

# 4. 也可直接对 Motion.md 跑防穿帮审计与母带级导出
node scripts/motion.mjs audit work/demo/Motion.md --contact work/demo/contact.png
node scripts/motion.mjs render work/demo/Motion.md --out work/demo/master.mp4 --quality cinema --audit
```

---

## 2. `Motion.md` 语法参考

```markdown
---
title: Product Release 2.0
width: 1920
height: 1080
fps: 60
accent: #60a5fa
theme: obsidian
quality: cinema
---

## Scene hero: Launch Hook
- duration: 2.5s
- layout: studio-3d
- model: ./product.glb
- camera: orbit(-22deg -> 18deg, elevation: 20deg, distance: 2.8)
- sfx: sub-hit@0f, whoosh-soft@8f, pop-soft@24f
- badge: RELEASE 2.0
- eyebrow: DETERMINISTIC STAGE + 3D GLTF
- headline: Ship Motion Without Compromise
- subhead: Real HTML/CSS typography paired with optional Three.js glTF scenes.
- metrics: 60 FPS | Smooth Master, 0 Errors | Audited DOM

## Scene metrics: Verified Pipeline
- duration: 2.0s
- layout: metrics
- transition: wipe-left 18f
- sfx: whoosh@0f, pop-soft@12f, chime@32f
- eyebrow: PRODUCTION BENCHMARK
- headline: Zero-Defect Delivery
- metrics: 60 FPS | Master Lock, 100% | Local & Offline, CRF 15 | Cinema Slow
```

### 全局 Frontmatter 字段

| 字段 | 含义 | 默认值 |
|---|---|---|
| `title` | 影片标题 | `MotionFlux Production` |
| `width` / `height` | 舞台像素尺寸（160–3840） | `1920` / `1080` |
| `aspect` | 画幅比例预设：`16:9`（1920×1080）、`9:16`（1080×1920 竖屏自适应上下构图）、`1:1`（1080×1080）、`4:5`（1080×1350）；也可由 CLI `--aspect` 覆盖同一份 `Motion.md` 一稿多投 | `16:9` |
| `fps` | 帧率（商业宣传片推荐 `60`） | `60` |
| `accent` | 主题强调色（`#RRGGBB`） | `#38bdf8` |
| `theme` | 配色基调：`obsidian`（深邃黑曜）、`slate`（冷石板蓝灰）、`ivory`（明亮象牙白） | `obsidian` |
| `quality` | 默认渲染画质预设：`cinema` 或 `standard` | `cinema` |
| `bgm` / `bgmGain` | 可选本地背景音乐相对路径与音量（如 `./bgm.mp3`） | — |

### 分镜（`## Scene <id>: <标题>`）指令

| 指令 | 适用值与说明 |
|---|---|
| `duration` / `frames` | 该镜头时长，支持秒（`2.4s`）或帧（`144f`），编译器自动累加精确 `[startFrame, endFrame]` |
| `layout` | `hero`（居中主视觉）、`split`（左文右窗）、`terminal`（命令行窗口）、`metrics`（大字指标卡）、`feature-grid`（编号特性网格）、`studio-3d`（WebGL/Three.js 3D 舞台 + HUD，支持 `- model:` 加载 `.glb`/`.gltf`）、`closing`（收尾定版） |
| `model` | 可选外部 `.glb` / `.gltf` 3D 模型相对路径（如 `./product.glb`），配合 `layout: studio-3d` 自动居中归一化并在每帧通过 `setTime()` 同步模型内嵌动画（详见 [studio.md](../atoms/studio.md) 与 [3d-stage.md](3d-stage.md)） |
| `transition` | 与上一镜头的无缝重叠转场：`cut`、`crossfade 18f`、`wipe-left 18f`、`wipe-up 16f`、`slide-left 18f`、`zoom-through 20f` |
| `camera` | 三维/舞台运镜：`orbit(-24deg -> 22deg, elevation: 20deg, distance: 2.3)`、`push-in(0.95 -> 1.04)`、`pan`、`static` |
| `sfx` | 相对本镜头起点的程序化音效节拍点，如 `sub-hit@0f, whoosh-soft@0.2s, pop-soft@16f(gain=0.5,pitch=1.1)` |
| `badge` / `eyebrow` / `headline` / `subhead` | 徽章、眉题、主标题与副标题文案（`plan` 自动核算每秒阅读负荷，超载报 `COPY_TOO_DENSE`） |
| `metrics` | 逗号分隔的 `数值 \| 标签` 列表，自动开启 `tabular-nums` 等宽数字排版 |
| `item` / `items` | 分号分隔的 `小标题 \| 说明` 卡片或要点行 |
| `code` | 单行命令或使用围栏代码块写入多行终端演示内容 |

---

## 3. 何时直接改 `Motion.md`，何时下沉改 `index.html`

- **快速成片、结构化排版、多画幅一稿多投**：直接编写或修改 `Motion.md`，通过 `plan` 校验阅读节奏后 `render Motion.md --quality cinema --audit` 一步出片，或 `compile` 生成干净 Stage 工程。
- **深度定制 UI 交互、SVG 矢量动画或自定义 Three.js 场景**：先用 `init work/<dir>`（或加 `--3d`）或 `compile Motion.md --out work/<dir>` 生成空白/基准底座，再直接在 `work/<dir>/index.html` 中自由编写任意 DOM / CSS / SVG / WebGL 代码。
