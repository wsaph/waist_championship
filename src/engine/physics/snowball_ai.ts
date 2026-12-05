/**
 * Pure TypeScript Role-Aware Tactical Bot AI for Snowball RPG Dodgeball (3v3).
 * ZERO React imports — strictly adheres to `src/engine/**` architecture boundaries.
 */

import {
  ALL_SNOWBALL_SLOTS,
  EMPTY_SNOWBALL_INPUT,
  SNOWBALL_ARENA_H,
  SNOWBALL_CENTER_X,
  getActiveTeamBounds,
  getSnowballSlotIndex,
  getSnowballSlotTeam,
  type SnowballControlInput,
  type SnowballMatchState,
  type SnowballPlayerActor,
  type SnowballRoleId,
  type SnowballSlotId,
} from '@/engine/physics/snowball_physics';

export interface SnowballBotMemory {
  throwSeq: number;
  dashSeq: number;
  skillSeq: number;
  isHoldingCharge: boolean;
  chargeTargetRatio: number;
  strafeSign: number;
  strafeFlipTimer: number;
  throwDelayTimer: number;
}

export function createSnowballBotMemory(seed = 1): SnowballBotMemory {
  return {
    throwSeq: 0,
    dashSeq: 0,
    skillSeq: 0,
    isHoldingCharge: false,
    chargeTargetRatio: 0.55,
    strafeSign: seed % 2 === 0 ? 1 : -1,
    strafeFlipTimer: 0.9 + (seed % 4) * 0.35,
    throwDelayTimer: 0.4 + (seed % 3) * 0.25,
  };
}

/**
 * Picks balanced RPG roles for AI-filled slots while strictly honoring the
 * "max 1 Medic per team" rule.
 */
export function pickBalancedBotRole(
  teamRosterRoles: readonly SnowballRoleId[],
  slotIndex: number
): SnowballRoleId {
  const hasMedic = teamRosterRoles.includes('medic');
  const hasTank = teamRosterRoles.includes('tank');
  if (!hasTank && slotIndex === 0) return 'tank';
  if (!hasMedic && slotIndex === 2) return 'medic';

  const offensivePool: SnowballRoleId[] = ['sniper', 'mage', 'striker', 'tank'];
  for (const r of offensivePool) {
    if (!teamRosterRoles.includes(r)) return r;
  }
  return offensivePool[slotIndex % offensivePool.length];
}

export function computeSnowballBotInput(
  state: SnowballMatchState,
  actor: SnowballPlayerActor,
  mem: SnowballBotMemory,
  dt: number
): SnowballControlInput {
  if (actor.isKo || state.phase === 'countdown' || state.phase === 'round_over' || state.phase === 'match_over') {
    mem.isHoldingCharge = false;
    return {
      ...EMPTY_SNOWBALL_INPUT,
      throwSeq: mem.throwSeq,
      dashSeq: mem.dashSeq,
      skillSeq: mem.skillSeq,
    };
  }

  const bounds = getActiveTeamBounds(actor.team, state.suddenDeathElapsed);
  const slotIdx = getSnowballSlotIndex(actor.slotId);
  const dirToEnemy = actor.team === 'blue' ? 1 : -1;

  mem.strafeFlipTimer -= dt;
  if (mem.strafeFlipTimer <= 0) {
    mem.strafeSign *= -1;
    mem.strafeFlipTimer = 1.05 + ((state.nextEntityId + slotIdx * 7) % 5) * 0.28;
  }
  if (mem.throwDelayTimer > 0) mem.throwDelayTimer = Math.max(0, mem.throwDelayTimer - dt);

  // 1. Threat Detection: find closest incoming enemy projectile heading toward us
  let imminentThreat: { x: number; y: number; vx: number; vy: number; dist: number } | null = null;
  for (const proj of state.projectiles) {
    if (proj.team === actor.team || proj.kind === 'cocoa_flask') continue;
    const dx = actor.x - proj.x;
    const dy = actor.y - proj.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 250) continue;
    const speed = Math.hypot(proj.vx, proj.vy);
    if (speed < 10) continue;
    // Project point onto projectile velocity ray
    const t = (dx * proj.vx + dy * proj.vy) / (speed * speed);
    if (t < 0 || t > 0.75) continue;
    const closestX = proj.x + proj.vx * t;
    const closestY = proj.y + proj.vy * t;
    const missDist = Math.hypot(actor.x - closestX, actor.y - closestY);
    if (missDist <= actor.radius + proj.radius + 26) {
      if (!imminentThreat || dist < imminentThreat.dist) {
        imminentThreat = { x: proj.x, y: proj.y, vx: proj.vx, vy: proj.vy, dist };
      }
    }
  }

  let moveX = 0;
  let moveY = 0;
  let triggerDash = false;
  let triggerSkill = false;

  // 2. React to Threat (Dash / Perfect Catch / Tank Shield)
  if (imminentThreat) {
    // Perpendicular dodge direction
    const spd = Math.hypot(imminentThreat.vx, imminentThreat.vy) || 1;
    const perpX = -imminentThreat.vy / spd;
    const perpY = imminentThreat.vx / spd;
    const sideChoice = actor.y > SNOWBALL_ARENA_H * 0.5 ? -1 : 1;
    moveX = perpX * sideChoice * 0.65 - dirToEnemy * 0.35;
    moveY = perpY * sideChoice;

    if (actor.role === 'tank' && actor.skillCooldown <= 0 && imminentThreat.dist < 135) {
      triggerSkill = true;
    } else if (actor.dashCooldown <= 0 && imminentThreat.dist < 78) {
      // Timed attempt for Perfect Catch or emergency Dodge Roll!
      triggerDash = true;
    }
  }

  // 3. Target Selection (Enemies & Allies)
  const enemies = state.players.filter((p) => p.team !== actor.team && !p.isKo);
  const allies = state.players.filter((p) => p.team === actor.team && p.slotId !== actor.slotId);
  const revivableAlly = allies.find((a) => a.isKo && !a.revivedThisRound) ?? null;
  const injuredAlly =
    allies
      .filter((a) => !a.isKo && a.hp < a.maxHp)
      .sort((a, b) => a.hp - b.hp)[0] ?? null;

  let primaryEnemy: SnowballPlayerActor | null = null;
  let bestEnemyScore = Infinity;
  for (const e of enemies) {
    const d = Math.hypot(e.x - actor.x, e.y - actor.y);
    const sc = d + e.hp * 65 - (e.role === 'medic' ? 75 : 0);
    if (sc < bestEnemyScore) {
      bestEnemyScore = sc;
      primaryEnemy = e;
    }
  }

  // 4. Role Positioning & Power-Up Contesting (when not actively dodging)
  if (!imminentThreat) {
    // Check nearby reachable power-up on our half (especially Striker!)
    const reachPu = state.powerUps.find((pu) => {
      const onOurSide =
        actor.team === 'blue' ? pu.x <= SNOWBALL_CENTER_X + 6 : pu.x >= SNOWBALL_CENTER_X - 6;
      if (!onOurSide) return false;
      const dist = Math.hypot(pu.x - actor.x, pu.y - actor.y);
      return dist < (actor.role === 'striker' ? 280 : 165);
    });

    if (reachPu) {
      const dx = reachPu.x - actor.x;
      const dy = reachPu.y - actor.y;
      const d = Math.hypot(dx, dy) || 1;
      moveX = dx / d;
      moveY = dy / d;
    } else {
      // Ideal tactical X depth by role
      const desiredOffsetFromCenter =
        actor.role === 'tank'
          ? 125
          : actor.role === 'striker'
            ? 155
            : actor.role === 'sniper'
              ? 355
              : actor.role === 'medic'
                ? 315
                : 255;
      const desiredX =
        actor.team === 'blue'
          ? Math.max(bounds.minX + 42, SNOWBALL_CENTER_X - desiredOffsetFromCenter)
          : Math.min(bounds.maxX - 42, SNOWBALL_CENTER_X + desiredOffsetFromCenter);
      const laneCenters = [150, 270, 390];
      const desiredY =
        primaryEnemy && actor.role !== 'medic'
          ? laneCenters[slotIdx] * 0.55 + primaryEnemy.y * 0.45 + mem.strafeSign * 42
          : laneCenters[slotIdx] + mem.strafeSign * 50;

      const dx = desiredX - actor.x;
      const dy = desiredY - actor.y;
      moveX = Math.abs(dx) > 22 ? Math.sign(dx) * 0.8 : 0;
      moveY = Math.abs(dy) > 18 ? Math.sign(dy) * 0.85 : mem.strafeSign * 0.45;
    }
  }

  // 5. Role Active Skill Decisions
  let aimX = primaryEnemy ? primaryEnemy.x : SNOWBALL_CENTER_X + dirToEnemy * 260;
  let aimY = primaryEnemy ? primaryEnemy.y : SNOWBALL_ARENA_H * 0.5;
  let hasManualAim = Boolean(primaryEnemy);

  if (primaryEnemy) {
    // Light velocity lead for smarter bot aiming
    const leadSec = actor.role === 'sniper' ? 0.24 : 0.34;
    aimX = primaryEnemy.x + primaryEnemy.vx * leadSec;
    aimY = primaryEnemy.y + primaryEnemy.vy * leadSec;
  }

  if (actor.skillCooldown <= 0 && !triggerSkill) {
    if (actor.role === 'medic') {
      const healTarget = revivableAlly ?? injuredAlly ?? (actor.hp <= 2 ? actor : null);
      if (healTarget) {
        aimX = healTarget.x;
        aimY = healTarget.y;
        hasManualAim = true;
        triggerSkill = true;
      }
    } else if (actor.role === 'tank') {
      const brokenFort = state.forts.some((f) => f.team === actor.team && f.hp <= 1);
      if (brokenFort) triggerSkill = true;
    } else if (actor.role === 'sniper' && primaryEnemy) {
      triggerSkill = true;
    } else if (actor.role === 'mage' && enemies.length > 0) {
      triggerSkill = true;
    } else if (actor.role === 'striker' && primaryEnemy && Math.hypot(primaryEnemy.x - actor.x, primaryEnemy.y - actor.y) < 560) {
      triggerSkill = true;
    }
  }

  if (triggerDash) mem.dashSeq += 1;
  if (triggerSkill) {
    mem.skillSeq += 1;
    mem.isHoldingCharge = false;
  }

  // 6. Throw & Charge Rhythm
  const canAttack =
    !triggerSkill &&
    !triggerDash &&
    Boolean(primaryEnemy) &&
    actor.throwCooldown <= 0 &&
    (actor.ammo > 0 || actor.hasGiantSnowball);

  if (canAttack && mem.throwDelayTimer <= 0) {
    if (actor.hasGiantSnowball) {
      mem.throwSeq += 1;
      mem.isHoldingCharge = false;
      mem.throwDelayTimer = 0.55;
    } else if (!mem.isHoldingCharge) {
      mem.isHoldingCharge = true;
      // Snipers almost always charge full; Strikers/Mages mix quick & charged throws
      const preferCharged =
        actor.role === 'sniper' ||
        (actor.ammo >= 2 && (state.nextEntityId + slotIdx) % 3 === 0);
      mem.chargeTargetRatio = preferCharged ? 0.8 : 0.14;
    } else if (actor.chargeRatio >= mem.chargeTargetRatio) {
      mem.throwSeq += 1;
      mem.isHoldingCharge = false;
      mem.throwDelayTimer = actor.role === 'striker' ? 0.34 : 0.52;
    }
  } else if (!canAttack) {
    mem.isHoldingCharge = false;
  }

  return {
    moveX,
    moveY,
    hasManualAim,
    aimX,
    aimY,
    throwCharging: mem.isHoldingCharge,
    throwSeq: mem.throwSeq,
    dashSeq: mem.dashSeq,
    skillSeq: mem.skillSeq,
  };
}

export function createBotMemoryMap(): Record<SnowballSlotId, SnowballBotMemory> {
  const map = {} as Record<SnowballSlotId, SnowballBotMemory>;
  ALL_SNOWBALL_SLOTS.forEach((slotId, idx) => {
    map[slotId] = createSnowballBotMemory(idx + 1);
  });
  return map;
}

export function getTeamRoleCounts(
  roster: ReadonlyArray<{ slotId: SnowballSlotId; role: SnowballRoleId }>,
  team: 'blue' | 'red'
): SnowballRoleId[] {
  return roster
    .filter((r) => getSnowballSlotTeam(r.slotId) === team)
    .map((r) => r.role);
}
