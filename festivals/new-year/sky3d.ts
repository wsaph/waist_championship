import * as THREE from 'three';
import type { FestivalSkyContext, FestivalSkyController } from '../types';

function makeSoftGlowTexture(innerHex: string, midHex: string): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    const tex = new THREE.CanvasTexture(
      Object.assign({ width: 64, height: 64 }) as HTMLCanvasElement
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, innerHex);
    g.addColorStop(0.45, midHex);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Midnight Aurora & Starfield Sky for the New Year Cloud Platform.
 * Uses zero extra PointLights — pure Points, additive Aurora curtains, and floating distant clouds.
 */
export function createNewYearCloudNightSky(ctx: FestivalSkyContext): FestivalSkyController {
  const { scene, qualityTier, starCount: baseStarCount, initialVisible } = ctx;
  const group = new THREE.Group();
  group.name = 'new-year-aurora-night-sky';

  // 1. Dense sparkling midnight starfield
  const starTotal = Math.max(
    qualityTier === 'lite' ? 180 : qualityTier === 'medium' ? 320 : 520,
    baseStarCount * 2
  );
  const starPositions = new Float32Array(starTotal * 3);
  const starColors = new Float32Array(starTotal * 3);
  const palette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xfef08a),
    new THREE.Color(0xbae6fd),
    new THREE.Color(0xfbcfe8),
    new THREE.Color(0xc4b5fd),
  ];

  for (let i = 0; i < starTotal; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.48;
    const r = 135 + Math.random() * 45;
    starPositions[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
    starPositions[i * 3 + 1] = Math.max(8, Math.sin(phi) * r + 10);
    starPositions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;

    const col = palette[i % palette.length];
    starColors[i * 3] = col.r;
    starColors[i * 3 + 1] = col.g;
    starColors[i * 3 + 2] = col.b;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: qualityTier === 'lite' ? 1.15 : 1.45,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  // 2. Flowing Aurora Borealis ribbons behind the fireworks horizon (North)
  interface AuroraRibbon {
    mesh: THREE.Mesh;
    basePositions: Float32Array;
    phase: number;
    speed: number;
  }
  const ribbons: AuroraRibbon[] = [];
  const auroraSpecs =
    qualityTier === 'lite'
      ? [{ color: 0x34d399, y: 42, z: -92, w: 150, h: 24, phase: 0.2, speed: 0.55 }]
      : [
          { color: 0x34d399, y: 46, z: -96, w: 165, h: 26, phase: 0.2, speed: 0.55 },
          { color: 0x818cf8, y: 52, z: -104, w: 180, h: 22, phase: 1.9, speed: 0.42 },
          { color: 0xf472b6, y: 38, z: -88, w: 135, h: 18, phase: 3.4, speed: 0.65 },
        ];

  const auroraTex = makeSoftGlowTexture('rgba(255,255,255,0.85)', 'rgba(255,255,255,0.28)');

  for (const spec of auroraSpecs) {
    const geo = new THREE.PlaneGeometry(spec.w, spec.h, 24, 2);
    const posAttr = geo.attributes.position;
    const basePositions = new Float32Array(posAttr.array.length);
    basePositions.set(posAttr.array as Float32Array);

    const mat = new THREE.MeshBasicMaterial({
      map: auroraTex,
      color: spec.color,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, spec.y, spec.z);
    group.add(mesh);
    ribbons.push({ mesh, basePositions, phase: spec.phase, speed: spec.speed });
  }

  // 3. Soft crescent moon off to the NE so fireworks remain the hero focal point
  const moonGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeSoftGlowTexture('rgba(254,249,195,0.95)', 'rgba(251,191,36,0.28)'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  moonGlow.position.set(62, 54, -95);
  moonGlow.scale.set(22, 22, 1);
  group.add(moonGlow);

  // 4. Dreamy distant cloud sea ring far below the Cloud Platform
  const distantCloudCount = qualityTier === 'lite' ? 18 : qualityTier === 'medium' ? 28 : 42;
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: 0x312e81,
    emissiveIntensity: 0.38,
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    opacity: 0.72,
  });
  const distantClouds = new THREE.InstancedMesh(puffGeo, puffMat, distantCloudCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < distantCloudCount; i++) {
    const ang = (i / distantCloudCount) * Math.PI * 2 + (i % 3) * 0.14;
    const dist = 46 + (i % 5) * 14;
    dummy.position.set(
      Math.cos(ang) * dist,
      -8.5 - (i % 4) * 2.4,
      Math.sin(ang) * dist
    );
    const sx = 9 + (i % 4) * 4.5;
    const sy = 3.2 + (i % 3) * 1.4;
    const sz = 8 + (i % 5) * 3.5;
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.y = ang;
    dummy.updateMatrix();
    distantClouds.setMatrixAt(i, dummy.matrix);
  }
  distantClouds.instanceMatrix.needsUpdate = true;
  group.add(distantClouds);

  group.visible = initialVisible;
  scene.add(group);

  return {
    group,
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    update(elapsed: number, isFestivalSkyActive: boolean) {
      if (!group.visible) return;
      stars.rotation.y = elapsed * 0.004;
      starMat.opacity = 0.84 + Math.sin(elapsed * 1.9) * 0.12;
      distantClouds.rotation.y = elapsed * 0.006;

      if (isFestivalSkyActive) {
        for (const r of ribbons) {
          const attr = r.mesh.geometry.attributes.position as THREE.BufferAttribute;
          const arr = attr.array as Float32Array;
          const base = r.basePositions;
          for (let i = 0; i < attr.count; i++) {
            const bx = base[i * 3];
            const by = base[i * 3 + 1];
            const wave = Math.sin(bx * 0.045 + elapsed * r.speed + r.phase);
            arr[i * 3 + 1] = by + wave * 3.6;
            arr[i * 3 + 2] = base[i * 3 + 2] + Math.cos(bx * 0.03 + elapsed * r.speed) * 6.5;
          }
          attr.needsUpdate = true;
          (r.mesh.material as THREE.MeshBasicMaterial).opacity =
            0.18 + Math.sin(elapsed * 0.7 + r.phase) * 0.08;
        }
      }
    },
  };
}
