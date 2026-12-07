# 3D 舞台与棚拍辅助套件 · `studio.mjs`

[`studio.mjs`](studio.mjs) 是面向 MotionFlux Stage 底座（[stage/README.md](../stage/README.md)）及任意浏览器项目的轻量级三维舞台工具。单文件内置 **Three.js 0.180.0**（MIT 许可，见 [three-license.txt](../references/three-license.txt)）、**`GLTFLoader`**、`RoundedBoxGeometry` 与 `EffectComposer`，无需 `npm install` 或外部 CDN 即可通过 `/__motionflux/atoms/studio.mjs` 引入。

## 核心能力与适用边界

- **加载真实 3D 资产（`loadModel` / `GLTFLoader`）**：支持直接加载 `.glb` / `.gltf` 模型，自动居中并按包围盒归一化尺寸（`targetSize`），开启阴影投射与接收，并提供确定性的 `setTime(seconds)` 方法在 `onFrame` 里逐帧驱动 glTF 自带动画。
- **通用棚拍灯光与无缝地面（`createStudioRig` + `buildStudioEnvironment` + `createStudioBackdrop`）**：直接挂载舞台 `<canvas data-mf-allow-bleed>`，提供柔光渐变棚拍环境、吸光黑旗、三点布光与径向消隐地面。
- **通用 PBR 材质预设（`createStudioMaterials`）**：内置 11 种通用材质预设与确定性拉丝/喷砂法线贴图（`matteDark`、`matteLight`、`anodizedDark`、`brushedMetal`、`brushedSteel`、`chrome`、`warmGold`、`glass`、`frostedGlass`、`emissiveAccent`、`emissiveNeutral`；所有裸金属保持 `clearcoat: 0`）。
- **轻量后处理与屏幕投影（`projectedBounds` / `drawSmokedGlass` / `mountHost`）**：可选 `UnrealBloomPass` + `ACESFilmicToneMapping` + 轻量胶片微调；并将三维包围盒投影为二维画布像素 `[x, y, width, height]` 供 HTML/Canvas HUD 跟随标注（完整实践准则见 [3d-stage.md](../references/3d-stage.md)）。

## 在 Stage 底座中快速上手

```js
import { createStage, lerp } from './runtime.mjs';
import {
  THREE,
  createStudioRig,
  createStudioBackdrop,
  loadModel,
  projectedBounds,
} from '/__motionflux/atoms/studio.mjs';

const width = 1920;
const height = 1080;
const canvas = document.getElementById('studio-canvas');
const callout = document.getElementById('model-callout');

const studio = createStudioRig({ canvas, width, height, shadowBounds: 2.8, seed: 42 });
const backdrop = createStudioBackdrop({ y: -0.68, radius: 9 });
studio.scene.add(backdrop.mesh);

const asset = await loadModel('./product.glb', { targetSize: 1.5, align: 'center' });
studio.scene.add(asset.group);
await studio.renderer.compileAsync(studio.scene, studio.camera);

createStage({
  width,
  height,
  fps: 60,
  durationFrames: 240,
  scenes: [{ id: 'main', startFrame: 0, endFrame: 240 }],
  audio: [{ atFrame: 0, sfx: 'whoosh-soft', gain: 0.45 }],
  onFrame({ frame, localTime, localProgress }) {
    asset.setTime(localTime);
    const az = lerp(-0.35, 0.35, localProgress);
    studio.camera.position.set(Math.sin(az) * 2.8, 1.05, Math.cos(az) * 2.8);
    studio.camera.lookAt(0, 0, 0);
    studio.scene.updateMatrixWorld(true);
    studio.camera.updateMatrixWorld(true);
    studio.render({ frame });

    const box = projectedBounds(asset.group, studio.camera, width, height);
    if (box && callout) {
      callout.style.transform = `translate3d(${box[0] + box[2] + 16}px, ${box[1]}px, 0)`;
    }
  },
});
```

## 主要导出接口

| 导出项 | 作用 |
|---|---|
| `THREE`、`RoundedBoxGeometry`、`GLTFLoader` | 内置 Three.js 0.180.0 核心命名空间、圆角长方体与 glTF 加载器 |
| `loadModel(url, options)` | 加载外部 `.glb` / `.gltf` 资产，返回归一化对齐后的 `{ group, animations, mixer, setTime, dispose }` |
| `createStudioRig(options)` | 创建 WebGL2 棚拍舞台（支持传入 `{ canvas, alpha }`）、柔光 PMREM 环境、阴影三点光、`materials` 与 4x MSAA 后处理链 |
| `createStudioBackdrop(options)` | 创建径向无缝消隐的阴影承接地面（无生硬矩形边缘） |
| `createStudioMaterials(options)` | 创建 11 种通用 PBR 材质预设与确定性拉丝/喷砂法线贴图（`matteDark`、`anodizedDark`、`brushedMetal`、`brushedSteel`、`chrome`、`warmGold`、`glass` 等） |
| `projectedBounds` / `intersectBox` / `unionBoxes` | 三维世界包围盒实时投影与二维矩形求交/并集 |
| `drawSmokedGlass` / `mountHost` | Canvas 2D 毛玻璃面板绘制器与独立画布宿主同帧缓存适配器（2D 原子叠加见 [README.md](README.md)） |

## 审计与导出

```sh
node scripts/motion.mjs audit work/demo-3d/index.html --contact work/demo-3d/contact.png
node scripts/motion.mjs render work/demo-3d/index.html --out work/demo-3d/output.mp4 --quality cinema --audit
```

正式成片建议启用 `--quality cinema`（H.264 `CRF 15` `-preset slow` / VP9 `CRF 16` + `256k` AAC 音频）并配合 `--audit` 核查构图与对比度。
