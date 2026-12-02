/**
 * Seasonal Sapporo × Munich Christmas Market Fusion 3D Builder (`src/engine/**` — Pure TypeScript, ZERO React).
 *
 * Modular seasonal market zone for the Hokkaido Winter Island West Plaza (`foodZoneCenter`),
 * pairing a Hero-Scale Giant Scalloped Christmas Tree (~15.2u tall) with:
 *  - Grand Sapporo × Munich Timber Chalet (Miso Ramen, King Crab, Hot Cocoa, Stollen & Hokkaido Soft-Serve)
 *  - North Glühwein, Waffles & Jingisukan Grill Hütte
 *  - Wide Walk-Through Christmas Market Entrance Arch & Overhead Crisscross Fairy-Light Canopy
 *  - Cozy Tartan Bistro Seating, Wrapped Gift Boxes, Candy Canes & Santa-Hat Yuki-Daruma Snowman
 *
 * Easily swappable for future seasons via `ACTIVE_ISLAND_MARKET_THEME`.
 */
import * as THREE from 'three';
import type { IslandObstacle } from '../physics/island_collision';
import { createRoundedBoxGeometry } from '../scene/procedural_art';
import {
  CONTACT_SHADOW_DEFAULT_Y,
  ROOF_SNOW_WHITE_HEX,
  createPaintedWoodTexture,
  createSoftContactShadowMesh,
  createStylizedToonMaterial,
  getCachedSharedGeometry,
  getCachedToonMaterial,
} from '../scene/toon_art_system';
import type { OnsenSteamPuffRef, OtaruLampLightRef } from './character_entity';

export type IslandMarketThemeId = 'sapporo_christmas_fusion' | 'sapporo_classic';

/**
 * Active seasonal theme for the West Sapporo Market Plaza.
 * Switch back to `'sapporo_classic'` (or a future seasonal id) when transitioning to the next season.
 */
export const ACTIVE_ISLAND_MARKET_THEME: IslandMarketThemeId = 'sapporo_christmas_fusion';

export interface IslandMarketThemeMeta {
  id: IslandMarketThemeId;
  tagEmoji: string;
  tagTitleTh: string;
  tagDetailTh: string;
  tagWorldOffset: { x: number; y: number; z: number };
  proximityCenterOffset: { x: number; z: number };
  proximityRadiusRingRoad: number;
  minimapIcon: string;
  minimapLabelTh: string;
  minimapColorHex: string;
  focusWalkOffset: { x: number; z: number };
  focusLookAtOffset: { x: number; y: number; z: number };
  focusCameraOffset: { x: number; y: number; z: number };
}

export function getActiveIslandMarketMeta(
  themeId: IslandMarketThemeId = ACTIVE_ISLAND_MARKET_THEME
): IslandMarketThemeMeta {
  if (themeId === 'sapporo_christmas_fusion') {
    return {
      id: 'sapporo_christmas_fusion',
      tagEmoji: '🎄',
      tagTitleTh: 'ตลาดคริสต์มาสซัปโปโร',
      tagDetailTh: 'ต้นสนยักษ์ & จัตุรัสอุ่นใจ',
      tagWorldOffset: { x: 4.3, y: 16.8, z: -8.2 },
      proximityCenterOffset: { x: 2.6, z: 0 },
      proximityRadiusRingRoad: 17.5,
      minimapIcon: '🎄',
      minimapLabelTh: 'คริสต์มาสซัปโปโร',
      minimapColorHex: '#ef4444',
      focusWalkOffset: { x: 13.5, z: -1.6 },
      focusLookAtOffset: { x: 3.5, y: 6.4, z: -3.2 },
      focusCameraOffset: { x: 24.5, y: 17.5, z: 24.0 },
    };
  }
  return {
    id: 'sapporo_classic',
    tagEmoji: '🍜',
    tagTitleTh: 'ตลาดซัปโปโร',
    tagDetailTh: 'ซุ้มอาหารอุ่นใจ',
    tagWorldOffset: { x: 0, y: 8.8, z: 0 },
    proximityCenterOffset: { x: 0, z: 0 },
    proximityRadiusRingRoad: 12.5,
    minimapIcon: '🍜',
    minimapLabelTh: 'ตลาดซัปโปโร',
    minimapColorHex: '#f97316',
    focusWalkOffset: { x: 9.8, z: 1.0 },
    focusLookAtOffset: { x: 0, y: 2.8, z: 0 },
    focusCameraOffset: { x: 0, y: 12.0, z: 18.0 },
  };
}

export interface ChristmasMarketAnimationHandle {
  starTopper: THREE.Object3D;
  starCoreMat: THREE.MeshStandardMaterial | THREE.MeshToonMaterial;
  twinkleGroups: Array<{
    material: THREE.MeshStandardMaterial | THREE.MeshToonMaterial;
    baseIntensity: number;
    phaseOffset: number;
    speed: number;
  }>;
  treeCrown: THREE.Object3D;
  firepitFlames?: THREE.Object3D[];
}

export interface SapporoChristmasMarketBuildOptions {
  foodCenter: { x: number; z: number };
  rotY: number;
  isRingRoad: boolean;
  isPlazaLayout: boolean;
  trackWidth: number;
  sharedRadialGlowTex: THREE.Texture | null;
}

export interface SapporoChristmasMarketBuildResult {
  group: THREE.Group;
  obstacles: IslandObstacle[];
  lamps: OtaruLampLightRef[];
  steamPuffs: OnsenSteamPuffRef[];
  animation: ChristmasMarketAnimationHandle;
  heroTreeWorldPos: { x: number; z: number };
  heroTreeHeight: number;
}

function localToWorldXZ(
  originX: number,
  originZ: number,
  rotY: number,
  lx: number,
  lz: number
): { x: number; z: number } {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    x: originX + lx * c + lz * s,
    z: originZ - lx * s + lz * c,
  };
}

/** Headless-Node-safe festive hand-painted signboard CanvasTexture generator. */
function createChristmasSignTexture(
  title: string,
  subtitle: string,
  bgTop: string,
  bgBottom: string,
  borderColor: string,
  textColor: string
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 208;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Double gold festive frame
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(22, 22, canvas.width - 44, canvas.height - 44);

  // Corner festive holly dots
  const corners: ReadonlyArray<[number, number]> = [
    [40, 40],
    [canvas.width - 40, 40],
    [40, canvas.height - 40],
    [canvas.width - 40, canvas.height - 40],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(cx - 6, cy, 7, 0, Math.PI * 2);
    ctx.arc(cx + 6, cy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = textColor;
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, canvas.width / 2, 82);

  ctx.font = 'bold 27px sans-serif';
  ctx.fillStyle = '#fef3c7';
  ctx.fillText(subtitle, canvas.width / 2, 142);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Builds a scalloped spruce tier with 9 lush undulating bough lobes for the Hero Christmas Tree. */
function buildChristmasBoughConeGeo(
  radius: number,
  height: number,
  lobePhase: number,
  isSnowMantle: boolean
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, 27, 4, false);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const halfH = height * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const radial = Math.hypot(vx, vz);
    if (radial < 0.0001) continue;

    const downFrac = Math.max(0, Math.min(1, (halfH - vy) / Math.max(0.001, height)));
    if (downFrac > 0.18) {
      const ang = Math.atan2(vz, vx);
      const wave = Math.sin(ang * 9 + lobePhase);
      const secondaryWave = Math.cos(ang * 18 - lobePhase * 0.5) * 0.25;
      const flare = 1 + (wave + secondaryWave) * (isSnowMantle ? 0.13 : 0.16) * downFrac;
      const droop =
        -Math.max(0, wave) * height * (isSnowMantle ? 0.095 : 0.115) * downFrac * downFrac;
      pos.setXYZ(i, vx * flare, vy + droop, vz * flare);
    }
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Builds a true 3D 5-pointed faceted golden Bethlehem star mesh. */
function createBethlehemStarGeo(outerR: number, innerR: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points + Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.42,
    bevelSize: outerR * 0.08,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

/** Helper: builds a reusable festive pine wreath with red velvet bow & golden holly berries. */
function createChristmasWreath(radius = 0.52): THREE.Group {
  const wreath = new THREE.Group();
  const pineMat = getCachedToonMaterial('xmas_wreath_pine', {
    color: '#1e6b4a',
    outline: true,
    outlineThickness: 0.003,
  });
  const redMat = getCachedToonMaterial('xmas_velvet_red', {
    color: '#d92638',
    outline: true,
    outlineThickness: 0.0028,
  });
  const goldMat = getCachedToonMaterial('xmas_gold_accent', {
    color: '#f5b82e',
    emissive: '#d97706',
    emissiveIntensity: 0.25,
    outline: true,
    outlineThickness: 0.0026,
  });

  const ringGeo = getCachedSharedGeometry(`xmas_wreath_ring_${radius.toFixed(2)}`, () =>
    new THREE.TorusGeometry(radius, radius * 0.28, 8, 18)
  );
  const ring = new THREE.Mesh(ringGeo, pineMat);
  wreath.add(ring);

  // Red bow at top of wreath
  const bowLoopGeo = getCachedSharedGeometry('xmas_bow_loop', () => {
    const g = new THREE.SphereGeometry(0.14, 8, 6);
    g.scale(1.35, 0.85, 0.55);
    return g;
  });
  const bowScale = radius / 0.52;
  const bowL = new THREE.Mesh(bowLoopGeo, redMat);
  bowL.position.set(-0.14 * bowScale, radius * 0.96, radius * 0.16);
  bowL.rotation.z = 0.35;
  bowL.scale.setScalar(bowScale);
  const bowR = new THREE.Mesh(bowLoopGeo, redMat);
  bowR.position.set(0.14 * bowScale, radius * 0.96, radius * 0.16);
  bowR.rotation.z = -0.35;
  bowR.scale.setScalar(bowScale);
  const bowKnot = new THREE.Mesh(
    getCachedSharedGeometry('xmas_bow_knot', () => new THREE.SphereGeometry(0.08, 8, 6)),
    goldMat
  );
  bowKnot.position.set(0, radius * 0.94, radius * 0.2);
  bowKnot.scale.setScalar(bowScale);
  wreath.add(bowL, bowR, bowKnot);

  // 6 tiny festive golden & crimson berries around the ring
  const berryGeo = getCachedSharedGeometry('xmas_berry_dot', () => new THREE.SphereGeometry(0.055, 6, 6));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const berry = new THREE.Mesh(berryGeo, i % 2 === 0 ? goldMat : redMat);
    berry.position.set(Math.cos(a) * radius, Math.sin(a) * radius, radius * 0.22);
    berry.scale.setScalar(bowScale);
    wreath.add(berry);
  }
  return wreath;
}

/**
 * Builds the standalone Hero-Scale Giant Sapporo Christmas Tree (~15.2u canonical height)
 * with 6 scalloped snow-dusted pine tiers, InstancedMesh spiraling fairy lights + ornaments + golden tinsel,
 * octagonal festive planter base, wrapped gift boxes, candy canes, and a glowing 3D golden Bethlehem star topper!
 */
export function buildHeroChristmasTree(options?: {
  height?: number;
  sharedRadialGlowTex?: THREE.Texture | null;
}): {
  group: THREE.Group;
  lamps: OtaruLampLightRef[];
  animation: ChristmasMarketAnimationHandle;
  canonicalHeight: number;
  actualHeight: number;
} {
  const CANONICAL_HEIGHT = 15.2;
  const targetHeight = Math.max(5.5, options?.height ?? CANONICAL_HEIGHT);
  const scaleFactor = targetHeight / CANONICAL_HEIGHT;
  const glowTex = options?.sharedRadialGlowTex ?? null;
  const lamps: OtaruLampLightRef[] = [];

  const treeRoot = new THREE.Group();
  treeRoot.name = 'hero_sapporo_christmas_tree';

  // Soft contact shadow directly under planter base
  treeRoot.add(
    createSoftContactShadowMesh(4.9, 4.9, {
      y: CONTACT_SHADOW_DEFAULT_Y / scaleFactor,
      opacity: 0.36,
    })
  );

  // Shared stylized toon materials (Ghibli / Hokkaido Winter palette)
  const woodTex = createPaintedWoodTexture();
  const planterWoodMat = getCachedToonMaterial('xmas_tree_planter_wood', {
    color: woodTex ? '#d89b6e' : '#9c5a32',
    map: woodTex,
    outline: true,
    outlineThickness: 0.0032,
  });
  const planterTrimRedMat = getCachedToonMaterial('xmas_planter_crimson', {
    color: '#c82333',
    outline: true,
    outlineThickness: 0.003,
  });
  const planterGoldMat = getCachedToonMaterial('xmas_planter_gold', {
    color: '#f5b82e',
    emissive: '#d97706',
    emissiveIntensity: 0.24,
    outline: true,
    outlineThickness: 0.0028,
  });
  const trunkMat = getCachedToonMaterial('xmas_tree_trunk', {
    color: '#6b3e26',
    outline: true,
    outlineThickness: 0.0034,
  });
  const spruceDeepMat = getCachedToonMaterial('xmas_spruce_deep', {
    color: '#1c6b4b',
    outline: true,
    outlineThickness: 0.0036,
  });
  const spruceBrightMat = getCachedToonMaterial('xmas_spruce_bright', {
    color: '#2b8661',
    outline: true,
    outlineThickness: 0.0036,
  });
  const snowMantleMat = getCachedToonMaterial('xmas_snow_mantle', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.12,
    outline: true,
    outlineThickness: 0.0028,
  });

  // 1. Octagonal Timber Planter Dais with crimson festive skirt & snow ledge
  const daisBase = new THREE.Mesh(
    getCachedSharedGeometry('xmas_dais_base', () => new THREE.CylinderGeometry(2.25, 2.58, 0.98, 8)),
    planterWoodMat
  );
  daisBase.position.y = 0.49;
  daisBase.castShadow = true;
  daisBase.receiveShadow = true;

  const daisCrimsonBand = new THREE.Mesh(
    getCachedSharedGeometry('xmas_dais_band', () => new THREE.CylinderGeometry(2.38, 2.48, 0.34, 8)),
    planterTrimRedMat
  );
  daisCrimsonBand.position.y = 0.56;

  const daisRim = new THREE.Mesh(
    getCachedSharedGeometry('xmas_dais_rim', () => new THREE.CylinderGeometry(2.48, 2.38, 0.2, 8)),
    planterWoodMat
  );
  daisRim.position.y = 1.04;

  const daisSnowCap = new THREE.Mesh(
    getCachedSharedGeometry('xmas_dais_snow', () => new THREE.CylinderGeometry(2.36, 2.46, 0.14, 8)),
    snowMantleMat
  );
  daisSnowCap.position.y = 1.18;
  daisSnowCap.receiveShadow = true;

  treeRoot.add(daisBase, daisCrimsonBand, daisRim, daisSnowCap);

  // 8 Golden Medallions on the octagonal planter faces
  const medallionGeo = getCachedSharedGeometry('xmas_dais_medallion', () => new THREE.OctahedronGeometry(0.16, 0));
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const med = new THREE.Mesh(medallionGeo, planterGoldMat);
    med.position.set(Math.cos(ang) * 2.3, 0.56, Math.sin(ang) * 2.3);
    treeRoot.add(med);
  }

  // 2. Ring of 12 Wrapped Christmas Gift Boxes & 2 Festive Candy Canes around the base
  const giftPalette: ReadonlyArray<{ box: string; ribbon: string }> = [
    { box: '#dc2626', ribbon: '#fde047' },
    { box: '#15803d', ribbon: '#f8fafc' },
    { box: '#2563eb', ribbon: '#fbbf24' },
    { box: '#f59e0b', ribbon: '#b91c1c' },
    { box: '#9333ea', ribbon: '#fef08a' },
    { box: '#f8fafc', ribbon: '#dc2626' },
  ];
  const giftSpecs: ReadonlyArray<[number, number, number, number, number, number, number]> = [
    // [angleRad, dist, w, h, d, rotY, colorIdx]
    [0.22, 2.55, 0.92, 0.72, 0.85, 0.32, 0],
    [0.68, 2.75, 0.68, 0.52, 0.68, -0.25, 1],
    [1.18, 2.52, 0.88, 0.84, 0.76, 0.54, 2],
    [1.76, 2.68, 0.74, 0.58, 0.74, -0.4, 3],
    [2.32, 2.56, 0.96, 0.68, 0.82, 0.18, 4],
    [2.92, 2.66, 0.72, 0.78, 0.72, -0.55, 5],
    [3.52, 2.58, 0.9, 0.64, 0.84, 0.42, 0],
    [4.12, 2.72, 0.66, 0.56, 0.66, -0.18, 3],
    [4.68, 2.54, 0.86, 0.82, 0.78, 0.28, 1],
    [5.28, 2.68, 0.78, 0.6, 0.72, -0.34, 2],
    [5.78, 2.52, 0.84, 0.68, 0.8, 0.14, 5],
    // Stacked mini gift perched atop gift #0!
    [0.24, 2.52, 0.48, 0.42, 0.48, -0.45, 3],
  ];

  const unitBoxGeo = getCachedSharedGeometry('xmas_unit_box', () => new THREE.BoxGeometry(1, 1, 1));
  const bowTopGeo = getCachedSharedGeometry('xmas_gift_bow_top', () => new THREE.TorusKnotGeometry(0.11, 0.032, 16, 6, 2, 3));

  giftSpecs.forEach(([ang, dist, gw, gh, gd, grot, cIdx], gi) => {
    const pal = giftPalette[cIdx % giftPalette.length];
    const boxMat = getCachedToonMaterial(`xmas_gift_box_${cIdx}`, {
      color: pal.box,
      outline: true,
      outlineThickness: 0.0026,
    });
    const ribMat = getCachedToonMaterial(`xmas_gift_rib_${cIdx}`, {
      color: pal.ribbon,
      outline: false,
    });

    const gGroup = new THREE.Group();
    const boxMesh = new THREE.Mesh(unitBoxGeo, boxMat);
    boxMesh.scale.set(gw, gh, gd);
    boxMesh.castShadow = true;
    boxMesh.receiveShadow = true;

    const ribA = new THREE.Mesh(unitBoxGeo, ribMat);
    ribA.scale.set(gw + 0.03, gh + 0.03, Math.min(0.14, gd * 0.22));
    const ribB = new THREE.Mesh(unitBoxGeo, ribMat);
    ribB.scale.set(Math.min(0.14, gw * 0.22), gh + 0.03, gd + 0.03);
    const topBow = new THREE.Mesh(bowTopGeo, ribMat);
    topBow.position.y = gh * 0.5 + 0.06;
    topBow.rotation.x = Math.PI / 2;

    gGroup.add(boxMesh, ribA, ribB, topBow);
    const yBase = gi === 11 ? 0.72 + gh * 0.5 : gh * 0.5;
    gGroup.position.set(Math.cos(ang) * dist, yBase, Math.sin(ang) * dist);
    gGroup.rotation.y = grot;
    treeRoot.add(gGroup);
  });

  // Two Giant Striped Candy Canes flanking the East (+X) photo front of the tree
  const candyWhiteMat = getCachedToonMaterial('xmas_candy_white', { color: '#ffffff', outline: true, outlineThickness: 0.0026 });
  const candyRedMat = getCachedToonMaterial('xmas_candy_red', { color: '#ef4444', outline: true, outlineThickness: 0.0026 });
  const caneStemGeo = getCachedSharedGeometry('xmas_cane_stem', () => new THREE.CylinderGeometry(0.11, 0.11, 1.55, 8));
  const caneRingGeo = getCachedSharedGeometry('xmas_cane_stripe', () => new THREE.CylinderGeometry(0.118, 0.118, 0.16, 8));
  const caneHookGeo = getCachedSharedGeometry('xmas_cane_hook', () => new THREE.TorusGeometry(0.28, 0.11, 8, 12, Math.PI));

  [-1, 1].forEach((side) => {
    const cane = new THREE.Group();
    const stem = new THREE.Mesh(caneStemGeo, candyWhiteMat);
    stem.position.y = 0.78;
    cane.add(stem);
    for (let s = 0; s < 4; s++) {
      const stripe = new THREE.Mesh(caneRingGeo, candyRedMat);
      stripe.position.y = 0.28 + s * 0.34;
      cane.add(stripe);
    }
    const hook = new THREE.Mesh(caneHookGeo, candyRedMat);
    hook.position.set(0.28, 1.54, 0);
    cane.add(hook);
    cane.position.set(2.42, 0.02, side * 1.52);
    cane.rotation.y = side > 0 ? -0.55 : 0.55;
    cane.rotation.z = -0.08;
    treeRoot.add(cane);
  });

  // 3. Sturdy Tree Trunk
  const trunk = new THREE.Mesh(
    getCachedSharedGeometry('xmas_hero_trunk', () => new THREE.CylinderGeometry(0.42, 0.58, 2.0, 10)),
    trunkMat
  );
  trunk.position.y = 1.95;
  trunk.castShadow = true;
  treeRoot.add(trunk);

  // 4. Tree Crown Group (6 lush scalloped spruce tiers + Instanced ornaments/lights/tinsel + Star Topper)
  const treeCrown = new THREE.Group();
  treeCrown.name = 'hero_christmas_tree_crown';
  treeRoot.add(treeCrown);

  const tierSpecs: ReadonlyArray<{ r: number; h: number; y: number; baubles: number }> = [
    { r: 4.02, h: 2.98, y: 3.34, baubles: 12 },
    { r: 3.42, h: 2.82, y: 5.22, baubles: 10 },
    { r: 2.80, h: 2.60, y: 7.08, baubles: 9 },
    { r: 2.20, h: 2.36, y: 8.84, baubles: 7 },
    { r: 1.60, h: 2.12, y: 10.48, baubles: 6 },
    { r: 1.04, h: 1.96, y: 11.98, baubles: 4 },
  ];

  tierSpecs.forEach((tier, ti) => {
    const phase = ti * 0.58;
    const foliageGeo = getCachedSharedGeometry(`xmas_hero_tier_f_${ti}`, () =>
      buildChristmasBoughConeGeo(tier.r, tier.h, phase, false)
    );
    const snowGeo = getCachedSharedGeometry(`xmas_hero_tier_s_${ti}`, () =>
      buildChristmasBoughConeGeo(tier.r * 0.94, tier.h * 0.52, phase, true)
    );

    const foliage = new THREE.Mesh(foliageGeo, ti % 2 === 0 ? spruceDeepMat : spruceBrightMat);
    foliage.position.y = tier.y;
    foliage.castShadow = true;
    foliage.receiveShadow = true;

    const snowCap = new THREE.Mesh(snowGeo, snowMantleMat);
    snowCap.position.y = tier.y + tier.h * 0.25;
    snowCap.receiveShadow = true;

    treeCrown.add(foliage, snowCap);
  });

  // Soft snow collar right beneath the star finial
  const crownTipSnow = new THREE.Mesh(
    getCachedSharedGeometry('xmas_tip_snow_collar', () => new THREE.SphereGeometry(0.32, 10, 8)),
    snowMantleMat
  );
  crownTipSnow.scale.set(1.1, 0.72, 1.1);
  crownTipSnow.position.y = 12.96;
  treeCrown.add(crownTipSnow);

  // 5. InstancedMesh Spiraling Golden Tinsel Garland (112 beads = 1 draw call!)
  const tinselCount = 112;
  const tinselGeo = getCachedSharedGeometry('xmas_tinsel_bead', () => new THREE.SphereGeometry(0.105, 7, 6));
  const tinselMat = getCachedToonMaterial('xmas_tinsel_gold', {
    color: '#fcd34d',
    emissive: '#f59e0b',
    emissiveIntensity: 0.34,
    outline: false,
  });
  const tinselInst = new THREE.InstancedMesh(tinselGeo, tinselMat, tinselCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < tinselCount; i++) {
    const t = i / (tinselCount - 1);
    const y = 2.0 + t * 10.55;
    const angle = t * Math.PI * 2 * 5.5;
    const baseR = 3.98 * (1 - t * 0.8) + 0.14;
    const wave = 1 + Math.sin(angle * 9) * 0.06;
    const r = baseR * wave;
    dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    const s = 1.05 - t * 0.32;
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    tinselInst.setMatrixAt(i, dummy.matrix);
  }
  tinselInst.instanceMatrix.needsUpdate = true;
  tinselInst.computeBoundingSphere();
  treeCrown.add(tinselInst);

  // 6. InstancedMesh Twinkling Fairy Lights (3 vivid color channels = 90 glowing bulbs in 3 draw calls!)
  // Uses createStylizedToonMaterial so convertGroupToStylizedToon preserves the exact live material references!
  const fairyBulbGeo = getCachedSharedGeometry('xmas_fairy_bulb', () => new THREE.SphereGeometry(0.135, 8, 6));
  const fairyGoldMat = createStylizedToonMaterial({
    color: '#fef08a',
    emissive: '#fbbf24',
    emissiveIntensity: 1.05,
    outline: false,
  });
  const fairyRubyMat = createStylizedToonMaterial({
    color: '#ffb4c2',
    emissive: '#f43f5e',
    emissiveIntensity: 0.95,
    outline: false,
  });
  const fairyIceMat = createStylizedToonMaterial({
    color: '#e0f2fe',
    emissive: '#38bdf8',
    emissiveIntensity: 0.92,
    outline: false,
  });

  const fairyGoldPts: THREE.Vector3[] = [];
  const fairyRubyPts: THREE.Vector3[] = [];
  const fairyIcePts: THREE.Vector3[] = [];

  const totalBulbs = 90;
  for (let i = 0; i < totalBulbs; i++) {
    const t = i / (totalBulbs - 1);
    const y = 2.18 + t * 10.45;
    const angle = t * Math.PI * 2 * 6.2 + 0.55;
    const baseR = 4.08 * (1 - t * 0.8) + 0.16;
    const wave = 1 + Math.sin(angle * 9) * 0.065;
    const r = baseR * wave;
    const pt = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
    const mod = i % 5;
    if (mod === 0 || mod === 2) fairyGoldPts.push(pt);
    else if (mod === 1 || mod === 4) fairyRubyPts.push(pt);
    else fairyIcePts.push(pt);
  }

  const buildBulbInst = (pts: THREE.Vector3[], mat: THREE.MeshToonMaterial) => {
    const inst = new THREE.InstancedMesh(fairyBulbGeo, mat, pts.length);
    for (let i = 0; i < pts.length; i++) {
      dummy.position.copy(pts[i]);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    treeCrown.add(inst);
  };
  buildBulbInst(fairyGoldPts, fairyGoldMat);
  buildBulbInst(fairyRubyPts, fairyRubyMat);
  buildBulbInst(fairyIcePts, fairyIceMat);

  // 7. InstancedMesh Oversized Stylized Bauble Ornaments (4 colors = 48 baubles in 4 draw calls!)
  const baubleGeo = getCachedSharedGeometry('xmas_bauble_sphere', () => new THREE.SphereGeometry(0.24, 10, 8));
  const baubleMaterials = [
    getCachedToonMaterial('xmas_bauble_crimson', { color: '#e11d48', emissive: '#9f1239', emissiveIntensity: 0.22, outline: true, outlineThickness: 0.0024 }),
    getCachedToonMaterial('xmas_bauble_gold', { color: '#fbbf24', emissive: '#d97706', emissiveIntensity: 0.28, outline: true, outlineThickness: 0.0024 }),
    getCachedToonMaterial('xmas_bauble_ice', { color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.22, outline: true, outlineThickness: 0.0024 }),
    getCachedToonMaterial('xmas_bauble_pearl', { color: '#fff7ed', emissive: '#fde68a', emissiveIntensity: 0.18, outline: true, outlineThickness: 0.0024 }),
  ];
  const baubleBuckets: Array<Array<{ pos: THREE.Vector3; scale: number }>> = [[], [], [], []];

  tierSpecs.forEach((tier, ti) => {
    const skirtY = tier.y - tier.h * 0.33;
    const baubleR = tier.r * 0.97;
    const bScale = 1.06 - ti * 0.08;
    for (let b = 0; b < tier.baubles; b++) {
      const ang = (b / tier.baubles) * Math.PI * 2 + ti * 0.48;
      const lobeMod = 1 + Math.sin(ang * 9 + ti * 0.58) * 0.09;
      const x = Math.cos(ang) * baubleR * lobeMod;
      const z = Math.sin(ang) * baubleR * lobeMod;
      const bucket = (b + ti) % 4;
      baubleBuckets[bucket].push({
        pos: new THREE.Vector3(x, skirtY + (b % 2 === 0 ? 0.14 : -0.05), z),
        scale: bScale,
      });
    }
  });

  baubleBuckets.forEach((items, bi) => {
    if (items.length === 0) return;
    const inst = new THREE.InstancedMesh(baubleGeo, baubleMaterials[bi], items.length);
    for (let i = 0; i < items.length; i++) {
      dummy.position.copy(items[i].pos);
      dummy.scale.setScalar(items[i].scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    treeCrown.add(inst);
  });

  // 8 Festive Velvet Ribbon Bows nestled on the middle tiers
  const bowRedMat = getCachedToonMaterial('xmas_velvet_red', {
    color: '#d92638',
    outline: true,
    outlineThickness: 0.0028,
  });
  const bowWingGeo = getCachedSharedGeometry('xmas_tree_bow_wing', () => {
    const g = new THREE.SphereGeometry(0.24, 8, 6);
    g.scale(1.45, 0.85, 0.5);
    return g;
  });
  const bowPlacementTiers = [
    { y: 4.35, r: 3.38, count: 4, phase: 0.3 },
    { y: 7.95, r: 2.28, count: 4, phase: 1.08 },
  ];
  for (const bp of bowPlacementTiers) {
    for (let i = 0; i < bp.count; i++) {
      const ang = (i / bp.count) * Math.PI * 2 + bp.phase;
      const bow = new THREE.Group();
      const l = new THREE.Mesh(bowWingGeo, bowRedMat);
      l.position.set(-0.22, 0, 0);
      l.rotation.z = 0.28;
      const r = new THREE.Mesh(bowWingGeo, bowRedMat);
      r.position.set(0.22, 0, 0);
      r.rotation.z = -0.28;
      const k = new THREE.Mesh(medallionGeo, planterGoldMat);
      k.scale.setScalar(0.85);
      bow.add(l, r, k);
      bow.position.set(Math.cos(ang) * bp.r, bp.y, Math.sin(ang) * bp.r);
      bow.rotation.y = -ang + Math.PI / 2;
      treeCrown.add(bow);
    }
  }

  // 8. Radiant 3D Sculpted Golden Bethlehem Star Topper (Y = 13.05 .. 15.25)
  const starFinial = new THREE.Mesh(
    getCachedSharedGeometry('xmas_star_finial', () => new THREE.CylinderGeometry(0.08, 0.22, 0.65, 8)),
    planterGoldMat
  );
  starFinial.position.y = 13.32;
  treeCrown.add(starFinial);

  const starTopper = new THREE.Group();
  starTopper.name = 'hero_christmas_star_topper';
  starTopper.position.y = 14.32;

  const starCoreMat = createStylizedToonMaterial({
    color: '#fef08a',
    emissive: '#fbbf24',
    emissiveIntensity: 1.25,
    outline: false,
  });

  const starGeo = getCachedSharedGeometry('xmas_bethlehem_star_3d', () =>
    createBethlehemStarGeo(0.95, 0.42, 0.24)
  );
  const starA = new THREE.Mesh(starGeo, starCoreMat);
  const starB = new THREE.Mesh(starGeo, starCoreMat);
  starB.rotation.y = Math.PI / 2;
  starB.scale.set(0.84, 0.94, 0.84);
  starTopper.add(starA, starB);
  treeCrown.add(starTopper);

  // Soft Additive Glow Sprites (Tree Topper Star Beacon + 3 cozy mid-tree warm auras — 0 PointLights!)
  if (glowTex) {
    const starHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xfde047,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    starHalo.position.set(0, 14.32, 0);
    starHalo.scale.set(6.2, 6.2, 1);
    treeCrown.add(starHalo);
    // Pass cached planterGoldMat as bulbMat so IslandLightingController modulates only the halo glow
    // without fighting updateChristmasMarketAnimation's vivid starCoreMat pulsing.
    lamps.push({ glowSprite: starHalo, bulbMat: planterGoldMat });

    const auraHeights: ReadonlyArray<[number, number]> = [
      [4.2, 6.4],
      [7.8, 5.2],
      [11.0, 3.8],
    ];
    for (const [ay, aScale] of auraHeights) {
      const aura = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xfdba74,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      aura.position.set(0, ay, 0);
      aura.scale.set(aScale, aScale, 1);
      treeCrown.add(aura);
      lamps.push({ glowSprite: aura, bulbMat: planterGoldMat, isSnowCandle: true });
    }
  }

  treeRoot.scale.setScalar(scaleFactor);
  treeRoot.userData.ignoreCameraCollision = true;

  return {
    group: treeRoot,
    lamps,
    animation: {
      starTopper,
      starCoreMat,
      treeCrown,
      twinkleGroups: [
        { material: fairyGoldMat, baseIntensity: 1.05, phaseOffset: 0.0, speed: 2.0 },
        { material: fairyRubyMat, baseIntensity: 0.95, phaseOffset: 2.1, speed: 2.35 },
        { material: fairyIceMat, baseIntensity: 0.92, phaseOffset: 4.2, speed: 1.85 },
      ],
    },
    canonicalHeight: CANONICAL_HEIGHT,
    actualHeight: targetHeight,
  };
}

/** Smooth 60 FPS animation tick for the Giant Christmas Tree star & twinkling fairy lights (zero allocations). */
export function updateChristmasMarketAnimation(
  anim: ChristmasMarketAnimationHandle | null | undefined,
  elapsedSec: number,
  isNightMood = false
): void {
  if (!anim) return;
  anim.starTopper.rotation.y = elapsedSec * 0.55;
  const nightBoost = isNightMood ? 1.38 : 1.0;
  anim.starCoreMat.emissiveIntensity = (1.1 + Math.sin(elapsedSec * 2.6) * 0.28) * nightBoost;
  for (let i = 0; i < anim.twinkleGroups.length; i++) {
    const g = anim.twinkleGroups[i];
    const pulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(elapsedSec * g.speed + g.phaseOffset));
    g.material.emissiveIntensity = g.baseIntensity * pulse * nightBoost;
  }
  anim.treeCrown.rotation.z = Math.sin(elapsedSec * 0.95) * 0.008;
  if (anim.firepitFlames) {
    for (let i = 0; i < anim.firepitFlames.length; i++) {
      const f = anim.firepitFlames[i];
      const wave = Math.sin(elapsedSec * (7.5 + i * 1.9) + i * 1.7);
      f.scale.set(0.92 + wave * 0.1, 0.88 + wave * 0.22, 0.92 - wave * 0.1);
      f.rotation.y = elapsedSec * (1.2 + i * 0.5);
    }
  }
}

/**
 * Builds the complete Sapporo × Munich Christmas Market Fusion Plaza on the West Market Deck!
 */
export function buildSapporoChristmasMarketZone(
  opts: SapporoChristmasMarketBuildOptions
): SapporoChristmasMarketBuildResult {
  const { foodCenter, rotY, isRingRoad, isPlazaLayout, trackWidth, sharedRadialGlowTex } = opts;

  const foodZoneGroup = new THREE.Group();
  foodZoneGroup.name = 'sapporo_christmas_market_zone';
  foodZoneGroup.position.set(foodCenter.x, 0, foodCenter.z);
  foodZoneGroup.rotation.y = rotY;

  const obstacles: IslandObstacle[] = [];
  const lamps: OtaruLampLightRef[] = [];
  const steamPuffs: OnsenSteamPuffRef[] = [];

  const woodTex = createPaintedWoodTexture();
  // Grand 29.2 × 27.0 Sapporo Christmas Square (Ring-Road): wide North-South plaza with a completely unobstructed central boulevard!
  const foodDeckW = isRingRoad ? 29.2 : isPlazaLayout ? 13.6 : 14.8;
  const foodDeckD = isRingRoad ? 27.0 : isPlazaLayout ? 8.8 : trackWidth + 11.5;
  const foodDeckCenterX = isRingRoad ? 2.6 : 0;

  // Shared stylized winter palette
  const cedarDarkMat = getCachedToonMaterial('xmas_cedar_dark', {
    color: '#5a321c',
    outline: true,
    outlineThickness: 0.0032,
  });
  const cedarWarmMat = getCachedToonMaterial('xmas_cedar_warm', {
    color: woodTex ? '#d49a6a' : '#8b4e27',
    map: woodTex,
    outline: true,
    outlineThickness: 0.003,
  });
  const creamWallMat = getCachedToonMaterial('xmas_chalet_cream', {
    color: '#fff5e6',
    outline: true,
    outlineThickness: 0.003,
  });
  const festiveRedMat = getCachedToonMaterial('xmas_chalet_red', {
    color: '#c82333',
    outline: true,
    outlineThickness: 0.003,
  });
  const festiveGreenMat = getCachedToonMaterial('xmas_chalet_green', {
    color: '#1e6b4a',
    outline: true,
    outlineThickness: 0.003,
  });
  const goldTrimMat = getCachedToonMaterial('xmas_gold_trim', {
    color: '#f5b82e',
    emissive: '#d97706',
    emissiveIntensity: 0.22,
    outline: true,
    outlineThickness: 0.0026,
  });
  const snowCapMat = getCachedToonMaterial('xmas_roof_snow', {
    color: ROOF_SNOW_WHITE_HEX,
    emissive: '#f4faff',
    emissiveIntensity: 0.12,
    outline: true,
    outlineThickness: 0.0028,
  });
  const icicleMat = getCachedToonMaterial('xmas_frost_icicle', {
    color: '#bae6fd',
    emissive: '#38bdf8',
    emissiveIntensity: 0.18,
    outline: false,
  });
  const warmWindowMat = getCachedToonMaterial('xmas_chalet_window_glow', {
    color: '#ffe599',
    emissive: '#ffaa3b',
    emissiveIntensity: 0.85,
    outline: true,
    outlineThickness: 0.0024,
    warmEmissiveRole: 'window',
  });
  const lanternAmberMat = createStylizedToonMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.85,
    outline: false,
    warmEmissiveRole: 'lantern',
  });
  const chochinRedMat = createStylizedToonMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.72,
    outline: true,
    outlineThickness: 0.0025,
    warmEmissiveRole: 'lantern',
  });

  // Helper to attach a glowing warm hanging lantern
  const addHangingLantern = (
    parent: THREE.Object3D,
    lx: number,
    ly: number,
    lz: number,
    glowScale = 2.1,
    isRedChochin = false
  ) => {
    const bulbMat = isRedChochin ? chochinRedMat : lanternAmberMat;
    const bulb = new THREE.Mesh(
      getCachedSharedGeometry(
        isRedChochin ? 'xmas_chochin_geo' : 'xmas_brass_lantern_geo',
        () => new THREE.SphereGeometry(isRedChochin ? 0.24 : 0.18, 10, 8)
      ),
      bulbMat
    );
    if (isRedChochin) bulb.scale.set(0.88, 1.24, 0.88);
    bulb.position.set(lx, ly, lz);
    parent.add(bulb);

    if (sharedRadialGlowTex) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sharedRadialGlowTex,
          color: isRedChochin ? 0xfb7185 : 0xfdba74,
          transparent: true,
          opacity: 0.26,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sprite.position.set(lx, ly, lz);
      sprite.scale.set(glowScale, glowScale, 1);
      parent.add(sprite);
      lamps.push({ glowSprite: sprite, bulbMat });
    }
  };

  // Helper to attach rising warm culinary/chimney steam puffs
  const addSteamColumn = (lx: number, ly: number, lz: number, count: number, radius: number) => {
    if (!sharedRadialGlowTex) return;
    for (let i = 0; i < count; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sharedRadialGlowTex,
          color: 0xffffff,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      sprite.position.set(lx, ly, lz);
      sprite.scale.set(radius, radius, 1);
      foodZoneGroup.add(sprite);
      steamPuffs.push({
        sprite,
        baseX: lx,
        baseY: ly,
        baseZ: lz,
        phase: (i / count) + Math.abs(lx * 0.17 + lz * 0.23),
        speed: 0.28 + (i % 2) * 0.06,
        radius,
      });
    }
  };

  // =========================================================================
  // 1. Warm Timber Market Deck + Festive Medallion Inlay & Snow Curbs
  // =========================================================================
  const foodDeckMat = isRingRoad
    ? getCachedToonMaterial('food_market_wood_deck', {
        color: woodTex ? '#e8c49a' : '#b97c4c',
        map: woodTex,
        outline: false,
      })
    : cedarWarmMat;

  const foodDeck = new THREE.Mesh(
    createRoundedBoxGeometry(foodDeckW, 0.16, foodDeckD, 2, 0.05),
    foodDeckMat
  );
  foodDeck.position.set(foodDeckCenterX, 0.07, 0);
  foodDeck.receiveShadow = true;
  const deckShadow = createSoftContactShadowMesh(foodDeckW * 0.56, foodDeckD * 0.56, {
    y: CONTACT_SHADOW_DEFAULT_Y,
    opacity: 0.34,
  });
  deckShadow.position.x = foodDeckCenterX;
  foodZoneGroup.add(deckShadow, foodDeck);

  // =========================================================================
  // 2. HERO GIANT SAPPORO CHRISTMAS TREE (~16.0u tall in North-Center Showcase Alcove!)
  //    Leaves the entire 7.6u-wide Central Promenade straight from Entrance Arch to Main Chalet 100% open!
  // =========================================================================
  const heroTreeLocalX = isRingRoad ? 5.2 : 3.1;
  const heroTreeLocalZ = isRingRoad ? -7.6 : 0.6;
  const heroTreeHeight = isRingRoad ? 16.0 : 8.6;

  // Festive crimson-gold circular rug/stone inlay framing the Hero Tree base
  const treeInlayR = isRingRoad ? 3.55 : 2.1;
  const treeInlay = new THREE.Mesh(
    new THREE.CylinderGeometry(treeInlayR, treeInlayR + 0.14, 0.04, 24),
    getCachedToonMaterial('xmas_tree_plaza_ring', {
      color: '#e2e8f0',
      outline: false,
    })
  );
  treeInlay.position.set(heroTreeLocalX, 0.16, heroTreeLocalZ);
  treeInlay.receiveShadow = true;
  foodZoneGroup.add(treeInlay);

  const heroTree = buildHeroChristmasTree({
    height: heroTreeHeight,
    sharedRadialGlowTex,
  });
  heroTree.group.position.set(heroTreeLocalX, 0.16, heroTreeLocalZ);
  foodZoneGroup.add(heroTree.group);
  lamps.push(...heroTree.lamps);

  const heroTreeWorldPos = localToWorldXZ(
    foodCenter.x,
    foodCenter.z,
    rotY,
    heroTreeLocalX,
    heroTreeLocalZ
  );
  obstacles.push({
    id: 'christmas_hero_tree',
    kind: 'circle',
    cx: heroTreeWorldPos.x,
    cz: heroTreeWorldPos.z,
    radius: isRingRoad ? 2.5 : 1.55,
    label: 'ต้นคริสต์มาสยักษ์ซัปโปโร',
  });

  // =========================================================================
  // 3. GRAND MAIN CHALET — SAPPORO × MUNICH FUSION TIMBER HÜTTE (Back-West)
  //    Fits cleanly inside existing `landmark_food_zone` collider (lx: -9.7..-0.7, lz: -8.2..+8.2)
  // =========================================================================
  const mainChalet = new THREE.Group();
  const chaletScaleX = isRingRoad ? 1.52 : 1.0;
  const chaletScaleY = isRingRoad ? 1.56 : 1.0;
  const chaletScaleZ = isRingRoad ? 1.72 : 1.0;

  // Timber back cabin wall + wooden counter base
  const cabinBack = new THREE.Mesh(
    createRoundedBoxGeometry(1.7, 3.25, 6.4, 2, 0.05),
    cedarWarmMat
  );
  cabinBack.position.set(-0.78, 1.62, 0);
  cabinBack.castShadow = true;
  cabinBack.receiveShadow = true;

  // Festive cream half-timbered upper panel & cross-braces on cabin sides
  const sidePanelN = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.35, 0.08), creamWallMat);
  sidePanelN.position.set(-0.78, 2.35, -3.22);
  const sidePanelS = sidePanelN.clone();
  sidePanelS.position.z = 3.22;

  // Cozy glowing chalet side windows (warmEmissiveRole: 'window')
  [-3.26, 3.26].forEach((wz) => {
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.88, 0.08), cedarDarkMat);
    winFrame.position.set(-0.78, 2.25, wz);
    const winPane = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.09), warmWindowMat);
    winPane.position.set(-0.78, 2.25, wz + (wz > 0 ? 0.01 : -0.01));
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.74, 0.11), cedarDarkMat);
    mullionV.position.set(-0.78, 2.25, wz + (wz > 0 ? 0.01 : -0.01));
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.11), cedarDarkMat);
    mullionH.position.set(-0.78, 2.25, wz + (wz > 0 ? 0.01 : -0.01));
    const sillSnow = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.11, 0.22), snowCapMat);
    sillSnow.position.set(-0.78, 1.78, wz + (wz > 0 ? 0.05 : -0.05));
    mainChalet.add(winFrame, winPane, mullionV, mullionH, sillSnow);
  });

  // Service counter base + warm hinoki countertop + festive crimson front bunting
  const counterBase = new THREE.Mesh(
    createRoundedBoxGeometry(1.42, 1.15, 6.45, 2, 0.04),
    cedarDarkMat
  );
  counterBase.position.set(0.42, 0.58, 0);
  counterBase.castShadow = true;

  const counterBunting = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 6.32), festiveRedMat);
  counterBunting.position.set(1.13, 0.86, 0);

  const counterTop = new THREE.Mesh(
    createRoundedBoxGeometry(1.78, 0.15, 6.72, 2, 0.03),
    getCachedToonMaterial('xmas_hinoki_counter', { color: '#e6a15c', outline: true, outlineThickness: 0.0026 })
  );
  counterTop.position.set(0.48, 1.2, 0);

  mainChalet.add(cabinBack, sidePanelN, sidePanelS, counterBase, counterBunting, counterTop);

  // Front Cedar Timber Support Posts
  [-2.95, 0, 2.95].forEach((pz) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.45, 8), cedarDarkMat);
    post.position.set(1.12, 1.72, pz);
    post.castShadow = true;
    mainChalet.add(post);
  });

  // Steep Snow-Blanketed Alpine-Sapporo Gable Roof + Crimson/Cream Festive Scalloped Valance
  const roofSlopeF = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.18, 7.25), cedarDarkMat);
  roofSlopeF.position.set(0.45, 3.48, 0);
  roofSlopeF.rotation.z = -0.4;
  const roofSlopeB = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.18, 7.25), cedarDarkMat);
  roofSlopeB.position.set(-1.35, 3.54, 0);
  roofSlopeB.rotation.z = 0.42;
  const roofSnowF = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.22, 7.36), snowCapMat);
  roofSnowF.position.set(0.49, 3.63, 0);
  roofSnowF.rotation.z = -0.4;
  const roofSnowB = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.22, 7.36), snowCapMat);
  roofSnowB.position.set(-1.39, 3.69, 0);
  roofSnowB.rotation.z = 0.42;
  const roofRidge = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 7.38, 8), snowCapMat);
  roofRidge.rotation.x = Math.PI / 2;
  roofRidge.position.set(-0.46, 4.12, 0);
  mainChalet.add(roofSlopeF, roofSlopeB, roofSnowF, roofSnowB, roofRidge);

  // Brick Chimney on North Roof Slope with Snow Cap
  const brickMat = getCachedToonMaterial('xmas_chimney_brick', {
    color: '#9f3b2e',
    outline: true,
    outlineThickness: 0.0028,
  });
  const chimney = new THREE.Mesh(createRoundedBoxGeometry(0.66, 1.45, 0.66, 2, 0.03), brickMat);
  chimney.position.set(-1.15, 4.28, -2.35);
  const chimneySnow = new THREE.Mesh(createRoundedBoxGeometry(0.76, 0.16, 0.76, 2, 0.04), snowCapMat);
  chimneySnow.position.set(-1.15, 5.04, -2.35);
  mainChalet.add(chimney, chimneySnow);

  // Alternating Red & Cream Christmas Market Awning Valance + Subtle Indigo Sapporo Noren Accent
  const norenIndigoMat = getCachedToonMaterial('xmas_sapporo_noren', {
    color: '#1e3a8a',
    outline: true,
    outlineThickness: 0.0022,
  });
  for (let n = 0; n < 8; n++) {
    const nz = -2.96 + n * 0.845;
    const isRamenSide = n < 3;
    const flapMat =
      isRamenSide && n === 1
        ? norenIndigoMat
        : n % 2 === 0
          ? festiveRedMat
          : creamWallMat;
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.76), flapMat);
    flap.position.set(1.62, 2.74, nz);
    mainChalet.add(flap);
  }

  // Evergreen Pine Garland Swag + Glistening Frost Icicles along the Front Eave
  const garlandCoilGeo = getCachedSharedGeometry('xmas_garland_puff', () => new THREE.SphereGeometry(0.18, 7, 6));
  const icicleGeo = getCachedSharedGeometry('xmas_icicle_cone', () => {
    const g = new THREE.ConeGeometry(0.055, 0.34, 5);
    g.rotateX(Math.PI);
    return g;
  });
  for (let g = 0; g <= 14; g++) {
    const t = g / 14;
    const gz = -3.2 + t * 6.4;
    const swagDip = Math.abs(Math.sin(t * Math.PI * 3)) * 0.16;
    const puff = new THREE.Mesh(garlandCoilGeo, festiveGreenMat);
    puff.position.set(1.68, 2.98 - swagDip, gz);
    puff.scale.set(0.9, 0.85, 1.15);
    mainChalet.add(puff);

    if (g % 2 === 0) {
      const icicle = new THREE.Mesh(icicleGeo, icicleMat);
      icicle.position.set(1.74, 2.82, gz);
      mainChalet.add(icicle);
    }
  }

  // 3 Festive Wreaths mounted along the Front Chalet Fascia
  [-2.2, 0, 2.2].forEach((wz) => {
    const wreath = createChristmasWreath(0.36);
    wreath.position.set(1.74, 3.06, wz);
    wreath.rotation.y = Math.PI / 2;
    mainChalet.add(wreath);
  });

  // Fusion Eave Lighting: 2 Warm Red Japanese Chochin Lanterns (Ramen side) + 2 Warm Brass Christmas Lanterns (Cocoa side)
  addHangingLantern(mainChalet, 1.64, 2.34, -2.55, 2.2, true);
  addHangingLantern(mainChalet, 1.64, 2.34, -0.85, 2.2, true);
  addHangingLantern(mainChalet, 1.64, 2.34, 0.95, 2.3, false);
  addHangingLantern(mainChalet, 1.64, 2.34, 2.65, 2.3, false);

  // --- Sapporo × Christmas Market Fusion Countertop Delicacies ---
  // A) Two Steaming Sapporo Miso Butter Corn Ramen Bowls (North-Left counter)
  const bowlMat = getCachedToonMaterial('xmas_ramen_bowl', { color: '#18181b', outline: true, outlineThickness: 0.0022 });
  const brothMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const butterMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  [-2.45, -1.55].forEach((rz) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.22, 0.24, 12), bowlMat);
    bowl.position.set(0.56, 1.39, rz);
    const broth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 12), brothMat);
    broth.position.set(0.56, 1.5, rz);
    const butter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.14), butterMat);
    butter.position.set(0.58, 1.54, rz);
    mainChalet.add(bowl, broth, butter);
  });

  // B) Giant Red Hokkaido Tarabagani King Crab Platter (Center-North)
  const crabTray = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.5, 0.07, 14),
    snowCapMat
  );
  crabTray.position.set(0.56, 1.31, -0.35);
  const crabMat = getCachedToonMaterial('xmas_king_crab_red', { color: '#dc2626', outline: true, outlineThickness: 0.0022 });
  const crabShell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), crabMat);
  crabShell.scale.set(1.1, 0.55, 1.25);
  crabShell.position.set(0.56, 1.42, -0.35);
  mainChalet.add(crabTray, crabShell);
  [-1, 1].forEach((side) => {
    [-1, 0, 1].forEach((fanIdx) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.36, 6), crabMat);
      leg.rotation.z = Math.PI / 2 - side * 0.12;
      leg.rotation.y = side * fanIdx * 0.36;
      leg.position.set(0.56 + side * 0.26, 1.38, -0.35 + fanIdx * 0.13);
      mainChalet.add(leg);
    });
  });

  // C) Steaming Hot Cocoa / Glühwein Ceramic Mugs with Whipped Cream (Center-South)
  const mugMat = festiveRedMat;
  const cocoaMat = getCachedToonMaterial('xmas_hot_cocoa', { color: '#5c2d16', outline: false });
  [0.72, 1.22, 1.72].forEach((mz, mi) => {
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.13, 0.28, 10),
      mi === 1 ? festiveGreenMat : mugMat
    );
    mug.position.set(0.58, 1.42, mz);
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 10), cocoaMat);
    liquid.position.set(0.58, 1.55, mz);
    const whip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.16, 8), snowCapMat);
    whip.position.set(0.58, 1.64, mz);
    mainChalet.add(mug, liquid, whip);
  });

  // D) Christmas Stollen & Gingerbread Cookie Platter + Hokkaido / Matcha-Tree Soft-Serve Cones (South end)
  const pastryBoard = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.06, 0.85), cedarWarmMat);
  pastryBoard.position.set(0.54, 1.31, 2.38);
  const stollen = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.34, 6, 8), snowCapMat);
  stollen.rotation.x = Math.PI / 2;
  stollen.position.set(0.54, 1.43, 2.38);
  mainChalet.add(pastryBoard, stollen);

  const coneMat = getCachedToonMaterial('xmas_waffle_cone', { color: '#d97706', outline: true, outlineThickness: 0.002 });
  [2.95].forEach((cz) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.32, 8), coneMat);
    cone.rotation.x = Math.PI;
    cone.position.set(0.62, 1.44, cz);
    const matchaSwirl = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.34, 8), festiveGreenMat);
    matchaSwirl.position.set(0.62, 1.72, cz);
    const tinyStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), goldTrimMat);
    tinyStar.position.set(0.62, 1.92, cz);
    mainChalet.add(cone, matchaSwirl, tinyStar);
  });

  // Grand Festive Roof Signboard
  const mainSignTex = createChristmasSignTexture(
    '🎄 ตลาดคริสต์มาสซัปโปโร',
    'Sapporo Christmas Market • ราเม็ง & โกโก้อุ่น',
    '#991b1b',
    '#6b1111',
    '#fbbf24',
    '#fffbeb'
  );
  const mainSignBoard = new THREE.Mesh(
    createRoundedBoxGeometry(0.24, 1.24, 5.25, 2, 0.03),
    mainSignTex
      ? createStylizedToonMaterial({ color: '#ffffff', map: mainSignTex, outline: false })
      : festiveRedMat
  );
  mainSignBoard.position.set(0.45, 4.68, 0);
  mainSignBoard.rotation.y = -0.18;
  const signSnowCap = new THREE.Mesh(createRoundedBoxGeometry(0.32, 0.14, 5.34, 2, 0.04), snowCapMat);
  signSnowCap.position.set(0.45, 5.34, 0);
  signSnowCap.rotation.y = -0.18;
  mainChalet.add(mainSignBoard, signSnowCap);

  const mainChaletX = isRingRoad ? -6.65 : -4.8;
  mainChalet.position.set(mainChaletX, 0.08, 0);
  mainChalet.scale.set(chaletScaleX, chaletScaleY, chaletScaleZ);
  foodZoneGroup.add(mainChalet);

  // Cozy chimney smoke & steaming ramen/cocoa puffs
  addSteamColumn(
    mainChaletX - 1.15 * chaletScaleX,
    5.25 * chaletScaleY,
    -2.35 * chaletScaleZ,
    3,
    isRingRoad ? 1.55 : 1.0
  );
  addSteamColumn(
    mainChaletX + 0.58 * chaletScaleX,
    1.75 * chaletScaleY,
    -2.0 * chaletScaleZ,
    2,
    0.72
  );
  addSteamColumn(
    mainChaletX + 0.58 * chaletScaleX,
    1.75 * chaletScaleY,
    1.22 * chaletScaleZ,
    2,
    0.66
  );

  // =========================================================================
  // 4. NORTH FUSION HUT — GLÜHWEIN, WAFFLES & JINGISUKAN GRILL HÜTTE (Ring-Road)
  // =========================================================================
  if (isRingRoad) {
    const northHut = new THREE.Group();
    const northHutX = 12.2;
    const northHutZ = -11.0;

    // Back & side timber walls + counter facing South (+Z) toward the courtyard
    const nhBack = new THREE.Mesh(createRoundedBoxGeometry(4.8, 3.05, 1.35, 2, 0.04), cedarWarmMat);
    nhBack.position.set(0, 1.52, -0.58);
    nhBack.castShadow = true;
    nhBack.receiveShadow = true;

    const nhCounter = new THREE.Mesh(createRoundedBoxGeometry(4.7, 1.18, 1.15, 2, 0.04), cedarDarkMat);
    nhCounter.position.set(0, 0.59, 0.42);
    nhCounter.castShadow = true;

    const nhTrim = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.36, 0.08), festiveGreenMat);
    nhTrim.position.set(0, 0.85, 1.01);

    const nhCounterTop = new THREE.Mesh(
      createRoundedBoxGeometry(4.95, 0.14, 1.32, 2, 0.03),
      getCachedToonMaterial('xmas_hinoki_counter', { color: '#e6a15c', outline: true, outlineThickness: 0.0026 })
    );
    nhCounterTop.position.set(0, 1.22, 0.46);

    [-2.18, 2.18].forEach((px) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.25, 8), cedarDarkMat);
      p.position.set(px, 1.62, 0.92);
      p.castShadow = true;
      northHut.add(p);
    });

    // Snow-blanketed Alpine Gable Roof
    const nhRoofF = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.18, 2.2), cedarDarkMat);
    nhRoofF.position.set(0, 3.42, 0.62);
    nhRoofF.rotation.x = 0.44;
    const nhRoofB = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.18, 2.1), cedarDarkMat);
    nhRoofB.position.set(0, 3.45, -0.82);
    nhRoofB.rotation.x = -0.44;
    const nhSnowF = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.22, 2.24), snowCapMat);
    nhSnowF.position.set(0, 3.56, 0.65);
    nhSnowF.rotation.x = 0.44;
    const nhSnowB = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.22, 2.14), snowCapMat);
    nhSnowB.position.set(0, 3.59, -0.85);
    nhSnowB.rotation.x = -0.44;
    const nhRidge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5.66, 8), snowCapMat);
    nhRidge.rotation.z = Math.PI / 2;
    nhRidge.position.set(0, 4.02, -0.1);

    // Festive red-cream awning flaps on North Hut
    for (let i = 0; i < 6; i++) {
      const fx = -1.92 + i * 0.77;
      const flap = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.42, 0.08),
        i % 2 === 0 ? festiveRedMat : creamWallMat
      );
      flap.position.set(fx, 2.74, 1.38);
      northHut.add(flap);
    }

    // Center Wreath + Hanging Brass Lanterns
    const nhWreath = createChristmasWreath(0.42);
    nhWreath.position.set(0, 3.22, 1.48);
    northHut.add(nhWreath);
    addHangingLantern(northHut, -1.65, 2.42, 1.24, 2.2, false);
    addHangingLantern(northHut, 1.65, 2.42, 1.24, 2.2, false);

    // Left Counter: Sizzling Hokkaido Jingisukan Cast-Iron Dome Grill & Yaki-imo
    const coalsMat = createStylizedToonMaterial({
      color: '#ef4444',
      emissive: '#f97316',
      emissiveIntensity: 0.85,
      outline: false,
    });
    const grillPan = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.92), getCachedToonMaterial('xmas_grill_iron', { color: '#1e293b', outline: true, outlineThickness: 0.0022 }));
    grillPan.position.set(-1.15, 1.38, 0.45);
    const coals = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.76), coalsMat);
    coals.position.set(-1.15, 1.5, 0.45);
    const jingisukanDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      getCachedToonMaterial('xmas_dome_iron', { color: '#27272a', outline: true, outlineThickness: 0.0022 })
    );
    jingisukanDome.scale.set(1.15, 0.55, 0.95);
    jingisukanDome.position.set(-1.42, 1.53, 0.45);
    [-0.78, -0.52].forEach((sx) => {
      const yakiImo = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.09, 0.24, 5, 8),
        getCachedToonMaterial('xmas_yakiimo', { color: '#881337', outline: false })
      );
      yakiImo.rotation.x = Math.PI / 2;
      yakiImo.position.set(sx, 1.58, 0.45);
      northHut.add(yakiImo);
    });

    // Right Counter: Gleaming Brass Glühwein / Hot Cocoa Kettle + Festive Waffles
    const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.68, 12), goldTrimMat);
    kettle.position.set(0.85, 1.62, 0.42);
    const kettleLid = new THREE.Mesh(new THREE.SphereGeometry(0.31, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), goldTrimMat);
    kettleLid.position.set(0.85, 1.96, 0.42);
    const waffleTray = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.06, 0.58), snowCapMat);
    waffleTray.position.set(1.68, 1.32, 0.48);
    [-0.18, 0.18].forEach((wx) => {
      const waffle = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.08, 0.32),
        getCachedToonMaterial('xmas_waffle_gold', { color: '#eab308', outline: true, outlineThickness: 0.002 })
      );
      waffle.position.set(1.68 + wx, 1.39, 0.48);
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), festiveRedMat);
      berry.position.set(1.68 + wx, 1.46, 0.48);
      northHut.add(waffle, berry);
    });

    // Mini Roof Signboard
    const hutSignTex = createChristmasSignTexture(
      '☕ โกโก้อุ่น & ย่างซัปโปโร',
      'Glühwein • Waffles & Jingisukan',
      '#14532d',
      '#052e16',
      '#fbbf24',
      '#fffbeb'
    );
    const hutSign = new THREE.Mesh(
      createRoundedBoxGeometry(3.8, 0.92, 0.18, 2, 0.03),
      hutSignTex
        ? createStylizedToonMaterial({ color: '#ffffff', map: hutSignTex, outline: false })
        : festiveGreenMat
    );
    hutSign.position.set(0, 4.52, 0.25);

    northHut.add(
      nhBack,
      nhCounter,
      nhTrim,
      nhCounterTop,
      nhRoofF,
      nhRoofB,
      nhSnowF,
      nhSnowB,
      nhRidge,
      grillPan,
      coals,
      jingisukanDome,
      kettle,
      kettleLid,
      waffleTray,
      hutSign
    );
    northHut.position.set(northHutX, 0.12, northHutZ);
    foodZoneGroup.add(northHut);

    // Rising cozy steam from both the Jingisukan grill & the Brass Glühwein kettle
    addSteamColumn(northHutX - 1.15, 1.95, northHutZ + 0.45, 2, 0.72);
    addSteamColumn(northHutX + 0.85, 2.25, northHutZ + 0.42, 2, 0.62);

    const northHutWorld = localToWorldXZ(foodCenter.x, foodCenter.z, rotY, northHutX, northHutZ);
    obstacles.push({
      id: 'christmas_north_hut',
      kind: 'box',
      cx: northHutWorld.x,
      cz: northHutWorld.z,
      halfW: 2.65,
      halfD: 1.4,
      rotY,
      label: 'ซุ้มโกโก้และย่างซัปโปโร',
    });

    // =========================================================================
    // 4B. SOUTH FESTIVE CHALET — GINGERBREAD, SNOW GLOBES & HOKKAIDO CRAFTS HÜTTE
    //     Mirrored symmetrically across the Giant Tree to form a cozy U-shaped Christmas Plaza!
    // =========================================================================
    const southHut = new THREE.Group();
    const southHutX = 4.2;
    const southHutZ = 11.0;

    const shBack = new THREE.Mesh(createRoundedBoxGeometry(4.8, 3.05, 1.35, 2, 0.04), cedarWarmMat);
    shBack.position.set(0, 1.52, -0.58);
    shBack.castShadow = true;
    shBack.receiveShadow = true;

    const shCounter = new THREE.Mesh(createRoundedBoxGeometry(4.7, 1.18, 1.15, 2, 0.04), cedarDarkMat);
    shCounter.position.set(0, 0.59, 0.42);
    shCounter.castShadow = true;

    const shTrim = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.36, 0.08), festiveRedMat);
    shTrim.position.set(0, 0.85, 1.01);

    const shCounterTop = new THREE.Mesh(
      createRoundedBoxGeometry(4.95, 0.14, 1.32, 2, 0.03),
      getCachedToonMaterial('xmas_hinoki_counter', { color: '#e6a15c', outline: true, outlineThickness: 0.0026 })
    );
    shCounterTop.position.set(0, 1.22, 0.46);

    [-2.18, 2.18].forEach((px) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.25, 8), cedarDarkMat);
      p.position.set(px, 1.62, 0.92);
      p.castShadow = true;
      southHut.add(p);
    });

    const shRoofF = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.18, 2.2), cedarDarkMat);
    shRoofF.position.set(0, 3.42, 0.62);
    shRoofF.rotation.x = 0.44;
    const shRoofB = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.18, 2.1), cedarDarkMat);
    shRoofB.position.set(0, 3.45, -0.82);
    shRoofB.rotation.x = -0.44;
    const shSnowF = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.22, 2.24), snowCapMat);
    shSnowF.position.set(0, 3.56, 0.65);
    shSnowF.rotation.x = 0.44;
    const shSnowB = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.22, 2.14), snowCapMat);
    shSnowB.position.set(0, 3.59, -0.85);
    shSnowB.rotation.x = -0.44;
    const shRidge = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5.66, 8), snowCapMat);
    shRidge.rotation.z = Math.PI / 2;
    shRidge.position.set(0, 4.02, -0.1);

    // Alternating Green & Cream awning flaps on South Gifts Chalet
    for (let i = 0; i < 6; i++) {
      const fx = -1.92 + i * 0.77;
      const flap = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.42, 0.08),
        i % 2 === 0 ? festiveGreenMat : creamWallMat
      );
      flap.position.set(fx, 2.74, 1.38);
      southHut.add(flap);
    }

    const shWreath = createChristmasWreath(0.42);
    shWreath.position.set(0, 3.22, 1.48);
    southHut.add(shWreath);
    addHangingLantern(southHut, -1.65, 2.42, 1.24, 2.2, false);
    addHangingLantern(southHut, 1.65, 2.42, 1.24, 2.2, false);

    // Left Counter: Cute 3D Frosted Gingerbread House with icing snow roof!
    const gingerMat = getCachedToonMaterial('xmas_gingerbread', { color: '#b45309', outline: true, outlineThickness: 0.002 });
    const gbBase = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.46, 0.56), gingerMat);
    gbBase.position.set(-1.35, 1.52, 0.46);
    const gbRoofL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.64), snowCapMat);
    gbRoofL.position.set(-1.52, 1.84, 0.46);
    gbRoofL.rotation.z = 0.56;
    const gbRoofR = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.64), snowCapMat);
    gbRoofR.position.set(-1.18, 1.84, 0.46);
    gbRoofR.rotation.z = -0.56;
    const gbDoor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.04), festiveRedMat);
    gbDoor.position.set(-1.35, 1.42, 0.75);
    southHut.add(gbBase, gbRoofL, gbRoofR, gbDoor);

    // Center Counter: Two Glowing Hokkaido Crystal Snow Globes (mini pine inside glass orb!)
    const glassOrbMat = createStylizedToonMaterial({
      color: '#e0f2fe',
      emissive: '#7dd3fc',
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.58,
      outline: false,
    });
    [-0.18, 0.42].forEach((gx) => {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.14, 10), cedarDarkMat);
      ped.position.set(gx, 1.36, 0.46);
      const miniTree = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 7), festiveGreenMat);
      miniTree.position.set(gx, 1.54, 0.46);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), glassOrbMat);
      orb.position.set(gx, 1.58, 0.46);
      southHut.add(ped, miniTree, orb);
    });

    // Right Counter: Festive Wrapped Christmas Gifts & Golden Bell Souvenir
    const miniGiftA = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.42), festiveRedMat);
    miniGiftA.position.set(1.26, 1.47, 0.44);
    const miniGiftARib = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.1), goldTrimMat);
    miniGiftARib.position.set(1.26, 1.47, 0.44);
    const miniGiftB = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), festiveGreenMat);
    miniGiftB.position.set(1.68, 1.43, 0.48);
    miniGiftB.rotation.y = 0.35;
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 10), goldTrimMat);
    bell.position.set(1.26, 1.76, 0.44);
    southHut.add(miniGiftA, miniGiftARib, miniGiftB, bell);

    const southSignTex = createChristmasSignTexture(
      '🎁 ของขวัญ & ขนมปังขิง',
      'Gingerbread • Snow Globes & Gifts',
      '#7f1d1d',
      '#450a0a',
      '#fbbf24',
      '#fffbeb'
    );
    const southSign = new THREE.Mesh(
      createRoundedBoxGeometry(3.8, 0.92, 0.18, 2, 0.03),
      southSignTex
        ? createStylizedToonMaterial({ color: '#ffffff', map: southSignTex, outline: false })
        : festiveRedMat
    );
    southSign.position.set(0, 4.52, 0.25);

    southHut.add(
      shBack,
      shCounter,
      shTrim,
      shCounterTop,
      shRoofF,
      shRoofB,
      shSnowF,
      shSnowB,
      shRidge,
      southSign
    );
    southHut.position.set(southHutX, 0.12, southHutZ);
    // Rotate PI so the South Chalet faces North (-Z) directly toward the Giant Tree & courtyard!
    southHut.rotation.y = Math.PI;
    foodZoneGroup.add(southHut);

    const southHutWorld = localToWorldXZ(foodCenter.x, foodCenter.z, rotY, southHutX, southHutZ);
    obstacles.push({
      id: 'christmas_south_hut',
      kind: 'box',
      cx: southHutWorld.x,
      cz: southHutWorld.z,
      halfW: 2.65,
      halfD: 1.4,
      rotY,
      label: 'ซุ้มของขวัญและขนมปังขิง',
    });
  }

  // =========================================================================
  // 5. GRAND WALK-THROUGH CHRISTMAS MARKET ENTRANCE ARCH (8.2u wide straight onto Central Promenade!)
  // =========================================================================
  if (isRingRoad) {
    const archGroup = new THREE.Group();
    const archX = 16.0;
    const archZCenter = 0.0;
    const pillarZOffset = 4.1; // 8.2u wide grand welcoming archway right beside the West Ring Road!

    [-pillarZOffset, pillarZOffset].forEach((pz, pIdx) => {
      const pillar = new THREE.Mesh(
        createRoundedBoxGeometry(0.56, 5.1, 0.56, 2, 0.04),
        cedarDarkMat
      );
      pillar.position.set(0, 2.55, pz);
      pillar.castShadow = true;

      const cap = new THREE.Mesh(createRoundedBoxGeometry(0.76, 0.22, 0.76, 2, 0.04), cedarWarmMat);
      cap.position.set(0, 5.16, pz);
      const capSnow = new THREE.Mesh(createRoundedBoxGeometry(0.78, 0.16, 0.78, 2, 0.04), snowCapMat);
      capSnow.position.set(0, 5.34, pz);

      // Spiraling pine garland & crimson ribbon collar around each arch pillar
      for (let r = 0; r < 6; r++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.35, 0.09, 6, 12),
          r % 2 === 0 ? festiveGreenMat : festiveRedMat
        );
        ring.rotation.x = Math.PI / 2;
        ring.rotation.y = 0.25;
        ring.position.set(0, 1.05 + r * 0.65, pz);
        archGroup.add(ring);
      }

      // Warm glowing arch pillar lantern facing the approaching Boulevard
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.08), cedarDarkMat);
      bracket.position.set(0.42, 4.15, pz);
      archGroup.add(pillar, cap, capSnow, bracket);
      addHangingLantern(archGroup, 0.58, 3.85, pz, 2.6, false);

      const pWorld = localToWorldXZ(
        foodCenter.x,
        foodCenter.z,
        rotY,
        archX,
        archZCenter + pz
      );
      obstacles.push({
        id: pIdx === 0 ? 'christmas_arch_pillar_n' : 'christmas_arch_pillar_s',
        kind: 'circle',
        cx: pWorld.x,
        cz: pWorld.z,
        radius: 0.42,
        label: 'เสาซุ้มทางเข้าตลาดคริสต์มาส',
      });
    });

    // Timber Overhead Arch Beam + Snow Blanket + Center Welcome Sign & Grand Wreath
    const lintelBeam = new THREE.Mesh(
      createRoundedBoxGeometry(0.48, 0.52, pillarZOffset * 2 + 0.8, 2, 0.04),
      cedarDarkMat
    );
    lintelBeam.position.set(0, 4.88, 0);
    const lintelSnow = new THREE.Mesh(
      createRoundedBoxGeometry(0.56, 0.16, pillarZOffset * 2 + 0.88, 2, 0.04),
      snowCapMat
    );
    lintelSnow.position.set(0, 5.2, 0);

    const archSignTex = createChristmasSignTexture(
      '✨ SAPPORO CHRISTMAS ✨',
      'ตลาดคริสต์มาสซัปโปโร',
      '#7f1d1d',
      '#450a0a',
      '#fde047',
      '#fffbeb'
    );
    const archBanner = new THREE.Mesh(
      createRoundedBoxGeometry(0.18, 1.08, 5.1, 2, 0.03),
      archSignTex
        ? createStylizedToonMaterial({ color: '#ffffff', map: archSignTex, outline: false })
        : festiveRedMat
    );
    archBanner.position.set(0.16, 5.88, 0);

    const archBannerSnow = new THREE.Mesh(
      createRoundedBoxGeometry(0.24, 0.12, 5.18, 2, 0.03),
      snowCapMat
    );
    archBannerSnow.position.set(0.16, 6.48, 0);

    const archWreathE = createChristmasWreath(0.46);
    archWreathE.position.set(0.32, 4.84, 0);
    archWreathE.rotation.y = Math.PI / 2;

    archGroup.add(lintelBeam, lintelSnow, archBanner, archBannerSnow, archWreathE);
    archGroup.position.set(archX, 0.1, archZCenter);
    archGroup.userData.ignoreCameraCollision = true;
    foodZoneGroup.add(archGroup);
  }

  // =========================================================================
  // 6. OVERHEAD STARLIGHT PAVILION FAIRY-LIGHT CANOPY (1 InstancedMesh Draw Call!)
  // =========================================================================
  const poleXFront = isRingRoad ? 16.0 : 5.6;
  const poleXBack = isRingRoad ? -4.2 : -4.8;
  const poleZSpan = isRingRoad ? 12.2 : 4.2;
  const poleH = isRingRoad ? 5.5 : 3.6;

  const poleCorners: ReadonlyArray<[number, number]> = [
    [poleXFront, -poleZSpan],
    [poleXFront, poleZSpan],
    [poleXBack, -poleZSpan],
    [poleXBack, poleZSpan],
  ];
  const cornerPoleGeo = getCachedSharedGeometry(`xmas_canopy_pole_${poleH}`, () =>
    new THREE.CylinderGeometry(0.09, 0.12, poleH, 8)
  );
  poleCorners.forEach(([px, pz]) => {
    const pole = new THREE.Mesh(cornerPoleGeo, cedarDarkMat);
    pole.position.set(px, poleH * 0.5, pz);
    foodZoneGroup.add(pole);
    addHangingLantern(foodZoneGroup, px, poleH + 0.08, pz, 2.4, false);
  });

  // Perimeter strings + 4 sweeping starburst canopy ribbons radiating from the Giant Tree upper crown to all 4 corner poles!
  const treeCanopyHub = new THREE.Vector3(
    heroTreeLocalX,
    0.16 + heroTreeHeight * 0.72,
    heroTreeLocalZ
  );
  const canopySegments: ReadonlyArray<[THREE.Vector3, THREE.Vector3, number, number]> = [
    // [start, end, steps, startIdx (to stay clear of tree crown)]
    [new THREE.Vector3(poleXFront, poleH - 0.1, -poleZSpan), new THREE.Vector3(poleXBack, poleH - 0.1, -poleZSpan), 14, 1],
    [new THREE.Vector3(poleXFront, poleH - 0.1, poleZSpan), new THREE.Vector3(poleXBack, poleH - 0.1, poleZSpan), 14, 1],
    [new THREE.Vector3(poleXFront, poleH - 0.1, -poleZSpan), new THREE.Vector3(poleXFront, poleH - 0.1, poleZSpan), 12, 1],
    [treeCanopyHub, new THREE.Vector3(poleXFront, poleH - 0.05, -poleZSpan), 12, 2],
    [treeCanopyHub, new THREE.Vector3(poleXFront, poleH - 0.05, poleZSpan), 12, 2],
    [treeCanopyHub, new THREE.Vector3(poleXBack, poleH - 0.05, -poleZSpan), 12, 2],
    [treeCanopyHub, new THREE.Vector3(poleXBack, poleH - 0.05, poleZSpan), 12, 2],
  ];

  const canopyBulbPositions: THREE.Vector3[] = [];
  for (const [pA, pB, steps, startIdx] of canopySegments) {
    for (let i = startIdx; i < steps; i++) {
      const t = i / steps;
      const pt = new THREE.Vector3().lerpVectors(pA, pB, t);
      pt.y -= Math.sin(t * Math.PI) * (isRingRoad ? 0.55 : 0.35);
      canopyBulbPositions.push(pt);
    }
  }
  const canopyBulbInst = new THREE.InstancedMesh(
    getCachedSharedGeometry('xmas_canopy_bulb', () => new THREE.SphereGeometry(0.125, 8, 6)),
    lanternAmberMat,
    canopyBulbPositions.length
  );
  const cDummy = new THREE.Object3D();
  for (let i = 0; i < canopyBulbPositions.length; i++) {
    cDummy.position.copy(canopyBulbPositions[i]);
    cDummy.scale.setScalar(1);
    cDummy.updateMatrix();
    canopyBulbInst.setMatrixAt(i, cDummy.matrix);
  }
  canopyBulbInst.instanceMatrix.needsUpdate = true;
  canopyBulbInst.computeBoundingSphere();
  foodZoneGroup.add(canopyBulbInst);

  // =========================================================================
  // 7. COZY WINTER STONE FIREPIT LOUNGE, BISTRO BARREL TABLES & SANTA-HAT SNOWMAN
  // =========================================================================
  const firepitFlames: THREE.Object3D[] = [];
  if (isRingRoad) {
    // A) Cozy Stone Winter Firepit / Brazier in the South-Center Plaza (local +5.2, +5.6 — across the open promenade from the Giant Tree!)
    const firepitX = 5.2;
    const firepitZ = 5.6;
    const firepit = new THREE.Group();
    const stoneRingMat = getCachedToonMaterial('xmas_firepit_stone', {
      color: '#64748b',
      outline: true,
      outlineThickness: 0.0028,
    });
    const emberMat = createStylizedToonMaterial({
      color: '#f97316',
      emissive: '#ea580c',
      emissiveIntensity: 1.05,
      outline: false,
    });
    const flameOuterMat = createStylizedToonMaterial({
      color: '#fb923c',
      emissive: '#f97316',
      emissiveIntensity: 1.25,
      outline: false,
    });
    const flameInnerMat = createStylizedToonMaterial({
      color: '#fef08a',
      emissive: '#facc15',
      emissiveIntensity: 1.35,
      outline: false,
    });

    const hearthBase = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.08, 0.42, 10), stoneRingMat);
    hearthBase.position.y = 0.21;
    hearthBase.castShadow = true;
    hearthBase.receiveShadow = true;
    const hearthRim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.16, 7, 12), stoneRingMat);
    hearthRim.rotation.x = Math.PI / 2;
    hearthRim.position.y = 0.44;
    const emberBed = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.7, 0.14, 10), emberMat);
    emberBed.position.y = 0.36;

    // Crossed firewood logs
    [-0.5, 0.5, 1.4].forEach((ang) => {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.92, 7), cedarDarkMat);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = ang;
      log.position.y = 0.48;
      firepit.add(log);
    });

    // Animated dancing stylized flames!
    const flameMain = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.96, 7), flameOuterMat);
    flameMain.position.set(0, 0.88, 0);
    const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.68, 6), flameInnerMat);
    flameCore.position.set(0.06, 0.78, -0.05);
    const flameSide = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.56, 6), flameOuterMat);
    flameSide.position.set(-0.18, 0.72, 0.12);
    firepitFlames.push(flameMain, flameCore, flameSide);

    firepit.add(
      createSoftContactShadowMesh(1.45, 1.45, { y: CONTACT_SHADOW_DEFAULT_Y, opacity: 0.32 }),
      hearthBase,
      hearthRim,
      emberBed,
      flameMain,
      flameCore,
      flameSide
    );
    if (sharedRadialGlowTex) {
      const fireHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sharedRadialGlowTex,
          color: 0xfb923c,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      fireHalo.position.set(0, 0.92, 0);
      fireHalo.scale.set(4.6, 4.6, 1);
      firepit.add(fireHalo);
      lamps.push({ glowSprite: fireHalo, bulbMat: goldTrimMat, isSnowCandle: true });
    }
    firepit.position.set(firepitX, 0.14, firepitZ);
    foodZoneGroup.add(firepit);
    addSteamColumn(firepitX, 1.35, firepitZ, 2, 0.95);

    const firepitWorld = localToWorldXZ(foodCenter.x, foodCenter.z, rotY, firepitX, firepitZ);
    obstacles.push({
      id: 'christmas_firepit',
      kind: 'circle',
      cx: firepitWorld.x,
      cz: firepitWorld.z,
      radius: 1.08,
      label: 'เตาผิงไฟอุ่นกลางลานคริสต์มาส',
    });

    // Two cozy snow-trimmed timber benches flanking East & West of the Stone Firepit (leaving both central promenade & South Chalet aisle wide open!)
    const benchSpecs: ReadonlyArray<[number, number, number]> = [
      [firepitX - 2.0, firepitZ, Math.PI / 2],
      [firepitX + 2.0, firepitZ, -Math.PI / 2],
    ];
    benchSpecs.forEach(([bx, bz, brot]) => {
      const bench = new THREE.Group();
      const seat = new THREE.Mesh(createRoundedBoxGeometry(1.85, 0.12, 0.56, 2, 0.03), cedarWarmMat);
      seat.position.y = 0.54;
      seat.castShadow = true;
      const cushion = new THREE.Mesh(createRoundedBoxGeometry(1.62, 0.07, 0.44, 2, 0.02), festiveRedMat);
      cushion.position.y = 0.62;
      [-0.7, 0.7].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.46), cedarDarkMat);
        leg.position.set(lx, 0.26, 0);
        bench.add(leg);
      });
      bench.add(seat, cushion);
      bench.position.set(bx, 0.14, bz);
      bench.rotation.y = brot;
      foodZoneGroup.add(bench);
    });

    // B) 3 Festive Timber Bistro Barrel Tables along the South-East & North-West Rims (completely clear of walkways & spots)
    const barrelPositions: ReadonlyArray<[number, number]> = [
      [10.5, 11.2],
      [13.5, 11.2],
      [-1.2, -10.8],
    ];
    const barrelBodyGeo = getCachedSharedGeometry('xmas_bistro_barrel', () => new THREE.CylinderGeometry(0.46, 0.42, 1.02, 10));
    const barrelTopGeo = getCachedSharedGeometry('xmas_bistro_top', () => new THREE.CylinderGeometry(0.68, 0.66, 0.1, 12));
    const barrelBandGeo = getCachedSharedGeometry('xmas_bistro_band', () => new THREE.CylinderGeometry(0.48, 0.48, 0.08, 10));

    barrelPositions.forEach(([bx, bz]) => {
      const bistro = new THREE.Group();
      const body = new THREE.Mesh(barrelBodyGeo, cedarWarmMat);
      body.position.y = 0.52;
      body.castShadow = true;
      const bandA = new THREE.Mesh(barrelBandGeo, cedarDarkMat);
      bandA.position.y = 0.28;
      const bandB = new THREE.Mesh(barrelBandGeo, cedarDarkMat);
      bandB.position.y = 0.78;
      const top = new THREE.Mesh(barrelTopGeo, cedarDarkMat);
      top.position.y = 1.06;
      const runner = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 1.22), festiveRedMat);
      runner.position.y = 1.12;
      const candle = new THREE.Mesh(
        getCachedSharedGeometry('xmas_table_candle', () => new THREE.CylinderGeometry(0.08, 0.09, 0.2, 8)),
        lanternAmberMat
      );
      candle.position.y = 1.23;

      bistro.add(body, bandA, bandB, top, runner, candle);
      bistro.position.set(bx, 0.14, bz);
      foodZoneGroup.add(bistro);
    });

    // C) Cheerful Santa-Hat Yuki-Daruma Snowman greeting visitors beside the NE Arch Corner (local +15.6, -6.9)
    const snowman = new THREE.Group();
    const smBottom = new THREE.Mesh(new THREE.SphereGeometry(0.66, 12, 10), snowCapMat);
    smBottom.position.y = 0.6;
    smBottom.castShadow = true;
    const smHead = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), snowCapMat);
    smHead.position.y = 1.48;
    smHead.castShadow = true;
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.1, 8, 14), festiveRedMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.12;
    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.08), festiveRedMat);
    scarfTail.position.set(0.32, 0.92, 0.2);
    scarfTail.rotation.z = -0.25;
    const carrot = new THREE.Mesh(
      new THREE.ConeGeometry(0.075, 0.34, 8),
      getCachedToonMaterial('xmas_carrot_nose', { color: '#f97316', outline: false })
    );
    carrot.rotation.z = -Math.PI / 2;
    carrot.position.set(0.56, 1.48, 0);
    const eyeMat = getCachedToonMaterial('xmas_coal_eye', { color: '#18181b', outline: false });
    [-0.16, 0.16].forEach((ez) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
      eye.position.set(0.41, 1.58, ez);
      snowman.add(eye);
    });
    // Santa Hat with white fur trim & pom-pom!
    const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.095, 8, 14), snowCapMat);
    hatRim.rotation.x = Math.PI / 2;
    hatRim.position.y = 1.85;
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.72, 10), festiveRedMat);
    hatCone.position.set(-0.08, 2.22, 0);
    hatCone.rotation.z = 0.24;
    const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), snowCapMat);
    hatPom.position.set(-0.26, 2.54, 0);

    snowman.add(smBottom, smHead, scarf, scarfTail, carrot, hatRim, hatCone, hatPom);
    snowman.position.set(15.6, 0.14, -6.9);
    snowman.rotation.y = -0.55;
    foodZoneGroup.add(snowman);
  }

  return {
    group: foodZoneGroup,
    obstacles,
    lamps,
    steamPuffs,
    animation: {
      ...heroTree.animation,
      firepitFlames: firepitFlames.length > 0 ? firepitFlames : undefined,
    },
    heroTreeWorldPos,
    heroTreeHeight,
  };
}
