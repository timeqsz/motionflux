import { cp, mkdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { resolveAspectDimensions } from './motion-md.js';

export interface InitStageOptions {
  outDir: string;
  aspect?: string;
  width?: number;
  height?: number;
  fps?: number;
  durationFrames?: number;
  title?: string;
  threeD?: boolean;
  runtimeSourcePath?: string;
}

function buildBlankMotionMd(
  title: string,
  width: number,
  height: number,
  fps: number,
  durationFrames: number,
  threeD: boolean,
): string {
  return `---
title: ${title}
width: ${width}
height: ${height}
fps: ${fps}
accent: #60a5fa
theme: obsidian
quality: cinema
---

## Scene main: Main
- duration: ${durationFrames}f
- layout: ${threeD ? 'studio-3d' : 'hero'}
${threeD ? '- camera: orbit(-18deg -> 18deg, elevation: 20deg, distance: 2.8)\n' : ''}- headline: ${title}
`;
}

function buildBlankHtml(
  title: string,
  width: number,
  height: number,
  fps: number,
  durationFrames: number,
  runtimeImport: string,
  threeD: boolean,
): string {
  const safeTitle = title.replace(/</gu, '&lt;');

  if (threeD) {
    return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    #stage {
      background: #06080c;
      color: #f8fafc;
    }
    #studio-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      pointer-events: none;
    }
    .scene {
      position: absolute;
      inset: 0;
      padding: 6.5% 7.5%;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: flex-start;
      opacity: 0;
      pointer-events: none;
    }
    .scene[data-mf-active="true"] {
      opacity: 1;
      pointer-events: auto;
    }
    h1 {
      margin: 0;
      font-size: clamp(32px, 3.6vw, 64px);
      line-height: 1.1;
      letter-spacing: -0.025em;
      font-weight: 720;
      color: #f8fafc;
    }
  </style>
</head>
<body>
  <div id="stage" data-mf-stage>
    <canvas id="studio-canvas" width="${width}" height="${height}" data-mf-allow-bleed></canvas>
    <section class="scene" data-mf-scene="main">
      <h1 id="stage-title" data-mf-id="stage-title">${safeTitle}</h1>
    </section>
  </div>

  <script type="module">
    import { createStage, clamp, lerp, spring } from '${runtimeImport}';
    import { THREE, RoundedBoxGeometry, createStudioRig, createStudioBackdrop, loadModel } from '/__motionflux/atoms/studio.mjs';

    const canvas = document.getElementById('studio-canvas');
    const titleEl = document.getElementById('stage-title');
    const studio = createStudioRig({ canvas, width: ${width}, height: ${height}, shadowBounds: 2.8 });
    studio.scene.add(createStudioBackdrop({ y: -0.68, radius: 9 }).mesh);

    // Replace with your own Three.js mesh hierarchy or load an external .glb / .gltf model:
    // const asset = await loadModel('./model.glb', { targetSize: 1.5, align: 'center' });
    // studio.scene.add(asset.group);
    const placeholder = new THREE.Mesh(
      new RoundedBoxGeometry(0.95, 0.62, 0.95, 4, 0.06),
      studio.materials.brushedMetal,
    );
    placeholder.position.y = -0.04;
    placeholder.castShadow = true;
    placeholder.receiveShadow = true;
    studio.scene.add(placeholder);
    await studio.renderer.compileAsync(studio.scene, studio.camera);

    createStage({
      width: ${width},
      height: ${height},
      fps: ${fps},
      durationFrames: ${durationFrames},
      scenes: [{ id: 'main', label: 'Main', startFrame: 0, endFrame: ${durationFrames} }],
      audio: [],
      onFrame({ frame, localTime, localProgress }) {
        const s = spring(localTime, { stiffness: 170, damping: 20 });
        titleEl.style.opacity = String(clamp(s * 1.4));
        titleEl.style.transform = \`translate3d(0, \${lerp(28, 0, s).toFixed(2)}px, 0)\`;

        placeholder.rotation.y = localProgress * Math.PI * 0.4;
        const az = lerp(-0.32, 0.32, localProgress);
        const dist = ${height >= width ? '3.2' : '2.8'};
        studio.camera.position.set(Math.sin(az) * dist, 1.05, Math.cos(az) * dist);
        studio.camera.lookAt(0, -0.02, 0);
        studio.render({ frame });
      },
    });
  </script>
</body>
</html>
`;
  }

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    #stage {
      background: radial-gradient(120% 100% at 50% 0%, #141923 0%, #06080c 100%);
      color: #f8fafc;
    }
    .scene {
      position: absolute;
      inset: 0;
      padding: 8%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      opacity: 0;
      pointer-events: none;
    }
    .scene[data-mf-active="true"] {
      opacity: 1;
      pointer-events: auto;
    }
    h1 {
      margin: 0;
      font-size: clamp(44px, 4.8vw, 84px);
      line-height: 1.08;
      letter-spacing: -0.03em;
      text-align: center;
      font-weight: 740;
      color: #f8fafc;
    }
  </style>
</head>
<body>
  <div id="stage" data-mf-stage>
    <section class="scene" data-mf-scene="main">
      <h1 id="stage-title" data-mf-id="stage-title">${safeTitle}</h1>
    </section>
  </div>

  <script type="module">
    import { createStage, clamp, lerp, spring } from '${runtimeImport}';

    const titleEl = document.getElementById('stage-title');

    createStage({
      width: ${width},
      height: ${height},
      fps: ${fps},
      durationFrames: ${durationFrames},
      scenes: [{ id: 'main', label: 'Main', startFrame: 0, endFrame: ${durationFrames} }],
      audio: [],
      onFrame({ localTime }) {
        const s = spring(localTime, { stiffness: 175, damping: 19 });
        titleEl.style.opacity = String(clamp(s * 1.4));
        titleEl.style.transform = \`translate3d(0, \${lerp(36, 0, s).toFixed(2)}px, 0)\`;
      },
    });
  </script>
</body>
</html>
`;
}

/** Scaffold a clean, minimal blank Stage project (`index.html` + `Motion.md`) without canned templates. */
export async function initStageProject(options: InitStageOptions): Promise<{
  directory: string;
  entry: string;
  motionMd: string;
  threeD: boolean;
  runtime: string;
  width: number;
  height: number;
  fps: number;
  durationFrames: number;
}> {
  const { width, height } = resolveAspectDimensions(options.aspect, options.width, options.height);
  const fps = Math.round(options.fps ?? 60);
  const durationFrames = Math.round(options.durationFrames ?? 180);
  const title = options.title ?? 'MotionFlux Stage';
  const threeD = Boolean(options.threeD);

  if (!(width >= 160 && width <= 3840 && height >= 160 && height <= 3840)) {
    throw new Error('USAGE: --width and --height must be 160–3840 px.');
  }
  if (!(fps >= 1 && fps <= 120)) {
    throw new Error('USAGE: --fps must be 1–120.');
  }
  if (!(durationFrames >= 1 && durationFrames <= 36000)) {
    throw new Error('USAGE: --duration must be 1–36000 frames.');
  }

  const outDir = resolve(options.outDir);
  const existing = await stat(join(outDir, 'index.html')).catch(() => undefined);
  if (existing) {
    throw new Error(`TARGET_EXISTS: ${join(outDir, 'index.html')} already exists. Choose a new directory.`);
  }

  await mkdir(outDir, { recursive: true });
  const runtimeTarget = join(outDir, 'runtime.mjs');
  if (options.runtimeSourcePath) {
    await cp(options.runtimeSourcePath, runtimeTarget);
  }
  const runtimeImport = options.runtimeSourcePath ? './runtime.mjs' : '/__motionflux/stage/runtime.mjs';

  const mdContent = buildBlankMotionMd(title, width, height, fps, durationFrames, threeD);
  const motionMdPath = join(outDir, 'Motion.md');
  await writeFile(motionMdPath, mdContent);

  const entry = join(outDir, 'index.html');
  await writeFile(entry, buildBlankHtml(title, width, height, fps, durationFrames, runtimeImport, threeD));

  return {
    directory: outDir,
    entry,
    motionMd: motionMdPath,
    threeD,
    runtime: options.runtimeSourcePath ? runtimeTarget : '/__motionflux/stage/runtime.mjs',
    width,
    height,
    fps,
    durationFrames,
  };
}
