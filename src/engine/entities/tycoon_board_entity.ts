import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import {
  TYCOON_BOARD_TILES,
  TYCOON_CONTINENTS,
  TYCOON_TILES_PER_SIDE,
  TYCOON_TILE_COUNT,
  getPawnGridOffset,
  type TycoonContinentMeta,
  type TycoonPlayerView,
  type TycoonTileDef,
  type TycoonTileState,
} from '@/engine/physics/tycoon_rules';
import type { TycoonRollSummary } from '@/lib/tycoon_db';

/**
 * Grand 40-Tile 2.5D Island Perimeter-Boardwalk Constants:
 * - Outer Island: 142m × 108m centered at (0, 0)
 * - 40-Tile Thailand 2.5D Boardwalk Ring: 112.0m × 78.0m center-to-center (X = ±56.0, Z = ±39.0)
 *   (10 tiles per side: Corners at #0, #10, #20, #30; 11.2m horizontal pitch, 7.8m vertical pitch)
 * - Inner Central Activity Town Plaza: ~101m × 68m open town square inside the ring!
 */
export const ISLAND_BOARD_CENTER_X = 0;
export const ISLAND_BOARD_CENTER_Z = 0;
export const ISLAND_BOARD_HALF_X = 56.0;
export const ISLAND_BOARD_HALF_Z = 39.0;

export const ISLAND_DICE_PLAZA_X = 1.5;
export const ISLAND_DICE_PLAZA_Z = -20.6;

/**
 * Computes exact world (x, z, rotY) on the main island's 40-tile 2.5D Thailand Boardwalk!
 * - Side 0 (South row, z = +39.0): #0 (START bottom-right) -> #10 (ติดเกาะ bottom-left)
 * - Side 1 (West col, x = -56.0): #10 (bottom-left) -> #20 (ราชมังคลาฯ top-left)
 * - Side 2 (North row, z = -39.0): #20 (top-left) -> #30 (สุวรรณภูมิ top-right)
 * - Side 3 (East col, x = +56.0): #30 (top-right) -> #39 (กรุงเทพฯ) -> wraps to #0
 */
export function getIslandBoardTileWorldPos(tileIndex: number): {
  x: number;
  z: number;
  rotY: number;
  isCorner: boolean;
  side: 0 | 1 | 2 | 3;
} {
  const norm = ((tileIndex % TYCOON_TILE_COUNT) + TYCOON_TILE_COUNT) % TYCOON_TILE_COUNT;
  const side = Math.floor(norm / TYCOON_TILES_PER_SIDE) as 0 | 1 | 2 | 3;
  const step = norm % TYCOON_TILES_PER_SIDE;
  const t = step / TYCOON_TILES_PER_SIDE;
  const isCorner = step === 0;

  const spanX = ISLAND_BOARD_HALF_X * 2;
  const spanZ = ISLAND_BOARD_HALF_Z * 2;
  const minX = ISLAND_BOARD_CENTER_X - ISLAND_BOARD_HALF_X;
  const maxX = ISLAND_BOARD_CENTER_X + ISLAND_BOARD_HALF_X;
  const minZ = ISLAND_BOARD_CENTER_Z - ISLAND_BOARD_HALF_Z;
  const maxZ = ISLAND_BOARD_CENTER_Z + ISLAND_BOARD_HALF_Z;

  if (side === 0) {
    return { x: maxX - t * spanX, z: maxZ, rotY: Math.PI, isCorner, side };
  }
  if (side === 1) {
    return { x: minX, z: maxZ - t * spanZ, rotY: Math.PI / 2, isCorner, side };
  }
  if (side === 2) {
    return { x: minX + t * spanX, z: minZ, rotY: 0, isCorner, side };
  }
  return { x: maxX, z: minZ + t * spanZ, rotY: -Math.PI / 2, isCorner, side };
}

/**
 * Wide non-overlapping standing slot on each grand 2.5D Thailand province tile (~9.8–10.4m × 6.4–7.6m)
 * so 6–25+ full 3D characters, mounts, and roam marker signs stand comfortably without crowding!
 */
export function getIslandPawnBoardSlotPos(
  tileIndex: number,
  slotInTile: number,
  totalOnTile: number
): { x: number; y: number; z: number; facingY: number } {
  const tf = getIslandBoardTileWorldPos(tileIndex);
  const off = getPawnGridOffset(slotInTile, totalOnTile, tf.isCorner);
  const isHorizontal = tf.side === 0 || tf.side === 2;
  const scaleX = tf.isCorner ? 2.05 : isHorizontal ? 2.15 : 1.58;
  const scaleZ = tf.isCorner ? 1.62 : isHorizontal ? 1.45 : 1.65;
  // 3/4 isometric forward-camera yaw per side so characters never turn their backs to the camera!
  const idleFacingBySide: Record<0 | 1 | 2 | 3, number> = {
    0: -Math.PI * 0.72, // South row (moving West, angled toward camera)
    1: -Math.PI * 0.24, // West col (angled inward & toward camera instead of showing back!)
    2: -Math.PI * 0.28, // North row (moving East, angled toward camera)
    3: -Math.PI * 0.62, // East col (moving South, angled inward & toward camera)
  };
  return {
    x: tf.x + off.dx * scaleX,
    y: 0.64,
    z: tf.z + off.dz * scaleZ,
    facingY: idleFacingBySide[tf.side],
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * 2.5D Illustrated Board Pad Top Texture (thick cel-shaded borders, glossy color header, soft center medallion)
 */
function makeIslandTileCardTexture(def: TycoonTileDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (def.kind === 'property') {
      const bg = ctx.createLinearGradient(0, 0, 0, 512);
      bg.addColorStop(0, '#fffdf7');
      bg.addColorStop(1, '#f1f5f9');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 512);

      // Bold 2.5D Tabletop Cartoon Outline
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 22;
      ctx.strokeRect(11, 11, 490, 490);

      // Glossy District Color Header Strip
      drawRoundedRect(ctx, 28, 28, 456, 112, 26);
      ctx.fillStyle = def.districtColor;
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      // Subtle glossy highlight bar across header
      drawRoundedRect(ctx, 42, 38, 428, 34, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.36)';
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      drawRoundedRect(ctx, 42, 44, 106, 78, 18);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = '900 42px "Kanit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`#${def.index}`, 95, 98);

      ctx.fillStyle = '#0f172a';
      ctx.font = '900 32px "Kanit", sans-serif';
      ctx.fillText(def.district.trim(), 312, 96);

      // Soft standing pad medallion in center
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.beginPath();
      ctx.arc(256, 266, 94, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = def.districtColor;
      ctx.stroke();

      ctx.font = '98px sans-serif';
      ctx.fillText(def.icon, 256, 300);

      // Bottom Bold Price Ribbon
      drawRoundedRect(ctx, 46, 396, 420, 82, 38);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = '900 42px "Kanit", sans-serif';
      ctx.fillText(`${def.shortName} • 💰${def.basePrice.toLocaleString()}`, 256, 452);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      if (def.kind === 'start') {
        grad.addColorStop(0, '#fde047');
        grad.addColorStop(1, '#f97316');
      } else if (def.kind === 'island') {
        grad.addColorStop(0, '#fb7185');
        grad.addColorStop(1, '#be123c');
      } else if (def.kind === 'minigame') {
        grad.addColorStop(0, '#f472b6');
        grad.addColorStop(1, '#7c3aed');
      } else if (def.kind === 'portal') {
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(1, '#1d4ed8');
      } else {
        grad.addColorStop(0, '#c084fc');
        grad.addColorStop(1, '#581c87');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 22;
      ctx.strokeRect(11, 11, 490, 490);

      drawRoundedRect(ctx, 28, 28, 456, 456, 34);
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#fef08a';
      ctx.stroke();

      ctx.font = '132px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(def.icon, 256, 256);

      drawRoundedRect(ctx, 34, 344, 444, 110, 30);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#fde047';
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.font = '900 50px "Kanit", sans-serif';
      ctx.fillText(def.shortName, 256, 416);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 2.5D Pop-Up Province Standee Texture (ป้ายจังหวัด Pop-up ตั้งเอียงรับมุมกล้อง ~26° อ่านชัดทุกฝั่งแม้ซูมไกล!)
 */
function makePopupStandeeTexture(def: TycoonTileDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 256);

    // Outer 2.5D Sticker White Halo + Dark Cartoon Frame
    drawRoundedRect(ctx, 8, 8, 496, 240, 44);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Inner Card Fill
    drawRoundedRect(ctx, 20, 20, 472, 216, 34);
    if (def.kind === 'property') {
      ctx.fillStyle = '#fffbeb';
      ctx.fill();

      // Top Color Header Band
      drawRoundedRect(ctx, 26, 26, 460, 74, 24);
      ctx.fillStyle = def.districtColor;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      // #Index Pill
      drawRoundedRect(ctx, 36, 35, 96, 56, 18);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = '900 34px "Kanit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`#${def.index}`, 84, 75);

      // District Label
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 30px "Kanit", sans-serif';
      ctx.fillText(def.district.trim(), 304, 74);

      // Province Name + Emoji (Huge & Ultra-Legible!)
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 56px "Kanit", sans-serif';
      ctx.fillText(`${def.icon} ${def.shortName}`, 256, 168);

      // Price Tag Pill at bottom
      drawRoundedRect(ctx, 116, 184, 280, 46, 22);
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
      ctx.fillStyle = '#451a03';
      ctx.font = '900 30px "Kanit", sans-serif';
      ctx.fillText(`💰 ${def.basePrice.toLocaleString()}`, 256, 217);
    } else {
      const grad = ctx.createLinearGradient(0, 20, 512, 236);
      if (def.kind === 'start') {
        grad.addColorStop(0, '#fde047');
        grad.addColorStop(1, '#ea580c');
      } else if (def.kind === 'island') {
        grad.addColorStop(0, '#fb7185');
        grad.addColorStop(1, '#9f1239');
      } else if (def.kind === 'minigame') {
        grad.addColorStop(0, '#f472b6');
        grad.addColorStop(1, '#6d28d9');
      } else if (def.kind === 'portal') {
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(1, '#1d4ed8');
      } else {
        grad.addColorStop(0, '#c084fc');
        grad.addColorStop(1, '#581c87');
      }
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      drawRoundedRect(ctx, 34, 32, 102, 54, 18);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = '900 32px "Kanit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`#${def.index}`, 85, 70);

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.font = '900 58px "Kanit", sans-serif';
      const title = `${def.icon} ${def.shortName}`;
      ctx.strokeText(title, 266, 156);
      ctx.fillText(title, 266, 156);

      ctx.fillStyle = '#fef08a';
      ctx.font = '900 28px "Kanit", sans-serif';
      const sub =
        def.kind === 'start'
          ? 'รับเงินเดือน +2,000!'
          : def.kind === 'island'
            ? 'พัก 1 ตา / ประกันตัว'
            : def.kind === 'minigame'
              ? 'ดวลมินิเกม 1v1!'
              : def.kind === 'portal'
                ? 'บินวาร์ปอัปเกรดฟรี!'
                : 'สุ่มการ์ดดวง / แกล้งเพื่อน';
      ctx.strokeText(sub, 256, 212);
      ctx.fillText(sub, 256, 212);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDieFaceTex(pips: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 118, 118);
    ctx.fillStyle = pips === 1 || pips === 4 ? '#ef4444' : '#0f172a';
    const r = pips === 1 ? 16 : 11;
    const coords: Record<number, Array<[number, number]>> = {
      1: [[64, 64]],
      2: [[36, 36], [92, 92]],
      3: [[34, 34], [64, 64], [94, 94]],
      4: [[36, 36], [92, 36], [36, 92], [92, 92]],
      5: [[36, 36], [92, 36], [64, 64], [36, 92], [92, 92]],
      6: [[36, 30], [92, 30], [36, 64], [92, 64], [36, 98], [92, 98]],
    };
    for (const [cx, cy] of coords[pips] || coords[1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getDieTopEuler(value: number): THREE.Euler {
  switch (value) {
    case 1:
      return new THREE.Euler(0, 0, Math.PI / 2);
    case 6:
      return new THREE.Euler(0, 0, -Math.PI / 2);
    case 2:
      return new THREE.Euler(0, 0, 0);
    case 5:
      return new THREE.Euler(Math.PI, 0, 0);
    case 3:
      return new THREE.Euler(-Math.PI / 2, 0, 0);
    case 4:
      return new THREE.Euler(Math.PI / 2, 0, 0);
    default:
      return new THREE.Euler(0, 0, 0);
  }
}

function buildPerimeterBuilding3D(
  level: number,
  ownerColorHex: string,
  isFestival: boolean
): THREE.Group {
  const group = new THREE.Group();
  const flagColor = new THREE.Color(ownerColorHex || '#facc15');
  const inkMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

  if (level === 1) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.14, 1.46), inkMat);
    plinth.position.y = 0.07;
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 1.12, 1.32),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 })
    );
    walls.position.y = 0.62;
    walls.castShadow = true;
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.68, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 })
    );
    door.position.set(0, 0.44, 0.66);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.32, 0.96, 4),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.42 })
    );
    roof.position.y = 1.62;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(plinth, walls, door, roof);
  } else if (level === 2) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.16, 1.68), inkMat);
    plinth.position.y = 0.08;
    const floor1 = new THREE.Mesh(
      new THREE.BoxGeometry(1.76, 1.08, 1.52),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38 })
    );
    floor1.position.y = 0.6;
    floor1.castShadow = true;
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.72, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x4338ca, roughness: 0.45 })
    );
    door.position.set(-0.32, 0.46, 0.76);
    const winGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.44, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.5 })
    );
    winGlow.position.set(0.38, 0.64, 0.76);
    const floor2 = new THREE.Mesh(
      new THREE.BoxGeometry(1.44, 0.94, 1.24),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.38 })
    );
    floor2.position.y = 1.58;
    floor2.castShadow = true;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.32, 0.98, 4),
      new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.32 })
    );
    roof.position.y = 2.52;
    roof.rotation.y = Math.PI / 4;
    group.add(plinth, floor1, door, winGlow, floor2, roof);
  } else {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.34,
      metalness: 0.75,
      roughness: 0.18,
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.18, 2.1), inkMat);
    plinth.position.y = 0.09;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.62, 1.94), goldMat);
    base.position.y = 0.42;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.92, 2.2, 8), goldMat);
    tower.position.y = 1.82;
    tower.castShadow = true;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.45, 8), goldMat);
    spire.position.y = 3.62;
    group.add(plinth, base, tower, spire);
  }

  const poleH = level >= 3 ? 4.4 : level === 2 ? 3.3 : 2.45;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, poleH, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff })
  );
  pole.position.set(0.84, poleH / 2, 0.52);
  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.84, 0.5, 0.08),
    new THREE.MeshStandardMaterial({
      color: flagColor,
      emissive: flagColor,
      emissiveIntensity: 0.45,
    })
  );
  flag.position.set(1.25, poleH - 0.28, 0.52);
  group.add(pole, flag);

  if (isFestival) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.1, 8, 28),
      new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        emissive: 0xec4899,
        emissiveIntensity: 0.95,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.2;
    group.add(ring);
  }

  return group;
}

export interface IslandTycoonBoardController {
  rootGroup: THREE.Group;
  syncTiles: (tiles: TycoonTileState[], players: TycoonPlayerView[]) => void;
  playRollOnIsland: (
    roll: TycoonRollSummary,
    actorMesh: { rootGroup: THREE.Group; targetPos: THREE.Vector3 } | undefined
  ) => Promise<void>;
  update: (elapsed: number, nowPerfMs: number) => void;
  onPointerTap: (raycaster: THREE.Raycaster) => boolean;
  dispose: () => void;
}

function makeContinentBannerTexture(cont: TycoonContinentMeta): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 768, 192);

    // Bold 2.5D Sticker Halo + Dark Cartoon Outline
    drawRoundedRect(ctx, 8, 8, 752, 176, 48);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Rich Continent Gradient Fill
    drawRoundedRect(ctx, 20, 20, 728, 152, 38);
    const grad = ctx.createLinearGradient(20, 20, 748, 172);
    grad.addColorStop(0, cont.accentHex);
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fill();

    // Glossy Highlight Bar
    drawRoundedRect(ctx, 34, 28, 700, 38, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();

    // Continent Title + Subtitle
    ctx.textAlign = 'center';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#0f172a';
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 58px "Kanit", sans-serif';
    const headline = `${cont.icon} ${cont.nameTh}`;
    ctx.strokeText(headline, 384, 108);
    ctx.fillText(headline, 384, 108);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px "Kanit", sans-serif';
    ctx.fillText(`★ ${cont.nameEn} ★`, 384, 152);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createIslandTycoonBoardController(opts: {
  scene: THREE.Scene;
  onSelectTile: (tileIndex: number) => void;
}): IslandTycoonBoardController {
  const { scene, onSelectTile } = opts;
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  // 1. 2.5D Continent-Themed Perimeter Promenade Ring (4 Sides = 4 Continents!)
  const inkOutlineMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const goldRimMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.42,
    roughness: 0.34,
  });

  const horizStripW = ISLAND_BOARD_HALF_X * 2 + 12.0;
  const horizStripD = 9.2;
  const vertStripW = 9.6;
  const vertStripD = ISLAND_BOARD_HALF_Z * 2 - 6.8;

  // Side 0 (South = Asia) & Side 2 (North = Europe)
  [
    { zEdge: ISLAND_BOARD_HALF_Z, cont: TYCOON_CONTINENTS[0] },
    { zEdge: -ISLAND_BOARD_HALF_Z, cont: TYCOON_CONTINENTS[2] },
  ].forEach(({ zEdge, cont }) => {
    const inkBase = new THREE.Mesh(
      new THREE.BoxGeometry(horizStripW + 1.3, 0.2, horizStripD + 1.3),
      inkOutlineMat
    );
    inkBase.position.set(ISLAND_BOARD_CENTER_X, 0.08, zEdge);
    const accentRim = new THREE.Mesh(
      new THREE.BoxGeometry(horizStripW + 0.65, 0.28, horizStripD + 0.65),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(cont.accentHex),
        emissive: new THREE.Color(cont.accentHex),
        emissiveIntensity: 0.18,
        roughness: 0.36,
      })
    );
    accentRim.position.set(ISLAND_BOARD_CENTER_X, 0.16, zEdge);
    accentRim.receiveShadow = true;
    const cTop = new THREE.Mesh(
      new THREE.BoxGeometry(horizStripW - 0.5, 0.31, horizStripD - 0.5),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(cont.stripHex),
        roughness: 0.52,
      })
    );
    cTop.position.set(ISLAND_BOARD_CENTER_X, 0.22, zEdge);
    cTop.receiveShadow = true;
    rootGroup.add(inkBase, accentRim, cTop);
  });

  // Side 1 (West = Africa & Oceania) & Side 3 (East = Americas)
  [
    { xEdge: -ISLAND_BOARD_HALF_X, cont: TYCOON_CONTINENTS[1] },
    { xEdge: ISLAND_BOARD_HALF_X, cont: TYCOON_CONTINENTS[3] },
  ].forEach(({ xEdge, cont }) => {
    const inkBase = new THREE.Mesh(
      new THREE.BoxGeometry(vertStripW + 1.3, 0.2, vertStripD + 1.3),
      inkOutlineMat
    );
    inkBase.position.set(xEdge, 0.08, ISLAND_BOARD_CENTER_Z);
    const accentRim = new THREE.Mesh(
      new THREE.BoxGeometry(vertStripW + 0.65, 0.28, vertStripD + 0.65),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(cont.accentHex),
        emissive: new THREE.Color(cont.accentHex),
        emissiveIntensity: 0.18,
        roughness: 0.36,
      })
    );
    accentRim.position.set(xEdge, 0.16, ISLAND_BOARD_CENTER_Z);
    accentRim.receiveShadow = true;
    const cTop = new THREE.Mesh(
      new THREE.BoxGeometry(vertStripW - 0.5, 0.31, vertStripD - 0.5),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(cont.stripHex),
        roughness: 0.52,
      })
    );
    cTop.position.set(xEdge, 0.22, ISLAND_BOARD_CENTER_Z);
    cTop.receiveShadow = true;
    rootGroup.add(inkBase, accentRim, cTop);
  });

  // 1B. Four 2.5D Tilted Continent Zone Signboards framing each side of the World Tour Board!
  const continentSignPlacements: Array<{
    cont: TycoonContinentMeta;
    x: number;
    z: number;
    rotY: number;
    tiltX: number;
  }> = [
    { cont: TYCOON_CONTINENTS[0], x: 0, z: ISLAND_BOARD_HALF_Z - 6.1, rotY: 0, tiltX: -0.64 },
    { cont: TYCOON_CONTINENTS[1], x: -(ISLAND_BOARD_HALF_X - 6.7), z: 0, rotY: 0.38, tiltX: -0.48 },
    { cont: TYCOON_CONTINENTS[2], x: 0, z: -(ISLAND_BOARD_HALF_Z - 6.1), rotY: 0, tiltX: -0.46 },
    { cont: TYCOON_CONTINENTS[3], x: ISLAND_BOARD_HALF_X - 6.7, z: 0, rotY: -0.38, tiltX: -0.48 },
  ];
  continentSignPlacements.forEach(({ cont, x, z, rotY, tiltX }) => {
    const bannerWrap = new THREE.Group();
    bannerWrap.position.set(x, 0.22, z);
    bannerWrap.rotation.y = rotY;
    const pivot = new THREE.Group();
    pivot.rotation.x = tiltX;
    const bTex = makeContinentBannerTexture(cont);
    const frontMat = new THREE.MeshBasicMaterial({ map: bTex, transparent: true });
    const backMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.15, 0.16), [
      backMat,
      backMat,
      backMat,
      backMat,
      frontMat,
      backMat,
    ]);
    board.position.y = 1.15;
    board.castShadow = true;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.2, 0.5), inkOutlineMat);
    plinth.position.y = 0.1;
    pivot.add(plinth, board);
    bannerWrap.add(pivot);
    rootGroup.add(bannerWrap);
  });

  // 2. Upper-Center Plaza Landmark: Grand Dice Fountain + Fantasy Castle Courtyard!
  const courtyardGroup = new THREE.Group();
  courtyardGroup.position.set(ISLAND_DICE_PLAZA_X, 0.08, ISLAND_DICE_PLAZA_Z);
  rootGroup.add(courtyardGroup);

  const plazaInkRim = new THREE.Mesh(
    new THREE.CylinderGeometry(6.65, 6.85, 0.14, 32),
    inkOutlineMat
  );
  plazaInkRim.position.y = 0.07;
  const plazaGoldRim = new THREE.Mesh(
    new THREE.CylinderGeometry(6.35, 6.55, 0.2, 32),
    goldRimMat
  );
  plazaGoldRim.position.y = 0.11;
  plazaGoldRim.receiveShadow = true;
  const plazaLawn = new THREE.Mesh(
    new THREE.CylinderGeometry(5.95, 6.1, 0.24, 32),
    new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.72 })
  );
  plazaLawn.position.y = 0.16;
  plazaLawn.receiveShadow = true;
  courtyardGroup.add(plazaInkRim, plazaGoldRim, plazaLawn);

  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(0, 0.28, 2.05);
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.45,
    roughness: 0.12,
  });
  const fPool = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.65, 0.4, 24), marbleMat);
  const fWater = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.44, 24), waterMat);
  const fSpout = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 14), waterMat);
  fSpout.position.y = 1.38;
  const fPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.56, 1.25, 14), marbleMat);
  fPillar.position.y = 0.62;
  fountainGroup.add(fPool, fWater, fPillar, fSpout);
  courtyardGroup.add(fountainGroup);

  const castleGroup = new THREE.Group();
  castleGroup.position.set(0, 0.26, -2.35);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xfff1f2, roughness: 0.45 });
  const roofPinkMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.35 });
  const roofBlueMat = new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.35 });
  const keep = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.15, 2.3), wallMat);
  keep.position.y = 1.08;
  keep.castShadow = true;
  const mainTower = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.08, 3.4, 14), wallMat);
  mainTower.position.y = 1.7;
  mainTower.castShadow = true;
  const mainSpire = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.75, 14), roofBlueMat);
  mainSpire.position.y = 4.22;
  castleGroup.add(keep, mainTower, mainSpire);
  [-2.15, 2.15].forEach((tx) => {
    const tMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.68, 2.55, 12), wallMat);
    tMesh.position.set(tx, 1.28, 0.38);
    tMesh.castShadow = true;
    const tRoof = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.25, 12), roofPinkMat);
    tRoof.position.set(tx, 3.12, 0.38);
    castleGroup.add(tMesh, tRoof);
  });
  courtyardGroup.add(castleGroup);

  [-4.6, 4.6].forEach((dx, i) => {
    const dGroup = new THREE.Group();
    dGroup.position.set(dx, 0.66, 0.3);
    dGroup.rotation.y = i === 0 ? 0.35 : -0.35;
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1.8, 8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.7 })
    );
    bar.rotation.z = Math.PI / 2;
    const pMat = new THREE.MeshStandardMaterial({ color: i === 0 ? 0xf43f5e : 0x3b82f6 });
    [-0.72, 0.72].forEach((px) => {
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14), pMat);
      pl.rotation.z = Math.PI / 2;
      pl.position.x = px;
      dGroup.add(pl);
    });
    dGroup.add(bar);
    courtyardGroup.add(dGroup);
  });

  // 3. All 40 2.5D Beveled Tiles + Pop-Up Tilted Province Standees!
  const interactiveMeshes: THREE.Mesh[] = [];
  const slots: Array<{
    tileIndex: number;
    ownerBorder: THREE.Mesh;
    ownerMat: THREE.MeshStandardMaterial;
    buildingMount: THREE.Group;
    renderedKey: string;
  }> = [];

  TYCOON_BOARD_TILES.forEach((def) => {
    const tf = getIslandBoardTileWorldPos(def.index);
    const isHorizontalEdge = tf.side === 0 || tf.side === 2;
    const tileW = tf.isCorner ? 10.4 : isHorizontalEdge ? 10.2 : 7.8;
    const tileD = tf.isCorner ? 7.6 : isHorizontalEdge ? 6.4 : 6.9;

    // Layer A: 2.5D Dark Cartoon Plinth Outline
    const inkBlock = new THREE.Mesh(
      new THREE.BoxGeometry(tileW + 0.42, 0.26, tileD + 0.42),
      inkOutlineMat
    );
    inkBlock.position.set(tf.x, 0.32, tf.z);
    rootGroup.add(inkBlock);

    // Layer B: Raised 2.5D Beveled Card Block
    const topTex = makeIslandTileCardTexture(def);
    const bevelColor = tf.isCorner
      ? 0xf59e0b
      : def.kind === 'property'
        ? new THREE.Color(def.districtColor).lerp(new THREE.Color(0xffffff), 0.55).getHex()
        : 0xc084fc;
    const sideMat = new THREE.MeshStandardMaterial({
      color: bevelColor,
      roughness: 0.38,
    });
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.3 });

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(tileW, 0.42, tileD), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    mesh.position.set(tf.x, 0.43, tf.z);
    mesh.receiveShadow = true;
    mesh.userData.tycoonTileIndex = def.index;
    rootGroup.add(mesh);
    interactiveMeshes.push(mesh);

    // Layer C: Glowing Owner Rim
    const ownerMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xfacc15,
      emissiveIntensity: 0.65,
    });
    const ownerBorder = new THREE.Mesh(
      new THREE.BoxGeometry(tileW + 0.32, 0.14, tileD + 0.32),
      ownerMat
    );
    ownerBorder.position.set(tf.x, 0.6, tf.z);
    ownerBorder.visible = false;
    rootGroup.add(ownerBorder);

    // Layer D: 2.5D Pop-Up Province Standee (ตั้งเอียงรับมุมกล้อง — ฝั่งหน้ากดต่ำไม่บังตัวละคร, มุมกระดานชิดขอบนอก!)
    const standeeGroup = new THREE.Group();
    const isSouthFront = tf.side === 0;
    const standeeW = tf.isCorner ? 5.2 : isHorizontalEdge ? 4.7 : 4.4;
    const standeeH = isSouthFront ? 1.85 : tf.isCorner ? 2.5 : 2.25;
    const sOffX = tf.isCorner
      ? tf.x >= 0
        ? 3.1
        : -3.1
      : tf.side === 1
        ? -4.65
        : tf.side === 3
          ? 4.65
          : -1.85;
    const sOffZ = tf.isCorner
      ? tf.z >= 0
        ? 4.25
        : -4.15
      : tf.side === 0
        ? 4.2
        : tf.side === 2
          ? -4.05
          : 1.35;
    standeeGroup.position.set(tf.x + sOffX, isSouthFront ? 0.24 : 0.52, tf.z + sOffZ);
    // Angle side standees slightly inward toward the isometric camera (+Z) so all 40 cards read effortlessly!
    standeeGroup.rotation.y = tf.side === 1 ? 0.36 : tf.side === 3 ? -0.36 : 0;

    const standeePivot = new THREE.Group();
    standeePivot.rotation.x = isSouthFront ? -0.72 : -0.45; // Lectern tilt in front so characters behind are never occluded!

    const standeeTex = makePopupStandeeTexture(def);
    const standeeFrontMat = new THREE.MeshBasicMaterial({
      map: standeeTex,
      transparent: true,
    });
    const standeeBackMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.6,
    });
    const standeeBoard = new THREE.Mesh(new THREE.BoxGeometry(standeeW, standeeH, 0.14), [
      standeeBackMat,
      standeeBackMat,
      standeeBackMat,
      standeeBackMat,
      standeeFrontMat,
      standeeBackMat,
    ]);
    standeeBoard.position.y = standeeH * 0.5 + 0.15;
    standeeBoard.castShadow = true;
    standeeBoard.userData.tycoonTileIndex = def.index;
    interactiveMeshes.push(standeeBoard);

    const standFoot = new THREE.Mesh(
      new THREE.BoxGeometry(standeeW * 0.48, 0.18, 0.42),
      inkOutlineMat
    );
    standFoot.position.y = 0.09;
    standeePivot.add(standFoot, standeeBoard);
    standeeGroup.add(standeePivot);
    rootGroup.add(standeeGroup);

    // Layer E: 3D Landmark Building Mount beside the Pop-Up Standee, facing front/door & flag toward camera!
    const bOffX = tf.side === 1 ? -5.15 : tf.side === 3 ? 5.15 : 2.45;
    const bOffZ = tf.side === 0 ? 4.45 : tf.side === 2 ? -4.45 : -1.65;
    const buildingMount = new THREE.Group();
    buildingMount.position.set(tf.x + bOffX, 0.42, tf.z + bOffZ);
    buildingMount.rotation.y = tf.side === 1 ? 0.42 : tf.side === 3 ? -0.42 : 0;
    rootGroup.add(buildingMount);

    slots.push({
      tileIndex: def.index,
      ownerBorder,
      ownerMat,
      buildingMount,
      renderedKey: 'empty',
    });
  });

  // 4. Dual Giant 2.5D Ink-Trimmed Dice bouncing high above the Central Dice Fountain!
  const dieMats = [1, 6, 2, 5, 3, 4].map(
    (pip) => new THREE.MeshStandardMaterial({ map: makeDieFaceTex(pip), roughness: 0.22 })
  );
  const dieGeo = new THREE.BoxGeometry(1.85, 1.85, 1.85);
  const die1Mesh = new THREE.Mesh(dieGeo, dieMats);
  const die2Mesh = new THREE.Mesh(dieGeo, dieMats);
  die1Mesh.castShadow = true;
  die2Mesh.castShadow = true;
  die1Mesh.visible = false;
  die2Mesh.visible = false;
  rootGroup.add(die1Mesh, die2Mesh);

  let activeDiceAnim: {
    startMs: number;
    durationMs: number;
    rot1: THREE.Euler;
    rot2: THREE.Euler;
    onDone: () => void;
  } | null = null;

  let activeHopAnim: {
    actorMesh: { rootGroup: THREE.Group; targetPos: THREE.Vector3 };
    pathTiles: number[];
    cursor: number;
    stepStartMs: number;
    stepDurMs: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    onDone: () => void;
  } | null = null;

  return {
    rootGroup,
    syncTiles: (tiles, players) => {
      const colorByUid = new Map<number, string>();
      for (const p of players) colorByUid.set(p.userId, p.colorHex || '#facc15');

      for (const slot of slots) {
        const st = tiles[slot.tileIndex];
        const def = TYCOON_BOARD_TILES[slot.tileIndex];
        if (!st || !def || def.kind !== 'property' || !st.ownerId || st.buildingLevel <= 0) {
          slot.ownerBorder.visible = false;
          if (slot.renderedKey !== 'empty') {
            while (slot.buildingMount.children.length > 0) {
              const c = slot.buildingMount.children[0];
              slot.buildingMount.remove(c);
              disposeObject3D(c);
            }
            slot.renderedKey = 'empty';
          }
          continue;
        }

        const col = colorByUid.get(st.ownerId) || '#facc15';
        slot.ownerBorder.visible = true;
        slot.ownerMat.color.set(col);
        slot.ownerMat.emissive.set(col);

        const nextKey = `${st.ownerId}|${st.buildingLevel}|${st.isFestival ? 1 : 0}|${col}`;
        if (slot.renderedKey !== nextKey) {
          while (slot.buildingMount.children.length > 0) {
            const c = slot.buildingMount.children[0];
            slot.buildingMount.remove(c);
            disposeObject3D(c);
          }
          slot.buildingMount.add(buildPerimeterBuilding3D(st.buildingLevel, col, st.isFestival));
          slot.renderedKey = nextKey;
        }
      }
    },
    playRollOnIsland: (roll, actorMesh) => {
      return new Promise((resolve) => {
        die1Mesh.visible = true;
        die2Mesh.visible = true;
        activeDiceAnim = {
          startMs: performance.now(),
          durationMs: 950,
          rot1: getDieTopEuler(roll.die1),
          rot2: getDieTopEuler(roll.die2),
          onDone: () => {
            if (!actorMesh || roll.stepsMoved <= 0) {
              resolve();
              return;
            }
            actorMesh.rootGroup.userData.tycoonHopping = true;
            const pathTiles: number[] = [];
            for (let s = 1; s <= roll.stepsMoved; s++) {
              pathTiles.push((roll.fromTile + s) % TYCOON_TILE_COUNT);
            }
            const startTf = getIslandBoardTileWorldPos(roll.fromTile);
            const firstTf = getIslandBoardTileWorldPos(pathTiles[0]);
            activeHopAnim = {
              actorMesh,
              pathTiles,
              cursor: 0,
              stepStartMs: performance.now(),
              stepDurMs: 195,
              fromPos: new THREE.Vector3(startTf.x, 0.64, startTf.z),
              toPos: new THREE.Vector3(firstTf.x, 0.64, firstTf.z),
              onDone: () => {
                actorMesh.rootGroup.userData.tycoonHopping = false;
                const finalTf = getIslandBoardTileWorldPos(roll.toTile);
                actorMesh.targetPos.set(finalTf.x, 0.64, finalTf.z);
                resolve();
              },
            };
          },
        };
      });
    },
    update: (elapsed, nowPerfMs) => {
      fSpout.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.14);

      if (activeDiceAnim) {
        const t = Math.min(1, (nowPerfMs - activeDiceAnim.startMs) / activeDiceAnim.durationMs);
        const bounceY = 1.95 + Math.abs(Math.sin(t * Math.PI * 3.5)) * 6.4 * (1 - t);
        die1Mesh.position.set(ISLAND_DICE_PLAZA_X - 1.85, bounceY, ISLAND_DICE_PLAZA_Z + 2.05);
        die2Mesh.position.set(ISLAND_DICE_PLAZA_X + 1.85, bounceY, ISLAND_DICE_PLAZA_Z + 2.05);
        if (t < 0.82) {
          die1Mesh.rotation.set(elapsed * 14, elapsed * 11, elapsed * 9);
          die2Mesh.rotation.set(-elapsed * 12, elapsed * 15, -elapsed * 10);
        } else {
          die1Mesh.rotation.copy(activeDiceAnim.rot1);
          die2Mesh.rotation.copy(activeDiceAnim.rot2);
        }
        if (t >= 1) {
          const done = activeDiceAnim.onDone;
          activeDiceAnim = null;
          done();
        }
      }

      if (activeHopAnim) {
        const h = activeHopAnim;
        const t = Math.min(1, (nowPerfMs - h.stepStartMs) / h.stepDurMs);
        const cx = THREE.MathUtils.lerp(h.fromPos.x, h.toPos.x, t);
        const cz = THREE.MathUtils.lerp(h.fromPos.z, h.toPos.z, t);
        const arc = Math.sin(t * Math.PI) * 2.05;
        h.actorMesh.rootGroup.position.set(cx, 0.64 + arc, cz);
        h.actorMesh.targetPos.set(cx, 0.64, cz);
        h.actorMesh.rootGroup.rotation.y = Math.atan2(
          -(h.toPos.z - h.fromPos.z),
          h.toPos.x - h.fromPos.x
        );
        if (t >= 1) {
          h.cursor += 1;
          if (h.cursor >= h.pathTiles.length) {
            const done = h.onDone;
            activeHopAnim = null;
            done();
          } else {
            const prevTf = getIslandBoardTileWorldPos(h.pathTiles[h.cursor - 1]);
            const nextTf = getIslandBoardTileWorldPos(h.pathTiles[h.cursor]);
            h.fromPos.set(prevTf.x, 0.64, prevTf.z);
            h.toPos.set(nextTf.x, 0.64, nextTf.z);
            h.stepStartMs = nowPerfMs;
          }
        }
      }
    },
    onPointerTap: (raycaster) => {
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.tycoonTileIndex;
        if (typeof idx === 'number') {
          onSelectTile(idx);
          return true;
        }
      }
      return false;
    },
    dispose: () => {
      scene.remove(rootGroup);
      disposeObject3D(rootGroup);
    },
  };
}
