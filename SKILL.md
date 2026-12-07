---
name: motionflux
description: 用 Motion.md 导演分镜契约、HTML/CSS/SVG/WebGL/WebGPU 确定性舞台底座（含可选 Three.js + glTF 三维能力）制作高质量动效与视频（含环境自检安装、WCAG/DOM 防穿帮审计、镜头转场、程序化音效与 53 个零依赖动效原子），或拆解参考视频动作时间线。
---

# MotionFlux

MotionFlux 负责三件事：**制作 2D/UI/数据/3D 动效与视频**、**提供可复用的纯函数动效原子**、**拆解参考视频动作时间线**。

- 用户要“做视频 / 做宣传片 / 做 UI 动画 / 按参考重建”：先用 `Motion.md` 分镜契约（[references/motion-md.md](references/motion-md.md)）规划镜头与节奏，从零搭建干净的 **HTML/CSS/SVG/WebGL/Three.js Stage 底座**（[stage/README.md](stage/README.md)）；需要三维时启用 `--3d` 与 [atoms/studio.md](atoms/studio.md) 加载 `.glb`/`.gltf` 模型或自定义 Three.js 场景（规范见 [references/3d-stage.md](references/3d-stage.md)），经 `audit` 防穿帮（含 WCAG 对比度与精确选择器修复建议）后用 `--quality cinema` 导出母带级视频。
- 用户只要“给现有代码加一个具体动作”（如弹簧位移、逐字解码、粒子波纹）：从[原子清单](assets/catalog.md)按需拷贝独立 `.mjs` 原子接入宿主。
- 用户要“拆参考视频 / 问这里是怎么动的”：按时间码交付证据化拆解和「原片＋同步分轨」时间轴，不默认生成新片。

## 0. 环境自检与自动安装（首次运行或缺依赖必跑）

不要假设机器已装齐浏览器、GPU 驱动或 FFmpeg；先自检、缺项即装（详见 [references/install.md](references/install.md)）：

```sh
node scripts/motion.mjs doctor
node scripts/motion.mjs setup          # 默认 Dry-Run 预览缺失项安装命令
node scripts/motion.mjs setup --apply  # 自动安装（优先免 sudo 用户态）并复核
```

若裸机连 Node.js 22+ 都未安装，先运行 `sh scripts/env.sh check` / `sh scripts/env.sh install`（Windows 用 `scripts/env.ps1`）。

## 1. 用 Stage 底座与 `Motion.md` 制作动效与视频

直接在浏览器完整渲染引擎（HTML + CSS Flexbox/Grid + 现代排版 + SVG + `<img>`/`<video>` + 可选 WebGL2/WebGPU/Three.js）上构建，不套用固定商业模版：

1. **初始化空白底座或编译 `Motion.md` 分镜脚本（支持 `--aspect 16:9|9:16|1:1|4:5` 多画幅适配）**：
   ```sh
   node scripts/motion.mjs init work/<project> --aspect 16:9 --fps 60 --duration 180
   node scripts/motion.mjs init work/<project-3d> --3d --aspect 16:9 --fps 60 --duration 180
   # 校验/编译自定义 Motion.md 导演脚本（详见 references/motion-md.md）：
   node scripts/motion.mjs plan work/<project>/Motion.md
   node scripts/motion.mjs compile work/<project>/Motion.md --out work/<project>-9x16 --aspect 9:16
   ```
2. **构建舞台、转场、3D 场景与音效**：
   - 在 `index.html` 中用 `[data-mf-scene="<id>"]` 划分镜头，在 `scenes` 中声明 `transitionIn: { kind: 'crossfade' | 'wipe-left' | 'wipe-up' | 'slide-left' | 'zoom-through', durationFrames }` 实现无缝重叠转场。
   - **当需要三维展示时**：启用 Three.js / WebGL2 / WebGPU，引入 `/__motionflux/atoms/studio.mjs`（[atoms/studio.md](atoms/studio.md)）挂载到舞台 `<canvas data-mf-allow-bleed>`，优先使用 `loadModel('./model.glb')` 加载外部 `.glb`/`.gltf` 模型并用 `setTime()` 同步帧时间，或搭配通用 PBR 材质（裸金属保持 `clearcoat: 0`）、柔光环境与 `createStudioBackdrop`，避免用简单方块硬拼复杂产品，详见 [references/3d-stage.md](references/3d-stage.md)。
   - 运动控制使用 `stage/runtime.mjs` 导出的 `spring` / `remap` / `cameraRig2D` / `beatPulse`、CSS/WAAPI 动画，或按需 `import` `/__motionflux/atoms/<ID>.mjs` 纯函数。
   - 在 `audio` 中声明程序化音效（`whoosh`、`whoosh-soft`、`pop`、`pop-soft`、`tick`、`click`、`sub-hit`、`riser`、`chime`、`shutter`）或本地配乐，声画节拍逐帧对齐。
3. **智能防穿帮审计 2.0（交付前必跑）**：
   ```sh
   node scripts/motion.mjs audit work/<project>/index.html --contact work/<project>/contact.png --out work/<project>/audit.json
   ```
   - `audit` 在真实 Chrome 中检查越界裁切（`CLIPPED_OUTSIDE_STAGE`）、文字溢出（`TEXT_OVERFLOW`）、元素重叠（`ELEMENT_OVERLAP`）、**文字背景对比度不足（`LOW_CONTRAST_TEXT`，WCAG AA）**、坏资源与安全区侵入，为每条问题返回精确 `selector` 与 `fix` 修复建议，并输出 `contact.png` 联版图。
   - **有 error 必须先修完再交付**，并实际查看 `contact.png` 核对构图、层级与可读性。
4. **母带级渲染与成片解码抽检**：
   ```sh
   node scripts/motion.mjs render work/<project>/index.html --out work/<project>/output.mp4 --quality cinema --audit
   ```
   - 正式成片默认 `60 fps` 并开启 `--quality cinema`（H.264 `-preset slow -crf 15` / VP9 `-crf 16` + `256k` 音频）；透明贴片导出 `.mov`（ProRes 4444）或 `.webm` 加 `--transparent`；导出后从最终 `.mp4` 解码抽帧目视复核。

## 2. 单独使用 53 个动效原子

当宿主已有自己的渲染循环（React / Canvas / Three.js / 游戏引擎）时，无需引入整个 Stage：

1. 在[原子清单](assets/catalog.md)按属性或效果找 ID，再读对应的 `atoms/<ID>.md`。
2. 拷贝所需 `atoms/<ID>.mjs`（零依赖纯函数），每帧传入 `frame` 和 `durationFrames` 获取这一帧的数值/几何。接口约定见[原子接口](atoms/README.md)。

## 3. 拆参考视频与 MCP 接入

1. **自动探测切镜与联版抽帧**：运行 `node scripts/motion.mjs inspect-video <ref.mp4> --out work/study` 自动通过 FFmpeg `scdet` 识别镜头切点、输出 `source-sheet.png` 原片联版图并生成 `breakdown.template.json`；沿用原片时间码看片，不拿文案猜动作。
2. **按对象记变化**：同一对象从入场到落定沿用同一名称，区分观察（observed）、推断（inferred）与未知（unknown），不虚构曲线或插件。
3. **画在原片下方**：按原子分轨，一次连续动作是一块，同轨重复不合并、重叠时错层；运行 `node scripts/motion.mjs breakdown work/study/breakdown.json --out work/study/breakdown.mp4` 交付「原片＋同步分轨」成片（格式规范见 [references/breakdown.md](references/breakdown.md)）。
4. **MCP 工具接入**：需要将 MotionFlux 作为原生 MCP 工具挂载到宿主客户端时，直接运行 `node scripts/motion.mjs mcp`（零额外依赖，详见 [references/mcp.md](references/mcp.md)）。
