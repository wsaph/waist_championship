/**
 * Pure TypeScript Procedural 3D Builders for the Special Road-Rage Vehicle
 * ("เฮียซิ่งหัวร้อน") — 5 Switchable Open-Air Thai Racing Vehicles + Animated
 * Angry Driver Rig + Pooled Exhaust/Drift/Nitro VFX & Vanish Traffic Cone Sign.
 *
 * Coordinate convention (matches `character_entity.ts` & `mount_entity.ts`):
 * - Local `+X` = forward (front headlights / bumper)
 * - Local `-X` = rear (exhaust pipes / rear bumper)
 * - Local `y = 0` = ground plane
 *
 * ZERO React imports / ZERO React Hooks. Safe in headless Node tests.
 */
import * as THREE from 'three';
import {
  ROAD_RAGE_VANISH_NOTE_TEXT,
  type RoadRageVehicleModelId,
} from '@/lib/road_rage_vehicle';

export interface AngryDriverRig {
  driverRoot: THREE.Group;
  leanPivot: THREE.Group;
  headGroup: THREE.Group;
  fistArmPivot: THREE.Group;
  mouthOpenMesh: THREE.Mesh;
  mouthClosedMesh: THREE.Mesh;
  angerVeinGroup: THREE.Group;
  bandTailL: THREE.Mesh;
  bandTailR: THREE.Mesh;
  sunglassLensMat: THREE.MeshStandardMaterial;
}

export interface RoadRageVehicleMeshParts {
  modelId: RoadRageVehicleModelId;
  vehicleGroup: THREE.Group;
  bodyBounceGroup: THREE.Group;
  wheels: THREE.Object3D[];
  headlightMeshes: THREE.Mesh[];
  highBeamCones: THREE.Mesh[];
  exhaustOffsets: THREE.Vector3[];
  driverSeatLocal: THREE.Vector3;
  leanSideSign: 1 | -1;
  passengerSeatLocal: THREE.Vector3;
  passengerYawOffset: number;
  tagHeight: number;
}

export interface RoadRageParticlePool {
  group: THREE.Group;
  spawnExhaustSmoke: (worldPos: THREE.Vector3, dirX: number, dirZ: number, intense?: boolean) => void;
  spawnDriftSmoke: (worldPos: THREE.Vector3) => void;
  setNitroFlames: (
    active: boolean,
    vehicleWorldPos: THREE.Vector3,
    yawRad: number,
    exhaustOffsets: readonly THREE.Vector3[],
    elapsed: number
  ) => void;
  update: (delta: number) => void;
}

function makeCanvasTextTexture(
  lines: string[],
  opts: {
    width?: number;
    height?: number;
    bg: string;
    border?: string;
    fg: string;
    font?: string;
  }
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = opts.width ?? 256;
    canvas.height = opts.height ?? 96;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    }
    ctx.fillStyle = opts.fg;
    ctx.font = opts.font ?? '900 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const step = canvas.height / (lines.length + 1);
    lines.forEach((line, idx) => {
      ctx.fillText(line, canvas.width / 2, step * (idx + 1), canvas.width - 18);
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

function makeTireWithRim(
  radius: number,
  width: number,
  rimColor: number,
  tireMat: THREE.Material
): THREE.Group {
  const wheelPivot = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16),
    tireMat
  );
  tire.rotation.x = Math.PI / 2;
  tire.castShadow = true;
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    metalness: 0.72,
    roughness: 0.24,
  });
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 12),
    rimMat
  );
  rim.rotation.x = Math.PI / 2;
  const spoke = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 0.92, 0.055, width + 0.045),
    new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5 })
  );
  wheelPivot.add(tire, rim, spoke);
  return wheelPivot;
}

function makeHeadlightWithCone(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  headlightMeshes: THREE.Mesh[],
  highBeamCones: THREE.Mesh[]
): void {
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), lampMat);
  lamp.position.set(x, y, z);
  parent.add(lamp);
  headlightMeshes.push(lamp);

  // Forward-pointing translucent high-beam cone (visible during rage/highbeam/tailgate)
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 7.2, 5.2, 14, 1, true), coneMat);
  cone.rotation.z = Math.PI / 2;
  cone.position.set(x + 2.6, y - 0.08, z);
  cone.visible = false;
  parent.add(cone);
  highBeamCones.push(cone);
}

function tagVehicleSubtree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.userData.isRoadRageVehicle = true;
  });
}

/**
 * Builds "เฮียซิ่งหัวร้อน" — 3D stylized angry Thai street driver with:
 * - Dark wrap-around sunglasses
 * - Red headband ("ผ้าคาดหัวแดง") with fluttering tails
 * - White racing tank top ("เสื้อกล้าม")
 * - Furrowed eyebrows, toggleable yelling mouth, shaking right fist, 3D pulsing red anger vein
 * - Mounted on `leanPivot` so he physically leans far out of the vehicle side when yelling!
 */
export function buildAngryDriverRig(): AngryDriverRig {
  const driverRoot = new THREE.Group();
  const leanPivot = new THREE.Group();
  driverRoot.add(leanPivot);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd99b66, roughness: 0.52 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.58 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.72 });
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });
  const sunglassFrameMat = new THREE.MeshStandardMaterial({
    color: 0x09090b,
    metalness: 0.55,
    roughness: 0.22,
  });
  const sunglassLensMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0x000000,
    emissiveIntensity: 0,
    metalness: 0.85,
    roughness: 0.12,
  });

  // Torso (muscular tank top)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.62, 14), tankMat);
  torso.position.set(0, 0.36, 0);
  torso.castShadow = true;
  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.11, 0.58), stripeMat);
  chestStripe.position.set(0.01, 0.38, 0);
  leanPivot.add(torso, chestStripe);

  // Shoulders
  const shoulderL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skinMat);
  shoulderL.position.set(0, 0.58, -0.34);
  const shoulderR = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skinMat);
  shoulderR.position.set(0, 0.58, 0.34);
  leanPivot.add(shoulderL, shoulderR);

  // Left arm (holding steering wheel forward)
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.48, 10), skinMat);
  leftArm.rotation.z = -Math.PI / 2.6;
  leftArm.position.set(0.24, 0.48, -0.32);
  const leftFist = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), skinMat);
  leftFist.position.set(0.45, 0.38, -0.26);
  leanPivot.add(leftArm, leftFist);

  // Right arm (pivots to shake angry fist outside the car!)
  const fistArmPivot = new THREE.Group();
  fistArmPivot.position.set(0.04, 0.58, 0.34);
  const rightUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.09, 0.44, 10), skinMat);
  rightUpper.rotation.z = -Math.PI / 3;
  rightUpper.position.set(0.18, 0.06, 0.08);
  const rightFist = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), skinMat);
  rightFist.position.set(0.38, 0.16, 0.14);
  fistArmPivot.add(rightUpper, rightFist);
  leanPivot.add(fistArmPivot);

  // Head group
  const headGroup = new THREE.Group();
  headGroup.position.set(0.02, 0.94, 0);
  leanPivot.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 16), skinMat);
  head.scale.set(1.04, 1.0, 0.98);
  head.castShadow = true;
  headGroup.add(head);

  // Spiky short hair cap
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.345, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    hairMat
  );
  hairCap.position.y = 0.05;
  headGroup.add(hairCap);

  // Red headband ("ผ้าคาดหัวแดง") wrapped around forehead + fluttering tails behind head
  const headband = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.052, 8, 22), bandMat);
  headband.rotation.x = Math.PI / 2;
  headband.position.y = 0.11;
  headGroup.add(headband);

  const bandKnot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), bandMat);
  bandKnot.position.set(-0.34, 0.11, 0);
  headGroup.add(bandKnot);

  const tailGeo = new THREE.BoxGeometry(0.34, 0.085, 0.03);
  const bandTailL = new THREE.Mesh(tailGeo, bandMat);
  bandTailL.position.set(-0.5, 0.1, -0.07);
  bandTailL.rotation.y = 0.25;
  const bandTailR = new THREE.Mesh(tailGeo, bandMat);
  bandTailR.position.set(-0.48, 0.05, 0.07);
  bandTailR.rotation.y = -0.25;
  headGroup.add(bandTailL, bandTailR);

  // Dark wrap-around sunglasses
  const lensGeo = new THREE.BoxGeometry(0.11, 0.125, 0.17);
  const lensL = new THREE.Mesh(lensGeo, sunglassLensMat);
  lensL.position.set(0.31, 0.02, -0.115);
  const lensR = new THREE.Mesh(lensGeo, sunglassLensMat);
  lensR.position.set(0.31, 0.02, 0.115);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.12), sunglassFrameMat);
  bridge.position.set(0.32, 0.04, 0);
  const rimBar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.42), sunglassFrameMat);
  rimBar.position.set(0.31, 0.085, 0);
  headGroup.add(lensL, lensR, bridge, rimBar);

  // Thick furrowed angry eyebrows (> <) above sunglasses
  const browMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
  const browL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.16), browMat);
  browL.position.set(0.34, 0.13, -0.11);
  browL.rotation.x = 0.36;
  const browR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.16), browMat);
  browR.position.set(0.34, 0.13, 0.11);
  browR.rotation.x = -0.36;
  headGroup.add(browL, browR);

  // Mustache / scowl + Open yelling mouth vs Closed scowl mouth
  const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.22), hairMat);
  mustache.position.set(0.34, -0.09, 0);
  headGroup.add(mustache);

  const mouthClosedMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.04, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x450a0a })
  );
  mouthClosedMesh.position.set(0.34, -0.16, 0);

  const mouthOpenMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x991b1b })
  );
  mouthOpenMesh.scale.set(0.55, 1.05, 1.15);
  mouthOpenMesh.position.set(0.33, -0.17, 0);
  mouthOpenMesh.visible = false;
  headGroup.add(mouthClosedMesh, mouthOpenMesh);

  // 3D pulsing red anger vein (💢) above temple
  const angerVeinGroup = new THREE.Group();
  angerVeinGroup.position.set(0.12, 0.44, 0.26);
  const veinMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const v1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.065), veinMat);
  v1.rotation.z = Math.PI / 4;
  const v2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.065), veinMat);
  v2.rotation.z = -Math.PI / 4;
  const v3 = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.24, 0.065), veinMat);
  v3.rotation.x = Math.PI / 4;
  angerVeinGroup.add(v1, v2, v3);
  angerVeinGroup.visible = false;
  headGroup.add(angerVeinGroup);

  tagVehicleSubtree(driverRoot);

  return {
    driverRoot,
    leanPivot,
    headGroup,
    fistArmPivot,
    mouthOpenMesh,
    mouthClosedMesh,
    angerVeinGroup,
    bandTailL,
    bandTailR,
    sunglassLensMat,
  };
}

/**
 * Builds one of the 5 switchable open-air Thai street vehicles.
 * Every vehicle is designed open-top / open-bed / sidecar / open-deck so BOTH
 * "เฮียซิ่งหัวร้อน" (driver) and the Target Player (passenger) are 100% visible!
 */
export function buildRoadRageVehicleModel(
  modelId: RoadRageVehicleModelId
): RoadRageVehicleMeshParts {
  const vehicleGroup = new THREE.Group();
  const bodyBounceGroup = new THREE.Group();
  vehicleGroup.add(bodyBounceGroup);

  const wheels: THREE.Object3D[] = [];
  const headlightMeshes: THREE.Mesh[] = [];
  const highBeamCones: THREE.Mesh[] = [];
  const exhaustOffsets: THREE.Vector3[] = [];

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.82,
    roughness: 0.2,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    metalness: 0.5,
    roughness: 0.45,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x93c5fd,
    transparent: true,
    opacity: 0.42,
    roughness: 0.15,
    metalness: 0.1,
  });
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const seatRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.52 });

  const plateTex = makeCanvasTextTexture(['กวน 9999', 'เกาะเอวเอส'], {
    bg: '#fef08a',
    border: '#18181b',
    fg: '#18181b',
    font: '900 34px sans-serif',
  });
  const plateMat = plateTex
    ? new THREE.MeshBasicMaterial({ map: plateTex })
    : new THREE.MeshBasicMaterial({ color: 0xfef08a });

  let driverSeatLocal = new THREE.Vector3(0.45, 0.72, 0.36);
  let leanSideSign: 1 | -1 = 1;
  let passengerSeatLocal = new THREE.Vector3(-0.78, 0.76, 0);
  let passengerYawOffset = 0;
  let tagHeight = 3.25;

  if (modelId === 'pickup_smoke') {
    // 🛻 กระบะคอกแต่งซิ่ง ควันดำท่วมเกาะ (Open-cab rollbar + steel-rail flatbed!)
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.32,
      metalness: 0.42,
    });
    const accentOrange = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.3,
      metalness: 0.25,
    });

    // Lower chassis & front hood
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.42, 1.82), bodyMat);
    chassis.position.set(0, 0.52, 0);
    chassis.castShadow = true;
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.44, 1.74), bodyMat);
    hood.position.set(1.12, 0.92, 0);
    hood.castShadow = true;
    const racingStripe = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.44), accentOrange);
    racingStripe.position.set(1.12, 1.15, 0);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 1.38), darkMetalMat);
    grille.position.set(1.72, 0.78, 0);
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 1.92), chromeMat);
    bumperF.position.set(1.76, 0.44, 0);
    const bumperR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 1.88), darkMetalMat);
    bumperR.position.set(-1.74, 0.44, 0);
    bodyBounceGroup.add(chassis, hood, racingStripe, grille, bumperF, bumperR);

    // Open-top Cab (windshield frame + low doors so driver is 100% visible!)
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 1.56), glassMat);
    windshield.position.set(0.72, 1.34, 0);
    windshield.rotation.z = 0.24;
    const cabDoorL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.12), bodyMat);
    cabDoorL.position.set(0.26, 0.92, -0.84);
    const cabDoorR = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.12), bodyMat);
    cabDoorR.position.set(0.26, 0.92, 0.84);
    const cabBackWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 1.68), bodyMat);
    cabBackWall.position.set(-0.22, 1.02, 0);
    const steeringCol = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8), darkMetalMat);
    steeringCol.rotation.z = 0.6;
    steeringCol.position.set(0.62, 1.04, 0.36);
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.032, 8, 14), accentOrange);
    steeringWheel.rotation.y = Math.PI / 2;
    steeringWheel.position.set(0.54, 1.15, 0.36);
    bodyBounceGroup.add(windshield, cabDoorL, cabDoorR, cabBackWall, steeringCol, steeringWheel);

    // Rear open flatbed with iconic tall stainless "คอกเหล็กซิ่ง" side rails (open top!)
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 1.68), darkMetalMat);
    bedFloor.position.set(-0.98, 0.72, 0);
    const bedWallL = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.44, 0.12), bodyMat);
    bedWallL.position.set(-0.98, 0.96, -0.82);
    const bedWallR = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.44, 0.12), bodyMat);
    bedWallR.position.set(-0.98, 0.96, 0.82);
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 1.68), accentOrange);
    tailgate.position.set(-1.68, 0.96, 0);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.24), plateMat);
    plate.rotation.y = -Math.PI / 2;
    plate.position.set(-1.76, 0.96, 0);
    bodyBounceGroup.add(bedFloor, bedWallL, bedWallR, tailgate, plate);

    // Stainless steel คอกซิ่ง vertical posts & horizontal bars
    [-0.82, 0.82].forEach((rz) => {
      [-0.36, -0.98, -1.6].forEach((rx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.92, 8), chromeMat);
        post.position.set(rx, 1.56, rz);
        bodyBounceGroup.add(post);
      });
      [1.46, 1.74, 1.98].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.32, 8), chromeMat);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(-0.98, ry, rz);
        bodyBounceGroup.add(rail);
      });
    });

    // Twin upturned black-smoke exhaust stacks behind cab
    [-0.62, 0.62].forEach((ez) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.075, 0.72, 10), darkMetalMat);
      pipe.rotation.z = 0.55;
      pipe.position.set(-1.72, 0.58, ez);
      bodyBounceGroup.add(pipe);
      exhaustOffsets.push(new THREE.Vector3(-2.02, 0.76, ez));
    });

    // Headlights & Taillights
    [-0.62, 0.62].forEach((lz) => {
      makeHeadlightWithCone(bodyBounceGroup, 1.74, 0.88, lz, 0.14, headlightMeshes, highBeamCones);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.24), tailLightMat);
      tail.position.set(-1.75, 0.88, lz);
      bodyBounceGroup.add(tail);
    });

    // 4 Oversized Racing Wheels
    const wheelPositions: [number, number][] = [
      [1.08, -0.96],
      [1.08, 0.96],
      [-1.02, -0.96],
      [-1.02, 0.96],
    ];
    wheelPositions.forEach(([wx, wz]) => {
      const w = makeTireWithRim(0.42, 0.28, 0xf97316, tireMat);
      w.position.set(wx, 0.42, wz);
      bodyBounceGroup.add(w);
      wheels.push(w);
    });

    driverSeatLocal = new THREE.Vector3(0.24, 0.76, 0.34);
    leanSideSign = 1;
    passengerSeatLocal = new THREE.Vector3(-0.98, 0.8, 0);
    passengerYawOffset = 0;
    tagHeight = 3.55;
  } else if (modelId === 'tuktuk_turbo') {
    // 🛺 ตุ๊กตุ๊กเทอร์โบ ท่อลั่น ไฟนีออนจัดเต็ม
    const tukBlue = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.26,
      metalness: 0.38,
    });
    const tukYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 });
    const neonCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const neonPink = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.24, 1.56), tukBlue);
    floorDeck.position.set(0, 0.44, 0);
    floorDeck.castShadow = true;
    const underNeon = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, 1.66), neonCyan);
    underNeon.position.set(0, 0.31, 0);
    const frontShield = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.68, 1.05, 16), tukBlue);
    frontShield.scale.set(0.82, 1, 1.16);
    frontShield.position.set(1.22, 0.88, 0);
    frontShield.castShadow = true;
    const frontStripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, 1.38), tukYellow);
    frontStripe.position.set(1.28, 0.84, 0);
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.06, 8), chromeMat);
    handlebar.rotation.x = Math.PI / 2;
    handlebar.position.set(0.95, 1.4, 0);
    const backBench = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, 1.42), seatRedMat);
    backBench.position.set(-1.12, 0.94, 0);
    const canopyArch = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.08, 8, 18, Math.PI),
      tukYellow
    );
    canopyArch.rotation.y = Math.PI / 2;
    canopyArch.position.set(-1.16, 1.35, 0);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.22), plateMat);
    plate.rotation.y = -Math.PI / 2;
    plate.position.set(-1.38, 0.62, 0);
    bodyBounceGroup.add(
      floorDeck,
      underNeon,
      frontShield,
      frontStripe,
      handlebar,
      backBench,
      canopyArch,
      plate
    );

    [-0.76, 0.76].forEach((sz) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.34, 0.1), tukYellow);
      rail.position.set(-0.1, 0.74, sz);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.08, 0.13), neonPink);
      neon.position.set(-0.1, 0.8, sz);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.62, 10), chromeMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-1.54, 0.46, sz * 0.64);
      bodyBounceGroup.add(rail, neon, pipe);
      exhaustOffsets.push(new THREE.Vector3(-1.86, 0.46, sz * 0.64));
    });

    makeHeadlightWithCone(bodyBounceGroup, 1.66, 0.98, 0, 0.2, headlightMeshes, highBeamCones);

    // 3 Wheels (1 front, 2 rear)
    const frontW = makeTireWithRim(0.36, 0.22, 0xfacc15, tireMat);
    frontW.position.set(1.36, 0.36, 0);
    bodyBounceGroup.add(frontW);
    wheels.push(frontW);
    [-0.86, 0.86].forEach((wz) => {
      const rearW = makeTireWithRim(0.38, 0.24, 0xfacc15, tireMat);
      rearW.position.set(-0.92, 0.38, wz);
      bodyBounceGroup.add(rearW);
      wheels.push(rearW);
    });

    driverSeatLocal = new THREE.Vector3(0.56, 0.72, 0);
    leanSideSign = 1;
    passengerSeatLocal = new THREE.Vector3(-0.62, 0.68, 0);
    passengerYawOffset = 0;
    tagHeight = 3.35;
  } else if (modelId === 'saleng_turbo') {
    // 🛵 ซาเล้งแต่งซิ่ง พ่วงข้างของเต็มคัน (Motorcycle + Sidecar with gas tank & crates!)
    const bikeRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.35 });
    const sidecarSteel = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.48, metalness: 0.55 });
    const gasGreen = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.38 });
    const crateOrange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 });

    // Motorcycle on right (+Z = +0.58)
    const bikeFrame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.32, 0.44), bikeRed);
    bikeFrame.position.set(0.05, 0.56, 0.58);
    bikeFrame.castShadow = true;
    const frontFork = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.92, 10), chromeMat);
    frontFork.rotation.z = 0.28;
    frontFork.position.set(1.02, 0.84, 0.58);
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.88, 8), chromeMat);
    handlebar.rotation.x = Math.PI / 2;
    handlebar.position.set(0.86, 1.26, 0.58);
    const bikeSeat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.42), darkMetalMat);
    bikeSeat.position.set(-0.22, 0.82, 0.58);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.88, 10), chromeMat);
    exhaust.rotation.z = Math.PI / 2 - 0.14;
    exhaust.position.set(-0.98, 0.48, 0.86);
    bodyBounceGroup.add(bikeFrame, frontFork, handlebar, bikeSeat, exhaust);
    exhaustOffsets.push(new THREE.Vector3(-1.46, 0.56, 0.86));

    // Sidecar ("พ่วงข้าง") welded to left (-Z = -0.68)
    const connector1 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.15, 8), chromeMat);
    connector1.rotation.x = Math.PI / 2;
    connector1.position.set(0.42, 0.48, 0.0);
    const connector2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.15, 8), chromeMat);
    connector2.rotation.x = Math.PI / 2;
    connector2.position.set(-0.62, 0.48, 0.0);
    const cartFloor = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, 1.26), sidecarSteel);
    cartFloor.position.set(-0.08, 0.48, -0.68);
    cartFloor.castShadow = true;
    const cartWallF = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 1.26), sidecarSteel);
    cartWallF.position.set(0.96, 0.72, -0.68);
    const cartWallL = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.42, 0.1), sidecarSteel);
    cartWallL.position.set(-0.08, 0.72, -1.28);
    const cartWallR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 1.26), sidecarSteel);
    cartWallR.position.set(-1.12, 0.72, -0.68);
    // Iconic cargo at rear of sidecar: Green Thai cooking gas tank + orange fruit crate!
    const gasTank = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.56, 14), gasGreen);
    gasTank.position.set(-0.78, 0.84, -0.96);
    const gasCollar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 12), gasGreen);
    gasCollar.rotation.x = Math.PI / 2;
    gasCollar.position.set(-0.78, 1.14, -0.96);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.46), crateOrange);
    crate.position.set(-0.76, 0.74, -0.4);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.2), plateMat);
    plate.rotation.y = -Math.PI / 2;
    plate.position.set(-1.18, 0.72, -0.68);
    bodyBounceGroup.add(
      connector1,
      connector2,
      cartFloor,
      cartWallF,
      cartWallL,
      cartWallR,
      gasTank,
      gasCollar,
      crate,
      plate
    );

    makeHeadlightWithCone(bodyBounceGroup, 1.2, 1.02, 0.58, 0.16, headlightMeshes, highBeamCones);

    // 3 Wheels (bike front, bike rear, sidecar left)
    [
      [1.12, 0.58],
      [-0.86, 0.58],
      [-0.16, -1.36],
    ].forEach(([wx, wz]) => {
      const w = makeTireWithRim(0.36, 0.2, 0x22c55e, tireMat);
      w.position.set(wx, 0.36, wz);
      bodyBounceGroup.add(w);
      wheels.push(w);
    });

    driverSeatLocal = new THREE.Vector3(0.06, 0.82, 0.58);
    leanSideSign = 1;
    passengerSeatLocal = new THREE.Vector3(0.24, 0.6, -0.68);
    passengerYawOffset = 0;
    tagHeight = 3.25;
  } else if (modelId === 'bus_8') {
    // 🚌 รถเมล์สาย 8 ในตำนาน (Open-roof convertible Bangkok Bus #8!)
    const busPink = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.36 });
    const busCream = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.42 });
    const busBlue = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.36 });

    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.86, 1.96), busPink);
    lowerBody.position.set(0, 0.82, 0);
    lowerBody.castShadow = true;
    const creamBand = new THREE.Mesh(new THREE.BoxGeometry(3.88, 0.24, 1.98), busCream);
    creamBand.position.set(0, 1.22, 0);
    const blueStripe = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.12, 2.0), busBlue);
    blueStripe.position.set(0, 0.72, 0);
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 1.76), glassMat);
    frontGlass.position.set(1.9, 1.68, 0);
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 2.04), chromeMat);
    bumperF.position.set(1.96, 0.46, 0);
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.036, 8, 14), darkMetalMat);
    steeringWheel.rotation.y = Math.PI / 2;
    steeringWheel.position.set(1.56, 1.48, 0.44);
    bodyBounceGroup.add(lowerBody, creamBand, blueStripe, frontGlass, bumperF, steeringWheel);

    // Front Route Signboard ("สาย 8 แฮปปี้แลนด์-สะพานพุทธ")
    const routeTex = makeCanvasTextTexture(['สาย 8 ซิ่งนรก', 'แฮปปี้แลนด์-สะพานพุทธ'], {
      width: 320,
      height: 112,
      bg: '#1d4ed8',
      border: '#facc15',
      fg: '#ffffff',
      font: '900 28px sans-serif',
    });
    const routeMat = routeTex
      ? new THREE.MeshBasicMaterial({ map: routeTex })
      : new THREE.MeshBasicMaterial({ color: 0x1d4ed8 });
    const frontSign = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 1.72), routeMat);
    frontSign.position.set(1.92, 2.18, 0);
    const sideSignL = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.42), routeMat);
    sideSignL.rotation.y = Math.PI;
    sideSignL.position.set(-0.2, 0.96, -1.0);
    const sideSignR = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.42), routeMat);
    sideSignR.position.set(-0.2, 0.96, 1.0);
    bodyBounceGroup.add(frontSign, sideSignL, sideSignR);

    // Open-air side railings (keeps both driver & passenger 100% visible!)
    [-0.94, 0.94].forEach((sz) => {
      [-1.78, -0.58, 0.58, 1.82].forEach((px) => {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.84, 8), busCream);
        pillar.position.set(px, 1.66, sz);
        bodyBounceGroup.add(pillar);
      });
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(3.72, 0.08, 0.08), busPink);
      topRail.position.set(0, 2.08, sz);
      bodyBounceGroup.add(topRail);
    });

    // Rear exhaust & license plate
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.54, 10), darkMetalMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-2.06, 0.48, -0.62);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.24), plateMat);
    plate.rotation.y = -Math.PI / 2;
    plate.position.set(-1.95, 0.66, 0);
    bodyBounceGroup.add(pipe, plate);
    exhaustOffsets.push(new THREE.Vector3(-2.34, 0.48, -0.62));

    // Headlights & Taillights
    [-0.68, 0.68].forEach((lz) => {
      makeHeadlightWithCone(bodyBounceGroup, 1.95, 0.78, lz, 0.15, headlightMeshes, highBeamCones);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.26), tailLightMat);
      tail.position.set(-1.95, 0.86, lz);
      bodyBounceGroup.add(tail);
    });

    [
      [1.22, -1.04],
      [1.22, 1.04],
      [-1.18, -1.04],
      [-1.18, 1.04],
    ].forEach(([wx, wz]) => {
      const w = makeTireWithRim(0.44, 0.3, 0xf472b6, tireMat);
      w.position.set(wx, 0.44, wz);
      bodyBounceGroup.add(w);
      wheels.push(w);
    });

    driverSeatLocal = new THREE.Vector3(1.18, 1.12, 0.46);
    leanSideSign = 1;
    passengerSeatLocal = new THREE.Vector3(-0.68, 1.18, 0);
    passengerYawOffset = 0;
    tagHeight = 3.85;
  } else {
    // 🏎️ ซูเปอร์คาร์แดงเพลิง อวดรวยหัวร้อน (Open-top convertible + huge GT wing!)
    const ferrariRed = new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      roughness: 0.16,
      metalness: 0.48,
      clearcoat: 0.85,
    });
    const goldAccent = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.82,
      roughness: 0.22,
    });

    const lowChassis = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.36, 1.88), ferrariRed);
    lowChassis.position.set(0, 0.44, 0);
    lowChassis.castShadow = true;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.28, 1.76), ferrariRed);
    nose.position.set(1.22, 0.64, 0);
    nose.rotation.z = -0.14;
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.34), goldAccent);
    hoodStripe.position.set(1.22, 0.8, 0);
    hoodStripe.rotation.z = -0.14;
    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.4, 1.82), ferrariRed);
    rearDeck.position.set(-1.18, 0.72, 0);
    const sideSkirtL = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.26, 0.14), ferrariRed);
    sideSkirtL.position.set(0, 0.68, -0.88);
    const sideSkirtR = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.26, 0.14), ferrariRed);
    sideSkirtR.position.set(0, 0.68, 0.88);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.54, 1.66), glassMat);
    windshield.position.set(0.76, 1.02, 0);
    windshield.rotation.z = 0.52;
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 8, 14), goldAccent);
    steeringWheel.rotation.y = Math.PI / 2;
    steeringWheel.position.set(0.56, 0.92, 0.44);
    bodyBounceGroup.add(
      lowChassis,
      nose,
      hoodStripe,
      rearDeck,
      sideSkirtL,
      sideSkirtR,
      windshield,
      steeringWheel
    );

    // Massive Carbon GT Rear Spoiler Wing
    [-0.58, 0.58].forEach((wz) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.08), darkMetalMat);
      strut.position.set(-1.52, 1.12, wz);
      bodyBounceGroup.add(strut);
    });
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 2.04), darkMetalMat);
    wingBlade.position.set(-1.58, 1.36, 0);
    wingBlade.rotation.z = 0.12;
    const wingTipL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.05), ferrariRed);
    wingTipL.position.set(-1.58, 1.36, -1.02);
    const wingTipR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.05), ferrariRed);
    wingTipR.position.set(-1.58, 1.36, 1.02);
    bodyBounceGroup.add(wingBlade, wingTipL, wingTipR);

    // Quad rear exhausts & plate
    [-0.42, 0.42].forEach((ez) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.36, 10), chromeMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(-1.82, 0.42, ez);
      bodyBounceGroup.add(pipe);
      exhaustOffsets.push(new THREE.Vector3(-2.02, 0.42, ez));
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.22), plateMat);
    plate.rotation.y = -Math.PI / 2;
    plate.position.set(-1.76, 0.72, 0);
    bodyBounceGroup.add(plate);

    // Sleek LED headlights & tail bar
    [-0.64, 0.64].forEach((lz) => {
      makeHeadlightWithCone(bodyBounceGroup, 1.76, 0.66, lz, 0.12, headlightMeshes, highBeamCones);
    });
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.62), tailLightMat);
    tailBar.position.set(-1.75, 0.86, 0);
    bodyBounceGroup.add(tailBar);

    [
      [1.06, -0.96],
      [1.06, 0.96],
      [-1.08, -0.96],
      [-1.08, 0.96],
    ].forEach(([wx, wz]) => {
      const w = makeTireWithRim(0.38, 0.28, 0xfacc15, tireMat);
      w.position.set(wx, 0.38, wz);
      bodyBounceGroup.add(w);
      wheels.push(w);
    });

    driverSeatLocal = new THREE.Vector3(0.08, 0.54, 0.44);
    leanSideSign = 1;
    passengerSeatLocal = new THREE.Vector3(-0.04, 0.46, -0.46);
    passengerYawOffset = 0;
    tagHeight = 3.15;
  }

  tagVehicleSubtree(vehicleGroup);

  return {
    modelId,
    vehicleGroup,
    bodyBounceGroup,
    wheels,
    headlightMeshes,
    highBeamCones,
    exhaustOffsets,
    driverSeatLocal,
    leanSideSign,
    passengerSeatLocal,
    passengerYawOffset,
    tagHeight,
  };
}

/**
 * Builds the roadside orange traffic cone + curse wooden sign left behind when
 * เฮียซิ่ง triggers `nitro_vanish`.
 */
export function buildRoadRageVanishSignGroup(): THREE.Group {
  const group = new THREE.Group();
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 });

  const coneBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.56), coneMat);
  coneBase.position.set(-0.52, 0.04, 0.12);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.68, 12), coneMat);
  cone.position.set(-0.52, 0.38, 0.12);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.14, 12), whiteMat);
  stripe.position.set(-0.52, 0.44, 0.12);
  group.add(coneBase, cone, stripe);

  const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.05, 8), woodMat);
  stake.position.set(0.2, 0.52, 0);
  const boardTex = makeCanvasTextTexture([ROAD_RAGE_VANISH_NOTE_TEXT], {
    width: 384,
    height: 112,
    bg: '#fef08a',
    border: '#dc2626',
    fg: '#18181b',
    font: '900 22px sans-serif',
  });
  const boardMat = boardTex
    ? new THREE.MeshBasicMaterial({ map: boardTex, side: THREE.DoubleSide })
    : new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide });
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.52, 0.08), boardMat);
  board.position.set(0.2, 1.12, 0);
  group.add(stake, board);

  group.visible = false;
  return group;
}

interface PooledSmokePuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
}

/**
 * Pooled world-space particle system for black diesel smoke, white drift smoke,
 * and twin nitro exhaust flames (zero per-frame geometry allocation).
 */
export function createRoadRageParticlePool(): RoadRageParticlePool {
  const group = new THREE.Group();
  const sphereGeo = new THREE.SphereGeometry(0.26, 8, 8);

  const exhaustPool: PooledSmokePuff[] = [];
  for (let i = 0; i < 22; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x18181b,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    exhaustPool.push({ mesh, mat, active: false, age: 0, life: 1, vx: 0, vy: 0, vz: 0, baseScale: 1 });
  }

  const driftPool: PooledSmokePuff[] = [];
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    driftPool.push({ mesh, mat, active: false, age: 0, life: 0.75, vx: 0, vy: 0, vz: 0, baseScale: 0.9 });
  }

  const flameGeo = new THREE.ConeGeometry(0.2, 1.15, 8);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const nitroFlames = [new THREE.Mesh(flameGeo, flameMat), new THREE.Mesh(flameGeo, flameMat)];
  nitroFlames.forEach((f) => {
    f.rotation.z = Math.PI / 2;
    f.visible = false;
    group.add(f);
  });

  let exhaustCursor = 0;
  let driftCursor = 0;

  const spawnExhaustSmoke = (
    worldPos: THREE.Vector3,
    dirX: number,
    dirZ: number,
    intense = false
  ) => {
    const slot = exhaustPool[exhaustCursor % exhaustPool.length];
    exhaustCursor++;
    slot.active = true;
    slot.age = 0;
    slot.life = intense ? 1.25 : 0.9;
    slot.baseScale = intense ? 1.35 : 0.72;
    slot.vx = dirX * (intense ? 2.6 : 1.3) + (Math.random() - 0.5) * 0.9;
    slot.vy = intense ? 1.55 + Math.random() * 0.65 : 0.9 + Math.random() * 0.4;
    slot.vz = dirZ * (intense ? 2.6 : 1.3) + (Math.random() - 0.5) * 0.9;
    slot.mesh.position.copy(worldPos);
    slot.mesh.scale.setScalar(slot.baseScale * 0.45);
    slot.mat.opacity = intense ? 0.84 : 0.62;
    slot.mesh.visible = true;
  };

  const spawnDriftSmoke = (worldPos: THREE.Vector3) => {
    const slot = driftPool[driftCursor % driftPool.length];
    driftCursor++;
    slot.active = true;
    slot.age = 0;
    slot.life = 0.72;
    slot.baseScale = 0.95;
    slot.vx = (Math.random() - 0.5) * 1.4;
    slot.vy = 0.65 + Math.random() * 0.35;
    slot.vz = (Math.random() - 0.5) * 1.4;
    slot.mesh.position.copy(worldPos);
    slot.mesh.scale.setScalar(0.5);
    slot.mat.opacity = 0.72;
    slot.mesh.visible = true;
  };

  const setNitroFlames = (
    active: boolean,
    vehicleWorldPos: THREE.Vector3,
    yawRad: number,
    exhaustOffsets: readonly THREE.Vector3[],
    elapsed: number
  ) => {
    if (!active || exhaustOffsets.length === 0) {
      nitroFlames.forEach((f) => {
        f.visible = false;
      });
      return;
    }
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    nitroFlames.forEach((flame, idx) => {
      const off = exhaustOffsets[idx % exhaustOffsets.length];
      const wx = vehicleWorldPos.x + off.x * cosY + off.z * sinY;
      const wy = vehicleWorldPos.y + off.y;
      const wz = vehicleWorldPos.z - off.x * sinY + off.z * cosY;
      flame.position.set(wx - cosY * 0.55, wy, wz + sinY * 0.55);
      flame.rotation.set(0, yawRad, Math.PI / 2);
      const pulse = 0.85 + Math.sin(elapsed * 42 + idx * 1.7) * 0.28;
      flame.scale.set(pulse, pulse * 1.25, pulse);
      flame.visible = true;
    });
  };

  const stepPool = (pool: PooledSmokePuff[], delta: number) => {
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.age += delta;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.mesh.position.x += p.vx * delta;
      p.mesh.position.y += p.vy * delta;
      p.mesh.position.z += p.vz * delta;
      p.vx *= Math.max(0, 1 - 1.6 * delta);
      p.vz *= Math.max(0, 1 - 1.6 * delta);
      p.mesh.scale.setScalar(p.baseScale * (0.45 + t * 1.85));
      p.mat.opacity = Math.max(0, (1 - t) * 0.78);
    }
  };

  return {
    group,
    spawnExhaustSmoke,
    spawnDriftSmoke,
    setNitroFlames,
    update: (delta: number) => {
      stepPool(exhaustPool, delta);
      stepPool(driftPool, delta);
    },
  };
}
