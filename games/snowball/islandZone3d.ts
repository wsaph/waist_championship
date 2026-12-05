import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import { projectAndPositionFloatingTag } from '@/engine/scene/floating_tag_utils';
import {
  CONTACT_SHADOW_DEFAULT_Y,
  ISLAND_SEA_LEVEL_Y,
  ISLAND_SNOW_GROUND_HEX,
  ROOF_SNOW_WHITE_HEX,
  convertGroupToStylizedToon,
  createSoftContactShadowMesh,
  setMaterialOutline,
} from '@/engine/scene/toon_art_system';
import type { GameIslandZoneContext, GameIslandZoneInstance } from '../types';

export const SNOWBALL_DEFAULT_POS = { x: 106.5, z: 0.0 } as const;

export const SNOWBALL_MINIMAP_EXTENSIONS = [
  {
    id: 'snowball_bridge',
    minX: 76.5,
    maxX: 95.5,
    minZ: -3.6,
    maxZ: 3.6,
    kind: 'bridge' as const,
  },
  {
    id: 'snowball_islet',
    minX: 92.5,
    maxX: 120.5,
    minZ: -13.0,
    maxZ: 13.0,
    cornerRadius: 6.5,
    kind: 'islet' as const,
  },
] as const;

function createRoundedPlateauGeometry(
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
    bevelThickness: 0.12,
    bevelSize: 0.42,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(Math.PI / 2);
  // Shift so top snow surface rests cleanly at local Y = 0
  geo.translate(0, -0.12, 0);
  return geo;
}

export function createSnowballIslandZone(
  ctx: GameIslandZoneContext
): GameIslandZoneInstance {
  const ov = ctx.zoneOverrides?.snowball;
  const pos = new THREE.Vector3(
    ov ? ov.x : SNOWBALL_DEFAULT_POS.x,
    0.0,
    ov ? ov.z : SNOWBALL_DEFAULT_POS.z
  );

  const rootGroup = new THREE.Group();
  rootGroup.position.copy(pos);
  if (ov && (ov.scaleX || ov.scaleY || ov.scaleZ)) {
    rootGroup.scale.set(ov.scaleX ?? 1, ov.scaleY ?? 1, ov.scaleZ ?? 1);
  }

  const seaLevel = ISLAND_SEA_LEVEL_Y;
  const cliffHeight = Math.abs(seaLevel) + 1.4;

  // Materials
  const snowGroundMat = new THREE.MeshStandardMaterial({
    color: ISLAND_SNOW_GROUND_HEX,
    emissive: 0xf0f9ff,
    emissiveIntensity: 0.08,
    roughness: 0.78,
  });
  setMaterialOutline(snowGroundMat, false);

  const cliffRockMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.9,
  });
  setMaterialOutline(cliffRockMat, false);

  const seafoamMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.36,
  });

  const snowBlockMat = new THREE.MeshStandardMaterial({
    color: ROOF_SNOW_WHITE_HEX,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.14,
    roughness: 0.6,
  });
  const woodDeckMat = new THREE.MeshStandardMaterial({ color: 0xb67b4b, roughness: 0.78 });
  setMaterialOutline(woodDeckMat, false);
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.85 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.38,
    roughness: 0.32,
  });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffe8a3,
    emissive: 0xffbe55,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });

  // 1. East Snow Fort Islet Terrain Plateau (28m × 26m rounded snow cap flush at Y=0.06 + volcanic cliff skirt)
  const snowSlab = new THREE.Mesh(createRoundedPlateauGeometry(27.6, 25.6, 0.55, 6.4), snowGroundMat);
  snowSlab.position.set(0, 0.06, 0);
  snowSlab.receiveShadow = true;
  rootGroup.add(snowSlab);

  const cliffSkirt = new THREE.Mesh(
    createRoundedPlateauGeometry(26.4, 24.4, cliffHeight, 6.0),
    cliffRockMat
  );
  cliffSkirt.position.set(0, -0.45, 0);
  cliffSkirt.userData.nonWalkable = true;
  rootGroup.add(cliffSkirt);

  const foamRing = new THREE.Mesh(createRoundedPlateauGeometry(29.6, 27.6, 0.08, 7.2), seafoamMat);
  foamRing.position.set(0, seaLevel + 0.12, 0);
  foamRing.userData.nonWalkable = true;
  rootGroup.add(foamRing);

  // 2. Snow-Rimmed Wooden Bridge connecting main island (world X=76.5 -> 95.2 => wide 7.2m deck flush at Y=0.08!)
  const bridgeGroup = new THREE.Group();
  const bridgeStartLocalX = 76.5 - pos.x; // ~ -30.0
  const bridgeEndLocalX = 95.2 - pos.x; // ~ -11.3
  const bridgeLen = bridgeEndLocalX - bridgeStartLocalX;
  const bridgeCenterX = (bridgeStartLocalX + bridgeEndLocalX) * 0.5;
  const bridgeWidth = 7.2;
  const railZ = 3.35;

  const bridgeDeck = new THREE.Mesh(
    new THREE.BoxGeometry(bridgeLen, 0.24, bridgeWidth),
    woodDeckMat
  );
  bridgeDeck.position.set(bridgeCenterX, -0.04, 0);
  bridgeDeck.receiveShadow = true;
  bridgeDeck.castShadow = true;
  bridgeGroup.add(bridgeDeck);

  // Flush bridge plank inlays (Y=0.082 so shoes at Y=0.20 glide seamlessly without any raised step!)
  const plankCount = 15;
  for (let i = 0; i < plankCount; i++) {
    const px = bridgeStartLocalX + ((i + 0.5) / plankCount) * bridgeLen;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.012, bridgeWidth - 0.35), woodDarkMat);
    strip.position.set(px, 0.082, 0);
    bridgeGroup.add(strip);
  }

  const pilingXs = [
    bridgeStartLocalX + 2.0,
    bridgeStartLocalX + bridgeLen * 0.36,
    bridgeStartLocalX + bridgeLen * 0.64,
    bridgeEndLocalX - 2.0,
  ];
  const pilingH = Math.abs(seaLevel) + 1.6;
  for (const px of pilingXs) {
    for (const pz of [-railZ, railZ]) {
      const piling = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.26, pilingH, 8),
        woodDarkMat
      );
      piling.position.set(px, -pilingH * 0.5 + 0.04, pz);
      piling.userData.nonWalkable = true;
      bridgeGroup.add(piling);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.35, 8), woodDarkMat);
      post.position.set(px, 0.74, pz);
      post.userData.ignoreCameraCollision = true;
      post.userData.nonWalkable = true;
      bridgeGroup.add(post);

      // Warm bridge harbor lanterns at the entrance and islet arrival posts
      if (px === pilingXs[0] || px === pilingXs[pilingXs.length - 1]) {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), lanternGlassMat);
        lamp.position.set(px, 1.54, pz);
        lamp.userData.ignoreCameraCollision = true;
        lamp.userData.nonWalkable = true;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.22, 8), snowBlockMat);
        cap.position.set(px, 1.8, pz);
        cap.userData.ignoreCameraCollision = true;
        cap.userData.nonWalkable = true;
        bridgeGroup.add(lamp, cap);
      }
    }
  }

  for (const pz of [-railZ, railZ]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(bridgeLen - 1.4, 0.14, 0.16), woodDeckMat);
    rail.position.set(bridgeCenterX, 1.1, pz);
    rail.userData.ignoreCameraCollision = true;
    rail.userData.nonWalkable = true;
    const snowCap = new THREE.Mesh(
      new THREE.BoxGeometry(bridgeLen - 1.6, 0.08, 0.2),
      snowBlockMat
    );
    snowCap.position.set(bridgeCenterX, 1.2, pz);
    snowCap.userData.ignoreCameraCollision = true;
    snowCap.userData.nonWalkable = true;
    bridgeGroup.add(rail, snowCap);
  }
  rootGroup.add(bridgeGroup);

  // 3. Snowball Arena Court Floor (crisp at Y=0.10 above snowSlab Y=0.06, under character feet Y=0.20)
  const courtBlue = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 0.06, 13.4),
    new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.72 })
  );
  setMaterialOutline(courtBlue.material, false);
  courtBlue.position.set(-4.65, 0.1, 0);
  courtBlue.receiveShadow = true;

  const courtRed = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 0.06, 13.4),
    new THREE.MeshStandardMaterial({ color: 0xffe4e6, roughness: 0.72 })
  );
  setMaterialOutline(courtRed.material, false);
  courtRed.position.set(4.65, 0.1, 0);
  courtRed.receiveShadow = true;
  rootGroup.add(courtBlue, courtRed);

  // Center dashed dodgeball line & center ring
  for (let i = -5; i <= 5; i++) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.72), goldMat);
    dash.position.set(0, 0.145, i * 1.18);
    rootGroup.add(dash);
  }
  const centerRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.07, 8, 28), goldMat);
  centerRing.rotation.x = Math.PI / 2;
  centerRing.position.set(0, 0.145, 0);
  rootGroup.add(centerRing);

  // 4. Four 3D Snow Fort Battlements in North/South lanes (leaving a wide 6.3m open walkway down Z=0!)
  const buildSnowFortWall = (xPos: number, zPos: number, teamMat: THREE.Material, withFlag: boolean) => {
    const fg = new THREE.Group();
    fg.userData.nonWalkable = true;
    fg.position.set(xPos, 0.12, zPos);
    fg.add(
      createSoftContactShadowMesh(1.75, 3.6, {
        y: CONTACT_SHADOW_DEFAULT_Y - 0.12,
        opacity: 0.28,
      })
    );
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.32, 2.95), snowBlockMat);
    baseWall.position.y = 0.66;
    baseWall.castShadow = true;
    baseWall.receiveShadow = true;
    fg.add(baseWall);

    for (const cz of [-0.95, 0, 0.95]) {
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.5, 0.72), snowBlockMat);
      merlon.position.set(0, 1.5, cz);
      merlon.castShadow = true;
      fg.add(merlon);
    }
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.22, 3.0), teamMat);
    trim.position.y = 0.7;
    fg.add(trim);

    let flag: THREE.Mesh | null = null;
    if (withFlag) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), woodDarkMat);
      pole.position.set(xPos < 0 ? -0.85 : 0.85, 2.1, -1.55);
      flag = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.82, 0.08), teamMat);
      flag.position.set(xPos < 0 ? -0.15 : 0.15, 3.65, -1.55);
      fg.add(pole, flag);
    }
    return { group: fg, flag };
  };

  const blueFortN = buildSnowFortWall(-6.4, -4.7, blueMat, true);
  const blueFortS = buildSnowFortWall(-6.4, 4.7, blueMat, false);
  const redFortN = buildSnowFortWall(6.4, -4.7, redMat, true);
  const redFortS = buildSnowFortWall(6.4, 4.7, redMat, false);
  rootGroup.add(blueFortN.group, blueFortS.group, redFortN.group, redFortS.group);

  // 5. Giant Jolly Snowman Referee at North Rim (local (0, 0, -9.6) — matches collider!)
  const snowmanGroup = new THREE.Group();
  snowmanGroup.userData.nonWalkable = true;
  snowmanGroup.position.set(0, 0.2, -9.6);
  snowmanGroup.add(
    createSoftContactShadowMesh(3.4, 3.4, {
      y: CONTACT_SHADOW_DEFAULT_Y - 0.2,
      opacity: 0.34,
    })
  );
  const smBase = new THREE.Mesh(new THREE.SphereGeometry(1.55, 16, 14), snowBlockMat);
  smBase.position.y = 1.3;
  smBase.castShadow = true;
  const smMid = new THREE.Mesh(new THREE.SphereGeometry(1.12, 16, 14), snowBlockMat);
  smMid.position.y = 3.15;
  smMid.castShadow = true;
  const smHead = new THREE.Mesh(new THREE.SphereGeometry(0.78, 14, 12), snowBlockMat);
  smHead.position.y = 4.65;
  smHead.castShadow = true;

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.18, 8, 18), redMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 3.96;

  const carrot = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.72, 8),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 })
  );
  carrot.rotation.x = Math.PI / 2;
  carrot.position.set(0, 4.66, 0.92);

  const coalMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
  for (const ex of [-0.26, 0.26]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), coalMat);
    eye.position.set(ex, 4.86, 0.68);
    snowmanGroup.add(eye);
  }
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.14, 14), coalMat);
  hatBrim.position.y = 5.34;
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.85, 14), coalMat);
  hatTop.position.y = 5.8;
  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.69, 0.18, 14), goldMat);
  hatBand.position.y = 5.48;

  snowmanGroup.add(smBase, smMid, smHead, scarf, carrot, hatBrim, hatTop, hatBand);
  rootGroup.add(snowmanGroup);

  // 6. Animated Parabolic Snowballs Arcing Overhead (Visual Life Cue!)
  const mascotBallBlue = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), snowBlockMat);
  const mascotBallGold = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), goldMat);
  mascotBallBlue.userData.nonWalkable = true;
  mascotBallGold.userData.nonWalkable = true;
  mascotBallBlue.castShadow = true;
  mascotBallGold.castShadow = true;
  rootGroup.add(mascotBallBlue, mascotBallGold);

  convertGroupToStylizedToon(rootGroup, { outline: true });
  ctx.scene.add(rootGroup);

  // Floating 3D HTML Tag
  const tagEl = document.createElement('div');
  tagEl.className = 'player-tag cursor-pointer';
  tagEl.onclick = () => {
    ctx.focusCamera(
      new THREE.Vector3(pos.x, 2.5, pos.z),
      new THREE.Vector3(pos.x - 10.5, 10.5, pos.z + 15.5)
    );
    const liveLobby = ctx.getLiveLobby('snowball');
    if (liveLobby?.status === 'started') {
      return;
    }
    if (ctx.isNearZone('snowball')) {
      ctx.openGame({ gameId: 'snowball', isHost: false });
    } else if (ctx.getWalkingSpectatorId() !== null) {
      // Walk player cleanly across the wooden bridge straight onto the open center of the Snow Fort Islet!
      ctx.walkSpectatorTo(new THREE.Vector3(pos.x, 0.2, pos.z));
    }
  };
  ctx.labelsContainer.appendChild(tagEl);

  let renderedTagSig = '';
  const tempProj = new THREE.Vector3();

  return {
    gameId: 'snowball',
    group: rootGroup,
    position: pos,
    proximityRadius: ov?.proximityRadius ?? 11.5,
    update: ({ elapsed, camera, viewportWidth, viewportHeight, minVisibleY = 0, tagLayout }) => {
      const liveLobby = ctx.getLiveLobby('snowball');
      const isBusyOrWaiting = Boolean(
        liveLobby && (liveLobby.status === 'started' || liveLobby.status === 'waiting')
      );

      // Gentle Snowman referee bob & team banner wave
      snowmanGroup.rotation.y = Math.sin(elapsed * 0.9) * 0.16;
      snowmanGroup.position.y = 0.2 + Math.abs(Math.sin(elapsed * 1.9)) * 0.12;
      if (blueFortN.flag) blueFortN.flag.rotation.y = Math.sin(elapsed * 3.1) * 0.22;
      if (redFortN.flag) redFortN.flag.rotation.y = Math.sin(elapsed * 3.1 + 1.2) * 0.22;

      // Parabolic snowballs tossing back and forth over the Snow Fort arena!
      const speedMult = isBusyOrWaiting ? 1.55 : 0.85;
      const t1 = (elapsed * 0.55 * speedMult) % 1;
      mascotBallBlue.position.set(
        -5.4 + t1 * 10.8,
        1.4 + 4 * 2.8 * t1 * (1 - t1),
        -2.2 + Math.sin(t1 * Math.PI) * 1.1
      );
      const t2 = (elapsed * 0.55 * speedMult + 0.5) % 1;
      mascotBallGold.position.set(
        5.4 - t2 * 10.8,
        1.4 + 4 * 3.1 * t2 * (1 - t2),
        2.2 - Math.sin(t2 * Math.PI) * 1.1
      );

      const nextTagSig = liveLobby
        ? `${liveLobby.status}|${liveLobby.count}|${liveLobby.max}|${liveLobby.scoreLeft ?? 0}|${liveLobby.scoreRight ?? 0}`
        : 'idle';
      if (nextTagSig !== renderedTagSig) {
        renderedTagSig = nextTagSig;
        if (liveLobby?.status === 'started') {
          tagEl.innerHTML = `
            <div class="player-tag-pill player-tag-pill--live">
              🔒 ❄️ ปาหิมะ RPG ${liveLobby.scoreLeft ?? 0}:${liveLobby.scoreRight ?? 0}<span class="tag-detail"> • กำลังแข่ง 3v3</span>
            </div>
          `;
        } else if (liveLobby?.status === 'waiting') {
          tagEl.innerHTML = `
            <div class="player-tag-pill player-tag-pill--waiting">
              🟢 ❄️ ปาหิมะ RPG (${liveLobby.count}/${liveLobby.max})<span class="tag-detail"> • รอเพื่อนร่วมทีม!</span>
            </div>
          `;
        } else {
          tagEl.innerHTML = `
            <div class="player-tag-pill">
              ❄️ ศึกปาหิมะ RPG<span class="tag-detail"> • 3v3 • 5 อาชีพ</span>
            </div>
          `;
        }
      }

      const tagY = pos.y + 7.1;
      if (tagLayout) {
        tagLayout.submit({
          el: tagEl,
          worldX: pos.x,
          worldY: tagY,
          worldZ: pos.z,
          category: isBusyOrWaiting ? 'sports_live' : 'sports',
          fullWidth: 195,
          compactWidth: 108,
          height: 28,
          nearWalkerRadius: 14,
        });
      } else {
        projectAndPositionFloatingTag({
          tagEl,
          worldX: pos.x,
          worldY: tagY,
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
