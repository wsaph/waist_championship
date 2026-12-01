/**
 * Pure TypeScript 2D Obstacle Collision & Sliding Resolution Engine.
 * Zero React imports — used both on the 3D Island (buildings, landmarks, houses)
 * and inside private 3D Player Houses (walls & solid furniture).
 */

export interface ObstacleBox {
  id: string;
  kind: 'box';
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  /** Optional Y-axis rotation in radians (matches Three.js Object3D.rotation.y) */
  rotY?: number;
  label?: string;
}

export interface ObstacleCircle {
  id: string;
  kind: 'circle';
  cx: number;
  cz: number;
  radius: number;
  label?: string;
}

export type IslandObstacle = ObstacleBox | ObstacleCircle;

export interface WalkBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WalkStepInput {
  fromX: number;
  fromZ: number;
  deltaX: number;
  deltaZ: number;
  actorRadius: number;
  bounds: WalkBounds;
  obstacles: readonly IslandObstacle[];
}

export interface WalkStepResult {
  x: number;
  z: number;
  collided: boolean;
  hitObstacleIds: string[];
}

export interface IslandLayoutObstacleSpec {
  cafePos: { x: number; z: number };
  fortunePos: { x: number; z: number };
  onsenCenter: { x: number; z: number };
  foodZoneCenter: { x: number; z: number };
  questBoardPos: { x: number; z: number };
  finishersPodiumPos: { x: number; z: number };
  sportsCourtyardX: number;
  extraObstacles?: readonly IslandObstacle[];
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Resolves overlap between a 2D actor circle (x, z, actorRadius) and a single obstacle.
 * Supports axis-aligned boxes, rotated boxes (matching Three.js Y-rotation), and circles.
 */
export function resolveCircleVsObstacle(
  x: number,
  z: number,
  actorRadius: number,
  obs: IslandObstacle
): { x: number; z: number; hit: boolean } {
  if (obs.kind === 'circle') {
    const dx = x - obs.cx;
    const dz = z - obs.cz;
    const minDist = obs.radius + actorRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq >= minDist * minDist) {
      return { x, z, hit: false };
    }
    const dist = Math.sqrt(distSq);
    if (dist < 1e-6) {
      return { x: obs.cx, z: obs.cz + minDist, hit: true };
    }
    const push = minDist - dist;
    return {
      x: x + (dx / dist) * push,
      z: z + (dz / dist) * push,
      hit: true,
    };
  }

  // Three.js rotation around +Y maps local (lx, lz) -> world:
  //   wx = cx + lx * cos(r) + lz * sin(r)
  //   wz = cz - lx * sin(r) + lz * cos(r)
  // Inverse (world -> local):
  //   lx =  dx * cos(r) - dz * sin(r)
  //   lz =  dx * sin(r) + dz * cos(r)
  const rotY = obs.rotY ?? 0;
  const cosR = rotY !== 0 ? Math.cos(rotY) : 1;
  const sinR = rotY !== 0 ? Math.sin(rotY) : 0;

  const relX = x - obs.cx;
  const relZ = z - obs.cz;
  const localX = relX * cosR - relZ * sinR;
  const localZ = relX * sinR + relZ * cosR;

  const clampedX = clamp(localX, -obs.halfW, obs.halfW);
  const clampedZ = clamp(localZ, -obs.halfD, obs.halfD);

  const diffX = localX - clampedX;
  const diffZ = localZ - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  if (distSq >= actorRadius * actorRadius) {
    return { x, z, hit: false };
  }

  let nextLocalX = localX;
  let nextLocalZ = localZ;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = actorRadius - dist;
    nextLocalX += (diffX / dist) * push;
    nextLocalZ += (diffZ / dist) * push;
  } else {
    // Actor center is inside the box — push out along the shallowest face
    const penX = obs.halfW + actorRadius - Math.abs(localX);
    const penZ = obs.halfD + actorRadius - Math.abs(localZ);
    if (penX < penZ) {
      nextLocalX = (localX >= 0 ? 1 : -1) * (obs.halfW + actorRadius);
    } else {
      nextLocalZ = (localZ >= 0 ? 1 : -1) * (obs.halfD + actorRadius);
    }
  }

  // Transform back to world space
  const worldX = obs.cx + nextLocalX * cosR + nextLocalZ * sinR;
  const worldZ = obs.cz - nextLocalX * sinR + nextLocalZ * cosR;
  return { x: worldX, z: worldZ, hit: true };
}

/**
 * Checks whether point (x, z) with actorRadius overlaps any obstacle.
 */
export function isPointBlockedByObstacles(
  x: number,
  z: number,
  actorRadius: number,
  obstacles: readonly IslandObstacle[]
): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    if (resolveCircleVsObstacle(x, z, actorRadius, obstacles[i]).hit) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves a single movement step with smooth wall sliding across multiple obstacles
 * and outer walk bounds. Runs 3 relaxation passes so corners never jitter or tunnel.
 */
export function resolveWalkStep(input: WalkStepInput): WalkStepResult {
  const { fromX, fromZ, deltaX, deltaZ, actorRadius, bounds, obstacles } = input;
  let x = clamp(fromX + deltaX, bounds.minX, bounds.maxX);
  let z = clamp(fromZ + deltaZ, bounds.minZ, bounds.maxZ);
  let collided = false;
  const hitSet = new Set<string>();

  for (let pass = 0; pass < 3; pass++) {
    let anyHitThisPass = false;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const res = resolveCircleVsObstacle(x, z, actorRadius, obs);
      if (res.hit) {
        x = res.x;
        z = res.z;
        collided = true;
        anyHitThisPass = true;
        hitSet.add(obs.id);
      }
    }
    x = clamp(x, bounds.minX, bounds.maxX);
    z = clamp(z, bounds.minZ, bounds.maxZ);
    if (!anyHitThisPass) break;
  }

  return {
    x,
    z,
    collided,
    hitObstacleIds: Array.from(hitSet),
  };
}

/**
 * Projects a Tap-to-Walk destination outside any solid obstacle so tapping inside
 * a building or piece of furniture walks cleanly up to its nearest outer edge.
 */
export function projectWalkTargetOutsideObstacles(
  targetX: number,
  targetZ: number,
  actorRadius: number,
  bounds: WalkBounds,
  obstacles: readonly IslandObstacle[]
): { x: number; z: number; adjusted: boolean } {
  const res = resolveWalkStep({
    fromX: targetX,
    fromZ: targetZ,
    deltaX: 0,
    deltaZ: 0,
    actorRadius: actorRadius + 0.12,
    bounds,
    obstacles,
  });
  return {
    x: res.x,
    z: res.z,
    adjusted: res.collided,
  };
}

/**
 * Generates accurate 2D solid colliders for all permanent 3D island landmarks
 * plus any dynamic obstacles (such as player houses in the North Village).
 */
export function buildDefaultIslandObstacles(
  layout: IslandLayoutObstacleSpec
): IslandObstacle[] {
  const obstacles: IslandObstacle[] = [
    {
      id: 'landmark_pet_cafe',
      kind: 'box',
      cx: layout.cafePos.x,
      cz: layout.cafePos.z,
      halfW: 2.65,
      halfD: 2.35,
      rotY: 0.28,
      label: 'Pet Café',
    },
    {
      id: 'landmark_fortune_booth',
      kind: 'box',
      cx: layout.fortunePos.x,
      cz: layout.fortunePos.z,
      halfW: 1.95,
      halfD: 1.75,
      rotY: 0.2,
      label: 'ซุ้มแม่หมอพยากรณ์',
    },
    {
      id: 'landmark_onsen',
      kind: 'circle',
      cx: layout.onsenCenter.x,
      cz: layout.onsenCenter.z,
      radius: 4.15,
      label: 'บ่อออนเซ็นฮอกไกโด',
    },
    {
      id: 'landmark_food_zone',
      kind: 'box',
      cx: layout.foodZoneCenter.x - 1.2,
      cz: layout.foodZoneCenter.z,
      halfW: 3.1,
      halfD: 3.4,
      label: 'ซุ้มอาหารสายกิน',
    },
    {
      id: 'landmark_quest_board',
      kind: 'box',
      cx: layout.questBoardPos.x,
      cz: layout.questBoardPos.z,
      halfW: 1.75,
      halfD: 0.72,
      rotY: 0.14,
      label: 'กระดานเควส',
    },
    {
      id: 'landmark_finishers_podium',
      kind: 'box',
      cx: layout.finishersPodiumPos.x,
      cz: layout.finishersPodiumPos.z,
      halfW: 1.55,
      halfD: 1.95,
      label: 'แท่นผู้พิชิต 100%',
    },
    {
      id: 'landmark_ice_monument',
      kind: 'circle',
      cx: layout.sportsCourtyardX,
      cz: 0,
      radius: 3.65,
      label: 'ประติมากรรมน้ำแข็งกลางลานกีฬา',
    },
  ];

  if (layout.extraObstacles && layout.extraObstacles.length > 0) {
    obstacles.push(...layout.extraObstacles);
  }
  return obstacles;
}
