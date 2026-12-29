import * as THREE from 'three';
import type { ResolvedQualityTier } from '@/engine/scene/scene_manager';
import {
  FIREWORK_ANIMALS,
  FIREWORK_STYLES,
  PRESET_SKY_WISHES,
  type FireworkAnimalId,
  type FireworkStyleId,
  type NewYearShowState,
  type NewYearWishItem,
} from './catalog';
import {
  playCountdownBeepSfx,
  playFireworkBoomSfx,
  playFireworkLaunchSfx,
} from './bgm';

interface SparkParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  age: number;
  life: number;
  drag: number;
  gravity: number;
  flicker: boolean;
  strobe?: boolean;
}

interface ActiveRocket {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  targetY: number;
  color: THREE.Color;
  kind: 'style' | 'animal' | 'wish';
  styleId: FireworkStyleId;
  animalId?: FireworkAnimalId;
  wishText?: string;
  senderLabel?: string;
  isGiant?: boolean;
  isDoubleBurst?: boolean;
  isZenith?: boolean;
  trailAcc: number;
}

interface ActiveBanner {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  baseScaleX: number;
  baseScaleY: number;
  riseSpeed: number;
}

interface ActiveBurstHalo {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
}

interface DelayedSubBurst {
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
  delay: number;
  scale: number;
}

interface FlashLightSlot {
  light: THREE.PointLight;
  age: number;
  life: number;
  peakIntensity: number;
}

export interface Firework360Placement {
  x: number;
  z: number;
  targetY: number;
  angleRad: number;
  isZenith: boolean;
}

/**
 * Samples a 360° surround sky position around the Cloud Platform (or high overhead Zenith)
 * so fireworks fill every compass direction when players rotate the camera.
 */
export function sampleFirework360Position(
  rng: () => number,
  options?: {
    allowZenith?: boolean;
    forceZenith?: boolean;
    sectorIndex?: number;
    sectorCount?: number;
    angleOverrideRad?: number;
    radiusMin?: number;
    radiusMax?: number;
  }
): Firework360Placement {
  const isZenith = Boolean(options?.forceZenith) || (Boolean(options?.allowZenith) && rng() < 0.16);
  if (isZenith) {
    const angleRad = rng() * Math.PI * 2;
    const r = 4 + rng() * 11;
    return {
      x: Math.cos(angleRad) * r,
      z: Math.sin(angleRad) * r,
      targetY: 37 + rng() * 11,
      angleRad,
      isZenith: true,
    };
  }

  let angleRad: number;
  if (typeof options?.angleOverrideRad === 'number') {
    angleRad = options.angleOverrideRad;
  } else if (
    typeof options?.sectorIndex === 'number' &&
    typeof options?.sectorCount === 'number' &&
    options.sectorCount > 0
  ) {
    const sectorSpan = (Math.PI * 2) / options.sectorCount;
    angleRad = options.sectorIndex * sectorSpan + (rng() - 0.5) * sectorSpan * 0.55;
  } else {
    angleRad = rng() * Math.PI * 2;
  }

  const rMin = options?.radiusMin ?? 38;
  const rMax = options?.radiusMax ?? 62;
  const radius = rMin + rng() * Math.max(1, rMax - rMin);
  return {
    x: Math.cos(angleRad) * radius,
    z: Math.sin(angleRad) * radius,
    targetY: 23 + rng() * 17,
    angleRad,
    isZenith: false,
  };
}

const BRIGHT_COLORS = [
  0xff4d8d, 0xfbbf24, 0x38bdf8, 0x34d399, 0xa78bfa, 0xfb7185, 0xf97316, 0x22d3ee, 0xfef08a,
];

function seededRand(seed: number): () => number {
  let s = (Math.floor(seed) ^ 0x6d2b79f5) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSparkTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    const tex = new THREE.CanvasTexture(
      Object.assign({ width: 32, height: 32 }) as HTMLCanvasElement
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowHaloTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    const tex = new THREE.CanvasTexture(
      Object.assign({ width: 64, height: 64 }) as HTMLCanvasElement
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,0.72)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyBannerTexture(
  mainText: string,
  subText: string,
  glowHex: string,
  isHugeNumber = false
): THREE.CanvasTexture {
  const width = isHugeNumber ? 512 : 768;
  const height = isHugeNumber ? 384 : 256;
  if (typeof document === 'undefined') {
    const tex = new THREE.CanvasTexture(
      Object.assign({ width, height }) as HTMLCanvasElement
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    // Soft radial fireworks halo behind the text
    const bg = ctx.createRadialGradient(
      width / 2,
      height / 2,
      12,
      width / 2,
      height / 2,
      width * 0.44
    );
    bg.addColorStop(0, `${glowHex}55`);
    bg.addColorStop(0.55, `${glowHex}18`);
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = glowHex;
    ctx.shadowBlur = isHugeNumber ? 36 : 22;
    ctx.lineWidth = isHugeNumber ? 10 : 6;
    ctx.strokeStyle = glowHex;

    if (isHugeNumber) {
      ctx.font = '900 220px "Kanit", "Prompt", sans-serif';
      ctx.strokeText(mainText, width / 2, height / 2);
      ctx.fillStyle = '#FFFDF5';
      ctx.fillText(mainText, width / 2, height / 2);
    } else {
      ctx.font = '900 62px "Prompt", "Kanit", sans-serif';
      const yMain = subText ? height * 0.44 : height * 0.5;
      ctx.strokeText(mainText, width / 2, yMain, width - 64);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(mainText, width / 2, yMain, width - 64);

      if (subText) {
        ctx.shadowBlur = 12;
        ctx.font = '700 30px "Prompt", sans-serif';
        ctx.fillStyle = '#FEF08A';
        ctx.fillText(subText, width / 2, height * 0.77, width - 80);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates recognizable 2D silhouette point clouds for animal-shaped sky fireworks!
 * Returned coordinates are normalized in roughly [-1, 1] x [-1, 1] with per-point RGB.
 */
export function buildAnimalFireworkPattern(
  animalId: FireworkAnimalId
): Array<{ x: number; y: number; color: THREE.Color }> {
  const pts: Array<{ x: number; y: number; color: THREE.Color }> = [];
  const pushRing = (cx: number, cy: number, rx: number, ry: number, n: number, hex: number) => {
    const col = new THREE.Color(hex);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry, color: col });
    }
  };
  const pushLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    n: number,
    hex: number
  ) => {
    const col = new THREE.Color(hex);
    for (let i = 0; i <= n; i++) {
      const t = i / Math.max(1, n);
      pts.push({ x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, color: col });
    }
  };

  if (animalId === 'calico_cat') {
    // Cream round cat face + Orange left ear/patch + Charcoal right ear/patch + whiskers + sakura!
    pushRing(0, -0.05, 0.72, 0.62, 34, 0xfff7ed);
    pushLine(-0.62, 0.34, -0.45, 0.92, 8, 0xf97316);
    pushLine(-0.45, 0.92, -0.14, 0.52, 8, 0xf97316);
    pushRing(-0.34, 0.36, 0.2, 0.16, 10, 0xf97316); // Orange patch
    pushLine(0.62, 0.34, 0.45, 0.92, 8, 0x94a3b8);
    pushLine(0.45, 0.92, 0.14, 0.52, 8, 0x94a3b8);
    pushRing(0.34, 0.36, 0.2, 0.16, 10, 0x64748b); // Charcoal/silver glow patch
    pushRing(-0.24, 0.02, 0.08, 0.08, 6, 0xfef08a); // Eyes
    pushRing(0.24, 0.02, 0.08, 0.08, 6, 0xfef08a);
    pushRing(0, -0.14, 0.07, 0.05, 5, 0xf472b6); // Pink nose
    pushLine(-0.48, -0.08, -0.95, -0.02, 5, 0xffffff); // Whiskers
    pushLine(-0.48, -0.2, -0.92, -0.26, 5, 0xffffff);
    pushLine(0.48, -0.08, 0.95, -0.02, 5, 0xffffff);
    pushLine(0.48, -0.2, 0.92, -0.26, 5, 0xffffff);
    pushRing(-0.56, 0.68, 0.16, 0.16, 9, 0xf9a8d4); // Sakura blossom on ear!
  } else if (animalId === 'moo_deng') {
    // Round rosy hippo head + big snout + chubby nostrils + cute little round ears
    pushRing(0, 0.12, 0.62, 0.54, 30, 0xf9a8d4);
    pushRing(0, -0.22, 0.72, 0.38, 28, 0xfda4af);
    pushRing(-0.44, 0.66, 0.16, 0.16, 10, 0xf472b6);
    pushRing(0.44, 0.66, 0.16, 0.16, 10, 0xf472b6);
    pushRing(-0.24, 0.2, 0.07, 0.07, 6, 0xffffff);
    pushRing(0.24, 0.2, 0.07, 0.07, 6, 0xffffff);
    pushRing(-0.22, -0.18, 0.08, 0.06, 6, 0xfef08a);
    pushRing(0.22, -0.18, 0.08, 0.06, 6, 0xfef08a);
  } else if (animalId === 'capybara') {
    // Chill capybara face + bright golden Yuzu orange balanced on head!
    pushRing(0, -0.1, 0.76, 0.56, 32, 0xd97706);
    pushRing(-0.5, 0.38, 0.13, 0.13, 8, 0xb45309);
    pushRing(0.5, 0.38, 0.13, 0.13, 8, 0xb45309);
    pushLine(-0.34, 0.04, -0.14, 0.04, 4, 0xfef3c7); // Chill sleepy eyes
    pushLine(0.14, 0.04, 0.34, 0.04, 4, 0xfef3c7);
    pushRing(0, 0.68, 0.24, 0.22, 16, 0xfacc15); // Yuzu on head!
    pushLine(0.08, 0.9, 0.28, 1.0, 4, 0x4ade80); // Yuzu leaf
  } else if (animalId === 'corgi') {
    // Big triangular corgi ears + warm orange/white cheeks + happy smile
    pushRing(0, -0.1, 0.66, 0.56, 28, 0xfdba74);
    pushRing(0, -0.26, 0.44, 0.32, 18, 0xffffff);
    pushLine(-0.62, 0.22, -0.58, 0.96, 9, 0xf97316);
    pushLine(-0.58, 0.96, -0.16, 0.46, 8, 0xf97316);
    pushLine(0.62, 0.22, 0.58, 0.96, 9, 0xf97316);
    pushLine(0.58, 0.96, 0.16, 0.46, 8, 0xf97316);
    pushRing(-0.22, 0.06, 0.07, 0.07, 6, 0xfef08a);
    pushRing(0.22, 0.06, 0.07, 0.07, 6, 0xfef08a);
    pushRing(0, -0.26, 0.1, 0.1, 7, 0xfb7185); // Happy tongue
  } else if (animalId === 'orange_cat') {
    pushRing(0, -0.05, 0.72, 0.62, 32, 0xfb923c);
    pushLine(-0.6, 0.32, -0.46, 0.92, 8, 0xf97316);
    pushLine(-0.46, 0.92, -0.14, 0.52, 8, 0xf97316);
    pushLine(0.6, 0.32, 0.46, 0.92, 8, 0xf97316);
    pushLine(0.46, 0.92, 0.14, 0.52, 8, 0xf97316);
    pushLine(-0.1, 0.48, -0.1, 0.28, 4, 0xfef08a); // Forehead tabby stripes
    pushLine(0, 0.52, 0, 0.28, 4, 0xfef08a);
    pushLine(0.1, 0.48, 0.1, 0.28, 4, 0xfef08a);
    pushRing(-0.24, 0.02, 0.08, 0.08, 6, 0x34d399);
    pushRing(0.24, 0.02, 0.08, 0.08, 6, 0x34d399);
  } else if (animalId === 'bunny') {
    // Tall bunny ears + round mochi cheeks
    pushRing(0, -0.2, 0.62, 0.52, 30, 0xffffff);
    pushRing(-0.26, 0.64, 0.16, 0.44, 16, 0xfbcfe8);
    pushRing(0.26, 0.64, 0.16, 0.44, 16, 0xfbcfe8);
    pushRing(-0.22, -0.12, 0.07, 0.07, 6, 0xf472b6);
    pushRing(0.22, -0.12, 0.07, 0.07, 6, 0xf472b6);
    pushRing(-0.38, -0.26, 0.1, 0.07, 6, 0xfb7185);
    pushRing(0.38, -0.26, 0.1, 0.07, 6, 0xfb7185);
  } else {
    // Golden Dragon S-curve body + horn head + fiery pearl!
    for (let i = 0; i < 42; i++) {
      const t = i / 41;
      const x = -0.95 + t * 1.85;
      const y = Math.sin(t * Math.PI * 2.5) * 0.42;
      pts.push({
        x,
        y,
        color: new THREE.Color(i % 4 === 0 ? 0xef4444 : 0xfacc15),
      });
    }
    pushRing(0.82, 0.22, 0.24, 0.2, 14, 0xfef08a); // Dragon head
    pushLine(0.75, 0.42, 0.62, 0.78, 5, 0xef4444); // Horns
    pushLine(0.92, 0.42, 1.05, 0.76, 5, 0xef4444);
    pushRing(-0.85, 0.55, 0.16, 0.16, 10, 0xf97316); // Fire pearl
  }

  return pts;
}

export interface NewYearFireworksDebugStats {
  activeRockets: number;
  activeParticles: number;
  activeHalos: number;
  pendingSubBursts: number;
  peakFlashIntensity: number;
  recentBurstCoords: ReadonlyArray<{ x: number; y: number; z: number; isZenith: boolean }>;
}

export interface NewYearFireworksController {
  group: THREE.Group;
  update: (
    delta: number,
    showState: NewYearShowState,
    wishes: readonly NewYearWishItem[],
    allowAudio: boolean
  ) => void;
  spawnPlayerFirework: (opts: {
    styleId?: FireworkStyleId;
    animalId?: FireworkAnimalId;
    colorHex?: string;
    wishText?: string;
    senderName?: string;
    x?: number;
    z?: number;
  }) => void;
  getDebugStats: () => NewYearFireworksDebugStats;
  dispose: () => void;
}

export function createNewYearFireworksController(
  qualityTier: ResolvedQualityTier
): NewYearFireworksController {
  const group = new THREE.Group();
  group.name = 'new-year-fireworks-engine';

  const maxParticles =
    qualityTier === 'lite' ? 1200 : qualityTier === 'medium' ? 2400 : 4200;
  const maxBanners = qualityTier === 'lite' ? 4 : 7;
  const maxHalos = qualityTier === 'lite' ? 4 : qualityTier === 'medium' ? 8 : 12;
  const flashLightCount = qualityTier === 'lite' ? 1 : qualityTier === 'medium' ? 2 : 3;

  const positions = new Float32Array(maxParticles * 3);
  const colors = new Float32Array(maxParticles * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  sparkGeo.setDrawRange(0, 0);

  const sparkTex = makeSparkTexture();
  const glowHaloTex = makeGlowHaloTexture();
  const sparkMat = new THREE.PointsMaterial({
    size: qualityTier === 'lite' ? 1.45 : 1.72,
    map: sparkTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const pointsMesh = new THREE.Points(sparkGeo, sparkMat);
  pointsMesh.frustumCulled = false;
  group.add(pointsMesh);

  // Pooled 3D Flash PointLights (zero per-frame allocations — illuminates cloud platform & avatars!)
  const flashSlots: FlashLightSlot[] = [];
  for (let i = 0; i < flashLightCount; i++) {
    const light = new THREE.PointLight(0xfef08a, 0, 135, 1.35);
    light.position.set(0, 26, 0);
    group.add(light);
    flashSlots.push({ light, age: 1, life: 0.5, peakIntensity: 0 });
  }
  let nextFlashIdx = 0;

  const particles: SparkParticle[] = [];
  const rockets: ActiveRocket[] = [];
  const banners: ActiveBanner[] = [];
  const halos: ActiveBurstHalo[] = [];
  const subBursts: DelayedSubBurst[] = [];
  const recentBurstCoords: Array<{ x: number; y: number; z: number; isZenith: boolean }> = [];

  let lastCountdownBeepNum = -1;
  let playedMidnightFanfare = false;
  let lastCueIndex = -1;
  let soundBudgetTimer = 0;

  const pushParticle = (p: SparkParticle) => {
    if (particles.length >= maxParticles) {
      particles.shift();
    }
    particles.push(p);
  };

  /**
   * Computes a horizontal right-vector facing inward toward (0, 0, 0) so 2D firework
   * silhouettes (animals, hearts, stars) always look crisp face-on from the Cloud Platform.
   */
  const computeInwardBasis = (x: number, z: number) => {
    const horizLen = Math.hypot(x, z);
    if (horizLen < 1.5) {
      return { rightX: 1, rightZ: 0, inwardX: 0, inwardZ: 1 };
    }
    const inwardX = -x / horizLen;
    const inwardZ = -z / horizLen;
    // Right vector orthogonal to inward on XZ plane
    const rightX = -inwardZ;
    const rightZ = inwardX;
    return { rightX, rightZ, inwardX, inwardZ };
  };

  const triggerSkyFlash = (
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    isGiant = false
  ) => {
    // 1. Pooled 3D PointLight flash washing over the Cloud Platform & players
    const slot = flashSlots[nextFlashIdx % flashSlots.length];
    nextFlashIdx = (nextFlashIdx + 1) % flashSlots.length;
    slot.light.color.copy(color);
    // Bring flash position slightly closer to platform center so clouds & avatars catch the colored bounce
    slot.light.position.set(x * 0.52, Math.max(14, Math.min(30, y * 0.78)), z * 0.52);
    slot.age = 0;
    slot.life = isGiant ? 0.68 : 0.48;
    slot.peakIntensity = isGiant ? 54 : 34;
    slot.light.intensity = slot.peakIntensity;

    // 2. Additive Burst Glow Halo sprite at exact burst center (visible on all quality tiers!)
    while (halos.length >= maxHalos) {
      const oldest = halos.shift();
      if (oldest) {
        group.remove(oldest.sprite);
        oldest.sprite.material.dispose();
      }
    }
    const haloMat = new THREE.SpriteMaterial({
      map: glowHaloTex,
      color: color.clone().lerp(new THREE.Color(0xffffff), 0.35),
      transparent: true,
      opacity: isGiant ? 0.92 : 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(haloMat);
    sprite.position.set(x, y, z);
    const startScale = isGiant ? 9 : 6;
    const endScale = isGiant ? 44 : 28;
    sprite.scale.set(startScale, startScale, 1);
    group.add(sprite);
    halos.push({
      sprite,
      age: 0,
      life: isGiant ? 0.65 : 0.45,
      startScale,
      endScale,
      peakOpacity: isGiant ? 0.92 : 0.76,
    });
  };

  const spawnBanner = (
    mainText: string,
    subText: string,
    x: number,
    y: number,
    z: number,
    glowHex: string,
    isHugeNumber = false,
    life = 4.2
  ) => {
    while (banners.length >= maxBanners) {
      const oldest = banners.shift();
      if (oldest) {
        group.remove(oldest.sprite);
        oldest.sprite.material.map?.dispose();
        oldest.sprite.material.dispose();
      }
    }
    const tex = makeSkyBannerTexture(mainText, subText, glowHex, isHugeNumber);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    const baseScaleX = isHugeNumber ? 22 : 30;
    const baseScaleY = isHugeNumber ? 16.5 : 10;
    sprite.scale.set(baseScaleX * 0.25, baseScaleY * 0.25, 1);
    group.add(sprite);
    banners.push({
      sprite,
      age: 0,
      life,
      baseScaleX,
      baseScaleY,
      riseSpeed: isHugeNumber ? 0.5 : 0.85,
    });
  };

  const spawnSecondarySubBurst = (sb: DelayedSubBurst, densityScale: number) => {
    const count = Math.round(28 * densityScale);
    const gold = new THREE.Color(0xfef08a);
    triggerSkyFlash(sb.x, sb.y, sb.z, sb.color, false);
    for (let i = 0; i < count; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const spd = (4.5 + Math.random() * 4.2) * sb.scale;
      const col = i % 2 === 0 ? sb.color : gold;
      pushParticle({
        x: sb.x,
        y: sb.y,
        z: sb.z,
        vx: Math.sin(ph) * Math.cos(th) * spd,
        vy: Math.cos(ph) * spd,
        vz: Math.sin(ph) * Math.sin(th) * spd,
        r: col.r,
        g: col.g,
        b: col.b,
        age: 0,
        life: 1.55 + Math.random() * 0.75,
        drag: 1.75,
        gravity: 2.6,
        flicker: true,
        strobe: true,
      });
    }
  };

  const detonateRocket = (r: ActiveRocket, allowAudio: boolean) => {
    if (allowAudio && soundBudgetTimer <= 0) {
      playFireworkBoomSfx(r.isGiant || r.kind === 'wish' || r.kind === 'animal' ? 1.18 : 0.88);
      soundBudgetTimer = 0.2;
    }

    recentBurstCoords.push({ x: r.x, y: r.y, z: r.z, isZenith: Boolean(r.isZenith) });
    if (recentBurstCoords.length > 32) recentBurstCoords.shift();

    // Trigger bright 3D flash + additive sky glow halo on every burst!
    triggerSkyFlash(r.x, r.y, r.z, r.color, Boolean(r.isGiant || r.isZenith));

    const densityScale =
      qualityTier === 'lite' ? 0.52 : qualityTier === 'medium' ? 0.78 : 1.0;
    const sizeBoost = r.isGiant || r.isZenith ? 1.28 : 1.0;
    const basis = computeInwardBasis(r.x, r.z);

    if (r.kind === 'animal' && r.animalId) {
      const pattern = buildAnimalFireworkPattern(r.animalId);
      const scale = 9.8 * sizeBoost;
      for (const pt of pattern) {
        const depth = (Math.random() - 0.5) * 1.3;
        const speedPx = pt.x * scale * 1.15;
        pushParticle({
          x: r.x + basis.rightX * pt.x * scale * 0.15,
          y: r.y + pt.y * scale * 0.15,
          z: r.z + basis.rightZ * pt.x * scale * 0.15,
          vx: basis.rightX * speedPx + basis.inwardX * depth + (Math.random() - 0.5) * 0.5,
          vy: pt.y * scale * 1.15 + (Math.random() - 0.5) * 0.5,
          vz: basis.rightZ * speedPx + basis.inwardZ * depth + (Math.random() - 0.5) * 0.5,
          r: pt.color.r,
          g: pt.color.g,
          b: pt.color.b,
          age: 0,
          life: 2.9 + Math.random() * 0.65,
          drag: 2.35,
          gravity: 1.0,
          flicker: true,
          strobe: true,
        });
      }
      const meta = FIREWORK_ANIMALS.find((a) => a.id === r.animalId);
      if (meta) {
        spawnBanner(
          `${meta.emoji} ${meta.name}`,
          r.senderLabel ? `โดย ${r.senderLabel}` : 'พลุรูปสัตว์ปีใหม่ 2027',
          r.x + basis.inwardX * 1.5,
          r.y - 6.8,
          r.z + basis.inwardZ * 1.5,
          meta.accentHex,
          false,
          3.1
        );
      }
      return;
    }

    if (r.kind === 'wish' && r.wishText) {
      const count = Math.round(72 * densityScale);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const speed = (7 + Math.random() * 5.2) * sizeBoost;
        const px = Math.cos(a) * speed;
        const py = Math.sin(a) * speed * 0.62;
        const depth = (Math.random() - 0.5) * 3.2;
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: basis.rightX * px + basis.inwardX * depth,
          vy: py,
          vz: basis.rightZ * px + basis.inwardZ * depth,
          r: r.color.r,
          g: r.color.g,
          b: r.color.b,
          age: 0,
          life: 2.2 + Math.random() * 0.75,
          drag: 1.8,
          gravity: 2.2,
          flicker: true,
          strobe: i % 3 === 0,
        });
      }
      const hex = `#${r.color.getHexString()}`;
      spawnBanner(
        r.wishText,
        r.senderLabel ? `✨ คำอวยพรจาก ${r.senderLabel}` : '✨ สวัสดีปีใหม่ 2027',
        r.x + basis.inwardX * 1.2,
        r.y,
        r.z + basis.inwardZ * 1.2,
        hex,
        false,
        4.6
      );
      return;
    }

    // Classic 6 Firework Styles (with Glitter Strobe & optional Double Burst!)
    const style = r.styleId;
    const altColor = new THREE.Color(
      BRIGHT_COLORS[Math.floor(Math.random() * BRIGHT_COLORS.length)]
    );

    if (style === 'ring') {
      const count = Math.round(94 * densityScale);
      const tilt = (Math.random() - 0.5) * 0.9;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const spd = 12.8 * sizeBoost;
        const vx = Math.cos(a) * spd;
        const vy = Math.sin(a) * spd * Math.cos(tilt);
        const vz = Math.sin(a) * spd * Math.sin(tilt);
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx,
          vy,
          vz,
          r: r.color.r,
          g: r.color.g,
          b: r.color.b,
          age: 0,
          life: 2.1 + Math.random() * 0.55,
          drag: 1.45,
          gravity: 2.4,
          flicker: false,
          strobe: i % 4 === 0,
        });
      }
      const coreN = Math.round(34 * densityScale);
      for (let i = 0; i < coreN; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const spd = (4.2 + Math.random() * 1.6) * sizeBoost;
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: Math.sin(ph) * Math.cos(th) * spd,
          vy: Math.cos(ph) * spd,
          vz: Math.sin(ph) * Math.sin(th) * spd,
          r: altColor.r,
          g: altColor.g,
          b: altColor.b,
          age: 0,
          life: 1.85,
          drag: 1.6,
          gravity: 2.0,
          flicker: true,
          strobe: true,
        });
      }
    } else if (style === 'willow') {
      const count = Math.round(120 * densityScale);
      const gold = new THREE.Color(0xfde047);
      for (let i = 0; i < count; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const spd = (6.8 + Math.random() * 6.8) * sizeBoost;
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: Math.sin(ph) * Math.cos(th) * spd,
          vy: Math.cos(ph) * spd * 0.9 + 2.0,
          vz: Math.sin(ph) * Math.sin(th) * spd,
          r: gold.r,
          g: gold.g * (0.85 + Math.random() * 0.15),
          b: gold.b * 0.65,
          age: 0,
          life: 3.3 + Math.random() * 1.1,
          drag: 1.28,
          gravity: 4.8,
          flicker: true,
          strobe: true,
        });
      }
    } else if (style === 'palm') {
      const arms = 10;
      const perArm = Math.round(10 * densityScale);
      for (let a = 0; a < arms; a++) {
        const yaw = (a / arms) * Math.PI * 2;
        const pitch = 0.25 + (a % 3) * 0.32;
        for (let k = 0; k < perArm; k++) {
          const spd = (4 + (k / perArm) * 11.5) * sizeBoost;
          pushParticle({
            x: r.x,
            y: r.y,
            z: r.z,
            vx: Math.cos(yaw) * Math.cos(pitch) * spd,
            vy: Math.sin(pitch) * spd + 2.6,
            vz: Math.sin(yaw) * Math.cos(pitch) * spd,
            r: r.color.r,
            g: r.color.g,
            b: r.color.b,
            age: 0,
            life: 2.4 + Math.random() * 0.65,
            drag: 1.25,
            gravity: 4.2,
            flicker: false,
            strobe: k >= perArm - 3,
          });
        }
      }
    } else if (style === 'heart_star') {
      const isHeart = Math.random() > 0.35;
      const count = Math.round(98 * densityScale);
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        let px = 0;
        let py = 0;
        if (isHeart) {
          px = 16 * Math.pow(Math.sin(t), 3) * 0.75 * sizeBoost;
          py =
            (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) *
            0.75 *
            sizeBoost;
        } else {
          const rad = (i % 2 === 0 ? 11.8 : 5.4) * sizeBoost;
          px = Math.cos(t) * rad;
          py = Math.sin(t) * rad;
        }
        const depth = (Math.random() - 0.5) * 1.4;
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: basis.rightX * px + basis.inwardX * depth,
          vy: py,
          vz: basis.rightZ * px + basis.inwardZ * depth,
          r: r.color.r,
          g: r.color.g,
          b: r.color.b,
          age: 0,
          life: 2.5 + Math.random() * 0.45,
          drag: 1.9,
          gravity: 1.4,
          flicker: true,
          strobe: i % 3 === 0,
        });
      }
    } else if (style === 'crackling') {
      const count = Math.round(125 * densityScale);
      for (let i = 0; i < count; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const spd = (7.2 + Math.random() * 9.5) * sizeBoost;
        const col = i % 3 === 0 ? altColor : i % 3 === 1 ? r.color : new THREE.Color(0xffffff);
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: Math.sin(ph) * Math.cos(th) * spd,
          vy: Math.cos(ph) * spd,
          vz: Math.sin(ph) * Math.sin(th) * spd,
          r: col.r,
          g: col.g,
          b: col.b,
          age: 0,
          life: 1.65 + Math.random() * 1.35,
          drag: 1.65,
          gravity: 3.1,
          flicker: true,
          strobe: true,
        });
      }
    } else {
      // Classic Chrysanthemum spherical double-layer burst
      const count = Math.round(114 * densityScale);
      for (let i = 0; i < count; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const outer = i % 3 !== 0;
        const spd = (outer ? 11.4 + Math.random() * 2.6 : 6.4 + Math.random() * 1.8) * sizeBoost;
        const col = outer ? r.color : altColor;
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: Math.sin(ph) * Math.cos(th) * spd,
          vy: Math.cos(ph) * spd,
          vz: Math.sin(ph) * Math.sin(th) * spd,
          r: col.r,
          g: col.g,
          b: col.b,
          age: 0,
          life: 2.25 + Math.random() * 0.7,
          drag: 1.55,
          gravity: 2.9,
          flicker: !outer,
          strobe: !outer || i % 5 === 0,
        });
      }
    }

    // Double Burst / Crossette secondary explosions for Giant & Hero shells!
    if (r.isDoubleBurst && subBursts.length < 18) {
      const subCount = qualityTier === 'lite' ? 2 : qualityTier === 'medium' ? 3 : 4;
      const spreadR = 7.2 * sizeBoost;
      for (let s = 0; s < subCount; s++) {
        const ang = (s / subCount) * Math.PI * 2 + Math.random() * 0.5;
        const subColor = new THREE.Color(
          BRIGHT_COLORS[(Math.floor(Math.random() * BRIGHT_COLORS.length) + s) % BRIGHT_COLORS.length]
        );
        subBursts.push({
          x: r.x + Math.cos(ang) * spreadR,
          y: r.y + (Math.random() - 0.3) * 4.5,
          z: r.z + Math.sin(ang) * spreadR,
          color: subColor,
          delay: 0.42 + s * 0.06 + Math.random() * 0.08,
          scale: r.isGiant ? 1.15 : 0.95,
        });
      }
    }
  };

  const launchRocket = (
    opts: {
      x: number;
      z: number;
      targetY: number;
      colorHex: number | string;
      kind: 'style' | 'animal' | 'wish';
      styleId?: FireworkStyleId;
      animalId?: FireworkAnimalId;
      wishText?: string;
      senderLabel?: string;
      isGiant?: boolean;
      isDoubleBurst?: boolean;
      isZenith?: boolean;
      vxOverride?: number;
      vzOverride?: number;
    },
    allowAudio: boolean
  ) => {
    const maxRockets = qualityTier === 'lite' ? 8 : qualityTier === 'medium' ? 14 : 22;
    if (rockets.length >= maxRockets) return;
    const col = new THREE.Color(opts.colorHex);
    const flightSec = 0.8 + Math.random() * 0.3;
    const startY = 1.2;
    const vy = (opts.targetY - startY) / flightSec + 4.5 * flightSec;
    rockets.push({
      x: opts.x,
      y: startY,
      z: opts.z,
      vx: opts.vxOverride ?? (Math.random() - 0.5) * 2.2,
      vy,
      vz: opts.vzOverride ?? (Math.random() - 0.5) * 2.2,
      targetY: opts.targetY,
      color: col,
      kind: opts.kind,
      styleId: opts.styleId ?? 'chrysanthemum',
      animalId: opts.animalId,
      wishText: opts.wishText,
      senderLabel: opts.senderLabel,
      isGiant: opts.isGiant,
      isDoubleBurst: opts.isDoubleBurst,
      isZenith: opts.isZenith,
      trailAcc: 0,
    });
    if (allowAudio && soundBudgetTimer <= 0) {
      playFireworkLaunchSfx(0.032);
    }
  };

  /**
   * Launches a multi-color Fan Salvo (3–5 rockets fanning outward from a sky sector).
   */
  const launchFanSalvo = (
    rng: () => number,
    centerAngleRad: number,
    count: number,
    allowAudio: boolean,
    isGiant = false
  ) => {
    const radius = 44 + rng() * 12;
    const baseX = Math.cos(centerAngleRad) * radius;
    const baseZ = Math.sin(centerAngleRad) * radius;
    const basis = computeInwardBasis(baseX, baseZ);
    const style = FIREWORK_STYLES[Math.floor(rng() * FIREWORK_STYLES.length)].id;

    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1; // -1 .. +1
      const spreadX = t * 18;
      const colHex = BRIGHT_COLORS[Math.floor(rng() * BRIGHT_COLORS.length)];
      launchRocket(
        {
          x: baseX + basis.rightX * (t * 4),
          z: baseZ + basis.rightZ * (t * 4),
          targetY: 26 + (1 - Math.abs(t)) * 10 + rng() * 4,
          colorHex: colHex,
          kind: 'style',
          styleId: i === Math.floor(count / 2) ? 'chrysanthemum' : style,
          isGiant: isGiant && i === Math.floor(count / 2),
          isDoubleBurst: isGiant && i === Math.floor(count / 2),
          vxOverride: basis.rightX * spreadX * 0.45,
          vzOverride: basis.rightZ * spreadX * 0.45,
        },
        allowAudio && i === 0
      );
    }
  };

  const triggerScheduledCue = (
    cueIdx: number,
    phase: NewYearShowState['phase'],
    wishes: readonly NewYearWishItem[],
    allowAudio: boolean
  ) => {
    const rng = seededRand(2027000 + cueIdx * 31);
    const colorHex = BRIGHT_COLORS[Math.floor(rng() * BRIGHT_COLORS.length)];

    // ACT 1 OPENING (00:00 Fanfare): 360° Compass Salvo + Fan Salvos + Giant Overhead Zenith!
    if (phase === 'act1_opening' && cueIdx < 5) {
      if (cueIdx === 0) {
        // Massive 4-direction 360° ring + giant overhead zenith burst!
        const sectors = qualityTier === 'lite' ? 3 : 4;
        for (let s = 0; s < sectors; s++) {
          const p = sampleFirework360Position(rng, { sectorIndex: s, sectorCount: sectors });
          launchRocket(
            {
              x: p.x,
              z: p.z,
              targetY: p.targetY,
              colorHex: BRIGHT_COLORS[s % BRIGHT_COLORS.length],
              kind: 'style',
              styleId: s % 2 === 0 ? 'chrysanthemum' : 'willow',
              isGiant: true,
              isDoubleBurst: s === 0,
            },
            allowAudio && s === 0
          );
        }
        const zPos = sampleFirework360Position(rng, { forceZenith: true });
        launchRocket(
          {
            x: zPos.x,
            z: zPos.z,
            targetY: zPos.targetY,
            colorHex: 0xfbbf24,
            kind: 'style',
            styleId: 'crackling',
            isGiant: true,
            isDoubleBurst: true,
            isZenith: true,
          },
          false
        );
        return;
      }
      // Rotating Fan Salvos around all 4 compass walls
      const fanAngle = (cueIdx * Math.PI) / 2 - Math.PI / 2;
      launchFanSalvo(rng, fanAngle, qualityTier === 'lite' ? 3 : 4, allowAudio, true);
      return;
    }

    // ACT 3 GRAND FINALE: 360° multi-shell Salvos + Fan Salvos + Giant Double-Bursts!
    if (phase === 'act3_finale') {
      if (cueIdx % 4 === 0) {
        launchFanSalvo(rng, rng() * Math.PI * 2, qualityTier === 'lite' ? 3 : 5, allowAudio, true);
      } else {
        const salvoCount = qualityTier === 'lite' ? 2 : qualityTier === 'medium' ? 3 : 4;
        const baseSector = cueIdx % salvoCount;
        for (let s = 0; s < salvoCount; s++) {
          const p = sampleFirework360Position(rng, {
            sectorIndex: (baseSector + s) % salvoCount,
            sectorCount: salvoCount,
          });
          const style = FIREWORK_STYLES[Math.floor(rng() * FIREWORK_STYLES.length)].id;
          const col = BRIGHT_COLORS[Math.floor(rng() * BRIGHT_COLORS.length)];
          launchRocket(
            {
              x: p.x,
              z: p.z,
              targetY: p.targetY,
              colorHex: col,
              kind: 'style',
              styleId: style,
              isGiant: s === 0,
              isDoubleBurst: s === 0 && cueIdx % 2 === 0,
            },
            allowAudio && s === 0
          );
        }
      }
      // Periodic giant overhead Zenith burst in Finale
      if (cueIdx % 3 === 1) {
        const zPos = sampleFirework360Position(rng, { forceZenith: true });
        launchRocket(
          {
            x: zPos.x,
            z: zPos.z,
            targetY: zPos.targetY,
            colorHex: 0xfef08a,
            kind: 'style',
            styleId: 'willow',
            isGiant: true,
            isDoubleBurst: true,
            isZenith: true,
          },
          false
        );
      }
      return;
    }

    // ACT 1 (after initial 5 cues) & ACT 2 VARIETY:
    // Rotate through 6 compass sectors so every direction around 360° stays alive!
    const primaryPos = sampleFirework360Position(rng, {
      allowZenith: true,
      sectorIndex: cueIdx % 6,
      sectorCount: 6,
    });
    const roll = rng();

    // Every 6th cue fires a surprise 3-shell Fan Salvo!
    if (cueIdx % 6 === 5) {
      launchFanSalvo(rng, primaryPos.angleRad, qualityTier === 'lite' ? 3 : 4, allowAudio, false);
      return;
    }

    // 22% Animal fireworks distributed 360° (automatically rotated to face Cloud Platform!)
    if (roll < 0.22) {
      const animal = FIREWORK_ANIMALS[cueIdx % FIREWORK_ANIMALS.length];
      const pos = primaryPos.isZenith
        ? sampleFirework360Position(rng, { sectorIndex: cueIdx % 6, sectorCount: 6 })
        : primaryPos;
      launchRocket(
        {
          x: pos.x,
          z: pos.z,
          targetY: 27 + rng() * 8,
          colorHex: animal.accentHex,
          kind: 'animal',
          animalId: animal.id,
          isGiant: true,
        },
        allowAudio
      );
      return;
    }

    // 18% Player / Preset Wish fireworks distributed 360°
    if (roll < 0.4) {
      const pos = primaryPos.isZenith
        ? sampleFirework360Position(rng, { sectorIndex: cueIdx % 6, sectorCount: 6 })
        : primaryPos;
      const usePlayerWish = wishes.length > 0 && cueIdx % 2 === 0;
      if (usePlayerWish) {
        const w = wishes[cueIdx % wishes.length];
        launchRocket(
          {
            x: pos.x,
            z: pos.z,
            targetY: 28 + rng() * 7,
            colorHex: w.colorHex || '#FBBF24',
            kind: 'wish',
            wishText: w.wishText,
            senderLabel: `${w.userEmoji} ${w.userName}`,
          },
          allowAudio
        );
      } else {
        const txt = PRESET_SKY_WISHES[cueIdx % PRESET_SKY_WISHES.length];
        launchRocket(
          {
            x: pos.x,
            z: pos.z,
            targetY: 28 + rng() * 7,
            colorHex,
            kind: 'wish',
            wishText: txt,
          },
          allowAudio
        );
      }
      return;
    }

    // Primary 360° or Zenith burst + opposite-side companion burst for surround sky fullness!
    const style = FIREWORK_STYLES[Math.floor(rng() * FIREWORK_STYLES.length)].id;
    const isHeroDouble = primaryPos.isZenith || cueIdx % 4 === 0;
    launchRocket(
      {
        x: primaryPos.x,
        z: primaryPos.z,
        targetY: primaryPos.targetY,
        colorHex,
        kind: 'style',
        styleId: style,
        isGiant: isHeroDouble,
        isDoubleBurst: isHeroDouble,
        isZenith: primaryPos.isZenith,
      },
      allowAudio
    );

    // Fire companion burst on opposite sky hemisphere (~180° away) so turning camera always catches bursts!
    if (qualityTier !== 'lite' || cueIdx % 2 === 0) {
      const oppAngle = primaryPos.angleRad + Math.PI + (rng() - 0.5) * 0.7;
      const oppPos = sampleFirework360Position(rng, { angleOverrideRad: oppAngle });
      const style2 = FIREWORK_STYLES[Math.floor(rng() * FIREWORK_STYLES.length)].id;
      const color2 = BRIGHT_COLORS[Math.floor(rng() * BRIGHT_COLORS.length)];
      launchRocket(
        {
          x: oppPos.x,
          z: oppPos.z,
          targetY: oppPos.targetY,
          colorHex: color2,
          kind: 'style',
          styleId: style2,
        },
        false
      );
    }
  };

  return {
    group,
    spawnPlayerFirework(opts) {
      const fallbackPos = sampleFirework360Position(Math.random, { allowZenith: false });
      const x = opts.x ?? fallbackPos.x;
      const z = opts.z ?? fallbackPos.z;
      const targetY = 26 + Math.random() * 11;
      const colorHex =
        opts.colorHex || BRIGHT_COLORS[Math.floor(Math.random() * BRIGHT_COLORS.length)];

      if (opts.wishText && opts.wishText.trim()) {
        launchRocket(
          {
            x,
            z,
            targetY,
            colorHex,
            kind: 'wish',
            wishText: opts.wishText.trim(),
            senderLabel: opts.senderName,
          },
          true
        );
      } else if (opts.animalId) {
        launchRocket(
          {
            x,
            z,
            targetY,
            colorHex,
            kind: 'animal',
            animalId: opts.animalId,
            senderLabel: opts.senderName,
            isGiant: true,
          },
          true
        );
      } else {
        launchRocket(
          {
            x,
            z,
            targetY,
            colorHex,
            kind: 'style',
            styleId: opts.styleId ?? 'chrysanthemum',
            senderLabel: opts.senderName,
            isGiant: true,
            isDoubleBurst: true,
          },
          true
        );
      }
    },
    update(delta, showState, wishes, allowAudio) {
      const dt = Math.min(0.05, Math.max(0.001, delta));
      if (soundBudgetTimer > 0) soundBudgetTimer -= dt;

      // 1. Countdown 10..1 Giant Sky Numbers + Midnight 00:00 Fanfare (Hero North Face)
      if (showState.phase === 'countdown_10s') {
        playedMidnightFanfare = false;
        lastCueIndex = -1;
        const n = showState.countdownSec;
        if (n >= 1 && n <= 10 && n !== lastCountdownBeepNum) {
          lastCountdownBeepNum = n;
          if (allowAudio) playCountdownBeepSfx(false);
          spawnBanner(
            String(n),
            '',
            0,
            26,
            -44,
            n <= 3 ? '#FB7185' : '#FBBF24',
            true,
            0.96
          );
        }
      } else if (showState.isFireworksActive) {
        if (!playedMidnightFanfare && showState.showElapsedSec < 4) {
          playedMidnightFanfare = true;
          lastCountdownBeepNum = -1;
          if (allowAudio) playCountdownBeepSfx(true);
          spawnBanner(
            'HAPPY NEW YEAR 2027!',
            '🎆 สวัสดีปีใหม่ 2570 • เอวเอสจงเจริญ! 🎆',
            0,
            29,
            -42,
            '#FBBF24',
            false,
            6.2
          );
        }

        // Deterministic cue scheduler for 00:00–00:30
        const cueInterval =
          showState.phase === 'act1_opening'
            ? 1.05
            : showState.phase === 'act3_finale'
              ? 0.68
              : 1.35;
        const curCue = Math.floor(showState.showElapsedSec / cueInterval);
        if (curCue > lastCueIndex) {
          lastCueIndex = curCue;
          triggerScheduledCue(curCue, showState.phase, wishes, allowAudio);
        }
      } else {
        lastCountdownBeepNum = -1;
        playedMidnightFanfare = false;
        lastCueIndex = -1;
      }

      // 2. Step rising rockets (with colored comet spark trails)
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.vy -= 9.0 * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.z += r.vz * dt;
        r.trailAcc += dt;

        if (r.trailAcc >= 0.028) {
          r.trailAcc = 0;
          pushParticle({
            x: r.x,
            y: r.y,
            z: r.z,
            vx: (Math.random() - 0.5) * 0.9,
            vy: -1.6,
            vz: (Math.random() - 0.5) * 0.9,
            r: 0.55 + r.color.r * 0.45,
            g: 0.5 + r.color.g * 0.45,
            b: 0.35 + r.color.b * 0.45,
            age: 0,
            life: 0.42,
            drag: 2.0,
            gravity: 1.5,
            flicker: false,
          });
        }

        if (r.y >= r.targetY || r.vy <= 1.0) {
          detonateRocket(r, allowAudio);
          rockets.splice(i, 1);
        }
      }

      // 2b. Step delayed Double-Burst / Crossette sub-bursts
      const densityScale =
        qualityTier === 'lite' ? 0.52 : qualityTier === 'medium' ? 0.78 : 1.0;
      for (let i = subBursts.length - 1; i >= 0; i--) {
        const sb = subBursts[i];
        sb.delay -= dt;
        if (sb.delay <= 0) {
          spawnSecondarySubBurst(sb, densityScale);
          subBursts.splice(i, 1);
        }
      }

      // 3. Step spark particles (with Glitter Strobe twinkle!) & write GPU buffers
      let writeIdx = 0;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(i, 1);
          continue;
        }
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy = p.vy * damp - p.gravity * dt;
        p.vz *= damp;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        const lifeFrac = 1 - p.age / p.life;
        let flick = p.flicker && Math.sin(p.age * 42 + i) < -0.35 ? 0.25 : 1;
        let strobeBoost = 1;
        if (p.strobe && lifeFrac < 0.58) {
          const pulse = Math.sin(p.age * 54 + i * 1.7);
          if (pulse > 0.65) {
            strobeBoost = 1.45;
            flick = 1;
          } else if (pulse < -0.2) {
            flick = 0.18;
          }
        }
        const brightness = Math.min(1.5, Math.pow(lifeFrac, 0.72) * flick * strobeBoost);

        positions[writeIdx * 3] = p.x;
        positions[writeIdx * 3 + 1] = p.y;
        positions[writeIdx * 3 + 2] = p.z;
        colors[writeIdx * 3] = Math.min(1, p.r * brightness);
        colors[writeIdx * 3 + 1] = Math.min(1, p.g * brightness);
        colors[writeIdx * 3 + 2] = Math.min(1, p.b * brightness);
        writeIdx++;
      }

      sparkGeo.setDrawRange(0, writeIdx);
      (sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

      // 4. Step pooled 3D Flash PointLights (smooth flash + subtle shimmer decay)
      for (const slot of flashSlots) {
        if (slot.age < slot.life) {
          slot.age += dt;
          const t = Math.min(1, slot.age / slot.life);
          const env = Math.pow(1 - t, 1.85);
          const shimmer = 0.88 + 0.12 * Math.sin(slot.age * 48);
          slot.light.intensity = slot.peakIntensity * env * shimmer;
        } else if (slot.light.intensity !== 0) {
          slot.light.intensity = 0;
        }
      }

      // 5. Step additive Burst Glow Halo Sprites
      for (let i = halos.length - 1; i >= 0; i--) {
        const h = halos[i];
        h.age += dt;
        if (h.age >= h.life) {
          group.remove(h.sprite);
          h.sprite.material.dispose();
          halos.splice(i, 1);
          continue;
        }
        const t = h.age / h.life;
        const eased = 1 - Math.pow(1 - t, 2.4);
        const sc = h.startScale + (h.endScale - h.startScale) * eased;
        h.sprite.scale.set(sc, sc, 1);
        h.sprite.material.opacity = h.peakOpacity * Math.pow(1 - t, 1.7);
      }

      // 6. Animate sky banners
      for (let i = banners.length - 1; i >= 0; i--) {
        const b = banners[i];
        b.age += dt;
        if (b.age >= b.life) {
          group.remove(b.sprite);
          b.sprite.material.map?.dispose();
          b.sprite.material.dispose();
          banners.splice(i, 1);
          continue;
        }
        const pop = Math.min(1, b.age / 0.28);
        const eased = 1 - Math.pow(1 - pop, 3);
        const fade = b.age > b.life * 0.72 ? 1 - (b.age - b.life * 0.72) / (b.life * 0.28) : 1;
        b.sprite.scale.set(b.baseScaleX * eased, b.baseScaleY * eased, 1);
        b.sprite.position.y += b.riseSpeed * dt;
        b.sprite.material.opacity = Math.max(0, Math.min(1, fade));
      }
    },
    getDebugStats(): NewYearFireworksDebugStats {
      let peakFlashIntensity = 0;
      for (const slot of flashSlots) {
        if (slot.light.intensity > peakFlashIntensity) {
          peakFlashIntensity = slot.light.intensity;
        }
      }
      return {
        activeRockets: rockets.length,
        activeParticles: particles.length,
        activeHalos: halos.length,
        pendingSubBursts: subBursts.length,
        peakFlashIntensity,
        recentBurstCoords: [...recentBurstCoords],
      };
    },
    dispose() {
      for (const b of banners) {
        group.remove(b.sprite);
        b.sprite.material.map?.dispose();
        b.sprite.material.dispose();
      }
      banners.length = 0;
      for (const h of halos) {
        group.remove(h.sprite);
        h.sprite.material.dispose();
      }
      halos.length = 0;
      for (const slot of flashSlots) {
        slot.light.intensity = 0;
        group.remove(slot.light);
      }
      subBursts.length = 0;
      rockets.length = 0;
      particles.length = 0;
      sparkGeo.dispose();
      sparkMat.dispose();
      sparkTex.dispose();
      glowHaloTex.dispose();
    },
  };
}
