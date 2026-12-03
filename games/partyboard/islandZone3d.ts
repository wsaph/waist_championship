import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import { projectAndPositionFloatingTag } from '@/engine/scene/floating_tag_utils';
import {
  CONTACT_SHADOW_DEFAULT_Y,
  ROOF_SNOW_WHITE_HEX,
  convertGroupToStylizedToon,
  createSoftContactShadowMesh,
} from '@/engine/scene/toon_art_system';
import type { GameIslandZoneContext, GameIslandZoneInstance } from '../types';

export const PARTYBOARD_DEFAULT_POS = { x: 58.5, z: 26.5 } as const;

export function createPartyBoardIslandZone(
  ctx: GameIslandZoneContext
): GameIslandZoneInstance {
  const ov = ctx.zoneOverrides?.partyboard;
  const pos = new THREE.Vector3(
    ov ? ov.x : PARTYBOARD_DEFAULT_POS.x,
    0.2,
    ov ? ov.z : PARTYBOARD_DEFAULT_POS.z
  );

  const rootGroup = new THREE.Group();
  rootGroup.position.copy(pos);
  rootGroup.rotation.y = ov?.rotY ?? -0.42;
  if (ov && (ov.scaleX || ov.scaleY || ov.scaleZ)) {
    rootGroup.scale.set(ov.scaleX ?? 1, ov.scaleY ?? 1, ov.scaleZ ?? 1);
  }
  const tagYOffset = ov?.scaleY ? 5.6 * ov.scaleY : 5.6;

  rootGroup.add(
    createSoftContactShadowMesh(3.85, 3.85, {
      y: CONTACT_SHADOW_DEFAULT_Y - pos.y,
      opacity: 0.34,
    })
  );

  const timberDarkMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.8 });
  const timberWarmMat = new THREE.MeshStandardMaterial({ color: 0x9a5b2c, roughness: 0.72 });
  const snowMat = new THREE.MeshStandardMaterial({
    color: ROOF_SNOW_WHITE_HEX,
    emissive: 0xf0f9ff,
    emissiveIntensity: 0.1,
    roughness: 0.7,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.42,
    metalness: 0.48,
    roughness: 0.28,
  });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
  const boardBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5 });

  // Circular Snow-Rimmed Wooden Pavilion Deck
  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(3.45, 3.7, 0.28, 24),
    timberWarmMat
  );
  deck.position.y = 0.14;
  deck.receiveShadow = true;
  deck.castShadow = true;
  const deckTrim = new THREE.Mesh(
    new THREE.TorusGeometry(3.46, 0.09, 8, 28),
    goldMat
  );
  deckTrim.rotation.x = Math.PI / 2;
  deckTrim.position.y = 0.28;
  rootGroup.add(deck, deckTrim);

  // Central Tabletop Board Pedestal
  const tableLeg = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.65, 1.02, 12),
    timberDarkMat
  );
  tableLeg.position.y = 0.78;
  tableLeg.castShadow = true;

  const tableTop = new THREE.Mesh(
    new THREE.BoxGeometry(2.65, 0.18, 2.25),
    timberWarmMat
  );
  tableTop.position.y = 1.35;
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;

  const boardBase = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.06, 1.9),
    boardBlueMat
  );
  boardBase.position.y = 1.46;
  rootGroup.add(tableLeg, tableTop, boardBase);

  // Miniature colorful board squares on top of table
  const tilePalette = [0x4ade80, 0xfde047, 0x38bdf8, 0xf472b6, 0xfb923c, 0xc084fc];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      const sq = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.04, 0.34),
        new THREE.MeshStandardMaterial({
          color: tilePalette[(r * 5 + c) % tilePalette.length],
          roughness: 0.5,
        })
      );
      sq.position.set(-0.84 + c * 0.42, 1.505, -0.6 + r * 0.4);
      rootGroup.add(sq);
    }
  }

  // 4 Colorful Stools around the Party Table
  const stoolColors = [0xef4444, 0x38bdf8, 0x22c55e, 0xf59e0b];
  const stoolCoords: ReadonlyArray<[number, number]> = [
    [-2.05, 0],
    [2.05, 0],
    [0, -1.85],
    [0, 1.85],
  ];
  stoolCoords.forEach(([sx, sz], idx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.68, 8), timberDarkMat);
    leg.position.set(sx, 0.6, sz);
    const cushion = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: stoolColors[idx], roughness: 0.55 })
    );
    cushion.position.set(sx, 0.98, sz);
    cushion.castShadow = true;
    rootGroup.add(leg, cushion);
  });

  // 4 Festive Corner Lantern Posts + Overhead Cross-Beams + Snow-Dusted Pavilion Roof Ring
  const postOffsets: ReadonlyArray<[number, number]> = [
    [-2.45, -2.25],
    [2.45, -2.25],
    [-2.45, 2.25],
    [2.45, 2.25],
  ];
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffe8a3,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.72,
    roughness: 0.25,
  });
  postOffsets.forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.35, 8), timberDarkMat);
    post.position.set(px, 1.92, pz);
    post.castShadow = true;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), lanternGlassMat);
    lamp.position.set(px, 3.38, pz);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.22, 8), crimsonMat);
    cap.position.set(px, 3.66, pz);
    const capSnow = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.12, 8), snowMat);
    capSnow.position.set(px, 3.74, pz);
    rootGroup.add(post, lamp, cap, capSnow);
  });

  // Giant Floating Golden Party Die hovering above the table!
  const floatingDiceGroup = new THREE.Group();
  floatingDiceGroup.position.set(0, 3.35, 0);
  const diceBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 1.18, 1.18),
    new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef08a,
      emissiveIntensity: 0.22,
      roughness: 0.3,
    })
  );
  diceBody.castShadow = true;
  floatingDiceGroup.add(diceBody);

  // Decorative dice pips on all 6 faces
  const pipRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
  const pipDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 });
  const pipGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const addPip = (x: number, y: number, z: number, red = false) => {
    const pip = new THREE.Mesh(pipGeo, red ? pipRedMat : pipDarkMat);
    pip.position.set(x, y, z);
    floatingDiceGroup.add(pip);
  };
  // +Z face (1 big red pip)
  addPip(0, 0, 0.59, true);
  // -Z face (6 pips)
  [-0.28, 0.28].forEach((x) => {
    [-0.3, 0, 0.3].forEach((y) => addPip(x, y, -0.59, true));
  });
  // +X face (4 pips)
  [-0.26, 0.26].forEach((y) => {
    [-0.26, 0.26].forEach((z) => addPip(0.59, y, z, false));
  });
  // -X face (3 pips)
  addPip(-0.59, -0.28, -0.28, false);
  addPip(-0.59, 0, 0, false);
  addPip(-0.59, 0.28, 0.28, false);
  // +Y face (5 pips)
  addPip(0, 0.59, 0, false);
  [-0.28, 0.28].forEach((x) => {
    [-0.28, 0.28].forEach((z) => addPip(x, 0.59, z, false));
  });
  // -Y face (2 pips)
  addPip(-0.26, -0.59, -0.26, false);
  addPip(0.26, -0.59, 0.26, false);

  const diceAuraRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 8, 24), goldMat);
  diceAuraRing.rotation.x = Math.PI / 2;
  diceAuraRing.position.set(0, 2.38, 0);
  rootGroup.add(floatingDiceGroup, diceAuraRing);

  convertGroupToStylizedToon(rootGroup, { outline: true });
  ctx.scene.add(rootGroup);

  const tagEl = document.createElement('div');
  tagEl.className = 'player-tag cursor-pointer';
  tagEl.onclick = () => {
    ctx.focusCamera(
      new THREE.Vector3(pos.x, 2.4, pos.z),
      new THREE.Vector3(pos.x - 4.8, 6.2, pos.z + 9.4)
    );
    const liveLobby = ctx.getLiveLobby('partyboard');
    if (liveLobby?.status === 'started') {
      return;
    }
    if (ctx.isNearZone('partyboard')) {
      ctx.openGame({ gameId: 'partyboard', isHost: false });
    } else if (ctx.getWalkingSpectatorId() !== null) {
      ctx.walkSpectatorTo(new THREE.Vector3(pos.x - 3.6, 0.2, pos.z + 2.8));
    }
  };
  ctx.labelsContainer.appendChild(tagEl);

  let renderedTagSig = '';
  const tempProj = new THREE.Vector3();

  return {
    gameId: 'partyboard',
    group: rootGroup,
    position: pos,
    proximityRadius: ov?.proximityRadius ?? 6.8,
    update: ({ elapsed, camera, viewportWidth, viewportHeight, minVisibleY = 0, tagLayout }) => {
      const liveLobby = ctx.getLiveLobby('partyboard');
      const isBusyOrWaiting = Boolean(
        liveLobby && (liveLobby.status === 'started' || liveLobby.status === 'waiting')
      );

      floatingDiceGroup.rotation.y = elapsed * (isBusyOrWaiting ? 1.8 : 0.85);
      floatingDiceGroup.rotation.x = Math.sin(elapsed * 1.1) * 0.35;
      floatingDiceGroup.position.y = 3.35 + Math.sin(elapsed * 2.2) * 0.24;
      diceAuraRing.rotation.z = -elapsed * 0.9;
      diceAuraRing.scale.setScalar(1 + Math.sin(elapsed * 3.0) * (isBusyOrWaiting ? 0.1 : 0.04));

      const nextTagSig = liveLobby
        ? `${liveLobby.status}|${liveLobby.count}|${liveLobby.max}`
        : 'idle';
      if (nextTagSig !== renderedTagSig) {
        renderedTagSig = nextTagSig;
        if (liveLobby?.status === 'started') {
          tagEl.innerHTML = `
            <div class="player-tag-pill player-tag-pill--live">
              🔒 🎲 บอร์ดปาร์ตี้ (${liveLobby.count} คน)<span class="tag-detail"> • กำลังทอยเต๋า</span>
            </div>
          `;
        } else if (liveLobby?.status === 'waiting') {
          tagEl.innerHTML = `
            <div class="player-tag-pill player-tag-pill--waiting">
              🟢 🎲 บอร์ดปาร์ตี้ (${liveLobby.count}/${liveLobby.max})<span class="tag-detail"> • รอเพื่อนร่วมวง!</span>
            </div>
          `;
        } else {
          tagEl.innerHTML = `
            <div class="player-tag-pill">
              🎲 บอร์ดปาร์ตี้<span class="tag-detail"> • ทอยเต๋า 2–4 คน</span>
            </div>
          `;
        }
      }

      if (tagLayout) {
        tagLayout.submit({
          el: tagEl,
          worldX: pos.x,
          worldY: pos.y + tagYOffset,
          worldZ: pos.z,
          category: isBusyOrWaiting ? 'sports_live' : 'sports',
          fullWidth: 185,
          compactWidth: 102,
          height: 28,
          nearWalkerRadius: 11,
        });
      } else {
        projectAndPositionFloatingTag({
          tagEl,
          worldX: pos.x,
          worldY: pos.y + tagYOffset,
          worldZ: pos.z,
          camera,
          viewportWidth,
          viewportHeight,
          minVisibleY,
          tempVec: tempProj,
        });
      }
    },
    dispose: () => {
      tagEl.remove();
      ctx.scene.remove(rootGroup);
      disposeObject3D(rootGroup);
    },
  };
}
