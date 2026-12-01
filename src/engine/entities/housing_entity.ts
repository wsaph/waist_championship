/**
 * Pure TypeScript 3D Housing & North Village Entity Builders.
 * Zero React imports — strictly adheres to `src/engine/**` architecture boundaries.
 */
import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import type { IslandObstacle } from '@/engine/physics/island_collision';
import {
  getFurnitureDef,
  getHouseThemeDef,
  getRotatedFootprint,
  type HousePlacementRecord,
  type HouseTierLevel,
  type PublicIslandHouse,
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

export interface VillageProximityResult {
  house: PublicIslandHouse;
  isOwner: boolean;
  doorPos: { x: number; z: number };
  distance: number;
}

export interface IslandVillageContext {
  scene: THREE.Scene;
  labelsContainer: HTMLElement;
  houses: PublicIslandHouse[];
  onsenCenter: { x: number; z: number };
  sportsPlazaX: number;
  trackStartX: number;
  onSelectHouse: (house: PublicIslandHouse, doorPos: THREE.Vector3) => void;
}

export interface IslandVillageController {
  group: THREE.Group;
  plots: VillagePlotLayout[];
  getObstacles: () => IslandObstacle[];
  update: (
    elapsed: number,
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
    activeWalkerPos: THREE.Vector3 | null,
    currentUserId: number | null
  ) => VillageProximityResult | null;
  onPointerTap: (raycaster: THREE.Raycaster) => boolean;
  dispose: () => void;
}

function getTierHalfExtents(tier: HouseTierLevel): { halfW: number; halfD: number } {
  if (tier === 3) return { halfW: 3.15, halfD: 2.55 };
  if (tier === 2) return { halfW: 2.75, halfD: 2.3 };
  return { halfW: 2.35, halfD: 2.0 };
}

/**
 * Deterministically arranges purchased player houses along the North Village Row
 * east of the Hokkaido Onsen and cleanly west of the Sports Park, with wide
 * streets between rows and zero overlap with Onsen, Track, Sports Park, or Shore Gazebos.
 */
export function computeNorthVillagePlotPositions(params: {
  houses: readonly PublicIslandHouse[];
  onsenCenter: { x: number; z: number };
  sportsPlazaX: number;
  trackStartX: number;
}): VillagePlotLayout[] {
  const { houses, onsenCenter, sportsPlazaX } = params;
  if (houses.length === 0) return [];

  const rowStartX = Math.max(-7.0, onsenCenter.x + 11.5);
  const rowMaxX = Math.max(rowStartX + 9.0, sportsPlazaX - 11.5);
  const spacingX = 9.0;
  const perRow = Math.max(2, Math.floor((rowMaxX - rowStartX) / spacingX) + 1);
  const baseRowZ = Math.min(-23.8, onsenCenter.z - 0.3);
  const rowSpacingZ = 9.8;

  return houses.map((house, idx) => {
    const rowIdx = Math.floor(idx / perRow);
    const colIdx = idx % perRow;
    const x = rowStartX + colIdx * spacingX;
    const z = baseRowZ - rowIdx * rowSpacingZ;

    const { halfW, halfD } = getTierHalfExtents(house.tier);
    const doorPos = { x, z: z + halfD + 1.45 };

    return {
      house,
      position: { x, y: 0.2, z },
      doorPos,
      halfW,
      halfD,
      obstacle: {
        id: `house_plot_${house.userId}`,
        kind: 'box',
        cx: x,
        cz: z,
        halfW: halfW + 0.12,
        halfD: halfD + 0.12,
        label: house.houseName || `บ้านของ ${house.ownerName}`,
      },
    };
  });
}

function parseColorSafe(hex: string, fallback: number): THREE.Color {
  if (/^#[0-9A-Fa-f]{6}$/.test(hex)) return new THREE.Color(hex);
  return new THREE.Color(fallback);
}

/**
 * Builds a handcrafted 3D exterior house model (Lv.1 Cabin / Lv.2 Chalet / Lv.3 Crystal Manor)
 * facing +Z (south toward the track and main camera).
 */
export function buildHouseExteriorMesh(
  tier: HouseTierLevel,
  roofColorHex: string,
  wallColorHex: string
): {
  group: THREE.Group;
  smokePuffs: THREE.Mesh[];
  glowAccent: THREE.Mesh | null;
} {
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
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });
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

    // Door & warm glowing window
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.45, 0.12), darkWoodMat);
    door.position.set(-0.55, 0.96, 1.36);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), goldMat);
    knob.position.set(-0.22, 0.95, 1.44);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 0.1), windowMat);
    win.position.set(0.85, 1.45, 1.36);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.55), stoneMat);
    step.position.set(-0.55, 0.07, 1.98);
    group.add(door, knob, win, step);

    // Chimney + smoke puffs
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 0.55), stoneMat);
    chimney.position.set(1.1, 3.45, -0.65);
    group.add(chimney);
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

    // Cute mailbox
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.8, 6), woodMat);
    post.position.set(1.85, 0.4, 1.55);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.42), roofMat);
    box.position.set(1.85, 0.86, 1.55);
    group.add(post, box);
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
 * all purchased player houses in the North Village Row on the 3D Island.
 */
export function createIslandVillageController(
  ctx: IslandVillageContext
): IslandVillageController {
  const group = new THREE.Group();
  const plots = computeNorthVillagePlotPositions({
    houses: ctx.houses,
    onsenCenter: ctx.onsenCenter,
    sportsPlazaX: ctx.sportsPlazaX,
    trackStartX: ctx.trackStartX,
  });

  const entries: Array<{
    plot: VillagePlotLayout;
    houseGroup: THREE.Group;
    smokePuffs: THREE.Mesh[];
    glowAccent: THREE.Mesh | null;
    tagEl: HTMLElement;
    tagHeight: number;
  }> = [];

  for (const plot of plots) {
    const built = buildHouseExteriorMesh(
      plot.house.tier,
      plot.house.roofColor,
      plot.house.wallColor
    );
    built.group.position.set(plot.position.x, plot.position.y, plot.position.z);
    built.group.userData.houseOwnerId = plot.house.userId;
    built.group.traverse((child) => {
      child.userData.houseOwnerId = plot.house.userId;
    });
    group.add(built.group);

    const tagEl = document.createElement('div');
    tagEl.className = 'player-tag cursor-pointer flex flex-col items-center';
    tagEl.onclick = () => {
      ctx.onSelectHouse(
        plot.house,
        new THREE.Vector3(plot.doorPos.x, 0.2, plot.doorPos.z)
      );
    };
    const displayName = plot.house.houseName || `บ้านของ ${plot.house.ownerName}`;
    const tierBadge =
      plot.house.tier === 3 ? '🏰 Lv.3' : plot.house.tier === 2 ? '🏘️ Lv.2' : '🏡 Lv.1';
    tagEl.innerHTML = `
      <div class="bg-amber-950/92 text-amber-100 border-2 border-amber-300 rounded-xl px-2.5 py-0.5 shadow-md text-[10px] font-extrabold whitespace-nowrap hover:scale-105 transition">
        ${tierBadge} ${plot.house.ownerEmoji} ${escapeHtmlSafe(displayName)}
      </div>
    `;
    ctx.labelsContainer.appendChild(tagEl);

    const tagHeight = plot.house.tier === 3 ? 6.8 : plot.house.tier === 2 ? 6.0 : 4.55;
    entries.push({
      plot,
      houseGroup: built.group,
      smokePuffs: built.smokePuffs,
      glowAccent: built.glowAccent,
      tagEl,
      tagHeight,
    });
  }

  ctx.scene.add(group);
  const tempVec = new THREE.Vector3();

  return {
    group,
    plots,
    getObstacles: () => plots.map((p) => p.obstacle),
    update: (
      elapsed,
      camera,
      viewportWidth,
      viewportHeight,
      activeWalkerPos,
      currentUserId
    ) => {
      let nearest: VillageProximityResult | null = null;
      let minDist = 4.2;

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        // Animate chimney smoke puffs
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
        if (entry.glowAccent) {
          entry.glowAccent.rotation.y = elapsed * 1.6 + i;
        }

        // Project floating house name plaque
        tempVec.set(
          entry.plot.position.x,
          entry.plot.position.y + entry.tagHeight,
          entry.plot.position.z
        );
        tempVec.project(camera);
        if (tempVec.z < 1) {
          entry.tagEl.style.setProperty(
            '--tag-x',
            `${((tempVec.x * 0.5 + 0.5) * viewportWidth).toFixed(1)}px`
          );
          entry.tagEl.style.setProperty(
            '--tag-y',
            `${((-tempVec.y * 0.5 + 0.5) * viewportHeight).toFixed(1)}px`
          );
          entry.tagEl.style.opacity = '1';
          entry.tagEl.style.zIndex = String(Math.max(1, Math.round((1 - tempVec.z) * 90)));
        } else {
          entry.tagEl.style.opacity = '0';
        }

        if (activeWalkerPos) {
          const dist = Math.hypot(
            activeWalkerPos.x - entry.plot.doorPos.x,
            activeWalkerPos.z - entry.plot.doorPos.z
          );
          if (dist < minDist) {
            minDist = dist;
            nearest = {
              house: entry.plot.house,
              isOwner:
                currentUserId !== null &&
                currentUserId > 0 &&
                entry.plot.house.userId === currentUserId,
              doorPos: entry.plot.doorPos,
              distance: dist,
            };
          }
        }
      }

      return nearest;
    },
    onPointerTap: (raycaster) => {
      if (entries.length === 0) return false;
      const hits = raycaster.intersectObject(group, true);
      if (hits.length === 0) return false;
      const ownerId = hits[0].object.userData.houseOwnerId;
      const matched = entries.find((e) => e.plot.house.userId === ownerId);
      if (!matched) return false;
      ctx.onSelectHouse(
        matched.plot.house,
        new THREE.Vector3(matched.plot.doorPos.x, 0.2, matched.plot.doorPos.z)
      );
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
