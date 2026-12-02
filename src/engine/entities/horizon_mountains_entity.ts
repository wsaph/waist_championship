/**
 * Pure TypeScript 2-Draw-Call Distant Hokkaido Snow Mountain Ring.
 * Zero React imports — strictly adheres to `src/engine/**` architecture boundaries.
 */
import * as THREE from 'three';
import { setMaterialOutline } from '@/engine/scene/toon_art_system';

export interface DistantMountainRingOptions {
  islandCenterX?: number;
  islandCenterZ?: number;
  islandW?: number;
  islandD?: number;
  baseY?: number;
}

export interface DistantMountainRingHandle {
  group: THREE.Group;
  innerMesh: THREE.Mesh;
  outerMesh: THREE.Mesh;
  innerMaterial: THREE.MeshLambertMaterial;
  outerMaterial: THREE.MeshLambertMaterial;
  innerRadiusX: number;
  innerRadiusZ: number;
  outerRadiusX: number;
  outerRadiusZ: number;
}

function angularDistance(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function buildRidgeRingMesh(params: {
  segments: number;
  rx: number;
  rz: number;
  halfWidth: number;
  heightScale: number;
  seedOffset: number;
  isOuterLayer: boolean;
  material: THREE.MeshLambertMaterial;
}): THREE.Mesh {
  const { segments, rx, rz, halfWidth, heightScale, seedOffset, isOuterLayer, material } = params;

  // 4 rings of vertices per angular step: innerBase -> midSlope -> ridgeCrest -> outerBase
  const rings = 4;
  const vertCount = segments * rings;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);

  const cBase = new THREE.Color(isOuterLayer ? '#6e90b8' : '#587aa1');
  const cMid = new THREE.Color(isOuterLayer ? '#9db9d6' : '#89abc9');
  const cSnow = new THREE.Color(isOuterLayer ? '#e6f2ff' : '#f8fcff');
  const cLowRidge = new THREE.Color(isOuterLayer ? '#9db8d4' : '#b7d4ec');
  const tmpColor = new THREE.Color();

  // NW direction (-X, -Z) -> theta = -0.72 * PI (iconic Mt. Yotei snow cone behind NW Lighthouse & Onsen)
  const yoteiAngle = -0.72 * Math.PI;
  // NE alpine peak cluster -> theta = -0.24 * Math.PI
  const nePeakAngle = -0.24 * Math.PI;

  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2 - Math.PI;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    // North (-Z, sinT < 0) gets tall alpine Hokkaido peaks; South (+Z, sinT > 0) stays low with sea channels
    const northWeight = Math.max(0.18, Math.min(1.0, 0.62 - sinT * 0.45));
    const wave1 = Math.sin(theta * 5 + seedOffset) * 0.5 + 0.5;
    const wave2 = Math.sin(theta * 11 - seedOffset * 1.7) * 0.5 + 0.5;
    const wave3 = Math.cos(theta * 17 + seedOffset * 0.9) * 0.5 + 0.5;
    const ridgeNoise = wave1 * 0.48 + wave2 * 0.34 + wave3 * 0.18;

    let h = (8 + ridgeNoise * 30) * northWeight * heightScale;

    // Gentle open sea bays on the far South so the coastal island feel stays airy and overview camera is never blocked
    if (sinT > 0.48) {
      const southFade = Math.min(1, (sinT - 0.48) / 0.48);
      const bayCut = Math.max(0.08, 1 - southFade * 0.68);
      h *= bayCut;
    }

    // Iconic conical Mt. Yotei ("Ezo Fuji") snow peak on the NW horizon
    const dYotei = angularDistance(theta, yoteiAngle);
    if (dYotei < 0.38) {
      const cone = Math.exp(-(dYotei * dYotei) / (2 * 0.11 * 0.11));
      h += (isOuterLayer ? 22 : 34) * cone * heightScale;
    }

    // Secondary dramatic snow massif on the NE horizon behind Sports Park & North Village
    const dNe = angularDistance(theta, nePeakAngle);
    if (dNe < 0.34) {
      const massif = Math.exp(-(dNe * dNe) / (2 * 0.12 * 0.12));
      h += (isOuterLayer ? 18 : 22) * massif * heightScale;
    }

    const crestJitter = Math.sin(theta * 13 + seedOffset) * (halfWidth * 0.14);
    const radialOffsets = [
      -halfWidth,
      -halfWidth * 0.44,
      crestJitter,
      halfWidth,
    ];
    const heights = [
      0,
      h * 0.56,
      h,
      0,
    ];

    const snowFactor = Math.max(0, Math.min(1, (h - 14) / 22));

    for (let r = 0; r < rings; r++) {
      const idx = i * rings + r;
      const rrX = rx + radialOffsets[r];
      const rrZ = rz + radialOffsets[r];
      positions[idx * 3] = cosT * rrX;
      positions[idx * 3 + 1] = heights[r];
      positions[idx * 3 + 2] = sinT * rrZ;

      if (r === 0 || r === 3) {
        tmpColor.copy(cBase);
      } else if (r === 1) {
        tmpColor.copy(cMid).lerp(cSnow, snowFactor * 0.45);
      } else {
        tmpColor.copy(cLowRidge).lerp(cSnow, Math.min(1, 0.25 + snowFactor * 0.75));
      }

      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
    }
  }

  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const nextI = (i + 1) % segments;
    for (let r = 0; r < rings - 1; r++) {
      const a = i * rings + r;
      const b = nextI * rings + r;
      const c = nextI * rings + (r + 1);
      const d = i * rings + (r + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = true;
  mesh.userData.ignoreCameraCollision = true;
  return mesh;
}

export function buildDistantMountainRing(
  opts: DistantMountainRingOptions = {}
): DistantMountainRingHandle {
  const islandCenterX = opts.islandCenterX ?? 0;
  const islandCenterZ = opts.islandCenterZ ?? 0;
  const islandW = opts.islandW ?? 164;
  const islandD = opts.islandD ?? 112;
  const baseY = opts.baseY ?? -1.6;

  // Keep mountains well outside the island shore & comfortably inside the 680x680 ocean plane (±340u)
  const innerRadiusX = Math.min(255, Math.max(205, islandW * 0.5 + 124));
  const innerRadiusZ = Math.min(245, Math.max(192, islandD * 0.5 + 124));
  const outerRadiusX = Math.min(295, innerRadiusX + 38);
  const outerRadiusZ = Math.min(285, innerRadiusZ + 38);

  const innerMaterial = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    emissive: 0x1b3556,
    emissiveIntensity: 0.14,
    vertexColors: true,
    fog: true,
    side: THREE.DoubleSide,
  });
  setMaterialOutline(innerMaterial, false);

  const outerMaterial = new THREE.MeshLambertMaterial({
    color: 0xe6f1fc,
    emissive: 0x26446b,
    emissiveIntensity: 0.2,
    vertexColors: true,
    fog: true,
    side: THREE.DoubleSide,
  });
  setMaterialOutline(outerMaterial, false);

  const innerMesh = buildRidgeRingMesh({
    segments: 72,
    rx: innerRadiusX,
    rz: innerRadiusZ,
    halfWidth: 24,
    heightScale: 1.0,
    seedOffset: 0.7,
    isOuterLayer: false,
    material: innerMaterial,
  });

  const outerMesh = buildRidgeRingMesh({
    segments: 60,
    rx: outerRadiusX,
    rz: outerRadiusZ,
    halfWidth: 28,
    heightScale: 1.24,
    seedOffset: 2.85,
    isOuterLayer: true,
    material: outerMaterial,
  });

  const group = new THREE.Group();
  group.name = 'distant_hokkaido_mountain_ring';
  group.position.set(islandCenterX, baseY, islandCenterZ);
  group.userData.ignoreCameraCollision = true;
  group.add(innerMesh, outerMesh);

  return {
    group,
    innerMesh,
    outerMesh,
    innerMaterial,
    outerMaterial,
    innerRadiusX,
    innerRadiusZ,
    outerRadiusX,
    outerRadiusZ,
  };
}
