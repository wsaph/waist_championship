/**
 * Pure TypeScript 60 FPS Autonomous & Chauffeur Special Road-Rage Vehicle Controller
 * ("เฮียซิ่งหัวร้อน" — Chauffeur Special Mount).
 *
 * Movement Area = Identical to normal Island Mounts (`equipMount`):
 * Uses `resolveWalkStep` with the island's live `WalkBounds` & `IslandObstacle[]` —
 * ZERO dedicated road track or invisible running-track wall.
 *
 * ZERO React imports / ZERO React Hooks (enforced by architecture_boundaries.test.mjs).
 */
import * as THREE from 'three';
import { getSharedSfxAudioContext } from '@/engine/core/audio_manager';
import {
  clampPointToRoundedBounds,
  resolveWalkStep,
  type IslandObstacle,
  type WalkBounds,
} from '@/engine/physics/island_collision';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import type { IslandTagLayoutManager } from '@/engine/scene/tag_layout_manager';
import {
  buildAngryDriverRig,
  buildRoadRageVanishSignGroup,
  buildRoadRageVehicleModel,
  createRoadRageParticlePool,
  type RoadRageVehicleMeshParts,
} from '@/engine/entities/road_rage_vehicle_mesh';
import {
  DEFAULT_ROAD_RAGE_VEHICLE_STATE,
  ROAD_RAGE_ACTION_LINES,
  ROAD_RAGE_CAT_RIVAL_COOLDOWN_MS,
  ROAD_RAGE_CAT_RIVAL_LINES,
  ROAD_RAGE_CLICKED_LINES,
  ROAD_RAGE_COUNTER_RETORT_LINES,
  ROAD_RAGE_GUARD_RIVAL_COOLDOWN_MS,
  ROAD_RAGE_GUARD_RIVAL_LINES,
  ROAD_RAGE_PASSENGER_COMPLAIN_LINES,
  ROAD_RAGE_PASS_COOLDOWN_MS,
  ROAD_RAGE_PASS_LINES,
  getRoadRageVehicleMeta,
  pickRandomRoadRageLine,
  type RoadRageCounterKind,
  type RoadRageForcedAction,
  type RoadRageVehicleModelId,
  type RoadRageVehiclePuppetState,
} from '@/lib/road_rage_vehicle';

export type RoadRageAiState =
  | 'free_roam'
  | 'player_steer'
  | 'brake_lean_rage'
  | 'cat_rival'
  | 'guard_rival'
  | 'donut_drift'
  | 'tailgate_chase'
  | 'smoke_blast'
  | 'horn_highbeam'
  | 'park_ambush'
  | 'nitro_vanish';

export interface RoadRagePeerActor {
  id: number;
  name: string;
  position: THREE.Vector3;
}

export interface RoadRageVictimProvokedEvent {
  victimId: number;
  victimName: string;
  line: string;
  driverName: string;
  source: 'proximity' | 'click';
}

export interface RoadRagePassengerSeatPose {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface RoadRageVehicleUpdateInput {
  delta: number;
  elapsed: number;
  nowWallMs: number;
  active: boolean;
  /** Target passenger ID if carrying someone, or null in `'roam'` mode */
  ownerUserId: number | null;
  ownerName?: string | null;
  /** World position of target passenger avatar (used for remote follow or initial spawn) */
  ownerPos: THREE.Vector3 | null;
  ownerRotY?: number;
  /** True when target passenger is logged in on THIS client */
  isLocalOwnerClient: boolean;
  /** True when another remote online client is controlling the target passenger */
  isRemoteOwnerOnline: boolean;
  /** True when target is soaking in Onsen or locked in a festival seat/minigame */
  ownerSeatBlocked?: boolean;
  /** Local steer direction (world XZ unit vector) if local owner is pressing WASD / click-walk */
  localSteerDir?: { dx: number; dz: number; sprinting?: boolean } | null;
  peers: readonly RoadRagePeerActor[];
  calicoCatPos?: THREE.Vector3 | null;
  guardPos?: THREE.Vector3 | null;
  walkBounds: WalkBounds;
  obstacles: readonly IslandObstacle[];
  camera: THREE.Camera;
  tagLayout?: IslandTagLayoutManager | null;
  sampleGroundY?: (x: number, z: number) => number;
  onVictimProvoked?: (event: RoadRageVictimProvokedEvent) => void;
  onGuardProvoked?: (info: { guardPos: THREE.Vector3; nowWallMs: number }) => void;
}

export interface RoadRageVehicleDebugState {
  active: boolean;
  vehicleModel: RoadRageVehicleModelId;
  driverName: string;
  aiState: RoadRageAiState;
  isVisible: boolean;
  isVanished: boolean;
  isLeaningOut: boolean;
  leanSide: 1 | -1;
  highBeamsOn: boolean;
  yawRad: number;
  speedUnits: number;
  bubbleText: string;
  isPuppetBubble: boolean;
  position: { x: number; y: number; z: number };
  passengerSeatWorld: RoadRagePassengerSeatPose | null;
}

export interface RoadRageVehicleController {
  rootGroup: THREE.Group;
  update: (input: RoadRageVehicleUpdateInput) => void;
  applyPuppetCommand: (state: RoadRageVehiclePuppetState, nowWallMs?: number) => void;
  handleClick: (
    raycaster: THREE.Raycaster,
    clicker?: { id: number; name: string } | null,
    nowWallMs?: number
  ) => boolean;
  triggerCounterReaction: (info: {
    actorName: string;
    kind: RoadRageCounterKind;
    actorPos?: { x: number; z: number } | null;
    nowWallMs?: number;
  }) => void;
  getWorldPosition: () => THREE.Vector3;
  getPassengerSeatWorldPose: () => RoadRagePassengerSeatPose | null;
  isControllingPassenger: (userId: number | null | undefined) => boolean;
  getDebugState: () => RoadRageVehicleDebugState;
  dispose: () => void;
}

export interface CreateRoadRageVehicleControllerOptions {
  scene: THREE.Scene;
  labelsContainer?: HTMLElement | null;
  initialPos?: { x: number; z: number };
}

// ---------------------------------------------------------------------------
// Shared WebAudio Vehicle SFX & Aggressive Thai TTS (Zero Leaked Contexts)
// ---------------------------------------------------------------------------

export function playRoadRageHornSfx(style: 'honk' | 'triple_cha' = 'honk'): void {
  const ctx = getSharedSfxAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const bursts =
      style === 'triple_cha'
        ? [
            { t: 0, dur: 0.14 },
            { t: 0.2, dur: 0.11 },
            { t: 0.36, dur: 0.11 },
            { t: 0.54, dur: 0.26 },
          ]
        : [
            { t: 0, dur: 0.2 },
            { t: 0.25, dur: 0.24 },
          ];

    for (const b of bursts) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + b.t);
      g.gain.exponentialRampToValueAtTime(0.11, now + b.t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + b.t + b.dur);
      g.connect(ctx.destination);

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      osc1.frequency.setValueAtTime(312, now + b.t);
      osc2.frequency.setValueAtTime(392, now + b.t);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, now + b.t);
      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(g);

      osc1.start(now + b.t);
      osc2.start(now + b.t);
      osc1.stop(now + b.t + b.dur + 0.02);
      osc2.stop(now + b.t + b.dur + 0.02);
    }
  } catch {
    // Ignore autoplay restriction
  }
}

export function playEngineRevSfx(): void {
  const ctx = getSharedSfxAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(62, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.56);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(980, now + 0.24);
    filter.frequency.linearRampToValueAtTime(360, now + 0.56);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.13, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.6);
  } catch {
    // Ignore autoplay restriction
  }
}

export function playTireScreechSfx(): void {
  const ctx = getSharedSfxAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.34);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.065, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  } catch {
    // Ignore autoplay restriction
  }
}

export function playGuardWhistleSfx(): void {
  const ctx = getSharedSfxAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const g = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2680, now);
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(34, now);
    lfoGain.gain.setValueAtTime(160, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.46);
    lfo.stop(now + 0.46);
  } catch {
    // Ignore autoplay restriction
  }
}

export function speakRoadRageThaiAloud(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const clean = text
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
      .trim();
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'th-TH';
    utter.pitch = 0.82;
    utter.rate = 1.18;
    utter.volume = 0.95;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore unsupported TTS
  }
}

function wrapAngleDiff(target: number, current: number): number {
  let d = target - current;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Deterministic open-island roam waypoints (used during idle autonomous roaming
 * so offline viewers see the vehicle cruising consistent walkable island spots
 * while avoiding accidentally parking on the guard's center track lanes).
 */
const IDLE_ROAM_WAYPOINTS: readonly { x: number; z: number }[] = [
  { x: 28, z: 18 },
  { x: 6, z: 24 },
  { x: -24, z: 22 },
  { x: -42, z: 8 },
  { x: -34, z: -18 },
  { x: -8, z: -24 },
  { x: 22, z: -22 },
  { x: 42, z: -8 },
  { x: 46, z: 12 },
];

export function createRoadRageVehicleController(
  options: CreateRoadRageVehicleControllerOptions
): RoadRageVehicleController {
  const { scene, labelsContainer, initialPos } = options;

  const rootGroup = new THREE.Group();
  const yawPivot = new THREE.Group();
  rootGroup.add(yawPivot);
  scene.add(rootGroup);

  const particlePool = createRoadRageParticlePool();
  scene.add(particlePool.group);

  const vanishSignGroup = buildRoadRageVanishSignGroup();
  scene.add(vanishSignGroup);

  const driverRig = buildAngryDriverRig();
  let currentModelId: RoadRageVehicleModelId = 'pickup_smoke';
  let vehicleParts: RoadRageVehicleMeshParts = buildRoadRageVehicleModel(currentModelId);
  yawPivot.add(vehicleParts.vehicleGroup);
  vehicleParts.bodyBounceGroup.add(driverRig.driverRoot);
  driverRig.driverRoot.position.copy(vehicleParts.driverSeatLocal);

  // Projected DOM tag & fiery road-rage speech bubble
  let tagEl: HTMLDivElement | null = null;
  let speechEl: HTMLDivElement | null = null;
  let pillEl: HTMLDivElement | null = null;
  if (labelsContainer && typeof document !== 'undefined') {
    tagEl = document.createElement('div');
    tagEl.className = 'player-tag flex flex-col items-center pointer-events-none';
    speechEl = document.createElement('div');
    speechEl.setAttribute('data-road-rage-speech', '1');
    speechEl.className = 'player-tag-speech hidden';
    speechEl.style.maxWidth = '270px';
    speechEl.style.whiteSpace = 'normal';
    speechEl.style.wordBreak = 'break-word';
    speechEl.style.overflow = 'visible';
    speechEl.style.textOverflow = 'clip';
    speechEl.style.textAlign = 'center';
    speechEl.style.lineHeight = '1.3';
    speechEl.style.padding = '4px 10px';
    pillEl = document.createElement('div');
    pillEl.setAttribute('data-road-rage-pill', '1');
    pillEl.className = 'player-tag-pill';
    pillEl.style.maxWidth = '240px';
    tagEl.appendChild(speechEl);
    tagEl.appendChild(pillEl);
    labelsContainer.appendChild(tagEl);
  }

  let puppetState: RoadRageVehiclePuppetState = { ...DEFAULT_ROAD_RAGE_VEHICLE_STATE };
  let lastAppliedSpeechId = 0;
  let lastAppliedActionUntil = 0;

  let vehiclePos = new THREE.Vector3(initialPos?.x ?? 26, 0.2, initialPos?.z ?? 18);
  let initializedPos = Boolean(initialPos);
  let lastOwnerUserId: number | null = null;
  let vanishSignNeedsSync = false;
  let currentYaw = 0;
  let visualSlipYaw = 0;
  let currentSpeed = 0;
  let wheelSpinRad = 0;
  let brakePitch = 0;
  let aiState: RoadRageAiState = 'free_roam';

  // Speech state
  let puppetBubbleText = '';
  let puppetBubbleUntilMs = 0;
  let autoBubbleText = '';
  let autoBubbleUntilMs = 0;
  let lastRenderedBubble = '';
  let lastRenderedPuppetFlag = false;
  let lastRenderedPill = '';

  // Rage / lean-out state
  let rageUntilMs = 0;
  let rageLookWorldPos: { x: number; z: number } | null = null;
  let leanFactor = 0;
  let activeLeanSide: 1 | -1 = 1;
  let currentDriverLookYaw = 0;
  let highBeamsOn = false;
  let isVanished = false;
  let vanishUntilMs = 0;
  let smokeEmitTimer = 0;
  let driftEmitTimer = 0;
  let hornRepeatTimer = 0;
  let driftCenter = new THREE.Vector3();
  let driftAngle = 0;
  let lastPassengerComplainAtMs = 0;
  let lastCatRivalAtMs = 0;
  let lastGuardRivalAtMs = 0;
  let lastClickRageAtMs = 0;
  const victimCooldownMap = new Map<number, number>();

  // Cached passenger attachment state for `isControllingPassenger`
  let controllingOwnerId: number | null = null;
  let lastPassengerSeatWorld: RoadRagePassengerSeatPose | null = null;
  let isActiveNow = false;
  let lastUpdateNowWallMs = 0;

  const scratchWorldPos = new THREE.Vector3();

  const swapVehicleModel = (nextModel: RoadRageVehicleModelId) => {
    if (nextModel === currentModelId) return;
    vehicleParts.bodyBounceGroup.remove(driverRig.driverRoot);
    yawPivot.remove(vehicleParts.vehicleGroup);
    disposeObject3D(vehicleParts.vehicleGroup);

    currentModelId = nextModel;
    vehicleParts = buildRoadRageVehicleModel(nextModel);
    yawPivot.add(vehicleParts.vehicleGroup);
    vehicleParts.bodyBounceGroup.add(driverRig.driverRoot);
    driverRig.driverRoot.position.copy(vehicleParts.driverSeatLocal);

    // Celebratory exhaust smoke burst on vehicle swap
    for (let i = 0; i < 6; i++) {
      particlePool.spawnExhaustSmoke(
        scratchWorldPos.set(
          vehiclePos.x + (Math.random() - 0.5) * 1.4,
          vehiclePos.y + 0.65,
          vehiclePos.z + (Math.random() - 0.5) * 1.4
        ),
        (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 1.2,
        true
      );
    }
    playEngineRevSfx();
  };

  const setAutoBubble = (text: string, nowWallMs: number, durationMs = 4200) => {
    autoBubbleText = text;
    autoBubbleUntilMs = nowWallMs + durationMs;
  };

  const computePassengerSeatWorld = (): RoadRagePassengerSeatPose => {
    const yaw = currentYaw + visualSlipYaw;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const local = vehicleParts.passengerSeatLocal;
    return {
      x: vehiclePos.x + local.x * cosY + local.z * sinY,
      y: vehiclePos.y + local.y + vehicleParts.bodyBounceGroup.position.y,
      z: vehiclePos.z - local.x * sinY + local.z * cosY,
      rotY: yaw + vehicleParts.passengerYawOffset,
    };
  };

  const spawnExhaustFromPipes = (intense: boolean) => {
    const yaw = currentYaw + visualSlipYaw;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const off of vehicleParts.exhaustOffsets) {
      scratchWorldPos.set(
        vehiclePos.x + off.x * cosY + off.z * sinY,
        vehiclePos.y + off.y,
        vehiclePos.z - off.x * sinY + off.z * cosY
      );
      particlePool.spawnExhaustSmoke(scratchWorldPos, -cosY, sinY, intense);
    }
  };

  const applyPuppetCommand = (state: RoadRageVehiclePuppetState, nowWallMs = Date.now()) => {
    puppetState = { ...state };
    swapVehicleModel(puppetState.vehicleModel);

    if (
      puppetState.speechId > lastAppliedSpeechId &&
      puppetState.speechText &&
      puppetState.speechExpiresAt > nowWallMs
    ) {
      lastAppliedSpeechId = puppetState.speechId;
      puppetBubbleText = puppetState.speechText;
      puppetBubbleUntilMs = puppetState.speechExpiresAt;
      rageUntilMs = Math.max(rageUntilMs, nowWallMs + 3400);
      playRoadRageHornSfx('honk');
      if (puppetState.speakAloud) {
        speakRoadRageThaiAloud(puppetState.speechText);
      }
    } else if (!puppetState.speechText || puppetState.speechExpiresAt <= nowWallMs) {
      if (puppetState.speechExpiresAt === 0) {
        puppetBubbleText = '';
        puppetBubbleUntilMs = 0;
      }
    }

    const act = puppetState.forcedAction;
    if (
      act &&
      puppetState.forcedActionUntil > nowWallMs &&
      puppetState.forcedActionUntil !== lastAppliedActionUntil
    ) {
      lastAppliedActionUntil = puppetState.forcedActionUntil;
      if (act === 'return') {
        isVanished = false;
        vanishUntilMs = 0;
        vanishSignGroup.visible = false;
        setAutoBubble(pickRandomRoadRageLine(ROAD_RAGE_ACTION_LINES.return), nowWallMs, 3500);
        playEngineRevSfx();
      } else if (act === 'nitro_vanish') {
        isVanished = true;
        vanishUntilMs = puppetState.forcedActionUntil;
        vanishSignNeedsSync = !initializedPos;
        vanishSignGroup.position.set(vehiclePos.x, vehiclePos.y, vehiclePos.z);
        vanishSignGroup.visible = true;
        setAutoBubble(pickRandomRoadRageLine(ROAD_RAGE_ACTION_LINES.nitro_vanish), nowWallMs, 4200);
        playEngineRevSfx();
        playTireScreechSfx();
        spawnExhaustFromPipes(true);
      } else {
        isVanished = false;
        vanishSignGroup.visible = false;
        if (act === 'donut_drift') {
          driftCenter.copy(vehiclePos);
          driftAngle = currentYaw;
          playTireScreechSfx();
          playRoadRageHornSfx('honk');
        } else if (act === 'smoke_blast') {
          playEngineRevSfx();
          spawnExhaustFromPipes(true);
        } else if (act === 'horn_highbeam') {
          playRoadRageHornSfx('triple_cha');
        } else if (act === 'lean_rage' || act === 'tailgate_chase') {
          rageUntilMs = Math.max(rageUntilMs, puppetState.forcedActionUntil);
          playRoadRageHornSfx('honk');
        } else {
          rageUntilMs = Math.max(rageUntilMs, nowWallMs + 3500);
          playRoadRageHornSfx('honk');
        }
        const actionLines = ROAD_RAGE_ACTION_LINES[act];
        if (actionLines?.length && !puppetBubbleText) {
          setAutoBubble(pickRandomRoadRageLine(actionLines), nowWallMs, 4200);
        }
      }
    }
  };

  const updateTagVisuals = (
    input: RoadRageVehicleUpdateInput,
    bubbleText: string,
    isPuppetBubble: boolean
  ) => {
    if (!tagEl || !speechEl || !pillEl) return;

    const visible = input.active && !isVanished;
    if (!visible) {
      tagEl.style.opacity = '0';
      return;
    }

    const meta = getRoadRageVehicleMeta(currentModelId);
    const pillText = `🔥${meta.emoji} ${puppetState.driverName} · ${meta.shortLabel}`;
    if (pillText !== lastRenderedPill) {
      lastRenderedPill = pillText;
      pillEl.textContent = pillText;
      pillEl.style.background = 'linear-gradient(135deg, rgba(154,52,18,0.92), rgba(185,28,28,0.92))';
      pillEl.style.borderColor = '#fb923c';
      pillEl.style.color = '#fff7ed';
    }

    if (bubbleText !== lastRenderedBubble || isPuppetBubble !== lastRenderedPuppetFlag) {
      lastRenderedBubble = bubbleText;
      lastRenderedPuppetFlag = isPuppetBubble;
      if (bubbleText) {
        speechEl.textContent = bubbleText;
        speechEl.classList.remove('hidden');
        speechEl.style.background = isPuppetBubble ? '#FEF08A' : '#FFEDD5';
        speechEl.style.borderColor = isPuppetBubble ? '#DC2626' : '#EA580C';
        speechEl.style.color = '#18181B';
        speechEl.style.fontWeight = '900';
      } else {
        speechEl.textContent = '';
        speechEl.classList.add('hidden');
      }
    }

    if (input.tagLayout) {
      // Anchor vehicle speech bubble & nameplate directly above เฮียซิ่ง's driver seat
      // so it stays cleanly separated from the target passenger's own nameplate!
      const tagYaw = currentYaw + visualSlipYaw;
      const cosT = Math.cos(tagYaw);
      const sinT = Math.sin(tagYaw);
      const drv = vehicleParts.driverSeatLocal;
      const driverWorldX = vehiclePos.x + drv.x * cosT + drv.z * sinT;
      const driverWorldZ = vehiclePos.z - drv.x * sinT + drv.z * cosT;
      input.tagLayout.submit({
        el: tagEl,
        worldX: driverWorldX,
        worldY: vehiclePos.y + vehicleParts.tagHeight,
        worldZ: driverWorldZ,
        category: 'player',
        fullWidth: 270,
        compactWidth: 150,
        height: bubbleText ? 76 : 28,
        nearWalkerRadius: 28,
        forceExpanded: Boolean(bubbleText || leanFactor > 0.35),
        neverCull: true,
      });
    }
  };

  const update = (input: RoadRageVehicleUpdateInput) => {
    const dt = Math.min(0.05, Math.max(0.001, input.delta));
    const nowMs = input.nowWallMs;
    lastUpdateNowWallMs = nowMs;
    const sampleY = input.sampleGroundY ?? (() => 0.2);
    isActiveNow = input.active;

    particlePool.update(dt);

    if (!input.active) {
      rootGroup.visible = false;
      vanishSignGroup.visible = false;
      controllingOwnerId = null;
      lastPassengerSeatWorld = null;
      updateTagVisuals(input, '', false);
      return;
    }

    // Initialize position next to owner on first active frame, OR relocate vehicle to new
    // target player when /cat switches targets (instead of teleporting the new player across the map!)
    const switchedToNewOwner =
      input.ownerUserId !== null &&
      input.ownerUserId !== lastOwnerUserId &&
      Boolean(input.ownerPos);

    if ((!initializedPos && input.ownerPos) || switchedToNewOwner) {
      const targetPos = input.ownerPos!;
      const clampedInit = clampPointToRoundedBounds(targetPos.x, targetPos.z, input.walkBounds);
      vehiclePos.set(clampedInit.x, sampleY(clampedInit.x, clampedInit.z), clampedInit.z);
      currentYaw = input.ownerRotY ?? currentYaw;
      currentSpeed = 0;
      initializedPos = true;
      if (switchedToNewOwner && lastOwnerUserId !== null) {
        spawnExhaustFromPipes(true);
      }
      if (vanishSignNeedsSync) {
        vanishSignNeedsSync = false;
        vanishSignGroup.position.copy(vehiclePos);
      }
    }
    lastOwnerUserId = input.ownerUserId;

    // Always keep vehiclePos inside the live walkBounds (handles switching into smaller
    // festival worlds like the New Year Cloud Platform even while parked!)
    const boundsClamped = clampPointToRoundedBounds(vehiclePos.x, vehiclePos.z, input.walkBounds);
    if (boundsClamped.clamped) {
      vehiclePos.x = boundsClamped.x;
      vehiclePos.z = boundsClamped.z;
    }
    vehiclePos.y = sampleY(vehiclePos.x, vehiclePos.z);

    // Check nitro vanish expiry
    if (isVanished && vanishUntilMs > 0 && nowMs >= vanishUntilMs) {
      isVanished = false;
      vanishSignGroup.visible = false;
      setAutoBubble(pickRandomRoadRageLine(ROAD_RAGE_ACTION_LINES.return), nowMs, 3500);
    }

    if (isVanished) {
      aiState = 'nitro_vanish';
      rootGroup.visible = false;
      vanishSignGroup.visible = true;
      vanishSignGroup.position.y = sampleY(vanishSignGroup.position.x, vanishSignGroup.position.z);
      controllingOwnerId = null;
      lastPassengerSeatWorld = null;
      particlePool.setNitroFlames(false, vehiclePos, currentYaw, vehicleParts.exhaustOffsets, input.elapsed);
      updateTagVisuals(input, '', false);
      return;
    }

    rootGroup.visible = true;
    vanishSignGroup.visible = false;

    const meta = getRoadRageVehicleMeta(currentModelId);
    const activeForcedAction: RoadRageForcedAction =
      puppetState.forcedAction && puppetState.forcedActionUntil > nowMs
        ? puppetState.forcedAction
        : '';

    const canCarryOwner = Boolean(input.ownerUserId !== null && !input.ownerSeatBlocked);
    controllingOwnerId = canCarryOwner ? input.ownerUserId : null;

    // -----------------------------------------------------------------------
    // 1. Proximity Detection — Triggers BOTH when vehicle passes a player
    //    AND when any player walks near the vehicle (even when stopped/parked!)
    // -----------------------------------------------------------------------
    let nearestPeer: RoadRagePeerActor | null = null;
    let nearestPeerDist = Infinity;
    for (let i = 0; i < input.peers.length; i++) {
      const peer = input.peers[i];
      if (peer.id === input.ownerUserId) continue;
      const d = Math.hypot(peer.position.x - vehiclePos.x, peer.position.z - vehiclePos.z);
      if (d < nearestPeerDist) {
        nearestPeerDist = d;
        nearestPeer = peer;
      }
    }

    const canAutoProvoke =
      activeForcedAction !== 'donut_drift' &&
      activeForcedAction !== 'smoke_blast' &&
      activeForcedAction !== 'horn_highbeam';

    if (canAutoProvoke && nearestPeer && nearestPeerDist <= 8.5) {
      const lastHit = victimCooldownMap.get(nearestPeer.id) ?? 0;
      if (nowMs - lastHit >= ROAD_RAGE_PASS_COOLDOWN_MS) {
        victimCooldownMap.set(nearestPeer.id, nowMs);
        rageUntilMs = nowMs + 3400;
        rageLookWorldPos = { x: nearestPeer.position.x, z: nearestPeer.position.z };
        brakePitch = -0.14;
        const line = pickRandomRoadRageLine(ROAD_RAGE_PASS_LINES, { name: nearestPeer.name });
        setAutoBubble(line, nowMs, 4200);
        playTireScreechSfx();
        playRoadRageHornSfx('honk');
        spawnExhaustFromPipes(true);
        input.onVictimProvoked?.({
          victimId: nearestPeer.id,
          victimName: nearestPeer.name,
          line,
          driverName: puppetState.driverName,
          source: 'proximity',
        });
      }
    }

    // Calico Cat rivalry check
    if (
      input.calicoCatPos &&
      nowMs - lastCatRivalAtMs >= ROAD_RAGE_CAT_RIVAL_COOLDOWN_MS &&
      Math.hypot(input.calicoCatPos.x - vehiclePos.x, input.calicoCatPos.z - vehiclePos.z) <= 7.5
    ) {
      lastCatRivalAtMs = nowMs;
      rageUntilMs = Math.max(rageUntilMs, nowMs + 3200);
      rageLookWorldPos = { x: input.calicoCatPos.x, z: input.calicoCatPos.z };
      brakePitch = -0.12;
      setAutoBubble(pickRandomRoadRageLine(ROAD_RAGE_CAT_RIVAL_LINES), nowMs, 4000);
      playRoadRageHornSfx('honk');
      spawnExhaustFromPipes(true);
    }

    // Security Guard rivalry check
    if (
      input.guardPos &&
      nowMs - lastGuardRivalAtMs >= ROAD_RAGE_GUARD_RIVAL_COOLDOWN_MS &&
      Math.hypot(input.guardPos.x - vehiclePos.x, input.guardPos.z - vehiclePos.z) <= 8.5
    ) {
      lastGuardRivalAtMs = nowMs;
      rageUntilMs = Math.max(rageUntilMs, nowMs + 3200);
      rageLookWorldPos = { x: input.guardPos.x, z: input.guardPos.z };
      setAutoBubble(pickRandomRoadRageLine(ROAD_RAGE_GUARD_RIVAL_LINES), nowMs, 4000);
      playRoadRageHornSfx('triple_cha');
      input.onGuardProvoked?.({ guardPos: input.guardPos.clone(), nowWallMs: nowMs });
    }

    // -----------------------------------------------------------------------
    // 2. Movement & Steering (Uses EXACT SAME island WalkBounds & Obstacles!)
    // -----------------------------------------------------------------------
    highBeamsOn = false;
    visualSlipYaw = 0;
    let moveDx = 0;
    let moveDz = 0;
    let targetSpeed = 0;
    let nitroActive = false;

    const isRemoteDriven =
      canCarryOwner &&
      !input.isLocalOwnerClient &&
      input.isRemoteOwnerOnline &&
      Boolean(input.ownerPos) &&
      activeForcedAction !== 'donut_drift';

    const hasLocalSteer = Boolean(
      canCarryOwner &&
        input.isLocalOwnerClient &&
        input.localSteerDir &&
        (Math.abs(input.localSteerDir.dx) > 0.04 || Math.abs(input.localSteerDir.dz) > 0.04)
    );

    if (isRemoteDriven && input.ownerPos) {
      // Derive vehicle world origin smoothly from remote owner's live seat pose
      const seat = vehicleParts.passengerSeatLocal;
      const desiredYaw = input.ownerRotY ?? currentYaw;
      currentYaw += wrapAngleDiff(desiredYaw, currentYaw) * Math.min(1, dt * 10);
      const cosY = Math.cos(currentYaw);
      const sinY = Math.sin(currentYaw);
      const targetVx = input.ownerPos.x - (seat.x * cosY + seat.z * sinY);
      const targetVz = input.ownerPos.z - (-seat.x * sinY + seat.z * cosY);
      const dx = targetVx - vehiclePos.x;
      const dz = targetVz - vehiclePos.z;
      const dist = Math.hypot(dx, dz);
      const followAlpha = dist > 10 ? 1 : 1 - Math.exp(-12 * dt);
      vehiclePos.x += dx * followAlpha;
      vehiclePos.z += dz * followAlpha;
      vehiclePos.y = sampleY(vehiclePos.x, vehiclePos.z);
      currentSpeed = Math.min(meta.topSpeedUnits, dist / dt);
      aiState = nowMs < rageUntilMs ? 'brake_lean_rage' : 'player_steer';
    } else if (activeForcedAction === 'donut_drift') {
      aiState = 'donut_drift';
      highBeamsOn = true;
      nitroActive = true;
      const driftTarget = nearestPeer ? nearestPeer.position : driftCenter;
      driftAngle += dt * 3.1;
      const radius = 3.8;
      const goalX = driftTarget.x + Math.cos(driftAngle) * radius;
      const goalZ = driftTarget.z + Math.sin(driftAngle) * radius;
      const toX = goalX - vehiclePos.x;
      const toZ = goalZ - vehiclePos.z;
      const len = Math.hypot(toX, toZ) || 1;
      moveDx = toX / len;
      moveDz = toZ / len;
      targetSpeed = meta.topSpeedUnits * 0.92;
      visualSlipYaw = 0.56; // 32° sideways drift angle!
      driftEmitTimer += dt;
      if (driftEmitTimer >= 0.08) {
        driftEmitTimer = 0;
        particlePool.spawnDriftSmoke(
          scratchWorldPos.set(vehiclePos.x, vehiclePos.y + 0.25, vehiclePos.z)
        );
      }
    } else if (activeForcedAction === 'smoke_blast') {
      aiState = 'smoke_blast';
      highBeamsOn = Math.floor(input.elapsed * 8) % 2 === 0;
      targetSpeed = 0;
      smokeEmitTimer += dt;
      if (smokeEmitTimer >= 0.09) {
        smokeEmitTimer = 0;
        spawnExhaustFromPipes(true);
      }
    } else if (activeForcedAction === 'horn_highbeam') {
      aiState = 'horn_highbeam';
      highBeamsOn = Math.floor(input.elapsed * 12) % 2 === 0;
      targetSpeed = 0;
      hornRepeatTimer += dt;
      if (hornRepeatTimer >= 1.55) {
        hornRepeatTimer = 0;
        playRoadRageHornSfx('triple_cha');
      }
    } else if (
      activeForcedAction === 'tailgate_chase' ||
      (puppetState.driveStyle === 'tailgate' && nearestPeer)
    ) {
      aiState = 'tailgate_chase';
      highBeamsOn = Math.floor(input.elapsed * 9) % 2 === 0;
      if (nearestPeer) {
        const toX = nearestPeer.position.x - vehiclePos.x;
        const toZ = nearestPeer.position.z - vehiclePos.z;
        const dist = Math.hypot(toX, toZ);
        if (dist > 3.2) {
          moveDx = toX / dist;
          moveDz = toZ / dist;
          targetSpeed = meta.topSpeedUnits * 0.88;
        } else {
          targetSpeed = 0;
          rageUntilMs = Math.max(rageUntilMs, nowMs + 1200);
          rageLookWorldPos = { x: nearestPeer.position.x, z: nearestPeer.position.z };
        }
        hornRepeatTimer += dt;
        if (hornRepeatTimer >= 2.2) {
          hornRepeatTimer = 0;
          playRoadRageHornSfx('honk');
        }
      }
    } else if (
      activeForcedAction === 'lean_rage' ||
      (nowMs < rageUntilMs && !hasLocalSteer)
    ) {
      // Keep the vehicle's heading steady (ZERO weird in-place tank spinning!)
      // เฮียซิ่ง leans out on whichever side the victim is on and turns his head toward them instead.
      aiState =
        nowMs - lastCatRivalAtMs < 3200
          ? 'cat_rival'
          : nowMs - lastGuardRivalAtMs < 3200
            ? 'guard_rival'
            : 'brake_lean_rage';
      highBeamsOn = true;
      targetSpeed = 0;
      smokeEmitTimer += dt;
      if (smokeEmitTimer >= 0.22) {
        smokeEmitTimer = 0;
        spawnExhaustFromPipes(true);
      }
    } else if (hasLocalSteer && input.localSteerDir) {
      // Mount-first driving: online passenger steers smoothly; if raging mid-drive, เฮียซิ่ง
      // leans out for a drive-by road-rage yell without freezing the player's movement!
      aiState = 'player_steer';
      moveDx = input.localSteerDir.dx;
      moveDz = input.localSteerDir.dz;
      const len = Math.hypot(moveDx, moveDz) || 1;
      moveDx /= len;
      moveDz /= len;
      targetSpeed = input.localSteerDir.sprinting
        ? meta.topSpeedUnits
        : meta.topSpeedUnits * 0.78;
      if (nowMs < rageUntilMs) {
        highBeamsOn = true;
        smokeEmitTimer += dt;
        if (smokeEmitTimer >= 0.2) {
          smokeEmitTimer = 0;
          spawnExhaustFromPipes(true);
        }
      }
      if (nowMs - lastPassengerComplainAtMs > 28_000 && Math.random() < dt * 0.09) {
        lastPassengerComplainAtMs = nowMs;
        setAutoBubble(
          pickRandomRoadRageLine(ROAD_RAGE_PASSENGER_COMPLAIN_LINES, {
            name: input.ownerName || 'มึง',
          }),
          nowMs,
          3600
        );
      }
    } else if (input.ownerSeatBlocked && input.ownerPos) {
      // Target is soaking in Onsen or seated in festival — park nearby idling & complaining!
      aiState = 'park_ambush';
      const toX = input.ownerPos.x - vehiclePos.x;
      const toZ = input.ownerPos.z - vehiclePos.z;
      const dist = Math.hypot(toX, toZ);
      if (dist > 6.5) {
        moveDx = toX / dist;
        moveDz = toZ / dist;
        targetSpeed = meta.cruiseSpeedUnits;
      } else {
        targetSpeed = 0;
        if (nowMs - lastPassengerComplainAtMs > 18_000) {
          lastPassengerComplainAtMs = nowMs;
          setAutoBubble(
            pickRandomRoadRageLine(ROAD_RAGE_PASSENGER_COMPLAIN_LINES, {
              name: input.ownerName || 'เอ็ง',
            }),
            nowMs,
            4000
          );
          playRoadRageHornSfx('honk');
        }
      }
    } else if (
      puppetState.driveStyle === 'park_ambush' ||
      (canCarryOwner && input.isLocalOwnerClient)
    ) {
      // Mount-first idle: when the online rider stops pressing WASD, stay parked idling
      // instead of dragging them away while chatting/fishing/shopping!
      aiState = 'park_ambush';
      targetSpeed = 0;
    } else {
      // Free island-wide roaming across normal walkable island space (no ring-road restriction!)
      aiState = 'free_roam';
      const wpIdx = Math.floor(nowMs / 7500) % IDLE_ROAM_WAYPOINTS.length;
      const rawWp = IDLE_ROAM_WAYPOINTS[wpIdx];
      // Clamp waypoint inside live walkBounds (supports festival worlds too!)
      const goalX = Math.max(
        input.walkBounds.minX + 3,
        Math.min(input.walkBounds.maxX - 3, rawWp.x)
      );
      const goalZ = Math.max(
        input.walkBounds.minZ + 3,
        Math.min(input.walkBounds.maxZ - 3, rawWp.z)
      );
      const toX = goalX - vehiclePos.x;
      const toZ = goalZ - vehiclePos.z;
      const dist = Math.hypot(toX, toZ);
      if (dist > 1.8) {
        moveDx = toX / dist;
        moveDz = toZ / dist;
        targetSpeed = meta.cruiseSpeedUnits;
      } else {
        targetSpeed = 0;
      }
    }

    if (!isRemoteDriven) {
      const accelRate = targetSpeed > currentSpeed ? 7.5 : 9.5;
      currentSpeed += (targetSpeed - currentSpeed) * Math.min(1, dt * accelRate);

      if (currentSpeed > 0.15 && (Math.abs(moveDx) > 1e-4 || Math.abs(moveDz) > 1e-4)) {
        const step = resolveWalkStep({
          fromX: vehiclePos.x,
          fromZ: vehiclePos.z,
          deltaX: moveDx * currentSpeed * dt,
          deltaZ: moveDz * currentSpeed * dt,
          actorRadius: 1.05,
          bounds: input.walkBounds,
          obstacles: input.obstacles,
        });
        const movedX = step.x - vehiclePos.x;
        const movedZ = step.z - vehiclePos.z;
        vehiclePos.x = step.x;
        vehiclePos.z = step.z;
        vehiclePos.y = sampleY(vehiclePos.x, vehiclePos.z);

        const movedDist = Math.hypot(movedX, movedZ);
        if (movedDist > 0.005) {
          const desiredYaw = Math.atan2(-movedZ, movedX);
          currentYaw += wrapAngleDiff(desiredYaw, currentYaw) * Math.min(1, dt * 8.5);
        }
      } else {
        vehiclePos.y = sampleY(vehiclePos.x, vehiclePos.z);
      }

      // Light diesel puffs while driving
      if (currentSpeed > 1.2) {
        smokeEmitTimer += dt;
        if (smokeEmitTimer >= 0.24) {
          smokeEmitTimer = 0;
          spawnExhaustFromPipes(currentModelId === 'pickup_smoke' || currentModelId === 'bus_8');
        }
      }
    }

    // -----------------------------------------------------------------------
    // 3. Apply 3D Transform, Wheels, Suspension Bounce, High Beams & Driver Rig
    // -----------------------------------------------------------------------
    rootGroup.position.copy(vehiclePos);
    yawPivot.rotation.y = currentYaw + visualSlipYaw;

    wheelSpinRad += currentSpeed * dt * 2.4;
    for (let i = 0; i < vehicleParts.wheels.length; i++) {
      vehicleParts.wheels[i].rotation.z = -wheelSpinRad;
    }

    brakePitch *= Math.max(0, 1 - dt * 6.5);
    const revVibe =
      aiState === 'smoke_blast'
        ? Math.sin(input.elapsed * 54) * 0.065
        : Math.sin(input.elapsed * (currentSpeed > 0.5 ? 28 : 16)) * 0.024;
    vehicleParts.bodyBounceGroup.position.y = Math.abs(revVibe);
    vehicleParts.bodyBounceGroup.rotation.z = brakePitch;
    vehicleParts.bodyBounceGroup.rotation.x = visualSlipYaw * 0.16;

    for (let i = 0; i < vehicleParts.highBeamCones.length; i++) {
      vehicleParts.highBeamCones[i].visible = highBeamsOn;
    }

    particlePool.setNitroFlames(
      nitroActive,
      vehiclePos,
      currentYaw + visualSlipYaw,
      vehicleParts.exhaustOffsets,
      input.elapsed
    );

    // Active speech bubble
    const hasPuppetBubble = Boolean(puppetBubbleText && puppetBubbleUntilMs > nowMs);
    const hasAutoBubble = Boolean(autoBubbleText && autoBubbleUntilMs > nowMs);
    const activeBubbleText = hasPuppetBubble
      ? puppetBubbleText
      : hasAutoBubble
        ? autoBubbleText
        : '';

    const isRagingNow =
      nowMs < rageUntilMs ||
      activeForcedAction === 'lean_rage' ||
      activeForcedAction === 'smoke_blast' ||
      activeForcedAction === 'horn_highbeam' ||
      hasPuppetBubble;

    // Smoothly lean เฮียซิ่ง OUT on whichever side the victim is on (left -Z or right +Z)
    // and rotate his head toward them without ever spinning the vehicle in place!
    const targetLean = isRagingNow ? 1 : 0;
    leanFactor += (targetLean - leanFactor) * Math.min(1, dt * 9.0);

    let desiredLeanSide: 1 | -1 = vehicleParts.leanSideSign;
    let targetDriverLookYaw = 0;
    if (isRagingNow && rageLookWorldPos) {
      const toVicYaw = Math.atan2(
        -(rageLookWorldPos.z - vehiclePos.z),
        rageLookWorldPos.x - vehiclePos.x
      );
      const relYaw = wrapAngleDiff(toVicYaw, currentYaw + visualSlipYaw);
      // Local +X is forward, local +Z is right (negative yaw), local -Z is left (positive yaw)
      desiredLeanSide = relYaw > 0.12 ? -1 : 1;
      targetDriverLookYaw = Math.max(-1.35, Math.min(1.35, relYaw));
    }
    if (isRagingNow) {
      activeLeanSide = desiredLeanSide;
    } else if (leanFactor < 0.08) {
      activeLeanSide = vehicleParts.leanSideSign;
    }
    currentDriverLookYaw += (targetDriverLookYaw - currentDriverLookYaw) * Math.min(1, dt * 10);

    const side = activeLeanSide;
    driverRig.leanPivot.position.set(
      leanFactor * 0.16,
      leanFactor * 0.14,
      side * leanFactor * 0.52
    );
    driverRig.leanPivot.rotation.x = side * leanFactor * 0.42;
    driverRig.leanPivot.rotation.y = currentDriverLookYaw * 0.48;
    driverRig.headGroup.rotation.y = currentDriverLookYaw * 0.52;

    // Angry shaking fist + yelling mouth + fluttering red headband + pulsing anger vein
    if (isRagingNow) {
      driverRig.fistArmPivot.rotation.x = side * (0.45 + Math.sin(input.elapsed * 22) * 0.32);
      driverRig.fistArmPivot.rotation.z = 0.72 + Math.sin(input.elapsed * 24) * 0.38;
      driverRig.headGroup.rotation.z = Math.sin(input.elapsed * 18) * 0.12;
      const mouthCycle = Math.sin(input.elapsed * 20) > -0.25;
      driverRig.mouthOpenMesh.visible = mouthCycle;
      driverRig.mouthClosedMesh.visible = !mouthCycle;
      driverRig.angerVeinGroup.visible = true;
      const veinPulse = 0.85 + Math.abs(Math.sin(input.elapsed * 12)) * 0.45;
      driverRig.angerVeinGroup.scale.setScalar(veinPulse);
      driverRig.sunglassLensMat.emissive.setHex(0xdc2626);
      driverRig.sunglassLensMat.emissiveIntensity = 0.45 + Math.sin(input.elapsed * 16) * 0.25;
    } else {
      driverRig.fistArmPivot.rotation.set(0, 0, 0);
      driverRig.headGroup.rotation.z = Math.sin(input.elapsed * 2.5) * 0.04;
      driverRig.mouthOpenMesh.visible = false;
      driverRig.mouthClosedMesh.visible = true;
      driverRig.angerVeinGroup.visible = false;
      driverRig.sunglassLensMat.emissive.setHex(0x000000);
      driverRig.sunglassLensMat.emissiveIntensity = 0;
    }

    const windFlutter = 0.25 + Math.min(1.2, currentSpeed * 0.12);
    driverRig.bandTailL.rotation.y = 0.25 + Math.sin(input.elapsed * 14 * windFlutter) * 0.22;
    driverRig.bandTailR.rotation.y = -0.25 - Math.cos(input.elapsed * 14 * windFlutter) * 0.22;

    lastPassengerSeatWorld = canCarryOwner ? computePassengerSeatWorld() : null;
    updateTagVisuals(input, activeBubbleText, hasPuppetBubble);
  };

  const handleClick = (
    raycaster: THREE.Raycaster,
    clicker?: { id: number; name: string } | null,
    nowWallMs = Date.now()
  ): boolean => {
    if (!isActiveNow || isVanished || !rootGroup.visible) return false;
    const hits = raycaster.intersectObject(rootGroup, true);
    if (hits.length === 0) return false;

    if (nowWallMs - lastClickRageAtMs >= 1600) {
      lastClickRageAtMs = nowWallMs;
      rageUntilMs = Math.max(rageUntilMs, nowWallMs + 4200);
      brakePitch = -0.16;
      const line = pickRandomRoadRageLine(ROAD_RAGE_CLICKED_LINES, {
        name: clicker?.name || 'มึง',
      });
      setAutoBubble(line, nowWallMs, 4200);
      playRoadRageHornSfx('triple_cha');
      playEngineRevSfx();
      spawnExhaustFromPipes(true);
    }
    return true;
  };

  const triggerCounterReaction = (info: {
    actorName: string;
    kind: RoadRageCounterKind;
    actorPos?: { x: number; z: number } | null;
    nowWallMs?: number;
  }) => {
    const nowMs = info.nowWallMs ?? Date.now();
    rageUntilMs = Math.max(rageUntilMs, nowMs + 4500);
    if (info.actorPos) {
      rageLookWorldPos = { x: info.actorPos.x, z: info.actorPos.z };
    }
    brakePitch = -0.14;
    const retort = pickRandomRoadRageLine(ROAD_RAGE_COUNTER_RETORT_LINES[info.kind], {
      name: info.actorName || 'มึง',
    });
    setAutoBubble(retort, nowMs, 4400);
    playRoadRageHornSfx(info.kind === 'call_guard' ? 'triple_cha' : 'honk');
    spawnExhaustFromPipes(true);
    if (info.kind === 'call_guard') {
      playGuardWhistleSfx();
    }
  };

  const getDebugState = (): RoadRageVehicleDebugState => {
    const nowMs = lastUpdateNowWallMs || Date.now();
    const hasPuppet = Boolean(puppetBubbleText && puppetBubbleUntilMs > nowMs);
    const hasAuto = Boolean(autoBubbleText && autoBubbleUntilMs > nowMs);
    return {
      active: isActiveNow,
      vehicleModel: currentModelId,
      driverName: puppetState.driverName,
      aiState,
      isVisible: rootGroup.visible,
      isVanished,
      isLeaningOut: leanFactor > 0.25,
      leanSide: activeLeanSide,
      highBeamsOn,
      yawRad: currentYaw,
      speedUnits: currentSpeed,
      bubbleText: hasPuppet ? puppetBubbleText : hasAuto ? autoBubbleText : '',
      isPuppetBubble: hasPuppet,
      position: { x: vehiclePos.x, y: vehiclePos.y, z: vehiclePos.z },
      passengerSeatWorld: lastPassengerSeatWorld,
    };
  };

  const dispose = () => {
    scene.remove(rootGroup);
    scene.remove(particlePool.group);
    scene.remove(vanishSignGroup);
    disposeObject3D(rootGroup);
    disposeObject3D(particlePool.group);
    disposeObject3D(vanishSignGroup);
    if (tagEl && tagEl.parentElement) {
      tagEl.parentElement.removeChild(tagEl);
    }
    tagEl = null;
    speechEl = null;
    pillEl = null;
  };

  return {
    rootGroup,
    update,
    applyPuppetCommand,
    handleClick,
    triggerCounterReaction,
    getWorldPosition: () => vehiclePos.clone(),
    getPassengerSeatWorldPose: () => (lastPassengerSeatWorld ? { ...lastPassengerSeatWorld } : null),
    isControllingPassenger: (userId) =>
      Boolean(
        isActiveNow &&
          !isVanished &&
          controllingOwnerId !== null &&
          userId !== null &&
          userId !== undefined &&
          userId === controllingOwnerId
      ),
    getDebugState,
    dispose,
  };
}
