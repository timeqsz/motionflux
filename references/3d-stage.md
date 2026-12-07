# 3D 舞台与 glTF / Three.js 指南

当项目**确实需要三维场景**（如立体产品模型、空间镜头运镜、3D 场景合成）时，MotionFlux 推荐通过 **Stage 舞台底座**（[stage/README.md](../stage/README.md)）+ **WebGL2 / WebGPU / Three.js** 构建三维画面，而不是用扁平 2D 色块假冒 3D 透视；但不要为了凑 3D 而硬写复杂产品的原语几何。

---

## 1. 基本原则

1. **优先加载真实模型，而不是用方块/圆柱硬拼复杂实物**
   - 当需要展现具体硬件、产品或人物模型时，使用随包提供的 `loadModel()` / `GLTFLoader`（[atoms/studio.md](../atoms/studio.md)）直接加载 `.glb` / `.gltf` 模型；
   - `loadModel(url, { targetSize, align })` 会自动居中对齐并归一化包围盒尺寸、开启阴影接收/投射，并通过 `setTime(localTime)` 确定性驱动内嵌 glTF 动画。
   - 若手头没有 `.glb` 资产，应诚实做高质量 2D / UI / SVG / 数据动效，或构建简洁抽象的三维空间几何与灯光层次，避免把几个简单方块宣传为“实物级”。

2. **统一挂载到 Stage 舞台 `<canvas data-mf-allow-bleed>`**
   - 在 `createStage({ onFrame({ frame, localTime }) })` 中按显式帧号/局部秒数确定性更新三维对象与相机位置，严禁依赖 `requestAnimationFrame` 墙钟 `delta`。
   - 保持上层 HUD 文案、徽章、卡片由真实 HTML / CSS / SVG 排版渲染，由 `audit` 自动核对越界、重叠与 WCAG 对比度。

3. **材质与灯光准则**
   - 裸金属材质保持 `clearcoat: 0`（[atoms/studio.mjs](../atoms/studio.mjs) 预设 `brushedMetal`、`brushedSteel`、`chrome`、`warmGold`、`anodizedDark` 均已设为 `0`），配合切线法线与各向异性表现细腻拉丝；
   - 透明玻璃保持低不透明度与简洁高光，避免厚重 `transmission` 把背后细节糊成灰雾；
   - PMREM 柔光箱边缘使用柔和余弦衰减与黑旗负补光，防止金属曲面出现刺眼白块，导出前务必通过 `audit --contact sheet.png` 目视复核。

---

## 2. 最小接入方式

- **用 CLI 起步空白 3D 舞台**：
  ```sh
  node scripts/motion.mjs init work/demo-3d --3d --aspect 16:9 --fps 60 --duration 180
  ```
- **在 `Motion.md` 中声明 `.glb` / `.gltf` 模型**：
  ```markdown
  ## Scene product: Product Showcase
  - duration: 3s
  - layout: studio-3d
  - model: ./product.glb
  - camera: orbit(-22deg -> 22deg, elevation: 18deg, distance: 2.8)
  - headline: Product Showcase
  ```
  使用内置 Three.js 0.180.0 的许可说明见 [three-license.txt](three-license.txt)。
