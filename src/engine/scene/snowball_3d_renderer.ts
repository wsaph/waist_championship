/**
 * 60 FPS Full-Screen Hokkaido Ocean Snow Fort Islet Renderer (`38m × 22m`, ZERO React imports).
 *
 * Engineered to match Soccer 3v3 (`soccer_pitch_entity.ts`) smoothness & the main Hokkaido Island look:
 *  - Big `38m × 22m` Snow Fort Court perched on a volcanic-cliff snow islet surrounded by
 *    Hokkaido winter ocean, pulsing seafoam, west wooden snow bridge, coastal harbor lanterns,
 *    a cheering Giant Snowman Referee, coastal pines, and distant snowy mountain peaks
 *  - Real 3D island player characters (`buildCharacterMesh`) with full cosmetics & animations
 *  - Frame-rate-independent smooth broadcast camera follow (`1 - Math.exp(-5.4 * dt)`) —
 *    projection matrix updated ONLY on resize, never per frame!
 *  - 100% Zero-Allocation Runtime Pools:
 *      * 32-slot Projectile Pool (shared geometries & materials)
 *      * 96-particle `InstancedMesh` Burst Pool (1 GPU draw call!)
 *      * 8-slot Ground Zone Pool, 4-slot Power-Up Pool, 6-dot Aim Trail Pool
 *      * 12-slot pre-allocated DOM Combat Popup Pool + GPU `translate3d(...)` HUD pills
 *  - Adaptive quality (`devicePixelRatio <= 2`) & complete GPU cleanup via `disposeObject3D`
 */

import * as THREE from 'three';
import {
  buildCharacterMesh,
  resolveRpgAnimPatterns,
  type CharacterMeshParts,
} from '@/engine/entities/character_entity';
import {
  disposeObject3D,
  getQualityConfig,
  type QualityMode,
} from '@/engine/scene/scene_manager';
import {
  ISLAND_SNOW_GROUND_HEX,
  ROOF_SNOW_WHITE_HEX,
  setMaterialOutline,
} from '@/engine/scene/toon_art_system';
import type { PropColorMap } from '@/lib/rpg_catalog';
import {
  ALL_SNOWBALL_SLOTS,
  SNOWBALL_ARENA_H,
  SNOWBALL_ARENA_W,
  SNOWBALL_CENTER_X,
  SNOWBALL_MAX_AMMO,
  SNOWBALL_ROLES,
  getActiveTeamBounds,
  resolveSmartAim,
  type SnowballControlInput,
  type SnowballFxEvent,
  type SnowballMatchState,
  type SnowballProjectileKind,
  type SnowballSlotConfig,
  type SnowballSlotId,
} from '@/engine/physics/snowball_physics';

export const SNOWBALL_WORLD_W = 38.0;
export const SNOWBALL_WORLD_D = 22.0;
const COURT_SURFACE_Y = 0.1;

const MAX_POOLED_PROJECTILES = 32;
const MAX_BURST_PARTICLES = 96;
const MAX_POOLED_ZONES = 8;
const MAX_POOLED_POWERUPS = 4;
const MAX_POOLED_POPUPS = 12;
const AIM_DOT_COUNT = 6;

export function arenaToWorld(arenaX: number, arenaY: number): { wx: number; wz: number } {
  const wx = ((arenaX - SNOWBALL_CENTER_X) / SNOWBALL_ARENA_W) * SNOWBALL_WORLD_W;
  const wz = ((arenaY - SNOWBALL_ARENA_H * 0.5) / SNOWBALL_ARENA_H) * SNOWBALL_WORLD_D;
  return { wx, wz };
}

export function worldToArena(wx: number, wz: number): { x: number; y: number } {
  const x = SNOWBALL_CENTER_X + (wx / SNOWBALL_WORLD_W) * SNOWBALL_ARENA_W;
  const y = SNOWBALL_ARENA_H * 0.5 + (wz / SNOWBALL_WORLD_D) * SNOWBALL_ARENA_H;
  return {
    x: Math.max(0, Math.min(SNOWBALL_ARENA_W, x)),
    y: Math.max(0, Math.min(SNOWBALL_ARENA_H, y)),
  };
}

export interface SnowballAvatarAppearance {
  id: number;
  name: string;
  emoji: string;
  colorHex: string;
  bandColor?: string;
  species?: string;
  breed?: string;
  equipHat?: string;
  equipFace?: string;
  equipArmor?: string;
  equipWeapon?: string;
  equipWings?: string;
  equipAura?: string;
  propColors?: PropColorMap;
  bellyScale?: number;
  bmiBellyScale?: number;
  muscleScale?: number;
}

const FALLBACK_BOT_SPECIES: readonly { species: string; colorHex: string; emoji: string }[] = [
  { species: 'husky', colorHex: '#38bdf8', emoji: '🐺' },
  { species: 'fox', colorHex: '#f97316', emoji: '🦊' },
  { species: 'shiba', colorHex: '#f59e0b', emoji: '🐕' },
  { species: 'bunny', colorHex: '#f472b6', emoji: '🐰' },
  { species: 'panda', colorHex: '#64748b', emoji: '🐼' },
  { species: 'cat', colorHex: '#a855f7', emoji: '🐱' },
];

/**
 * Resolves full 3D island character appearances for all 6 Snowball slots:
 *  - Slots with an island `userId` (humans + friend-backed bots) preserve exact island cosmetics.
 *  - Remaining bot slots borrow unused real island friends, falling back to Hokkaido animals.
 */
export function resolveSnowballSlotAppearances(
  roster: readonly SnowballSlotConfig[],
  islandPlayers: readonly SnowballAvatarAppearance[]
): Record<SnowballSlotId, SnowballAvatarAppearance> {
  const byId = new Map<number, SnowballAvatarAppearance>();
  for (const p of islandPlayers) {
    byId.set(p.id, p);
  }

  const usedIds = new Set<number>();
  for (const slot of roster) {
    if (slot.userId > 0) {
      usedIds.add(slot.userId);
    }
  }

  const availableFriends = islandPlayers.filter((p) => !usedIds.has(p.id));
  let friendCursor = 0;

  const out = {} as Record<SnowballSlotId, SnowballAvatarAppearance>;
  for (let i = 0; i < ALL_SNOWBALL_SLOTS.length; i++) {
    const slotId = ALL_SNOWBALL_SLOTS[i];
    const slot = roster.find((r) => r.slotId === slotId);
    if (slot && slot.userId > 0) {
      const found = byId.get(slot.userId);
      if (found) {
        out[slotId] = found;
        continue;
      }
    }

    if (slot?.isBot && friendCursor < availableFriends.length) {
      const friend = availableFriends[friendCursor++];
      out[slotId] = friend;
      continue;
    }

    const fb = FALLBACK_BOT_SPECIES[i % FALLBACK_BOT_SPECIES.length];
    out[slotId] = {
      id: slot?.userId ?? 0,
      name: slot?.name ?? `บอท ${i + 1}`,
      emoji: slot?.emoji ?? fb.emoji,
      colorHex: slot?.colorHex ?? fb.colorHex,
      species: fb.species,
      equipHat: 'none',
      equipFace: 'face_none',
      equipArmor: 'armor_none',
      equipWings: 'wings_none',
      equipAura: 'aura_none',
      bellyScale: 1,
      muscleScale: 1,
    };
  }
  return out;
}

export interface Snowball3DSceneOptions {
  container: HTMLElement;
  hudOverlay: HTMLElement;
  localSlotId: SnowballSlotId | null;
  appearances: Record<SnowballSlotId, SnowballAvatarAppearance>;
  initialState: SnowballMatchState;
  qualityMode?: QualityMode;
}

export interface Snowball3DSceneController {
  renderFrame: (params: {
    state: SnowballMatchState;
    localInput: SnowballControlInput | null;
    elapsedSec: number;
    dt: number;
  }) => void;
  clientToArena: (clientX: number, clientY: number) => { x: number; y: number } | null;
  resetFx: () => void;
  dispose: () => void;
}

interface Actor3DRig {
  slotId: SnowballSlotId;
  root: THREE.Group;
  charParts: CharacterMeshParts;
  footRing: THREE.Mesh;
  ammoDots: THREE.Mesh[];
  iceCube: THREE.Mesh;
  tankShield: THREE.Mesh;
  giantBall: THREE.Mesh;
  catchRing: THREE.Mesh;
  hudEl: HTMLDivElement;
  lastHudSig: string;
  lastHudVisible: boolean;
  lastAnimMode: 'idle' | 'run' | '';
  smoothX: number;
  smoothZ: number;
}

interface Fort3DRig {
  id: string;
  group: THREE.Group;
  merlons: THREE.Mesh[];
}

interface PooledProjectileSlot {
  mesh: THREE.Mesh;
  shadow: THREE.Mesh;
}

interface PooledBurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  colorHex: number;
}

interface PooledPopupSlot {
  active: boolean;
  el: HTMLDivElement;
  wx: number;
  wy: number;
  wz: number;
  life: number;
  maxLife: number;
}

function createRoundedIsletGeometry(
  width: number,
  depth: number,
  height: number,
  cornerRadius: number
): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const r = Math.min(cornerRadius, hw - 0.5, hd - 0.5);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.5,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, -0.14, 0);
  return geo;
}

export function createSnowball3DArenaScene(
  opts: Snowball3DSceneOptions
): Snowball3DSceneController {
  const { container, hudOverlay, localSlotId, appearances, initialState } = opts;
  container.innerHTML = '';
  hudOverlay.innerHTML = '';

  const qCfg = getQualityConfig(opts.qualityMode ?? 'auto');
  let disposed = false;

  let viewW = Math.max(320, container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280));
  let viewH = Math.max(220, container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8bc6ec);
  scene.fog = new THREE.FogExp2(0x9bd2f2, 0.0042);

  // Responsive Broadcast Camera Profile (computed ONLY on init & resize — NEVER per-frame!)
  const camera = new THREE.PerspectiveCamera(42, viewW / viewH, 0.1, 220);
  let camHeightY = 17.8;
  let camOffsetZ = 22.8;
  let camMaxTrackX = 7.4;

  const updateCameraProfile = (w: number, h: number) => {
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    if (aspect < 0.9) {
      camera.fov = 54;
      camHeightY = 23.5;
      camOffsetZ = 28.5;
      camMaxTrackX = 5.5;
    } else if (aspect < 1.45) {
      camera.fov = 45;
      camHeightY = 19.2;
      camOffsetZ = 24.4;
      camMaxTrackX = 6.8;
    } else {
      camera.fov = 40;
      camHeightY = 17.2;
      camOffsetZ = 22.2;
      camMaxTrackX = 7.8;
    }
    camera.updateProjectionMatrix();
  };
  updateCameraProfile(viewW, viewH);

  const camCurrentLook = new THREE.Vector3(0, 0.3, 0.2);
  camera.position.set(0, camHeightY, camOffsetZ);
  camera.lookAt(camCurrentLook);
  camera.updateMatrixWorld();

  // Cap DPR <= 2 matching Soccer 3v3 & AGENTS.md performance rules
  const renderer = new THREE.WebGLRenderer({
    antialias: qCfg.tier !== 'lite',
    powerPreference: 'high-performance',
  });
  renderer.setSize(viewW, viewH);
  renderer.setPixelRatio(
    Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2)
  );
  renderer.shadowMap.enabled = qCfg.tier !== 'lite';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.userSelect = 'none';
  container.appendChild(renderer.domElement);

  // Crisp Hokkaido Sunlight + Cool Rim Lighting
  scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x1e3a5f, 1.12));
  const sun = new THREE.DirectionalLight(0xfffbeb, 1.35);
  sun.position.set(12, 30, 18);
  if (qCfg.tier !== 'lite') {
    sun.castShadow = true;
    const smSize = qCfg.tier === 'high' ? 1024 : 512;
    sun.shadow.mapSize.set(smSize, smSize);
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 70;
  }
  scene.add(sun);

  // =========================================================================
  // 1. Big 38m × 22m Hokkaido Ocean Snow Fort Islet (Matches Main Island Theme!)
  // =========================================================================
  const halfW = SNOWBALL_WORLD_W * 0.5; // 19.0m
  const halfD = SNOWBALL_WORLD_D * 0.5; // 11.0m
  const oceanLevelY = -2.1;

  const snowBaseMat = new THREE.MeshStandardMaterial({
    color: ISLAND_SNOW_GROUND_HEX,
    roughness: 0.78,
  });
  setMaterialOutline(snowBaseMat, false);

  const snowBlockMat = new THREE.MeshStandardMaterial({
    color: ROOF_SNOW_WHITE_HEX,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.14,
    roughness: 0.58,
  });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.85 });
  const woodDeckMat = new THREE.MeshStandardMaterial({ color: 0xb67b4b, roughness: 0.78 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.42,
    roughness: 0.3,
  });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffe8a3,
    emissive: 0xffbe55,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });

  // Expansive Hokkaido Winter Ocean surrounding the entire Snow Fort Islet!
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x166494,
    emissive: 0x0b395c,
    emissiveIntensity: 0.28,
    roughness: 0.24,
    metalness: 0.12,
  });
  const oceanPlane = new THREE.Mesh(new THREE.PlaneGeometry(280, 260), oceanMat);
  oceanPlane.rotation.x = -Math.PI / 2;
  oceanPlane.position.y = oceanLevelY;
  scene.add(oceanPlane);

  // Soft pulsing coastal seafoam halo around the islet
  const seafoamMat = new THREE.MeshBasicMaterial({
    color: 0xd8f3ff,
    transparent: true,
    opacity: 0.42,
  });
  const seafoamRing = new THREE.Mesh(
    createRoundedIsletGeometry(SNOWBALL_WORLD_W + 9.2, SNOWBALL_WORLD_D + 9.2, 0.08, 8.2),
    seafoamMat
  );
  seafoamRing.position.set(0, oceanLevelY + 0.08, 0);
  scene.add(seafoamRing);

  // Rounded Volcanic Rock Cliff Skirt dropping cleanly into the ocean
  const cliffSkirt = new THREE.Mesh(
    createRoundedIsletGeometry(SNOWBALL_WORLD_W + 6.4, SNOWBALL_WORLD_D + 6.4, 3.2, 7.2),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 })
  );
  cliffSkirt.position.set(0, -0.45, 0);
  scene.add(cliffSkirt);

  // Rounded Snow Plateau of the East Snow Fort Islet (flush at Y = 0.06)
  const snowCourtBase = new THREE.Mesh(
    createRoundedIsletGeometry(SNOWBALL_WORLD_W + 7.2, SNOWBALL_WORLD_D + 7.2, 0.56, 7.6),
    snowBaseMat
  );
  snowCourtBase.position.set(0, 0.06, 0);
  snowCourtBase.receiveShadow = true;
  scene.add(snowCourtBase);

  // Blue Half & Red Half frost surfaces
  const blueHalf = new THREE.Mesh(
    new THREE.BoxGeometry(halfW - 0.12, 0.04, SNOWBALL_WORLD_D - 0.2),
    new THREE.MeshStandardMaterial({ color: 0xd9effd, roughness: 0.74 })
  );
  blueHalf.position.set(-halfW * 0.5, 0.09, 0);
  blueHalf.receiveShadow = true;

  const redHalf = new THREE.Mesh(
    new THREE.BoxGeometry(halfW - 0.12, 0.04, SNOWBALL_WORLD_D - 0.2),
    new THREE.MeshStandardMaterial({ color: 0xfde2e7, roughness: 0.74 })
  );
  redHalf.position.set(halfW * 0.5, 0.09, 0);
  redHalf.receiveShadow = true;
  scene.add(blueHalf, redHalf);

  // Crisp White Outer Court Boundary Lines + Golden Dodgeball Center Line
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const sz of [-halfD, halfD]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(SNOWBALL_WORLD_W + 0.18, 0.03, 0.16), lineMat);
    edge.position.set(0, 0.115, sz);
    scene.add(edge);
  }
  for (const sx of [-halfW, halfW]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, SNOWBALL_WORLD_D + 0.18), lineMat);
    end.position.set(sx, 0.115, 0);
    scene.add(end);
  }
  for (let i = -8; i <= 8; i++) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.86), goldMat);
    dash.position.set(0, 0.118, i * 1.28);
    scene.add(dash);
  }
  const centerRing = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.08, 8, 32), goldMat);
  centerRing.rotation.x = Math.PI / 2;
  centerRing.position.set(0, 0.12, 0);
  scene.add(centerRing);

  // Scenic Wooden Snow Bridge protruding west (-X) toward the Main Hokkaido Island!
  const bridgeLen = 18;
  const bridgeX = -halfW - 3.2 - bridgeLen * 0.5;
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 0.26, 5.4), woodDeckMat);
  bridgeDeck.position.set(bridgeX, -0.08, 0);
  scene.add(bridgeDeck);
  for (const bz of [-2.45, 2.45]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 0.16, 0.18), woodDarkMat);
    rail.position.set(bridgeX, 0.95, bz);
    const railSnow = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen, 0.09, 0.22), snowBlockMat);
    railSnow.position.set(bridgeX, 1.06, bz);
    scene.add(rail, railSnow);
    for (const pxOff of [-6.0, 0.0, 6.0]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 6), woodDarkMat);
      piling.position.set(bridgeX + pxOff, -0.85, bz);
      scene.add(piling);
    }
  }

  // Coastal Harbor Lantern Posts framing the snowy shoreline
  const lanternCoords: ReadonlyArray<[number, number]> = [
    [-halfW - 1.8, -halfD - 1.5],
    [halfW + 1.8, -halfD - 1.5],
    [-halfW - 1.8, halfD + 1.5],
    [halfW + 1.8, halfD + 1.5],
    [-8.5, -halfD - 2.1],
    [8.5, -halfD - 2.1],
  ];
  for (const [lx, lz] of lanternCoords) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 2.4, 7), woodDarkMat);
    post.position.set(lx, 1.2, lz);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), lanternGlassMat);
    bulb.position.set(lx, 2.48, lz);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.25, 7), snowBlockMat);
    cap.position.set(lx, 2.78, lz);
    scene.add(post, bulb, cap);
  }

  // Giant Jolly Snowman Referee cheering on the North Coastal Rim!
  const snowmanRefGroup = new THREE.Group();
  snowmanRefGroup.position.set(0, 0.1, -halfD - 2.2);
  const smRedMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5 });
  const smCoalMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
  const smBase = new THREE.Mesh(new THREE.SphereGeometry(1.35, 14, 12), snowBlockMat);
  smBase.position.y = 1.15;
  const smMid = new THREE.Mesh(new THREE.SphereGeometry(0.96, 14, 12), snowBlockMat);
  smMid.position.y = 2.75;
  const smHead = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), snowBlockMat);
  smHead.position.y = 4.05;
  const smScarf = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.16, 8, 16), smRedMat);
  smScarf.rotation.x = Math.PI / 2;
  smScarf.position.y = 3.46;
  const smCarrot = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.65, 8),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 })
  );
  smCarrot.rotation.x = Math.PI / 2;
  smCarrot.position.set(0, 4.06, 0.8);
  const smHatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.12, 12), smCoalMat);
  smHatBrim.position.y = 4.66;
  const smHatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.6, 0.76, 12), smCoalMat);
  smHatTop.position.y = 5.06;
  snowmanRefGroup.add(smBase, smMid, smHead, smScarf, smCarrot, smHatBrim, smHatTop);
  scene.add(snowmanRefGroup);

  // Framing Coastal Snow Pines & Distant Offshore Snow Islets + Hokkaido Peaks across the Sea!
  const pineGreenA = new THREE.MeshStandardMaterial({ color: 0x1b4f56, roughness: 0.82 });
  const pineGreenB = new THREE.MeshStandardMaterial({ color: 0x256c70, roughness: 0.82 });
  const pineCorners: ReadonlyArray<[number, number, number]> = [
    [-halfW - 2.2, -halfD - 1.2, 1.15],
    [halfW + 2.2, -halfD - 1.2, 1.15],
    [-14.5, -halfD - 2.3, 0.95],
    [14.5, -halfD - 2.3, 0.95],
    [halfW + 2.4, 6.2, 1.0],
  ];
  for (const [px, pz, psc] of pineCorners) {
    const pg = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.0, 6), woodDarkMat);
    trunk.position.y = 0.5;
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.3, 7), pineGreenA);
    c1.position.y = 1.85;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.92, 1.75, 7), pineGreenB);
    c2.position.y = 3.0;
    const cSnow = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.88, 7), snowBlockMat);
    cSnow.position.y = 3.62;
    pg.add(trunk, c1, c2, cSnow);
    pg.position.set(px, 0.05, pz);
    pg.scale.setScalar(psc);
    scene.add(pg);
  }

  // Distant Offshore Hokkaido Snow Mountains across the winter bay
  const mtnMat = new THREE.MeshBasicMaterial({ color: 0x5c8db5 });
  const mtnCapMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
  const distantPeaks: ReadonlyArray<[number, number, number]> = [
    [-46, -54, 18],
    [-18, -62, 24],
    [14, -58, 21],
    [45, -52, 17],
  ];
  for (const [mx, mz, mh] of distantPeaks) {
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(mh * 1.1, mh, 6), mtnMat);
    mtn.position.set(mx, oceanLevelY + mh * 0.45, mz);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(mh * 0.36, mh * 0.34, 6), mtnCapMat);
    cap.position.set(mx, oceanLevelY + mh * 0.82, mz);
    scene.add(mtn, cap);
  }

  const dummyObj = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // Sudden Death shrinking frost boundary
  const sdBorderLine = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 0.18, 1)),
    new THREE.LineBasicMaterial({ color: 0xf43f5e })
  );
  sdBorderLine.visible = false;
  scene.add(sdBorderLine);

  // Ambient falling snowflakes (deterministic wrap, zero Math.random in hot loop!)
  const flakeCount = qCfg.tier === 'lite' ? 40 : 85;
  const flakePos = new Float32Array(flakeCount * 3);
  for (let i = 0; i < flakeCount; i++) {
    flakePos[i * 3] = ((i * 7.13) % 44) - 22;
    flakePos[i * 3 + 1] = ((i * 2.91) % 16) + 0.5;
    flakePos[i * 3 + 2] = ((i * 5.37) % 28) - 14;
  }
  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
  const flakePoints = new THREE.Points(
    flakeGeo,
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.22, transparent: true, opacity: 0.72 })
  );
  scene.add(flakePoints);

  // =========================================================================
  // 2. Breakable 3D Snow Forts (4 Forts synced to physics)
  // =========================================================================
  const fortRigs = new Map<string, Fort3DRig>();
  const blueTrimMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 });
  const redTrimMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 });

  for (const f of initialState.forts) {
    const fg = new THREE.Group();
    const { wx, wz } = arenaToWorld(f.x, f.y);
    fg.position.set(wx, COURT_SURFACE_Y, wz);
    const fw = ((f.halfW * 2) / SNOWBALL_ARENA_W) * SNOWBALL_WORLD_W * 1.15;
    const fd = ((f.halfH * 2) / SNOWBALL_ARENA_H) * SNOWBALL_WORLD_D;

    const wall = new THREE.Mesh(new THREE.BoxGeometry(fw, 1.25, fd), snowBlockMat);
    wall.position.y = 0.62;
    wall.castShadow = qCfg.tier !== 'lite';
    wall.receiveShadow = true;
    fg.add(wall);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(fw + 0.08, 0.24, fd + 0.06),
      f.team === 'blue' ? blueTrimMat : redTrimMat
    );
    trim.position.y = 0.66;
    fg.add(trim);

    const merlons: THREE.Mesh[] = [];
    for (const mOff of [-0.32, 0, 0.32]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.04, 0.42, fd * 0.24), snowBlockMat);
      m.position.set(0, 1.42, mOff * fd);
      m.castShadow = qCfg.tier !== 'lite';
      fg.add(m);
      merlons.push(m);
    }

    scene.add(fg);
    fortRigs.set(f.id, { id: f.id, group: fg, merlons });
  }

  // =========================================================================
  // 3. Real 3D Island Player Characters (`buildCharacterMesh`)
  // =========================================================================
  const actorRigs = new Map<SnowballSlotId, Actor3DRig>();

  const iceCubeMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x0284c7,
    emissiveIntensity: 0.28,
    transparent: true,
    opacity: 0.54,
    roughness: 0.15,
  });
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x7dd3fc,
    emissiveIntensity: 0.72,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
  });
  const sharedAmmoGeo = new THREE.SphereGeometry(0.16, 8, 6);
  const sharedAmmoMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sharedIceCubeGeo = new THREE.BoxGeometry(1.9, 2.45, 1.9);
  const sharedTankShieldGeo = new THREE.CylinderGeometry(1.42, 1.42, 1.95, 16, 1, true, -0.95, 1.9);
  const sharedGiantHudGeo = new THREE.SphereGeometry(0.5, 12, 10);
  const sharedCatchRingGeo = new THREE.RingGeometry(0.95, 1.28, 20);
  const sharedCatchRingMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });

  initialState.players.forEach((actor, idx) => {
    const av = appearances[actor.slotId];
    const isLocal = actor.slotId === localSlotId;
    const teamHex = actor.team === 'blue' ? '#38bdf8' : '#fb7185';
    const root = new THREE.Group();
    const { wx, wz } = arenaToWorld(actor.x, actor.y);
    root.position.set(wx, COURT_SURFACE_Y, wz);

    const charParts = buildCharacterMesh({
      colorHex: av?.colorHex || actor.colorHex || teamHex,
      accessory: 'headband',
      bandColor: teamHex,
      bellyScale: av?.bellyScale ?? 1,
      muscleScale: av?.muscleScale ?? 1,
      showDumbbells: false,
      species: av?.breed || av?.species || 'bunny',
      equipHat: av?.equipHat || 'none',
      equipFace: av?.equipFace || 'face_none',
      equipArmor: av?.equipArmor || 'armor_none',
      equipWeapon: 'weapon_none',
      equipWings: av?.equipWings || 'wings_none',
      equipAura: av?.equipAura || 'aura_none',
      equipMount: 'mount_none',
      propColors: av?.propColors,
      animMode: 'idle',
      animSeed: idx * 1.4,
    });
    const baseScale = actor.role === 'tank' ? 0.96 : 0.88;
    charParts.rootGroup.scale.setScalar(baseScale);
    root.add(charParts.rootGroup);

    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(isLocal ? 0.86 : 0.7, isLocal ? 1.12 : 0.88, 24),
      new THREE.MeshBasicMaterial({
        color: isLocal ? 0xfacc15 : actor.team === 'blue' ? 0x38bdf8 : 0xfb7185,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isLocal ? 0.96 : 0.76,
      })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.03;
    root.add(footRing);

    const ammoDots: THREE.Mesh[] = [];
    if (isLocal) {
      for (let a = 0; a < SNOWBALL_MAX_AMMO; a++) {
        const dot = new THREE.Mesh(sharedAmmoGeo, sharedAmmoMat);
        dot.position.set((a - 1) * 0.42, 0.18, 1.18);
        root.add(dot);
        ammoDots.push(dot);
      }
    }

    const iceCube = new THREE.Mesh(sharedIceCubeGeo, iceCubeMat);
    iceCube.position.y = 1.22;
    iceCube.visible = false;
    root.add(iceCube);

    const tankShield = new THREE.Mesh(sharedTankShieldGeo, shieldMat);
    tankShield.position.y = 1.02;
    tankShield.rotation.y = Math.PI / 2;
    tankShield.visible = false;
    root.add(tankShield);

    const giantBall = new THREE.Mesh(sharedGiantHudGeo, snowBlockMat);
    giantBall.position.y = 3.0;
    giantBall.visible = false;
    root.add(giantBall);

    const catchRing = new THREE.Mesh(sharedCatchRingGeo, sharedCatchRingMat);
    catchRing.rotation.x = -Math.PI / 2;
    catchRing.position.y = 0.2;
    catchRing.visible = false;
    root.add(catchRing);

    scene.add(root);

    // GPU-Composited Zero-Reflow HTML HUD Pill (`translate3d`)
    const hudEl = document.createElement('div');
    hudEl.style.position = 'absolute';
    hudEl.style.left = '0';
    hudEl.style.top = '0';
    hudEl.style.pointerEvents = 'none';
    hudEl.style.willChange = 'transform';
    hudOverlay.appendChild(hudEl);

    actorRigs.set(actor.slotId, {
      slotId: actor.slotId,
      root,
      charParts,
      footRing,
      ammoDots,
      iceCube,
      tankShield,
      giantBall,
      catchRing,
      hudEl,
      lastHudSig: '',
      lastHudVisible: true,
      lastAnimMode: '',
      smoothX: wx,
      smoothZ: wz,
    });
  });

  // =========================================================================
  // 4. ZERO-ALLOCATION POOLS (Aim Dots, Projectiles, Zones, Power-Ups, Instanced Bursts, Popups!)
  // =========================================================================

  // 4A. 6-Dot 3D Ground Aim-Trail Pool + Reticle (zero `computeLineDistances()`!)
  const aimDotGeo = new THREE.SphereGeometry(0.14, 6, 6);
  const aimDotMatGold = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85 });
  const aimDotMatSky = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });
  const aimDots: THREE.Mesh[] = Array.from({ length: AIM_DOT_COUNT }, () => {
    const m = new THREE.Mesh(aimDotGeo, aimDotMatSky);
    m.visible = false;
    scene.add(m);
    return m;
  });

  const reticleMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.76, 22),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    })
  );
  reticleMesh.rotation.x = -Math.PI / 2;
  reticleMesh.position.y = COURT_SURFACE_Y + 0.06;
  reticleMesh.visible = false;
  scene.add(reticleMesh);

  // 4B. Shared Projectile Geometries & Materials + 32-Slot Reusable Pool
  const projGeos: Record<SnowballProjectileKind, THREE.BufferGeometry> = {
    normal: new THREE.SphereGeometry(0.32, 10, 8),
    charged: new THREE.SphereGeometry(0.45, 10, 8),
    counter: new THREE.SphereGeometry(0.45, 10, 8),
    piercing_icicle: (() => {
      const g = new THREE.ConeGeometry(0.28, 1.5, 7);
      g.rotateZ(-Math.PI / 2);
      return g;
    })(),
    blizzard_orb: new THREE.SphereGeometry(0.36, 10, 8),
    curve_snowball: new THREE.SphereGeometry(0.33, 10, 8),
    giant_snowball: new THREE.SphereGeometry(0.76, 12, 10),
    cocoa_flask: new THREE.CylinderGeometry(0.3, 0.25, 0.52, 8),
  };

  const projMats = {
    normalBlue: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.22,
      roughness: 0.32,
    }),
    normalRed: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfb7185,
      emissiveIntensity: 0.22,
      roughness: 0.32,
    }),
    charged: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }),
    counter: new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.72,
      roughness: 0.2,
    }),
    piercing_icicle: new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.2,
    }),
    blizzard_orb: new THREE.MeshStandardMaterial({
      color: 0xe9d5ff,
      emissive: 0x9333ea,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    }),
    curve_snowball: new THREE.MeshStandardMaterial({
      color: 0xffe4e6,
      emissive: 0xe11d48,
      emissiveIntensity: 0.5,
      roughness: 0.3,
    }),
    giant_snowball: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.38,
      roughness: 0.35,
    }),
    cocoa_flask: new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x34d399,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    }),
  };

  const shadowGeo = new THREE.CircleGeometry(0.4, 10);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.28,
  });

  const projPool: PooledProjectileSlot[] = Array.from({ length: MAX_POOLED_PROJECTILES }, () => {
    const mesh = new THREE.Mesh(projGeos.normal, projMats.normalBlue);
    mesh.castShadow = qCfg.tier !== 'lite';
    mesh.visible = false;
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = COURT_SURFACE_Y + 0.04;
    shadow.visible = false;
    scene.add(mesh, shadow);
    return { mesh, shadow };
  });

  // 4C. Ground Zone Pool (8 slots)
  const zoneGeo = new THREE.CircleGeometry(1, 24);
  const zonePool = Array.from({ length: MAX_POOLED_ZONES }, () => {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(zoneGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = COURT_SURFACE_Y + 0.05;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, mat };
  });

  // 4D. Power-Up Pool (4 slots)
  const puOrbGeo = new THREE.OctahedronGeometry(0.55, 1);
  const puRingGeo = new THREE.RingGeometry(0.62, 0.85, 18);
  const puRingMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.82,
  });
  const puPool = Array.from({ length: MAX_POOLED_POWERUPS }, () => {
    const group = new THREE.Group();
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });
    const orb = new THREE.Mesh(puOrbGeo, orbMat);
    const ring = new THREE.Mesh(puRingGeo, puRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(orb, ring);
    group.visible = false;
    scene.add(group);
    return { group, orb, orbMat };
  });

  // 4E. Single-Draw-Call InstancedMesh Burst Particles (96 slots!)
  const burstInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.18, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    MAX_BURST_PARTICLES
  );
  burstInst.frustumCulled = false;
  const burstPool: PooledBurstParticle[] = Array.from({ length: MAX_BURST_PARTICLES }, (_, idx) => {
    dummyObj.position.set(0, -50, 0);
    dummyObj.scale.setScalar(0);
    dummyObj.updateMatrix();
    burstInst.setMatrixAt(idx, dummyObj.matrix);
    tmpColor.setHex(0xffffff);
    burstInst.setColorAt(idx, tmpColor);
    return {
      active: false,
      x: 0,
      y: -50,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.45,
      colorHex: 0xffffff,
    };
  });
  burstInst.instanceMatrix.needsUpdate = true;
  if (burstInst.instanceColor) burstInst.instanceColor.needsUpdate = true;
  scene.add(burstInst);
  let burstCursor = 0;

  // 4F. 12-Slot Reusable Floating Combat Popup DOM Pool (ZERO createElement mid-match!)
  const popupPool: PooledPopupSlot[] = Array.from({ length: MAX_POOLED_POPUPS }, () => {
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.left = '0';
    el.style.top = '0';
    el.style.pointerEvents = 'none';
    el.style.fontWeight = '900';
    el.style.fontSize = '16px';
    el.style.textShadow = '0 2px 6px rgba(0,0,0,0.92), 0 0 2px #0f172a';
    el.style.whiteSpace = 'nowrap';
    el.style.zIndex = '15';
    el.style.opacity = '0';
    el.style.willChange = 'transform, opacity';
    hudOverlay.appendChild(el);
    return { active: false, el, wx: 0, wy: 0, wz: 0, life: 0, maxLife: 1.0 };
  });
  let popupCursor = 0;

  // Phase Overlay Banner (Countdown / Round Over / Sudden Death)
  const bannerEl = document.createElement('div');
  bannerEl.style.position = 'absolute';
  bannerEl.style.left = '50%';
  bannerEl.style.top = '18%';
  bannerEl.style.transform = 'translateX(-50%)';
  bannerEl.style.pointerEvents = 'none';
  bannerEl.style.zIndex = '20';
  hudOverlay.appendChild(bannerEl);
  let lastBannerSig = '';

  let lastConsumedFxSeq = 0;
  let shakeTimer = 0;
  let shakeIntensity = 0;
  let crowdExcitement = 0;

  const spawnBurst = (wx: number, wz: number, count: number, colorHex: number, lift = 5.8) => {
    const cap = qCfg.tier === 'lite' ? Math.ceil(count * 0.5) : count;
    for (let i = 0; i < cap; i++) {
      const slot = burstPool[burstCursor];
      burstCursor = (burstCursor + 1) % MAX_BURST_PARTICLES;
      const ang = (Math.PI * 2 * i) / cap + (burstCursor % 5) * 0.14;
      const spd = 2.8 + ((burstCursor * 7) % 5) * 0.9;
      slot.active = true;
      slot.x = wx;
      slot.y = 0.85;
      slot.z = wz;
      slot.vx = Math.cos(ang) * spd;
      slot.vy = lift * (0.7 + ((burstCursor * 3) % 4) * 0.14);
      slot.vz = Math.sin(ang) * spd;
      slot.life = 0.44;
      slot.maxLife = 0.44;
      slot.colorHex = colorHex;
      tmpColor.setHex(colorHex);
      burstInst.setColorAt(burstCursor === 0 ? MAX_BURST_PARTICLES - 1 : burstCursor - 1, tmpColor);
    }
    if (burstInst.instanceColor) burstInst.instanceColor.needsUpdate = true;
  };

  const spawnPopup = (wx: number, wz: number, text: string, color: string) => {
    const slot = popupPool[popupCursor];
    popupCursor = (popupCursor + 1) % MAX_POOLED_POPUPS;
    slot.active = true;
    slot.wx = wx;
    slot.wy = 2.55;
    slot.wz = wz;
    slot.life = 0.95;
    slot.maxLife = 0.95;
    slot.el.textContent = text;
    slot.el.style.color = color;
    slot.el.style.opacity = '1';
  };

  const ingestEvents = (events: readonly SnowballFxEvent[]) => {
    if (events.length === 0) return;
    if (events[events.length - 1].seq < lastConsumedFxSeq) {
      lastConsumedFxSeq = 0;
    }
    for (const ev of events) {
      if (ev.seq <= lastConsumedFxSeq) continue;
      lastConsumedFxSeq = ev.seq;
      const { wx, wz } = arenaToWorld(ev.x, ev.y);

      if (ev.label) {
        let color = '#ffffff';
        if (ev.kind === 'catch' || ev.kind === 'reflect' || ev.kind === 'powerup') color = '#fde047';
        else if (ev.kind === 'heal' || ev.kind === 'revive') color = '#6ee7b7';
        else if (ev.kind === 'ko' || ev.kind === 'hit' || ev.kind === 'sudden_death') color = '#fda4af';
        spawnPopup(wx, wz, ev.label, color);
      }

      if (ev.kind === 'hit' || ev.kind === 'fort_hit' || ev.kind === 'fort_break') {
        spawnBurst(wx, wz, ev.kind === 'fort_break' ? 14 : 8, 0xe0f2fe);
        if (ev.kind === 'fort_break' || (ev.value && ev.value >= 2)) {
          shakeTimer = Math.max(shakeTimer, 0.22);
          shakeIntensity = Math.max(shakeIntensity, 0.36);
        }
      } else if (ev.kind === 'ko') {
        spawnBurst(wx, wz, 16, 0x7dd3fc, 7.0);
        shakeTimer = 0.28;
        shakeIntensity = 0.45;
        crowdExcitement = 1.0;
      } else if (ev.kind === 'catch' || ev.kind === 'reflect') {
        spawnBurst(wx, wz, 12, 0xfde047, 4.8);
        shakeTimer = Math.max(shakeTimer, 0.18);
        shakeIntensity = Math.max(shakeIntensity, 0.28);
        crowdExcitement = Math.max(crowdExcitement, 0.7);
      } else if (ev.kind === 'revive' || ev.kind === 'heal') {
        spawnBurst(wx, wz, 12, 0x34d399, 6.2);
      } else if (ev.kind === 'aoe_frost') {
        spawnBurst(wx, wz, 12, 0xc084fc, 4.5);
      } else if (ev.kind === 'round_win') {
        crowdExcitement = 1.2;
      }
    }
  };

  // Resize listener (updates projection matrix ONLY when viewport actually changes!)
  const handleResize = () => {
    if (disposed) return;
    const nw = Math.max(200, container.clientWidth || window.innerWidth);
    const nh = Math.max(160, container.clientHeight || window.innerHeight);
    if (nw !== viewW || nh !== viewH) {
      viewW = nw;
      viewH = nh;
      renderer.setSize(nw, nh);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      updateCameraProfile(nw, nh);
    }
  };
  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
  resizeObserver?.observe(container);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', handleResize);
  }

  // Raycaster for exact 3D Hybrid Aim
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -COURT_SURFACE_Y);
  const rayHitPt = new THREE.Vector3();
  const projVec = new THREE.Vector3();

  const projectToHud = (
    wx: number,
    wy: number,
    wz: number
  ): { sx: number; sy: number; visible: boolean } => {
    projVec.set(wx, wy, wz);
    projVec.project(camera);
    if (projVec.z > 1) return { sx: -999, sy: -999, visible: false };
    return {
      sx: (projVec.x * 0.5 + 0.5) * viewW,
      sy: (-projVec.y * 0.5 + 0.5) * viewH,
      visible: true,
    };
  };

  return {
    clientToArena: (clientX: number, clientY: number) => {
      if (disposed) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      if (!raycaster.ray.intersectPlane(groundPlane, rayHitPt)) return null;
      return worldToArena(rayHitPt.x, rayHitPt.z);
    },

    resetFx: () => {
      lastConsumedFxSeq = 0;
      shakeTimer = 0;
      shakeIntensity = 0;
      crowdExcitement = 0;
      for (let i = 0; i < MAX_BURST_PARTICLES; i++) {
        burstPool[i].active = false;
        dummyObj.position.set(0, -50, 0);
        dummyObj.scale.setScalar(0);
        dummyObj.updateMatrix();
        burstInst.setMatrixAt(i, dummyObj.matrix);
      }
      burstInst.instanceMatrix.needsUpdate = true;
      for (const pop of popupPool) {
        pop.active = false;
        pop.el.style.opacity = '0';
      }
    },

    renderFrame: ({ state, localInput, elapsedSec, dt }) => {
      if (disposed) return;
      const safeDt = Math.max(0.001, Math.min(0.05, dt));
      ingestEvents(state.events);

      // 1. Gentle Coastal Ocean Seafoam Pulse & Cheering Giant Snowman Referee!
      if (crowdExcitement > 0) crowdExcitement = Math.max(0, crowdExcitement - safeDt * 0.6);
      const seaPulse = 1 + Math.sin(elapsedSec * 1.9) * 0.015;
      seafoamRing.scale.set(seaPulse, 1, seaPulse);
      seafoamMat.opacity = 0.34 + 0.12 * Math.sin(elapsedSec * 1.9);
      const smFreq = crowdExcitement > 0.05 ? 12 : 2.2;
      const smAmp = crowdExcitement > 0.05 ? 0.34 : 0.08;
      snowmanRefGroup.position.y = 0.1 + Math.abs(Math.sin(elapsedSec * smFreq)) * smAmp;
      snowmanRefGroup.rotation.y = Math.sin(elapsedSec * 1.1) * 0.18;

      // 2. Smooth Frame-Rate-Independent Broadcast Camera Follow (zero projection-matrix churn!)
      const meActor = localSlotId ? state.players.find((p) => p.slotId === localSlotId) : null;
      const focusW = meActor ? arenaToWorld(meActor.x, meActor.y) : { wx: 0, wz: 0 };
      const desiredCamX = Math.max(-camMaxTrackX, Math.min(camMaxTrackX, focusW.wx * 0.36));
      const desiredCamZ = camOffsetZ + Math.max(-2.4, Math.min(2.6, focusW.wz * 0.22));
      const camPosT = 1 - Math.exp(-5.4 * safeDt);
      const camLookT = 1 - Math.exp(-6.9 * safeDt);

      let shakeX = 0;
      let shakeY = 0;
      if (shakeTimer > 0) {
        shakeTimer = Math.max(0, shakeTimer - safeDt);
        const mag = shakeIntensity * (shakeTimer / 0.28);
        shakeX = Math.sin(elapsedSec * 92) * mag;
        shakeY = Math.cos(elapsedSec * 77) * mag * 0.6;
      }

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, desiredCamX, camPosT) + shakeX;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, camHeightY, camPosT) + shakeY;
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, desiredCamZ, camPosT);

      camCurrentLook.x = THREE.MathUtils.lerp(camCurrentLook.x, desiredCamX * 0.82, camLookT);
      camCurrentLook.z = THREE.MathUtils.lerp(
        camCurrentLook.z,
        Math.max(-3.0, Math.min(3.0, focusW.wz * 0.25)),
        camLookT
      );
      camera.lookAt(camCurrentLook);
      camera.updateMatrixWorld();

      // 3. Ambient Falling Snowflakes (deterministic wrap)
      const posAttr = flakeGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < flakeCount; i++) {
        let fy = posAttr.getY(i) - safeDt * 2.4;
        let fx = posAttr.getX(i) + Math.sin(elapsedSec + i) * safeDt * 0.4;
        if (fy < 0.1) {
          fy = 15.5;
          fx = ((i * 7.13 + elapsedSec) % 44) - 22;
        }
        posAttr.setXYZ(i, fx, fy, posAttr.getZ(i));
      }
      posAttr.needsUpdate = true;

      // 4. Sudden Death Border
      if (state.phase === 'sudden_death') {
        const bBlue = getActiveTeamBounds('blue', state.suddenDeathElapsed);
        const bRed = getActiveTeamBounds('red', state.suddenDeathElapsed);
        const minW = arenaToWorld(bBlue.minX, bBlue.minY);
        const maxW = arenaToWorld(bRed.maxX, bRed.maxY);
        sdBorderLine.visible = true;
        sdBorderLine.position.set(
          (minW.wx + maxW.wx) * 0.5,
          COURT_SURFACE_Y + 0.14,
          (minW.wz + maxW.wz) * 0.5
        );
        sdBorderLine.scale.set(
          Math.max(1, maxW.wx - minW.wx),
          1,
          Math.max(1, maxW.wz - minW.wz)
        );
      } else {
        sdBorderLine.visible = false;
      }

      // 5. Sync 4 Breakable Snow Forts
      for (const f of state.forts) {
        const rig = fortRigs.get(f.id);
        if (!rig) continue;
        rig.group.visible = f.hp > 0;
        if (f.hp > 0) {
          const hpRatio = f.hp / f.maxHp;
          rig.group.scale.set(1, 0.55 + hpRatio * 0.45, 1);
          rig.merlons[0].visible = f.hp >= 2;
          rig.merlons[2].visible = f.hp >= 3;
          rig.group.rotation.z = f.hitFlashTimer > 0 ? Math.sin(elapsedSec * 55) * 0.08 : 0;
        }
      }

      // 6. Sync 6 Real 3D Island Characters + GPU `translate3d` HUD Pills
      const lerpAlpha = 1 - Math.exp(-22 * safeDt);
      for (const actor of state.players) {
        const rig = actorRigs.get(actor.slotId);
        if (!rig) continue;
        const { wx, wz } = arenaToWorld(actor.x, actor.y);
        if (Math.hypot(wx - rig.smoothX, wz - rig.smoothZ) > 6.0) {
          rig.smoothX = wx;
          rig.smoothZ = wz;
        } else {
          rig.smoothX += (wx - rig.smoothX) * lerpAlpha;
          rig.smoothZ += (wz - rig.smoothZ) * lerpAlpha;
        }
        rig.root.position.set(rig.smoothX, COURT_SURFACE_Y, rig.smoothZ);
        rig.charParts.rootGroup.rotation.y = -actor.aimAngle;

        const isMoving = !actor.isKo && Math.hypot(actor.vx, actor.vy) > 16;
        if (rig.charParts.mixer) rig.charParts.mixer.update(safeDt);
        if (rig.charParts.auraSpinGroup) {
          rig.charParts.auraSpinGroup.rotation.y = elapsedSec * 1.6;
        }
        if (rig.charParts.playClip && rig.charParts.mixer) {
          const wantMode = isMoving ? 'run' : 'idle';
          if (rig.lastAnimMode !== wantMode) {
            rig.lastAnimMode = wantMode;
            rig.charParts.playClip(resolveRpgAnimPatterns(wantMode));
          }
          rig.charParts.bounceGroup.position.set(0, 0, 0);
        } else if (!actor.isKo) {
          if (isMoving) {
            const cyc = Math.sin(elapsedSec * 14) * 0.55;
            rig.charParts.bounceGroup.position.y = Math.abs(Math.sin(elapsedSec * 14)) * 0.18;
            rig.charParts.legL.rotation.z = cyc;
            rig.charParts.legR.rotation.z = -cyc;
            rig.charParts.armL.rotation.z = -cyc * 0.8;
            rig.charParts.armR.rotation.z = cyc * 0.8;
          } else {
            rig.charParts.bounceGroup.position.y = Math.sin(elapsedSec * 3.2) * 0.04;
            rig.charParts.legL.rotation.z = 0;
            rig.charParts.legR.rotation.z = 0;
            rig.charParts.armL.rotation.z = 0;
            rig.charParts.armR.rotation.z = 0;
          }
        }

        rig.charParts.rootGroup.rotation.z =
          actor.dashTimer > 0 ? -0.34 : actor.hitFlashTimer > 0 ? Math.sin(elapsedSec * 65) * 0.14 : 0;

        rig.iceCube.visible = actor.isKo;
        rig.tankShield.visible = !actor.isKo && actor.shieldTimer > 0;
        if (rig.tankShield.visible) {
          rig.tankShield.rotation.y = Math.PI / 2 - actor.aimAngle;
        }
        rig.giantBall.visible = !actor.isKo && actor.hasGiantSnowball;
        if (rig.giantBall.visible) {
          rig.giantBall.position.y = 3.0 + Math.sin(elapsedSec * 6) * 0.16;
        }
        rig.catchRing.visible = actor.catchFlashTimer > 0;
        if (rig.catchRing.visible) {
          const prog = 1 - actor.catchFlashTimer / 0.45;
          rig.catchRing.scale.setScalar(1 + prog * 1.15);
        }
        for (let a = 0; a < rig.ammoDots.length; a++) {
          rig.ammoDots[a].visible = !actor.isKo && a < actor.ammo;
        }

        const hudPos = projectToHud(rig.smoothX, 2.75, rig.smoothZ);
        if (hudPos.visible) {
          if (!rig.lastHudVisible) {
            rig.lastHudVisible = true;
            rig.hudEl.style.opacity = '1';
          }
          rig.hudEl.style.transform = `translate3d(${hudPos.sx.toFixed(1)}px, ${hudPos.sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        } else if (rig.lastHudVisible) {
          rig.lastHudVisible = false;
          rig.hudEl.style.opacity = '0';
        }

        const roleSpec = SNOWBALL_ROLES[actor.role];
        const chargePct = actor.isCharging ? Math.round(actor.chargeRatio * 10) * 10 : 0;
        const sig = `${actor.hp}|${actor.maxHp}|${actor.isKo ? 1 : 0}|${actor.revivedThisRound ? 1 : 0}|${chargePct}`;
        if (sig !== rig.lastHudSig) {
          rig.lastHudSig = sig;
          const isLocal = actor.slotId === localSlotId;
          const shortName = actor.name.length > 9 ? `${actor.name.slice(0, 8)}…` : actor.name;
          const hearts = actor.isKo
            ? `<span style="color:#7dd3fc;font-weight:900;font-size:11px;">${actor.revivedThisRound ? '🧊 KO!' : '🧊 ชุบได้!'}</span>`
            : `<div style="display:flex;gap:3px;justify-content:center;margin-bottom:2px;">${Array.from(
                { length: actor.maxHp },
                (_, hi) =>
                  `<span style="width:7px;height:7px;border-radius:9999px;display:inline-block;background:${
                    hi < actor.hp ? '#ef4444' : 'rgba(30,41,59,0.82)'
                  };border:1px solid ${hi < actor.hp ? '#fecaca' : '#64748b'};"></span>`
              ).join('')}</div>`;
          const chargeBar =
            chargePct > 0
              ? `<div style="width:48px;height:4px;border-radius:4px;background:rgba(15,23,42,0.85);margin:2px auto 0;overflow:hidden;"><div style="width:${chargePct}%;height:100%;background:${
                  chargePct >= 70 ? '#facc15' : '#38bdf8'
                };"></div></div>`
              : '';
          rig.hudEl.innerHTML = `
            <div style="text-align:center;line-height:1.1;white-space:nowrap;">
              ${hearts}
              <div style="padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:800;background:rgba(15,23,42,0.88);color:${
                isLocal ? '#fde047' : '#f8fafc'
              };border:1.5px solid ${
                isLocal ? '#facc15' : actor.team === 'blue' ? '#38bdf8' : '#fb7185'
              };">
                ${roleSpec.icon} ${shortName}
              </div>
              ${chargeBar}
            </div>
          `;
        }
      }

      // 7. Pooled 6-Dot Hybrid Aim Trail & Ground Reticle
      if (meActor && !meActor.isKo && (state.phase === 'playing' || state.phase === 'sudden_death')) {
        const inp: SnowballControlInput = localInput ?? {
          moveX: 0,
          moveY: 0,
          hasManualAim: false,
          aimX: SNOWBALL_CENTER_X,
          aimY: SNOWBALL_ARENA_H * 0.5,
          throwCharging: false,
          throwSeq: 0,
          dashSeq: 0,
          skillSeq: 0,
        };
        const aim = resolveSmartAim(state, meActor, inp, 'offense');
        const fromW = arenaToWorld(meActor.x, meActor.y);
        const maxSight = meActor.role === 'sniper' ? 560 : 320;
        const dist = Math.min(maxSight, Math.hypot(aim.targetX - meActor.x, aim.targetY - meActor.y));
        const endW = arenaToWorld(
          meActor.x + Math.cos(aim.angle) * dist,
          meActor.y + Math.sin(aim.angle) * dist
        );
        const targetW = arenaToWorld(aim.targetX, aim.targetY);
        const useGold = meActor.role === 'sniper' || meActor.isCharging || inp.hasManualAim;
        const dotMat = useGold ? aimDotMatGold : aimDotMatSky;

        for (let i = 0; i < AIM_DOT_COUNT; i++) {
          const t = (i + 1) / (AIM_DOT_COUNT + 0.5);
          const dot = aimDots[i];
          dot.visible = true;
          dot.material = dotMat;
          dot.position.set(
            fromW.wx + (endW.wx - fromW.wx) * t,
            COURT_SURFACE_Y + 0.42,
            fromW.wz + (endW.wz - fromW.wz) * t
          );
        }

        reticleMesh.visible = true;
        reticleMesh.position.set(targetW.wx, COURT_SURFACE_Y + 0.06, targetW.wz);
        const rSc = inp.hasManualAim ? 1.0 : 1.05 + Math.sin(elapsedSec * 8) * 0.1;
        reticleMesh.scale.setScalar(rSc);
        (reticleMesh.material as THREE.MeshBasicMaterial).color.setHex(
          useGold ? 0xfacc15 : 0x38bdf8
        );
      } else {
        for (let i = 0; i < AIM_DOT_COUNT; i++) aimDots[i].visible = false;
        reticleMesh.visible = false;
      }

      // 8. Sync Pooled Projectiles (ZERO GPU allocations!)
      const pCount = Math.min(state.projectiles.length, MAX_POOLED_PROJECTILES);
      for (let i = 0; i < MAX_POOLED_PROJECTILES; i++) {
        const slot = projPool[i];
        if (i >= pCount) {
          slot.mesh.visible = false;
          slot.shadow.visible = false;
          continue;
        }
        const proj = state.projectiles[i];
        const { wx, wz } = arenaToWorld(proj.x, proj.y);
        const wy = COURT_SURFACE_Y + 0.35 + proj.z * 0.044;

        slot.mesh.geometry = projGeos[proj.kind];
        slot.mesh.material =
          proj.kind === 'normal'
            ? proj.team === 'blue'
              ? projMats.normalBlue
              : projMats.normalRed
            : projMats[proj.kind];
        slot.mesh.visible = true;
        slot.mesh.position.set(wx, wy, wz);
        if (proj.kind === 'piercing_icicle') {
          slot.mesh.rotation.set(0, -Math.atan2(proj.vy, proj.vx), 0);
        } else {
          slot.mesh.rotation.set(elapsedSec * 10, 0, elapsedSec * 7);
        }

        slot.shadow.visible = true;
        slot.shadow.position.set(wx, COURT_SURFACE_Y + 0.04, wz);
        const sSc = proj.kind === 'giant_snowball' ? 1.8 : 0.95;
        slot.shadow.scale.set(sSc, sSc, 1);
      }

      // 9. Sync Pooled Ground Zones
      const zCount = Math.min(state.zones.length, MAX_POOLED_ZONES);
      for (let i = 0; i < MAX_POOLED_ZONES; i++) {
        const slot = zonePool[i];
        if (i >= zCount) {
          slot.mesh.visible = false;
          continue;
        }
        const z = state.zones[i];
        const { wx, wz } = arenaToWorld(z.x, z.y);
        const radWorld = (z.radius / SNOWBALL_ARENA_W) * SNOWBALL_WORLD_W;
        slot.mesh.visible = true;
        slot.mesh.position.set(wx, COURT_SURFACE_Y + 0.05, wz);
        slot.mesh.scale.set(radWorld, radWorld, 1);
        slot.mat.color.setHex(z.kind === 'cocoa_heal' ? 0x34d399 : 0xc084fc);
        slot.mat.opacity = Math.max(
          0.14,
          Math.min(0.55, (z.timer / Math.max(0.1, z.maxDuration)) * 0.55)
        );
      }

      // 10. Sync Pooled Mid-Line Power-Ups
      const puCount = Math.min(state.powerUps.length, MAX_POOLED_POWERUPS);
      for (let i = 0; i < MAX_POOLED_POWERUPS; i++) {
        const slot = puPool[i];
        if (i >= puCount) {
          slot.group.visible = false;
          continue;
        }
        const pu = state.powerUps[i];
        const { wx, wz } = arenaToWorld(pu.x, pu.y);
        const col =
          pu.kind === 'giant_snowball'
            ? 0x38bdf8
            : pu.kind === 'hot_cocoa'
              ? 0xf97316
              : 0xa855f7;
        slot.group.visible = true;
        slot.group.position.set(wx, COURT_SURFACE_Y, wz);
        slot.orbMat.color.setHex(col);
        slot.orbMat.emissive.setHex(col);
        slot.orb.position.y = 0.95 + Math.sin(elapsedSec * 5 + pu.id) * 0.24;
        slot.orb.rotation.y = elapsedSec * 2.4;
      }

      // 11. Step Instanced Burst Particles (1 single draw call!)
      let anyBurstUpdated = false;
      for (let i = 0; i < MAX_BURST_PARTICLES; i++) {
        const pt = burstPool[i];
        if (!pt.active) continue;
        anyBurstUpdated = true;
        pt.life -= safeDt;
        if (pt.life <= 0) {
          pt.active = false;
          dummyObj.position.set(0, -50, 0);
          dummyObj.scale.setScalar(0);
          dummyObj.updateMatrix();
          burstInst.setMatrixAt(i, dummyObj.matrix);
          continue;
        }
        pt.x += pt.vx * safeDt;
        pt.y += pt.vy * safeDt;
        pt.z += pt.vz * safeDt;
        pt.vy -= 14.5 * safeDt;
        const a = Math.max(0.05, pt.life / pt.maxLife);
        dummyObj.position.set(pt.x, pt.y, pt.z);
        dummyObj.scale.setScalar(0.35 + a * 0.85);
        dummyObj.updateMatrix();
        burstInst.setMatrixAt(i, dummyObj.matrix);
      }
      if (anyBurstUpdated) {
        burstInst.instanceMatrix.needsUpdate = true;
      }

      // 12. Step Pooled Combat Popups (GPU `translate3d`, zero DOM create/remove!)
      for (const pop of popupPool) {
        if (!pop.active) continue;
        pop.life -= safeDt;
        if (pop.life <= 0) {
          pop.active = false;
          pop.el.style.opacity = '0';
          continue;
        }
        pop.wy += safeDt * 1.6;
        const hp = projectToHud(pop.wx, pop.wy, pop.wz);
        if (hp.visible) {
          pop.el.style.transform = `translate3d(${hp.sx.toFixed(1)}px, ${hp.sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
          pop.el.style.opacity = String(Math.min(1, (pop.life / pop.maxLife) * 1.6));
        } else {
          pop.el.style.opacity = '0';
        }
      }

      // 13. Discrete Phase Banner (Countdown / Round Over / Sudden Death)
      let nextBannerSig = '';
      let nextBannerHtml = '';
      if (state.phase === 'countdown') {
        const sec = Math.ceil(state.phaseTimerSec);
        nextBannerSig = `cd|${state.roundNumber}|${sec}`;
        nextBannerHtml = `<div style="padding:10px 28px;border-radius:18px;background:rgba(15,23,42,0.92);border:2.5px solid #38bdf8;color:#fde047;font-size:30px;font-weight:900;white-space:nowrap;box-shadow:0 8px 28px rgba(0,0,0,0.5);">${
          sec <= 0 ? 'ปาเลย! ❄️' : `ยกที่ ${state.roundNumber} — ${sec}`
        }</div>`;
      } else if (state.phase === 'round_over') {
        const isBlue = state.lastRoundWinner === 'blue';
        nextBannerSig = `ro|${state.roundNumber}|${state.lastRoundWinner}`;
        nextBannerHtml = `<div style="padding:12px 28px;border-radius:18px;background:rgba(15,23,42,0.94);border:2.5px solid ${
          isBlue ? '#38bdf8' : '#fb7185'
        };text-align:center;box-shadow:0 8px 28px rgba(0,0,0,0.5);"><div style="color:${
          isBlue ? '#7dd3fc' : '#fda4af'
        };font-size:24px;font-weight:900;white-space:nowrap;">${
          isBlue ? `🔵 ทีมฟ้าชนะยกที่ ${state.roundNumber}!` : `🔴 ทีมแดงชนะยกที่ ${state.roundNumber}!`
        }</div><div style="color:#e2e8f0;font-size:13px;font-weight:700;margin-top:2px;">${
          state.lastRoundReasonTh || 'เตรียมขึ้นยกถัดไป...'
        }</div></div>`;
      } else if (state.phase === 'sudden_death') {
        nextBannerSig = 'sd';
        nextBannerHtml = `<div style="padding:6px 20px;border-radius:9999px;background:rgba(159,18,57,0.94);border:2px solid #fde047;color:#fef08a;font-size:13px;font-weight:900;white-space:nowrap;">⚡ SUDDEN DEATH • สนามบีบแคบ + โดน 1 ทีออก!</div>`;
      }
      if (nextBannerSig !== lastBannerSig) {
        lastBannerSig = nextBannerSig;
        bannerEl.innerHTML = nextBannerHtml;
      }

      renderer.render(scene, camera);
    },

    dispose: () => {
      if (disposed) return;
      disposed = true;
      resizeObserver?.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', handleResize);
      }
      for (const rig of actorRigs.values()) {
        rig.charParts.rootGroup.userData.disposed = true;
        rig.hudEl.remove();
      }
      actorRigs.clear();
      for (const pop of popupPool) pop.el.remove();
      bannerEl.remove();
      hudOverlay.innerHTML = '';

      disposeObject3D(scene);
      Object.values(projGeos).forEach((g) => g.dispose());
      Object.values(projMats).forEach((m) => m.dispose());
      aimDotGeo.dispose();
      aimDotMatGold.dispose();
      aimDotMatSky.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      zoneGeo.dispose();
      puOrbGeo.dispose();
      puRingGeo.dispose();
      puRingMat.dispose();
      sharedAmmoGeo.dispose();
      sharedAmmoMat.dispose();
      sharedIceCubeGeo.dispose();
      sharedTankShieldGeo.dispose();
      sharedGiantHudGeo.dispose();
      sharedCatchRingGeo.dispose();
      sharedCatchRingMat.dispose();

      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        // ignore if already lost
      }
      renderer.domElement.remove();
    },
  };
}
