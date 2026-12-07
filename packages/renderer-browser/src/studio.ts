import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export { THREE, RoundedBoxGeometry, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, ShaderPass, GLTFLoader };

export type Bounds = [number, number, number, number];

/** Deterministic Mulberry32 PRNG — never touches Math.random(), 100% reproducible across platforms and frame jumps. */
export function createRng(seed = 20261114): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Convert an RGBA height buffer (R channel 0..255) into a tangent-space normal map RGBA buffer via wrapped 3x3 Sobel. */
export function createNormalMapDataFromHeight(heightRgba: Uint8Array, size: number, strength = 2.4): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return (heightRgba[(wy * size + wx) * 4] ?? 128) / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const tc = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y);
      const mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const bc = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;

      const idx = (y * size + x) * 4;
      out[idx] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      out[idx + 3] = 255;
    }
  }
  return out;
}

function makeRepeatDataTexture(data: Uint8Array, size: number, repeatX = 2, repeatY = 2): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic anisotropic linear brushed-metal RGBA buffer (usable directly in Node tests and DataTexture). */
export function createBrushedMetalData(seed = 101, size = 512): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const rng = createRng(seed);
  const rowBase = new Float32Array(size);
  for (let y = 0; y < size; y++) rowBase[y] = (rng() - 0.5) * 44 + Math.sin((y / size) * Math.PI * 32) * 8;
  for (let y = 0; y < size; y++) {
    let streak = 0;
    const base = rowBase[y] ?? 0;
    for (let x = 0; x < size; x++) {
      streak = streak * 0.92 + (rng() - 0.5) * 22;
      const micro = (rng() - 0.5) * 9;
      const v = Math.max(0, Math.min(255, Math.round(134 + base * 0.52 + streak + micro)));
      const i = (y * size + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return data;
}

/** Deterministic anisotropic brushed-metal texture for roughnessMap and normal derivation. */
export function createBrushedMetalTexture(seed = 101, size = 512): THREE.DataTexture {
  return makeRepeatDataTexture(createBrushedMetalData(seed, size), size, 3, 3);
}

/** Deterministic bead-blasted anodized micro-stipple RGBA buffer. */
export function createBeadBlastedData(seed = 202, size = 512): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const rng = createRng(seed);
  for (let i = 0; i < size * size; i++) {
    const n = (rng() + rng() + rng() - 1.5) * 24;
    const v = Math.max(0, Math.min(255, Math.round(142 + n)));
    const p = i * 4;
    data[p] = v;
    data[p + 1] = v;
    data[p + 2] = v;
    data[p + 3] = 255;
  }
  return data;
}

/** Deterministic bead-blasted anodized micro-stipple texture for roughnessMap and normal derivation. */
export function createBeadBlastedTexture(seed = 202, size = 512): THREE.DataTexture {
  return makeRepeatDataTexture(createBeadBlastedData(seed, size), size, 4, 4);
}

function createSoftScrimTexture(colorHex: number, peakIntensity: number, edgePower = 2.2, size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const base = new THREE.Color(colorHex);
  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const d = Math.min(1, Math.pow(Math.abs(nx), 2.4) + Math.pow(Math.abs(ny), 2.4));
      const falloff = Math.pow(Math.max(0, 1 - d), edgePower);
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(base.r * 255));
      data[idx + 1] = Math.min(255, Math.round(base.g * 255));
      data[idx + 2] = Math.min(255, Math.round(base.b * 255));
      data[idx + 3] = Math.min(255, Math.round(falloff * Math.min(1, peakIntensity / 10) * 255));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export interface StudioEnvironmentOptions {
  background?: THREE.ColorRepresentation;
  blurSigma?: number;
}

/**
 * Bake a soft photographic studio HDRI environment via PMREMGenerator:
 * diffused cosine-falloff softbox scrims separated by matte negative-fill panels and a neutral floor bounce.
 */
export function buildStudioEnvironment(renderer: THREE.WebGLRenderer, options: StudioEnvironmentOptions = {}): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(options.background ?? 0x050608);

  const scrimTextures: THREE.DataTexture[] = [];
  const scrim = (
    w: number,
    h: number,
    colorHex: number,
    intensity: number,
    pos: [number, number, number],
    look: [number, number, number] = [0, 0, 0],
    edgePower = 2.0,
  ) => {
    const tex = createSoftScrimTexture(colorHex, 1, edgePower, 128);
    scrimTextures.push(tex);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      map: tex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(look[0], look[1], look[2]);
    envScene.add(mesh);
  };

  const negativeFlag = (w: number, h: number, pos: [number, number, number], look: [number, number, number] = [0, 0, 0]) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x010203, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(look[0], look[1], look[2]);
    envScene.add(mesh);
  };

  // Diffused overhead softbox + back & front fill strips (softened falloff to avoid harsh specular squares)
  scrim(18, 12, 0xf6f8ff, 2.8, [-1.5, 11.5, 2.2], [0, 0, 0], 1.85);
  scrim(24, 3.0, 0xffffff, 3.4, [0, 4.8, -11.5], [0, 0, 0], 1.85);
  scrim(22, 2.4, 0xfaf6f0, 2.6, [0, 3.4, 12.0], [0, 0, 0], 2.0);

  // Subtle warm key-kicker (left) & cool rim (right)
  scrim(9.0, 14, 0xffdfb8, 2.4, [-12, 3.8, 2.5], [0, 0, 0], 2.0);
  scrim(8.5, 14, 0xc4dbff, 2.2, [12, 3.4, -2.5], [0, 0, 0], 2.0);

  negativeFlag(6.5, 12, [-8.5, 2.0, 8.5]);
  negativeFlag(6.5, 12, [8.5, 2.0, 8.5]);
  negativeFlag(9.0, 8.0, [0, 8.5, -8.5]);

  // Neutral dark slate floor bounce
  scrim(18, 18, 0x1b202b, 0.55, [0, -10.5, 0], [0, 0, 0], 1.6);

  const rt = pmrem.fromScene(envScene, options.blurSigma ?? 0.042);
  envScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    mesh.geometry?.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat?.dispose();
  });
  for (const t of scrimTextures) t.dispose();
  pmrem.dispose();
  return rt;
}

export interface StudioMaterialOptions {
  seed?: number;
  textureSize?: number;
  accentColor?: THREE.ColorRepresentation;
}

export interface StudioMaterials {
  matteDark: THREE.MeshPhysicalMaterial;
  matteLight: THREE.MeshPhysicalMaterial;
  anodizedDark: THREE.MeshPhysicalMaterial;
  brushedMetal: THREE.MeshPhysicalMaterial;
  brushedSteel: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshPhysicalMaterial;
  warmGold: THREE.MeshPhysicalMaterial;
  glass: THREE.MeshPhysicalMaterial;
  frostedGlass: THREE.MeshPhysicalMaterial;
  emissiveAccent: THREE.MeshStandardMaterial;
  emissiveNeutral: THREE.MeshStandardMaterial;
  brushedMap: THREE.DataTexture;
  brushedNormalMap: THREE.DataTexture;
  beadMap: THREE.DataTexture;
  beadNormalMap: THREE.DataTexture;
  dispose(): void;
}

/**
 * General-purpose studio PBR material presets backed by deterministic roughness and tangent-space normal maps
 * (no plastic clearcoat varnish on bare metals).
 */
export function createStudioMaterials(options: StudioMaterialOptions = {}): StudioMaterials {
  const baseSeed = options.seed ?? 101;
  const size = options.textureSize ?? 512;

  const brushedData = createBrushedMetalData(baseSeed, size);
  const brushedMap = makeRepeatDataTexture(brushedData, size, 3, 3);
  const brushedNormalMap = makeRepeatDataTexture(createNormalMapDataFromHeight(brushedData, size, 2.0), size, 3, 3);

  const beadData = createBeadBlastedData(baseSeed + 101, size);
  const beadMap = makeRepeatDataTexture(beadData, size, 4, 4);
  const beadNormalMap = makeRepeatDataTexture(createNormalMapDataFromHeight(beadData, size, 1.7), size, 4, 4);

  const matteDark = new THREE.MeshPhysicalMaterial({
    color: 0x161a22,
    metalness: 0.08,
    roughness: 0.62,
    envMapIntensity: 0.9,
  });

  const matteLight = new THREE.MeshPhysicalMaterial({
    color: 0xe5e7eb,
    metalness: 0.04,
    roughness: 0.58,
    envMapIntensity: 0.95,
  });

  const anodizedDark = new THREE.MeshPhysicalMaterial({
    color: 0x1b2028,
    metalness: 0.86,
    roughness: 0.36,
    clearcoat: 0,
    roughnessMap: beadMap,
    normalMap: beadNormalMap,
    normalScale: new THREE.Vector2(0.22, 0.22),
    envMapIntensity: 1.1,
  });

  const brushedMetal = new THREE.MeshPhysicalMaterial({
    color: 0xc4cbd6,
    metalness: 1.0,
    roughness: 0.24,
    clearcoat: 0,
    roughnessMap: brushedMap,
    normalMap: brushedNormalMap,
    normalScale: new THREE.Vector2(0.26, 0.26),
    anisotropy: 0.72,
    anisotropyRotation: 0,
    envMapIntensity: 1.2,
  });

  const brushedSteel = new THREE.MeshPhysicalMaterial({
    color: 0xdce1ea,
    metalness: 1.0,
    roughness: 0.20,
    clearcoat: 0,
    roughnessMap: brushedMap,
    normalMap: brushedNormalMap,
    normalScale: new THREE.Vector2(0.22, 0.22),
    anisotropy: 0.8,
    envMapIntensity: 1.25,
  });

  const chrome = new THREE.MeshPhysicalMaterial({
    color: 0xf0f4fa,
    metalness: 1.0,
    roughness: 0.05,
    clearcoat: 0,
    envMapIntensity: 1.35,
  });

  const warmGold = new THREE.MeshPhysicalMaterial({
    color: 0xd9b57e,
    metalness: 0.96,
    roughness: 0.24,
    clearcoat: 0,
    roughnessMap: brushedMap,
    normalMap: brushedNormalMap,
    normalScale: new THREE.Vector2(0.2, 0.2),
    anisotropy: 0.65,
    envMapIntensity: 1.25,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xeef6ff,
    metalness: 0.0,
    roughness: 0.06,
    transparent: true,
    opacity: 0.08,
    ior: 1.5,
    reflectivity: 0.25,
    envMapIntensity: 0.45,
    depthWrite: false,
  });

  const frostedGlass = new THREE.MeshPhysicalMaterial({
    color: 0xdce2ee,
    metalness: 0.0,
    roughness: 0.34,
    transparent: true,
    opacity: 0.22,
    ior: 1.48,
    envMapIntensity: 0.65,
    depthWrite: false,
  });

  const accentHex = options.accentColor ?? 0x60a5fa;
  const emissiveAccent = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.1,
    roughness: 0.25,
    metalness: 0.1,
  });

  const emissiveNeutral = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.95,
    roughness: 0.22,
    metalness: 0.1,
  });

  const list = [
    matteDark,
    matteLight,
    anodizedDark,
    brushedMetal,
    brushedSteel,
    chrome,
    warmGold,
    glass,
    frostedGlass,
    emissiveAccent,
    emissiveNeutral,
  ];
  const textures = [brushedMap, brushedNormalMap, beadMap, beadNormalMap];

  return {
    matteDark,
    matteLight,
    anodizedDark,
    brushedMetal,
    brushedSteel,
    chrome,
    warmGold,
    glass,
    frostedGlass,
    emissiveAccent,
    emissiveNeutral,
    brushedMap,
    brushedNormalMap,
    beadMap,
    beadNormalMap,
    dispose() {
      for (const mat of list) mat.dispose();
      for (const tex of textures) tex.dispose();
    },
  };
}

export interface StudioBackdropOptions {
  radius?: number;
  y?: number;
  color?: THREE.ColorRepresentation;
  seed?: number;
  receiveShadow?: boolean;
}

/**
 * Seamless radial-falloff studio cyclorama floor disc: catches crisp contact shadows directly beneath hardware
 * and melts smoothly into `scene.background` with zero straight-line table horizon cut.
 */
export function createStudioBackdrop(options: StudioBackdropOptions = {}) {
  const radius = options.radius ?? 9.5;
  const size = 256;
  const alphaData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const a = r >= 1 ? 0 : Math.pow(1 - r * r, 2.2);
      const v = Math.round(a * 255);
      const idx = (y * size + x) * 4;
      alphaData[idx] = 255;
      alphaData[idx + 1] = 255;
      alphaData[idx + 2] = 255;
      alphaData[idx + 3] = v;
    }
  }
  const alphaTex = new THREE.DataTexture(alphaData, size, size, THREE.RGBAFormat);
  alphaTex.minFilter = THREE.LinearFilter;
  alphaTex.magFilter = THREE.LinearFilter;
  alphaTex.needsUpdate = true;

  const bead = createBeadBlastedData(options.seed ?? 505, 256);
  const roughTex = makeRepeatDataTexture(bead, 256, 28, 28);
  const normTex = makeRepeatDataTexture(createNormalMapDataFromHeight(bead, 256, 0.9), 256, 28, 28);

  const material = new THREE.MeshPhysicalMaterial({
    color: options.color ?? 0x0c0e13,
    metalness: 0.14,
    roughness: 0.82,
    roughnessMap: roughTex,
    normalMap: normTex,
    normalScale: new THREE.Vector2(0.035, 0.035),
    map: alphaTex,
    transparent: true,
    envMapIntensity: 0.28,
    depthWrite: false,
  });

  const geometry = new THREE.CircleGeometry(radius, 96);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = options.y ?? -0.8;
  mesh.receiveShadow = options.receiveShadow ?? true;
  mesh.renderOrder = -10;

  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
      alphaTex.dispose();
      roughTex.dispose();
      normTex.dispose();
    },
  };
}

/** Optical cinema post-FX shader: subtle radial chromatic dispersion, S-curve contrast, vignette & 35mm fine grain. */
export const CinemaOpticsShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uChroma: { value: 0.0006 },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.012 },
    uFrame: { value: 0.0 },
    uFlash: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uChroma;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uFrame;
    uniform float uFlash;
    varying vec2 vUv;

    float hash13(vec3 p3) {
      p3 = fract(p3 * 0.1031);
      p3 += dot(p3, p3.zyx + 31.32);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      vec2 shift = centered * uChroma * (0.35 + r2 * 3.2);

      float r = texture2D(tDiffuse, clamp(vUv + shift, 0.001, 0.999)).r;
      vec4 centerSample = texture2D(tDiffuse, vUv);
      float g = centerSample.g;
      float b = texture2D(tDiffuse, clamp(vUv - shift, 0.001, 0.999)).b;
      vec3 col = vec3(r, g, b);

      col = mix(col, smoothstep(0.0, 1.0, col), 0.10);
      col += vec3(1.0, 0.94, 0.88) * uFlash;

      float vig = 1.0 - smoothstep(0.18, 0.92, r2 * 1.65) * uVignette;
      col *= vig;

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float n1 = hash13(vec3(floor(vUv * uResolution), mod(uFrame, 1024.0) * 1.37));
      float n2 = hash13(vec3(floor(vUv * uResolution * 0.5), mod(uFrame, 1024.0) * 2.91 + 17.0));
      float grain = ((n1 * 0.65 + n2 * 0.35) - 0.5) * 2.0;
      float grainWeight = mix(0.65, 1.0, smoothstep(0.0, 0.25, luma)) * (1.0 - smoothstep(0.75, 1.0, luma) * 0.55);
      col += grain * uGrain * grainWeight;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), centerSample.a);
    }
  `,
};

export interface StudioRigOptions {
  canvas?: HTMLCanvasElement;
  alpha?: boolean;
  width?: number;
  height?: number;
  fov?: number;
  background?: THREE.ColorRepresentation;
  fogDensity?: number;
  exposure?: number;
  envIntensity?: number;
  shadowBounds?: number;
  samples?: number;
  bloomStrength?: number;
  bloomRadius?: number;
  bloomThreshold?: number;
  seed?: number;
  accentColor?: THREE.ColorRepresentation;
}

export interface StudioRenderParams {
  frame?: number;
  chroma?: number;
  flash?: number;
  vignette?: number;
  grain?: number;
  bloom?: number;
}

/**
 * General-purpose WebGL2/Three.js studio rig: diffused PMREM softbox + negative-fill lighting, tight contact
 * shadows, PBR material presets, and 4x MSAA HalfFloat post-processing (Bloom + ACES + Optics).
 * Supports mounting onto a Stage `<canvas>` (`options.canvas`) with external `.glb`/`.gltf` models via `loadModel()`.
 */
export function createStudioRig(options: StudioRigOptions = {}) {
  const width = options.width ?? 1920;
  const height = options.height ?? 1080;
  const alpha = Boolean(options.alpha);
  const bloomStrength = options.bloomStrength ?? 0.08;
  const bloomRadius = options.bloomRadius ?? 0.45;
  const bloomThreshold = options.bloomThreshold ?? 1.15;
  const bg = options.background ?? 0x050608;
  const shadowBounds = options.shadowBounds ?? 3.2;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      ...(options.canvas ? { canvas: options.canvas } : {}),
      antialias: true,
      alpha,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
  } catch {
    renderer = new THREE.WebGLRenderer({
      ...(options.canvas ? { canvas: options.canvas } : {}),
      antialias: false,
      alpha,
      powerPreference: 'default',
      preserveDrawingBuffer: true,
    });
  }
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (alpha) renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.background = alpha ? null : new THREE.Color(bg);
  const fogDensity = options.fogDensity ?? (alpha ? 0 : 0.042);
  if (fogDensity > 0 && !alpha) scene.fog = new THREE.FogExp2(bg, fogDensity);

  const camera = new THREE.PerspectiveCamera(options.fov ?? 32, width / height, 0.08, 80);

  const envRT = buildStudioEnvironment(renderer, { background: bg });
  scene.environment = envRT.texture;
  scene.environmentIntensity = options.envIntensity ?? 1.22;

  const keyLight = new THREE.DirectionalLight(0xf7f9ff, 1.32);
  keyLight.position.set(-3.8, 7.2, 4.6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 22;
  keyLight.shadow.camera.left = -shadowBounds;
  keyLight.shadow.camera.right = shadowBounds;
  keyLight.shadow.camera.top = shadowBounds;
  keyLight.shadow.camera.bottom = -shadowBounds;
  keyLight.shadow.bias = -0.00018;
  keyLight.shadow.normalBias = 0.006;
  keyLight.shadow.radius = 2.4;
  scene.add(keyLight);

  const warmRim = new THREE.DirectionalLight(0xffdfb8, 0.78);
  warmRim.position.set(5.2, 2.8, -3.6);
  scene.add(warmRim);

  const coolRim = new THREE.DirectionalLight(0xc4dcff, 0.68);
  coolRim.position.set(-4.8, 1.6, -4.2);
  scene.add(coolRim);

  const materials = createStudioMaterials({
    ...(options.seed !== undefined ? { seed: options.seed } : {}),
    ...(options.accentColor !== undefined ? { accentColor: options.accentColor } : {}),
  });

  const rt = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples: options.samples ?? 4,
  });
  const composer = new EffectComposer(renderer, rt);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), bloomStrength, bloomRadius, bloomThreshold);
  const outputPass = new OutputPass();
  const opticsPass = new ShaderPass(CinemaOpticsShader);
  (opticsPass.uniforms['uResolution']!.value as THREE.Vector2).set(width, height);

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  composer.addPass(opticsPass);

  function render(params: StudioRenderParams = {}): void {
    bloomPass.strength = params.bloom ?? bloomStrength;
    opticsPass.uniforms['uFrame']!.value = params.frame ?? 0;
    opticsPass.uniforms['uChroma']!.value = params.chroma ?? 0.0006;
    opticsPass.uniforms['uFlash']!.value = params.flash ?? 0;
    opticsPass.uniforms['uVignette']!.value = params.vignette ?? 0.28;
    opticsPass.uniforms['uGrain']!.value = params.grain ?? 0.012;
    composer.render();
  }

  function resize(nextWidth: number, nextHeight: number): void {
    renderer.setSize(nextWidth, nextHeight);
    rt.setSize(nextWidth, nextHeight);
    composer.setSize(nextWidth, nextHeight);
    bloomPass.setSize(nextWidth, nextHeight);
    (opticsPass.uniforms['uResolution']!.value as THREE.Vector2).set(nextWidth, nextHeight);
    camera.aspect = nextWidth / nextHeight;
    camera.updateProjectionMatrix();
  }

  function dispose(): void {
    composer.dispose();
    rt.dispose();
    envRT.dispose();
    materials.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return {
    renderer,
    scene,
    camera,
    keyLight,
    warmRim,
    coolRim,
    materials,
    brushedMap: materials.brushedMap,
    beadMap: materials.beadMap,
    composer,
    bloomPass,
    opticsPass,
    render,
    resize,
    dispose,
  };
}

export interface LoadModelOptions {
  /** Normalize the model's longest bounding box axis to this size in world units (`<= 0` disables auto-scaling). Default: `1.6`. */
  targetSize?: number;
  /** Align bounding box to origin: `'center'` centers X/Y/Z; `'floor'` rests min-Y at 0; `'none'` leaves original transform. */
  align?: 'center' | 'floor' | 'none';
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface LoadedModel {
  group: THREE.Group;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer | null;
  size: THREE.Vector3;
  setTime(seconds: number): void;
  dispose(): void;
}

/**
 * Load an external `.glb` or `.gltf` asset with normalized scale/origin, shadow flags, and deterministic
 * animation seeking (`setTime(sec)`) suitable for frame-locked Stage playback and rendering.
 */
export async function loadModel(url: string, options: LoadModelOptions = {}): Promise<LoadedModel> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  const group = new THREE.Group();
  group.add(root);

  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
    }
  });

  const targetSize = options.targetSize ?? 1.6;
  const align = options.align ?? 'center';
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (targetSize > 0 && maxDim > 0) {
      const scale = targetSize / maxDim;
      root.scale.setScalar(scale);
      root.updateMatrixWorld(true);
      box.setFromObject(root);
      box.getSize(size);
    }
    box.getCenter(center);
    if (align === 'center') {
      root.position.set(-center.x, -center.y, -center.z);
    } else if (align === 'floor') {
      root.position.set(-center.x, -box.min.y, -center.z);
    }
  }

  let mixer: THREE.AnimationMixer | null = null;
  if (gltf.animations.length > 0) {
    mixer = new THREE.AnimationMixer(root);
    for (const clip of gltf.animations) {
      mixer.clipAction(clip).play();
    }
    mixer.setTime(0);
  }

  return {
    group,
    scene: root,
    animations: gltf.animations,
    mixer,
    size,
    setTime(seconds: number) {
      if (mixer) {
        mixer.setTime(Math.max(0, seconds));
      }
    },
    dispose() {
      mixer?.stopAllAction();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
    },
  };
}

/** Intersection of two [x, y, width, height] boxes, or null when disjoint. */
export function intersectBox(a: Bounds | null | undefined, b: Bounds): Bounds | null {
  if (!a) return null;
  const left = Math.max(a[0], b[0]);
  const top = Math.max(a[1], b[1]);
  const right = Math.min(a[0] + a[2], b[0] + b[2]);
  const bottom = Math.min(a[1] + a[3], b[1] + b[3]);
  return right > left && bottom > top ? [left, top, right - left, bottom - top] : null;
}

/** Smallest bounding box enclosing all non-empty boxes, or null when none are visible. */
export function unionBoxes(...boxes: (Bounds | null | undefined)[]): Bounds | null {
  const valid = boxes.filter((b): b is Bounds => Boolean(b && b[2] > 0 && b[3] > 0));
  if (!valid.length) return null;
  const left = Math.min(...valid.map((b) => b[0]));
  const top = Math.min(...valid.map((b) => b[1]));
  const right = Math.max(...valid.map((b) => b[0] + b[2]));
  const bottom = Math.max(...valid.map((b) => b[1] + b[3]));
  return [left, top, right - left, bottom - top];
}

const _projBox = new THREE.Box3();
const _projVec = new THREE.Vector3();

/**
 * Project a 3D Object3D's world bounding box (8 corners) through `camera` into `[x, y, width, height]` pixels,
 * clipped to `viewport` (defaults to `[0, 0, width, height]`). Returns `null` when empty, hidden, or behind camera.
 */
export function projectedBounds(
  object: THREE.Object3D,
  camera: THREE.Camera,
  width = 1920,
  height = 1080,
  viewport: Bounds = [0, 0, width, height],
): Bounds | null {
  if (!object.visible) return null;
  _projBox.setFromObject(object);
  if (_projBox.isEmpty()) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let inFront = 0;
  for (let i = 0; i < 8; i++) {
    _projVec
      .set(
        i & 1 ? _projBox.max.x : _projBox.min.x,
        i & 2 ? _projBox.max.y : _projBox.min.y,
        i & 4 ? _projBox.max.z : _projBox.min.z,
      )
      .project(camera);
    if (_projVec.z <= 1) inFront++;
    const sx = viewport[0] + (_projVec.x + 1) * 0.5 * viewport[2];
    const sy = viewport[1] + (1 - _projVec.y) * 0.5 * viewport[3];
    if (sx < minX) minX = sx;
    if (sx > maxX) maxX = sx;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
  }
  if (inFront === 0) return null;
  return intersectBox([minX, minY, maxX - minX, maxY - minY], viewport);
}

export interface SmokedGlassOptions {
  topAlpha?: number;
  bottomAlpha?: number;
  borderAlpha?: number;
  shadowBlur?: number;
}

/** Draw a dark smoked-glass HUD panel with soft physical drop shadow and top-left specular bevel on Canvas 2D. */
export function drawSmokedGlass(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius = 14,
  options: SmokedGlassOptions = {},
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
  ctx.shadowBlur = options.shadowBlur ?? 36;
  ctx.shadowOffsetY = 14;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, `rgba(24, 26, 33, ${options.topAlpha ?? 0.82})`);
  bg.addColorStop(1, `rgba(11, 12, 16, ${options.bottomAlpha ?? 0.88})`);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, radius);
  const rim = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  rim.addColorStop(0, `rgba(255, 255, 255, ${options.borderAlpha ?? 0.28})`);
  rim.addColorStop(0.45, 'rgba(255, 255, 255, 0.09)');
  rim.addColorStop(1, 'rgba(255, 255, 255, 0.04)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

export interface HostSceneItem {
  id: string;
  visible?: boolean;
  opacity?: number;
  bounds?: Bounds | null;
  paint?: (ctx: CanvasRenderingContext2D) => void | Promise<void>;
}

export interface HostConfig {
  canvas: { width: number; height: number };
  fps: { numerator: number; denominator: number };
  durationFrames: number;
  parameters: Record<string, string | number | boolean>;
  objects?: unknown[];
}

export interface MountHostOptions {
  designWidth?: number;
  designHeight?: number;
}

/**
 * Deterministic `hostVersion: 2` browser harness with same-frame evaluation caching so `renderFrame(f)` followed by
 * `inspect(f)` computes 3D projections and atom states only once per frame.
 */
export async function mountHost<C extends HostConfig>(
  defaultConfig: C,
  createScene: (config: C) => Promise<{ objects(ctx: CanvasRenderingContext2D, frame: number): HostSceneItem[] | Promise<HostSceneItem[]>; dispose?(): void }>,
  options: MountHostOptions = {},
): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-motion-output]');
  if (!canvas) throw new Error('HOST_CONTRACT: canvas[data-motion-output] missing.');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('HOST_CONTRACT: 2D context unavailable.');
  const status = document.getElementById('status');
  const win = window as unknown as { motionFluxConfig?: C; motionFlux?: unknown };

  let config!: C;
  let scene: Awaited<ReturnType<typeof createScene>> | undefined;
  let raf = 0;
  let disposed = false;
  let cachedFrame = -1;
  let cachedItems: HostSceneItem[] | null = null;

  const designW = () => options.designWidth ?? config.canvas.width;
  const designH = () => options.designHeight ?? config.canvas.height;

  async function configure(next: C): Promise<void> {
    cancelAnimationFrame(raf);
    scene?.dispose?.();
    config = structuredClone(next);
    cachedFrame = -1;
    cachedItems = null;
    canvas!.width = config.canvas.width;
    canvas!.height = config.canvas.height;
    await document.fonts.ready;
    scene = await createScene(config);
  }

  const fit = () => {
    const dw = designW();
    const dh = designH();
    const scale = Math.min(canvas.width / dw, canvas.height / dh);
    return { scale, x: (canvas.width - dw * scale) / 2, y: (canvas.height - dh * scale) / 2 };
  };

  async function layout(frame: number): Promise<HostSceneItem[]> {
    if (disposed) throw new Error('HOST_DISPOSED');
    if (!Number.isInteger(frame) || frame < 0 || frame >= config.durationFrames) throw new Error('HOST_FRAME_RANGE');
    if (cachedFrame === frame && cachedItems) return cachedItems;
    ctx!.save();
    ctx!.resetTransform();
    try {
      cachedItems = await scene!.objects(ctx!, frame);
      cachedFrame = frame;
      return cachedItems;
    } finally {
      ctx!.restore();
    }
  }

  async function renderFrame(frame: number, background = true): Promise<void> {
    const items = await layout(frame);
    const { scale, x, y } = fit();
    ctx!.resetTransform();
    ctx!.clearRect(0, 0, canvas!.width, canvas!.height);
    if (background && typeof config.parameters['background'] === 'string') {
      ctx!.fillStyle = config.parameters['background'];
      ctx!.fillRect(0, 0, canvas!.width, canvas!.height);
    }
    ctx!.save();
    ctx!.translate(x, y);
    ctx!.scale(scale, scale);
    for (const item of items) {
      if (item.visible === false || item.opacity === 0 || !item.paint) continue;
      ctx!.save();
      ctx!.globalAlpha = item.opacity ?? 1;
      await item.paint(ctx!);
      ctx!.restore();
    }
    ctx!.restore();
  }

  async function inspect(frame: number): Promise<Record<string, { visible: boolean; bounds?: Bounds; opacity?: number }>> {
    const items = await layout(frame);
    const { scale, x, y } = fit();
    const states: Record<string, { visible: boolean; bounds?: Bounds; opacity?: number }> = {};
    for (const item of items) {
      const b = item.bounds;
      const visible = item.visible !== false && item.opacity !== 0 && (!b || (b[2] > 0 && b[3] > 0));
      states[item.id] = {
        visible,
        ...(visible && b ? { bounds: [x + b[0] * scale, y + b[1] * scale, b[2] * scale, b[3] * scale] } : {}),
        ...(item.opacity === undefined ? {} : { opacity: item.opacity }),
      };
    }
    return states;
  }

  function dispose(): void {
    cancelAnimationFrame(raf);
    scene?.dispose?.();
    cachedItems = null;
    disposed = true;
  }

  try {
    await configure(win.motionFluxConfig ?? defaultConfig);
    await renderFrame(0);
    win.motionFlux = { configure, renderFrame, inspect, dispose };
    if (status) status.textContent = 'Ready · click canvas to replay';
    const play = () => {
      cancelAnimationFrame(raf);
      const started = performance.now();
      const tick = async (now: number) => {
        const frame = Math.min(
          config.durationFrames - 1,
          Math.floor(((now - started) / 1000) * (config.fps.numerator / config.fps.denominator)),
        );
        await renderFrame(frame);
        if (frame < config.durationFrames - 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    canvas.addEventListener('click', play);
    if (!new URLSearchParams(location.search).has('motionfluxCapture')) play();
    window.addEventListener('pagehide', dispose, { once: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (status) status.textContent = `ERROR: ${message}`;
    throw err;
  }
}
