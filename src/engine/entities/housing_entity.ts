/**
 * Pure TypeScript 3D Housing & North Village Entity Builders.
 * Zero React imports — strictly adheres to `src/engine/**` architecture boundaries.
 */
import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import { projectAndPositionFloatingTag } from '@/engine/scene/floating_tag_utils';
import type { IslandTagLayoutManager } from '@/engine/scene/tag_layout_manager';
import { createRoundedBoxGeometry } from '@/engine/scene/procedural_art';
import {
  CONTACT_SHADOW_DEFAULT_Y,
  createOrganicRock,
  createPaintedWoodTexture,
  createScallopedSnowPine,
  createSnowRoofOverhang,
  createSoftContactShadowMesh,
  getCachedSharedGeometry,
  getCachedToonMaterial,
} from '@/engine/scene/toon_art_system';
import type { IslandObstacle } from '@/engine/physics/island_collision';
import {
  buildGhibliForSaleSignMesh,
  buildGhibliHouseExteriorMesh,
  buildPorchLanternMesh,
  buildScenicLuxuryHouseMesh,
  SCENIC_TOWN_HOUSES,
} from '@/engine/entities/village_house_mesh';
import {
  computeVillageTotalPlotCount,
  getFurnitureDef,
  getHouseThemeDef,
  getHouseTierDef,
  getRotatedFootprint,
  getSouthLuxuryHouseByPlot,
  getVacantPlotMeta,
  isSouthLuxuryPlotIndex,
  SOUTH_LUXURY_HOUSES,
  type HousePlacementRecord,
  type HouseTierLevel,
  type PublicIslandHouse,
  type VacantPlotKind,
} from '@/lib/housing_catalog';

export const HOUSE_TILE_SIZE = 1.25;

export interface VillagePlotLayout {
  house: PublicIslandHouse;
  position: { x: number; y: number; z: number };
  doorPos: { x: number; z: number };
  halfW: number;
  halfD: number;
  obstacle: IslandObstacle;
}

export interface VillageSlotLayout {
  plotIndex: number;
  status: 'owned' | 'vacant';
  house: PublicIslandHouse | null;
  vacantKind?: VacantPlotKind;
  vacantRoofColor?: string;
  vacantWallColor?: string;
  position: { x: number; y: number; z: number };
  doorPos: { x: number; z: number };
  halfW: number;
  halfD: number;
  obstacle: IslandObstacle;
}

export type VillageProximityResult =
  | {
      kind: 'owned';
      plotIndex: number;
      house: PublicIslandHouse;
      isOwner: boolean;
      doorPos: { x: number; z: number };
      distance: number;
    }
  | {
      kind: 'vacant';
      plotIndex: number;
      vacantKind: VacantPlotKind;
      doorPos: { x: number; z: number };
      distance: number;
    };

export interface IslandVillageContext {
  scene: THREE.Scene;
  labelsContainer: HTMLElement;
  houses: PublicIslandHouse[];
  onsenCenter: { x: number; z: number };
  sportsPlazaX: number;
  trackStartX: number;
  /** When true (Hokkaido Ring-Road island), mounts the 4 Scenic Luxury Villas (plotIndex 100..103) into the buyable/ownable village system */
  includeSouthLuxury?: boolean;
  onSelectHouse: (house: PublicIslandHouse, doorPos: THREE.Vector3) => void;
  onSelectVacantPlot?: (
    plotIndex: number,
    vacantKind: VacantPlotKind,
    doorPos: THREE.Vector3
  ) => void;
}

export interface IslandVillageController {
  group: THREE.Group;
  plots: VillagePlotLayout[];
  slots: VillageSlotLayout[];
  getObstacles: () => IslandObstacle[];
  update: (
    elapsed: number,
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
    activeWalkerPos: THREE.Vector3 | null,
    currentUserId: number | null,
    minVisibleY?: number,
    tagLayout?: IslandTagLayoutManager
  ) => VillageProximityResult | null;
  onPointerTap: (raycaster: THREE.Raycaster) => boolean;
  dispose: () => void;
}

function getTierHalfExtents(tier: HouseTierLevel): { halfW: number; halfD: number } {
  // Hero-Scale RPG house footprints: Lv.1 9.5x8.0, Lv.2 11.2x9.2, Lv.3 13.0x10.5
  if (tier === 3) return { halfW: 6.5, halfD: 5.25 };
  if (tier === 2) return { halfW: 5.6, halfD: 4.6 };
  return { halfW: 4.75, halfD: 4.0 };
}

export const VILLAGE_ROW_START_X = -2.2;
export const VILLAGE_ROW_BASE_Z = -36.5;
export const VILLAGE_COL_SPACING_X = 13.4;
export const VILLAGE_ROW_SPACING_Z = 16.0;
export const VILLAGE_SLOTS_PER_ROW = 5;
/** Organic alternating front/back depth offsets so the North Village reads like a living street instead of a rigid row. */
export const VILLAGE_COL_Z_STAGGER: readonly number[] = [1.8, -2.2, 1.6, -2.2, 1.0];

/**
 * Deterministically arranges purchased player houses along the staggered North Village Row
 * (5 columns from X = -2.2 to +51.4, leaving room for the NE Cliff Villa Quarter, row 2+ steps north by -16.0).
 */
export function computeNorthVillagePlotPositions(params: {
  houses: readonly PublicIslandHouse[];
  onsenCenter: { x: number; z: number };
  sportsPlazaX: number;
  trackStartX: number;
}): VillagePlotLayout[] {
  const { houses } = params;
  if (houses.length === 0) return [];

  const rowStartX = VILLAGE_ROW_START_X;
  const spacingX = VILLAGE_COL_SPACING_X;
  const perRow = VILLAGE_SLOTS_PER_ROW;
  const baseRowZ = VILLAGE_ROW_BASE_Z;
  const rowSpacingZ = VILLAGE_ROW_SPACING_Z;

  return houses.map((house, idx) => {
    const rowIdx = Math.floor(idx / perRow);
    const colIdx = idx % perRow;
    const x = rowStartX + colIdx * spacingX;
    const zStagger = VILLAGE_COL_Z_STAGGER[colIdx] ?? 0;
    const z = baseRowZ - rowIdx * rowSpacingZ + zStagger;

    const { halfW, halfD } = getTierHalfExtents(house.tier);
    const doorPos = { x, z: z + halfD + 2.2 };

    return {
      house,
      position: { x, y: 0, z },
      doorPos,
      halfW,
      halfD,
      obstacle: {
        id: `house_plot_${house.userId}`,
        kind: 'box',
        cx: x,
        cz: z,
        halfW: halfW + 0.15,
        halfD: halfD + 0.15,
        label: house.houseName || `บ้านของ ${house.ownerName}`,
      },
    };
  });
}

/**
 * Computes the full Sims-style North Village neighborhood grid containing both
 * purchased player houses (at their chosen plotIndex) and pre-placed FOR SALE
 * ready-built cabins (#1–#2) + fenced empty land lots (#3+) that auto-expand.
 * 5 organically staggered houses per row from X = -2.2 to +51.4 (row 2+ steps north by -16.0).
 */
export function computeNorthVillageSlotLayouts(params: {
  houses: readonly PublicIslandHouse[];
  onsenCenter: { x: number; z: number };
  sportsPlazaX: number;
  trackStartX: number;
}): VillageSlotLayout[] {
  const { houses } = params;

  const rowStartX = VILLAGE_ROW_START_X;
  const spacingX = VILLAGE_COL_SPACING_X;
  const perRow = VILLAGE_SLOTS_PER_ROW;
  const baseRowZ = VILLAGE_ROW_BASE_Z;
  const rowSpacingZ = VILLAGE_ROW_SPACING_Z;

  // Map owned standard North Village houses by plotIndex (strictly ignoring luxury villa plotIndex 100..103)
  const houseByPlot = new Map<number, PublicIslandHouse>();
  const overflowHouses: PublicIslandHouse[] = [];
  for (const h of houses) {
    const idx = Number(h.plotIndex);
    if (isSouthLuxuryPlotIndex(idx)) continue;
    if (Number.isInteger(idx) && idx >= 0 && !houseByPlot.has(idx)) {
      houseByPlot.set(idx, h);
    } else {
      overflowHouses.push(h);
    }
  }
  let nextFallback = 0;
  for (const h of overflowHouses) {
    while (houseByPlot.has(nextFallback)) nextFallback += 1;
    houseByPlot.set(nextFallback, { ...h, plotIndex: nextFallback });
  }

  const totalSlots = computeVillageTotalPlotCount(Array.from(houseByPlot.keys()));
  const slots: VillageSlotLayout[] = [];

  for (let plotIdx = 0; plotIdx < totalSlots; plotIdx++) {
    const rowIdx = Math.floor(plotIdx / perRow);
    const colIdx = plotIdx % perRow;
    const x = rowStartX + colIdx * spacingX;
    const zStagger = VILLAGE_COL_Z_STAGGER[colIdx] ?? 0;
    const z = baseRowZ - rowIdx * rowSpacingZ + zStagger;
    const owned = houseByPlot.get(plotIdx) ?? null;

    if (owned) {
      const { halfW, halfD } = getTierHalfExtents(owned.tier);
      const doorPos = { x, z: z + halfD + 2.2 };
      slots.push({
        plotIndex: plotIdx,
        status: 'owned',
        house: owned,
        position: { x, y: 0, z },
        doorPos,
        halfW,
        halfD,
        obstacle: {
          id: `house_plot_${owned.userId}`,
          kind: 'box',
          cx: x,
          cz: z,
          halfW: halfW + 0.15,
          halfD: halfD + 0.15,
          label: owned.houseName || `บ้านของ ${owned.ownerName}`,
        },
      });
    } else {
      const meta = getVacantPlotMeta(plotIdx);
      const { halfW, halfD } = getTierHalfExtents(1);
      const doorPos = { x, z: z + halfD + 2.2 };
      slots.push({
        plotIndex: plotIdx,
        status: 'vacant',
        house: null,
        vacantKind: meta.kind,
        vacantRoofColor: meta.roofColor,
        vacantWallColor: meta.wallColor,
        position: { x, y: 0, z },
        doorPos,
        halfW,
        halfD,
        obstacle: {
          id: `vacant_plot_${plotIdx}`,
          kind: 'box',
          cx: x,
          cz: z,
          halfW: halfW + 0.15,
          halfD: halfD + 0.15,
          label: meta.label,
        },
      });
    }
  }

  return slots;
}

/**
 * Computes the 4 Hero-Scale Scenic Luxury Villa slots (plotIndex 100..103:
 * Windmill Bakery, Japanese Ryokan, Nordic Stargazer Tower & Alpine Conservatory)
 * so players can walk right up to buy, enter, decorate, or visit each luxury villa directly.
 */
export function computeSouthLuxurySlotLayouts(
  houses: readonly PublicIslandHouse[]
): VillageSlotLayout[] {
  const houseByPlot = new Map<number, PublicIslandHouse>();
  for (const h of houses) {
    const idx = Number(h.plotIndex);
    if (isSouthLuxuryPlotIndex(idx) && !houseByPlot.has(idx)) {
      houseByPlot.set(idx, h);
    }
  }

  return SOUTH_LUXURY_HOUSES.map((def) => {
    const owned = houseByPlot.get(def.plotIndex) ?? null;
    if (owned) {
      return {
        plotIndex: def.plotIndex,
        status: 'owned',
        house: owned,
        position: { x: def.x, y: 0, z: def.z },
        doorPos: { x: def.doorPos.x, z: def.doorPos.z },
        halfW: def.halfW,
        halfD: def.halfD,
        obstacle: {
          id: def.id,
          kind: 'box',
          cx: def.x,
          cz: def.z,
          halfW: def.halfW,
          halfD: def.halfD,
          rotY: def.rotY,
          label: owned.houseName || def.label,
        },
      };
    }
    return {
      plotIndex: def.plotIndex,
      status: 'vacant',
      house: null,
      vacantKind: 'south_luxury',
      vacantRoofColor: def.defaultRoofColor,
      vacantWallColor: def.defaultWallColor,
      position: { x: def.x, y: 0, z: def.z },
      doorPos: { x: def.doorPos.x, z: def.doorPos.z },
      halfW: def.halfW,
      halfD: def.halfD,
      obstacle: {
        id: def.id,
        kind: 'box',
        cx: def.x,
        cz: def.z,
        halfW: def.halfW,
        halfD: def.halfD,
        rotY: def.rotY,
        label: def.label,
      },
    };
  });
}

/**
 * Computes the required north island half-depth (default 56, expanding +18 per extra village row > 1)
 * and keeps north pine/gazebo buffer cleanly behind the northernmost house row.
 */
export function computeDynamicNorthEdgeMetrics(
  slots: readonly VillageSlotLayout[],
  baseHalfD = 56
): {
  rowCount: number;
  topHouseBackZ: number;
  northGazeboZ: number;
  northPineZ: number;
  northHalfD: number;
} {
  let minBackZ = VILLAGE_ROW_BASE_Z - 5.25;
  let maxRowIdx = 0;
  for (const s of slots) {
    if (isSouthLuxuryPlotIndex(s.plotIndex)) continue;
    const backZ = s.position.z - s.halfD;
    if (backZ < minBackZ) minBackZ = backZ;
    const rIdx = Math.floor(Math.max(0, s.plotIndex) / VILLAGE_SLOTS_PER_ROW);
    if (rIdx > maxRowIdx) maxRowIdx = rIdx;
  }
  const rowCount = Math.max(1, maxRowIdx + 1);
  // Base island north half-depth = 56; each extra village row (> 1) expands north edge -Z by 18 units
  const northHalfD = baseHalfD + Math.max(0, rowCount - 1) * 18;
  const northPineZ = -(northHalfD - 6.0);
  const northGazeboZ = Math.min(-(northHalfD - 10.0), minBackZ - 6.5);
  return {
    rowCount,
    topHouseBackZ: minBackZ,
    northGazeboZ,
    northPineZ,
    northHalfD,
  };
}

function parseColorSafe(hex: string, fallback: number): THREE.Color {
  if (/^#[0-9A-Fa-f]{6}$/.test(hex)) return new THREE.Color(hex);
  return new THREE.Color(fallback);
}

/**
 * Builds a cute Sims-style L-post "FOR SALE" real-estate hanging signpost.
 */
export function buildForSaleSignMesh(): THREE.Group {
  const signGroup = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 });
  const boardMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.32,
    roughness: 0.38,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x059669,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });

  const vPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.45, 0.11), postMat);
  vPost.position.set(0, 0.72, 0);
  vPost.castShadow = true;
  const hArm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.1), postMat);
  hArm.position.set(-0.42, 1.38, 0);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.16), trimMat);
  cap.position.set(0, 1.48, 0);

  const board = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.46, 0.07), boardMat);
  board.position.set(-0.46, 1.04, 0);
  board.castShadow = true;
  const topRibbon = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.11, 0.08), stripeMat);
  topRibbon.position.set(-0.46, 1.24, 0);

  signGroup.add(vPost, hArm, cap, board, topRibbon);
  return signGroup;
}

/**
 * Builds a cozy Organic Stylized snowy empty land lot (#f3f8fd snow ground, zero grey concrete slab)
 * surrounded by warm honey-brown wooden fences (RoundedBoxGeometry), wide open front entrance,
 * a hanging wooden house-shaped signpost, and plump snow-draped corner bushes.
 */
export function buildVacantEmptyLotMesh(): {
  group: THREE.Group;
  glowAccent: THREE.Mesh;
} {
  const group = new THREE.Group();
  const woodTex = createPaintedWoodTexture();

  const snowGroundMat = getCachedToonMaterial('vacant_lot_snow_ground', {
    color: '#f3f8fd',
    outline: false,
  });
  const snowPuffMat = getCachedToonMaterial('vacant_lot_snow_puff', {
    color: '#ffffff',
    emissive: '#dff1ff',
    emissiveIntensity: 0.08,
    outline: true,
    outlineThickness: 0.0028,
  });
  const honeyWoodMat = getCachedToonMaterial('vacant_lot_fence_honey', {
    color: woodTex ? '#ffffff' : '#b97c4c',
    map: woodTex,
    outline: true,
    outlineThickness: 0.0034,
  });
  const warmWoodTrimMat = getCachedToonMaterial('vacant_lot_fence_oak', {
    color: '#8f5832',
    outline: true,
    outlineThickness: 0.0034,
  });
  const bushMat = getCachedToonMaterial('vacant_lot_bush_green', {
    color: '#5fa085',
    outline: true,
    outlineThickness: 0.0032,
  });
  const crystalMat = getCachedToonMaterial('vacant_lot_beacon_crystal', {
    color: '#7dd3fc',
    emissive: '#38bdf8',
    emissiveIntensity: 0.45,
    outline: true,
    outlineThickness: 0.0028,
  });

  // Soft rounded snowy clearing blending naturally into island snow (zero grey concrete slab)
  const clearingGeo = getCachedSharedGeometry('vacant_lot_snow_clearing', () =>
    createRoundedBoxGeometry(4.5, 0.08, 3.8, 2, 0.038)
  );
  const snowClearing = new THREE.Mesh(clearingGeo, snowGroundMat);
  snowClearing.position.y = 0.04;
  snowClearing.receiveShadow = true;
  group.add(snowClearing);

  // Low warm brown wooden fence posts built with RoundedBoxGeometry + plump snow caps
  const postGeo = getCachedSharedGeometry('vacant_lot_fence_post', () =>
    createRoundedBoxGeometry(0.18, 0.74, 0.18, 2, 0.045)
  );
  const postCapGeo = getCachedSharedGeometry('vacant_lot_post_snow_cap', () => {
    const g = new THREE.SphereGeometry(0.13, 8, 6);
    g.scale(1.08, 0.54, 1.08);
    return g;
  });

  const posts: Array<[number, number]> = [
    [-2.2, -1.85],
    [0, -1.85],
    [2.2, -1.85],
    [-2.2, 0],
    [2.2, 0],
    [-2.2, 1.85],
    [2.2, 1.85],
    [-0.95, 1.85],
    [0.95, 1.85],
  ];
  for (const [cx, cz] of posts) {
    const post = new THREE.Mesh(postGeo, warmWoodTrimMat);
    post.position.set(cx, 0.37, cz);
    post.castShadow = true;
    const cap = new THREE.Mesh(postCapGeo, snowPuffMat);
    cap.position.set(cx, 0.77, cz);
    group.add(post, cap);
  }

  // Horizontal warm honey-brown wooden fence rails using RoundedBoxGeometry (open front entrance)
  const railSpecs: Array<[string, number, number, number, number]> = [
    ['back', 0, -1.85, 4.42, 0.1],
    ['left', -2.2, 0, 0.1, 3.72],
    ['right', 2.2, 0, 0.1, 3.72],
    ['front_l', -1.58, 1.85, 1.28, 0.1],
    ['front_r', 1.58, 1.85, 1.28, 0.1],
  ];
  for (const [key, rx, rz, rw, rd] of railSpecs) {
    const railGeo = getCachedSharedGeometry(`vacant_lot_rail_${key}`, () =>
      createRoundedBoxGeometry(rw, 0.105, rd, 2, 0.03)
    );
    for (const ry of [0.27, 0.54]) {
      const rail = new THREE.Mesh(railGeo, honeyWoodMat);
      rail.position.set(rx, ry, rz);
      rail.castShadow = true;
      group.add(rail);
    }
  }

  // Plump rounded snow-topped bushes & organic stones nestled inside fence corners
  const unitSphereGeo = getCachedSharedGeometry('vacant_lot_unit_sphere', () =>
    new THREE.SphereGeometry(1, 10, 8)
  );
  const cornerBushes: Array<[number, number, number]> = [
    [-1.78, -1.42, 0.45],
    [-1.38, -1.52, 0.32],
    [1.76, -1.42, 0.44],
    [1.4, -1.5, 0.3],
    [-1.74, 1.48, 0.35],
    [1.76, 1.44, 0.34],
  ];
  for (const [bx, bz, br] of cornerBushes) {
    const bush = new THREE.Mesh(unitSphereGeo, bushMat);
    bush.scale.set(br * 1.14, br * 0.84, br * 1.14);
    bush.position.set(bx, br * 0.55, bz);
    bush.castShadow = true;
    const bushSnow = new THREE.Mesh(unitSphereGeo, snowPuffMat);
    bushSnow.scale.set(br * 0.9, br * 0.38, br * 0.9);
    bushSnow.position.set(bx, br * 0.94, bz);
    group.add(bush, bushSnow);
  }

  // Two cute snow-capped organic accent rocks flanking the open entrance posts
  const leftRock = createOrganicRock(0.24, 301, { snowCap: true });
  leftRock.position.set(-1.12, -0.01, 2.02);
  const rightRock = createOrganicRock(0.22, 307, { snowCap: true });
  rightRock.position.set(1.12, -0.01, 2.02);
  group.add(leftRock, rightRock);

  // Lush scalloped mini snow-pines anchoring back fence corners + covered wooden signboard kiosk w/ lantern
  const cornerPineL = createScallopedSnowPine(2.35, 311);
  cornerPineL.position.set(-1.68, 0.02, -1.32);
  const cornerPineR = createScallopedSnowPine(2.15, 319);
  cornerPineR.position.set(1.68, 0.02, -1.32);
  group.add(cornerPineL, cornerPineR);

  // Small covered wooden real-estate kiosk roof + warm hanging porch lantern at front right entrance
  const kioskGroup = new THREE.Group();
  const kioskRoof = createSnowRoofOverhang(1.32, 0.92, 0.65, {
    roofColorHex: '#9a432b',
    includeIcicles: false,
    seed: 351,
  });
  kioskRoof.position.set(0, 1.56, 0);
  [-0.5, 0.5].forEach((kx) => {
    const kp = new THREE.Mesh(postGeo, warmWoodTrimMat);
    kp.scale.set(0.85, 2.15, 0.85);
    kp.position.set(kx, 0.8, 0);
    kp.castShadow = true;
    kioskGroup.add(kp);
  });
  const kioskLantern = buildPorchLanternMesh(0.72);
  kioskLantern.position.set(-0.56, 1.38, 0.24);
  kioskGroup.add(kioskRoof, kioskLantern);
  kioskGroup.position.set(1.38, 0.02, 1.48);
  kioskGroup.rotation.y = -0.18;
  group.add(kioskGroup);

  // Hanging carved wooden house-shaped signpost standing inside the covered kiosk
  const hangingHouseSign = buildGhibliForSaleSignMesh();
  hangingHouseSign.position.set(1.38, 0.04, 1.48);
  hangingHouseSign.rotation.y = -0.18;
  hangingHouseSign.scale.setScalar(0.84);
  group.add(hangingHouseSign);

  // Grounded contact shadow framing the full Hero empty plot (9.5 x 8.0)
  group.add(
    createSoftContactShadowMesh(2.55, 2.2, {
      y: CONTACT_SHADOW_DEFAULT_Y / 1.72,
      opacity: 0.30,
    })
  );

  // Subtle floating pastel crystal beacon at center of lot
  const beaconGeo = getCachedSharedGeometry('vacant_lot_beacon_octa', () =>
    new THREE.OctahedronGeometry(0.24, 0)
  );
  const beacon = new THREE.Mesh(beaconGeo, crystalMat);
  beacon.position.set(0, 1.42, 0);
  group.add(beacon);

  // Hero Lv.1 empty plot scale matching Lv.1 Cottage (9.5 x 8.0)
  group.scale.set(2.08, 1.72, 2.08);

  return { group, glowAccent: beacon };
}

/**
 * Builds a handcrafted 3D exterior house model (Lv.1 Cabin / Lv.2 Chalet / Lv.3 Crystal Manor)
 * facing +Z (south toward the track and main camera).
 */
export function buildHouseExteriorMesh(
  tier: HouseTierLevel,
  roofColorHex: string,
  wallColorHex: string,
  opts?: { forSale?: boolean }
): {
  group: THREE.Group;
  smokePuffs: THREE.Mesh[];
  glowAccent: THREE.Mesh | null;
} {
  const isForSale = Boolean(opts?.forSale);
  const group = new THREE.Group();
  const smokePuffs: THREE.Mesh[] = [];
  let glowAccent: THREE.Mesh | null = null;

  const roofMat = new THREE.MeshStandardMaterial({
    color: parseColorSafe(roofColorHex, 0x9a3412),
    roughness: 0.62,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: parseColorSafe(wallColorHex, 0xfef3c7),
    roughness: 0.72,
  });
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.1,
    roughness: 0.75,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    metalness: 0.78,
    roughness: 0.2,
  });
  const windowMat = new THREE.MeshStandardMaterial(
    isForSale
      ? {
          color: 0x94a3b8,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.18,
          roughness: 0.28,
        }
      : {
          color: 0xfef08a,
          emissive: 0xfbbf24,
          emissiveIntensity: 0.75,
          roughness: 0.2,
        }
  );
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xf1f5f9,
    transparent: true,
    opacity: 0.55,
  });

  if (tier === 1) {
    // Lv.1 กระท่อมไม้ฮอกไกโด
    const deck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 3.9), woodMat);
    deck.position.y = 0.12;
    deck.receiveShadow = true;
    group.add(deck);

    const body = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.35, 3.0), wallMat);
    body.position.set(0, 1.38, -0.15);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Pitched cabin roof + snow cap
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.15, 1.65, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, 3.3, -0.15);
    roof.castShadow = true;
    const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(2.85, 1.25, 4), snowMat);
    roofSnow.rotation.y = Math.PI / 4;
    roofSnow.position.set(0, 3.55, -0.15);
    group.add(roof, roofSnow);

    // Door & window
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.45, 0.12), darkWoodMat);
    door.position.set(-0.55, 0.96, 1.36);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), goldMat);
    knob.position.set(-0.22, 0.95, 1.44);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 0.1), windowMat);
    win.position.set(0.85, 1.45, 1.36);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.55), stoneMat);
    step.position.set(-0.55, 0.07, 1.98);
    group.add(door, knob, win, step);

    // Chimney + smoke puffs (smoke only when occupied)
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 0.55), stoneMat);
    chimney.position.set(1.1, 3.45, -0.65);
    group.add(chimney);
    if (!isForSale) {
      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.18 + i * 0.05, 8, 8), smokeMat);
        puff.position.set(1.1, 4.2 + i * 0.45, -0.65);
        puff.userData.baseX = 1.1;
        puff.userData.baseY = 4.15;
        puff.userData.baseZ = -0.65;
        puff.userData.phase = i * 2.1;
        smokePuffs.push(puff);
        group.add(puff);
      }
    }

    // Mailbox when owned, OR Sims-style FOR SALE signpost when vacant!
    if (isForSale) {
      const sign = buildForSaleSignMesh();
      sign.position.set(1.85, 0.24, 1.6);
      group.add(sign);
    } else {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.8, 6), woodMat);
      post.position.set(1.85, 0.4, 1.55);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.42), roofMat);
      box.position.set(1.85, 0.86, 1.55);
      group.add(post, box);
    }
  } else if (tier === 2) {
    // Lv.2 บ้านชาเล่ต์สองชั้น
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.3, 4.5), stoneMat);
    foundation.position.y = 0.15;
    foundation.receiveShadow = true;
    group.add(foundation);

    const floor1 = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 3.5), wallMat);
    floor1.position.set(0, 1.38, -0.15);
    floor1.castShadow = true;
    floor1.receiveShadow = true;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.85, 0.22, 3.72), woodMat);
    beam.position.set(0, 2.48, -0.15);
    const floor2 = new THREE.Mesh(new THREE.BoxGeometry(4.3, 1.7, 3.25), wallMat);
    floor2.position.set(0, 3.4, -0.2);
    floor2.castShadow = true;
    group.add(floor1, beam, floor2);

    // Balcony + railings
    const balcony = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.85), woodMat);
    balcony.position.set(0, 2.52, 1.72);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 0.08), darkWoodMat);
    rail.position.set(0, 2.82, 2.1);
    group.add(balcony, rail);

    // Grand roof + snow cap
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.8, 1.9, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, 5.1, -0.2);
    roof.castShadow = true;
    const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(3.45, 1.45, 4), snowMat);
    roofSnow.rotation.y = Math.PI / 4;
    roofSnow.position.set(0, 5.38, -0.2);
    group.add(roof, roofSnow);

    // Door + porch lantern + windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.6, 0.14), darkWoodMat);
    door.position.set(0, 1.08, 1.62);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), goldMat);
    lantern.position.set(0.82, 1.88, 1.74);
    glowAccent = lantern;
    group.add(door, lantern);

    [
      [-1.4, 1.35, 1.62],
      [1.4, 1.35, 1.62],
      [-1.0, 3.38, 1.44],
      [1.0, 3.38, 1.44],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.76, 0.1), windowMat);
      w.position.set(wx, wy, wz);
      group.add(w);
    });

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.45, 0.62), stoneMat);
    chimney.position.set(1.5, 5.05, -0.75);
    group.add(chimney);
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.2 + i * 0.06, 8, 8), smokeMat);
      puff.position.set(1.5, 5.9 + i * 0.5, -0.75);
      puff.userData.baseX = 1.5;
      puff.userData.baseY = 5.85;
      puff.userData.baseZ = -0.75;
      puff.userData.phase = i * 2.1;
      smokePuffs.push(puff);
      group.add(puff);
    }
  } else {
    // Lv.3 คฤหาสน์คริสตัลหรู (Twin-Turret Manor)
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.34, 5.0), stoneMat);
    plaza.position.y = 0.17;
    plaza.receiveShadow = true;
    group.add(plaza);

    const manorBody = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.4, 3.6), wallMat);
    manorBody.position.set(0, 2.02, -0.2);
    manorBody.castShadow = true;
    manorBody.receiveShadow = true;
    const goldBand = new THREE.Mesh(new THREE.BoxGeometry(4.95, 0.2, 3.74), goldMat);
    goldBand.position.set(0, 2.25, -0.2);
    group.add(manorBody, goldBand);

    // Main central pitched roof
    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(3.85, 2.05, 4), roofMat);
    mainRoof.rotation.y = Math.PI / 4;
    mainRoof.position.set(0, 4.7, -0.2);
    mainRoof.castShadow = true;
    const mainSnow = new THREE.Mesh(new THREE.ConeGeometry(3.45, 1.55, 4), snowMat);
    mainSnow.rotation.y = Math.PI / 4;
    mainSnow.position.set(0, 5.0, -0.2);
    group.add(mainRoof, mainSnow);

    // Twin corner fairytale turrets
    [-2.45, 2.45].forEach((tx) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.82, 4.2, 12), wallMat);
      tower.position.set(tx, 2.42, 0.95);
      tower.castShadow = true;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.98, 1.95, 12), roofMat);
      spire.position.set(tx, 5.45, 0.95);
      spire.castShadow = true;
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), goldMat);
      finial.position.set(tx, 6.45, 0.95);
      group.add(tower, spire, finial);
    });

    // Grand entrance portico + glowing crystal crest
    const porticoRoof = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 1.15), goldMat);
    porticoRoof.position.set(0, 2.18, 1.95);
    const grandDoor = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.85, 0.16), darkWoodMat);
    grandDoor.position.set(0, 1.24, 1.62);
    [-0.85, 0.85].forEach((px) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.9, 10), snowMat);
      col.position.set(px, 1.24, 2.32);
      group.add(col);
    });
    const crestCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.72,
        roughness: 0.15,
      })
    );
    crestCrystal.position.set(0, 6.25, -0.2);
    glowAccent = crestCrystal;
    group.add(porticoRoof, grandDoor, crestCrystal);

    [
      [-1.35, 1.4, 1.62],
      [1.35, 1.4, 1.62],
      [-1.25, 3.05, 1.62],
      [0, 3.05, 1.62],
      [1.25, 3.05, 1.62],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.82, 0.1), windowMat);
      w.position.set(wx, wy, wz);
      group.add(w);
    });
  }

  return { group, smokePuffs, glowAccent };
}

function escapeHtmlSafe(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Mounts, animates, projects floating tags, checks doorway proximity, and disposes
 * both purchased player houses and Sims-style FOR SALE vacant houses/empty lots
 * in the North Village Row on the 3D Island.
 */
export function createIslandVillageController(
  ctx: IslandVillageContext
): IslandVillageController {
  const group = new THREE.Group();
  const northSlots = computeNorthVillageSlotLayouts({
    houses: ctx.houses,
    onsenCenter: ctx.onsenCenter,
    sportsPlazaX: ctx.sportsPlazaX,
    trackStartX: ctx.trackStartX,
  });
  const luxurySlots = ctx.includeSouthLuxury
    ? computeSouthLuxurySlotLayouts(ctx.houses)
    : [];
  const slots: VillageSlotLayout[] = [...northSlots, ...luxurySlots];

  const ownedPlots: VillagePlotLayout[] = slots
    .filter((s): s is VillageSlotLayout & { house: PublicIslandHouse } => s.status === 'owned' && s.house !== null)
    .map((s) => ({
      house: s.house,
      position: s.position,
      doorPos: s.doorPos,
      halfW: s.halfW,
      halfD: s.halfD,
      obstacle: s.obstacle,
    }));

  const entries: Array<{
    slot: VillageSlotLayout;
    slotGroup: THREE.Group;
    smokePuffs: THREE.Mesh[];
    scenicSmokePuffs: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }>;
    windmillSails: THREE.Object3D[];
    swayingLanterns: THREE.Object3D[];
    glowAccent: THREE.Mesh | null;
    tagEl: HTMLElement;
    tagHeight: number;
  }> = [];

  const coinSvg = `<svg viewBox="0 0 32 32" width="12" height="12" fill="none" style="display:inline-block;vertical-align:-0.16em;margin-left:2px" aria-hidden="true"><circle cx="16" cy="16" r="14.2" fill="#facc15" stroke="#78350f" stroke-width="2.4"/><circle cx="16" cy="16" r="10.2" fill="#f59e0b" stroke="#b45309" stroke-width="1.4"/><path d="M16 9.3L17.9 14.1L22.7 16L17.9 17.9L16 22.7L14.1 17.9L9.3 16L14.1 14.1Z" fill="#fffbeb" stroke="#92400e" stroke-width="1.2" stroke-linejoin="round"/></svg>`;

  for (const slot of slots) {
    let slotGroup: THREE.Group;
    let smokePuffs: THREE.Mesh[] = [];
    let scenicSmokePuffs: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }> = [];
    let windmillSails: THREE.Object3D[] = [];
    let swayingLanterns: THREE.Object3D[] = [];
    let glowAccent: THREE.Mesh | null = null;
    let tagHeight = 4.55;

    const tagEl = document.createElement('div');
    tagEl.className = 'player-tag cursor-pointer flex flex-col items-center';

    const luxuryDef = isSouthLuxuryPlotIndex(slot.plotIndex)
      ? getSouthLuxuryHouseByPlot(slot.plotIndex)
      : null;

    if (luxuryDef) {
      const meshSpec =
        SCENIC_TOWN_HOUSES.find((s) => s.plotIndex === luxuryDef.plotIndex) ?? {
          plotIndex: luxuryDef.plotIndex,
          id: luxuryDef.id,
          style: luxuryDef.style,
          label: luxuryDef.label,
          price: luxuryDef.price,
          x: luxuryDef.x,
          z: luxuryDef.z,
          rotY: luxuryDef.rotY,
          halfW: luxuryDef.halfW,
          halfD: luxuryDef.halfD,
          doorPos: luxuryDef.doorPos,
        };
      const isVacant = slot.status !== 'owned' || !slot.house;
      const builtLuxury = buildScenicLuxuryHouseMesh(meshSpec, { forSale: isVacant });
      slotGroup = builtLuxury.group;
      scenicSmokePuffs = builtLuxury.smokePuffs;
      windmillSails = builtLuxury.windmillSails;
      swayingLanterns = builtLuxury.swayingLanterns;
      tagHeight = luxuryDef.style === 'nordic_tower' ? 15.6 : 12.4;

      if (!isVacant && slot.house) {
        const ownedHouse = slot.house;
        tagEl.onclick = () => {
          ctx.onSelectHouse(
            ownedHouse,
            new THREE.Vector3(slot.doorPos.x, 0.2, slot.doorPos.z)
          );
        };
        const displayName = ownedHouse.houseName || ownedHouse.ownerName;
        tagEl.innerHTML = `
          <div class="player-tag-pill">
            ${luxuryDef.icon} <span class="max-w-[104px] truncate">${escapeHtmlSafe(displayName)}</span><span class="tag-detail text-[#9a5b13]">• Lv.3 ${ownedHouse.ownerEmoji}</span>
          </div>
        `;
      } else {
        tagEl.onclick = () => {
          ctx.onSelectVacantPlot?.(
            slot.plotIndex,
            'south_luxury',
            new THREE.Vector3(slot.doorPos.x, 0.2, slot.doorPos.z)
          );
        };
        tagEl.innerHTML = `
          <div class="player-tag-pill player-tag-pill--mini">
            ${luxuryDef.icon} ${escapeHtmlSafe(luxuryDef.shortLabel)}<span class="tag-detail text-[#9a5b13]"> • ${luxuryDef.price.toLocaleString()}${coinSvg}</span>
          </div>
        `;
      }
    } else if (slot.status === 'owned' && slot.house) {
      const ownedHouse = slot.house;
      const built = buildGhibliHouseExteriorMesh(
        ownedHouse.tier,
        ownedHouse.roofColor,
        ownedHouse.wallColor,
        { seed: ownedHouse.userId * 13 + slot.plotIndex }
      );
      slotGroup = built.group;
      smokePuffs = built.smokePuffs;
      glowAccent = built.glowAccent;
      tagHeight = ownedHouse.tier === 3 ? 14.4 : ownedHouse.tier === 2 ? 11.4 : 9.2;

      tagEl.onclick = () => {
        ctx.onSelectHouse(
          ownedHouse,
          new THREE.Vector3(slot.doorPos.x, 0.2, slot.doorPos.z)
        );
      };
      const displayName = ownedHouse.houseName || ownedHouse.ownerName;
      const tierIcon =
        ownedHouse.tier === 3 ? '🏰' : ownedHouse.tier === 2 ? '🏘️' : '🏡';
      tagEl.innerHTML = `
        <div class="player-tag-pill">
          ${tierIcon} <span class="max-w-[96px] truncate">${escapeHtmlSafe(displayName)}</span><span class="tag-detail text-[#9a5b13]">• Lv.${ownedHouse.tier} ${ownedHouse.ownerEmoji}</span>
        </div>
      `;
    } else {
      const vKind: VacantPlotKind = slot.vacantKind || 'empty_lot';
      if (vKind === 'ready_built') {
        const built = buildGhibliHouseExteriorMesh(
          1,
          slot.vacantRoofColor || '#9a3412',
          slot.vacantWallColor || '#fef3c7',
          { forSale: true, seed: 300 + slot.plotIndex }
        );
        slotGroup = built.group;
        smokePuffs = built.smokePuffs;
        glowAccent = built.glowAccent;
        tagHeight = 9.2;
      } else {
        const lot = buildVacantEmptyLotMesh();
        slotGroup = lot.group;
        glowAccent = lot.glowAccent;
        tagHeight = 4.6;
      }

      tagEl.onclick = () => {
        ctx.onSelectVacantPlot?.(
          slot.plotIndex,
          vKind,
          new THREE.Vector3(slot.doorPos.x, 0.2, slot.doorPos.z)
        );
      };
      const plotNo = slot.plotIndex + 1;
      const starterPrice = getHouseTierDef(1).cost.toLocaleString();
      tagEl.innerHTML = `
        <div class="player-tag-pill player-tag-pill--mini">
          🏡 แปลง #${plotNo}<span class="tag-detail text-[#9a5b13]"> • ${starterPrice}${coinSvg}</span>
        </div>
      `;
    }

    slotGroup.position.set(slot.position.x, slot.position.y, slot.position.z);
    slotGroup.userData.villagePlotIndex = slot.plotIndex;
    if (slot.house) {
      slotGroup.userData.houseOwnerId = slot.house.userId;
    }
    slotGroup.traverse((child) => {
      child.userData.villagePlotIndex = slot.plotIndex;
      if (slot.house) {
        child.userData.houseOwnerId = slot.house.userId;
      }
    });
    group.add(slotGroup);
    ctx.labelsContainer.appendChild(tagEl);

    entries.push({
      slot,
      slotGroup,
      smokePuffs,
      scenicSmokePuffs,
      windmillSails,
      swayingLanterns,
      glowAccent,
      tagEl,
      tagHeight,
    });
  }

  ctx.scene.add(group);
  const tempVec = new THREE.Vector3();

  return {
    group,
    plots: ownedPlots,
    slots,
    getObstacles: () => slots.map((s) => s.obstacle),
    update: (
      elapsed,
      camera,
      viewportWidth,
      viewportHeight,
      activeWalkerPos,
      currentUserId,
      minVisibleY = 0,
      tagLayout
    ) => {
      let nearest: VillageProximityResult | null = null;
      let minDist = 6.2;

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        // Animate standard house chimney smoke puffs
        for (const puff of entry.smokePuffs) {
          const cycle = (elapsed * 0.45 + Number(puff.userData.phase || 0)) % 1;
          puff.position.set(
            Number(puff.userData.baseX) + Math.sin(elapsed * 1.4 + cycle * 4) * 0.22,
            Number(puff.userData.baseY) + cycle * 1.55,
            Number(puff.userData.baseZ)
          );
          const s = 0.65 + cycle * 0.9;
          puff.scale.setScalar(s);
          (puff.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.55;
        }
        // Animate luxury villa windmill sails, swaying red lanterns & curling chimney smoke
        for (let wi = 0; wi < entry.windmillSails.length; wi++) {
          entry.windmillSails[wi].rotation.z = -elapsed * 0.72 + wi;
        }
        for (let li = 0; li < entry.swayingLanterns.length; li++) {
          entry.swayingLanterns[li].rotation.z = Math.sin(elapsed * 2.1 + li * 1.4) * 0.09;
        }
        for (let si = 0; si < entry.scenicSmokePuffs.length; si++) {
          const sp = entry.scenicSmokePuffs[si];
          const cyc = (elapsed * 0.34 + sp.phase) % 1;
          sp.mesh.position.set(
            sp.baseX + Math.sin(elapsed * 1.1 + sp.phase * 5) * 0.14 * cyc,
            sp.baseY + cyc * 1.35,
            sp.baseZ + Math.cos(elapsed * 0.9 + sp.phase * 4) * 0.1 * cyc
          );
          sp.mesh.scale.setScalar(0.14 + cyc * 0.24);
        }
        if (entry.glowAccent) {
          entry.glowAccent.rotation.y = elapsed * 1.6 + i;
          if (entry.slot.status === 'vacant') {
            entry.glowAccent.position.y = 1.45 + Math.sin(elapsed * 2.8 + i) * 0.14;
          }
        }

        // Project floating house / vacant plot plaque via unified LOD + anti-overlap manager
        if (tagLayout) {
          const isOwned = entry.slot.status === 'owned';
          tagLayout.submit({
            el: entry.tagEl,
            worldX: entry.slot.position.x,
            worldY: entry.slot.position.y + entry.tagHeight,
            worldZ: entry.slot.position.z,
            category: isOwned ? 'house' : 'vacant_house',
            fullWidth: isOwned ? 168 : 148,
            compactWidth: isOwned ? 104 : 88,
            height: 25,
            nearWalkerRadius: 11,
          });
        } else {
          projectAndPositionFloatingTag({
            tagEl: entry.tagEl,
            worldX: entry.slot.position.x,
            worldY: entry.slot.position.y + entry.tagHeight,
            worldZ: entry.slot.position.z,
            camera,
            viewportWidth,
            viewportHeight,
            minVisibleY,
            zIndexScale: 90,
            tempVec,
          });
        }

        if (activeWalkerPos) {
          const dist = Math.hypot(
            activeWalkerPos.x - entry.slot.doorPos.x,
            activeWalkerPos.z - entry.slot.doorPos.z
          );
          if (dist < minDist) {
            minDist = dist;
            if (entry.slot.status === 'owned' && entry.slot.house) {
              nearest = {
                kind: 'owned',
                plotIndex: entry.slot.plotIndex,
                house: entry.slot.house,
                isOwner:
                  currentUserId !== null &&
                  currentUserId > 0 &&
                  entry.slot.house.userId === currentUserId,
                doorPos: entry.slot.doorPos,
                distance: dist,
              };
            } else {
              nearest = {
                kind: 'vacant',
                plotIndex: entry.slot.plotIndex,
                vacantKind: entry.slot.vacantKind || 'empty_lot',
                doorPos: entry.slot.doorPos,
                distance: dist,
              };
            }
          }
        }
      }

      return nearest;
    },
    onPointerTap: (raycaster) => {
      if (!group.visible || entries.length === 0) return false;
      const hits = raycaster.intersectObject(group, true);
      if (hits.length === 0) return false;
      const plotIdx = hits[0].object.userData.villagePlotIndex;
      const matched = entries.find((e) => e.slot.plotIndex === plotIdx);
      if (!matched) return false;
      const doorVec = new THREE.Vector3(matched.slot.doorPos.x, 0.2, matched.slot.doorPos.z);
      if (matched.slot.status === 'owned' && matched.slot.house) {
        ctx.onSelectHouse(matched.slot.house, doorVec);
      } else {
        ctx.onSelectVacantPlot?.(
          matched.slot.plotIndex,
          matched.slot.vacantKind || 'empty_lot',
          doorVec
        );
      }
      return true;
    },
    dispose: () => {
      for (const e of entries) {
        e.tagEl.remove();
      }
      ctx.scene.remove(group);
      disposeObject3D(group);
    },
  };
}

// ============================================================================
// 3D PRIVATE HOUSE INTERIOR ROOM & 18 FURNITURE MESH BUILDERS
// ============================================================================

export function gridCellToWorld(
  gridX: number,
  gridZ: number,
  footprintW: number,
  footprintD: number,
  gridSize: number
): { x: number; z: number } {
  return {
    x: (gridX + footprintW / 2 - gridSize / 2) * HOUSE_TILE_SIZE,
    z: (gridZ + footprintD / 2 - gridSize / 2) * HOUSE_TILE_SIZE,
  };
}

export function worldToGridCell(
  worldX: number,
  worldZ: number,
  gridSize: number
): { gridX: number; gridZ: number } {
  const gx = Math.floor(worldX / HOUSE_TILE_SIZE + gridSize / 2);
  const gz = Math.floor(worldZ / HOUSE_TILE_SIZE + gridSize / 2);
  return {
    gridX: Math.max(0, Math.min(gridSize - 1, gx)),
    gridZ: Math.max(0, Math.min(gridSize - 1, gz)),
  };
}

/**
 * Generates 2D solid collision obstacles for every non-walkable placed furniture piece
 * inside the player's room so walking collides smoothly around beds, sofas, tables, etc.
 */
export function buildInteriorFurnitureObstacles(
  placements: readonly HousePlacementRecord[],
  gridSize: number
): IslandObstacle[] {
  const obstacles: IslandObstacle[] = [];
  placements.forEach((p, idx) => {
    const def = getFurnitureDef(p.itemId);
    if (!def || def.walkable) return;
    const { w, d } = getRotatedFootprint(def, p.rotation);
    const pos = gridCellToWorld(p.gridX, p.gridZ, w, d, gridSize);
    obstacles.push({
      id: `furn_${idx}_${p.itemId}`,
      kind: 'box',
      cx: pos.x,
      cz: pos.z,
      halfW: (w * HOUSE_TILE_SIZE) / 2 - 0.1,
      halfD: (d * HOUSE_TILE_SIZE) / 2 - 0.1,
      label: def.name,
    });
  });
  return obstacles;
}

/**
 * Builds the cutaway diorama 3D interior room matching the tier's gridSize and selected theme.
 */
export function buildHouseInteriorRoom(
  gridSize: number,
  themeId: string
): {
  roomGroup: THREE.Group;
  floorPlane: THREE.Mesh;
  gridHelper: THREE.GridHelper;
} {
  const theme = getHouseThemeDef(themeId);
  const roomGroup = new THREE.Group();
  const roomSpan = gridSize * HOUSE_TILE_SIZE;
  const halfSpan = roomSpan / 2;
  const wallHeight = 3.4;

  // Checkered floor tiles
  const tileGeo = new THREE.BoxGeometry(HOUSE_TILE_SIZE - 0.02, 0.18, HOUSE_TILE_SIZE - 0.02);
  const matA = new THREE.MeshStandardMaterial({ color: theme.floorColor, roughness: 0.72 });
  const matB = new THREE.MeshStandardMaterial({ color: theme.floorTileAlt, roughness: 0.75 });
  for (let gx = 0; gx < gridSize; gx++) {
    for (let gz = 0; gz < gridSize; gz++) {
      const tile = new THREE.Mesh(tileGeo, (gx + gz) % 2 === 0 ? matA : matB);
      const pos = gridCellToWorld(gx, gz, 1, 1, gridSize);
      tile.position.set(pos.x, -0.09, pos.z);
      tile.receiveShadow = true;
      roomGroup.add(tile);
    }
  }

  // Invisible flat raycast floor plane
  const floorPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(roomSpan, roomSpan),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  floorPlane.rotation.x = -Math.PI / 2;
  floorPlane.position.y = 0.01;
  roomGroup.add(floorPlane);

  // Subtle grid lines (visible during Decorate Mode)
  const gridHelper = new THREE.GridHelper(roomSpan, gridSize, 0xfacc15, 0x94a3b8);
  gridHelper.position.y = 0.02;
  gridHelper.visible = false;
  roomGroup.add(gridHelper);

  // Cutaway back walls (-Z north wall & -X west wall) so camera stays clear
  const wallMat = new THREE.MeshStandardMaterial({ color: theme.wallColor, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: theme.trimColor, roughness: 0.65 });

  const northWall = new THREE.Mesh(new THREE.BoxGeometry(roomSpan + 0.3, wallHeight, 0.24), wallMat);
  northWall.position.set(0, wallHeight / 2, -halfSpan - 0.12);
  northWall.receiveShadow = true;
  const northTrim = new THREE.Mesh(new THREE.BoxGeometry(roomSpan + 0.34, 0.22, 0.28), trimMat);
  northTrim.position.set(0, 0.11, -halfSpan - 0.1);
  const northTopTrim = new THREE.Mesh(new THREE.BoxGeometry(roomSpan + 0.36, 0.18, 0.3), trimMat);
  northTopTrim.position.set(0, wallHeight + 0.04, -halfSpan - 0.1);

  const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallHeight, roomSpan + 0.3), wallMat);
  westWall.position.set(-halfSpan - 0.12, wallHeight / 2, 0);
  westWall.receiveShadow = true;
  const westTrim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, roomSpan + 0.34), trimMat);
  westTrim.position.set(-halfSpan - 0.1, 0.11, 0);
  const westTopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, roomSpan + 0.36), trimMat);
  westTopTrim.position.set(-halfSpan - 0.1, wallHeight + 0.04, 0);

  roomGroup.add(northWall, northTrim, northTopTrim, westWall, westTrim, westTopTrim);

  // Sunny window on the north wall
  const winFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 0.14), trimMat);
  winFrame.position.set(0, 1.95, -halfSpan + 0.02);
  const winGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.82, 1.14),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd })
  );
  winGlass.position.set(0, 1.95, -halfSpan + 0.1);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.18, 0.06), trimMat);
  crossV.position.set(0, 1.95, -halfSpan + 0.12);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.08, 0.06), trimMat);
  crossH.position.set(0, 1.95, -halfSpan + 0.12);
  roomGroup.add(winFrame, winGlass, crossV, crossH);

  // Welcome doormat near the south entrance
  const mat = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.04, 0.65),
    new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 })
  );
  mat.position.set(0, 0.02, halfSpan - 0.45);
  roomGroup.add(mat);

  return { roomGroup, floorPlane, gridHelper };
}

/**
 * Handcrafted 3D mesh builder for all 18 house furniture items.
 * Returns the root Group and an optional lightweight animation callback (fireplace glow, aquarium fish).
 */
export function buildFurnitureMesh(itemId: string): {
  group: THREE.Group;
  animate?: (elapsed: number) => void;
} {
  const def = getFurnitureDef(itemId);
  const group = new THREE.Group();
  const primary = def?.primaryColor ?? 0x92400e;
  const accent = def?.accentColor ?? 0xfacc15;
  const pMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.65 });
  const aMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.55 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.7 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });

  let animate: ((elapsed: number) => void) | undefined;

  switch (itemId) {
    case 'furn_rug_cozy': {
      const outer = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.04, 2.2), pMat);
      outer.position.y = 0.02;
      const inner = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.045, 1.75), aMat);
      inner.position.y = 0.025;
      group.add(outer, inner);
      break;
    }

    case 'furn_bed_wooden':
    case 'furn_bed_royal': {
      const isRoyal = itemId === 'furn_bed_royal';
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.36, 2.2), pMat);
      frame.position.y = 0.28;
      frame.castShadow = true;
      const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.28, 2.02), whiteMat);
      mattress.position.y = 0.56;
      const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.2, 1.32), aMat);
      quilt.position.set(0, 0.64, 0.34);
      const pillow1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.42), whiteMat);
      pillow1.position.set(-0.46, 0.76, -0.68);
      const pillow2 = pillow1.clone();
      pillow2.position.x = 0.46;
      const headboard = new THREE.Mesh(new THREE.BoxGeometry(2.14, 1.05, 0.16), pMat);
      headboard.position.set(0, 0.78, -1.04);
      group.add(frame, mattress, quilt, pillow1, pillow2, headboard);
      if (isRoyal) {
        [
          [-0.98, -1.02],
          [0.98, -1.02],
          [-0.98, 1.02],
          [0.98, 1.02],
        ].forEach(([px, pz]) => {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.85, 8), pMat);
          post.position.set(px, 0.98, pz);
          group.add(post);
        });
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.12, 2.16), aMat);
        canopy.position.y = 1.92;
        group.add(canopy);
      }
      break;
    }

    case 'furn_sofa_cream': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.44, 0.96), pMat);
      base.position.y = 0.28;
      base.castShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.65, 0.24), pMat);
      back.position.set(0, 0.72, -0.36);
      [-0.98, 0.98].forEach((ax) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.48, 0.96), pMat);
        arm.position.set(ax, 0.56, 0);
        group.add(arm);
      });
      [-0.52, 0.52].forEach((cx) => {
        const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 0.22), aMat);
        cushion.position.set(cx, 0.68, -0.14);
        cushion.rotation.x = -0.2;
        group.add(cushion);
      });
      group.add(base, back);
      break;
    }

    case 'furn_beanbag_pink': {
      const bag = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 14), pMat);
      bag.scale.set(1.05, 0.72, 1.05);
      bag.position.y = 0.32;
      bag.castShadow = true;
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), aMat);
      top.scale.set(1.0, 0.45, 1.0);
      top.position.set(0, 0.58, -0.08);
      group.add(bag, top);
      break;
    }

    case 'furn_table_dining': {
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.96), pMat);
      top.position.y = 0.78;
      top.castShadow = true;
      [
        [-0.88, -0.36],
        [0.88, -0.36],
        [-0.88, 0.36],
        [0.88, 0.36],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.76, 0.1), pMat);
        leg.position.set(lx, 0.38, lz);
        group.add(leg);
      });
      const teapot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), aMat);
      teapot.position.set(0, 0.94, 0);
      group.add(top, teapot);
      break;
    }

    case 'furn_bookshelf': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.95, 0.58), pMat);
      body.position.y = 0.98;
      body.castShadow = true;
      group.add(body);
      const bookColors = [0xef4444, 0x3b82f6, 0x22c55e, 0xfacc15, 0xa855f7];
      [0.45, 0.98, 1.5].forEach((sy, rIdx) => {
        for (let b = 0; b < 6; b++) {
          const bk = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 0.34, 0.22),
            new THREE.MeshStandardMaterial({ color: bookColors[(b + rIdx) % bookColors.length] })
          );
          bk.position.set(-0.75 + b * 0.3, sy, 0.24);
          group.add(bk);
        }
      });
      break;
    }

    case 'furn_coffee_bar': {
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 0.85), pMat);
      counter.position.y = 0.46;
      counter.castShadow = true;
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.08, 0.92), whiteMat);
      top.position.y = 0.95;
      const machine = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.52, 0.42), darkMat);
      machine.position.set(-0.55, 1.24, -0.05);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.18, 10), aMat);
      cup.position.set(0.45, 1.08, 0.1);
      group.add(counter, top, machine, cup);
      break;
    }

    case 'furn_wardrobe_oak': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.15, 0.72), pMat);
      body.position.y = 1.08;
      body.castShadow = true;
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.9, 0.06), darkMat);
      seam.position.set(0, 1.08, 0.36);
      [-0.14, 0.14].forEach((hx) => {
        const handle = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), aMat);
        handle.position.set(hx, 1.08, 0.4);
        group.add(handle);
      });
      group.add(body, seam);
      break;
    }

    case 'furn_plant_potted': {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.4, 12), aMat);
      pot.position.y = 0.2;
      pot.castShadow = true;
      group.add(pot);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), pMat);
        leaf.scale.set(1.2, 0.38, 0.85);
        leaf.position.set(Math.cos(ang) * 0.22, 0.62 + (i % 2) * 0.16, Math.sin(ang) * 0.22);
        leaf.rotation.y = -ang;
        leaf.rotation.z = 0.35;
        group.add(leaf);
      }
      break;
    }

    case 'furn_lamp_warm': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.08, 12), aMat);
      base.position.y = 0.04;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 1.45, 8), aMat);
      pole.position.y = 0.76;
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.34, 0.42, 14),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xfacc15,
          emissiveIntensity: 0.65,
          roughness: 0.3,
        })
      );
      shade.position.y = 1.56;
      group.add(base, pole, shade);
      break;
    }

    case 'furn_fireplace': {
      const hearth = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.55, 0.78), pMat);
      hearth.position.y = 0.78;
      hearth.castShadow = true;
      const mantle = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.14, 0.88), whiteMat);
      mantle.position.y = 1.62;
      const firebox = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.72, 0.2), darkMat);
      firebox.position.set(0, 0.42, 0.34);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.56, 8),
        new THREE.MeshBasicMaterial({ color: 0xf97316 })
      );
      flame.position.set(0, 0.42, 0.42);
      const flameCore = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.34, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      flameCore.position.set(0, 0.35, 0.46);
      group.add(hearth, mantle, firebox, flame, flameCore);
      animate = (elapsed) => {
        const flick = 0.88 + Math.sin(elapsed * 14) * 0.16;
        flame.scale.set(1, flick, 1);
        flameCore.scale.set(1, 0.85 + Math.cos(elapsed * 18) * 0.18, 1);
      };
      break;
    }

    case 'furn_tv_console': {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.52, 0.68), darkMat);
      stand.position.y = 0.26;
      const tv = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.96, 0.1), darkMat);
      tv.position.set(0, 1.08, -0.08);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 0.82),
        new THREE.MeshBasicMaterial({ color: accent })
      );
      screen.position.set(0, 1.08, -0.02);
      group.add(stand, tv, screen);
      break;
    }

    case 'furn_aquarium': {
      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.68, 0.72), darkMat);
      cabinet.position.y = 0.34;
      const tank = new THREE.Mesh(
        new THREE.BoxGeometry(1.92, 0.88, 0.62),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.38,
          transparent: true,
          opacity: 0.58,
          roughness: 0.1,
        })
      );
      tank.position.y = 1.12;
      const fish1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), aMat);
      fish1.scale.set(1.5, 0.9, 0.7);
      fish1.position.set(-0.4, 1.12, 0);
      const fish2 = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      fish2.scale.set(1.4, 0.85, 0.7);
      fish2.position.set(0.35, 1.24, 0.08);
      group.add(cabinet, tank, fish1, fish2);
      animate = (elapsed) => {
        fish1.position.x = Math.sin(elapsed * 1.4) * 0.65;
        fish1.position.y = 1.1 + Math.cos(elapsed * 2.2) * 0.1;
        fish2.position.x = Math.cos(elapsed * 1.1) * 0.6;
        fish2.position.y = 1.22 + Math.sin(elapsed * 2.6) * 0.09;
      };
      break;
    }

    case 'furn_pet_bed': {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.12, 10, 20), pMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.12;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.12, 16), aMat);
      pad.position.y = 0.08;
      group.add(rim, pad);
      break;
    }

    case 'furn_cat_tower': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.95), pMat);
      base.position.y = 0.05;
      const post1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.15, 10), pMat);
      post1.position.set(-0.22, 0.62, 0);
      const midPad = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.1, 0.65), aMat);
      midPad.position.set(0.18, 0.78, 0);
      const post2 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.7, 10), pMat);
      post2.position.set(0.22, 1.15, 0);
      const topPerch = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 16), aMat);
      topPerch.position.set(0.18, 1.54, 0);
      group.add(base, post1, midPad, post2, topPerch);
      break;
    }

    case 'furn_dumbbell_rack': {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.72, 0.56), pMat);
      rack.position.y = 0.36;
      group.add(rack);
      [-0.65, 0, 0.65].forEach((dx) => {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8), whiteMat);
        bar.rotation.x = Math.PI / 2;
        bar.position.set(dx, 0.82, 0);
        [-0.18, 0.18].forEach((dz) => {
          const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 12), aMat);
          plate.rotation.x = Math.PI / 2;
          plate.position.set(dx, 0.82, dz);
          group.add(plate);
        });
        group.add(bar);
      });
      break;
    }

    case 'furn_trophy_case':
    default: {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.82, 0.92), darkMat);
      plinth.position.y = 0.41;
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.12, 0.44, 14),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xd97706,
          emissiveIntensity: 0.45,
          metalness: 0.82,
          roughness: 0.18,
        })
      );
      cup.position.y = 1.12;
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.92, 0.84),
        new THREE.MeshStandardMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.32,
          roughness: 0.1,
        })
      );
      glass.position.y = 1.28;
      group.add(plinth, cup, glass);
      animate = (elapsed) => {
        cup.rotation.y = elapsed * 1.4;
      };
      break;
    }
  }

  return { group, animate };
}
