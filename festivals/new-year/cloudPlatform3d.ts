import * as THREE from 'three';
import { buildCustomGuardCharacter } from '@/engine/entities/character_entity';
import type { IslandObstacle, WalkBounds } from '@/engine/physics/island_collision';
import type { ResolvedQualityTier } from '@/engine/scene/scene_manager';
import {
  CLOUD_BAR_POS,
  CLOUD_FIRECRACKER_POS,
  CLOUD_GRAPE_TABLE_POS,
  CLOUD_GROUND_Y,
  CLOUD_LIVE_SCREEN_SLOTS,
  CLOUD_PICNIC_MATS,
  CLOUD_PLATFORM_RADIUS,
  CLOUD_STAGE_POS,
  CLOUD_SUPERSTITION_POS,
  CLOUD_SWING_POS,
  CLOUD_WISH_BOX_POS,
  LIVE_SCREEN_WORLD_H,
  LIVE_SCREEN_WORLD_W,
  NEW_YEAR_LIVE_SCREEN_COUNT,
  computeLiveScreenBobY,
  detectLiveStreamProvider,
  type LiveStreamProvider,
  type NewYearLiveScreenSlot,
  type NewYearShowState,
} from './catalog';

export interface CloudPlatformLiveMeta {
  liveYoutubeId?: string;
  liveYoutubeTitle?: string;
  liveScreens?: readonly NewYearLiveScreenSlot[];
  activeLiveSlot?: number;
}

export interface CloudPlatformRig {
  group: THREE.Group;
  walkableTargets: THREE.Object3D[];
  cameraColliders: THREE.Object3D[];
  walkBounds: WalkBounds;
  obstacles: IslandObstacle[];
  /** Live animated swing angle (rad) & helper to compute each seat's world coords */
  getSwingSeatWorldPos: (seatIndex: number) => { x: number; y: number; z: number; pitch: number };
  boostSwing: (power?: number) => void;
  update: (
    delta: number,
    elapsed: number,
    showState: NewYearShowState,
    liveMeta?: CloudPlatformLiveMeta
  ) => void;
  dispose: () => void;
}

const GUARD_MC_LINES = [
  '🎤 เอ้าโย่ว!! สวัสดีปีใหม่ 2027 ชาวเอวเอสทุกคน!!',
  '🎸 ยกแก้วเบียร์ขึ้นฟ้า เตรียมเคาท์ดาวน์กันโว้ย!!',
  '💃 หมอลำซิ่งบนก้อนเมฆ!! โยกให้พุงยุบข้ามปี!!',
  '🎆 ใครกินองุ่นใต้โต๊ะขอให้เจอเนื้อคู่ปี 2027 นะจ๊ะ!!',
  '✨ คืนนี้พี่ยามไม่จับเข้าลู่ ปล่อยเต้นฟรีถึงเช้าเลย!!',
];

function formatCountdownHms(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildMiniBandAnimal(
  kind: 'moo_deng' | 'capybara' | 'orange_cat'
): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'moo_deng') {
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.65 })
    );
    body.scale.set(1, 0.9, 1.15);
    body.position.y = 0.6;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.6 })
    );
    head.position.set(0, 1.05, 0.35);
    // Mini Drum Kit in front!
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.55, 14),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.3 })
    );
    drum.position.set(0, 0.45, 0.95);
    const cymbal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.65, roughness: 0.25 })
    );
    cymbal.position.set(0.55, 1.05, 0.85);
    g.add(body, head, drum, cymbal);
  } else if (kind === 'capybara') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.72, 0.95),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 })
    );
    body.position.y = 0.56;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.44, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75 })
    );
    head.position.set(0, 1.1, 0.26);
    const yuzu = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.3 })
    );
    yuzu.position.set(0, 1.42, 0.26);
    // Electric guitar across chest
    const guitar = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.28, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.4 })
    );
    guitar.position.set(0.15, 0.78, 0.56);
    guitar.rotation.z = 0.3;
    g.add(body, head, yuzu, guitar);
  } else {
    // Orange Cat DJ behind neon turntable desk
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.65 })
    );
    body.position.y = 0.58;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65 })
    );
    head.position.set(0, 1.12, 0.1);
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.88, 0.65),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, emissive: 0x4f46e5, emissiveIntensity: 0.45 })
    );
    desk.position.set(0, 0.46, 0.75);
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.6 })
    );
    deck.position.set(-0.32, 0.94, 0.75);
    const deck2 = deck.clone();
    deck2.position.x = 0.32;
    g.add(body, head, desk, deck, deck2);
  }
  return g;
}

export function buildCloudPlatform3D(qualityTier: ResolvedQualityTier): CloudPlatformRig {
  const group = new THREE.Group();
  group.name = 'new-year-cloud-platform';

  const walkableTargets: THREE.Object3D[] = [];
  const cameraColliders: THREE.Object3D[] = [];
  const disposableTextures: THREE.Texture[] = [];

  // =========================================================================
  // 1. MAIN WALKABLE CLOUD DECK + INSTANCED PUFFY CLOUD RIM + FAIRY LIGHTS
  // =========================================================================
  const deckGeo = new THREE.CylinderGeometry(
    CLOUD_PLATFORM_RADIUS,
    CLOUD_PLATFORM_RADIUS * 0.92,
    1.8,
    44
  );
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0x312e81,
    emissiveIntensity: 0.24,
    roughness: 0.88,
    metalness: 0.04,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.set(0, CLOUD_GROUND_Y - 0.9, 0);
  deckMesh.receiveShadow = true;
  group.add(deckMesh);
  walkableTargets.push(deckMesh);
  cameraColliders.push(deckMesh);

  // Glowing golden central walkway cross & star emblem on the cloud floor
  const plazaRing = new THREE.Mesh(
    new THREE.RingGeometry(8.5, 9.1, 48),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    })
  );
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.set(0, CLOUD_GROUND_Y + 0.02, 1.5);
  group.add(plazaRing);

  // Puffy perimeter clouds & underside cloud belly (InstancedMesh for crisp 60 FPS!)
  const rimCount = qualityTier === 'lite' ? 36 : qualityTier === 'medium' ? 52 : 72;
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x4338ca,
    emissiveIntensity: 0.22,
    roughness: 0.92,
  });
  const rimClouds = new THREE.InstancedMesh(puffGeo, puffMat, rimCount + 16);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rimCount; i++) {
    const ang = (i / rimCount) * Math.PI * 2;
    const r = CLOUD_PLATFORM_RADIUS + 0.5 + (i % 3) * 0.9;
    dummy.position.set(
      Math.cos(ang) * r,
      CLOUD_GROUND_Y + 0.35 + (i % 2) * 0.45,
      Math.sin(ang) * r
    );
    const s = 2.6 + (i % 4) * 0.85;
    dummy.scale.set(s * 1.15, s * 0.72, s * 1.15);
    dummy.rotation.y = ang;
    dummy.updateMatrix();
    rimClouds.setMatrixAt(i, dummy.matrix);
  }
  // Underside billowing puffs
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const r = 10 + (i % 3) * 8;
    dummy.position.set(Math.cos(ang) * r, -2.5 - (i % 2) * 1.3, Math.sin(ang) * r);
    dummy.scale.set(7.5, 3.2, 7.5);
    dummy.updateMatrix();
    rimClouds.setMatrixAt(rimCount + i, dummy.matrix);
  }
  rimClouds.instanceMatrix.needsUpdate = true;
  group.add(rimClouds);

  // Warm golden perimeter fairy light bulbs (InstancedMesh, zero PointLights)
  const fairyCount = qualityTier === 'lite' ? 28 : 48;
  const bulbGeo = new THREE.SphereGeometry(0.24, 8, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const fairyBulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, fairyCount);
  for (let i = 0; i < fairyCount; i++) {
    const ang = (i / fairyCount) * Math.PI * 2;
    const r = CLOUD_PLATFORM_RADIUS - 1.2;
    dummy.position.set(
      Math.cos(ang) * r,
      CLOUD_GROUND_Y + 1.85 + Math.sin(i * 1.4) * 0.35,
      Math.sin(ang) * r
    );
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    fairyBulbs.setMatrixAt(i, dummy.matrix);
  }
  fairyBulbs.instanceMatrix.needsUpdate = true;
  group.add(fairyBulbs);

  // =========================================================================
  // 2. CONCERT STAGE (NORTH) — LEAD SINGER GUARD ("พี่ยาม/กรรมการ") + BAND + LED
  // =========================================================================
  const stageGroup = new THREE.Group();
  stageGroup.name = 'ny-concert-stage';
  stageGroup.position.set(CLOUD_STAGE_POS.x, CLOUD_GROUND_Y, CLOUD_STAGE_POS.z);
  stageGroup.userData.nyZone = 'concert_stage';

  const stageDeck = new THREE.Mesh(
    new THREE.BoxGeometry(15.5, 1.3, 7.5),
    new THREE.MeshStandardMaterial({
      color: 0x1e1b4b,
      emissive: 0x312e81,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    })
  );
  stageDeck.position.y = 0.65;
  stageGroup.add(stageDeck);

  // Neon golden stage rim strip
  const stageRim = new THREE.Mesh(
    new THREE.BoxGeometry(15.7, 0.16, 7.7),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  stageRim.position.y = 1.28;
  stageGroup.add(stageRim);

  // Twin truss pillars & overhead lighting bar
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.35 });
  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.8, 0.45), trussMat);
  pillarL.position.set(-7.2, 4.9, -2.8);
  const pillarR = pillarL.clone();
  pillarR.position.x = 7.2;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.48, 0.55), trussMat);
  topBar.position.set(0, 8.7, -2.8);
  stageGroup.add(pillarL, pillarR, topBar);

  // Giant Dynamic Canvas LED Countdown Backdrop Screen
  let ledCanvas: HTMLCanvasElement | null = null;
  let ledCtx: CanvasRenderingContext2D | null = null;
  if (typeof document !== 'undefined') {
    ledCanvas = document.createElement('canvas');
    ledCanvas.width = 512;
    ledCanvas.height = 256;
    ledCtx = ledCanvas.getContext('2d');
  }
  const ledTex = new THREE.CanvasTexture(
    ledCanvas ?? (Object.assign({ width: 512, height: 256 }) as HTMLCanvasElement)
  );
  ledTex.colorSpace = THREE.SRGBColorSpace;
  disposableTextures.push(ledTex);

  const ledScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(12.6, 5.4),
    new THREE.MeshBasicMaterial({ map: ledTex })
  );
  ledScreen.position.set(0, 5.1, -2.5);
  stageGroup.add(ledScreen);

  // Speaker stacks left & right
  const speakerMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
  const speakerRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  [-6.8, 6.8].forEach((sx) => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.8, 1.4), speakerMat);
    box.position.set(sx, 2.7, 1.2);
    const woofer = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.48, 16), speakerRingMat);
    woofer.position.set(sx, 2.2, 1.92);
    const tweeter = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.34, 16), speakerRingMat);
    tweeter.position.set(sx, 3.3, 1.92);
    stageGroup.add(box, woofer, tweeter);
  });

  // Animated stage spotlight cones (additive translucent cones, zero PointLights!)
  const spotlights: THREE.Mesh[] = [];
  const spotColors = [0xf472b6, 0x38bdf8, 0xfacc15, 0xa855f7];
  [-4.6, -1.6, 1.6, 4.6].forEach((sx, i) => {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.4, 9.5, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: spotColors[i % spotColors.length],
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    cone.position.set(sx, 4.6, 0.2);
    stageGroup.add(cone);
    spotlights.push(cone);
  });

  // LEAD SINGER: พี่ยาม/กรรมการ (`buildCustomGuardCharacter`) holding a gleaming microphone!
  let guardSinger: ReturnType<typeof buildCustomGuardCharacter> | null = null;
  const singerRoot = new THREE.Group();
  singerRoot.position.set(0, 1.32, 1.25);
  // Guard faces +X at rotY=0; face South (+Z toward audience) => rotY = -Math.PI / 2!
  singerRoot.rotation.y = -Math.PI / 2;

  if (typeof document !== 'undefined') {
    guardSinger = buildCustomGuardCharacter('/images/guard_face_tex.jpg');
    guardSinger.rootGroup.scale.setScalar(1.22);
    // Attach gleaming golden concert microphone onto Guard's right hand!
    const micGroup = new THREE.Group();
    const micHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.032, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6 })
    );
    micHandle.position.y = 0.12;
    const micHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 10, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.55,
        metalness: 0.8,
        roughness: 0.2,
      })
    );
    micHead.position.y = 0.32;
    micGroup.add(micHandle, micHead);
    micGroup.position.set(0.32, -0.35, 0.18);
    micGroup.rotation.z = -0.35;
    guardSinger.armR.add(micGroup);
    singerRoot.add(guardSinger.rootGroup);
  }
  stageGroup.add(singerRoot);

  // Backup Animal Bandmates on stage
  const bandMooDeng = buildMiniBandAnimal('moo_deng');
  bandMooDeng.position.set(-3.4, 1.32, -0.5);
  const bandCapybara = buildMiniBandAnimal('capybara');
  bandCapybara.position.set(3.4, 1.32, -0.3);
  const bandCatDj = buildMiniBandAnimal('orange_cat');
  bandCatDj.position.set(-0.2, 1.32, -1.2);
  stageGroup.add(bandMooDeng, bandCapybara, bandCatDj);

  group.add(stageGroup);
  cameraColliders.push(stageDeck);

  // =========================================================================
  // 2B. 8 FLOATING CURVED LEFT-ARC LIVE LED SCREENS (4×2 VIDEO WALL · YT + FB)
  // =========================================================================
  interface LiveScreenUnit {
    slot: number;
    row: 0 | 1;
    col: 0 | 1 | 2 | 3;
    label: string;
    baseY: number;
    group: THREE.Group;
    neonRimMat: THREE.MeshBasicMaterial;
    beacon: THREE.Mesh;
    holoRing: THREE.Mesh;
    holoRingMat: THREE.MeshBasicMaterial;
    canvas: HTMLCanvasElement | null;
    ctx: CanvasRenderingContext2D | null;
    tex: THREE.Texture;
    lastSig: string;
  }

  const liveFrameMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.72,
    roughness: 0.25,
  });
  const liveFrameGeo = new THREE.BoxGeometry(
    LIVE_SCREEN_WORLD_W + 0.44,
    LIVE_SCREEN_WORLD_H + 0.44,
    0.3
  );
  const liveRimHorizGeo = new THREE.BoxGeometry(LIVE_SCREEN_WORLD_W + 0.58, 0.14, 0.36);
  const liveRimVertGeo = new THREE.BoxGeometry(0.14, LIVE_SCREEN_WORLD_H + 0.58, 0.36);
  const liveBeaconGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const liveBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const liveHoloRingGeo = new THREE.RingGeometry(1.25, 1.75, 24);
  const liveFaceGeo = new THREE.PlaneGeometry(LIVE_SCREEN_WORLD_W, LIVE_SCREEN_WORLD_H);

  const liveScreenUnits: LiveScreenUnit[] = CLOUD_LIVE_SCREEN_SLOTS.map((slotDef) => {
    const sg = new THREE.Group();
    sg.name = `ny-live-screen-${slotDef.slot}`;
    sg.position.set(slotDef.x, slotDef.y, slotDef.z);
    sg.rotation.y = slotDef.rotY;
    sg.userData.nyZone = 'live_screen';
    sg.userData.nyLiveSlot = slotDef.slot;
    // Standby: only Slot 0 is visible when no screens have a link yet
    sg.visible = slotDef.slot === 0;

    const frame = new THREE.Mesh(liveFrameGeo, liveFrameMat);
    frame.userData.nyZone = 'live_screen';
    frame.userData.nyLiveSlot = slotDef.slot;

    const neonRimMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const halfH = (LIVE_SCREEN_WORLD_H + 0.44) * 0.5;
    const halfW = (LIVE_SCREEN_WORLD_W + 0.44) * 0.5;

    const rimTop = new THREE.Mesh(liveRimHorizGeo, neonRimMat);
    rimTop.position.y = halfH + 0.04;
    const rimBot = new THREE.Mesh(liveRimHorizGeo, neonRimMat);
    rimBot.position.y = -(halfH + 0.04);
    const rimL = new THREE.Mesh(liveRimVertGeo, neonRimMat);
    rimL.position.x = -(halfW + 0.04);
    const rimR = new THREE.Mesh(liveRimVertGeo, neonRimMat);
    rimR.position.x = halfW + 0.04;

    // Corner LIVE beacon tucked flush at top-left bezel corner so Row 0 never pokes Row 1
    const beacon = new THREE.Mesh(liveBeaconGeo, liveBeaconMat);
    beacon.position.set(-(halfW - 0.16), halfH - 0.06, 0.22);
    beacon.visible = false;

    const holoRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    const holoRing = new THREE.Mesh(liveHoloRingGeo, holoRingMat);
    holoRing.rotation.x = -Math.PI / 2;
    holoRing.position.set(0, -(slotDef.y - CLOUD_GROUND_Y - 0.25), 0);
    holoRing.visible = slotDef.row === 0;

    let sCanvas: HTMLCanvasElement | null = null;
    let sCtx: CanvasRenderingContext2D | null = null;
    let sTex: THREE.Texture;
    if (typeof document !== 'undefined') {
      sCanvas = document.createElement('canvas');
      sCanvas.width = 512;
      sCanvas.height = 288;
      sCtx = sCanvas.getContext('2d');
      sTex = new THREE.CanvasTexture(sCanvas);
    } else {
      sTex = new THREE.DataTexture(new Uint8Array([15, 23, 42, 255]), 1, 1);
      sTex.needsUpdate = true;
    }
    disposableTextures.push(sTex);

    const faceMesh = new THREE.Mesh(
      liveFaceGeo,
      new THREE.MeshBasicMaterial({ map: sTex })
    );
    faceMesh.position.z = 0.165;
    faceMesh.userData.nyZone = 'live_screen';
    faceMesh.userData.nyLiveSlot = slotDef.slot;

    sg.add(frame, rimTop, rimBot, rimL, rimR, beacon, holoRing, faceMesh);
    group.add(sg);

    return {
      slot: slotDef.slot,
      row: slotDef.row,
      col: slotDef.col,
      label: slotDef.label,
      baseY: slotDef.y,
      group: sg,
      neonRimMat,
      beacon,
      holoRing,
      holoRingMat,
      canvas: sCanvas,
      ctx: sCtx,
      tex: sTex,
      lastSig: '',
    };
  });

  // =========================================================================
  // 3. LONG 6-SEAT CLOUD SWING (SOUTH-CENTER, FACING NORTH TOWARD FIREWORKS!)
  // =========================================================================
  const swingGroup = new THREE.Group();
  swingGroup.name = 'ny-long-cloud-swing';
  swingGroup.position.set(CLOUD_SWING_POS.x, CLOUD_GROUND_Y, CLOUD_SWING_POS.z);
  swingGroup.userData.nyZone = 'swing';

  const goldFrameMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xb45309,
    emissiveIntensity: 0.35,
    metalness: 0.55,
    roughness: 0.3,
  });
  const SWING_PIVOT_Y = 4.65;
  const SWING_ROPE_LEN = 3.95;
  const SWING_SPAN = 9.8;

  // Twin A-frame pillars & top beam
  [-SWING_SPAN / 2, SWING_SPAN / 2].forEach((px) => {
    const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 5.1, 10), goldFrameMat);
    legF.position.set(px, 2.35, -0.75);
    legF.rotation.x = 0.28;
    const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 5.1, 10), goldFrameMat);
    legB.position.set(px, 2.35, 0.75);
    legB.rotation.x = -0.28;
    swingGroup.add(legF, legB);
  });
  const topCrossbar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, SWING_SPAN + 0.8, 12),
    goldFrameMat
  );
  topCrossbar.rotation.z = Math.PI / 2;
  topCrossbar.position.y = SWING_PIVOT_Y;
  swingGroup.add(topCrossbar);

  // Glowing fairy bulbs along the swing crossbar
  for (let i = -4; i <= 4; i++) {
    const lightDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfef08a : 0xf9a8d4 })
    );
    lightDot.position.set(i * 1.1, SWING_PIVOT_Y + 0.2, 0);
    swingGroup.add(lightDot);
  }

  // Swinging Pendulum Assembly (ropes + 6-seater cushioned cloud bench!)
  const swingPivot = new THREE.Group();
  swingPivot.position.set(0, SWING_PIVOT_Y, 0);
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
  [-4.4, -1.5, 1.5, 4.4].forEach((rx) => {
    const rope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, SWING_ROPE_LEN, 6),
      ropeMat
    );
    rope.position.set(rx, -SWING_ROPE_LEN / 2, 0);
    swingPivot.add(rope);
  });
  const benchPlank = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 0.24, 1.25),
    new THREE.MeshStandardMaterial({
      color: 0xfff7ed,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.16,
      roughness: 0.45,
    })
  );
  benchPlank.position.set(0, -SWING_ROPE_LEN, 0);
  benchPlank.userData.nyZone = 'swing';
  swingPivot.add(benchPlank);

  // 6 colorful plush seat cushions along the bench
  const cushionColors = [0xf472b6, 0x38bdf8, 0xfacc15, 0x34d399, 0xa78bfa, 0xfb923c];
  const swingOffsets = [-3.75, -2.25, -0.75, 0.75, 2.25, 3.75];
  swingOffsets.forEach((sx, idx) => {
    const cushion = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.14, 1.05),
      new THREE.MeshStandardMaterial({ color: cushionColors[idx], roughness: 0.75 })
    );
    cushion.position.set(sx, -SWING_ROPE_LEN + 0.16, 0);
    cushion.userData.nyZone = 'swing';
    swingPivot.add(cushion);
  });

  swingGroup.add(swingPivot);
  group.add(swingGroup);

  // =========================================================================
  // 4. 3 COZY PICNIC MATS (WITH BASKETS, LANTERNS & CUSHIONS)
  // =========================================================================
  CLOUD_PICNIC_MATS.forEach((matDef) => {
    const mg = new THREE.Group();
    mg.position.set(matDef.x, CLOUD_GROUND_Y + 0.03, matDef.z);
    mg.userData.nyZone = matDef.id;

    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.06, 3.8),
      new THREE.MeshStandardMaterial({ color: matDef.colorHex, roughness: 0.85 })
    );
    blanket.userData.nyZone = matDef.id;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.07, 1.1),
      new THREE.MeshStandardMaterial({ color: matDef.stripeHex, roughness: 0.85 })
    );
    stripe.userData.nyZone = matDef.id;
    // Picnic snack basket + warm paper lantern
    const basket = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.52, 0.62),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 })
    );
    basket.position.set(-1.6, 0.28, -1.2);
    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.2, 0.44, 10),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    lantern.position.set(1.75, 0.25, -1.15);
    mg.add(blanket, stripe, basket, lantern);
    group.add(mg);
  });

  // =========================================================================
  // 5. CLOUD DRINK BAR BOOTH (WEST-NORTH)
  // =========================================================================
  const barGroup = new THREE.Group();
  barGroup.position.set(CLOUD_BAR_POS.x, CLOUD_GROUND_Y, CLOUD_BAR_POS.z);
  barGroup.rotation.y = Math.PI / 4;
  barGroup.userData.nyZone = 'drink_bar';

  const barCounter = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 1.35, 1.6),
    new THREE.MeshStandardMaterial({
      color: 0x312e81,
      emissive: 0x4338ca,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    })
  );
  barCounter.position.y = 0.68;
  barCounter.userData.nyZone = 'drink_bar';
  const barTop = new THREE.Mesh(
    new THREE.BoxGeometry(4.9, 0.18, 1.85),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.3 })
  );
  barTop.position.y = 1.42;
  const barCanopy = new THREE.Mesh(
    new THREE.BoxGeometry(5.1, 0.35, 2.2),
    new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xbe185d, emissiveIntensity: 0.45 })
  );
  barCanopy.position.y = 3.45;
  [-2.1, 2.1].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.4, 8), goldFrameMat);
    post.position.set(px, 1.7, -0.65);
    barGroup.add(post);
  });
  // Decorative golden beer tap + colorful glowing bottles on counter
  const beerTap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.72, 10), goldFrameMat);
  beerTap.position.set(-1.2, 1.85, 0);
  [0xf59e0b, 0x38bdf8, 0xf472b6, 0x34d399].forEach((cHex, i) => {
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.48, 8),
      new THREE.MeshStandardMaterial({ color: cHex, emissive: cHex, emissiveIntensity: 0.4 })
    );
    bottle.position.set(-0.2 + i * 0.55, 1.74, -0.2);
    barGroup.add(bottle);
  });
  barGroup.add(barCounter, barTop, barCanopy, beerTap);
  group.add(barGroup);
  cameraColliders.push(barCounter);

  // =========================================================================
  // 6. SUPERSTITIONS PAVILION (EAST-NORTH) — 3D GRAPE TABLE + WEALTH + SIAM-SEE
  // =========================================================================
  // 6a. 3D Crawl-Under Table for Eating 12 Grapes Under the Table!
  const grapeTableGroup = new THREE.Group();
  grapeTableGroup.position.set(CLOUD_GRAPE_TABLE_POS.x, CLOUD_GROUND_Y, CLOUD_GRAPE_TABLE_POS.z);
  grapeTableGroup.userData.nyZone = 'superstitions';

  const tableTop = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.2, 2.5),
    new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.55 })
  );
  tableTop.position.y = 1.95; // High enough for avatars to visibly sit/crawl underneath!
  tableTop.userData.nyZone = 'superstitions';
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(3.52, 0.28, 2.62),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0x9f1239, emissiveIntensity: 0.25 })
  );
  cloth.position.y = 1.9;
  const legMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
  [
    [-1.45, -1.0],
    [1.45, -1.0],
    [-1.45, 1.0],
    [1.45, 1.0],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.95, 8), legMat);
    leg.position.set(lx, 0.97, lz);
    grapeTableGroup.add(leg);
  });
  // Giant glowing bowl of green grapes on top of table as clear landmark
  const bowlTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.28, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7 })
  );
  bowlTop.position.set(0, 2.18, 0);
  const grapeCluster = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.45 })
  );
  grapeCluster.position.set(0, 2.42, 0);
  grapeTableGroup.add(tableTop, cloth, bowlTop, grapeCluster);
  group.add(grapeTableGroup);

  // 6b. Golden Luck & Fortune Arch (Money Counting + Siam-See + Lucky Aura)
  const luckArch = new THREE.Group();
  luckArch.position.set(CLOUD_SUPERSTITION_POS.x + 1.5, CLOUD_GROUND_Y, CLOUD_SUPERSTITION_POS.z - 2.4);
  luckArch.rotation.y = -Math.PI / 5;
  luckArch.userData.nyZone = 'superstitions';
  const archRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.2, 0.16, 10, 28, Math.PI),
    goldFrameMat
  );
  archRing.position.y = 2.0;
  [-2.2, 2.2].forEach((ax) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.1, 10), goldFrameMat);
    p.position.set(ax, 1.05, 0);
    luckArch.add(p);
  });
  // Siam-see red cylinder & golden fortune pouch on pedestal
  const shrineStand = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.0, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 })
  );
  shrineStand.position.y = 0.5;
  const siamCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.16, 0.55, 10),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.3 })
  );
  siamCup.position.set(-0.4, 1.28, 0);
  const goldBag = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    goldFrameMat
  );
  goldBag.position.set(0.45, 1.24, 0);
  luckArch.add(archRing, shrineStand, siamCup, goldBag);
  group.add(luckArch);

  // =========================================================================
  // 7. FIRECRACKER LAUNCH DECK (EAST-MID) & WISH LANTERN BOX (WEST-MID)
  // =========================================================================
  const fcCrateGroup = new THREE.Group();
  fcCrateGroup.position.set(CLOUD_FIRECRACKER_POS.x + 2.4, CLOUD_GROUND_Y, CLOUD_FIRECRACKER_POS.z);
  fcCrateGroup.userData.nyZone = 'firecrackers';
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.1, 1.4),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x7f1d1d, emissiveIntensity: 0.35 })
  );
  crate.position.y = 0.55;
  crate.userData.nyZone = 'firecrackers';
  const crateStripe = new THREE.Mesh(
    new THREE.BoxGeometry(2.26, 0.22, 1.46),
    new THREE.MeshBasicMaterial({ color: 0xfacc15 })
  );
  crateStripe.position.y = 0.72;
  // Decorative fireworks tubes poking out of crate
  [-0.55, 0, 0.55].forEach((tx, idx) => {
    const rocketTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.9, 8),
      new THREE.MeshStandardMaterial({ color: idx === 1 ? 0x38bdf8 : 0xfacc15 })
    );
    rocketTube.position.set(tx, 1.25, 0);
    rocketTube.rotation.z = (idx - 1) * 0.22;
    fcCrateGroup.add(rocketTube);
  });
  fcCrateGroup.add(crate, crateStripe);
  group.add(fcCrateGroup);

  const wishBoxGroup = new THREE.Group();
  wishBoxGroup.position.set(CLOUD_WISH_BOX_POS.x, CLOUD_GROUND_Y, CLOUD_WISH_BOX_POS.z);
  wishBoxGroup.userData.nyZone = 'wish_box';
  const wishPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 1.05, 1.25, 12),
    new THREE.MeshStandardMaterial({
      color: 0x4f46e5,
      emissive: 0x6366f1,
      emissiveIntensity: 0.4,
    })
  );
  wishPedestal.position.y = 0.62;
  wishPedestal.userData.nyZone = 'wish_box';
  const wishOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55, 1),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, wireframe: false })
  );
  wishOrb.position.y = 1.95;
  wishOrb.userData.nyZone = 'wish_box';
  wishBoxGroup.add(wishPedestal, wishOrb);
  group.add(wishBoxGroup);

  // =========================================================================
  // WALK BOUNDS & OBSTACLES
  // =========================================================================
  const safeR = CLOUD_PLATFORM_RADIUS - 2.6;
  const walkBounds: WalkBounds = {
    minX: -safeR,
    maxX: safeR,
    minZ: -safeR,
    maxZ: safeR,
    cornerRadius: safeR * 0.85,
  };

  const obstacles: IslandObstacle[] = [
    // Concert Stage solid deck
    {
      id: 'ny_concert_stage',
      kind: 'box',
      cx: CLOUD_STAGE_POS.x,
      cz: CLOUD_STAGE_POS.z,
      halfW: 8.1,
      halfD: 4.1,
      rotY: 0,
      label: 'เวทีคอนเสิร์ต',
    },
    // Cloud Drink Bar counter
    {
      id: 'ny_drink_bar',
      kind: 'circle',
      cx: CLOUD_BAR_POS.x,
      cz: CLOUD_BAR_POS.z,
      radius: 2.35,
      label: 'บูธเครื่องดื่มก้อนเมฆ',
    },
    // Firecracker crate rack
    {
      id: 'ny_firecracker_crate',
      kind: 'circle',
      cx: CLOUD_FIRECRACKER_POS.x + 2.4,
      cz: CLOUD_FIRECRACKER_POS.z,
      radius: 1.5,
      label: 'กล่องประทัด',
    },
    // Wish lantern pedestal
    {
      id: 'ny_wish_box',
      kind: 'circle',
      cx: CLOUD_WISH_BOX_POS.x,
      cz: CLOUD_WISH_BOX_POS.z,
      radius: 1.25,
      label: 'กล่องฝากคำอวยพร',
    },
    // Lucky shrine stand
    {
      id: 'ny_superstition_shrine',
      kind: 'circle',
      cx: CLOUD_SUPERSTITION_POS.x + 1.5,
      cz: CLOUD_SUPERSTITION_POS.z - 2.4,
      radius: 1.35,
      label: 'ซุ้มความเชื่อปีใหม่',
    },
  ];

  // =========================================================================
  // SWING PHYSICS & STAGE ANIMATION STATE
  // =========================================================================
  let swingBoostAmp = 0;
  let currentSwingAngle = 0;
  let lastLedSig = '';

  const redrawLiveScreenUnit = (
    unit: LiveScreenUnit,
    showState: NewYearShowState,
    videoId: string,
    provider: LiveStreamProvider,
    title: string,
    isSelected: boolean
  ) => {
    if (!unit.ctx || !unit.canvas) return;
    const hms = formatCountdownHms(showState.msToMidnight);
    const hasLive = Boolean(videoId);
    const sig = `${hasLive ? `${provider}:${videoId}` : 'off'}|${title}|${isSelected ? 'sel' : 'alt'}|${hms}`;
    if (sig === unit.lastSig) return;
    unit.lastSig = sig;

    const ctx2d = unit.ctx;
    const w = unit.canvas.width;
    const h = unit.canvas.height;
    const grad = ctx2d.createLinearGradient(0, 0, w, h);
    if (hasLive) {
      grad.addColorStop(
        0,
        isSelected ? '#451a03' : provider === 'facebook' ? '#172554' : '#450a0a'
      );
      grad.addColorStop(0.5, '#1e1b4b');
      grad.addColorStop(1, '#09090b');
    } else {
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#1e293b');
    }
    ctx2d.fillStyle = grad;
    ctx2d.fillRect(0, 0, w, h);

    ctx2d.strokeStyle = !hasLive
      ? '#38bdf8'
      : isSelected
        ? '#facc15'
        : provider === 'facebook'
          ? '#3b82f6'
          : '#ef4444';
    ctx2d.lineWidth = 8;
    ctx2d.strokeRect(8, 8, w - 16, h - 16);

    ctx2d.textAlign = 'center';
    ctx2d.textBaseline = 'middle';

    if (hasLive) {
      const provBadge = provider === 'facebook' ? 'FB' : 'YT';
      ctx2d.fillStyle = isSelected
        ? '#ca8a04'
        : provider === 'facebook'
          ? '#2563eb'
          : '#dc2626';
      ctx2d.fillRect(w / 2 - 140, 22, 280, 38);
      ctx2d.fillStyle = '#ffffff';
      ctx2d.font = '900 20px "Kanit", sans-serif';
      ctx2d.fillText(
        isSelected
          ? `⭐ จอ ${unit.slot + 1} (${provBadge}) · เลือกอยู่`
          : `${provider === 'facebook' ? '📘' : '🔴'} ${provBadge} LIVE · จอ ${unit.slot + 1}`,
        w / 2,
        42
      );

      ctx2d.fillStyle = '#fef08a';
      ctx2d.font = '900 28px "Kanit", sans-serif';
      ctx2d.fillText(title || `LIVE COUNTDOWN จอ ${unit.slot + 1}`, w / 2, 114, w - 44);

      ctx2d.fillStyle = '#ffffff';
      ctx2d.font = '900 50px "Kanit", monospace';
      ctx2d.fillText(hms, w / 2, 176);

      ctx2d.fillStyle = isSelected ? '#fde047' : provider === 'facebook' ? '#93c5fd' : '#fca5a5';
      ctx2d.font = '800 19px "Prompt", sans-serif';
      ctx2d.fillText(
        isSelected
          ? '👆 คลิกอีกครั้งเพื่อพกติดมุมจอ (PiP)!'
          : '👆 คลิกเพื่อสลับมาดู / เปิดเสียงช่องนี้!',
        w / 2,
        242,
        w - 36
      );
    } else {
      ctx2d.fillStyle = '#38bdf8';
      ctx2d.font = '900 24px "Kanit", sans-serif';
      ctx2d.fillText('📺 ผนังจอ Live โค้งซ้ายเวที (สูงสุด 8 จอ 2 แถว)', w / 2, 108, w - 36);
      ctx2d.fillStyle = '#cbd5e1';
      ctx2d.font = '700 19px "Prompt", sans-serif';
      ctx2d.fillText('วางลิงก์ YouTube Live หรือ Facebook Live ใน /cat', w / 2, 166, w - 44);
    }
    unit.tex.needsUpdate = true;
  };

  const redrawLedScreen = (showState: NewYearShowState, elapsed: number) => {
    if (!ledCtx || !ledCanvas) return;
    const mcIdx = Math.floor(elapsed / 8) % GUARD_MC_LINES.length;
    const hms = formatCountdownHms(showState.msToMidnight);
    const sig =
      showState.phase === 'countdown_10s'
        ? `cd:${showState.countdownSec}`
        : showState.isFireworksActive
          ? `fw:${Math.floor(showState.showElapsedSec / 2)}:${mcIdx}`
          : `pre:${hms}:${mcIdx}`;
    if (sig === lastLedSig) return;
    lastLedSig = sig;

    const w = ledCanvas.width;
    const h = ledCanvas.height;
    const grad = ledCtx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.5, showState.isFireworksActive ? '#4c1d95' : '#1e1b4b');
    grad.addColorStop(1, '#0f172a');
    ledCtx.fillStyle = grad;
    ledCtx.fillRect(0, 0, w, h);

    // Neon border
    ledCtx.strokeStyle = showState.phase === 'countdown_10s' ? '#fb7185' : '#fbbf24';
    ledCtx.lineWidth = 8;
    ledCtx.strokeRect(8, 8, w - 16, h - 16);

    ledCtx.textAlign = 'center';
    ledCtx.textBaseline = 'middle';

    if (showState.phase === 'countdown_10s') {
      ledCtx.fillStyle = '#fef08a';
      ledCtx.font = '900 138px "Kanit", sans-serif';
      ledCtx.fillText(String(showState.countdownSec), w / 2, h * 0.46);
      ledCtx.fillStyle = '#fda4af';
      ledCtx.font = '800 26px "Prompt", sans-serif';
      ledCtx.fillText('🔥 เตรียมนับถอยหลังสู่ปีใหม่ 2027! 🔥', w / 2, h * 0.84);
    } else if (showState.isFireworksActive) {
      ledCtx.fillStyle = '#fde047';
      ledCtx.font = '900 44px "Kanit", sans-serif';
      ledCtx.fillText('🎆 HAPPY NEW YEAR 2027! 🎆', w / 2, h * 0.34);
      ledCtx.fillStyle = '#f9a8d4';
      ledCtx.font = '800 28px "Prompt", sans-serif';
      ledCtx.fillText('สวัสดีปีใหม่ 2570 • เอวเอสจงเจริญ!', w / 2, h * 0.6);
      ledCtx.fillStyle = '#bae6fd';
      ledCtx.font = '700 20px "Prompt", sans-serif';
      ledCtx.fillText(GUARD_MC_LINES[mcIdx], w / 2, h * 0.84, w - 40);
    } else {
      ledCtx.fillStyle = '#93c5fd';
      ledCtx.font = '800 24px "Prompt", sans-serif';
      ledCtx.fillText('☁️ CLOUD CONCERT • COUNTDOWN 2027 ☁️', w / 2, h * 0.2);
      ledCtx.fillStyle = '#fef08a';
      ledCtx.font = '900 76px "Kanit", monospace';
      ledCtx.fillText(hms, w / 2, h * 0.52);
      ledCtx.fillStyle = '#f9a8d4';
      ledCtx.font = '700 20px "Prompt", sans-serif';
      ledCtx.fillText(GUARD_MC_LINES[mcIdx], w / 2, h * 0.84, w - 36);
    }
    ledTex.needsUpdate = true;
  };

  return {
    group,
    walkableTargets,
    cameraColliders,
    walkBounds,
    obstacles,
    getSwingSeatWorldPos(seatIndex: number) {
      const idx = Math.max(0, Math.min(5, seatIndex));
      const localX = swingOffsets[idx];
      const localY = -SWING_ROPE_LEN + 0.25;
      // Rotate (0, localY, 0) around X by currentSwingAngle
      const wy = CLOUD_GROUND_Y + SWING_PIVOT_Y + localY * Math.cos(currentSwingAngle);
      const wz = CLOUD_SWING_POS.z + localY * Math.sin(currentSwingAngle);
      return {
        x: CLOUD_SWING_POS.x + localX,
        y: wy,
        z: wz,
        pitch: currentSwingAngle,
      };
    },
    boostSwing(power = 0.26) {
      swingBoostAmp = Math.min(0.42, swingBoostAmp + power);
    },
    update(delta, elapsed, showState, liveMeta) {
      const dt = Math.min(0.05, Math.max(0.001, delta));
      swingBoostAmp = Math.max(0, swingBoostAmp - dt * 0.055);
      const totalAmp = 0.14 + swingBoostAmp;
      currentSwingAngle = Math.sin(elapsed * 1.65) * totalAmp;
      swingPivot.rotation.x = currentSwingAngle;

      // Resolve active screens across the 8 Curved Left-Arc 4×2 Video Wall slots
      const slotDataMap = new Map<
        number,
        { videoId: string; provider: LiveStreamProvider; title: string }
      >();
      if (Array.isArray(liveMeta?.liveScreens) && liveMeta.liveScreens.length > 0) {
        for (const s of liveMeta.liveScreens) {
          const vid = String(s?.videoId ?? '').trim();
          if (vid && s.slot >= 0 && s.slot < NEW_YEAR_LIVE_SCREEN_COUNT) {
            slotDataMap.set(s.slot, {
              videoId: vid,
              provider: detectLiveStreamProvider(vid, s.provider),
              title: String(s.title ?? '').trim(),
            });
          }
        }
      } else {
        const legacyId = String(liveMeta?.liveYoutubeId ?? '').trim();
        if (legacyId) {
          slotDataMap.set(0, {
            videoId: legacyId,
            provider: detectLiveStreamProvider(legacyId),
            title: String(liveMeta?.liveYoutubeTitle ?? '').trim(),
          });
        }
      }

      const anyLiveActive = slotDataMap.size > 0;
      const requestedActiveSlot =
        typeof liveMeta?.activeLiveSlot === 'number' ? liveMeta.activeLiveSlot : 0;
      const effectiveSelectedSlot = slotDataMap.has(requestedActiveSlot)
        ? requestedActiveSlot
        : (slotDataMap.keys().next().value ?? 0);

      for (const unit of liveScreenUnits) {
        const entry = slotDataMap.get(unit.slot);
        const shouldShow = anyLiveActive ? Boolean(entry) : unit.slot === 0;
        unit.group.visible = shouldShow;
        if (!shouldShow) continue;

        const hasLive = Boolean(entry?.videoId);
        const prov: LiveStreamProvider = entry?.provider ?? 'youtube';
        const isSelected = hasLive && unit.slot === effectiveSelectedSlot;
        unit.group.position.y = computeLiveScreenBobY(unit.baseY, unit.slot, elapsed);

        // Show floor holo ring on bottom row, OR on top row only when bottom partner in same col is hidden
        const bottomPartnerVisible =
          unit.row === 1 && (anyLiveActive ? slotDataMap.has(unit.col) : unit.col === 0);
        unit.holoRing.visible = unit.row === 0 || !bottomPartnerVisible;
        if (unit.holoRing.visible) {
          unit.holoRing.rotation.z = elapsed * (0.65 + unit.col * 0.08);
        }

        const rimHex = !hasLive
          ? 0x38bdf8
          : isSelected
            ? 0xfacc15
            : prov === 'facebook'
              ? 0x3b82f6
              : 0xef4444;
        unit.neonRimMat.color.setHex(rimHex);
        unit.holoRingMat.color.setHex(rimHex);
        unit.beacon.visible = hasLive;
        if (hasLive) {
          const pulse =
            (isSelected ? 0.85 : 0.72) + Math.abs(Math.sin(elapsed * 6.0 + unit.col)) * 0.45;
          unit.beacon.scale.setScalar(pulse);
        }
        redrawLiveScreenUnit(
          unit,
          showState,
          entry?.videoId ?? '',
          prov,
          entry?.title ?? '',
          isSelected
        );
      }

      // Rotate floating wish crystal orb
      wishOrb.rotation.y = elapsed * 1.1;
      wishOrb.position.y = 1.95 + Math.sin(elapsed * 2.4) * 0.18;

      // Animate Concert Spotlights sweeping rhythmically
      spotlights.forEach((cone, idx) => {
        cone.rotation.z = Math.sin(elapsed * 1.9 + idx * 1.4) * 0.34;
        cone.rotation.x = Math.cos(elapsed * 1.3 + idx) * 0.18;
      });

      // Animate Lead Singer Guard ("พี่ยาม/กรรมการ") cycling through dance styles!
      if (guardSinger) {
        const styleIdx = Math.floor(elapsed / 9) % 4;
        const beat = elapsed * (showState.isFireworksActive ? 8.2 : 6.4);
        guardSinger.bounceGroup.position.y = Math.abs(Math.sin(beat)) * 0.24;
        guardSinger.bounceGroup.rotation.z = Math.sin(beat * 0.5) * 0.12;
        if (styleIdx === 0) {
          // Morlam Sing groove
          guardSinger.armR.rotation.z = -1.25 + Math.sin(beat) * 0.25; // Mic near mouth!
          guardSinger.armL.rotation.z = 0.75 + Math.cos(beat) * 0.55;
          guardSinger.legL.rotation.z = Math.sin(beat) * 0.35;
          guardSinger.legR.rotation.z = -Math.sin(beat) * 0.35;
        } else if (styleIdx === 1) {
          // Disco Fever point
          guardSinger.armR.rotation.z = -1.35 + Math.sin(beat * 0.5) * 0.18;
          guardSinger.armL.rotation.z = -1.8 + Math.sin(beat) * 0.4;
          guardSinger.bounceGroup.rotation.y = Math.sin(beat * 0.5) * 0.35;
        } else if (styleIdx === 2) {
          // Rock headbang
          guardSinger.armR.rotation.z = -1.3;
          guardSinger.armL.rotation.z = -1.4 + Math.cos(beat * 1.5) * 0.45;
          guardSinger.bounceGroup.rotation.x = Math.sin(beat) * 0.14;
        } else {
          // Moonwalk slide across stage!
          guardSinger.armR.rotation.z = -1.25;
          guardSinger.armL.rotation.z = 0.65;
          singerRoot.position.x = Math.sin(elapsed * 1.4) * 1.8;
        }
        if (styleIdx !== 3) {
          singerRoot.position.x *= Math.exp(-dt * 4);
        }
        guardSinger.normalEyes.visible = false;
        guardSinger.happyFace.visible = true;
        guardSinger.angryFace.visible = false;
      }

      // Animate Backup Animal Bandmates bobbing to the beat
      const bandBeat = Math.abs(Math.sin(elapsed * 5.8));
      bandMooDeng.position.y = 1.32 + bandBeat * 0.2;
      bandCapybara.position.y = 1.32 + Math.abs(Math.cos(elapsed * 5.8)) * 0.18;
      bandCapybara.rotation.z = Math.sin(elapsed * 2.9) * 0.1;
      bandCatDj.position.y = 1.32 + bandBeat * 0.16;

      // Update LED screen canvas
      redrawLedScreen(showState, elapsed);
    },
    dispose() {
      for (const tex of disposableTextures) {
        tex.dispose();
      }
    },
  };
}
