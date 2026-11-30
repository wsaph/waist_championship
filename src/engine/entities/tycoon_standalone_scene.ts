import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildCharacterMesh, type CharacterMeshParts } from '@/engine/entities/character_entity';
import { animateMountFrame } from '@/engine/entities/mount_entity';
import type { PropColorMap } from '@/lib/rpg_catalog';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import {
  TYCOON_BOARD_TILES,
  TYCOON_TILE_COUNT,
  getBoardTileTransform,
  getPawnGridOffset,
  type TycoonPlayerView,
  type TycoonTileDef,
  type TycoonTileState,
} from '@/engine/physics/tycoon_rules';
import type { TycoonRollSummary } from '@/lib/tycoon_db';

export interface TycoonSceneController {
  syncWorld: (players: TycoonPlayerView[], tiles: TycoonTileState[], activeUserId: number | null) => void;
  playRollAnimation: (roll: TycoonRollSummary) => Promise<void>;
  rotateCamera: (deltaAngleRad: number) => void;
  zoomCamera: (factor: number) => void;
  resetCamera: () => void;
  focusTile: (tileIndex: number) => void;
  dispose: () => void;
}

interface PawnActor {
  userId: number;
  rootGroup: THREE.Group;
  charParts: CharacterMeshParts | null;
  visualKey: string;
  tagEl: HTMLDivElement;
  currentLogicalTile: number;
  targetPos: THREE.Vector3;
  targetRotY: number;
  isHopping: boolean;
}

interface TileVisualSlot {
  tileIndex: number;
  tileMesh: THREE.Mesh;
  ownerBorderMesh: THREE.Mesh;
  ownerBorderMat: THREE.MeshStandardMaterial;
  buildingMount: THREE.Group;
  renderedKey: string;
}

const BOARD_HALF_SPAN = 19.5;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDreamySkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(0.38, '#38bdf8');
    grad.addColorStop(0.68, '#bae6fd');
    grad.addColorStop(0.88, '#fef3c7');
    grad.addColorStop(1, '#fde68a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

function makeTileTopTexture(def: TycoonTileDef): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (def.kind === 'property') {
      // Luxury glossy ivory-cream board tile
      const bgGrad = ctx.createLinearGradient(0, 0, 0, 512);
      bgGrad.addColorStop(0, '#ffffff');
      bgGrad.addColorStop(1, '#f1f5f9');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 512, 512);

      // Outer golden-slate trim
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, 494, 494);

      // Vibrant District Ribbon Header
      drawRoundedRect(ctx, 26, 26, 460, 118, 28);
      ctx.fillStyle = def.districtColor;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();

      // Tile Number Badge
      ctx.fillStyle = 'rgba(15,23,42,0.78)';
      drawRoundedRect(ctx, 44, 46, 98, 76, 20);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = '900 40px "Kanit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`#${def.index}`, 93, 98);

      // District Name
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 34px "Kanit", sans-serif';
      ctx.fillText(def.district.trim(), 305, 97);

      // Center Icon Circle
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(256, 246, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = def.districtColor;
      ctx.stroke();

      ctx.font = '96px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(def.icon, 256, 280);

      // Bold Thai Tile Name
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 50px "Kanit", sans-serif';
      ctx.fillText(def.shortName, 256, 386);

      // Glossy Gold Price Tag Pill
      drawRoundedRect(ctx, 56, 412, 400, 72, 36);
      const pillGrad = ctx.createLinearGradient(56, 412, 456, 484);
      pillGrad.addColorStop(0, '#fef08a');
      pillGrad.addColorStop(1, '#f59e0b');
      ctx.fillStyle = pillGrad;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#78350f';
      ctx.stroke();

      ctx.fillStyle = '#451a03';
      ctx.font = '900 40px "Kanit", sans-serif';
      ctx.fillText(`💰 ${def.basePrice.toLocaleString()}`, 256, 461);
    } else {
      // Special Corner & Chance Tiles (Vibrant Royal Gem Cards!)
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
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
        grad.addColorStop(1, '#4c1d95');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      // Crisp White & Gold Inner Frame
      drawRoundedRect(ctx, 22, 22, 468, 468, 40);
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#fef08a';
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.arc(256, 208, 102, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '126px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(def.icon, 256, 252);

      // Banner Ribbon
      drawRoundedRect(ctx, 38, 344, 436, 98, 28);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#fde047';
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = '900 50px "Kanit", sans-serif';
      ctx.fillText(def.shortName, 256, 410);

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 30px "Kanit", sans-serif';
      ctx.fillText(def.kind === 'start' ? 'รับเงินเดือน +2,000!' : `ช่องพิเศษ #${def.index}`, 256, 474);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDieFaceTexture(pips: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#f1f5f9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 242);

    ctx.fillStyle = pips === 1 || pips === 4 ? '#ef4444' : '#1e1b4b';
    const r = pips === 1 ? 34 : 22;
    const coords: Record<number, Array<[number, number]>> = {
      1: [[128, 128]],
      2: [
        [72, 72],
        [184, 184],
      ],
      3: [
        [68, 68],
        [128, 128],
        [188, 188],
      ],
      4: [
        [72, 72],
        [184, 72],
        [72, 184],
        [184, 184],
      ],
      5: [
        [72, 72],
        [184, 72],
        [128, 128],
        [72, 184],
        [184, 184],
      ],
      6: [
        [72, 60],
        [184, 60],
        [72, 128],
        [184, 128],
        [72, 196],
        [184, 196],
      ],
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

function getDieTopRotation(value: number): THREE.Euler {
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

function buildCornerLandmark3D(kind: TycoonTileDef['kind']): THREE.Group {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.65,
    roughness: 0.25,
  });

  if (kind === 'start') {
    // Golden START Archway
    [-1.1, 1.1].forEach((px) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.2, 12), goldMat);
      p.position.set(px, 1.1, 0);
      p.castShadow = true;
      g.add(p);
    });
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.52, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
    );
    banner.position.set(0, 2.25, 0);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.34), goldMat);
    star.position.set(0, 2.85, 0);
    g.add(banner, star);
  } else if (kind === 'island') {
    // Tropical Deserted Island Palm Tree + Lifebuoy
    const sand = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.35, 0.28, 16),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.8 })
    );
    sand.position.y = 0.14;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.22, 2.0, 10),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 })
    );
    trunk.position.set(0, 1.1, 0);
    trunk.rotation.z = 0.14;
    g.add(sand, trunk);
    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.Mesh(
        new THREE.ConeGeometry(0.38, 1.35, 6),
        new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 })
      );
      const a = (i / 5) * Math.PI * 2;
      leaf.position.set(-0.2 + Math.cos(a) * 0.55, 2.05, Math.sin(a) * 0.55);
      leaf.rotation.z = -Math.cos(a) * 1.15;
      leaf.rotation.x = Math.sin(a) * 1.15;
      g.add(leaf);
    }
  } else if (kind === 'minigame') {
    // Mini-Game Coliseum Trophy Pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.92, 0.65, 16),
      new THREE.MeshStandardMaterial({ color: 0x6d28d9, roughness: 0.45 })
    );
    ped.position.y = 0.32;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.24, 0.95, 16), goldMat);
    cup.position.y = 1.15;
    cup.castShadow = true;
    g.add(ped, cup);
  } else if (kind === 'portal') {
    // Glowing Cyan Sky Stargate
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.16, 12, 28),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.65,
      })
    );
    ring.position.y = 1.25;
    const core = new THREE.Mesh(
      new THREE.CircleGeometry(0.92, 24),
      new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      })
    );
    core.position.y = 1.25;
    g.add(ring, core);
  }
  return g;
}

function buildPropertyBuilding3D(
  level: number,
  ownerColorHex: string,
  isFestival: boolean
): THREE.Group {
  const group = new THREE.Group();
  const flagColor = new THREE.Color(ownerColorHex || '#facc15');

  // Lawn base pad under the building
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.26, 0.16, 20),
    new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.7 })
  );
  pad.position.y = 0.08;
  group.add(pad);

  if (level === 1) {
    // Lv.1 บ้านไม้อบอุ่น
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.95, 1.12),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 })
    );
    walls.position.y = 0.55;
    walls.castShadow = true;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.08, 0.78, 4),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45 })
    );
    roof.position.y = 1.38;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.52, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x7c2d12 })
    );
    door.position.set(0, 0.34, 0.56);
    group.add(walls, roof, door);
  } else if (level === 2) {
    // Lv.2 คฤหาสน์หรู 2 ชั้น
    const floor1 = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.9, 1.32),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
    );
    floor1.position.y = 0.52;
    floor1.castShadow = true;
    const floor2 = new THREE.Mesh(
      new THREE.BoxGeometry(1.26, 0.78, 1.08),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.4 })
    );
    floor2.position.y = 1.34;
    floor2.castShadow = true;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(1.12, 0.78, 4),
      new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.35 })
    );
    roof.position.y = 2.08;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    group.add(floor1, floor2, roof);
  } else if (level >= 3) {
    // Lv.3 แลนด์มาร์กทองคำสุดอลังการ
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      metalness: 0.72,
      roughness: 0.2,
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.5, 1.66), goldMat);
    plinth.position.y = 0.32;
    plinth.castShadow = true;
    const midTower = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.76, 1.75, 8), goldMat);
    midTower.position.y = 1.42;
    midTower.castShadow = true;
    const crownSpire = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.12, 8), goldMat);
    crownSpire.position.y = 2.82;
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.3),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.95,
      })
    );
    gem.position.y = 3.55;
    group.add(plinth, midTower, crownSpire, gem);
  }

  // Owner Flagpole in owner's colorHex
  const poleHeight = level >= 3 ? 3.8 : level === 2 ? 2.65 : 2.0;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.05, poleHeight, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.25 })
  );
  pole.position.set(0.72, poleHeight / 2, 0.48);
  const pennant = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.4, 0.06),
    new THREE.MeshStandardMaterial({
      color: flagColor,
      emissive: flagColor,
      emissiveIntensity: 0.3,
      roughness: 0.35,
    })
  );
  pennant.position.set(1.04, poleHeight - 0.22, 0.48);
  group.add(pole, pennant);

  if (isFestival) {
    const festRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.08, 10, 28),
      new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        emissive: 0xec4899,
        emissiveIntensity: 0.9,
      })
    );
    festRing.rotation.x = Math.PI / 2;
    festRing.position.y = 0.2;
    group.add(festRing);
  }

  return group;
}

function buildCenterFantasyFitnessPark(): {
  parkGroup: THREE.Group;
  updatePark: (elapsed: number) => void;
} {
  const parkGroup = new THREE.Group();

  // Sparkling Turquoise Water Moat framing the central garden
  const waterMoat = new THREE.Mesh(
    new THREE.BoxGeometry(24.2, 0.24, 24.2),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.22,
      roughness: 0.18,
    })
  );
  waterMoat.position.y = -0.1;
  parkGroup.add(waterMoat);

  // Lush Bright Meadow Island inside the moat
  const lawn = new THREE.Mesh(
    new THREE.BoxGeometry(21.4, 0.42, 21.4),
    new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.72 })
  );
  lawn.position.y = 0.02;
  lawn.receiveShadow = true;
  parkGroup.add(lawn);

  // Cream Marble Crosswalk Bridges
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.55 });
  const pathH = new THREE.Mesh(new THREE.BoxGeometry(23.8, 0.1, 2.3), pathMat);
  pathH.position.y = 0.24;
  const pathV = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 23.8), pathMat);
  pathV.position.y = 0.24;
  parkGroup.add(pathH, pathV);

  // Center Sparkling Water Fountain
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(0, 0.25, 1.5);

  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.42,
    roughness: 0.12,
  });

  const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.1, 0.48, 28), marbleMat);
  outerRim.position.y = 0.24;
  outerRim.castShadow = true;
  const lowerPool = new THREE.Mesh(new THREE.CylinderGeometry(2.68, 2.68, 0.38, 28), waterMat);
  lowerPool.position.y = 0.28;
  const midPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 1.38, 16), marbleMat);
  midPillar.position.y = 0.88;
  const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 0.85, 0.34, 20), marbleMat);
  upperBowl.position.y = 1.55;
  const topSpout = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 16), waterMat);
  topSpout.position.y = 1.96;
  fountainGroup.add(outerRim, lowerPool, midPillar, upperBowl, topSpout);

  const droplets: Array<{ mesh: THREE.Mesh; angle: number; phase: number }> = [];
  const dropGeo = new THREE.SphereGeometry(0.11, 8, 8);
  for (let i = 0; i < 16; i++) {
    const dMesh = new THREE.Mesh(dropGeo, waterMat);
    fountainGroup.add(dMesh);
    droplets.push({
      mesh: dMesh,
      angle: (i / 16) * Math.PI * 2,
      phase: (i / 16) * Math.PI * 2,
    });
  }
  parkGroup.add(fountainGroup);

  // Pastel Fantasy Castle
  const castleGroup = new THREE.Group();
  castleGroup.position.set(0, 0.24, -6.2);

  const castleWallMat = new THREE.MeshStandardMaterial({ color: 0xfff1f2, roughness: 0.45 });
  const turretRoofMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.35 });
  const royalRoofMat = new THREE.MeshStandardMaterial({ color: 0x6366f1, roughness: 0.35 });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.65,
    roughness: 0.22,
  });

  const keep = new THREE.Mesh(new THREE.BoxGeometry(4.9, 2.85, 3.2), castleWallMat);
  keep.position.y = 1.42;
  keep.castShadow = true;
  castleGroup.add(keep);

  const centralTower = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.28, 4.3, 16), castleWallMat);
  centralTower.position.set(0, 2.15, -0.2);
  centralTower.castShadow = true;
  const centralSpire = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 16), royalRoofMat);
  centralSpire.position.set(0, 5.3, -0.2);
  centralSpire.castShadow = true;
  castleGroup.add(centralTower, centralSpire);

  const flagTop = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), goldTrimMat);
  flagTop.position.set(0, 6.6, -0.2);
  castleGroup.add(flagTop);

  [
    [-2.55, 1.3],
    [2.55, 1.3],
    [-2.55, -1.3],
    [2.55, -1.3],
  ].forEach(([tx, tz]) => {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.78, 3.15, 14), castleWallMat);
    tower.position.set(tx, 1.58, tz);
    tower.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.4, 14), turretRoofMat);
    roof.position.set(tx, 3.8, tz);
    roof.castShadow = true;
    castleGroup.add(tower, roof);
  });

  const gateArch = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 1.7, 0.26),
    new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.65 })
  );
  gateArch.position.set(0, 0.85, 1.56);
  castleGroup.add(gateArch);
  parkGroup.add(castleGroup);

  // Workout Dumbbells, Yoga Mats & Sakura/Mint Trees
  const buildDumbbellProp = (x: number, z: number, rotY: number, plateColor: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.62, z);
    g.rotation.y = rotY;
    const bar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1.85, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.7, roughness: 0.25 })
    );
    bar.rotation.z = Math.PI / 2;
    const pMat = new THREE.MeshStandardMaterial({ color: plateColor, roughness: 0.35 });
    [-0.72, 0.72].forEach((px) => {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.22, 16), pMat);
      plate.rotation.z = Math.PI / 2;
      plate.position.x = px;
      plate.castShadow = true;
      g.add(plate);
    });
    g.add(bar);
    parkGroup.add(g);
  };
  buildDumbbellProp(-6.2, 5.2, 0.4, 0xf43f5e);
  buildDumbbellProp(6.2, 5.2, -0.4, 0x3b82f6);

  [
    [-5.8, -1.8, 0xf472b6],
    [5.8, -1.8, 0xa855f7],
    [-6.2, 7.6, 0x38bdf8],
    [6.2, 7.6, 0xfacc15],
  ].forEach(([mx, mz, col]) => {
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.08, 0.95),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })
    );
    matMesh.position.set(mx, 0.26, mz);
    parkGroup.add(matMesh);
  });

  [
    [-8.4, -7.8, 0xf9a8d4],
    [8.4, -7.8, 0xf9a8d4],
    [-8.6, 8.2, 0xfde047],
    [8.6, 8.2, 0xfde047],
  ].forEach(([tx, tz, crownCol]) => {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.32, 1.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 })
    );
    trunk.position.set(tx, 0.85, tz);
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(1.22, 14, 12),
      new THREE.MeshStandardMaterial({ color: crownCol, roughness: 0.55 })
    );
    crown.position.set(tx, 2.1, tz);
    crown.castShadow = true;
    parkGroup.add(trunk, crown);
  });

  return {
    parkGroup,
    updatePark: (elapsed: number) => {
      topSpout.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.12);
      flagTop.rotation.y = elapsed * 1.4;
      for (const d of droplets) {
        const cyc = ((elapsed * 1.35 + d.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const radius = 0.25 + cyc * 2.1;
        const height = 1.88 + Math.sin(cyc * Math.PI) * 1.15 - cyc * 1.45;
        d.mesh.position.set(Math.cos(d.angle) * radius, height, Math.sin(d.angle) * radius);
      }
    },
  };
}

export function createTycoonBoardScene(opts: {
  canvasContainer: HTMLElement;
  labelsContainer: HTMLElement;
  onSelectTile?: (tileIndex: number) => void;
}): TycoonSceneController {
  const { canvasContainer, labelsContainer, onSelectTile } = opts;

  const scene = new THREE.Scene();
  const skyTex = buildDreamySkyTexture();
  scene.background = skyTex;
  scene.fog = new THREE.FogExp2(0xbae6fd, 0.0045);

  const w = canvasContainer.clientWidth || window.innerWidth;
  const h = canvasContainer.clientHeight || window.innerHeight;

  const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 320);
  const defaultCamPos = new THREE.Vector3(0, 36.5, 38.5);
  camera.position.copy(defaultCamPos);
  camera.lookAt(0, 0.5, 1.5);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasContainer.innerHTML = '';
  canvasContainer.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 0.5, 1.2);
  controls.minDistance = 11;
  controls.maxDistance = 76;
  controls.maxPolarAngle = Math.PI * 0.44;
  controls.minPolarAngle = 0.26;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };

  // Bright Sunlit Resort Lighting
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xfde68a, 1.15);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.65);
  dirLight.position.set(18, 34, 22);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  dirLight.shadow.camera.left = -24;
  dirLight.shadow.camera.right = 24;
  dirLight.shadow.camera.top = 24;
  dirLight.shadow.camera.bottom = -24;
  scene.add(dirLight);

  // Luxury Golden-Trimmed Floating Island Base Platform
  const boardRimDeck = new THREE.Mesh(
    new THREE.BoxGeometry(44.8, 0.7, 44.8),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 })
  );
  boardRimDeck.position.y = -0.32;
  boardRimDeck.receiveShadow = true;
  scene.add(boardRimDeck);

  const goldStadiumRim = new THREE.Mesh(
    new THREE.BoxGeometry(45.8, 0.52, 45.8),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.55,
      roughness: 0.28,
    })
  );
  goldStadiumRim.position.y = -0.45;
  scene.add(goldStadiumRim);

  const skyIslandRock = new THREE.Mesh(
    new THREE.CylinderGeometry(32.5, 21.0, 5.2, 36),
    new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.72 })
  );
  skyIslandRock.position.y = -3.0;
  scene.add(skyIslandRock);

  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.25,
    roughness: 0.55,
  });
  const floatingClouds: THREE.Group[] = [];
  for (let c = 0; c < 12; c++) {
    const cg = new THREE.Group();
    const ang = (c / 12) * Math.PI * 2;
    const rad = 24.5 + (c % 3) * 4.2;
    cg.position.set(Math.cos(ang) * rad, -1.2 + (c % 2) * 2.6, Math.sin(ang) * rad);
    [
      [0, 0, 0, 2.1],
      [1.5, -0.2, 0.3, 1.5],
      [-1.4, -0.1, -0.2, 1.45],
    ].forEach(([cx, cy, cz, cr]) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(cr, 12, 10), cloudMat);
      puff.scale.set(1.25, 0.68, 1.0);
      puff.position.set(cx, cy, cz);
      cg.add(puff);
    });
    scene.add(cg);
    floatingClouds.push(cg);
  }

  // Center Park, Fountain & Castle
  const { parkGroup, updatePark } = buildCenterFantasyFitnessPark();
  scene.add(parkGroup);

  // 28 Board Tiles + Owner Glowing Borders + Corner Landmarks + Chance Crystals
  const tileMeshes: THREE.Mesh[] = [];
  const tileVisuals: TileVisualSlot[] = [];
  const chanceCrystals: THREE.Mesh[] = [];

  TYCOON_BOARD_TILES.forEach((def) => {
    const tf = getBoardTileTransform(def.index, BOARD_HALF_SPAN);
    const tileW = tf.isCorner ? 3.92 : 3.62;
    const tileD = tf.isCorner ? 3.92 : 3.62;
    const topTex = makeTileTopTexture(def);
    const sideMat = new THREE.MeshStandardMaterial({
      color: tf.isCorner ? 0xf59e0b : 0xf8fafc,
      roughness: 0.4,
    });
    const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.32 });

    const tileMesh = new THREE.Mesh(new THREE.BoxGeometry(tileW, 0.56, tileD), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    tileMesh.position.set(tf.x, 0.08, tf.z);
    tileMesh.rotation.y = tf.rotY;
    tileMesh.receiveShadow = true;
    tileMesh.castShadow = true;
    tileMesh.userData.tileIndex = def.index;
    scene.add(tileMesh);
    tileMeshes.push(tileMesh);

    // Glowing ownership frame around tile when bought
    const ownerBorderMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xfacc15,
      emissiveIntensity: 0.5,
      roughness: 0.25,
    });
    const ownerBorderMesh = new THREE.Mesh(
      new THREE.BoxGeometry(tileW + 0.16, 0.14, tileD + 0.16),
      ownerBorderMat
    );
    ownerBorderMesh.position.set(tf.x, 0.31, tf.z);
    ownerBorderMesh.rotation.y = tf.rotY;
    ownerBorderMesh.visible = false;
    scene.add(ownerBorderMesh);

    const outwardX = tf.side === 1 ? -1 : tf.side === 3 ? 1 : 0;
    const outwardZ = tf.side === 0 ? 1 : tf.side === 2 ? -1 : 0;
    const buildingMount = new THREE.Group();
    buildingMount.position.set(tf.x + outwardX * 2.85, 0.15, tf.z + outwardZ * 2.85);
    buildingMount.rotation.y = tf.rotY;
    scene.add(buildingMount);

    // Decorate Corner & Chance Tiles with 3D Props on the outer rim!
    if (tf.isCorner) {
      const cornerCx = tf.x >= 0 ? 1 : -1;
      const cornerCz = tf.z >= 0 ? 1 : -1;
      const diorama = buildCornerLandmark3D(def.kind);
      diorama.position.set(tf.x + cornerCx * 2.25, 0.15, tf.z + cornerCz * 2.25);
      diorama.rotation.y = Math.atan2(-tf.x, -tf.z);
      scene.add(diorama);
    } else if (def.kind === 'chance') {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.46),
        new THREE.MeshStandardMaterial({
          color: 0xe879f9,
          emissive: 0xa855f7,
          emissiveIntensity: 0.65,
          roughness: 0.2,
        })
      );
      crystal.position.set(tf.x + outwardX * 2.55, 1.35, tf.z + outwardZ * 2.55);
      scene.add(crystal);
      chanceCrystals.push(crystal);
    }

    tileVisuals.push({
      tileIndex: def.index,
      tileMesh,
      ownerBorderMesh,
      ownerBorderMat,
      buildingMount,
      renderedKey: 'empty',
    });
  });

  // Active Player Spotlight Ring on the board
  const activeSpotlightRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.08, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  activeSpotlightRing.rotation.x = Math.PI / 2;
  activeSpotlightRing.visible = false;
  scene.add(activeSpotlightRing);

  // 3D Dual Dice
  const dieFaceMats = [1, 6, 2, 5, 3, 4].map(
    (pip) => new THREE.MeshStandardMaterial({ map: makeDieFaceTexture(pip), roughness: 0.22 })
  );
  const dieGeo = new THREE.BoxGeometry(1.42, 1.42, 1.42);
  const dieMesh1 = new THREE.Mesh(dieGeo, dieFaceMats);
  const dieMesh2 = new THREE.Mesh(dieGeo, dieFaceMats);
  dieMesh1.castShadow = true;
  dieMesh2.castShadow = true;
  dieMesh1.visible = false;
  dieMesh2.visible = false;
  scene.add(dieMesh1, dieMesh2);

  // Tile Tap Raycaster
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = { x: 0, y: 0 };

  const onPointerDown = (ev: PointerEvent) => {
    downPos = { x: ev.clientX, y: ev.clientY };
  };
  const onPointerUp = (ev: PointerEvent) => {
    if (Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y) > 7) return;
    if (!onSelectTile) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(tileMeshes, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.tileIndex;
      if (typeof idx === 'number') onSelectTile(idx);
    }
  };
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  // Real 3D Player Character Pawns (`buildCharacterMesh`)
  const pawns = new Map<number, PawnActor>();
  let latestPlayers: TycoonPlayerView[] = [];
  let latestActiveUid: number | null = null;
  let disposed = false;

  const rebuildPawnPositions = () => {
    const byTile = new Map<number, TycoonPlayerView[]>();
    for (const p of latestPlayers) {
      const actor = pawns.get(p.userId);
      const tIdx = actor ? actor.currentLogicalTile : p.currentTile;
      const list = byTile.get(tIdx) || [];
      list.push(p);
      byTile.set(tIdx, list);
    }

    for (const [tIdx, group] of byTile.entries()) {
      const tf = getBoardTileTransform(tIdx, BOARD_HALF_SPAN);
      const nextTf = getBoardTileTransform((tIdx + 1) % TYCOON_TILE_COUNT, BOARD_HALF_SPAN);
      const forwardYaw = Math.atan2(-(nextTf.z - tf.z), nextTf.x - tf.x);

      group.forEach((p, slotIdx) => {
        const actor = pawns.get(p.userId);
        if (!actor || actor.isHopping) return;
        const off = getPawnGridOffset(slotIdx, group.length, tf.isCorner);
        actor.targetPos.set(tf.x + off.dx, 0.36, tf.z + off.dz);
        actor.targetRotY = forwardYaw;
      });
    }
  };

  const ensurePawnLoaded = (p: TycoonPlayerView, indexInList: number) => {
    const visualKey = [
      p.species,
      p.breed,
      p.colorHex,
      p.accessory,
      p.bandColor,
      p.equipHat,
      p.equipFace,
      p.equipArmor,
      p.equipWeapon,
      p.equipWings,
      p.equipAura,
      p.equipMount,
      p.bellyScale.toFixed(2),
    ].join('|');

    let actor = pawns.get(p.userId);

    if (!actor) {
      const rootGroup = new THREE.Group();
      const tf = getBoardTileTransform(p.currentTile, BOARD_HALF_SPAN);
      rootGroup.position.set(tf.x, 0.36, tf.z);
      scene.add(rootGroup);

      const tagEl = document.createElement('div');
      tagEl.className = 'player-tag pointer-events-none select-none';
      labelsContainer.appendChild(tagEl);

      actor = {
        userId: p.userId,
        rootGroup,
        charParts: null,
        visualKey: '',
        tagEl,
        currentLogicalTile: p.currentTile,
        targetPos: new THREE.Vector3(tf.x, 0.36, tf.z),
        targetRotY: 0,
        isHopping: false,
      };
      pawns.set(p.userId, actor);
    }

    const isMe = p.userId === latestActiveUid;
    actor.tagEl.innerHTML = `
      <div class="px-2.5 py-0.5 rounded-full border-2 text-[10.5px] font-black whitespace-nowrap shadow-[0_2px_6px_rgba(0,0,0,0.45)] ${isMe
        ? 'bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 text-slate-950 border-white scale-110'
        : 'bg-slate-950/85 text-white border-white/45'
      }">
        <span>${escapeHtml(p.emoji)} ${escapeHtml(p.name)}</span>
        <span class="${isMe ? 'text-rose-800' : 'text-amber-300'} ml-1">💰${(p.cash / 1000).toFixed(1)}k</span>
      </div>
    `;

    if (!actor.isHopping) {
      actor.currentLogicalTile = p.currentTile;
    }

    if (actor.visualKey !== visualKey) {
      actor.visualKey = visualKey;
      if (actor.charParts) {
        actor.charParts.rootGroup.userData.disposed = true;
      }
      while (actor.rootGroup.children.length > 0) {
        const ch = actor.rootGroup.children[0];
        actor.rootGroup.remove(ch);
        disposeObject3D(ch);
      }

      // Colored board pawn pedestal disc
      const baseDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.54, 0.1, 20),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(p.colorHex || '#38bdf8'),
          roughness: 0.3,
          metalness: 0.35,
        })
      );
      baseDisc.position.y = 0.05;
      actor.rootGroup.add(baseDisc);

      // Build the player's REAL 3D Character Avatar (species, outfit, hat, face, wings, aura, mount!)
      const charParts = buildCharacterMesh({
        colorHex: p.colorHex || '#38bdf8',
        accessory: p.accessory || 'headband',
        bandColor: p.bandColor || '#FFE600',
        bellyScale: p.bellyScale || 1.0,
        muscleScale: 1.0,
        showDumbbells: false,
        species: p.breed || p.species || 'bunny',
        equipHat: p.equipHat || 'none',
        equipFace: p.equipFace || 'face_none',
        equipArmor: p.equipArmor || 'armor_none',
        equipWeapon: p.equipWeapon || 'weapon_none',
        equipWings: p.equipWings || 'wings_none',
        equipAura: p.equipAura || 'aura_none',
        equipMount: p.equipMount || 'mount_none',
        propColors: (p.propColors || {}) as PropColorMap,
        animMode: 'cheer',
        animSeed: indexInList * 1.37,
      });

      charParts.rootGroup.scale.setScalar(0.68);
      charParts.rootGroup.position.y = 0.08;
      actor.rootGroup.add(charParts.rootGroup);
      actor.charParts = charParts;
    }
  };

  const syncWorld = (
    players: TycoonPlayerView[],
    tiles: TycoonTileState[],
    activeUserId: number | null
  ) => {
    latestPlayers = players;
    latestActiveUid = activeUserId;

    const validIds = new Set(players.map((p) => p.userId));
    for (const [uid, actor] of pawns.entries()) {
      if (!validIds.has(uid)) {
        if (actor.charParts) actor.charParts.rootGroup.userData.disposed = true;
        scene.remove(actor.rootGroup);
        disposeObject3D(actor.rootGroup);
        actor.tagEl.remove();
        pawns.delete(uid);
      }
    }

    players.forEach((p, idx) => ensurePawnLoaded(p, idx));
    rebuildPawnPositions();

    const playerColorById = new Map<number, string>();
    for (const p of players) {
      playerColorById.set(p.userId, p.colorHex || '#facc15');
    }

    for (const slot of tileVisuals) {
      const st = tiles[slot.tileIndex];
      const def = TYCOON_BOARD_TILES[slot.tileIndex];
      if (!st || !def || def.kind !== 'property' || !st.ownerId || st.buildingLevel <= 0) {
        slot.ownerBorderMesh.visible = false;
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

      const ownerColor = playerColorById.get(st.ownerId) || '#facc15';
      slot.ownerBorderMesh.visible = true;
      slot.ownerBorderMat.color.set(ownerColor);
      slot.ownerBorderMat.emissive.set(ownerColor);

      const nextKey = `${st.ownerId}|${st.buildingLevel}|${st.isFestival ? 1 : 0}|${ownerColor}`;
      if (slot.renderedKey !== nextKey) {
        while (slot.buildingMount.children.length > 0) {
          const c = slot.buildingMount.children[0];
          slot.buildingMount.remove(c);
          disposeObject3D(c);
        }
        const bGroup = buildPropertyBuilding3D(st.buildingLevel, ownerColor, st.isFestival);
        slot.buildingMount.add(bGroup);
        slot.renderedKey = nextKey;
      }
    }
  };

  let activeDiceAnim: {
    startMs: number;
    durationMs: number;
    rot1: THREE.Euler;
    rot2: THREE.Euler;
    onDone: () => void;
  } | null = null;

  let activeHopAnim: {
    actor: PawnActor;
    pathTiles: number[];
    stepCursor: number;
    stepStartMs: number;
    stepDurationMs: number;
    fromVec: THREE.Vector3;
    toVec: THREE.Vector3;
    onDone: () => void;
  } | null = null;

  const playRollAnimation = (roll: TycoonRollSummary): Promise<void> => {
    return new Promise((resolve) => {
      const actor = pawns.get(roll.actorId);
      if (actor) {
        actor.isHopping = true;
        actor.currentLogicalTile = roll.fromTile;
      }

      dieMesh1.visible = true;
      dieMesh2.visible = true;
      const now = performance.now();

      activeDiceAnim = {
        startMs: now,
        durationMs: 1000,
        rot1: getDieTopRotation(roll.die1),
        rot2: getDieTopRotation(roll.die2),
        onDone: () => {
          if (!actor || roll.stepsMoved <= 0) {
            if (actor) {
              actor.isHopping = false;
              actor.currentLogicalTile = roll.toTile;
              rebuildPawnPositions();
            }
            resolve();
            return;
          }

          actor.charParts?.playClip?.([/run|sprint|walk/i]);

          const pathTiles: number[] = [];
          for (let s = 1; s <= roll.stepsMoved; s++) {
            pathTiles.push((roll.fromTile + s) % TYCOON_TILE_COUNT);
          }

          const startTf = getBoardTileTransform(roll.fromTile, BOARD_HALF_SPAN);
          const firstTf = getBoardTileTransform(pathTiles[0], BOARD_HALF_SPAN);

          activeHopAnim = {
            actor,
            pathTiles,
            stepCursor: 0,
            stepStartMs: performance.now(),
            stepDurationMs: 215,
            fromVec: new THREE.Vector3(startTf.x, 0.36, startTf.z),
            toVec: new THREE.Vector3(firstTf.x, 0.36, firstTf.z),
            onDone: () => {
              actor.isHopping = false;
              actor.currentLogicalTile = roll.toTile;
              actor.charParts?.playClip?.([/idle|dance|gesture/i]);
              rebuildPawnPositions();
              resolve();
            },
          };
        },
      };
    });
  };

  const clock = new THREE.Clock();
  const projVec = new THREE.Vector3();
  let rafId = 0;

  const animate = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const delta = Math.min(0.05, clock.getDelta());
    const elapsed = clock.elapsedTime;
    const now = performance.now();

    controls.update();
    updatePark(elapsed);

    floatingClouds.forEach((cg, idx) => {
      cg.position.y += Math.sin(elapsed * 0.8 + idx) * 0.0025;
    });

    chanceCrystals.forEach((cr, idx) => {
      cr.rotation.y = elapsed * 1.8 + idx;
      cr.position.y = 1.35 + Math.sin(elapsed * 2.6 + idx) * 0.16;
    });

    if (activeDiceAnim) {
      const t = Math.min(1, (now - activeDiceAnim.startMs) / activeDiceAnim.durationMs);
      const decay = 1 - t;
      const bounceY = 1.0 + Math.abs(Math.sin(t * Math.PI * 3.5)) * 4.8 * decay;
      dieMesh1.position.set(-1.4, bounceY, 5.2);
      dieMesh2.position.set(1.4, bounceY, 5.2);

      if (t < 0.82) {
        dieMesh1.rotation.set(elapsed * 14, elapsed * 11, elapsed * 9);
        dieMesh2.rotation.set(-elapsed * 12, elapsed * 15, -elapsed * 10);
      } else {
        dieMesh1.rotation.copy(activeDiceAnim.rot1);
        dieMesh2.rotation.copy(activeDiceAnim.rot2);
      }

      if (t >= 1) {
        const done = activeDiceAnim.onDone;
        activeDiceAnim = null;
        done();
      }
    }

    if (activeHopAnim) {
      const h = activeHopAnim;
      const t = Math.min(1, (now - h.stepStartMs) / h.stepDurationMs);
      const curX = THREE.MathUtils.lerp(h.fromVec.x, h.toVec.x, t);
      const curZ = THREE.MathUtils.lerp(h.fromVec.z, h.toVec.z, t);
      const hopArc = Math.sin(t * Math.PI) * 1.45;
      h.actor.rootGroup.position.set(curX, 0.36 + hopArc, curZ);
      h.actor.rootGroup.rotation.y = Math.atan2(-(h.toVec.z - h.fromVec.z), h.toVec.x - h.fromVec.x);

      if (t >= 1) {
        h.stepCursor += 1;
        if (h.stepCursor >= h.pathTiles.length) {
          const done = h.onDone;
          activeHopAnim = null;
          done();
        } else {
          const prevTile = h.pathTiles[h.stepCursor - 1];
          const nextTile = h.pathTiles[h.stepCursor];
          const pTf = getBoardTileTransform(prevTile, BOARD_HALF_SPAN);
          const nTf = getBoardTileTransform(nextTile, BOARD_HALF_SPAN);
          h.fromVec.set(pTf.x, 0.36, pTf.z);
          h.toVec.set(nTf.x, 0.36, nTf.z);
          h.stepStartMs = now;
        }
      }
    }

    const vw = canvasContainer.clientWidth || window.innerWidth;
    const vh = canvasContainer.clientHeight || window.innerHeight;

    const myActor = latestActiveUid !== null ? pawns.get(latestActiveUid) : undefined;
    if (myActor) {
      activeSpotlightRing.visible = true;
      activeSpotlightRing.position.set(
        myActor.rootGroup.position.x,
        0.4,
        myActor.rootGroup.position.z
      );
      activeSpotlightRing.scale.setScalar(1 + Math.sin(elapsed * 4.5) * 0.1);
    } else {
      activeSpotlightRing.visible = false;
    }

    for (const actor of pawns.values()) {
      if (actor.charParts?.mixer) {
        actor.charParts.mixer.update(delta);
      }
      if (actor.charParts?.mountParts) {
        animateMountFrame(actor.charParts.mountParts, elapsed, actor.userId, actor.isHopping);
      }
      if (actor.charParts?.auraSpinGroup) {
        actor.charParts.auraSpinGroup.rotation.y = elapsed * 1.4;
      }

      if (!actor.isHopping) {
        actor.rootGroup.position.lerp(actor.targetPos, Math.min(1, delta * 9));
        actor.rootGroup.rotation.y = actor.targetRotY;
      }

      const hasMount = Boolean(actor.charParts?.mountParts);
      projVec.set(
        actor.rootGroup.position.x,
        actor.rootGroup.position.y + (hasMount ? 2.45 : 1.95),
        actor.rootGroup.position.z
      );
      projVec.project(camera);
      if (projVec.z < 1) {
        const sx = (projVec.x * 0.5 + 0.5) * vw;
        const sy = (-projVec.y * 0.5 + 0.5) * vh;
        actor.tagEl.style.setProperty('--tag-x', `${sx.toFixed(1)}px`);
        actor.tagEl.style.setProperty('--tag-y', `${sy.toFixed(1)}px`);
        actor.tagEl.style.opacity = '1';
      } else {
        actor.tagEl.style.opacity = '0';
      }
    }

    renderer.render(scene, camera);
  };
  animate();

  const onResize = () => {
    if (disposed) return;
    const nw = canvasContainer.clientWidth || window.innerWidth;
    const nh = canvasContainer.clientHeight || window.innerHeight;
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(nw, nh);
  };
  window.addEventListener('resize', onResize);

  return {
    syncWorld,
    playRollAnimation,
    rotateCamera: (deltaAngleRad: number) => {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaAngleRad);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    },
    zoomCamera: (factor: number) => {
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = THREE.MathUtils.clamp(offset.length() * factor, 12, 52);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    },
    resetCamera: () => {
      controls.target.set(0, 0.5, 1.2);
      camera.position.copy(defaultCamPos);
      controls.update();
    },
    focusTile: (tileIndex: number) => {
      const tf = getBoardTileTransform(tileIndex, BOARD_HALF_SPAN);
      controls.target.set(tf.x * 0.65, 0.5, tf.z * 0.65);
      controls.update();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      for (const actor of pawns.values()) {
        if (actor.charParts) actor.charParts.rootGroup.userData.disposed = true;
        actor.tagEl.remove();
      }
      pawns.clear();
      controls.dispose();
      disposeObject3D(scene);
      renderer.dispose();
    },
  };
}
