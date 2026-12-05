import * as THREE from 'three';
import {
  PET_GLB_MAP,
  SPECIES_GLB_MAP,
  loadNormalizedGLB,
} from '@/engine/core/asset_loader';
import { buildChubbyPlushOutfitRig } from '@/engine/entities/plush_rig_entity';
import { buildMountMesh, animateMountFrame, type MountMeshParts } from '@/engine/entities/mount_entity';
import {
  buildExtraHat3D,
  buildExtraFace3D,
  buildExtraWeapon3D,
  buildExtraWings3D,
  buildExtraAura3D,
  buildExtraMarker3D,
} from '@/engine/entities/prop_entity';
import { resolveBreedOption, SHOP_ITEMS, type PropColorMap, type SpeciesOption } from '@/lib/rpg_catalog';
import { resolvePowerBoostMeta, type PowerFormType } from '@/lib/power_boost';
import type { IslandObstacle } from '@/engine/physics/island_collision';
import {
  CONTACT_SHADOW_DEFAULT_Y,
  convertGroupToStylizedToon,
  createIslandCliffSkirtGeometry,
  createOrganicRock,
  createPaintedWoodTexture,
  createRoundedShoreFoamGeometry,
  createScallopedSnowPine,
  createSnowRoofOverhang,
  createSoftContactShadowMesh,
  createStylizedToonMaterial,
  getCachedToonMaterial,
  ISLAND_CLIFF_ROCK_HEX,
  ISLAND_SEA_LEVEL_Y,
  ISLAND_SNOW_GROUND_HEX,
  ROOF_SNOW_WHITE_HEX,
  sampleOrganicIslandPerimeterPoints,
  setMaterialOutline,
} from '@/engine/scene/toon_art_system';
import { createRoundedBoxGeometry } from '@/engine/scene/procedural_art';
import {
  ACTIVE_ISLAND_MARKET_THEME,
  buildSapporoChristmasMarketZone,
  type ChristmasMarketAnimationHandle,
} from '@/engine/entities/sapporo_christmas_market_mesh';

export type CharacterAnimMode = 'idle' | 'run' | 'cheer' | 'spectator';

export interface PowerFxRefs {
  form: PowerFormType;
  auraGroup: THREE.Group;
  flames: THREE.Mesh[];
  jetFlames: THREE.Mesh[];
  lightningBolts: THREE.Group[];
  floatingRocks: THREE.Mesh[];
  groundRings: THREE.Mesh[];
  buuAntennaTip: THREE.Group | null;
  steamPuffs: THREE.Mesh[];
  zzzSprites: THREE.Sprite[];
  snackOrbitGroup: THREE.Group | null;
}

export interface CharacterOutfitBones {
  torsoBone: THREE.Object3D | null;
  torsoVisualGroup?: THREE.Group | null;
  headBone: THREE.Object3D | null;
  armLeftBone: THREE.Object3D | null;
  armRightBone: THREE.Object3D | null;
  legLeftBone: THREE.Object3D | null;
  legRightBone: THREE.Object3D | null;
  backSlotObj?: THREE.Object3D | null;
  tailSlotObj?: THREE.Object3D | null;
  bellyBulge: THREE.Mesh | null;
}

export interface CharacterMeshParts {
  rootGroup: THREE.Group;
  bounceGroup: THREE.Group;
  riderGroup?: THREE.Group;
  mountParts?: MountMeshParts | null;
  bodyMesh: THREE.Mesh;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
  normalEyes: THREE.Group;
  happyFace: THREE.Group;
  angryFace: THREE.Group;
  glbGroup: THREE.Group | null;
  mixer: THREE.AnimationMixer | null;
  rpgBones?: CharacterOutfitBones | null;
  playClip?: ((patterns: RegExp[], timeOffset?: number) => void) | null;
  isChibiAnimalGlb?: boolean;
  groundPropGroup?: THREE.Group | null;
  auraSpinGroup?: THREE.Group | null;
  powerFx?: PowerFxRefs | null;
  lockPowerFace?: boolean;
  animSpeedMult?: number;
  formHeightScale?: number;
  extraBellyAdd?: number;
  extraMuscleAdd?: number;
  onsenSoakMode?: boolean;
}

export interface BuildCharacterOptions {
  colorHex: string | number;
  accessory: string;
  bandColor: string | number;
  bellyScale?: number;
  muscleScale?: number;
  showDumbbells?: boolean;
  spectatorProp?: string;
  species?: string;
  equipHat?: string;
  equipFace?: string;
  equipArmor?: string;
  equipWeapon?: string;
  equipWings?: string;
  equipAura?: string;
  equipMount?: string;
  propColors?: PropColorMap;
  animMode?: CharacterAnimMode;
  animSeed?: number;
  useProceduralOnly?: boolean;
  /** Net daily power score (cheerCount - temptCount) for Fire Boost / Super Saiyan / Kabigon / Majin Buu */
  netPower?: number;
  /** Option 1 Onsen soaking mode: bare fur (animals) or crisp white bath towel wrap (heroes) + folded head towel & yuzu */
  onsenSoakMode?: boolean;
}

export function resolveRpgAnimPatterns(
  animMode: CharacterAnimMode,
  spectatorProp = ''
): RegExp[] {
  if (animMode === 'run') {
    return [/^sprint$/i, /^run$/i, /gallop|frog_jump/i, /^walk$/i, /walk/i, /^idle$/i];
  }
  if (animMode === 'cheer') {
    return [/^emote-yes$/i, /dance|gesture-positive|jump/i, /^idle$/i];
  }
  if (animMode === 'spectator') {
    if (
      spectatorProp === 'picnic_shabu' ||
      spectatorProp === 'play_cards' ||
      spectatorProp === 'phone_scroll'
    ) {
      return [/^sit$/i, /^eat$|^eating$|animalarmature\|eating/i, /^idle$/i];
    }
    if (spectatorProp === 'eat_pizza' || spectatorProp === 'boba_tea') {
      return [/^eat$|^eating$|animalarmature\|eating/i, /^idle$/i];
    }
    if (spectatorProp === 'jumping_jacks') {
      return [/^jump$/i, /dance|gesture-positive|frog_jump/i, /^idle$/i];
    }
    if (spectatorProp === 'jog') {
      return [/^sprint$/i, /^run$/i, /gallop|frog_jump/i, /^walk$/i];
    }
    if (
      spectatorProp === 'dumbbell' ||
      spectatorProp === 'squat' ||
      spectatorProp === 'pullup' ||
      spectatorProp === 'pushup' ||
      spectatorProp === 'situp' ||
      spectatorProp === 'food_roll' ||
      spectatorProp === 'boxing' ||
      spectatorProp === 'badminton'
    ) {
      // โมเดลสัตว์ 4 ขาใช้ท่า dance/jump ส่วนโมเดลเสื้อกางเกงใช้ idle เป็นฐานแล้วขยับข้อต่อแขน-ขา-ลำตัวเต็มรูปแบบ
      return [/dance|gesture-positive|frog_jump/i, /^idle$/i];
    }
    return [/^emote-yes$/i, /dance|gesture-positive/i, /^idle$/i];
  }
  return [/^idle$/i];
}

export function applyCharacterBellyScale(
  parts: CharacterMeshParts,
  bellyScale: number,
  muscleScale = 1
) {
  const extraB =
    parts.extraBellyAdd ?? (parts as { charParts?: CharacterMeshParts }).charParts?.extraBellyAdd ?? 0;
  const extraM =
    parts.extraMuscleAdd ??
    (parts as { charParts?: CharacterMeshParts }).charParts?.extraMuscleAdd ??
    0;
  const b = Math.max(0.74, Math.min(1.65, bellyScale + extraB));
  parts.bodyMesh.scale.set(b, 1.0, b);

  const bones = parts.rpgBones ?? (parts as { charParts?: CharacterMeshParts }).charParts?.rpgBones;
  const glb = parts.glbGroup ?? (parts as { charParts?: CharacterMeshParts }).charParts?.glbGroup;

  if (bones) {
    const {
      torsoBone,
      torsoVisualGroup,
      headBone,
      armLeftBone,
      armRightBone,
      legLeftBone,
      legRightBone,
      backSlotObj,
      tailSlotObj,
      bellyBulge,
    } = bones;
    const m = Math.max(0.85, Math.min(1.45, muscleScale + extraM));

    if (torsoVisualGroup) {
      // ลำตัวทรงกลมตุ้ยนุ้ย (Plush Round Mochi Body): หดเป็นเอวเอสหรือพองกลมเป็นลูกบอลได้อย่างเนียนไร้รอยต่อ
      torsoVisualGroup.scale.set(b, 1 + (b - 1) * 0.06, b);
      if (armLeftBone) {
        armLeftBone.position.x = 0.36 * b + 0.04;
        armLeftBone.scale.setScalar(m);
      }
      if (armRightBone) {
        armRightBone.position.x = -(0.36 * b + 0.04);
        armRightBone.scale.setScalar(m);
      }
      if (legLeftBone) legLeftBone.position.x = 0.21 + (b - 1) * 0.09;
      if (legRightBone) legRightBone.position.x = -(0.21 + (b - 1) * 0.09);
      if (backSlotObj) backSlotObj.position.z = -0.44 * b;
      if (tailSlotObj) tailSlotObj.position.z = -0.5 * b;
    } else {
      if (torsoBone) {
        torsoBone.scale.set(b, 1.0, b);
      }
      if (headBone) {
        const invB = 1 / b;
        headBone.scale.set(invB, 1.0, invB);
      }
      const armComp = m / b;
      if (armLeftBone) armLeftBone.scale.set(armComp, 1.0, armComp);
      if (armRightBone) armRightBone.scale.set(armComp, 1.0, armComp);

      if (bellyBulge) {
        if (b > 1.06) {
          bellyBulge.visible = true;
          const bulgeR = 0.085 + (b - 1.0) * 0.11;
          bellyBulge.scale.set((bulgeR * 1.15) / b, bulgeR * 0.9, (bulgeR * 1.18) / b);
        } else {
          bellyBulge.visible = false;
        }
      }
    }
  } else if (glb) {
    glb.scale.set(b, 1.0, b);
  }
}

function makeZzzSprite(text: string, scale = 0.55): THREE.Sprite {
  let tex: THREE.CanvasTexture | undefined;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 128, 128);
      ctx.font = '900 78px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(text, 64, 66);
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(text, 64, 66);
    }
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(scale, scale, 1);
  return sp;
}

let cachedMajinBuckleTex: THREE.CanvasTexture | null = null;
function getMajinBuckleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedMajinBuckleTex) return cachedMajinBuckleTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 12;
    ctx.strokeRect(8, 8, 112, 112);
    ctx.fillStyle = '#18181b';
    ctx.font = '900 80px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', 64, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { ...(tex.userData || {}), isCachedSharedTexture: true };
  cachedMajinBuckleTex = tex;
  return tex;
}

function buildPowerTransformationParts(
  form: PowerFormType,
  faceXOffset: number,
  powerLevel = 1
) {
  const lvl = Math.max(1, Math.min(10, Math.abs(Math.floor(powerLevel))));
  const powerHeadGroup = new THREE.Group();
  const powerFaceGroup = new THREE.Group();
  const auraGroup = new THREE.Group();

  const powerFx: PowerFxRefs = {
    form,
    auraGroup,
    flames: [],
    jetFlames: [],
    lightningBolts: [],
    floatingRocks: [],
    groundRings: [],
    buuAntennaTip: null,
    steamPuffs: [],
    zzzSprites: [],
    snackOrbitGroup: null,
  };

  let lockPowerFace = false;

  if (form === 'warm_up') {
    const ringRadius = 0.68 + lvl * 0.07;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ringRadius, ringRadius + 0.14 + lvl * 0.02, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.38 + lvl * 0.1,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    auraGroup.add(ring);
    powerFx.groundRings.push(ring);

    const emberMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.88 });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const emberCount = 2 + lvl * 2; // +1 -> 4, +2 -> 6, +3 -> 8, +4 -> 10
    for (let i = 0; i < emberCount; i++) {
      const ang = (i / emberCount) * Math.PI * 2;
      const fl = new THREE.Mesh(
        new THREE.ConeGeometry(0.09 + lvl * 0.015, 0.3 + lvl * 0.09, 7),
        i % 2 === 0 ? emberMat : coreMat
      );
      fl.position.set(Math.cos(ang) * (0.76 + lvl * 0.04), 0.22 + (i % 3) * 0.16, Math.sin(ang) * (0.76 + lvl * 0.04));
      auraGroup.add(fl);
      powerFx.flames.push(fl);
    }
  } else if (form === 'fire_boost') {
    // 🔥 โหมดไฟบูสต์ลุกโชน + ไอพ่นไฟเทอร์โบด้านหลัง (ยิ่งใกล้ +10 เปลวไฟยิ่งสูงและเริ่มมีประกายสายฟ้า!)
    const boostStep = Math.max(0, lvl - 5); // 0..4 for +5..+9
    const browFlameMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf97316,
      emissiveIntensity: 0.75 + boostStep * 0.1,
      roughness: 0.2,
    });
    [-0.18, 0, 0.18].forEach((fz, fi) => {
      const crest = new THREE.Mesh(
        new THREE.ConeGeometry(0.09 + boostStep * 0.01, (fi === 1 ? 0.42 : 0.32) + boostStep * 0.07, 8),
        browFlameMat
      );
      crest.position.set(0.32 + faceXOffset, fi === 1 ? 0.62 : 0.54, fz);
      crest.rotation.z = 0.25;
      crest.rotation.x = fz * 0.8;
      powerHeadGroup.add(crest);
    });

    [
      { inner: 0.8, outer: 1.05 + boostStep * 0.04, col: 0xfde047, op: 0.85 },
      { inner: 1.1 + boostStep * 0.05, outer: 1.34 + boostStep * 0.07, col: 0xef4444, op: 0.65 },
    ].forEach((spec, idx) => {
      const r = new THREE.Mesh(
        new THREE.RingGeometry(spec.inner, spec.outer, 32),
        new THREE.MeshBasicMaterial({
          color: spec.col,
          transparent: true,
          opacity: spec.op,
          side: THREE.DoubleSide,
        })
      );
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.04 + idx * 0.01;
      auraGroup.add(r);
      powerFx.groundRings.push(r);
    });

    const outerFireMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.86 });
    const redFireMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.8 });
    const hotCoreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 });

    const flameCount = 8 + boostStep * 2; // +5 -> 8, +6 -> 10, +7 -> 12, +8 -> 14, +9 -> 16
    for (let i = 0; i < flameCount; i++) {
      const ang = (i / flameCount) * Math.PI * 2;
      const h = 0.85 + boostStep * 0.22 + (i % 3) * 0.36;
      const mat = i % 3 === 0 ? hotCoreMat : i % 2 === 0 ? outerFireMat : redFireMat;
      const tongue = new THREE.Mesh(new THREE.ConeGeometry(0.19 + boostStep * 0.015, h, 8), mat);
      tongue.scale.set(0.75, 1, 1.25);
      tongue.position.set(Math.cos(ang) * (0.95 + boostStep * 0.04), h * 0.45, Math.sin(ang) * (0.95 + boostStep * 0.04));
      tongue.rotation.y = -ang;
      auraGroup.add(tongue);
      powerFx.flames.push(tongue);
    }

    // Twin Turbo Fire Jets blasting backward (-X)
    [-0.28, 0.28].forEach((jz) => {
      const outerJet = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.25 + boostStep * 0.18, 10), outerFireMat);
      outerJet.rotation.z = Math.PI / 2;
      outerJet.position.set(-1.12, 0.55, jz);
      const innerJet = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.88 + boostStep * 0.14, 8), hotCoreMat);
      innerJet.rotation.z = Math.PI / 2;
      innerJet.position.set(-0.92, 0.55, jz);
      auraGroup.add(outerJet, innerJet);
      powerFx.jetFlames.push(outerJet, innerJet);
    });
  } else if (form === 'super_saiyan') {
    // ⚡💛 ร่าง SUPER SAIYAN!! ผมทองตั้งชี้ฟ้า + ตาเขียวมรกตไซย่า + ออร่าทองยักษ์ + สายฟ้าสปาร์ค!
    const ssjHairMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.28,
    });
    const ssjCoreGoldMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.88,
    });
    const ssjOuterGoldMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
    });

    const hairDome = new THREE.Mesh(new THREE.SphereGeometry(0.52, 18, 14), ssjHairMat);
    hairDome.scale.set(1.02, 0.72, 1.05);
    hairDome.position.set(-0.04, 0.36, 0);
    powerHeadGroup.add(hairDome);

    // 9 Sculpted Golden Super Saiyan Hair Spikes fanning dramatically upward & swept back
    const spikeSpecs: [number, number, number, number, number, number, number][] = [
      // [x, y, z, radius, height, rotZ, rotX]
      [0.02, 0.96, 0.0, 0.22, 0.98, 0.18, 0.0],
      [0.0, 0.88, -0.26, 0.2, 0.88, 0.22, -0.36],
      [0.0, 0.88, 0.26, 0.2, 0.88, 0.22, 0.36],
      [-0.08, 0.74, -0.46, 0.18, 0.78, 0.28, -0.68],
      [-0.08, 0.74, 0.46, 0.18, 0.78, 0.28, 0.68],
      [-0.26, 0.84, -0.18, 0.19, 0.84, 0.58, -0.24],
      [-0.26, 0.84, 0.18, 0.19, 0.84, 0.58, 0.24],
      [-0.36, 0.64, 0.0, 0.18, 0.74, 0.88, 0.0],
      [0.18, 0.84, 0.0, 0.17, 0.76, -0.12, 0.0],
    ];
    spikeSpecs.forEach(([sx, sy, sz, rad, h, rz, rx]) => {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 8), ssjHairMat);
      spike.scale.set(1.12, 1.0, 0.78);
      spike.position.set(sx, sy, sz);
      spike.rotation.set(rx, 0, rz);
      spike.castShadow = true;
      powerHeadGroup.add(spike);
    });

    // Golden Forehead Bangs
    [-0.16, 0, 0.16].forEach((bz, bi) => {
      const bang = new THREE.Mesh(new THREE.ConeGeometry(0.085, bi === 1 ? 0.34 : 0.28, 7), ssjHairMat);
      bang.position.set(0.45 + faceXOffset, 0.36, bz);
      bang.rotation.z = Math.PI - 0.38;
      bang.rotation.x = bz * 0.5;
      powerHeadGroup.add(bang);
    });

    // Fierce Golden Eyebrows + Glowing Turquoise-Teal Super Saiyan Eyes
    const ssjEyeMat = new THREE.MeshBasicMaterial({ color: 0x2dd4bf });
    [-0.2, 0.2].forEach((ez) => {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.052, 0.22), ssjHairMat);
      brow.position.set(0.56 + faceXOffset, 0.19, ez);
      brow.rotation.x = ez < 0 ? 0.36 : -0.36;
      const tealIris = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), ssjEyeMat);
      tealIris.position.set(0.59 + faceXOffset, 0.06, ez);
      powerFaceGroup.add(brow, tealIris);
    });

    // Expanding Golden Shockwave Ground Rings (3 epic layers!)
    [
      { inner: 0.82, outer: 1.15, col: 0xffffff, op: 0.92 },
      { inner: 1.22, outer: 1.58, col: 0xfef08a, op: 0.78 },
      { inner: 1.66, outer: 2.02, col: 0x38bdf8, op: 0.52 },
    ].forEach((spec, idx) => {
      const r = new THREE.Mesh(
        new THREE.RingGeometry(spec.inner, spec.outer, 36),
        new THREE.MeshBasicMaterial({
          color: spec.col,
          transparent: true,
          opacity: spec.op,
          side: THREE.DoubleSide,
        })
      );
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.04 + idx * 0.01;
      auraGroup.add(r);
      powerFx.groundRings.push(r);
    });

    // Towering Golden Ki Beam Pillar shooting skyward
    const kiBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.38, 5.2, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    kiBeam.position.y = 2.6;
    auraGroup.add(kiBeam);

    // Towering Golden Ki Aura Shell (20 surging flame blades)
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const isInner = i % 2 === 0;
      const h = isInner ? 2.35 + (i % 3) * 0.4 : 3.05 + (i % 4) * 0.32;
      const radius = isInner ? 0.9 : 1.24;
      const blade = new THREE.Mesh(
        new THREE.ConeGeometry(isInner ? 0.28 : 0.38, h, 7),
        isInner ? ssjCoreGoldMat : ssjOuterGoldMat
      );
      blade.scale.set(0.55, 1.0, 1.35);
      blade.position.set(Math.cos(ang) * radius, h * 0.46, Math.sin(ang) * radius);
      blade.rotation.y = -ang;
      auraGroup.add(blade);
      powerFx.flames.push(blade);
    }

    // 10 Crackling Bio-Electric Lightning Bolts (Cyan-Blue & Bright Gold)
    const sparkCyanMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    const sparkYellowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let b = 0; b < 10; b++) {
      const bolt = new THREE.Group();
      const bMat = b % 2 === 0 ? sparkCyanMat : sparkYellowMat;
      for (let seg = 0; seg < 4; seg++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.36, 0.048), bMat);
        bar.position.set((seg % 2 === 0 ? 1 : -1) * 0.075, seg * 0.26, 0);
        bar.rotation.z = (seg % 2 === 0 ? 1 : -1) * 0.52;
        bolt.add(bar);
      }
      const ang = (b / 10) * Math.PI * 2;
      bolt.position.set(Math.cos(ang) * 1.18, 0.65 + (b % 3) * 0.65, Math.sin(ang) * 1.18);
      auraGroup.add(bolt);
      powerFx.lightningBolts.push(bolt);
    }

    // 10 Levitating Arena Stones rising from Ki pressure
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.85 });
    for (let rk = 0; rk < 10; rk++) {
      const ang = (rk / 10) * Math.PI * 2 + 0.3;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), rockMat);
      stone.position.set(Math.cos(ang) * 1.48, 0.35 + (rk % 3) * 0.55, Math.sin(ang) * 1.48);
      auraGroup.add(stone);
      powerFx.floatingRocks.push(stone);
    }
  } else if (form === 'stuffed' || form === 'food_coma') {
    const isComa = form === 'food_coma';
    const snackGroup = new THREE.Group();
    const crumbMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.5 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 });
    const count = 1 + lvl; // -1 -> 2, -2 -> 3, ..., -9 -> 10 snacks!
    const orbitRad = 0.88 + lvl * 0.045;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const miniDonut = new THREE.Mesh(
        new THREE.TorusGeometry(0.08 + lvl * 0.006, 0.036 + lvl * 0.002, 8, 14),
        i % 2 === 0 ? pinkMat : crumbMat
      );
      miniDonut.position.set(Math.cos(ang) * orbitRad, 0.72 + (i % 2) * 0.25, Math.sin(ang) * orbitRad);
      miniDonut.rotation.x = 0.8;
      snackGroup.add(miniDonut);
    }
    auraGroup.add(snackGroup);
    powerFx.snackOrbitGroup = snackGroup;
    if (isComa) {
      const comaStep = Math.max(0, lvl - 5);
      const comaRing = new THREE.Mesh(
        new THREE.RingGeometry(0.82 + comaStep * 0.06, 1.04 + comaStep * 0.08, 32),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 + comaStep * 0.08, side: THREE.DoubleSide })
      );
      comaRing.rotation.x = -Math.PI / 2;
      comaRing.position.y = 0.03;
      auraGroup.add(comaRing);
      powerFx.groundRings.push(comaRing);
      const zCount = Math.min(4, 1 + Math.floor((comaStep + 1) / 2));
      for (let zi = 0; zi < zCount; zi++) {
        const sp = makeZzzSprite(zi === 0 ? 'Z' : 'z', 0.42 + comaStep * 0.04 - zi * 0.06);
        sp.position.set(0.22, 2.2 + zi * 0.34, 0.3 + zi * 0.12);
        auraGroup.add(sp);
        powerFx.zzzSprites.push(sp);
      }
    }
  } else if (form === 'kabigon') {
    // 💤🐻 ร่างคาบิก้อนยักษ์หลับปุ๋ย (Ultimate Kabigon / Snorlax Boss Mode)!
    lockPowerFace = true;
    const kabigonTealMat = new THREE.MeshStandardMaterial({ color: 0x164e63, roughness: 0.55 });
    const kabigonCreamMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 });
    const darkLineMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });
    const fangMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });

    // Pointed Kabigon Ears
    [-0.36, 0.36].forEach((ez) => {
      const kEar = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.48, 10), kabigonTealMat);
      kEar.position.set(-0.02, 0.6, ez);
      kEar.rotation.x = ez < 0 ? -0.24 : 0.24;
      powerHeadGroup.add(kEar);
    });

    // Cream Kabigon Face Patch + Sleepy Closed Slit Eyes (—  —) + Little Fangs
    const faceMask = new THREE.Mesh(new THREE.SphereGeometry(0.48, 20, 18), kabigonCreamMat);
    faceMask.scale.set(0.45, 0.88, 1.08);
    faceMask.position.set(0.38 + faceXOffset, -0.02, 0);
    powerFaceGroup.add(faceMask);

    [-0.2, 0.2].forEach((ez) => {
      const sleepSlit = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.038, 0.2), darkLineMat);
      sleepSlit.position.set(0.59 + faceXOffset, 0.08, ez);
      sleepSlit.rotation.x = ez < 0 ? -0.08 : 0.08;
      powerFaceGroup.add(sleepSlit);
    });

    const sleepMouth = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.026, 0.26), darkLineMat);
    sleepMouth.position.set(0.59 + faceXOffset, -0.13, 0);
    powerFaceGroup.add(sleepMouth);

    [-0.1, 0.1].forEach((fz) => {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.065, 6), fangMat);
      fang.position.set(0.6 + faceXOffset, -0.1, fz);
      powerFaceGroup.add(fang);
    });

    // Glossy Sleep/Snot Bubble puffing from nose!
    const snotBubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 16),
      new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.3,
        roughness: 0.1,
        transparent: true,
        opacity: 0.72,
      })
    );
    snotBubble.position.set(0.72 + faceXOffset, -0.02, 0.08);
    powerFaceGroup.add(snotBubble);

    // 3 Dreamy Expanding Sleep Shockwave Ground Rings
    [
      { inner: 0.92, outer: 1.24, col: 0x38bdf8, op: 0.72 },
      { inner: 1.38, outer: 1.7, col: 0x818cf8, op: 0.52 },
      { inner: 1.85, outer: 2.15, col: 0xfef08a, op: 0.36 },
    ].forEach((spec, idx) => {
      const r = new THREE.Mesh(
        new THREE.RingGeometry(spec.inner, spec.outer, 36),
        new THREE.MeshBasicMaterial({
          color: spec.col,
          transparent: true,
          opacity: spec.op,
          side: THREE.DoubleSide,
        })
      );
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.03 + idx * 0.01;
      auraGroup.add(r);
      powerFx.groundRings.push(r);
    });

    // Dreamy Cyan Aura Pillar + Orbiting Giant Snacks & Sleepy Stars
    const sleepBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.55, 4.4, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    sleepBeam.position.y = 2.2;
    auraGroup.add(sleepBeam);

    const snackOrbit = new THREE.Group();
    const donutMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 });
    const starMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.55 });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const orbObj =
        i % 2 === 0
          ? new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.055, 8, 14), donutMat)
          : new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), starMat);
      orbObj.position.set(Math.cos(ang) * 1.48, 1.35 + (i % 2) * 0.55, Math.sin(ang) * 1.48);
      snackOrbit.add(orbObj);
    }
    auraGroup.add(snackOrbit);
    powerFx.snackOrbitGroup = snackOrbit;

    // 5 Rising Glowing Zzz Sleep Sprites!
    ['Z', 'Z', 'z', 'z', 'z'].forEach((ch, zi) => {
      const sp = makeZzzSprite(ch, 0.72 - zi * 0.09);
      sp.position.set(0.25, 2.35 + zi * 0.42, 0.35 + zi * 0.16);
      auraGroup.add(sp);
      powerFx.zzzSprites.push(sp);
    });
  } else if (form === 'majin_buu') {
    // 🩷😈 ร่างจอมมารบู (Fat Majin Buu Boss Mode)!
    lockPowerFace = true;
    const buuPinkMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.38 });
    const darkLineMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.25 });

    // Iconic Long Curved Bubblegum-Pink Majin Buu Head Tentacle / Antenna!
    const stem1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.44, 12), buuPinkMat);
    stem1.position.set(-0.02, 0.68, 0);
    stem1.rotation.z = 0.35;
    const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.42, 12), buuPinkMat);
    stem2.position.set(-0.22, 0.94, 0);
    stem2.rotation.z = 0.98;

    const tipGroup = new THREE.Group();
    tipGroup.position.set(-0.42, 1.04, 0);
    const stem3 = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.36, 8, 12), buuPinkMat);
    stem3.position.set(-0.18, -0.14, 0);
    stem3.rotation.z = 2.35;
    const tipBulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 12), buuPinkMat);
    tipBulb.position.set(-0.32, -0.3, 0);
    tipGroup.add(stem3, tipBulb);

    powerHeadGroup.add(stem1, stem2, tipGroup);
    powerFx.buuAntennaTip = tipGroup;

    // Jolly Squinty Majin Buu Arc Eyes + Cheeky Smile + Steam Vent Holes
    [-0.21, 0.21].forEach((ez) => {
      const squint = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.024, 8, 14, Math.PI), darkLineMat);
      squint.position.set(0.57 + faceXOffset, 0.08, ez);
      squint.rotation.y = Math.PI / 2;
      powerFaceGroup.add(squint);
    });
    const grin = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.026, 8, 16, Math.PI), darkLineMat);
    grin.position.set(0.58 + faceXOffset, -0.06, 0);
    grin.rotation.y = Math.PI / 2;
    grin.rotation.z = Math.PI;
    powerFaceGroup.add(grin);

    // Majin Pink Ground Ring + White Steam Puffs + Orbiting Sweets (Chocolate / Donuts)
    const buuRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.22, 36),
      new THREE.MeshBasicMaterial({
        color: 0xf472b6,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );
    buuRing.rotation.x = -Math.PI / 2;
    buuRing.position.y = 0.04;
    auraGroup.add(buuRing);
    powerFx.groundRings.push(buuRing);

    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
    });
    for (let s = 0; s < 6; s++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), steamMat);
      const side = s % 2 === 0 ? -1 : 1;
      puff.position.set(0, 1.95 + Math.floor(s / 2) * 0.22, side * 0.65);
      auraGroup.add(puff);
      powerFx.steamPuffs.push(puff);
    }

    const sweetsGroup = new THREE.Group();
    const chocoMat = new THREE.MeshStandardMaterial({ color: 0x5c2d0c, roughness: 0.45 });
    const wrapperGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.5, roughness: 0.3 });
    const icingPinkMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.3 });
    const doughMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.55 });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const item = new THREE.Group();
      if (i % 2 === 0) {
        // 🍫 Chocolate Bar turned from victims!
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.06), chocoMat);
        const foil = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.14, 0.07), wrapperGoldMat);
        foil.position.y = -0.09;
        item.add(bar, foil);
        item.rotation.z = 0.35;
      } else {
        // 🍩 Majin Pink Frosted Donut
        const d = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.058, 10, 16), doughMat);
        const ic = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.06, 10, 16), icingPinkMat);
        ic.position.z = 0.015;
        item.add(d, ic);
        item.rotation.x = 0.65;
      }
      item.position.set(Math.cos(ang) * 1.18, 0.72 + (i % 2) * 0.25, Math.sin(ang) * 1.18);
      sweetsGroup.add(item);
    }
    auraGroup.add(sweetsGroup);
    powerFx.snackOrbitGroup = sweetsGroup;
  }

  const decoratePlushTorso = (torsoVisualGroup: THREE.Group, torsoBone: THREE.Object3D) => {
    if (form === 'kabigon') {
      const creamBelly = new THREE.Mesh(
        new THREE.SphereGeometry(0.49, 22, 20),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.48 })
      );
      creamBelly.scale.set(1.06, 1.02, 0.65);
      creamBelly.position.set(0, 0.38, 0.36);
      torsoVisualGroup.add(creamBelly);
    } else if (form === 'majin_buu') {
      // Bare plump pink Buu belly + White puffy Majin pants + Black & Gold 'M' Belt + Purple Majin Cape!
      const pinkBelly = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 22, 20),
        new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.42 })
      );
      pinkBelly.scale.set(1.05, 0.72, 1.05);
      pinkBelly.position.set(0, 0.48, 0.02);
      const whitePants = new THREE.Mesh(
        new THREE.SphereGeometry(0.56, 20, 16),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 })
      );
      whitePants.scale.set(1.06, 0.48, 1.06);
      whitePants.position.set(0, 0.16, 0);
      const blackBelt = new THREE.Mesh(
        new THREE.TorusGeometry(0.555, 0.048, 12, 32),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4 })
      );
      blackBelt.rotation.x = Math.PI / 2;
      blackBelt.position.y = 0.28;

      const buckleTex = getMajinBuckleTexture();
      const buckleMat = buckleTex
        ? new THREE.MeshStandardMaterial({ map: buckleTex, roughness: 0.25, metalness: 0.45 })
        : new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.25 });
      const mBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.06), buckleMat);
      mBuckle.position.set(0, 0.28, 0.59);

      const neckScarf = new THREE.Mesh(
        new THREE.TorusGeometry(0.29, 0.065, 12, 24),
        new THREE.MeshStandardMaterial({ color: 0x3b0764, roughness: 0.55 })
      );
      neckScarf.rotation.x = Math.PI / 2;
      neckScarf.position.y = 0.74;

      torsoVisualGroup.add(pinkBelly, whitePants, blackBelt, mBuckle, neckScarf);

      const purpleCape = new THREE.Mesh(
        new THREE.ConeGeometry(0.68, 0.92, 16, 1, true, -Math.PI * 0.45, Math.PI * 0.9),
        new THREE.MeshStandardMaterial({
          color: 0x7e22ce,
          roughness: 0.55,
          side: THREE.DoubleSide,
        })
      );
      purpleCape.position.set(0, 0.34, -0.24);
      purpleCape.rotation.x = -0.24;
      purpleCape.rotation.y = Math.PI;
      torsoBone.add(purpleCape);
    }
  };

  const decorateFallbackTorso = (bodyMesh: THREE.Mesh) => {
    if (form === 'kabigon') {
      const creamBelly = new THREE.Mesh(
        new THREE.SphereGeometry(0.66, 20, 20),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 })
      );
      creamBelly.position.set(0.28, -0.02, 0);
      bodyMesh.add(creamBelly);
    } else if (form === 'majin_buu') {
      const blackBelt = new THREE.Mesh(
        new THREE.TorusGeometry(0.75, 0.06, 12, 28),
        new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4 })
      );
      blackBelt.rotation.x = Math.PI / 2;
      blackBelt.position.y = -0.18;
      const buckleTex = getMajinBuckleTexture();
      const mBuckle = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.22, 0.28),
        buckleTex
          ? new THREE.MeshStandardMaterial({ map: buckleTex, roughness: 0.25 })
          : new THREE.MeshStandardMaterial({ color: 0xfacc15 })
      );
      mBuckle.position.set(0.78, -0.18, 0);
      bodyMesh.add(blackBelt, mBuckle);
    }
  };

  return {
    powerHeadGroup,
    powerFaceGroup,
    powerFx,
    lockPowerFace,
    decoratePlushTorso,
    decorateFallbackTorso,
  };
}

/**
 * สร้างหัวมนุษย์จิบิ & เครื่องหัวฮีโร่ 3D เฉพาะตัว (Chibi Human Hero Head, Hair, Masks & Helmets)
 * พิกัดภายใน headGroup: +X = ด้านหน้าใบหน้า, -X = ท้ายทอย, +Y = ด้านบนศีรษะ, ±Z = ซ้าย/ขวา
 */
function buildHeroHead3D(
  headGroup: THREE.Group,
  headMesh: THREE.Mesh,
  skinMat: THREE.Material,
  breedMeta: SpeciesOption,
  primaryHex: THREE.ColorRepresentation,
  accentHex: THREE.ColorRepresentation
): { hideStandardEyes: boolean; hideStandardMouth: boolean } {
  const style = breedMeta.heroStyle || 'snow_bob_bow';
  headMesh.scale.set(0.95, 0.96, 0.98);

  const primaryMat = new THREE.MeshStandardMaterial({
    color: primaryHex,
    roughness: 0.44,
    metalness: 0.06,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.34,
    metalness: 0.25,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.68, roughness: 0.24 });

  const hideHumanEars = [
    'mickey_ears',
    'minnie_bow_ears',
    'donald_sailor_beak',
    'stitch_alien_ears',
    'buzz_space_dome',
    'three_eye_alien',
    'baymax_eyes',
    'mike_cyclops',
    'sulley_horns',
    'olaf_snowman',
    'maleficent_horns',
    'queen_crown_veil',
    'anime_boar_mask',
    'anime_doraemon_bell',
    'anime_pikachu_ears',
    'anime_chopper_hat',
    'anime_chainsaw_head',
    'anime_korosensei_smile',
    'anime_elf_twintails',
    'monster_sheet_ghost',
    'monster_mummy',
    'monster_pumpkin',
    'monster_kaiju_spikes',
    'monster_alien_eyes',
  ].includes(style);

  let hideStandardEyes = [
    'three_eye_alien',
    'baymax_eyes',
    'mike_cyclops',
    'anime_boar_mask',
    'anime_blindfold_spiky',
    'anime_chainsaw_head',
  ].includes(style);

  let hideStandardMouth = [
    'donald_sailor_beak',
    'baymax_eyes',
    'anime_boar_mask',
    'anime_bamboo_muzzle',
    'anime_ninja_mask_silver',
    'anime_chainsaw_head',
  ].includes(style);

  const hideHumanNose = [
    'donald_sailor_beak',
    'stitch_alien_ears',
    'pinocchio_hat_nose',
    'baymax_eyes',
    'mike_cyclops',
    'olaf_snowman',
    'mickey_ears',
    'minnie_bow_ears',
    'anime_boar_mask',
    'anime_doraemon_bell',
    'anime_pikachu_ears',
    'anime_chopper_hat',
    'anime_ninja_mask_silver',
    'anime_chainsaw_head',
    'anime_korosensei_smile',
  ].includes(style);

  // 1. หูมนุษย์จิบิ (หรือหูแหลมเอเลี่ยนสามตา)
  if (!hideHumanEars) {
    [-0.56, 0.56].forEach((ez) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), skinMat);
      ear.scale.set(0.55, 1.05, 0.75);
      ear.position.set(0.0, 0.02, ez);
      headGroup.add(ear);
    });
  }

  // 2. จมูกมนุษย์จิบิปุ่มเล็กๆ น่ารัก
  if (!hideHumanNose) {
    const noseColor = new THREE.Color(breedMeta.skinHex || '#FAD6B8').multiplyScalar(0.88);
    const chibiNose = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 10, 10),
      new THREE.MeshStandardMaterial({ color: noseColor, roughness: 0.5 })
    );
    chibiNose.scale.set(0.95, 0.85, 1.05);
    chibiNose.position.set(0.56, -0.02, 0);
    headGroup.add(chibiNose);
  }

  // Helper: ฐานทรงผมครึ่งหัวด้านหลัง & จอนข้างแก้ม
  const addBaseHairCap = (mat: THREE.Material = primaryMat, withSidebangs = true) => {
    const backCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.595, 22, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
      mat
    );
    backCap.rotation.z = 0.34;
    backCap.position.set(-0.03, 0.04, 0);
    headGroup.add(backCap);

    if (withSidebangs) {
      [-0.36, 0.36].forEach((sz) => {
        const lock = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), mat);
        lock.rotation.x = Math.PI;
        lock.position.set(0.32, 0.04, sz);
        headGroup.add(lock);
      });
      [-0.16, 0.02, 0.18].forEach((bz, bi) => {
        const bang = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 8), mat);
        bang.rotation.x = Math.PI;
        bang.rotation.z = -0.35;
        bang.position.set(0.49, 0.28 + (bi === 1 ? 0.03 : 0), bz);
        headGroup.add(bang);
      });
    }
  };

  // Helper: สร้างโบว์ริบบิ้น 3D สุดคิวท์
  const makeRibbonBow = (mat: THREE.Material, scale = 1) => {
    const bow = new THREE.Group();
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.15 * scale, 0.32 * scale, 10), mat);
      wing.rotation.x = side * (Math.PI / 2);
      wing.position.z = side * 0.14 * scale;
      bow.add(wing);
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.08 * scale, 10, 10), mat);
    bow.add(knot);
    return bow;
  };

  // 3. ปั้นทรงผม มงกุฎ และคาแรกเตอร์ดิสนีย์ & พิกซาร์ทั้ง 35 สไตล์!
  switch (style) {
    case 'snow_bob_bow': {
      // 🍎 สโนว์ไวท์ / อลิซ: ผมบ๊อบพองลอนกลมข้างแก้ม + ที่คาดผมโบว์ผูกด้านบน
      addBaseHairCap(primaryMat, true);
      [-0.48, 0.48].forEach((bz) => {
        const bobRoll = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), primaryMat);
        bobRoll.scale.set(0.95, 1.15, 0.85);
        bobRoll.position.set(-0.02, -0.14, bz);
        headGroup.add(bobRoll);
      });
      const headband = new THREE.Mesh(
        new THREE.TorusGeometry(0.585, 0.038, 8, 22, Math.PI * 1.1),
        accentMat
      );
      headband.rotation.y = Math.PI / 2;
      headband.position.set(0.04, 0.04, 0);
      const bow = makeRibbonBow(accentMat, 1.05);
      bow.position.set(0.14, 0.62, 0);
      headGroup.add(headband, bow);
      break;
    }

    case 'elsa_side_braid': {
      // ❄️ ราชินีเอลซ่า: ผมบลอนด์เงินแสกข้างพองสวย + เปียยาวพาดไหล่ซ้ายมาด้านหน้า + มงกุฎน้ำแข็ง
      addBaseHairCap(primaryMat, true);
      const topSweep = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 14), primaryMat);
      topSweep.scale.set(1.15, 0.68, 1.05);
      topSweep.position.set(0.14, 0.48, -0.06);
      headGroup.add(topSweep);
      for (let b = 0; b < 5; b++) {
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.14 - b * 0.012, 12, 10), primaryMat);
        bead.position.set(0.1 + b * 0.08, -0.06 - b * 0.14, -0.48 + b * 0.02);
        headGroup.add(bead);
      }
      // มงกุฎคริสตัลน้ำแข็ง
      [-0.14, 0, 0.14].forEach((cz, ci) => {
        const shard = new THREE.Mesh(
          new THREE.OctahedronGeometry(ci === 1 ? 0.12 : 0.085, 0),
          accentMat
        );
        shard.scale.set(0.45, ci === 1 ? 1.55 : 1.15, 0.8);
        shard.position.set(0.4, 0.56 + (ci === 1 ? 0.06 : 0), cz);
        headGroup.add(shard);
      });
      break;
    }

    case 'anna_twin_braids': {
      // 🌷 เจ้าหญิงอันนา: ผมถักเปียคู่ยาวสองข้างผูกริบบิ้นบานเย็น
      addBaseHairCap(primaryMat, true);
      [-0.48, 0.48].forEach((sideZ) => {
        for (let b = 0; b < 4; b++) {
          const seg = new THREE.Mesh(new THREE.SphereGeometry(0.115 - b * 0.01, 10, 10), primaryMat);
          seg.position.set(0.12, -0.1 - b * 0.14, sideZ);
          headGroup.add(seg);
        }
        const tie = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 6, 12), accentMat);
        tie.rotation.x = Math.PI / 2;
        tie.position.set(0.12, -0.56, sideZ);
        headGroup.add(tie);
      });
      break;
    }

    case 'cinderella_updo': {
      // 👠 ซินเดอเรลล่า / เบลล์ / เทียน่า: มวยผมเกล้ากลมสูงสง่างาม + ที่คาดผมรัดเกล้า
      addBaseHairCap(primaryMat, true);
      const highBun = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 16), primaryMat);
      highBun.scale.set(0.95, 0.92, 1.05);
      highBun.position.set(-0.1, 0.68, 0);
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.585, 0.042, 8, 22, Math.PI * 1.15),
        accentMat
      );
      band.rotation.y = Math.PI / 2;
      band.position.set(0.06, 0.08, 0);
      const bunRibbon = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 8, 18), accentMat);
      bunRibbon.rotation.x = Math.PI / 2;
      bunRibbon.position.set(-0.1, 0.5, 0);
      headGroup.add(highBun, band, bunRibbon);
      break;
    }

    case 'ariel_wave_flower': {
      // 🐚 แอเรียล / โมอาน่า / ลีโล่: ผมลอนยาวหนาแสกปัดหน้าผากฟูสวย + ดอกไม้/ปลาดาวทัดหู
      addBaseHairCap(primaryMat, false);
      const swoopBang = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 14), primaryMat);
      swoopBang.scale.set(0.92, 0.68, 1.18);
      swoopBang.position.set(0.34, 0.42, 0.12);
      swoopBang.rotation.x = 0.25;
      const backWaves = new THREE.Mesh(new THREE.SphereGeometry(0.56, 18, 16), primaryMat);
      backWaves.scale.set(0.95, 1.22, 1.15);
      backWaves.position.set(-0.26, -0.18, 0);
      // ดอกไม้/ปลาดาวทัดหูขวา
      const flower = new THREE.Group();
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        const petal = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), accentMat);
        petal.position.set(Math.cos(pa) * 0.09, Math.sin(pa) * 0.09, 0);
        flower.add(petal);
      }
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), goldMat);
      flower.add(center);
      flower.rotation.y = Math.PI / 2;
      flower.position.set(0.18, 0.24, 0.58);
      headGroup.add(swoopBang, backWaves, flower);
      break;
    }

    case 'rapunzel_floral_long': {
      // 🌸 ราพันเซล: ผมทองถักเปียใหญ่มหึมาด้านหลัง + ดอกไม้พาสเทลประดับเต็มผม
      addBaseHairCap(primaryMat, true);
      const flowerCols: number[] = [0xf472b6, 0xc084fc, 0x38bdf8, 0xfef08a, 0x4ade80];
      for (let b = 0; b < 6; b++) {
        const plait = new THREE.Mesh(new THREE.SphereGeometry(0.28 - b * 0.022, 14, 12), primaryMat);
        plait.position.set(-0.42 - b * 0.04, 0.14 - b * 0.18, Math.sin(b * 0.8) * 0.06);
        headGroup.add(plait);
        const fl = new THREE.Mesh(
          new THREE.SphereGeometry(0.07, 8, 8),
          new THREE.MeshStandardMaterial({ color: flowerCols[b % flowerCols.length], roughness: 0.4 })
        );
        fl.position.set(-0.38, 0.22 - b * 0.16, (b % 2 === 0 ? 1 : -1) * 0.22);
        headGroup.add(fl);
      }
      [-0.36, 0, 0.36].forEach((fz, fi) => {
        const crownBloom = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 10, 10),
          fi === 1 ? accentMat : new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.4 })
        );
        crownBloom.position.set(0.36, 0.48, fz);
        headGroup.add(crownBloom);
      });
      break;
    }

    case 'jasmine_ponytail_gem': {
      // 🪔 เจ้าหญิงจัสมิน: ผมดำมัดปล้องพองยาว + รัดเกล้าทองพลอยฟ้า + ต่างหูห่วงทองใหญ่
      addBaseHairCap(primaryMat, true);
      for (let s = 0; s < 4; s++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.24 - s * 0.025, 14, 12), primaryMat);
        puff.position.set(-0.46 - s * 0.06, 0.16 - s * 0.22, 0);
        const bandTie = new THREE.Mesh(new THREE.TorusGeometry(0.16 - s * 0.018, 0.028, 8, 14), accentMat);
        bandTie.rotation.x = Math.PI / 2;
        bandTie.position.set(-0.46 - s * 0.06, 0.04 - s * 0.22, 0);
        headGroup.add(puff, bandTie);
      }
      const headband = new THREE.Mesh(new THREE.CylinderGeometry(0.595, 0.595, 0.1, 22), accentMat);
      headband.position.y = 0.28;
      const gemRim = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
      gemRim.scale.set(0.5, 1.25, 0.9);
      gemRim.position.set(0.59, 0.31, 0);
      const sapphire = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), accentMat);
      sapphire.scale.set(0.55, 1.15, 0.8);
      sapphire.position.set(0.61, 0.31, 0);
      [-0.58, 0.58].forEach((ez) => {
        const earring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 8, 14), goldMat);
        earring.position.set(0.02, -0.14, ez);
        headGroup.add(earring);
      });
      headGroup.add(headband, gemRim, sapphire);
      break;
    }

    case 'mulan_jade_bun': {
      // 🗡️ มู่หลาน: ผมดำเกล้ามวยปักปิ่นหยกและดอกเหมยชมพู
      addBaseHairCap(primaryMat, true);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 14), primaryMat);
      bun.position.set(-0.14, 0.64, 0);
      const jadePin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 8), accentMat);
      jadePin.rotation.x = Math.PI / 2 + 0.18;
      jadePin.position.set(-0.14, 0.65, 0);
      const blossom = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 })
      );
      blossom.position.set(0.18, 0.48, 0.38);
      headGroup.add(bun, jadePin, blossom);
      break;
    }

    case 'royal_tiara_curls': {
      // 👑 เจ้าหญิงออโรร่า: ผมทองดัดลอนยาวสลวย + มงกุฎทองคำสามยอดทรงแหลม
      addBaseHairCap(primaryMat, true);
      const longCurls = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, 0.58, 18), primaryMat);
      longCurls.position.set(-0.22, -0.18, 0);
      const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.12, 18), goldMat);
      crownBase.position.set(0.08, 0.58, 0);
      [-0.16, 0, 0.16].forEach((cz, ci) => {
        const spire = new THREE.Mesh(
          new THREE.ConeGeometry(0.065, ci === 1 ? 0.28 : 0.2, 8),
          goldMat
        );
        spire.position.set(0.26, 0.7 + (ci === 1 ? 0.04 : 0), cz);
        headGroup.add(spire);
      });
      headGroup.add(longCurls, crownBase);
      break;
    }

    case 'merida_wild_curls': {
      // 🏹 เมอริด้า / ทาร์ซาน / มาวอิ: ผมหยิกฟูก้อนลอนใหญ่รอบหัวสุดมีพลัง!
      addBaseHairCap(primaryMat, false);
      const curlOffsets: [number, number, number, number][] = [
        [0.12, 0.58, -0.28, 0.24],
        [0.12, 0.58, 0.28, 0.24],
        [-0.12, 0.64, 0, 0.28],
        [-0.1, 0.36, -0.52, 0.26],
        [-0.1, 0.36, 0.52, 0.26],
        [-0.22, 0.06, -0.54, 0.26],
        [-0.22, 0.06, 0.54, 0.26],
        [-0.38, 0.28, -0.32, 0.28],
        [-0.38, 0.28, 0.32, 0.28],
        [-0.44, -0.08, 0, 0.34],
      ];
      curlOffsets.forEach(([cx, cy, cz, cr]) => {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(cr, 12, 12), primaryMat);
        puff.position.set(cx, cy, cz);
        headGroup.add(puff);
      });
      break;
    }

    case 'tinker_pom_bun': {
      // ✨ ทิงเกอร์เบลล์ / ลั้ลลา (Joy): ผมซอยสั้นหน้าม้าเฉียง + จุกกลมสูงผูกริบบิ้น
      addBaseHairCap(primaryMat, true);
      const pomBun = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 14), primaryMat);
      pomBun.position.set(-0.08, 0.72, 0);
      const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.038, 8, 16), accentMat);
      ribbon.rotation.x = Math.PI / 2;
      ribbon.position.set(-0.08, 0.54, 0);
      headGroup.add(pomBun, ribbon);
      break;
    }

    case 'aladdin_fez': {
      // 🧞‍♂️ อะลาดิน: ผมดำแสกพองเท่ + หมวกเฟซสีแดงจิ๋ววางเอียงบนหัว
      addBaseHairCap(primaryMat, true);
      const fez = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.24, 16), accentMat);
      fez.position.set(-0.04, 0.68, 0.08);
      fez.rotation.x = 0.18;
      const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.18, 6), goldMat);
      tassel.position.set(-0.08, 0.72, 0.24);
      tassel.rotation.x = 0.65;
      headGroup.add(fez, tassel);
      break;
    }

    case 'genie_topknot_beard': {
      // 💨 ยักษ์จินนี่: มัดจุกหางม้าโค้งบนหัว + เคราแพะม้วนงอนที่คาง + ต่างหูทอง
      const goldBand = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.028, 8, 14), goldMat);
      goldBand.rotation.x = Math.PI / 2;
      goldBand.position.set(-0.04, 0.58, 0);
      const topknot = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.48, 12), primaryMat);
      topknot.position.set(-0.14, 0.8, 0);
      topknot.rotation.z = 0.45;
      const goatee = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.24, 10), primaryMat);
      goatee.rotation.x = Math.PI;
      goatee.rotation.z = -0.35;
      goatee.position.set(0.52, -0.34, 0);
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 8, 14), goldMat);
      hoop.position.set(0, -0.1, 0.58);
      headGroup.add(goldBand, topknot, goatee, hoop);
      break;
    }

    case 'peter_robin_cap':
    case 'pinocchio_hat_nose': {
      // 🪶 ปีเตอร์แพน / 🤥 พินอคคิโอ: หมวกทรงแหลมปักขนนกแดงสด (+ จมูกไม้ยื่นยาวสำหรับพินอคคิโอ!)
      const hairColor = style === 'pinocchio_hat_nose' ? 0x18181b : 0xc2410c;
      addBaseHairCap(new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.5 }), true);
      const capBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.12, 20), primaryMat);
      capBrim.position.set(0, 0.42, 0);
      capBrim.rotation.z = -0.1;
      const capCone = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.52, 16), primaryMat);
      capCone.position.set(-0.06, 0.68, 0);
      capCone.rotation.z = 0.28;
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.48, 8), accentMat);
      feather.position.set(-0.12, 0.76, -0.42);
      feather.rotation.x = -0.45;
      feather.rotation.z = 0.35;
      headGroup.add(capBrim, capCone, feather);

      if (style === 'pinocchio_hat_nose') {
        const longWoodenNose = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.052, 0.46, 12),
          skinMat
        );
        longWoodenNose.rotation.z = -Math.PI / 2;
        longWoodenNose.position.set(0.74, -0.01, 0);
        headGroup.add(longWoodenNose);
      }
      break;
    }

    case 'mickey_ears':
    case 'minnie_bow_ears': {
      // 🐭 มิกกี้ / 🎀 มินนี่ / 🍓 หมีล็อตโซ่: หูกลมใหญ่คู่เอกลักษณ์ระดับโลก!
      const isLotso = breedMeta.id === 'disney_lotso';
      if (!isLotso) {
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(0.59, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
          primaryMat
        );
        cap.rotation.z = 0.42;
        headGroup.add(cap);
      }
      const snoutMuzzle = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 14, 12),
        isLotso ? whiteMat : skinMat
      );
      snoutMuzzle.scale.set(0.85, 0.72, 1.15);
      snoutMuzzle.position.set(0.48, -0.12, 0);
      const buttonNose = new THREE.Mesh(
        new THREE.SphereGeometry(isLotso ? 0.11 : 0.075, 12, 10),
        isLotso ? accentMat : darkMat
      );
      buttonNose.scale.set(0.85, 0.75, 1.2);
      buttonNose.position.set(0.64, -0.06, 0);
      headGroup.add(snoutMuzzle, buttonNose);

      [-0.48, 0.48].forEach((ez) => {
        const mouseEar = new THREE.Mesh(
          new THREE.CylinderGeometry(isLotso ? 0.22 : 0.34, isLotso ? 0.22 : 0.34, 0.1, 22),
          primaryMat
        );
        mouseEar.rotation.z = Math.PI / 2;
        mouseEar.position.set(-0.04, isLotso ? 0.56 : 0.66, ez);
        headGroup.add(mouseEar);
      });

      if (style === 'minnie_bow_ears') {
        const bigBow = makeRibbonBow(accentMat, 1.55);
        bigBow.position.set(0.08, 0.68, 0);
        // จุดขาว Polka-dots บนโบว์มินนี่!
        [-0.22, -0.1, 0.1, 0.22].forEach((dz, di) => {
          const dot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), whiteMat);
          dot.position.set(0.16, 0.68 + (di % 2 === 0 ? 0.05 : -0.05), dz);
          headGroup.add(dot);
        });
        headGroup.add(bigBow);
      }
      break;
    }

    case 'donald_sailor_beak': {
      // ⚓ โดนัลด์ดั๊ก: ปากเป็ดสีส้มยื่นก๊าบๆ + หมวกกะลาสีเรือสีน้ำเงินแถบดำริบบิ้นพริ้ว
      const beakMat = accentMat;
      const upperBill = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.1, 18), beakMat);
      upperBill.scale.set(1.28, 1, 1.15);
      upperBill.position.set(0.56, -0.06, 0);
      const lowerBill = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 16), beakMat);
      lowerBill.scale.set(1.15, 1, 1.05);
      lowerBill.position.set(0.53, -0.14, 0);
      const sailorBand = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.12, 18), darkMat);
      sailorBand.position.set(0.02, 0.56, 0.08);
      sailorBand.rotation.x = 0.22;
      const sailorTop = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 12), primaryMat);
      sailorTop.scale.set(1.1, 0.42, 1.15);
      sailorTop.position.set(-0.02, 0.68, 0.1);
      sailorTop.rotation.x = 0.22;
      const tailRibbon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.08), darkMat);
      tailRibbon.position.set(-0.34, 0.5, 0.08);
      tailRibbon.rotation.z = 0.45;
      headGroup.add(upperBill, lowerBill, sailorBand, sailorTop, tailRibbon);
      break;
    }

    case 'stitch_alien_ears': {
      // 🛸 สติทช์ (Experiment 626): หูเอเลี่ยนใบยาวใหญ่กางออกสองข้างด้านในสีชมพู + จมูกน้ำเงินเข้มก้อนโต
      const bigNose = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), primaryMat);
      bigNose.scale.set(0.85, 0.82, 1.18);
      bigNose.position.set(0.56, 0.0, 0);
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 8), skinMat);
      tuft.position.set(0.08, 0.64, 0);
      headGroup.add(bigNose, tuft);
      [-1, 1].forEach((side) => {
        const earGrp = new THREE.Group();
        const outerEar = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.92, 12), skinMat);
        outerEar.scale.set(0.45, 1, 1);
        const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.76, 10), accentMat);
        innerEar.scale.set(0.48, 1, 0.92);
        innerEar.position.x = 0.04;
        earGrp.add(outerEar, innerEar);
        earGrp.position.set(-0.04, 0.42, side * 0.72);
        earGrp.rotation.x = side * 1.05;
        earGrp.rotation.z = 0.18;
        headGroup.add(earGrp);
      });
      break;
    }

    case 'cowboy_hat': {
      // 🤠 นายอำเภอวู้ดดี้ / คาวเกิร์ลเจสซี่ / รัสเซล: หมวกคาวบอยปีกโค้งเท่!
      const underHairMat = new THREE.MeshStandardMaterial({
        color: breedMeta.id === 'disney_jessie' ? 0xc2410c : 0x78350f,
        roughness: 0.5,
      });
      addBaseHairCap(underHairMat, true);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.92, 0.06, 24), primaryMat);
      brim.scale.set(1.05, 1, 0.92);
      brim.position.set(0, 0.44, 0);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.36, 20), primaryMat);
      crown.position.set(0, 0.62, 0);
      const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.485, 0.49, 0.075, 20), accentMat);
      hatBand.position.set(0, 0.49, 0);
      headGroup.add(brim, crown, hatBand);
      break;
    }

    case 'buzz_space_dome': {
      // 👨‍🚀 บัซ ไลท์เยียร์: ฮู้ดอวกาศสีม่วงคลุมศีรษะโชว์ใบหน้า + โดมแก้วอวกาศใสครอบรอบหัว!
      const purpleCowl = new THREE.Mesh(
        new THREE.SphereGeometry(0.6, 22, 18, -Math.PI * 0.25, Math.PI * 1.5, 0, Math.PI * 0.78),
        primaryMat
      );
      purpleCowl.rotation.y = Math.PI / 2;
      const chinStrap = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.055, 8, 20, Math.PI * 0.9),
        primaryMat
      );
      chinStrap.rotation.z = -Math.PI * 0.95;
      chinStrap.rotation.y = Math.PI / 2;
      const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.08, 10, 24), accentMat);
      collarRing.rotation.x = Math.PI / 2;
      collarRing.position.y = -0.44;
      const spaceDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.74, 24, 20),
        new THREE.MeshPhysicalMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.3,
          roughness: 0.06,
          metalness: 0.1,
        })
      );
      headGroup.add(purpleCowl, chinStrap, collarRing, spaceDome);
      break;
    }

    case 'three_eye_alien': {
      // 👽 เอเลี่ยนสามตา (Toy Story LGM): ตากลมโต 3 ดวงเรียงกัน + หูแหลม + เสาอากาศบนหัว!
      headMesh.scale.set(0.92, 0.86, 1.12);
      [-0.24, 0, 0.24].forEach((ez, ei) => {
        const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), whiteMat);
        const ex = ei === 1 ? 0.54 : 0.49;
        sclera.position.set(ex, 0.1, ez);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), darkMat);
        pupil.position.set(ex + 0.085, 0.1, ez);
        headGroup.add(sclera, pupil);
      });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.32, 8), skinMat);
      stem.position.set(0.04, 0.64, 0);
      const antBall = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skinMat);
      antBall.position.set(0.04, 0.82, 0);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.065, 8, 22), accentMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = -0.42;
      [-0.64, 0.64].forEach((ez) => {
        const alienEar = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 10), skinMat);
        alienEar.position.set(0, 0.08, ez);
        alienEar.rotation.x = ez < 0 ? -1.15 : 1.15;
        headGroup.add(alienEar);
      });
      headGroup.add(stem, antBall, collar);
      break;
    }

    case 'baymax_eyes': {
      // 🤍 เบย์แมกซ์ (Big Hero 6): หัวมาร์ชเมลโลว์ขาวกลมมน ตาจุดดำคู่เชื่อมด้วยเส้นตรงกลางเป๊ะ!
      headMesh.scale.set(0.92, 0.84, 1.06);
      [-0.19, 0.19].forEach((ez) => {
        const bEye = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 12), darkMat);
        bEye.scale.set(0.45, 1, 1);
        bEye.position.set(0.53, 0.06, ez);
        headGroup.add(bEye);
      });
      const connectorLine = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.026, 0.38), darkMat);
      connectorLine.position.set(0.54, 0.06, 0);
      headGroup.add(connectorLine);
      break;
    }

    case 'mike_cyclops': {
      // 👁️ ไมค์ วาซาวสกี้: ตายักษ์ดวงเดียวกลางหน้าผากพร้อมม่านตาสีเขียวมรกต + เขาจิ๋วคู่!
      const bigSclera = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 18), whiteMat);
      bigSclera.scale.set(0.55, 1, 1);
      bigSclera.position.set(0.46, 0.12, 0);
      const iris = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 16, 14),
        new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.25 })
      );
      iris.scale.set(0.45, 1, 1);
      iris.position.set(0.55, 0.12, 0);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), darkMat);
      pupil.scale.set(0.45, 1, 1);
      pupil.position.set(0.59, 0.12, 0);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), whiteMat);
      shine.position.set(0.62, 0.18, -0.05);
      [-0.32, 0.32].forEach((hz) => {
        const miniHorn = new THREE.Mesh(
          new THREE.ConeGeometry(0.065, 0.22, 8),
          new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.45 })
        );
        miniHorn.position.set(0.04, 0.58, hz);
        miniHorn.rotation.x = hz < 0 ? -0.35 : 0.35;
        headGroup.add(miniHorn);
      });
      headGroup.add(bigSclera, iris, pupil, shine);
      break;
    }

    case 'sulley_horns': {
      // 💙 ซัลลี่ มอนสเตอร์ขนฟู: เขาโค้งคู่สีเทาฟ้า + จุดม่วงพาสเทล + คิ้วหนาใจดี
      const hornMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.38 });
      [-0.38, 0.38].forEach((hz) => {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.46, 10), hornMat);
        horn.position.set(0.04, 0.6, hz);
        horn.rotation.x = hz < 0 ? -0.48 : 0.48;
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.065, 0.18), primaryMat);
        brow.position.set(0.52, 0.22, hz * 0.55);
        headGroup.add(horn, brow);
      });
      [-0.32, 0.28].forEach((sz, si) => {
        const spot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), accentMat);
        spot.scale.set(0.4, 0.9, 1.1);
        spot.position.set(-0.22, 0.28 - si * 0.22, sz);
        headGroup.add(spot);
      });
      break;
    }

    case 'olaf_snowman': {
      // ⛄ โอลาฟ ตุ๊กตาหิมะ: จมูกแครอทสีส้มยื่นยาว + ฟันกระต่ายซี่โต + กิ่งไม้ 3 แฉกบนหัว!
      const carrotNose = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.46, 12), accentMat);
      carrotNose.rotation.z = -Math.PI / 2;
      carrotNose.position.set(0.74, -0.02, 0);
      const buckTooth = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.095, 0.12), whiteMat);
      buckTooth.position.set(0.55, -0.19, 0);
      [-0.22, 0, 0.22].forEach((tz, ti) => {
        const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.38, 6), primaryMat);
        twig.position.set(0.02, 0.72, tz * 0.5);
        twig.rotation.x = tz * 1.3;
        twig.rotation.z = ti === 1 ? -0.12 : 0.18;
        headGroup.add(twig);
      });
      headGroup.add(carrotNose, buckTooth);
      break;
    }

    case 'maleficent_horns': {
      // 🖤 มาเลฟิเซนต์: หมวกคลุมดำกรอบหน้ารูปตัว V พร้อมเขาปีศาจโค้งสูงคู่ใหญ่สง่างาม!
      const cowl = new THREE.Mesh(
        new THREE.SphereGeometry(0.605, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
        primaryMat
      );
      const vPeak = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.24, 6), primaryMat);
      vPeak.rotation.x = Math.PI;
      vPeak.position.set(0.55, 0.28, 0);
      [-1, 1].forEach((side) => {
        const hornLower = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 0.48, 12), primaryMat);
        hornLower.position.set(-0.02, 0.66, side * 0.36);
        hornLower.rotation.x = side * 0.42;
        const hornUpper = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.54, 12), primaryMat);
        hornUpper.position.set(-0.08, 1.04, side * 0.44);
        hornUpper.rotation.x = -side * 0.24;
        hornUpper.rotation.z = 0.22;
        headGroup.add(hornLower, hornUpper);
      });
      headGroup.add(cowl, vPeak);
      break;
    }

    case 'cruella_half_hair': {
      // 🐾 ครูเอลล่า เดอ วิล: ผมบ๊อบฟูแบ่งครึ่งสองสีชัดเจน ขาวซีกซ้าย - ดำซีกขวา!
      const leftWhiteMat = whiteMat;
      const rightBlackMat = darkMat;
      [-1, 1].forEach((side) => {
        const halfMat = side < 0 ? leftWhiteMat : rightBlackMat;
        const halfDome = new THREE.Mesh(
          new THREE.SphereGeometry(
            0.62,
            16,
            14,
            side < 0 ? Math.PI : 0,
            Math.PI,
            0,
            Math.PI * 0.62
          ),
          halfMat
        );
        halfDome.rotation.z = 0.28;
        const sidePuff = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), halfMat);
        sidePuff.position.set(-0.06, 0.04, side * 0.48);
        const topPuff = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), halfMat);
        topPuff.position.set(0.04, 0.48, side * 0.24);
        headGroup.add(halfDome, sidePuff, topPuff);
      });
      break;
    }

    case 'hades_flame_hair': {
      // 🔥 ฮาเดส (ไฟฟ้า) / ฉุนเฉียว Anger (ไฟส้มแดง): เปลวไฟเรืองแสงลุกโชนพริ้วบนหัว!
      const outerFireMat = new THREE.MeshBasicMaterial({ color: primaryHex });
      const innerFireMat = new THREE.MeshBasicMaterial({ color: accentHex });
      const flameSpecs: [number, number, number, number, number][] = [
        [0.02, 0.82, 0, 0.26, 0.68],
        [0.06, 0.72, -0.24, 0.2, 0.54],
        [0.06, 0.72, 0.24, 0.2, 0.54],
        [-0.16, 0.74, -0.14, 0.2, 0.56],
        [-0.16, 0.74, 0.14, 0.2, 0.56],
        [0.22, 0.64, 0, 0.16, 0.42],
      ];
      flameSpecs.forEach(([fx, fy, fz, fr, fh], fi) => {
        const tongue = new THREE.Mesh(
          new THREE.ConeGeometry(fr, fh, 9),
          fi % 2 === 0 ? outerFireMat : innerFireMat
        );
        tongue.position.set(fx, fy, fz);
        tongue.rotation.z = (fi % 2 === 0 ? 1 : -1) * 0.12;
        tongue.rotation.x = fz * 0.55;
        headGroup.add(tongue);
      });
      break;
    }

    case 'queen_crown_veil': {
      // 🪞 ราชินีใจร้าย / 🐙 เออร์ซูล่า / ♥️ ราชินีโพแดง: ผมพองหรือผ้าคลุมพร้อมมงกุฎทองยอดแหลม!
      addBaseHairCap(primaryMat, false);
      if (breedMeta.id === 'disney_ursula') {
        // ผมขาวเซ็ตตั้งพริ้วของเออร์ซูล่า
        [-0.2, 0, 0.2].forEach((uz, ui) => {
          const wave = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.54, 10), primaryMat);
          wave.position.set(0.04, 0.68 + (ui === 1 ? 0.08 : 0), uz);
          wave.rotation.z = -0.22;
          headGroup.add(wave);
        });
      } else if (breedMeta.id === 'disney_queen_hearts') {
        [-0.26, 0.26].forEach((hz) => {
          const heartLobe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 14), primaryMat);
          heartLobe.position.set(0.02, 0.48, hz);
          headGroup.add(heartLobe);
        });
      }
      const crownRing = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.16, 18), goldMat);
      crownRing.position.set(0.08, 0.64, 0);
      for (let s = 0; s < 5; s++) {
        const sa = (s / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 6), goldMat);
        spike.position.set(0.08 + Math.cos(sa) * 0.26, 0.82, Math.sin(sa) * 0.26);
        headGroup.add(spike);
      }
      headGroup.add(crownRing);
      break;
    }

    case 'villain_tophat_plume': {
      // 🪝 กัปตันฮุก / 🐍 จาฟาร์ / 🧪 อิซม่า / 🎩 ดร.ฟาซิเลียร์: หมวกทรงสูงประดับแถบและขนนกอลังการ!
      addBaseHairCap(darkMat, true);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.78, 0.06, 22), primaryMat);
      brim.position.set(0, 0.44, 0);
      const tallCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.38, 0.54, 20), primaryMat);
      tallCylinder.position.set(0, 0.72, 0);
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.405, 0.395, 0.1, 20), accentMat);
      ribbon.position.set(0, 0.52, 0);
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.62, 10), accentMat);
      plume.position.set(-0.18, 0.96, -0.28);
      plume.rotation.z = 0.55;
      plume.rotation.x = -0.35;
      headGroup.add(brim, tallCylinder, ribbon, plume);
      break;
    }

    case 'mirabel_glasses_curls': {
      // 🦋 มิราเบล / 💧 ซึมเศร้า (Sadness): ผมบ๊อบสั้นน่ารัก + แว่นตากลมโตสุดไอคอนิก!
      addBaseHairCap(primaryMat, true);
      [-0.46, 0.46].forEach((cz) => {
        const bobSide = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), primaryMat);
        bobSide.position.set(-0.04, -0.06, cz);
        headGroup.add(bobSide);
      });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.14), accentMat);
      bridge.position.set(0.58, 0.06, 0);
      [-0.2, 0.2].forEach((gz) => {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 8, 20), accentMat);
        rim.rotation.y = Math.PI / 2;
        rim.position.set(0.58, 0.05, gz);
        headGroup.add(rim);
      });
      headGroup.add(bridge);
      break;
    }

    case 'boo_twintails': {
      // 👧 น้องบู / 🍬 วาเนลโลปี้: มัดแกละสองข้างสูงผูกยางสีสดใส (+ ลูกกวาดติดผมสำหรับวาเนลโลปี้!)
      addBaseHairCap(primaryMat, true);
      [-0.52, 0.52].forEach((tz) => {
        const scrunchie = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.035, 8, 14), accentMat);
        scrunchie.rotation.x = Math.PI / 2;
        scrunchie.position.set(-0.04, 0.44, tz * 0.92);
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.44, 10), primaryMat);
        tuft.position.set(-0.06, 0.56, tz * 1.15);
        tuft.rotation.x = tz < 0 ? -0.75 : 0.75;
        headGroup.add(scrunchie, tuft);
      });
      if (breedMeta.id === 'disney_vanellope') {
        const candyColors = [0xf43f5e, 0x38bdf8, 0xfacc15, 0x4ade80];
        candyColors.forEach((cc, ci) => {
          const candy = new THREE.Mesh(
            new THREE.SphereGeometry(0.052, 8, 8),
            new THREE.MeshStandardMaterial({ color: cc, roughness: 0.3 })
          );
          candy.position.set(0.38, 0.38 - (ci % 2) * 0.12, (ci < 2 ? -1 : 1) * (0.24 + (ci % 2) * 0.14));
          headGroup.add(candy);
        });
      }
      break;
    }

    case 'incredible_mask': {
      // 🦸‍♂️ มิสเตอร์อินเครดิเบิ้ล / ⚡ เฮอร์คิวลิส / 💪 แกสตัน
      addBaseHairCap(primaryMat, false);
      const quiff = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 10), primaryMat);
      quiff.position.set(0.22, 0.62, 0.06);
      quiff.rotation.z = -0.45;
      headGroup.add(quiff);
      if (breedMeta.id === 'disney_mr_incredible') {
        const dominoMask = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.16, 0.62),
          darkMat
        );
        dominoMask.position.set(0.53, 0.08, 0);
        headGroup.add(dominoMask);
      } else if (breedMeta.id === 'disney_hercules') {
        const headband = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.11, 22), accentMat);
        headband.position.y = 0.28;
        headGroup.add(headband);
      }
      break;
    }

    case 'pirate_dreads_tricorne': {
      // 🏴‍☠️ กัปตันแจ็ค สแปร์โรว์: ผ้าโพกหัวสีแดง + หมวกโจรสลัดสามมุม + ผมเดรดล็อกร้อยลูกปัด!
      const bandana = new THREE.Mesh(
        new THREE.SphereGeometry(0.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.46),
        accentMat
      );
      bandana.position.y = 0.12;
      const triHat = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.46, 0.28, 3), primaryMat);
      triHat.rotation.y = Math.PI / 6;
      triHat.position.set(0.02, 0.54, 0);
      [-0.46, -0.32, 0.32, 0.46].forEach((dz, di) => {
        const dread = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.56, 8), primaryMat);
        dread.position.set(-0.08, -0.14, dz);
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), di % 2 === 0 ? goldMat : whiteMat);
        bead.position.set(-0.06, -0.24, dz);
        headGroup.add(dread, bead);
      });
      headGroup.add(bandana, triHat);
      break;
    }

    // =========================================================================
    // 🎌 ANIME HEAD & HAIR SCULPTS (21 Iconic Anime Styles)
    // =========================================================================
    case 'anime_spiky_shonen': {
      // 🐉 โงกุน / เบจิต้า / อิจิโกะ / คิรัวร์ / กอร์น / เร็นโกคุ / เซ็นอิตสึ / อิตาโดริ
      addBaseHairCap(primaryMat, false);
      const hasTwoToneTips = ['anime_rengoku', 'anime_zenitsu', 'anime_gon'].includes(breedMeta.id);
      const spikes: [number, number, number, number, number, number, number][] = [
        [0.04, 0.88, 0.0, 0.21, 0.8, 0.1, 0],
        [0.0, 0.78, -0.3, 0.18, 0.72, 0.16, -0.45],
        [0.0, 0.78, 0.3, 0.18, 0.72, 0.16, 0.45],
        [-0.08, 0.62, -0.5, 0.16, 0.66, 0.26, -0.82],
        [-0.08, 0.62, 0.5, 0.16, 0.66, 0.26, 0.82],
        [-0.28, 0.74, 0.0, 0.18, 0.68, 0.6, 0],
        [0.26, 0.7, -0.14, 0.14, 0.5, -0.24, -0.18],
      ];
      spikes.forEach(([sx, sy, sz, rad, h, rz, rx]) => {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 8), primaryMat);
        sp.position.set(sx, sy, sz);
        sp.rotation.set(rx, 0, rz);
        if (hasTwoToneTips) {
          const tip = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.52, h * 0.45, 8), accentMat);
          tip.position.y = h * 0.28;
          sp.add(tip);
        }
        headGroup.add(sp);
      });
      break;
    }

    case 'anime_straw_hat': {
      // 👒 ลูฟี่ หมวกฟาง: ผมดำยุ่ง + หมวกฟางปีกกว้างคาดริบบิ้นแดง + รอยแผลใต้ตาซ้าย!
      addBaseHairCap(darkMat, true);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.92, 0.055, 24), primaryMat);
      brim.position.y = 0.44;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.52, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
        primaryMat
      );
      dome.position.y = 0.44;
      const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.525, 0.525, 0.11, 20), accentMat);
      ribbon.position.y = 0.5;
      const scar = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.12), darkMat);
      scar.position.set(0.55, -0.06, -0.2);
      headGroup.add(brim, dome, ribbon, scar);
      break;
    }

    case 'anime_headband_spiky': {
      // 🍥 นารูโตะ / ⚔️ โซโล: ผมตั้งแหลมคาดผ้าหน้าผาก (+ รอยหนวดแมว 3 ขีดข้างแก้มสำหรับนารูโตะ!)
      addBaseHairCap(primaryMat, false);
      [-0.28, 0, 0.28].forEach((sz, si) => {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.58, 8), primaryMat);
        sp.position.set(0.02, 0.72 + (si === 1 ? 0.08 : 0), sz);
        sp.rotation.x = sz * 0.65;
        headGroup.add(sp);
      });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 22), accentMat);
      band.position.y = 0.26;
      headGroup.add(band);

      if (breedMeta.id === 'anime_naruto') {
        const plate = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 0.1, 0.34),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.78, roughness: 0.2 })
        );
        plate.position.set(0.58, 0.26, 0);
        headGroup.add(plate);
        [-1, 1].forEach((side) => {
          [-0.04, 0.01, 0.06].forEach((wy) => {
            const whisker = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.014, 0.12), darkMat);
            whisker.position.set(0.51, -0.08 + wy, side * 0.3);
            whisker.rotation.y = side * 0.35;
            headGroup.add(whisker);
          });
        });
      } else if (breedMeta.id === 'anime_zoro') {
        // ต่างหูทอง 3 ตุ้มข้างซ้ายของโซโล
        [-0.08, -0.14, -0.2].forEach((ey) => {
          const drop = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), goldMat);
          drop.position.set(0.02, ey, -0.6);
          headGroup.add(drop);
        });
      }
      break;
    }

    case 'anime_slayer_earrings': {
      // 🎴 ทันจิโร่ / ⚡ ซาสึเกะ / 👹 สุคุนะ / 🌙 เส็ตโชมารู
      addBaseHairCap(primaryMat, true);
      [-0.24, 0, 0.24].forEach((sz) => {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 8), primaryMat);
        tuft.position.set(-0.06, 0.66, sz);
        tuft.rotation.z = 0.32;
        headGroup.add(tuft);
      });
      const mark = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), accentMat);
      mark.scale.set(0.4, 1.1, 1.15);
      mark.position.set(0.54, 0.28, breedMeta.id === 'anime_tanjiro' ? -0.2 : 0);
      headGroup.add(mark);

      if (breedMeta.id === 'anime_tanjiro') {
        [-0.56, 0.56].forEach((ez) => {
          const card = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.11), whiteMat);
          card.position.set(0.02, -0.18, ez);
          const sunDot = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), accentMat);
          sunDot.position.set(0.03, -0.16, ez);
          headGroup.add(card, sunDot);
        });
      }
      break;
    }

    case 'anime_boar_mask': {
      // 🐗 อิโนะสุเกะ: หน้ากากหัวหมูป่าสีเทา จมูกชมพู เขี้ยวหมูป่าสีขาวโค้งคู่ ตาสีฟ้า!
      const boarHead = new THREE.Mesh(new THREE.SphereGeometry(0.62, 22, 20), primaryMat);
      const snout = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.24, 0.24, 16),
        new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.5 })
      );
      snout.rotation.z = Math.PI / 2;
      snout.position.set(0.58, -0.06, 0);
      headGroup.add(boarHead, snout);
      [-0.24, 0.24].forEach((sideZ) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.38, 10), primaryMat);
        ear.position.set(0, 0.64, sideZ * 1.35);
        ear.rotation.x = sideZ < 0 ? -0.35 : 0.35;
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 8), whiteMat);
        tusk.position.set(0.56, -0.02, sideZ * 1.15);
        tusk.rotation.z = -0.35;
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), accentMat);
        eye.scale.set(0.45, 0.85, 1.15);
        eye.position.set(0.54, 0.14, sideZ);
        headGroup.add(ear, tusk, eye);
      });
      break;
    }

    case 'anime_blindfold_spiky': {
      // 🤞 โกโจ ซาโตรุ: ผมขาวเงินชี้ตั้งฟู 7 แฉก + ผ้าปิดตาสีดำเท่สุดขีด!
      addBaseHairCap(primaryMat, false);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const upSpike = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.58, 8), primaryMat);
        upSpike.position.set(Math.cos(a) * 0.22, 0.72, Math.sin(a) * 0.24);
        upSpike.rotation.x = Math.sin(a) * 0.25;
        upSpike.rotation.z = -Math.cos(a) * 0.22;
        headGroup.add(upSpike);
      }
      const blindfold = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.22, 22), accentMat);
      blindfold.position.y = 0.08;
      headGroup.add(blindfold);
      break;
    }

    case 'anime_bald_shine':
    case 'bald_hero': {
      // 🥊 ไซตามะ / 💡 อิกคิวซัง: ศีรษะเกลี้ยงเงาวับสะท้อนแสงวิบวับ!
      const shineSpot = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.58 })
      );
      shineSpot.scale.set(0.5, 0.4, 1.0);
      shineSpot.position.set(0.32, 0.44, -0.2);
      headGroup.add(shineSpot);
      if (breedMeta.id === 'anime_ikkyu') {
        [-0.19, 0.19].forEach((bz) => {
          const brow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, 0.16), darkMat);
          brow.position.set(0.54, 0.2, bz);
          headGroup.add(brow);
        });
      }
      break;
    }

    case 'anime_sailor_odango': {
      // 🌙 เซเลอร์มูน: ผมบลอนด์มัดซาลาเปาคู่ Odango ประดับทับทิมแดง + ทวินเทลยาว + รัดเกล้าทอง!
      addBaseHairCap(primaryMat, true);
      [-0.44, 0.44].forEach((oz) => {
        const odango = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 14), primaryMat);
        odango.position.set(-0.02, 0.58, oz);
        const ruby = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), accentMat);
        ruby.position.set(0.14, 0.58, oz);
        const longTail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.92, 12), primaryMat);
        longTail.rotation.x = Math.PI + (oz < 0 ? 0.28 : -0.28);
        longTail.position.set(-0.08, 0.04, oz * 1.32);
        headGroup.add(odango, ruby, longTail);
      });
      const tiaraV = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.028, 8, 20, Math.PI * 0.7), goldMat);
      tiaraV.rotation.y = Math.PI / 2;
      tiaraV.position.set(0.06, 0.26, 0);
      const redGem = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), accentMat);
      redGem.position.set(0.59, 0.24, 0);
      headGroup.add(tiaraV, redGem);
      break;
    }

    case 'anime_bamboo_muzzle': {
      // 🎋 เนซึโกะ: ผมดำยาวปลายส้มผูกโบว์ชมพู + คาบกระบอกไม้ไผ่สีเขียวผูกเชือกแดง!
      addBaseHairCap(primaryMat, true);
      const backHair = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.52, 16), primaryMat);
      backHair.position.set(-0.22, -0.16, 0);
      const orangeTips = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.58, 0.2, 16), accentMat);
      orangeTips.position.set(-0.22, -0.44, 0);
      const pinkRibbon = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.12, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 })
      );
      pinkRibbon.position.set(0.28, 0.48, -0.36);
      // กระบอกไม้ไผ่สีเขียวคาบที่ปาก!
      const bambooMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.38 });
      const bamboo = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.48, 14), bambooMat);
      bamboo.rotation.x = Math.PI / 2;
      bamboo.position.set(0.55, -0.16, 0);
      const redCord = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.02, 6, 20),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      redCord.rotation.x = Math.PI / 2;
      redCord.position.y = -0.16;
      headGroup.add(backHair, orangeTips, pinkRibbon, bamboo, redCord);
      break;
    }

    case 'anime_anya_cones': {
      // 🥜 อาเนีย ฟอร์เจอร์ (กรวยแหลมดำทองคู่) / 🩸 พาวเวอร์ (เขาสีแดงสดคู่)
      addBaseHairCap(primaryMat, true);
      [-0.46, 0.46].forEach((bz) => {
        const bobFluff = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), primaryMat);
        bobFluff.position.set(-0.04, -0.08, bz);
        headGroup.add(bobFluff);
      });
      if (breedMeta.id === 'anime_power_horns') {
        [-0.22, 0.22].forEach((hz) => {
          const redHorn = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.38, 8), accentMat);
          redHorn.position.set(0.12, 0.68, hz);
          headGroup.add(redHorn);
        });
      } else {
        [-0.36, 0.36].forEach((cz) => {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 10), accentMat);
          cone.position.set(0.04, 0.62, cz);
          cone.rotation.x = cz < 0 ? -0.32 : 0.32;
          const goldTrim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 14), goldMat);
          goldTrim.rotation.x = Math.PI / 2 + (cz < 0 ? -0.32 : 0.32);
          goldTrim.position.set(0.04, 0.49, cz * 0.92);
          headGroup.add(cone, goldTrim);
        });
      }
      break;
    }

    case 'anime_elf_twintails': {
      // 🪄 ฟรีเรน (หูเอลฟ์ยาวแหลม + ทวินเทลขาว) / 🎤 มิกุ (หูฟังไฮเทค + ทวินเทลฟ้าเทอร์ควอยซ์ยาว)
      addBaseHairCap(primaryMat, true);
      [-0.58, 0.58].forEach((tz) => {
        const tie = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), accentMat);
        tie.position.set(-0.06, 0.38, tz);
        const longTail = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.95, 12), primaryMat);
        longTail.rotation.x = Math.PI + (tz < 0 ? 0.35 : -0.35);
        longTail.position.set(-0.1, -0.08, tz * 1.22);
        headGroup.add(tie, longTail);
      });
      if (breedMeta.id === 'anime_frieren') {
        [-1, 1].forEach((side) => {
          const elfEar = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 10), skinMat);
          elfEar.position.set(-0.04, 0.08, side * 0.68);
          elfEar.rotation.x = side * 1.18;
          elfEar.rotation.z = 0.22;
          const redDrop = new THREE.Mesh(
            new THREE.SphereGeometry(0.045, 8, 8),
            new THREE.MeshStandardMaterial({ color: 0xef4444 })
          );
          redDrop.position.set(-0.04, -0.14, side * 0.68);
          headGroup.add(elfEar, redDrop);
        });
      } else {
        [-0.6, 0.6].forEach((hz) => {
          const headset = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 14), darkMat);
          headset.rotation.x = Math.PI / 2;
          headset.position.set(0.02, 0.04, hz);
          headGroup.add(headset);
        });
      }
      break;
    }

    case 'anime_maid_bob': {
      // 💙 เรม / 🧣 มิคาสะ / 💜 ฮินาตะ / 🦋 เฟิร์น & ชิโนบุ
      addBaseHairCap(primaryMat, true);
      [-0.46, 0.46].forEach((bz) => {
        const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), primaryMat);
        sideLock.scale.set(0.9, 1.2, 0.85);
        sideLock.position.set(-0.04, -0.1, bz);
        headGroup.add(sideLock);
      });
      if (breedMeta.id === 'anime_rem') {
        const maidFrill = new THREE.Mesh(
          new THREE.TorusGeometry(0.59, 0.055, 8, 22, Math.PI * 1.1),
          whiteMat
        );
        maidFrill.rotation.y = Math.PI / 2;
        maidFrill.position.set(0.04, 0.08, 0);
        headGroup.add(maidFrill);
      } else if (breedMeta.id === 'anime_mikasa') {
        const redScarf = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.14, 10, 22), accentMat);
        redScarf.rotation.x = Math.PI / 2;
        redScarf.position.y = -0.48;
        headGroup.add(redScarf);
      } else if (breedMeta.id === 'anime_shinobu' || breedMeta.id === 'anime_fern') {
        const butterfly = makeRibbonBow(accentMat, 1.15);
        butterfly.position.set(-0.28, 0.56, 0.28);
        headGroup.add(butterfly);
      }
      break;
    }

    case 'anime_doraemon_bell': {
      // 🔔 โดราเอมอน: หัวกลมสีฟ้า หน้าขาว จมูกกลมสีแดงสด หนวด 6 เส้น ปลอกคอแดงกระดิ่งทอง!
      const blueDome = new THREE.Mesh(new THREE.SphereGeometry(0.595, 24, 20), primaryMat);
      const whiteFace = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 18), whiteMat);
      whiteFace.position.set(0.14, -0.06, 0);
      const redNose = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 14, 12),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.25 })
      );
      redNose.position.set(0.64, 0.12, 0);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.065, 10, 24), accentMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = -0.48;
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), goldMat);
      bell.position.set(0.52, -0.5, 0);
      headGroup.add(blueDome, whiteFace, redNose, collar, bell);
      [-1, 1].forEach((side) => {
        [-0.08, 0, 0.08].forEach((wy) => {
          const whisker = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.24), darkMat);
          whisker.position.set(0.56, -0.04 + wy, side * 0.34);
          whisker.rotation.x = wy * side * 1.4;
          headGroup.add(whisker);
        });
      });
      break;
    }

    case 'anime_shinchan_brows': {
      // 🖍️ ชินจัง จอมแก่น: ผมดำตัดเกรียน + คิ้วดำหนาสองเส้นโค้งกวนโอ๊ยเหนือตา!
      const buzzCut = new THREE.Mesh(
        new THREE.SphereGeometry(0.59, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
        primaryMat
      );
      buzzCut.rotation.z = 0.25;
      headGroup.add(buzzCut);
      [-0.2, 0.2].forEach((bz) => {
        const thickBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.16, 8, 10), darkMat);
        thickBrow.rotation.x = Math.PI / 2;
        thickBrow.rotation.z = bz < 0 ? 0.18 : -0.18;
        thickBrow.position.set(0.54, 0.25, bz);
        headGroup.add(thickBrow);
      });
      break;
    }

    case 'anime_glasses_detective': {
      // 🕵️ โคนัน (หูกระต่ายแดง) / 👓 โนบิตะ / 🪽 อาราเล่ (หมวกแก๊ปชมพูติดปีกขาว!)
      addBaseHairCap(primaryMat, true);
      const frameMat = breedMeta.id === 'anime_arale' ? darkMat : darkMat;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.14), frameMat);
      bridge.position.set(0.58, 0.06, 0);
      [-0.2, 0.2].forEach((gz) => {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.024, 8, 20), frameMat);
        rim.rotation.y = Math.PI / 2;
        rim.position.set(0.58, 0.05, gz);
        headGroup.add(rim);
      });
      headGroup.add(bridge);

      if (breedMeta.id === 'anime_conan') {
        const cowlick = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 8), primaryMat);
        cowlick.position.set(-0.22, 0.68, 0);
        cowlick.rotation.z = 0.55;
        const bowTie = makeRibbonBow(accentMat, 0.85);
        bowTie.position.set(0.46, -0.5, 0);
        headGroup.add(cowlick, bowTie);
      } else if (breedMeta.id === 'anime_arale') {
        const capDome = new THREE.Mesh(
          new THREE.SphereGeometry(0.61, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
          accentMat
        );
        capDome.position.y = 0.14;
        const visor = new THREE.Mesh(
          new THREE.CylinderGeometry(0.46, 0.46, 0.05, 16, 1, false, -Math.PI * 0.38, Math.PI * 0.76),
          accentMat
        );
        visor.rotation.y = Math.PI / 2;
        visor.position.set(0.32, 0.22, 0);
        [-1, 1].forEach((side) => {
          const wing = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 8), whiteMat);
          wing.scale.set(1.1, 1, 0.35);
          wing.position.set(0, 0.44, side * 0.62);
          wing.rotation.z = 0.55;
          wing.rotation.x = side * 0.35;
          headGroup.add(wing);
        });
        headGroup.add(capDome, visor);
      }
      break;
    }

    case 'anime_pikachu_ears': {
      // ⚡ ปิกาจู (หูยาวปลายดำ + แก้มแดง) / 🐾 อินุยาฉะ (ผมเงินยาว + หูสุนัขขาว)
      if (breedMeta.id === 'anime_inuyasha') {
        addBaseHairCap(primaryMat, true);
        const longSilver = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.58, 16), primaryMat);
        longSilver.position.set(-0.22, -0.18, 0);
        [-0.32, 0.32].forEach((ez) => {
          const dogEar = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.46, 10), whiteMat);
          dogEar.position.set(0.04, 0.64, ez);
          dogEar.rotation.x = ez < 0 ? -0.28 : 0.28;
          headGroup.add(dogEar);
        });
        headGroup.add(longSilver);
      } else {
        const noseDot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), darkMat);
        noseDot.position.set(0.58, 0.0, 0);
        headGroup.add(noseDot);
        [-0.34, 0.34].forEach((ez) => {
          const earGrp = new THREE.Group();
          const earBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.48, 8, 12), primaryMat);
          const blackTip = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.26, 10), darkMat);
          blackTip.position.y = 0.32;
          earGrp.add(earBase, blackTip);
          earGrp.position.set(-0.02, 0.72, ez);
          earGrp.rotation.x = ez < 0 ? -0.35 : 0.35;
          const redCheek = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), accentMat);
          redCheek.scale.set(0.45, 0.95, 1.05);
          redCheek.position.set(0.49, -0.1, ez * 1.05);
          headGroup.add(earGrp, redCheek);
        });
      }
      break;
    }

    case 'anime_chopper_hat': {
      // 🌸 โทนี่ โทนี่ ช็อปเปอร์: จมูกสีฟ้า + หมวกทรงสูงสีชมพูลายกากบาทขาว X + เขากวางคู่!
      const blueNose = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), accentMat);
      blueNose.position.set(0.59, -0.02, 0);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.78, 0.08, 24), primaryMat);
      brim.position.y = 0.42;
      const topCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.5, 0.54, 22), primaryMat);
      topCyl.position.y = 0.7;
      // ลายกากบาทขาว X ด้านหน้าหมวกช็อปเปอร์!
      [-0.78, 0.78].forEach((rotX) => {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.08), whiteMat);
        bar.position.set(0.51, 0.7, 0);
        bar.rotation.x = rotX;
        headGroup.add(bar);
      });
      const antlerMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.5 });
      [-0.68, 0.68].forEach((az) => {
        const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.42, 8), antlerMat);
        antler.position.set(0, 0.64, az);
        antler.rotation.x = az < 0 ? -1.05 : 1.05;
        const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.22, 8), antlerMat);
        prong.position.set(0.08, 0.76, az * 1.1);
        headGroup.add(antler, prong);
      });
      headGroup.add(blueNose, brim, topCyl);
      break;
    }

    case 'anime_ninja_mask_silver': {
      // 📖 คาคาชิ (ผมเงินปัดเฉียง + หน้ากากกรมท่า) / ⚔️ รีไวล์ (ผมดำแสกกลางอันเดอร์คัท + ผ้าพันคอขาว)
      addBaseHairCap(primaryMat, true);
      if (breedMeta.id === 'anime_kakashi') {
        [-0.15, 0.05, 0.22].forEach((sz, si) => {
          const sweep = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.58, 8), primaryMat);
          sweep.position.set(-0.08, 0.72 + si * 0.04, sz - 0.14);
          sweep.rotation.x = -0.42;
          sweep.rotation.z = 0.22;
          headGroup.add(sweep);
        });
        const lowerMask = new THREE.Mesh(
          new THREE.SphereGeometry(0.595, 20, 14, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
          accentMat
        );
        const headband = new THREE.Mesh(new THREE.CylinderGeometry(0.605, 0.605, 0.12, 20), accentMat);
        headband.position.y = 0.24;
        headband.rotation.x = -0.18;
        headGroup.add(lowerMask, headband);
      } else {
        const cravat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.28), whiteMat);
        cravat.position.set(0.38, -0.5, 0);
        headGroup.add(cravat);
      }
      break;
    }

    case 'anime_chainsaw_head': {
      // 🪚 เดนจิ มนุษย์เลื่อยยนต์: หัวเกราะสีส้มดุดัน + ใบเลื่อยเหล็กยาวฟันใบเลื่อยกลางหน้าผาก!
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 18), primaryMat);
      const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.22 });
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.07), metalMat);
      blade.position.set(0.68, 0.26, 0);
      blade.rotation.z = -0.14;
      for (let t = 0; t < 6; t++) {
        const toothTop = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.1, 4), whiteMat);
        toothTop.position.set(-0.34 + t * 0.14, 0.15, 0);
        const toothBot = toothTop.clone();
        toothBot.rotation.x = Math.PI;
        toothBot.position.y = -0.15;
        blade.add(toothTop, toothBot);
      }
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 14, Math.PI), darkMat);
      handle.position.set(-0.18, 0.62, 0);
      [-0.2, 0.2].forEach((ez) => {
        const visorEye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.18), accentMat);
        visorEye.position.set(0.56, 0.08, ez);
        headGroup.add(visorEye);
      });
      headGroup.add(helm, blade, handle);
      break;
    }

    case 'anime_korosensei_smile': {
      // 🟡 อาจารย์โคโระ / 🟣 ฟรีเซอร์ / ⭐ สิบโทเคโรโระ / 🍬 จอมมารบู
      if (breedMeta.id === 'anime_korosensei') {
        const mortarBoard = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.92), primaryMat);
        mortarBoard.position.y = 0.62;
        const capBase = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.18, 16), primaryMat);
        capBase.position.y = 0.52;
        const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.34, 6), goldMat);
        tassel.position.set(0.28, 0.46, 0.42);
        const wideSmile = new THREE.Mesh(
          new THREE.CylinderGeometry(0.59, 0.59, 0.18, 20, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
          whiteMat
        );
        wideSmile.rotation.y = Math.PI / 2;
        wideSmile.position.y = -0.14;
        headGroup.add(mortarBoard, capBase, tassel, wideSmile);
      } else if (breedMeta.id === 'anime_frieza') {
        const purpleGemDome = new THREE.Mesh(
          new THREE.SphereGeometry(0.42, 18, 14),
          new THREE.MeshStandardMaterial({ color: primaryHex, metalness: 0.45, roughness: 0.18 })
        );
        purpleGemDome.scale.set(1.05, 0.68, 1.0);
        purpleGemDome.position.set(0.04, 0.44, 0);
        [-0.56, 0.56].forEach((ez) => {
          const earCup = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 14), whiteMat);
          earCup.rotation.x = Math.PI / 2;
          earCup.position.set(0, 0.04, ez);
          headGroup.add(earCup);
        });
        headGroup.add(purpleGemDome);
      } else if (breedMeta.id === 'anime_keroro') {
        const pilotCap = new THREE.Mesh(
          new THREE.SphereGeometry(0.61, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
          primaryMat
        );
        [-0.54, 0.54].forEach((fz) => {
          const flap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.1), primaryMat);
          flap.position.set(0.12, -0.12, fz);
          headGroup.add(flap);
        });
        const redStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), accentMat);
        redStar.position.set(0.6, 0.32, 0);
        headGroup.add(pilotCap, redStar);
      } else {
        // จอมมารบูอ้วน: หงอนเสาอากาศชมพูโค้งพับด้านบนหัว!
        const antStem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 0.44, 10), primaryMat);
        antStem.position.set(-0.04, 0.72, 0);
        antStem.rotation.z = 0.32;
        const antTip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.36, 10), primaryMat);
        antTip.position.set(-0.24, 0.88, 0);
        antTip.rotation.z = 1.45;
        headGroup.add(antStem, antTip);
      }
      break;
    }

    case 'anime_jotaro_cap': {
      // ⭐ โจทาโร่ / 🔴 ซาโตชิ: หมวกแก๊ปทรงเท่พร้อมปีกหมวกและตราสัญลักษณ์ด้านหน้า!
      addBaseHairCap(darkMat, true);
      const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.59, 0.32, 22), primaryMat);
      capCrown.position.y = 0.38;
      const visor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.48, 0.055, 18, 1, false, -Math.PI * 0.4, Math.PI * 0.8),
        breedMeta.id === 'anime_jotaro' ? primaryMat : primaryMat
      );
      visor.rotation.y = Math.PI / 2;
      visor.position.set(0.34, 0.24, 0);
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.18), accentMat);
      badge.position.set(0.58, 0.38, 0);
      headGroup.add(capCrown, visor, badge);
      break;
    }

    case 'monster_thai_ghost': {
      // 🕯️ ผีไทย: กระสือ / นางตานี / แม่นาค / ยักษ์วัดแจ้ง / กุมารทอง / เปรต
      if (breedMeta.id === 'monster_yak_wat_jaeng') {
        // ชฎาทองคำ + เขี้ยวยักษ์คู่
        const chadaBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.28, 16), goldMat);
        chadaBase.position.y = 0.45;
        const chadaSpire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.82, 12), goldMat);
        chadaSpire.position.y = 0.96;
        const ruby = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), accentMat);
        ruby.position.set(0.5, 0.48, 0);
        headGroup.add(chadaBase, chadaSpire, ruby);
        [-0.18, 0.18].forEach((fz) => {
          const fang = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.19, 8), whiteMat);
          fang.position.set(0.54, -0.14, fz);
          headGroup.add(fang);
        });
      } else if (breedMeta.id === 'monster_kumanthong') {
        // ผมจุกพวงมาลัยทอง
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), darkMat);
        bun.position.y = 0.68;
        const garland = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 18), goldMat);
        garland.rotation.x = Math.PI / 2;
        garland.position.y = 0.58;
        headGroup.add(bun, garland);
      } else {
        // ผมยาวสลวย + ดวงไฟวิญญาณลอยรอบหัว (กระสือ/นางตานี/แม่นาค/เปรต)
        if (breedMeta.id !== 'monster_pret_chibi') {
          addBaseHairCap(primaryMat, true);
          [-0.46, 0.46].forEach((sz) => {
            const sideHair = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.78, 10), primaryMat);
            sideHair.position.set(-0.08, -0.06, sz);
            headGroup.add(sideHair);
          });
        }
        const glowMat = new THREE.MeshBasicMaterial({
          color: accentMat.color,
          transparent: true,
          opacity: 0.85,
        });
        [
          [0.12, 0.72, -0.58],
          [-0.18, 0.58, 0.62],
          [-0.55, 0.78, 0.05],
        ].forEach(([ox, oy, oz]) => {
          const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), glowMat);
          orb.position.set(ox, oy, oz);
          headGroup.add(orb);
        });
      }
      break;
    }

    case 'monster_sheet_ghost': {
      // 👻 ผีผ้าห่ม / 💀 โครงกระดูก
      hideStandardEyes = true;
      hideStandardMouth = true;
      if (breedMeta.id === 'monster_skeleton') {
        [-0.22, 0.22].forEach((ez) => {
          const socket = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), darkMat);
          socket.scale.set(0.4, 1.05, 1.0);
          socket.position.set(0.55, 0.06, ez);
          headGroup.add(socket);
        });
        const noseHole = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.1, 6), darkMat);
        noseHole.rotation.z = -Math.PI / 2;
        noseHole.position.set(0.58, -0.08, 0);
        const teethBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.36), darkMat);
        teethBar.position.set(0.55, -0.22, 0);
        headGroup.add(noseHole, teethBar);
      } else {
        const hood = new THREE.Mesh(new THREE.SphereGeometry(0.66, 20, 16), whiteMat);
        hood.scale.set(1.02, 1.12, 1.02);
        hood.position.y = 0.06;
        headGroup.add(hood);
        [-0.2, 0.2].forEach((ez) => {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), darkMat);
          eye.scale.set(0.45, 1.35, 0.95);
          eye.position.set(0.64, 0.1, ez);
          headGroup.add(eye);
        });
        const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), darkMat);
        mouth.scale.set(0.4, 1.2, 0.85);
        mouth.position.set(0.64, -0.14, 0);
        headGroup.add(mouth);
      }
      break;
    }

    case 'monster_jiangshi': {
      // 📜 เจียงซือผีดิบจีน: หมวกขุนนางราชวงศ์ชิง + แผ่นยันต์สีเหลืองแปะหน้าผาก!
      const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.76, 0.07, 22), primaryMat);
      hatBrim.position.y = 0.42;
      const hatDome = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), primaryMat);
      hatDome.position.y = 0.44;
      const redBead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
      redBead.position.y = 0.96;
      const talisman = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.54, 0.24),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.65 })
      );
      talisman.position.set(0.64, 0.12, 0);
      talisman.rotation.z = -0.14;
      const runeInk = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.36, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xdc2626 })
      );
      runeInk.position.set(0.65, 0.12, 0);
      runeInk.rotation.z = -0.14;
      headGroup.add(hatBrim, hatDome, redBead, talisman, runeInk);
      break;
    }

    case 'monster_mummy': {
      // 🧻 มัมมี่พันผ้าก๊อซ + ตาสีอำพันเรืองแสง
      hideStandardEyes = true;
      const bandageMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.78 });
      [-0.22, -0.02, 0.2, 0.4].forEach((by, bi) => {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.58 - Math.abs(by) * 0.35, 0.075, 8, 22), bandageMat);
        band.rotation.x = Math.PI / 2 + (bi % 2 === 0 ? 0.14 : -0.14);
        band.position.y = by;
        headGroup.add(band);
      });
      const eyeGlow = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      [-0.2, 0.2].forEach((ez) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), eyeGlow);
        eye.position.set(0.57, 0.08, ez);
        headGroup.add(eye);
      });
      break;
    }

    case 'monster_pumpkin': {
      // 🎃 แจ็คหัวฟักทองฮาโลวีน + ตาไฟเรืองแสง + ขั้วเขียว
      hideStandardEyes = true;
      hideStandardMouth = true;
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.14, 0.34, 8),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 })
      );
      stem.position.set(0, 0.68, 0);
      stem.rotation.z = -0.22;
      const fireGlow = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      [-0.22, 0.22].forEach((ez) => {
        const triEye = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 3), fireGlow);
        triEye.rotation.y = Math.PI / 2;
        triEye.position.set(0.56, 0.12, ez);
        headGroup.add(triEye);
      });
      const grin = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 14, Math.PI), fireGlow);
      grin.rotation.y = Math.PI / 2;
      grin.rotation.z = Math.PI;
      grin.position.set(0.54, -0.1, 0);
      headGroup.add(stem, grin);
      break;
    }

    case 'monster_vampire': {
      // 🧛 แวมไพร์ / 📓 ชินิกามิ: ผมแสกแหลม + เขี้ยวขาวคู่ + ปกคอตั้ง
      addBaseHairCap(primaryMat, false);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.24, 4), primaryMat);
      peak.rotation.z = Math.PI;
      peak.position.set(0.54, 0.26, 0);
      headGroup.add(peak);
      [-0.14, 0.14].forEach((fz) => {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.15, 6), whiteMat);
        fang.rotation.z = Math.PI;
        fang.position.set(0.58, -0.18, fz);
        headGroup.add(fang);
      });
      const highCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.52, 0.45, 14, 1, true, Math.PI * 0.45, Math.PI * 1.1),
        accentMat
      );
      highCollar.position.set(-0.08, -0.28, 0);
      headGroup.add(highCollar);
      break;
    }

    case 'monster_frankenstein': {
      // 🔩 แฟรงเกนสไตน์ / 🧟 ซอมบี้: ผมเรียบบนหัว + น็อตเหล็กคู่ข้างขมับ
      const flatHair = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.24, 1.08), primaryMat);
      flatHair.position.y = 0.52;
      headGroup.add(flatHair);
      const boltMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.78, roughness: 0.25 });
      [-0.64, 0.64].forEach((bz) => {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.26, 10), boltMat);
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(0, -0.05, bz);
        headGroup.add(bolt);
      });
      break;
    }

    case 'monster_kaiju_spikes': {
      // 🦖 ก็อตซิลล่า / 🐙 คราเคน / 💧 สไลม์ปีศาจ / 🦍 คิงคอง
      if (breedMeta.id === 'monster_demon_slime') {
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.22, 8), goldMat);
        crown.position.y = 0.62;
        headGroup.add(crown);
      } else if (breedMeta.id === 'monster_kraken') {
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          const tent = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 8), accentMat);
          tent.position.set(Math.cos(a) * 0.42, 0.55, Math.sin(a) * 0.42);
          tent.rotation.z = -Math.cos(a) * 0.45;
          tent.rotation.x = Math.sin(a) * 0.45;
          headGroup.add(tent);
        }
      } else {
        for (let s = 0; s < 4; s++) {
          const fin = new THREE.Mesh(
            new THREE.ConeGeometry(0.14, 0.34, 5),
            breedMeta.id === 'monster_godzilla'
              ? new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
              : accentMat
          );
          fin.position.set(0.25 - s * 0.24, 0.62 - s * 0.14, 0);
          fin.rotation.z = 0.35 + s * 0.22;
          headGroup.add(fin);
        }
      }
      break;
    }

    case 'monster_alien_eyes': {
      // 👽 เอเลี่ยน 3 ตา / 👁️ ไซคลอปส์ตาเดียว
      hideStandardEyes = true;
      if (breedMeta.id === 'monster_cyclops') {
        const bigWhite = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), whiteMat);
        bigWhite.scale.set(0.55, 1, 1);
        bigWhite.position.set(0.55, 0.08, 0);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), darkMat);
        pupil.position.set(0.67, 0.08, 0);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), goldMat);
        horn.position.set(0.1, 0.68, 0);
        headGroup.add(bigWhite, pupil, horn);
      } else {
        [-0.24, 0, 0.24].forEach((ez, ei) => {
          const ew = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), whiteMat);
          ew.position.set(0.56, ei === 1 ? 0.2 : 0.04, ez);
          const ep = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), darkMat);
          ep.position.set(0.65, ei === 1 ? 0.2 : 0.04, ez);
          headGroup.add(ew, ep);
        });
        [-0.24, 0.24].forEach((az) => {
          const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.42, 8), primaryMat);
          stalk.position.set(0, 0.66, az);
          stalk.rotation.x = az < 0 ? -0.3 : 0.3;
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), accentMat);
          bulb.position.set(0, 0.88, az * 1.45);
          headGroup.add(stalk, bulb);
        });
      }
      break;
    }

    case 'monster_yokai': {
      // 👹 โอนิ / 🥒 คัปปะ / 👺 เท็งงุ / ☂️ ผีร่ม / 🦊 จิ้งจอกเก้าหาง / 🎭 ผีไร้หน้า / 👺 กอบลิน
      if (breedMeta.id === 'monster_kappa') {
        const dishRim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 20), primaryMat);
        dishRim.rotation.x = Math.PI / 2;
        dishRim.position.y = 0.56;
        const water = new THREE.Mesh(
          new THREE.CylinderGeometry(0.34, 0.34, 0.05, 18),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
        );
        water.position.y = 0.55;
        headGroup.add(dishRim, water);
      } else if (breedMeta.id === 'monster_no_face') {
        hideStandardEyes = true;
        hideStandardMouth = true;
        const mask = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), whiteMat);
        mask.scale.set(0.35, 1.15, 0.88);
        mask.position.set(0.48, 0.04, 0);
        headGroup.add(mask);
        [-0.16, 0.16].forEach((ez) => {
          const slit = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.14), darkMat);
          slit.position.set(0.64, 0.14, ez);
          const mark = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.05), accentMat);
          mark.position.set(0.64, -0.02, ez);
          headGroup.add(slit, mark);
        });
      } else if (breedMeta.id === 'monster_tengu') {
        const longNose = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 0.52, 10), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
        longNose.rotation.z = Math.PI / 2;
        longNose.position.set(0.82, 0.02, 0);
        const tokin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.22, 8), darkMat);
        tokin.position.set(0.12, 0.64, 0);
        headGroup.add(longNose, tokin);
      } else if (breedMeta.id === 'monster_kasa_obake') {
        hideStandardEyes = true;
        const umbrella = new THREE.Mesh(new THREE.ConeGeometry(0.86, 0.42, 14), primaryMat);
        umbrella.position.y = 0.62;
        const bigEye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), whiteMat);
        bigEye.position.set(0.56, 0.1, 0);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), darkMat);
        pupil.position.set(0.69, 0.1, 0);
        headGroup.add(umbrella, bigEye, pupil);
      } else if (breedMeta.id === 'monster_kitsune_9' || breedMeta.id === 'monster_goblin') {
        [-0.36, 0.36].forEach((ez) => {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.44, 8), primaryMat);
          ear.position.set(0.05, breedMeta.id === 'monster_goblin' ? 0.18 : 0.62, ez * (breedMeta.id === 'monster_goblin' ? 1.65 : 1.0));
          ear.rotation.x = ez < 0 ? (breedMeta.id === 'monster_goblin' ? -1.15 : -0.22) : (breedMeta.id === 'monster_goblin' ? 1.15 : 0.22);
          headGroup.add(ear);
        });
      } else {
        // 👹 โอนิยักษ์แดงเขาทองคู่
        [-0.24, 0.24].forEach((hz) => {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 8), goldMat);
          horn.position.set(0.12, 0.68, hz);
          horn.rotation.x = hz < 0 ? -0.25 : 0.25;
          headGroup.add(horn);
        });
      }
      break;
    }

    case 'job_knight_helm': {
      // 🛡️ พาลาดิน / 🪓 เบอร์เซิร์กเกอร์ / 🐉 อัศวินมังกร: หมวกเกราะอัศวินพร้อมพู่หรือเขา!
      const helmDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
        primaryMat
      );
      helmDome.position.y = 0.08;
      const visorBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.88), accentMat);
      visorBar.position.set(0.56, 0.26, 0);
      headGroup.add(helmDome, visorBar);
      if (breedMeta.id === 'job_paladin') {
        // พู่ขนนกบนยอดหมวก
        const plume = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), accentMat);
        plume.scale.set(1.6, 0.85, 0.45);
        plume.position.set(-0.08, 0.78, 0);
        headGroup.add(plume);
      } else {
        // เขาคู่สุดแกร่ง (เบอร์เซิร์กเกอร์/อัศวินมังกร)
        [-0.42, 0.42].forEach((hz) => {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.46, 8), accentMat);
          horn.position.set(0.05, 0.66, hz);
          horn.rotation.x = hz < 0 ? -0.45 : 0.45;
          headGroup.add(horn);
        });
      }
      break;
    }

    case 'job_samurai_kabuto': {
      // ⚔️ ซามูไร: หมวกเกราะคาบูโตะสีดำ + พระจันทร์เสี้ยวทองคำ Maedate!
      const kabuto = new THREE.Mesh(
        new THREE.SphereGeometry(0.66, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
        darkMat
      );
      kabuto.position.y = 0.1;
      const neckGuard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.64, 0.74, 0.26, 16, 1, true, Math.PI * 0.35, Math.PI * 1.3),
        darkMat
      );
      neckGuard.position.y = 0.02;
      const crescent = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.055, 8, 18, Math.PI * 1.25),
        goldMat
      );
      crescent.rotation.y = Math.PI / 2;
      crescent.rotation.z = -Math.PI * 0.12;
      crescent.position.set(0.56, 0.66, 0);
      headGroup.add(kabuto, neckGuard, crescent);
      break;
    }

    case 'job_wizard_hat': {
      // 🧙 จอมเวท / 💀 เนโครแมนเซอร์ / 🌿 ดรูอิด: หมวกจอมเวททรงแหลมปีกกว้าง + แถบดาว/คริสตัล!
      addBaseHairCap(darkMat, true);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.98, 0.07, 24), primaryMat);
      brim.position.y = 0.42;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.15, 18), primaryMat);
      cone.position.set(-0.08, 0.98, 0);
      cone.rotation.z = 0.2;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.55, 0.12, 18), accentMat);
      band.position.y = 0.5;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentMat);
      star.position.set(0.52, 0.54, 0);
      headGroup.add(brim, cone, band, star);
      break;
    }

    case 'job_priest_mitre': {
      // ✨ นักบวช / 🥊 มองค์ / ⭐ ไอดอลซุปตาร์
      if (breedMeta.id === 'job_monk') {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.065, 8, 22), accentMat);
        band.rotation.x = Math.PI / 2;
        band.position.y = 0.3;
        headGroup.add(band);
      } else if (breedMeta.id === 'job_superstar') {
        addBaseHairCap(primaryMat, true);
        const starCrown = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), goldMat);
        starCrown.position.set(0.18, 0.72, 0);
        headGroup.add(starCrown);
      } else {
        // หมวกบิชอปขาวทอง + วงแหวนแสง
        const mitre = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.72, 6), whiteMat);
        mitre.position.y = 0.76;
        const trim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.05, 8, 20), goldMat);
        trim.rotation.x = Math.PI / 2;
        trim.position.y = 0.44;
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.36, 0.04, 8, 22),
          new THREE.MeshBasicMaterial({ color: 0xfef08a })
        );
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 1.2;
        headGroup.add(mitre, trim, halo);
      }
      break;
    }

    case 'job_assassin_hood': {
      // 🥷 นินจาแอสซาซิน / 🦇 นักล่าอสูร / 🎭 จอมโจรแฟนทอม
      const hood = new THREE.Mesh(
        new THREE.SphereGeometry(0.67, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.68),
        primaryMat
      );
      hood.position.y = 0.08;
      headGroup.add(hood);
      if (breedMeta.id === 'job_phantom') {
        const halfMask = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.72), whiteMat);
        halfMask.position.set(0.56, 0.1, 0);
        headGroup.add(halfMask);
      } else {
        hideStandardMouth = true;
        const faceMask = new THREE.Mesh(
          new THREE.CylinderGeometry(0.58, 0.56, 0.34, 18, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
          primaryMat
        );
        faceMask.rotation.y = Math.PI / 2;
        faceMask.position.set(0.06, -0.18, 0);
        const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.18), accentMat);
        scarfTail.position.set(-0.62, -0.12, 0);
        scarfTail.rotation.z = 0.28;
        headGroup.add(faceMask, scarfTail);
      }
      break;
    }

    case 'job_cowboy_ranger': {
      // 🤠 คาวบอย / 🏹 เรนเจอร์ / 🎵 กวี / 🏴‍☠️ กัปตันโจรสลัด
      addBaseHairCap(darkMat, true);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.94, 0.065, 22), primaryMat);
      brim.scale.set(1.06, 1, 0.88);
      brim.position.y = 0.42;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.38, 18), primaryMat);
      crown.position.y = 0.62;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.55, 0.09, 18), accentMat);
      band.position.y = 0.48;
      headGroup.add(brim, crown, band);
      if (breedMeta.id === 'job_gunslinger') {
        const sheriffStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), goldMat);
        sheriffStar.position.set(0.54, 0.62, 0);
        headGroup.add(sheriffStar);
      } else {
        const feather = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.56, 6), accentMat);
        feather.position.set(0.05, 0.86, 0.48);
        feather.rotation.x = 0.48;
        headGroup.add(feather);
      }
      break;
    }

    case 'job_mechanic_goggles': {
      // 🔧 วิศวกร / 🔨 ช่างตีเหล็ก / 🧪 แปรธาตุ / 🕶️ ไซเบอร์พังก์ / 💰 พ่อค้า
      addBaseHairCap(primaryMat, true);
      if (breedMeta.id === 'job_cyberpunk') {
        hideStandardEyes = true;
        const cyberVisor = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.22, 0.88),
          new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
        );
        cyberVisor.position.set(0.56, 0.1, 0);
        headGroup.add(cyberVisor);
      } else {
        const strap = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 8, 22), darkMat);
        strap.rotation.x = Math.PI / 2;
        strap.position.y = 0.34;
        headGroup.add(strap);
        [-0.22, 0.22].forEach((gz) => {
          const lensRim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 14), goldMat);
          lensRim.rotation.z = Math.PI / 2;
          lensRim.position.set(0.56, 0.36, gz);
          const glass = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.12, 0.14, 12),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
          );
          glass.rotation.z = Math.PI / 2;
          glass.position.set(0.57, 0.36, gz);
          headGroup.add(lensRim, glass);
        });
      }
      break;
    }

    case 'job_astronaut_chef': {
      // 🧑‍🚀 นักบินอวกาศ (โดมกระจกใส + บังแดดทอง) / 👨‍🍳 เชฟกิลด์ (หมวกเชฟทรงสูง)
      if (breedMeta.id === 'job_astronaut') {
        const helmet = new THREE.Mesh(
          new THREE.SphereGeometry(0.76, 22, 18),
          new THREE.MeshPhysicalMaterial({
            color: 0xe0f2fe,
            transparent: true,
            opacity: 0.35,
            roughness: 0.08,
            clearcoat: 1.0,
          })
        );
        helmet.position.y = 0.06;
        const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.075, 10, 22), whiteMat);
        collarRing.rotation.x = Math.PI / 2;
        collarRing.position.y = -0.42;
        const goldVisor = new THREE.Mesh(
          new THREE.SphereGeometry(0.68, 18, 12, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.28, Math.PI * 0.32),
          goldMat
        );
        goldVisor.position.y = 0.08;
        headGroup.add(helmet, collarRing, goldVisor);
      } else {
        const chefBand = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.55, 0.28, 18), whiteMat);
        chefBand.position.y = 0.52;
        const chefPuff = new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 14), whiteMat);
        chefPuff.scale.set(1.02, 0.72, 1.02);
        chefPuff.position.y = 0.88;
        headGroup.add(chefBand, chefPuff);
      }
      break;
    }
  }

  return { hideStandardEyes, hideStandardMouth };
}

/**
 * ย้อมสีพรอพ 3D (หมวก แว่น ของถือ กระเป๋า ออร่า สัตว์เลี้ยง สัตว์ขี่) ด้วยเฉดสีที่ผู้เล่นเลือก
 * โดยโคลน Material แยกเฉพาะของพรอพชิ้นนั้น ไม่ให้สีรั่วไปที่ดวงตาสีดำหรือผิวกายตัวละคร
 */
export function applyCustomDyeToGroup(
  root: THREE.Object3D,
  customHex?: string,
  itemBaseHex?: number
) {
  if (!customHex || !/^#[0-9A-Fa-f]{6}$/.test(customHex)) return;

  const targetColor = new THREE.Color(customHex);
  const targetHSL = { h: 0, s: 0, l: 0 };
  targetColor.getHSL(targetHSL);

  const baseColor =
    itemBaseHex !== undefined && itemBaseHex > 0 ? new THREE.Color(itemBaseHex) : null;
  const baseHSL = { h: 0, s: 0, l: 0 };
  if (baseColor) baseColor.getHSL(baseHSL);

  const baseIsWhite = baseColor ? baseHSL.l > 0.86 && baseHSL.s < 0.24 : false;
  const baseIsDark = baseColor ? baseHSL.l < 0.18 : false;

  const clonedMap = new Map<THREE.Material, THREE.Material>();

  const dyeOneMaterial = (mat: THREE.Material): THREE.Material => {
    const cached = clonedMap.get(mat);
    if (cached) return cached;

    const anyMat = mat as THREE.MeshStandardMaterial & {
      color?: THREE.Color;
      emissive?: THREE.Color;
    };
    if (!anyMat.color) return mat;

    const orig = anyMat.color;
    const origHSL = { h: 0, s: 0, l: 0 };
    orig.getHSL(origHSL);

    // 1. รักษาสีดวงตา รูม่านตา ด้ามจับสีดำสนิท (ยกเว้นตัวไอเทมมีสีพื้นเป็นสีดำ เช่น แว่นกันแดดดำ)
    if (origHSL.l < 0.14 && !baseIsDark) {
      return mat;
    }

    // 2. รักษาแก้มชมพูโปร่งแสงน่ารักบนสัตว์ขี่
    if (mat.transparent && mat.opacity < 0.72 && orig.getHex() === 0xf472b6) {
      return mat;
    }

    // 3. รักษาไฮไลท์สีขาว/จานรองสีขาว (ยกเว้นไอเทมที่มีสีหลักเป็นสีขาว เช่น เมฆขาว ยูนิคอร์นขาว หมวกเชฟ)
    if (origHSL.l > 0.91 && origHSL.s < 0.15 && !baseIsWhite) {
      return mat;
    }

    const cloned = mat.clone() as THREE.MeshStandardMaterial & {
      color: THREE.Color;
      emissive?: THREE.Color;
    };

    const rgbDist = baseColor
      ? Math.hypot(orig.r - baseColor.r, orig.g - baseColor.g, orig.b - baseColor.b)
      : 0;

    const isPrimarySurface =
      !baseColor ||
      rgbDist < 0.56 ||
      (baseIsWhite && origHSL.l > 0.84) ||
      (baseIsDark && origHSL.l < 0.22);

    if (isPrimarySurface) {
      const shadeOffset = baseColor ? (origHSL.l - baseHSL.l) * 0.32 : 0;
      cloned.color.setHSL(
        targetHSL.h,
        targetHSL.s,
        Math.max(0.08, Math.min(0.95, targetHSL.l + shadeOffset))
      );
    } else if (!baseIsWhite && origHSL.s > 0.22) {
      // ชิ้นส่วนสีรอง (เช่น วงแหวนหลายสีของออร่า/ลูกโป่ง): เลื่อน Hue ให้เข้าคู่กับโทนสีที่เลือก
      const hueShift = targetHSL.h - (baseColor ? baseHSL.h : origHSL.h);
      const nextHue = (((origHSL.h + hueShift) % 1) + 1) % 1;
      cloned.color.setHSL(nextHue, Math.max(0.35, targetHSL.s * 0.9), origHSL.l);
    } else {
      return mat;
    }

    if (
      cloned.emissive &&
      cloned.emissive.r + cloned.emissive.g + cloned.emissive.b > 0.02
    ) {
      cloned.emissive.copy(cloned.color).multiplyScalar(0.55);
    }

    clonedMap.set(mat, cloned);
    return cloned;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material || mesh.userData?.noDye) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => dyeOneMaterial(m));
    } else {
      mesh.material = dyeOneMaterial(mesh.material);
    }
  });
}

export function buildCharacterMesh({
  colorHex,
  accessory,
  bandColor,
  bellyScale = 1,
  muscleScale = 1,
  showDumbbells: rawShowDumbbells = false,
  spectatorProp: rawSpectatorProp = '',
  species = 'bunny',
  equipHat: rawEquipHat = 'none',
  equipFace = 'face_none',
  equipArmor: rawEquipArmor = 'armor_none',
  equipWeapon: rawEquipWeapon = 'weapon_none',
  equipWings: rawEquipWings = 'wings_none',
  equipAura: rawEquipAura = 'aura_none',
  equipMount: rawEquipMount = 'mount_none',
  propColors,
  animMode,
  animSeed = 0,
  useProceduralOnly = false,
  netPower = 0,
  onsenSoakMode = false,
}: BuildCharacterOptions): CharacterMeshParts {
  const breedMeta = resolveBreedOption(species);
  const isHeroChar = Boolean(breedMeta.isHero);
  const showDumbbells = onsenSoakMode ? false : rawShowDumbbells;
  const spectatorProp = onsenSoakMode ? '' : rawSpectatorProp;
  const equipHat = onsenSoakMode ? 'none' : rawEquipHat;
  const equipWeapon = onsenSoakMode ? 'weapon_none' : rawEquipWeapon;
  const equipWings = onsenSoakMode ? 'wings_none' : rawEquipWings;
  const equipAura = onsenSoakMode ? 'aura_none' : rawEquipAura;
  const equipMount = onsenSoakMode ? 'mount_none' : rawEquipMount;
  const equipArmor = onsenSoakMode
    ? !isHeroChar && rawEquipArmor === 'armor_chibi_animal'
      ? 'armor_chibi_animal'
      : 'armor_bare'
    : rawEquipArmor;
  const effectiveEquipArmor = onsenSoakMode
    ? equipArmor
    : isHeroChar && (equipArmor === 'armor_chibi_animal' || equipArmor === 'armor_bare')
      ? breedMeta.defaultArmor || 'armor_none'
      : equipArmor;
  const heroSkinNum = new THREE.Color(breedMeta.skinHex || '#FAD6B8').getHex();

  const powerMeta = resolvePowerBoostMeta(
    netPower > 0 ? netPower : 0,
    netPower < 0 ? -netPower : 0
  );
  const effectiveBellyScale = Math.max(0.74, Math.min(1.65, bellyScale + powerMeta.extraBellyAdd));
  const effectiveMuscleScale = Math.max(0.85, Math.min(1.45, muscleScale + powerMeta.extraMuscleAdd));
  const effectiveColorHex =
    powerMeta.form === 'kabigon'
      ? 0x1d5c73
      : powerMeta.form === 'majin_buu'
        ? 0xf9a8d4
        : isHeroChar
          ? heroSkinNum
          : colorHex;

  const rootGroup = new THREE.Group();
  rootGroup.add(
    createSoftContactShadowMesh(0.88, 0.88, { y: CONTACT_SHADOW_DEFAULT_Y, opacity: 0.28 })
  );
  const bounceGroup = new THREE.Group();
  bounceGroup.scale.set(powerMeta.widthScale, powerMeta.heightScale, powerMeta.widthScale);
  const riderGroup = new THREE.Group();
  const fallbackGroup = new THREE.Group();
  rootGroup.add(bounceGroup);
  bounceGroup.add(riderGroup);
  riderGroup.add(fallbackGroup);

  const mountParts = buildMountMesh(equipMount);
  const isInitFloorProp = [
    'pushup',
    'situp',
    'food_roll',
    'phone_scroll',
    'picnic_shabu',
    'play_cards',
    'pullup',
  ].includes(spectatorProp);
  if (mountParts) {
    mountParts.mountGroup.scale.set(powerMeta.widthScale, powerMeta.heightScale, powerMeta.widthScale);
    if (isInitFloorProp) {
      mountParts.mountGroup.position.set(-1.45, 0, -1.25);
    } else {
      mountParts.mountGroup.position.set(0, 0, 0);
      riderGroup.position.set(0, Math.max(0.18, mountParts.saddleY - 0.34), 0);
    }
    if (propColors?.mount) {
      const mountShopItem = SHOP_ITEMS.find((it) => it.id === equipMount);
      applyCustomDyeToGroup(mountParts.mountGroup, propColors.mount, mountShopItem?.colorHex);
    }
    rootGroup.add(mountParts.mountGroup);
  }

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: effectiveColorHex,
    roughness: isHeroChar && breedMeta.heroStyle === 'baymax_eyes' ? 0.32 : 0.56,
    metalness: 0.02,
    sheen: isHeroChar ? 0.28 : 0.78,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(0xffffff),
  });

  const bodyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 24), bodyMat);
  bodyMesh.position.y = 1.05;
  bodyMesh.scale.set(effectiveBellyScale, 1.0, effectiveBellyScale);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.isBelly = true;
  fallbackGroup.add(bodyMesh);

  const bellyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 20, 20),
    new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.5 })
  );
  bellyMesh.position.set(0.32, 0.0, 0);
  bellyMesh.userData.isBelly = true;
  bodyMesh.add(bellyMesh);

  // Casual Shirt & Pants Layer on Fallback Body (เสื้อ & กางเกง ไม่ใช่ชุดเกราะต่อสู้)
  {
    const outfitGroup = new THREE.Group();
    const customShirtNum =
      propColors?.shirt && /^#[0-9A-Fa-f]{6}$/.test(propColors.shirt)
        ? new THREE.Color(propColors.shirt).getHex()
        : null;
    const customPantsNum =
      propColors?.pants && /^#[0-9A-Fa-f]{6}$/.test(propColors.pants)
        ? new THREE.Color(propColors.pants).getHex()
        : null;
    if (equipArmor === 'armor_snow_dress' || equipArmor === 'armor_princess') {
      const topColor = customShirtNum ?? (equipArmor === 'armor_snow_dress' ? 0x2563eb : 0x60a5fa);
      const skirtColor = customPantsNum ?? (equipArmor === 'armor_snow_dress' ? 0xfacc15 : 0xf8fafc);
      const topMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.64, 0.72, 0.56, 20),
        new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.48 })
      );
      topMesh.position.y = 0.2;
      const tennisSkirt = new THREE.Mesh(
        new THREE.ConeGeometry(0.92, 0.52, 22),
        new THREE.MeshStandardMaterial({ color: skirtColor, roughness: 0.5 })
      );
      tennisSkirt.position.y = -0.22;
      outfitGroup.add(topMesh, tennisSkirt);
    } else if (equipArmor !== 'armor_chibi_animal' && equipArmor !== 'armor_bare') {
      const shirtColor =
        customShirtNum ??
        (equipArmor === 'armor_gold_paladin'
          ? 0xfacc15
          : equipArmor === 'armor_silver_knight'
            ? 0x64748b
            : equipArmor === 'armor_ice_cape'
              ? 0x38bdf8
              : equipArmor === 'armor_vest'
                ? 0x16a34a
                : 0x3b82f6);
      const pantsColor =
        customPantsNum ??
        (equipArmor === 'armor_gold_paladin'
          ? 0x18181b
          : equipArmor === 'armor_silver_knight'
            ? 0x1e3a8a
            : equipArmor === 'armor_vest'
              ? 0xb45309
              : 0x334155);
      const shirt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.75, 0.62, 20),
        new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.55 })
      );
      shirt.position.y = 0.16;
      const shorts = new THREE.Mesh(
        new THREE.CylinderGeometry(0.74, 0.68, 0.42, 20),
        new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.65 })
      );
      shorts.position.y = -0.28;
      outfitGroup.add(shirt, shorts);
    }
    bodyMesh.add(outfitGroup);
  }

  // Back Attachment (กระเป๋าเป้ / เสื่อโยคะ / โบว์หลัง / ปีกปาร์ตี้)
  let wingsBackGroup: THREE.Group | null = null;
  if (equipWings && equipWings !== 'wings_none') {
    const backGroup = new THREE.Group();
    backGroup.position.set(-0.55, 1.25, 0);
    wingsBackGroup = backGroup;

    if (equipWings === 'wings_gold_archangel') {
      const goldWingMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.35,
        metalness: 0.45,
        roughness: 0.25,
      });
      [-1, 1].forEach((side) => {
        const wingSide = new THREE.Group();
        for (let f = 0; f < 5; f++) {
          const feather = new THREE.Mesh(
            new THREE.ConeGeometry(0.14, 1.25 - f * 0.14, 8),
            goldWingMat
          );
          feather.position.set(-0.08, 0.22 + f * 0.1, side * (0.34 + f * 0.22));
          feather.rotation.x = side * (0.55 + f * 0.14);
          feather.rotation.z = 0.25;
          wingSide.add(feather);
        }
        backGroup.add(wingSide);
      });
    } else if (equipWings === 'wings_fairy') {
      const wingMat = new THREE.MeshStandardMaterial({
        color: 0x6ee7b7,
        emissive: 0x10b981,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.85,
        roughness: 0.15,
      });
      [-1, 1].forEach((side) => {
        const upper = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 14), wingMat);
        upper.scale.set(0.18, 1.25, 0.8);
        upper.position.set(-0.08, 0.24, side * 0.5);
        upper.rotation.x = side * 0.45;
        const lower = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 12), wingMat);
        lower.scale.set(0.16, 1.0, 0.7);
        lower.position.set(-0.1, -0.2, side * 0.38);
        lower.rotation.x = side * 0.3;
        backGroup.add(upper, lower);
      });
    } else if (equipWings === 'wings_crystal') {
      // โบว์ริบบิ้นสีฟ้าพาสเทลยักษ์ติดหลัง
      const bowMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 });
      [-1, 1].forEach((side) => {
        const loop = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 12), bowMat);
        loop.rotation.x = side * (Math.PI / 2);
        loop.position.set(-0.08, 0.12, side * 0.28);
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.16), bowMat);
        tail.position.set(-0.1, -0.26, side * 0.18);
        tail.rotation.x = side * 0.22;
        backGroup.add(loop, tail);
      });
      const centerKnot = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.3 })
      );
      centerKnot.position.set(-0.08, 0.12, 0);
      backGroup.add(centerKnot);
    } else if (equipWings === 'wings_apple_sword') {
      // กระเป๋าเป้แคมป์ปิ้ง 3D สุดคิวท์ (แทนดาบ)
      const packGroup = new THREE.Group();
      const bagMain = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.58, 0.52),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 })
      );
      const bagFlap = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.18, 0.54),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
      );
      bagFlap.position.y = 0.22;
      const pocket = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.26, 0.38),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.55 })
      );
      pocket.position.set(-0.18, -0.1, 0);
      bagMain.castShadow = true;
      packGroup.add(bagMain, bagFlap, pocket);
      packGroup.position.set(-0.08, 0.05, 0);
      backGroup.add(packGroup);
    } else if (equipWings === 'wings_magic_carpet') {
      // เสื่อโยคะฟิตเนสม้วนสะพายหลัง
      const matRoll = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.92, 14),
        new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.55 })
      );
      matRoll.rotation.x = Math.PI / 2;
      matRoll.rotation.z = 0.35;
      const strap1 = new THREE.Mesh(
        new THREE.TorusGeometry(0.145, 0.022, 8, 16),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
      );
      strap1.position.z = -0.24;
      const strap2 = strap1.clone();
      strap2.position.z = 0.24;
      const yogaHolder = new THREE.Group();
      yogaHolder.add(matRoll, strap1, strap2);
      yogaHolder.position.set(-0.1, 0.08, 0);
      backGroup.add(yogaHolder);
    } else if (equipWings === 'wings_gacha_jetpack') {
      // 🚀 เจ็ทแพ็คเทอร์โบพ่นไฟ (Legendary Gachapon)
      const jetMetal = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.78, roughness: 0.22 });
      const goldBand = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.72, roughness: 0.25 });
      const flameCore = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const flameOuter = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85 });
      const centerBridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.48), goldBand);
      centerBridge.position.set(-0.08, 0.1, 0);
      backGroup.add(centerBridge);
      [-0.22, 0.22].forEach((pz) => {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.62, 14), jetMetal);
        tank.position.set(-0.14, 0.12, pz);
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 14), goldBand);
        nose.position.set(-0.14, 0.54, pz);
        const nozzle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.13, 0.12, 12),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6 })
        );
        nozzle.position.set(-0.14, -0.24, pz);
        const fOuter = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 10), flameOuter);
        fOuter.rotation.x = Math.PI;
        fOuter.position.set(-0.14, -0.48, pz);
        const fInner = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 8), flameCore);
        fInner.rotation.x = Math.PI;
        fInner.position.set(-0.14, -0.42, pz);
        backGroup.add(tank, nose, nozzle, fOuter, fInner);
      });
    } else if (equipWings === 'wings_gacha_ufo_cape') {
      // 🎈 พวงลูกโป่งพาสเทลลอยฟ้า (Epic Gachapon)
      const balloonSpecs: [number, number, number, number][] = [
        [-0.12, 1.35, -0.28, 0xf472b6],
        [-0.22, 1.55, 0.0, 0x38bdf8],
        [-0.12, 1.38, 0.28, 0xfacc15],
      ];
      const stringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      balloonSpecs.forEach(([bx, by, bz, bCol]) => {
        const bMat = new THREE.MeshStandardMaterial({ color: bCol, roughness: 0.22, metalness: 0.08 });
        const balloon = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 14), bMat);
        balloon.scale.set(1, 1.18, 1);
        balloon.position.set(bx, by, bz);
        balloon.castShadow = true;
        const cordLen = Math.hypot(bx, by - 0.1, bz);
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, cordLen, 6), stringMat);
        cord.position.set(bx * 0.5, 0.1 + (by - 0.1) * 0.5, bz * 0.5);
        cord.rotation.x = Math.atan2(bz, by - 0.1);
        backGroup.add(balloon, cord);
      });
    } else if (equipWings === 'wings_ms_teddy_pack') {
      // 🧸 เป้ตุ๊กตาหมีคาราเมลเกาะหลัง (MapleSim Clingy Teddy)
      const bearFur = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68 });
      const bearCream = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 });
      const bearEye = new THREE.MeshBasicMaterial({ color: 0x18181b });
      const teddy = new THREE.Group();
      const tBody = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), bearFur);
      tBody.scale.set(0.85, 1.05, 0.95);
      tBody.position.set(-0.14, 0.02, 0);
      const tHead = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 14), bearFur);
      tHead.position.set(-0.14, 0.36, 0);
      const tSnout = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), bearCream);
      tSnout.position.set(-0.31, 0.33, 0);
      teddy.add(tBody, tHead, tSnout);
      [-0.14, 0.14].forEach((ez) => {
        const tEar = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), bearFur);
        tEar.position.set(-0.14, 0.53, ez);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), bearEye);
        eye.position.set(-0.32, 0.4, ez * 0.55);
        const hugArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.18, 6, 8), bearFur);
        hugArm.rotation.z = Math.PI / 2;
        hugArm.position.set(0.02, 0.14, ez * 1.45);
        teddy.add(tEar, eye, hugArm);
      });
      backGroup.add(teddy);
    } else if (equipWings && equipWings !== 'wings_none') {
      buildExtraWings3D(equipWings, backGroup);
    }

    if (propColors?.wings) {
      const wingsShopItem = SHOP_ITEMS.find((it) => it.id === equipWings);
      applyCustomDyeToGroup(backGroup, propColors.wings, wingsShopItem?.colorHex);
    }

    bounceGroup.add(backGroup);
  }

  const headGroup = new THREE.Group();
  headGroup.position.set(0.04, 1.98, 0);
  fallbackGroup.add(headGroup);

  const innerPinkMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.5 });
  const coralSnoutMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.45 });
  const creamWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.45 });
  const pureWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 });
  const darkTipMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.48 });

  const earStyle = breedMeta.earStyle;

  // ============================================================================
  // รูปทรงโครงหัวและจมูกเฉพาะแต่ละสายพันธุ์ & มนุษย์ฮีโร่จิบิ (Species & Chibi Hero Silhouettes!)
  // ============================================================================
  let faceXOffset = 0; // ชดเชยตำแหน่งตา/แว่นด้านหน้าตามความแบน-ยาวของกะโหลกแต่ละพันธุ์

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.58, 28, 28), bodyMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  let heroFaceFlags = { hideStandardEyes: false, hideStandardMouth: false };
  if (isHeroChar) {
    heroFaceFlags = buildHeroHead3D(headGroup, headMesh, bodyMat, breedMeta, colorHex, bandColor);
  }

  if (earStyle === 'fox' || breedMeta.facePattern === 'red_panda' || breedMeta.facePattern === 'raccoon_mask') {
    // 🦊 จิ้งจอก / แพนด้าแดง / แรคคูน: หัวทรงเพชรมีขนฟูแหลมออกสองข้างแก้ม + ปากแหลมยาวสองสี
    headMesh.scale.set(0.94, 0.86, 1.04);
    [-1, 1].forEach((side) => {
      const cheekTuft = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.44, 10), creamWhiteMat);
      cheekTuft.position.set(0.06, -0.14, side * 0.56);
      cheekTuft.rotation.x = side * (Math.PI / 2 + 0.18);
      headGroup.add(cheekTuft);
    });
    const upperBridge = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.44, 14), bodyMat);
    upperBridge.rotation.z = -Math.PI / 2;
    upperBridge.position.set(0.6, -0.05, 0);
    const lowerJaw = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 14), creamWhiteMat);
    lowerJaw.rotation.z = -Math.PI / 2;
    lowerJaw.position.set(0.58, -0.12, 0);
    headGroup.add(upperBridge, lowerJaw);
  } else if (earStyle === 'bunny' || earStyle === 'lop') {
    // 🐰 กระต่าย: หัวทรงลูกแพร์/โมจิ (หน้าผากแคบ แก้มล่างป่องกว้างออกด้านข้าง) + ก้อนแก้มหนวดขาว + ฟันกระต่าย 2 ซี่
    headMesh.scale.set(0.92, 0.88, 0.92);
    headMesh.position.y = 0.06;
    const lowerPear = new THREE.Mesh(new THREE.SphereGeometry(0.56, 24, 20), bodyMat);
    lowerPear.scale.set(0.94, 0.64, 1.24);
    lowerPear.position.set(0.06, -0.16, 0);
    lowerPear.castShadow = true;
    headGroup.add(lowerPear);
    [-0.1, 0.1].forEach((mz) => {
      const whiskerPad = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), pureWhiteMat);
      whiskerPad.scale.set(0.85, 0.78, 1.05);
      whiskerPad.position.set(0.52, -0.11, mz);
      headGroup.add(whiskerPad);
    });
    [-0.028, 0.028].forEach((tz) => {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.075, 0.044), pureWhiteMat);
      tooth.position.set(0.59, -0.2, tz);
      headGroup.add(tooth);
    });
  } else if (earStyle === 'capybara') {
    // 🍊 คาปิบาร่า: หัวทรงสี่เหลี่ยมขนมปังก้อนยาว (Rectangular Loaf Head) ยื่นไปข้างหน้าชัดเจน!
    faceXOffset = 0.14;
    headMesh.scale.set(1.26, 0.84, 0.82);
    const snoutBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.44, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x5c2d0c, roughness: 0.65 })
    );
    snoutBlock.position.set(0.56, -0.04, 0);
    headGroup.add(snoutBlock);
    [-0.11, 0.11].forEach((nz) => {
      const capyNostril = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), darkTipMat);
      capyNostril.position.set(0.77, 0.09, nz);
      headGroup.add(capyNostril);
    });
  } else if (earStyle === 'pig') {
    if (breedMeta.id === 'dairy_cow') {
      // 🐮 วัวนม: หน้ากว้าง + ปากวัวสีชมพูอ่อนพาดเต็มครึ่งล่างของหน้า + เขาวัวคู่บนหัว
      headMesh.scale.set(0.95, 0.94, 1.1);
      const cowMuzzle = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.34, 10, 16), innerPinkMat);
      cowMuzzle.rotation.x = Math.PI / 2;
      cowMuzzle.scale.set(0.82, 1.0, 0.9);
      cowMuzzle.position.set(0.5, -0.16, 0);
      headGroup.add(cowMuzzle);
      [-0.28, 0.28].forEach((hz) => {
        const horn = new THREE.Mesh(
          new THREE.ConeGeometry(0.075, 0.28, 10),
          new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 })
        );
        horn.position.set(0, 0.62, hz);
        horn.rotation.x = hz < 0 ? -0.25 : 0.25;
        headGroup.add(horn);
      });
    } else {
      // 🐷 หมูจิ๋ว: หัวแป้นกว้างแนวนอน + จมูกหมูทรงกระบอกแบนยื่นใหญ่สีชมพูเข้มเห็นรูจมูกชัด!
      headMesh.scale.set(0.94, 0.82, 1.24);
      const pigSnout = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.22, 18), coralSnoutMat);
      pigSnout.rotation.z = Math.PI / 2;
      pigSnout.scale.set(0.82, 1.0, 1.18);
      pigSnout.position.set(0.56, -0.07, 0);
      headGroup.add(pigSnout);
    }
  } else if (earStyle === 'cat' || earStyle === 'folded_cat') {
    // 🐱 แมว: หัวทรงซาลาเปาแมว (แบนนิดๆ กว้างออกข้าง) + ขนแก้มแมวชี้ข้าง + ก้อนหนวด ω + ลายหน้าผาก 3 ขีด
    headMesh.scale.set(0.88, 0.82, 1.18);
    [-1, 1].forEach((side) => {
      const catFluff = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 8), bodyMat);
      catFluff.position.set(0.05, -0.1, side * 0.62);
      catFluff.rotation.x = side * (Math.PI / 2 + 0.15);
      headGroup.add(catFluff);
    });
    [-0.085, 0.085].forEach((mz) => {
      const catPad = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), creamWhiteMat);
      catPad.position.set(0.49, -0.11, mz);
      headGroup.add(catPad);
    });
    if (breedMeta.id !== 'sphynx' && breedMeta.id !== 'black_cat') {
      [-0.11, 0, 0.11].forEach((sz, sIdx) => {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, sIdx === 1 ? 0.18 : 0.13, 0.038),
          new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65 })
        );
        stripe.position.set(0.45, 0.28, sz);
        stripe.rotation.z = 0.45;
        headGroup.add(stripe);
      });
    }
    faceXOffset = -0.04;
  } else if (earStyle === 'pug' || breedMeta.id === 'frenchie') {
    // 🐶 ปั๊ก / เฟรนช์บูลด็อก: หน้าสั้นแบนทรงสี่เหลี่ยม (Flat Brachycephalic Face) + ปากสีเข้มหน้าย่น
    faceXOffset = -0.1;
    headMesh.scale.set(0.76, 0.92, 1.16);
    const flatJowlL = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.7 })
    );
    flatJowlL.position.set(0.39, -0.14, -0.11);
    const flatJowlR = flatJowlL.clone();
    flatJowlR.position.z = 0.11;
    headGroup.add(flatJowlL, flatJowlR);
  } else if (earStyle === 'corgi' || earStyle === 'shiba' || earStyle === 'dog_floppy') {
    // 🐕 สุนัขจมูกยาว (คอร์กี้ / ชิบะ / ฮัสกี้ / โกลเด้น / ดัชชุน): กระบอกปากสุนัขยื่นชัด + ลิ้นสีชมพูห้อยน่ารัก
    headMesh.scale.set(0.96, 0.9, 1.04);
    const dogMuzzle = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.24, 10, 14), creamWhiteMat);
    dogMuzzle.rotation.z = Math.PI / 2;
    dogMuzzle.scale.set(0.88, 1.0, 1.12);
    dogMuzzle.position.set(0.54, -0.1, 0);
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.11), coralSnoutMat);
    tongue.position.set(0.6, -0.22, 0);
    tongue.rotation.z = 0.35;
    headGroup.add(dogMuzzle, tongue);
  } else if (breedMeta.id === 'hamster') {
    // 🐹 แฮมสเตอร์: หัวบนเล็ก แต่กระพุ้งแก้มสองข้างป่องตุ่ยอมอาหารขนาดยักษ์!
    headMesh.scale.set(0.9, 0.86, 0.92);
    [-0.36, 0.36].forEach((pz) => {
      const megaPouch = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 16), creamWhiteMat);
      megaPouch.scale.set(0.95, 0.85, 1.12);
      megaPouch.position.set(0.2, -0.18, pz);
      headGroup.add(megaPouch);
    });
    faceXOffset = -0.03;
  } else if (earStyle === 'bear' || earStyle === 'panda') {
    // 🐻 หมี / 🐼 แพนด้า: หัวทรงโดมกว้างแข็งแรง + ก้อนจมูกหมีสีครีมยื่นกลมด้านหน้าชัดเจน
    headMesh.scale.set(0.98, 0.94, 1.14);
    const bearSnout = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 16, 16),
      earStyle === 'panda' ? pureWhiteMat : creamWhiteMat
    );
    bearSnout.scale.set(1.05, 0.82, 1.08);
    bearSnout.position.set(0.5, -0.1, 0);
    headGroup.add(bearSnout);
  } else if (earStyle === 'frog') {
    // 🐸 กบ: หัวแบนกว้างเหมือนกบจริง (เตี้ยแต่กว้างมาก!) ตาโปนอยู่ด้านบนสุดของหัว
    headMesh.scale.set(0.94, 0.64, 1.32);
    faceXOffset = -0.02;
  } else if (earStyle === 'duck') {
    // 🦆 เป็ด: หัวเรียวกลม + ปากเป็ดสีส้มแบนกว้างทั้งปากบนและปากล่างยื่นยาว
    headMesh.scale.set(0.92, 0.94, 0.94);
    faceXOffset = -0.03;
  } else if (earStyle === 'monkey') {
    // 🐵 ลิงจ๋อ: กะโหลกกลม + ก้อนปากลิงสีครีมยื่นโค้งด้านล่าง + หูใหญ่กางออกข้าง
    headMesh.scale.set(0.92, 0.92, 0.96);
    const monkeyMouth = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), creamWhiteMat);
    monkeyMouth.scale.set(0.95, 0.72, 1.12);
    monkeyMouth.position.set(0.44, -0.16, 0);
    headGroup.add(monkeyMouth);
    faceXOffset = -0.03;
  } else if (earStyle === 'alpaca') {
    // 🦙 อัลปาก้า / แกะ: หน้าเรียวหวานล้อมด้วยปุยเมฆรอบหัว
    headMesh.scale.set(0.92, 0.98, 0.9);
    const alpacaMuzzle = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 14), creamWhiteMat);
    alpacaMuzzle.position.set(0.48, -0.09, 0);
    headGroup.add(alpacaMuzzle);
    faceXOffset = -0.03;
  } else if (earStyle === 'seal') {
    // 🦭 แมวน้ำอุ๋งๆ: หัวมนลู่ลมแนวนอน + ก้อนหนวดอุ๋งๆ อวบอิ่มสองก้อนด้านหน้า
    headMesh.scale.set(1.06, 0.84, 1.04);
    [-0.11, 0.11].forEach((sz) => {
      const sealPad = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), pureWhiteMat);
      sealPad.position.set(0.54, -0.1, sz);
      headGroup.add(sealPad);
    });
    faceXOffset = 0.04;
  } else if (earStyle === 'trex') {
    // 🦖 ทีเร็กซ์: กรามไดโนเสาร์ทรงกล่องยาวด้านหน้า + ซี่ฟันเขี้ยวขาวเรียงราย + หนามสันหลังหัวสีเหลืองทอง!
    faceXOffset = 0.08;
    headMesh.scale.set(1.08, 0.92, 0.92);
    const upperDinoJaw = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.32, 0.56), bodyMat);
    upperDinoJaw.position.set(0.52, -0.02, 0);
    const lowerDinoJaw = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.48), creamWhiteMat);
    lowerDinoJaw.position.set(0.49, -0.22, 0);
    headGroup.add(upperDinoJaw, lowerDinoJaw);
    [-0.2, -0.07, 0.07, 0.2].forEach((tz) => {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.11, 6), pureWhiteMat);
      tooth.rotation.x = Math.PI;
      tooth.position.set(0.71, -0.16, tz);
      headGroup.add(tooth);
    });
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    [0.12, -0.12, -0.34].forEach((sx, si) => {
      const crestSpike = new THREE.Mesh(new THREE.ConeGeometry(0.11 - si * 0.015, 0.28, 6), spikeMat);
      crestSpike.position.set(sx, 0.58 - si * 0.08, 0);
      crestSpike.rotation.z = 0.25 + si * 0.22;
      headGroup.add(crestSpike);
    });
  } else if (earStyle === 'triceratops') {
    // 🦕 ไทรเซอราทอปส์: แผงเกราะคอทรงพัดขนาดใหญ่ด้านหลังหัว + เขาคู่เหนือตา + นอปลายจมูก!
    headMesh.scale.set(1.02, 0.9, 0.98);
    const frillMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 });
    const hornIvoryMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 });
    const frillShield = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.68, 0.12, 16), frillMat);
    frillShield.rotation.z = Math.PI / 2 - 0.35;
    frillShield.position.set(-0.22, 0.26, 0);
    headGroup.add(frillShield);
    for (let fi = 0; fi < 7; fi++) {
      const fa = ((fi / 6) - 0.5) * Math.PI * 0.95;
      const stud = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 6), hornIvoryMat);
      stud.position.set(-0.26, 0.26 + Math.cos(fa) * 0.74, Math.sin(fa) * 0.74);
      stud.rotation.x = fa;
      headGroup.add(stud);
    }
    [-0.24, 0.24].forEach((hz) => {
      const browHorn = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.52, 10), hornIvoryMat);
      browHorn.position.set(0.46, 0.32, hz);
      browHorn.rotation.z = -1.05;
      browHorn.rotation.y = hz < 0 ? 0.15 : -0.15;
      headGroup.add(browHorn);
    });
    const noseHorn = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.26, 10), hornIvoryMat);
    noseHorn.position.set(0.64, 0.04, 0);
    noseHorn.rotation.z = -0.85;
    headGroup.add(noseHorn);
  } else if (earStyle === 'mammoth') {
    // 🦣 แมมมอธขนฟู: ขนปุยบนหัว + งวงช้างโค้งงอนด้านหน้า + งาโค้งยาวสีงาช้างคู่ใหญ่ + หูช้าง!
    headMesh.scale.set(1.0, 0.96, 1.08);
    const tuskMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.3 });
    const fluffDome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), bodyMat);
    fluffDome.position.set(0.06, 0.46, 0);
    headGroup.add(fluffDome);
    // Curved Trunk (งวงช้าง)
    const trunkUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.42, 12), bodyMat);
    trunkUpper.position.set(0.56, -0.16, 0);
    trunkUpper.rotation.z = 0.42;
    const trunkTip = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.085, 10, 14, Math.PI * 1.1), bodyMat);
    trunkTip.position.set(0.7, -0.34, 0);
    headGroup.add(trunkUpper, trunkTip);
    // Giant Curved Tusks (งาแมมมอธคู่ใหญ่)
    [-0.3, 0.3].forEach((tz) => {
      const tusk = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.068, 10, 18, Math.PI * 0.95), tuskMat);
      tusk.position.set(0.52, -0.06, tz);
      tusk.rotation.z = -Math.PI * 0.62;
      tusk.rotation.y = tz < 0 ? 0.22 : -0.22;
      headGroup.add(tusk);
    });
    [-0.58, 0.58].forEach((ez) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), bodyMat);
      ear.scale.set(0.35, 1.15, 0.95);
      ear.position.set(-0.04, 0.08, ez);
      headGroup.add(ear);
    });
  } else if (earStyle === 'sabretooth') {
    // 🐯 เสือเขี้ยวดาบ: หัวพยัคฆ์โบราณ + แผงแก้มฟู + เขี้ยวดาบยาวโค้งคู่หน้ายื่นพ้นคาง!
    headMesh.scale.set(0.95, 0.9, 1.14);
    [-1, 1].forEach((side) => {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 8), creamWhiteMat);
      tuft.position.set(0.05, -0.14, side * 0.62);
      tuft.rotation.x = side * (Math.PI / 2 + 0.15);
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 12), bodyMat);
      ear.position.set(-0.02, 0.48, side * 0.42);
      headGroup.add(tuft, ear);
    });
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.42), creamWhiteMat);
    muzzle.position.set(0.49, -0.11, 0);
    headGroup.add(muzzle);
    [-0.14, 0.14].forEach((fz) => {
      const sabreFang = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.42, 8), pureWhiteMat);
      sabreFang.rotation.x = Math.PI;
      sabreFang.rotation.z = 0.15;
      sabreFang.position.set(0.58, -0.34, fz);
      headGroup.add(sabreFang);
    });
  } else if (earStyle === 'dodo') {
    // 🦤 นกโดโด้: จะงอยปากโดโด้อ้วนใหญ่ปลายงุ้มสีเหลืองปลายดำ + จุกขน 3 เส้นบนหัว!
    headMesh.scale.set(0.94, 0.96, 0.94);
    const dodoBeakMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    const beakBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.26, 8, 12), dodoBeakMat);
    beakBase.rotation.z = Math.PI / 2 + 0.15;
    beakBase.position.set(0.56, -0.06, 0);
    const beakHook = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.26, 10), darkTipMat);
    beakHook.rotation.z = Math.PI - 0.35;
    beakHook.position.set(0.74, -0.15, 0);
    headGroup.add(beakBase, beakHook);
    [-0.1, 0, 0.1].forEach((cz, ci) => {
      const plume = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), pureWhiteMat);
      plume.scale.set(0.8, 1.8, 0.8);
      plume.position.set(-0.05 - ci * 0.04, 0.64, cz);
      plume.rotation.z = 0.35;
      headGroup.add(plume);
    });
  } else if (earStyle === 'pterodactyl') {
    // 🦅 เทอโรแดคทิล: หงอนกระดูกแหลมยาวชี้ไปด้านหลังกะโหลก + จะงอยปากแหลมยาว!
    faceXOffset = 0.04;
    headMesh.scale.set(1.04, 0.88, 0.9);
    const crestHorn = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.95, 8), bodyMat);
    crestHorn.rotation.z = Math.PI / 2 + 0.32;
    crestHorn.position.set(-0.48, 0.38, 0);
    const pteroBeak = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.68, 8),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
    );
    pteroBeak.rotation.z = -Math.PI / 2;
    pteroBeak.position.set(0.72, -0.05, 0);
    headGroup.add(crestHorn, pteroBeak);
  } else if (earStyle === 'dragon') {
    // 🐉 มังกรเพลิงทอง: เขามังกรสีทองคู่โค้งไปด้านหลัง + ครีบหูข้างแก้ม + จมูกมังกรพ่นไฟ!
    faceXOffset = 0.05;
    headMesh.scale.set(1.05, 0.9, 0.98);
    const goldDragonMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.65,
      roughness: 0.25,
    });
    const dragonSnout = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.46), bodyMat);
    dragonSnout.position.set(0.5, -0.06, 0);
    headGroup.add(dragonSnout);
    [-0.12, 0.12].forEach((nz) => {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), goldDragonMat);
      nostril.position.set(0.68, 0.05, nz);
      headGroup.add(nostril);
    });
    [-0.28, 0.28].forEach((hz) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.68, 10), goldDragonMat);
      horn.position.set(-0.12, 0.62, hz);
      horn.rotation.z = 0.58;
      horn.rotation.x = hz < 0 ? -0.25 : 0.25;
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.38, 4), goldDragonMat);
      fin.position.set(-0.04, 0.04, hz * 2.1);
      fin.rotation.x = hz < 0 ? -1.15 : 1.15;
      headGroup.add(horn, fin);
    });
  } else if (earStyle === 'unicorn') {
    // 🦄 ยูนิคอร์นสายรุ้ง: เขาเกลียวทองคำเรืองแสงกลางหน้าผาก + แผงคอสายรุ้งพาสเทล + หูม้าตั้ง!
    headMesh.scale.set(0.98, 0.96, 0.94);
    const uniMuzzle = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), innerPinkMat);
    uniMuzzle.scale.set(1.0, 0.82, 0.95);
    uniMuzzle.position.set(0.48, -0.1, 0);
    const magicHornMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      metalness: 0.7,
      roughness: 0.18,
    });
    const uniHorn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.68, 12), magicHornMat);
    uniHorn.position.set(0.36, 0.68, 0);
    uniHorn.rotation.z = -0.52;
    headGroup.add(uniMuzzle, uniHorn);
    [-0.26, 0.26].forEach((ez) => {
      const horseEar = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 10), bodyMat);
      horseEar.position.set(0.02, 0.58, ez);
      horseEar.rotation.x = ez < 0 ? -0.22 : 0.22;
      headGroup.add(horseEar);
    });
    const rainbowCols = [0xf472b6, 0x38bdf8, 0xfacc15, 0xc084fc];
    rainbowCols.forEach((rc, ri) => {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.18 - ri * 0.015, 10, 10),
        new THREE.MeshStandardMaterial({ color: rc, roughness: 0.45 })
      );
      puff.position.set(0.1 - ri * 0.16, 0.54 - ri * 0.14, 0);
      headGroup.add(puff);
    });
  } else if (earStyle === 'phoenix') {
    // 🔥 นกฟีนิกซ์อมตะ: หงอนเปลวเพลิงเรืองแสง 3 แฉกบนหัว + ปีกแก้มเพลิง + จะงอยปากทองคำ!
    headMesh.scale.set(0.95, 0.95, 0.95);
    const flameGoldMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf97316,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.34, 8), flameGoldMat);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.62, -0.05, 0);
    headGroup.add(beak);
    [-0.22, 0, 0.22].forEach((cz, ci) => {
      const plume = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, ci === 1 ? 0.68 : 0.52, 8),
        flameGoldMat
      );
      plume.position.set(-0.04, ci === 1 ? 0.74 : 0.64, cz);
      plume.rotation.z = 0.32;
      plume.rotation.x = cz * 0.9;
      headGroup.add(plume);
    });
    [-0.52, 0.52].forEach((wz) => {
      const cheekWing = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.44, 6), flameGoldMat);
      cheekWing.position.set(-0.05, 0.08, wz);
      cheekWing.rotation.x = wz < 0 ? -1.15 : 1.15;
      headGroup.add(cheekWing);
    });
  } else if (earStyle === 'griffin') {
    // 🦅 กริฟฟินราชสีห์: จะงอยปากเหยี่ยวโค้งสีทอง + คิ้วพญาอินทรีเฉียงขาว + หูราชสีห์!
    headMesh.scale.set(0.96, 0.94, 1.0);
    const eagleGoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 });
    const hookBeak = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.38, 8), eagleGoldMat);
    hookBeak.rotation.z = -Math.PI / 2 - 0.22;
    hookBeak.position.set(0.62, -0.08, 0);
    headGroup.add(hookBeak);
    [-0.22, 0.22].forEach((bz) => {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.22), pureWhiteMat);
      brow.position.set(0.46, 0.22, bz);
      brow.rotation.x = bz < 0 ? 0.28 : -0.28;
      const tuftEar = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.42, 8), bodyMat);
      tuftEar.position.set(-0.06, 0.56, bz * 1.45);
      tuftEar.rotation.x = bz < 0 ? -0.35 : 0.35;
      headGroup.add(brow, tuftEar);
    });
  } else if (earStyle === 'kitsune') {
    // 🦊 จิ้งจอกเก้าหาง: หูจิ้งจอกเทพสีขาวปลายแดงชาด + แต้มชาดแดงข้างตา + ลูกแก้วเวทมนตร์ลอยเหนือหน้าผาก!
    headMesh.scale.set(0.94, 0.88, 1.04);
    const crimsonMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xb91c1c,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const upperBridge = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 14), pureWhiteMat);
    upperBridge.rotation.z = -Math.PI / 2;
    upperBridge.position.set(0.58, -0.06, 0);
    headGroup.add(upperBridge);
    [-0.32, 0.32].forEach((ez) => {
      const earBase = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.54, 12), pureWhiteMat);
      earBase.position.set(-0.02, 0.62, ez);
      earBase.rotation.x = ez < 0 ? -0.28 : 0.28;
      const redTip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 10), crimsonMat);
      redTip.position.y = 0.16;
      earBase.add(redTip);
      const eyeMark = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.18), crimsonMat);
      eyeMark.position.set(0.48, 0.14, ez * 0.72);
      eyeMark.rotation.x = ez < 0 ? 0.35 : -0.35;
      headGroup.add(earBase, eyeMark);
    });
    const spiritOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 12, 12),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.85,
        roughness: 0.15,
      })
    );
    spiritOrb.position.set(0.28, 0.68, 0);
    headGroup.add(spiritOrb);
  } else if (earStyle === 'cerberus') {
    // 🐺 เซอร์เบอรัส 3 หัว: หัวหลักตรงกลาง + หัวลูกหมาอสูรจิ๋วซ้าย-ขวาขนาบข้างไหล่ ตาแดงเพลิงสุดเท่!
    headMesh.scale.set(0.96, 0.92, 1.04);
    const redGlowMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const collarSpikeMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.7,
      roughness: 0.25,
    });
    const mainMuzzle = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.22, 8, 12), darkTipMat);
    mainMuzzle.rotation.z = Math.PI / 2;
    mainMuzzle.position.set(0.52, -0.1, 0);
    headGroup.add(mainMuzzle);
    [-0.28, 0.28].forEach((ez) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.46, 10), bodyMat);
      ear.position.set(0, 0.58, ez);
      ear.rotation.x = ez < 0 ? -0.25 : 0.25;
      headGroup.add(ear);
    });
    // Twin Side Mini-Heads flanking left & right!
    [-0.68, 0.68].forEach((sz) => {
      const subHead = new THREE.Group();
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 14), bodyMat);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 10), darkTipMat);
      snout.rotation.z = -Math.PI / 2;
      snout.position.set(0.3, -0.05, 0);
      [-0.14, 0.14].forEach((sez) => {
        const sEar = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 8), bodyMat);
        sEar.position.set(-0.02, 0.32, sez);
        const sEye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), redGlowMat);
        sEye.position.set(0.26, 0.08, sez * 0.8);
        subHead.add(sEar, sEye);
      });
      const spikedCollar = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.045, 8, 14),
        collarSpikeMat
      );
      spikedCollar.rotation.x = Math.PI / 2;
      spikedCollar.position.y = -0.22;
      subHead.add(skull, snout, spikedCollar);
      subHead.position.set(0.06, -0.18, sz);
      subHead.rotation.y = sz < 0 ? 0.32 : -0.32;
      headGroup.add(subHead);
    });
  } else if (earStyle === 'lion') {
    // 🦁 สิงโต / สฟิงซ์ / ไคเมร่า: แผงคอราชสีห์ฟูกลมรอบหัว 12 กลีบสุดอลังการ + จมูกสิงโต!
    headMesh.scale.set(0.96, 0.94, 1.02);
    const maneMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });
    for (let m = 0; m < 12; m++) {
      const ma = (m / 12) * Math.PI * 2;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), maneMat);
      puff.position.set(-0.08, Math.cos(ma) * 0.56, Math.sin(ma) * 0.58);
      headGroup.add(puff);
    }
    const lionMuzzle = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), creamWhiteMat);
    lionMuzzle.position.set(0.49, -0.1, 0);
    headGroup.add(lionMuzzle);
    [-0.36, 0.36].forEach((ez) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), bodyMat);
      ear.position.set(0.02, 0.5, ez);
      headGroup.add(ear);
    });
  } else if (earStyle === 'deer') {
    // 🦌 กวางเรนเดียร์ / ยีราฟ / กิเลน: เขากวางแตกกิ่งคู่สง่างามบนหัว + หูกางข้าง!
    headMesh.scale.set(0.95, 0.96, 0.94);
    const antlerMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.4 });
    [-0.24, 0.24].forEach((az) => {
      const mainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.58, 8), antlerMat);
      mainStem.position.set(-0.02, 0.72, az * 1.2);
      mainStem.rotation.x = az < 0 ? -0.32 : 0.32;
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.28, 8), antlerMat);
      branch.position.set(0.08, 0.78, az * 0.95);
      branch.rotation.z = -0.65;
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.26, 6, 10), bodyMat);
      ear.position.set(0.02, 0.38, az * 2.1);
      ear.rotation.x = az < 0 ? -1.1 : 1.1;
      headGroup.add(mainStem, branch, ear);
    });
  } else if (earStyle === 'bull') {
    // 🐂 กระทิง / มิโนทอร์ / คาร์โนทอรัส / เยติ: เขากระทิงโค้งงอนคู่ใหญ่ + ห่วงทองคล้องจมูก!
    headMesh.scale.set(0.98, 0.94, 1.12);
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 });
    const ringGoldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.75,
      roughness: 0.2,
    });
    const bullSnout = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.44), darkTipMat);
    bullSnout.position.set(0.5, -0.12, 0);
    const noseRing = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 8, 16), ringGoldMat);
    noseRing.rotation.y = Math.PI / 2;
    noseRing.position.set(0.65, -0.22, 0);
    headGroup.add(bullSnout, noseRing);
    [-0.46, 0.46].forEach((hz) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.56, 10), hornMat);
      horn.position.set(0.06, 0.56, hz);
      horn.rotation.x = hz < 0 ? -0.58 : 0.58;
      horn.rotation.z = -0.25;
      headGroup.add(horn);
    });
  } else if (earStyle === 'shark') {
    // 🦈 ฉลามขาว / เม็กกาโลดอน: ครีบฉลามตั้งเด่นกลางหัว + ซี่ฟันใบเลื่อยขาว!
    faceXOffset = 0.05;
    headMesh.scale.set(1.08, 0.9, 1.02);
    const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 4), bodyMat);
    dorsalFin.scale.set(1.2, 1, 0.28);
    dorsalFin.position.set(-0.08, 0.68, 0);
    dorsalFin.rotation.z = 0.28;
    const sharkBelly = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), pureWhiteMat);
    sharkBelly.scale.set(1.05, 0.62, 0.96);
    sharkBelly.position.set(0.16, -0.18, 0);
    headGroup.add(dorsalFin, sharkBelly);
    [-0.18, -0.06, 0.06, 0.18].forEach((tz) => {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.1, 6), pureWhiteMat);
      tooth.rotation.x = Math.PI;
      tooth.position.set(0.62, -0.14, tz);
      headGroup.add(tooth);
    });
  } else if (earStyle === 'axolotl') {
    // 🦎 แอกโซลอเติล / ปลาคาร์ป / คราเคน: เหงือกครีบชมพู 3 แฉกบานแฉ่งสองข้างแก้มสุดคิวท์!
    headMesh.scale.set(0.94, 0.84, 1.18);
    const gillMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 });
    [-1, 1].forEach((side) => {
      [-0.25, 0.05, 0.35].forEach((ga, gi) => {
        const gill = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.28, 6, 8), gillMat);
        gill.position.set(-0.02, 0.06 + gi * 0.16, side * 0.66);
        gill.rotation.x = side * (1.15 - gi * 0.22);
        gill.rotation.z = ga * 0.3;
        headGroup.add(gill);
      });
    });
  } else if (earStyle === 'elephant') {
    // 🐘 ช้างป่าไอยรา: หูช้างใบพัดใหญ่สองข้าง + งวงช้างน้อยชูขึ้นพ่นน้ำ!
    headMesh.scale.set(0.98, 0.96, 1.06);
    const trunk = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.09, 10, 16, Math.PI * 1.15), bodyMat);
    trunk.position.set(0.58, -0.04, 0);
    trunk.rotation.z = -Math.PI * 0.35;
    headGroup.add(trunk);
    [-0.64, 0.64].forEach((ez) => {
      const bigEar = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 14), bodyMat);
      bigEar.scale.set(0.28, 1.15, 0.98);
      bigEar.position.set(-0.06, 0.08, ez);
      headGroup.add(bigEar);
    });
  } else if (earStyle === 'jackalope') {
    // 🐰 แจ็กคาโลป: หูกระต่ายยาวตั้ง + เขากวางทองแตกกิ่งคู่กันบนหัว!
    headMesh.scale.set(0.92, 0.9, 0.96);
    const antlerGoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 });
    [-0.22, 0.22].forEach((zPos) => {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.52, 8, 12), bodyMat);
      ear.position.set(-0.04, 0.76, zPos);
      ear.rotation.x = zPos < 0 ? -0.18 : 0.18;
      const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.36, 6, 8), innerPinkMat);
      inner.position.set(0.06, -0.02, 0);
      ear.add(inner);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.42, 8), antlerGoldMat);
      horn.position.set(0.22, 0.64, zPos * 0.72);
      horn.rotation.z = -0.35;
      horn.rotation.x = zPos < 0 ? -0.25 : 0.25;
      headGroup.add(ear, horn);
    });
  }

  if (earStyle === 'bunny') {
    const earGeo = new THREE.CapsuleGeometry(0.11, 0.56, 8, 14);
    const innerGeo = new THREE.CapsuleGeometry(0.058, 0.4, 6, 10);
    [-0.2, 0.2].forEach((zPos) => {
      const ear = new THREE.Mesh(earGeo, bodyMat);
      ear.position.set(-0.02, 0.78, zPos);
      ear.rotation.x = zPos < 0 ? -0.15 : 0.15;
      ear.rotation.z = 0.08;
      const inner = new THREE.Mesh(innerGeo, innerPinkMat);
      inner.position.set(0.068, -0.02, 0);
      ear.add(inner);
      headGroup.add(ear);
    });
  } else if (earStyle === 'lop') {
    const earGeo = new THREE.CapsuleGeometry(0.12, 0.48, 8, 12);
    [-0.5, 0.5].forEach((zPos) => {
      const ear = new THREE.Mesh(earGeo, bodyMat);
      ear.position.set(0.02, 0.04, zPos);
      ear.rotation.x = zPos < 0 ? 0.2 : -0.2;
      ear.rotation.z = -0.15;
      headGroup.add(ear);
    });
  } else if (earStyle === 'fox') {
    // หูจิ้งจอกขนาดใหญ่ปลายหูสีดำชัดเจน
    [-0.32, 0.32].forEach((zPos) => {
      const earGroup = new THREE.Group();
      const earBase = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 12), bodyMat);
      const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 10), darkTipMat);
      earTip.position.y = 0.16;
      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.34, 10), creamWhiteMat);
      innerEar.position.set(0.07, -0.04, 0);
      earGroup.add(earBase, earTip, innerEar);
      earGroup.position.set(-0.02, 0.62, zPos);
      earGroup.rotation.x = zPos < 0 ? -0.28 : 0.28;
      headGroup.add(earGroup);
    });
  } else if (earStyle === 'corgi' || earStyle === 'shiba' || earStyle === 'cat') {
    const isSiamese = breedMeta.facePattern === 'siamese_points';
    const earMat = isSiamese ? darkTipMat : bodyMat;
    const isCorgi = earStyle === 'corgi';
    const earGeo = new THREE.ConeGeometry(isCorgi ? 0.23 : 0.2, isCorgi ? 0.52 : 0.44, 12);
    const innerEarGeo = new THREE.ConeGeometry(0.11, 0.3, 10);
    const zSpan = earStyle === 'cat' ? 0.34 : isCorgi ? 0.32 : 0.27;
    [-zSpan, zSpan].forEach((zPos) => {
      const ear = new THREE.Mesh(earGeo, earMat);
      ear.position.set(0, earStyle === 'cat' ? 0.54 : 0.6, zPos);
      ear.rotation.x = zPos < 0 ? -0.26 : 0.26;
      const innerEar = new THREE.Mesh(innerEarGeo, innerPinkMat);
      innerEar.position.set(0.06, -0.02, 0);
      ear.add(innerEar);
      headGroup.add(ear);
    });
  } else if (earStyle === 'folded_cat') {
    const earGeo = new THREE.ConeGeometry(0.18, 0.3, 10);
    [-0.4, 0.4].forEach((zPos) => {
      const ear = new THREE.Mesh(earGeo, bodyMat);
      ear.position.set(0.08, 0.38, zPos);
      ear.rotation.x = zPos < 0 ? -1.18 : 1.18;
      ear.rotation.z = -0.25;
      headGroup.add(ear);
    });
  } else if (earStyle === 'pug' || earStyle === 'dog_floppy') {
    const earMat = earStyle === 'pug' ? darkTipMat : bodyMat;
    const earGeo = new THREE.CapsuleGeometry(0.12, 0.34, 6, 10);
    [-0.48, 0.48].forEach((zPos) => {
      const ear = new THREE.Mesh(earGeo, earMat);
      ear.position.set(0.04, 0.14, zPos);
      ear.rotation.x = zPos < 0 ? 0.22 : -0.22;
      ear.rotation.z = -0.15;
      headGroup.add(ear);
    });
  } else if (earStyle === 'alpaca') {
    const earGeo = new THREE.CapsuleGeometry(0.075, 0.34, 6, 10);
    [-0.24, 0.24].forEach((zPos) => {
      const ear = new THREE.Mesh(earGeo, bodyMat);
      ear.position.set(-0.02, 0.66, zPos);
      ear.rotation.x = zPos < 0 ? -0.18 : 0.18;
      headGroup.add(ear);
    });
  } else if (earStyle === 'duck') {
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.32 });
    const upperBill = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.1, 16), beakMat);
    upperBill.scale.set(1.25, 1.0, 1.15);
    upperBill.position.set(0.58, -0.06, 0);
    const lowerBill = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 16), beakMat);
    lowerBill.scale.set(1.15, 1.0, 1.05);
    lowerBill.position.set(0.55, -0.13, 0);
    headGroup.add(upperBill, lowerBill);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 8), bodyMat);
    tuft.position.set(-0.04, 0.64, 0);
    tuft.rotation.z = 0.35;
    headGroup.add(tuft);
  } else if (earStyle === 'panda') {
    [-0.44, 0.44].forEach((zPos) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 12), darkTipMat);
      ear.position.set(-0.02, 0.48, zPos);
      const eyePatch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), darkTipMat);
      eyePatch.scale.set(0.42, 1.22, 1.35);
      eyePatch.rotation.x = zPos < 0 ? 0.3 : -0.3;
      eyePatch.position.set(0.46, 0.06, zPos * 0.5);
      headGroup.add(ear, eyePatch);
    });
  } else if (earStyle === 'frog') {
    [-0.3, 0.3].forEach((zPos) => {
      const eyeBump = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), bodyMat);
      eyeBump.position.set(0.18, 0.44, zPos);
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), pureWhiteMat);
      sclera.position.set(0.32, 0.48, zPos);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), darkTipMat);
      pupil.position.set(0.44, 0.49, zPos);
      headGroup.add(eyeBump, sclera, pupil);
    });
  } else if (earStyle === 'seal') {
    const tailFin = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.72, 10), bodyMat);
    tailFin.position.set(-0.75, 0.48, 0);
    tailFin.rotation.z = 1.25;
    fallbackGroup.add(tailFin);
  } else if (earStyle === 'monkey') {
    // หูลิงกลมใหญ่กางออกด้านข้างซ้าย-ขวาชัดเจน
    [-0.6, 0.6].forEach((zPos) => {
      const earOuter = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 14), bodyMat);
      earOuter.scale.set(0.45, 1.05, 1.0);
      earOuter.position.set(0.02, 0.06, zPos);
      const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 12), creamWhiteMat);
      earInner.scale.set(0.5, 0.95, 0.9);
      earInner.position.set(0.06, 0.06, zPos * 0.98);
      headGroup.add(earOuter, earInner);
    });
  } else if (earStyle === 'capybara') {
    // หูคาปิบาร่าเล็กมนอยู่ค่อนไปด้านหลังกะโหลกสี่เหลี่ยม
    [-0.32, 0.32].forEach((zPos) => {
      const ear = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0x5c2d0c, roughness: 0.65 })
      );
      ear.scale.set(0.65, 1.1, 0.9);
      ear.position.set(-0.22, 0.46, zPos);
      headGroup.add(ear);
    });
  } else if (earStyle === 'bear') {
    const earGeo = new THREE.SphereGeometry(0.2, 14, 14);
    const innerGeo = new THREE.SphereGeometry(0.11, 10, 10);
    [-0.44, 0.44].forEach((zPos) => {
      const ear = new THREE.Mesh(earGeo, bodyMat);
      ear.scale.set(0.55, 1.0, 1.0);
      ear.position.set(-0.02, 0.48, zPos);
      const inner = new THREE.Mesh(innerGeo, innerPinkMat);
      inner.scale.set(0.5, 0.9, 0.9);
      inner.position.set(0.05, 0.48, zPos);
      headGroup.add(ear, inner);
    });
  } else if (earStyle === 'pig') {
    // หูหมูพับปรกไปด้านหน้าสุดน่ารัก (และหูวัวกางออกด้านข้างสำหรับ dairy_cow)
    if (breedMeta.id === 'dairy_cow') {
      [-0.54, 0.54].forEach((zPos) => {
        const cowEar = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 6, 10), bodyMat);
        cowEar.position.set(0.02, 0.32, zPos);
        cowEar.rotation.x = zPos < 0 ? -1.15 : 1.15;
        headGroup.add(cowEar);
      });
    } else {
      const earGeo = new THREE.ConeGeometry(0.18, 0.34, 10);
      [-0.34, 0.34].forEach((zPos) => {
        const ear = new THREE.Mesh(earGeo, coralSnoutMat);
        ear.position.set(0.16, 0.46, zPos);
        ear.rotation.z = -0.55;
        ear.rotation.x = zPos < 0 ? -0.35 : 0.35;
        headGroup.add(ear);
      });
    }
  }

  // Face Patterns (masks, points, wrinkles, spots)
  if (breedMeta.facePattern === 'mask_white' || breedMeta.facePattern === 'husky_mask') {
    const blaze = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.24, 6, 10), creamWhiteMat);
    blaze.position.set(0.48 + faceXOffset, 0.08, 0);
    blaze.rotation.z = 0.22;
    headGroup.add(blaze);
    if (breedMeta.facePattern === 'husky_mask') {
      [-0.16, 0.16].forEach((zPos) => {
        const brow = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), pureWhiteMat);
        brow.scale.set(0.45, 0.85, 0.85);
        brow.position.set(0.49 + faceXOffset, 0.15, zPos);
        headGroup.add(brow);
      });
    }
  } else if (breedMeta.facePattern === 'pug_wrinkle' || breedMeta.facePattern === 'siamese_points') {
    const maskMat = new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.7 });
    const muzzleMask = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), maskMat);
    muzzleMask.scale.set(0.55, 0.72, 1.15);
    muzzleMask.position.set(0.42 + faceXOffset, -0.08, 0);
    headGroup.add(muzzleMask);
  } else if (breedMeta.facePattern === 'raccoon_mask') {
    [-0.2, 0.2].forEach((zPos) => {
      const band = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), darkTipMat);
      band.scale.set(0.42, 0.88, 1.45);
      band.position.set(0.47 + faceXOffset, 0.04, zPos);
      headGroup.add(band);
    });
  } else if (breedMeta.facePattern === 'red_panda') {
    [-0.17, 0.17].forEach((zPos) => {
      const browDot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), pureWhiteMat);
      browDot.position.set(0.51 + faceXOffset, 0.16, zPos);
      headGroup.add(browDot);
    });
  } else if (breedMeta.facePattern === 'calico' || breedMeta.facePattern === 'cow_spots') {
    const spotMat = new THREE.MeshStandardMaterial({
      color: breedMeta.facePattern === 'calico' ? 0xf97316 : 0x18181b,
      roughness: 0.6,
    });
    const headSpot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), spotMat);
    headSpot.scale.set(0.6, 0.7, 0.85);
    headSpot.position.set(0.22, 0.3, 0.3);
    headGroup.add(headSpot);
    if (breedMeta.facePattern === 'cow_spots') {
      const spot2 = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), spotMat);
      spot2.position.set(0.15, 0.18, -0.38);
      headGroup.add(spot2);
    }
  }

  // Head Toppers (Capybara Orange / Alpaca Fluff)
  if (breedMeta.headTopper === 'capybara_orange') {
    const yuzu = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 })
    );
    yuzu.position.set(0.05, 0.62, 0);
    const leaf = new THREE.Mesh(
      new THREE.ConeGeometry(0.045, 0.13, 6),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 })
    );
    leaf.position.set(0.05, 0.79, 0);
    leaf.rotation.z = -0.4;
    headGroup.add(yuzu, leaf);
  } else if (breedMeta.headTopper === 'alpaca_fluff') {
    [
      [0.12, 0.58, 0, 0.24],
      [-0.06, 0.56, -0.18, 0.2],
      [-0.06, 0.56, 0.18, 0.2],
      [0.02, 0.48, -0.34, 0.16],
      [0.02, 0.48, 0.34, 0.16],
    ].forEach(([fx, fy, fz, fr]) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(fr, 12, 12), pureWhiteMat);
      puff.position.set(fx, fy, fz);
      headGroup.add(puff);
    });
  }

  // Cat & Seal Whiskers
  if (breedMeta.whiskers || earStyle === 'seal') {
    const whiskerGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.28, 5);
    [-1, 1].forEach((side) => {
      [-0.05, 0.0, 0.05].forEach((wy, wi) => {
        const wMesh = new THREE.Mesh(whiskerGeo, darkTipMat);
        wMesh.position.set(0.45 + faceXOffset, -0.1 + wy, side * 0.42);
        wMesh.rotation.x = Math.PI / 2 + side * ((wi - 1) * 0.16);
        headGroup.add(wMesh);
      });
    });
  }

  // Tail Styles (มนุษย์ฮีโร่ไม่มีหางสัตว์!)
  let tailAttachObj: THREE.Object3D | null = null;
  if (!isHeroChar && earStyle !== 'seal') {
    if (breedMeta.tailStyle === 'fluffy') {
      const tailGroup = new THREE.Group();
      const tailBase = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.85, 12), bodyMat);
      const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.34, 12), creamWhiteMat);
      tailTip.position.y = 0.4;
      tailGroup.add(tailBase, tailTip);
      tailGroup.position.set(-0.8, 0.72, 0);
      tailGroup.rotation.z = 1.05;
      fallbackGroup.add(tailGroup);
      tailAttachObj = tailGroup;
    } else if (breedMeta.tailStyle === 'curly') {
      const curlyTail = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.06, 8, 14, Math.PI * 1.45), coralSnoutMat);
      curlyTail.position.set(-0.74, 0.92, 0);
      curlyTail.rotation.y = Math.PI / 2;
      fallbackGroup.add(curlyTail);
      tailAttachObj = curlyTail;
    } else if (breedMeta.tailStyle === 'long') {
      const tailMat = breedMeta.facePattern === 'siamese_points' ? darkTipMat : bodyMat;
      const longTail = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.78, 10), tailMat);
      longTail.position.set(-0.78, 0.85, 0);
      longTail.rotation.z = 0.85;
      fallbackGroup.add(longTail);
      tailAttachObj = longTail;
    } else if (breedMeta.tailStyle === 'dino_spikes') {
      const dinoTail = new THREE.Group();
      const base = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.92, 10), bodyMat);
      const spikeYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
      [-0.15, 0.12].forEach((sy) => {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 6), spikeYellow);
        sp.position.set(0.14, sy, 0);
        sp.rotation.z = -Math.PI / 2;
        dinoTail.add(sp);
      });
      dinoTail.add(base);
      dinoTail.position.set(-0.82, 0.72, 0);
      dinoTail.rotation.z = 1.15;
      fallbackGroup.add(dinoTail);
      tailAttachObj = dinoTail;
    } else if (breedMeta.tailStyle === 'dragon_spade') {
      const dragTail = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.82, 8), bodyMat);
      const spade = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.3 })
      );
      spade.scale.set(0.8, 1.35, 0.35);
      spade.position.y = 0.48;
      dragTail.add(shaft, spade);
      dragTail.position.set(-0.82, 0.78, 0);
      dragTail.rotation.z = 0.95;
      fallbackGroup.add(dragTail);
      tailAttachObj = dragTail;
    } else if (breedMeta.tailStyle === 'rainbow') {
      const rbTail = new THREE.Group();
      [0xf472b6, 0x38bdf8, 0xfacc15].forEach((col, ri) => {
        const strand = new THREE.Mesh(
          new THREE.ConeGeometry(0.14, 0.72, 8),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 })
        );
        strand.position.set(0, ri * 0.08, (ri - 1) * 0.12);
        rbTail.add(strand);
      });
      rbTail.position.set(-0.8, 0.76, 0);
      rbTail.rotation.z = 1.05;
      fallbackGroup.add(rbTail);
      tailAttachObj = rbTail;
    } else if (breedMeta.tailStyle === 'kitsune_multi') {
      const multiTail = new THREE.Group();
      const tipRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
      [-0.38, 0, 0.38].forEach((ang) => {
        const tUnit = new THREE.Group();
        const b = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.76, 10), pureWhiteMat);
        const tp = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 8), tipRed);
        tp.position.y = 0.35;
        tUnit.add(b, tp);
        tUnit.rotation.x = ang;
        multiTail.add(tUnit);
      });
      multiTail.position.set(-0.82, 0.76, 0);
      multiTail.rotation.z = 1.02;
      fallbackGroup.add(multiTail);
      tailAttachObj = multiTail;
    } else {
      const stubTail = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), pureWhiteMat);
      stubTail.position.set(-0.73, 0.84, 0);
      fallbackGroup.add(stubTail);
      tailAttachObj = stubTail;
    }
  }

  // Breed-specific facial expressions, noses & eyes
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.12, metalness: 0.08 });
  const specMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const normalEyes = new THREE.Group();

  if (earStyle === 'monkey') {
    // หน้ากากรูปหัวใจบนใบหน้าลิง
    [-0.14, 0.14].forEach((mz) => {
      const maskLobe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), creamWhiteMat);
      maskLobe.scale.set(0.42, 0.92, 0.9);
      maskLobe.position.set(0.42, 0.06, mz);
      headGroup.add(maskLobe);
    });
  } else if (earStyle === 'pug' || breedMeta.id === 'frenchie') {
    const wrinkle = new THREE.Mesh(
      new THREE.TorusGeometry(0.09, 0.02, 6, 12, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x574332, roughness: 0.75 })
    );
    wrinkle.position.set(0.56 + faceXOffset, 0.06, 0);
    wrinkle.rotation.y = Math.PI / 2;
    headGroup.add(wrinkle);
  }

  // Nose positioned cleanly on each species's snout tip (มนุษย์ฮีโร่มีจมูกจิบิแล้วใน buildHeroHead3D)
  if (earStyle === 'pig') {
    const isCow = breedMeta.id === 'dairy_cow';
    const nostrilZ = isCow ? 0.15 : 0.075;
    const nostrilX = isCow ? 0.67 : 0.68;
    const nostrilY = isCow ? -0.14 : -0.07;
    [-nostrilZ, nostrilZ].forEach((nz) => {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), darkTipMat);
      nostril.scale.set(0.6, 1.25, 0.85);
      nostril.position.set(nostrilX, nostrilY, nz);
      headGroup.add(nostril);
    });
  } else if (!isHeroChar && earStyle !== 'duck' && earStyle !== 'frog' && earStyle !== 'capybara') {
    const isFoxLike = earStyle === 'fox' || breedMeta.facePattern === 'red_panda' || breedMeta.facePattern === 'raccoon_mask';
    const isDogLong = earStyle === 'corgi' || earStyle === 'shiba' || earStyle === 'dog_floppy';
    const isBearLike = earStyle === 'bear' || earStyle === 'panda';
    const noseRadius = isFoxLike || isDogLong || isBearLike ? 0.062 : 0.042;
    const noseX = isFoxLike
      ? 0.81
      : isDogLong
        ? 0.72
        : isBearLike
          ? 0.74
          : earStyle === 'seal'
            ? 0.68
            : 0.59 + faceXOffset;
    const noseY = isFoxLike ? -0.04 : isDogLong || isBearLike ? -0.05 : -0.05;
    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(noseRadius, 12, 12),
      earStyle === 'bunny' || earStyle === 'lop' || earStyle === 'cat' || earStyle === 'folded_cat'
        ? coralSnoutMat
        : darkTipMat
    );
    nose.scale.set(0.95, 0.78, 1.22);
    nose.position.set(noseX, noseY, 0);
    headGroup.add(nose);
  }

  // Eyes & Mouth customized by breed / Chibi Human Hero silhouette
  if (isHeroChar) {
    if (!heroFaceFlags.hideStandardEyes) {
      const isDeadpan = breedMeta.heroStyle === 'bald_hero';
      const eyeR = isDeadpan ? 0.048 : 0.078;
      [-0.19, 0.19].forEach((zPos) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 16, 16), eyeMat);
        eye.scale.set(0.68, isDeadpan ? 0.95 : 1.18, 0.96);
        eye.position.set(0.53, 0.06, zPos);
        normalEyes.add(eye);

        if (!isDeadpan) {
          const spec1 = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), specMat);
          spec1.position.set(0.575, 0.095, zPos - 0.02);
          normalEyes.add(spec1);
        }

        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.028, 0.13), eyeMat);
        brow.position.set(0.53, 0.19, zPos);
        brow.rotation.x = zPos < 0 ? 0.16 : -0.16;
        normalEyes.add(brow);
      });
    }

    if (!heroFaceFlags.hideStandardMouth) {
      if (breedMeta.heroStyle === 'bald_hero') {
        const flatMouth = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.022, 0.12), eyeMat);
        flatMouth.position.set(0.55, -0.14, 0);
        normalEyes.add(flatMouth);
      } else {
        const heroSmile = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.015, 8, 14, Math.PI), eyeMat);
        heroSmile.position.set(0.54, -0.11, 0);
        heroSmile.rotation.y = Math.PI / 2;
        heroSmile.rotation.z = Math.PI;
        normalEyes.add(heroSmile);
      }
    }
  } else if (earStyle === 'capybara') {
    // ตาตี่ชิลล์ๆ ด้านข้างหัวทรงขนมปัง (-_-)
    [-0.46, 0.46].forEach((zPos) => {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.036, 0.04), eyeMat);
      slit.position.set(0.26, 0.14, zPos);
      headGroup.add(slit);
    });
  } else if (earStyle === 'frog') {
    // ปากกบยิ้มกว้างพาดเต็มใบหน้าแบน
    const frogSmile = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.024, 8, 20, Math.PI), eyeMat);
    frogSmile.position.set(0.52, -0.04, 0);
    frogSmile.rotation.y = Math.PI / 2;
    frogSmile.rotation.z = Math.PI;
    normalEyes.add(frogSmile);
  } else {
    const isPuppyBig = earStyle === 'pug' || breedMeta.id === 'frenchie' || earStyle === 'lop';
    const isFoxSlant = earStyle === 'fox';
    const eyeRadius = isPuppyBig ? 0.095 : 0.074;
    const eyeZ = earStyle === 'pig' ? 0.23 : earStyle === 'duck' ? 0.21 : isPuppyBig ? 0.22 : 0.19;
    const eyeX = 0.54 + faceXOffset;
    const eyeY = earStyle === 'pig' || earStyle === 'bear' || earStyle === 'panda' ? 0.08 : 0.05;

    [-eyeZ, eyeZ].forEach((zPos) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(eyeRadius, 16, 16), eyeMat);
      eye.scale.set(
        0.72,
        isFoxSlant ? 0.92 : earStyle === 'cat' || earStyle === 'folded_cat' ? 1.28 : 1.12,
        isFoxSlant ? 1.18 : 0.98
      );
      if (isFoxSlant) {
        eye.rotation.x = zPos < 0 ? 0.22 : -0.22;
      }
      eye.position.set(eyeX, eyeY, zPos);
      const spec1 = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), specMat);
      spec1.position.set(eyeX + 0.052, eyeY + 0.035, zPos - 0.02);
      normalEyes.add(eye, spec1);

      if (breedMeta.facePattern === 'husky_mask') {
        const coolBrow = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.028, 0.12), darkTipMat);
        coolBrow.position.set(eyeX + 0.02, eyeY + 0.11, zPos);
        coolBrow.rotation.x = zPos < 0 ? 0.25 : -0.25;
        normalEyes.add(coolBrow);
      }
    });

    if (earStyle !== 'duck' && earStyle !== 'pig') {
      const smileX =
        earStyle === 'fox'
          ? 0.66
          : earStyle === 'corgi' || earStyle === 'shiba' || earStyle === 'dog_floppy' || earStyle === 'bear' || earStyle === 'panda'
            ? 0.68
            : 0.58 + faceXOffset;
      [-0.034, 0.034].forEach((mz) => {
        const smileArc = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 8, 12, Math.PI), eyeMat);
        smileArc.position.set(smileX, -0.12, mz);
        smileArc.rotation.y = Math.PI / 2;
        smileArc.rotation.z = Math.PI;
        normalEyes.add(smileArc);
      });
    }
  }
  headGroup.add(normalEyes);

  const happyFace = new THREE.Group();
  happyFace.visible = false;
  const arcGeo = new THREE.TorusGeometry(0.09, 0.028, 8, 14, Math.PI);
  const happyEyeL = new THREE.Mesh(arcGeo, eyeMat);
  happyEyeL.position.set(0.5 + faceXOffset, 0.06, -0.22);
  happyEyeL.rotation.y = Math.PI / 2;
  const happyEyeR = new THREE.Mesh(arcGeo, eyeMat);
  happyEyeR.position.set(0.5 + faceXOffset, 0.06, 0.22);
  happyEyeR.rotation.y = Math.PI / 2;
  const smileMesh = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 14, Math.PI), eyeMat);
  smileMesh.position.set(0.53 + faceXOffset, -0.05, 0);
  smileMesh.rotation.y = Math.PI / 2;
  smileMesh.rotation.z = Math.PI;
  happyFace.add(happyEyeL, happyEyeR, smileMesh);
  headGroup.add(happyFace);

  const angryFace = new THREE.Group();
  angryFace.visible = false;
  const browGeo = new THREE.BoxGeometry(0.05, 0.045, 0.2);
  const browL = new THREE.Mesh(browGeo, eyeMat);
  browL.position.set(0.53 + faceXOffset, 0.2, -0.2);
  browL.rotation.x = 0.45;
  const browR = new THREE.Mesh(browGeo, eyeMat);
  browR.position.set(0.53 + faceXOffset, 0.2, 0.2);
  browR.rotation.x = -0.45;
  const frownMesh = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 8, 12, Math.PI), eyeMat);
  frownMesh.position.set(0.53 + faceXOffset, -0.14, 0);
  frownMesh.rotation.y = Math.PI / 2;
  angryFace.add(browL, browR, frownMesh);
  headGroup.add(angryFace);

  const cheekMat = new THREE.MeshBasicMaterial({ color: 0xfda4af, transparent: true, opacity: 0.82 });
  const cheekZ = earStyle === 'pig' || earStyle === 'frog' ? 0.4 : 0.33;
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), cheekMat);
  cheekL.scale.set(0.32, 0.56, 1.05);
  cheekL.position.set(0.46 + faceXOffset, -0.08, -cheekZ);
  const cheekR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), cheekMat);
  cheekR.scale.set(0.32, 0.56, 1.05);
  cheekR.position.set(0.46 + faceXOffset, -0.08, cheekZ);
  if (onsenSoakMode) {
    // ♨️ แก้มแดงระเรื่ออุ่นสบายจากไอน้ำออนเซ็น
    cheekL.scale.setScalar(1.38);
    cheekR.scale.setScalar(1.38);
  }
  headGroup.add(cheekL, cheekR);

  // Equipped Fashion / Sporty Hat (or Folded Onsen Bath Towel + Golden Yuzu while soaking!)
  const hatSlotGroup = new THREE.Group();
  headGroup.add(hatSlotGroup);

  const accMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.35 });
  if (onsenSoakMode) {
    const onsenHeadTowelMat = new THREE.MeshStandardMaterial({
      color: 0xfffdf7,
      roughness: 0.76,
    });
    const onsenHeadStripeMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.68,
    });
    const onsenHeadYuzuMat = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xea580c,
      emissiveIntensity: 0.16,
      roughness: 0.38,
    });
    const onsenHeadLeafMat = new THREE.MeshStandardMaterial({
      color: 0x4d9b5f,
      roughness: 0.5,
    });
    const foldedTowel = new THREE.Mesh(
      createRoundedBoxGeometry(0.42, 0.105, 0.34, 2, 0.036),
      onsenHeadTowelMat
    );
    foldedTowel.position.set(0.0, 0.57, 0);
    foldedTowel.castShadow = true;
    const towelBand = new THREE.Mesh(
      createRoundedBoxGeometry(0.43, 0.028, 0.07, 1, 0.01),
      onsenHeadStripeMat
    );
    towelBand.position.set(0.0, 0.575, 0.09);
    const headYuzu = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), onsenHeadYuzuMat);
    headYuzu.scale.set(1.06, 0.88, 1.06);
    headYuzu.position.set(0.02, 0.72, 0);
    headYuzu.castShadow = true;
    const yuzuLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.042, 7, 6), onsenHeadLeafMat);
    yuzuLeaf.scale.set(1.45, 0.34, 0.72);
    yuzuLeaf.position.set(0.06, 0.83, 0.02);
    yuzuLeaf.rotation.z = -0.35;
    hatSlotGroup.add(foldedTowel, towelBand, headYuzu, yuzuLeaf);
  } else if (equipHat && equipHat !== 'none') {
    if (equipHat === 'hat_red_bow') {
      const bowMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 });
      const loopL = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.38, 12), bowMat);
      loopL.rotation.x = Math.PI / 2;
      loopL.position.set(0.12, 0.56, -0.2);
      const loopR = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.38, 12), bowMat);
      loopR.rotation.x = -Math.PI / 2;
      loopR.position.set(0.12, 0.56, 0.2);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), bowMat);
      knot.position.set(0.14, 0.56, 0);
      hatSlotGroup.add(loopL, loopR, knot);
    } else if (equipHat === 'hat_knight_helm') {
      // หมวกแก๊ปสปอร์ตนักวิ่ง (Baseball Cap — แทนหมวกเหล็กอัศวิน)
      const capMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.5 });
      const visorMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 });
      const capCrown = new THREE.Mesh(
        new THREE.SphereGeometry(0.56, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
        capMat
      );
      capCrown.position.y = 0.14;
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 16, 1, false, -Math.PI * 0.38, Math.PI * 0.76), visorMat);
      visor.rotation.y = Math.PI / 2;
      visor.position.set(0.28, 0.2, 0);
      const topBtn = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), pureWhiteMat);
      topBtn.position.set(0, 0.7, 0);
      hatSlotGroup.add(capCrown, visor, topBtn);
    } else if (equipHat === 'hat_tiara' || equipHat === 'hat_ice_crown') {
      const isIce = equipHat === 'hat_ice_crown';
      const crownMat = new THREE.MeshStandardMaterial({
        color: isIce ? 0x38bdf8 : 0xfacc15,
        metalness: 0.5,
        roughness: 0.25,
        emissive: isIce ? 0x0284c7 : 0xca8a04,
        emissiveIntensity: 0.2,
      });
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.16, 16), crownMat);
      ring.position.y = 0.55;
      hatSlotGroup.add(ring);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 8), crownMat);
        sp.position.set(Math.cos(a) * 0.24, 0.68, Math.sin(a) * 0.24);
        hatSlotGroup.add(sp);
      }
    } else if (equipHat === 'hat_robin') {
      // หมวกบักเก็ตแคมป์ปิ้ง (Bucket Hat)
      const bucketMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 });
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.28, 18), bucketMat);
      crown.position.y = 0.52;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.06, 20), bucketMat);
      brim.position.y = 0.38;
      const bandRibbon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.445, 0.445, 0.06, 18),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.5 })
      );
      bandRibbon.position.y = 0.42;
      hatSlotGroup.add(crown, brim, bandRibbon);
    } else if (equipHat === 'hat_fez') {
      // หมวกไหมพรมบีนนี่มีปอมปอมกลมบนหัว (Knit Beanie)
      const knitMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.75 });
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.54, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        knitMat
      );
      dome.position.y = 0.18;
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.08, 10, 22), knitMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = 0.24;
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), pureWhiteMat);
      pom.position.y = 0.74;
      hatSlotGroup.add(dome, cuff, pom);
    } else if (equipHat === 'hat_gacha_sprout') {
      // 🌱 ต้นอ่อนนำโชคงอกบนหัว (Rare Gachapon)
      const greenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.45 });
      const lightLeafMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.4 });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 0.34, 8), greenMat);
      stem.position.set(0.04, 0.68, 0);
      stem.rotation.z = -0.14;
      const leafL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), lightLeafMat);
      leafL.scale.set(0.65, 0.25, 1.35);
      leafL.position.set(0.07, 0.85, -0.14);
      leafL.rotation.x = -0.38;
      const leafR = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), lightLeafMat);
      leafR.scale.set(0.65, 0.25, 1.35);
      leafR.position.set(0.07, 0.85, 0.14);
      leafR.rotation.x = 0.38;
      hatSlotGroup.add(stem, leafL, leafR);
    } else if (equipHat === 'hat_gacha_chef') {
      // 👨‍🍳 หมวกเชฟมิชลินจอมโซ้ย (Rare Gachapon)
      const chefBand = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.22, 18), pureWhiteMat);
      chefBand.position.y = 0.56;
      hatSlotGroup.add(chefBand);
      for (let i = 0; i < 6; i++) {
        const ca = (i / 6) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), pureWhiteMat);
        puff.position.set(Math.cos(ca) * 0.2, 0.78, Math.sin(ca) * 0.2);
        hatSlotGroup.add(puff);
      }
      const centerPuff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), pureWhiteMat);
      centerPuff.position.y = 0.84;
      hatSlotGroup.add(centerPuff);
    } else if (equipHat === 'hat_gacha_angel_halo') {
      // 😇 วงแหวนเทวดาเรืองแสงลอยเหนือหัว (Epic Gachapon)
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      const haloGlowMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.45,
      });
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.048, 12, 28), haloMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.92;
      const haloOuter = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.085, 10, 24), haloGlowMat);
      haloOuter.rotation.x = Math.PI / 2;
      haloOuter.position.y = 0.92;
      hatSlotGroup.add(halo, haloOuter);
    } else if (equipHat === 'hat_ms_orange_shroom') {
      // 🍄 หมวกเห็ดส้มเมเปิ้ลในตำนาน (Orange Mushroom Cap)
      const shroomOrange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48 });
      const shroomSpot = new THREE.MeshStandardMaterial({ color: 0xfed7aa, roughness: 0.45 });
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.56, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
        shroomOrange
      );
      cap.scale.set(1.06, 0.86, 1.06);
      cap.position.y = 0.36;
      const underStem = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.14, 18), creamWhiteMat);
      underStem.position.y = 0.36;
      hatSlotGroup.add(cap, underStem);
      for (let s = 0; s < 6; s++) {
        const sa = (s / 6) * Math.PI * 2;
        const spot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), shroomSpot);
        spot.scale.set(1, 0.45, 1);
        spot.position.set(Math.cos(sa) * 0.38, 0.66, Math.sin(sa) * 0.38);
        hatSlotGroup.add(spot);
      }
    } else if (equipHat === 'hat_ms_pink_beret') {
      // 🎨 หมวกเบเร่ต์ศิลปินสีชมพูซากุระเอียงข้าง (MapleSim Pastel Beret)
      const beretGroup = new THREE.Group();
      const beretMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.62 });
      const beretDisc = new THREE.Mesh(new THREE.SphereGeometry(0.48, 20, 14), beretMat);
      beretDisc.scale.set(1.05, 0.38, 1.08);
      const beretStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 8), pureWhiteMat);
      beretStem.position.y = 0.2;
      beretGroup.add(beretDisc, beretStem);
      beretGroup.position.set(0.04, 0.56, 0.12);
      beretGroup.rotation.x = 0.24;
      beretGroup.rotation.z = -0.1;
      hatSlotGroup.add(beretGroup);
    } else if (equipHat === 'hat_ms_floral_wreath') {
      // 🌼 มงกุฎดอกไม้ป่าเอลิน่า (MapleSim Floral Crown)
      const vine = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.038, 10, 24),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 })
      );
      vine.rotation.x = Math.PI / 2;
      vine.position.y = 0.38;
      vine.rotation.y = 0.15;
      hatSlotGroup.add(vine);
      const flowerColors = [0xf472b6, 0xfde047, 0x60a5fa, 0xffffff, 0xc084fc, 0xfb7185, 0xfef08a, 0x38bdf8];
      flowerColors.forEach((fCol, fi) => {
        const fa = (fi / flowerColors.length) * Math.PI * 2;
        const bloom = new THREE.Mesh(
          new THREE.SphereGeometry(0.095, 10, 10),
          new THREE.MeshStandardMaterial({ color: fCol, roughness: 0.4 })
        );
        bloom.position.set(Math.cos(fa) * 0.51, 0.4, Math.sin(fa) * 0.51);
        hatSlotGroup.add(bloom);
      });
    } else if (equipHat === 'hat_gacha_slime_crown') {
      // 💧 สไลม์เขียวนุ่มนิ่มเกาะหัว (MapleSim Green Slime Hat)
      const slimeMat = new THREE.MeshPhysicalMaterial({
        color: 0x4ade80,
        roughness: 0.16,
        transmission: 0.25,
        transparent: true,
        opacity: 0.92,
      });
      const slimeBody = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 16), slimeMat);
      slimeBody.scale.set(1.08, 0.86, 1.08);
      slimeBody.position.set(0.06, 0.72, 0);
      const antennaStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.22, 8), slimeMat);
      antennaStem.position.set(0.02, 1.02, 0);
      antennaStem.rotation.z = 0.25;
      const antennaBall = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), slimeMat);
      antennaBall.position.set(-0.04, 1.14, 0);
      hatSlotGroup.add(slimeBody, antennaStem, antennaBall);
      [-0.11, 0.11].forEach((sz) => {
        const sEye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), darkTipMat);
        sEye.position.set(0.36, 0.72, sz);
        hatSlotGroup.add(sEye);
      });
    } else if (equipHat === 'hat_gacha_pepe_hood') {
      // 🐧 หมวกเพนกวินราชาเปเป้ (King Pepe Hood)
      const pepeBlue = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.48 });
      const pepeBeak = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38 });
      const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 16), pepeBlue);
      pHead.scale.set(1.02, 0.88, 1.06);
      pHead.position.set(0.06, 0.72, 0);
      const pFace = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), pureWhiteMat);
      pFace.position.set(0.18, 0.69, 0);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 10), pepeBeak);
      beak.rotation.z = -Math.PI / 2;
      beak.scale.set(1, 1, 1.35);
      beak.position.set(0.47, 0.66, 0);
      const miniCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.11, 10), pepeBeak);
      miniCrown.position.set(0.04, 1.06, 0);
      hatSlotGroup.add(pHead, pFace, beak, miniCrown);
      [-0.12, 0.12].forEach((pz) => {
        const pEye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), darkTipMat);
        pEye.position.set(0.43, 0.75, pz);
        hatSlotGroup.add(pEye);
      });
    } else if (equipHat && equipHat !== 'none') {
      const extraHatGroup = new THREE.Group();
      if (buildExtraHat3D(equipHat, extraHatGroup)) {
        extraHatGroup.position.y = 0.42;
        hatSlotGroup.add(extraHatGroup);
      }
    }
  } else if (accessory === 'headband' || accessory === 'chubby') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.065, 10, 24), accMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.22;
    hatSlotGroup.add(band);
  } else if (accessory === 'shades') {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 0.65), accMat);
    glass.position.set(0.52 + faceXOffset, 0.08, 0);
    hatSlotGroup.add(glass);
  } else if (accessory === 'cap') {
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.58, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
      accMat
    );
    capDome.position.y = 0.12;
    hatSlotGroup.add(capDome);
  }
  if (!onsenSoakMode && propColors?.hat && hatSlotGroup.children.length > 0) {
    const hatShopItem = SHOP_ITEMS.find((it) => it.id === equipHat);
    applyCustomDyeToGroup(hatSlotGroup, propColors.hat, hatShopItem?.colorHex);
  }

  // Face / Glasses Slot (แว่นตา & แอคเซสเซอรี่หน้า)
  const faceSlotGroup = new THREE.Group();
  headGroup.add(faceSlotGroup);
  if (equipFace === 'face_sunglasses') {
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.15, metalness: 0.5 });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.18), shadeMat);
    bridge.position.set(0.58 + faceXOffset, 0.06, 0);
    [-0.18, 0.18].forEach((zPos) => {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.19), shadeMat);
      lens.position.set(0.58 + faceXOffset, 0.05, zPos);
      faceSlotGroup.add(lens);
    });
    faceSlotGroup.add(bridge);
  } else if (equipFace === 'face_nerd_glasses') {
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.12), rimMat);
    bridge.position.set(0.58 + faceXOffset, 0.05, 0);
    [-0.18, 0.18].forEach((zPos) => {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 8, 18), rimMat);
      rim.rotation.y = Math.PI / 2;
      rim.position.set(0.58 + faceXOffset, 0.04, zPos);
      faceSlotGroup.add(rim);
    });
    faceSlotGroup.add(bridge);
  } else if (equipFace === 'face_fox_mask') {
    const maskGroup = new THREE.Group();
    const maskBase = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.28, 6),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    maskBase.rotation.z = -Math.PI / 2;
    const stripeL = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.04, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    stripeL.position.set(0.05, 0.04, -0.08);
    const stripeR = stripeL.clone();
    stripeR.position.z = 0.08;
    maskGroup.add(maskBase, stripeL, stripeR);
    maskGroup.position.set(0.32, 0.44, 0.36);
    maskGroup.rotation.y = -0.55;
    maskGroup.rotation.z = 0.25;
    faceSlotGroup.add(maskGroup);
  } else if (equipFace === 'face_toast') {
    const toastGroup = new THREE.Group();
    const crust = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.22, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 })
    );
    const crumb = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.18, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 })
    );
    toastGroup.add(crust, crumb);
    toastGroup.position.set(0.64 + faceXOffset, -0.14, 0.06);
    toastGroup.rotation.y = Math.PI / 2;
    toastGroup.rotation.z = -0.22;
    faceSlotGroup.add(toastGroup);
  } else if (equipFace === 'face_gacha_star_shades') {
    // 🤩 แว่นตาดาวซุปตาร์กรอบทองเลนส์ชมพู (Rare Gachapon)
    const starGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.2 });
    const starLensMat = new THREE.MeshStandardMaterial({
      color: 0xec4899,
      emissive: 0xdb2777,
      emissiveIntensity: 0.35,
      roughness: 0.2,
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.16), starGoldMat);
    bridge.position.set(0.59 + faceXOffset, 0.06, 0);
    faceSlotGroup.add(bridge);
    [-0.2, 0.2].forEach((zPos) => {
      const starFrame = new THREE.Group();
      const centerDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 12), starLensMat);
      centerDisc.rotation.z = Math.PI / 2;
      starFrame.add(centerDisc);
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2 - Math.PI / 2;
        const pt = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.12, 5), starGoldMat);
        pt.position.set(0, Math.sin(pa) * 0.11, Math.cos(pa) * 0.11);
        pt.rotation.x = Math.atan2(Math.cos(pa), Math.sin(pa));
        starFrame.add(pt);
      }
      starFrame.position.set(0.59 + faceXOffset, 0.06, zPos);
      faceSlotGroup.add(starFrame);
    });
  } else if (equipFace === 'face_ms_bandaid') {
    // 🩹 พลาสเตอร์แปะจมูกจอมซน (MapleSim Nose Band-Aid)
    const bandGroup = new THREE.Group();
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.085, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xfdba74, roughness: 0.65 })
    );
    const gauze = new THREE.Mesh(
      new THREE.BoxGeometry(0.042, 0.075, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.7 })
    );
    bandGroup.add(strip, gauze);
    bandGroup.position.set(0.59 + faceXOffset, 0.02, 0);
    bandGroup.rotation.x = 0.16;
    faceSlotGroup.add(bandGroup);
  } else if (equipFace === 'face_ms_blush_hearts') {
    // 💕 สติกเกอร์แก้มหัวใจชมพูวิ้ง (MapleSim Rosy Heart Cheeks)
    const heartMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    const blushGlowMat = new THREE.MeshBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.65 });
    [-0.29, 0.29].forEach((cz) => {
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), blushGlowMat);
      glow.scale.set(0.35, 0.72, 1.15);
      glow.position.set(0.53 + faceXOffset, -0.08, cz);
      const hL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), heartMat);
      hL.position.set(0.56 + faceXOffset, -0.06, cz - 0.022);
      const hR = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), heartMat);
      hR.position.set(0.56 + faceXOffset, -0.06, cz + 0.022);
      const hTip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.065, 8), heartMat);
      hTip.rotation.x = Math.PI;
      hTip.position.set(0.56 + faceXOffset, -0.1, cz);
      faceSlotGroup.add(glow, hL, hR, hTip);
    });
  } else if (equipFace && equipFace !== 'face_none') {
    buildExtraFace3D(equipFace, faceSlotGroup);
  }
  if (propColors?.face && faceSlotGroup.children.length > 0) {
    const faceShopItem = SHOP_ITEMS.find((it) => it.id === equipFace);
    applyCustomDyeToGroup(faceSlotGroup, propColors.face, faceShopItem?.colorHex);
  }

  const legGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.45, 12);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
  const legL = new THREE.Mesh(legGeo, legMat);
  legL.position.set(0, 0.25, -0.25);
  const legR = new THREE.Mesh(legGeo, legMat);
  legR.position.set(0, 0.25, 0.25);

  const armRadius = 0.15 * Math.max(0.85, Math.min(1.65, muscleScale));
  const armGeo = new THREE.CapsuleGeometry(armRadius, 0.26, 8, 12);
  const armL = new THREE.Mesh(armGeo, bodyMat);
  armL.position.set(0.02, 1.12, -0.78);
  armL.rotation.x = 0.42;
  const armR = new THREE.Mesh(armGeo, bodyMat);
  armR.position.set(0.02, 1.12, 0.78);
  armR.rotation.x = -0.42;

  const activityUsesHands = [
    'dumbbell',
    'eat_pizza',
    'boba_tea',
    'picnic_shabu',
    'play_cards',
    'phone_scroll',
    'badminton',
    'boxing',
    'pullup',
    'pushup',
  ].includes(spectatorProp);

  // ของถือเล่นแนวไลฟ์สไตล์ & ฟิตเนส (ไม่มีอาวุธสงคราม และไม่ซ้อนทับอุปกรณ์ของกิจกรรมกองเชียร์)
  if (!activityUsesHands && equipWeapon === 'weapon_light_sword') {
    // ขวดเวย์โปรตีนเชคเกอร์ (Protein Shaker Bottle)
    const shakerGroup = new THREE.Group();
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.1, 0.36, 14),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25 })
    );
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.06, 14),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 })
    );
    lid.position.y = 0.21;
    const spout = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8),
      new THREE.MeshStandardMaterial({ color: 0x18181b })
    );
    spout.position.set(0.04, 0.26, 0);
    shakerGroup.add(bottle, lid, spout);
    shakerGroup.position.set(0.22, 0.06, 0.04);
    armR.add(shakerGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_magic_staff') {
    // แก้วชานมไข่มุกจัมโบ้ (Jumbo Boba Tea)
    const bobaGroup = new THREE.Group();
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.1, 0.36, 14),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.3 })
    );
    const pearls = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.1, 0.09, 12),
      new THREE.MeshStandardMaterial({ color: 0x18181b })
    );
    pearls.position.y = -0.13;
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.28, 8),
      new THREE.MeshStandardMaterial({ color: 0xf472b6 })
    );
    straw.position.set(0.03, 0.26, 0);
    straw.rotation.z = -0.18;
    bobaGroup.add(cup, pearls, straw);
    bobaGroup.position.set(0.22, 0.08, 0.04);
    armR.add(bobaGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_gold_dumbbell') {
    const dbMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.65, roughness: 0.25 });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.52, 8), dbMat);
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 14), dbMat);
    p1.position.y = 0.2;
    const p2 = p1.clone();
    p2.position.y = -0.2;
    const dbGroup = new THREE.Group();
    dbGroup.add(bar, p1, p2);
    dbGroup.position.set(0.2, 0.02, 0.04);
    dbGroup.rotation.x = Math.PI / 2;
    armR.add(dbGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_giant_fork') {
    // ไอศกรีมซอฟต์เสิร์ฟสตรอว์เบอร์รี (Soft-serve Ice Cream Cone)
    const iceGroup = new THREE.Group();
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.32, 12),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })
    );
    cone.rotation.x = Math.PI;
    cone.position.y = -0.06;
    const scoop1 = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.35 })
    );
    scoop1.position.y = 0.14;
    const scoop2 = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0xfbcfe8, roughness: 0.35 })
    );
    scoop2.position.y = 0.28;
    iceGroup.add(cone, scoop1, scoop2);
    iceGroup.position.set(0.22, 0.1, 0.04);
    armR.add(iceGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_broom') {
    // ไม้แบดมินตันสปอร์ต (Badminton Racket)
    const rkGroup = new THREE.Group();
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.45, 8),
      new THREE.MeshStandardMaterial({ color: 0x18181b })
    );
    const hoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.022, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    hoop.position.y = 0.38;
    hoop.scale.set(0.85, 1.15, 1);
    rkGroup.add(handle, hoop);
    rkGroup.position.set(0.22, 0.12, 0.04);
    rkGroup.rotation.z = -0.25;
    armR.add(rkGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_gacha_golden_pan') {
    // 🍳 กระทะทองคำทอดไข่ดาว (Epic Gachapon)
    const panGroup = new THREE.Group();
    const goldPanMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.22 });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 8), goldPanMat);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.06, 18), goldPanMat);
    bowl.rotation.z = Math.PI / 2;
    bowl.position.y = 0.28;
    const eggWhite = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.025, 14), pureWhiteMat);
    eggWhite.rotation.z = Math.PI / 2;
    eggWhite.position.set(0.03, 0.28, 0);
    const yolk = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.25 })
    );
    yolk.position.set(0.05, 0.28, 0);
    panGroup.add(handle, bowl, eggWhite, yolk);
    panGroup.position.set(0.22, 0.12, 0.04);
    panGroup.rotation.z = -0.25;
    armR.add(panGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_gacha_jumbo_drumstick') {
    // 🍗 น่องไก่ทอดกรอบจัมโบ้ (Rare Gachapon)
    const chickenGroup = new THREE.Group();
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.5 });
    const crispyMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.72 });
    const boneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 8), boneMat);
    const boneTip1 = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), boneMat);
    boneTip1.position.set(0, -0.14, -0.03);
    const boneTip2 = boneTip1.clone();
    boneTip2.position.set(0, -0.14, 0.03);
    const meat = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 14), crispyMat);
    meat.scale.set(0.95, 1.38, 0.95);
    meat.position.y = 0.16;
    chickenGroup.add(boneShaft, boneTip1, boneTip2, meat);
    chickenGroup.position.set(0.22, 0.1, 0.04);
    chickenGroup.rotation.z = -0.2;
    armR.add(chickenGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_ms_lollipop') {
    // 🍭 อมยิ้มสายรุ้งยักษ์ลูดิเบรียม (MapleSim Swirl Lollipop)
    const lolliGroup = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.46, 8), pureWhiteMat);
    const candyDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.055, 20),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.25 })
    );
    candyDisc.rotation.z = Math.PI / 2;
    candyDisc.position.y = 0.34;
    const swirlRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.032, 8, 18),
      pureWhiteMat
    );
    swirlRing1.rotation.y = Math.PI / 2;
    swirlRing1.position.y = 0.34;
    const swirlCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25 })
    );
    swirlCore.position.y = 0.34;
    lolliGroup.add(stick, candyDisc, swirlRing1, swirlCore);
    lolliGroup.position.set(0.22, 0.12, 0.04);
    lolliGroup.rotation.z = -0.22;
    armR.add(lolliGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_gacha_bunny_plush') {
    // 🐰 ตุ๊กตากระต่ายชมพูกอดอุ่น (MapleSim Orchid's Bunny Plushie)
    const plushGroup = new THREE.Group();
    const plushPink = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.65 });
    const pBody = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), plushPink);
    pBody.scale.set(0.9, 1.15, 0.9);
    const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), plushPink);
    pHead.position.y = 0.22;
    plushGroup.add(pBody, pHead);
    [-0.06, 0.06].forEach((ez) => {
      const pEar = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.16, 6, 8), plushPink);
      pEar.position.set(0, 0.4, ez);
      pEar.rotation.x = ez * 1.8;
      const pEye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), darkTipMat);
      pEye.position.set(0.12, 0.24, ez * 0.85);
      plushGroup.add(pEar, pEye);
    });
    plushGroup.position.set(0.22, 0.08, 0.04);
    armR.add(plushGroup);
  } else if (!activityUsesHands && equipWeapon === 'weapon_gacha_cloud_umbrella') {
    // ☂️ ร่มก้อนเมฆพาสเทลลอยฟ้า (MapleSim Pastel Cloud Umbrella)
    const umbGroup = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 8), pureWhiteMat);
    shaft.position.y = 0.22;
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, transparent: true, opacity: 0.88 })
    );
    canopy.position.y = 0.42;
    const topCloud = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), pureWhiteMat);
    topCloud.position.y = 0.74;
    umbGroup.add(shaft, canopy, topCloud);
    for (let c = 0; c < 6; c++) {
      const ca = (c / 6) * Math.PI * 2;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), pureWhiteMat);
      puff.position.set(Math.cos(ca) * 0.3, 0.41, Math.sin(ca) * 0.3);
      umbGroup.add(puff);
    }
    umbGroup.position.set(0.2, 0.12, 0.04);
    umbGroup.rotation.z = -0.15;
    armR.add(umbGroup);
  } else if (!activityUsesHands && equipWeapon && equipWeapon !== 'weapon_none') {
    buildExtraWeapon3D(equipWeapon, armR);
  }
  if (!activityUsesHands && propColors?.weapon && armR.children.length > 0) {
    const weaponShopItem = SHOP_ITEMS.find((it) => it.id === equipWeapon);
    armR.children.forEach((wpChild) =>
      applyCustomDyeToGroup(wpChild, propColors.weapon, weaponShopItem?.colorHex)
    );
  }

  // Aura / Effect Slot (ออร่าเรืองแสงใต้เท้าและรอบตัว — หมุนวนแบบ Real-time!)
  const auraSpinGroup = new THREE.Group();
  bounceGroup.add(auraSpinGroup);
  if (equipAura === 'aura_magic_circle') {
    const ring1 = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.05, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    ring1.rotation.x = -Math.PI / 2;
    ring1.position.y = 0.05;
    const ring2 = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.26, 6),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = 0.06;
    auraSpinGroup.add(ring1, ring2);
  } else if (equipAura === 'aura_flame') {
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 7), flameMat);
      fl.position.set(Math.cos(ang) * 0.95, 0.35 + (i % 2) * 0.2, Math.sin(ang) * 0.95);
      auraSpinGroup.add(fl);
    }
  } else if (equipAura === 'aura_stars') {
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), starMat);
      st.position.set(Math.cos(ang) * 1.05, 0.65 + (i % 3) * 0.45, Math.sin(ang) * 1.05);
      auraSpinGroup.add(st);
    }
  } else if (equipAura === 'aura_sakura') {
    const petalMat = new THREE.MeshBasicMaterial({ color: 0xf472b6, side: THREE.DoubleSide });
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const pt = new THREE.Mesh(new THREE.CircleGeometry(0.1, 5), petalMat);
      pt.position.set(Math.cos(ang) * 1.1, 0.4 + (i % 4) * 0.4, Math.sin(ang) * 1.1);
      pt.rotation.set(i * 0.6, i * 0.9, 0);
      auraSpinGroup.add(pt);
    }
  } else if (equipAura === 'aura_gacha_rainbow') {
    // 🌈 ออร่าสายรุ้งปริซึมเจ็ดสี & คริสตัลหลากสีลอยรอบตัว (Legendary Gachapon)
    const rainbowColors = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    rainbowColors.forEach((rCol, idx) => {
      const rInner = 0.72 + idx * 0.13;
      const rRing = new THREE.Mesh(
        new THREE.RingGeometry(rInner, rInner + 0.1, 36),
        new THREE.MeshBasicMaterial({ color: rCol, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
      );
      rRing.rotation.x = -Math.PI / 2;
      rRing.position.y = 0.04 + idx * 0.005;
      auraSpinGroup.add(rRing);
    });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.12, 0),
        new THREE.MeshBasicMaterial({ color: rainbowColors[i % rainbowColors.length] })
      );
      gem.position.set(Math.cos(ang) * 1.18, 0.45 + (i % 4) * 0.38, Math.sin(ang) * 1.18);
      auraSpinGroup.add(gem);
    }
  } else if (equipAura === 'aura_gacha_snack_orbit') {
    // 🍩 ออร่าโดนัทเคลือบชมพู & ชานมโคจรรอบพุง (Legendary Gachapon)
    const donutDoughMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.6 });
    const pinkIcingMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.3 });
    const chocoIcingMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.35 });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const snack = new THREE.Group();
      if (i % 2 === 0) {
        const dough = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.065, 10, 18), donutDoughMat);
        const icing = new THREE.Mesh(
          new THREE.TorusGeometry(0.14, 0.068, 10, 18),
          i % 4 === 0 ? pinkIcingMat : chocoIcingMat
        );
        icing.position.z = 0.015;
        snack.add(dough, icing);
        snack.rotation.x = 0.65;
        snack.rotation.y = ang;
      } else {
        const miniCup = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.075, 0.24, 12),
          new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.3 })
        );
        const miniStraw = new THREE.Mesh(
          new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6),
          new THREE.MeshBasicMaterial({ color: 0xef4444 })
        );
        miniStraw.position.set(0.02, 0.16, 0);
        snack.add(miniCup, miniStraw);
      }
      snack.position.set(Math.cos(ang) * 1.22, 0.72 + (i % 2) * 0.28, Math.sin(ang) * 1.22);
      auraSpinGroup.add(snack);
    }
  } else if (equipAura === 'aura_gacha_maple_leaves') {
    // 🍁 ออร่าพายุใบเมเปิ้ลสีส้มแดง-ทองหมุนวนรอบตัว (MapleSim Legendary Effect)
    const leafColors = [0xef4444, 0xf97316, 0xfacc15];
    const goldRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.02, 32),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
    );
    goldRing.rotation.x = -Math.PI / 2;
    goldRing.position.y = 0.05;
    auraSpinGroup.add(goldRing);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const leafMat = new THREE.MeshBasicMaterial({
        color: leafColors[i % leafColors.length],
        side: THREE.DoubleSide,
      });
      const leafGroup = new THREE.Group();
      [-0.45, 0, 0.45].forEach((la, li) => {
        const lobe = new THREE.Mesh(new THREE.ConeGeometry(0.065, li === 1 ? 0.22 : 0.17, 4), leafMat);
        lobe.rotation.z = la;
        lobe.scale.set(1, 1, 0.25);
        leafGroup.add(lobe);
      });
      leafGroup.position.set(Math.cos(ang) * 1.15, 0.35 + (i % 4) * 0.42, Math.sin(ang) * 1.15);
      leafGroup.rotation.set(0.35, -ang, 0.25);
      auraSpinGroup.add(leafGroup);
    }
  } else if (equipAura && equipAura !== 'aura_none') {
    buildExtraAura3D(equipAura, auraSpinGroup);
  }
  if (propColors?.aura && auraSpinGroup.children.length > 0) {
    const auraShopItem = SHOP_ITEMS.find((it) => it.id === equipAura);
    applyCustomDyeToGroup(auraSpinGroup, propColors.aura, auraShopItem?.colorHex);
  }

  const isGoldPaladin = equipArmor === 'armor_gold_paladin';
  if (showDumbbells || spectatorProp === 'dumbbell') {
    const dbBarMat = new THREE.MeshStandardMaterial({
      color: isGoldPaladin ? 0xfacc15 : 0x3f3f46,
      metalness: 0.75,
      roughness: 0.25,
    });
    const dbPlateMat = new THREE.MeshStandardMaterial({
      color: isGoldPaladin ? 0xd97706 : 0x18181b,
      metalness: isGoldPaladin ? 0.7 : 0.3,
      roughness: 0.3,
    });
    [armL, armR].forEach((arm) => {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.44, 8), dbBarMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0.18, 0, 0);
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), dbPlateMat);
      p1.rotation.z = Math.PI / 2;
      p1.position.set(0.37, 0, 0);
      const p2 = p1.clone();
      p2.position.set(0.0, 0, 0);
      arm.add(bar, p1, p2);
    });
  } else if (equipArmor === 'armor_snow_dress' && !spectatorProp && equipWeapon === 'weapon_none') {
    // Red apple in right hand when no handheld prop is equipped
    const apple = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 14, 14),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.25 })
    );
    apple.position.set(0.24, 0.08, -0.05);
    armR.add(apple);
  } else if (spectatorProp === 'eat_pizza') {
    const pizzaGroup = new THREE.Group();
    const cheese = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.04, 3),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 })
    );
    const crust = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.05, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })
    );
    crust.position.set(-0.14, 0.01, 0);
    const pep = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    pep.position.set(0.03, 0.01, 0);
    pizzaGroup.add(cheese, crust, pep);
    pizzaGroup.position.set(0.26, 0.12, -0.05);
    pizzaGroup.rotation.z = -0.3;
    armR.add(pizzaGroup);
  } else if (spectatorProp === 'boba_tea') {
    const cupGroup = new THREE.Group();
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.1, 0.36, 14),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.3 })
    );
    const bobaBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.1, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: 0x18181b })
    );
    bobaBase.position.y = -0.13;
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.04, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    lid.position.y = 0.19;
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.28, 8),
      new THREE.MeshStandardMaterial({ color: 0xff4d8d })
    );
    straw.position.set(0.03, 0.28, 0);
    straw.rotation.z = -0.2;
    cupGroup.add(cup, bobaBase, lid, straw);
    cupGroup.position.set(0.24, 0.12, -0.06);
    armR.add(cupGroup);
  }

  const groundPropGroup = new THREE.Group();
  rootGroup.add(groundPropGroup);

  if (spectatorProp === 'picnic_shabu') {
    const mat = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.04, 1.8),
      new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.8 })
    );
    mat.position.set(0.45, -0.12, 0);
    mat.receiveShadow = true;
    const matStripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.045, 1.55),
      new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.8 })
    );
    matStripe.position.set(0.45, -0.12, 0);
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.3, 0.24, 16),
      new THREE.MeshStandardMaterial({ color: 0x3f3f46, metalness: 0.5, roughness: 0.3 })
    );
    pot.position.set(0.95, 0.02, 0);
    pot.castShadow = true;
    const soup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.2 })
    );
    soup.position.set(0.95, 0.13, 0);
    const chopstick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.01, 0.45, 6),
      new THREE.MeshStandardMaterial({ color: 0xd97706 })
    );
    chopstick.rotation.z = -0.9;
    chopstick.position.set(0.24, 0.08, -0.05);
    armR.add(chopstick);
    groundPropGroup.add(mat, matStripe, pot, soup);
  } else if (spectatorProp === 'play_cards') {
    const mat = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.04, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.75 })
    );
    mat.position.set(0.45, -0.12, 0);
    mat.receiveShadow = true;
    groundPropGroup.add(mat);

    const cardWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const cardRed = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    [-0.18, 0, 0.18].forEach((cz, idx) => {
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.14), idx === 1 ? cardRed : cardWhite);
      card.position.set(0.9 + (idx % 2) * 0.08, -0.08 + idx * 0.005, cz);
      card.rotation.y = (idx - 1) * 0.35;
      groundPropGroup.add(card);
    });

    const handCard = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.15), cardWhite);
    handCard.position.set(0.22, 0.12, -0.04);
    handCard.rotation.z = -0.35;
    armR.add(handCard);
  } else if (spectatorProp === 'pullup') {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3f3f46, metalness: 0.6, roughness: 0.3 });
    const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.55, 10), poleMat);
    poleL.position.set(0, 1.22, -1.05);
    poleL.castShadow = true;
    const poleR = poleL.clone();
    poleR.position.set(0, 1.22, 1.05);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.25, 10), poleMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(0, 2.45, 0);
    bar.castShadow = true;
    groundPropGroup.add(poleL, poleR, bar);
  } else if (
    spectatorProp === 'pushup' ||
    spectatorProp === 'situp' ||
    spectatorProp === 'food_roll' ||
    spectatorProp === 'phone_scroll'
  ) {
    const matColor =
      spectatorProp === 'pushup'
        ? 0x38bdf8
        : spectatorProp === 'situp'
          ? 0xa3e635
          : spectatorProp === 'phone_scroll'
            ? 0xc084fc
            : 0xfef08a;
    const mat = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.04, 1.5),
      new THREE.MeshStandardMaterial({ color: matColor, roughness: 0.7 })
    );
    mat.position.set(0.15, -0.1, 0);
    mat.receiveShadow = true;
    groundPropGroup.add(mat);
    if (spectatorProp === 'phone_scroll') {
      const phone = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.26, 0.15),
        new THREE.MeshStandardMaterial({ color: 0x18181b, emissive: 0x38bdf8, emissiveIntensity: 0.45 })
      );
      phone.position.set(0.22, 0.14, -0.05);
      phone.rotation.z = 0.4;
      armR.add(phone);
    }
  } else if (spectatorProp === 'badminton') {
    const racket = new THREE.Group();
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.45, 8),
      new THREE.MeshStandardMaterial({ color: 0x18181b })
    );
    const hoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.022, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    hoop.position.y = 0.36;
    hoop.scale.set(0.85, 1.15, 1);
    racket.add(handle, hoop);
    racket.position.set(0.22, 0.22, 0);
    racket.rotation.z = -0.35;
    armR.add(racket);
  } else if (spectatorProp === 'boxing') {
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 });
    [armL, armR].forEach((arm) => {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), gloveMat);
      glove.position.set(0.12, 0, 0);
      arm.add(glove);
    });
  }

  fallbackGroup.add(legL, legR, armL, armR);

  const powerTransform = buildPowerTransformationParts(
    powerMeta.form,
    faceXOffset,
    Math.abs(powerMeta.netPower)
  );
  headGroup.add(powerTransform.powerHeadGroup, powerTransform.powerFaceGroup);
  bounceGroup.add(powerTransform.powerFx.auraGroup);
  if (!onsenSoakMode) {
    powerTransform.decorateFallbackTorso(bodyMesh);
  }
  if (powerTransform.lockPowerFace) {
    normalEyes.visible = false;
  }

  const parts: CharacterMeshParts = {
    rootGroup,
    bounceGroup,
    riderGroup,
    mountParts,
    bodyMesh,
    legL,
    legR,
    armL,
    armR,
    normalEyes,
    happyFace,
    angryFace,
    glbGroup: null,
    mixer: null,
    rpgBones: null,
    playClip: null,
    isChibiAnimalGlb: false,
    groundPropGroup,
    auraSpinGroup,
    powerFx: powerTransform.powerFx,
    lockPowerFace: powerTransform.lockPowerFace,
    animSpeedMult: powerMeta.animSpeedMult,
    formHeightScale: powerMeta.heightScale,
    extraBellyAdd: powerMeta.extraBellyAdd,
    extraMuscleAdd: powerMeta.extraMuscleAdd,
    onsenSoakMode,
  };

  if (useProceduralOnly) {
    return parts;
  }

  const resolvedAnimMode: CharacterAnimMode =
    animMode ?? (spectatorProp ? 'spectator' : 'idle');
  const animPatterns = resolveRpgAnimPatterns(resolvedAnimMode, spectatorProp);

  // โหมด A: ร่างสัตว์จิบิ 4 ขาแท้ (.glb จาก Kenney / Quaternius) เฉพาะสายสัตว์เท่านั้น!
  if (!isHeroChar && effectiveEquipArmor === 'armor_chibi_animal') {
    const earFallbackGlb: Record<string, string> = {
      corgi: '/models/corgi_pet.glb',
      shiba: '/models/corgi_pet.glb',
      pug: '/models/dog_chibi.glb',
      dog_floppy: '/models/dog_chibi.glb',
      cat: '/models/cat.glb',
      folded_cat: '/models/cat.glb',
      lion: '/models/lion_hero.glb',
      sabretooth: '/models/tiger_hero.glb',
      fox: '/models/fox.glb',
      kitsune: '/models/fox.glb',
      cerberus: '/models/husky_hero.glb',
      bear: '/models/bear.glb',
      panda: '/models/panda_hero.glb',
      pig: '/models/pig.glb',
      bull: '/models/cow_hero.glb',
      triceratops: '/models/cow_hero.glb',
      mammoth: '/models/bear.glb',
      elephant: '/models/bear.glb',
      alpaca: '/models/alpaca_hero.glb',
      unicorn: '/models/alpaca_hero.glb',
      deer: '/models/alpaca_hero.glb',
      capybara: '/models/capybara_hero.glb',
      duck: '/models/duck_hero.glb',
      dodo: '/models/duck_hero.glb',
      pterodactyl: '/models/duck_hero.glb',
      phoenix: '/models/duck_hero.glb',
      griffin: '/models/lion_hero.glb',
      dragon: '/models/lion_hero.glb',
      trex: '/models/frog_hero.glb',
      frog: '/models/frog_hero.glb',
      axolotl: '/models/frog_hero.glb',
      shark: '/models/seal_hero.glb',
      seal: '/models/seal_hero.glb',
      monkey: '/models/monkey_hero.glb',
    };
    const animalGlbUrl =
      SPECIES_GLB_MAP[species] || earFallbackGlb[earStyle] || '/models/bunny.glb';
    loadNormalizedGLB(animalGlbUrl, 1.85, resolvedAnimMode === 'run', animPatterns)
      .then((res) => {
        if (rootGroup.userData.disposed) return;
        fallbackGroup.visible = false;
        riderGroup.add(res.group);
        if (mountParts && !isInitFloorProp) {
          riderGroup.position.set(0, Math.max(0.18, mountParts.saddleY - 0.05), 0);
        }

        if (wingsBackGroup) {
          wingsBackGroup.position.set(-0.26, 1.12, 0);
          wingsBackGroup.scale.setScalar(0.78);
          res.group.add(wingsBackGroup);
        }
        if (hatSlotGroup.children.length > 0) {
          hatSlotGroup.position.set(0.18, 1.56, 0);
          hatSlotGroup.scale.setScalar(0.82);
          res.group.add(hatSlotGroup);
        }
        if (faceSlotGroup.children.length > 0) {
          faceSlotGroup.position.set(0.15, 1.18, 0);
          faceSlotGroup.scale.setScalar(0.92);
          res.group.add(faceSlotGroup);
        }
        if (powerTransform.powerHeadGroup.children.length > 0) {
          powerTransform.powerHeadGroup.position.set(0.18, 1.52, 0);
          powerTransform.powerHeadGroup.scale.setScalar(0.85);
          res.group.add(powerTransform.powerHeadGroup);
        }
        if (powerTransform.powerFaceGroup.children.length > 0) {
          powerTransform.powerFaceGroup.position.set(0.16, 1.18, 0);
          powerTransform.powerFaceGroup.scale.setScalar(0.9);
          res.group.add(powerTransform.powerFaceGroup);
        }

        parts.glbGroup = res.group;
        parts.mixer = res.mixer;
        parts.playClip = res.playClip;
        parts.isChibiAnimalGlb = true;
        applyCharacterBellyScale(parts, bellyScale, muscleScale);
      })
      .catch(() => {
        // หากโหลดไฟล์ไม่สำเร็จ ใช้ร่าง Procedural สำรองอัตโนมัติ
      });
  } else {
    // โหมด B: ตัวละครลำตัวทรงกลมตุ้ยนุ้ย (Plush Round Mochi Body) สวมเสื้อ & กางเกง/กระโปรง + หัวสัตว์หรือหัวดิสนีย์จิบิ
    const useHeroDefaultOutfitColors =
      isHeroChar && effectiveEquipArmor === (breedMeta.defaultArmor || 'armor_none');
    const rig = buildChubbyPlushOutfitRig({
      equipArmor: effectiveEquipArmor,
      furColor: effectiveColorHex,
      animPatterns,
      animTimeOffset: animSeed * 0.37,
      customShirtHex:
        propColors?.shirt || (useHeroDefaultOutfitColors ? breedMeta.defaultShirtHex : undefined),
      customPantsHex:
        propColors?.pants || (useHeroDefaultOutfitColors ? breedMeta.defaultPantsHex : undefined),
      onsenTowelWrap: Boolean(onsenSoakMode && isHeroChar),
    });

    fallbackGroup.visible = false;
    riderGroup.add(rig.group);
    if (!onsenSoakMode) {
      powerTransform.decoratePlushTorso(rig.torsoVisualGroup, rig.torsoBone);
    }
    if (mountParts && !isInitFloorProp) {
      rig.legLeftBone.rotation.set(-0.92, 0.2, 0.36);
      rig.legRightBone.rotation.set(-0.92, -0.2, -0.36);
    }

    // 1. สวมหัวสัตว์รูปทรงเฉพาะแต่ละสายพันธุ์ + หมวกแฟชั่น + แว่น ลงบนกระดูก head
    headGroup.position.set(0, 0.43, 0.02);
    headGroup.rotation.set(0, -Math.PI / 2, 0);
    headGroup.scale.setScalar(0.9);
    rig.headBone.add(headGroup);

    // 2. ติดกระเป๋าเป้ / เสื่อโยคะ / โบว์พาสเทล / ปีก ด้านหลังลำตัวกลม (ขยับเข้า-ออกตามพุงอัตโนมัติ)
    let backSlotObj: THREE.Object3D | null = null;
    if (wingsBackGroup) {
      wingsBackGroup.position.set(0, 0.45, -0.44);
      wingsBackGroup.rotation.set(0, -Math.PI / 2, 0);
      wingsBackGroup.scale.setScalar(0.86);
      rig.torsoBone.add(wingsBackGroup);
      backSlotObj = wingsBackGroup;
    }

    // 3. ติดหางประจำสายพันธุ์ลงด้านหลังกางเกง/กระโปรงช่วงก้นกลมๆ
    let tailSlotObj: THREE.Object3D | null = null;
    if (tailAttachObj) {
      const tailRigWrapper = new THREE.Group();
      tailRigWrapper.position.set(0, 0.08, -0.5);
      tailRigWrapper.rotation.set(0, -Math.PI / 2, 0);
      tailRigWrapper.scale.setScalar(0.84);
      tailAttachObj.position.set(0, 0, 0);
      tailRigWrapper.add(tailAttachObj);
      rig.torsoBone.add(tailRigWrapper);
      tailSlotObj = tailRigWrapper;
    }

    // 4. ย้ายของถือเล่นไลฟ์สไตล์ & กองเชียร์ เข้าสู่อุ้งมือสัตว์กลมของแขนขวา (-0.36) และแขนซ้าย (+0.36)
    if (armR.children.length > 0) {
      const toMoveR = [...armR.children];
      const propHolderR = new THREE.Group();
      propHolderR.position.set(-0.36, 0.0, 0.04);
      propHolderR.rotation.set(0, -Math.PI / 2, 0);
      propHolderR.scale.setScalar(0.9);
      toMoveR.forEach((ch) => {
        ch.position.multiplyScalar(0.18);
        propHolderR.add(ch);
      });
      rig.armRightBone.add(propHolderR);
    }

    if (armL.children.length > 0) {
      const toMoveL = [...armL.children];
      const propHolderL = new THREE.Group();
      propHolderL.position.set(0.36, 0.0, 0.04);
      propHolderL.rotation.set(0, -Math.PI / 2, 0);
      propHolderL.scale.setScalar(0.9);
      toMoveL.forEach((ch) => {
        ch.position.multiplyScalar(0.18);
        propHolderL.add(ch);
      });
      rig.armLeftBone.add(propHolderL);
    }

    parts.glbGroup = rig.group;
    parts.mixer = rig.mixer;
    parts.playClip = rig.playClip;
    parts.rpgBones = {
      torsoBone: rig.torsoBone,
      torsoVisualGroup: rig.torsoVisualGroup,
      headBone: rig.headBone,
      armLeftBone: rig.armLeftBone,
      armRightBone: rig.armRightBone,
      legLeftBone: rig.legLeftBone,
      legRightBone: rig.legRightBone,
      backSlotObj,
      tailSlotObj,
      bellyBulge: null,
    };
    applyCharacterBellyScale(parts, bellyScale, muscleScale);
  }

  return parts;
}

export function setCharacterExpression(
  parts: Pick<CharacterMeshParts, 'normalEyes' | 'happyFace' | 'angryFace'> & {
    lockPowerFace?: boolean;
    charParts?: CharacterMeshParts;
  },
  mood: 'normal' | 'happy' | 'angry'
) {
  const locked = Boolean(parts.lockPowerFace ?? parts.charParts?.lockPowerFace);
  if (locked && mood === 'normal') {
    parts.normalEyes.visible = false;
    parts.happyFace.visible = false;
    parts.angryFace.visible = false;
    return;
  }
  parts.normalEyes.visible = mood !== 'happy' && !locked;
  parts.happyFace.visible = mood === 'happy';
  parts.angryFace.visible = mood === 'angry';
}

function animatePowerTransformFx(pfx: PowerFxRefs, elapsed: number, idx: number) {
  if (pfx.form === 'warm_up') {
    pfx.auraGroup.rotation.y = elapsed * 2.1;
    pfx.flames.forEach((fl, i) => {
      const pulse = 0.8 + Math.sin(elapsed * 9 + i * 1.4) * 0.25;
      fl.scale.set(pulse, pulse * 1.15, pulse);
      fl.position.y = 0.22 + ((elapsed * 1.6 + i * 0.25) % 0.65);
    });
  } else if (pfx.form === 'fire_boost') {
    pfx.flames.forEach((fl, i) => {
      const ang = (i / pfx.flames.length) * Math.PI * 2 + elapsed * 3.2;
      const rad = 0.94 + Math.sin(elapsed * 11 + i) * 0.08;
      fl.position.x = Math.cos(ang) * rad;
      fl.position.z = Math.sin(ang) * rad;
      fl.rotation.y = -ang;
      const sy = 0.85 + Math.abs(Math.sin(elapsed * 14 + i * 1.3)) * 0.55;
      fl.scale.set(0.78, sy, 1.25);
    });
    pfx.jetFlames.forEach((jf, ji) => {
      const blast = 0.82 + Math.abs(Math.sin(elapsed * 24 + ji * 1.9)) * 0.48;
      jf.scale.set(1, blast, 1);
    });
    pfx.groundRings.forEach((r, ri) => {
      const sc = 1 + Math.sin(elapsed * 7 + ri * 1.5) * 0.08;
      r.scale.set(sc, sc, 1);
    });
  } else if (pfx.form === 'super_saiyan') {
    // Surging Golden Super Saiyan Ki Blades + Crackling Lightning + Levitating Stones!
    pfx.flames.forEach((blade, i) => {
      const isInner = i % 2 === 0;
      const ang =
        (i / pfx.flames.length) * Math.PI * 2 + elapsed * (isInner ? 2.4 : -1.8);
      const rad = (isInner ? 0.86 : 1.14) + Math.sin(elapsed * 16 + i) * 0.06;
      blade.position.x = Math.cos(ang) * rad;
      blade.position.z = Math.sin(ang) * rad;
      blade.rotation.y = -ang;
      const surge = 0.82 + Math.abs(Math.sin(elapsed * 18 + i * 1.15)) * 0.48;
      blade.scale.set(0.55, surge, 1.35);
    });

    pfx.groundRings.forEach((r, ri) => {
      const wave = ((elapsed * 1.8 + ri * 0.5) % 1);
      const sc = 0.85 + wave * 0.65;
      r.scale.set(sc, sc, 1);
      const rMat = r.material as THREE.MeshBasicMaterial;
      rMat.opacity = (1 - wave) * 0.85;
    });

    pfx.lightningBolts.forEach((bolt, bi) => {
      const flash = Math.sin(elapsed * 29 + bi * 2.7 + idx) > 0.15;
      bolt.visible = flash;
      if (flash) {
        const snapAng = elapsed * 6.5 + bi * ((Math.PI * 2) / pfx.lightningBolts.length);
        bolt.position.x = Math.cos(snapAng) * 1.05;
        bolt.position.z = Math.sin(snapAng) * 1.05;
        bolt.position.y = 0.55 + ((bi * 0.43 + elapsed * 2.2) % 1.65);
        bolt.rotation.y = snapAng * 2;
        bolt.rotation.z = Math.sin(elapsed * 35 + bi) * 0.55;
      }
    });

    pfx.floatingRocks.forEach((stone, rk) => {
      const orbit = elapsed * 1.35 + (rk / pfx.floatingRocks.length) * Math.PI * 2;
      const lift = ((elapsed * 0.65 + rk * 0.22) % 1);
      stone.position.set(
        Math.cos(orbit) * (1.28 + lift * 0.25),
        0.2 + lift * 2.1,
        Math.sin(orbit) * (1.28 + lift * 0.25)
      );
      stone.rotation.x = elapsed * 3 + rk;
      stone.rotation.y = elapsed * 2.4 + rk;
      const sc = Math.sin(lift * Math.PI);
      stone.scale.setScalar(Math.max(0.2, sc * 1.15));
    });
  } else if (pfx.form === 'stuffed' || pfx.form === 'food_coma') {
    if (pfx.snackOrbitGroup) {
      pfx.snackOrbitGroup.rotation.y = elapsed * 1.4;
    }
    pfx.zzzSprites.forEach((sp, zi) => {
      const cycle = (elapsed * 0.5 + zi * 0.5) % 1;
      sp.position.y = 2.0 + cycle * 1.0;
      sp.material.opacity = Math.sin(cycle * Math.PI) * 0.85;
    });
    pfx.groundRings.forEach((r) => {
      const sc = 1 + Math.sin(elapsed * 2.2) * 0.07;
      r.scale.set(sc, sc, 1);
    });
  } else if (pfx.form === 'kabigon') {
    if (pfx.snackOrbitGroup) {
      pfx.snackOrbitGroup.rotation.y = elapsed * 1.15;
    }
    pfx.zzzSprites.forEach((sp, zi) => {
      const cycle = (elapsed * 0.55 + zi * 0.22) % 1;
      sp.position.y = 2.15 + cycle * 1.45;
      sp.position.x = 0.25 + Math.sin(elapsed * 2.2 + zi) * 0.24;
      sp.position.z = 0.28 + cycle * 0.38;
      const s = (0.38 + cycle * 0.52) * (1 - cycle * 0.2);
      sp.scale.set(s, s, 1);
      sp.material.opacity = Math.sin(cycle * Math.PI) * 0.95;
    });
    pfx.groundRings.forEach((r, ri) => {
      const sc = 1 + Math.sin(elapsed * 2.4 + ri * 0.8) * 0.1;
      r.scale.set(sc, sc, 1);
    });
  } else if (pfx.form === 'majin_buu') {
    if (pfx.buuAntennaTip) {
      pfx.buuAntennaTip.rotation.z = Math.sin(elapsed * 6.5 + idx) * 0.28;
      pfx.buuAntennaTip.rotation.x = Math.cos(elapsed * 5.2 + idx) * 0.18;
    }
    if (pfx.snackOrbitGroup) {
      pfx.snackOrbitGroup.rotation.y = -elapsed * 1.85;
    }
    pfx.steamPuffs.forEach((puff, si) => {
      const side = si % 2 === 0 ? -1 : 1;
      const burst = (elapsed * 1.6 + si * 0.28) % 1;
      puff.position.set(
        -0.05 - burst * 0.2,
        1.85 + burst * 0.95,
        side * (0.55 + burst * 0.65)
      );
      const sc = Math.sin(burst * Math.PI) * 1.35;
      puff.scale.setScalar(Math.max(0.05, sc));
    });
    pfx.groundRings.forEach((r) => {
      const sc = 1 + Math.sin(elapsed * 4.5) * 0.1;
      r.scale.set(sc, sc, 1);
    });
  }
}

export function syncCharacterMountPose(
  c: CharacterMeshParts & { charParts?: CharacterMeshParts },
  elapsed: number,
  idx: number,
  isMoving: boolean,
  isFloorActivity = false
) {
  const mp = c.mountParts ?? c.charParts?.mountParts ?? null;
  const rg = c.riderGroup ?? c.charParts?.riderGroup ?? null;
  if (!mp || !rg) {
    if (rg) rg.position.set(0, 0, 0);
    return;
  }

  if (isFloorActivity) {
    mp.mountGroup.position.set(-1.45, 0, -1.25);
    animateMountFrame(mp, elapsed, idx, false);
    rg.position.set(0, 0, 0);
    return;
  }

  mp.mountGroup.position.set(0, 0, 0);
  const hopY = animateMountFrame(mp, elapsed, idx, isMoving);
  const isAnimal4Leg = Boolean(c.isChibiAnimalGlb ?? c.charParts?.isChibiAnimalGlb);
  const baseSeatOffset = isAnimal4Leg ? 0.05 : 0.34;
  c.bounceGroup.position.y *= 0.22;
  c.bounceGroup.rotation.set(0, 0, 0);
  rg.position.set(0, Math.max(0.16, mp.saddleY - baseSeatOffset) + hopY, 0);

  const bones = c.rpgBones ?? c.charParts?.rpgBones ?? null;
  if (bones && !isAnimal4Leg) {
    const { legLeftBone, legRightBone } = bones;
    const kick = Math.sin(elapsed * (isMoving ? 7.5 : 3.2) + idx) * 0.08;
    if (legLeftBone) legLeftBone.rotation.set(-0.92 + kick, 0.2, 0.36);
    if (legRightBone) legRightBone.rotation.set(-0.92 - kick, -0.2, -0.36);
  } else if (!c.mixer) {
    c.legL.rotation.set(0.32, 0, -0.85);
    c.legR.rotation.set(-0.32, 0, -0.85);
  }
}

export function animateCharacterMotion(
  c: CharacterMeshParts & {
    isSpectator: boolean;
    isInFoodStall?: boolean;
    workoutType: string;
    muscleScale?: number;
    charParts?: CharacterMeshParts;
  },
  elapsed: number,
  idx: number,
  bellyScale: number
) {
  const auraGrp = c.auraSpinGroup ?? c.charParts?.auraSpinGroup;
  if (auraGrp) {
    auraGrp.rotation.y = elapsed * 1.45;
  }
  const pfx = c.powerFx ?? c.charParts?.powerFx;
  if (pfx && pfx.form !== 'neutral') {
    animatePowerTransformFx(pfx, elapsed, idx);
  }

  const useActivityAnim = c.isSpectator || Boolean(c.isInFoodStall);
  const isFloorActivity =
    useActivityAnim &&
    [
      'pushup',
      'situp',
      'food_roll',
      'phone_scroll',
      'picnic_shabu',
      'play_cards',
      'pullup',
    ].includes(c.workoutType);
  // เมื่อโมเดล .glb โหลดเสร็จแล้ว ใช้ Skeletal Animation ผสานกับท่าออกกำลังกาย/กินของแต่ละกิจกรรมแบบเต็มตัว
  if (c.mixer) {
    const t = elapsed * 5 + idx * 0.9;
    c.bounceGroup.rotation.set(0, 0, 0);
    c.bounceGroup.position.set(0, 0, 0);

    const bones = c.rpgBones ?? c.charParts?.rpgBones ?? null;
    const isAnimal4Leg = Boolean(c.isChibiAnimalGlb ?? c.charParts?.isChibiAnimalGlb);

    if (useActivityAnim) {
      if (bones && !isAnimal4Leg) {
        const { torsoBone, headBone, armLeftBone, armRightBone, legLeftBone, legRightBone } = bones;
        // รีเซ็ตขาในกิจกรรมที่ใช้ฐาน idle (เพราะคลิป idle ไม่มีแทร็กหมุนขา)
        const usesIdleBase =
          c.workoutType === 'dumbbell' ||
          c.workoutType === 'squat' ||
          c.workoutType === 'pullup' ||
          c.workoutType === 'pushup' ||
          c.workoutType === 'situp' ||
          c.workoutType === 'food_roll' ||
          c.workoutType === 'boxing' ||
          c.workoutType === 'badminton' ||
          c.workoutType === 'eat_pizza' ||
          c.workoutType === 'boba_tea';
        if (usesIdleBase) {
          if (legLeftBone) legLeftBone.rotation.set(0, 0, 0);
          if (legRightBone) legRightBone.rotation.set(0, 0, 0);
        }

        if (c.workoutType === 'dumbbell') {
          // 🏋️ ยกดัมเบลปั๊มกล้าม: พับศอกยกดัมเบลสองข้างขึ้น-ลงพร้อมยืดอก
          const curl = (Math.sin(t * 0.95) + 1) * 0.5;
          c.bounceGroup.position.y = curl * 0.06;
          if (torsoBone) torsoBone.rotation.set(-curl * 0.1, 0, 0);
          if (headBone) headBone.rotation.set(-curl * 0.1, 0, 0);
          if (armLeftBone) armLeftBone.rotation.set(0, -0.85 - curl * 0.35, -0.45 + curl * 1.15);
          if (armRightBone) armRightBone.rotation.set(0, 0.85 + curl * 0.35, 0.45 - curl * 1.15);
        } else if (c.workoutType === 'squat') {
          // 🦵 สควอทปั้นก้น: ย่อเข่าทิ้งสะโพกลง โน้มตัวหน้า ยื่นแขนสองข้างทรงตัว
          const squat = (Math.sin(t * 0.8) + 1) * 0.5;
          c.bounceGroup.position.y = -squat * 0.24;
          if (torsoBone) torsoBone.rotation.set(squat * 0.34, 0, 0);
          if (headBone) headBone.rotation.set(-squat * 0.28, 0, 0);
          if (legLeftBone) legLeftBone.rotation.set(-squat * 0.65, 0, squat * 0.12);
          if (legRightBone) legRightBone.rotation.set(-squat * 0.65, 0, -squat * 0.12);
          if (armLeftBone) armLeftBone.rotation.set(0, -squat * 1.12, -0.65 + squat * 0.65);
          if (armRightBone) armRightBone.rotation.set(0, squat * 1.12, 0.65 - squat * 0.65);
        } else if (c.workoutType === 'pullup') {
          // 🤸‍♂️ ดึงข้อบาร์เดี่ยว: ชูสองแขนจับบาร์ด้านบน ดึงตัวลอยขึ้นจนคางแตะบาร์
          const pull = (Math.sin(t * 0.78) + 1) * 0.5;
          c.bounceGroup.position.y = 0.26 + pull * 0.44;
          if (torsoBone) torsoBone.rotation.set(-0.08 * pull, 0, 0);
          if (headBone) headBone.rotation.set(-0.2 + pull * 0.15, 0, 0);
          if (armLeftBone) armLeftBone.rotation.set(0, -0.15, 1.32 - pull * 0.42);
          if (armRightBone) armRightBone.rotation.set(0, 0.15, -1.32 + pull * 0.42);
          if (legLeftBone) legLeftBone.rotation.set(0.28 + Math.sin(t * 1.5) * 0.08, 0, 0);
          if (legRightBone) legRightBone.rotation.set(0.28 - Math.sin(t * 1.5) * 0.08, 0, 0);
        } else if (c.workoutType === 'pushup') {
          // 💪 วิดพื้น: นอนคว่ำแพลงก์ขนานเสื่อ ดันตัวขึ้น-ลง เงยหน้ามองตรง
          const push = (Math.sin(t * 0.95) + 1) * 0.5;
          c.bounceGroup.rotation.z = -Math.PI / 2 + push * 0.16;
          c.bounceGroup.position.set(-0.55, 0.36 + push * 0.22, 0);
          if (torsoBone) torsoBone.rotation.set(0, 0, 0);
          if (headBone) headBone.rotation.set(-0.48, 0, 0);
          if (armLeftBone) armLeftBone.rotation.set(0, -1.12, -0.22 + (1 - push) * 0.52);
          if (armRightBone) armRightBone.rotation.set(0, 1.12, 0.22 - (1 - push) * 0.52);
        } else if (c.workoutType === 'situp') {
          // 🧘‍♂️ ซิทอัพปั้นซิกแพค: นอนหงายชันเข่าบนเสื่อแล้วซิทอัพพับตัวขึ้นมาแตะเข่า
          const sit = (Math.sin(t * 0.85) + 1) * 0.5;
          c.bounceGroup.rotation.z = 1.36 - sit * 1.05;
          c.bounceGroup.position.set(0.45 - sit * 0.22, 0.38 - sit * 0.14, 0);
          if (torsoBone) torsoBone.rotation.set(sit * 0.25, 0, 0);
          if (headBone) headBone.rotation.set(0.26, 0, 0);
          if (legLeftBone) legLeftBone.rotation.set(-0.85 + sit * 0.25, 0, 0);
          if (legRightBone) legRightBone.rotation.set(-0.85 + sit * 0.25, 0, 0);
          if (armLeftBone) armLeftBone.rotation.set(0, -1.05, 0.15);
          if (armRightBone) armRightBone.rotation.set(0, 1.05, -0.15);
        } else if (c.workoutType === 'food_roll') {
          // 😴 นอนกลิ้งพุงป่อง: นอนหงายแผ่หลาบนเสื่อแล้วกลิ้งซ้าย-ขวาลูบพุงชิลๆ
          const roll = Math.sin(t * 0.65);
          c.bounceGroup.position.set(0.65, 0.44, roll * 0.38);
          c.bounceGroup.rotation.set(roll * 0.95, 0, Math.PI / 2);
          if (torsoBone) torsoBone.rotation.set(0, 0, 0);
          if (headBone) headBone.rotation.set(0.12, roll * 0.25, 0);
          if (armLeftBone) armLeftBone.rotation.set(0, -0.4, 0.35 + roll * 0.25);
          if (armRightBone) armRightBone.rotation.set(0, 0.4, -0.35 + roll * 0.25);
          if (legLeftBone) legLeftBone.rotation.set(-0.2, 0, 0.18);
          if (legRightBone) legRightBone.rotation.set(-0.2, 0, -0.18);
        } else if (c.workoutType === 'phone_scroll') {
          // 📱 นอน/นั่งไถมือถือสั่งของกิน: นั่งเอนหลังบนเสื่อ ยกมือถือส่องหน้า กระดิกเท้าชิลๆ
          const swipe = Math.sin(t * 1.6);
          c.bounceGroup.position.set(-0.08, 0.04, 0);
          if (torsoBone) torsoBone.rotation.set(-0.14, 0, 0);
          if (headBone) headBone.rotation.set(0.18 + Math.sin(t * 0.8) * 0.05, swipe * 0.08, 0);
          if (armRightBone) armRightBone.rotation.set(0, 1.08, -0.15 + swipe * 0.12);
          if (armLeftBone) armLeftBone.rotation.set(0, -0.35, -0.65);
          if (legLeftBone) legLeftBone.rotation.set(-1.25 + Math.sin(t * 1.2) * 0.12, 0, 0);
          if (legRightBone) legRightBone.rotation.set(-1.25 - Math.sin(t * 1.2) * 0.12, 0, 0);
        } else if (c.workoutType === 'picnic_shabu') {
          // 🍲 นั่งปิกนิกกินชาบู: นั่งบนเสื่อ คีบตะเกียบจุ่มหม้อไฟด้านหน้าแล้วคีบเข้าปากเคี้ยวตุ้ยๆ
          const dip = (Math.sin(t * 0.85) + 1) * 0.5;
          c.bounceGroup.position.set(-0.05, 0.04, 0);
          if (torsoBone) torsoBone.rotation.set((1 - dip) * 0.22 - dip * 0.04, 0, 0);
          if (armRightBone) armRightBone.rotation.set(0, 1.05 + dip * 0.22, 0.25 - dip * 0.72);
          if (armLeftBone) armLeftBone.rotation.set(0, -0.55, -0.55);
          if (headBone) {
            const chew = dip > 0.6 ? Math.sin(t * 3.8) * 0.08 : 0;
            headBone.rotation.set((1 - dip) * 0.18 + chew, 0, 0);
          }
        } else if (c.workoutType === 'play_cards') {
          // 🃏 ตั้งวงเล่นไพ่: นั่งล้อมวงเหล่ไพ่ซ้าย-ขวา แล้วจั่วตบไพ่ลงเสื่อ
          const slap = Math.max(0, Math.sin(t * 0.9));
          c.bounceGroup.position.set(-0.05, 0.04, 0);
          if (torsoBone) torsoBone.rotation.set(slap * 0.24, Math.sin(t * 0.55) * 0.15, 0);
          if (headBone) headBone.rotation.set(0.16, Math.sin(t * 0.75) * 0.28, 0);
          if (armRightBone) armRightBone.rotation.set(0, 0.95 + slap * 0.25, -0.35 + slap * 0.65);
          if (armLeftBone) armLeftBone.rotation.set(0, -0.85, -0.25);
        } else if (c.workoutType === 'eat_pizza' || c.workoutType === 'boba_tea') {
          // 🍕 กินพิซซ่า / 🧋 ดูดชานมไข่มุก: ยกพิซซ่า/แก้วชานมขึ้นงับ/ดูดเป็นจังหวะพร้อมโยกตัวฟินๆ
          const bite = (Math.sin(t * 0.85) + 1) * 0.5;
          c.bounceGroup.position.y = Math.abs(Math.sin(t * 0.85)) * 0.05;
          if (torsoBone) torsoBone.rotation.set(0, 0, Math.sin(t * 0.45) * 0.06);
          if (armRightBone) armRightBone.rotation.set(0, 0.95 + bite * 0.35, 0.35 - bite * 0.78);
          if (headBone) {
            const chew = bite > 0.65 ? Math.sin(t * 4.2) * 0.07 : 0;
            headBone.rotation.set(bite * 0.14 + chew, 0, 0);
          }
        } else if (c.workoutType === 'boxing') {
          // 🥊 ชกลมคาร์ดิโอ: แย็บหมัดซ้าย-ขวาสลับกันเร็วๆ พร้อมบิดหัวไหล่และฟุตเวิร์ค
          const jabL = Math.max(0, Math.sin(t * 1.7));
          const jabR = Math.max(0, -Math.sin(t * 1.7));
          c.bounceGroup.position.y = Math.abs(Math.sin(t * 1.7)) * 0.12;
          if (torsoBone) torsoBone.rotation.set(0.08, (jabR - jabL) * 0.38, 0);
          if (armLeftBone) armLeftBone.rotation.set(0, -0.85 - jabL * 0.55, -0.15 + jabL * 0.28);
          if (armRightBone) armRightBone.rotation.set(0, 0.85 + jabR * 0.55, 0.15 - jabR * 0.28);
          if (legLeftBone) legLeftBone.rotation.set(-0.22 + jabL * 0.18, 0, 0);
          if (legRightBone) legRightBone.rotation.set(0.22 - jabR * 0.18, 0, 0);
        } else if (c.workoutType === 'badminton') {
          // 🏸 ซ้อมตีแบด: กระโดดสปลิตสเต็ป เงื้อไม้แบดขึ้นเหนือหัวแล้วตบลูกหน้าเน็ต
          const swing = Math.sin(t * 1.15);
          c.bounceGroup.position.y = Math.abs(swing) * 0.18;
          if (torsoBone) torsoBone.rotation.set(swing * 0.15, -swing * 0.32, 0);
          if (armRightBone) {
            armRightBone.rotation.set(0, 0.55 + Math.max(0, swing) * 0.65, -0.85 + swing * 0.85);
          }
          if (armLeftBone) armLeftBone.rotation.set(0, -0.55, 0.25 - swing * 0.2);
          if (legLeftBone) legLeftBone.rotation.set(-swing * 0.28, 0, 0);
          if (legRightBone) legRightBone.rotation.set(swing * 0.28, 0, 0);
        } else if (c.workoutType === 'jumping_jacks') {
          const jump = Math.max(0, Math.sin(t));
          c.bounceGroup.position.y = jump * 0.28;
          if (armLeftBone) armLeftBone.rotation.set(0, 0, -0.55 + jump * 1.75);
          if (armRightBone) armRightBone.rotation.set(0, 0, 0.55 - jump * 1.75);
        } else {
          // 📣 เชียร์สุดใจข้างสนาม: ชูสองแขนโบกเชียร์กระโดดดุ๊กดิ๊ก
          const wave = Math.sin(t * 1.3);
          c.bounceGroup.position.y = Math.abs(wave) * 0.14;
          if (armLeftBone) armLeftBone.rotation.set(0, -0.35, 0.85 + wave * 0.38);
          if (armRightBone) armRightBone.rotation.set(0, 0.35, -0.85 - wave * 0.38);
        }
      } else {
        // โหมดร่างสัตว์จิบิ 4 ขาธรรมชาติ (armor_chibi_animal)
        if (c.workoutType === 'pullup') {
          const pull = (Math.sin(t * 0.78) + 1) * 0.5;
          c.bounceGroup.position.y = 0.42 + pull * 0.45;
        } else if (c.workoutType === 'pushup') {
          const push = (Math.sin(t * 0.95) + 1) * 0.5;
          c.bounceGroup.position.y = push * 0.18;
          c.bounceGroup.rotation.z = (push - 0.5) * 0.22;
        } else if (c.workoutType === 'situp') {
          const sit = (Math.sin(t * 0.85) + 1) * 0.5;
          c.bounceGroup.rotation.z = 0.75 - sit * 0.75;
          c.bounceGroup.position.y = 0.15;
        } else if (c.workoutType === 'food_roll') {
          const roll = Math.sin(t * 0.65);
          c.bounceGroup.position.set(0.25, 0.32, roll * 0.36);
          c.bounceGroup.rotation.x = roll * 0.95;
        } else if (c.workoutType === 'squat') {
          const squat = (Math.sin(t * 0.8) + 1) * 0.5;
          c.bounceGroup.position.y = -squat * 0.16;
        } else if (
          c.workoutType === 'cheer' ||
          c.workoutType === 'boxing' ||
          c.workoutType === 'badminton' ||
          c.workoutType === 'jumping_jacks'
        ) {
          c.bounceGroup.position.y = Math.abs(Math.sin(t * 1.2)) * 0.18;
        }
      }
    }
    applyCharacterBellyScale(c, bellyScale, c.muscleScale ?? 1);
    syncCharacterMountPose(c, elapsed, idx, !useActivityAnim || c.workoutType === 'jog', isFloorActivity);
    return;
  }

  if (useActivityAnim) {
    const t = elapsed * 5 + idx * 0.9;
    if (c.workoutType === 'jumping_jacks') {
      const jump = Math.max(0, Math.sin(t));
      c.bounceGroup.position.y = jump * 0.45;
      c.armL.position.y = 1.15 + jump * 0.65;
      c.armR.position.y = 1.15 + jump * 0.65;
      c.legL.rotation.x = jump * 0.4;
      c.legR.rotation.x = -jump * 0.4;
    } else if (c.workoutType === 'squat') {
      const squat = (Math.sin(t * 0.75) + 1) * 0.5;
      c.bounceGroup.position.y = -squat * 0.16;
      c.bodyMesh.scale.set(bellyScale * (1 + squat * 0.1), 1 - squat * 0.15, bellyScale * (1 + squat * 0.1));
      c.armL.position.x = squat * 0.35;
      c.armR.position.x = squat * 0.35;
    } else if (c.workoutType === 'dumbbell') {
      const curl = (Math.sin(t * 0.9) + 1) * 0.5;
      c.bounceGroup.position.y = Math.abs(Math.sin(t * 0.45)) * 0.08;
      c.armL.position.y = 1.05 + curl * 0.55;
      c.armR.position.y = 1.05 + curl * 0.55;
      c.armL.position.x = 0.25;
      c.armR.position.x = 0.25;
    } else if (c.workoutType === 'jog') {
      const speed = 9.0 + idx * 0.3;
      c.bounceGroup.position.y = Math.abs(Math.sin(elapsed * speed)) * 0.2;
      c.legL.rotation.z = Math.sin(elapsed * speed) * 0.6;
      c.legR.rotation.z = -Math.sin(elapsed * speed) * 0.6;
      c.armL.position.x = Math.sin(elapsed * speed) * 0.22;
      c.armR.position.x = -Math.sin(elapsed * speed) * 0.22;
    } else if (c.workoutType === 'pullup') {
      const pull = (Math.sin(t * 0.75) + 1) * 0.5;
      c.bounceGroup.position.y = 0.28 + pull * 0.55;
      c.armL.position.set(0, 2.15 - pull * 0.45, -0.68);
      c.armR.position.set(0, 2.15 - pull * 0.45, 0.68);
      c.legL.rotation.z = -0.25;
      c.legR.rotation.z = -0.25;
    } else if (c.workoutType === 'pushup') {
      const push = (Math.sin(t * 0.9) + 1) * 0.5;
      c.bounceGroup.rotation.z = -Math.PI / 2;
      c.bounceGroup.position.set(0.85, 0.66 + push * 0.16, 0);
      c.armL.position.set(-0.45 - push * 0.15, 1.35, -0.58);
      c.armR.position.set(-0.45 - push * 0.15, 1.35, 0.58);
    } else if (c.workoutType === 'badminton') {
      const swing = Math.sin(t * 1.1);
      c.bounceGroup.position.y = Math.abs(Math.sin(t * 0.9)) * 0.22;
      c.armR.position.set(0.2 + swing * 0.25, 1.35 + Math.abs(swing) * 0.35, 0.72);
      c.armR.rotation.z = swing * 0.7;
      c.armL.position.set(0, 1.15, -0.78);
    } else if (c.workoutType === 'boxing') {
      const jabL = Math.max(0, Math.sin(t * 1.6));
      const jabR = Math.max(0, -Math.sin(t * 1.6));
      c.bounceGroup.position.y = Math.abs(Math.sin(t * 1.2)) * 0.14;
      c.armL.position.set(0.25 + jabL * 0.55, 1.25, -0.62);
      c.armR.position.set(0.25 + jabR * 0.55, 1.25, 0.62);
    } else if (c.workoutType === 'phone_scroll') {
      c.bounceGroup.rotation.z = 1.48;
      c.bounceGroup.position.set(0.55, 0.54, 0);
      c.legL.position.set(0.2, 0.2, -0.25);
      c.legR.position.set(0.2, 0.2, 0.25);
      c.legL.rotation.z = -0.9;
      c.legR.rotation.z = -0.9;
      c.armR.position.set(0.55, 1.55 + Math.sin(t * 1.5) * 0.04, 0.38);
      c.armL.position.set(0.1, 1.1, -0.68);
    } else if (c.workoutType === 'situp') {
      const sit = (Math.sin(t * 0.85) + 1) * 0.5;
      c.bounceGroup.rotation.z = 1.48 - sit * 1.15;
      c.bounceGroup.position.set(0.45 - sit * 0.25, 0.52 - sit * 0.35, 0);
      c.legL.position.set(0.25, 0.2, -0.25);
      c.legR.position.set(0.25, 0.2, 0.25);
      c.legL.rotation.z = -1.1;
      c.legR.rotation.z = -1.1;
      c.armL.position.set(0.25, 1.45, -0.58);
      c.armR.position.set(0.25, 1.45, 0.58);
    } else if (c.workoutType === 'food_roll') {
      const roll = Math.sin(t * 0.65);
      c.bounceGroup.rotation.z = Math.PI / 2;
      c.bounceGroup.rotation.x = roll * 1.25;
      c.bounceGroup.position.set(0.75, 0.65, roll * 0.38);
      c.bodyMesh.scale.set(bellyScale * 1.15, 1.0, bellyScale * 1.15);
    } else if (c.workoutType === 'picnic_shabu' || c.workoutType === 'play_cards') {
      const eat = (Math.sin(t * 0.8) + 1) * 0.5;
      c.bounceGroup.position.y = -0.3 + Math.sin(t * 0.8) * 0.03;
      c.legL.position.set(0.35, 0.25, -0.25);
      c.legR.position.set(0.35, 0.25, 0.25);
      c.legL.rotation.z = Math.PI / 2;
      c.legR.rotation.z = Math.PI / 2;
      c.armR.position.set(0.35, 1.15 + eat * 0.35, 0.45);
      c.armL.position.set(0.1, 1.05, -0.65);
    } else if (c.workoutType === 'eat_pizza' || c.workoutType === 'boba_tea') {
      const munch = (Math.sin(t * 0.85) + 1) * 0.5;
      c.bounceGroup.position.y = Math.abs(Math.sin(t * 0.6)) * 0.08;
      c.bounceGroup.rotation.z = Math.sin(t * 0.4) * 0.04;
      c.armR.position.set(0.28 + munch * 0.12, 1.18 + munch * 0.38, 0.48);
      c.armL.position.set(0, 1.12, -0.75);
    } else {
      const hop = Math.abs(Math.sin(t * 1.1));
      c.bounceGroup.position.y = hop * 0.35;
      c.bounceGroup.rotation.z = Math.sin(t * 1.1) * 0.08;
      c.armL.position.y = 1.2 + hop * 0.5;
      c.armR.position.y = 1.2 + hop * 0.5;
    }
  } else {
    applyCharacterBellyScale(c, bellyScale, c.muscleScale ?? 1);
    const speed = 7.5 + idx * 0.4;
    const bounce = Math.abs(Math.sin(elapsed * speed));
    c.bounceGroup.position.y = bounce * 0.22;
    c.bounceGroup.rotation.z = Math.sin(elapsed * speed) * 0.06;

    c.legL.rotation.z = Math.sin(elapsed * speed) * 0.65;
    c.legR.rotation.z = -Math.sin(elapsed * speed) * 0.65;
    c.armL.position.x = Math.sin(elapsed * speed) * 0.25;
    c.armR.position.x = -Math.sin(elapsed * speed) * 0.25;
  }
  syncCharacterMountPose(c, elapsed, idx, !useActivityAnim || c.workoutType === 'jog', isFloorActivity);
}

export interface PetMeshParts {
  petGroup: THREE.Group;
  tailMesh: THREE.Mesh;
  leashMesh?: THREE.Mesh;
  mixer?: THREE.AnimationMixer | null;
  animateFx?: (elapsed: number, idx: number) => void;
}

const PET_COLORS: Record<string, { body: number; accent: number; baseSpecies: string }> = {
  fox: { body: 0xea580c, accent: 0xfffbeb, baseSpecies: 'fox' },
  pet_fox_scarf: { body: 0xea580c, accent: 0x2563eb, baseSpecies: 'fox' },
  bear: { body: 0xf1f5f9, accent: 0xfacc15, baseSpecies: 'bear' },
  pet_bear_shield: { body: 0xf1f5f9, accent: 0xfacc15, baseSpecies: 'bear' },
  dog: { body: 0xf59e0b, accent: 0x92400e, baseSpecies: 'dog' },
  cat: { body: 0xfb923c, accent: 0xfffbeb, baseSpecies: 'cat' },
  rabbit: { body: 0xf8fafc, accent: 0xf472b6, baseSpecies: 'rabbit' },
  bunny: { body: 0xf8fafc, accent: 0xf472b6, baseSpecies: 'rabbit' },
  pig: { body: 0xf472b6, accent: 0xfb7185, baseSpecies: 'pig' },
  pet_corgi_cape: { body: 0xf59e0b, accent: 0xef4444, baseSpecies: 'dog' },
  pet_cat_crown: { body: 0xfb923c, accent: 0xfacc15, baseSpecies: 'cat' },
  pet_bunny_wings: { body: 0xf8fafc, accent: 0xf472b6, baseSpecies: 'rabbit' },
  pet_pig_chef: { body: 0xf472b6, accent: 0xfacc15, baseSpecies: 'pig' },
  pet_orange_tabby: { body: 0xfb923c, accent: 0xfacc15, baseSpecies: 'cat' },
  pet_hamster: { body: 0xfbbf24, accent: 0xfef3c7, baseSpecies: 'bear' },
  pet_shiba: { body: 0xd97706, accent: 0xef4444, baseSpecies: 'dog' },
  pet_duckling: { body: 0xfacc15, accent: 0xf97316, baseSpecies: 'bird' },
  pet_panda: { body: 0xf8fafc, accent: 0x18181b, baseSpecies: 'bear' },
  pet_frog: { body: 0x22c55e, accent: 0xdcfce7, baseSpecies: 'frog' },
  pet_capybara: { body: 0xa16207, accent: 0xf97316, baseSpecies: 'bear' },
  pet_penguin: { body: 0x1e293b, accent: 0xef4444, baseSpecies: 'bird' },
  pet_seal: { body: 0xe2e8f0, accent: 0x38bdf8, baseSpecies: 'seal' },
  pet_black_cat: { body: 0x1e293b, accent: 0xa855f7, baseSpecies: 'cat' },
  pet_gacha_slime: { body: 0x4ade80, accent: 0xdcfce7, baseSpecies: 'slime' },
  pet_gacha_ghost: { body: 0xf8fafc, accent: 0xc084fc, baseSpecies: 'ghost' },
  pet_gacha_unicorn: { body: 0xfdf4ff, accent: 0xf472b6, baseSpecies: 'dog' },
  pet_gacha_dragon: { body: 0xf59e0b, accent: 0xef4444, baseSpecies: 'dragon' },
  pet_gacha_calico_cat: { body: 0xfff7ed, accent: 0xf97316, baseSpecies: 'cat' },
  pet_capybara_orange: { body: 0xb45309, accent: 0xf97316, baseSpecies: 'bear' },
  pet_gacha_axolotl: { body: 0xfbcfe8, accent: 0xec4899, baseSpecies: 'frog' },
  pet_gacha_bunny_cop: { body: 0x94a3b8, accent: 0x2563eb, baseSpecies: 'rabbit' },
  pet_gacha_donut_cheetah: { body: 0xfbbf24, accent: 0xf472b6, baseSpecies: 'cat' },
  pet_gacha_boba_slime: { body: 0xd97706, accent: 0xfef3c7, baseSpecies: 'slime' },
  pet_gacha_sly_fox: { body: 0xea580c, accent: 0x22c55e, baseSpecies: 'fox' },
  pet_gacha_boss_shrew: { body: 0x1e293b, accent: 0x38bdf8, baseSpecies: 'bear' },
  pet_gacha_cyber_drone: { body: 0x38bdf8, accent: 0xf472b6, baseSpecies: 'ghost' },
  pet_gacha_nine_tail_fox: { body: 0xf8fafc, accent: 0xfacc15, baseSpecies: 'fox' },
  pet_gacha_star_owl: { body: 0x312e81, accent: 0xfde047, baseSpecies: 'bird' },
  pet_gacha_flash_racer: { body: 0xdc2626, accent: 0xfacc15, baseSpecies: 'fox' },
};

function recolorGlbGroup(root: THREE.Object3D, hex: string) {
  if (!/^#[0-9A-Fa-f]{6}$/.test(hex) || typeof document === 'undefined') return;
  const tr = parseInt(hex.slice(1, 3), 16);
  const tg = parseInt(hex.slice(3, 5), 16);
  const tb = parseInt(hex.slice(5, 7), 16);
  const clonedMap = new Map<THREE.Material, THREE.Material>();

  const processMat = (mat: THREE.Material): THREE.Material => {
    const cached = clonedMap.get(mat);
    if (cached) return cached;
    const stdMat = mat as THREE.MeshStandardMaterial;
    const cloned = stdMat.clone();
    if (stdMat.map && stdMat.map.image) {
      try {
        const img = stdMat.map.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap;
        const w = (img as any).width || 256;
        const h = (img as any).height || 256;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i] / 255;
            const g = d[i + 1] / 255;
            const b = d[i + 2] / 255;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            // คงตาดำสนิทและไฮไลท์ตาขาวไว้ แล้วเปลี่ยนสีขนส่วนหลักให้สว่างสดใสตามสีที่เลือก (sRGB)
            if (lum < 0.06 || lum > 0.94) continue;
            const shade = Math.min(1.06, 0.55 + lum * 0.65);
            d[i] = Math.min(255, Math.round(tr * shade));
            d[i + 1] = Math.min(255, Math.round(tg * shade));
            d[i + 2] = Math.min(255, Math.round(tb * shade));
          }
          ctx.putImageData(imgData, 0, 0);
          const tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.flipY = stdMat.map.flipY;
          tex.wrapS = stdMat.map.wrapS;
          tex.wrapT = stdMat.map.wrapT;
          tex.needsUpdate = true;
          cloned.map = tex;
          cloned.color.setHex(0xffffff);
        }
      } catch {
        cloned.color.set(hex);
      }
    } else if (cloned.color) {
      cloned.color.set(hex);
    }
    clonedMap.set(mat, cloned);
    return cloned;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(processMat);
    } else {
      mesh.material = processMat(mesh.material);
    }
  });
}

export function buildPetMesh(petType: string, customHex?: string): PetMeshParts | null {
  const built = buildPetMeshInternal(petType, customHex);
  if (built) {
    built.petGroup.add(
      createSoftContactShadowMesh(0.54, 0.54, { y: CONTACT_SHADOW_DEFAULT_Y, opacity: 0.28 })
    );
  }
  return built;
}

function buildPetMeshInternal(petType: string, customHex?: string): PetMeshParts | null {
  if (!petType || petType === 'none' || petType === 'pet_none' || !PET_COLORS[petType]) return null;

  // 🌸🐱 Handcrafted Legendary Gacha Calico Cat (แมวสามสีนำโชคซากุระ + เอฟเฟคกลีบซากุระและประกายดาว!)
  if (petType === 'pet_gacha_calico_cat') {
    const petGroup = new THREE.Group();

    const baseCreamColor =
      customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)
        ? new THREE.Color(customHex)
        : new THREE.Color(0xfffbf5);
    const whiteFurMat = new THREE.MeshStandardMaterial({ color: baseCreamColor, roughness: 0.58 });
    const pureWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
    const gingerMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
    const softOrangeMat = new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.62 });
    const charcoalMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.64 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.45 });
    const sakuraMat = new THREE.MeshStandardMaterial({
      color: 0xf9a8d4,
      emissive: 0xf472b6,
      emissiveIntensity: 0.28,
      roughness: 0.35,
      side: THREE.DoubleSide,
    });
    const sakuraLightMat = new THREE.MeshStandardMaterial({
      color: 0xfce7f3,
      emissive: 0xf9a8d4,
      emissiveIntensity: 0.32,
      roughness: 0.32,
      side: THREE.DoubleSide,
    });
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const irisMat = new THREE.MeshBasicMaterial({ color: 0x3b2f2f });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0x52525b });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.16,
      roughness: 0.38,
    });
    const goldBellMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.38,
      metalness: 0.82,
      roughness: 0.18,
    });

    // ลำตัวกลมนุ่มฟูสีขาวครีม + อกฟูนุ่ม
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.36, 22, 18), whiteFurMat);
    torso.scale.set(1.22, 0.95, 0.98);
    torso.position.set(0, 0.38, 0);
    torso.castShadow = true;
    petGroup.add(torso);

    const chestFluff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), pureWhiteMat);
    chestFluff.scale.set(0.95, 0.92, 0.92);
    chestFluff.position.set(0.19, 0.37, 0);
    petGroup.add(chestFluff);

    // ลายแต้มสามสีบนตัว (ส้มขิง + ดำช็อกโกแลต)
    const bodyOrangePatch = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), gingerMat);
    bodyOrangePatch.scale.set(1.18, 0.82, 0.72);
    bodyOrangePatch.position.set(-0.1, 0.48, 0.16);
    bodyOrangePatch.rotation.y = 0.28;
    petGroup.add(bodyOrangePatch);

    const bodyCharcoalPatch = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), charcoalMat);
    bodyCharcoalPatch.scale.set(1.08, 0.78, 0.7);
    bodyCharcoalPatch.position.set(0.05, 0.49, -0.17);
    bodyCharcoalPatch.rotation.y = -0.22;
    petGroup.add(bodyCharcoalPatch);

    const rumpOrangeSpot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), softOrangeMat);
    rumpOrangeSpot.scale.set(0.95, 0.8, 0.78);
    rumpOrangeSpot.position.set(-0.27, 0.44, -0.1);
    petGroup.add(rumpOrangeSpot);

    const sideDarkSpot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), charcoalMat);
    sideDarkSpot.scale.set(0.95, 0.82, 0.65);
    sideDarkSpot.position.set(-0.22, 0.38, 0.21);
    petGroup.add(sideDarkSpot);

    // หัวกลมโตน่ารัก + ลายสามสีหน้าผากซ้ายส้ม ขวาเทาดำ
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 22, 18), whiteFurMat);
    head.scale.set(1.02, 0.95, 1.08);
    head.position.set(0.32, 0.63, 0);
    head.castShadow = true;
    petGroup.add(head);

    const headOrangePatch = new THREE.Mesh(new THREE.SphereGeometry(0.205, 16, 14), gingerMat);
    headOrangePatch.scale.set(0.96, 0.84, 0.82);
    headOrangePatch.position.set(0.33, 0.74, -0.14);
    petGroup.add(headOrangePatch);

    const headCharcoalPatch = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 14), charcoalMat);
    headCharcoalPatch.scale.set(0.92, 0.82, 0.8);
    headCharcoalPatch.position.set(0.28, 0.75, 0.14);
    petGroup.add(headCharcoalPatch);

    // หูซ้ายสีส้ม หูขวาสีดำช็อกโกแลต + ด้านในหูสีชมพูซากุระ
    [-1, 1].forEach((side) => {
      const earMat = side < 0 ? gingerMat : charcoalMat;
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 4), earMat);
      ear.position.set(0.28, 0.9, side * 0.175);
      ear.rotation.x = side * 0.22;
      ear.rotation.y = Math.PI / 4;
      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.16, 4), pinkMat);
      innerEar.position.set(0.325, 0.89, side * 0.175);
      innerEar.rotation.x = side * 0.22;
      innerEar.rotation.y = Math.PI / 4;
      petGroup.add(ear, innerEar);
    });

    // ดอกซากุระจิ๋วทัดหูข้างขวา
    const earBlossom = new THREE.Group();
    earBlossom.position.set(0.39, 0.85, 0.21);
    earBlossom.rotation.set(0.2, 0.55, -0.35);
    const petalGeoSmall = new THREE.SphereGeometry(0.042, 8, 8);
    for (let pIdx = 0; pIdx < 5; pIdx++) {
      const ang = (pIdx / 5) * Math.PI * 2;
      const pMesh = new THREE.Mesh(petalGeoSmall, pIdx % 2 === 0 ? sakuraMat : sakuraLightMat);
      pMesh.scale.set(0.55, 1.0, 0.75);
      pMesh.position.set(0, Math.cos(ang) * 0.048, Math.sin(ang) * 0.048);
      earBlossom.add(pMesh);
    }
    const blossomCore = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), goldBellMat);
    blossomCore.position.set(0.015, 0, 0);
    earBlossom.add(blossomCore);
    petGroup.add(earBlossom);

    // ตาโตเป็นประกายคู่ + แก้มชมพูระเรื่อ + หนวดแมวน่ารัก
    [-1, 1].forEach((side) => {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 14), scleraMat);
      sclera.scale.set(0.58, 1.12, 1.04);
      sclera.position.set(0.57, 0.66, side * 0.112);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 14), irisMat);
      iris.scale.set(0.55, 1.14, 1.02);
      iris.position.set(0.59, 0.66, side * 0.112);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), pupilMat);
      pupil.scale.set(0.52, 1.15, 0.96);
      pupil.position.set(0.604, 0.66, side * 0.112);

      const shineTop = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), scleraMat);
      shineTop.position.set(0.622, 0.695, side * 0.095);
      const shineBot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), scleraMat);
      shineBot.position.set(0.62, 0.635, side * 0.128);
      petGroup.add(sclera, iris, pupil, shineTop, shineBot);

      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), pinkMat);
      blush.scale.set(0.45, 0.68, 1.15);
      blush.position.set(0.57, 0.565, side * 0.19);
      petGroup.add(blush);

      [-0.024, 0, 0.024].forEach((wy) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 4), whiskerMat);
        w.rotation.x = Math.PI / 2 + side * (wy * 5);
        w.position.set(0.57, 0.565 + wy, side * 0.22);
        petGroup.add(w);
      });
    });

    // แก้มปาก ":3" นุ่มฟู + จมูกชมพูจิ๋ว
    [-0.046, 0.046].forEach((mz) => {
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 12), pureWhiteMat);
      muzzle.position.set(0.58, 0.555, mz);
      petGroup.add(muzzle);
    });
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.027, 10, 10), pinkMat);
    nose.scale.set(0.8, 0.72, 1.25);
    nose.position.set(0.625, 0.595, 0);
    petGroup.add(nose);

    // ปลอกคอริบบิ้นแดงผูกโบว์ + กระดิ่งทองคำนำโชคเรืองแสง
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.034, 8, 18), ribbonMat);
    collar.rotation.y = Math.PI / 2;
    collar.rotation.x = 0.25;
    collar.position.set(0.22, 0.48, 0);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 14), goldBellMat);
    bell.position.set(0.42, 0.39, 0);
    [-1, 1].forEach((side) => {
      const bowLoop = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.095, 6), ribbonMat);
      bowLoop.rotation.z = side * Math.PI * 0.48;
      bowLoop.rotation.y = side * 0.35;
      bowLoop.position.set(0.39, 0.415, side * 0.075);
      petGroup.add(bowLoop);
    });
    petGroup.add(collar, bell);

    // อุ้งเท้าขาวอวบ 4 ข้าง + อุ้งชมพูจิ๋ว
    const pawGeo = new THREE.SphereGeometry(0.088, 10, 10);
    const padGeo = new THREE.SphereGeometry(0.038, 8, 8);
    [
      [0.2, 0.09, -0.16],
      [0.2, 0.09, 0.16],
      [-0.22, 0.09, -0.16],
      [-0.22, 0.09, 0.16],
    ].forEach(([px, py, pz]) => {
      const paw = new THREE.Mesh(pawGeo, pureWhiteMat);
      paw.scale.set(1.15, 0.85, 1.0);
      paw.position.set(px, py, pz);
      const pad = new THREE.Mesh(padGeo, pinkMat);
      pad.scale.set(0.9, 0.5, 0.9);
      pad.position.set(px + 0.04, py - 0.02, pz);
      petGroup.add(paw, pad);
    });

    // หางสามสีฟูงอน (โคนดำ + กลางส้ม + ปลายขาว)
    const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.36, 6, 10), charcoalMat);
    tailMesh.position.set(-0.42, 0.54, 0);
    tailMesh.rotation.z = 0.62;
    const tailMidOrange = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), gingerMat);
    tailMidOrange.scale.set(1.0, 1.45, 1.0);
    tailMidOrange.position.set(0, 0.04, 0);
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), pureWhiteMat);
    tailTip.position.set(0, 0.19, 0);
    tailMesh.add(tailMidOrange, tailTip);
    petGroup.add(tailMesh);

    // =========================================================================
    // ✨ LEGENDARY CALICO FX: วงแหวนแสงซากุระ-ทอง + กลีบซากุระ 6 กลีบ + ดาวประกาย 6 ดวง + หัวใจนำโชค
    // =========================================================================
    const fxGroup = new THREE.Group();

    const auraRingMat = new THREE.MeshBasicMaterial({
      color: 0xf9a8d4,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
    });
    const auraRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.56, 28), auraRingMat);
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.04;
    fxGroup.add(auraRing);

    const goldSubRingMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const goldSubRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.38, 24), goldSubRingMat);
    goldSubRing.rotation.x = -Math.PI / 2;
    goldSubRing.position.y = 0.045;
    fxGroup.add(goldSubRing);

    const petalGeoFx = new THREE.SphereGeometry(0.068, 8, 6);
    const petalItems: Array<{ mesh: THREE.Mesh; phase: number; radius: number; baseY: number; speed: number }> = [];
    for (let i = 0; i < 6; i++) {
      const pMesh = new THREE.Mesh(petalGeoFx, i % 2 === 0 ? sakuraMat : sakuraLightMat);
      pMesh.scale.set(1.15, 0.16, 0.72);
      const phase = (i / 6) * Math.PI * 2;
      petalItems.push({
        mesh: pMesh,
        phase,
        radius: 0.62 + (i % 2) * 0.14,
        baseY: 0.34 + (i % 3) * 0.22,
        speed: 1.55 + (i % 2) * 0.35,
      });
      fxGroup.add(pMesh);
    }

    const sparkleGeo = new THREE.OctahedronGeometry(0.052, 0);
    const sparkleGoldMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
    });
    const sparklePeachMat = new THREE.MeshBasicMaterial({
      color: 0xfdba74,
      transparent: true,
      opacity: 0.88,
    });
    const sparkleItems: Array<{ mesh: THREE.Mesh; phase: number; radius: number; baseY: number }> = [];
    for (let i = 0; i < 6; i++) {
      const sMesh = new THREE.Mesh(sparkleGeo, i % 2 === 0 ? sparkleGoldMat : sparklePeachMat);
      sparkleItems.push({
        mesh: sMesh,
        phase: (i / 6) * Math.PI * 2 + 0.52,
        radius: 0.52 + (i % 3) * 0.12,
        baseY: 0.45 + (i % 3) * 0.24,
      });
      fxGroup.add(sMesh);
    }

    // หัวใจนำโชคลอยวิบวับเหนือหัวแมวสามสี
    const luckyHeart = new THREE.Group();
    const heartMat = new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xf43f5e,
      emissiveIntensity: 0.48,
      roughness: 0.25,
    });
    const hL = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), heartMat);
    hL.position.set(0, 0.02, -0.036);
    const hR = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), heartMat);
    hR.position.set(0, 0.02, 0.036);
    const hTip = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.11, 8), heartMat);
    hTip.rotation.x = Math.PI;
    hTip.position.set(0, -0.045, 0);
    luckyHeart.add(hL, hR, hTip);
    luckyHeart.position.set(0.28, 1.24, 0);
    fxGroup.add(luckyHeart);

    petGroup.add(fxGroup);

    const animateFx = (elapsed: number, idx: number) => {
      const s = elapsed + idx * 0.73;
      const ringPulse = 1 + Math.sin(s * 3.2) * 0.08;
      auraRing.scale.set(ringPulse, ringPulse, 1);
      auraRingMat.opacity = 0.44 + Math.sin(s * 3.2) * 0.18;
      goldSubRing.rotation.z = s * 1.4;
      goldSubRingMat.opacity = 0.36 + Math.cos(s * 2.8) * 0.16;

      petalItems.forEach((p, i) => {
        const ang = s * p.speed + p.phase;
        const bob = Math.sin(s * 2.6 + i * 1.1) * 0.14;
        p.mesh.position.set(
          Math.cos(ang) * p.radius,
          p.baseY + bob,
          Math.sin(ang) * p.radius
        );
        p.mesh.rotation.set(s * 2.2 + i, ang + 0.6, Math.sin(s * 3 + i) * 0.8);
      });

      sparkleItems.forEach((sp, i) => {
        const ang = -s * 1.85 + sp.phase;
        const lift = Math.sin(s * 3.4 + i * 1.3) * 0.12;
        sp.mesh.position.set(
          Math.cos(ang) * sp.radius,
          sp.baseY + lift,
          Math.sin(ang) * sp.radius
        );
        const twinkle = 0.55 + Math.abs(Math.sin(s * 5.2 + i * 1.7)) * 0.75;
        sp.mesh.scale.setScalar(twinkle);
        sp.mesh.rotation.y = s * 4.0 + i;
      });

      luckyHeart.position.y = 1.22 + Math.sin(s * 3.6) * 0.08;
      luckyHeart.rotation.y = s * 2.4;
      const heartScale = 0.92 + Math.sin(s * 5.5) * 0.12;
      luckyHeart.scale.setScalar(heartScale);
      earBlossom.rotation.x = 0.2 + Math.sin(s * 4.0) * 0.08;
    };
    animateFx(0, 0);

    return { petGroup, tailMesh, mixer: null, animateFx };
  }

  // 🐈 Handcrafted Studio Ghibli Cats (แมวส้มอ้วน / แมวส้มมงกุฎ / แมวดำจิจิหมวกแม่มด)
  if (
    petType === 'pet_orange_tabby' ||
    petType === 'pet_cat_crown' ||
    petType === 'pet_black_cat'
  ) {
    const isBlackCat = petType === 'pet_black_cat';
    const isCrownCat = petType === 'pet_cat_crown';
    const petGroup = new THREE.Group();
    const defaultHex = isBlackCat ? 0x1e293b : 0xf59e0b;
    const furColor =
      customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)
        ? new THREE.Color(customHex)
        : new THREE.Color(defaultHex);
    const stripeColor = furColor.clone().multiplyScalar(isBlackCat ? 0.55 : 0.68);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.62 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: stripeColor, roughness: 0.65 });
    const creamMat = new THREE.MeshStandardMaterial({
      color: isBlackCat ? 0x334155 : 0xfff7ed,
      roughness: 0.6,
    });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.5 });
    const scleraMat = new THREE.MeshBasicMaterial({ color: isBlackCat ? 0xfef08a : 0xffffff });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const whiskerMat = new THREE.MeshBasicMaterial({ color: isBlackCat ? 0x94a3b8 : 0x451a03 });
    const collarMat = new THREE.MeshStandardMaterial({
      color: isBlackCat ? 0xa855f7 : 0xef4444,
      roughness: 0.4,
    });
    const bellMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 });

    // ตัวกลมตุ้ยนุ้ยสไตล์มูตะ/จิจิ + พุงครีม
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 18), furMat);
    torso.scale.set(1.22, 0.94, 0.96);
    torso.position.set(0, 0.38, 0);
    torso.castShadow = true;
    petGroup.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), creamMat);
    belly.scale.set(1.05, 0.82, 0.85);
    belly.position.set(0.08, 0.31, 0);
    petGroup.add(belly);

    if (!isBlackCat) {
      [-0.14, 0, 0.14].forEach((sx) => {
        const st = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.025, 6, 16, Math.PI * 0.72), stripeMat);
        st.rotation.y = Math.PI / 2;
        st.rotation.z = Math.PI * 0.14;
        st.position.set(sx, 0.42, 0);
        petGroup.add(st);
      });
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 20, 18), furMat);
    head.scale.set(1.02, 0.94, 1.06);
    head.position.set(0.32, 0.62, 0);
    head.castShadow = true;
    petGroup.add(head);

    if (!isBlackCat) {
      [-0.06, 0, 0.06].forEach((fz) => {
        const fStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.024), stripeMat);
        fStripe.position.set(0.51, 0.79, fz);
        fStripe.rotation.z = -0.35;
        petGroup.add(fStripe);
      });
    }

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.25, 4), furMat);
      ear.position.set(0.28, 0.88, side * 0.17);
      ear.rotation.x = side * 0.22;
      ear.rotation.y = Math.PI / 4;
      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.15, 4), pinkMat);
      innerEar.position.set(0.32, 0.87, side * 0.17);
      innerEar.rotation.x = side * 0.22;
      innerEar.rotation.y = Math.PI / 4;
      petGroup.add(ear, innerEar);
    });

    [-1, 1].forEach((side) => {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.074, 14, 14), scleraMat);
      sclera.scale.set(0.6, 1.08, 1.0);
      sclera.position.set(0.56, 0.66, side * 0.11);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 12), pupilMat);
      pupil.scale.set(0.55, 1.12, 0.95);
      pupil.position.set(0.585, 0.66, side * 0.11);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), whiteMat);
      shine.position.set(0.605, 0.69, side * 0.095);
      petGroup.add(sclera, pupil, shine);

      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), pinkMat);
      blush.scale.set(0.45, 0.65, 1.0);
      blush.position.set(0.56, 0.56, side * 0.18);
      petGroup.add(blush);

      [-0.025, 0, 0.025].forEach((wy) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 4), whiskerMat);
        w.rotation.x = Math.PI / 2 + side * (wy * 5);
        w.position.set(0.56, 0.56 + wy, side * 0.21);
        petGroup.add(w);
      });
    });

    [-0.045, 0.045].forEach((mz) => {
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), creamMat);
      muzzle.position.set(0.57, 0.55, mz);
      petGroup.add(muzzle);
    });
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), pinkMat);
    nose.scale.set(0.8, 0.7, 1.2);
    nose.position.set(0.615, 0.59, 0);
    petGroup.add(nose);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 8, 18), collarMat);
    collar.rotation.y = Math.PI / 2;
    collar.rotation.x = 0.25;
    collar.position.set(0.22, 0.48, 0);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), bellMat);
    bell.position.set(0.41, 0.39, 0);
    petGroup.add(collar, bell);

    if (isCrownCat) {
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.12, 6), bellMat);
      crown.position.set(0.32, 0.94, 0);
      const gem = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.4 })
      );
      gem.position.set(0.42, 0.94, 0);
      petGroup.add(crown, gem);
    } else if (isBlackCat) {
      const witchMat = new THREE.MeshStandardMaterial({ color: 0x581c87, roughness: 0.45 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.028, 16), witchMat);
      brim.position.set(0.32, 0.9, 0);
      const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.04, 14), bellMat);
      hatBand.position.set(0.31, 0.93, 0);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 14), witchMat);
      cone.position.set(0.28, 1.08, 0);
      cone.rotation.z = 0.22;
      petGroup.add(brim, hatBand, cone);
    }

    const pawGeo = new THREE.SphereGeometry(0.085, 10, 10);
    [
      [0.2, 0.09, -0.16],
      [0.2, 0.09, 0.16],
      [-0.22, 0.09, -0.16],
      [-0.22, 0.09, 0.16],
    ].forEach(([px, py, pz]) => {
      const paw = new THREE.Mesh(pawGeo, creamMat);
      paw.scale.set(1.15, 0.85, 1.0);
      paw.position.set(px, py, pz);
      petGroup.add(paw);
    });

    const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.34, 6, 10), furMat);
    tailMesh.position.set(-0.42, 0.52, 0);
    tailMesh.rotation.z = 0.65;
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), creamMat);
    tailTip.position.set(0, 0.18, 0);
    tailMesh.add(tailTip);
    petGroup.add(tailMesh);

    return { petGroup, tailMesh, mixer: null };
  }

  // 🦊 Handcrafted Studio Ghibli Fox (จิ้งจอกจิบิอัศวิน — สไตล์สมจริงน่ารักเหมือนแมวส้ม)
  if (petType === 'pet_fox_scarf') {
    const petGroup = new THREE.Group();
    const furColor =
      customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)
        ? new THREE.Color(customHex)
        : new THREE.Color(0xea580c);
    const darkFurColor = furColor.clone().multiplyScalar(0.45);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.62 });
    const darkFurMat = new THREE.MeshStandardMaterial({ color: darkFurColor, roughness: 0.68 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.6 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.5 });
    const noseMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3 });
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const scarfMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 });

    // ลำตัวเพรียวนุ่ม + ขนอกสีครีมฟู
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 18), furMat);
    torso.scale.set(1.26, 0.88, 0.9);
    torso.position.set(0, 0.37, 0);
    torso.castShadow = true;
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 16), creamMat);
    chest.scale.set(1.0, 0.92, 0.88);
    chest.position.set(0.16, 0.36, 0);
    petGroup.add(torso, chest);

    // หัวจิ้งจอก + แก้มครีม + ปากแหลมน่ารัก
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 18), furMat);
    head.scale.set(1.06, 0.92, 1.08);
    head.position.set(0.32, 0.62, 0);
    head.castShadow = true;
    const cheekCream = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), creamMat);
    cheekCream.scale.set(1.02, 0.65, 1.12);
    cheekCream.position.set(0.36, 0.54, 0);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.24, 14), creamMat);
    snout.rotation.z = -Math.PI / 2;
    snout.position.set(0.58, 0.57, 0);
    const snoutTop = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.2, 12), furMat);
    snoutTop.rotation.z = -Math.PI / 2 - 0.12;
    snoutTop.position.set(0.56, 0.61, 0);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), noseMat);
    nose.position.set(0.69, 0.58, 0);
    petGroup.add(head, cheekCream, snout, snoutTop, nose);

    // หูจิ้งจอกทรงสามเหลี่ยมใหญ่ปลายเข้ม + ตาโตมีแวว + แก้มชมพู
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 4), furMat);
      ear.position.set(0.27, 0.9, side * 0.17);
      ear.rotation.x = side * 0.2;
      ear.rotation.y = Math.PI / 4;
      const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 4), darkFurMat);
      earTip.position.set(0.27, 1.0, side * 0.19);
      earTip.rotation.x = side * 0.2;
      earTip.rotation.y = Math.PI / 4;
      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.19, 4), creamMat);
      innerEar.position.set(0.31, 0.89, side * 0.17);
      innerEar.rotation.x = side * 0.2;
      innerEar.rotation.y = Math.PI / 4;

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 14), scleraMat);
      sclera.scale.set(0.6, 1.08, 1.0);
      sclera.position.set(0.54, 0.67, side * 0.115);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), pupilMat);
      pupil.scale.set(0.55, 1.1, 0.95);
      pupil.position.set(0.565, 0.67, side * 0.115);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), scleraMat);
      shine.position.set(0.585, 0.695, side * 0.1);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), pinkMat);
      blush.scale.set(0.45, 0.65, 1.0);
      blush.position.set(0.53, 0.58, side * 0.185);
      petGroup.add(ear, earTip, innerEar, sclera, pupil, shine, blush);
    });

    // ผ้าพันคออัศวินสีน้ำเงิน + เข็มกลัดทอง + ชายผ้าปลิว
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.052, 10, 18), scarfMat);
    scarf.rotation.y = Math.PI / 2;
    scarf.rotation.x = 0.28;
    scarf.position.set(0.22, 0.49, 0);
    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.13), scarfMat);
    scarfTail.position.set(0.02, 0.54, 0.16);
    scarfTail.rotation.z = 0.25;
    scarfTail.rotation.y = -0.3;
    const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 10), goldMat);
    clasp.position.set(0.41, 0.43, 0);
    petGroup.add(scarf, scarfTail, clasp);

    // ขาและถุงเท้าสีน้ำตาลเข้มแบบจิ้งจอกแท้
    [
      [0.21, 0.11, -0.15],
      [0.21, 0.11, 0.15],
      [-0.22, 0.11, -0.15],
      [-0.22, 0.11, 0.15],
    ].forEach(([px, py, pz]) => {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.12, 6, 10), darkFurMat);
      leg.position.set(px, py, pz);
      petGroup.add(leg);
    });

    // หางพวงฟูขนาดใหญ่ปลายสีขาว
    const tailMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 14), furMat);
    tailMesh.scale.set(1.75, 0.92, 0.95);
    tailMesh.position.set(-0.48, 0.48, 0);
    tailMesh.rotation.z = -0.45;
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 12), creamMat);
    tailTip.scale.set(1.3, 0.9, 0.9);
    tailTip.position.set(-0.18, 0.04, 0);
    tailMesh.add(tailTip);
    petGroup.add(tailMesh);

    return { petGroup, tailMesh, mixer: null };
  }

  // 🐻‍❄️ Handcrafted Studio Ghibli Polar Bear Cub (หมีจิบิผู้พิทักษ์)
  if (petType === 'pet_bear_shield') {
    const petGroup = new THREE.Group();
    const furColor =
      customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)
        ? new THREE.Color(customHex)
        : new THREE.Color(0xf1f5f9);
    const bellyColor = furColor.clone().lerp(new THREE.Color(0xffffff), 0.5);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.66 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: bellyColor, roughness: 0.62 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.5 });
    const noseMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.35 });
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.22 });
    const royalMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });

    // ตัวหมีตุ้ยนุ้ยขนนุ่ม
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.38, 20, 18), furMat);
    torso.scale.set(1.18, 0.96, 1.02);
    torso.position.set(0, 0.4, 0);
    torso.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), bellyMat);
    belly.scale.set(1.02, 0.86, 0.9);
    belly.position.set(0.08, 0.33, 0);
    petGroup.add(torso, belly);

    // หัวกลมนุ่ม + ปากหมีกลม + จมูกสีน้ำตาลเข้ม
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 18), furMat);
    head.scale.set(1.04, 0.96, 1.06);
    head.position.set(0.32, 0.64, 0);
    head.castShadow = true;
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 14), bellyMat);
    muzzle.scale.set(1.1, 0.85, 1.05);
    muzzle.position.set(0.58, 0.59, 0);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), noseMat);
    nose.scale.set(0.85, 0.72, 1.25);
    nose.position.set(0.68, 0.625, 0);
    petGroup.add(head, muzzle, nose);

    // หูกลมสองข้าง + ตาโตมีแวว + แก้มชมพู
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 14), furMat);
      ear.scale.set(0.75, 1.0, 1.0);
      ear.position.set(0.26, 0.9, side * 0.21);
      const innerEar = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), pinkMat);
      innerEar.scale.set(0.6, 0.9, 0.9);
      innerEar.position.set(0.3, 0.895, side * 0.21);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.066, 14, 14), scleraMat);
      sclera.scale.set(0.6, 1.06, 1.0);
      sclera.position.set(0.56, 0.69, side * 0.125);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), pupilMat);
      pupil.scale.set(0.55, 1.08, 0.95);
      pupil.position.set(0.585, 0.69, side * 0.125);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), scleraMat);
      shine.position.set(0.605, 0.715, side * 0.11);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), pinkMat);
      blush.scale.set(0.45, 0.65, 1.0);
      blush.position.set(0.55, 0.59, side * 0.2);
      petGroup.add(ear, innerEar, sclera, pupil, shine, blush);
    });

    // สายรัดหนัง + โล่ทองคำอัศวินผู้พิทักษ์ติดข้างลำตัว
    const harness = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.028, 8, 20), strapMat);
    harness.rotation.y = Math.PI / 2;
    harness.position.set(0.04, 0.42, 0);
    const shieldRim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.045, 6), goldMat);
    shieldRim.rotation.x = Math.PI / 2;
    shieldRim.position.set(0.04, 0.45, 0.39);
    const shieldCore = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.125, 0.052, 6), royalMat);
    shieldCore.rotation.x = Math.PI / 2;
    shieldCore.position.set(0.04, 0.45, 0.395);
    const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), goldMat);
    shieldBoss.position.set(0.04, 0.45, 0.425);
    petGroup.add(harness, shieldRim, shieldCore, shieldBoss);

    // อุ้งเท้าหมีอ้วน 4 ข้าง
    [
      [0.21, 0.11, -0.19],
      [0.21, 0.11, 0.19],
      [-0.22, 0.11, -0.19],
      [-0.22, 0.11, 0.19],
    ].forEach(([px, py, pz]) => {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 12), furMat);
      paw.scale.set(1.15, 0.9, 1.0);
      paw.position.set(px, py, pz);
      petGroup.add(paw);
    });

    const tailMesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), furMat);
    tailMesh.position.set(-0.44, 0.42, 0);
    petGroup.add(tailMesh);

    return { petGroup, tailMesh, mixer: null };
  }

  // 🐕 Handcrafted Studio Ghibli Corgi (คอร์กี้ผ้าคลุมฮีโร่ — ตัวป้อมขาสั้นหูตั้ง)
  if (petType === 'pet_corgi_cape') {
    const petGroup = new THREE.Group();
    const furColor =
      customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)
        ? new THREE.Color(customHex)
        : new THREE.Color(0xf59e0b);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.62 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.6 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.5 });
    const tongueMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.35 });
    const noseMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3 });
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const capeMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.42 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 });

    // ตัวคอร์กี้ทรงขนมปังยาวป้อม + แผงอกขาวฟู + ก้นขาวกลม
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 18), furMat);
    torso.scale.set(1.42, 0.86, 0.96);
    torso.position.set(0, 0.34, 0);
    torso.castShadow = true;
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 16), whiteMat);
    chest.scale.set(1.0, 0.9, 0.92);
    chest.position.set(0.22, 0.33, 0);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 14), whiteMat);
    belly.scale.set(1.3, 0.65, 0.86);
    belly.position.set(0.0, 0.25, 0);
    petGroup.add(torso, chest, belly);

    // หัวคอร์กี้ + แถบขาวกลางหน้าผาก + ปากยิ้มแลบลิ้น
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.275, 20, 18), furMat);
    head.scale.set(1.04, 0.94, 1.06);
    head.position.set(0.36, 0.6, 0);
    head.castShadow = true;
    const blaze = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.075), whiteMat);
    blaze.position.set(0.56, 0.68, 0);
    blaze.rotation.z = -0.25;
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 14), whiteMat);
    muzzle.scale.set(1.18, 0.82, 1.05);
    muzzle.position.set(0.62, 0.55, 0);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), noseMat);
    nose.scale.set(0.85, 0.72, 1.2);
    nose.position.set(0.73, 0.585, 0);
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), tongueMat);
    tongue.scale.set(0.65, 1.25, 0.85);
    tongue.position.set(0.69, 0.495, 0);
    petGroup.add(head, blaze, muzzle, nose, tongue);

    // หูคอร์กี้ตั้งใหญ่สองข้าง + ตาโตมีแวว + แก้มชมพู
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.31, 6), furMat);
      ear.scale.set(0.75, 1.0, 1.05);
      ear.position.set(0.31, 0.9, side * 0.18);
      ear.rotation.x = side * 0.26;
      const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.21, 6), pinkMat);
      innerEar.scale.set(0.65, 1.0, 1.0);
      innerEar.position.set(0.35, 0.89, side * 0.18);
      innerEar.rotation.x = side * 0.26;

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 14), scleraMat);
      sclera.scale.set(0.6, 1.08, 1.0);
      sclera.position.set(0.585, 0.645, side * 0.12);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 12), pupilMat);
      pupil.scale.set(0.55, 1.1, 0.95);
      pupil.position.set(0.61, 0.645, side * 0.12);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), scleraMat);
      shine.position.set(0.63, 0.67, side * 0.105);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), pinkMat);
      blush.scale.set(0.45, 0.65, 1.0);
      blush.position.set(0.58, 0.555, side * 0.19);
      petGroup.add(ear, innerEar, sclera, pupil, shine, blush);
    });

    // ผ้าคลุมฮีโร่สีแดงพริ้วกลางหลัง + ปลอกคอทอง
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 8, 18), capeMat);
    collar.rotation.y = Math.PI / 2;
    collar.rotation.x = 0.25;
    collar.position.set(0.26, 0.46, 0);
    const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), goldMat);
    clasp.position.set(0.45, 0.39, 0);
    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.042, 0.42), capeMat);
    cape.position.set(-0.08, 0.61, 0);
    cape.rotation.z = 0.16;
    const capeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.046, 0.43), goldMat);
    capeTrim.position.set(-0.31, 0.57, 0);
    capeTrim.rotation.z = 0.16;
    petGroup.add(collar, clasp, cape, capeTrim);

    // ขาสั้นป้อมสีขาว 4 ข้าง
    [
      [0.24, 0.085, -0.17],
      [0.24, 0.085, 0.17],
      [-0.25, 0.085, -0.17],
      [-0.25, 0.085, 0.17],
    ].forEach(([px, py, pz]) => {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 12), whiteMat);
      paw.scale.set(1.2, 0.82, 1.0);
      paw.position.set(px, py, pz);
      petGroup.add(paw);
    });

    // หางจุกคอร์กี้ฟูสีขาว
    const tailMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 12), whiteMat);
    tailMesh.scale.set(1.15, 0.95, 1.0);
    tailMesh.position.set(-0.48, 0.42, 0);
    petGroup.add(tailMesh);

    const leashMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 1, 8),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    leashMesh.rotation.z = Math.PI / 2;

    return { petGroup, tailMesh, leashMesh, mixer: null };
  }

  // 🐖 Handcrafted Studio Ghibli Piglet Chef (หมูจิ๋วหมวกเชฟทอง)
  if (petType === 'pet_pig_chef') {
    const petGroup = new THREE.Group();
    const skinColor =
      customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)
        ? new THREE.Color(customHex)
        : new THREE.Color(0xf9a8d4);
    const snoutColor = skinColor.clone().multiplyScalar(0.86);
    const bellyColor = skinColor.clone().lerp(new THREE.Color(0xfff1f2), 0.55);
    const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.58 });
    const snoutMat = new THREE.MeshStandardMaterial({ color: snoutColor, roughness: 0.5 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: bellyColor, roughness: 0.58 });
    const hoofMat = new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.5 });
    const blushMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.5 });
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const chefWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.22 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.42 });

    // ตัวหมูจิ๋วกลมปุ๊ก + พุงอ่อน
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 18), skinMat);
    torso.scale.set(1.24, 0.95, 1.0);
    torso.position.set(0, 0.37, 0);
    torso.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), bellyMat);
    belly.scale.set(1.06, 0.82, 0.88);
    belly.position.set(0.06, 0.3, 0);
    petGroup.add(torso, belly);

    // หัวกลม + จมูกหมูทรงกระบอกพร้อมรูจมูก 2 ข้าง
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.285, 20, 18), skinMat);
    head.scale.set(1.02, 0.95, 1.06);
    head.position.set(0.32, 0.6, 0);
    head.castShadow = true;
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.11, 16), snoutMat);
    snout.rotation.z = Math.PI / 2;
    snout.scale.set(0.85, 1.0, 1.25);
    snout.position.set(0.61, 0.565, 0);
    petGroup.add(head, snout);

    [-0.042, 0.042].forEach((nz) => {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), hoofMat);
      nostril.scale.set(0.5, 1.25, 0.85);
      nostril.position.set(0.665, 0.57, nz);
      petGroup.add(nostril);
    });

    // หูหมูพับน่ารัก + ตาโตมีแวว + แก้มชมพู
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.21, 5), snoutMat);
      ear.position.set(0.29, 0.83, side * 0.2);
      ear.rotation.x = side * 0.68;
      ear.rotation.z = -0.35;

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.066, 14, 14), scleraMat);
      sclera.scale.set(0.6, 1.06, 1.0);
      sclera.position.set(0.555, 0.655, side * 0.125);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), pupilMat);
      pupil.scale.set(0.55, 1.08, 0.95);
      pupil.position.set(0.58, 0.655, side * 0.125);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), scleraMat);
      shine.position.set(0.6, 0.68, side * 0.11);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), blushMat);
      blush.scale.set(0.45, 0.65, 1.0);
      blush.position.set(0.545, 0.56, side * 0.195);
      petGroup.add(ear, sclera, pupil, shine, blush);
    });

    // หมวกเชฟมิชลินคาดแถบทอง + ผ้าผูกคอเชฟสีแดง
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.14, 0.065, 16), goldMat);
    hatBand.position.set(0.32, 0.88, 0);
    const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.12, 16), chefWhiteMat);
    hatCrown.position.set(0.32, 0.96, 0);
    [
      [0.32, 1.06, 0],
      [0.4, 1.03, 0.07],
      [0.4, 1.03, -0.07],
      [0.24, 1.03, 0.07],
      [0.24, 1.03, -0.07],
    ].forEach(([px, py, pz]) => {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 12), chefWhiteMat);
      puff.position.set(px, py, pz);
      petGroup.add(puff);
    });
    const kerchief = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 8, 18), redMat);
    kerchief.rotation.y = Math.PI / 2;
    kerchief.rotation.x = 0.25;
    kerchief.position.set(0.22, 0.46, 0);
    petGroup.add(hatBand, hatCrown, kerchief);

    // ขาหมูจิ๋วพร้อมกีบสีเข้ม 4 ข้าง
    [
      [0.21, 0.11, -0.16],
      [0.21, 0.11, 0.16],
      [-0.22, 0.11, -0.16],
      [-0.22, 0.11, 0.16],
    ].forEach(([px, py, pz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.16, 10), skinMat);
      leg.position.set(px, py, pz);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.06, 0.05, 10), hoofMat);
      hoof.position.set(px, 0.025, pz);
      petGroup.add(leg, hoof);
    });

    // หางหมูม้วนขดน่ารัก
    const tailMesh = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.02, 8, 14, Math.PI * 1.6), snoutMat);
    tailMesh.position.set(-0.46, 0.44, 0);
    tailMesh.rotation.y = Math.PI / 2;
    petGroup.add(tailMesh);

    return { petGroup, tailMesh, mixer: null };
  }

  // 🐇 Handcrafted Studio Ghibli Angel Bunny (กระต่ายน้อยติดปีกนางฟ้า)
  if (petType === 'pet_bunny_wings') {
    const petGroup = new THREE.Group();
    const furColor =
      customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)
        ? new THREE.Color(customHex)
        : new THREE.Color(0xf8fafc);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.62 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.6 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.5 });
    const wingPinkMat = new THREE.MeshStandardMaterial({
      color: 0xfbcfe8,
      emissive: 0xf472b6,
      emissiveIntensity: 0.22,
      roughness: 0.35,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xfde047,
      emissiveIntensity: 0.35,
      metalness: 0.75,
      roughness: 0.2,
    });
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });

    // ตัวกระต่ายกลมนุ่มฟู
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 18), furMat);
    torso.scale.set(1.18, 0.96, 0.96);
    torso.position.set(0, 0.37, 0);
    torso.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 16), creamMat);
    belly.scale.set(1.0, 0.85, 0.86);
    belly.position.set(0.08, 0.31, 0);
    petGroup.add(torso, belly);

    // หัวกระต่ายกลม + ปากพองคู่ + จมูกชมพู
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 18), furMat);
    head.scale.set(1.02, 0.95, 1.05);
    head.position.set(0.3, 0.63, 0);
    head.castShadow = true;
    petGroup.add(head);

    [-0.04, 0.04].forEach((mz) => {
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), creamMat);
      muzzle.position.set(0.55, 0.56, mz);
      petGroup.add(muzzle);
    });
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 10), pinkMat);
    nose.scale.set(0.8, 0.7, 1.25);
    nose.position.set(0.595, 0.595, 0);
    petGroup.add(nose);

    // หูกระต่ายยาวตั้งเรียว + ตาโตมีแวว + หนวด + ปีกนางฟ้าขนนกหลายชั้น
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.34, 8, 12), furMat);
      ear.scale.set(0.75, 1.0, 1.0);
      ear.position.set(0.26, 1.04, side * 0.12);
      ear.rotation.x = side * 0.16;
      ear.rotation.z = 0.1;
      const innerEar = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.25, 6, 10), pinkMat);
      innerEar.scale.set(0.6, 1.0, 1.0);
      innerEar.position.set(0.295, 1.03, side * 0.12);
      innerEar.rotation.x = side * 0.16;
      innerEar.rotation.z = 0.1;

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 14), scleraMat);
      sclera.scale.set(0.6, 1.1, 1.0);
      sclera.position.set(0.54, 0.67, side * 0.115);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.047, 12, 12), pupilMat);
      pupil.scale.set(0.55, 1.12, 0.95);
      pupil.position.set(0.565, 0.67, side * 0.115);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), scleraMat);
      shine.position.set(0.585, 0.695, side * 0.1);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), pinkMat);
      blush.scale.set(0.45, 0.65, 1.0);
      blush.position.set(0.54, 0.57, side * 0.185);
      petGroup.add(ear, innerEar, sclera, pupil, shine, blush);

      [-0.02, 0.02].forEach((wy) => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.14, 4), whiskerMat);
        w.rotation.x = Math.PI / 2 + side * (wy * 5);
        w.position.set(0.54, 0.57 + wy, side * 0.2);
        petGroup.add(w);
      });

      // ปีกนางฟ้าแบบขนนกซ้อน 2 ชั้น
      const upperWing = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), wingPinkMat);
      upperWing.scale.set(1.15, 0.32, 1.45);
      upperWing.position.set(-0.04, 0.6, side * 0.34);
      upperWing.rotation.x = side * 0.55;
      upperWing.rotation.y = side * -0.25;
      const lowerWing = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), furMat);
      lowerWing.scale.set(1.0, 0.28, 1.2);
      lowerWing.position.set(-0.14, 0.52, side * 0.28);
      lowerWing.rotation.x = side * 0.42;
      lowerWing.rotation.y = side * -0.2;
      petGroup.add(upperWing, lowerWing);
    });

    // วงแหวนนางฟ้าสีทองลอยเหนือหัว
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 20), goldMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0.3, 1.32, 0);
    petGroup.add(halo);

    // อุ้งเท้ากระต่าย 4 ข้าง
    [
      [0.2, 0.09, -0.15],
      [0.2, 0.09, 0.15],
      [-0.2, 0.09, -0.15],
      [-0.2, 0.09, 0.15],
    ].forEach(([px, py, pz]) => {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), creamMat);
      paw.scale.set(1.25, 0.82, 1.0);
      paw.position.set(px, py, pz);
      petGroup.add(paw);
    });

    // หางปอมปอมฟูกลม
    const tailMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 12), creamMat);
    tailMesh.position.set(-0.42, 0.38, 0);
    petGroup.add(tailMesh);

    return { petGroup, tailMesh, mixer: null };
  }

  // 🐧 Handcrafted Chubby Cute Penguin (เพนกวินจิ๋วหูกระต่าย)
  if (petType === 'pet_penguin') {
    const petGroup = new THREE.Group();
    const bodyColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0x1e293b);
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.5 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.5 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 18), bodyMat);
    body.scale.set(0.95, 1.25, 0.98);
    body.position.set(0, 0.48, 0);
    body.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 16), whiteMat);
    belly.scale.set(0.82, 1.05, 0.85);
    belly.position.set(0.14, 0.44, 0);
    petGroup.add(body, belly);

    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), pupilMat);
      eye.position.set(0.31, 0.68, side * 0.13);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), shineMat);
      shine.position.set(0.355, 0.705, side * 0.115);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), pinkMat);
      blush.scale.set(0.45, 0.65, 1);
      blush.position.set(0.31, 0.59, side * 0.19);
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), bodyMat);
      wing.scale.set(0.55, 1.45, 0.35);
      wing.position.set(0, 0.46, side * 0.36);
      wing.rotation.x = side * 0.28;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.12), orangeMat);
      foot.position.set(0.08, 0.04, side * 0.14);
      petGroup.add(eye, shine, blush, wing, foot);
    });

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 10), orangeMat);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.39, 0.62, 0);
    const bowL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 6), redMat);
    bowL.rotation.x = Math.PI / 2;
    bowL.position.set(0.36, 0.46, -0.06);
    const bowR = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.11, 6), redMat);
    bowR.rotation.x = -Math.PI / 2;
    bowR.position.set(0.36, 0.46, 0.06);
    const bowMid = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), redMat);
    bowMid.position.set(0.37, 0.46, 0);
    const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 8), bodyMat);
    tailMesh.position.set(-0.34, 0.22, 0);
    tailMesh.rotation.z = 0.8;
    petGroup.add(beak, bowL, bowR, bowMid, tailMesh);
    return { petGroup, tailMesh, mixer: null };
  }

  // 🟢 Handcrafted Glossy Crystal Slime (สไลม์คริสตัลเด้งดึ๋ง)
  if (petType === 'pet_gacha_slime') {
    const petGroup = new THREE.Group();
    const slimeColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0x4ade80);
    const slimeMat = new THREE.MeshPhysicalMaterial({
      color: slimeColor,
      emissive: slimeColor,
      emissiveIntensity: 0.22,
      roughness: 0.12,
      transmission: 0.35,
      transparent: true,
      opacity: 0.9,
    });
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: slimeColor, emissiveIntensity: 0.6 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const blushMat = new THREE.MeshBasicMaterial({ color: 0xf9a8d4 });

    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.38, 22, 18), slimeMat);
    blob.scale.set(1.15, 0.92, 1.15);
    blob.position.set(0, 0.34, 0);
    blob.castShadow = true;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), coreMat);
    core.position.set(0, 0.32, 0);
    const tailMesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), slimeMat);
    tailMesh.scale.set(0.8, 1.35, 0.8);
    tailMesh.position.set(0, 0.72, 0);
    petGroup.add(blob, core, tailMesh);

    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), pupilMat);
      eye.scale.set(0.6, 1.25, 0.9);
      eye.position.set(0.39, 0.38, side * 0.13);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), shineMat);
      shine.position.set(0.415, 0.41, side * 0.12);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), blushMat);
      blush.scale.set(0.4, 0.65, 1);
      blush.position.set(0.38, 0.29, side * 0.22);
      petGroup.add(eye, shine, blush);
    });
    return { petGroup, tailMesh, mixer: null };
  }

  // 👻 Handcrafted Cute Floating Ghibli Ghost (ผีน้อยน่ารักลอยตาม)
  if (petType === 'pet_gacha_ghost') {
    const petGroup = new THREE.Group();
    const ghostColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xf8fafc);
    const ghostMat = new THREE.MeshStandardMaterial({
      color: ghostColor,
      emissive: 0xc084fc,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      transparent: true,
      opacity: 0.94,
    });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const blushMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 16), ghostMat);
    head.position.set(0, 0.68, 0);
    const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.45, 18), ghostMat);
    cloak.position.set(0, 0.44, 0);
    petGroup.add(head, cloak);

    // ชายผ้าพริ้วด้านล่าง 6 หยัก
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const frill = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), ghostMat);
      frill.position.set(Math.cos(a) * 0.26, 0.22, Math.sin(a) * 0.26);
      petGroup.add(frill);
    }

    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), pupilMat);
      eye.scale.set(0.6, 1.2, 0.95);
      eye.position.set(0.27, 0.72, side * 0.11);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), shineMat);
      shine.position.set(0.295, 0.745, side * 0.1);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), blushMat);
      blush.scale.set(0.45, 0.65, 1);
      blush.position.set(0.26, 0.63, side * 0.18);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.12, 6, 8), ghostMat);
      arm.position.set(0.12, 0.52, side * 0.31);
      arm.rotation.x = side * 0.6;
      petGroup.add(eye, shine, blush, arm);
    });

    const tailMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.025, 8, 18),
      new THREE.MeshStandardMaterial({ color: 0xe879f9, emissive: 0xd946ef, emissiveIntensity: 0.8 })
    );
    tailMesh.rotation.x = Math.PI / 2;
    tailMesh.position.set(0, 1.06, 0);
    petGroup.add(tailMesh);
    return { petGroup, tailMesh, mixer: null };
  }

  // 🦄 Handcrafted Pastel Baby Unicorn (ลูกยูนิคอร์นพาสเทล)
  if (petType === 'pet_gacha_unicorn') {
    const petGroup = new THREE.Group();
    const bodyColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xfdf4ff);
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45 });
    const maneMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xf472b6, emissiveIntensity: 0.2 });
    const lavMat = new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.4 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.5 });

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 16), bodyMat);
    torso.scale.set(1.25, 0.88, 0.88);
    torso.position.set(0, 0.38, 0);
    torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 16), bodyMat);
    head.scale.set(1.12, 0.95, 0.95);
    head.position.set(0.34, 0.64, 0);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.28, 10), goldMat);
    horn.position.set(0.42, 0.9, 0);
    horn.rotation.z = -0.35;
    petGroup.add(torso, head, horn);

    // แผงคอพาสเทลฟูๆ
    [
      [0.24, 0.84, maneMat],
      [0.14, 0.74, lavMat],
      [0.08, 0.62, maneMat],
    ].forEach(([mx, my, mMat]) => {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), mMat as THREE.Material);
      tuft.position.set(mx as number, my as number, 0);
      petGroup.add(tuft);
    });

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 6), bodyMat);
      ear.position.set(0.28, 0.86, side * 0.12);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), pupilMat);
      eye.position.set(0.52, 0.67, side * 0.11);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), whiteMat);
      shine.position.set(0.56, 0.695, side * 0.1);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), pinkMat);
      blush.position.set(0.51, 0.59, side * 0.16);
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), whiteMat);
      wing.scale.set(0.95, 0.3, 1.3);
      wing.position.set(-0.02, 0.56, side * 0.28);
      wing.rotation.x = side * 0.45;
      petGroup.add(ear, eye, shine, blush, wing);
    });

    [
      [0.2, 0.12, -0.14],
      [0.2, 0.12, 0.14],
      [-0.2, 0.12, -0.14],
      [-0.2, 0.12, 0.14],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.24, 8), bodyMat);
      leg.position.set(lx, ly, lz);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.06, 8), goldMat);
      hoof.position.set(lx, 0.03, lz);
      petGroup.add(leg, hoof);
    });

    const tailMesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), maneMat);
    tailMesh.scale.set(1.4, 0.85, 0.85);
    tailMesh.position.set(-0.42, 0.46, 0);
    petGroup.add(tailMesh);
    return { petGroup, tailMesh, mixer: null };
  }

  // 🐉 Handcrafted Chubby Baby Golden Dragon (ลูกมังกรทองพ่นไฟ)
  if (petType === 'pet_gacha_dragon') {
    const petGroup = new THREE.Group();
    const bodyColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xf59e0b);
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.4 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.5 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xf97316, emissiveIntensity: 0.35 });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.35 });
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x18181b });

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 16), bodyMat);
    torso.scale.set(1.2, 0.92, 0.92);
    torso.position.set(0, 0.38, 0);
    torso.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 14), bellyMat);
    belly.position.set(0.08, 0.32, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 16), bodyMat);
    head.scale.set(1.12, 0.96, 1.0);
    head.position.set(0.34, 0.64, 0);
    petGroup.add(torso, belly, head);

    [-1, 1].forEach((side) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 8), hornMat);
      horn.position.set(0.26, 0.88, side * 0.12);
      horn.rotation.z = 0.35;
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), scleraMat);
      sclera.scale.set(0.6, 1.05, 1);
      sclera.position.set(0.55, 0.67, side * 0.12);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), pupilMat);
      pupil.position.set(0.575, 0.67, side * 0.12);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), scleraMat);
      shine.position.set(0.595, 0.695, side * 0.105);
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 5), wingMat);
      wing.position.set(-0.04, 0.64, side * 0.3);
      wing.rotation.x = side * 0.72;
      petGroup.add(horn, sclera, pupil, shine, wing);
    });

    [
      [0.2, 0.1, -0.15],
      [0.2, 0.1, 0.15],
      [-0.2, 0.1, -0.15],
      [-0.2, 0.1, 0.15],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), bodyMat);
      leg.position.set(lx, ly, lz);
      petGroup.add(leg);
    });

    const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.44, 10), bodyMat);
    tailMesh.position.set(-0.44, 0.44, 0);
    tailMesh.rotation.z = 1.05;
    const flameTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xfacc15, emissiveIntensity: 0.9 })
    );
    flameTip.position.set(0, 0.22, 0);
    tailMesh.add(flameTip);
    petGroup.add(tailMesh);
    return { petGroup, tailMesh, mixer: null };
  }

  // 🐰 Handcrafted Zootopia-inspired Bunny Cop (กระต่ายน้อยสายตรวจแครอท — Rare Gacha)
  if (petType === 'pet_gacha_bunny_cop') {
    const petGroup = new THREE.Group();
    const furColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0x94a3b8);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.55 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const navyVestMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.45 });
    const shirtBlueMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.5 });
    const badgeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.2 });
    const earTipMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.45 });
    const violetEyeMat = new THREE.MeshBasicMaterial({ color: 0x7c3aed });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.45 });

    // ตัว + เสื้อกั๊กตำรวจกรมท่า + เข็มกลัดดาวทอง
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), shirtBlueMat);
    torso.scale.set(1.02, 1.08, 0.95);
    torso.position.set(0, 0.34, 0);
    torso.castShadow = true;
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.28, 14), navyVestMat);
    vest.position.set(0.01, 0.36, 0);
    const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), badgeMat);
    badge.scale.set(0.4, 1, 1);
    badge.position.set(0.26, 0.41, 0.08);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 16), furMat);
    head.scale.set(1.06, 0.96, 1.04);
    head.position.set(0.08, 0.68, 0);
    head.castShadow = true;
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), creamMat);
    muzzle.scale.set(0.85, 0.72, 1.12);
    muzzle.position.set(0.29, 0.63, 0);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), pinkMat);
    nose.position.set(0.37, 0.65, 0);
    petGroup.add(torso, vest, badge, head, muzzle, nose);

    // หูกระต่ายยาวตั้งคู่ปลายเทาเข้ม + ตาโตสีม่วงสดใส
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.34, 6, 10), furMat);
      ear.position.set(0.04, 1.05, side * 0.12);
      ear.rotation.z = 0.12;
      ear.rotation.x = side * 0.14;
      const earInner = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.24, 4, 8), pinkMat);
      earInner.position.set(0.07, 1.03, side * 0.12);
      earInner.rotation.z = 0.12;
      earInner.rotation.x = side * 0.14;
      const earTip = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), earTipMat);
      earTip.position.set(-0.01, 1.24, side * 0.14);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), whiteMat);
      sclera.scale.set(0.55, 1.15, 1);
      sclera.position.set(0.29, 0.71, side * 0.1);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), violetEyeMat);
      iris.scale.set(0.5, 1.15, 0.95);
      iris.position.set(0.305, 0.71, side * 0.1);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), pupilMat);
      pupil.position.set(0.32, 0.71, side * 0.1);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), whiteMat);
      shine.position.set(0.335, 0.735, side * 0.09);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), pinkMat);
      cheek.position.set(0.28, 0.62, side * 0.17);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), furMat);
      paw.scale.set(1.3, 0.72, 0.9);
      paw.position.set(0.08, 0.08, side * 0.13);
      petGroup.add(ear, earInner, earTip, sclera, iris, pupil, shine, cheek, paw);
    });

    // แครอทอัดเสียงเหน็บข้างตัว
    const carrotPen = new THREE.Group();
    carrotPen.position.set(0.18, 0.36, -0.27);
    carrotPen.rotation.z = -0.55;
    const carrotBody = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.24, 10), carrotMat);
    carrotBody.rotation.z = Math.PI;
    const carrotLeaf = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.1, 6), leafMat);
    carrotLeaf.position.y = 0.15;
    carrotPen.add(carrotBody, carrotLeaf);
    petGroup.add(carrotPen);

    const tailMesh = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), creamMat);
    tailMesh.position.set(-0.29, 0.26, 0);
    petGroup.add(tailMesh);
    return { petGroup, tailMesh, mixer: null };
  }

  // 🐆 Handcrafted Chubby Donut Cheetah (ชีตาห์พุงกลมสายโดนัท — Rare Gacha)
  if (petType === 'pet_gacha_donut_cheetah') {
    const petGroup = new THREE.Group();
    const furColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xfbbf24);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.55 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 });
    const spotMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.65 });
    const blueCollarMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 });
    const donutDoughMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.55 });
    const icingMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.32 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // พุงอ้วนกลมนุ่มนิ่ม + หัวกลม + โดนัทชมพูคล้องคอ!
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 16), furMat);
    torso.scale.set(1.18, 0.96, 1.06);
    torso.position.set(0, 0.36, 0);
    torso.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), creamMat);
    belly.scale.set(1.05, 0.85, 0.92);
    belly.position.set(0.1, 0.3, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 16), furMat);
    head.scale.set(1.05, 0.96, 1.08);
    head.position.set(0.28, 0.66, 0);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), creamMat);
    muzzle.position.set(0.5, 0.61, 0);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), spotMat);
    nose.position.set(0.59, 0.64, 0);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.032, 8, 16), blueCollarMat);
    collar.rotation.y = Math.PI / 2;
    collar.rotation.x = 0.3;
    collar.position.set(0.18, 0.5, 0);
    petGroup.add(torso, belly, head, muzzle, nose, collar);

    // โดนัทชมพูโรยเกล็ดน้ำตาลคล้องอยู่บนคอ/ไหล่
    const donutGroup = new THREE.Group();
    donutGroup.position.set(0.34, 0.44, 0);
    donutGroup.rotation.y = Math.PI / 2;
    donutGroup.rotation.x = 0.4;
    const dough = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.055, 10, 18), donutDoughMat);
    const icing = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.044, 8, 18), icingMat);
    icing.position.z = 0.018;
    donutGroup.add(dough, icing);
    const sprColors = [0xfef08a, 0x38bdf8, 0x4ade80, 0xffffff];
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      const spr = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, 0.014, 0.014),
        new THREE.MeshBasicMaterial({ color: sprColors[s % sprColors.length] })
      );
      spr.position.set(Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.062);
      spr.rotation.z = a + 0.5;
      donutGroup.add(spr);
    }
    petGroup.add(donutGroup);

    // ลายจุดชีตาห์บนหลัง
    [
      [-0.14, 0.58, 0.16],
      [-0.14, 0.58, -0.16],
      [-0.26, 0.46, 0.22],
      [-0.26, 0.46, -0.22],
      [0.02, 0.62, 0.18],
      [0.02, 0.62, -0.18],
    ].forEach(([sx, sy, sz]) => {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), spotMat);
      sp.position.set(sx, sy, sz);
      petGroup.add(sp);
    });

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), furMat);
      ear.position.set(0.24, 0.88, side * 0.16);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), pupilMat);
      eye.position.set(0.5, 0.7, side * 0.11);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), whiteMat);
      shine.position.set(0.545, 0.72, side * 0.1);
      const tearMark = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.022), spotMat);
      tearMark.position.set(0.51, 0.63, side * 0.095);
      petGroup.add(ear, eye, shine, tearMark);
    });

    [
      [0.18, 0.1, -0.16],
      [0.18, 0.1, 0.16],
      [-0.2, 0.1, -0.16],
      [-0.2, 0.1, 0.16],
    ].forEach(([lx, ly, lz]) => {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), furMat);
      paw.position.set(lx, ly, lz);
      petGroup.add(paw);
    });

    const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.34, 6, 10), furMat);
    tailMesh.position.set(-0.44, 0.42, 0);
    tailMesh.rotation.z = 0.78;
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), spotMat);
    tailTip.position.set(0, 0.18, 0);
    tailMesh.add(tailTip);
    petGroup.add(tailMesh);
    return { petGroup, tailMesh, mixer: null };
  }

  // 🧋 Handcrafted Cute Boba Milk Tea Buddy (น้องชานมไข่มุกดุ๊กดิ๊ก — Rare Gacha)
  if (petType === 'pet_gacha_boba_slime') {
    const petGroup = new THREE.Group();
    const teaColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xd99b52);
    const teaMat = new THREE.MeshStandardMaterial({ color: teaColor, roughness: 0.25 });
    const cupGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.1,
      transparent: true,
      opacity: 0.34,
    });
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.45 });
    const pearlMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.2, metalness: 0.15 });
    const strawMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.35 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const blushMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

    const teaFill = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.21, 0.52, 18), teaMat);
    teaFill.position.y = 0.38;
    teaFill.castShadow = true;
    const cupShell = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.23, 0.58, 18), cupGlassMat);
    cupShell.position.y = 0.4;
    const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.08, 18), foamMat);
    foam.position.y = 0.65;
    const domeLid = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      cupGlassMat
    );
    domeLid.position.y = 0.68;
    const lidRim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 8, 20), foamMat);
    lidRim.rotation.x = Math.PI / 2;
    lidRim.position.y = 0.68;
    petGroup.add(teaFill, cupShell, foam, domeLid, lidRim);

    // ไข่มุกดำเงาวับเรียงก้นแก้ว
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), pearlMat);
      pearl.position.set(Math.cos(a) * 0.15, 0.16 + (i % 2) * 0.04, Math.sin(a) * 0.15);
      petGroup.add(pearl);
    }

    [-1, 1].forEach((side) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), pupilMat);
      eye.scale.set(0.6, 1.2, 0.9);
      eye.position.set(0.295, 0.46, side * 0.11);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), whiteMat);
      shine.position.set(0.315, 0.485, side * 0.1);
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), blushMat);
      blush.scale.set(0.4, 0.65, 1);
      blush.position.set(0.29, 0.39, side * 0.19);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 8), pearlMat);
      foot.position.set(0.04, 0.07, side * 0.12);
      petGroup.add(eye, shine, blush, foot);
    });

    // หลอดดูดไข่มุกส่ายดุ๊กดิ๊กแทน tailMesh
    const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.44, 12), strawMat);
    tailMesh.position.set(-0.02, 0.92, 0);
    tailMesh.rotation.z = 0.18;
    petGroup.add(tailMesh);
    return { petGroup, tailMesh, mixer: null };
  }

  // 🦊 Handcrafted Zootopia-inspired Sly Fox with Pawpsicle (จิ้งจอกเจ้าเล่ห์ป๊อปซิเคิล — Epic Gacha)
  if (petType === 'pet_gacha_sly_fox') {
    const petGroup = new THREE.Group();
    const furColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xea580c);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.52 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.55 });
    const darkFurMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.6 });
    const hawaiiMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.45 });
    const leafSpotMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 });
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x6b21a8, roughness: 0.4 });
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.7, roughness: 0.15 });
    const pawpsicleMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.3,
      roughness: 0.2,
    });
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.7 });
    const greenEyeMat = new THREE.MeshBasicMaterial({ color: 0x16a34a });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });

    // เสื้อฮาวายเขียว + เนกไทม่วง + หัวจิ้งจอกหน้ากวน
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.27, 0.36, 14), hawaiiMat);
    torso.position.set(0, 0.32, 0);
    torso.castShadow = true;
    const tie = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 6), tieMat);
    tie.rotation.x = Math.PI;
    tie.position.set(0.24, 0.33, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.5;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), leafSpotMat);
      leaf.scale.set(1, 0.6, 1);
      leaf.position.set(Math.cos(a) * 0.23, 0.28 + (i % 2) * 0.1, Math.sin(a) * 0.23);
      petGroup.add(leaf);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 16), furMat);
    head.scale.set(1.12, 0.92, 1.05);
    head.position.set(0.08, 0.66, 0);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 10), creamMat);
    snout.rotation.z = -Math.PI / 2;
    snout.position.set(0.36, 0.61, 0);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), darkFurMat);
    nose.position.set(0.5, 0.62, 0);
    petGroup.add(torso, tie, head, snout, nose);

    // หูจิ้งจอกแหลมใหญ่ + แว่นกันแดดเท่ๆ คาดหน้า
    const shadeBridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.12), shadeMat);
    shadeBridge.position.set(0.33, 0.72, 0);
    petGroup.add(shadeBridge);
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.28, 8), furMat);
      ear.position.set(0.02, 0.94, side * 0.16);
      ear.rotation.x = side * 0.25;
      const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.12, 8), darkFurMat);
      earTip.position.set(0.02, 1.04, side * 0.185);
      earTip.rotation.x = side * 0.25;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), greenEyeMat);
      eye.position.set(0.29, 0.68, side * 0.11);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), pupilMat);
      pupil.position.set(0.315, 0.68, side * 0.11);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.085, 0.12), shadeMat);
      lens.position.set(0.33, 0.72, side * 0.11);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), darkFurMat);
      foot.scale.set(1.25, 0.7, 0.9);
      foot.position.set(0.06, 0.08, side * 0.13);
      petGroup.add(ear, earTip, eye, pupil, lens, foot);
    });

    // ไอติมป๊อปซิเคิลรูปอุ้งเท้าแดง ("Pawpsicle") ถือโชว์ด้านข้าง!
    const pawpsicle = new THREE.Group();
    pawpsicle.position.set(0.22, 0.44, 0.29);
    pawpsicle.rotation.z = -0.25;
    const stick = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.18, 0.028), stickMat);
    stick.position.y = -0.08;
    const padMain = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), pawpsicleMat);
    padMain.scale.set(1, 0.95, 0.45);
    padMain.position.y = 0.07;
    pawpsicle.add(stick, padMain);
    [-0.07, 0, 0.07].forEach((tx, idx) => {
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), pawpsicleMat);
      toe.scale.set(1, 1.1, 0.5);
      toe.position.set(tx, 0.165 + (idx === 1 ? 0.02 : 0), 0);
      pawpsicle.add(toe);
    });
    petGroup.add(pawpsicle);

    // หางจิ้งจอกพวงใหญ่ปลายครีม
    const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.36, 8, 12), furMat);
    tailMesh.position.set(-0.38, 0.36, 0);
    tailMesh.rotation.z = 0.75;
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 10), creamMat);
    tailTip.position.set(0, 0.2, 0);
    tailMesh.add(tailTip);
    petGroup.add(tailMesh);

    const animateFx = (elapsed: number, idx: number) => {
      pawpsicle.position.y = 0.44 + Math.sin(elapsed * 4.5 + idx) * 0.04;
      pawpsicle.rotation.z = -0.25 + Math.sin(elapsed * 3.5 + idx) * 0.12;
    };
    return { petGroup, tailMesh, mixer: null, animateFx };
  }

  // 🐭 Handcrafted Zootopia-inspired Tuxedo Boss Shrew on Ice Cushion (บอสหนูจิ๋วชุดทักซิโด้ — Epic Gacha)
  if (petType === 'pet_gacha_boss_shrew') {
    const petGroup = new THREE.Group();
    const suitColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0x0f172a);
    const suitMat = new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.4 });
    const furMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
    const velvetMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.85, roughness: 0.2 });
    const roseMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.3 });
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.12,
      transparent: true,
      opacity: 0.86,
    });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });

    // เบาะกำมะหยี่แดงบนแท่นน้ำแข็งลอยฟ้า
    const iceBase = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.14, 8), iceMat);
    iceBase.position.y = 0.26;
    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.12, 16), velvetMat);
    cushion.position.y = 0.36;
    const goldTrim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.022, 8, 20), goldMat);
    goldTrim.rotation.x = Math.PI / 2;
    goldTrim.position.y = 0.38;
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.42), velvetMat);
    backrest.position.set(-0.24, 0.62, 0);
    const iceCrown = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), iceMat);
    iceCrown.position.set(-0.24, 0.9, 0);
    petGroup.add(iceBase, cushion, goldTrim, backrest, iceCrown);

    // เจ้าพ่อหนูจิ๋วชุดทักซิโด้ + ดอกกุหลาบแดง + หูกระต่าย
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.28, 12), suitMat);
    torso.position.set(0.02, 0.56, 0);
    const shirtV = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 4), whiteMat);
    shirtV.rotation.x = Math.PI;
    shirtV.position.set(0.15, 0.62, 0);
    const rose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), roseMat);
    rose.position.set(0.16, 0.61, 0.08);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), furMat);
    head.position.set(0.05, 0.8, 0);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.18, 8), furMat);
    snout.rotation.z = -Math.PI / 2;
    snout.position.set(0.23, 0.78, 0);
    const hairSlick = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), suitMat);
    hairSlick.scale.set(1.05, 0.55, 0.95);
    hairSlick.position.set(0.01, 0.91, 0);
    petGroup.add(torso, shirtV, rose, head, snout, hairSlick);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), furMat);
      ear.scale.set(0.5, 1, 1);
      ear.position.set(0.02, 0.88, side * 0.15);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), pupilMat);
      eye.position.set(0.19, 0.83, side * 0.075);
      petGroup.add(ear, eye);
    });

    // คริสตัลน้ำแข็งโคจรรอบบัลลังก์
    const iceOrbit = new THREE.Group();
    iceOrbit.position.y = 0.42;
    const crystals: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), iceMat);
      iceOrbit.add(c);
      crystals.push(c);
    }
    petGroup.add(iceOrbit);

    const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.24, 8), furMat);
    tailMesh.position.set(-0.18, 0.46, 0);
    tailMesh.rotation.z = 0.9;
    petGroup.add(tailMesh);

    const animateFx = (elapsed: number, idx: number) => {
      iceBase.position.y = 0.26 + Math.sin(elapsed * 3.2 + idx) * 0.04;
      crystals.forEach((c, i) => {
        const a = elapsed * 2.2 + (i / crystals.length) * Math.PI * 2;
        c.position.set(Math.cos(a) * 0.44, Math.sin(elapsed * 4 + i) * 0.08, Math.sin(a) * 0.44);
        c.rotation.y = elapsed * 3 + i;
      });
    };
    return { petGroup, tailMesh, mixer: null, animateFx };
  }

  // 🤖 Handcrafted Cyber Cat Drone (โดรนแมวเหมียวไซเบอร์ — Epic Gacha)
  if (petType === 'pet_gacha_cyber_drone') {
    const petGroup = new THREE.Group();
    const shellColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xf8fafc);
    const shellMat = new THREE.MeshStandardMaterial({ color: shellColor, roughness: 0.22, metalness: 0.35 });
    const screenMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.15, metalness: 0.6 });
    const cyanNeonMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const pinkNeonMat = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

    const chassis = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 16), shellMat);
    chassis.scale.set(1.06, 0.92, 1.06);
    chassis.position.set(0, 0.64, 0);
    chassis.castShadow = true;
    const screen = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), screenMat);
    screen.scale.set(0.6, 0.78, 0.95);
    screen.position.set(0.16, 0.64, 0);
    petGroup.add(chassis, screen);

    // หูแมวนีออน + ตาจอ OLED ^ ^ + แก้มชมพูนีออน + ใบพัดข้าง
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.19, 4), shellMat);
      ear.position.set(0.02, 0.93, side * 0.16);
      ear.rotation.x = side * 0.22;
      const earNeon = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 4), pinkNeonMat);
      earNeon.position.set(0.055, 0.92, side * 0.16);
      earNeon.rotation.x = side * 0.22;

      const eyeBar1 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.065), cyanNeonMat);
      eyeBar1.position.set(0.305, 0.67, side * 0.085);
      eyeBar1.rotation.x = side * 0.38;
      const cheekLed = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), pinkNeonMat);
      cheekLed.position.set(0.295, 0.59, side * 0.145);

      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10), shellMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(-0.04, 0.64, side * 0.33);
      const podRing = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 12), cyanNeonMat);
      podRing.rotation.y = Math.PI / 2;
      podRing.position.set(-0.11, 0.64, side * 0.33);
      petGroup.add(ear, earNeon, eyeBar1, cheekLed, pod, podRing);
    });

    // ใบพัดโฮโลแกรมหมุนด้านบน + วงแหวนสแกนใต้ตัว
    const rotorHub = new THREE.Group();
    rotorHub.position.set(0, 0.96, 0);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.018, 0.06), cyanNeonMat);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.52), pinkNeonMat);
    rotorHub.add(blade1, blade2);
    const scanRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.26, 0.018, 8, 22),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
    );
    scanRing.rotation.x = Math.PI / 2;
    scanRing.position.y = 0.24;
    petGroup.add(rotorHub, scanRing);

    const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 8), pinkNeonMat);
    tailMesh.rotation.z = Math.PI / 2;
    tailMesh.position.set(-0.34, 0.64, 0);
    petGroup.add(tailMesh);

    const animateFx = (elapsed: number, idx: number) => {
      rotorHub.rotation.y = elapsed * 14;
      const pulse = 0.85 + Math.sin(elapsed * 5 + idx) * 0.25;
      scanRing.scale.set(pulse, pulse, 1);
      scanRing.position.y = 0.16 + ((elapsed * 0.45 + idx * 0.2) % 0.32);
    };
    return { petGroup, tailMesh, mixer: null, animateFx };
  }

  // 🦊✨ Handcrafted Legendary Moonlight Nine-Tails Fox (จิ้งจอกเก้าหางแสงจันทร์ — Legendary Gacha)
  if (petType === 'pet_gacha_nine_tail_fox') {
    const petGroup = new THREE.Group();
    const furColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xf8fafc);
    const furMat = new THREE.MeshStandardMaterial({ color: furColor, emissive: 0xe0f2fe, emissiveIntensity: 0.14, roughness: 0.4 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      metalness: 0.72,
      roughness: 0.22,
    });
    const crimsonMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.35 });
    const moonOrbMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.95,
      roughness: 0.15,
    });
    const cyanGemMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 16), furMat);
    torso.scale.set(1.24, 0.88, 0.88);
    torso.position.set(0, 0.38, 0);
    torso.castShadow = true;
    const chestFluff = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), furMat);
    chestFluff.position.set(0.22, 0.44, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 18, 16), furMat);
    head.scale.set(1.12, 0.94, 1.0);
    head.position.set(0.34, 0.66, 0);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.2, 10), furMat);
    snout.rotation.z = -Math.PI / 2;
    snout.position.set(0.56, 0.62, 0);
    const foreheadMark = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), crimsonMat);
    foreheadMark.scale.set(0.45, 1.25, 0.8);
    foreheadMark.position.set(0.55, 0.74, 0);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.028, 8, 18), crimsonMat);
    collar.rotation.y = Math.PI / 2;
    collar.position.set(0.24, 0.5, 0);
    const collarGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), goldMat);
    collarGem.position.set(0.41, 0.44, 0);
    petGroup.add(torso, chestFluff, head, snout, foreheadMark, collar, collarGem);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.26, 8), furMat);
      ear.position.set(0.28, 0.92, side * 0.13);
      ear.rotation.x = side * 0.2;
      const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.11, 8), crimsonMat);
      earTip.position.set(0.28, 1.01, side * 0.15);
      earTip.rotation.x = side * 0.2;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), goldMat);
      eye.position.set(0.52, 0.68, side * 0.11);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), pupilMat);
      pupil.position.set(0.555, 0.68, side * 0.11);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), whiteMat);
      shine.position.set(0.568, 0.7, side * 0.1);
      petGroup.add(ear, earTip, eye, pupil, shine);
    });

    [
      [0.2, 0.12, -0.13],
      [0.2, 0.12, 0.13],
      [-0.2, 0.12, -0.13],
      [-0.2, 0.12, 0.13],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.04, 0.24, 8), furMat);
      leg.position.set(lx, ly, lz);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), goldMat);
      paw.position.set(lx, 0.04, lz);
      petGroup.add(leg, paw);
    });

    // เก้าหางแผ่รัศมีสีขาวปลายทอง! (หางกลางเป็น tailMesh แล้วผูกอีก 8 หางไว้กับมันเพื่อสะบัดพร้อมกัน)
    const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.42, 6, 10), furMat);
    tailMesh.position.set(-0.34, 0.48, 0);
    tailMesh.rotation.z = 0.65;
    const centerTip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), goldMat);
    centerTip.position.set(0, 0.23, 0);
    tailMesh.add(centerTip);

    for (let i = 0; i < 8; i++) {
      const fanIdx = i < 4 ? i - 4 : i - 3; // -4,-3,-2,-1, 1,2,3,4
      const subTail = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.36, 6, 8), furMat);
      subTail.position.set(-0.04 * Math.abs(fanIdx), 0.04, fanIdx * 0.09);
      subTail.rotation.x = fanIdx * 0.28;
      subTail.rotation.z = 0.12 * Math.abs(fanIdx);
      const subTip = new THREE.Mesh(new THREE.SphereGeometry(0.064, 8, 8), i % 2 === 0 ? goldMat : crimsonMat);
      subTip.position.set(0, 0.2, 0);
      subTail.add(subTip);
      tailMesh.add(subTail);
    }
    petGroup.add(tailMesh);

    // วงแหวนรูนแสงจันทร์ + ลูกแก้วจันทราและวิญญาณดาว 6 ดวงโคจร
    const moonRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.55, 28),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    moonRing.rotation.x = -Math.PI / 2;
    moonRing.position.y = 0.04;
    const moonOrb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 14), moonOrbMat);
    moonOrb.position.set(0.15, 1.15, 0);
    const wisps: THREE.Mesh[] = [];
    for (let w = 0; w < 6; w++) {
      const wisp = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.045, 0),
        w % 2 === 0 ? moonOrbMat : cyanGemMat
      );
      petGroup.add(wisp);
      wisps.push(wisp);
    }
    petGroup.add(moonRing, moonOrb);

    const animateFx = (elapsed: number, idx: number) => {
      moonRing.rotation.z = elapsed * 1.1;
      moonOrb.position.set(
        Math.cos(elapsed * 2 + idx) * 0.26,
        1.12 + Math.sin(elapsed * 3.5 + idx) * 0.08,
        Math.sin(elapsed * 2 + idx) * 0.26
      );
      wisps.forEach((w, i) => {
        const a = elapsed * 2.4 + (i / wisps.length) * Math.PI * 2;
        w.position.set(Math.cos(a) * 0.52, 0.45 + Math.sin(elapsed * 3.8 + i) * 0.22, Math.sin(a) * 0.52);
        w.rotation.y = elapsed * 4 + i;
      });
    };
    return { petGroup, tailMesh, mixer: null, animateFx };
  }

  // 🦉✨ Handcrafted Legendary Cosmic Star Owl (นกฮูกจักรวาลปีกดวงดาว — Legendary Gacha)
  if (petType === 'pet_gacha_star_owl') {
    const petGroup = new THREE.Group();
    const indigoColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0x312e81);
    const indigoMat = new THREE.MeshStandardMaterial({
      color: indigoColor,
      emissive: 0x3730a3,
      emissiveIntensity: 0.28,
      roughness: 0.35,
    });
    const nebulaBellyMat = new THREE.MeshStandardMaterial({
      color: 0x6366f1,
      emissive: 0x818cf8,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const goldStarMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xfacc15,
      emissiveIntensity: 0.85,
      metalness: 0.6,
      roughness: 0.2,
    });
    const cyanStarMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // ตัวนกฮูกกลมปุ๊กสีครามดาราจักร + หน้าอกกาแล็กซี่
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 16), indigoMat);
    body.scale.set(0.95, 1.18, 1.02);
    body.position.set(0, 0.58, 0);
    body.castShadow = true;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), nebulaBellyMat);
    belly.scale.set(0.8, 1.05, 0.9);
    belly.position.set(0.14, 0.54, 0);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 6), goldStarMat);
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.35, 0.72, 0);
    petGroup.add(body, belly, beak);

    // ตาโตสีทองเรืองแสง + หูขนตั้ง + ปีกดวงดาวกระพือ
    const wingL = new THREE.Group();
    const wingR = new THREE.Group();
    [-1, 1].forEach((side) => {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.19, 6), indigoMat);
      tuft.position.set(0.04, 0.96, side * 0.17);
      tuft.rotation.x = side * 0.35;
      const eyeRing = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 12), goldStarMat);
      eyeRing.scale.set(0.55, 1, 1);
      eyeRing.position.set(0.27, 0.78, side * 0.12);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), pupilMat);
      pupil.position.set(0.305, 0.78, side * 0.12);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), whiteMat);
      shine.position.set(0.34, 0.805, side * 0.11);
      const talon = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), goldStarMat);
      talon.position.set(0.04, 0.2, side * 0.11);
      petGroup.add(tuft, eyeRing, pupil, shine, talon);

      const pivot = side === -1 ? wingL : wingR;
      pivot.position.set(0, 0.66, side * 0.28);
      const wingMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), indigoMat);
      wingMesh.scale.set(0.9, 0.32, 1.35);
      wingMesh.position.set(-0.04, 0, side * 0.16);
      const starTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), goldStarMat);
      starTip.position.set(-0.04, 0.02, side * 0.42);
      pivot.add(wingMesh, starTip);
      petGroup.add(pivot);
    });

    // มงกุฎจันทร์เสี้ยวลอยเหนือหัว + วงแหวนกาแล็กซี่โคจร
    const moonCrown = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.026, 8, 18, Math.PI * 1.35),
      goldStarMat
    );
    moonCrown.position.set(0.06, 1.09, 0);
    moonCrown.rotation.z = 0.6;
    const galaxyRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.018, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x818cf8, transparent: true, opacity: 0.65 })
    );
    galaxyRing.position.y = 0.56;
    galaxyRing.rotation.x = Math.PI / 2 - 0.35;
    const orbitStars: THREE.Mesh[] = [];
    for (let s = 0; s < 5; s++) {
      const st = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.045, 0),
        s % 2 === 0 ? goldStarMat : cyanStarMat
      );
      petGroup.add(st);
      orbitStars.push(st);
    }
    petGroup.add(moonCrown, galaxyRing);

    const tailMesh = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 6), indigoMat);
    tailMesh.rotation.z = 1.05;
    tailMesh.position.set(-0.34, 0.44, 0);
    petGroup.add(tailMesh);

    const animateFx = (elapsed: number, idx: number) => {
      const flap = Math.sin(elapsed * 8.5 + idx) * 0.45;
      wingL.rotation.x = -flap;
      wingR.rotation.x = flap;
      moonCrown.position.y = 1.09 + Math.sin(elapsed * 3.2 + idx) * 0.04;
      moonCrown.rotation.y = elapsed * 1.8;
      galaxyRing.rotation.z = elapsed * 1.5;
      orbitStars.forEach((st, i) => {
        const a = elapsed * 2.3 + (i / orbitStars.length) * Math.PI * 2;
        st.position.set(Math.cos(a) * 0.48, 0.56 + Math.sin(a) * 0.16, Math.sin(a) * 0.48);
        st.rotation.y = elapsed * 4 + i;
      });
    };
    return { petGroup, tailMesh, mixer: null, animateFx };
  }

  // 🦥🏎️✨ Handcrafted Legendary Zootopia Flash Slothmore in Red Sports Car (แฟลชขับรถแข่งสายฟ้า — Legendary Gacha)
  if (petType === 'pet_gacha_flash_racer') {
    const petGroup = new THREE.Group();
    const carColor = customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex) ? new THREE.Color(customHex) : new THREE.Color(0xdc2626);
    const carMat = new THREE.MeshPhysicalMaterial({
      color: carColor,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.18,
      roughness: 0.14,
      metalness: 0.52,
      clearcoat: 1.0,
    });
    const carbonMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35, metalness: 0.45 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.18 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.22 });
    const stripeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
    const ledWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const tailRedMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    const underNeonMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const nitroBlueMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const nitroOrangeMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

    // วัสดุแฟลชสลอธแบบสมจริงสไตล์ Zootopia (ขนสีน้ำตาลคาราเมล หน้าครีมอุ่น คาดตาช็อกโกแลตลากเฉียงลงแก้ม เสื้อเชิ้ตเขียวอ่อน DMV + เนกไทเหลือง-แดง)
    const slothFurMat = new THREE.MeshStandardMaterial({ color: 0x9b7a56, roughness: 0.65 });
    const slothTuftMat = new THREE.MeshStandardMaterial({ color: 0x826241, roughness: 0.68 });
    const slothBandMat = new THREE.MeshStandardMaterial({ color: 0x472e1d, roughness: 0.62 });
    const slothCreamMat = new THREE.MeshStandardMaterial({ color: 0xf6e7c8, roughness: 0.55 });
    const slothNoseMat = new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.35 });
    const dmvShirtMat = new THREE.MeshStandardMaterial({ color: 0x9ec494, roughness: 0.48 });
    const dmvCollarMat = new THREE.MeshStandardMaterial({ color: 0xb7d8ae, roughness: 0.45 });
    const tieGoldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 });
    const tieBurgundyMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.4 });
    const clawMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.3 });
    const irisMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.2 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // 1. รถสปอร์ตเปิดประทุนสีแดงสดสไตล์ Zootopia (มีซุ้มล้อโค้ง ฝากระโปรงสกู๊ปดำ แถบขาวคู่ ไฟหน้ากลมคู่ 4 ดวง ป้ายหลังสีเหลือง สปอยเลอร์ GT)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.2, 0.62), carMat);
    chassis.position.set(0.02, 0.2, 0);
    chassis.castShadow = true;
    const frontHood = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.56), carMat);
    frontHood.position.set(0.62, 0.19, 0);
    frontHood.rotation.z = -0.09;
    const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.18), carbonMat);
    hoodScoop.position.set(0.56, 0.28, 0);
    const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.48), carbonMat);
    frontGrille.position.set(0.83, 0.17, 0);
    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.6), carMat);
    rearDeck.position.set(-0.46, 0.22, 0);
    const cockpitTrim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.07, 0.5), carbonMat);
    cockpitTrim.position.set(-0.02, 0.31, 0);
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.36), carbonMat);
    seatBack.position.set(-0.26, 0.38, 0);
    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.15, 0.5),
      new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, roughness: 0.1, transparent: true, opacity: 0.48 })
    );
    windshield.position.set(0.32, 0.36, 0);
    windshield.rotation.z = 0.65;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.065, 0.16), goldMat);
    plate.position.set(-0.61, 0.18, 0);
    const underglow = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.028, 0.64), underNeonMat);
    underglow.position.set(0.06, 0.09, 0);
    const spoilerWing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.7), carbonMat);
    spoilerWing.position.set(-0.54, 0.48, 0);
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.02, 8, 16), carbonMat);
    steeringWheel.rotation.y = Math.PI / 2;
    steeringWheel.position.set(0.27, 0.42, 0);
    const steerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 8), chromeMat);
    steerHub.rotation.z = Math.PI / 2;
    steerHub.position.set(0.27, 0.42, 0);
    petGroup.add(
      chassis,
      frontHood,
      hoodScoop,
      frontGrille,
      rearDeck,
      cockpitTrim,
      seatBack,
      windshield,
      plate,
      underglow,
      spoilerWing,
      steeringWheel,
      steerHub
    );

    // แถบรถแข่งสีขาวคู่บนฝากระโปรง + ซุ้มล้อโค้ง 4 มุม
    [-0.08, 0.08].forEach((sz) => {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.018, 0.065), stripeWhiteMat);
      stripe.position.set(0.14, 0.295, sz);
      petGroup.add(stripe);
    });

    // ล้อสปอร์ต 4 ล้อหมุนได้ + ซุ้มล้อโค้งสีแดง + ไฟหน้ากลมคู่ 4 ดวง + ไฟท้าย + ท่อไนโตรคู่
    const wheelHubs: THREE.Group[] = [];
    [-0.36, 0.44].forEach((wx) => {
      [-0.33, 0.33].forEach((wz) => {
        const fender = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), carMat);
        fender.scale.set(1.35, 0.65, 0.55);
        fender.position.set(wx, 0.23, wz * 0.92);
        petGroup.add(fender);

        const wGroup = new THREE.Group();
        wGroup.position.set(wx, 0.135, wz);
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.1, 16), tireMat);
        tire.rotation.x = Math.PI / 2;
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.11, 10), chromeMat);
        rim.rotation.x = Math.PI / 2;
        const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.115), carbonMat);
        const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.14, 0.115), carbonMat);
        wGroup.add(tire, rim, spoke1, spoke2);
        petGroup.add(wGroup);
        wheelHubs.push(wGroup);
      });
    });

    const nitroFlames: THREE.Mesh[] = [];
    [-1, 1].forEach((side) => {
      // ไฟหน้ากลมคู่สไตล์ Muscle Car (ข้างละ 2 ดวง)
      [0.14, 0.23].forEach((hz) => {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), ledWhiteMat);
        lamp.position.set(0.84, 0.18, side * hz);
        petGroup.add(lamp);
      });
      const tailLamp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.065, 0.16), tailRedMat);
      tailLamp.position.set(-0.6, 0.24, side * 0.2);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.035), carbonMat);
      strut.position.set(-0.52, 0.37, side * 0.2);
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.1, 0.022), carMat);
      endplate.position.set(-0.54, 0.48, side * 0.35);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 0.14, 8), chromeMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-0.62, 0.15, side * 0.16);
      const flameOut = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.36, 8), nitroBlueMat);
      flameOut.rotation.z = Math.PI / 2;
      flameOut.position.set(-0.84, 0.15, side * 0.16);
      const flameIn = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.22, 8), nitroOrangeMat);
      flameIn.rotation.z = Math.PI / 2;
      flameIn.position.set(-0.77, 0.15, side * 0.16);
      petGroup.add(tailLamp, strut, endplate, pipe, flameOut, flameIn);
      nitroFlames.push(flameOut, flameIn);
    });

    // 2. น้องแฟลชสลอธ (Flash Slothmore) ขนาดใหญ่เด่นชัดกลางค็อกพิท!
    const flashGroup = new THREE.Group();
    flashGroup.position.set(-0.04, 0.28, 0);

    // เสื้อเชิ้ตสีเขียวอ่อน DMV + ปกเชิ้ตพับ + เนกไทลายเหลืองสลับแดงเข้ม!
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.185, 0.28, 14), dmvShirtMat);
    torso.position.set(0, 0.14, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.1, 10), slothFurMat);
    neck.position.set(0.01, 0.29, 0);
    const tieKnot = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), tieGoldMat);
    tieKnot.position.set(0.145, 0.24, 0);
    const tieBlade = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.2, 4), tieGoldMat);
    tieBlade.rotation.x = Math.PI;
    tieBlade.position.set(0.16, 0.14, 0);
    const tieBand1 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.026, 0.062), tieBurgundyMat);
    tieBand1.position.set(0.165, 0.18, 0);
    const tieBand2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.024, 0.048), tieBurgundyMat);
    tieBand2.position.set(0.165, 0.115, 0);
    flashGroup.add(torso, neck, tieKnot, tieBlade, tieBand1, tieBand2);

    [-1, 1].forEach((side) => {
      const collarFlap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 0.075), dmvCollarMat);
      collarFlap.position.set(0.11, 0.26, side * 0.065);
      collarFlap.rotation.y = side * -0.4;
      collarFlap.rotation.x = side * 0.25;
      flashGroup.add(collarFlap);
    });

    // หัวแฟลชสลอธ 3 นิ้ว (หน้ากว้างรีแบบสลอธแท้ ขนคาราเมลฟูรอบหัว คาดตาน้ำตาลเข้มลากเฉียงยาวลงข้างแก้ม ตาปรือ ยิ้มช้าสุดกวน!)
    const flashHead = new THREE.Group();
    flashHead.position.set(0.01, 0.48, 0);

    // กะโหลกสลอธทรงรีแนวนอน (ไม่มีหูยื่น)
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 18), slothFurMat);
    cranium.scale.set(0.92, 0.88, 1.18);
    cranium.castShadow = true;

    // ปอยผมหน้าม้าเรียบๆ สไตล์แฟลชพาดหน้าผาก (ไม่ใช่หมวกดำ!)
    [-0.14, -0.07, 0, 0.07, 0.14].forEach((fz, idx) => {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 10), idx % 2 === 0 ? slothFurMat : slothTuftMat);
      tuft.scale.set(1.15, 0.52, 0.95);
      tuft.position.set(0.09 - Math.abs(fz) * 0.28, 0.175 - Math.abs(fz) * 0.12, fz);
      flashHead.add(tuft);
    });

    // หน้ากากหน้าสีครีมอ่อน + ปากแก้มอวบยื่นรับรอยยิ้มกว้าง
    const faceMask = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 16), slothCreamMat);
    faceMask.scale.set(0.68, 0.82, 1.08);
    faceMask.position.set(0.11, -0.015, 0);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), slothCreamMat);
    muzzle.scale.set(0.7, 0.56, 1.02);
    muzzle.position.set(0.175, -0.055, 0);

    // จมูกสลอธแบนกว้างสีน้ำตาลเข้ม
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), slothNoseMat);
    nose.scale.set(0.65, 0.58, 1.38);
    nose.position.set(0.26, -0.008, 0);

    // รอยยิ้มกว้างมุมปากยกชิลๆ เอกลักษณ์ของแฟลช! (โค้ง U สมมาตรซ้าย-ขวาแนบแก้มพอดี)
    const grin = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.013, 8, 20, Math.PI),
      slothBandMat
    );
    grin.rotation.set(Math.PI, Math.PI / 2, 0.24);
    grin.position.set(0.238, -0.022, 0);
    // ฟันขาวจางๆ ในรอยยิ้มกวนสมมาตร
    const toothBar = new THREE.Mesh(
      new THREE.TorusGeometry(0.078, 0.009, 6, 16, Math.PI),
      whiteMat
    );
    toothBar.rotation.set(Math.PI, Math.PI / 2, 0.24);
    toothBar.position.set(0.242, -0.028, 0);

    flashHead.add(cranium, faceMask, muzzle, nose, grin, toothBar);

    // แถบคาดตาสลอธสีช็อกโกแลตเข้มลากเฉียงยาวลงข้างแก้ม + ตาห่างปรือง่วง + แก้มยิ้มป่อง!
    [-1, 1].forEach((side) => {
      // แถบคาดตาเฉียงยาว (บนชิดตา -> ล่างลากเฉียงออกข้างแก้มแนบผิวหน้าพอดี)
      const eyeStreak = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.135, 8, 12), slothBandMat);
      eyeStreak.scale.set(0.45, 1.0, 0.85);
      eyeStreak.position.set(0.205, 0.005, side * 0.145);
      eyeStreak.rotation.x = -0.85 * side;
      eyeStreak.rotation.y = side * -0.35;

      const cheekStreakEnd = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), slothBandMat);
      cheekStreakEnd.scale.set(0.45, 0.75, 1.1);
      cheekStreakEnd.position.set(0.155, -0.048, side * 0.205);

      // แก้มยิ้มนุ่มป่อง 2 ข้าง
      const smileCheek = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), slothCreamMat);
      smileCheek.scale.set(0.75, 0.72, 1.05);
      smileCheek.position.set(0.205, -0.068, side * 0.115);

      // ขนแก้มฟูข้างกรอบหน้า
      const cheekFluff = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), slothFurMat);
      cheekFluff.scale.set(0.8, 0.9, 0.75);
      cheekFluff.position.set(0.04, -0.05, side * 0.255);

      // ดวงตาสลอธห่างกัน + เปลือกตาบนปรือลงครึ่งดวงสุดชิล!
      const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), whiteMat);
      eyeWhite.scale.set(0.65, 0.92, 1.02);
      eyeWhite.position.set(0.222, 0.044, side * 0.105);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), irisMat);
      iris.scale.set(0.6, 0.95, 0.95);
      iris.position.set(0.236, 0.04, side * 0.105);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), pupilMat);
      pupil.position.set(0.248, 0.038, side * 0.105);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), whiteMat);
      shine.position.set(0.255, 0.048, side * 0.095);

      // เปลือกตาบนครึ่งวงกลมหนาๆ ปิดตาลงครึ่งหนึ่ง (หัวใจความเหมือนแฟลช!)
      const sleepyLid = new THREE.Mesh(
        new THREE.SphereGeometry(0.049, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
        slothFurMat
      );
      sleepyLid.scale.set(0.75, 0.95, 1.15);
      sleepyLid.position.set(0.225, 0.052, side * 0.105);
      sleepyLid.rotation.x = side * -0.22;
      sleepyLid.rotation.z = -0.18;

      flashHead.add(eyeStreak, cheekStreakEnd, smileCheek, cheekFluff, eyeWhite, iris, pupil, shine, sleepyLid);
    });
    flashGroup.add(flashHead);

    // แขนเสื้อเชิ้ตเขียว + แขนสลอธยาว + กรงเล็บ 3 นิ้วสีงาช้างเกาะบนพวงมาลัย!
    [-1, 1].forEach((side) => {
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.12, 8), dmvShirtMat);
      sleeve.rotation.z = Math.PI / 2 - 0.15;
      sleeve.position.set(0.08, 0.17, side * 0.16);
      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.18, 6, 8), slothFurMat);
      forearm.rotation.z = Math.PI / 2 - 0.1;
      forearm.position.set(0.2, 0.16, side * 0.14);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), slothBandMat);
      paw.position.set(0.3, 0.15, side * 0.105);
      flashGroup.add(sleeve, forearm, paw);
      // กรงเล็บยาว 3 ซี่ของสลอธเกาะพวงมาลัย!
      [-0.022, 0, 0.022].forEach((cz) => {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.068, 5), clawMat);
        claw.rotation.z = -Math.PI / 2 - 0.45;
        claw.position.set(0.335, 0.135, side * 0.105 + cz);
        flashGroup.add(claw);
      });
    });
    petGroup.add(flashGroup);

    // ธงซิ่งลายทองโบกสะบัดบนสปอยเลอร์หลัง (tailMesh) + ประกายสายฟ้าสีทองโคจร!
    const tailMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.02), goldMat);
    tailMesh.position.set(-0.62, 0.58, 0);
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6), chromeMat);
    flagPole.position.set(0.06, -0.04, 0);
    tailMesh.add(flagPole);
    petGroup.add(tailMesh);

    const speedSparks: THREE.Mesh[] = [];
    for (let s = 0; s < 4; s++) {
      const spark = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.038, 0),
        s % 2 === 0 ? goldMat : nitroOrangeMat
      );
      petGroup.add(spark);
      speedSparks.push(spark);
    }

    const animateFx = (elapsed: number, idx: number) => {
      wheelHubs.forEach((w) => {
        w.rotation.z = -elapsed * 16;
      });
      // หันหัวช้าๆ สไตล์แฟลชสลอธแล้วยิ้มชิล!
      flashHead.rotation.y = Math.sin(elapsed * 0.9 + idx) * 0.22;
      flashHead.rotation.z = Math.sin(elapsed * 1.4 + idx) * 0.06;
      nitroFlames.forEach((fl, i) => {
        const flicker = 0.78 + Math.abs(Math.sin(elapsed * 28 + i * 1.3)) * 0.55;
        fl.scale.set(1, flicker, 1);
      });
      speedSparks.forEach((sp, i) => {
        const phase = (elapsed * 2.6 + i * 0.25 + idx * 0.1) % 1;
        sp.position.set(
          0.55 - phase * 1.5,
          0.18 + Math.sin(elapsed * 6 + i * 2) * 0.12,
          (i % 2 === 0 ? 1 : -1) * (0.4 + phase * 0.16)
        );
        sp.rotation.y = elapsed * 6 + i;
      });
    };
    return { petGroup, tailMesh, mixer: null, animateFx };
  }
  const palette = PET_COLORS[petType];
  const baseType = palette.baseSpecies;
  const petGroup = new THREE.Group();
  const fallbackPetBody = new THREE.Group();
  const petGearOverlay = new THREE.Group();
  petGroup.add(fallbackPetBody, petGearOverlay);

  const bodyMat = new THREE.MeshStandardMaterial({ color: palette.body, roughness: 0.45 });
  const accentMat = new THREE.MeshStandardMaterial({ color: palette.accent, roughness: 0.45 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x18181b });

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), bodyMat);
  torso.scale.set(1.25, 0.85, 0.85);
  torso.position.y = 0.36;
  torso.castShadow = true;
  fallbackPetBody.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), bodyMat);
  head.position.set(0.32, 0.54, 0);
  head.castShadow = true;
  fallbackPetBody.add(head);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), eyeMat);
  eyeL.position.set(0.51, 0.59, -0.09);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), eyeMat);
  eyeR.position.set(0.51, 0.59, 0.09);
  fallbackPetBody.add(eyeL, eyeR);

  if (baseType === 'dog' || baseType === 'fox') {
    const earGeo = new THREE.ConeGeometry(0.075, 0.2, 8);
    const earL = new THREE.Mesh(earGeo, bodyMat);
    earL.position.set(0.3, 0.76, -0.14);
    const earR = new THREE.Mesh(earGeo, bodyMat);
    earR.position.set(0.3, 0.76, 0.14);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), accentMat);
    snout.position.set(0.52, 0.5, 0);
    fallbackPetBody.add(earL, earR, snout);
  } else if (baseType === 'bear') {
    const earGeo = new THREE.SphereGeometry(0.08, 10, 10);
    const earL = new THREE.Mesh(earGeo, bodyMat);
    earL.position.set(0.3, 0.76, -0.15);
    const earR = new THREE.Mesh(earGeo, bodyMat);
    earR.position.set(0.3, 0.76, 0.15);
    fallbackPetBody.add(earL, earR);
  } else if (baseType === 'cat') {
    const earGeo = new THREE.ConeGeometry(0.07, 0.18, 8);
    const earL = new THREE.Mesh(earGeo, bodyMat);
    earL.position.set(0.3, 0.78, -0.12);
    const earR = new THREE.Mesh(earGeo, bodyMat);
    earR.position.set(0.3, 0.78, 0.12);
    fallbackPetBody.add(earL, earR);
  } else if (baseType === 'rabbit') {
    const earGeo = new THREE.CylinderGeometry(0.04, 0.05, 0.34, 10);
    const earL = new THREE.Mesh(earGeo, bodyMat);
    earL.position.set(0.28, 0.85, -0.09);
    const earR = new THREE.Mesh(earGeo, bodyMat);
    earR.position.set(0.28, 0.85, 0.09);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), accentMat);
    nose.position.set(0.55, 0.52, 0);
    fallbackPetBody.add(earL, earR, nose);
  } else if (baseType === 'pig') {
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 12), accentMat);
    snout.rotation.z = Math.PI / 2;
    snout.position.set(0.55, 0.5, 0);
    const earGeo = new THREE.ConeGeometry(0.06, 0.12, 8);
    const earL = new THREE.Mesh(earGeo, accentMat);
    earL.position.set(0.3, 0.76, -0.13);
    const earR = new THREE.Mesh(earGeo, accentMat);
    earR.position.set(0.3, 0.76, 0.13);
    fallbackPetBody.add(snout, earL, earR);
  }

  // Pet Gear Props (สวมทับบนโมเดล .glb สัตว์เลี้ยงด้วย)
  if (petType === 'pet_corgi_cape' || petType === 'pet_fox_scarf') {
    const capeColor = petType === 'pet_fox_scarf' ? 0x2563eb : 0xef4444;
    const cape = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.045, 0.34),
      new THREE.MeshStandardMaterial({ color: capeColor, roughness: 0.4 })
    );
    cape.position.set(-0.08, 0.54, 0);
    cape.rotation.z = 0.22;
    petGearOverlay.add(cape);
  } else if (petType === 'pet_bear_shield') {
    const miniShield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.14, 0.05, 6),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.25 })
    );
    miniShield.rotation.x = Math.PI / 2;
    miniShield.position.set(0.05, 0.48, 0.28);
    petGearOverlay.add(miniShield);
  } else if (petType === 'pet_cat_crown' || petType === 'pet_pig_chef') {
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.09, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.2 })
    );
    crown.position.set(0.12, 0.92, 0);
    petGearOverlay.add(crown);
  } else if (petType === 'pet_bunny_wings') {
    const wMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xf472b6,
      emissiveIntensity: 0.35,
    });
    [-0.24, 0.24].forEach((wz) => {
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), wMat);
      w.scale.set(0.4, 1.3, 0.8);
      w.position.set(-0.04, 0.55, wz);
      petGearOverlay.add(w);
    });
  } else if (petType === 'pet_orange_tabby') {
    // ปลอกคอแดงกระดิ่งทอง (เข้ากับโมเดล cat_pet.glb)
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.03, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
    );
    collar.rotation.y = Math.PI / 2;
    collar.position.set(0.14, 0.42, 0);
    const bell = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 })
    );
    bell.position.set(0.28, 0.34, 0);
    petGearOverlay.add(collar, bell);
  } else if (petType === 'pet_shiba') {
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.19, 0.045, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 })
    );
    scarf.rotation.y = Math.PI / 2;
    scarf.position.set(0.22, 0.46, 0);
    petGearOverlay.add(scarf);
  } else if (petType === 'pet_panda') {
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 });
    [-0.14, 0.14].forEach((ez) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), blackMat);
      ear.position.set(0.3, 0.78, ez);
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), blackMat);
      patch.position.set(0.49, 0.58, ez * 0.65);
      fallbackPetBody.add(ear, patch);
    });
    const bamboo = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.36, 8),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 })
    );
    bamboo.rotation.x = Math.PI / 2;
    bamboo.rotation.z = 0.2;
    bamboo.position.set(0.22, 0.48, 0.12);
    petGearOverlay.add(bamboo);
  } else if (petType === 'pet_capybara' || petType === 'pet_capybara_orange') {
    const orange = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 })
    );
    orange.position.set(0.06, 0.94, 0);
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.03, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x22c55e })
    );
    leaf.position.set(0.06, 1.05, 0.03);
    petGearOverlay.add(orange, leaf);
    if (petType === 'pet_capybara_orange') {
      const topOrange = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.35 })
      );
      topOrange.position.set(0.06, 1.11, 0);
      leaf.position.set(0.06, 1.2, 0.02);
      const scarf = new THREE.Mesh(
        new THREE.TorusGeometry(0.22, 0.05, 8, 16),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 })
      );
      scarf.rotation.x = Math.PI / 2;
      scarf.position.set(0.12, 0.44, 0);
      petGearOverlay.add(topOrange, scarf);
    }
  } else if (petType === 'pet_gacha_axolotl') {
    // เหงือกฟูสีชมพูเข้ม 3 คู่ซ้าย-ขวา + หางปลาสีชมพูพาสเทล
    const gillMat = new THREE.MeshStandardMaterial({
      color: 0xec4899,
      emissive: 0xbe185d,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    for (const side of [-1, 1]) {
      for (let g = 0; g < 3; g++) {
        const gill = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.14, 4, 8), gillMat);
        gill.position.set(0.18, 0.62 + (g - 1) * 0.09, side * 0.32);
        gill.rotation.x = side * (1.2 + (g - 1) * 0.22);
        petGearOverlay.add(gill);
      }
    }
    const tailFin = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.42, 8),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 })
    );
    tailFin.rotation.z = Math.PI / 2;
    tailFin.position.set(-0.48, 0.34, 0);
    petGearOverlay.add(tailFin);
  } else if (petType === 'pet_penguin' || petType === 'pet_duckling') {
    const beak = new THREE.Mesh(
      new THREE.ConeGeometry(0.07, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 })
    );
    beak.rotation.z = -Math.PI / 2;
    beak.position.set(0.58, 0.51, 0);
    fallbackPetBody.add(beak);
    if (petType === 'pet_penguin') {
      const belly = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
      );
      belly.position.set(0.08, 0.34, 0);
      const bow = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.07, 0.18),
        new THREE.MeshStandardMaterial({ color: 0xef4444 })
      );
      bow.position.set(0.36, 0.42, 0);
      petGearOverlay.add(belly, bow);
    }
  } else if (petType === 'pet_frog') {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    [-0.1, 0.1].forEach((fz) => {
      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), bodyMat);
      bump.position.set(0.36, 0.74, fz);
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), whiteMat);
      sclera.position.set(0.43, 0.75, fz);
      fallbackPetBody.add(bump, sclera);
    });
  } else if (petType === 'pet_black_cat') {
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x581c87, roughness: 0.4 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 14), hatMat);
    brim.position.set(0.08, 0.88, 0);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 12), hatMat);
    cone.position.set(0.06, 1.04, 0);
    cone.rotation.z = 0.18;
    petGearOverlay.add(brim, cone);
  } else if (petType === 'pet_hamster') {
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.5 });
    [-0.16, 0.16].forEach((cz) => {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), cheekMat);
      cheek.position.set(0.44, 0.49, cz);
      fallbackPetBody.add(cheek);
    });
  } else if (petType === 'pet_seal') {
    const flipperGeo = new THREE.BoxGeometry(0.18, 0.04, 0.26);
    [-0.28, 0.28].forEach((sz) => {
      const fl = new THREE.Mesh(flipperGeo, bodyMat);
      fl.position.set(0.06, 0.24, sz);
      fallbackPetBody.add(fl);
    });
  } else if (petType === 'pet_gacha_slime') {
    torso.scale.set(1.2, 1.05, 1.2);
    head.visible = false;
    const crownDrop = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x86efac, emissive: 0x4ade80, emissiveIntensity: 0.45 })
    );
    crownDrop.position.set(0, 0.72, 0);
    petGearOverlay.add(crownDrop);
  } else if (petType === 'pet_gacha_ghost') {
    const sheet = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.72, 16),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xc084fc,
        emissiveIntensity: 0.32,
        transparent: true,
        opacity: 0.9,
      })
    );
    sheet.position.set(0.1, 0.55, 0);
    petGearOverlay.add(sheet);
  } else if (petType === 'pet_gacha_unicorn') {
    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.045, 0.26, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 })
    );
    horn.position.set(0.42, 0.82, 0);
    horn.rotation.z = -0.35;
    const mane = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.14, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xf472b6, emissiveIntensity: 0.25 })
    );
    mane.position.set(0.18, 0.72, 0);
    petGearOverlay.add(horn, mane);
  } else if (petType === 'pet_gacha_dragon') {
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xf97316,
      emissiveIntensity: 0.4,
    });
    [-0.26, 0.26].forEach((dz) => {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 6), wingMat);
      wing.position.set(-0.04, 0.62, dz);
      wing.rotation.x = dz > 0 ? 0.7 : -0.7;
      petGearOverlay.add(wing);
    });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, metalness: 0.75 });
    [-0.09, 0.09].forEach((hz) => {
      const h = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 8), hornMat);
      h.position.set(0.28, 0.8, hz);
      petGearOverlay.add(h);
    });
  }

  const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8);
  [
    [0.2, 0.12, -0.14],
    [0.2, 0.12, 0.14],
    [-0.2, 0.12, -0.14],
    [-0.2, 0.12, 0.14],
  ].forEach(([lx, ly, lz]) => {
    const leg = new THREE.Mesh(legGeo, bodyMat);
    leg.position.set(lx, ly, lz);
    fallbackPetBody.add(leg);
  });

  const tailMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.045, baseType === 'rabbit' ? 0.12 : 0.26, 8),
    baseType === 'rabbit' ? accentMat : bodyMat
  );
  tailMesh.position.set(-0.38, 0.45, 0);
  tailMesh.rotation.z = 0.7;
  fallbackPetBody.add(tailMesh);

  let leashMesh: THREE.Mesh | undefined;
  if (baseType === 'dog') {
    leashMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 1, 8),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    leashMesh.rotation.z = Math.PI / 2;
  }

  const petParts: PetMeshParts = { petGroup, tailMesh, leashMesh, mixer: null };

  if (customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)) {
    applyCustomDyeToGroup(petGearOverlay, customHex, palette.accent);
    applyCustomDyeToGroup(fallbackPetBody, customHex, palette.body);
  }

  const petGlbUrl = PET_GLB_MAP[petType];
  if (petGlbUrl) {
    loadNormalizedGLB(petGlbUrl, 0.92, true)
      .then((res) => {
        if (petGroup.userData.disposed) return;
        fallbackPetBody.visible = false;
        const effectiveTint =
          customHex && /^#[0-9A-Fa-f]{6}$/.test(customHex)
            ? customHex
            : petType === 'pet_orange_tabby' || petType === 'pet_cat_crown'
              ? '#FB923C'
              : undefined;
        if (effectiveTint) {
          recolorGlbGroup(res.group, effectiveTint);
        }
        petGroup.add(res.group);
        petParts.mixer = res.mixer;
      })
      .catch(() => {
        // Fallback to procedural pet mesh silently
      });
  }

  return petParts;
}

export function animatePetMotion(
  petParts: PetMeshParts,
  ownerParts: CharacterMeshParts,
  petType: string,
  isCloseToFinish: boolean,
  elapsed: number,
  idx: number
) {
  const baseType = PET_COLORS[petType]?.baseSpecies || petType;
  const t = elapsed * 8 + idx;
  let targetX = 0.9;
  let targetZ = 0.65;
  let hop = petParts.mixer ? 0.02 : Math.abs(Math.sin(t)) * 0.15;

  if (petType === 'pet_gacha_flash_racer') {
    targetX = isCloseToFinish ? 1.35 : 1.05;
    targetZ = 0.74;
    hop = 0.012 + Math.abs(Math.sin(elapsed * 22 + idx)) * 0.016;
  } else if (baseType === 'dog') {
    if (!isCloseToFinish) {
      targetX = 1.35;
      targetZ = 0.35;
      hop = petParts.mixer ? 0.02 : Math.abs(Math.sin(t * 1.3)) * 0.2;
      if (!ownerParts.mixer) {
        ownerParts.bounceGroup.rotation.z = 0.14 + Math.sin(t) * 0.04;
      }
    } else {
      targetX = -1.25;
      targetZ = 0.45;
      hop = petParts.mixer ? 0.02 : Math.abs(Math.sin(t)) * 0.14;
    }
  } else if (baseType === 'fox') {
    targetX = isCloseToFinish ? 1.15 : 0.95;
    targetZ = 0.62;
    hop = petParts.mixer ? 0.03 : Math.abs(Math.sin(t * 1.25)) * 0.2;
  } else if (baseType === 'bear') {
    targetX = -0.85;
    targetZ = -0.68;
    hop = petParts.mixer ? 0.02 : Math.abs(Math.sin(t * 0.8)) * 0.1;
  } else if (baseType === 'cat') {
    if (!isCloseToFinish) {
      targetX = -1.15;
      targetZ = 0.55;
      hop = petParts.mixer ? 0.01 : Math.abs(Math.sin(t * 0.4)) * 0.04;
    } else {
      targetX = 0.75;
      targetZ = 0.65;
      hop = petParts.mixer ? 0.02 : Math.abs(Math.sin(t * 1.1)) * 0.18;
    }
  } else if (baseType === 'rabbit') {
    targetX = isCloseToFinish ? 0.85 : 1.25;
    targetZ = -0.58;
    hop = petParts.mixer ? 0.05 * Math.abs(Math.sin(t * 1.4)) : Math.abs(Math.sin(t * 1.4)) * 0.34;
  } else if (baseType === 'pig') {
    targetX = isCloseToFinish ? 1.2 : -1.05;
    targetZ = 0.58;
    hop = petParts.mixer ? 0.02 : Math.abs(Math.sin(t * (isCloseToFinish ? 1.2 : 0.6))) * 0.12;
  }

  petParts.petGroup.position.set(targetX, hop, targetZ);
  petParts.tailMesh.rotation.y = Math.sin(elapsed * 14) * 0.5;
  petParts.animateFx?.(elapsed, idx);

  if (petParts.leashMesh) {
    const start = new THREE.Vector3(0.1, 1.05, 0.72);
    const end = new THREE.Vector3(targetX + 0.25, hop + 0.48, targetZ);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dist = start.distanceTo(end);
    petParts.leashMesh.position.copy(mid);
    petParts.leashMesh.scale.set(1, dist, 1);
    petParts.leashMesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      end.clone().sub(start).normalize()
    );
  }
}

const FLOWER_COLORS = [0xff4d8d, 0xfacc15, 0xc084fc, 0x38bdf8, 0xfb7185];

export function buildFlowerMesh(idx: number): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.28, 6),
    new THREE.MeshStandardMaterial({ color: 0x22c55e })
  );
  stem.position.y = 0.14;
  const petal = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({ color: FLOWER_COLORS[idx % FLOWER_COLORS.length], roughness: 0.4 })
  );
  petal.position.y = 0.28;
  const center = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe600 })
  );
  center.position.y = 0.33;
  g.add(stem, petal, center);
  return g;
}

/**
 * 3D Blazing Fireball / Spirit Flame Orb thrown when cheering ("เติมไฟ")!
 */
export function buildFireOrbProjectileMesh(): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  const midGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.78 })
  );
  const outerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.44, 0.95, 10),
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.65 })
  );
  outerFlame.position.y = 0.26;
  g.add(core, midGlow, outerFlame);
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const spark = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.38, 6),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfacc15 : 0xfb923c })
    );
    spark.position.set(Math.cos(ang) * 0.36, 0.12, Math.sin(ang) * 0.36);
    g.add(spark);
  }
  return g;
}

/**
 * Small 3D Blazing Campfire / Flame Torch placed beside fueled competitors!
 */
export function buildFireEmberPileMesh(idx: number): THREE.Group {
  const g = new THREE.Group();
  const isSuperGold = idx >= 5;
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.16, 0.08, 8),
    new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.8 })
  );
  base.position.y = 0.04;
  const outer = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.34, 8),
    new THREE.MeshBasicMaterial({
      color: isSuperGold ? 0xfacc15 : 0xf97316,
      transparent: true,
      opacity: 0.88,
    })
  );
  outer.position.y = 0.22;
  const inner = new THREE.Mesh(
    new THREE.ConeGeometry(0.075, 0.22, 7),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  inner.position.y = 0.19;
  g.add(base, outer, inner);
  return g;
}

export function buildFoodPileMesh(idx: number): THREE.Group {
  const g = new THREE.Group();
  const variant = idx % 3;
  if (variant === 0) {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.07, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 })
    );
    box.position.y = 0.035;
    const label = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.08, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    label.position.y = 0.035;
    g.add(box, label);
  } else if (variant === 1) {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.07, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0xfdba74, roughness: 0.4 })
    );
    cup.position.y = 0.11;
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6),
      new THREE.MeshStandardMaterial({ color: 0xff4d8d })
    );
    straw.position.y = 0.25;
    g.add(cup, straw);
  } else {
    const cake = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 })
    );
    cake.position.y = 0.07;
    const cherry = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    cherry.position.y = 0.16;
    g.add(cake, cherry);
  }
  return g;
}

export function buildDeliveryRider(): THREE.Group {
  const rider = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.24, 0.44),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 })
  );
  body.position.y = 0.28;
  body.castShadow = true;

  const wheelGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.12, 12);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x18181b });
  const wFront = new THREE.Mesh(wheelGeo, wheelMat);
  wFront.rotation.x = Math.PI / 2;
  wFront.position.set(0.36, 0.18, 0);
  const wBack = wFront.clone();
  wBack.position.set(-0.36, 0.18, 0);

  const foodBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.38, 0.42),
    new THREE.MeshStandardMaterial({ color: 0xff4d8d, roughness: 0.35 })
  );
  foodBox.position.set(-0.28, 0.58, 0);
  foodBox.castShadow = true;

  const driver = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 })
  );
  driver.position.set(0.18, 0.62, 0);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 })
  );
  helmet.position.set(0.2, 0.94, 0);

  rider.add(body, wFront, wBack, foodBox, driver, helmet);
  return rider;
}

function makeArenaSignTexture(title: string, subtitle: string, bg: string, border: string, textColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = border;
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 492, 172);
    ctx.fillStyle = textColor;
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 74);
    ctx.font = 'bold 30px sans-serif';
    ctx.globalAlpha = 0.88;
    ctx.fillText(subtitle, 256, 132);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the Full-Body 3D Real-Person Arena Guard ("พี่ยามคุมลู่สายกิน"):
 * - Seamless 3D sculpted human head with custom front-hemisphere UV projection & dynamic skin-tone matching
 * - Organic 3D crew-cut spiky black hair, 3D ears & stocky neck
 * - Full-body outfit from reference photo: crisp white crew-neck t-shirt, silver chain necklace,
 *   red lanyard + chrome security whistle, SECURITY armband, shorts, slides,
 *   holding his plate of roast pork (left hand) & gleaming 4-prong silver fork (right hand)!
 */
export function buildCustomGuardCharacter(faceImageUrl = '/images/guard_face_tex.jpg'): {
  rootGroup: THREE.Group;
  bounceGroup: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  normalEyes: THREE.Group;
  happyFace: THREE.Group;
  angryFace: THREE.Group;
} {
  const rootGroup = new THREE.Group();
  rootGroup.add(
    createSoftContactShadowMesh(0.88, 0.88, { y: CONTACT_SHADOW_DEFAULT_Y, opacity: 0.28 })
  );
  const bounceGroup = new THREE.Group();
  rootGroup.add(bounceGroup);

  // Base warm skin material (dynamically synced to exact border skin tone of face texture once loaded)
  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('rgb(199, 142, 110)'),
    roughness: 0.64,
    metalness: 0.02,
  });

  // Offscreen canvas for guaranteed 100% seamless edge blending on the 3D head sphere
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 512;
  faceCanvas.height = 512;
  const fCtx = faceCanvas.getContext('2d');
  if (fCtx) {
    fCtx.fillStyle = 'rgb(199, 142, 110)';
    fCtx.fillRect(0, 0, 512, 512);
  }
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;

  const headFaceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.62,
    metalness: 0.02,
  });

  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!fCtx) return;
      fCtx.drawImage(img, 0, 0, 512, 512);
      // Sample border pixels around the padded skin margin to match 3D neck/ears/arms seamlessly
      const sampleCoords: [number, number][] = [
        [14, 256],
        [498, 256],
        [256, 14],
        [14, 140],
        [498, 140],
        [14, 380],
        [498, 380],
      ];
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      sampleCoords.forEach(([sx, sy]) => {
        const d = fCtx.getImageData(sx, sy, 1, 1).data;
        rSum += d[0];
        gSum += d[1];
        bSum += d[2];
      });
      const avgR = Math.round(rSum / sampleCoords.length);
      const avgG = Math.round(gSum / sampleCoords.length);
      const avgB = Math.round(bSum / sampleCoords.length);
      const skinCss = `rgb(${avgR}, ${avgG}, ${avgB})`;

      // Feather outer rim of canvas into pure uniform skinCss so side/back UVs have zero seam
      const radGrad = fCtx.createRadialGradient(256, 256, 198, 256, 256, 254);
      radGrad.addColorStop(0, `rgba(${avgR}, ${avgG}, ${avgB}, 0)`);
      radGrad.addColorStop(0.75, `rgba(${avgR}, ${avgG}, ${avgB}, 0.55)`);
      radGrad.addColorStop(1, `rgba(${avgR}, ${avgG}, ${avgB}, 1)`);
      fCtx.fillStyle = radGrad;
      fCtx.fillRect(0, 0, 512, 512);

      // Guarantee outer 8px frame is 100% solid skinCss
      fCtx.strokeStyle = skinCss;
      fCtx.lineWidth = 16;
      fCtx.strokeRect(0, 0, 512, 512);

      skinMat.color.set(skinCss);
      skinMat.needsUpdate = true;
      faceTex.needsUpdate = true;
    };
    img.src = faceImageUrl;
  }

  // 1. Sculpted 3D Human Head with Custom Front-Hemisphere UV Projection
  const headGeo = new THREE.SphereGeometry(1, 44, 38);
  const hPos = headGeo.getAttribute('position') as THREE.BufferAttribute;
  const hUv = headGeo.getAttribute('uv') as THREE.BufferAttribute;

  for (let i = 0; i < hPos.count; i++) {
    const nx = hPos.getX(i);
    const ny = hPos.getY(i);
    const nz = hPos.getZ(i);

    // Subtle 3D anatomical relief: plump cheeks, 3D nose bridge/tip & full chin
    let rx = nx * 0.54;
    let ry = ny * 0.6;
    let rz = nz * 0.55;

    if (nx > 0.25) {
      // Plump lower cheeks
      const cheekFactor =
        Math.exp(-Math.pow((ny + 0.22) / 0.34, 2)) *
        Math.exp(-Math.pow((Math.abs(nz) - 0.38) / 0.32, 2)) *
        Math.max(0, nx);
      rx += cheekFactor * 0.045;
      rz += Math.sign(nz) * cheekFactor * 0.052;

      // 3D Nose tip & bridge
      const noseFactor =
        Math.exp(-Math.pow((ny + 0.01) / 0.17, 2)) *
        Math.exp(-Math.pow(nz / 0.15, 2)) *
        Math.pow(Math.max(0, nx), 2);
      rx += noseFactor * 0.068;

      // Rounded chin fullness
      const chinFactor =
        Math.exp(-Math.pow((ny + 0.58) / 0.24, 2)) *
        Math.exp(-Math.pow(nz / 0.32, 2)) *
        Math.max(0, nx);
      rx += chinFactor * 0.032;
      ry -= chinFactor * 0.02;
    }

    hPos.setXYZ(i, rx, ry, rz);

    // Seamless front-face UV projection fading into solid skin border at temples/back
    if (nx > 0.05) {
      const uFace = Math.max(0.02, Math.min(0.98, 0.5 - (nz / 0.83) * 0.45));
      const vFace = Math.max(0.02, Math.min(0.98, 0.51 + (ny / 0.72) * 0.46));
      let t = Math.max(0, Math.min(1, (nx - 0.05) / 0.28));
      t = t * t * (3 - 2 * t);
      const u = 0.012 * (1 - t) + uFace * t;
      const v = 0.5 * (1 - t) + vFace * t;
      hUv.setXY(i, u, v);
    } else {
      hUv.setXY(i, 0.012, 0.5);
    }
  }
  headGeo.computeVertexNormals();

  const headGroup = new THREE.Group();
  headGroup.position.set(0.04, 2.12, 0);
  const headMesh = new THREE.Mesh(headGeo, headFaceMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // 2. Organic 3D Short Spiky Black Crew-Cut Hair (ทรงผมสั้นเกรียนธรรมชาติเหมือนในรูป)
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.92 });
  const hairGeo = new THREE.SphereGeometry(1, 40, 32);
  const hrPos = hairGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < hrPos.count; i++) {
    const nx = hrPos.getX(i);
    const ny = hrPos.getY(i);
    const nz = hrPos.getZ(i);

    // Hairline contour: high above forehead (+X), curving down at temples, around ears, and low at nape (-X)
    let hairlineY = 0.57;
    if (nx > 0.2) {
      hairlineY = 0.57 - Math.pow(Math.abs(nz), 1.8) * 0.34;
    } else if (nx > -0.18) {
      // Sideburns & ear arch
      const earArch = Math.exp(-Math.pow((nx + 0.02) / 0.16, 2)) * 0.16;
      hairlineY = 0.08 + earArch;
    } else {
      hairlineY = -0.56;
    }

    if (ny > hairlineY) {
      const distAbove = Math.min(1, (ny - hairlineY) / 0.25);
      const spikeNoise =
        (Math.sin(nx * 29 + nz * 23) * 0.5 + Math.cos(ny * 31 - nz * 19) * 0.5) * 0.022;
      const swell = 1.0 + distAbove * 0.068 + spikeNoise;
      hrPos.setXYZ(i, nx * 0.54 * swell, ny * 0.6 * (swell + 0.018), nz * 0.55 * swell);
    } else {
      // Tuck cleanly inside the head sphere
      hrPos.setXYZ(i, nx * 0.42, ny * 0.46, nz * 0.42);
    }
  }
  hairGeo.computeVertexNormals();
  const hairCap = new THREE.Mesh(hairGeo, hairMat);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Subtle fuzzy crew-cut micro-tufts along top crown
  for (let t = 0; t < 18; t++) {
    const a = (t / 18) * Math.PI * 2;
    const r = 0.14 + (t % 3) * 0.11;
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.16, 5), hairMat);
    const tx = Math.cos(a) * r - 0.04;
    const tz = Math.sin(a) * r;
    tuft.position.set(tx, 0.61 - r * 0.18, tz);
    tuft.rotation.z = -tx * 0.45;
    tuft.rotation.x = tz * 0.45;
    headGroup.add(tuft);
  }

  // 3. 3D Human Ears & Stocky Neck
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), skinMat);
    ear.scale.set(0.55, 1.15, 0.72);
    ear.position.set(-0.02, -0.03, side * 0.54);
    ear.castShadow = true;
    headGroup.add(ear);
  });
  bounceGroup.add(headGroup);

  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 0.36, 16), skinMat);
  neckMesh.position.set(0.02, 1.54, 0);
  bounceGroup.add(neckMesh);

  // 4. Stocky Torso in Crisp White Crew-Neck T-Shirt + Silver Chain Necklace + Security Whistle
  const whiteShirtMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.68 });
  const collarMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
  const silverMetalMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.88,
    roughness: 0.18,
  });

  // Upper chest & shoulders
  const chestMesh = new THREE.Mesh(new THREE.SphereGeometry(0.66, 24, 20), whiteShirtMat);
  chestMesh.scale.set(0.95, 0.92, 1.06);
  chestMesh.position.set(0.02, 1.12, 0);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;

  // Plump white t-shirt belly & hem
  const bellyShirt = new THREE.Mesh(new THREE.SphereGeometry(0.68, 24, 20), whiteShirtMat);
  bellyShirt.scale.set(1.06, 0.88, 1.04);
  bellyShirt.position.set(0.08, 0.88, 0);
  bellyShirt.castShadow = true;

  const shirtHem = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.68, 0.28, 22), whiteShirtMat);
  shirtHem.position.set(0.04, 0.66, 0);
  shirtHem.castShadow = true;

  // Crew-neck ribbed collar ring
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.048, 10, 24), collarMat);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.rotation.y = 0.16;
  collarRing.position.set(0.05, 1.44, 0);

  // Silver chain necklace peeking at the collar (matching uploaded photo!)
  const silverChain = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.02, 8, 24), silverMetalMat);
  silverChain.rotation.x = Math.PI / 2;
  silverChain.rotation.y = 0.22;
  silverChain.position.set(0.06, 1.47, 0);

  // Red Security Lanyard + Chrome Whistle + Gold SECURITY Star Badge on chest
  const lanyardMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.55 });
  const lanyardLoop = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.024, 8, 24), lanyardMat);
  lanyardLoop.rotation.y = Math.PI / 2;
  lanyardLoop.rotation.z = -0.58;
  lanyardLoop.position.set(0.36, 1.24, 0);

  const whistleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.14, 12), silverMetalMat);
  whistleBody.rotation.x = Math.PI / 2;
  whistleBody.position.set(0.68, 1.02, 0);

  const goldBadgeMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.72,
    roughness: 0.24,
  });
  const secBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 6), goldBadgeMat);
  secBadge.rotation.z = Math.PI / 2;
  secBadge.position.set(0.61, 1.24, -0.26);

  bounceGroup.add(
    chestMesh,
    bellyShirt,
    shirtHem,
    collarRing,
    silverChain,
    lanyardLoop,
    whistleBody,
    secBadge
  );

  // 5. Left & Right Arms (Short White T-Shirt Sleeves + Plump Forearms + Plate of Pork & Giant Silver Fork!)
  const buildGuardArm = (isRight: boolean) => {
    const armPivot = new THREE.Group();
    const zSign = isRight ? -1 : 1; // Facing +X: character's right arm is at -Z, left arm is at +Z
    armPivot.position.set(0.02, 1.28, zSign * 0.68);

    // White T-shirt short sleeve
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.36, 14), whiteShirtMat);
    sleeve.position.set(0.04, -0.1, zSign * 0.05);
    sleeve.rotation.x = zSign * 0.18;
    sleeve.rotation.z = 0.22;
    sleeve.castShadow = true;
    armPivot.add(sleeve);

    // Red & Gold SECURITY armband on left sleeve
    if (!isRight) {
      const armband = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.12, 14), lanyardMat);
      armband.position.copy(sleeve.position);
      armband.rotation.copy(sleeve.rotation);
      const goldStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.035, 14), goldBadgeMat);
      goldStripe.position.copy(sleeve.position);
      goldStripe.rotation.copy(sleeve.rotation);
      armPivot.add(armband, goldStripe);
    }

    // Bare skin forearm & chubby hand reaching forward
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.32, 8, 12), skinMat);
    forearm.position.set(0.24, -0.34, zSign * 0.08);
    forearm.rotation.z = 0.88;
    forearm.castShadow = true;

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), skinMat);
    hand.position.set(0.44, -0.44, zSign * 0.06);
    armPivot.add(forearm, hand);

    if (isRight) {
      // Gleaming 4-Prong Silver Fork (ส้อมเงินคู่ใจจากในรูปจริง!) held upright/angled ready for action
      const forkGroup = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.075), silverMetalMat);
      handle.position.y = 0.2;
      const headPlate = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.24), silverMetalMat);
      headPlate.position.y = 0.62;
      forkGroup.add(handle, headPlate);
      [-0.09, -0.03, 0.03, 0.09].forEach((pz) => {
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.28, 6), silverMetalMat);
        prong.position.set(0, 0.82, pz);
        forkGroup.add(prong);
      });
      forkGroup.position.set(0.48, -0.38, zSign * 0.05);
      forkGroup.rotation.z = -0.42;
      forkGroup.rotation.x = 0.15;
      armPivot.add(forkGroup);
    } else {
      // Purple-Blue Stoneware Plate with Golden Roast Pork Cubes (จานหมูกรอบจากในรูปจริง!)
      const plateGroup = new THREE.Group();
      const plateRim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.32, 0.07, 18),
        new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.35 })
      );
      const plateInner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.3, 0.075, 18),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.32 })
      );
      plateGroup.add(plateRim, plateInner);
      const porkMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.55 });
      const porkFatMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 });
      [
        [0.08, 0.06, -0.06, 0.2],
        [-0.1, 0.06, 0.09, -0.4],
        [0.05, 0.06, 0.14, 0.7],
      ].forEach(([px, py, pz, pr]) => {
        const piece = new THREE.Group();
        const meat = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.12), porkMat);
        const fat = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 0.12), porkFatMat);
        fat.position.y = 0.045;
        piece.add(meat, fat);
        piece.position.set(px, py, pz);
        piece.rotation.y = pr;
        plateGroup.add(piece);
      });
      plateGroup.position.set(0.58, -0.44, zSign * 0.02);
      armPivot.add(plateGroup);
    }

    return armPivot;
  };

  const armL = buildGuardArm(false);
  const armR = buildGuardArm(true);
  bounceGroup.add(armL, armR);

  // 6. Stocky Legs in Navy Cargo Shorts & Comfy Beach Slides
  const shortsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
  const slideMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.5 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  const hipsShorts = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.58, 0.26, 20), shortsMat);
  hipsShorts.position.set(0.02, 0.52, 0);
  bounceGroup.add(hipsShorts);

  const buildGuardLeg = (zSign: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(0.02, 0.48, zSign * 0.26);

    const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.21, 0.26, 14), shortsMat);
    shortLeg.position.y = -0.1;
    shortLeg.castShadow = true;

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.26, 12), skinMat);
    calf.position.y = -0.28;
    calf.castShadow = true;

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.24), soleMat);
    foot.position.set(0.07, -0.43, 0);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.25), slideMat);
    strap.position.set(0.08, -0.4, 0);
    const toes = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), skinMat);
    toes.scale.set(1.0, 0.55, 1.05);
    toes.position.set(0.18, -0.4, 0);

    legPivot.add(shortLeg, calf, foot, strap, toes);
    return legPivot;
  };

  const legL = buildGuardLeg(1);
  const legR = buildGuardLeg(-1);
  rootGroup.add(legL, legR);

  // 7. Expression Overlays (Angry Mode = Glowing Red Comic Anger Mark 💢 + Red Siren Glow!)
  const normalEyes = new THREE.Group();
  const happyFace = new THREE.Group();
  happyFace.visible = false;
  const angryFace = new THREE.Group();
  angryFace.visible = false;

  const angerRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const angerMark = new THREE.Group();
  for (let a = 0; a < 4; a++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), angerRedMat);
    const ang = (a / 4) * Math.PI * 2 + Math.PI / 4;
    bar.position.set(0, Math.sin(ang) * 0.12, Math.cos(ang) * 0.12);
    bar.rotation.x = ang;
    angerMark.add(bar);
  }
  angerMark.position.set(0.45, 2.52, -0.38);
  angryFace.add(angerMark);

  const angryAuraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 0.95, 24),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  angryAuraRing.rotation.x = -Math.PI / 2;
  angryAuraRing.position.y = 0.06;
  angryFace.add(angryAuraRing);

  bounceGroup.add(normalEyes, happyFace, angryFace);

  // Scale slightly taller & stockier so the Guard stands out heroically by the crosswalk!
  rootGroup.scale.setScalar(1.16);

  return {
    rootGroup,
    bounceGroup,
    legL,
    legR,
    armL,
    armR,
    normalEyes,
    happyFace,
    angryFace,
  };
}

export interface OtaruLampLightRef {
  glowSprite: THREE.Sprite;
  bulbMat: THREE.MeshStandardMaterial | THREE.MeshToonMaterial;
  isSnowCandle?: boolean;
}

export interface OnsenSteamPuffRef {
  sprite: THREE.Sprite;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  radius: number;
  isOnsenPoolSteam?: boolean;
}

export interface OnsenSceneRigRef {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  upperPoolMesh: THREE.Mesh | null;
  cascadeMesh: THREE.Mesh | null;
  capybaras: THREE.Group[];
  steamPuffs: OnsenSteamPuffRef[];
  center: { x: number; z: number };
  rotY: number;
  isRingRoad: boolean;
}

/**
 * Builds the Hokkaido Winter Resort Island Arena & Sapporo Market / Otaru / Onsen Zones:
 * - Powder-snow shoreline, frosted ice shelf, deep Okhotsk sea & floating Ryuhyo drift ice + Garinko icebreaker
 * - Snow-laden Hokkaido Ezo spruce pine trees & Guard Yuki-Daruma snowmen
 * - Otaru Snow Light Path vintage gas streetlamps & snow-candle domes (auto-lit at Thai dusk/night)
 * - Outdoor volcanic-rock Rotenburo Onsen with soaking yuzu capybaras, rising steam & ski racks
 * - Left Start Sapporo Ramen Yokocho & Winter Market Stall (miso butter ramen, king crab, Jingisukan grill, yaki-imo)
 * - Right Godlike Winter Crystal Finish Arch & twin winged trophies
 */
export function buildFantasyArenaDecor(
  halfLen: number,
  trackWidth: number,
  finishPt: THREE.Vector3,
  finishTan: THREE.Vector3,
  arenaBounds?: {
    islandCenterX: number;
    islandCenterZ?: number;
    islandW: number;
    islandD: number;
    islandCornerRadius?: number;
    ringRoadLayout?: boolean;
    lighthousePos?: { x: number; z: number };
    northPineZ?: number;
    northGazeboZ?: number;
    specRows?: number;
    oceanSegments?: number;
    trackStartX?: number;
    trackEndX?: number;
    foodZoneCenter?: { x: number; z: number };
    onsenCenter?: { x: number; z: number };
    sportsCourtyardX?: number;
  }
): {
  decorGroup: THREE.Group;
  balloons: THREE.Group[];
  floatingIslands: THREE.Group[];
  oceanMesh: THREE.Mesh;
  foamRings: THREE.Mesh[];
  palmCrowns: THREE.Group[];
  otaruLamps: OtaruLampLightRef[];
  onsenSteamPuffs: OnsenSteamPuffRef[];
  onsenRig: OnsenSceneRigRef;
  decorObstacles: IslandObstacle[];
  christmasMarketAnim: ChristmasMarketAnimationHandle | null;
} {
  const decorGroup = new THREE.Group();
  const balloons: THREE.Group[] = [];
  const floatingIslands: THREE.Group[] = [];
  const foamRings: THREE.Mesh[] = [];
  const palmCrowns: THREE.Group[] = [];
  const otaruLamps: OtaruLampLightRef[] = [];
  const onsenSteamPuffs: OnsenSteamPuffRef[] = [];
  const decorObstacles: IslandObstacle[] = [];
  let christmasMarketAnim: ChristmasMarketAnimationHandle | null = null;
  let onsenRigRef: OnsenSceneRigRef | null = null;

  const islandCenterX = arenaBounds?.islandCenterX ?? -4.0;
  const islandCenterZ = arenaBounds?.islandCenterZ ?? 0;
  const islandW = arenaBounds?.islandW ?? halfLen * 2 + 36;
  const islandD = arenaBounds?.islandD ?? Math.max(54, trackWidth + 32);
  const isRingRoad = Boolean(arenaBounds?.ringRoadLayout);
  const islandCornerR = arenaBounds?.islandCornerRadius ?? (isRingRoad ? 24 : 0);
  const specRows = arenaBounds?.specRows ?? 1;

  const snowCapMat = new THREE.MeshStandardMaterial({
    color: ROOF_SNOW_WHITE_HEX,
    roughness: 0.72,
    emissive: 0xf4faff,
    emissiveIntensity: 0.1,
  });
  const frostIceMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.16,
    roughness: 0.22,
    metalness: 0.08,
  });

  // Shared soft radial glow texture for Otaru gas lamps & Onsen steam puffs
  const fxGlowCanvas = document.createElement('canvas');
  fxGlowCanvas.width = 128;
  fxGlowCanvas.height = 128;
  const fgCtx = fxGlowCanvas.getContext('2d');
  if (fgCtx) {
    const g = fgCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    g.addColorStop(0.35, 'rgba(255, 255, 255, 0.48)');
    g.addColorStop(0.72, 'rgba(255, 255, 255, 0.12)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    fgCtx.fillStyle = g;
    fgCtx.fillRect(0, 0, 128, 128);
  }
  const sharedRadialGlowTex = new THREE.CanvasTexture(fxGlowCanvas);
  sharedRadialGlowTex.colorSpace = THREE.SRGBColorSpace;

  // 1. Hand-Painted Toon / Ni no Kuni Bright Winter Shoreline, 2-Tier Sculpted Cliff Skirt, White Wave Foam & Vivid Turquoise Sea (#4cb7e8)
  const seaLevelY = isRingRoad ? ISLAND_SEA_LEVEL_Y : -0.42;
  const southBayBulge = isRingRoad ? 3.8 : 0;

  if (!isRingRoad) {
    const snowShoreShelf = new THREE.Mesh(
      new THREE.BoxGeometry(islandW + 3.4, 0.76, islandD + 3.4),
      createStylizedToonMaterial({ color: ISLAND_SNOW_GROUND_HEX, outline: false })
    );
    snowShoreShelf.position.set(islandCenterX, -0.52, islandCenterZ);
    snowShoreShelf.receiveShadow = true;
    decorGroup.add(snowShoreShelf);

    const glacialShelf = new THREE.Mesh(
      new THREE.BoxGeometry(islandW + 9.2, 0.32, islandD + 9.2),
      createStylizedToonMaterial({
        color: 0xe3f6ff,
        emissive: 0xbae6fd,
        emissiveIntensity: 0.14,
        outline: false,
        transparent: true,
        opacity: 0.88,
      })
    );
    glacialShelf.position.set(islandCenterX, -0.72, islandCenterZ);
    decorGroup.add(glacialShelf);
  } else {
    // 2nd-Tier Sculpted Rocky Cliff Skirt rising ~2.4u above sea level (clearly readable depth from Overview & Street Walk!)
    const cliffGeo = createIslandCliffSkirtGeometry(islandW, islandD, islandCornerR, {
      topY: -0.52,
      bottomY: seaLevelY - 0.85,
      taperOut: 2.0,
      southBayBulge,
    });
    const cliffMat = getCachedToonMaterial('island_coastal_cliff_rock', {
      color: ISLAND_CLIFF_ROCK_HEX,
      emissive: '#223149',
      emissiveIntensity: 0.14,
      outline: false,
    });
    const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
    cliffMesh.position.set(islandCenterX, 0, islandCenterZ);
    cliffMesh.receiveShadow = true;
    cliffMesh.userData.ignoreCameraCollision = true;
    decorGroup.add(cliffMesh);

    // Clustered organic snow-capped coastal rocks anchored along the cliff waterline (clear of piers & south terrace!)
    const cliffFootPts = sampleOrganicIslandPerimeterPoints(
      islandW + 4.0,
      islandD + 4.0,
      islandCornerR + 1.8,
      1.35,
      { southBayBulge: southBayBulge + 0.6, southEdgeSign: 1 }
    );
    const rockStep = Math.max(2, Math.floor(cliffFootPts.length / 26));
    for (let ri = 0; ri < cliffFootPts.length; ri += rockStep) {
      const pt = cliffFootPts[ri];
      const wx = islandCenterX + pt.x;
      const wz = islandCenterZ + pt.y;
      // Leave clear ocean passages at West Pier (Z: 1..10), NE Pier (Z: -29..-19), and South Fountain Terrace (|x| < 11, z > 45)
      if (wx < -74 && wz > 1 && wz < 10) continue;
      if (wx > 74 && wz > -29 && wz < -19) continue;
      if (Math.abs(wx) < 11.5 && wz > 45) continue;

      const rSize = 1.45 + (ri % 3) * 0.42;
      const coastalRock = createOrganicRock(rSize, 700 + ri * 5, {
        rockColorHex: ri % 2 === 0 ? '#556782' : '#44556e',
        snowCap: true,
      });
      coastalRock.position.set(wx, seaLevelY + 0.18 + (ri % 2) * 0.16, wz);
      coastalRock.scale.set(1.25, 0.92, 1.15);
      coastalRock.userData.ignoreCameraCollision = true;
      decorGroup.add(coastalRock);
    }
  }

  // Soft white snow-foam shoreline wave rings (#f4f9ff) hugging the coast cliff base (no outline)
  const foamExpands = isRingRoad ? [3.6, 6.8, 10.6] : [1.9, 4.4, 7.2];
  foamExpands.forEach((expand, fi) => {
    const foamMat = new THREE.MeshBasicMaterial({
      color: fi === 0 ? 0xffffff : fi === 1 ? 0xe8f7ff : 0xc4ecff,
      transparent: true,
      opacity: fi === 0 ? 0.92 : fi === 1 ? 0.65 : 0.38,
      depthWrite: false,
    });
    setMaterialOutline(foamMat, false);
    const foamGeo = isRingRoad
      ? createRoundedShoreFoamGeometry(islandW, islandD, islandCornerR, expand, southBayBulge)
      : new THREE.PlaneGeometry(islandW + expand * 2, islandD + expand * 2);
    const foamPlane = new THREE.Mesh(foamGeo, foamMat);
    if (!isRingRoad) {
      foamPlane.rotation.x = -Math.PI / 2;
    }
    foamPlane.position.set(islandCenterX, seaLevelY + 0.08 - fi * 0.025, islandCenterZ);
    foamPlane.userData.ignoreCameraCollision = true;
    decorGroup.add(foamPlane);
    foamRings.push(foamPlane);
  });

  // Vast vivid turquoise winter ocean (#4cb7e8): 680x680 in Ring-Road mode, outline disabled for clean horizon & mobile 60 FPS
  const oceanSegs = arenaBounds?.oceanSegments ?? 58;
  const oceanSpan = isRingRoad ? 680 : 540;
  const oceanGeo = new THREE.PlaneGeometry(oceanSpan, oceanSpan, oceanSegs, oceanSegs);
  let oceanTex: THREE.CanvasTexture | undefined;
  if (typeof document !== 'undefined') {
    const ocCanvas = document.createElement('canvas');
    ocCanvas.width = 512;
    ocCanvas.height = 512;
    const ocCtx = ocCanvas.getContext('2d');
    if (ocCtx) {
      const grad = ocCtx.createRadialGradient(256, 256, 36, 256, 256, 256);
      grad.addColorStop(0.0, '#67d0f5');
      grad.addColorStop(0.28, '#4cb7e8');
      grad.addColorStop(0.68, '#39a3d9');
      grad.addColorStop(1.0, '#2d8ec4');
      ocCtx.fillStyle = grad;
      ocCtx.fillRect(0, 0, 512, 512);
      // Soft painterly turquoise wave streaks & white seafoam highlights
      for (let i = 0; i < 650; i++) {
        const sx = (i * 97) % 512;
        const sy = (i * 151) % 512;
        ocCtx.fillStyle = 'rgba(244, 249, 255, 0.2)';
        ocCtx.fillRect(sx, sy, 7, 2);
      }
    }
    oceanTex = new THREE.CanvasTexture(ocCanvas);
    oceanTex.colorSpace = THREE.SRGBColorSpace;
  }
  const oceanMat = createStylizedToonMaterial({
    color: oceanTex ? 0xffffff : 0x4cb7e8,
    map: oceanTex ?? null,
    emissive: 0x359fd6,
    emissiveIntensity: 0.16,
    outline: false,
    transparent: true,
    opacity: 0.95,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.set(islandCenterX, seaLevelY, islandCenterZ);
  oceanMesh.receiveShadow = true;
  oceanMesh.userData.ignoreCameraCollision = true;
  decorGroup.add(oceanMesh);

  // Helper: Organic Scalloped Snow Pine Tree (sin(angle * 7) wavy spruce tiers, pastel #4f8f7b / #62a38d, shared cached geometry)
  const pineTrunkMat = getCachedToonMaterial('pine_trunk_warm', { color: '#7d5030', outline: true });
  let pineSeedCounter = 1;
  const buildHokkaidoPineTree = (leanX: number, leanZ: number, sc = 1) => {
    const seed = pineSeedCounter++;
    const tree = createScallopedSnowPine(5.1 * sc, seed);
    const crown = tree.userData.crown as THREE.Group | undefined;
    if (crown) {
      crown.rotation.z = -leanX * 0.04;
      crown.rotation.x = leanZ * 0.04;
      palmCrowns.push(crown);
    }
    return tree;
  };

  // Helper: Cute Guard Yuki-Daruma Snowman (ตุ๊กตาหิมะพี่ยามผูกผ้าพันคอแดง)
  const buildGuardSnowman = (sc = 1) => {
    const sm = new THREE.Group();
    sm.add(createSoftContactShadowMesh(0.95 * sc, 0.95 * sc, { y: 0.02 }));
    const bodyBot = new THREE.Mesh(new THREE.SphereGeometry(0.68 * sc, 14, 12), snowCapMat);
    bodyBot.scale.set(1.06, 0.92, 1.06);
    bodyBot.position.y = 0.58 * sc;
    bodyBot.castShadow = true;

    const bodyTop = new THREE.Mesh(new THREE.SphereGeometry(0.48 * sc, 14, 12), snowCapMat);
    bodyTop.position.y = 1.48 * sc;
    bodyTop.castShadow = true;

    // Cozy knitted red scarf
    const scarfMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 });
    const scarfRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.41 * sc, 0.1 * sc, 8, 16),
      scarfMat
    );
    scarfRing.rotation.x = Math.PI / 2;
    scarfRing.position.y = 1.12 * sc;
    const scarfTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.18 * sc, 0.52 * sc, 0.1 * sc),
      scarfMat
    );
    scarfTail.position.set(0.26 * sc, 0.92 * sc, 0.38 * sc);
    scarfTail.rotation.z = -0.18;

    // Carrot nose & coal eyes + buttons
    const coalMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4 });
    [-0.16, 0.16].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055 * sc, 8, 8), coalMat);
      eye.position.set(ex * sc, 1.56 * sc, 0.42 * sc);
      sm.add(eye);
    });
    [0.52, 0.78].forEach((by) => {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.05 * sc, 8, 8), coalMat);
      btn.position.set(0, by * sc, 0.66 * sc);
      sm.add(btn);
    });
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.075 * sc, 0.36 * sc, 8),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 })
    );
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.46 * sc, 0.58 * sc);

    // Iconic Security Guard Cap on Snowman's head!
    const capCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38 * sc, 0.35 * sc, 0.24 * sc, 12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    capCrown.position.y = 1.94 * sc;
    const capGoldBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.365 * sc, 0.365 * sc, 0.06 * sc, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.3 })
    );
    capGoldBand.position.y = 1.85 * sc;
    const capVisor = new THREE.Mesh(
      new THREE.BoxGeometry(0.52 * sc, 0.05 * sc, 0.32 * sc),
      coalMat
    );
    capVisor.position.set(0, 1.83 * sc, 0.28 * sc);

    // Twig arms
    [-1, 1].forEach((side) => {
      const twig = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03 * sc, 0.04 * sc, 0.75 * sc, 6),
        pineTrunkMat
      );
      twig.position.set(side * 0.82 * sc, 0.92 * sc, 0);
      twig.rotation.z = -side * 0.95;
      sm.add(twig);
    });

    sm.add(bodyBot, bodyTop, scarfRing, scarfTail, nose, capCrown, capGoldBand, capVisor);
    return sm;
  };

  // Helper: Vintage Otaru Canal Gas Streetlamp & Carved Snow Candle Dome
  const lampIronMat = new THREE.MeshStandardMaterial({
    color: 0x132a24,
    metalness: 0.55,
    roughness: 0.38,
  });
  const buildOtaruGasLamp = (x: number, z: number, sc = 1) => {
    const g = new THREE.Group();
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * sc, 0.3 * sc, 0.32 * sc, 8), lampIronMat);
    plinth.position.y = 0.16 * sc;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * sc, 0.11 * sc, 3.35 * sc, 8), lampIronMat);
    pole.position.y = 1.82 * sc;
    pole.castShadow = true;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14 * sc, 0.035 * sc, 6, 12), lampIronMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 3.28 * sc;

    const bulbMat = createStylizedToonMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.35,
      outline: true,
    });
    const glassHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28 * sc, 0.2 * sc, 0.52 * sc, 6),
      bulbMat
    );
    glassHousing.position.y = 3.68 * sc;

    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.38 * sc, 0.32 * sc, 6), lampIronMat);
    hood.position.y = 4.08 * sc;
    const snowHat = new THREE.Mesh(new THREE.ConeGeometry(0.35 * sc, 0.18 * sc, 6), snowCapMat);
    snowHat.position.y = 4.18 * sc;

    const glowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sharedRadialGlowTex,
        color: 0xfdba74,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glowSprite.position.y = 3.68 * sc;
    glowSprite.scale.set(2.9 * sc, 2.9 * sc, 1);

    g.add(plinth, pole, collar, glassHousing, hood, snowHat, glowSprite);
    g.position.set(x, 0, z);
    g.userData.ignoreCameraCollision = true;
    decorGroup.add(g);
    otaruLamps.push({ glowSprite, bulbMat });
  };

  const buildSnowCandleDome = (x: number, z: number) => {
    const domeGroup = new THREE.Group();
    const igloo = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      snowCapMat
    );
    igloo.position.y = 0.02;
    const bulbMat = createStylizedToonMaterial({
      color: 0xfde68a,
      emissive: 0xf97316,
      emissiveIntensity: 0.45,
      outline: true,
    });
    const innerFlame = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), bulbMat);
    innerFlame.position.set(0, 0.18, 0.22);

    const glowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sharedRadialGlowTex,
        color: 0xfb923c,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glowSprite.position.set(0, 0.26, 0.2);
    glowSprite.scale.set(1.65, 1.65, 1);

    domeGroup.add(igloo, innerFlame, glowSprite);
    domeGroup.position.set(x, 0.02, z);
    domeGroup.userData.ignoreCameraCollision = true;
    decorGroup.add(domeGroup);
    otaruLamps.push({ glowSprite, bulbMat, isSnowCandle: true });
  };

  // 2A. NW Lighthouse Cape Hill (on-island at (-64, -40) Y=+2.6 r=9.0 w/ wooden snow stairs in Ring-Road mode) & NE Snow Pine Islet (+94, -52)
  const lhWhiteMat = getCachedToonMaterial('lighthouse_white', { color: '#f8fafc', outline: true });
  const lhRedMat = getCachedToonMaterial('lighthouse_red', { color: '#d9483b', outline: true });
  const lhLanternMat = getCachedToonMaterial('lighthouse_lantern_glow', {
    color: '#ffe08a',
    emissive: '#ff9d3b',
    emissiveIntensity: 1.15,
    outline: true,
    outlineThickness: 0.0028,
    warmEmissiveRole: 'lantern',
  });
  const lhHillSnowMat = getCachedToonMaterial('lighthouse_hill_snow', {
    color: ISLAND_SNOW_GROUND_HEX,
    emissive: '#dcebf8',
    emissiveIntensity: 0.06,
    outline: false,
  });
  const lhWoodTex = createPaintedWoodTexture();
  const lhStairWoodMat = getCachedToonMaterial('lighthouse_stair_wood', {
    color: lhWoodTex ? '#ffffff' : '#b97c4c',
    map: lhWoodTex,
    outline: true,
    outlineThickness: 0.0032,
  });
  const lhRailMat = getCachedToonMaterial('lighthouse_rail_oak', {
    color: '#56351e',
    outline: true,
    outlineThickness: 0.003,
  });

  if (isRingRoad) {
    const lhPos = arenaBounds?.lighthousePos ?? { x: -65.5, z: -39.5 };
    const lhHill = new THREE.Group();
    lhHill.position.set(lhPos.x, 0, lhPos.z);

    // Sculpted 2-tier rounded snowy hill (base r=10.0, summit plateau at Y=+3.2) + grounded shadow
    lhHill.add(
      createSoftContactShadowMesh(10.8, 10.8, { y: CONTACT_SHADOW_DEFAULT_Y, opacity: 0.32 })
    );
    const hillLower = new THREE.Mesh(new THREE.CylinderGeometry(8.1, 10.0, 1.75, 22), lhHillSnowMat);
    hillLower.position.y = 0.88;
    hillLower.receiveShadow = true;
    const hillUpper = new THREE.Mesh(new THREE.CylinderGeometry(6.0, 8.2, 1.5, 22), lhHillSnowMat);
    hillUpper.position.y = 2.46;
    hillUpper.receiveShadow = true;
    lhHill.add(hillLower, hillUpper);

    // Organic snow-capped coastal boulders ringing the NW/N/W rim of the lighthouse hill (leaving SE clear for stairs!)
    for (let bi = 0; bi < 12; bi++) {
      const ang = Math.PI * 0.48 + (bi / 11) * Math.PI * 1.45;
      const rad = 8.4 + (bi % 3) * 0.72;
      const boulder = createOrganicRock(1.25 + (bi % 3) * 0.3, 210 + bi * 7, {
        snowCap: true,
        contactShadow: true,
      });
      boulder.position.set(Math.cos(ang) * rad, (bi % 2) * 0.32, Math.sin(ang) * rad);
      lhHill.add(boulder);
    }

    // Hero Red-and-White Hokkaido Lighthouse Tower (~1.45x scale, H ~21.5u) sitting atop summit plateau (Y=+3.2)
    const lhBase = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.65, 0.78, 16),
      getCachedToonMaterial('lh_stone_base', { color: '#8a95a8', outline: false })
    );
    lhBase.position.y = 3.58;
    lhBase.castShadow = true;
    lhHill.add(lhBase);

    for (let b = 0; b < 5; b++) {
      const rTop = 2.38 - b * 0.22;
      const rBot = 2.6 - b * 0.22;
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop, rBot, 2.68, 16),
        b % 2 === 0 ? lhWhiteMat : lhRedMat
      );
      band.position.y = 5.2 + b * 2.64;
      band.castShadow = true;
      lhHill.add(band);
    }
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 1.76, 0.48, 16), lhRedMat);
    gallery.position.y = 17.2;
    const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 1.8, 14), lhLanternMat);
    lanternGlass.position.y = 18.35;
    const lhCapRoof = new THREE.Mesh(new THREE.ConeGeometry(1.92, 2.05, 14), lhRedMat);
    lhCapRoof.position.y = 20.22;
    const lhFinial = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), lhLanternMat);
    lhFinial.position.y = 21.38;
    lhHill.add(gallery, lanternGlass, lhCapRoof, lhFinial);

    // 2 Tall Hero Scalloped snow pine trees flanking the lighthouse summit (10.5 - 11.8u)
    const lhPineA = createScallopedSnowPine(11.6, 401);
    lhPineA.position.set(-4.6, 3.12, -2.9);
    const lhPineB = createScallopedSnowPine(10.2, 407);
    lhPineB.position.set(2.8, 3.12, -4.6);
    lhHill.add(lhPineA, lhPineB);
    decorObstacles.push(
      { id: 'decor_lh_pine_a', kind: 'circle', cx: lhPos.x - 4.6, cz: lhPos.z - 2.9, radius: 0.85, label: 'ต้นสนเนินประภาคาร' },
      { id: 'decor_lh_pine_b', kind: 'circle', cx: lhPos.x + 2.8, cz: lhPos.z - 4.6, radius: 0.85, label: 'ต้นสนเนินประภาคาร' }
    );

    // Broad 11-step Wooden Snow Stairs sloping diagonally SE down from summit plateau toward NW Ring Road branch
    const stairGroup = new THREE.Group();
    const stairDirAngle = Math.atan2(12.2, 10.0); // points SE (+X, +Z) -> (0.773, 0.634)
    stairGroup.rotation.y = stairDirAngle;
    const stepCount = 11;
    for (let s = 0; s < stepCount; s++) {
      const frac = s / (stepCount - 1);
      const distOut = 5.8 + frac * 7.6;
      const sy = 3.08 - frac * 2.96;
      const tread = new THREE.Mesh(createRoundedBoxGeometry(3.8, 0.28, 0.96, 2, 0.05), lhStairWoodMat);
      tread.position.set(0, sy, distOut);
      tread.castShadow = true;
      tread.receiveShadow = true;
      stairGroup.add(tread);

      if (s % 2 === 0 || s === stepCount - 1) {
        [-1.95, 1.95].forEach((px) => {
          const rPost = new THREE.Mesh(createRoundedBoxGeometry(0.18, 1.28, 0.18, 2, 0.04), lhRailMat);
          rPost.position.set(px, sy + 0.62, distOut);
          rPost.castShadow = true;
          const rCap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), snowCapMat);
          rCap.scale.set(1.05, 0.55, 1.05);
          rCap.position.set(px, sy + 1.28, distOut);
          stairGroup.add(rPost, rCap);
        });
      }
    }
    [-1.95, 1.95].forEach((px) => {
      const rail = new THREE.Mesh(createRoundedBoxGeometry(0.14, 0.14, 8.2, 2, 0.03), lhRailMat);
      rail.position.set(px, 2.68, 9.6);
      rail.rotation.x = Math.atan2(2.96, 7.6);
      stairGroup.add(rail);
    });
    lhHill.add(stairGroup);
    decorGroup.add(lhHill);
  } else {
    const lhIsland = new THREE.Group();
    const snowMound = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 7.4, 1.5, 14),
      snowCapMat
    );
    snowMound.position.y = 0.35;
    lhIsland.add(snowMound);

    for (let b = 0; b < 4; b++) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05 - b * 0.12, 1.18 - b * 0.12, 1.45, 12),
        b % 2 === 0 ? lhWhiteMat : lhRedMat
      );
      band.position.set(-1.2, 1.4 + b * 1.42, 0);
      lhIsland.add(band);
    }
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.9, 10), lhLanternMat);
    lantern.position.set(-1.2, 7.2, 0);
    const lhRoof = new THREE.Mesh(new THREE.ConeGeometry(0.92, 1.1, 10), lhRedMat);
    lhRoof.position.set(-1.2, 8.15, 0);
    lhIsland.add(lantern, lhRoof);

    const capePine = buildHokkaidoPineTree(0.15, 0.1, 0.95);
    capePine.position.set(2.2, 0.85, 1.0);
    lhIsland.add(capePine);

    const seaBackZ = -(islandD / 2 + 19);
    lhIsland.position.set(islandCenterX - islandW / 2 - 12, -0.4, seaBackZ);
    decorGroup.add(lhIsland);
  }

  // Offshore NE Snow Pine Islet (+94, -52 in Ring-Road mode) + SW & SE Bay Framing Islets
  {
    const cliffRockMat = getCachedToonMaterial('island_coastal_cliff_rock', {
      color: ISLAND_CLIFF_ROCK_HEX,
      emissive: '#223149',
      emissiveIntensity: 0.14,
      outline: false,
    });
    const snowAtoll = new THREE.Group();
    if (isRingRoad) {
      const cliffSkirt = new THREE.Mesh(
        new THREE.CylinderGeometry(8.6, 11.4, 2.35, 16),
        cliffRockMat
      );
      cliffSkirt.position.y = 0.72;
      const atollBase = new THREE.Mesh(
        new THREE.CylinderGeometry(7.9, 9.2, 0.92, 16),
        lhHillSnowMat
      );
      atollBase.position.y = 2.18;
      snowAtoll.add(cliffSkirt, atollBase);

      for (let ri = 0; ri < 7; ri++) {
        const a = (ri / 7) * Math.PI * 2;
        const rRock = createOrganicRock(1.15 + (ri % 3) * 0.3, 510 + ri * 9, { snowCap: true });
        rRock.position.set(Math.cos(a) * 9.8, 0.22, Math.sin(a) * 9.4);
        snowAtoll.add(rRock);
      }
      [
        [-2.8, 1.2, 7.8, 601],
        [1.8, -2.4, 6.8, 602],
        [3.6, 2.0, 6.0, 603],
        [-0.4, 0.2, 8.4, 604],
      ].forEach(([px, pz, ph, pSeed]) => {
        const p = createScallopedSnowPine(ph, pSeed);
        p.position.set(px, 2.55, pz);
        const cr = p.userData.crown as THREE.Group | undefined;
        if (cr) palmCrowns.push(cr);
        snowAtoll.add(p);
      });
      snowAtoll.position.set(94.0, seaLevelY, -52.0);
      snowAtoll.userData.ignoreCameraCollision = true;
    } else {
      const atollBase = new THREE.Mesh(
        new THREE.CylinderGeometry(4.8, 6.5, 1.25, 16),
        lhHillSnowMat
      );
      atollBase.position.y = 0.25;
      snowAtoll.add(atollBase);
      const p1 = buildHokkaidoPineTree(-0.2, 0.15, 0.95);
      p1.position.set(-1.5, 0.72, 0.4);
      const p2 = buildHokkaidoPineTree(0.25, -0.15, 0.8);
      p2.position.set(1.6, 0.72, -0.6);
      snowAtoll.add(p1, p2);
      snowAtoll.position.set(islandCenterX + islandW / 2 + 12, seaLevelY, -(islandD / 2 + 17));
    }
    decorGroup.add(snowAtoll);

    // SW & SE Offshore Framing Bay Islets (mirroring concept artwork framing corners with tiny cozy gazebos & pines)
    if (isRingRoad) {
      const bayWoodMat = getCachedToonMaterial('bay_islet_gazebo_wood', { color: '#78350f', outline: false });
      const bayRoofMat = getCachedToonMaterial('bay_islet_gazebo_roof', { color: '#9a5b2d', outline: false });
      const bayIsletSpecs: ReadonlyArray<{ x: number; z: number; seed: number; gazeboX: number; gazeboZ: number }> = [
        { x: -102.0, z: 62.0, seed: 820, gazeboX: 5.2, gazeboZ: -3.8 },
        { x: 102.0, z: 60.0, seed: 850, gazeboX: -5.2, gazeboZ: -3.6 },
      ];
      bayIsletSpecs.forEach((spec) => {
        const bayGroup = new THREE.Group();
        const skirt = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 14.8, 2.4, 14), cliffRockMat);
        skirt.position.y = 0.75;
        const snowCap = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 12.2, 0.95, 14), lhHillSnowMat);
        snowCap.position.y = 2.22;
        bayGroup.add(skirt, snowCap);

        // 5 Snow Pines tucked behind the tiny gazebo
        const sign = spec.x < 0 ? -1 : 1;
        [
          [sign * 4.2, 3.8, 11.2, 1],
          [sign * 1.4, 5.4, 9.6, 2],
          [sign * 6.5, -0.4, 10.4, 3],
          [sign * -1.8, 4.6, 8.8, 4],
          [sign * 4.8, -3.5, 8.2, 5],
        ].forEach(([px, pz, ph, sOff]) => {
          const p = createScallopedSnowPine(ph, spec.seed + sOff * 7);
          p.position.set(px, 2.6, pz);
          bayGroup.add(p);
        });

        // Tiny scenic winter gazebo perched near the bay edge
        const miniGaz = new THREE.Group();
        const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.6, 6), bayWoodMat);
        gPost.position.y = 1.3;
        const gRoof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.15, 6), bayRoofMat);
        gRoof.position.y = 2.85;
        const gSnow = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.65, 6), snowCapMat);
        gSnow.position.y = 3.16;
        miniGaz.add(gPost, gRoof, gSnow);
        miniGaz.position.set(spec.gazeboX, 2.65, spec.gazeboZ);
        bayGroup.add(miniGaz);

        bayGroup.position.set(spec.x, seaLevelY, spec.z);
        bayGroup.userData.ignoreCameraCollision = true;
        decorGroup.add(bayGroup);
      });
    }
  }

  // 2B. Okhotsk Floating Drift Ice (Ryuhyo แผ่นน้ำแข็งลอยทะเล) & Garinko-go Icebreaker Cruiser
  const seaSideZ = islandD / 2 + 15;
  const driftIceSpecs: [number, number, number, number][] = [
    [islandCenterX - islandW / 2 - 14, -seaSideZ * 0.45, 3.6, 0.2],
    [islandCenterX - islandW / 2 - 18, seaSideZ * 0.48, 2.8, 1.1],
    [islandCenterX + islandW / 2 + 14, -seaSideZ * 0.08, 3.4, 0.8],
    [islandCenterX + islandW / 2 + 17.5, seaSideZ * 0.42, 4.1, -0.5],
    [-halfLen * 0.85, seaSideZ + 3.5, 3.2, 0.4],
    [halfLen * 0.82, -(seaSideZ + 3.5), 3.7, -0.9],
  ];
  driftIceSpecs.forEach(([ix, iz, rad, rotY], idx) => {
    const floe = new THREE.Group();
    const slabIce = new THREE.Mesh(
      new THREE.CylinderGeometry(rad, rad * 1.12, 0.42, 7),
      frostIceMat
    );
    slabIce.position.y = 0.08;
    const slabSnow = new THREE.Mesh(
      new THREE.CylinderGeometry(rad * 0.88, rad * 0.96, 0.16, 7),
      snowCapMat
    );
    slabSnow.position.y = 0.32;
    floe.add(slabIce, slabSnow);

    // Cute snowy seal / penguin guest on two of the drift ice floes!
    if (idx % 3 === 0) {
      const seal = new THREE.Group();
      const sBody = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.28, 0.45, 6, 10),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 })
      );
      sBody.rotation.z = Math.PI / 2;
      sBody.position.y = 0.62;
      const sEyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
      [-0.1, 0.1].forEach((ez) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), sEyeMat);
        eye.position.set(0.42, 0.68, ez);
        seal.add(eye);
      });
      floe.add(seal);
    }

    floe.position.set(ix, seaLevelY + 0.06, iz);
    floe.rotation.y = rotY;
    floe.userData.ignoreCameraCollision = true;
    decorGroup.add(floe);
    floatingIslands.push(floe);
  });

  // Iconic Red-and-White Hokkaido Drift-Ice Sightseeing Icebreaker Cruiser (เรือตัดน้ำแข็งฮอกไกโด)
  [
    [islandCenterX - islandW / 2 - 18.5, seaLevelY + 0.06, islandD * 0.32, 0.42],
    [8, seaLevelY + 0.06, -seaSideZ - 5.5, 0.12],
  ].forEach(([bx, by, bz, rotY]) => {
    const cruiser = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.05, 0.92, 8),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 })
    );
    hull.scale.set(2.05, 1, 0.88);
    hull.position.y = 0.38;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.95, 1.55),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    cabin.position.set(-0.2, 1.25, 0);
    const bridgeWin = new THREE.Mesh(
      new THREE.BoxGeometry(2.66, 0.34, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45 })
    );
    bridgeWin.position.set(-0.2, 1.35, 0);
    const funnel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.26, 0.85, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
    );
    funnel.position.set(-0.65, 2.05, 0);
    cruiser.add(hull, cabin, bridgeWin, funnel);
    cruiser.position.set(bx, by, bz);
    cruiser.rotation.y = rotY;
    cruiser.userData.ignoreCameraCollision = true;
    decorGroup.add(cruiser);
    floatingIslands.push(cruiser);
  });

  // 3. Hokkaido Winter Festival Hot Air Balloons
  const balloonZ = islandD / 2 + 8;
  const balloonSpecs: [number, number, number, number][] = [
    [-halfLen * 0.85, 21, -balloonZ, 0x38bdf8],
    [halfLen * 0.65, 23, -balloonZ - 4, 0xf43f5e],
    [-halfLen * 0.35, 25, balloonZ, 0xa855f7],
  ];
  balloonSpecs.forEach(([bx, by, bz, col]) => {
    const bGroup = new THREE.Group();
    const balloon = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 16, 16),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.38 })
    );
    balloon.scale.set(1, 1.22, 1);
    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(2.05, 0.22, 10, 20),
      snowCapMat
    );
    stripe.rotation.x = Math.PI / 2;
    const basket = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.7, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 })
    );
    basket.position.y = -3.1;
    bGroup.add(balloon, stripe, basket);
    bGroup.position.set(bx, by, bz);
    decorGroup.add(bGroup);
    balloons.push(bGroup);
  });

  // 4. Natural Clustered Snow-Pine Groves (5.5-8.5 height in Ring-Road mode) & Guard Snowmen + Otaru Snow Light Path
  const isPlazaLayout = Boolean(arenaBounds?.foodZoneCenter);
  const tStartX = arenaBounds?.trackStartX ?? -halfLen;
  const tEndX = arenaBounds?.trackEndX ?? halfLen;
  const foodCenter = arenaBounds?.foodZoneCenter ?? { x: -halfLen - 8.5, z: 0 };
  const onsenCenter = arenaBounds?.onsenCenter ?? {
    x: -halfLen * 0.22,
    z: -(trackWidth / 2 + 8.5 + Math.max(0, specRows - 1) * 3.4),
  };
  const sportsCourtyardX = arenaBounds?.sportsCourtyardX ?? halfLen + 21.4;

  const southEdgeZ = islandCenterZ + islandD / 2 - (isPlazaLayout ? 2.6 : 3.0);
  const northEdgeZ =
    arenaBounds?.northPineZ !== undefined
      ? arenaBounds.northPineZ
      : islandCenterZ - islandD / 2 + (isPlazaLayout ? 2.6 : 3.0);
  const leftEdgeX = islandCenterX - islandW / 2 + (isPlazaLayout ? 2.8 : 3.2);
  const rightEdgeX = islandCenterX + islandW / 2 - (isPlazaLayout ? 2.8 : 3.2);
  const spanHalfW = Math.max(18, islandW / 2 - 6.5);

  if (isRingRoad) {
    // Dense 3-Size Hero Forest Clusters (9.0–14.5u tall snow pines) framing the village, Onsen, Market, NE Cliff Villas & island perimeter
    // All trees keep clear of West Pier (Z: 2..9), NE Pier (Z: -28..-20), South Fountain Bay (|x|<16, z>26) & all landmarks!
    const ringPineGroves: ReadonlyArray<[number, number, number]> = [
      // West backdrop forest wall behind Sapporo Food Market (leaving clear lane to West Pier at Z = +5.5)
      [-74.5, -12.5, 13.8],
      [-77.5, -6.0, 11.4],
      [-75.5, -0.5, 14.0],
      [-74.8, 12.2, 12.6],
      [-72.0, -16.5, 9.8],
      // NW forest cluster between Food Market & Lighthouse Hill
      [-67.0, -17.5, 11.8],
      [-73.5, -23.0, 13.6],
      [-62.5, -18.8, 9.8],
      [-68.5, -24.5, 10.8],
      [-58.0, -20.5, 12.2],
      // North-West dense woodland between Lighthouse Hill (-65.5,-39.5) & 2-Tier Onsen (-33,-37.5)
      [-51.5, -46.5, 14.4],
      [-47.5, -42.5, 11.6],
      [-52.5, -37.5, 10.2],
      [-46.0, -48.5, 13.2],
      [-47.2, -35.0, 9.6],
      [-48.5, -32.5, 12.0],
      // Onsen north & east forest wrap (spaced cleanly around the enlarged 1.25x 2-Tier Onsen)
      [-40.5, -50.8, 13.8],
      [-33.0, -51.6, 11.4],
      [-26.0, -50.4, 14.0],
      [-20.5, -47.2, 10.6],
      [-19.6, -42.0, 9.2],
      // Dynamic dense forest curtain directly behind the staggered North Village row (hugging northEdgeZ)
      [-15.5, northEdgeZ, 13.6],
      [-11.0, northEdgeZ + 2.4, 10.4],
      [-5.5, northEdgeZ - 0.5, 14.4],
      [2.5, northEdgeZ + 2.0, 11.2],
      [9.5, northEdgeZ - 0.6, 13.8],
      [16.0, northEdgeZ + 2.2, 9.8],
      [23.0, northEdgeZ - 0.4, 14.2],
      [30.5, northEdgeZ + 2.1, 11.6],
      [37.5, northEdgeZ - 0.5, 13.5],
      [44.5, northEdgeZ + 2.0, 10.2],
      [51.5, northEdgeZ - 0.4, 14.0],
      [57.5, northEdgeZ + 1.8, 11.8],
      // NE Cliff Villa Quarter forest backdrop framing Nordic Tower (+65,-42.0) & Alpine Conservatory (+71.0,-28.4)
      [58.0, -49.2, 13.6],
      [66.5, -50.2, 12.4],
      [73.8, -44.2, 13.4],
      [77.5, -36.5, 11.4],
      [57.8, -32.2, 9.6],
      // SW forest cluster wrapping behind Pet Café (-46.5, +30.5) & expanded Christmas Market
      [-59.5, 17.6, 12.6],
      [-59.5, 23.0, 11.4],
      [-66.5, 25.5, 13.8],
      [-52.0, 42.5, 11.8],
      [-44.5, 44.0, 13.0],
      [-61.0, 44.0, 10.6],
      // South coastal woodland flanking SW/SE wings (leaving South Semi-Circular Fountain Bay |x|<15 open!)
      [-37.5, 45.2, 12.8],
      [-31.5, 47.0, 10.6],
      [-17.5, 47.2, 11.4],
      [17.5, 47.2, 11.6],
      [31.5, 46.8, 10.8],
      [39.5, 45.8, 13.2],
      [48.5, 44.8, 11.8],
      // SE forest cluster framing Ryokan (+40, +34.5) & Taekwondo (+67.5, +15.5)
      [52.5, 27.5, 11.8],
      [53.0, 42.5, 10.4],
      [70.0, 29.0, 14.0],
      [65.0, 34.0, 11.2],
      [75.0, 24.5, 9.8],
    ];
    ringPineGroves.forEach(([px, pz, pHeight], pineIdx) => {
      const pine = createScallopedSnowPine(pHeight, 100 + pineIdx * 3);
      pine.position.set(px, 0, pz);
      pine.userData.ignoreCameraCollision = true;
      const crown = pine.userData.crown as THREE.Group | undefined;
      if (crown) palmCrowns.push(crown);
      decorGroup.add(pine);
      decorObstacles.push({
        id: `decor_pine_${pineIdx}`,
        kind: 'circle',
        cx: px,
        cz: pz,
        radius: 0.95,
        label: 'ต้นสนฮอกไกโด',
      });
    });

    // Subtle low rolling snow-drift swells in open perimeter meadows (zero overlap with houses/plazas!)
    const driftMoundMat = getCachedToonMaterial('island_snow_drift_mound', {
      color: ISLAND_SNOW_GROUND_HEX,
      emissive: '#f0f7ff',
      emissiveIntensity: 0.05,
      outline: false,
    });
    const driftSpecs: ReadonlyArray<[number, number, number, number, number]> = [
      [-60.0, -21.0, 7.5, 0.42, 5.2],
      [-49.0, -43.0, 6.8, 0.38, 5.0],
      [-55.5, 22.0, 7.2, 0.4, 5.2],
      [-32.0, 46.5, 6.8, 0.34, 4.2],
      [33.0, 46.5, 6.8, 0.34, 4.2],
      [70.0, 28.5, 6.8, 0.36, 5.0],
    ];
    driftSpecs.forEach(([dx, dz, rx, ry, rz]) => {
      const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), driftMoundMat);
      mound.scale.set(rx, ry, rz);
      mound.position.set(dx, -ry * 0.25, dz);
      mound.receiveShadow = true;
      mound.userData.ignoreCameraCollision = true;
      decorGroup.add(mound);
    });
  } else {
    const pinePlacements: [number, number, number, number, number][] = [
      [leftEdgeX, northEdgeZ + 1.0, 0.2, 0.15, 1.15],
      [leftEdgeX, northEdgeZ * 0.45, 0.18, 0.08, 1.1],
      [leftEdgeX, southEdgeZ * 0.45, 0.18, -0.08, 1.12],
      [leftEdgeX, southEdgeZ - 1.0, 0.2, -0.15, 1.1],
      [islandCenterX - spanHalfW * 0.78, northEdgeZ, 0.1, 0.2, 1.2],
      [islandCenterX - spanHalfW * 0.48, northEdgeZ, -0.08, 0.15, 1.08],
      [islandCenterX - spanHalfW * 0.16, northEdgeZ, 0.08, 0.18, 1.16],
      [islandCenterX + spanHalfW * 0.16, northEdgeZ, -0.12, 0.2, 1.12],
      [islandCenterX + spanHalfW * 0.48, northEdgeZ, 0.12, 0.18, 1.14],
      [islandCenterX + spanHalfW * 0.78, northEdgeZ, -0.1, 0.2, 1.18],
      [rightEdgeX, northEdgeZ + 1.0, -0.2, 0.15, 1.15],
      [rightEdgeX, northEdgeZ * 0.45, -0.18, 0.08, 1.08],
      [rightEdgeX, southEdgeZ * 0.45, -0.18, -0.08, 1.12],
      [rightEdgeX, southEdgeZ - 1.0, -0.2, -0.15, 1.08],
      [islandCenterX - spanHalfW * 0.78, southEdgeZ, 0.12, -0.2, 1.1],
      [islandCenterX - spanHalfW * 0.48, southEdgeZ, -0.05, -0.18, 1.14],
      [islandCenterX - spanHalfW * 0.16, southEdgeZ, -0.12, -0.18, 1.08],
      [islandCenterX + spanHalfW * 0.16, southEdgeZ, -0.15, -0.2, 1.12],
      [islandCenterX + spanHalfW * 0.48, southEdgeZ, 0.1, -0.18, 1.1],
      [islandCenterX + spanHalfW * 0.78, southEdgeZ, -0.08, -0.2, 1.16],
    ];
    pinePlacements.forEach(([px, pz, lx, lz, sc], pineIdx) => {
      const pine = buildHokkaidoPineTree(lx, lz, sc);
      pine.position.set(px, 0, pz);
      decorGroup.add(pine);
      decorObstacles.push({
        id: `decor_pine_${pineIdx}`,
        kind: 'circle',
        cx: px,
        cz: pz,
        radius: 0.65,
        label: 'ต้นสนฮอกไกโด',
      });
    });
  }

  // Guard Snowmen (Yuki-Daruma พี่ยาม) greeting runners & spectators
  const snowmanSpecs: Array<[number, number, number, number]> = isRingRoad
    ? [
        [-27.5, -12.0, 0.45, 1.15],
        [27.0, -12.5, -0.35, 1.15],
        [-11.5, 22.8, 0.32, 1.05],
      ]
    : [
        [tStartX - (isPlazaLayout ? 1.4 : 2.6), -(trackWidth / 2 + (isPlazaLayout ? 2.2 : 2.8)), 0.45, 1.05],
        [tEndX - (isPlazaLayout ? 2.2 : 3.4), -(trackWidth / 2 + (isPlazaLayout ? 2.5 : 3.6)), -0.35, 1.0],
        [0, isPlazaLayout ? 18.0 : southEdgeZ - 1.8, Math.PI, 0.95],
      ];
  snowmanSpecs.forEach(([sx, sz, rotY, sc], smIdx) => {
    const snowman = buildGuardSnowman(sc);
    snowman.position.set(sx, 0.02, sz);
    snowman.rotation.y = rotY;
    decorGroup.add(snowman);
    decorObstacles.push({
      id: `decor_snowman_${smIdx}`,
      kind: 'circle',
      cx: sx,
      cz: sz,
      radius: 0.7,
      label: 'ตุ๊กตาหิมะพี่ยาม',
    });
  });

  // Otaru Snow Light Path (ทางเดินตะเกียงก๊าซวินเทจคลองโอตารุ & โคมหิมะเทียนหอม — decluttered in Ring-Road mode!)
  const lampRowZ = isPlazaLayout
    ? trackWidth / 2 + 1.55
    : trackWidth / 2 + 3.8 + Math.max(0, specRows - 1) * 1.5;
  const lampSpan = tEndX - tStartX;
  const lampRatios = isRingRoad ? [0.16, 0.84] : [0.14, 0.38, 0.64, 0.88];
  [-1, 1].forEach((zSide) => {
    lampRatios.forEach((ratio, li) => {
      const lx = tStartX + lampSpan * ratio;
      buildOtaruGasLamp(lx, zSide * lampRowZ, isPlazaLayout ? 0.94 : 0.96);
      buildSnowCandleDome(
        lx + (li % 2 === 0 ? (isPlazaLayout ? 1.65 : 2.1) : -(isPlazaLayout ? 1.65 : 2.1)),
        zSide * (lampRowZ + (isPlazaLayout ? 0.55 : 0.65))
      );
    });
  });

  // 5. โซนตลาดซัปโปโรฝั่งตะวันตก (สลับธีมตามฤดูกาลได้ง่ายผ่าน ACTIVE_ISLAND_MARKET_THEME)
  const cedarDarkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 });
  const cedarWarmMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 });
  const foodZoneRotY = isRingRoad ? 0.12 : isPlazaLayout ? -0.26 : 0;

  if (ACTIVE_ISLAND_MARKET_THEME === 'sapporo_christmas_fusion') {
    const christmasMarket = buildSapporoChristmasMarketZone({
      foodCenter,
      rotY: foodZoneRotY,
      isRingRoad,
      isPlazaLayout,
      trackWidth,
      sharedRadialGlowTex,
    });
    decorGroup.add(christmasMarket.group);
    decorObstacles.push(...christmasMarket.obstacles);
    otaruLamps.push(...christmasMarket.lamps);
    onsenSteamPuffs.push(...christmasMarket.steamPuffs);
    christmasMarketAnim = christmasMarket.animation;
  } else {
  const foodZoneGroup = new THREE.Group();
  foodZoneGroup.position.set(foodCenter.x, 0, foodCenter.z);
  foodZoneGroup.rotation.y = foodZoneRotY;
  const deckTrimMat = new THREE.MeshStandardMaterial({ color: 0x5c3317, roughness: 0.82 });

  const foodDeckW = isRingRoad ? 24.0 : isPlazaLayout ? 13.6 : 14.8;
  const foodDeckD = isRingRoad ? 19.0 : isPlazaLayout ? 8.8 : trackWidth + 11.5;
  const foodDeckMat = isRingRoad
    ? getCachedToonMaterial('food_market_wood_deck', {
        color: lhWoodTex ? '#e8c49a' : '#b97c4c',
        map: lhWoodTex,
        outline: false,
      })
    : cedarWarmMat;
  const foodDeck = new THREE.Mesh(
    createRoundedBoxGeometry(foodDeckW, 0.16, foodDeckD, 2, 0.05),
    foodDeckMat
  );
  foodDeck.position.set(0, 0.07, 0);
  foodDeck.receiveShadow = true;
  foodZoneGroup.add(
    createSoftContactShadowMesh(foodDeckW * 0.56, foodDeckD * 0.56, {
      y: CONTACT_SHADOW_DEFAULT_Y,
      opacity: 0.34,
    })
  );
  foodZoneGroup.add(foodDeck);

  if (!isRingRoad) {
    for (let p = -5; p <= 5; p++) {
      const groove = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.11, foodDeckD - 0.3),
        deckTrimMat
      );
      groove.position.set(p * 1.15, 0.045, 0);
      foodZoneGroup.add(groove);
    }
  }

  // Cozy Winter Kotatsu / Wool Picnic Mats on the Sapporo Food Deck
  const matColors = [0xb91c1c, 0x0369a1, 0xd97706, 0x4338ca, 0x0f766e, 0xbe123c];
  const matPositions: [number, number, number][] = [
    [3.8, -2.4, 0.08],
    [3.8, 0, -0.04],
    [3.8, 2.4, -0.1],
    [0.8, -1.9, -0.06],
    [0.8, 1.9, 0.12],
    [-2.0, 0, 0.05],
  ];
  matPositions.forEach(([mx, mz, mrot], mi) => {
    const loungeMat = new THREE.Group();
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.05, 1.65),
      new THREE.MeshStandardMaterial({ color: matColors[mi % matColors.length], roughness: 0.82 })
    );
    const innerFleece = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.055, 1.25),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.88 })
    );
    const cushion = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.19, 0.86),
      new THREE.MeshStandardMaterial({ color: matColors[(mi + 1) % matColors.length], roughness: 0.65 })
    );
    cushion.position.set(-0.68, 0.11, 0);
    loungeMat.add(rug, innerFleece, cushion);
    loungeMat.position.set(mx, 0.09, mz);
    loungeMat.rotation.y = mrot;
    foodZoneGroup.add(loungeMat);
  });

  // Main Sapporo Ramen Yokocho & Crab Market Timber Stall with Snow-Blanketed Roof
  const mainStall = new THREE.Group();
  const hinokiCounterMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 });
  const norenBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.72 });
  const norenWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  const counterBase = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.15, 6.2), cedarDarkMat);
  counterBase.position.y = 0.58;
  counterBase.castShadow = true;
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.14, 6.55), hinokiCounterMat);
  counterTop.position.y = 1.2;
  mainStall.add(counterBase, counterTop);

  [-0.65, 0.65].forEach((px) => {
    [-2.85, 2.85].forEach((pz) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.35, 8), cedarDarkMat);
      post.position.set(px, 1.68, pz);
      post.castShadow = true;
      mainStall.add(post);
    });
  });

  // Snow-Blanketed Japanese Gable Roof + Indigo Noren Curtains
  const roofSlopeF = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 6.9), cedarDarkMat);
  roofSlopeF.position.set(0.62, 3.28, 0);
  roofSlopeF.rotation.z = -0.32;
  const roofSlopeB = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.16, 6.9), cedarDarkMat);
  roofSlopeB.position.set(-0.55, 3.31, 0);
  roofSlopeB.rotation.z = 0.3;
  const roofSnowF = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 6.96), snowCapMat);
  roofSnowF.position.set(0.64, 3.4, 0);
  roofSnowF.rotation.z = -0.32;
  const roofSnowB = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 6.96), snowCapMat);
  roofSnowB.position.set(-0.56, 3.43, 0);
  roofSnowB.rotation.z = 0.3;
  mainStall.add(roofSlopeF, roofSlopeB, roofSnowF, roofSnowB);

  for (let n = 0; n < 6; n++) {
    const nz = -2.55 + n * 1.02;
    const flap = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.56, 0.88),
      n % 2 === 0 ? norenBlueMat : norenWhiteMat
    );
    flap.position.set(1.26, 2.74, nz);
    mainStall.add(flap);
  }

  // Glowing Red Chochin Paper Lanterns hanging under the Ramen Stall eaves
  const chochinMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.65,
    roughness: 0.35,
  });
  [-2.2, 0, 2.2].forEach((cz) => {
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), chochinMat);
    lantern.scale.set(0.88, 1.25, 0.88);
    lantern.position.set(1.32, 2.38, cz);
    mainStall.add(lantern);
  });

  // Hokkaido Winter Delicacies on Countertop:
  // 1) Two Steaming Miso Butter Corn Ramen Bowls
  [-2.05, -1.15].forEach((rz) => {
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.22, 0.24, 14),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35 })
    );
    bowl.position.set(0.12, 1.39, rz);
    const misoBroth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.04, 14),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    misoBroth.position.set(0.12, 1.5, rz);
    const butterPat = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.05, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    butterPat.position.set(0.14, 1.54, rz);
    mainStall.add(bowl, misoBroth, butterPat);
  });

  // 2) Giant Red Hokkaido King Crab (Tarabagani ปูยักษ์ฮอกไกโด) Platter!
  const crabTray = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.5, 0.06, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
  );
  crabTray.position.set(0.12, 1.3, 0.25);
  const crabRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });
  const crabShell = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), crabRedMat);
  crabShell.scale.set(1.1, 0.55, 1.25);
  crabShell.position.set(0.12, 1.4, 0.25);
  mainStall.add(crabTray, crabShell);
  [-1, 1].forEach((side) => {
    [-1, 0, 1].forEach((fanIdx) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.36, 6), crabRedMat);
      leg.rotation.z = Math.PI / 2 - side * 0.12;
      leg.rotation.y = side * fanIdx * 0.36;
      leg.position.set(0.12 + side * 0.26, 1.36, 0.25 + fanIdx * 0.13);
      mainStall.add(leg);
    });
  });

  // 3) Hokkaido Milk Soft-Serve Cones & Hot Cocoa Mugs
  [1.55, 2.05, 2.5].forEach((cz, ci) => {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.32, 10),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 })
    );
    cone.rotation.x = Math.PI;
    cone.position.set(0.18, 1.44, cz);
    const swirl = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.28, 10),
      new THREE.MeshStandardMaterial({
        color: ci === 1 ? 0xc084fc : 0xffffff, // Furano Lavender & Hokkaido Fresh Milk!
        roughness: 0.35,
      })
    );
    swirl.position.set(0.18, 1.68, cz);
    mainStall.add(cone, swirl);
  });

  const foodSignTex = makeArenaSignTexture(
    '🍜 ตลาดซัปโปโรสายตบะแตก',
    'Sapporo Ramen & Crab',
    '#991b1b',
    '#fde047',
    '#fffbeb'
  );
  const foodSignBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 1.2, 4.9),
    new THREE.MeshStandardMaterial({ map: foodSignTex, roughness: 0.45 })
  );
  foodSignBoard.position.set(0.25, 4.25, 0);
  foodSignBoard.rotation.y = -0.38;
  mainStall.add(foodSignBoard);

  mainStall.position.set(isRingRoad ? -7.2 : -5.4, 0.08, 0);
  if (isRingRoad) {
    mainStall.scale.set(1.56, 1.62, 1.85);
  }
  foodZoneGroup.add(mainStall);

  // Side Sizzling Sapporo Jingisukan BBQ Grill & Yaki-imo Roasted Sweet Potatoes
  const bbqGroup = new THREE.Group();
  const grillMetalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.25 });
  const grillBox = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.8, 1.4),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 })
  );
  grillBox.position.y = 1.2;
  const coals = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.15, 1.15),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xf97316, emissiveIntensity: 0.78 })
  );
  coals.position.y = 1.62;
  // Iconic Hokkaido helmet-shaped Jingisukan cast-iron dome skillet
  const jingisukanDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.65, roughness: 0.35 })
  );
  jingisukanDome.scale.set(1.2, 0.55, 1.0);
  jingisukanDome.position.set(-0.35, 1.66, 0);
  // Purple-red Yaki-imo roasted sweet potatoes on the side grate
  [0.45, 0.78].forEach((px) => {
    const sweetPotato = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.11, 0.28, 6, 8),
      new THREE.MeshStandardMaterial({ color: 0x881337, roughness: 0.7 })
    );
    sweetPotato.rotation.x = Math.PI / 2;
    sweetPotato.position.set(px, 1.74, 0);
    bbqGroup.add(sweetPotato);
  });
  [
    [-1.0, -0.55],
    [1.0, -0.55],
    [-1.0, 0.55],
    [1.0, 0.55],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 8), grillMetalMat);
    leg.position.set(lx, 0.6, lz);
    bbqGroup.add(leg);
  });
  bbqGroup.add(grillBox, coals, jingisukanDome);
  bbqGroup.position.set(0.4, 0.08, -4.95);
  bbqGroup.rotation.y = 0.28;
  foodZoneGroup.add(bbqGroup);

  // Sapporo White Illumination String Lights framing the Food Zone
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.7,
  });
  bulbMat.userData = { ...(bulbMat.userData || {}), warmEmissiveRole: 'lantern' };
  [-1, 1].forEach((zSide) => {
    const zPos = zSide * 4.45;
    const poleFront = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 7), cedarDarkMat);
    poleFront.position.set(5.8, 1.7, zPos);
    const poleBack = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 7), cedarDarkMat);
    poleBack.position.set(-5.6, 1.7, zPos);
    foodZoneGroup.add(poleFront, poleBack);

    for (let b = 0; b <= 8; b++) {
      const bt = b / 8;
      const bx = 5.8 - bt * 11.4;
      const sag = Math.sin(bt * Math.PI) * 0.45;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), bulbMat);
      bulb.position.set(bx, 3.25 - sag, zPos);
      foodZoneGroup.add(bulb);
    }
  });

  decorGroup.add(foodZoneGroup);
  }

  // Hokkaido Start Line Signpost
  const signPost = new THREE.Group();
  const sPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.5, 6), cedarDarkMat);
  sPost.position.y = 0.75;
  const signTex = makeArenaSignTexture(
    isPlazaLayout ? '❄️ จุดสตาร์ทก้าวเดิน' : '❄️ จุดสตาร์ท',
    isPlazaLayout ? 'Step Track Start' : 'Hokkaido Start',
    '#0369a1',
    '#bae6fd',
    '#ffffff'
  );
  const sBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.95, 2.35),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55 })
  );
  sBoard.position.y = 1.95;
  const signSnow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 2.42), snowCapMat);
  signSnow.position.y = 2.46;
  signPost.add(sPost, sBoard, signSnow);
  signPost.position.set(
    isRingRoad ? -25.5 : tStartX - (isPlazaLayout ? 0.8 : 1.4),
    0.05,
    isRingRoad ? 11.0 : trackWidth / 2 + (isPlazaLayout ? 1.85 : 2.2)
  );
  signPost.rotation.y = -0.45;
  decorGroup.add(signPost);

  // 6. Outdoor Rotenburo Onsen Zone (บ่อออนเซ็นหินกลางแจ้งควันกรุ่น) + Outer Shore Winter Chalet Shelters
  const southGazeboZ = isPlazaLayout
    ? southEdgeZ - 1.4
    : trackWidth / 2 + 8.5 + Math.max(0, specRows - 1) * 3.4;
  const northGazeboZ =
    arenaBounds?.northGazeboZ !== undefined
      ? arenaBounds.northGazeboZ
      : -(isPlazaLayout
          ? Math.abs(northEdgeZ) - 1.4
          : trackWidth / 2 + 8.5 + Math.max(0, specRows - 1) * 3.4);

  // 6A. Grand 2-Tier Cascading Volcanic-Rock Rotenburo Onsen (1.25× expanded hero scale: r = 11.4 in Ring-Road mode, upper & lower linked steaming pools, giant boulders & Capybaras!)
  {
    const onsenX = onsenCenter.x;
    const onsenZ = onsenCenter.z;
    const grand = isRingRoad ? 1.25 : 1.0;
    const onsenScale = isRingRoad ? 2.2 * grand : 1.0;
    const onsenGroup = new THREE.Group();
    onsenGroup.position.set(onsenX, 0.0, onsenZ);
    onsenGroup.rotation.y = isRingRoad ? 0.1 : isPlazaLayout ? 0.14 : 0;

    // Grounded soft contact shadow beneath the entire Onsen rock complex
    onsenGroup.add(
      createSoftContactShadowMesh(isRingRoad ? 10.6 * grand : 4.2, isRingRoad ? 9.8 * grand : 3.8, {
        y: CONTACT_SHADOW_DEFAULT_Y,
        opacity: 0.34,
      })
    );

    // Dedicated (non-cached) Onsen water material so Bath Bombs only tint the main 2-Tier Onsen (never Lv.3 house mini-onsens)
    const onsenWaterMat = createStylizedToonMaterial({
      color: '#8be0e8',
      emissive: '#4ec5d6',
      emissiveIntensity: 0.28,
      outline: false,
      transparent: true,
      opacity: 0.92,
    });

    // Lower Wide Turquoise Mineral Pool (r = 10.5 in enlarged Ring-Road mode!)
    const waterRad = isRingRoad ? 8.4 * grand : 2.9;
    const waterPool = new THREE.Mesh(
      new THREE.CylinderGeometry(waterRad, waterRad * 0.96, 0.32, 38),
      onsenWaterMat
    );
    waterPool.scale.set(1.0, 1, isRingRoad ? 0.92 : 0.85);
    waterPool.position.y = 0.2;
    onsenGroup.add(waterPool);

    let upperPoolMesh: THREE.Mesh | null = null;
    let cascadeMesh: THREE.Mesh | null = null;
    const onsenCapybaraGroups: THREE.Group[] = [];
    const poolOnlySteamPuffs: OnsenSteamPuffRef[] = [];

    // Upper Elevated Cascading Terrace Pool + Waterfall Cascade (Ring-Road Hero Onsen 2-Tier feature!)
    if (isRingRoad) {
      const upperTerraceRock = new THREE.Mesh(
        new THREE.CylinderGeometry(4.5 * grand, 5.2 * grand, 0.86, 24),
        getCachedToonMaterial('onsen_upper_terrace_stone', { color: '#6b7588', outline: false })
      );
      upperTerraceRock.position.set(-2.4 * grand, 0.45, -2.5 * grand);
      upperTerraceRock.receiveShadow = true;
      upperTerraceRock.castShadow = true;

      const upperPool = new THREE.Mesh(
        new THREE.CylinderGeometry(3.85 * grand, 3.85 * grand, 0.24, 28),
        onsenWaterMat
      );
      upperPool.position.set(-2.4 * grand, 0.88, -2.5 * grand);
      upperPoolMesh = upperPool;

      // Glowing turquoise waterfall sheet cascading from upper pool down into lower soaking pool (dedicated material for Bath Bombs)
      const cascadeMat = createStylizedToonMaterial({
        color: '#b8f3fa',
        emissive: '#6ad8e8',
        emissiveIntensity: 0.42,
        outline: false,
        transparent: true,
        opacity: 0.86,
      });
      const cascade = new THREE.Mesh(
        createRoundedBoxGeometry(1.75 * grand, 0.86, 0.48 * grand, 2, 0.14),
        cascadeMat
      );
      cascade.position.set(-0.2 * grand, 0.56, -0.35 * grand);
      cascade.rotation.y = 0.72;
      cascade.rotation.x = 0.32;
      cascadeMesh = cascade;
      onsenGroup.add(upperTerraceRock, upperPool, cascade);

      // Snow-capped giant terrace boulders crowning the upper spring pool
      for (let ur = 0; ur < 9; ur++) {
        const ua = Math.PI * 0.72 + (ur / 8) * Math.PI * 1.38;
        const ux = -2.4 * grand + Math.cos(ua) * 4.35 * grand;
        const uz = -2.5 * grand + Math.sin(ua) * 4.25 * grand;
        const uRock = createOrganicRock(1.22 + (ur % 3) * 0.28, 170 + ur * 7, {
          rockColorHex: ur % 2 === 0 ? '#697487' : '#7c879b',
          snowCap: true,
        });
        uRock.position.set(ux, 0.62 + (ur % 2) * 0.12, uz);
        onsenGroup.add(uRock);
      }

      // 4-Step Volcanic Stone Onsen Staircase linking Lower Pool <-> Upper Terrace Pool (ray angle 1.28 rad)
      const stairAngle = 1.28;
      const sDirX = Math.cos(stairAngle);
      const sDirZ = Math.sin(stairAngle);
      const ucx = -2.4 * grand;
      const ucz = -2.5 * grand;
      const stepStoneMat = getCachedToonMaterial('onsen_stair_slab', {
        color: '#8e98aa',
        outline: true,
        outlineThickness: 0.0026,
      });
      const stepTrimMat = getCachedToonMaterial('onsen_stair_trim', {
        color: '#b6c0cf',
        outline: false,
      });
      const stairSteps: ReadonlyArray<{ r: number; y: number; h: number }> = [
        { r: 4.55, y: 0.76, h: 0.42 },
        { r: 5.35, y: 0.58, h: 0.42 },
        { r: 6.15, y: 0.42, h: 0.36 },
        { r: 6.9, y: 0.27, h: 0.28 },
      ];
      stairSteps.forEach((st) => {
        const stepGroup = new THREE.Group();
        const slab = new THREE.Mesh(
          createRoundedBoxGeometry(2.65, st.h, 1.08, 2, 0.09),
          stepStoneMat
        );
        slab.receiveShadow = true;
        slab.castShadow = true;
        const tread = new THREE.Mesh(
          createRoundedBoxGeometry(2.42, 0.06, 0.9, 1, 0.03),
          stepTrimMat
        );
        tread.position.y = st.h * 0.5 + 0.01;
        stepGroup.add(slab, tread);
        stepGroup.position.set(ucx + sDirX * st.r, st.y, ucz + sDirZ * st.r);
        stepGroup.rotation.y = Math.atan2(sDirX, sDirZ);
        onsenGroup.add(stepGroup);
      });

      // Twin warm stone step markers flanking the staircase entrance so players spot the walkable steps immediately
      [-1.58, 1.58].forEach((sideOff, si) => {
        const postX = ucx + sDirX * 6.55 - sDirZ * sideOff;
        const postZ = ucz + sDirZ * 6.55 + sDirX * sideOff;
        const markerRock = createOrganicRock(0.68, 240 + si * 9, {
          rockColorHex: '#737e91',
          snowCap: true,
        });
        markerRock.position.set(postX, 0.34, postZ);
        onsenGroup.add(markerRock);
      });
    }

    // Delicate soft-white surface water ripples floating inside the pool (outline: false)
    const rippleRingMat = new THREE.MeshBasicMaterial({
      color: 0xf4fcff,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    setMaterialOutline(rippleRingMat, false);
    [
      { rx: -0.75 * onsenScale, rz: -0.15 * onsenScale, inner: 0.52 * onsenScale, outer: 0.6 * onsenScale },
      { rx: 0.65 * onsenScale, rz: -0.35 * onsenScale, inner: 0.55 * onsenScale, outer: 0.64 * onsenScale },
      { rx: 0.15 * onsenScale, rz: 0.85 * onsenScale, inner: 0.88 * onsenScale, outer: 0.96 * onsenScale },
    ].forEach(({ rx, rz, inner, outer }) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 24), rippleRingMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(rx, 0.37, rz);
      onsenGroup.add(ring);
    });

    // Oversized Organic snow-capped boulders encircling outer perimeter (r ≈ 11.4 in enlarged Ring-Road mode) w/ grounded shadows
    const rockCount = isRingRoad ? 22 : 14;
    const ringRx = isRingRoad ? 8.85 * grand : 2.92;
    const ringRz = isRingRoad ? 8.15 * grand : 2.52;
    for (let r = 0; r < rockCount; r++) {
      const a = (r / rockCount) * Math.PI * 2 + (r % 2 === 0 ? 0.04 : -0.05);
      const radJitter = 0.94 + (r % 3) * 0.05;
      const rx = Math.cos(a) * ringRx * radJitter;
      const rz = Math.sin(a) * ringRz * radJitter;
      const rSize = (isRingRoad ? 1.42 : 0.48) + ((r * 5) % 4) * (isRingRoad ? 0.22 : 0.095);
      const rockCol = r % 3 === 0 ? '#697487' : r % 3 === 1 ? '#7c879b' : '#5e687a';
      const rockObj = createOrganicRock(rSize, 50 + r * 3, {
        rockColorHex: rockCol,
        snowCap: true,
        contactShadow: isRingRoad,
      });
      rockObj.position.set(rx, (r % 3) * 0.1 - 0.03, rz);
      rockObj.rotation.y = a + r * 0.4;
      onsenGroup.add(rockObj);
    }

    // Traditional Bamboo Privacy Fence built from rounded vertical bamboo poles + rope ties + pure-white snow top
    const bambooGroup = new THREE.Group();
    bambooGroup.position.set(0, 0, isRingRoad ? -8.6 * grand : -2.92);
    if (isRingRoad) bambooGroup.scale.set(2.15 * grand, 1.82, 1.35);
    const bambooMatA = getCachedToonMaterial('onsen_bamboo_a', { color: '#b48a4e', outline: true, outlineThickness: 0.0032 });
    const bambooMatB = getCachedToonMaterial('onsen_bamboo_b', { color: '#9f763d', outline: true, outlineThickness: 0.0032 });
    const bambooTieMat = getCachedToonMaterial('onsen_bamboo_tie', { color: '#3b2516', outline: false });
    const fenceSnowMat = getCachedToonMaterial('onsen_fence_snow', { color: '#f3f8fd', outline: true, outlineThickness: 0.003 });

    const poleCount = 15;
    for (let p = 0; p < poleCount; p++) {
      const px = -2.1 + (p / (poleCount - 1)) * 4.2;
      const ph = 1.62 + (p % 3) * 0.06;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.125, ph, 8),
        p % 2 === 0 ? bambooMatA : bambooMatB
      );
      pole.position.set(px, ph * 0.5, (p % 2) * 0.02);
      pole.castShadow = true;
      bambooGroup.add(pole);
    }
    // Horizontal split-bamboo cross rails & black hemp rope lashings
    [0.52, 1.28].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 4.42, 8), bambooMatB);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(0, ry, 0.11);
      bambooGroup.add(rail);
      [-1.55, 0, 1.55].forEach((tx) => {
        const tie = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.025, 6, 10), bambooTieMat);
        tie.position.set(tx, ry, 0.08);
        bambooGroup.add(tie);
      });
    });
    const fenceSnow = new THREE.Mesh(createRoundedBoxGeometry(4.48, 0.16, 0.34, 2, 0.06), fenceSnowMat);
    fenceSnow.position.set(0, 1.74, 0.02);
    const onsenSignTex = makeArenaSignTexture('♨️ บ่อออนเซ็นฮอกไกโด', 'Rotenburo Onsen', '#7c2d12', '#fde68a', '#fffbeb');
    const onsenSign = new THREE.Mesh(
      createRoundedBoxGeometry(2.65, 0.72, 0.14, 2, 0.03),
      createStylizedToonMaterial({ map: onsenSignTex, outline: true })
    );
    onsenSign.position.set(0, 2.24, 0.04);
    bambooGroup.add(fenceSnow, onsenSign);
    onsenGroup.add(bambooGroup);

    // Floating Yuzu Citrus Fruits (with tiny green leaf, outline: false on tiny leaf) & Hinoki Wooden Bucket
    const yuzuMat = getCachedToonMaterial('onsen_yuzu_orange', {
      color: '#fb923c',
      emissive: '#ea580c',
      emissiveIntensity: 0.18,
      outline: true,
      outlineThickness: 0.0028,
    });
    const yuzuLeafMat = getCachedToonMaterial('onsen_yuzu_leaf', { color: '#4d9b5f', outline: false });
    [
      [-1.2 * onsenScale, 0.65 * onsenScale],
      [1.05 * onsenScale, 0.88 * onsenScale],
      [1.42 * onsenScale, -0.45 * onsenScale],
      [-0.45 * onsenScale, -1.05 * onsenScale],
      [0.15 * onsenScale, 0.92 * onsenScale],
    ].forEach(([yx, yz]) => {
      const yuzu = new THREE.Mesh(new THREE.SphereGeometry(0.135 * (isRingRoad ? 1.3 : 1), 10, 8), yuzuMat);
      yuzu.scale.set(1.05, 0.88, 1.05);
      yuzu.position.set(yx, 0.32, yz);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.045 * (isRingRoad ? 1.3 : 1), 6, 5), yuzuLeafMat);
      leaf.scale.set(1.4, 0.35, 0.7);
      leaf.position.set(yx + 0.06, 0.44, yz);
      onsenGroup.add(yuzu, leaf);
    });

    const hinokiBucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.24, 0.28, 14),
      getCachedToonMaterial('onsen_hinoki_bucket', { color: '#d8a66b', outline: true })
    );
    hinokiBucket.scale.setScalar(isRingRoad ? 1.45 : 1);
    hinokiBucket.position.set(1.65 * onsenScale, 0.36, 0.55 * onsenScale);
    onsenGroup.add(hinokiBucket);

    // Chill Sculpted Rounded Capybaras soaking in warm water (rounded head + orange nose/yuzu + towel!)
    const capyFurMat = getCachedToonMaterial('capybara_fur_warm', { color: '#a1673c', outline: true, outlineThickness: 0.0032 });
    const capyMuzzleMat = getCachedToonMaterial('capybara_muzzle', { color: '#824f2a', outline: true, outlineThickness: 0.0028 });
    const capyNoseMat = getCachedToonMaterial('capybara_nose_warm', { color: '#d97736', outline: false });
    const capyEyeMat = getCachedToonMaterial('capybara_eye_line', { color: '#2b1810', outline: false });
    const capyTowelMat = getCachedToonMaterial('capybara_towel_white', { color: '#fffdf7', outline: true, outlineThickness: 0.0024 });

    const capyCoords: ReadonlyArray<[number, number, number, number]> = isRingRoad
      ? [
          // Capybara #0 chilling up in the Upper Terrace Pool!
          [-3.5 * grand, -2.8 * grand, 0.55, 0.64],
          // Capybara #1 & #2 soaking in the East & SW Lower Pool (clear of the stone staircase!)
          [3.0 * grand, -1.2 * grand, -0.45, 0],
          [-3.8 * grand, 2.8 * grand, 0.42, 0],
        ]
      : [
          [-0.78, -0.12, 0.38, 0],
          [0.58, -0.32, -0.42, 0],
        ];

    capyCoords.forEach(([cx, cz, crot, cy], ci) => {
      const capy = new THREE.Group();
      if (isRingRoad) capy.scale.setScalar(1.38);

      // Submerged rounded shoulders poking gently above water
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), capyFurMat);
      body.scale.set(1.08, 0.65, 1.25);
      body.position.set(0, 0.26, -0.14);
      capy.add(body);

      // Smooth rounded oblong capybara head
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 10), capyFurMat);
      head.scale.set(0.95, 0.88, 1.24);
      head.position.set(0, 0.48, 0.04);
      capy.add(head);

      // Soft rounded muzzle + warm orange-terracotta nose + relaxed closed squint eyes
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), capyMuzzleMat);
      muzzle.scale.set(0.95, 0.82, 0.92);
      muzzle.position.set(0, 0.44, 0.3);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), capyNoseMat);
      nose.scale.set(1.25, 0.8, 0.72);
      nose.position.set(0, 0.48, 0.44);
      capy.add(muzzle, nose);

      // Cute rounded ears + sleepy bliss eye arcs
      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), capyMuzzleMat);
        ear.scale.set(0.75, 1.05, 0.65);
        ear.position.set(side * 0.2, 0.66, -0.06);
        const eye = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 5, 8, Math.PI), capyEyeMat);
        eye.position.set(side * 0.14, 0.54, 0.23);
        eye.rotation.z = Math.PI;
        eye.rotation.y = side * 0.35;
        capy.add(ear, eye);
      });

      // Folded soft-white bath towel & golden-orange Yuzu perched on top!
      const towel = new THREE.Mesh(createRoundedBoxGeometry(0.32, 0.08, 0.26, 2, 0.03), capyTowelMat);
      towel.position.set(0, 0.73, -0.01);
      capy.add(towel);

      const headYuzu = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), yuzuMat);
      headYuzu.scale.set(1.06, 0.88, 1.06);
      headYuzu.position.set(ci === 0 ? 0 : 0.03, 0.84, -0.01);
      const headLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), yuzuLeafMat);
      headLeaf.scale.set(1.4, 0.35, 0.7);
      headLeaf.position.set(ci === 0 ? 0.04 : 0.07, 0.93, -0.01);
      capy.add(headYuzu, headLeaf);

      capy.position.set(cx, cy, cz);
      capy.rotation.y = crot;
      capy.userData.baseY = cy;
      capy.userData.baseRotY = crot;
      onsenGroup.add(capy);
      onsenCapybaraGroups.push(capy);
    });

    decorGroup.add(onsenGroup);

    // Rising Onsen Steam Puffs (animated continuously in frame loop; denser when freezing!)
    const steamCount = isRingRoad ? 18 : 10;
    for (let sp = 0; sp < steamCount; sp++) {
      const steamSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sharedRadialGlowTex,
          color: 0xf8fafc,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        })
      );
      const angle = (sp / steamCount) * Math.PI * 2;
      const rad = (0.5 + (sp % 3) * 0.65) * (isRingRoad ? 2.2 * grand : 1);
      const bx = onsenX + Math.cos(angle) * rad;
      const bz = onsenZ + Math.sin(angle) * (rad * 0.88);
      steamSprite.position.set(bx, 0.6, bz);
      steamSprite.scale.set(isRingRoad ? 2.6 : 1.8, isRingRoad ? 2.6 : 1.8, 1);
      decorGroup.add(steamSprite);
      const puffRef: OnsenSteamPuffRef = {
        sprite: steamSprite,
        baseX: bx,
        baseY: 0.45,
        baseZ: bz,
        phase: sp * 0.63,
        speed: 0.42 + (sp % 3) * 0.11,
        radius: (1.7 + (sp % 3) * 0.45) * (isRingRoad ? 1.45 : 1),
        isOnsenPoolSteam: true,
      };
      onsenSteamPuffs.push(puffRef);
      poolOnlySteamPuffs.push(puffRef);
    }

    onsenRigRef = {
      group: onsenGroup,
      waterMesh: waterPool,
      upperPoolMesh,
      cascadeMesh,
      capybaras: onsenCapybaraGroups,
      steamPuffs: poolOnlySteamPuffs,
      center: { x: onsenX, z: onsenZ },
      rotY: onsenGroup.rotation.y,
      isRingRoad,
    };
  }

    // 6B. Cozy Snow-Roofed Winter Rest Gazebos (6 coastal shelters along South & SW curved shore in Ring-Road mode), Ski Racks & Snow Bunnies
  const skiPalette: [number, number][] = [
    [0x0284c7, 0x38bdf8],
    [0xe11d48, 0xfda4af],
    [0xd97706, 0xfde047],
    [0x059669, 0x6ee7b7],
  ];

  const buildRestGazeboSet = (
    ux: number,
    uz: number,
    rotY: number,
    colA: number,
    colB: number,
    id: string
  ) => {
    const chaletSet = new THREE.Group();
    chaletSet.add(createSoftContactShadowMesh(2.8, 2.0, { y: 0.02 }));
    const shelter = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.15, 8), cedarDarkMat);
    post.position.y = 1.58;
    post.castShadow = true;
    const woodRoof = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.98, 6), cedarWarmMat);
    woodRoof.position.y = 3.15;
    woodRoof.castShadow = true;
    const snowRoof = new THREE.Mesh(new THREE.ConeGeometry(2.14, 0.62, 6), snowCapMat);
    snowRoof.position.y = 3.42;
    shelter.add(post, woodRoof, snowRoof);
    chaletSet.add(shelter);

    [-1.42, 1.42].forEach((cx) => {
      const bench = new THREE.Group();
      const seat = new THREE.Mesh(createRoundedBoxGeometry(1.0, 0.26, 1.85, 2, 0.05), cedarWarmMat);
      seat.position.y = 0.3;
      seat.castShadow = true;
      const blanket = new THREE.Mesh(
        createRoundedBoxGeometry(0.88, 0.08, 1.56, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: colA, roughness: 0.78 })
      );
      blanket.position.y = 0.45;
      const pillow = new THREE.Mesh(
        createRoundedBoxGeometry(0.78, 0.16, 0.44, 2, 0.05),
        new THREE.MeshStandardMaterial({ color: colB, roughness: 0.72 })
      );
      pillow.position.set(0, 0.54, -0.54);
      bench.add(seat, blanket, pillow);
      bench.position.set(cx, 0, 0);
      chaletSet.add(bench);
    });

    chaletSet.position.set(ux, 0, uz);
    chaletSet.rotation.y = rotY;
    decorGroup.add(chaletSet);
    decorObstacles.push({
      id,
      kind: 'box',
      cx: ux,
      cz: uz,
      halfW: 2.15,
      halfD: 1.45,
      rotY,
      label: 'ศาลาพักริมหาด',
    });
  };

  if (isRingRoad) {
    // 6 Balanced Coastal Rest Gazebos distributed across SW, South Bay wings, SE, and East Ocean Outlook — all facing radially out toward the ocean!
    const coastalGazebos: ReadonlyArray<[number, number, number]> = [
      [-66.5, 17.5, -1.25],
      [-58.0, 37.5, -0.65],
      [-24.0, 46.5, -0.18],
      [24.0, 46.5, 0.18],
      [58.0, 36.5, 0.62],
      [76.5, -7.8, 1.57],
    ];
    coastalGazebos.forEach(([gx, gz, gRot], gi) => {
      const [colA, colB] = skiPalette[gi % skiPalette.length];
      buildRestGazeboSet(gx, gz, gRot, colA, colB, `decor_gazebo_shore_${gi}`);
    });
  } else {
    [-1, 1].forEach((zSign, sideIdx) => {
      [islandCenterX - spanHalfW * 0.62, islandCenterX, islandCenterX + spanHalfW * 0.62].forEach((ux, uIdx) => {
        const [colA, colB] = skiPalette[(uIdx + sideIdx) % skiPalette.length];
        const gazeboZ = zSign < 0 ? northGazeboZ : southGazeboZ;
        buildRestGazeboSet(ux, gazeboZ, 0, colA, colB, `decor_gazebo_${sideIdx}_${uIdx}`);
      });

      // Niseko Ski & Snowboard Rack planted in the snow!
      const rackZ = zSign < 0 ? northGazeboZ - 1.4 : southGazeboZ + 1.4;
      const bunnyZ = zSign < 0 ? northGazeboZ + 1.2 : southGazeboZ - 1.2;
      const snowboard = new THREE.Group();
      const boardMesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.32, 1.75, 8, 14),
        new THREE.MeshStandardMaterial({ color: sideIdx === 0 ? 0x0ea5e9 : 0xf43f5e, roughness: 0.25 })
      );
      boardMesh.scale.set(1, 1, 0.18);
      boardMesh.position.y = 1.1;
      boardMesh.castShadow = true;
      [-0.55, 0.55].forEach((sx) => {
        const ski = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 2.15, 0.05),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 })
        );
        ski.position.set(sx, 1.08, 0);
        ski.rotation.z = sx * 0.08;
        snowboard.add(ski);
      });
      snowboard.add(boardMesh);
      snowboard.position.set(
        islandCenterX + (sideIdx === 0 ? -spanHalfW * 0.32 : spanHalfW * 0.32),
        0,
        rackZ
      );
      snowboard.rotation.y = sideIdx === 0 ? -0.25 : 0.25;
      decorGroup.add(snowboard);

      const yukiBunny = new THREE.Group();
      const bBody = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), snowCapMat);
      bBody.scale.set(1, 0.78, 1.25);
      bBody.position.y = 0.24;
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 });
      [-0.12, 0.12].forEach((ex) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 6), leafMat);
        ear.position.set(ex, 0.52, -0.05);
        ear.rotation.x = -0.5;
        yukiBunny.add(ear);
        const berryEye = new THREE.Mesh(
          new THREE.SphereGeometry(0.035, 6, 6),
          new THREE.MeshBasicMaterial({ color: 0xdc2626 })
        );
        berryEye.position.set(ex * 0.85, 0.32, 0.36);
        yukiBunny.add(berryEye);
      });
      yukiBunny.add(bBody);
      yukiBunny.position.set(
        islandCenterX + (sideIdx === 0 ? spanHalfW * 0.32 : -spanHalfW * 0.32),
        0.02,
        bunnyZ
      );
      decorGroup.add(yukiBunny);
    });
  }

  // 7. Right Side: Winged Golden & Ice-Crystal Finish Arch + Twin Winged Trophies
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72 });
  const archGroup = new THREE.Group();
  const goldArchMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.78,
    roughness: 0.2,
    emissive: 0xb45309,
    emissiveIntensity: 0.25,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.95,
    roughness: 0.1,
  });
  const wingWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.24,
    roughness: 0.22,
  });

  const pillarSpan = isRingRoad ? 10.0 : trackWidth / 2 + 0.9;
  [-pillarSpan, pillarSpan].forEach((pz) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 1.3), stoneMat);
    base.position.set(0, 0.45, pz);
    const baseSnow = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.14, 1.38), snowCapMat);
    baseSnow.position.set(0, 0.94, pz);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 5.5, 14), goldArchMat);
    col.position.set(0, 3.2, pz);
    col.castShadow = true;
    const pillarCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), crystalMat);
    pillarCrystal.scale.set(0.65, 1.5, 0.65);
    pillarCrystal.position.set(0, 3.3, pz);
    archGroup.add(base, baseSnow, col, pillarCrystal);
  });

  const topBeam = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 1.0, pillarSpan * 2 + 1.6),
    goldArchMat
  );
  topBeam.position.set(0, 6.0, 0);
  const topBeamSnow = new THREE.Mesh(
    new THREE.BoxGeometry(1.22, 0.16, pillarSpan * 2 + 1.68),
    snowCapMat
  );
  topBeamSnow.position.set(0, 6.56, 0);
  archGroup.add(topBeam, topBeamSnow);

  const archCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), crystalMat);
  archCrest.scale.set(0.7, 1.25, 0.85);
  archCrest.position.set(0, 6.75, 0);
  archGroup.add(archCrest);

  [-1, 1].forEach((side) => {
    for (let w = 0; w < 5; w++) {
      const feather = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 3.0 - w * 0.32, 10),
        w % 2 === 0 ? wingWhiteMat : goldArchMat
      );
      feather.position.set(0, 5.6 + w * 0.35, side * (pillarSpan * 0.68 + w * 0.62));
      feather.rotation.x = side * (0.55 + w * 0.14);
      archGroup.add(feather);
    }
  });

  const finishSignTex = makeArenaSignTexture('❄️ เส้นชัยฮอกไกโด', 'Finish Line', '#1e3a8a', '#bae6fd', '#fef08a');
  const finishSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 1.3, 4.7),
    new THREE.MeshStandardMaterial({ map: finishSignTex, roughness: 0.45 })
  );
  finishSign.position.set(0, 7.9, 0);
  archGroup.add(finishSign);

  const portalGlowMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  setMaterialOutline(portalGlowMat, false);
  const portalGlow = new THREE.Mesh(
    new THREE.RingGeometry(0.8, trackWidth * 0.42, 32),
    portalGlowMat
  );
  portalGlow.rotation.x = -Math.PI / 2;
  portalGlow.position.set(0, 0.22, 0);
  archGroup.add(portalGlow);

  [-1, 1].forEach((side) => {
    const tGroup = new THREE.Group();
    const tPedestal = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), stoneMat);
    tPedestal.position.y = 0.55;
    const tSnow = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 1.48), snowCapMat);
    tSnow.position.y = 1.14;
    const cupStem = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 0.7, 12), goldArchMat);
    cupStem.position.y = 1.48;
    const cupBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.35, 1.1, 16), goldArchMat);
    cupBowl.position.y = 2.28;
    [-1, 1].forEach((ws) => {
      const tw = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.5, 8), wingWhiteMat);
      tw.position.set(0, 2.38, ws * 0.85);
      tw.rotation.x = ws * 0.65;
      tGroup.add(tw);
    });
    tGroup.add(tPedestal, tSnow, cupStem, cupBowl);
    tGroup.position.set(isRingRoad ? -2.5 : -0.6, 0, side * (isRingRoad ? 10.5 : pillarSpan + 1.85));
    archGroup.add(tGroup);
  });

  const finishArchAngle = Math.atan2(-finishTan.z, finishTan.x);
  archGroup.position.set(finishPt.x, 0, finishPt.z);
  archGroup.rotation.y = finishArchAngle;
  decorGroup.add(archGroup);

  // Colliders for left & right finish arch pillars (Circle r: 0.8)
  [-pillarSpan, pillarSpan].forEach((pz, pIdx) => {
    const wx = finishPt.x + pz * Math.sin(finishArchAngle);
    const wz = finishPt.z + pz * Math.cos(finishArchAngle);
    decorObstacles.push({
      id: `decor_finish_pillar_${pIdx}`,
      kind: 'circle',
      cx: wx,
      cz: wz,
      radius: 0.8,
      label: 'เสาซุ้มเส้นชัย',
    });
  });

  // 8. Giant Frosted Golden Dumbbell Monument near Finish Side
  const propDumbbellGroup = new THREE.Group();
  const barMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 3.2, 12),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.25 })
  );
  barMesh.rotation.z = Math.PI / 2;
  [-1.35, -1.05, 1.05, 1.35].forEach((px) => {
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.24, 18),
      goldArchMat
    );
    plate.rotation.z = Math.PI / 2;
    plate.position.x = px;
    plate.castShadow = true;
    propDumbbellGroup.add(plate);
  });
  propDumbbellGroup.add(barMesh);
  const dumbbellX = isRingRoad ? 25.8 : tEndX - 1.8;
  const dumbbellZ = isRingRoad ? 9.8 : -(trackWidth / 2 + 2.9);
  const dumbbellRotY = isRingRoad ? -0.35 : 0.42;
  propDumbbellGroup.position.set(dumbbellX, 0.95, dumbbellZ);
  propDumbbellGroup.rotation.y = dumbbellRotY;
  decorGroup.add(propDumbbellGroup);
  decorObstacles.push({
    id: 'decor_giant_dumbbell',
    kind: 'box',
    cx: dumbbellX,
    cz: dumbbellZ,
    halfW: 1.8,
    halfD: 1.05,
    rotY: dumbbellRotY,
    label: 'ดัมเบลทองยักษ์',
  });

  // 9. Hero Sapporo Snow Festival Crystal Ice Sculpture Monument (ใจกลางลานกีฬา 2×2 — ฐานแปดเหลี่ยม r: 5.2, H ~12)
  {
    const plazaCenterX = sportsCourtyardX;
    const iceMonument = new THREE.Group();
    iceMonument.position.set(plazaCenterX, 0.0, 0);
    if (isRingRoad) {
      iceMonument.scale.set(1.42, 1.65, 1.42); // outer octagonal plinth 3.7 * 1.42 = 5.25 ≈ 5.2 (Circle Collider r: 5.0)
      iceMonument.add(
        createSoftContactShadowMesh(4.1, 4.1, {
          y: CONTACT_SHADOW_DEFAULT_Y / 1.65,
          opacity: 0.34,
        })
      );
    }

    const crystalSculptMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.48,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.88,
    });
    const deepCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
      roughness: 0.08,
      transparent: true,
      opacity: 0.92,
    });

    // Stepped Octagonal Snow & Frost-Ice Courtyard Dais
    const outerDais = new THREE.Mesh(
      new THREE.CylinderGeometry(3.35, 3.7, 0.2, 8),
      snowCapMat
    );
    outerDais.position.y = 0.1;
    outerDais.receiveShadow = true;
    const midIceDais = new THREE.Mesh(
      new THREE.CylinderGeometry(2.45, 2.75, 0.26, 8),
      frostIceMat
    );
    midIceDais.position.y = 0.28;
    midIceDais.receiveShadow = true;
    const corePedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.5, 0.78, 6),
      crystalSculptMat
    );
    corePedestal.position.y = 0.76;
    corePedestal.castShadow = true;
    iceMonument.add(outerDais, midIceDais, corePedestal);

    // 4 Faceted Sapporo Ice Castle Corner Spires around the pedestal
    [
      [-1.35, -1.35, 1.85],
      [1.35, -1.35, 1.85],
      [-1.35, 1.35, 1.85],
      [1.35, 1.35, 1.85],
    ].forEach(([sx, sz, sh]) => {
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(0.36, sh, 6),
        crystalSculptMat
      );
      spire.position.set(sx, 0.4 + sh * 0.5, sz);
      spire.castShadow = true;
      iceMonument.add(spire);
    });

    // Central Sculpted Crystal Obelisk & Winged Swan Feathers
    const mainSpire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.88, 2.35, 6),
      deepCrystalMat
    );
    mainSpire.position.y = 2.25;
    mainSpire.castShadow = true;
    iceMonument.add(mainSpire);

    [-1, 1].forEach((side) => {
      for (let w = 0; w < 4; w++) {
        const iceWing = new THREE.Mesh(
          new THREE.ConeGeometry(0.24, 1.95 - w * 0.26, 6),
          w % 2 === 0 ? crystalSculptMat : wingWhiteMat
        );
        iceWing.position.set(0, 2.05 + w * 0.34, side * (0.72 + w * 0.38));
        iceWing.rotation.x = side * (0.48 + w * 0.14);
        iceMonument.add(iceWing);
      }
    });

    // Crowned 3D Six-Pointed Sapporo Snowflake Crystal Emblem
    const snowflakeCrown = new THREE.Group();
    snowflakeCrown.position.y = 3.95;
    for (let r = 0; r < 3; r++) {
      const ray = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 1.45, 0.18),
        wingWhiteMat
      );
      ray.rotation.x = (r * Math.PI) / 3;
      snowflakeCrown.add(ray);
    }
    const crownGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), crystalMat);
    snowflakeCrown.add(crownGem);
    iceMonument.add(snowflakeCrown);

    const iceHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sharedRadialGlowTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    iceHalo.position.y = 3.45;
    iceHalo.scale.set(4.6, 4.6, 1);
    iceMonument.add(iceHalo);

    // Carved Ice Park Plaque facing West toward the Finish Line & Main Camera
    const parkSignTex = makeArenaSignTexture(
      '❄️ ลานกีฬาฮอกไกโด',
      'Sapporo Sports Park',
      '#0c4a6e',
      '#7dd3fc',
      '#f0f9ff'
    );
    const parkPlaque = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.68, 2.35),
      new THREE.MeshStandardMaterial({ map: parkSignTex, roughness: 0.35 })
    );
    parkPlaque.position.set(-1.55, 0.84, 0);
    parkPlaque.rotation.z = 0.18;
    iceMonument.add(parkPlaque);

    decorGroup.add(iceMonument);

    // 4 Otaru Vintage Gas Lamps & Snow-Candle Domes illuminating the 2×2 Sports Courtyard
    const lampSpan = isRingRoad ? 4.9 : 3.7;
    [
      [-lampSpan, -lampSpan],
      [lampSpan, -lampSpan],
      [-lampSpan, lampSpan],
      [lampSpan, lampSpan],
    ].forEach(([lx, lz]) => {
      buildOtaruGasLamp(plazaCenterX + lx, lz, isRingRoad ? 1.15 : 0.92);
      buildSnowCandleDome(plazaCenterX + lx * 0.72, lz * 0.92);
    });
  }

  // Upgrade all architectural decor, pines, snowmen, stalls, gazebos, arch & trophies to Hand-Painted Toon
  // while preserving explicit outline:false on ocean, snow shelves, foam rings, Onsen water & portal glow.
  convertGroupToStylizedToon(decorGroup, { outline: true });

  return {
    decorGroup,
    balloons,
    floatingIslands,
    oceanMesh,
    foamRings,
    palmCrowns,
    otaruLamps,
    onsenSteamPuffs,
    onsenRig: onsenRigRef!,
    decorObstacles,
    christmasMarketAnim,
  };
}

export interface TrackMarkerParts {
  group: THREE.Group;
  markerId: string;
  spinner?: THREE.Object3D;
  waver?: THREE.Object3D;
  runeRing?: THREE.Object3D;
}

/**
 * Builds an upgradable 3D Place-Marker Signpost planted on a competitor's lane
 * when they step out of the track to roam around the beach!
 */
export function buildTrackMarkerMesh(
  markerId = 'marker_wood',
  playerColorHex = '#FACC15'
): TrackMarkerParts {
  const group = new THREE.Group();
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
  const woodLight = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.72,
    roughness: 0.22,
    emissive: 0xb45309,
    emissiveIntensity: 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(playerColorHex || '#FACC15'),
    roughness: 0.45,
  });

  if (markerId === 'marker_flag') {
    // 🚩 Lv.1 Knight Banner Flag
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.55, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 })
    );
    base.position.y = 0.11;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.55, 8), goldMat);
    pole.position.y = 1.35;
    pole.castShadow = true;
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), goldMat);
    finial.position.y = 2.72;

    const flagPivot = new THREE.Group();
    flagPivot.position.set(0, 2.15, 0);
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, 1.25), accentMat);
    cloth.position.set(0, 0, 0.65);
    cloth.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 1.28), goldMat);
    trim.position.set(0, 0.42, 0.65);
    const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 6), goldMat);
    crest.rotation.z = Math.PI / 2;
    crest.position.set(0, 0, 0.62);
    flagPivot.add(cloth, trim, crest);

    group.add(base, pole, finial, flagPivot);
    return { group, markerId, waver: flagPivot };
  }

  if (markerId === 'marker_scarecrow') {
    // 🎃 Lv.2 Cute Dummy Scarecrow with Headband
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.9, 8), woodDark);
    post.position.y = 0.95;
    const armsBar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.45, 8), woodDark);
    armsBar.rotation.x = Math.PI / 2;
    armsBar.position.y = 1.28;

    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = 1.25;
    const shirt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.78, 10), accentMat);
    shirt.castShadow = true;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 14, 14),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.75 })
    );
    head.position.y = 0.72;
    head.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.065, 8, 20), goldMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.88;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    [-0.14, 0.14].forEach((ez) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
      eye.position.set(0.37, 0.74, ez);
      bodyGroup.add(eye);
    });
    bodyGroup.add(shirt, head, band);
    group.add(post, armsBar, bodyGroup);
    return { group, markerId, waver: bodyGroup };
  }

  if (markerId === 'marker_crystal') {
    // 💎 Lv.3 Floating Magic Crystal Pedestal + Glowing Rune Circle
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.68, 0.55, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })
    );
    ped.position.y = 0.28;
    const pedGold = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.05, 8, 20), goldMat);
    pedGold.rotation.x = Math.PI / 2;
    pedGold.position.y = 0.56;

    const runeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.08, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
      })
    );
    runeRing.rotation.x = -Math.PI / 2;
    runeRing.position.y = 0.04;

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.56, 0),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.85,
        roughness: 0.12,
      })
    );
    crystal.scale.set(0.72, 1.55, 0.72);
    crystal.position.y = 1.65;
    crystal.castShadow = true;

    group.add(ped, pedGold, runeRing, crystal);
    return { group, markerId, spinner: crystal, runeRing };
  }

  if (markerId === 'marker_monument') {
    // 🏆 Lv.4 Winged Golden Trophy Monument + Star Halo
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28 });
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef08a,
      emissiveIntensity: 0.25,
      roughness: 0.22,
    });
    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.88, 0.35, 12), marbleMat);
    base1.position.y = 0.18;
    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 0.55, 12), marbleMat);
    base2.position.y = 0.62;
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 24), goldMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.36;

    const runeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.25, 28),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      })
    );
    runeRing.rotation.x = -Math.PI / 2;
    runeRing.position.y = 0.04;

    const trophyGroup = new THREE.Group();
    trophyGroup.position.y = 1.65;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.48, 12), goldMat);
    stem.position.y = -0.35;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.24, 0.78, 16), goldMat);
    cup.position.y = 0.18;
    cup.castShadow = true;
    [-1, 1].forEach((side) => {
      for (let w = 0; w < 3; w++) {
        const feather = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.95 - w * 0.16, 8), wingMat);
        feather.position.set(0, 0.22 + w * 0.12, side * (0.55 + w * 0.22));
        feather.rotation.x = side * (0.65 + w * 0.15);
        trophyGroup.add(feather);
      }
    });
    trophyGroup.add(stem, cup);

    group.add(base1, base2, trim, runeRing, trophyGroup);
    return { group, markerId, spinner: trophyGroup, runeRing };
  }

  if (markerId === 'marker_cone') {
    // 🚧 Traffic Cone Marker
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.14, 0.95),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 })
    );
    base.position.y = 0.07;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 1.45, 14),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 })
    );
    cone.position.y = 0.85;
    cone.castShadow = true;
    const stripe1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.26, 0.22, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25 })
    );
    stripe1.position.y = 0.95;
    const stripe2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.29, 0.34, 0.18, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25 })
    );
    stripe2.position.y = 0.55;
    group.add(base, cone, stripe1, stripe2);
    return { group, markerId };
  }

  if (markerId === 'marker_shrine') {
    // ⛩️ Red Torii Shrine Gate
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 });
    [-0.58, 0.58].forEach((pz) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.0, 10), redMat);
      col.position.set(0, 1.0, pz);
      col.castShadow = true;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.26, 10), darkMat);
      foot.position.set(0, 0.13, pz);
      group.add(col, foot);
    });
    const beamLow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 1.55), redMat);
    beamLow.position.y = 1.62;
    const beamTop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 1.95), redMat);
    beamTop.position.y = 2.02;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 2.08), darkMat);
    roof.position.y = 2.16;
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.24), goldMat);
    plaque.position.y = 1.82;
    group.add(beamLow, beamTop, roof, plaque);
    return { group, markerId };
  }

  if (markerId === 'marker_cat_statue') {
    // 🐱 Golden Lucky Beckoning Cat (Maneki-neko)
    const cushion = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.2, 1.05),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 })
    );
    cushion.position.y = 0.1;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 16), goldMat);
    body.scale.set(1, 1.15, 0.95);
    body.position.y = 0.72;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 16), goldMat);
    head.position.y = 1.42;
    [-0.22, 0.22].forEach((ez) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 8), goldMat);
      ear.position.set(0, 1.76, ez);
      group.add(ear);
    });
    const pawPivot = new THREE.Group();
    pawPivot.position.set(0.18, 1.1, 0.34);
    const paw = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.24, 6, 8), goldMat);
    paw.position.y = 0.18;
    pawPivot.add(paw);
    const coin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.05, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, metalness: 0.85, roughness: 0.15 })
    );
    coin.rotation.z = Math.PI / 2;
    coin.position.set(0.45, 0.78, 0);
    group.add(cushion, body, head, pawPivot, coin);
    return { group, markerId, waver: pawPivot };
  }

  if (markerId === 'marker_bubble_tea') {
    // 🧋 Giant Bubble Tea Cup
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.36, 1.45, 16),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.35 })
    );
    cup.position.y = 0.74;
    cup.castShadow = true;
    const tea = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.34, 1.12, 16),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.4 })
    );
    tea.position.y = 0.65;
    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 })
    );
    lid.position.y = 1.45;
    const straw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 1.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.3 })
    );
    straw.position.set(0.08, 1.92, 0);
    straw.rotation.z = -0.15;
    const pearlMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.3 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), pearlMat);
      p.position.set(Math.cos(a) * 0.25, 0.2, Math.sin(a) * 0.25);
      group.add(p);
    }
    group.add(cup, tea, lid, straw);
    return { group, markerId };
  }

  if (markerId === 'marker_rocket') {
    // 🚀 Space Rocket Launchpad
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.82, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5, roughness: 0.4 })
    );
    pad.position.y = 0.09;
    const rocketGroup = new THREE.Group();
    rocketGroup.position.y = 1.35;
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 1.35, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.35, roughness: 0.3 })
    );
    hull.castShadow = true;
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.55, 14),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
    );
    nose.position.y = 0.95;
    const windowMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.5 })
    );
    windowMesh.position.set(0.28, 0.2, 0);
    const finMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((a) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.34), finMat);
      fin.position.set(Math.cos(a) * 0.38, -0.45, Math.sin(a) * 0.38);
      fin.rotation.y = -a;
      rocketGroup.add(fin);
    });
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.55, 10),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xfacc15, emissiveIntensity: 0.85 })
    );
    flame.rotation.x = Math.PI;
    flame.position.y = -0.92;
    rocketGroup.add(hull, nose, windowMesh, flame);
    group.add(pad, rocketGroup);
    return { group, markerId, spinner: rocketGroup };
  }

  if (markerId && markerId !== 'marker_wood') {
    const extraRes = buildExtraMarker3D(markerId, group);
    if (extraRes) {
      return { group, markerId, ...extraRes };
    }
  }

  // 🪵 Lv.0 Default Rustic Wooden Signpost
  const dirtMound = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.95 })
  );
  dirtMound.scale.set(1, 0.35, 1);
  dirtMound.position.y = 0.06;

  const signPivot = new THREE.Group();
  signPivot.rotation.z = 0.09;
  const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.65, 7), woodDark);
  stake.position.y = 0.82;
  stake.castShadow = true;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 1.22), woodLight);
  board.position.set(0.06, 1.32, 0);
  board.rotation.x = -0.06;
  board.castShadow = true;
  [-0.38, 0.38].forEach((nz) => {
    const nail = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 6, 6),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7 })
    );
    nail.position.set(0.14, 1.32, nz);
    signPivot.add(nail);
  });
  signPivot.add(stake, board);
  group.add(dirtMound, signPivot);
  return { group, markerId, waver: signPivot };
}

export function animateTrackMarkerMesh(
  parts: TrackMarkerParts,
  elapsed: number,
  seed = 0
): void {
  if (parts.spinner) {
    parts.spinner.rotation.y = elapsed * 1.6 + seed;
    parts.spinner.position.y = 1.65 + Math.sin(elapsed * 2.8 + seed) * 0.14;
  }
  if (parts.waver) {
    if (parts.markerId === 'marker_flag') {
      parts.waver.rotation.y = Math.sin(elapsed * 4.5 + seed) * 0.22;
    } else if (parts.markerId === 'marker_cat_statue') {
      parts.waver.rotation.z = Math.sin(elapsed * 5.0 + seed) * 0.35;
    } else if (parts.markerId === 'marker_scarecrow') {
      parts.waver.rotation.z = Math.sin(elapsed * 2.6 + seed) * 0.08;
    } else {
      parts.waver.rotation.z = 0.09 + Math.sin(elapsed * 2.0 + seed) * 0.03;
    }
  }
  if (parts.runeRing) {
    parts.runeRing.rotation.z = elapsed * 0.8;
  }
}
