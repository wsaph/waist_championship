/**
 * Pure TypeScript 60 FPS Autonomous Chaotic 3D Gacha Sakura Calico Cat Controller
 * & 3D Parabolic Coin-Scatter Controller for Phat's Special Event.
 *
 * Uses the authentic handcrafted 3D `pet_gacha_calico_cat` mesh from `character_entity.ts`
 * (Option 1: 4-leg chonky Gacha walk, rear-up on 2 hind legs when provoking/sabotaging,
 * lazy sideways lounge outside the red running track, and true 360° 3D butt-turn when zoomed).
 *
 * ZERO React imports / ZERO React Hooks (strictly enforces architecture_boundaries.test.mjs).
 */
import * as THREE from 'three';
import { buildPetMesh, type PetMeshParts } from '@/engine/entities/character_entity';
import { createCalicoFireworkFx } from '@/engine/entities/calico_firework_fx';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import type { IslandTagLayoutManager } from '@/engine/scene/tag_layout_manager';
import {
  COIN_SABOTAGE_HEADLINE,
  PHATZE_CAT_LINES,
  SPECIAL_CAT_GUARD_PRANK_COOLDOWN_MS,
  pickRandomLine,
  pickRandomProvokeScenario,
  type SpecialCatDroppedCoin,
  type SpecialCatForcedAction,
  type SpecialCatProvokeStyle,
  type SpecialCatPuppetState,
} from '@/lib/special_phatze_cat';

export type PhatzeCatPoseKind =
  | 'walk'
  | 'rear_up'
  | 'taunt_bounce'
  | 'snob_butt'
  | 'orbit_circle'
  | 'lounge'
  | 'butt'
  | 'idle';

export type PhatzeCatAiState =
  | 'swagger_follow'
  | 'sit_idle'
  | 'track_refuse'
  | 'onsen_edge'
  | 'provoke_fight'
  | 'wander_vanish'
  | 'coin_sabotage'
  | 'anti_photo_butt';

export interface PhatzeCatWalkBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cornerRadius?: number;
}

export interface PhatzeCatTrackRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PhatzeCatPeerActor {
  id: number;
  name: string;
  position: THREE.Vector3;
}

export interface PhatzeCatLunchCoin {
  x: number;
  z: number;
}

export interface PhatzeCatUpdateInput {
  delta: number;
  elapsed: number;
  nowWallMs: number;
  active: boolean;
  ownerPos: THREE.Vector3 | null;
  ownerIsSoakingOnsen?: boolean;
  ownerIsOnTrack?: boolean;
  peers: readonly PhatzeCatPeerActor[];
  guardPos?: THREE.Vector3 | null;
  lunchCoins?: readonly PhatzeCatLunchCoin[];
  sabotageEnabled?: boolean;
  camera: THREE.Camera;
  cameraMode: 'overview' | 'follow' | 'closeup';
  tagLayout?: IslandTagLayoutManager | null;
  sampleGroundY?: (x: number, z: number) => number;
  walkBoundsOverride?: PhatzeCatWalkBounds | null;
  ignoreTrackRect?: boolean;
  onGuardProvokeHit?: (info: { guardPos: THREE.Vector3; nowWallMs: number }) => void;
}

export interface PhatzeCatDebugState {
  active: boolean;
  aiState: PhatzeCatAiState;
  poseKind: PhatzeCatPoseKind;
  provokeStyle: SpecialCatProvokeStyle | '';
  provokeTargetIsGuard: boolean;
  yawRad: number;
  isVisible: boolean;
  isVanished: boolean;
  isButtLocked: boolean;
  isGiant: boolean;
  scaleMult: number;
  activeCloneCount: number;
  leashVisible: boolean;
  activePrank: SpecialCatForcedAction;
  bubbleText: string;
  isPuppetBubble: boolean;
  position: { x: number; y: number; z: number };
}

export interface PhatzeChaoticCatController {
  rootGroup: THREE.Group;
  update: (input: PhatzeCatUpdateInput) => void;
  applyPuppetCommand: (state: SpecialCatPuppetState, nowWallMs?: number) => void;
  notifyScreenshotAttempt: (nowWallMs?: number) => void;
  triggerCoinSabotageVisual: (coinPos?: { x: number; z: number } | null, nowWallMs?: number) => void;
  triggerStealthCoinFlingVisual: () => void;
  getWorldPosition: (out?: THREE.Vector3) => THREE.Vector3;
  handleClick: (raycaster: THREE.Raycaster, nowWallMs?: number) => boolean;
  getDebugState: () => PhatzeCatDebugState;
  dispose: () => void;
}

export interface PhatzePedestalCatHandle {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export interface SpecialCatCoinsController {
  syncCoins: (coins: readonly SpecialCatDroppedCoin[], nowWallMs?: number) => void;
  addCoin: (coin: SpecialCatDroppedCoin, nowWallMs?: number) => void;
  removeCoin: (token: string) => void;
  getActiveCount: () => number;
  update: (
    elapsed: number,
    nowWallMs: number,
    walkerPos: THREE.Vector3 | null,
    onClaimCoin: (coin: SpecialCatDroppedCoin) => void
  ) => void;
  checkPointerTap: (
    raycaster: THREE.Raycaster,
    onClaimCoin: (coin: SpecialCatDroppedCoin) => void
  ) => boolean;
  dispose: () => void;
}

const TWO_PI = Math.PI * 2;

function lerpAngleRad(current: number, target: number, alpha: number): number {
  let diff = (target - current) % TWO_PI;
  if (diff > Math.PI) diff -= TWO_PI;
  if (diff < -Math.PI) diff += TWO_PI;
  return current + diff * Math.min(1, Math.max(0, alpha));
}

function clampToIslandBounds(
  x: number,
  z: number,
  bounds: PhatzeCatWalkBounds
): { x: number; z: number } {
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, x)),
    z: Math.max(bounds.minZ, Math.min(bounds.maxZ, z)),
  };
}

export function isPointInsideTrackRect(
  x: number,
  z: number,
  track: PhatzeCatTrackRect,
  margin = 1.45
): boolean {
  return (
    x >= track.minX - margin &&
    x <= track.maxX + margin &&
    z >= track.minZ - margin &&
    z <= track.maxZ + margin
  );
}

export function clampOutsideTrackRect(
  x: number,
  z: number,
  track: PhatzeCatTrackRect,
  margin = 1.65
): { x: number; z: number; clamped: boolean } {
  if (!isPointInsideTrackRect(x, z, track, margin)) {
    return { x, z, clamped: false };
  }
  const centerZ = (track.minZ + track.maxZ) * 0.5;
  const northEdge = track.minZ - margin - 0.15;
  const southEdge = track.maxZ + margin + 0.15;
  const clampedZ = z >= centerZ ? southEdge : northEdge;
  return { x, z: clampedZ, clamped: true };
}

function createNoPhotoSignMesh(): THREE.Group {
  const group = new THREE.Group();

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.034, 0.82, 8),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
  );
  pole.position.y = 0.41;
  group.add(pole);

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.3, 22),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  disc.position.set(0, 0.9, 0);
  group.add(disc);

  const ringMat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.23, 0.31, 24), ringMat);
  ring.position.set(0, 0.9, 0.008);
  group.add(ring);

  const camBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.16, 0.03),
    new THREE.MeshBasicMaterial({ color: 0x18181b })
  );
  camBody.position.set(0, 0.89, 0.012);
  group.add(camBody);

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.05, 14),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
  );
  lens.position.set(0, 0.89, 0.03);
  group.add(lens);

  const slash = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.058, 0.03), ringMat);
  slash.position.set(0, 0.9, 0.036);
  slash.rotation.z = -Math.PI / 4;
  group.add(slash);

  group.visible = false;
  return group;
}

function createAngerVeinMesh(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
  const offsets: Array<[number, number, number]> = [
    [-0.08, 0.08, 0.4],
    [0.08, 0.08, -0.4],
    [-0.08, -0.08, -0.4],
    [0.08, -0.08, 0.4],
  ];
  for (const [ox, oy, rot] of offsets) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.02), mat);
    seg.position.set(ox, oy, 0);
    seg.rotation.z = rot;
    g.add(seg);
  }
  g.visible = false;
  return g;
}

function createSmokeAndNoteGroup(): {
  smokeGroup: THREE.Group;
  noteGroup: THREE.Group;
  smokePuffs: THREE.Mesh[];
} {
  const smokeGroup = new THREE.Group();
  const smokePuffs: THREE.Mesh[] = [];
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xfff5f8,
    roughness: 0.9,
    transparent: true,
    opacity: 0.86,
  });
  const coords: Array<[number, number, number, number]> = [
    [0, 0.65, 0, 0.4],
    [-0.34, 0.5, 0.14, 0.32],
    [0.34, 0.52, -0.12, 0.34],
    [0.12, 0.86, 0.18, 0.28],
    [-0.2, 0.8, -0.16, 0.26],
  ];
  for (const [x, y, z, r] of coords) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), smokeMat);
    puff.position.set(x, y, z);
    smokeGroup.add(puff);
    smokePuffs.push(puff);
  }
  smokeGroup.visible = false;

  const noteGroup = new THREE.Group();
  const stake = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 0.6, 6),
    new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 })
  );
  stake.position.y = 0.3;
  noteGroup.add(stake);

  let noteMat: THREE.MeshBasicMaterial;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, 246, 118);
      ctx.fillStyle = '#18181B';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('หิว ไปหาของกิน!', 128, 60);
      ctx.fillStyle = '#DC2626';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('— แมวสามสี 💨', 128, 102);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    noteMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
  } else {
    noteMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide });
  }
  const board = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.43), noteMat);
  board.position.set(0, 0.7, 0);
  noteGroup.add(board);
  noteGroup.visible = false;

  return { smokeGroup, noteGroup, smokePuffs };
}

export function playCatMeowPopSfx(): void {
  if (typeof window === 'undefined') return;
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const t = ctx.currentTime;
    osc.frequency.setValueAtTime(510, t);
    osc.frequency.exponentialRampToValueAtTime(860, t + 0.085);
    osc.frequency.exponentialRampToValueAtTime(450, t + 0.25);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.27);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.28);
    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // Ignore autoplay restrictions
  }
}

function speakThaiAloud(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const clean = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim();
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'th-TH';
    utter.pitch = 1.38;
    utter.rate = 1.08;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore browser speech errors
  }
}

/**
 * Authentic 3D Gacha Sakura Calico Cat for the Login Gate Champion Pedestal
 * (photobombs Phat's Rank #1 showcase beside Cat Bus!).
 */
export function buildPhatzePedestalCatMesh(): PhatzePedestalCatHandle {
  const group = new THREE.Group();
  const petParts = buildPetMesh('pet_gacha_calico_cat');
  if (petParts) {
    petParts.petGroup.scale.set(1.32, 1.28, 1.36);
    petParts.petGroup.rotation.y = Math.PI * 0.42;
    group.add(petParts.petGroup);
  }
  return {
    group,
    update: (elapsed: number) => {
      if (!petParts) return;
      petParts.petGroup.position.y = Math.abs(Math.sin(elapsed * 4.8)) * 0.09;
      petParts.petGroup.rotation.z = Math.sin(elapsed * 4.8) * 0.05;
      petParts.tailMesh.rotation.y = Math.sin(elapsed * 12) * 0.45;
      petParts.animateFx?.(elapsed, 0);
    },
    dispose: () => {
      if (petParts) petParts.petGroup.userData.disposed = true;
      disposeObject3D(group);
    },
  };
}

export interface CreatePhatzeChaoticCatOptions {
  scene: THREE.Scene;
  labelsContainer?: HTMLElement | null;
  walkBounds: PhatzeCatWalkBounds;
  trackRect: PhatzeCatTrackRect;
  initialPos?: THREE.Vector3;
  rng?: () => number;
}

export function createPhatzeChaoticCatController(
  options: CreatePhatzeChaoticCatOptions
): PhatzeChaoticCatController {
  const { scene, labelsContainer, walkBounds, trackRect } = options;
  const rng = options.rng ?? Math.random;

  const rootGroup = new THREE.Group();
  rootGroup.visible = false;
  if (options.initialPos) {
    rootGroup.position.copy(options.initialPos);
  }
  scene.add(rootGroup);

  // Authentic 3D Gacha Sakura Calico Cat inside yaw/pose pivot
  const yawPivot = new THREE.Group();
  rootGroup.add(yawPivot);

  const posePivot = new THREE.Group();
  yawPivot.add(posePivot);

  const petParts: PetMeshParts | null = buildPetMesh('pet_gacha_calico_cat');
  if (petParts) {
    // Extra chonky Gacha scale (1.36 wide/long, 1.32 tall, 1.42 chubby cheeks/sides)
    petParts.petGroup.scale.set(1.36, 1.32, 1.42);
    petParts.petGroup.traverse((obj) => {
      obj.userData.isPhatzeSpecialCat = true;
    });
    posePivot.add(petParts.petGroup);
  }

  // Camera-facing comedy props (3D No-Photo sign & Anger Vein)
  const propsBillboard = new THREE.Group();
  rootGroup.add(propsBillboard);

  const noPhotoSign = createNoPhotoSignMesh();
  noPhotoSign.position.set(0.92, 0.16, 0.1);
  propsBillboard.add(noPhotoSign);

  const angerVein = createAngerVeinMesh();
  angerVein.position.set(-0.56, 1.62, 0.1);
  propsBillboard.add(angerVein);

  const { smokeGroup, noteGroup, smokePuffs } = createSmokeAndNoteGroup();
  rootGroup.add(smokeGroup, noteGroup);

  // World-space container for Shadow Clones (lazily populated when `clone` triggers)
  interface ShadowCloneActor {
    group: THREE.Group;
    yawPivot: THREE.Group;
    posePivot: THREE.Group;
    petParts: PetMeshParts | null;
    smokeGroup: THREE.Group;
    smokePuffs: THREE.Mesh[];
    orbitOffsetRad: number;
    yaw: number;
    popScale: number;
  }
  const CLONE_COUNT = 3;
  const clonesRoot = new THREE.Group();
  clonesRoot.visible = false;
  scene.add(clonesRoot);
  const shadowClones: ShadowCloneActor[] = [];

  const ensureShadowClones = () => {
    if (shadowClones.length > 0) return;
    for (let i = 0; i < CLONE_COUNT; i++) {
      const cGroup = new THREE.Group();
      const cYaw = new THREE.Group();
      const cPose = new THREE.Group();
      cGroup.add(cYaw);
      cYaw.add(cPose);

      const cPet = buildPetMesh('pet_gacha_calico_cat');
      if (cPet) {
        cPet.petGroup.scale.set(1.36, 1.32, 1.42);
        cPet.petGroup.traverse((obj) => {
          obj.userData.isPhatzeSpecialCat = true;
        });
        cPose.add(cPet.petGroup);
      }

      const cSmoke = createSmokeAndNoteGroup();
      disposeObject3D(cSmoke.noteGroup);
      cGroup.add(cSmoke.smokeGroup);
      cYaw.visible = false;

      clonesRoot.add(cGroup);
      shadowClones.push({
        group: cGroup,
        yawPivot: cYaw,
        posePivot: cPose,
        petParts: cPet,
        smokeGroup: cSmoke.smokeGroup,
        smokePuffs: cSmoke.smokePuffs,
        orbitOffsetRad: (i * TWO_PI) / CLONE_COUNT,
        yaw: 0,
        popScale: 0.05,
      });
    }
  };

  // Floating DOM tag + speech bubble
  let tagEl: HTMLDivElement | null = null;
  let speechBubbleEl: HTMLElement | null = null;
  let badgePillEl: HTMLElement | null = null;
  if (labelsContainer && typeof document !== 'undefined') {
    tagEl = document.createElement('div');
    tagEl.className = 'player-tag flex flex-col items-center pointer-events-none';
    tagEl.innerHTML = `
      <div data-cat-speech class="player-tag-speech hidden" style="max-width:260px;white-space:normal;text-align:center;line-height:1.25;"></div>
      <div data-cat-pill class="player-tag-pill" style="background:rgba(24,24,27,0.88);border:1.5px solid #f472b6;color:#fff;">
        <span>🌸🐱 แมวสามสีซากุระ</span>
        <span class="tag-detail" style="color:#fde047;margin-left:4px;">Special</span>
      </div>
    `;
    labelsContainer.appendChild(tagEl);
    speechBubbleEl = tagEl.querySelector('[data-cat-speech]') as HTMLElement | null;
    badgePillEl = tagEl.querySelector('[data-cat-pill]') as HTMLElement | null;
  }

  // Runtime AI State
  let hasInitializedPos = Boolean(options.initialPos);
  let aiState: PhatzeCatAiState = 'swagger_follow';
  let poseKind: PhatzeCatPoseKind = 'walk';
  let currentYaw = 0;
  let targetYaw = 0;

  let currentBubbleText = '';
  let isPuppetBubble = false;
  let bubbleExpiresAtMs = 0;

  let nextProvokeAtSec = 13 + rng() * 10;
  let provokeStartedAtSec = 0;
  let provokeEndsAtSec = 0;
  let provokeTargetPos = new THREE.Vector3();
  let provokeTargetName = '';
  let provokeTargetPeerId: number | null = null;
  let provokeTargetIsGuard = false;
  let provokeStyle: SpecialCatProvokeStyle = 'rear_up';
  let lastProvokeScenarioId = '';
  let provokeOrbitAngle = 0;
  let provokeOrbitDir = 1;
  let provokeOrbitEntered = false;
  let provokeGuardPrankFired = false;
  let nextGuardPrankAllowedMs = 0;

  let nextVanishAtSec = 36 + rng() * 20;
  let vanishPhase: 'none' | 'walking_away' | 'hidden' = 'none';
  let vanishTargetPos = new THREE.Vector3();
  let vanishReturnsAtSec = 0;
  let smokePopUntilSec = 0;

  let giantUntilMs = 0;
  let currentSizeMult = 1;
  let cloneUntilMs = 0;
  let wasCloneActive = false;
  let cloneSmokeUntilSec = 0;
  let leashPullUntilMs = 0;
  let tripWalkUntilMs = 0;
  let hijackCamUntilMs = 0;
  let lastNowWallMs = 0;

  // 3D Pink Leash Mesh connecting cat to owner during `leash_pull`
  const leashGroup = new THREE.Group();
  const leashCord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 1, 8),
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xec4899,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    })
  );
  leashGroup.add(leashCord);
  leashGroup.visible = false;
  scene.add(leashGroup);

  const fireworkFx = createCalicoFireworkFx(scene);

  let nextIdleChatterAtSec = 7 + rng() * 7;
  let idleStillSec = 0;
  let coinSabotagePos: THREE.Vector3 | null = null;
  let coinSabotageUntilSec = 0;

  let isButtLocked = false;
  let buttReleaseAccSec = 0;
  let forcedButtUntilMs = 0;

  let lastAppliedSpeechId = 0;
  let lastAppliedActionUntil = 0;
  let puppetForcedAction: SpecialCatForcedAction = '';
  let puppetForcedActionUntilMs = 0;
  let puppetBounceUntilSec = 0;
  let stealthFlingUntilSec = 0;
  let lastElapsedSec = 0;

  const _camForward = new THREE.Vector3();
  const _toCat = new THREE.Vector3();
  const _desiredPos = new THREE.Vector3();
  const _leashStart = new THREE.Vector3();
  const _leashEnd = new THREE.Vector3();
  const _leashDir = new THREE.Vector3();
  const _upAxis = new THREE.Vector3(0, 1, 0);

  const setBubble = (text: string, nowWallMs: number, durationMs: number, puppetStyle = false) => {
    currentBubbleText = text;
    isPuppetBubble = puppetStyle;
    bubbleExpiresAtMs = nowWallMs + durationMs;
    if (!speechBubbleEl) return;
    if (!text) {
      speechBubbleEl.textContent = '';
      speechBubbleEl.classList.add('hidden');
      return;
    }
    speechBubbleEl.textContent = `💬 ${text}`;
    speechBubbleEl.classList.remove('hidden');
    if (puppetStyle) {
      speechBubbleEl.style.background = '#FEF08A';
      speechBubbleEl.style.color = '#18181B';
      speechBubbleEl.style.borderColor = '#EC4899';
      speechBubbleEl.style.borderWidth = '2.5px';
      speechBubbleEl.style.fontWeight = '900';
      speechBubbleEl.style.fontSize = '13px';
      speechBubbleEl.style.boxShadow = '0 6px 18px rgba(236,72,153,0.45)';
    } else {
      speechBubbleEl.style.background = '#FFFDF7';
      speechBubbleEl.style.color = '#18181B';
      speechBubbleEl.style.borderColor = '#18181B';
      speechBubbleEl.style.borderWidth = '2px';
      speechBubbleEl.style.fontWeight = '800';
      speechBubbleEl.style.fontSize = '12px';
      speechBubbleEl.style.boxShadow = '2px 2px 0px #18181B';
    }
  };

  const applyPuppetCommand = (state: SpecialCatPuppetState, nowWallMs: number = Date.now()) => {
    lastNowWallMs = nowWallMs;
    if (!state.speechText && state.speechExpiresAt === 0 && isPuppetBubble) {
      setBubble('', nowWallMs, 0, false);
    } else if (
      state.speechId > lastAppliedSpeechId &&
      state.speechText &&
      state.speechExpiresAt > nowWallMs
    ) {
      lastAppliedSpeechId = state.speechId;
      const remainMs = Math.max(1800, state.speechExpiresAt - nowWallMs);
      setBubble(state.speechText, nowWallMs, remainMs, true);
      puppetBounceUntilSec = lastElapsedSec + 0.7;

      if (vanishPhase === 'hidden') {
        vanishPhase = 'none';
        smokePopUntilSec = lastElapsedSec + 0.8;
      }

      playCatMeowPopSfx();
      if (state.speakAloud) {
        speakThaiAloud(state.speechText);
      }
    }

    if (
      state.forcedAction &&
      state.forcedActionUntil > nowWallMs &&
      state.forcedActionUntil !== lastAppliedActionUntil
    ) {
      lastAppliedActionUntil = state.forcedActionUntil;
      puppetForcedAction = state.forcedAction;
      puppetForcedActionUntilMs = state.forcedActionUntil;

      if (state.forcedAction === 'butt') {
        forcedButtUntilMs = Math.max(forcedButtUntilMs, state.forcedActionUntil);
        vanishPhase = 'none';
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.antiPhotoButt), nowWallMs, 6000, false);
        }
      } else if (state.forcedAction === 'vanish') {
        vanishPhase = 'hidden';
        vanishReturnsAtSec = lastElapsedSec + 12;
        cloneUntilMs = 0;
        leashPullUntilMs = 0;
        tripWalkUntilMs = 0;
        hijackCamUntilMs = 0;
        smokePopUntilSec = lastElapsedSec + 0.9;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.vanish), nowWallMs, 3500, false);
        }
      } else if (state.forcedAction === 'return') {
        vanishPhase = 'none';
        forcedButtUntilMs = 0;
        giantUntilMs = 0;
        cloneUntilMs = 0;
        leashPullUntilMs = 0;
        tripWalkUntilMs = 0;
        hijackCamUntilMs = 0;
        isButtLocked = false;
        smokePopUntilSec = lastElapsedSec + 0.7;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.returnBack), nowWallMs, 4500, false);
        }
      } else if (state.forcedAction === 'sabotage') {
        vanishPhase = 'none';
        coinSabotageUntilSec = lastElapsedSec + 7.5;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(COIN_SABOTAGE_HEADLINE, nowWallMs, 6500, true);
        }
        playCatMeowPopSfx();
      } else if (state.forcedAction === 'refuse') {
        vanishPhase = 'none';
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.trackRefuse), nowWallMs, 6000, false);
        }
      } else if (state.forcedAction === 'provoke') {
        vanishPhase = 'none';
        const hasActiveCustomSpeech = Boolean(
          state.speechText && state.speechExpiresAt > nowWallMs
        );
        provokeTargetIsGuard = false;
        provokeTargetPeerId = null;
        provokeGuardPrankFired = false;
        provokeOrbitEntered = false;
        provokeStartedAtSec = lastElapsedSec;
        provokeEndsAtSec = lastElapsedSec + 7.5;
        provokeOrbitDir = rng() >= 0.5 ? 1 : -1;
        if (hasActiveCustomSpeech) {
          // Preset/live puppet scolding keeps face-to-face rear_up posture
          provokeStyle = 'rear_up';
        } else {
          const scenario = pickRandomProvokeScenario(rng, lastProvokeScenarioId);
          lastProvokeScenarioId = scenario.id;
          provokeStyle = scenario.style;
          if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
            setBubble(scenario.line, nowWallMs, 6000, false);
          }
        }
      } else if (state.forcedAction === 'clone') {
        vanishPhase = 'none';
        cloneUntilMs = Math.max(cloneUntilMs, state.forcedActionUntil);
        smokePopUntilSec = lastElapsedSec + 0.9;
        cloneSmokeUntilSec = lastElapsedSec + 0.95;
        puppetBounceUntilSec = lastElapsedSec + 0.65;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.clone), nowWallMs, 4500, false);
        }
        playCatMeowPopSfx();
      } else if (state.forcedAction === 'giant') {
        vanishPhase = 'none';
        giantUntilMs = Math.max(giantUntilMs, state.forcedActionUntil);
        smokePopUntilSec = lastElapsedSec + 0.9;
        puppetBounceUntilSec = lastElapsedSec + 0.75;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.giant), nowWallMs, 4500, false);
        }
        playCatMeowPopSfx();
      } else if (state.forcedAction === 'paw_screen') {
        vanishPhase = 'none';
        puppetBounceUntilSec = lastElapsedSec + 1.1;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.pawScreen), nowWallMs, 4500, false);
        }
        playCatMeowPopSfx();
      } else if (state.forcedAction === 'leash_pull') {
        vanishPhase = 'none';
        leashPullUntilMs = Math.max(leashPullUntilMs, state.forcedActionUntil);
        puppetBounceUntilSec = lastElapsedSec + 0.7;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.leashPull), nowWallMs, 4500, false);
        }
        playCatMeowPopSfx();
      } else if (state.forcedAction === 'trip_walk') {
        vanishPhase = 'none';
        tripWalkUntilMs = Math.max(tripWalkUntilMs, state.forcedActionUntil);
        puppetBounceUntilSec = lastElapsedSec + 0.7;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.tripWalk), nowWallMs, 4500, false);
        }
        playCatMeowPopSfx();
      } else if (state.forcedAction === 'hijack_cam') {
        vanishPhase = 'none';
        hijackCamUntilMs = Math.max(hijackCamUntilMs, state.forcedActionUntil);
        puppetBounceUntilSec = lastElapsedSec + 1.1;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.hijackCam), nowWallMs, 4500, false);
        }
        playCatMeowPopSfx();
      } else if (state.forcedAction === 'firework_rocket') {
        vanishPhase = 'none';
        forcedButtUntilMs = 0;
        isButtLocked = false;
        fireworkFx.trigger({
          x: rootGroup.position.x,
          y: rootGroup.position.y,
          z: rootGroup.position.z,
        });
        setBubble('เตรียมตัวดูพลุแมวสามสีระดับตำนาน!! 🐱🚀🎆', nowWallMs, 3600, true);
        playCatMeowPopSfx();
      }
    }
  };

  const notifyScreenshotAttempt = (nowWallMs: number = Date.now()) => {
    forcedButtUntilMs = Math.max(forcedButtUntilMs, nowWallMs + 5500);
    if (vanishPhase === 'hidden') return;
    if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
      setBubble(pickRandomLine(PHATZE_CAT_LINES.antiPhotoButt), nowWallMs, 5000, false);
    }
    playCatMeowPopSfx();
  };

  const triggerCoinSabotageVisual = (
    coinPos?: { x: number; z: number } | null,
    nowWallMs: number = Date.now()
  ) => {
    vanishPhase = 'none';
    coinSabotageUntilSec = lastElapsedSec + 6.5;
    if (coinPos) {
      const safe = clampOutsideTrackRect(coinPos.x, coinPos.z, trackRect, 1.5);
      const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
      coinSabotagePos = new THREE.Vector3(bounded.x, 0, bounded.z);
    } else {
      coinSabotagePos = null;
    }
    setBubble(COIN_SABOTAGE_HEADLINE, nowWallMs, 6000, true);
    puppetBounceUntilSec = lastElapsedSec + 0.65;
    playCatMeowPopSfx();
  };

  const triggerStealthCoinFlingVisual = () => {
    // Subtle sneaky wiggle only — zero giveaway toast or bubble so Phat won't notice!
    stealthFlingUntilSec = lastElapsedSec + 0.32;
  };

  const getWorldPosition = (out?: THREE.Vector3): THREE.Vector3 => {
    return (out ?? new THREE.Vector3()).copy(rootGroup.position);
  };

  const handleClick = (raycaster: THREE.Raycaster, nowWallMs: number = Date.now()): boolean => {
    if (!rootGroup.visible || !yawPivot.visible || !petParts) return false;
    const hits = raycaster.intersectObject(petParts.petGroup, true);
    if (hits.length === 0) return false;
    puppetBounceUntilSec = lastElapsedSec + 0.55;
    forcedButtUntilMs = Math.max(forcedButtUntilMs, nowWallMs + 4200);
    setBubble(pickRandomLine(PHATZE_CAT_LINES.clicked), nowWallMs, 4200, false);
    playCatMeowPopSfx();
    return true;
  };

  const update = (input: PhatzeCatUpdateInput) => {
    const dt = Math.min(0.05, Math.max(0.001, input.delta));
    const elapsed = input.elapsed;
    const nowWallMs = input.nowWallMs;
    lastElapsedSec = elapsed;
    lastNowWallMs = nowWallMs;

    if (!input.active || !input.ownerPos) {
      rootGroup.visible = false;
      clonesRoot.visible = false;
      leashGroup.visible = false;
      if (tagEl && input.tagLayout) {
        input.tagLayout.hideTag(tagEl);
      } else if (tagEl) {
        tagEl.style.opacity = '0';
      }
      return;
    }

    rootGroup.visible = true;
    const groundY = input.sampleGroundY ?? (() => 0.2);
    const activeBounds = input.walkBoundsOverride ?? walkBounds;

    if (!hasInitializedPos) {
      const initSafe = input.ignoreTrackRect
        ? { x: input.ownerPos.x + 1.85, z: input.ownerPos.z + 1.25 }
        : clampOutsideTrackRect(
            input.ownerPos.x + 1.85,
            input.ownerPos.z + 1.25,
            trackRect,
            1.65
          );
      const initClamped = clampToIslandBounds(initSafe.x, initSafe.z, activeBounds);
      rootGroup.position.set(
        initClamped.x,
        groundY(initClamped.x, initClamped.z),
        initClamped.z
      );
      hasInitializedPos = true;
    }

    if (currentBubbleText && nowWallMs >= bubbleExpiresAtMs) {
      setBubble('', nowWallMs, 0, false);
    }
    if (puppetForcedAction && nowWallMs >= puppetForcedActionUntilMs) {
      puppetForcedAction = '';
    }

    const catPos = rootGroup.position;

    // 0. HIGHEST OVERRIDE: Special Calico Cat Firework Rocket Transformation!
    if (fireworkFx.isActive()) {
      const boundedLand = clampToIslandBounds(
        input.ownerPos.x + 1.8,
        input.ownerPos.z + 1.2,
        activeBounds
      );
      const landY = groundY(boundedLand.x, boundedLand.z);
      const fw = fireworkFx.update(dt, input.camera, {
        x: boundedLand.x,
        y: landY,
        z: boundedLand.z,
      });

      catPos.set(fw.x, fw.y, fw.z);
      currentYaw += fw.spinYawDelta;
      yawPivot.rotation.y = currentYaw;
      yawPivot.visible = fw.catVisible;
      propsBillboard.visible = false;
      noteGroup.visible = false;
      noPhotoSign.visible = false;
      angerVein.visible = false;
      posePivot.rotation.set(0, 0, fw.pitchTilt);
      posePivot.position.y = 0;
      posePivot.scale.set(fw.scaleX, fw.scaleY, 1);

      if (fw.landedThisFrame) {
        smokePopUntilSec = elapsed + 0.7;
        setBubble('อลังการป่ะล่ะทาส!! เหมียว~ 🎆🌸🐱', nowWallMs, 4500, true);
        playCatMeowPopSfx();
      }

      if (tagEl && input.tagLayout) {
        if (!fw.catVisible) {
          input.tagLayout.hideTag(tagEl);
        } else {
          input.tagLayout.submit({
            el: tagEl,
            worldX: catPos.x,
            worldY: catPos.y + 2.1,
            worldZ: catPos.z,
            category: 'player',
            fullWidth: 230,
            compactWidth: 130,
            height: currentBubbleText ? 56 : 26,
            nearWalkerRadius: 28,
            forceExpanded: Boolean(currentBubbleText),
            neverCull: true,
          });
        }
      }
      return;
    }

    // =========================================================================
    // 1. HIGHEST PRIORITY: ANTI-SCREENSHOT TRUE 360° 3D BUTT TURN
    // =========================================================================
    const distToCam = input.camera.position.distanceTo(catPos);
    input.camera.getWorldDirection(_camForward);
    _toCat.set(
      catPos.x - input.camera.position.x,
      catPos.y + 0.65 - input.camera.position.y,
      catPos.z - input.camera.position.z
    );
    const toCatLen = _toCat.length();
    if (toCatLen > 1e-4) _toCat.divideScalar(toCatLen);
    const inViewCone = _camForward.dot(_toCat) > 0.68;

    const isForcedButt = nowWallMs < forcedButtUntilMs || puppetForcedAction === 'butt';
    const zoomTrigger =
      vanishPhase !== 'hidden' &&
      (isForcedButt ||
        (input.cameraMode === 'closeup' && distToCam < 11.0) ||
        (distToCam < 8.5 && inViewCone));

    if (zoomTrigger) {
      if (!isButtLocked) {
        isButtLocked = true;
        buttReleaseAccSec = 0;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.antiPhotoButt), nowWallMs, 4800, false);
        }
      }
      buttReleaseAccSec = 0;
    } else if (isButtLocked) {
      const canRelease =
        !isForcedButt &&
        !(input.cameraMode === 'closeup' && distToCam < 11.0) &&
        (distToCam > 10.2 || !inViewCone);
      if (canRelease) {
        buttReleaseAccSec += dt;
        if (buttReleaseAccSec >= 0.6) {
          isButtLocked = false;
          buttReleaseAccSec = 0;
        }
      }
    }

    // =========================================================================
    // 2. AUTONOMOUS STATE SELECTION
    // =========================================================================
    const ownerOnTrack =
      Boolean(input.ownerIsOnTrack) ||
      isPointInsideTrackRect(input.ownerPos.x, input.ownerPos.z, trackRect, 0.25);

    if (
      input.sabotageEnabled &&
      input.lunchCoins &&
      input.lunchCoins.length > 0 &&
      vanishPhase === 'none' &&
      elapsed >= coinSabotageUntilSec
    ) {
      let nearestCoin: PhatzeCatLunchCoin | null = null;
      let nearestCoinDistSq = 7.5 * 7.5;
      for (const coin of input.lunchCoins) {
        const dx = coin.x - input.ownerPos.x;
        const dz = coin.z - input.ownerPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < nearestCoinDistSq) {
          nearestCoinDistSq = dSq;
          nearestCoin = coin;
        }
      }
      if (nearestCoin) {
        const safeCoin = clampOutsideTrackRect(nearestCoin.x, nearestCoin.z, trackRect, 1.45);
        coinSabotagePos = new THREE.Vector3(safeCoin.x, 0, safeCoin.z);
        coinSabotageUntilSec = elapsed + 5.5;
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(COIN_SABOTAGE_HEADLINE, nowWallMs, 5200, false);
        }
      }
    }

    if (
      vanishPhase === 'none' &&
      !isButtLocked &&
      !ownerOnTrack &&
      elapsed >= nextVanishAtSec &&
      elapsed >= provokeEndsAtSec &&
      elapsed >= coinSabotageUntilSec &&
      !puppetForcedAction
    ) {
      vanishPhase = 'walking_away';
      const ang = rng() * Math.PI * 2;
      const dist = 7.5 + rng() * 4.0;
      const rawX = catPos.x + Math.cos(ang) * dist;
      const rawZ = catPos.z + Math.sin(ang) * dist;
      const safe = clampOutsideTrackRect(rawX, rawZ, trackRect, 1.8);
      const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
      vanishTargetPos.set(bounded.x, 0, bounded.z);
      if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
        setBubble(pickRandomLine(PHATZE_CAT_LINES.vanish), nowWallMs, 4200, false);
      }
    }

    if (
      vanishPhase === 'none' &&
      !isButtLocked &&
      !ownerOnTrack &&
      elapsed >= nextProvokeAtSec &&
      elapsed >= provokeEndsAtSec &&
      elapsed >= coinSabotageUntilSec &&
      !puppetForcedAction
    ) {
      let bestTarget: THREE.Vector3 | null = null;
      let bestName = '';
      let bestPeerId: number | null = null;
      let bestIsGuard = false;
      let bestDistSq = 14.5 * 14.5;

      for (const peer of input.peers) {
        if (isPointInsideTrackRect(peer.position.x, peer.position.z, trackRect, 1.1)) continue;
        const dx = peer.position.x - catPos.x;
        const dz = peer.position.z - catPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1.2 && dSq < bestDistSq) {
          bestDistSq = dSq;
          bestTarget = peer.position;
          bestName = peer.name;
          bestPeerId = peer.id;
          bestIsGuard = false;
        }
      }
      if (input.guardPos && !isPointInsideTrackRect(input.guardPos.x, input.guardPos.z, trackRect, 0.8)) {
        const dx = input.guardPos.x - catPos.x;
        const dz = input.guardPos.z - catPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestTarget = input.guardPos;
          bestName = 'พี่ยาม';
          bestPeerId = null;
          bestIsGuard = true;
        }
      }

      if (bestTarget) {
        provokeTargetPos.copy(bestTarget);
        provokeTargetName = bestName;
        provokeTargetPeerId = bestPeerId;
        provokeTargetIsGuard = bestIsGuard;
        provokeGuardPrankFired = false;
        provokeOrbitEntered = false;
        provokeStartedAtSec = elapsed;
        provokeEndsAtSec = elapsed + 5.8 + rng() * 2.8;
        nextProvokeAtSec = provokeEndsAtSec + 14 + rng() * 11;
        provokeOrbitAngle = Math.atan2(catPos.z - bestTarget.z, catPos.x - bestTarget.x);
        provokeOrbitDir = rng() >= 0.5 ? 1 : -1;

        let line: string;
        if (bestIsGuard) {
          provokeStyle = 'rear_up';
          const guardLines = PHATZE_CAT_LINES.guardPrank;
          line = guardLines[Math.floor(rng() * guardLines.length) % guardLines.length];
        } else {
          const scenario = pickRandomProvokeScenario(rng, lastProvokeScenarioId);
          lastProvokeScenarioId = scenario.id;
          provokeStyle = scenario.style;
          line = scenario.line;
        }
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(line, nowWallMs, 5200, false);
        }
      } else {
        nextProvokeAtSec = elapsed + 8;
      }
    }

    if (vanishPhase === 'hidden') {
      aiState = 'wander_vanish';
      if (elapsed >= vanishReturnsAtSec) {
        vanishPhase = 'none';
        nextVanishAtSec = elapsed + 36 + rng() * 24;
        smokePopUntilSec = elapsed + 0.85;
        const reappearSafe = clampOutsideTrackRect(
          input.ownerPos.x + (rng() > 0.5 ? 2.4 : -2.4),
          input.ownerPos.z + 1.8,
          trackRect,
          1.7
        );
        const reappearBound = clampToIslandBounds(reappearSafe.x, reappearSafe.z, walkBounds);
        catPos.set(reappearBound.x, groundY(reappearBound.x, reappearBound.z), reappearBound.z);
        if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
          setBubble(pickRandomLine(PHATZE_CAT_LINES.returnBack), nowWallMs, 4800, false);
        }
      }
    } else if (isButtLocked) {
      aiState = 'anti_photo_butt';
    } else if (puppetForcedAction === 'refuse' || ownerOnTrack) {
      aiState = 'track_refuse';
      if (!currentBubbleText && elapsed >= nextIdleChatterAtSec) {
        nextIdleChatterAtSec = elapsed + 8 + rng() * 5;
        setBubble(pickRandomLine(PHATZE_CAT_LINES.trackRefuse), nowWallMs, 4600, false);
      }
    } else if (input.ownerIsSoakingOnsen) {
      aiState = 'onsen_edge';
      if (!currentBubbleText && elapsed >= nextIdleChatterAtSec) {
        nextIdleChatterAtSec = elapsed + 9 + rng() * 5;
        setBubble(pickRandomLine(PHATZE_CAT_LINES.onsenEdge), nowWallMs, 4600, false);
      }
    } else if (puppetForcedAction === 'sabotage' || elapsed < coinSabotageUntilSec) {
      aiState = 'coin_sabotage';
    } else if (vanishPhase === 'walking_away') {
      aiState = 'wander_vanish';
    } else if (puppetForcedAction === 'provoke' || elapsed < provokeEndsAtSec) {
      aiState = 'provoke_fight';
    } else {
      aiState = idleStillSec > 3.2 ? 'sit_idle' : 'swagger_follow';
    }

    // =========================================================================
    // 3. MOVEMENT & TRUE 3D ORIENTATION (+X FORWARD!)
    // =========================================================================
    let isMoving = false;
    let moveSpeed = 3.2;

    if (aiState === 'wander_vanish' && vanishPhase === 'hidden') {
      yawPivot.visible = false;
      propsBillboard.visible = false;
      noteGroup.visible = true;
      noteGroup.lookAt(input.camera.position.x, noteGroup.position.y + catPos.y, input.camera.position.z);
    } else {
      yawPivot.visible = true;
      propsBillboard.visible = true;
      noteGroup.visible = false;

      if (aiState === 'anti_photo_butt') {
        isMoving = false;
        // True 3D 180° Butt Turn! Local +X is head, so local -X (butt + tail) points dead-center at camera!
        const angleToCam = Math.atan2(
          -(input.camera.position.z - catPos.z),
          input.camera.position.x - catPos.x
        );
        targetYaw = angleToCam + Math.PI;
      } else if (aiState === 'track_refuse') {
        const edgeSafe = clampOutsideTrackRect(
          input.ownerPos.x,
          catPos.z >= (trackRect.minZ + trackRect.maxZ) * 0.5
            ? trackRect.maxZ + 1.85
            : trackRect.minZ - 1.85,
          trackRect,
          1.7
        );
        const bounded = clampToIslandBounds(edgeSafe.x, edgeSafe.z, walkBounds);
        _desiredPos.set(bounded.x, 0, bounded.z);
        const d = Math.hypot(_desiredPos.x - catPos.x, _desiredPos.z - catPos.z);
        if (d > 1.2) {
          isMoving = true;
          moveSpeed = 3.4;
        } else {
          targetYaw = Math.atan2(-(input.ownerPos.z - catPos.z), input.ownerPos.x - catPos.x);
        }
      } else if (aiState === 'onsen_edge') {
        const dx = catPos.x - input.ownerPos.x;
        const dz = catPos.z - input.ownerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.6 || dist > 4.2) {
          const dirX = dist > 0.01 ? dx / dist : 0.7;
          const dirZ = dist > 0.01 ? dz / dist : 0.7;
          const safe = clampOutsideTrackRect(
            input.ownerPos.x + dirX * 3.2,
            input.ownerPos.z + dirZ * 3.2,
            trackRect,
            1.65
          );
          const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
          _desiredPos.set(bounded.x, 0, bounded.z);
          isMoving = Math.hypot(_desiredPos.x - catPos.x, _desiredPos.z - catPos.z) > 0.35;
          moveSpeed = 2.6;
        } else {
          targetYaw = Math.atan2(-(input.ownerPos.z - catPos.z), input.ownerPos.x - catPos.x);
        }
      } else if (aiState === 'coin_sabotage') {
        if (coinSabotagePos) {
          _desiredPos.copy(coinSabotagePos);
        } else {
          const safe = clampOutsideTrackRect(
            input.ownerPos.x + 1.4,
            input.ownerPos.z + 1.1,
            trackRect,
            1.65
          );
          const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
          _desiredPos.set(bounded.x, 0, bounded.z);
        }
        const d = Math.hypot(_desiredPos.x - catPos.x, _desiredPos.z - catPos.z);
        if (d > 0.45) {
          isMoving = true;
          moveSpeed = 5.4;
        } else {
          targetYaw = Math.atan2(-(input.ownerPos.z - catPos.z), input.ownerPos.x - catPos.x);
        }
      } else if (aiState === 'wander_vanish' && vanishPhase === 'walking_away') {
        _desiredPos.copy(vanishTargetPos);
        const d = Math.hypot(_desiredPos.x - catPos.x, _desiredPos.z - catPos.z);
        if (d > 0.6) {
          isMoving = true;
          moveSpeed = 3.8;
        } else {
          vanishPhase = 'hidden';
          vanishReturnsAtSec = elapsed + 10 + rng() * 8;
          smokePopUntilSec = elapsed + 0.95;
        }
      } else if (aiState === 'provoke_fight') {
        if (provokeTargetIsGuard && input.guardPos) {
          provokeTargetPos.copy(input.guardPos);
        } else if (provokeTargetPeerId !== null) {
          const livePeer = input.peers.find((p) => p.id === provokeTargetPeerId);
          if (livePeer) provokeTargetPos.copy(livePeer.position);
        } else if (input.ownerPos) {
          provokeTargetPos.copy(input.ownerPos);
        }

        const dx = catPos.x - provokeTargetPos.x;
        const dz = catPos.z - provokeTargetPos.z;
        const dist = Math.hypot(dx, dz);
        const angleToTarget = Math.atan2(
          -(provokeTargetPos.z - catPos.z),
          provokeTargetPos.x - catPos.x
        );

        if (provokeTargetIsGuard) {
          if (
            dist <= 2.55 &&
            !provokeGuardPrankFired &&
            nowWallMs >= nextGuardPrankAllowedMs
          ) {
            provokeGuardPrankFired = true;
            nextGuardPrankAllowedMs = nowWallMs + SPECIAL_CAT_GUARD_PRANK_COOLDOWN_MS;
            puppetBounceUntilSec = elapsed + 0.6;
            playCatMeowPopSfx();
            input.onGuardProvokeHit?.({
              guardPos: provokeTargetPos.clone(),
              nowWallMs,
            });
          }
          if (dist > 2.05) {
            const dirX = dist > 0.01 ? dx / dist : 1;
            const dirZ = dist > 0.01 ? dz / dist : 0;
            const safe = clampOutsideTrackRect(
              provokeTargetPos.x + dirX * 1.75,
              provokeTargetPos.z + dirZ * 1.75,
              trackRect,
              1.65
            );
            const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
            _desiredPos.set(bounded.x, 0, bounded.z);
            isMoving = true;
            moveSpeed = 4.5;
          } else {
            targetYaw = angleToTarget;
          }
        } else {
          const provokeDur = Math.max(0.5, provokeEndsAtSec - provokeStartedAtSec);
          const provokeProg = Math.max(0, Math.min(1, (elapsed - provokeStartedAtSec) / provokeDur));

          if (provokeStyle === 'orbit_circle') {
            if (provokeProg < 0.72) {
              if (!provokeOrbitEntered && dist > 2.6) {
                const dirX = dist > 0.01 ? dx / dist : 1;
                const dirZ = dist > 0.01 ? dz / dist : 0;
                const safe = clampOutsideTrackRect(
                  provokeTargetPos.x + dirX * 1.95,
                  provokeTargetPos.z + dirZ * 1.95,
                  trackRect,
                  1.65
                );
                const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
                _desiredPos.set(bounded.x, 0, bounded.z);
                isMoving = true;
                moveSpeed = 4.7;
              } else {
                if (!provokeOrbitEntered) {
                  provokeOrbitEntered = true;
                  provokeOrbitAngle = Math.atan2(
                    catPos.z - provokeTargetPos.z,
                    catPos.x - provokeTargetPos.x
                  );
                }
                const orbitRadius = 1.95;
                const nextAngle = provokeOrbitAngle + provokeOrbitDir * 3.15 * dt;
                const orbX = provokeTargetPos.x + Math.cos(nextAngle) * orbitRadius;
                const orbZ = provokeTargetPos.z + Math.sin(nextAngle) * orbitRadius;
                const safe = clampOutsideTrackRect(orbX, orbZ, trackRect, 1.65);
                const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
                const blockedByEdge =
                  safe.clamped ||
                  Math.abs(bounded.x - safe.x) > 0.01 ||
                  Math.abs(bounded.z - safe.z) > 0.01;
                if (blockedByEdge && Math.hypot(bounded.x - catPos.x, bounded.z - catPos.z) < 0.12) {
                  // Reverse sweep cleanly along the safe side instead of stalling against track/border
                  provokeOrbitDir *= -1;
                  provokeOrbitAngle =
                    Math.atan2(catPos.z - provokeTargetPos.z, catPos.x - provokeTargetPos.x) +
                    provokeOrbitDir * 3.15 * dt;
                  const altX = provokeTargetPos.x + Math.cos(provokeOrbitAngle) * orbitRadius;
                  const altZ = provokeTargetPos.z + Math.sin(provokeOrbitAngle) * orbitRadius;
                  const altSafe = clampOutsideTrackRect(altX, altZ, trackRect, 1.65);
                  const altBound = clampToIslandBounds(altSafe.x, altSafe.z, walkBounds);
                  _desiredPos.set(altBound.x, 0, altBound.z);
                } else {
                  provokeOrbitAngle = nextAngle;
                  _desiredPos.set(bounded.x, 0, bounded.z);
                }
                isMoving = Math.hypot(_desiredPos.x - catPos.x, _desiredPos.z - catPos.z) > 0.04;
                moveSpeed = 5.2;
              }
            } else {
              // Cheeky finale: brake and point butt at peer!
              isMoving = false;
              targetYaw = angleToTarget + Math.PI;
            }
          } else if (dist > 2.05) {
            const dirX = dist > 0.01 ? dx / dist : 1;
            const dirZ = dist > 0.01 ? dz / dist : 0;
            const safe = clampOutsideTrackRect(
              provokeTargetPos.x + dirX * 1.75,
              provokeTargetPos.z + dirZ * 1.75,
              trackRect,
              1.65
            );
            const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
            _desiredPos.set(bounded.x, 0, bounded.z);
            isMoving = true;
            moveSpeed = 4.2;
          } else {
            // Snob style turns 180° to show butt to the peer; others face the peer
            targetYaw = provokeStyle === 'snob_butt' ? angleToTarget + Math.PI : angleToTarget;
          }
        }
      } else if (vanishPhase !== 'hidden' && nowWallMs < tripWalkUntilMs) {
        // Zoom tightly around owner's feet like a mischievous cat tripping their ankles!
        const ang = elapsed * 5.6;
        const weaveR = 1.45 + Math.sin(elapsed * 9) * 0.22;
        const rawX = input.ownerPos.x + Math.cos(ang) * weaveR;
        const rawZ = input.ownerPos.z + Math.sin(ang) * weaveR;
        const safe = clampOutsideTrackRect(rawX, rawZ, trackRect, 1.55);
        const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
        _desiredPos.set(bounded.x, 0, bounded.z);
        isMoving = true;
        moveSpeed = 7.2;
      } else if (vanishPhase !== 'hidden' && nowWallMs < leashPullUntilMs) {
        // Plant feet and face owner while tugging the 3D pink leash!
        targetYaw = Math.atan2(-(input.ownerPos.z - catPos.z), input.ownerPos.x - catPos.x);
      } else {
        const dx = input.ownerPos.x - catPos.x;
        const dz = input.ownerPos.z - catPos.z;
        const ownerDist = Math.hypot(dx, dz);

        if (ownerDist > 24.0) {
          const warpSafe = input.ignoreTrackRect
            ? { x: input.ownerPos.x + 2.0, z: input.ownerPos.z + 1.5 }
            : clampOutsideTrackRect(
                input.ownerPos.x + 2.0,
                input.ownerPos.z + 1.5,
                trackRect,
                1.7
              );
          const warpBound = clampToIslandBounds(warpSafe.x, warpSafe.z, activeBounds);
          catPos.set(warpBound.x, groundY(warpBound.x, warpBound.z), warpBound.z);
          smokePopUntilSec = elapsed + 0.85;
          if (!isPuppetBubble || nowWallMs >= bubbleExpiresAtMs) {
            setBubble(PHATZE_CAT_LINES.catchup[2], nowWallMs, 4200, false);
          }
          idleStillSec = 0;
        } else if (ownerDist > 2.65) {
          const rawFx = input.ownerPos.x - (dx / Math.max(0.01, ownerDist)) * 1.75;
          const rawFz = input.ownerPos.z - (dz / Math.max(0.01, ownerDist)) * 1.75;
          const safe = input.ignoreTrackRect
            ? { x: rawFx, z: rawFz }
            : clampOutsideTrackRect(rawFx, rawFz, trackRect, 1.65);
          const bounded = clampToIslandBounds(safe.x, safe.z, activeBounds);
          _desiredPos.set(bounded.x, 0, bounded.z);
          isMoving = true;
          moveSpeed = ownerDist > 10.0 ? 5.6 : 3.25;
          idleStillSec = 0;

          if (ownerDist > 10.0 && !currentBubbleText && elapsed >= nextIdleChatterAtSec) {
            nextIdleChatterAtSec = elapsed + 7 + rng() * 4;
            setBubble(pickRandomLine(PHATZE_CAT_LINES.catchup), nowWallMs, 3800, false);
          }
        } else {
          idleStillSec += dt;
          targetYaw = Math.atan2(-(input.ownerPos.z - catPos.z), input.ownerPos.x - catPos.x);
          if (!currentBubbleText && elapsed >= nextIdleChatterAtSec) {
            nextIdleChatterAtSec = elapsed + 11 + rng() * 9;
            setBubble(pickRandomLine(PHATZE_CAT_LINES.swagger), nowWallMs, 4200, false);
          }
        }
      }

      if (isMoving) {
        const dx = _desiredPos.x - catPos.x;
        const dz = _desiredPos.z - catPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.02) {
          const step = Math.min(dist, moveSpeed * dt);
          const rawX = catPos.x + (dx / dist) * step;
          const rawZ = catPos.z + (dz / dist) * step;
          const noTrack = clampOutsideTrackRect(rawX, rawZ, trackRect, 1.55);
          const bounded = clampToIslandBounds(noTrack.x, noTrack.z, walkBounds);
          const movedX = bounded.x - catPos.x;
          const movedZ = bounded.z - catPos.z;
          if (Math.hypot(movedX, movedZ) > 0.004) {
            targetYaw = Math.atan2(-movedZ, movedX);
          }
          catPos.set(bounded.x, groundY(bounded.x, bounded.z), bounded.z);
        }
      } else {
        const noTrack = clampOutsideTrackRect(catPos.x, catPos.z, trackRect, 1.55);
        catPos.set(noTrack.x, groundY(noTrack.x, noTrack.z), noTrack.z);
      }

      // Snappy yaw turning (extra fast for anti-photo butt turn!)
      const turnRate = aiState === 'anti_photo_butt' ? 18 : 9.5;
      currentYaw = lerpAngleRad(currentYaw, targetYaw, 1 - Math.exp(-turnRate * dt));
      yawPivot.rotation.y = currentYaw;
    }

    // =========================================================================
    // 4. OPTION 1 TRUE 3D GACHA CAT POSES & ANIMATIONS
    // =========================================================================
    const dxCam = input.camera.position.x - catPos.x;
    const dzCam = input.camera.position.z - catPos.z;
    propsBillboard.rotation.y = Math.atan2(dxCam, dzCam);

    let extraJumpY = 0;
    if (elapsed < puppetBounceUntilSec) {
      const rem = puppetBounceUntilSec - elapsed;
      extraJumpY = Math.abs(Math.sin(rem * 14)) * 0.34;
    } else if (elapsed < stealthFlingUntilSec) {
      extraJumpY = Math.sin((stealthFlingUntilSec - elapsed) * 18) * 0.08;
    }

    let desiredPoseX = 0;
    let desiredPoseZ = 0;
    let desiredPoseY = extraJumpY;
    let desiredScaleX = 1;
    let desiredScaleY = 1;

    if (aiState === 'anti_photo_butt') {
      poseKind = 'butt';
      // Cheeky 3D butt wiggle + raised tail + No-Photo sign!
      desiredPoseX = Math.sin(elapsed * 16) * 0.14;
      desiredPoseZ = -0.14 + Math.cos(elapsed * 16) * 0.06; // Tilt rump slightly up toward camera!
      desiredPoseY = 0.04 + extraJumpY;
      noPhotoSign.visible = true;
      noPhotoSign.rotation.z = -0.14 + Math.sin(elapsed * 9) * 0.14;
      angerVein.visible = false;
      if (petParts) {
        petParts.tailMesh.rotation.z = 0.22 + Math.sin(elapsed * 18) * 0.22;
        petParts.tailMesh.rotation.y = Math.sin(elapsed * 18) * 0.65;
      }
    } else if ((aiState === 'track_refuse' || aiState === 'onsen_edge') && !isMoving) {
      poseKind = 'lounge';
      // Lazy sideways flop outside the track / onsen!
      desiredPoseX = 1.15;
      desiredPoseZ = 0.05;
      desiredPoseY = 0.26 + extraJumpY;
      const breathe = Math.sin(elapsed * 2.5) * 0.04;
      desiredScaleX = 1 + breathe;
      desiredScaleY = 1 - breathe * 0.6;
      noPhotoSign.visible = false;
      angerVein.visible = false;
      if (petParts) {
        petParts.tailMesh.rotation.z = 0.68;
        petParts.tailMesh.rotation.y = Math.sin(elapsed * 3.2) * 0.25;
      }
    } else if (
      aiState === 'provoke_fight' &&
      provokeStyle === 'orbit_circle' &&
      provokeOrbitEntered &&
      isMoving
    ) {
      poseKind = 'orbit_circle';
      // Zoomies circle-orbit around peer with playful bank lean!
      desiredPoseY = Math.abs(Math.sin(elapsed * 15)) * 0.22 + extraJumpY;
      desiredPoseX = provokeOrbitDir * 0.24;
      desiredPoseZ = Math.cos(elapsed * 15) * 0.08;
      noPhotoSign.visible = false;
      angerVein.visible = false;
      if (petParts) {
        petParts.tailMesh.rotation.z = 0.45;
        petParts.tailMesh.rotation.y = Math.sin(elapsed * 18) * 0.6;
      }
    } else if (
      aiState === 'provoke_fight' &&
      !isMoving &&
      !provokeTargetIsGuard &&
      (provokeStyle === 'snob_butt' || provokeStyle === 'orbit_circle')
    ) {
      poseKind = 'snob_butt';
      // Cheeky snob butt-wiggle facing away from peer!
      desiredPoseX = Math.sin(elapsed * 15) * 0.14;
      desiredPoseZ = -0.14 + Math.cos(elapsed * 15) * 0.06;
      desiredPoseY = 0.04 + extraJumpY;
      noPhotoSign.visible = false;
      angerVein.visible = false;
      if (petParts) {
        petParts.tailMesh.rotation.z = 0.24 + Math.sin(elapsed * 17) * 0.2;
        petParts.tailMesh.rotation.y = Math.sin(elapsed * 17) * 0.62;
      }
    } else if (
      aiState === 'provoke_fight' &&
      !isMoving &&
      !provokeTargetIsGuard &&
      provokeStyle === 'taunt_bounce'
    ) {
      poseKind = 'taunt_bounce';
      // Bouncy food-tempting shimmy hop!
      desiredPoseY = Math.abs(Math.sin(elapsed * 11)) * 0.26 + extraJumpY;
      desiredPoseX = Math.sin(elapsed * 11) * 0.2;
      desiredPoseZ = 0.22 + Math.cos(elapsed * 11) * 0.1;
      noPhotoSign.visible = false;
      angerVein.visible = false;
      if (petParts) {
        petParts.tailMesh.rotation.z = 0.52;
        petParts.tailMesh.rotation.y = Math.sin(elapsed * 15) * 0.55;
      }
    } else if ((aiState === 'provoke_fight' || aiState === 'coin_sabotage') && !isMoving) {
      poseKind = 'rear_up';
      // Option 1 highlight: Rear up on 2 hind legs like a feisty sassy cat!
      const jab = Math.abs(Math.sin(elapsed * 9.0)) * 0.16;
      desiredPoseZ = 0.62 + Math.sin(elapsed * 9.0) * 0.12;
      desiredPoseX = Math.sin(elapsed * 9.0) * 0.1;
      desiredPoseY = 0.26 + jab + extraJumpY;
      noPhotoSign.visible = false;
      angerVein.visible = true;
      angerVein.scale.setScalar(0.88 + Math.sin(elapsed * 12) * 0.18);
      if (petParts) {
        petParts.tailMesh.rotation.z = 0.55;
        petParts.tailMesh.rotation.y = Math.sin(elapsed * 16) * 0.55;
      }
    } else if (isMoving) {
      poseKind = 'walk';
      // Cute bouncy 4-leg Gacha walk!
      const wFreq = moveSpeed > 4.5 ? 14 : 10.2;
      desiredPoseY = Math.abs(Math.sin(elapsed * wFreq)) * 0.18 + extraJumpY;
      desiredPoseX = Math.sin(elapsed * wFreq) * 0.09;
      desiredPoseZ = Math.cos(elapsed * wFreq) * 0.06;
      noPhotoSign.visible = false;
      angerVein.visible =
        aiState === 'coin_sabotage' ||
        (aiState === 'provoke_fight' && (provokeTargetIsGuard || provokeStyle === 'rear_up'));
      if (petParts) {
        petParts.tailMesh.rotation.z = 0.62;
        petParts.tailMesh.rotation.y = Math.sin(elapsed * 14) * 0.5;
      }
    } else {
      poseKind = 'idle';
      const breathe = Math.sin(elapsed * 3.0) * 0.03;
      desiredPoseY = extraJumpY;
      desiredScaleX = 1 + breathe;
      desiredScaleY = 1 - breathe * 0.6;
      noPhotoSign.visible = false;
      angerVein.visible = false;
      if (petParts) {
        petParts.tailMesh.rotation.z = 0.62;
        petParts.tailMesh.rotation.y = Math.sin(elapsed * 8) * 0.36;
      }
    }

    const poseAlpha = 1 - Math.exp(-12 * dt);
    posePivot.rotation.x += (desiredPoseX - posePivot.rotation.x) * poseAlpha;
    posePivot.rotation.z += (desiredPoseZ - posePivot.rotation.z) * poseAlpha;
    posePivot.position.y += (desiredPoseY - posePivot.position.y) * poseAlpha;
    posePivot.scale.set(desiredScaleX, desiredScaleY, 1);

    // =========================================================================
    // 5. GIANT KAIJU CAT SCALING (`giant`) & 3D SHADOW CLONES (`clone`)
    // =========================================================================
    const isGiantActive = vanishPhase !== 'hidden' && nowWallMs < giantUntilMs;
    const targetSizeMult = isGiantActive ? 2.75 : 1.0;
    const sizeAlpha = 1 - Math.exp(-8.5 * dt);
    currentSizeMult += (targetSizeMult - currentSizeMult) * sizeAlpha;
    if (Math.abs(currentSizeMult - targetSizeMult) < 0.004) {
      currentSizeMult = targetSizeMult;
    }
    const giantWobble = isGiantActive ? 1 + Math.sin(elapsed * 7.5) * 0.035 : 1;
    yawPivot.scale.set(
      currentSizeMult * giantWobble,
      currentSizeMult / Math.sqrt(giantWobble),
      currentSizeMult * giantWobble
    );
    propsBillboard.scale.setScalar(0.85 + currentSizeMult * 0.28);

    // Authentic Gacha Sakura FX (aura ring, petals, golden sparkles, spinning lucky heart!)
    if (petParts && yawPivot.visible) {
      petParts.animateFx?.(elapsed, 0);
    }

    // Ninja Smoke Puff animation
    if (elapsed < smokePopUntilSec) {
      smokeGroup.visible = true;
      const prog = Math.max(0, Math.min(1, 1 - (smokePopUntilSec - elapsed) / 0.95));
      smokeGroup.scale.setScalar((0.45 + prog * 1.15) * (0.65 + currentSizeMult * 0.35));
      smokeGroup.rotation.y = elapsed * 2.5;
      for (let i = 0; i < smokePuffs.length; i++) {
        smokePuffs[i].position.y = 0.45 + (i % 3) * 0.24 + prog * 0.38;
      }
    } else {
      smokeGroup.visible = false;
    }

    // Shadow Clone Jutsu (3 extra 3D calico cats orbiting the owner -> 4 cats total!)
    const isCloneActive = vanishPhase !== 'hidden' && nowWallMs < cloneUntilMs;
    if (isCloneActive && shadowClones.length === 0) {
      ensureShadowClones();
    }
    if (isCloneActive && !wasCloneActive) {
      cloneSmokeUntilSec = Math.max(cloneSmokeUntilSec, elapsed + 0.95);
      for (let i = 0; i < shadowClones.length; i++) {
        const clone = shadowClones[i];
        const ang = clone.orbitOffsetRad + elapsed * 1.65;
        const spawnRawX = catPos.x + Math.cos(ang) * 0.9;
        const spawnRawZ = catPos.z + Math.sin(ang) * 0.9;
        const safe = clampOutsideTrackRect(spawnRawX, spawnRawZ, trackRect, 1.55);
        const bounded = clampToIslandBounds(safe.x, safe.z, walkBounds);
        clone.group.position.set(bounded.x, groundY(bounded.x, bounded.z), bounded.z);
        clone.popScale = 0.12;
      }
    } else if (!isCloneActive && wasCloneActive) {
      cloneSmokeUntilSec = Math.max(cloneSmokeUntilSec, elapsed + 0.9);
    }
    wasCloneActive = isCloneActive;

    if (shadowClones.length > 0 && (isCloneActive || elapsed < cloneSmokeUntilSec)) {
      clonesRoot.visible = true;
      const orbitRadius = 2.65 + (currentSizeMult - 1) * 0.65;
      const cloneTargetScale = 0.95 * (0.45 + 0.55 * currentSizeMult);
      const clonePosAlpha = 1 - Math.exp(-6.5 * dt);
      const cloneScaleAlpha = 1 - Math.exp(-10 * dt);
      const smokeActive = elapsed < cloneSmokeUntilSec;
      const smokeProg = smokeActive
        ? Math.max(0, Math.min(1, 1 - (cloneSmokeUntilSec - elapsed) / 0.95))
        : 0;

      for (let i = 0; i < shadowClones.length; i++) {
        const clone = shadowClones[i];
        clone.yawPivot.visible = isCloneActive;

        if (isCloneActive) {
          const ang = clone.orbitOffsetRad + elapsed * 1.65;
          const rawX = input.ownerPos.x + Math.cos(ang) * orbitRadius;
          const rawZ = input.ownerPos.z + Math.sin(ang) * orbitRadius;
          const noTrack = clampOutsideTrackRect(rawX, rawZ, trackRect, 1.55);
          const bounded = clampToIslandBounds(noTrack.x, noTrack.z, walkBounds);
          const prevX = clone.group.position.x;
          const prevZ = clone.group.position.z;
          const nextX = prevX + (bounded.x - prevX) * clonePosAlpha;
          const nextZ = prevZ + (bounded.z - prevZ) * clonePosAlpha;
          clone.group.position.set(nextX, groundY(nextX, nextZ), nextZ);

          clone.popScale += (cloneTargetScale - clone.popScale) * cloneScaleAlpha;
          clone.yawPivot.scale.setScalar(clone.popScale);

          let cTargetYaw = clone.yaw;
          const phase = elapsed * 11 + i * 2.1;
          if (isButtLocked) {
            // All 4 cats turn their 3D butts toward the camera together!
            const toCamYaw = Math.atan2(
              -(input.camera.position.z - nextZ),
              input.camera.position.x - nextX
            );
            cTargetYaw = toCamYaw + Math.PI;
            clone.posePivot.rotation.x = Math.sin(elapsed * 16 + i) * 0.14;
            clone.posePivot.rotation.z = -0.14 + Math.cos(elapsed * 16 + i) * 0.06;
            clone.posePivot.position.y = 0.04;
            if (clone.petParts) {
              clone.petParts.tailMesh.rotation.z = 0.22 + Math.sin(elapsed * 18 + i) * 0.22;
              clone.petParts.tailMesh.rotation.y = Math.sin(elapsed * 18 + i) * 0.65;
            }
          } else if (aiState === 'provoke_fight' || aiState === 'coin_sabotage') {
            cTargetYaw = Math.atan2(-(input.ownerPos.z - nextZ), input.ownerPos.x - nextX);
            clone.posePivot.rotation.z = 0.6 + Math.sin(elapsed * 9 + i) * 0.12;
            clone.posePivot.rotation.x = Math.sin(elapsed * 9 + i) * 0.1;
            clone.posePivot.position.y = 0.24 + Math.abs(Math.sin(elapsed * 9 + i)) * 0.14;
            if (clone.petParts) {
              clone.petParts.tailMesh.rotation.z = 0.55;
              clone.petParts.tailMesh.rotation.y = Math.sin(elapsed * 16 + i) * 0.55;
            }
          } else {
            const mvX = nextX - prevX;
            const mvZ = nextZ - prevZ;
            if (Math.hypot(mvX, mvZ) > 0.004) {
              cTargetYaw = Math.atan2(-mvZ, mvX);
            }
            clone.posePivot.position.y = Math.abs(Math.sin(phase)) * 0.2;
            clone.posePivot.rotation.x = Math.sin(phase) * 0.1;
            clone.posePivot.rotation.z = Math.cos(phase) * 0.07;
            if (clone.petParts) {
              clone.petParts.tailMesh.rotation.z = 0.62;
              clone.petParts.tailMesh.rotation.y = Math.sin(elapsed * 14 + i) * 0.52;
            }
          }
          clone.yaw = lerpAngleRad(clone.yaw, cTargetYaw, 1 - Math.exp(-12 * dt));
          clone.yawPivot.rotation.y = clone.yaw;
          clone.petParts?.animateFx?.(elapsed + i * 0.7, 0);
        }

        if (smokeActive) {
          clone.smokeGroup.visible = true;
          clone.smokeGroup.scale.setScalar(0.4 + smokeProg * 1.05);
          clone.smokeGroup.rotation.y = elapsed * 2.8 + i;
          for (let j = 0; j < clone.smokePuffs.length; j++) {
            clone.smokePuffs[j].position.y = 0.4 + (j % 3) * 0.22 + smokeProg * 0.35;
          }
        } else {
          clone.smokeGroup.visible = false;
        }
      }
    } else {
      clonesRoot.visible = false;
    }

    // 3D Pink Leash connecting cat chest to owner waist during `leash_pull`
    const isLeashActive = vanishPhase !== 'hidden' && nowWallMs < leashPullUntilMs;
    if (isLeashActive) {
      _leashStart.set(catPos.x, catPos.y + 0.55 * currentSizeMult, catPos.z);
      _leashEnd.set(input.ownerPos.x, input.ownerPos.y + 0.9, input.ownerPos.z);
      _leashDir.subVectors(_leashEnd, _leashStart);
      const leashLen = _leashDir.length();
      if (leashLen > 0.12) {
        leashGroup.visible = true;
        leashGroup.position.copy(_leashStart).addScaledVector(_leashDir, 0.5);
        _leashDir.divideScalar(leashLen);
        leashGroup.quaternion.setFromUnitVectors(_upAxis, _leashDir);
        const pulse = 1 + Math.sin(elapsed * 20) * 0.2;
        leashGroup.scale.set(pulse, leashLen, pulse);
      } else {
        leashGroup.visible = false;
      }
    } else {
      leashGroup.visible = false;
    }

    // Extra bounce while hijacking camera so cat looks extra cheeky
    if (vanishPhase !== 'hidden' && nowWallMs < hijackCamUntilMs) {
      posePivot.position.y += Math.abs(Math.sin(elapsed * 12)) * 0.08;
    }

    if (tagEl && input.tagLayout) {
      if (vanishPhase === 'hidden' && !currentBubbleText) {
        input.tagLayout.hideTag(tagEl);
      } else {
        const baseTagHeight = poseKind === 'lounge' ? 1.45 : poseKind === 'rear_up' ? 2.15 : 1.85;
        const tagHeight = baseTagHeight * (0.35 + 0.65 * currentSizeMult);
        if (badgePillEl) {
          badgePillEl.style.display = vanishPhase === 'hidden' ? 'none' : '';
        }
        input.tagLayout.submit({
          el: tagEl,
          worldX: catPos.x,
          worldY: catPos.y + tagHeight,
          worldZ: catPos.z,
          category: 'player',
          fullWidth: isPuppetBubble ? 240 : 185,
          compactWidth: 120,
          height: currentBubbleText ? 56 : 26,
          nearWalkerRadius: 24,
          forceExpanded: Boolean(currentBubbleText || isButtLocked),
          neverCull: true,
        });
      }
    }
  };

  const getDebugState = (): PhatzeCatDebugState => ({
    active: rootGroup.visible,
    aiState,
    poseKind,
    provokeStyle: aiState === 'provoke_fight' ? provokeStyle : '',
    provokeTargetIsGuard: aiState === 'provoke_fight' ? provokeTargetIsGuard : false,
    yawRad: currentYaw,
    isVisible: rootGroup.visible && yawPivot.visible,
    isVanished: vanishPhase === 'hidden',
    isButtLocked,
    isGiant: vanishPhase !== 'hidden' && lastNowWallMs < giantUntilMs,
    scaleMult: currentSizeMult,
    activeCloneCount: wasCloneActive ? shadowClones.length : 0,
    leashVisible: leashGroup.visible,
    activePrank: lastNowWallMs < puppetForcedActionUntilMs ? puppetForcedAction : '',
    bubbleText: currentBubbleText,
    isPuppetBubble,
    position: {
      x: rootGroup.position.x,
      y: rootGroup.position.y,
      z: rootGroup.position.z,
    },
  });

  const dispose = () => {
    if (petParts) petParts.petGroup.userData.disposed = true;
    for (const clone of shadowClones) {
      if (clone.petParts) clone.petParts.petGroup.userData.disposed = true;
    }
    scene.remove(rootGroup);
    disposeObject3D(rootGroup);
    scene.remove(clonesRoot);
    disposeObject3D(clonesRoot);
    scene.remove(leashGroup);
    disposeObject3D(leashGroup);
    fireworkFx.dispose();
    if (tagEl) {
      tagEl.remove();
      tagEl = null;
    }
  };

  return {
    rootGroup,
    update,
    applyPuppetCommand,
    notifyScreenshotAttempt,
    triggerCoinSabotageVisual,
    triggerStealthCoinFlingVisual,
    getWorldPosition,
    handleClick,
    getDebugState,
    dispose,
  };
}

// =============================================================================
// 3D STEALTH SCATTERED COINS CONTROLLER (Identical visual to Lunch Rush coins!)
// =============================================================================

interface LiveSpecialCoinNode {
  coin: SpecialCatDroppedCoin;
  group: THREE.Group;
  spinner: THREE.Group;
  spawnAnimStartMs: number;
  claiming: boolean;
}

const COIN_TOSS_DURATION_MS = 560;

export function createSpecialCatCoinsController(
  scene: THREE.Scene,
  sampleGroundY: (x: number, z: number) => number = () => 0.2
): SpecialCatCoinsController {
  const container = new THREE.Group();
  scene.add(container);

  // Shared golden coin materials matching Lunch Rush `beachCoins` identically!
  const goldCoinMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.32,
    metalness: 0.84,
    roughness: 0.2,
  });
  const goldRimMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.35,
    metalness: 0.88,
    roughness: 0.16,
  });
  const glowRingMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const discGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.12, 24);
  const rimGeo = new THREE.TorusGeometry(0.48, 0.055, 10, 24);
  const starGeo = new THREE.OctahedronGeometry(0.2, 0);
  const ringGeo = new THREE.RingGeometry(0.35, 0.68, 24);

  const nodes = new Map<string, LiveSpecialCoinNode>();

  const createCoinNode = (coin: SpecialCatDroppedCoin, nowWallMs: number): LiveSpecialCoinNode => {
    const group = new THREE.Group();
    const spinner = new THREE.Group();

    const disc = new THREE.Mesh(discGeo, goldCoinMat);
    disc.rotation.x = Math.PI / 2;
    disc.castShadow = true;

    const rim = new THREE.Mesh(rimGeo, goldRimMat);

    const starFront = new THREE.Mesh(starGeo, goldRimMat);
    starFront.scale.set(1, 1, 0.45);
    starFront.position.z = 0.06;

    const starBack = new THREE.Mesh(starGeo, goldRimMat);
    starBack.scale.set(1, 1, 0.45);
    starBack.position.z = -0.06;

    spinner.add(disc, rim, starFront, starBack);

    const groundGlow = new THREE.Mesh(ringGeo, glowRingMat);
    groundGlow.rotation.x = -Math.PI / 2;
    groundGlow.position.y = -0.56;

    group.add(spinner, groundGlow);
    group.traverse((ch) => {
      ch.userData.specialCatCoinToken = coin.token;
    });

    const isFresh = nowWallMs - coin.createdAt < 2500;
    const landY = sampleGroundY(coin.x, coin.z) + 0.58;
    group.position.set(isFresh ? coin.fromX : coin.x, landY, isFresh ? coin.fromZ : coin.z);
    container.add(group);

    return {
      coin,
      group,
      spinner,
      spawnAnimStartMs: isFresh ? nowWallMs : nowWallMs - COIN_TOSS_DURATION_MS - 100,
      claiming: false,
    };
  };

  const removeCoin = (token: string) => {
    const existing = nodes.get(token);
    if (!existing) return;
    container.remove(existing.group);
    nodes.delete(token);
  };

  const addCoin = (coin: SpecialCatDroppedCoin, nowWallMs: number = Date.now()) => {
    if (nodes.has(coin.token)) return;
    if (coin.expiresAt <= nowWallMs) return;
    nodes.set(coin.token, createCoinNode(coin, nowWallMs));
  };

  const syncCoins = (coins: readonly SpecialCatDroppedCoin[], nowWallMs: number = Date.now()) => {
    const validTokens = new Set<string>();
    for (const c of coins) {
      if (c.expiresAt <= nowWallMs) continue;
      validTokens.add(c.token);
      if (!nodes.has(c.token)) {
        nodes.set(c.token, createCoinNode(c, nowWallMs));
      }
    }
    for (const token of Array.from(nodes.keys())) {
      if (!validTokens.has(token)) {
        removeCoin(token);
      }
    }
  };

  const update = (
    elapsed: number,
    nowWallMs: number,
    walkerPos: THREE.Vector3 | null,
    onClaimCoin: (coin: SpecialCatDroppedCoin) => void
  ) => {
    let idx = 0;
    for (const [token, node] of Array.from(nodes.entries())) {
      idx++;
      if (node.coin.expiresAt <= nowWallMs) {
        removeCoin(token);
        continue;
      }

      const animElapsed = nowWallMs - node.spawnAnimStartMs;
      const landY = sampleGroundY(node.coin.x, node.coin.z) + 0.58;
      if (animElapsed < COIN_TOSS_DURATION_MS) {
        // Parabolic toss arc from cat's spot onto snow!
        const t = Math.max(0, Math.min(1, animElapsed / COIN_TOSS_DURATION_MS));
        const curX = node.coin.fromX + (node.coin.x - node.coin.fromX) * t;
        const curZ = node.coin.fromZ + (node.coin.z - node.coin.fromZ) * t;
        const arcY = Math.sin(t * Math.PI) * 2.15;
        const startY = sampleGroundY(node.coin.fromX, node.coin.fromZ) + 0.72;
        const baseY = startY + (landY - startY) * t;
        node.group.position.set(curX, baseY + arcY, curZ);
        node.spinner.rotation.y = elapsed * 10 + idx;
        node.spinner.rotation.x = t * Math.PI * 2;
      } else {
        node.group.position.set(node.coin.x, landY, node.coin.z);
        node.spinner.rotation.x = 0;
        node.spinner.rotation.y = elapsed * 2.8 + idx * 1.6;
        node.spinner.position.y = Math.sin(elapsed * 3.4 + idx * 1.4) * 0.14;

        // Allow walk-over pickup once landed (so owner doesn't auto-grab mid-flight!)
        if (walkerPos && !node.claiming) {
          const dx = walkerPos.x - node.coin.x;
          const dz = walkerPos.z - node.coin.z;
          if (dx * dx + dz * dz < 3.0) {
            node.claiming = true;
            node.group.visible = false;
            onClaimCoin(node.coin);
          }
        }
      }
    }
  };

  const checkPointerTap = (
    raycaster: THREE.Raycaster,
    onClaimCoin: (coin: SpecialCatDroppedCoin) => void
  ): boolean => {
    const visibleGroups: THREE.Object3D[] = [];
    for (const node of nodes.values()) {
      if (node.group.visible && !node.claiming) {
        visibleGroups.push(node.group);
      }
    }
    if (visibleGroups.length === 0) return false;
    const hits = raycaster.intersectObjects(visibleGroups, true);
    if (hits.length === 0) return false;
    const tok = hits[0].object.userData?.specialCatCoinToken as string | undefined;
    if (!tok) return false;
    const node = nodes.get(tok);
    if (!node || node.claiming) return false;
    node.claiming = true;
    node.group.visible = false;
    onClaimCoin(node.coin);
    return true;
  };

  const dispose = () => {
    nodes.clear();
    scene.remove(container);
    discGeo.dispose();
    rimGeo.dispose();
    starGeo.dispose();
    ringGeo.dispose();
    goldCoinMat.dispose();
    goldRimMat.dispose();
    glowRingMat.dispose();
  };

  return {
    syncCoins,
    addCoin,
    removeCoin,
    getActiveCount: () => nodes.size,
    update,
    checkPointerTap,
    dispose,
  };
}
