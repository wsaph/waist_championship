import * as THREE from 'three';
import type { ResolvedQualityTier } from '@/engine/scene/scene_manager';
import { CLOUD_GROUND_Y, type FirecrackerTypeId } from './catalog';
import { playFirecrackerSfx } from './bgm';

interface FcParticle {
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
  gravity: number;
}

interface ActiveFirecracker {
  type: Exclude<FirecrackerTypeId, 'sparkler'>;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  spinAngle: number;
  emitAcc: number;
  popped: boolean;
  mesh: THREE.Object3D;
  senderUserId: number | null;
}

export interface FirecrackersController {
  group: THREE.Group;
  spawn: (opts: {
    type: Exclude<FirecrackerTypeId, 'sparkler'>;
    fromX: number;
    fromZ: number;
    dirX: number;
    dirZ: number;
    senderUserId?: number | null;
    allowAudio?: boolean;
  }) => void;
  update: (
    delta: number,
    onPopSnapNear?: (x: number, z: number, senderUserId: number | null) => void
  ) => void;
  dispose: () => void;
}

export function createFirecrackersController(
  qualityTier: ResolvedQualityTier
): FirecrackersController {
  const group = new THREE.Group();
  group.name = 'new-year-firecrackers';

  const maxParticles = qualityTier === 'lite' ? 320 : qualityTier === 'medium' ? 560 : 880;
  const positions = new Float32Array(maxParticles * 3);
  const colors = new Float32Array(maxParticles * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  pGeo.setDrawRange(0, 0);

  const pMat = new THREE.PointsMaterial({
    size: 0.42,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  group.add(points);

  // Shared lightweight geometries & materials
  const coneGeo = new THREE.ConeGeometry(0.18, 0.52, 8);
  const sphereGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const discGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 10);
  const tubeGeo = new THREE.BoxGeometry(0.65, 0.09, 0.14);

  const matGold = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
  });
  const matWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const matRed = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x991b1b,
    emissiveIntensity: 0.35,
  });
  const matSpinner = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0xec4899,
    emissiveIntensity: 0.55,
  });

  const particles: FcParticle[] = [];
  const active: ActiveFirecracker[] = [];

  const pushP = (p: FcParticle) => {
    if (particles.length >= maxParticles) particles.shift();
    particles.push(p);
  };

  return {
    group,
    spawn({ type, fromX, fromZ, dirX, dirZ, senderUserId = null, allowAudio = true }) {
      if (active.length >= 16) return;
      const len = Math.hypot(dirX, dirZ);
      const nx = len > 0.01 ? dirX / len : 0;
      const nz = len > 0.01 ? dirZ / len : -1;

      if (type === 'pop_snap') {
        const mesh = new THREE.Mesh(sphereGeo, matWhite);
        mesh.position.set(fromX, CLOUD_GROUND_Y + 1.05, fromZ);
        group.add(mesh);
        active.push({
          type,
          x: fromX,
          y: CLOUD_GROUND_Y + 1.05,
          z: fromZ,
          vx: nx * 6.8 + (Math.random() - 0.5) * 1.4,
          vy: 3.4,
          vz: nz * 6.8 + (Math.random() - 0.5) * 1.4,
          age: 0,
          life: 1.5,
          spinAngle: 0,
          emitAcc: 0,
          popped: false,
          mesh,
          senderUserId,
        });
      } else if (type === 'spinner') {
        const mesh = new THREE.Mesh(discGeo, matSpinner);
        const sx = fromX + nx * 1.4;
        const sz = fromZ + nz * 1.4;
        mesh.position.set(sx, CLOUD_GROUND_Y + 0.08, sz);
        group.add(mesh);
        if (allowAudio) playFirecrackerSfx('spinner');
        active.push({
          type,
          x: sx,
          y: CLOUD_GROUND_Y + 0.08,
          z: sz,
          vx: nx * 3.8,
          vy: 0,
          vz: nz * 3.8,
          age: 0,
          life: 3.2,
          spinAngle: Math.random() * Math.PI * 2,
          emitAcc: 0,
          popped: false,
          mesh,
          senderUserId,
        });
      } else if (type === 'fountain') {
        const mesh = new THREE.Mesh(coneGeo, matGold);
        const sx = fromX + nx * 1.7;
        const sz = fromZ + nz * 1.7;
        mesh.position.set(sx, CLOUD_GROUND_Y + 0.26, sz);
        group.add(mesh);
        if (allowAudio) playFirecrackerSfx('fountain');
        active.push({
          type,
          x: sx,
          y: CLOUD_GROUND_Y + 0.45,
          z: sz,
          vx: 0,
          vy: 0,
          vz: 0,
          age: 0,
          life: 4.4,
          spinAngle: 0,
          emitAcc: 0,
          popped: false,
          mesh,
          senderUserId,
        });
      } else {
        // string_cracker (ประทัดสายแดง)
        const mesh = new THREE.Mesh(tubeGeo, matRed);
        const sx = fromX + nx * 1.9;
        const sz = fromZ + nz * 1.9;
        mesh.position.set(sx, CLOUD_GROUND_Y + 0.08, sz);
        mesh.rotation.y = Math.random() * Math.PI;
        group.add(mesh);
        if (allowAudio) playFirecrackerSfx('string_cracker');
        active.push({
          type,
          x: sx,
          y: CLOUD_GROUND_Y + 0.12,
          z: sz,
          vx: 0,
          vy: 0,
          vz: 0,
          age: 0,
          life: 2.2,
          spinAngle: 0,
          emitAcc: 0,
          popped: false,
          mesh,
          senderUserId,
        });
      }
    },
    update(delta, onPopSnapNear) {
      const dt = Math.min(0.05, Math.max(0.001, delta));
      const rainbow = [
        [1, 0.35, 0.65],
        [1, 0.85, 0.2],
        [0.25, 0.85, 1],
        [0.35, 1, 0.55],
        [0.75, 0.45, 1],
      ];

      for (let i = active.length - 1; i >= 0; i--) {
        const fc = active[i];
        fc.age += dt;

        if (fc.type === 'pop_snap') {
          fc.vy -= 13.5 * dt;
          fc.x += fc.vx * dt;
          fc.y += fc.vy * dt;
          fc.z += fc.vz * dt;
          fc.mesh.position.set(fc.x, Math.max(CLOUD_GROUND_Y + 0.06, fc.y), fc.z);

          if (fc.y <= CLOUD_GROUND_Y + 0.1 && !fc.popped) {
            fc.popped = true;
            playFirecrackerSfx('pop_snap');
            onPopSnapNear?.(fc.x, fc.z, fc.senderUserId);
            for (let k = 0; k < 28; k++) {
              const a = Math.random() * Math.PI * 2;
              const spd = 2.5 + Math.random() * 4.5;
              pushP({
                x: fc.x,
                y: CLOUD_GROUND_Y + 0.15,
                z: fc.z,
                vx: Math.cos(a) * spd,
                vy: 1.5 + Math.random() * 3.8,
                vz: Math.sin(a) * spd,
                r: 1,
                g: 0.94,
                b: 0.65,
                age: 0,
                life: 0.42 + Math.random() * 0.2,
                gravity: 8.5,
              });
            }
            group.remove(fc.mesh);
            active.splice(i, 1);
            continue;
          }
        } else if (fc.type === 'spinner') {
          fc.spinAngle += dt * 16;
          // Zig-zag spiralling motion across the cloud floor!
          const turn = Math.sin(fc.age * 7.5 + i) * 6.5;
          fc.vx = Math.cos(fc.age * 4.2 + turn * 0.12) * 3.4;
          fc.vz = Math.sin(fc.age * 4.2 + turn * 0.12) * 3.4;
          fc.x += fc.vx * dt;
          fc.z += fc.vz * dt;
          fc.mesh.position.set(fc.x, fc.y, fc.z);
          fc.mesh.rotation.y = fc.spinAngle;

          fc.emitAcc += dt;
          while (fc.emitAcc >= 0.025) {
            fc.emitAcc -= 0.025;
            const col = rainbow[Math.floor((fc.age * 9 + Math.random() * 2) % rainbow.length)];
            const a = fc.spinAngle + Math.random() * 0.5;
            pushP({
              x: fc.x,
              y: fc.y + 0.08,
              z: fc.z,
              vx: Math.cos(a) * (3.8 + Math.random() * 2.5),
              vy: 1.2 + Math.random() * 2.0,
              vz: Math.sin(a) * (3.8 + Math.random() * 2.5),
              r: col[0],
              g: col[1],
              b: col[2],
              age: 0,
              life: 0.55 + Math.random() * 0.25,
              gravity: 5.5,
            });
          }
        } else if (fc.type === 'fountain') {
          fc.emitAcc += dt;
          while (fc.emitAcc >= 0.02) {
            fc.emitAcc -= 0.02;
            const spread = 1.6;
            pushP({
              x: fc.x,
              y: fc.y + 0.1,
              z: fc.z,
              vx: (Math.random() - 0.5) * spread,
              vy: 7.5 + Math.random() * 5.2,
              vz: (Math.random() - 0.5) * spread,
              r: 1,
              g: 0.78 + Math.random() * 0.2,
              b: 0.28 + Math.random() * 0.3,
              age: 0,
              life: 0.95 + Math.random() * 0.4,
              gravity: 8.8,
            });
          }
        } else {
          // string_cracker rapid sparks + fluttering red paper scraps
          fc.emitAcc += dt;
          if (fc.emitAcc >= 0.07) {
            fc.emitAcc = 0;
            fc.mesh.position.y = CLOUD_GROUND_Y + 0.08 + Math.random() * 0.16;
            for (let k = 0; k < 6; k++) {
              const isPaper = k % 2 === 0;
              pushP({
                x: fc.x + (Math.random() - 0.5) * 0.65,
                y: fc.y + 0.1,
                z: fc.z + (Math.random() - 0.5) * 0.4,
                vx: (Math.random() - 0.5) * 3.6,
                vy: 2.2 + Math.random() * 3.2,
                vz: (Math.random() - 0.5) * 3.6,
                r: isPaper ? 0.95 : 1,
                g: isPaper ? 0.18 : 0.85,
                b: isPaper ? 0.18 : 0.35,
                age: 0,
                life: isPaper ? 0.85 : 0.35,
                gravity: isPaper ? 3.2 : 7.5,
              });
            }
          }
        }

        if (fc.age >= fc.life) {
          group.remove(fc.mesh);
          active.splice(i, 1);
        }
      }

      let w = 0;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(i, 1);
          continue;
        }
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y = Math.max(CLOUD_GROUND_Y + 0.02, p.y + p.vy * dt);
        p.z += p.vz * dt;
        const fade = 1 - p.age / p.life;
        positions[w * 3] = p.x;
        positions[w * 3 + 1] = p.y;
        positions[w * 3 + 2] = p.z;
        colors[w * 3] = p.r * fade;
        colors[w * 3 + 1] = p.g * fade;
        colors[w * 3 + 2] = p.b * fade;
        w++;
      }
      pGeo.setDrawRange(0, w);
      (pGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (pGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    },
    dispose() {
      for (const fc of active) {
        group.remove(fc.mesh);
      }
      active.length = 0;
      pGeo.dispose();
      pMat.dispose();
      coneGeo.dispose();
      sphereGeo.dispose();
      discGeo.dispose();
      tubeGeo.dispose();
      matGold.dispose();
      matWhite.dispose();
      matRed.dispose();
      matSpinner.dispose();
    },
  };
}
