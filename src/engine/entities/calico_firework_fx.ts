/**
 * Pure TypeScript 3D Special Calico Cat Firework Rocket Transformation FX.
 *
 * 4-stage sequence (~8.0s total) triggered from `/cat`:
 * 1. Charge (0.0–0.9s): glowing sakura-gold ring + squash-stretch & rapid tail spin
 * 2. Rocket Ascent (0.9–2.2s): vertical comet flight (+24u) with fiery exhaust & rising meow SFX
 * 3. Giant 3-Color Calico Cat Face + Sakura Sky Burst (2.2–5.6s): camera-facing sky firework
 * 4. Sakura Parachute Return (5.6–8.0s): cat reappears under glowing parachute floating gently down
 *
 * ZERO React imports / ZERO React Hooks (strictly pure src/engine/**).
 */
import * as THREE from 'three';
import { getSharedSfxAudioContext } from '@/engine/core/audio_manager';

export const CALICO_FIREWORK_TOTAL_SEC = 8.0;
const CHARGE_END_SEC = 0.9;
const ASCENT_END_SEC = 2.2;
const BURST_END_SEC = 5.6;
const ASCENT_HEIGHT = 24.5;

export interface CalicoFireworkTransformOverride {
  active: boolean;
  stage: 'idle' | 'charge' | 'ascent' | 'burst' | 'parachute';
  x: number;
  y: number;
  z: number;
  catVisible: boolean;
  spinYawDelta: number;
  pitchTilt: number;
  scaleX: number;
  scaleY: number;
  landedThisFrame: boolean;
}

export interface CalicoFireworkFxController {
  group: THREE.Group;
  isActive: () => boolean;
  trigger: (origin: { x: number; y: number; z: number }) => void;
  update: (
    delta: number,
    camera: THREE.Camera,
    landTarget: { x: number; y: number; z: number }
  ) => CalicoFireworkTransformOverride;
  dispose: () => void;
}

interface SkySpark {
  baseX: number;
  baseY: number;
  r: number;
  g: number;
  b: number;
  jitterX: number;
  jitterY: number;
  isSakura: boolean;
}

function playCatRocketMeowSfx(): void {
  const ctx = getSharedSfxAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    // Playful rising rocket meow whistle!
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.55);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.95);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.0);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.05);
  } catch {
    // ignore autoplay restriction
  }
}

function playCatFireworkBoomSfx(): void {
  const ctx = getSharedSfxAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const dur = 0.65;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.0);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(640, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Sparkly sakura chime chord!
    [783.99, 987.77, 1174.66, 1567.98].forEach((hz, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(hz, now + 0.08 + i * 0.05);
      g.gain.setValueAtTime(0.001, now + 0.08 + i * 0.05);
      g.gain.linearRampToValueAtTime(0.055, now + 0.1 + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.8 + i * 0.05);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(now + 0.08 + i * 0.05);
      o.stop(now + 0.85 + i * 0.05);
    });
  } catch {
    // ignore
  }
}

function buildCalicoCatFaceSkyPoints(): SkySpark[] {
  const pts: SkySpark[] = [];
  const pushRing = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    n: number,
    hex: number,
    isSakura = false
  ) => {
    const col = new THREE.Color(hex);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push({
        baseX: cx + Math.cos(a) * rx,
        baseY: cy + Math.sin(a) * ry,
        r: col.r,
        g: col.g,
        b: col.b,
        jitterX: (Math.random() - 0.5) * 0.25,
        jitterY: (Math.random() - 0.5) * 0.25,
        isSakura,
      });
    }
  };
  const pushLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    n: number,
    hex: number
  ) => {
    const col = new THREE.Color(hex);
    for (let i = 0; i <= n; i++) {
      const t = i / Math.max(1, n);
      pts.push({
        baseX: x1 + (x2 - x1) * t,
        baseY: y1 + (y2 - y1) * t,
        r: col.r,
        g: col.g,
        b: col.b,
        jitterX: (Math.random() - 0.5) * 0.18,
        jitterY: (Math.random() - 0.5) * 0.18,
        isSakura: false,
      });
    }
  };

  // Giant Cream Cat Face Contour
  pushRing(0, -0.4, 5.2, 4.4, 54, 0xfffbeb);
  // Orange Calico Left Ear + Forehead Patch
  pushLine(-4.4, 2.2, -3.4, 6.8, 14, 0xf97316);
  pushLine(-3.4, 6.8, -1.0, 3.6, 14, 0xf97316);
  pushRing(-2.4, 2.5, 1.5, 1.2, 18, 0xfb923c);
  // Charcoal/Silver Calico Right Ear + Forehead Patch
  pushLine(4.4, 2.2, 3.4, 6.8, 14, 0x94a3b8);
  pushLine(3.4, 6.8, 1.0, 3.6, 14, 0x94a3b8);
  pushRing(2.4, 2.5, 1.5, 1.2, 18, 0x64748b);
  // Glowing Golden Eyes + Cute Pink Nose + "w" Cat Mouth
  pushRing(-1.75, 0.2, 0.55, 0.65, 12, 0xfef08a);
  pushRing(1.75, 0.2, 0.55, 0.65, 12, 0xfef08a);
  pushRing(0, -1.05, 0.45, 0.34, 10, 0xf472b6);
  pushLine(-1.05, -1.7, -0.35, -2.15, 6, 0xf9a8d4);
  pushLine(-0.35, -2.15, 0, -1.55, 5, 0xf9a8d4);
  pushLine(0, -1.55, 0.35, -2.15, 5, 0xf9a8d4);
  pushLine(0.35, -2.15, 1.05, -1.7, 6, 0xf9a8d4);
  // Sparkling Whiskers
  pushLine(-3.4, -0.5, -7.2, -0.1, 9, 0xffffff);
  pushLine(-3.4, -1.4, -6.9, -2.0, 9, 0xffffff);
  pushLine(3.4, -0.5, 7.2, -0.1, 9, 0xffffff);
  pushLine(3.4, -1.4, 6.9, -2.0, 9, 0xffffff);
  // Signature Pink Sakura Blossom on Left Ear + Outer Floating Sakura Ring!
  pushRing(-4.1, 4.9, 1.15, 1.15, 16, 0xf472b6, true);
  pushRing(0, 0.6, 8.8, 7.6, 36, 0xfbcfe8, true);

  return pts;
}

function makeGlowCircleTexture(): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    const tex = new THREE.CanvasTexture(
      Object.assign({ width: 32, height: 32 }) as HTMLCanvasElement
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,240,245,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCalicoFireworkFx(scene: THREE.Scene): CalicoFireworkFxController {
  const group = new THREE.Group();
  group.name = 'calico-cat-firework-fx';
  group.visible = false;

  const sparkTex = makeGlowCircleTexture();

  // 1. Charge aura ring on ground
  const chargeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.6, 1.35, 28),
    new THREE.MeshBasicMaterial({
      color: 0xf472b6,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  chargeRing.rotation.x = -Math.PI / 2;
  chargeRing.visible = false;
  group.add(chargeRing);

  // 2. Fiery Rocket Plume (cone + trail points)
  const rocketFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 2.2, 10),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  rocketFlame.rotation.x = Math.PI; // Tip points downward
  rocketFlame.visible = false;
  group.add(rocketFlame);

  // 3. Giant Sky Calico Cat Face Points (billboarded toward camera!)
  const faceTemplate = buildCalicoCatFaceSkyPoints();
  const facePos = new Float32Array(faceTemplate.length * 3);
  const faceCol = new Float32Array(faceTemplate.length * 3);
  const faceGeo = new THREE.BufferGeometry();
  faceGeo.setAttribute('position', new THREE.BufferAttribute(facePos, 3));
  faceGeo.setAttribute('color', new THREE.BufferAttribute(faceCol, 3));

  const faceMat = new THREE.PointsMaterial({
    size: 1.55,
    map: sparkTex,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const facePoints = new THREE.Points(faceGeo, faceMat);
  facePoints.visible = false;
  facePoints.frustumCulled = false;
  group.add(facePoints);

  // Sky flash halo sprite
  const flashSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: sparkTex,
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  flashSprite.visible = false;
  group.add(flashSprite);

  // 4. Cute Translucent Sakura Parachute for gentle descent!
  const parachuteGroup = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({
      color: 0xf9a8d4,
      emissive: 0xec4899,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    })
  );
  canopy.position.y = 2.05;
  const cordMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  [
    [-0.95, 0],
    [0.95, 0],
    [0, -0.95],
    [0, 0.95],
  ].forEach(([cx, cz]) => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.85, 5), cordMat);
    cord.position.set(cx * 0.5, 1.3, cz * 0.5);
    cord.rotation.z = cx * 0.48;
    cord.rotation.x = -cz * 0.48;
    parachuteGroup.add(cord);
  });
  parachuteGroup.add(canopy);
  parachuteGroup.visible = false;
  group.add(parachuteGroup);

  scene.add(group);

  let active = false;
  let ageSec = 0;
  let playedAscentSfx = false;
  let playedBoomSfx = false;
  const origin = new THREE.Vector3();
  const burstCenter = new THREE.Vector3();

  return {
    group,
    isActive: () => active,
    trigger(startPos) {
      active = true;
      ageSec = 0;
      playedAscentSfx = false;
      playedBoomSfx = false;
      origin.set(startPos.x, startPos.y, startPos.z);
      burstCenter.set(startPos.x, startPos.y + ASCENT_HEIGHT, startPos.z);
      group.visible = true;
    },
    update(delta, camera, landTarget) {
      if (!active) {
        return {
          active: false,
          stage: 'idle',
          x: landTarget.x,
          y: landTarget.y,
          z: landTarget.z,
          catVisible: true,
          spinYawDelta: 0,
          pitchTilt: 0,
          scaleX: 1,
          scaleY: 1,
          landedThisFrame: false,
        };
      }

      const dt = Math.min(0.05, Math.max(0.001, delta));
      ageSec += dt;

      if (ageSec < CHARGE_END_SEC) {
        // Stage 1: Charge up!
        const t = ageSec / CHARGE_END_SEC;
        chargeRing.visible = true;
        rocketFlame.visible = false;
        facePoints.visible = false;
        flashSprite.visible = false;
        parachuteGroup.visible = false;

        chargeRing.position.set(origin.x, origin.y + 0.08, origin.z);
        const s = 0.7 + t * 1.45 + Math.sin(ageSec * 28) * 0.12;
        chargeRing.scale.setScalar(s);
        chargeRing.rotation.z = ageSec * 8;

        return {
          active: true,
          stage: 'charge',
          x: origin.x,
          y: origin.y + Math.sin(ageSec * 36) * 0.08,
          z: origin.z,
          catVisible: true,
          spinYawDelta: dt * (6 + t * 16),
          pitchTilt: -0.25 * t,
          scaleX: 1 + 0.22 * Math.sin(t * Math.PI),
          scaleY: 1 - 0.22 * Math.sin(t * Math.PI),
          landedThisFrame: false,
        };
      }

      if (ageSec < ASCENT_END_SEC) {
        // Stage 2: Rocket Launch straight up!
        if (!playedAscentSfx) {
          playedAscentSfx = true;
          playCatRocketMeowSfx();
        }
        const t = (ageSec - CHARGE_END_SEC) / (ASCENT_END_SEC - CHARGE_END_SEC);
        const easeOut = 1 - Math.pow(1 - t, 2.2);
        const curY = origin.y + easeOut * ASCENT_HEIGHT;
        const wobbleX = Math.sin(ageSec * 18) * 0.25 * (1 - t);
        const wobbleZ = Math.cos(ageSec * 18) * 0.25 * (1 - t);

        chargeRing.visible = false;
        rocketFlame.visible = true;
        rocketFlame.position.set(origin.x + wobbleX, curY - 1.15, origin.z + wobbleZ);
        rocketFlame.scale.set(1, 0.9 + Math.sin(ageSec * 42) * 0.35, 1);
        facePoints.visible = false;
        flashSprite.visible = false;
        parachuteGroup.visible = false;

        return {
          active: true,
          stage: 'ascent',
          x: origin.x + wobbleX,
          y: curY,
          z: origin.z + wobbleZ,
          catVisible: true,
          spinYawDelta: dt * 20,
          pitchTilt: 1.35, // Nose straight up like a rocket!
          scaleX: 0.85,
          scaleY: 1.32,
          landedThisFrame: false,
        };
      }

      if (ageSec < BURST_END_SEC) {
        // Stage 3: Giant 3-Color Calico Cat Face + Sakura Burst in Sky!
        if (!playedBoomSfx) {
          playedBoomSfx = true;
          playCatFireworkBoomSfx();
        }
        const t = (ageSec - ASCENT_END_SEC) / (BURST_END_SEC - ASCENT_END_SEC);
        const expand = 1 - Math.pow(1 - Math.min(1, t * 2.8), 3);
        const droopY = -t * t * 3.8;
        const fade = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;

        chargeRing.visible = false;
        rocketFlame.visible = false;
        parachuteGroup.visible = false;

        flashSprite.visible = t < 0.28;
        if (flashSprite.visible) {
          flashSprite.position.copy(burstCenter);
          const fScale = 6 + t * 55;
          flashSprite.scale.set(fScale, fScale, 1);
          flashSprite.material.opacity = Math.max(0, (1 - t / 0.28) * 0.95);
        }

        facePoints.visible = true;
        facePoints.position.set(burstCenter.x, burstCenter.y + droopY, burstCenter.z);
        facePoints.lookAt(camera.position);

        for (let i = 0; i < faceTemplate.length; i++) {
          const pt = faceTemplate[i];
          const sakuraDrift = pt.isSakura ? Math.sin(ageSec * 4 + i) * 0.65 * t : 0;
          const mult = expand * (1 + t * 0.14);
          facePos[i * 3] = pt.baseX * mult + pt.jitterX * t + sakuraDrift;
          facePos[i * 3 + 1] = pt.baseY * mult + pt.jitterY * t - (pt.isSakura ? t * 2.2 : 0);
          facePos[i * 3 + 2] = pt.isSakura ? Math.cos(ageSec * 3 + i) * 0.6 : 0;

          const flick = Math.sin(ageSec * 26 + i * 1.7) < -0.55 ? 0.55 : 1;
          const b = fade * flick;
          faceCol[i * 3] = pt.r * b;
          faceCol[i * 3 + 1] = pt.g * b;
          faceCol[i * 3 + 2] = pt.b * b;
        }
        (faceGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (faceGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

        return {
          active: true,
          stage: 'burst',
          x: burstCenter.x,
          y: burstCenter.y,
          z: burstCenter.z,
          catVisible: false,
          spinYawDelta: 0,
          pitchTilt: 0,
          scaleX: 1,
          scaleY: 1,
          landedThisFrame: false,
        };
      }

      if (ageSec < CALICO_FIREWORK_TOTAL_SEC) {
        // Stage 4: Gentle Sakura Parachute float down next to owner!
        const t = (ageSec - BURST_END_SEC) / (CALICO_FIREWORK_TOTAL_SEC - BURST_END_SEC);
        const startDropY = landTarget.y + 13.5;
        const curY = startDropY + (landTarget.y - startDropY) * t;
        const swayX = Math.sin(ageSec * 3.6) * 1.15 * (1 - t);
        const swayZ = Math.cos(ageSec * 2.9) * 0.75 * (1 - t);
        const curX = landTarget.x + swayX;
        const curZ = landTarget.z + swayZ;

        chargeRing.visible = false;
        rocketFlame.visible = false;
        facePoints.visible = false;
        flashSprite.visible = false;
        parachuteGroup.visible = true;
        parachuteGroup.position.set(curX, curY, curZ);
        parachuteGroup.rotation.z = Math.sin(ageSec * 3.6) * 0.16 * (1 - t);

        return {
          active: true,
          stage: 'parachute',
          x: curX,
          y: curY,
          z: curZ,
          catVisible: true,
          spinYawDelta: dt * 1.6,
          pitchTilt: Math.sin(ageSec * 3.6) * 0.12 * (1 - t),
          scaleX: 1,
          scaleY: 1,
          landedThisFrame: false,
        };
      }

      // Finished! Cleanly landed
      active = false;
      group.visible = false;
      chargeRing.visible = false;
      rocketFlame.visible = false;
      facePoints.visible = false;
      flashSprite.visible = false;
      parachuteGroup.visible = false;

      return {
        active: false,
        stage: 'idle',
        x: landTarget.x,
        y: landTarget.y,
        z: landTarget.z,
        catVisible: true,
        spinYawDelta: 0,
        pitchTilt: 0,
        scaleX: 1,
        scaleY: 1,
        landedThisFrame: true,
      };
    },
    dispose() {
      scene.remove(group);
      chargeRing.geometry.dispose();
      (chargeRing.material as THREE.Material).dispose();
      rocketFlame.geometry.dispose();
      (rocketFlame.material as THREE.Material).dispose();
      faceGeo.dispose();
      faceMat.dispose();
      sparkTex.dispose();
      flashSprite.material.dispose();
      parachuteGroup.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          const m = o as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mt) => mt.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
    },
  };
}
