import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = join(root, 'scripts/motion.mjs');
const stagePkg = await import(pathToFileURL(join(root, 'packages/stage/dist/index.js')).href);

test('local stage server serves project files, /__motionflux/ mounts, byte ranges, and blocks traversal', async (t) => {
  const work = await mkdtemp(join(tmpdir(), 'motionflux-server-'));
  try {
    await writeFile(join(work, 'index.html'), '<h1>Stage OK</h1>');
    await writeFile(join(work, 'data.bin'), Buffer.from('0123456789abcdef'));
    const server = await stagePkg.startStageServer(work, { motionfluxRoot: root });
    try {
      // Network-isolated sandboxes may allow listen() but deny connect() to loopback; production capture then
      // uses the zero-socket CDP Fetch host instead, so the HTTP round-trip itself cannot be exercised here.
      const probe = await fetch(`${server.url}/index.html`).catch((error) => error);
      if (probe instanceof Error && /EPERM|EACCES/u.test(String(probe.cause?.code ?? probe.cause ?? ''))) {
        t.skip('loopback connect() denied by the host sandbox; HTTP round-trip not testable here');
        return;
      }
      const home = probe;
      assert.equal(home.status, 200);
      assert.match(await home.text(), /Stage OK/);

      const rt = await fetch(`${server.url}/__motionflux/stage/runtime.mjs`);
      assert.equal(rt.status, 200);
      assert.match(rt.headers.get('content-type') ?? '', /javascript/);
      assert.match(await rt.text(), /createStage/);

      const atom = await fetch(`${server.url}/__motionflux/atoms/prop.move.mjs`);
      assert.equal(atom.status, 200);

      const studio = await fetch(`${server.url}/__motionflux/atoms/studio.mjs`);
      assert.equal(studio.status, 200);

      const ranged = await fetch(`${server.url}/data.bin`, { headers: { range: 'bytes=4-9' } });
      assert.equal(ranged.status, 206);
      assert.equal(await ranged.text(), '456789');

      const forbidden = await fetch(`${server.url}/__motionflux/package.json`);
      assert.equal(forbidden.status, 403);
    } finally {
      await server.close();
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('HTML stage init passes DOM audit and produces contact sheet + deterministic frames in real Chrome', async () => {
  const work = await mkdtemp(join(tmpdir(), 'motionflux-browser-stage-'));
  try {
    const projectDir = join(work, 'clean');
    execFileSync(process.execPath, [cli, 'init', projectDir, '--width', '960', '--height', '540', '--duration', '60'], {
      encoding: 'utf8',
    });

    const contactPath = join(work, 'contact.png');
    const auditOut = JSON.parse(
      execFileSync(
        process.execPath,
        [cli, 'audit', join(projectDir, 'index.html'), '--contact', contactPath],
        { encoding: 'utf8' },
      ),
    );
    assert.equal(auditOut.ok, true);
    assert.equal(auditOut.result.passed, true, `unexpected errors: ${JSON.stringify(auditOut.result.issues)}`);
    assert.equal(auditOut.result.summary.errors, 0);
    assert.ok(auditOut.result.summary.auditedFrames >= 3);
    const sheet = await readFile(contactPath);
    assert.equal(sheet.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'contact sheet must be valid PNG');

    // Out-of-order frame capture proves determinism: frame 20 captured twice has identical PNG bytes
    const framesDir = join(work, 'frames');
    const frameA = join(framesDir, 'a');
    const frameB = join(framesDir, 'b');
    await stagePkg.captureStageFrames(join(projectDir, 'index.html'), {
      outDir: frameA,
      frames: [0, 20, 45],
      motionfluxRoot: root,
    });
    await stagePkg.captureStageFrames(join(projectDir, 'index.html'), {
      outDir: frameB,
      frames: [45, 20, 0],
      motionfluxRoot: root,
    });
    const f0 = await readFile(join(frameA, 'frame-000000.png'));
    const f20a = await readFile(join(frameA, 'frame-000020.png'));
    const f20b = await readFile(join(frameB, 'frame-000020.png'));
    const f45 = await readFile(join(frameA, 'frame-000045.png'));
    assert.ok(f20a.equals(f20b), 'repeated out-of-order seek to frame 20 must produce byte-identical PNG');
    assert.ok(!f0.equals(f45), 'frame 0 and frame 45 must differ across scenes');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('DOM auditor detects clipping, overlap, text overflow, broken image, and CSS/WAAPI deterministic seeking', async () => {
  const work = await mkdtemp(join(tmpdir(), 'motionflux-browser-audit-bugs-'));
  try {
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; }
    #stage { background: #10141c; color: #fff; font-family: sans-serif; }
    @keyframes slideX {
      from { transform: translateX(0px); }
      to { transform: translateX(200px); }
    }
    .mover {
      position: absolute;
      left: 80px;
      top: 60px;
      font-size: 28px;
      animation: slideX 1s linear both;
    }
    .clipped {
      position: absolute;
      left: 560px;
      top: 120px;
      width: 200px;
      font-size: 26px;
    }
    .overflow-box {
      position: absolute;
      left: 80px;
      top: 160px;
      width: 80px;
      height: 24px;
      overflow: hidden;
      white-space: nowrap;
      font-size: 22px;
    }
    .overlap-a, .overlap-b {
      position: absolute;
      left: 120px;
      top: 240px;
      font-size: 28px;
    }
    .overlap-b {
      left: 130px;
      top: 244px;
    }
    .low-contrast {
      position: absolute;
      left: 340px;
      top: 60px;
      font-size: 24px;
      color: #1c222e;
    }
    img.broken {
      position: absolute;
      left: 400px;
      top: 240px;
      width: 60px;
      height: 60px;
    }
  </style>
</head>
<body>
  <div id="stage" data-mf-stage>
    <div class="mover" data-mf-id="mover">CSS Animated Title</div>
    <div class="clipped" data-mf-id="clipped">Outside Stage Bounds</div>
    <div class="overflow-box" data-mf-id="overflow">This text definitely overflows its small clipped container</div>
    <div class="overlap-a" data-mf-id="overlap-a">Collision Alpha</div>
    <div class="overlap-b" data-mf-id="overlap-b">Collision Beta</div>
    <div class="low-contrast" data-mf-id="dim-copy">Unreadable Low Contrast Copy</div>
    <img class="broken" src="./does-not-exist.png" alt="broken" />
  </div>
  <script type="module">
    import { createStage } from '/__motionflux/stage/runtime.mjs';
    createStage({ width: 640, height: 360, fps: 30, durationFrames: 30 });
  </script>
</body>
</html>`;
    const entry = join(work, 'bugs.html');
    await writeFile(entry, html);

    const report = await stagePkg.auditStage(entry, {
      frames: [0, 15],
      motionfluxRoot: root,
    });
    assert.equal(report.passed, false);
    const codes = new Set(report.issues.map((i) => i.code));
    assert.ok(codes.has('CLIPPED_OUTSIDE_STAGE'), `expected CLIPPED_OUTSIDE_STAGE, got ${[...codes]}`);
    assert.ok(codes.has('TEXT_OVERFLOW'), `expected TEXT_OVERFLOW, got ${[...codes]}`);
    assert.ok(codes.has('ELEMENT_OVERLAP'), `expected ELEMENT_OVERLAP, got ${[...codes]}`);
    assert.ok(codes.has('LOW_CONTRAST_TEXT'), `expected LOW_CONTRAST_TEXT, got ${[...codes]}`);
    assert.ok(codes.has('BROKEN_IMAGE'), `expected BROKEN_IMAGE, got ${[...codes]}`);
    const contrastIssue = report.issues.find((i) => i.code === 'LOW_CONTRAST_TEXT');
    assert.equal(contrastIssue.selector, '[data-mf-id="dim-copy"]');
    assert.ok(typeof contrastIssue.fix === 'string' && contrastIssue.fix.length > 10);
    assert.ok(contrastIssue.contrastRatio < 2);

    // Verify CSS @keyframes moved .mover cleanly between frame 0 and frame 15
    const f0Dir = join(work, 'css-frames');
    await stagePkg.captureStageFrames(entry, {
      outDir: f0Dir,
      frames: [0, 15],
      motionfluxRoot: root,
      transparent: true,
    });
    const p0 = await readFile(join(f0Dir, 'frame-000000.png'));
    const p15 = await readFile(join(f0Dir, 'frame-000015.png'));
    assert.ok(!p0.equals(p15), 'CSS @keyframes animation must advance deterministically between frame 0 and frame 15');
    assert.ok((await stat(join(f0Dir, 'frame-000015.png'))).size > 100);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

function makeTriangleGlb() {
  const verts = new Float32Array([-0.5, -0.4, 0, 0.5, -0.4, 0, 0, 0.6, 0]);
  const binRaw = Buffer.from(verts.buffer);
  const binPad = (4 - (binRaw.length % 4)) % 4;
  const binBuf = binPad ? Buffer.concat([binRaw, Buffer.alloc(binPad)]) : binRaw;
  const jsonStr = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: binRaw.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binRaw.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, -0.4, 0], max: [0.5, 0.6, 0] }],
  });
  let jsonBuf = Buffer.from(jsonStr, 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const total = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  const binOff = 20 + jsonBuf.length;
  out.writeUInt32LE(binBuf.length, binOff);
  out.writeUInt32LE(0x004e4942, binOff + 4);
  binBuf.copy(out, binOff + 8);
  return out;
}

test('Stage + /__motionflux/atoms/studio.mjs loads glTF & renders 3D scene with HTML overlay, passes audit, and encodes cinema MP4', async () => {
  const work = await mkdtemp(join(tmpdir(), 'motionflux-browser-studio3d-'));
  try {
    await writeFile(join(work, 'tri.glb'), makeTriangleGlb());
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; margin: 0; }
    #stage { background: #07090d; color: #f4f6fb; font-family: system-ui, sans-serif; }
    #studio { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    .hud { position: absolute; left: 48px; top: 44px; z-index: 2; }
    .hud h1 { font-size: 30px; letter-spacing: 0.08em; }
  </style>
</head>
<body>
  <div id="stage" data-mf-stage>
    <canvas id="studio" width="640" height="360" data-mf-allow-bleed></canvas>
    <div class="hud"><h1 data-mf-id="hud-title">STAGE 3D</h1></div>
  </div>
  <script type="module">
    import { createStage } from '/__motionflux/stage/runtime.mjs';
    import { THREE, RoundedBoxGeometry, createStudioRig, createStudioBackdrop, loadModel } from '/__motionflux/atoms/studio.mjs';

    const canvas = document.getElementById('studio');
    const studio = createStudioRig({ canvas, width: 640, height: 360, shadowBounds: 2.5, seed: 7 });
    studio.scene.add(createStudioBackdrop({ y: -0.6, radius: 7 }).mesh);
    const pedestal = new THREE.Mesh(
      new RoundedBoxGeometry(0.9, 0.16, 0.9, 4, 0.03),
      studio.materials.warmGold,
    );
    pedestal.position.y = -0.35;
    studio.scene.add(pedestal);
    const asset = await loadModel('./tri.glb', { targetSize: 1.0, align: 'center' });
    asset.group.position.y = 0.25;
    studio.scene.add(asset.group);
    await studio.renderer.compileAsync(studio.scene, studio.camera);

    createStage({
      width: 640,
      height: 360,
      fps: 30,
      durationFrames: 12,
      scenes: [{ id: 'main', startFrame: 0, endFrame: 12 }],
      audio: [{ atFrame: 0, sfx: 'tick', gain: 0.4 }],
      onFrame({ frame, localTime }) {
        asset.setTime(localTime);
        pedestal.rotation.y = frame * 0.06;
        asset.group.rotation.y = -frame * 0.06;
        studio.camera.position.set(0, 1.1, 2.2);
        studio.camera.lookAt(0, 0, 0);
        studio.render({ frame });
      },
    });
  </script>
</body>
</html>`;
    const entry = join(work, 'index.html');
    await writeFile(entry, html);

    const outMp4 = join(work, 'studio.mp4');
    const renderOut = JSON.parse(
      execFileSync(
        process.execPath,
        [cli, 'render', entry, '--out', outMp4, '--quality', 'cinema', '--audit'],
        { encoding: 'utf8' },
      ),
    );
    assert.equal(renderOut.ok, true);
    assert.equal(renderOut.result.quality, 'cinema');
    assert.equal(renderOut.result.verified, true);
    assert.equal(renderOut.result.audit.passed, true, `audit issues: ${JSON.stringify(renderOut.result.audit)}`);
    assert.ok(renderOut.result.bytes > 1000);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('Blank init (2D & --3d) and custom multi-scene Motion.md audit pass cleanly in Chrome across 16:9 and 9:16', async () => {
  const work = await mkdtemp(join(tmpdir(), 'motionflux-browser-stage-'));
  try {
    for (const [label, extraArgs] of [
      ['blank-2d', []],
      ['blank-3d', ['--3d']],
    ]) {
      const dir = join(work, label);
      execFileSync(
        process.execPath,
        [cli, 'init', dir, '--width', '1280', '--height', '720', '--fps', '30', '--duration', '90', ...extraArgs],
        { encoding: 'utf8' },
      );
      const report = await stagePkg.auditStage(join(dir, 'index.html'), {
        motionfluxRoot: root,
      });
      assert.equal(report.passed, true, `${label} failed audit: ${JSON.stringify(report.issues)}`);
      assert.equal(report.summary.errors, 0);
    }

    const mdPath = join(work, 'Custom.Motion.md');
    await writeFile(
      mdPath,
      `---
title: Custom Multi-Scene Stage
width: 1920
height: 1080
fps: 30
accent: #60a5fa
theme: obsidian
---

## Scene hero: Launch Hook
- duration: 1.0s
- layout: hero
- sfx: whoosh-soft@0f
- headline: Deterministic Motion
- subhead: Real HTML/CSS stage without canned templates.

## Scene stage3d: Spatial Showcase
- duration: 1.0s
- layout: studio-3d
- transition: wipe-left 10f
- camera: orbit(-16deg -> 16deg, elevation: 20deg, distance: 2.8)
- headline: General 3D Stage
- subhead: Supports Three.js and external glTF assets.

## Scene metrics: Verification
- duration: 1.0s
- layout: metrics
- transition: slide-left 10f
- headline: Audited Output
- metrics: 60 FPS | Deterministic, 0 Errors | DOM Audit
`,
    );

    // Direct Motion.md audit via CLI at both 16:9 landscape AND 9:16 portrait (adaptive reframing, zero clipping/overlap)
    const mdAudit = JSON.parse(
      execFileSync(
        process.execPath,
        [cli, 'audit', mdPath, '--frames', '5,15,34,45,64,78'],
        { encoding: 'utf8' },
      ),
    );
    assert.equal(mdAudit.ok, true);
    assert.equal(mdAudit.result.passed, true, `Motion.md 16:9 audit issues: ${JSON.stringify(mdAudit.result.issues)}`);

    const portraitAudit = JSON.parse(
      execFileSync(
        process.execPath,
        [cli, 'audit', mdPath, '--aspect', '9:16', '--frames', '15,45,78'],
        { encoding: 'utf8' },
      ),
    );
    assert.equal(portraitAudit.ok, true);
    assert.equal(portraitAudit.result.meta.width, 1080);
    assert.equal(portraitAudit.result.meta.height, 1920);
    assert.equal(portraitAudit.result.passed, true, `Motion.md 9:16 portrait audit issues: ${JSON.stringify(portraitAudit.result.issues)}`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
