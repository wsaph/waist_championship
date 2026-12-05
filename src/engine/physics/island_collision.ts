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

export interface WalkRect {
  id?: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Walkable extensions for the East Snow Fort Bridge & Islet (`เกาะป้อมหิมะฝั่งตะวันออก`).
 * Kept strictly separate from `ISLAND_PIER_WALK_SPECS` so crossing the snow bridge
 * or walking around the Snowball Arena never falsely triggers coastal fishing prompts.
 */
export const SNOWBALL_ISLET_WALK_EXTENSIONS: readonly WalkRect[] = [
  {
    id: 'snowball_bridge',
    minX: 76.5,
    maxX: 96.0,
    minZ: -3.05,
    maxZ: 3.05,
  },
  {
    id: 'snowball_islet',
    minX: 93.2,
    maxX: 118.5,
    minZ: -11.2,
    maxZ: 11.2,
  },
];

/**
 * Computes an intermediate bridge-head waypoint when Tap-to-Walk / Minimap navigation
 * crosses between the Main Hokkaido Island and the East Snow Fort Islet (`+X`),
 * preventing straight-line steering from getting stuck on the shoreline, the Ice Monument,
 * or oscillating when the click destination is on the wooden bridge itself.
 */
export function resolveIslandBridgeSteerTarget(
  fromX: number,
  fromZ: number,
  targetX: number,
  targetZ: number
): { x: number; z: number } {
  const MAIN_MAX_X = 79.4;
  const ISLET_MIN_X = 93.4;
  const BRIDGE_SAFE_Z = 2.45;

  const fromZone: 'main' | 'bridge' | 'islet' =
    fromX < MAIN_MAX_X ? 'main' : fromX > ISLET_MIN_X ? 'islet' : 'bridge';
  const targetZone: 'main' | 'bridge' | 'islet' =
    targetX < MAIN_MAX_X ? 'main' : targetX > ISLET_MIN_X ? 'islet' : 'bridge';

  // Same zone (including bridge -> bridge): walk directly to destination!
  if (fromZone === targetZone) {
    return { x: targetX, z: targetZ };
  }

  // Main Island -> Bridge or East Snow Fort Islet
  if (fromZone === 'main') {
    // Route smoothly around the central East Ice Monument at (58.5, 0) radius 5.0
    if (fromX < 62.5 && Math.abs(fromZ) < 6.5) {
      return { x: 63.5, z: fromZ >= 0 ? 8.2 : -8.2 };
    }
    // Line up cleanly with the wide bridge throat without ever pulling backwards
    if (Math.abs(fromZ) > BRIDGE_SAFE_Z) {
      return { x: Math.max(fromX + 0.5, 78.6), z: 0.0 };
    }
    if (targetZone === 'bridge') {
      return { x: targetX, z: clamp(targetZ, -BRIDGE_SAFE_Z, BRIDGE_SAFE_Z) };
    }
    // Aim straight onto the islet central gateway so we pass cleanly between the North/South snow forts
    return { x: 96.5, z: 0.0 };
  }

  // East Snow Fort Islet -> Bridge or Main Island
  if (fromZone === 'islet') {
    // Line up cleanly with the islet bridge throat without ever pulling backwards
    if (Math.abs(fromZ) > BRIDGE_SAFE_Z) {
      return { x: Math.min(fromX - 0.5, 94.2), z: 0.0 };
    }
    if (targetZone === 'bridge') {
      return { x: targetX, z: clamp(targetZ, -BRIDGE_SAFE_Z, BRIDGE_SAFE_Z) };
    }
    // Aim straight across onto the main island shore
    return { x: 78.2, z: 0.0 };
  }

  // Starting ON the Bridge -> heading to Main Island or East Snow Fort Islet
  if (targetZone === 'islet') {
    if (Math.abs(targetZ) <= BRIDGE_SAFE_Z) {
      return { x: targetX, z: targetZ };
    }
    return { x: 96.5, z: 0.0 };
  }
  // Bridge -> Main Island
  if (Math.abs(targetZ) <= BRIDGE_SAFE_Z) {
    return { x: targetX, z: targetZ };
  }
  return { x: 78.2, z: 0.0 };
}

export interface WalkBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Optional rounded corner radius for organic rounded-rectangle islands. */
  cornerRadius?: number;
  /** Optional walkable rectangular extensions protruding outside the main shore (e.g. wooden piers & south terrace). */
  extensions?: readonly WalkRect[];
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
  cafeRotY?: number;
  cafeHalfW?: number;
  cafeHalfD?: number;
  fortunePos: { x: number; z: number };
  fortuneRotY?: number;
  fortuneRadius?: number;
  onsenCenter: { x: number; z: number };
  onsenRadius?: number;
  foodZoneCenter: { x: number; z: number };
  foodZoneRotY?: number;
  foodHalfW?: number;
  foodHalfD?: number;
  foodBackOffset?: number;
  questBoardPos: { x: number; z: number };
  questBoardRotY?: number;
  questHalfW?: number;
  questHalfD?: number;
  finishersPodiumPos: { x: number; z: number };
  podiumHalfW?: number;
  podiumHalfD?: number;
  sportsCourtyardX: number;
  iceMonumentRadius?: number;
  fountainPos?: { x: number; z: number };
  fountainRadius?: number;
  realEstatePos?: { x: number; z: number };
  realEstateRotY?: number;
  realEstateHalfW?: number;
  realEstateHalfD?: number;
  lighthousePos?: { x: number; z: number };
  lighthouseRadius?: number;
  extraObstacles?: readonly IslandObstacle[];
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clampPointToRoundedCore(
  x: number,
  z: number,
  bounds: WalkBounds
): { x: number; z: number; clamped: boolean } {
  const rawCorner = bounds.cornerRadius ?? 0;
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cz = (bounds.minZ + bounds.maxZ) * 0.5;
  const halfW = Math.max(0.1, (bounds.maxX - bounds.minX) * 0.5);
  const halfD = Math.max(0.1, (bounds.maxZ - bounds.minZ) * 0.5);
  const r = Math.max(0, Math.min(rawCorner, halfW - 0.1, halfD - 0.1));

  if (r <= 1e-4) {
    const nx = clamp(x, bounds.minX, bounds.maxX);
    const nz = clamp(z, bounds.minZ, bounds.maxZ);
    return { x: nx, z: nz, clamped: nx !== x || nz !== z };
  }

  let lx = clamp(x - cx, -halfW, halfW);
  let lz = clamp(z - cz, -halfD, halfD);
  let clamped = cx + lx !== x || cz + lz !== z;

  const innerHalfW = halfW - r;
  const innerHalfD = halfD - r;
  const absX = Math.abs(lx);
  const absZ = Math.abs(lz);

  if (absX > innerHalfW && absZ > innerHalfD) {
    const dx = absX - innerHalfW;
    const dz = absZ - innerHalfD;
    const distSq = dx * dx + dz * dz;
    if (distSq > r * r) {
      const dist = Math.sqrt(distSq);
      const scale = r / dist;
      lx = Math.sign(lx) * (innerHalfW + dx * scale);
      lz = Math.sign(lz) * (innerHalfD + dz * scale);
      clamped = true;
    }
  }

  return { x: cx + lx, z: cz + lz, clamped };
}

/**
 * Clamps a 2D point (x, z) smoothly inside a rectangular or rounded-rectangle WalkBounds
 * unioned with any optional walkable pier/terrace extensions.
 */
export function clampPointToRoundedBounds(
  x: number,
  z: number,
  bounds: WalkBounds
): { x: number; z: number; clamped: boolean } {
  const core = clampPointToRoundedCore(x, z, bounds);
  if (!core.clamped) return core;

  const exts = bounds.extensions;
  if (!exts || exts.length === 0) return core;

  let bestX = core.x;
  let bestZ = core.z;
  let bestDistSq = (core.x - x) * (core.x - x) + (core.z - z) * (core.z - z);

  for (let i = 0; i < exts.length; i++) {
    const ext = exts[i];
    const ex = clamp(x, ext.minX, ext.maxX);
    const ez = clamp(z, ext.minZ, ext.maxZ);
    if (ex === x && ez === z) {
      return { x, z, clamped: false };
    }
    const dSq = (ex - x) * (ex - x) + (ez - z) * (ez - z);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = ex;
      bestZ = ez;
    }
  }

  return { x: bestX, z: bestZ, clamped: true };
}

export interface FishingPierZone {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  castDirX: number;
  castDirZ: number;
}

/**
 * Evaluates whether a player at (x, z) can fish — supporting BOTH wooden fishing piers /
 * south ocean overlook terrace AND the entire rounded island coastline.
 */
export function evaluateIslandShoreAndPierFishing(
  x: number,
  z: number,
  outerIslandBounds: WalkBounds,
  piers: readonly FishingPierZone[] = [],
  shoreThreshold = 3.8
): { nearOcean: boolean; normalX: number; normalZ: number; pierId: string | null } {
  for (let i = 0; i < piers.length; i++) {
    const p = piers[i];
    if (x >= p.minX - 0.4 && x <= p.maxX + 0.4 && z >= p.minZ - 0.4 && z <= p.maxZ + 0.4) {
      // Trigger fishing as soon as the player steps onto the ocean-facing outer half of the pier/terrace
      const onWestOuter = p.castDirX < 0 && x <= p.maxX - 2.0;
      const onEastOuter = p.castDirX > 0 && x >= p.minX + 2.0;
      const onSouthOuter = p.castDirZ > 0 && z >= p.maxZ - 4.8;
      if (onWestOuter || onEastOuter || onSouthOuter) {
        return {
          nearOcean: true,
          normalX: p.castDirX,
          normalZ: p.castDirZ,
          pierId: p.id,
        };
      }
    }
  }
  // Crossing the East Snow Fort wooden bridge or standing on the Snowball Arena islet
  // must never falsely trigger the main island's east-shore fishing prompt.
  const onSnowballBridge = x >= 77.2 && x <= 95.8 && Math.abs(z) <= 3.8;
  const onSnowballIslet = x >= 93.0 && x <= 120.5 && Math.abs(z) <= 13.0;
  if (onSnowballBridge || onSnowballIslet) {
    return {
      nearOcean: false,
      normalX: 1,
      normalZ: 0,
      pierId: null,
    };
  }
  const shore = computeDistanceToRoundedShore(x, z, outerIslandBounds);
  return {
    nearOcean: shore.dist <= shoreThreshold,
    normalX: shore.normalX,
    normalZ: shore.normalZ,
    pierId: null,
  };
}

/**
 * Builds selective solid 2D colliders for the Sumo Dohyo's 4 roof pillars and the Taekwondo
 * Dojang's back wall & front pillars while leaving both court floors completely open/walkable
 * so proximity game triggers work cleanly without walking through walls at street level.
 */
export function buildSportsZoneStructureObstacles(spec: {
  sumo?: { x: number; z: number; rotY: number; scaleX: number; scaleZ: number };
  taekwondo?: { x: number; z: number; rotY: number; scaleX: number; scaleZ: number };
  partyboard?: { x: number; z: number; radius?: number };
  snowball?: { x: number; z: number };
}): IslandObstacle[] {
  const out: IslandObstacle[] = [];

  if (spec.sumo) {
    const { x, z, rotY, scaleX, scaleZ } = spec.sumo;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const localPillars: ReadonlyArray<[number, number]> = [
      [-2.35, -2.25],
      [2.35, -2.25],
      [-2.35, 2.25],
      [2.35, 2.25],
    ];
    localPillars.forEach(([lx, lz], idx) => {
      const sx = lx * scaleX;
      const sz = lz * scaleZ;
      const wx = x + sx * cosR + sz * sinR;
      const wz = z - sx * sinR + sz * cosR;
      out.push({
        id: `sports_sumo_pillar_${idx}`,
        kind: 'circle',
        cx: wx,
        cz: wz,
        radius: 0.45,
        label: 'เสาสนามซูโม่',
      });
    });
  }

  if (spec.taekwondo) {
    const { x, z, rotY, scaleX, scaleZ } = spec.taekwondo;
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    // Back solid wall at local (0, -1.9), width 4.6 * scaleX, depth 0.35 * scaleZ
    const backLz = -1.9 * scaleZ;
    out.push({
      id: 'sports_tkd_back_wall',
      kind: 'box',
      cx: x + backLz * sinR,
      cz: z + backLz * cosR,
      halfW: 2.35 * scaleX,
      halfD: 0.32 * scaleZ,
      rotY,
      label: 'ผนังโดจังเทควันโด',
    });
    // 2 front corner pillars at local (±2.25, +1.85)
    ([-2.25, 2.25] as const).forEach((lx, idx) => {
      const sx = lx * scaleX;
      const sz = 1.85 * scaleZ;
      out.push({
        id: `sports_tkd_pillar_${idx}`,
        kind: 'circle',
        cx: x + sx * cosR + sz * sinR,
        cz: z - sx * sinR + sz * cosR,
        radius: 0.42,
        label: 'เสาโดจังเทควันโด',
      });
    });
  }

  if (spec.partyboard) {
    out.push({
      id: 'sports_partyboard_table',
      kind: 'circle',
      cx: spec.partyboard.x,
      cz: spec.partyboard.z,
      radius: spec.partyboard.radius ?? 2.9,
      label: 'โต๊ะบอร์ดเกมปาร์ตี้',
    });
  }

  if (spec.snowball) {
    // Giant Jolly Snowman Referee at north rim of the East Snow Fort Islet (leaves arena floor open!)
    out.push({
      id: 'sports_snowball_snowman',
      kind: 'circle',
      cx: spec.snowball.x,
      cz: spec.snowball.z - 9.6,
      radius: 1.75,
      label: 'ตุ๊กตาหิมะกรรมการ',
    });
    // Symmetrical North & South snow fort battlements (leaving a wide 6.3m open walkway down Z=0 from the bridge!)
    ([-4.7, 4.7] as const).forEach((dz, idx) => {
      out.push({
        id: `sports_snowball_fort_blue_${idx}`,
        kind: 'box',
        cx: spec.snowball!.x - 6.4,
        cz: spec.snowball!.z + dz,
        halfW: 0.68,
        halfD: 1.55,
        label: 'ป้อมหิมะทีมฟ้า',
      });
      out.push({
        id: `sports_snowball_fort_red_${idx}`,
        kind: 'box',
        cx: spec.snowball!.x + 6.4,
        cz: spec.snowball!.z + dz,
        halfW: 0.68,
        halfD: 1.55,
        label: 'ป้อมหิมะทีมแดง',
      });
    });
  }

  return out;
}

/**
 * Computes the inward distance from a point (x, z) to the outer edge of a rounded-rectangle island
 * along with the outward unit normal pointing straight into the surrounding ocean (for fishing casts!).
 */
export function computeDistanceToRoundedShore(
  x: number,
  z: number,
  islandBounds: WalkBounds
): { dist: number; normalX: number; normalZ: number } {
  const cx = (islandBounds.minX + islandBounds.maxX) * 0.5;
  const cz = (islandBounds.minZ + islandBounds.maxZ) * 0.5;
  const halfW = Math.max(0.1, (islandBounds.maxX - islandBounds.minX) * 0.5);
  const halfD = Math.max(0.1, (islandBounds.maxZ - islandBounds.minZ) * 0.5);
  const r = Math.max(0, Math.min(islandBounds.cornerRadius ?? 0, halfW - 0.1, halfD - 0.1));

  const lx = x - cx;
  const lz = z - cz;
  const sx = lx < 0 ? -1 : 1;
  const sz = lz < 0 ? -1 : 1;
  const ax = Math.abs(lx);
  const az = Math.abs(lz);

  const innerW = halfW - r;
  const innerD = halfD - r;

  if (r > 1e-4 && ax > innerW && az > innerD) {
    const dx = ax - innerW;
    const dz = az - innerD;
    const cornerDist = Math.hypot(dx, dz);
    const inwardDist = Math.max(0, r - cornerDist);
    if (cornerDist > 1e-5) {
      return {
        dist: inwardDist,
        normalX: sx * (dx / cornerDist),
        normalZ: sz * (dz / cornerDist),
      };
    }
    return { dist: r, normalX: sx * 0.7071, normalZ: sz * 0.7071 };
  }

  const distX = Math.max(0, halfW - ax);
  const distZ = Math.max(0, halfD - az);
  if (distX <= distZ) {
    return { dist: distX, normalX: sx, normalZ: 0 };
  }
  return { dist: distZ, normalX: 0, normalZ: sz };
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
  let desiredX = fromX + deltaX;
  let desiredZ = fromZ + deltaZ;

  // Smooth chamfered doorway funneling at both entrances of the Snowball wooden bridge
  // so walking East/West with WASD or Joystick slightly off-center glides onto the bridge
  // instead of snagging against a 90° shoreline corner.
  const bridgeExt = bounds.extensions?.find((e) => e.id === 'snowball_bridge');
  if (bridgeExt) {
    const funnelOuterMinZ = bridgeExt.minZ - 2.2;
    const funnelOuterMaxZ = bridgeExt.maxZ + 2.2;
    const inFunnelBandZ =
      (fromZ < bridgeExt.minZ && fromZ >= funnelOuterMinZ) ||
      (fromZ > bridgeExt.maxZ && fromZ <= funnelOuterMaxZ);
    const nearWestMouth =
      deltaX > 1e-4 && fromX >= bounds.maxX - 1.6 && fromX <= bounds.maxX + 1.2;
    const nearEastMouth =
      deltaX < -1e-4 && fromX >= bridgeExt.maxX - 3.6 && fromX <= bridgeExt.maxX + 1.4;
    if (inFunnelBandZ && (nearWestMouth || nearEastMouth)) {
      const targetEdgeZ = fromZ < 0 ? bridgeExt.minZ + 0.12 : bridgeExt.maxZ - 0.12;
      const toCenterZ = targetEdgeZ - fromZ;
      const maxGlide = Math.abs(deltaX) * 1.15;
      const glideZ = clamp(toCenterZ, -maxGlide, maxGlide);
      desiredZ = fromZ + deltaZ + glideZ;
    }
  }

  const initClamp = clampPointToRoundedBounds(desiredX, desiredZ, bounds);
  let x = initClamp.x;
  let z = initClamp.z;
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
    const postClamp = clampPointToRoundedBounds(x, z, bounds);
    x = postClamp.x;
    z = postClamp.z;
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
  const foodRotY = layout.foodZoneRotY ?? 0.12;
  const foodBackOffset = layout.foodBackOffset ?? 5.2;
  const fortuneObstacle: IslandObstacle =
    layout.fortuneRadius !== undefined
      ? {
          id: 'landmark_fortune_booth',
          kind: 'circle',
          cx: layout.fortunePos.x,
          cz: layout.fortunePos.z,
          radius: layout.fortuneRadius,
          label: 'ซุ้มแม่หมอพยากรณ์',
        }
      : {
          id: 'landmark_fortune_booth',
          kind: 'box',
          cx: layout.fortunePos.x,
          cz: layout.fortunePos.z,
          halfW: 1.95,
          halfD: 1.75,
          rotY: layout.fortuneRotY ?? 0.12,
          label: 'ซุ้มแม่หมอพยากรณ์',
        };

  const obstacles: IslandObstacle[] = [
    {
      id: 'landmark_pet_cafe',
      kind: 'box',
      cx: layout.cafePos.x,
      cz: layout.cafePos.z,
      halfW: layout.cafeHalfW ?? 4.95,
      halfD: layout.cafeHalfD ?? 4.15,
      rotY: layout.cafeRotY ?? 0.28,
      label: 'Pet Café',
    },
    fortuneObstacle,
    {
      id: 'landmark_onsen',
      kind: 'circle',
      cx: layout.onsenCenter.x,
      cz: layout.onsenCenter.z,
      radius: layout.onsenRadius ?? 11.4,
      label: 'บ่อออนเซ็นฮอกไกโด',
    },
    {
      id: 'landmark_food_zone',
      kind: 'box',
      cx: layout.foodZoneCenter.x - foodBackOffset * Math.cos(foodRotY),
      cz: layout.foodZoneCenter.z + foodBackOffset * Math.sin(foodRotY),
      halfW: layout.foodHalfW ?? 4.5,
      halfD: layout.foodHalfD ?? 8.2,
      rotY: foodRotY,
      label: 'ซุ้มอาหารซัปโปโร',
    },
    {
      id: 'landmark_quest_board',
      kind: 'box',
      cx: layout.questBoardPos.x,
      cz: layout.questBoardPos.z,
      halfW: layout.questHalfW ?? 3.2,
      halfD: layout.questHalfD ?? 1.45,
      rotY: layout.questBoardRotY ?? 0,
      label: 'กระดานเควส',
    },
    {
      id: 'landmark_finishers_podium',
      kind: 'box',
      cx: layout.finishersPodiumPos.x,
      cz: layout.finishersPodiumPos.z,
      halfW: layout.podiumHalfW ?? 2.1,
      halfD: layout.podiumHalfD ?? 2.4,
      label: 'แท่นผู้พิชิต 100%',
    },
    {
      id: 'landmark_ice_monument',
      kind: 'circle',
      cx: layout.sportsCourtyardX,
      cz: 0,
      radius: layout.iceMonumentRadius ?? 5.0,
      label: 'ประติมากรรมน้ำแข็งกลางลานกีฬา',
    },
  ];

  if (layout.fountainPos) {
    obstacles.push({
      id: 'landmark_winter_fountain',
      kind: 'circle',
      cx: layout.fountainPos.x,
      cz: layout.fountainPos.z,
      radius: layout.fountainRadius ?? 6.0,
      label: 'ลานน้ำพุหิมะ',
    });
  }

  if (layout.realEstatePos) {
    obstacles.push({
      id: 'landmark_real_estate_booth',
      kind: 'box',
      cx: layout.realEstatePos.x,
      cz: layout.realEstatePos.z,
      halfW: layout.realEstateHalfW ?? 3.2,
      halfD: layout.realEstateHalfD ?? 2.6,
      rotY: layout.realEstateRotY ?? 0.06,
      label: 'ซุ้มนายหน้าขายบ้าน',
    });
  }

  if (layout.lighthousePos) {
    obstacles.push({
      id: 'landmark_lighthouse',
      kind: 'circle',
      cx: layout.lighthousePos.x,
      cz: layout.lighthousePos.z,
      radius: layout.lighthouseRadius ?? 4.2,
      label: 'ประภาคารแหลมหิมะ',
    });
  }

  if (layout.extraObstacles && layout.extraObstacles.length > 0) {
    obstacles.push(...layout.extraObstacles);
  }
  return obstacles;
}

export type TownHangoutZone =
  | 'south_plaza'
  | 'north_village'
  | 'food_market'
  | 'sports_park'
  | 'onsen'
  | 'track_side'
  | 'coastal';

export interface TownHangoutSpot {
  x: number;
  z: number;
  facingY: number;
  zone: TownHangoutZone;
}

/**
 * 36 curated, obstacle-free scenic hangout spots strictly interleaved across ALL 7 districts
 * & ALL 4 quadrants of the 164 × 112 Hokkaido Hero-Scale Living Town (Staggered North Village,
 * 2-Tier Onsen, NE Cliff Villa Quarter + NE Pier, Sapporo Food Market + West Pier,
 * South Semi-Circular Fountain Plaza on X=0 with SW/SE wings, East Grand Sports Park,
 * NW Lighthouse Summit, Track Promenades & Coastal Walks) so characters NEVER clump together.
 */
export const HOKKAIDO_TOWN_HANGOUT_SPOTS: readonly TownHangoutSpot[] = [
  // Wave 1 (Spots 0–11): maximally separated far-apart landmarks across all 4 quadrants first!
  { x: -46.0, z: -3.5, facingY: 2.95, zone: 'food_market' },     // West: Sapporo Food Market apron
  { x: 58.5, z: -7.8, facingY: -1.57, zone: 'sports_park' },     // East: Ice Monument north terrace
  { x: -14.5, z: -26.5, facingY: -1.57, zone: 'north_village' }, // North: Real Estate & Village plaza
  { x: 17.5, z: 36.8, facingY: -0.9, zone: 'south_plaza' },      // South-East: In front of 3/4 Windmill Bakery
  { x: -33.0, z: -24.4, facingY: 1.57, zone: 'onsen' },          // North-West: 2-Tier Onsen terrace
  { x: -42.5, z: 23.2, facingY: -1.35, zone: 'south_plaza' },    // South-West: Pet Café front promenade
  { x: 61.0, z: -33.0, facingY: -0.62, zone: 'north_village' },  // NE Cliff Villa: In front of Nordic Tower
  { x: 58.5, z: 14.5, facingY: 1.57, zone: 'sports_park' },      // East-South: Between Sumo & Taekwondo
  { x: -60.2, z: -35.8, facingY: -0.72, zone: 'coastal' },       // Far NW: Lighthouse Cape summit lookout
  { x: 0.0, z: 28.0, facingY: -1.57, zone: 'south_plaza' },      // South-Center: Centered Grand Winter Fountain plaza (X=0)
  { x: 35.0, z: 38.8, facingY: -0.85, zone: 'south_plaza' },     // Far SE: In front of 3/4 Japanese Ryokan
  { x: 16.5, z: -26.2, facingY: -1.57, zone: 'north_village' },  // North-Mid: Winding North Village Street

  // Wave 2 (Spots 12–23): fills second scenic layer across every district
  { x: -31.5, z: 25.0, facingY: -1.57, zone: 'south_plaza' },    // SW: Fortune Pavilion forecourt
  { x: 66.8, z: 1.5, facingY: 3.05, zone: 'sports_park' },       // Far East: Ice Monument east side
  { x: -47.0, z: 4.5, facingY: 2.65, zone: 'food_market' },      // West: Food Market dining deck south
  { x: 64.0, z: -22.8, facingY: -0.82, zone: 'north_village' },  // NE Cliff Villa: Alpine Conservatory forecourt
  { x: -13.5, z: -11.8, facingY: -1.57, zone: 'track_side' },    // Track North-West cheering promenade
  { x: 84.5, z: -24.0, facingY: 0, zone: 'coastal' },            // NE Fishing Pier ocean deck!
  { x: -19.0, z: 24.5, facingY: -1.57, zone: 'south_plaza' },    // SW-Center: Quest Board plaza
  { x: 47.5, z: -6.5, facingY: -0.52, zone: 'sports_park' },     // East: Sports Courtyard west
  { x: 2.5, z: -26.0, facingY: -1.57, zone: 'north_village' },   // North: Village Plot #0 lane
  { x: 14.5, z: 11.8, facingY: 1.57, zone: 'track_side' },       // Track South-East cheering promenade
  { x: -84.5, z: 5.5, facingY: Math.PI, zone: 'coastal' },       // West Fishing Pier ocean deck!
  { x: 34.5, z: -5.8, facingY: -2.4, zone: 'sports_park' },      // Finishers Podium north cheer spot

  // Wave 3 (Spots 24–35): outer coastal promenades, deep market & inner ring
  { x: -52.0, z: -5.5, facingY: 3.14, zone: 'food_market' },     // Far West: Ramen Hall wooden deck
  { x: 30.5, z: -25.8, facingY: -1.57, zone: 'north_village' },  // North: Village Plot #2-#3 lane
  { x: -14.5, z: 40.5, facingY: 1.57, zone: 'coastal' },         // South Semi-Circular Plaza SW rim
  { x: 43.5, z: 7.2, facingY: -0.35, zone: 'sports_park' },      // East Sports Courtyard SW entry
  { x: 0.0, z: 51.5, facingY: -1.57, zone: 'coastal' },          // South Fountain Ocean Overlook Terrace!
  { x: -38.5, z: 14.5, facingY: -0.35, zone: 'coastal' },        // West Ring Road south curve
  { x: -25.5, z: -18.5, facingY: -1.2, zone: 'onsen' },          // North-West Ring Road near Onsen
  { x: 15.5, z: -11.8, facingY: -1.57, zone: 'track_side' },     // Track North-East cheering promenade
  { x: 34.5, z: 5.8, facingY: 2.4, zone: 'sports_park' },        // Finishers Podium south cheer spot
  { x: 51.0, z: -26.2, facingY: -2.0, zone: 'north_village' },   // Far NE: Winding Village Street east
  { x: -16.0, z: 11.8, facingY: 1.57, zone: 'track_side' },      // Track South-West cheering promenade
  { x: 14.5, z: 40.5, facingY: 1.57, zone: 'coastal' },          // South Semi-Circular Plaza SE rim
];

export const ACTIVE_WALKER_DEFAULT_SPAWN = {
  x: 0.0,
  z: 19.5,
  facingY: 1.57,
} as const;

export interface IslandTownSpawnPlayerInput {
  id: number;
  activityType?: string;
  isFoodActivity?: boolean;
  ownsHouse?: boolean;
}

export interface IslandTownSpawnResult {
  x: number;
  z: number;
  facingY: number;
  zone: TownHangoutZone | 'active_promenade';
}

/**
 * Distributes characters broadly across ALL 7 Hokkaido Living Town districts & all 4 quadrants
 * in deterministic ID-sorted interleaved wave order so EVERY client (localhost, live site,
 * guest, or any logged-in account) computes the EXACT same default `(x, z, facingY)` for every
 * player — zero slot-shifting across accounts and zero clumping!
 */
export function computeIslandTownSpawnPositions(params: {
  players: readonly IslandTownSpawnPlayerInput[];
  currentUserId: number | null;
  bounds?: WalkBounds;
  obstacles?: readonly IslandObstacle[];
}): Map<number, IslandTownSpawnResult> {
  const { players, bounds, obstacles = [] } = params;
  const result = new Map<number, IslandTownSpawnResult>();
  const ordered = [...players].sort((a, b) => a.id - b.id);

  for (let i = 0; i < ordered.length; i++) {
    const p = ordered[i];
    let spot: TownHangoutSpot;
    if (i < HOKKAIDO_TOWN_HANGOUT_SPOTS.length) {
      spot = HOKKAIDO_TOWN_HANGOUT_SPOTS[i];
    } else {
      // Overflow (> 36 players): golden-angle offset around a scenic spot, projected outside obstacles
      const base = HOKKAIDO_TOWN_HANGOUT_SPOTS[i % HOKKAIDO_TOWN_HANGOUT_SPOTS.length];
      const ring = Math.floor(i / HOKKAIDO_TOWN_HANGOUT_SPOTS.length);
      const angle = ((p.id * 7 + i) * 2.3999632) % (Math.PI * 2);
      const radius = 2.6 + (ring - 1) * 1.6;
      spot = {
        x: base.x + Math.cos(angle) * radius,
        z: base.z + Math.sin(angle) * radius,
        facingY: base.facingY,
        zone: base.zone,
      };
    }

    const finalPos =
      bounds && obstacles.length > 0
        ? projectWalkTargetOutsideObstacles(spot.x, spot.z, 0.62, bounds, obstacles)
        : spot;
    result.set(p.id, {
      x: finalPos.x,
      z: finalPos.z,
      facingY: spot.facingY,
      zone: spot.zone,
    });
  }

  return result;
}
