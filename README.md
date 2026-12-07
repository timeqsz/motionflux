# MotionFlux

MotionFlux 是一套零依赖、确定性的 **`Motion.md` 导演分镜编译器 + HTML/CSS/SVG/WebGL/WebGPU 动效舞台底座（含可选 Three.js + glTF 三维能力）+ 53 个二维动效原子 + 参考视频拆解 Skill**。

- **`Motion.md` 导演分镜与多画幅自适应编译**（[references/motion-md.md](references/motion-md.md)）：用结构化 Markdown 定义帧预算、无缝镜头转场（`crossfade` / `wipe-left` / `slide-left` / `zoom-through`）、3D 模型与运镜、程序化音效节拍与阅读负荷预算；原生支持 `--aspect 16:9 | 9:16 | 1:1 | 4:5` 横竖屏自适应编译。
- **零依赖内置 MCP 服务**（[references/mcp.md](references/mcp.md)）：`node scripts/motion.mjs mcp` 一行命令将环境自检、空白工程初始化、`Motion.md` 规划编译、Chrome 视觉审计（带多模态联版图回传）、母带渲染与参考片切镜探测暴露为标准 MCP 工具。
- **Stage 底座与智能审计 2.0**（[stage/README.md](stage/README.md)）：用完整浏览器渲染能力（现代排版、CSS/SVG/`backdrop-filter`、图片/视频、WebGL2/WebGPU/Three.js）从零搭建动效，支持确定性逐帧捕获（CDP 全页截图）、交互式预览条、**WCAG 对比度 + DOM 几何防穿帮审计（附精确 CSS `selector` 与 `fix` 修复建议）**，以及**零外部 API Key 的程序化音效与多轨音频混音**。
- **轻量 3D 舞台与 glTF/PBR 辅助套件**（[atoms/studio.md](atoms/studio.md) · [references/3d-stage.md](references/3d-stage.md)）：单文件自包含 `atoms/studio.mjs`（内置 Three.js 0.180 与 `GLTFLoader`），提供外部 `.glb`/`.gltf` 模型归一化加载与动画时间同步（`loadModel`）、柔光渐变+吸光黑旗 PMREM 环境、11 种通用 PBR 材质与 4x MSAA 轻量后处理。
- **运行环境自检与自动安装**（[references/install.md](references/install.md)）：内置 `doctor`（Node 22+、浏览器、WebGL2、WebGPU、FFmpeg 全量诊断）、`setup [--apply]`（默认 Dry-Run 预览，免 `sudo` 用户态优先安装）与裸机引导脚本 `scripts/env.sh` / `scripts/env.ps1`。
- **53 个独立二维原子**（[atoms/README.md](atoms/README.md) · [原子清单](assets/catalog.md)）：零依赖纯函数 `.mjs`，可在 Stage 中直接 `import`，也可单独拷进任何宿主工程。
- **参考视频拆解**：结合宿主看片工具与 `breakdown` 命令，输出「原片＋同步原子分轨」拆解动图/视频。

## 快速使用

```sh
# 1. 环境自检与按需安装
node scripts/motion.mjs doctor
node scripts/motion.mjs setup

# 2. 初始化空白 Stage 底座（可选 --3d 预挂载 WebGL/Three.js 画布）、审计与渲染
node scripts/motion.mjs init work/demo --width 1920 --height 1080 --fps 60 --duration 180
node scripts/motion.mjs init work/demo-3d --3d --aspect 16:9 --fps 60 --duration 180
node scripts/motion.mjs audit work/demo/index.html --contact work/demo/contact.png
node scripts/motion.mjs render work/demo/index.html --out work/demo/demo.mp4 --quality cinema --audit
node scripts/motion.mjs serve work/demo/index.html --port 4178
```

## 开发与验证

```sh
npm ci
npm run typecheck
npm test
npm run verify
npm run test:browser
```

`npm run build` 构建 Stage 运行时（`stage/runtime.mjs`）、3D 舞台辅助模块（`atoms/studio.mjs`）、CLI（`scripts/motion.mjs`）、53 个独立原子和可安装的 Skill ZIP（`dist/downloads/motionflux.zip`）。

早期动效周期表索引构思参考了 Kazuki Akamine 的 [Motion Periodic Table](https://selected.musabi.ac.jp/y2015/di/s01)。按 [MIT](LICENSE) 分发；第三方说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
