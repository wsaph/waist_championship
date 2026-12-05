import * as THREE from 'three';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import { setMaterialOutline } from '@/engine/scene/toon_art_system';
import type { OnsenSceneRigRef } from '@/engine/entities/character_entity';
import {
  ONSEN_HERO_SCALE,
  ONSEN_LOWER_WATER_Y,
  ONSEN_UPPER_WATER_Y,
  resolveBathBombDef,
  type OnsenBathBombId,
} from '@/lib/onsen_catalog';

export interface SoakingCharacterRippleInput {
  x: number;
  z: number;
  waterSurfaceY: number;
  phaseOffset: number;
}

export interface IslandOnsenController {
  setFormula: (formulaId: OnsenBathBombId) => void;
  getFormula: () => OnsenBathBombId;
  getSteamBoost: () => number;
  triggerSplash: (
    fromPos: { x: number; y: number; z: number },
    targetPos?: { x: number; y: number; z: number } | null
  ) => void;
  triggerClickRipple: (pos: { x: number; y: number; z: number }) => void;
  triggerYuzuToss: (
    fromPos: { x: number; y: number; z: number },
    capyIndex: number
  ) => void;
  triggerBathBombBurst: (formulaId: OnsenBathBombId) => void;
  update: (
    delta: number,
    elapsed: number,
    soakingRipples: readonly SoakingCharacterRippleInput[]
  ) => void;
  dispose: () => void;
}

interface SplashDroplet {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
}

interface ExpandingRingFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface FlyingYuzuFx {
  group: THREE.Group;
  active: boolean;
  age: number;
  duration: number;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  arcHeight: number;
  capyIndex: number;
}

interface FloatingHeartFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  maxAge: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  driftX: number;
  driftZ: number;
}

/**
 * Pure TypeScript 60 FPS 3D Controller for the Hokkaido 2-Tier Rotenburo Onsen.
 * Handles:
 * - Smooth Bath Bomb pool water / waterfall / steam tinting + floating seasonal garnishes
 * - Soft pulsing water ripple rings beneath every soaking player (local + remote)
 * - 3D arcing splash droplet bursts between bathers
 * - 3D parabolic golden Yuzu tosses onto soaking Capybaras + joyful bounce & heart/sparkle FX
 */
export function createIslandOnsenController(params: {
  scene: THREE.Scene;
  onsenRig: OnsenSceneRigRef;
}): IslandOnsenController {
  const { scene, onsenRig } = params;

  const fxRoot = new THREE.Group();
  fxRoot.name = 'onsen_dynamic_fx_root';
  scene.add(fxRoot);

  // Materials to tint smoothly toward the active Bath Bomb formula
  const waterMat = onsenRig.waterMesh.material as THREE.MeshToonMaterial;
  const cascadeMat = onsenRig.cascadeMesh
    ? (onsenRig.cascadeMesh.material as THREE.MeshToonMaterial)
    : null;

  let currentFormulaId: OnsenBathBombId = 'default';
  let activeSteamBoost = 1.0;

  const targetWaterColor = new THREE.Color('#8be0e8');
  const targetWaterEmissive = new THREE.Color('#4ec5d6');
  let targetEmissiveIntensity = 0.28;
  const targetCascadeColor = new THREE.Color('#b8f3fa');
  const targetCascadeEmissive = new THREE.Color('#6ad8e8');
  const targetSteamColor = new THREE.Color('#f8fafc');
  const currentDropletColor = new THREE.Color('#bdf4ff');

  // ── 1. Bath Bomb Floating Garnish Groups (attached inside onsenRig.group so they align with pool rotation!) ──
  const garnishRoot = new THREE.Group();
  garnishRoot.name = 'onsen_bath_bomb_garnish';
  onsenRig.group.add(garnishRoot);

  const scaleFactor = onsenRig.isRingRoad ? ONSEN_HERO_SCALE : 0.36;

  // 1A. Extra Golden Yuzu fruits (for 'yuzu' formula)
  const yuzuGarnishGroup = new THREE.Group();
  yuzuGarnishGroup.visible = false;
  const yuzuGeo = new THREE.SphereGeometry(0.18 * scaleFactor, 10, 8);
  const yuzuMat = new THREE.MeshStandardMaterial({
    color: 0xfb923c,
    emissive: 0xea580c,
    emissiveIntensity: 0.24,
    roughness: 0.36,
  });
  setMaterialOutline(yuzuMat, false);
  const yuzuLeafGeo = new THREE.SphereGeometry(0.055 * scaleFactor, 6, 5);
  const yuzuLeafMat = new THREE.MeshStandardMaterial({ color: 0x4d9b5f, roughness: 0.5 });
  setMaterialOutline(yuzuLeafMat, false);

  const yuzuFloatItems: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  const yuzuCoords: Array<[number, number, number]> = [
    [-4.8, 1.8, ONSEN_LOWER_WATER_Y],
    [-2.4, 5.4, ONSEN_LOWER_WATER_Y],
    [1.4, 5.2, ONSEN_LOWER_WATER_Y],
    [4.4, 3.3, ONSEN_LOWER_WATER_Y],
    [5.6, -0.8, ONSEN_LOWER_WATER_Y],
    [3.8, -4.1, ONSEN_LOWER_WATER_Y],
    [0.8, 2.9, ONSEN_LOWER_WATER_Y],
    [-3.6, 4.7, ONSEN_LOWER_WATER_Y],
    ...(onsenRig.isRingRoad
      ? ([
          [-3.1, -1.6, ONSEN_UPPER_WATER_Y],
          [-1.5, -3.5, ONSEN_UPPER_WATER_Y],
          [-3.6, -3.3, ONSEN_UPPER_WATER_Y],
        ] as Array<[number, number, number]>)
      : []),
  ];
  yuzuCoords.forEach(([lx, lz, wy], i) => {
    const g = new THREE.Group();
    const fruit = new THREE.Mesh(yuzuGeo, yuzuMat);
    fruit.scale.set(1.06, 0.88, 1.06);
    const leaf = new THREE.Mesh(yuzuLeafGeo, yuzuLeafMat);
    leaf.scale.set(1.4, 0.35, 0.72);
    leaf.position.set(0.07 * scaleFactor, 0.14 * scaleFactor, 0);
    g.add(fruit, leaf);
    g.position.set(lx * scaleFactor, wy - 0.02, lz * scaleFactor);
    yuzuGarnishGroup.add(g);
    yuzuFloatItems.push({ group: g, baseY: wy - 0.02, phase: i * 0.9 });
  });
  garnishRoot.add(yuzuGarnishGroup);

  // 1B. Floating Sakura Petals (for 'sakura' formula)
  const sakuraGarnishGroup = new THREE.Group();
  sakuraGarnishGroup.visible = false;
  const petalGeo = new THREE.CircleGeometry(0.18 * scaleFactor, 6);
  const petalMatA = new THREE.MeshBasicMaterial({
    color: 0xfbcfe8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const petalMatB = new THREE.MeshBasicMaterial({
    color: 0xf9a8d4,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
  });
  setMaterialOutline(petalMatA, false);
  setMaterialOutline(petalMatB, false);
  const sakuraPetals: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number; speed: number }> = [];
  for (let i = 0; i < 26; i++) {
    const inUpper = onsenRig.isRingRoad && i >= 20;
    const ang = (i / (inUpper ? 6 : 20)) * Math.PI * 2 + i * 0.37;
    const rad = inUpper ? 1.2 + (i % 3) * 0.72 : 2.1 + (i % 5) * 1.1;
    const bx = (inUpper ? -2.4 : 0) + Math.cos(ang) * rad;
    const bz = (inUpper ? -2.5 : 0) + Math.sin(ang) * (inUpper ? rad : rad * 0.88);
    const wy = inUpper ? ONSEN_UPPER_WATER_Y + 0.014 : ONSEN_LOWER_WATER_Y + 0.014;
    const pMesh = new THREE.Mesh(petalGeo, i % 2 === 0 ? petalMatA : petalMatB);
    pMesh.rotation.x = -Math.PI / 2;
    pMesh.scale.set(1.25, 0.78, 1);
    pMesh.position.set(bx * scaleFactor, wy, bz * scaleFactor);
    sakuraGarnishGroup.add(pMesh);
    sakuraPetals.push({
      mesh: pMesh,
      baseX: bx * scaleFactor,
      baseZ: bz * scaleFactor,
      phase: i * 0.77,
      speed: 0.55 + (i % 4) * 0.14,
    });
  }
  garnishRoot.add(sakuraGarnishGroup);

  // 1C. Matcha Herbal Leaves & Milk Swirl Rings (for 'matcha' and 'milk')
  const matchaGarnishGroup = new THREE.Group();
  matchaGarnishGroup.visible = false;
  const teaLeafMat = new THREE.MeshBasicMaterial({
    color: 0x15803d,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
  });
  setMaterialOutline(teaLeafMat, false);
  const matchaLeaves: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  for (let i = 0; i < 16; i++) {
    const inUpper = onsenRig.isRingRoad && i >= 12;
    const ang = (i / (inUpper ? 4 : 12)) * Math.PI * 2 + 0.4;
    const rad = inUpper ? 1.5 + (i % 2) * 0.85 : 2.5 + (i % 4) * 1.2;
    const lx = ((inUpper ? -2.4 : 0) + Math.cos(ang) * rad) * scaleFactor;
    const lz = ((inUpper ? -2.5 : 0) + Math.sin(ang) * rad * 0.88) * scaleFactor;
    const wy = inUpper ? ONSEN_UPPER_WATER_Y + 0.015 : ONSEN_LOWER_WATER_Y + 0.015;
    const leaf = new THREE.Mesh(petalGeo, teaLeafMat);
    leaf.rotation.x = -Math.PI / 2;
    leaf.scale.set(1.45, 0.55, 1);
    leaf.position.set(lx, wy, lz);
    matchaGarnishGroup.add(leaf);
    matchaLeaves.push({ mesh: leaf, phase: i * 1.1 });
  }
  garnishRoot.add(matchaGarnishGroup);

  const milkGarnishGroup = new THREE.Group();
  milkGarnishGroup.visible = false;
  const milkSwirlMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  setMaterialOutline(milkSwirlMat, false);
  const milkSwirls: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  const milkPositions: Array<[number, number, number, number]> = [
    [0.2, 1.2, ONSEN_LOWER_WATER_Y + 0.016, 2.2],
    [3.6, 2.4, ONSEN_LOWER_WATER_Y + 0.016, 1.5],
    [-3.2, 3.5, ONSEN_LOWER_WATER_Y + 0.016, 1.6],
    ...(onsenRig.isRingRoad
      ? ([[-2.4, -2.5, ONSEN_UPPER_WATER_Y + 0.016, 1.8]] as Array<[number, number, number, number]>)
      : []),
  ];
  milkPositions.forEach(([lx, lz, wy, rad], idx) => {
    const sw = new THREE.Mesh(
      new THREE.RingGeometry(rad * 0.65 * scaleFactor, rad * 0.86 * scaleFactor, 24),
      milkSwirlMat
    );
    sw.rotation.x = -Math.PI / 2;
    sw.position.set(lx * scaleFactor, wy, lz * scaleFactor);
    milkGarnishGroup.add(sw);
    milkSwirls.push({ mesh: sw, phase: idx * 1.4 });
  });
  garnishRoot.add(milkGarnishGroup);

  // ── 2. Pooled Soaking Character Surface Ripple Rings (supports up to 12 bathers simultaneously) ──
  const MAX_SOAK_RIPPLES = 12;
  const soakRippleGeo = new THREE.RingGeometry(0.56, 0.68, 24);
  const soakRipples: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  for (let i = 0; i < MAX_SOAK_RIPPLES; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf4fcff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    setMaterialOutline(mat, false);
    const mesh = new THREE.Mesh(soakRippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    fxRoot.add(mesh);
    soakRipples.push({ mesh, mat });
  }

  // ── 3. Pooled Water Splash Droplets & Expanding Impact Rings ──
  const dropletGeo = new THREE.SphereGeometry(0.11, 8, 6);
  const dropletMat = new THREE.MeshBasicMaterial({
    color: 0xcffafe,
    transparent: true,
    opacity: 0.88,
  });
  setMaterialOutline(dropletMat, false);
  const dropletPool: SplashDroplet[] = [];
  for (let i = 0; i < 48; i++) {
    const mesh = new THREE.Mesh(dropletGeo, dropletMat);
    mesh.visible = false;
    fxRoot.add(mesh);
    dropletPool.push({
      mesh,
      active: false,
      age: 0,
      maxAge: 0.65,
      vx: 0,
      vy: 0,
      vz: 0,
    });
  }
  let dropletCursor = 0;

  const impactRingGeo = new THREE.RingGeometry(0.28, 0.44, 24);
  const impactRingPool: ExpandingRingFx[] = [];
  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    setMaterialOutline(mat, false);
    const mesh = new THREE.Mesh(impactRingGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    fxRoot.add(mesh);
    impactRingPool.push({
      mesh,
      mat,
      active: false,
      age: 0,
      maxAge: 0.75,
      maxScale: 3.4,
    });
  }
  let impactRingCursor = 0;

  const spawnImpactRing = (x: number, y: number, z: number, maxScale = 3.2, colorHex?: number) => {
    const slot = impactRingPool[impactRingCursor % impactRingPool.length];
    impactRingCursor++;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.78;
    slot.maxScale = maxScale;
    slot.mat.color.setHex(colorHex ?? 0xffffff);
    slot.mat.opacity = 0.88;
    slot.mesh.position.set(x, y + 0.025, z);
    slot.mesh.scale.setScalar(0.5);
    slot.mesh.visible = true;
  };

  // ── 4. Flying Yuzu Toss Pool + Capybara Happy Bounce & Floating Sparkles ──
  const capyHappyUntil: number[] = onsenRig.capybaras.map(() => 0);
  const yuzuTossPool: FlyingYuzuFx[] = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), yuzuMat);
    orb.scale.set(1.06, 0.88, 1.06);
    const lf = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), yuzuLeafMat);
    lf.scale.set(1.4, 0.35, 0.72);
    lf.position.set(0.07, 0.16, 0);
    g.add(orb, lf);
    g.visible = false;
    fxRoot.add(g);
    yuzuTossPool.push({
      group: g,
      active: false,
      age: 0,
      duration: 0.72,
      startPos: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
      arcHeight: 2.6,
      capyIndex: 0,
    });
  }
  let yuzuCursor = 0;

  const heartGeo = new THREE.OctahedronGeometry(0.14, 0);
  const heartPool: FloatingHeartFx[] = [];
  for (let i = 0; i < 18; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfb7185 : 0xfacc15,
      transparent: true,
      opacity: 0.95,
    });
    setMaterialOutline(mat, false);
    const mesh = new THREE.Mesh(heartGeo, mat);
    mesh.visible = false;
    fxRoot.add(mesh);
    heartPool.push({
      mesh,
      mat,
      active: false,
      age: 0,
      maxAge: 1.25,
      baseX: 0,
      baseY: 0,
      baseZ: 0,
      driftX: 0,
      driftZ: 0,
    });
  }
  let heartCursor = 0;

  const spawnCapyJoyBurst = (worldPos: THREE.Vector3) => {
    for (let k = 0; k < 6; k++) {
      const slot = heartPool[heartCursor % heartPool.length];
      heartCursor++;
      const ang = (k / 6) * Math.PI * 2 + Math.random() * 0.4;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = 1.15 + Math.random() * 0.35;
      slot.baseX = worldPos.x + Math.cos(ang) * 0.3;
      slot.baseY = worldPos.y + 0.9;
      slot.baseZ = worldPos.z + Math.sin(ang) * 0.3;
      slot.driftX = Math.cos(ang) * 0.55;
      slot.driftZ = Math.sin(ang) * 0.55;
      slot.mesh.position.set(slot.baseX, slot.baseY, slot.baseZ);
      slot.mesh.visible = true;
    }
    spawnImpactRing(worldPos.x, ONSEN_LOWER_WATER_Y, worldPos.z, 3.0, 0xfdba74);
  };

  const scratchWorldPos = new THREE.Vector3();

  const setFormula = (formulaId: OnsenBathBombId) => {
    currentFormulaId = formulaId;
    const def = resolveBathBombDef(formulaId);
    targetWaterColor.set(def.waterHex);
    targetWaterEmissive.set(def.emissiveHex);
    targetEmissiveIntensity = def.emissiveIntensity;
    targetCascadeColor.set(def.cascadeHex);
    targetCascadeEmissive.set(def.cascadeEmissiveHex);
    targetSteamColor.set(def.steamHex);
    currentDropletColor.set(def.cascadeHex);
    activeSteamBoost = def.steamBoost;

    yuzuGarnishGroup.visible = def.garnish === 'yuzu';
    sakuraGarnishGroup.visible = def.garnish === 'sakura';
    matchaGarnishGroup.visible = def.garnish === 'matcha';
    milkGarnishGroup.visible = def.garnish === 'milk';
  };

  const triggerSplash: IslandOnsenController['triggerSplash'] = (fromPos, targetPos) => {
    const count = 14;
    const hasTarget = Boolean(
      targetPos &&
        Math.hypot(targetPos.x - fromPos.x, targetPos.z - fromPos.z) > 0.35
    );
    const dirX = hasTarget && targetPos ? targetPos.x - fromPos.x : 0;
    const dirZ = hasTarget && targetPos ? targetPos.z - fromPos.z : 0;
    const dist = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / dist;
    const nz = dirZ / dist;

    dropletMat.color.copy(currentDropletColor);

    for (let i = 0; i < count; i++) {
      const slot = dropletPool[dropletCursor % dropletPool.length];
      dropletCursor++;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = 0.52 + Math.random() * 0.28;
      const spread = (Math.random() - 0.5) * 2.2;
      if (hasTarget) {
        const flightSpeed = Math.min(8.5, Math.max(3.4, dist * 1.45)) * (0.85 + Math.random() * 0.3);
        slot.vx = nx * flightSpeed - nz * spread;
        slot.vz = nz * flightSpeed + nx * spread;
        slot.vy = 3.2 + Math.random() * 1.9;
      } else {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.35;
        const spd = 1.8 + Math.random() * 2.2;
        slot.vx = Math.cos(ang) * spd;
        slot.vz = Math.sin(ang) * spd;
        slot.vy = 2.8 + Math.random() * 1.8;
      }
      slot.mesh.position.set(fromPos.x, fromPos.y + 0.16, fromPos.z);
      slot.mesh.scale.setScalar(0.8 + Math.random() * 0.55);
      slot.mesh.visible = true;
    }

    spawnImpactRing(fromPos.x, fromPos.y, fromPos.z, 2.8);
    if (hasTarget && targetPos) {
      spawnImpactRing(targetPos.x, targetPos.y, targetPos.z, 3.4);
    }
  };

  const triggerClickRipple: IslandOnsenController['triggerClickRipple'] = (pos) => {
    spawnImpactRing(pos.x, pos.y, pos.z, 2.0, 0x7dd3fc);
  };

  const triggerYuzuToss: IslandOnsenController['triggerYuzuToss'] = (fromPos, capyIndex) => {
    const safeIdx =
      onsenRig.capybaras.length > 0
        ? Math.abs(Math.floor(capyIndex)) % onsenRig.capybaras.length
        : 0;
    const capy = onsenRig.capybaras[safeIdx];
    const endPos = new THREE.Vector3(onsenRig.center.x, ONSEN_LOWER_WATER_Y + 0.65, onsenRig.center.z);
    if (capy) {
      capy.getWorldPosition(endPos);
      endPos.y += 0.65;
    }

    const slot = yuzuTossPool[yuzuCursor % yuzuTossPool.length];
    yuzuCursor++;
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.68;
    slot.startPos.set(fromPos.x, fromPos.y + 0.85, fromPos.z);
    slot.endPos.copy(endPos);
    slot.arcHeight = 2.45;
    slot.capyIndex = safeIdx;
    slot.group.position.copy(slot.startPos);
    slot.group.visible = true;
  };

  const triggerBathBombBurst: IslandOnsenController['triggerBathBombBurst'] = (formulaId) => {
    setFormula(formulaId);
    const def = resolveBathBombDef(formulaId);
    const burstColor = new THREE.Color(def.waterHex).getHex();
    spawnImpactRing(onsenRig.center.x, ONSEN_LOWER_WATER_Y, onsenRig.center.z, 8.2, burstColor);
    if (onsenRig.isRingRoad) {
      onsenRig.group.updateWorldMatrix(true, false);
      const upperLocal = new THREE.Vector3(-2.4 * ONSEN_HERO_SCALE, ONSEN_UPPER_WATER_Y, -2.5 * ONSEN_HERO_SCALE);
      upperLocal.applyMatrix4(onsenRig.group.matrixWorld);
      spawnImpactRing(upperLocal.x, ONSEN_UPPER_WATER_Y, upperLocal.z, 5.8, burstColor);
    }
    triggerSplash(
      { x: onsenRig.center.x, y: ONSEN_LOWER_WATER_Y, z: onsenRig.center.z + 1.2 },
      null
    );
  };

  let lastElapsed = 0;

  const update: IslandOnsenController['update'] = (delta, elapsed, soakingRipples) => {
    lastElapsed = elapsed;
    const dt = Math.min(0.05, Math.max(0.001, delta));
    const lerpAlpha = 1 - Math.exp(-3.4 * dt);

    // 1. Smoothly blend Onsen water, waterfall & pool steam colors toward active Bath Bomb formula
    waterMat.color.lerp(targetWaterColor, lerpAlpha);
    waterMat.emissive.lerp(targetWaterEmissive, lerpAlpha);
    waterMat.emissiveIntensity += (targetEmissiveIntensity - waterMat.emissiveIntensity) * lerpAlpha;
    if (cascadeMat) {
      cascadeMat.color.lerp(targetCascadeColor, lerpAlpha);
      cascadeMat.emissive.lerp(targetCascadeEmissive, lerpAlpha);
    }
    for (let i = 0; i < onsenRig.steamPuffs.length; i++) {
      onsenRig.steamPuffs[i].sprite.material.color.lerp(targetSteamColor, lerpAlpha);
    }

    // 2. Animate Bath Bomb garnishes gently on water surface
    if (yuzuGarnishGroup.visible) {
      for (let i = 0; i < yuzuFloatItems.length; i++) {
        const it = yuzuFloatItems[i];
        it.group.position.y = it.baseY + Math.sin(elapsed * 2.2 + it.phase) * 0.032;
        it.group.rotation.y = elapsed * 0.55 + it.phase;
      }
    }
    if (sakuraGarnishGroup.visible) {
      for (let i = 0; i < sakuraPetals.length; i++) {
        const p = sakuraPetals[i];
        p.mesh.position.x = p.baseX + Math.sin(elapsed * p.speed + p.phase) * 0.28 * scaleFactor;
        p.mesh.position.z = p.baseZ + Math.cos(elapsed * p.speed * 0.85 + p.phase) * 0.24 * scaleFactor;
        p.mesh.rotation.z = elapsed * 0.65 + p.phase;
      }
    }
    if (matchaGarnishGroup.visible) {
      for (let i = 0; i < matchaLeaves.length; i++) {
        const lf = matchaLeaves[i];
        lf.mesh.rotation.z = elapsed * 0.45 + lf.phase;
      }
    }
    if (milkGarnishGroup.visible) {
      for (let i = 0; i < milkSwirls.length; i++) {
        const sw = milkSwirls[i];
        const pulse = 0.92 + Math.sin(elapsed * 1.4 + sw.phase) * 0.12;
        sw.mesh.scale.setScalar(pulse);
      }
    }

    // 3. Animate Soaking Character Surface Ripple Rings
    for (let i = 0; i < soakRipples.length; i++) {
      const slot = soakRipples[i];
      const info = soakingRipples[i];
      if (!info) {
        slot.mesh.visible = false;
        continue;
      }
      const cycle = (elapsed * 0.65 + info.phaseOffset) % 1;
      const sc = 0.88 + cycle * 0.95;
      slot.mesh.visible = true;
      slot.mesh.position.set(info.x, info.waterSurfaceY + 0.018, info.z);
      slot.mesh.scale.setScalar(sc);
      slot.mat.opacity = Math.sin(cycle * Math.PI) * 0.62;
    }

    // 4. Animate Splash Droplets
    for (let i = 0; i < dropletPool.length; i++) {
      const d = dropletPool[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.vy -= 11.5 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      const lifeRatio = 1 - d.age / d.maxAge;
      d.mesh.scale.setScalar(Math.max(0.15, lifeRatio * 1.05));
    }

    // 5. Animate Expanding Water Impact Rings
    for (let i = 0; i < impactRingPool.length; i++) {
      const r = impactRingPool[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.maxAge;
      r.mesh.scale.setScalar(0.5 + t * r.maxScale);
      r.mat.opacity = (1 - t) * 0.82;
    }

    // 6. Animate Flying Yuzu Tosses -> Trigger Capybara Joy on Landing
    for (let i = 0; i < yuzuTossPool.length; i++) {
      const yz = yuzuTossPool[i];
      if (!yz.active) continue;
      yz.age += dt;
      const t = Math.min(1, yz.age / yz.duration);
      yz.group.position.lerpVectors(yz.startPos, yz.endPos, t);
      yz.group.position.y += Math.sin(t * Math.PI) * yz.arcHeight;
      yz.group.rotation.x += dt * 7.5;
      yz.group.rotation.y += dt * 5.2;
      if (t >= 1) {
        yz.active = false;
        yz.group.visible = false;
        capyHappyUntil[yz.capyIndex] = lastElapsed + 2.4;
        const capy = onsenRig.capybaras[yz.capyIndex];
        if (capy) {
          capy.getWorldPosition(scratchWorldPos);
          spawnCapyJoyBurst(scratchWorldPos);
        } else {
          spawnCapyJoyBurst(yz.endPos);
        }
      }
    }

    // 7. Animate Soaking Capybaras (gentle chill bobbing + happy wiggle when fed Yuzu!)
    for (let i = 0; i < onsenRig.capybaras.length; i++) {
      const capy = onsenRig.capybaras[i];
      const baseY = Number(capy.userData.baseY ?? 0);
      const baseRotY = Number(capy.userData.baseRotY ?? 0);
      if (elapsed < (capyHappyUntil[i] ?? 0)) {
        const rem = (capyHappyUntil[i] ?? 0) - elapsed;
        const amp = Math.min(1, rem * 0.7);
        capy.position.y = baseY + Math.abs(Math.sin(elapsed * 11 + i)) * 0.24 * amp;
        capy.rotation.y = baseRotY + Math.sin(elapsed * 14 + i) * 0.32 * amp;
        capy.rotation.z = Math.sin(elapsed * 12 + i) * 0.12 * amp;
      } else {
        capy.position.y = baseY + Math.sin(elapsed * 1.5 + i * 2.1) * 0.025;
        capy.rotation.y = baseRotY;
        capy.rotation.z = 0;
      }
    }

    // 8. Animate Capybara Floating Hearts / Sparkles
    for (let i = 0; i < heartPool.length; i++) {
      const h = heartPool[i];
      if (!h.active) continue;
      h.age += dt;
      if (h.age >= h.maxAge) {
        h.active = false;
        h.mesh.visible = false;
        continue;
      }
      const t = h.age / h.maxAge;
      h.mesh.position.set(
        h.baseX + h.driftX * t,
        h.baseY + t * 1.65,
        h.baseZ + h.driftZ * t
      );
      h.mesh.rotation.y = elapsed * 4.5 + i;
      h.mesh.scale.setScalar(Math.sin(t * Math.PI) * 1.15);
      h.mat.opacity = 1 - t;
    }
  };

  const dispose = () => {
    scene.remove(fxRoot);
    disposeObject3D(fxRoot);
    onsenRig.group.remove(garnishRoot);
    disposeObject3D(garnishRoot);
  };

  return {
    setFormula,
    getFormula: () => currentFormulaId,
    getSteamBoost: () => activeSteamBoost,
    triggerSplash,
    triggerClickRipple,
    triggerYuzuToss,
    triggerBathBombBurst,
    update,
    dispose,
  };
}
