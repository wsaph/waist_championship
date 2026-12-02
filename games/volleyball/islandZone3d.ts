import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import { projectAndPositionFloatingTag } from '@/engine/scene/floating_tag_utils';
import { convertGroupToStylizedToon, setMaterialOutline } from '@/engine/scene/toon_art_system';
import type { GameIslandZoneContext, GameIslandZoneInstance } from '../types';

export function createVolleyballIslandZone(
  ctx: GameIslandZoneContext
): GameIslandZoneInstance {
  const ov = ctx.zoneOverrides?.volleyball;
  const rawVbZ = ov ? ov.z : -10.5;
  const vbCourtPos = new THREE.Vector3(
    ov ? ov.x : ctx.sportsPlazaX,
    0.08,
    ov ? rawVbZ : Math.max(-(ctx.islandD / 2 - 6.2), Math.min(ctx.islandD / 2 - 6.2, rawVbZ))
  );
  const vbCourtGroup = new THREE.Group();
  vbCourtGroup.position.copy(vbCourtPos);
  if (ov && (ov.scaleX || ov.scaleY || ov.scaleZ)) {
    vbCourtGroup.scale.set(ov.scaleX ?? 1, ov.scaleY ?? 1, ov.scaleZ ?? 1);
  }

  const vbSandPad = new THREE.Mesh(
    new THREE.BoxGeometry(13.6, 0.14, 8.6),
    new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.75 })
  );
  setMaterialOutline(vbSandPad.material, false);
  vbSandPad.position.y = 0.07;
  vbSandPad.receiveShadow = true;
  vbCourtGroup.add(vbSandPad);

  const vbBlueHalf = new THREE.Mesh(
    new THREE.PlaneGeometry(5.95, 7.3),
    new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.32 })
  );
  vbBlueHalf.rotation.x = -Math.PI / 2;
  vbBlueHalf.position.set(-3.05, 0.15, 0);
  const vbRedHalf = new THREE.Mesh(
    new THREE.PlaneGeometry(5.95, 7.3),
    new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.32 })
  );
  vbRedHalf.rotation.x = -Math.PI / 2;
  vbRedHalf.position.set(3.05, 0.15, 0);
  vbCourtGroup.add(vbBlueHalf, vbRedHalf);

  const vbLineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-3.72, 3.72].forEach((lz) => {
    const longLine = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.04, 0.16), vbLineMat);
    longLine.position.set(0, 0.155, lz);
    vbCourtGroup.add(longLine);
  });
  [-6.05, 0, 6.05].forEach((lx) => {
    const shortLine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 7.6), vbLineMat);
    shortLine.position.set(lx, 0.155, 0);
    vbCourtGroup.add(shortLine);
  });

  (
    [
      [-6.1, -3.8, 0x2563eb],
      [-6.1, 3.8, 0x2563eb],
      [6.1, -3.8, 0xe11d48],
      [6.1, 3.8, 0xe11d48],
    ] as const
  ).forEach(([fx, fz, fCol]) => {
    const fPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 1.55, 6),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    fPole.position.set(fx, 0.9, fz);
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.62, 3),
      new THREE.MeshStandardMaterial({ color: fCol, roughness: 0.5 })
    );
    flag.rotation.z = fx < 0 ? Math.PI / 2 : -Math.PI / 2;
    flag.position.set(fx + (fx < 0 ? -0.28 : 0.28), 1.48, fz);
    vbCourtGroup.add(fPole, flag);
  });

  const vbPostMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    metalness: 0.25,
    roughness: 0.35,
  });
  [-4.1, 4.1].forEach((pz) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.75, 10), vbPostMat);
    post.position.set(0, 1.5, pz);
    post.castShadow = true;
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.65, 6),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    antenna.position.set(0, 3.05, pz * 0.9);
    vbCourtGroup.add(post, antenna);
  });

  const vbTopTape = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.16, 8.3),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
    })
  );
  vbTopTape.position.set(0, 2.72, 0);
  vbCourtGroup.add(vbTopTape);

  let vbNetTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const vbNetCanvas = document.createElement('canvas');
    vbNetCanvas.width = 128;
    vbNetCanvas.height = 64;
    const vnCtx = vbNetCanvas.getContext('2d');
    if (vnCtx) {
      vnCtx.clearRect(0, 0, 128, 64);
      vnCtx.strokeStyle = 'rgba(255,255,255,0.88)';
      vnCtx.lineWidth = 3;
      for (let nx = 0; nx <= 128; nx += 16) {
        vnCtx.beginPath();
        vnCtx.moveTo(nx, 0);
        vnCtx.lineTo(nx, 64);
        vnCtx.stroke();
      }
      for (let ny = 0; ny <= 64; ny += 16) {
        vnCtx.beginPath();
        vnCtx.moveTo(0, ny);
        vnCtx.lineTo(128, ny);
        vnCtx.stroke();
      }
    }
    vbNetTex = new THREE.CanvasTexture(vbNetCanvas);
    vbNetTex.wrapS = THREE.RepeatWrapping;
    vbNetTex.wrapT = THREE.RepeatWrapping;
    vbNetTex.repeat.set(4, 1);
  }

  const vbNetPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(8.1, 1.55),
    new THREE.MeshBasicMaterial({
      ...(vbNetTex ? { map: vbNetTex } : { color: 0xffffff, opacity: 0.45 }),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  vbNetPlane.rotation.y = Math.PI / 2;
  vbNetPlane.position.set(0, 1.88, 0);
  vbCourtGroup.add(vbNetPlane);

  const refChair = new THREE.Group();
  const chairWoodMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  (
    [
      [-0.35, -0.35],
      [0.35, -0.35],
      [-0.35, 0.35],
      [0.35, 0.35],
    ] as const
  ).forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6), chairWoodMat);
    leg.position.set(lx, 1.1, lz);
    refChair.add(leg);
  });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.85), chairWoodMat);
  seat.position.y = 2.2;
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(0.95, 0.55, 4),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 })
  );
  canopy.rotation.y = Math.PI / 4;
  canopy.position.y = 3.35;
  refChair.add(seat, canopy);
  refChair.position.set(0, 0.12, -4.85);
  vbCourtGroup.add(refChair);

  let vbBallTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const vbBallCanvas = document.createElement('canvas');
    vbBallCanvas.width = 128;
    vbBallCanvas.height = 64;
    const vbcCtx = vbBallCanvas.getContext('2d');
    if (vbcCtx) {
      const cols = ['#ffffff', '#facc15', '#38bdf8', '#f43f5e', '#ffffff', '#facc15'];
      const sw = 128 / cols.length;
      cols.forEach((cHex, ci) => {
        vbcCtx.fillStyle = cHex;
        vbcCtx.fillRect(ci * sw, 0, sw + 1, 64);
      });
    }
    vbBallTex = new THREE.CanvasTexture(vbBallCanvas);
    vbBallTex.colorSpace = THREE.SRGBColorSpace;
  }

  const vbMascotBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 20, 16),
    new THREE.MeshStandardMaterial({
      ...(vbBallTex ? { map: vbBallTex } : { color: 0xfacc15 }),
      roughness: 0.3,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.18,
    })
  );
  vbMascotBall.position.set(0, 3.85, 0);
  vbMascotBall.castShadow = true;
  vbCourtGroup.add(vbMascotBall);
  convertGroupToStylizedToon(vbCourtGroup, { outline: true });
  ctx.scene.add(vbCourtGroup);

  const vbCourtTagEl = document.createElement('div');
  vbCourtTagEl.className = 'player-tag cursor-pointer';
  vbCourtTagEl.onclick = () => {
    ctx.focusCamera(
      new THREE.Vector3(vbCourtPos.x, 1.8, vbCourtPos.z),
      new THREE.Vector3(vbCourtPos.x, 8.2, vbCourtPos.z + 13.5)
    );
    const liveVb = ctx.getLiveLobby('volleyball');
    if (liveVb?.status === 'started') {
      return;
    }
    if (ctx.isNearZone('volleyball')) {
      ctx.openGame({
        gameId: 'volleyball',
        roomCode: '7777',
        mode: liveVb?.mode || '2v2',
        isHost: false,
      });
    } else if (ctx.getWalkingSpectatorId() !== null) {
      ctx.walkSpectatorTo(new THREE.Vector3(vbCourtPos.x - 2.2, 0.2, vbCourtPos.z + 1.5));
    }
  };
  ctx.labelsContainer.appendChild(vbCourtTagEl);

  let renderedTagSig = '';
  const tempProj = new THREE.Vector3();

  return {
    gameId: 'volleyball',
    group: vbCourtGroup,
    position: vbCourtPos,
    proximityRadius: ov?.proximityRadius ?? 6.8,
    update: ({ elapsed, camera, viewportWidth, viewportHeight, minVisibleY = 0, tagLayout }) => {
      const liveVb = ctx.getLiveLobby('volleyball');

      const nextTagSig = liveVb
        ? `${liveVb.status}|${liveVb.mode}|${liveVb.count}|${liveVb.max}|${liveVb.scoreLeft ?? 0}|${liveVb.scoreRight ?? 0}`
        : 'idle';
      if (nextTagSig !== renderedTagSig) {
        renderedTagSig = nextTagSig;
        if (liveVb?.status === 'started') {
          vbCourtTagEl.innerHTML = `
            <div class="player-tag-pill player-tag-pill--live">
              🔒 🏐 วอลเลย์บอล ${liveVb.scoreLeft ?? 0}:${liveVb.scoreRight ?? 0}<span class="tag-detail"> • ${(liveVb.mode || '2v2').toUpperCase()} กำลังแข่ง</span>
            </div>
          `;
        } else if (liveVb?.status === 'waiting') {
          vbCourtTagEl.innerHTML = `
            <div class="player-tag-pill player-tag-pill--waiting">
              🟢 🏐 วอลเลย์บอล (${liveVb.count}/${liveVb.max})<span class="tag-detail"> • ${(liveVb.mode || '2v2').toUpperCase()} ร่วมตี้!</span>
            </div>
          `;
        } else {
          vbCourtTagEl.innerHTML = `
            <div class="player-tag-pill">
              🏐 วอลเลย์บอล<span class="tag-detail"> • หิมะ 1v1/2v2</span>
            </div>
          `;
        }
      }

      vbMascotBall.position.set(0, 3.85 + Math.sin(elapsed * 2.8) * 0.32, 0);
      vbMascotBall.rotation.y = elapsed * 1.4;
      vbMascotBall.rotation.z = elapsed * 0.7;

      const vbTagY = vbCourtPos.y + 5.1 * (ov?.scaleY ?? 1);
      if (tagLayout) {
        const isLive = Boolean(liveVb && (liveVb.status === 'started' || liveVb.status === 'waiting'));
        tagLayout.submit({
          el: vbCourtTagEl,
          worldX: vbCourtPos.x,
          worldY: vbTagY,
          worldZ: vbCourtPos.z,
          category: isLive ? 'sports_live' : 'sports',
          fullWidth: 185,
          compactWidth: 112,
          height: 28,
          nearWalkerRadius: 12,
        });
      } else {
        projectAndPositionFloatingTag({
          tagEl: vbCourtTagEl,
          worldX: vbCourtPos.x,
          worldY: vbTagY,
          worldZ: vbCourtPos.z,
          camera,
          viewportWidth,
          viewportHeight,
          minVisibleY,
          tempVec: tempProj,
        });
      }
    },
    dispose: () => {
      vbCourtTagEl.remove();
      ctx.scene.remove(vbCourtGroup);
      disposeObject3D(vbCourtGroup);
    },
  };
}
