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
  dispose: () => void;
}

export function createNewYearFireworksController(
  qualityTier: ResolvedQualityTier
): NewYearFireworksController {
  const group = new THREE.Group();
  group.name = 'new-year-fireworks-engine';

  const maxParticles =
    qualityTier === 'lite' ? 950 : qualityTier === 'medium' ? 1900 : 3200;
  const maxBanners = qualityTier === 'lite' ? 3 : 6;

  const positions = new Float32Array(maxParticles * 3);
  const colors = new Float32Array(maxParticles * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  sparkGeo.setDrawRange(0, 0);

  const sparkTex = makeSparkTexture();
  const sparkMat = new THREE.PointsMaterial({
    size: qualityTier === 'lite' ? 1.35 : 1.6,
    map: sparkTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const pointsMesh = new THREE.Points(sparkGeo, sparkMat);
  pointsMesh.frustumCulled = false;
  group.add(pointsMesh);

  const particles: SparkParticle[] = [];
  const rockets: ActiveRocket[] = [];
  const banners: ActiveBanner[] = [];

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

  const detonateRocket = (r: ActiveRocket, allowAudio: boolean) => {
    if (allowAudio && soundBudgetTimer <= 0) {
      playFireworkBoomSfx(r.kind === 'wish' || r.kind === 'animal' ? 1.15 : 0.85);
      soundBudgetTimer = 0.22;
    }

    const densityScale =
      qualityTier === 'lite' ? 0.55 : qualityTier === 'medium' ? 0.8 : 1.0;

    if (r.kind === 'animal' && r.animalId) {
      const pattern = buildAnimalFireworkPattern(r.animalId);
      const scale = 9.5;
      for (const pt of pattern) {
        pushParticle({
          x: r.x + pt.x * scale * 0.15,
          y: r.y + pt.y * scale * 0.15,
          z: r.z,
          vx: pt.x * scale * 1.15 + (Math.random() - 0.5) * 0.6,
          vy: pt.y * scale * 1.15 + (Math.random() - 0.5) * 0.6,
          vz: (Math.random() - 0.5) * 1.2,
          r: pt.color.r,
          g: pt.color.g,
          b: pt.color.b,
          age: 0,
          life: 2.8 + Math.random() * 0.6,
          drag: 2.35,
          gravity: 1.0,
          flicker: true,
        });
      }
      const meta = FIREWORK_ANIMALS.find((a) => a.id === r.animalId);
      if (meta) {
        spawnBanner(
          `${meta.emoji} ${meta.name}`,
          r.senderLabel ? `โดย ${r.senderLabel}` : 'พลุรูปสัตว์ปีใหม่ 2027',
          r.x,
          r.y - 6.8,
          r.z + 1.5,
          meta.accentHex,
          false,
          3.1
        );
      }
      return;
    }

    if (r.kind === 'wish' && r.wishText) {
      // Ring of celebratory golden/colorful sparks around glowing Thai wish text!
      const count = Math.round(68 * densityScale);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const speed = 7 + Math.random() * 5;
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed * 0.62,
          vz: (Math.random() - 0.5) * 3.5,
          r: r.color.r,
          g: r.color.g,
          b: r.color.b,
          age: 0,
          life: 2.1 + Math.random() * 0.7,
          drag: 1.8,
          gravity: 2.2,
          flicker: true,
        });
      }
      const hex = `#${r.color.getHexString()}`;
      spawnBanner(
        r.wishText,
        r.senderLabel ? `✨ คำอวยพรจาก ${r.senderLabel}` : '✨ สวัสดีปีใหม่ 2027',
        r.x,
        r.y,
        r.z + 1,
        hex,
        false,
        4.6
      );
      return;
    }

    // Classic 6 Firework Styles
    const style = r.styleId;
    const altColor = new THREE.Color(
      BRIGHT_COLORS[Math.floor(Math.random() * BRIGHT_COLORS.length)]
    );

    if (style === 'ring') {
      const count = Math.round(92 * densityScale);
      const tilt = (Math.random() - 0.5) * 0.9;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const spd = 12.5;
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
          life: 2.0 + Math.random() * 0.5,
          drag: 1.45,
          gravity: 2.4,
          flicker: false,
        });
      }
      // Inner Saturn core
      const coreN = Math.round(32 * densityScale);
      for (let i = 0; i < coreN; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const spd = 4.2 + Math.random() * 1.5;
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
          life: 1.7,
          drag: 1.6,
          gravity: 2.0,
          flicker: true,
        });
      }
    } else if (style === 'willow') {
      const count = Math.round(115 * densityScale);
      const gold = new THREE.Color(0xfde047);
      for (let i = 0; i < count; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const spd = 6.5 + Math.random() * 6.5;
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: Math.sin(ph) * Math.cos(th) * spd,
          vy: Math.cos(ph) * spd * 0.9 + 1.8,
          vz: Math.sin(ph) * Math.sin(th) * spd,
          r: gold.r,
          g: gold.g * (0.85 + Math.random() * 0.15),
          b: gold.b * 0.65,
          age: 0,
          life: 3.1 + Math.random() * 1.0,
          drag: 1.3,
          gravity: 4.8,
          flicker: true,
        });
      }
    } else if (style === 'palm') {
      const arms = 10;
      const perArm = Math.round(10 * densityScale);
      for (let a = 0; a < arms; a++) {
        const yaw = (a / arms) * Math.PI * 2;
        const pitch = 0.25 + (a % 3) * 0.32;
        for (let k = 0; k < perArm; k++) {
          const spd = 4 + (k / perArm) * 11;
          pushParticle({
            x: r.x,
            y: r.y,
            z: r.z,
            vx: Math.cos(yaw) * Math.cos(pitch) * spd,
            vy: Math.sin(pitch) * spd + 2.5,
            vz: Math.sin(yaw) * Math.cos(pitch) * spd,
            r: r.color.r,
            g: r.color.g,
            b: r.color.b,
            age: 0,
            life: 2.3 + Math.random() * 0.6,
            drag: 1.25,
            gravity: 4.2,
            flicker: false,
          });
        }
      }
    } else if (style === 'heart_star') {
      const isHeart = Math.random() > 0.35;
      const count = Math.round(96 * densityScale);
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        let px = 0;
        let py = 0;
        if (isHeart) {
          px = 16 * Math.pow(Math.sin(t), 3) * 0.72;
          py = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 0.72;
        } else {
          const rad = i % 2 === 0 ? 11.5 : 5.2;
          px = Math.cos(t) * rad;
          py = Math.sin(t) * rad;
        }
        pushParticle({
          x: r.x,
          y: r.y,
          z: r.z,
          vx: px,
          vy: py,
          vz: (Math.random() - 0.5) * 1.4,
          r: r.color.r,
          g: r.color.g,
          b: r.color.b,
          age: 0,
          life: 2.4 + Math.random() * 0.4,
          drag: 1.9,
          gravity: 1.4,
          flicker: true,
        });
      }
    } else if (style === 'crackling') {
      const count = Math.round(120 * densityScale);
      for (let i = 0; i < count; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const spd = 7 + Math.random() * 9;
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
          life: 1.5 + Math.random() * 1.3,
          drag: 1.65,
          gravity: 3.1,
          flicker: true,
        });
      }
    } else {
      // Classic Chrysanthemum spherical double-layer burst
      const count = Math.round(110 * densityScale);
      for (let i = 0; i < count; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const outer = i % 3 !== 0;
        const spd = outer ? 11 + Math.random() * 2.4 : 6.2 + Math.random() * 1.6;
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
          life: 2.1 + Math.random() * 0.65,
          drag: 1.55,
          gravity: 2.9,
          flicker: !outer,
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
    },
    allowAudio: boolean
  ) => {
    const maxRockets = qualityTier === 'lite' ? 6 : qualityTier === 'medium' ? 10 : 16;
    if (rockets.length >= maxRockets) return;
    const col = new THREE.Color(opts.colorHex);
    const flightSec = 0.85 + Math.random() * 0.3;
    const startY = 1.2;
    const vy = (opts.targetY - startY) / flightSec + 4.5 * flightSec;
    rockets.push({
      x: opts.x,
      y: startY,
      z: opts.z,
      vx: (Math.random() - 0.5) * 2.2,
      vy,
      vz: (Math.random() - 0.5) * 1.6,
      targetY: opts.targetY,
      color: col,
      kind: opts.kind,
      styleId: opts.styleId ?? 'chrysanthemum',
      animalId: opts.animalId,
      wishText: opts.wishText,
      senderLabel: opts.senderLabel,
      trailAcc: 0,
    });
    if (allowAudio && soundBudgetTimer <= 0) {
      playFireworkLaunchSfx(0.032);
    }
  };

  const triggerScheduledCue = (
    cueIdx: number,
    phase: NewYearShowState['phase'],
    wishes: readonly NewYearWishItem[],
    allowAudio: boolean
  ) => {
    const rng = seededRand(2027000 + cueIdx * 31);
    const xSpread = phase === 'act3_finale' ? 52 : 44;
    const x = (rng() - 0.5) * xSpread;
    const z = -42 - rng() * 18;
    const targetY = 23 + rng() * 16;
    const colorHex = BRIGHT_COLORS[Math.floor(rng() * BRIGHT_COLORS.length)];

    // Act 2 weaves Animal fireworks & DB Player Wish fireworks every few cues!
    const roll = rng();
    if (phase === 'act1_opening' && cueIdx < 3) {
      // Grand opening synchronized triple fanfare
      const style = FIREWORK_STYLES[cueIdx % FIREWORK_STYLES.length].id;
      launchRocket({ x: -16, z: -48, targetY: 28, colorHex: 0xfbbf24, kind: 'style', styleId: style }, allowAudio);
      launchRocket({ x: 0, z: -50, targetY: 34, colorHex: 0xf472b6, kind: 'style', styleId: 'chrysanthemum' }, false);
      launchRocket({ x: 16, z: -48, targetY: 28, colorHex: 0x38bdf8, kind: 'style', styleId: style }, false);
      return;
    }

    if (roll < 0.22) {
      const animal = FIREWORK_ANIMALS[cueIdx % FIREWORK_ANIMALS.length];
      launchRocket(
        {
          x: (rng() - 0.5) * 32,
          z: -46,
          targetY: 27 + rng() * 7,
          colorHex: animal.accentHex,
          kind: 'animal',
          animalId: animal.id,
        },
        allowAudio
      );
      return;
    }

    if (roll < 0.4) {
      // Mix submitted player wishes from Turso DB + Preset Thai/EN wishes!
      const usePlayerWish = wishes.length > 0 && cueIdx % 2 === 0;
      if (usePlayerWish) {
        const w = wishes[cueIdx % wishes.length];
        launchRocket(
          {
            x: (rng() - 0.5) * 28,
            z: -45,
            targetY: 28 + rng() * 6,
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
            x: (rng() - 0.5) * 28,
            z: -45,
            targetY: 28 + rng() * 6,
            colorHex,
            kind: 'wish',
            wishText: txt,
          },
          allowAudio
        );
      }
      return;
    }

    const style = FIREWORK_STYLES[Math.floor(rng() * FIREWORK_STYLES.length)].id;
    launchRocket({ x, z, targetY, colorHex, kind: 'style', styleId: style }, allowAudio);

    // Act 3 Grand Finale fires twin companion bursts for jaw-dropping density!
    if (phase === 'act3_finale') {
      const style2 = FIREWORK_STYLES[Math.floor(rng() * FIREWORK_STYLES.length)].id;
      const color2 = BRIGHT_COLORS[Math.floor(rng() * BRIGHT_COLORS.length)];
      launchRocket(
        { x: -x * 0.85, z: z - 4, targetY: 24 + rng() * 14, colorHex: color2, kind: 'style', styleId: style2 },
        false
      );
    }
  };

  return {
    group,
    spawnPlayerFirework(opts) {
      const x = opts.x ?? (Math.random() - 0.5) * 30;
      const z = opts.z ?? -44 - Math.random() * 10;
      const targetY = 26 + Math.random() * 10;
      const colorHex =
        opts.colorHex ||
        BRIGHT_COLORS[Math.floor(Math.random() * BRIGHT_COLORS.length)];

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
          },
          true
        );
      }
    },
    update(delta, showState, wishes, allowAudio) {
      const dt = Math.min(0.05, Math.max(0.001, delta));
      if (soundBudgetTimer > 0) soundBudgetTimer -= dt;

      // 1. Countdown 10..1 Giant Sky Numbers + Midnight 00:00 Fanfare!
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

        // Deterministic cue scheduler for 00:00-00:30
        const cueInterval =
          showState.phase === 'act1_opening'
            ? 1.15
            : showState.phase === 'act3_finale'
              ? 0.72
              : 1.45;
        const curCue = Math.floor(showState.showElapsedSec / cueInterval);
        if (curCue > lastCueIndex) {
          // Avoid catch-up explosion flood on tab resume: fire only current cue
          lastCueIndex = curCue;
          triggerScheduledCue(curCue, showState.phase, wishes, allowAudio);
        }
      } else {
        lastCountdownBeepNum = -1;
        playedMidnightFanfare = false;
        lastCueIndex = -1;
      }

      // 2. Step rising rockets
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.vy -= 9.0 * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.z += r.vz * dt;
        r.trailAcc += dt;

        if (r.trailAcc >= 0.032) {
          r.trailAcc = 0;
          pushParticle({
            x: r.x,
            y: r.y,
            z: r.z,
            vx: (Math.random() - 0.5) * 0.8,
            vy: -1.4,
            vz: (Math.random() - 0.5) * 0.8,
            r: 1,
            g: 0.9,
            b: 0.55,
            age: 0,
            life: 0.36,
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

      // 3. Step spark particles & write GPU buffers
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
        const flick = p.flicker && Math.sin(p.age * 42 + i) < -0.35 ? 0.25 : 1;
        const brightness = Math.pow(lifeFrac, 0.72) * flick;

        positions[writeIdx * 3] = p.x;
        positions[writeIdx * 3 + 1] = p.y;
        positions[writeIdx * 3 + 2] = p.z;
        colors[writeIdx * 3] = p.r * brightness;
        colors[writeIdx * 3 + 1] = p.g * brightness;
        colors[writeIdx * 3 + 2] = p.b * brightness;
        writeIdx++;
      }

      sparkGeo.setDrawRange(0, writeIdx);
      (sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

      // 4. Animate sky banners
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
    dispose() {
      for (const b of banners) {
        group.remove(b.sprite);
        b.sprite.material.map?.dispose();
        b.sprite.material.dispose();
      }
      banners.length = 0;
      sparkGeo.dispose();
      sparkMat.dispose();
      sparkTex.dispose();
    },
  };
}
