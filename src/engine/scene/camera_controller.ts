import * as THREE from 'three';

export type CameraMode = 'follow' | 'closeup' | 'overview';
export type CameraStylePreset =
  | 'street_walk'
  | 'standard'
  | 'over_shoulder'
  | 'wide_center'
  | 'default'
  | 'dragon_nest'
  | 'dekaron';

/**
 * Normalized screen rectangle (0..1) reserved for Virtual Joystick so touch drags
 * starting inside this zone do not rotate the camera on mobile / iPad.
 */
export interface JoystickSafeZone {
  xMinRatio: number;
  xMaxRatio: number;
  yMinRatio: number;
  yMaxRatio: number;
}

export interface CameraPresetConfig {
  id: CameraStylePreset;
  label: string;
  followFov: number;
  shoulderOffsetX: number;
  defaultDistance: number;
  targetOffsetY: number;
  defaultPitchDeg?: number;
}

const STREET_WALK_PRESET: CameraPresetConfig = {
  id: 'street_walk',
  label: 'เดินในเมือง',
  followFov: 48,
  shoulderOffsetX: 0.4,
  defaultDistance: 11.5,
  targetOffsetY: 1.55,
  defaultPitchDeg: 24,
};

const STANDARD_PRESET: CameraPresetConfig = {
  id: 'standard',
  label: 'เดินชมเมือง RPG',
  followFov: 39,
  shoulderOffsetX: 0,
  defaultDistance: 14.5,
  targetOffsetY: 1.65,
  defaultPitchDeg: 34,
};

const OVER_SHOULDER_PRESET: CameraPresetConfig = {
  id: 'over_shoulder',
  label: 'มุมมองเยื้องไหล่',
  followFov: 55,
  shoulderOffsetX: 0.6,
  defaultDistance: 5.6,
  targetOffsetY: 1.45,
};

const WIDE_CENTER_PRESET: CameraPresetConfig = {
  id: 'wide_center',
  label: 'มุมมองกลางจอมุมกว้าง',
  followFov: 50,
  shoulderOffsetX: 0,
  defaultDistance: 8.2,
  targetOffsetY: 1.4,
};

export const CAMERA_STYLE_PRESETS: Record<CameraStylePreset, CameraPresetConfig> = {
  street_walk: STREET_WALK_PRESET,
  standard: STANDARD_PRESET,
  over_shoulder: OVER_SHOULDER_PRESET,
  wide_center: WIDE_CENTER_PRESET,
  // Backwards-compatible programmatic aliases
  default: STANDARD_PRESET,
  dragon_nest: OVER_SHOULDER_PRESET,
  dekaron: WIDE_CENTER_PRESET,
};

export interface CameraControllerOptions {
  initialMode?: CameraMode;
  initialPreset?: CameraStylePreset;
  targetOffsetY?: number;
  shoulderOffsetX?: number;
  minDistance?: number;
  maxDistance?: number;
  initialDistance?: number;
  minPitchDeg?: number;
  maxPitchDeg?: number;
  initialPitchDeg?: number;
  initialYawRad?: number;
  followFov?: number;
  closeupFov?: number;
  overviewFov?: number;
  closeupDistance?: number;
  closeupOffsetY?: number;
  followPositionDamping?: number;
  rotationDamping?: number;
  zoomDamping?: number;
  transitionDamping?: number;
  fovDamping?: number;
  mouseSensitivity?: number;
  touchSensitivity?: number;
  wheelZoomSpeed?: number;
  pinchZoomSpeed?: number;
  collisionSkinOffset?: number;
  minCollisionDistance?: number;
  minGroundHeight?: number | null;
  colliders?: THREE.Object3D[];
  /**
   * Local forward axis of character meshes in this project.
   * Characters in `lib/character_3d.ts` face +X `(1, 0, 0)` when `rotation.y === 0`.
   */
  characterForwardAxis?: THREE.Vector3;
  overviewPosition?: THREE.Vector3;
  overviewLookAt?: THREE.Vector3;
  joystickZone?: JoystickSafeZone;
  /**
   * Optional predicate to ignore touch/pointer camera rotation (e.g. belly-rub gesture).
   */
  shouldIgnorePointer?: (clientX: number, clientY: number, event: Event) => boolean;
  /**
   * When false in `'overview'` mode, wheel & pointer inputs are yielded to external
   * map controls (such as Three.js OrbitControls for free island panning).
   */
  captureInputInOverview?: boolean;
  /**
   * Gently turns follow camera yaw behind the character's movement direction when steering.
   * Automatically pauses after manual camera orbit and skips when walking toward the camera.
   */
  autoAlignYaw?: boolean;
  autoAlignSpeed?: number;
  autoAlignPauseSec?: number;
  onModeChange?: (mode: CameraMode) => void;
  onPointerLockChange?: (locked: boolean) => void;
}

interface ActiveActionZoom {
  intensity: number;
  durationSec: number;
  elapsedSec: number;
  seed: number;
}

interface TrackedTouch {
  id: number;
  x: number;
  y: number;
}

const DEG2RAD = Math.PI / 180;
const TWO_PI = Math.PI * 2;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function dampFactor(stiffness: number, dt: number): number {
  return 1 - Math.exp(-Math.max(0.01, stiffness) * dt);
}

function dampScalar(current: number, target: number, stiffness: number, dt: number): number {
  return current + (target - current) * dampFactor(stiffness, dt);
}

function shortestAngleDelta(fromRad: number, toRad: number): number {
  let diff = (toRad - fromRad) % TWO_PI;
  if (diff > Math.PI) diff -= TWO_PI;
  if (diff < -Math.PI) diff += TWO_PI;
  return diff;
}

/**
 * MMORPG 3D Camera Controller (Dragon Nest / Dekaron style)
 *
 * Pure imperative Three.js controller designed for `requestAnimationFrame` loops
 * with zero React state allocations per frame.
 */
export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement | null;

  private mode: CameraMode;
  private preset: CameraStylePreset;
  private targetMesh: THREE.Object3D | null = null;

  // Core framing & spherical orbit parameters
  private targetOffsetY: number;
  private shoulderOffsetX: number;
  private minDistance: number;
  private maxDistance: number;
  private targetDistance: number;
  private currentDistance: number;
  private collisionAdjustedDistance: number;

  private minPitchRad: number;
  private maxPitchRad: number;
  private targetYaw: number;
  private currentYaw: number;
  private targetPitch: number;
  private currentPitch: number;

  // Close-up & Overview framing parameters
  private followFov: number;
  private closeupFov: number;
  private overviewFov: number;
  private closeupDistance: number;
  private closeupOffsetY: number;
  private closeupOrbitYawOffset = 0;
  private closeupOrbitPitchRad = 6 * DEG2RAD;
  private skyGazeActive = false;
  private skyGazeBlend = 0;

  private readonly overviewPosition = new THREE.Vector3(0, 62, 66);
  private readonly overviewLookAt = new THREE.Vector3(0, 1.2, 0);
  private hasCustomOverviewGoal = false;
  private readonly customOverviewGoalPos = new THREE.Vector3();
  private readonly customOverviewGoalLookAt = new THREE.Vector3();

  // Damping & sensitivity settings
  private followPositionDamping: number;
  private rotationDamping: number;
  private zoomDamping: number;
  private transitionDamping: number;
  private fovDamping: number;
  private mouseSensitivity: number;
  private touchSensitivity: number;
  private wheelZoomSpeed: number;
  private pinchZoomSpeed: number;

  // Collision & Raycaster
  private colliders: THREE.Object3D[] = [];
  private collisionSkinOffset: number;
  private minCollisionDistance: number;
  private minGroundHeight: number | null;
  private readonly raycaster = new THREE.Raycaster();

  // Character orientation & live smoothed transforms (pre-allocated to avoid GC)
  private readonly characterForwardAxis = new THREE.Vector3(1, 0, 0);
  private readonly smoothedTargetOrigin = new THREE.Vector3();
  private readonly currentCameraPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();
  private hasInitializedAnchor = false;

  // Scratch vectors / quaternions for zero-GC 60 FPS updates
  private readonly _tmpWorldPos = new THREE.Vector3();
  private readonly _tmpQuat = new THREE.Quaternion();
  private readonly _tmpForward = new THREE.Vector3();
  private readonly _tmpRight = new THREE.Vector3();
  private readonly _tmpFocusPivot = new THREE.Vector3();
  private readonly _tmpDesiredPos = new THREE.Vector3();
  private readonly _tmpDesiredLookAt = new THREE.Vector3();
  private readonly _tmpRayDir = new THREE.Vector3();
  private readonly _tmpShakeOffset = new THREE.Vector3();

  // Action Zoom + Camera Shake envelope
  private activeActionZoom: ActiveActionZoom | null = null;

  // Input state
  private joystickZone: JoystickSafeZone;
  private shouldIgnorePointer?: (clientX: number, clientY: number, event: Event) => boolean;
  private captureInputInOverview: boolean;
  private autoAlignYaw: boolean;
  private autoAlignSpeed: number;
  private autoAlignPauseSec: number;
  private manualOrbitCooldownSec = 0;
  private activeDragButton: 0 | 2 | null = null;
  private dragMovedBeyondThreshold = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private pointerLocked = false;
  private readonly activeCameraTouches: TrackedTouch[] = [];
  private lastPinchSpan = 0;

  private onModeChange?: (mode: CameraMode) => void;
  private onPointerLockChange?: (locked: boolean) => void;

  // Bound DOM listeners for deterministic cleanup
  private readonly boundContextMenu: (e: MouseEvent) => void;
  private readonly boundMouseDown: (e: MouseEvent) => void;
  private readonly boundMouseMove: (e: MouseEvent) => void;
  private readonly boundMouseUp: (e: MouseEvent) => void;
  private readonly boundWheel: (e: WheelEvent) => void;
  private readonly boundTouchStart: (e: TouchEvent) => void;
  private readonly boundTouchMove: (e: TouchEvent) => void;
  private readonly boundTouchEnd: (e: TouchEvent) => void;
  private readonly boundPointerLockChange: () => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement | null = null,
    options: CameraControllerOptions = {}
  ) {
    this.camera = camera;
    this.domElement = domElement;

    this.preset = options.initialPreset ?? 'default';
    const presetCfg = CAMERA_STYLE_PRESETS[this.preset];

    this.mode = options.initialMode ?? 'overview';
    this.targetOffsetY = options.targetOffsetY ?? presetCfg.targetOffsetY;
    this.shoulderOffsetX = options.shoulderOffsetX ?? presetCfg.shoulderOffsetX;

    this.minDistance = options.minDistance ?? 2.5;
    this.maxDistance = Math.max(this.minDistance + 0.5, options.maxDistance ?? 14.0);
    const startDist = clamp(
      options.initialDistance ?? presetCfg.defaultDistance,
      this.minDistance,
      this.maxDistance
    );
    this.targetDistance = startDist;
    this.currentDistance = startDist;
    this.collisionAdjustedDistance = startDist;

    const minPitchDeg = options.minPitchDeg ?? -10;
    const maxPitchDeg = options.maxPitchDeg ?? 75;
    this.minPitchRad = minPitchDeg * DEG2RAD;
    this.maxPitchRad = maxPitchDeg * DEG2RAD;

    const startPitch = clamp(
      (options.initialPitchDeg ?? presetCfg.defaultPitchDeg ?? 18) * DEG2RAD,
      this.minPitchRad,
      this.maxPitchRad
    );
    this.targetPitch = startPitch;
    this.currentPitch = startPitch;

    this.targetYaw = options.initialYawRad ?? 0;
    this.currentYaw = this.targetYaw;

    this.followFov = options.followFov ?? presetCfg.followFov;
    this.closeupFov = options.closeupFov ?? 35;
    this.overviewFov = options.overviewFov ?? camera.fov;
    this.closeupDistance = options.closeupDistance ?? 2.85;
    this.closeupOffsetY = options.closeupOffsetY ?? 1.48;

    this.followPositionDamping = options.followPositionDamping ?? 12.0;
    this.rotationDamping = options.rotationDamping ?? 16.0;
    this.zoomDamping = options.zoomDamping ?? 11.0;
    this.transitionDamping = options.transitionDamping ?? 6.5;
    this.fovDamping = options.fovDamping ?? 8.0;

    this.mouseSensitivity = options.mouseSensitivity ?? 0.0046;
    this.touchSensitivity = options.touchSensitivity ?? 0.0056;
    this.wheelZoomSpeed = options.wheelZoomSpeed ?? 0.0075;
    this.pinchZoomSpeed = options.pinchZoomSpeed ?? 0.032;

    this.collisionSkinOffset = options.collisionSkinOffset ?? 0.38;
    this.minCollisionDistance = options.minCollisionDistance ?? 1.05;
    this.minGroundHeight =
      options.minGroundHeight === undefined ? 0.42 : options.minGroundHeight;
    this.raycaster.camera = this.camera;
    if (options.colliders) {
      this.setColliders(options.colliders);
    }

    if (options.characterForwardAxis && options.characterForwardAxis.lengthSq() > 0.0001) {
      this.characterForwardAxis.copy(options.characterForwardAxis).normalize();
    }
    if (options.overviewPosition) {
      this.overviewPosition.copy(options.overviewPosition);
    } else {
      this.overviewPosition.copy(camera.position);
    }
    if (options.overviewLookAt) {
      this.overviewLookAt.copy(options.overviewLookAt);
    }

    this.joystickZone = options.joystickZone ?? {
      xMinRatio: 0,
      xMaxRatio: 0.34,
      yMinRatio: 0.58,
      yMaxRatio: 1.0,
    };
    this.shouldIgnorePointer = options.shouldIgnorePointer;
    this.captureInputInOverview = options.captureInputInOverview ?? false;
    this.autoAlignYaw = options.autoAlignYaw ?? false;
    this.autoAlignSpeed = options.autoAlignSpeed ?? 1.85;
    this.autoAlignPauseSec = options.autoAlignPauseSec ?? 2.0;
    this.onModeChange = options.onModeChange;
    this.onPointerLockChange = options.onPointerLockChange;

    this.currentCameraPos.copy(camera.position);
    this.currentLookAt.copy(this.overviewLookAt);

    this.boundContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundTouchStart = this.handleTouchStart.bind(this);
    this.boundTouchMove = this.handleTouchMove.bind(this);
    this.boundTouchEnd = this.handleTouchEnd.bind(this);
    this.boundPointerLockChange = this.handlePointerLockChange.bind(this);

    this.attachListeners();
  }

  // ===========================================================================
  // Public Camera API
  // ===========================================================================

  public getMode(): CameraMode {
    return this.mode;
  }

  public getPreset(): CameraStylePreset {
    return this.preset;
  }

  public getTarget(): THREE.Object3D | null {
    return this.targetMesh;
  }

  public getShoulderOffset(): number {
    return this.shoulderOffsetX;
  }

  public setShoulderOffset(offsetX: number): void {
    this.shoulderOffsetX = clamp(offsetX, -2.5, 2.5);
  }

  public setTargetOffset(offsetY: number): void {
    this.targetOffsetY = clamp(offsetY, 0.2, 4.5);
  }

  public getDistance(): number {
    return this.currentDistance;
  }

  public setDistance(distance: number, immediate = false): void {
    this.targetDistance = clamp(distance, this.minDistance, this.maxDistance);
    if (immediate) {
      this.currentDistance = this.targetDistance;
      this.collisionAdjustedDistance = this.targetDistance;
    }
  }

  public getAngles(): { yaw: number; pitch: number } {
    return { yaw: this.currentYaw, pitch: this.currentPitch };
  }

  public setAngles(yawRad: number, pitchRad: number, immediate = false): void {
    this.targetYaw = yawRad;
    this.targetPitch = clamp(pitchRad, this.minPitchRad, this.maxPitchRad);
    if (immediate) {
      this.currentYaw = this.targetYaw;
      this.currentPitch = this.targetPitch;
    }
  }

  public setColliders(objects: THREE.Object3D[]): void {
    const solidMeshes: THREE.Object3D[] = [];
    const seen = new Set<THREE.Object3D>();
    const collect = (node: THREE.Object3D) => {
      if (node.userData?.ignoreCameraCollision === true) return;
      if (!seen.has(node) && (node as THREE.Mesh).isMesh && !(node as THREE.Sprite).isSprite) {
        const mat = (node as THREE.Mesh).material;
        let skipTranslucent = false;
        if (mat && !Array.isArray(mat)) {
          const stdMat = mat as THREE.Material & { opacity?: number; transparent?: boolean };
          if (stdMat.transparent && typeof stdMat.opacity === 'number' && stdMat.opacity < 0.82) {
            skipTranslucent = true;
          }
        }
        if (!skipTranslucent) {
          seen.add(node);
          solidMeshes.push(node);
        }
      }
      const children = node.children;
      for (let c = 0; c < children.length; c++) {
        collect(children[c]);
      }
    };

    for (let i = 0; i < objects.length; i++) {
      const root = objects[i];
      if (!root) continue;
      collect(root);
    }
    this.colliders = solidMeshes;
  }

  public setAutoAlignYaw(enabled: boolean): void {
    this.autoAlignYaw = enabled;
  }

  /**
   * Tilts the follow camera upward so players can comfortably watch sky fireworks
   * while keeping their avatar/swing/picnic mat anchored in the lower third.
   */
  public setSkyGazeMode(enabled: boolean): void {
    this.skyGazeActive = enabled;
  }

  public isSkyGazeMode(): boolean {
    return this.skyGazeActive;
  }

  /**
   * True when actively in third-person follow mode at a low street-level pitch (< 28°).
   */
  public isStreetLevelView(): boolean {
    return this.mode === 'follow' && this.currentPitch < 28 * DEG2RAD;
  }

  /**
   * Gently steers follow camera yaw behind the character's movement direction.
   * Skips while manually orbiting, during the post-drag cooldown, or when walking
   * toward the camera (`dot < -0.35`) so players can inspect their own front fashion freely.
   */
  public notifyTargetMoving(moveDirX: number, moveDirZ: number, deltaTime: number): void {
    if (!this.autoAlignYaw || this.mode !== 'follow') return;
    if (
      this.activeDragButton !== null ||
      this.activeCameraTouches.length > 0 ||
      this.isPointerLocked() ||
      this.manualOrbitCooldownSec > 0
    ) {
      return;
    }

    const len = Math.hypot(moveDirX, moveDirZ);
    if (len < 0.05) return;
    const nx = moveDirX / len;
    const nz = moveDirZ / len;

    // Camera horizontal forward = (-sin(currentYaw), -cos(currentYaw))
    const camFwdX = -Math.sin(this.currentYaw);
    const camFwdZ = -Math.cos(this.currentYaw);
    const dotForward = nx * camFwdX + nz * camFwdZ;
    if (dotForward < -0.35) {
      return;
    }

    const desiredBehindYaw = Math.atan2(-nx, -nz);
    const yawDiff = shortestAngleDelta(this.targetYaw, desiredBehindYaw);
    const dt = clamp(Number.isFinite(deltaTime) ? deltaTime : 1 / 60, 0.0005, 0.1);
    this.targetYaw += yawDiff * dampFactor(this.autoAlignSpeed, dt);
  }

  public setJoystickSafeZone(zone: JoystickSafeZone): void {
    this.joystickZone = { ...zone };
  }

  public setOverviewPose(
    position: THREE.Vector3,
    lookAt: THREE.Vector3,
    fov?: number
  ): void {
    this.overviewPosition.copy(position);
    this.overviewLookAt.copy(lookAt);
    if (typeof fov === 'number' && fov > 10 && fov < 120) {
      this.overviewFov = fov;
    }
  }

  /**
   * Smoothly glides the overview camera to inspect a specific world landmark/booth,
   * clearing automatically when the player pans or switches mode.
   */
  public focusWorldPoint(position: THREE.Vector3, lookAt: THREE.Vector3): void {
    if (this.mode !== 'overview') {
      this.setMode('overview');
    }
    this.currentCameraPos.copy(this.camera.position);
    this.customOverviewGoalPos.copy(position);
    this.customOverviewGoalLookAt.copy(lookAt);
    this.hasCustomOverviewGoal = true;
  }

  public clearCustomOverviewGoal(): void {
    this.hasCustomOverviewGoal = false;
  }

  public hasActiveOverviewGoal(): boolean {
    return this.hasCustomOverviewGoal;
  }

  /**
   * Synchronizes internal position/lookAt state from external camera controls (e.g. OrbitControls)
   * so switching from `'overview'` into `'follow'` or `'closeup'` lerps seamlessly from the exact
   * current camera pose.
   */
  public syncFromExternalCamera(externalLookAt?: THREE.Vector3): void {
    this.currentCameraPos.copy(this.camera.position);
    if (externalLookAt) {
      this.currentLookAt.copy(externalLookAt);
    }
  }

  /**
   * Applies Dragon Nest (OTS, FOV 55, shoulderOffsetX 0.6) or Dekaron (centered, wide zoom) tuning.
   */
  public applyPreset(preset: CameraStylePreset): void {
    const cfg = CAMERA_STYLE_PRESETS[preset];
    if (!cfg) return;
    this.preset = preset;
    this.followFov = cfg.followFov;
    this.shoulderOffsetX = cfg.shoulderOffsetX;
    this.targetOffsetY = cfg.targetOffsetY;
    this.targetDistance = clamp(cfg.defaultDistance, this.minDistance, this.maxDistance);
    if (typeof cfg.defaultPitchDeg === 'number') {
      this.targetPitch = clamp(cfg.defaultPitchDeg * DEG2RAD, this.minPitchRad, this.maxPitchRad);
    }
  }

  /**
   * Assigns the 3D character mesh to follow.
   */
  public setTarget(
    targetMesh: THREE.Object3D | null,
    opts?: { alignBehind?: boolean; immediate?: boolean }
  ): void {
    this.targetMesh = targetMesh;
    if (!targetMesh) {
      this.hasInitializedAnchor = false;
      return;
    }

    this.readTargetWorldPosition(targetMesh, this._tmpWorldPos);
    if (!this.hasInitializedAnchor || opts?.immediate) {
      this.smoothedTargetOrigin.copy(this._tmpWorldPos);
      this.hasInitializedAnchor = true;
    }

    if (opts?.alignBehind) {
      this.computeCharacterWorldForward(targetMesh, this._tmpForward);
      // Camera sits behind character (-forward), so camera offset points along -forward:
      // sin(yaw) = -forward.x, cos(yaw) = -forward.z => yaw = atan2(-forward.x, -forward.z)
      const behindYaw = Math.atan2(-this._tmpForward.x, -this._tmpForward.z);
      this.targetYaw = behindYaw;
      if (opts.immediate) {
        this.currentYaw = behindYaw;
      }
    }
  }

  /**
   * Switches between `'follow'`, `'closeup'`, and `'overview'` with smooth position, lookAt, and FOV damping.
   */
  public setMode(mode: CameraMode, targetMesh?: THREE.Object3D | null): void {
    const prevMode = this.mode;
    if (targetMesh !== undefined && targetMesh !== null) {
      this.setTarget(targetMesh, {
        alignBehind: mode === 'follow' && prevMode === 'overview',
      });
    }

    if (mode !== 'follow' && this.pointerLocked) {
      this.exitPointerLock();
    }

    if (mode === 'closeup') {
      this.closeupOrbitYawOffset = 0;
      this.closeupOrbitPitchRad = 5 * DEG2RAD;
      this.hasCustomOverviewGoal = false;
    } else if (mode === 'follow') {
      this.hasCustomOverviewGoal = false;
      if (prevMode === 'overview' && this.targetMesh) {
        // Seed yaw from current camera angle relative to character so entry swoop never spins 180° abruptly
        this.readTargetWorldPosition(this.targetMesh, this._tmpWorldPos);
        const dx = this.camera.position.x - this._tmpWorldPos.x;
        const dz = this.camera.position.z - this._tmpWorldPos.z;
        if (dx * dx + dz * dz > 0.25) {
          const entryYaw = Math.atan2(dx, dz);
          this.currentYaw = entryYaw;
          this.targetYaw = entryYaw;
        }
      }
    } else if (mode === 'overview') {
      this.customOverviewGoalPos.copy(this.overviewPosition);
      this.customOverviewGoalLookAt.copy(this.overviewLookAt);
      this.hasCustomOverviewGoal = true;
    }

    this.currentCameraPos.copy(this.camera.position);
    this.mode = mode;

    if (prevMode !== mode) {
      this.onModeChange?.(mode);
    }
  }

  /**
   * Triggers a punchy MMORPG impact effect: slight zoom-in + FOV punch + damped 3D camera shake.
   * Great for volleyball spikes, penalty shots, or rolling Doubles in Tycoon!
   */
  public triggerActionZoom(intensity = 1.0, durationMs = 450): void {
    const safeIntensity = clamp(intensity, 0.1, 3.0);
    const safeDurationSec = clamp(durationMs / 1000, 0.08, 3.0);
    this.activeActionZoom = {
      intensity: safeIntensity,
      durationSec: safeDurationSec,
      elapsedSec: 0,
      seed: Math.random() * 100,
    };
  }

  public requestPointerLock(): void {
    if (!this.domElement || this.mode !== 'follow') return;
    if (typeof this.domElement.requestPointerLock === 'function') {
      try {
        void this.domElement.requestPointerLock();
      } catch {
        // Ignore browser gesture restrictions
      }
    }
  }

  public exitPointerLock(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.domElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
    this.pointerLocked = false;
  }

  public togglePointerLock(): void {
    if (this.isPointerLocked()) {
      this.exitPointerLock();
    } else {
      this.requestPointerLock();
    }
  }

  public isPointerLocked(): boolean {
    return (
      this.pointerLocked &&
      typeof document !== 'undefined' &&
      document.pointerLockElement === this.domElement
    );
  }

  /**
   * Frame-rate-independent camera update called inside `requestAnimationFrame`.
   * Uses zero React `useState` calls and zero heap allocations on steady frames.
   */
  public update(deltaTime: number): void {
    const dt = clamp(Number.isFinite(deltaTime) ? deltaTime : 1 / 60, 0.0005, 0.1);
    if (this.manualOrbitCooldownSec > 0) {
      this.manualOrbitCooldownSec = Math.max(0, this.manualOrbitCooldownSec - dt);
    }

    // 1. Evaluate Action Zoom + Shake envelope (active in any mode!)
    let actionZoomPull = 0;
    let actionFovBoost = 0;
    this._tmpShakeOffset.set(0, 0, 0);

    if (this.activeActionZoom) {
      const az = this.activeActionZoom;
      az.elapsedSec += dt;
      if (az.elapsedSec >= az.durationSec) {
        this.activeActionZoom = null;
      } else {
        const progress = az.elapsedSec / az.durationSec;
        // Fast attack, smooth ease-out impulse curve
        const impulse = Math.sin(Math.PI * Math.pow(progress, 0.62));
        const decay = (1 - progress) * (1 - progress);
        actionZoomPull = 1.15 * az.intensity * impulse;
        actionFovBoost = 6.5 * az.intensity * impulse;

        const shakeAmp = 0.16 * az.intensity * decay;
        const t = az.elapsedSec * 52 + az.seed;
        this._tmpShakeOffset.set(
          Math.sin(t * 1.13) * shakeAmp,
          Math.cos(t * 1.47) * shakeAmp * 0.75,
          Math.sin(t * 0.89 + 1.3) * shakeAmp
        );
      }
    }

    // 2. Mode-specific desired position, lookAt, and base FOV
    this.skyGazeBlend = dampScalar(
      this.skyGazeBlend,
      this.skyGazeActive ? 1 : 0,
      4.2,
      dt
    );
    let desiredFov = this.overviewFov;

    if (this.mode === 'follow' && this.targetMesh) {
      desiredFov = this.followFov + 9 * this.skyGazeBlend;
      this.readTargetWorldPosition(this.targetMesh, this._tmpWorldPos);

      if (!this.hasInitializedAnchor) {
        this.smoothedTargetOrigin.copy(this._tmpWorldPos);
        this.hasInitializedAnchor = true;
      } else if (this.smoothedTargetOrigin.distanceToSquared(this._tmpWorldPos) > 400) {
        // Teleport snap if character warps > 20 units across the island
        this.smoothedTargetOrigin.copy(this._tmpWorldPos);
      } else {
        this.smoothedTargetOrigin.lerp(
          this._tmpWorldPos,
          dampFactor(this.followPositionDamping, dt)
        );
      }

      // Smooth spherical angles & zoom distance
      const yawDelta = shortestAngleDelta(this.currentYaw, this.targetYaw);
      this.currentYaw += yawDelta * dampFactor(this.rotationDamping, dt);
      this.targetPitch = clamp(this.targetPitch, this.minPitchRad, this.maxPitchRad);
      this.currentPitch = dampScalar(
        this.currentPitch,
        this.targetPitch,
        this.rotationDamping,
        dt
      );
      this.targetDistance = clamp(this.targetDistance, this.minDistance, this.maxDistance);
      this.currentDistance = dampScalar(
        this.currentDistance,
        this.targetDistance,
        this.zoomDamping,
        dt
      );

      // Over-the-shoulder right vector perpendicular to horizontal look direction
      // Camera forward horizontal = (-sin(yaw), 0, -cos(yaw)) => right = (cos(yaw), 0, -sin(yaw))
      this._tmpRight.set(Math.cos(this.currentYaw), 0, -Math.sin(this.currentYaw));

      this._tmpFocusPivot.set(
        this.smoothedTargetOrigin.x + this._tmpRight.x * this.shoulderOffsetX,
        this.smoothedTargetOrigin.y + this.targetOffsetY,
        this.smoothedTargetOrigin.z + this._tmpRight.z * this.shoulderOffsetX
      );

      const requestedDist = Math.max(
        this.minCollisionDistance,
        this.currentDistance + 3.2 * this.skyGazeBlend - actionZoomPull
      );

      const effectivePitch =
        this.currentPitch * (1 - this.skyGazeBlend) + 4 * DEG2RAD * this.skyGazeBlend;
      const cosPitch = Math.cos(effectivePitch);
      const sinPitch = Math.sin(effectivePitch);
      this._tmpRayDir.set(
        cosPitch * Math.sin(this.currentYaw),
        sinPitch,
        cosPitch * Math.cos(this.currentYaw)
      );

      // Raycast collision check from character chest/shoulder toward camera
      const safeDist = this.resolveCollisionDistance(
        this._tmpFocusPivot,
        this._tmpRayDir,
        requestedDist,
        dt
      );

      this._tmpDesiredPos
        .copy(this._tmpFocusPivot)
        .addScaledVector(this._tmpRayDir, safeDist);

      if (this.minGroundHeight !== null && this._tmpDesiredPos.y < this.minGroundHeight) {
        this._tmpDesiredPos.y = this.minGroundHeight;
      }

      this._tmpDesiredLookAt.set(
        this._tmpFocusPivot.x,
        this._tmpFocusPivot.y + 11.5 * this.skyGazeBlend,
        this._tmpFocusPivot.z
      );

      const posAlpha = dampFactor(this.followPositionDamping * 1.35, dt);
      this.currentCameraPos.lerp(this._tmpDesiredPos, posAlpha);
      this.currentLookAt.lerp(this._tmpDesiredLookAt, posAlpha);
    } else if (this.mode === 'closeup' && this.targetMesh) {
      desiredFov = this.closeupFov;
      this.readTargetWorldPosition(this.targetMesh, this._tmpWorldPos);
      if (!this.hasInitializedAnchor) {
        this.smoothedTargetOrigin.copy(this._tmpWorldPos);
        this.hasInitializedAnchor = true;
      } else {
        this.smoothedTargetOrigin.lerp(
          this._tmpWorldPos,
          dampFactor(this.followPositionDamping, dt)
        );
      }

      // Compute front direction of target character so camera frames their face/upper body
      this.computeCharacterWorldForward(this.targetMesh, this._tmpForward);
      const baseFrontYaw = Math.atan2(this._tmpForward.x, this._tmpForward.z);
      const finalFrontYaw = baseFrontYaw + this.closeupOrbitYawOffset;
      const finalPitch = clamp(
        this.closeupOrbitPitchRad,
        -8 * DEG2RAD,
        45 * DEG2RAD
      );

      const effectiveCloseDist = Math.max(1.6, this.closeupDistance - actionZoomPull * 0.45);
      const cosP = Math.cos(finalPitch);

      this._tmpFocusPivot.set(
        this.smoothedTargetOrigin.x,
        this.smoothedTargetOrigin.y + this.closeupOffsetY,
        this.smoothedTargetOrigin.z
      );

      this._tmpRayDir.set(
        cosP * Math.sin(finalFrontYaw),
        Math.sin(finalPitch),
        cosP * Math.cos(finalFrontYaw)
      );

      const safeCloseDist = this.resolveCollisionDistance(
        this._tmpFocusPivot,
        this._tmpRayDir,
        effectiveCloseDist,
        dt
      );

      this._tmpDesiredPos
        .copy(this._tmpFocusPivot)
        .addScaledVector(this._tmpRayDir, safeCloseDist);
      if (this.minGroundHeight !== null && this._tmpDesiredPos.y < this.minGroundHeight) {
        this._tmpDesiredPos.y = this.minGroundHeight;
      }

      const transAlpha = dampFactor(this.transitionDamping, dt);
      this.currentCameraPos.lerp(this._tmpDesiredPos, transAlpha);
      this.currentLookAt.lerp(this._tmpFocusPivot, transAlpha);
    } else {
      // 'overview' mode (or fallback if no targetMesh is bound yet)
      desiredFov = this.overviewFov;
      if (this.hasCustomOverviewGoal) {
        const transAlpha = dampFactor(this.transitionDamping, dt);
        this.currentCameraPos.lerp(this.customOverviewGoalPos, transAlpha);
        this.currentLookAt.lerp(this.customOverviewGoalLookAt, transAlpha);

        if (
          this.currentCameraPos.distanceToSquared(this.customOverviewGoalPos) < 0.06 &&
          this.currentLookAt.distanceToSquared(this.customOverviewGoalLookAt) < 0.04
        ) {
          this.currentCameraPos.copy(this.customOverviewGoalPos);
          this.currentLookAt.copy(this.customOverviewGoalLookAt);
          this.hasCustomOverviewGoal = false;
        }
        this.camera.position.copy(this.currentCameraPos).add(this._tmpShakeOffset);
        this.camera.lookAt(this.currentLookAt);
      } else if (this.activeActionZoom) {
        // Preserve external free-pan pose while applying temporary action shake
        this.camera.position.copy(this.currentCameraPos).add(this._tmpShakeOffset);
      }
    }

    // 3. Apply final camera position + shake & lookAt for follow / closeup modes
    if (this.mode === 'follow' || this.mode === 'closeup') {
      if (this.targetMesh) {
        this.camera.position.copy(this.currentCameraPos).add(this._tmpShakeOffset);
        this.camera.lookAt(this.currentLookAt);
      }
    }

    // 4. Smoothly interpolate camera FOV & update projection matrix only when changed
    const targetFinalFov = clamp(desiredFov + actionFovBoost, 20, 105);
    const nextFov = dampScalar(this.camera.fov, targetFinalFov, this.fovDamping, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  public dispose(): void {
    this.exitPointerLock();
    if (!this.domElement) return;
    this.domElement.removeEventListener('contextmenu', this.boundContextMenu);
    this.domElement.removeEventListener('mousedown', this.boundMouseDown);
    this.domElement.removeEventListener('wheel', this.boundWheel);
    this.domElement.removeEventListener('touchstart', this.boundTouchStart);
    this.domElement.removeEventListener('touchmove', this.boundTouchMove);
    this.domElement.removeEventListener('touchend', this.boundTouchEnd);
    this.domElement.removeEventListener('touchcancel', this.boundTouchEnd);
    if (typeof window !== 'undefined') {
      window.removeEventListener('mousemove', this.boundMouseMove);
      window.removeEventListener('mouseup', this.boundMouseUp);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    }
  }

  // ===========================================================================
  // Internal Collision & Orientation Helpers
  // ===========================================================================

  private readTargetWorldPosition(
    target: THREE.Object3D,
    outVec: THREE.Vector3
  ): THREE.Vector3 {
    target.updateWorldMatrix(true, false);
    target.getWorldPosition(outVec);
    const riderGrp = target.userData?.riderGroup as THREE.Object3D | undefined;
    if (riderGrp && riderGrp !== target) {
      outVec.y += (riderGrp.position?.y ?? 0) * (target.scale?.y ?? 1);
    }
    return outVec;
  }

  private computeCharacterWorldForward(
    target: THREE.Object3D,
    outVec: THREE.Vector3
  ): THREE.Vector3 {
    target.updateWorldMatrix(true, false);
    target.getWorldQuaternion(this._tmpQuat);
    outVec.copy(this.characterForwardAxis).applyQuaternion(this._tmpQuat);
    outVec.y = 0;
    if (outVec.lengthSq() < 0.0001) {
      outVec.set(0, 0, 1);
    } else {
      outVec.normalize();
    }
    return outVec;
  }

  private resolveCollisionDistance(
    origin: THREE.Vector3,
    unitDirection: THREE.Vector3,
    desiredDistance: number,
    dt: number
  ): number {
    let hitMaxDist = desiredDistance;

    if (this.colliders.length > 0 && desiredDistance > this.minCollisionDistance) {
      this.raycaster.camera = this.camera;
      this.raycaster.near = 0.15;
      this.raycaster.far = desiredDistance;
      this.raycaster.set(origin, unitDirection);

      try {
        const hits = this.raycaster.intersectObjects(this.colliders, false);
        for (let i = 0; i < hits.length; i++) {
          const hit = hits[i];
          // Ignore hits on the target character's own hierarchy
          if (this.targetMesh && this.isDescendantOf(hit.object, this.targetMesh)) {
            continue;
          }
          if (!hit.object.visible) continue;
          const pulledIn = Math.max(
            this.minCollisionDistance,
            hit.distance - this.collisionSkinOffset
          );
          if (pulledIn < hitMaxDist) {
            hitMaxDist = pulledIn;
          }
          break;
        }
      } catch {
        // Guard against any custom non-mesh geometry raycast edge cases
      }
    }

    // Pull inward quickly to prevent clipping; ease outward smoothly when obstacle clears
    if (hitMaxDist < this.collisionAdjustedDistance) {
      this.collisionAdjustedDistance = dampScalar(
        this.collisionAdjustedDistance,
        hitMaxDist,
        28.0,
        dt
      );
    } else {
      this.collisionAdjustedDistance = dampScalar(
        this.collisionAdjustedDistance,
        hitMaxDist,
        9.0,
        dt
      );
    }

    return clamp(this.collisionAdjustedDistance, this.minCollisionDistance, desiredDistance);
  }

  private isDescendantOf(obj: THREE.Object3D, root: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === root) return true;
      cur = cur.parent;
    }
    return false;
  }

  // ===========================================================================
  // DOM Event Listeners (PC Right-Drag / PointerLock / Wheel + Mobile Touch/Pinch)
  // ===========================================================================

  private attachListeners(): void {
    if (!this.domElement) return;
    this.domElement.addEventListener('contextmenu', this.boundContextMenu);
    this.domElement.addEventListener('mousedown', this.boundMouseDown);
    this.domElement.addEventListener('wheel', this.boundWheel, { passive: false });
    this.domElement.addEventListener('touchstart', this.boundTouchStart, { passive: true });
    this.domElement.addEventListener('touchmove', this.boundTouchMove, { passive: false });
    this.domElement.addEventListener('touchend', this.boundTouchEnd, { passive: true });
    this.domElement.addEventListener('touchcancel', this.boundTouchEnd, { passive: true });

    if (typeof window !== 'undefined') {
      window.addEventListener('mousemove', this.boundMouseMove);
      window.addEventListener('mouseup', this.boundMouseUp);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerlockchange', this.boundPointerLockChange);
    }
  }

  private isInteractiveModeActive(): boolean {
    if (this.mode === 'follow' || this.mode === 'closeup') return true;
    return this.captureInputInOverview;
  }

  private isInsideJoystickZone(clientX: number, clientY: number): boolean {
    if (!this.domElement) return false;
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const rx = (clientX - rect.left) / rect.width;
    const ry = (clientY - rect.top) / rect.height;
    const z = this.joystickZone;
    return (
      rx >= z.xMinRatio &&
      rx <= z.xMaxRatio &&
      ry >= z.yMinRatio &&
      ry <= z.yMaxRatio
    );
  }

  private applyOrbitDelta(deltaPixelsX: number, deltaPixelsY: number, sensitivity: number): void {
    this.manualOrbitCooldownSec = this.autoAlignPauseSec;
    if (this.mode === 'closeup') {
      this.closeupOrbitYawOffset -= deltaPixelsX * sensitivity;
      this.closeupOrbitPitchRad = clamp(
        this.closeupOrbitPitchRad + deltaPixelsY * sensitivity,
        -8 * DEG2RAD,
        45 * DEG2RAD
      );
      return;
    }

    this.targetYaw -= deltaPixelsX * sensitivity;
    this.targetPitch = clamp(
      this.targetPitch + deltaPixelsY * sensitivity,
      this.minPitchRad,
      this.maxPitchRad
    );
  }

  private handlePointerLockChange(): void {
    const locked = Boolean(
      this.domElement &&
        typeof document !== 'undefined' &&
        document.pointerLockElement === this.domElement
    );
    this.pointerLocked = locked;
    this.onPointerLockChange?.(locked);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.isInteractiveModeActive()) return;
    // Support both Right-Click drag (button === 2) and Left-Click drag (button === 0)
    if (e.button === 2 || e.button === 0) {
      if (this.shouldIgnorePointer?.(e.clientX, e.clientY, e)) return;
      this.activeDragButton = e.button as 0 | 2;
      this.dragMovedBeyondThreshold = e.button === 2;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.isInteractiveModeActive()) return;

    if (this.isPointerLocked()) {
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      if (mx !== 0 || my !== 0) {
        this.applyOrbitDelta(mx, my, this.mouseSensitivity * 0.85);
      }
      return;
    }

    if (this.activeDragButton === null) return;
    const expectedMask = this.activeDragButton === 2 ? 2 : 1;
    if ((e.buttons & expectedMask) === 0) {
      this.activeDragButton = null;
      this.dragMovedBeyondThreshold = false;
      return;
    }

    if (!this.dragMovedBeyondThreshold) {
      if (Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY) < 4) {
        return;
      }
      this.dragMovedBeyondThreshold = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }

    const dx = e.clientX - this.lastMouseX;
    const dy = e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;

    this.applyOrbitDelta(dx, dy, this.mouseSensitivity);
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === this.activeDragButton) {
      this.activeDragButton = null;
      this.dragMovedBeyondThreshold = false;
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.isInteractiveModeActive()) return;
    e.preventDefault();
    e.stopPropagation();

    const delta = clamp(e.deltaY, -180, 180);
    if (this.mode === 'closeup') {
      this.closeupDistance = clamp(
        this.closeupDistance + delta * this.wheelZoomSpeed * 0.45,
        1.75,
        5.0
      );
      return;
    }

    this.targetDistance = clamp(
      this.targetDistance + delta * this.wheelZoomSpeed,
      this.minDistance,
      this.maxDistance
    );
  }

  private handleTouchStart(e: TouchEvent): void {
    if (!this.isInteractiveModeActive()) return;

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const targetEl = t.target as HTMLElement | null;
      if (targetEl?.closest?.('[data-joystick-zone]')) continue;
      if (this.isInsideJoystickZone(t.clientX, t.clientY)) continue;
      if (this.shouldIgnorePointer?.(t.clientX, t.clientY, e)) continue;

      if (!this.activeCameraTouches.some((ct) => ct.id === t.identifier)) {
        this.activeCameraTouches.push({
          id: t.identifier,
          x: t.clientX,
          y: t.clientY,
        });
      }
    }

    if (this.activeCameraTouches.length >= 2) {
      const a = this.activeCameraTouches[0];
      const b = this.activeCameraTouches[1];
      this.lastPinchSpan = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }

  private handleTouchMove(e: TouchEvent): void {
    if (!this.isInteractiveModeActive()) return;
    if (this.activeCameraTouches.length === 0) return;

    if (this.activeCameraTouches.length === 1) {
      const tracked = this.activeCameraTouches[0];
      let match: Touch | null = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === tracked.id) {
          match = e.touches[i];
          break;
        }
      }
      if (!match) return;

      const dx = match.clientX - tracked.x;
      const dy = match.clientY - tracked.y;
      tracked.x = match.clientX;
      tracked.y = match.clientY;

      if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
        e.preventDefault();
        this.applyOrbitDelta(dx, dy, this.touchSensitivity);
      }
      return;
    }

    // 2-Finger Pinch Zoom
    const tA = this.findTouchById(e.touches, this.activeCameraTouches[0].id);
    const tB = this.findTouchById(e.touches, this.activeCameraTouches[1].id);
    if (!tA || !tB) return;

    e.preventDefault();
    this.activeCameraTouches[0].x = tA.clientX;
    this.activeCameraTouches[0].y = tA.clientY;
    this.activeCameraTouches[1].x = tB.clientX;
    this.activeCameraTouches[1].y = tB.clientY;

    const span = Math.hypot(tA.clientX - tB.clientX, tA.clientY - tB.clientY);
    if (this.lastPinchSpan > 0) {
      const pinchDelta = this.lastPinchSpan - span;
      if (this.mode === 'closeup') {
        this.closeupDistance = clamp(
          this.closeupDistance + pinchDelta * this.pinchZoomSpeed * 0.45,
          1.75,
          5.0
        );
      } else {
        this.targetDistance = clamp(
          this.targetDistance + pinchDelta * this.pinchZoomSpeed,
          this.minDistance,
          this.maxDistance
        );
      }
    }
    this.lastPinchSpan = span;
  }

  private handleTouchEnd(e: TouchEvent): void {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const endedId = e.changedTouches[i].identifier;
      const idx = this.activeCameraTouches.findIndex((ct) => ct.id === endedId);
      if (idx !== -1) {
        this.activeCameraTouches.splice(idx, 1);
      }
    }
    if (this.activeCameraTouches.length < 2) {
      this.lastPinchSpan = 0;
    }
  }

  private findTouchById(list: TouchList, id: number): Touch | null {
    for (let i = 0; i < list.length; i++) {
      if (list[i].identifier === id) return list[i];
    }
    return null;
  }
}
