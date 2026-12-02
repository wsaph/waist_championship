/**
 * Centralized Procedural 3D Art, PBR CanvasTexture Cache, and Geometry Helpers
 * for Ni no Kuni / Studio Ghibli warm-vs-cool stylized aesthetics.
 *
 * Pure TypeScript — ZERO React imports/hooks allowed (`src/engine/**`).
 * Safe in both Browser WebGL and Headless Node test environments.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type ProceduralMaterialPreset =
  | 'wood_warm'
  | 'wood_dark'
  | 'brick_hokkaido'
  | 'cobble_snow'
  | 'woven_rug'
  | 'window_glow';

interface CachedPbrPair {
  map: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture | null;
  roughness: number;
  bumpScale: number;
  baseHex: string;
}

const TEXTURE_SIZE = 512;
const textureCache = new Map<ProceduralMaterialPreset, CachedPbrPair>();

/** Deterministic PRNG (Mulberry32) so procedural textures and variations look handcrafted & consistent. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvasPair(): {
  colorCanvas: HTMLCanvasElement;
  colorCtx: CanvasRenderingContext2D;
  bumpCanvas: HTMLCanvasElement;
  bumpCtx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = TEXTURE_SIZE;
  colorCanvas.height = TEXTURE_SIZE;
  const colorCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = TEXTURE_SIZE;
  bumpCanvas.height = TEXTURE_SIZE;
  const bumpCtx = bumpCanvas.getContext('2d');

  if (!colorCtx || !bumpCtx) return null;
  return { colorCanvas, colorCtx, bumpCanvas, bumpCtx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  tex.needsUpdate = true;
  return tex;
}

function paintWoodPlanks(
  cCtx: CanvasRenderingContext2D,
  bCtx: CanvasRenderingContext2D,
  palette: string[],
  grooveHex: string,
  seed: number,
  plankCount: number
): void {
  const rng = mulberry32(seed);
  const plankH = TEXTURE_SIZE / plankCount;

  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  for (let row = 0; row < plankCount; row++) {
    const y0 = row * plankH;
    const base = palette[row % palette.length];
    cCtx.fillStyle = base;
    cCtx.fillRect(0, y0, TEXTURE_SIZE, plankH);

    // Subtle per-plank warm lightness variation (5-8%)
    const delta = (rng() - 0.5) * 20;
    cCtx.fillStyle = delta > 0 ? `rgba(255,244,224,${Math.abs(delta) / 255})` : `rgba(38,18,6,${Math.abs(delta) / 255})`;
    cCtx.fillRect(0, y0, TEXTURE_SIZE, plankH);

    // Fine organic wood grain streaks
    for (let g = 0; g < 18; g++) {
      const gy = y0 + 3 + rng() * (plankH - 6);
      cCtx.strokeStyle = rng() > 0.45 ? 'rgba(82,45,20,0.16)' : 'rgba(255,232,196,0.13)';
      cCtx.lineWidth = 1 + rng() * 1.8;
      cCtx.beginPath();
      cCtx.moveTo(0, gy);
      cCtx.bezierCurveTo(
        TEXTURE_SIZE * 0.33,
        gy + (rng() - 0.5) * 6,
        TEXTURE_SIZE * 0.66,
        gy + (rng() - 0.5) * 6,
        TEXTURE_SIZE,
        gy
      );
      cCtx.stroke();

      bCtx.strokeStyle = rng() > 0.5 ? 'rgba(165,165,165,0.45)' : 'rgba(225,225,225,0.4)';
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.moveTo(0, gy);
      bCtx.lineTo(TEXTURE_SIZE, gy);
      bCtx.stroke();
    }

    // Horizontal plank groove
    cCtx.fillStyle = grooveHex;
    cCtx.fillRect(0, y0, TEXTURE_SIZE, 3);
    bCtx.fillStyle = '#303030';
    bCtx.fillRect(0, y0, TEXTURE_SIZE, 4);

    // Staggered vertical plank joint + tiny nail dots
    const jointX = Math.floor(((row * 167 + 90) % (TEXTURE_SIZE - 80)) + 40);
    cCtx.fillStyle = grooveHex;
    cCtx.fillRect(jointX, y0, 3, plankH);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(jointX, y0, 4, plankH);

    cCtx.fillStyle = 'rgba(42,24,12,0.55)';
    cCtx.beginPath();
    cCtx.arc(jointX - 8, y0 + plankH * 0.3, 2.2, 0, Math.PI * 2);
    cCtx.arc(jointX - 8, y0 + plankH * 0.72, 2.2, 0, Math.PI * 2);
    cCtx.fill();
  }
}

function paintBrickHokkaido(cCtx: CanvasRenderingContext2D, bCtx: CanvasRenderingContext2D): void {
  const rng = mulberry32(4102);
  // Warm cream mortar base
  cCtx.fillStyle = '#d8cbb8';
  cCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  bCtx.fillStyle = '#363636';
  bCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  const rows = 10;
  const cols = 5;
  const brickH = TEXTURE_SIZE / rows;
  const brickW = TEXTURE_SIZE / cols;
  const mortar = 5;
  const tones = ['#b8533c', '#9e4431', '#c46248', '#ab4b36', '#b35a3f'];

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (brickW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * brickW + offset + mortar * 0.5;
      const by = r * brickH + mortar * 0.5;
      const bw = brickW - mortar;
      const bh = brickH - mortar;

      cCtx.fillStyle = tones[Math.floor(rng() * tones.length)];
      cCtx.beginPath();
      cCtx.roundRect(bx, by, bw, bh, 5);
      cCtx.fill();

      // Subtle warm highlight / shadow edge
      cCtx.fillStyle = rng() > 0.5 ? 'rgba(255,235,210,0.12)' : 'rgba(55,18,10,0.12)';
      cCtx.fillRect(bx + 3, by + 3, bw - 6, bh * 0.42);

      // Raised brick in bump map
      const bVal = Math.floor(195 + rng() * 38);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.beginPath();
      bCtx.roundRect(bx, by, bw, bh, 5);
      bCtx.fill();
    }
  }
}

function paintCobbleSnow(cCtx: CanvasRenderingContext2D, bCtx: CanvasRenderingContext2D): void {
  const rng = mulberry32(7731);
  // Crisp snowy mortar seams
  cCtx.fillStyle = '#d7e3ee';
  cCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  const rows = 7;
  const cols = 6;
  const cellW = TEXTURE_SIZE / cols;
  const cellH = TEXTURE_SIZE / rows;
  const stonePalette = ['#9aa4b2', '#8e98a6', '#a8b1be', '#939daa', '#b1bac6'];

  for (let r = 0; r < rows; r++) {
    const rowOffset = (r % 2) * (cellW * 0.45);
    for (let c = -1; c <= cols; c++) {
      const sx = c * cellW + rowOffset + 5 + (rng() - 0.5) * 4;
      const sy = r * cellH + 5 + (rng() - 0.5) * 4;
      const sw = cellW - 10 + (rng() - 0.5) * 5;
      const sh = cellH - 10 + (rng() - 0.5) * 4;

      cCtx.fillStyle = stonePalette[Math.floor(rng() * stonePalette.length)];
      cCtx.beginPath();
      cCtx.roundRect(sx, sy, sw, sh, 12);
      cCtx.fill();

      // Light dusting of frost along top edge of each cobble
      cCtx.fillStyle = 'rgba(238,246,255,0.45)';
      cCtx.beginPath();
      cCtx.roundRect(sx + 4, sy + 2, sw - 8, Math.max(6, sh * 0.22), 6);
      cCtx.fill();

      const bv = Math.floor(190 + rng() * 45);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.roundRect(sx, sy, sw, sh, 12);
      bCtx.fill();
    }
  }
}

function paintWovenRug(cCtx: CanvasRenderingContext2D, bCtx: CanvasRenderingContext2D): void {
  cCtx.fillStyle = '#e8d5b7';
  cCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  bCtx.fillStyle = '#b4b4b4';
  bCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  // Concentric Scandinavian-Ghibli rings (cream, terracotta red, warm gold)
  const cx = TEXTURE_SIZE / 2;
  const cy = TEXTURE_SIZE / 2;
  const rings: Array<{ r: number; width: number; color: string }> = [
    { r: 235, width: 22, color: '#c75d46' },
    { r: 205, width: 10, color: '#d9a441' },
    { r: 175, width: 26, color: '#e8d5b7' },
    { r: 145, width: 16, color: '#c75d46' },
    { r: 112, width: 12, color: '#d9a441' },
    { r: 80, width: 22, color: '#c75d46' },
  ];
  for (const ring of rings) {
    cCtx.strokeStyle = ring.color;
    cCtx.lineWidth = ring.width;
    cCtx.beginPath();
    cCtx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    cCtx.stroke();
  }

  // Fine woven cross-hatch texture for both color and bump maps
  for (let i = 0; i < TEXTURE_SIZE; i += 8) {
    cCtx.fillStyle = i % 16 === 0 ? 'rgba(92,58,33,0.08)' : 'rgba(255,248,236,0.09)';
    cCtx.fillRect(0, i, TEXTURE_SIZE, 2);
    cCtx.fillRect(i, 0, 2, TEXTURE_SIZE);

    bCtx.fillStyle = i % 16 === 0 ? '#888888' : '#dcdcdc';
    bCtx.fillRect(0, i, TEXTURE_SIZE, 3);
    bCtx.fillRect(i, 0, 3, TEXTURE_SIZE);
  }
}

function paintWindowGlow(cCtx: CanvasRenderingContext2D, bCtx: CanvasRenderingContext2D): void {
  // Warm amber gradient glass (#ffd57a -> #ff9b3d)
  const grad = cCtx.createRadialGradient(
    TEXTURE_SIZE * 0.5,
    TEXTURE_SIZE * 0.42,
    24,
    TEXTURE_SIZE * 0.5,
    TEXTURE_SIZE * 0.5,
    TEXTURE_SIZE * 0.62
  );
  grad.addColorStop(0, '#fff4cc');
  grad.addColorStop(0.35, '#ffd57a');
  grad.addColorStop(0.85, '#ff9b3d');
  grad.addColorStop(1, '#d96b1f');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  // Subtle cozy interior curtains in upper corners
  cCtx.fillStyle = 'rgba(184, 83, 60, 0.34)';
  cCtx.beginPath();
  cCtx.moveTo(0, 0);
  cCtx.lineTo(150, 0);
  cCtx.quadraticCurveTo(85, 160, 0, 250);
  cCtx.closePath();
  cCtx.fill();
  cCtx.beginPath();
  cCtx.moveTo(TEXTURE_SIZE, 0);
  cCtx.lineTo(TEXTURE_SIZE - 150, 0);
  cCtx.quadraticCurveTo(TEXTURE_SIZE - 85, 160, TEXTURE_SIZE, 250);
  cCtx.closePath();
  cCtx.fill();

  // Glass smooth in bump map, wooden mullions raised
  bCtx.fillStyle = '#555555';
  bCtx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  // 4-pane dark timber window frame & mullions
  const frameW = 30;
  const mullionW = 24;
  cCtx.fillStyle = '#5c3a21';
  bCtx.fillStyle = '#f0f0f0';

  const rects: Array<[number, number, number, number]> = [
    [0, 0, TEXTURE_SIZE, frameW],
    [0, TEXTURE_SIZE - frameW, TEXTURE_SIZE, frameW],
    [0, 0, frameW, TEXTURE_SIZE],
    [TEXTURE_SIZE - frameW, 0, frameW, TEXTURE_SIZE],
    [TEXTURE_SIZE / 2 - mullionW / 2, 0, mullionW, TEXTURE_SIZE],
    [0, TEXTURE_SIZE / 2 - mullionW / 2, TEXTURE_SIZE, mullionW],
  ];
  for (const [rx, ry, rw, rh] of rects) {
    cCtx.fillRect(rx, ry, rw, rh);
    bCtx.fillRect(rx, ry, rw, rh);
  }
}

function getOrCreatePresetPair(preset: ProceduralMaterialPreset): CachedPbrPair {
  const cached = textureCache.get(preset);
  if (cached) return cached;

  const metaByPreset: Record<
    ProceduralMaterialPreset,
    { baseHex: string; roughness: number; bumpScale: number }
  > = {
    wood_warm: { baseHex: '#b87a4b', roughness: 0.82, bumpScale: 0.04 },
    wood_dark: { baseHex: '#5c3a21', roughness: 0.85, bumpScale: 0.045 },
    brick_hokkaido: { baseHex: '#b8533c', roughness: 0.9, bumpScale: 0.055 },
    cobble_snow: { baseHex: '#9aa4b2', roughness: 0.92, bumpScale: 0.06 },
    woven_rug: { baseHex: '#e8d5b7', roughness: 0.95, bumpScale: 0.035 },
    window_glow: { baseHex: '#ffd57a', roughness: 0.25, bumpScale: 0.03 },
  };
  const meta = metaByPreset[preset];
  const canvases = createCanvasPair();

  if (!canvases) {
    const headlessPair: CachedPbrPair = {
      map: null,
      bumpMap: null,
      roughness: meta.roughness,
      bumpScale: meta.bumpScale,
      baseHex: meta.baseHex,
    };
    textureCache.set(preset, headlessPair);
    return headlessPair;
  }

  const { colorCanvas, colorCtx, bumpCanvas, bumpCtx } = canvases;
  switch (preset) {
    case 'wood_warm':
      paintWoodPlanks(colorCtx, bumpCtx, ['#b87a4b', '#9c6137', '#ae7043', '#a6683c'], '#6e4123', 101, 8);
      break;
    case 'wood_dark':
      paintWoodPlanks(colorCtx, bumpCtx, ['#5c3a21', '#4f311b', '#654025', '#55351e'], '#341e0f', 202, 6);
      break;
    case 'brick_hokkaido':
      paintBrickHokkaido(colorCtx, bumpCtx);
      break;
    case 'cobble_snow':
      paintCobbleSnow(colorCtx, bumpCtx);
      break;
    case 'woven_rug':
      paintWovenRug(colorCtx, bumpCtx);
      break;
    case 'window_glow':
      paintWindowGlow(colorCtx, bumpCtx);
      break;
  }

  const pair: CachedPbrPair = {
    map: finalizeTexture(colorCanvas, true),
    bumpMap: finalizeTexture(bumpCanvas, false),
    roughness: meta.roughness,
    bumpScale: meta.bumpScale,
    baseHex: meta.baseHex,
  };
  textureCache.set(preset, pair);
  return pair;
}

/**
 * Returns the cached PBR Color & Bump textures for a preset (useful for custom repeats or tests).
 */
export function getProceduralTexturePair(preset: ProceduralMaterialPreset): CachedPbrPair {
  return getOrCreatePresetPair(preset);
}

/**
 * Applies a subtle 5-8% deterministic lightness/saturation variation to a color
 * so adjacent wooden boards, stones, and roofs feel warm and organic rather than plastic.
 */
export function applyOrganicColorVariation(
  hexOrColor: string | number,
  variationSeed = 0,
  magnitude = 0.065
): THREE.Color {
  const c = new THREE.Color(hexOrColor);
  if (variationSeed === 0) return c;
  const rng = mulberry32(Math.abs(Math.floor(variationSeed * 9973)) + 17);
  const deltaL = (rng() * 2 - 1) * magnitude;
  const deltaS = (rng() * 2 - 1) * (magnitude * 0.5);
  c.offsetHSL(0, deltaS, deltaL);
  return c;
}

/**
 * Creates a PBR MeshStandardMaterial using the cached 512x512 Color + Bump maps
 * with optional tint, repeat, organic variation, and warm emissive settings.
 */
export function createProceduralMaterial(
  preset: ProceduralMaterialPreset,
  opts?: {
    tintHex?: string | number;
    variationSeed?: number;
    roughness?: number;
    metalness?: number;
    bumpScale?: number;
    emissiveHex?: string | number;
    emissiveIntensity?: number;
    side?: THREE.Side;
  }
): THREE.MeshStandardMaterial {
  const pair = getOrCreatePresetPair(preset);
  const isWindow = preset === 'window_glow';
  const baseColor = opts?.tintHex !== undefined
    ? applyOrganicColorVariation(opts.tintHex, opts?.variationSeed ?? 0)
    : pair.map
      ? applyOrganicColorVariation('#ffffff', opts?.variationSeed ?? 0, 0.055)
      : applyOrganicColorVariation(pair.baseHex, opts?.variationSeed ?? 0);

  const matParams: THREE.MeshStandardMaterialParameters = {
    color: baseColor,
    bumpScale: opts?.bumpScale ?? pair.bumpScale,
    roughness: opts?.roughness ?? pair.roughness,
    metalness: opts?.metalness ?? 0.04,
    side: opts?.side ?? THREE.FrontSide,
  };
  if (pair.map) matParams.map = pair.map;
  if (pair.bumpMap) matParams.bumpMap = pair.bumpMap;

  const mat = new THREE.MeshStandardMaterial(matParams);

  if (isWindow) {
    mat.emissive = new THREE.Color(opts?.emissiveHex ?? '#ff9d3b');
    mat.emissiveIntensity = opts?.emissiveIntensity ?? 0.92;
    if (pair.map) {
      mat.emissiveMap = pair.map;
    }
  } else if (opts?.emissiveHex !== undefined) {
    mat.emissive = new THREE.Color(opts.emissiveHex);
    mat.emissiveIntensity = opts.emissiveIntensity ?? 0.9;
  }

  return mat;
}

/** Warm Ghibli glowing lantern / hearth / lamp material (#ff9d3b, intensity 0.8-1.2). */
export function createWarmGlowMaterial(
  colorHex: string | number = '#ffd57a',
  emissiveIntensity = 1.0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    emissive: new THREE.Color('#ff9d3b'),
    emissiveIntensity,
    roughness: 0.25,
    metalness: 0.05,
  });
}

/** Crisp pure-white Hokkaido roof/trim snow material (#ffffff) that pops softly against the #e8f2fa island ground. */
export function createHokkaidoSnowMaterial(variationSeed = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: applyOrganicColorVariation('#ffffff', variationSeed, 0.015),
    emissive: new THREE.Color('#f4faff'),
    emissiveIntensity: 0.1,
    roughness: 0.78,
    metalness: 0.02,
  });
}

/** Soft-bevelled rounded box geometry to replace harsh sharp BoxGeometry primitives. */
export function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  segments = 3,
  radius?: number
): RoundedBoxGeometry {
  const maxSafeRadius = Math.min(width, height, depth) * 0.42;
  const r = Math.min(maxSafeRadius, radius ?? Math.min(width, height, depth) * 0.14);
  return new RoundedBoxGeometry(width, height, depth, segments, Math.max(0.008, r));
}

/**
 * Thick bevelled triangular gable roof prism (ExtrudeGeometry with bevelEnabled: true),
 * centered on X, base resting at Y = 0, extruded along Z from -depth/2 to +depth/2.
 */
export function createGableRoofGeometry(
  width: number,
  height: number,
  depth: number,
  bevelThickness = 0.08,
  bevelSize = 0.06
): THREE.ExtrudeGeometry {
  const halfW = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(0, height);
  shape.lineTo(halfW, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.1, depth - bevelThickness * 2),
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -(depth - bevelThickness * 2) / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Thick curved snow blanket draped across a pitched gable roof (ExtrudeGeometry with bevelEnabled: true).
 */
export function createSnowRoofCapGeometry(
  width: number,
  height: number,
  depth: number,
  thickness = 0.24
): THREE.ExtrudeGeometry {
  const halfW = width / 2;
  const innerW = Math.max(0.2, halfW - thickness * 0.85);
  const innerH = Math.max(0.12, height - thickness * 0.95);

  const shape = new THREE.Shape();
  shape.moveTo(-halfW, -0.06);
  shape.quadraticCurveTo(-halfW * 0.5, height * 0.58, 0, height + thickness * 0.5);
  shape.quadraticCurveTo(halfW * 0.5, height * 0.58, halfW, -0.06);
  shape.lineTo(innerW, -0.06);
  shape.lineTo(0, innerH);
  shape.lineTo(-innerW, -0.06);
  shape.closePath();

  const extrudeD = Math.max(0.12, depth - 0.16);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeD,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.09,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.translate(0, 0, -extrudeD / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Helper wrapper for LatheGeometry profiles (lanterns, teapots, trophies, fountain basins). */
export function createLatheGeometry(
  profilePoints: ReadonlyArray<[number, number]>,
  segments = 16
): THREE.LatheGeometry {
  const pts = profilePoints.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Applies Hand-Painted Toon / Ni no Kuni Winter ACES Filmic ToneMapping
 * (toneMappingExposure = 1.03), PCFSoftShadowMap, and safe pixelRatio cap (<= 2) to a WebGLRenderer.
 */
export function applyGhibliRendererSettings(
  renderer: THREE.WebGLRenderer,
  maxPixelRatio = 2
): void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  renderer.setPixelRatio(Math.min(2, maxPixelRatio, dpr));
}

export interface SkyDomeUniforms {
  uTopColor: { value: THREE.Color };
  uHorizonColor: { value: THREE.Color };
  uBottomColor: { value: THREE.Color };
}

/**
 * Builds a real-time ShaderMaterial vertical gradient Sky Dome (default Bright Winter Daylight
 * `#a9dcff -> #eaf6ff`) whose `userData.skyUniforms` (`uTopColor`, `uHorizonColor`, `uBottomColor`)
 * can be smoothly lerped at 60 FPS across `day`, `golden`, and `cozy_night` presets with zero
 * canvas redraws or GPU texture uploads.
 */
export function buildPastelSkyDome(
  radius = 260,
  initialTopHex: THREE.ColorRepresentation = '#a9dcff',
  initialHorizonHex: THREE.ColorRepresentation = '#eaf6ff',
  initialBottomHex: THREE.ColorRepresentation = '#dff1ff'
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 32, 20);
  const skyUniforms: SkyDomeUniforms = {
    uTopColor: { value: new THREE.Color(initialTopHex) },
    uHorizonColor: { value: new THREE.Color(initialHorizonHex) },
    uBottomColor: { value: new THREE.Color(initialBottomHex) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms: skyUniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: `
      varying vec3 vSkyDir;
      void main() {
        vSkyDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      varying vec3 vSkyDir;
      void main() {
        float h = clamp(vSkyDir.y, -1.0, 1.0);
        vec3 col;
        if (h >= 0.0) {
          float t = pow(clamp(h, 0.0, 1.0), 0.58);
          col = mix(uHorizonColor, uTopColor, t);
        } else {
          float b = smoothstep(0.0, -0.35, h);
          col = mix(uHorizonColor, uBottomColor, b);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  mat.userData = {
    ...(mat.userData || {}),
    outlineParameters: { visible: false },
    skyUniforms,
  };

  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -10;
  dome.userData = {
    ...(dome.userData || {}),
    skyUniforms,
  };
  return dome;
}
