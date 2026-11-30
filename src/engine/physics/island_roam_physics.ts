import * as THREE from 'three';

export interface IslandBounds {
  centerX: number;
  width: number;
  depth: number;
  edgePadding?: number;
}

export interface IslandRoamStepInput {
  currentX: number;
  currentZ: number;
  inputRight: number;
  inputForward: number;
  cameraWorldDirection: THREE.Vector3;
  walkTarget: THREE.Vector3 | null;
  speedPerFrame?: number;
  sprintMultiplier?: number;
  isSprinting?: boolean;
  bounds: IslandBounds;
}

export interface IslandRoamStepResult {
  nextX: number;
  nextZ: number;
  dx: number;
  dz: number;
  facingY: number | null;
  isWalking: boolean;
  reachedWalkTarget: boolean;
}

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveVec = new THREE.Vector3();

/**
 * Pure 60 FPS island character movement & boundary clamping physics (zero React state).
 */
export function stepIslandRoamMovement(params: IslandRoamStepInput): IslandRoamStepResult {
  const {
    currentX,
    currentZ,
    inputRight,
    inputForward,
    cameraWorldDirection,
    walkTarget,
    speedPerFrame = 0.16,
    sprintMultiplier = 1.45,
    isSprinting = false,
    bounds,
  } = params;

  let dx = 0;
  let dz = 0;
  let isWalking = false;
  let reachedWalkTarget = false;

  if (Math.abs(inputRight) > 0.01 || Math.abs(inputForward) > 0.01) {
    _camFwd.copy(cameraWorldDirection);
    _camFwd.y = 0;
    if (_camFwd.lengthSq() > 0.0001) {
      _camFwd.normalize();
    } else {
      _camFwd.set(0, 0, -1);
    }
    _camRight.set(-_camFwd.z, 0, _camFwd.x).normalize();

    _moveVec
      .set(0, 0, 0)
      .addScaledVector(_camRight, inputRight)
      .addScaledVector(_camFwd, inputForward);

    const len = _moveVec.length();
    if (len > 0.0001) {
      const analogScale = Math.min(1, Math.hypot(inputRight, inputForward));
      _moveVec.divideScalar(len).multiplyScalar(analogScale);
      dx = _moveVec.x;
      dz = _moveVec.z;
      isWalking = true;
      reachedWalkTarget = true; // Manual input cancels click-to-walk target
    }
  } else if (walkTarget) {
    const toX = walkTarget.x - currentX;
    const toZ = walkTarget.z - currentZ;
    const dist = Math.hypot(toX, toZ);
    if (dist > 0.25) {
      dx = toX / dist;
      dz = toZ / dist;
      isWalking = true;
    } else {
      reachedWalkTarget = true;
    }
  }

  if (!isWalking) {
    return {
      nextX: currentX,
      nextZ: currentZ,
      dx: 0,
      dz: 0,
      facingY: null,
      isWalking: false,
      reachedWalkTarget,
    };
  }

  const pad = bounds.edgePadding ?? 1.8;
  const minX = bounds.centerX - bounds.width / 2 + pad;
  const maxX = bounds.centerX + bounds.width / 2 - pad;
  const maxZ = bounds.depth / 2 - pad;

  const effectiveSpeed = speedPerFrame * (isSprinting ? sprintMultiplier : 1);
  const nextX = Math.max(minX, Math.min(maxX, currentX + dx * effectiveSpeed));
  const nextZ = Math.max(-maxZ, Math.min(maxZ, currentZ + dz * effectiveSpeed));
  const facingY = Math.atan2(-dz, dx);

  return {
    nextX,
    nextZ,
    dx,
    dz,
    facingY,
    isWalking: true,
    reachedWalkTarget,
  };
}

/**
 * Evaluates ocean shoreline proximity & outward cast direction `(dx, dz)` for 3D fishing.
 */
export function evaluateOceanShoreProximity(
  x: number,
  z: number,
  bounds: IslandBounds,
  triggerThreshold = 2.8
): { nearOcean: boolean; oceanDirX: number; oceanDirZ: number } {
  const pad = bounds.edgePadding ?? 1.8;
  const edgeMinX = bounds.centerX - bounds.width / 2 + pad;
  const edgeMaxX = bounds.centerX + bounds.width / 2 - pad;
  const edgeMaxZ = bounds.depth / 2 - pad;

  const dLeft = x - edgeMinX;
  const dRight = edgeMaxX - x;
  const dTop = z - -edgeMaxZ;
  const dBottom = edgeMaxZ - z;
  const minDist = Math.min(dLeft, dRight, dTop, dBottom);
  const nearOcean = minDist < triggerThreshold;

  if (!nearOcean) {
    return { nearOcean: false, oceanDirX: 0, oceanDirZ: 1 };
  }
  if (minDist === dLeft) return { nearOcean: true, oceanDirX: -1, oceanDirZ: 0 };
  if (minDist === dRight) return { nearOcean: true, oceanDirX: 1, oceanDirZ: 0 };
  if (minDist === dTop) return { nearOcean: true, oceanDirX: 0, oceanDirZ: -1 };
  return { nearOcean: true, oceanDirX: 0, oceanDirZ: 1 };
}
