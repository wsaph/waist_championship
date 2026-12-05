/**
 * Pure TypeScript 60 FPS Snowball RPG Dodgeball (3v3) Physics & Rules Engine.
 * ZERO React imports — strictly adheres to `src/engine/**` architecture boundaries.
 *
 * Features:
 *  - 2-team 3v3 Dodgeball (Blue left vs Red right, strict no-cross center line)
 *  - Best-of-3 Rounds (60s/round + Sudden Death frost shrink & 1-hit KO tiebreaker)
 *  - 5 RPG Roles locked before match: Tank, Sniper, Mage, Medic (max 1/team), Striker
 *  - 3-snowball auto-recharging clip, hold-to-charge shots, Dash / Perfect Catch Counter
 *  - Breakable Snow Forts (2 per side), Mid-Line Power-Up drops every 15s
 *  - Frozen KO state with 1x-per-round Medic Hot Cocoa Revive
 */

export type SnowballRoleId = 'tank' | 'sniper' | 'mage' | 'medic' | 'striker';
export type SnowballTeam = 'blue' | 'red';
export type SnowballSlotId = 'B1' | 'B2' | 'B3' | 'R1' | 'R2' | 'R3';
export type SnowballMatchPhase =
  | 'countdown'
  | 'playing'
  | 'sudden_death'
  | 'round_over'
  | 'match_over';

export type SnowballProjectileKind =
  | 'normal'
  | 'charged'
  | 'counter'
  | 'piercing_icicle'
  | 'blizzard_orb'
  | 'curve_snowball'
  | 'giant_snowball'
  | 'cocoa_flask';

export type SnowballPowerUpKind = 'giant_snowball' | 'hot_cocoa' | 'frost_boots';

export type SnowballFxKind =
  | 'throw'
  | 'charge_throw'
  | 'hit'
  | 'fort_hit'
  | 'fort_break'
  | 'catch'
  | 'reflect'
  | 'dash'
  | 'ko'
  | 'revive'
  | 'heal'
  | 'powerup'
  | 'skill'
  | 'round_win'
  | 'sudden_death'
  | 'aoe_frost';

export const BLUE_SNOWBALL_SLOTS: readonly SnowballSlotId[] = ['B1', 'B2', 'B3'] as const;
export const RED_SNOWBALL_SLOTS: readonly SnowballSlotId[] = ['R1', 'R2', 'R3'] as const;
export const ALL_SNOWBALL_SLOTS: readonly SnowballSlotId[] = [
  'B1',
  'B2',
  'B3',
  'R1',
  'R2',
  'R3',
] as const;

export const SNOWBALL_ARENA_W = 1100;
export const SNOWBALL_ARENA_H = 540;
export const SNOWBALL_CENTER_X = 550;
export const SNOWBALL_CENTER_GAP = 22;
export const SNOWBALL_EDGE_PAD_X = 58;
export const SNOWBALL_EDGE_PAD_Y = 64;

export const SNOWBALL_ROUND_DURATION_SEC = 60;
export const SNOWBALL_COUNTDOWN_SEC = 2.6;
export const SNOWBALL_ROUND_OVER_SEC = 3.0;
export const SNOWBALL_ROUNDS_TO_WIN = 2; // Best of 3!
export const SNOWBALL_MAX_AMMO = 3;
export const SNOWBALL_AMMO_REGEN_SEC = 0.8;
export const SNOWBALL_POWERUP_INTERVAL_SEC = 15;
export const SNOWBALL_FIRST_POWERUP_SEC = 12;
export const SNOWBALL_FORT_MAX_HP = 3;
export const SNOWBALL_FORT_HALF_W = 16;
export const SNOWBALL_FORT_HALF_H = 38;
export const SNOWBALL_CATCH_RADIUS = 62;
export const SNOWBALL_DASH_DURATION_SEC = 0.25;
export const SNOWBALL_DASH_SPEED = 590;

export interface SnowballRoleSpec {
  id: SnowballRoleId;
  nameTh: string;
  shortNameTh: string;
  icon: string;
  accentHex: string;
  maxHp: number;
  moveSpeed: number;
  radius: number;
  chargeTimeSec: number;
  dashCooldownSec: number;
  skillCooldownSec: number;
  maxPerTeam: number;
  passiveTh: string;
  skillNameTh: string;
  skillDescTh: string;
}

export const SNOWBALL_ROLE_LIST: readonly SnowballRoleId[] = [
  'tank',
  'sniper',
  'mage',
  'medic',
  'striker',
] as const;

export const SNOWBALL_ROLES: Record<SnowballRoleId, SnowballRoleSpec> = {
  tank: {
    id: 'tank',
    nameTh: 'อัศวินป้อมหิมะ',
    shortNameTh: 'Tank',
    icon: '🛡️',
    accentHex: '#38bdf8',
    maxHp: 5,
    moveSpeed: 218,
    radius: 23,
    chargeTimeSec: 0.72,
    dashCooldownSec: 2.6,
    skillCooldownSec: 8.0,
    maxPerTeam: 3,
    passiveTh: 'ลดดาเมจลูกชาร์จเต็มเหลือ 1',
    skillNameTh: 'กำแพงน้ำแข็ง',
    skillDescTh: 'กางโล่สะท้อนบอล 2.5 วิ + ซ่อม/สร้างป้อมหิมะ 1 ก้อน',
  },
  sniper: {
    id: 'sniper',
    nameTh: 'พรานหิมะ',
    shortNameTh: 'Sniper',
    icon: '🎯',
    accentHex: '#facc15',
    maxHp: 3,
    moveSpeed: 238,
    radius: 19,
    chargeTimeSec: 0.48,
    dashCooldownSec: 2.5,
    skillCooldownSec: 7.0,
    maxPerTeam: 3,
    passiveTh: 'ชาร์จไว +30% และเส้นเล็งไกล',
    skillNameTh: 'หอกน้ำแข็งทะลวง',
    skillDescTh: 'ปาหอกเร็วสูงทะลุที่กำบัง ทำ 2 DMG + พังป้อมทันที',
  },
  mage: {
    id: 'mage',
    nameTh: 'จอมเวทหิมะ',
    shortNameTh: 'Mage',
    icon: '❄️',
    accentHex: '#c084fc',
    maxHp: 3,
    moveSpeed: 235,
    radius: 19,
    chargeTimeSec: 0.65,
    dashCooldownSec: 2.5,
    skillCooldownSec: 9.0,
    maxPerTeam: 3,
    passiveTh: 'บอลปกติแช่ช้าศัตรู 1.5 วิ',
    skillNameTh: 'พายุลูกเห็บ',
    skillDescTh: 'ปาลูกเห็บ 3 แฉก ระเบิดวงกว้าง (AoE) แช่ช้าเป็นกลุ่ม',
  },
  medic: {
    id: 'medic',
    nameTh: 'หมอโกโก้ร้อน',
    shortNameTh: 'Medic',
    icon: '💚',
    accentHex: '#34d399',
    maxHp: 4,
    moveSpeed: 242,
    radius: 20,
    chargeTimeSec: 0.68,
    dashCooldownSec: 2.4,
    skillCooldownSec: 10.0,
    maxPerTeam: 3,
    passiveTh: 'วิ่งไว +18% เมื่อมีเพื่อนเจ็บ/KO',
    skillNameTh: 'โกโก้ร้อนชุบชีวิต',
    skillDescTh: 'โยนวงฮีล +1 HP หรือชุบเพื่อน KO กลับมา (2 HP, 1 ครั้ง/ยก)',
  },
  striker: {
    id: 'striker',
    nameTh: 'นินจาหิมะ',
    shortNameTh: 'Striker',
    icon: '⚡',
    accentHex: '#fb7185',
    maxHp: 3,
    moveSpeed: 282,
    radius: 18,
    chargeTimeSec: 0.58,
    dashCooldownSec: 1.5,
    skillCooldownSec: 6.0,
    maxPerTeam: 3,
    passiveTh: 'วิ่งไวสุด + กลิ้งหลบคูลดาวน์ 1.5 วิ',
    skillNameTh: 'พายุบอลโค้ง',
    skillDescTh: 'พุ่งหลบพร้อมปาบอลโค้ง 2 ลูกติด ชิงไอเทมกลางเส้นเก่งมาก',
  },
};

export interface SnowballControlInput {
  /** Movement vector -1..+1 */
  moveX: number;
  moveY: number;
  /** Whether the user is actively aiming with mouse or touch aim-drag */
  hasManualAim: boolean;
  /** Target point in arena coordinates (0..1100, 0..540) when hasManualAim is true */
  aimX: number;
  aimY: number;
  /** True while holding Throw button to charge */
  throwCharging: boolean;
  /** Incremented on throw button release (or tap) */
  throwSeq: number;
  /** Incremented on Dash / Perfect Catch button press */
  dashSeq: number;
  /** Incremented on Class Active Skill button press */
  skillSeq: number;
}

export const EMPTY_SNOWBALL_INPUT: SnowballControlInput = {
  moveX: 0,
  moveY: 0,
  hasManualAim: false,
  aimX: SNOWBALL_CENTER_X,
  aimY: SNOWBALL_ARENA_H * 0.5,
  throwCharging: false,
  throwSeq: 0,
  dashSeq: 0,
  skillSeq: 0,
};

export interface SnowballSlotConfig {
  slotId: SnowballSlotId;
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  role: SnowballRoleId;
  isBot: boolean;
}

export interface SnowballPlayerActor {
  slotId: SnowballSlotId;
  team: SnowballTeam;
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  role: SnowballRoleId;
  isBot: boolean;

  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  radius: number;

  hp: number;
  maxHp: number;
  isKo: boolean;
  revivedThisRound: boolean;

  ammo: number;
  ammoRegenTimer: number;
  isCharging: boolean;
  chargeRatio: number;
  throwCooldown: number;

  dashTimer: number;
  dashDirX: number;
  dashDirY: number;
  dashCooldown: number;
  invulnTimer: number;
  catchFlashTimer: number;

  skillCooldown: number;
  shieldTimer: number;
  slowTimer: number;
  speedBoostTimer: number;
  hitFlashTimer: number;
  hasGiantSnowball: boolean;

  // Match-cumulative stats
  kos: number;
  damageDealt: number;
  revives: number;
  catches: number;
  heals: number;

  // Last consumed input sequence counters
  lastThrowSeq: number;
  lastDashSeq: number;
  lastSkillSeq: number;
}

export interface SnowballFort {
  id: string;
  team: SnowballTeam;
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  hp: number;
  maxHp: number;
  hitFlashTimer: number;
}

export interface SnowballProjectile {
  id: number;
  kind: SnowballProjectileKind;
  team: SnowballTeam;
  ownerSlotId: SnowballSlotId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  curveAccelX: number;
  curveAccelY: number;
  radius: number;
  damage: number;
  pierceForts: boolean;
  appliesSlow: boolean;
  aoeRadius: number;
  elapsed: number;
  maxDuration: number;
  peakZ: number;
  /** Target point for lobbed skills like Medic Hot Cocoa */
  targetX?: number;
  targetY?: number;
}

export interface SnowballGroundZone {
  id: number;
  kind: 'cocoa_heal' | 'frost_aoe';
  team: SnowballTeam;
  ownerSlotId: SnowballSlotId;
  x: number;
  y: number;
  radius: number;
  timer: number;
  maxDuration: number;
  affectedSlots: SnowballSlotId[];
}

export interface SnowballPowerUp {
  id: number;
  kind: SnowballPowerUpKind;
  x: number;
  y: number;
  ttl: number;
}

export interface SnowballFxEvent {
  seq: number;
  kind: SnowballFxKind;
  x: number;
  y: number;
  team?: SnowballTeam;
  value?: number;
  label?: string;
}

export interface SnowballMatchState {
  phase: SnowballMatchPhase;
  roundNumber: number;
  roundsWonBlue: number;
  roundsWonRed: number;
  roundTimerSec: number;
  phaseTimerSec: number;
  suddenDeathElapsed: number;
  lastRoundWinner: SnowballTeam | 'draw' | null;
  lastRoundReasonTh: string;
  winnerTeam: SnowballTeam | null;
  mvpSlotId: SnowballSlotId | null;

  players: SnowballPlayerActor[];
  forts: SnowballFort[];
  projectiles: SnowballProjectile[];
  zones: SnowballGroundZone[];
  powerUps: SnowballPowerUp[];

  nextEntityId: number;
  nextFxSeq: number;
  powerUpSpawnTimer: number;
  powerUpSideToggle: number;
  elapsedMatchSec: number;
  /** Rolling ring of the latest 24 visual/audio events for renderer + SFX */
  events: SnowballFxEvent[];
}

export function getSnowballSlotTeam(slotId: SnowballSlotId): SnowballTeam {
  return slotId.startsWith('B') ? 'blue' : 'red';
}

export function getSnowballSlotIndex(slotId: SnowballSlotId): 0 | 1 | 2 {
  const n = Number(slotId[1]);
  if (n === 2) return 1;
  if (n === 3) return 2;
  return 0;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Validates whether a player in `slotId` can choose `roleId`.
 * All 5 RPG roles are freely selectable with no per-team cap.
 */
export function canSelectSnowballRole(
  _roster: ReadonlyArray<{ slotId: SnowballSlotId; role: SnowballRoleId }>,
  _slotId: SnowballSlotId,
  roleId: SnowballRoleId
): boolean {
  return Boolean(SNOWBALL_ROLES[roleId]);
}

export function getActiveTeamBounds(
  team: SnowballTeam,
  suddenDeathElapsed: number
): { minX: number; maxX: number; minY: number; maxY: number } {
  const shrinkProgress = clamp(suddenDeathElapsed / 24, 0, 1);
  const shrinkX = shrinkProgress * 165;
  const shrinkY = shrinkProgress * 62;
  const minY = SNOWBALL_EDGE_PAD_Y + shrinkY;
  const maxY = SNOWBALL_ARENA_H - SNOWBALL_EDGE_PAD_Y - shrinkY;
  if (team === 'blue') {
    return {
      minX: SNOWBALL_EDGE_PAD_X + shrinkX,
      maxX: SNOWBALL_CENTER_X - SNOWBALL_CENTER_GAP,
      minY,
      maxY,
    };
  }
  return {
    minX: SNOWBALL_CENTER_X + SNOWBALL_CENTER_GAP,
    maxX: SNOWBALL_ARENA_W - SNOWBALL_EDGE_PAD_X - shrinkX,
    minY,
    maxY,
  };
}

export function getSpawnPosition(slotId: SnowballSlotId): { x: number; y: number } {
  const team = getSnowballSlotTeam(slotId);
  const idx = getSnowballSlotIndex(slotId);
  const ys = [155, 270, 385];
  const x = team === 'blue' ? (idx === 1 ? 230 : 180) : idx === 1 ? 870 : 920;
  return { x, y: ys[idx] };
}

export function createInitialForts(): SnowballFort[] {
  return [
    {
      id: 'blue_fort_top',
      team: 'blue',
      x: 382,
      y: 174,
      halfW: SNOWBALL_FORT_HALF_W,
      halfH: SNOWBALL_FORT_HALF_H,
      hp: SNOWBALL_FORT_MAX_HP,
      maxHp: SNOWBALL_FORT_MAX_HP,
      hitFlashTimer: 0,
    },
    {
      id: 'blue_fort_bot',
      team: 'blue',
      x: 382,
      y: 366,
      halfW: SNOWBALL_FORT_HALF_W,
      halfH: SNOWBALL_FORT_HALF_H,
      hp: SNOWBALL_FORT_MAX_HP,
      maxHp: SNOWBALL_FORT_MAX_HP,
      hitFlashTimer: 0,
    },
    {
      id: 'red_fort_top',
      team: 'red',
      x: 718,
      y: 174,
      halfW: SNOWBALL_FORT_HALF_W,
      halfH: SNOWBALL_FORT_HALF_H,
      hp: SNOWBALL_FORT_MAX_HP,
      maxHp: SNOWBALL_FORT_MAX_HP,
      hitFlashTimer: 0,
    },
    {
      id: 'red_fort_bot',
      team: 'red',
      x: 718,
      y: 366,
      halfW: SNOWBALL_FORT_HALF_W,
      halfH: SNOWBALL_FORT_HALF_H,
      hp: SNOWBALL_FORT_MAX_HP,
      maxHp: SNOWBALL_FORT_MAX_HP,
      hitFlashTimer: 0,
    },
  ];
}

function resetActorForRound(actor: SnowballPlayerActor): void {
  const spec = SNOWBALL_ROLES[actor.role];
  const sp = getSpawnPosition(actor.slotId);
  actor.x = sp.x;
  actor.y = sp.y;
  actor.vx = 0;
  actor.vy = 0;
  actor.aimAngle = actor.team === 'blue' ? 0 : Math.PI;
  actor.hp = spec.maxHp;
  actor.maxHp = spec.maxHp;
  actor.isKo = false;
  actor.revivedThisRound = false;
  actor.ammo = SNOWBALL_MAX_AMMO;
  actor.ammoRegenTimer = 0;
  actor.isCharging = false;
  actor.chargeRatio = 0;
  actor.throwCooldown = 0;
  actor.dashTimer = 0;
  actor.dashDirX = 0;
  actor.dashDirY = 0;
  actor.dashCooldown = 0;
  actor.invulnTimer = 0;
  actor.catchFlashTimer = 0;
  actor.skillCooldown = 0;
  actor.shieldTimer = 0;
  actor.slowTimer = 0;
  actor.speedBoostTimer = 0;
  actor.hitFlashTimer = 0;
  actor.hasGiantSnowball = false;
}

export function createSnowballMatchState(
  slots: readonly SnowballSlotConfig[]
): SnowballMatchState {
  const slotMap = new Map<SnowballSlotId, SnowballSlotConfig>();
  for (const s of slots) slotMap.set(s.slotId, s);

  const defaultRoles: Record<SnowballSlotId, SnowballRoleId> = {
    B1: 'tank',
    B2: 'sniper',
    B3: 'medic',
    R1: 'tank',
    R2: 'mage',
    R3: 'striker',
  };

  const players: SnowballPlayerActor[] = ALL_SNOWBALL_SLOTS.map((slotId) => {
    const cfg = slotMap.get(slotId);
    const team = getSnowballSlotTeam(slotId);
    const role = cfg?.role ?? defaultRoles[slotId];
    const spec = SNOWBALL_ROLES[role];
    const sp = getSpawnPosition(slotId);
    return {
      slotId,
      team,
      userId: cfg?.userId ?? 0,
      name: cfg?.name ?? `บอท ${spec.shortNameTh}`,
      emoji: cfg?.emoji ?? spec.icon,
      colorHex: cfg?.colorHex ?? (team === 'blue' ? '#38bdf8' : '#fb7185'),
      role,
      isBot: cfg ? cfg.isBot : true,
      x: sp.x,
      y: sp.y,
      vx: 0,
      vy: 0,
      aimAngle: team === 'blue' ? 0 : Math.PI,
      radius: spec.radius,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      isKo: false,
      revivedThisRound: false,
      ammo: SNOWBALL_MAX_AMMO,
      ammoRegenTimer: 0,
      isCharging: false,
      chargeRatio: 0,
      throwCooldown: 0,
      dashTimer: 0,
      dashDirX: 0,
      dashDirY: 0,
      dashCooldown: 0,
      invulnTimer: 0,
      catchFlashTimer: 0,
      skillCooldown: 0,
      shieldTimer: 0,
      slowTimer: 0,
      speedBoostTimer: 0,
      hitFlashTimer: 0,
      hasGiantSnowball: false,
      kos: 0,
      damageDealt: 0,
      revives: 0,
      catches: 0,
      heals: 0,
      lastThrowSeq: 0,
      lastDashSeq: 0,
      lastSkillSeq: 0,
    };
  });

  return {
    phase: 'countdown',
    roundNumber: 1,
    roundsWonBlue: 0,
    roundsWonRed: 0,
    roundTimerSec: SNOWBALL_ROUND_DURATION_SEC,
    phaseTimerSec: SNOWBALL_COUNTDOWN_SEC,
    suddenDeathElapsed: 0,
    lastRoundWinner: null,
    lastRoundReasonTh: '',
    winnerTeam: null,
    mvpSlotId: null,
    players,
    forts: createInitialForts(),
    projectiles: [],
    zones: [],
    powerUps: [],
    nextEntityId: 1,
    nextFxSeq: 1,
    powerUpSpawnTimer: SNOWBALL_FIRST_POWERUP_SEC,
    powerUpSideToggle: 0,
    elapsedMatchSec: 0,
    events: [],
  };
}

function pushFx(
  state: SnowballMatchState,
  kind: SnowballFxKind,
  x: number,
  y: number,
  extra?: { team?: SnowballTeam; value?: number; label?: string }
): void {
  state.events.push({
    seq: state.nextFxSeq++,
    kind,
    x: Math.round(x),
    y: Math.round(y),
    team: extra?.team,
    value: extra?.value,
    label: extra?.label,
  });
  if (state.events.length > 28) {
    state.events.splice(0, state.events.length - 28);
  }
}

/**
 * Resolves Hybrid Aim target point and angle:
 *  - When `input.hasManualAim` is true, aims directly toward `(input.aimX, input.aimY)`
 *  - When false (simple tap / keyboard-only), runs Smart Auto-Aim toward the best live enemy
 *    (or injured/KO teammate for Medic skill).
 */
export function resolveSmartAim(
  state: SnowballMatchState,
  actor: SnowballPlayerActor,
  input: SnowballControlInput,
  mode: 'offense' | 'medic_skill' = 'offense'
): { targetX: number; targetY: number; angle: number; lockedSlotId: SnowballSlotId | null } {
  if (mode === 'medic_skill') {
    const teamBounds = getActiveTeamBounds(actor.team, state.suddenDeathElapsed);
    if (input.hasManualAim) {
      const clampedX = clamp(input.aimX, teamBounds.minX, teamBounds.maxX);
      const clampedY = clamp(input.aimY, teamBounds.minY, teamBounds.maxY);
      const dx = clampedX - actor.x;
      const dy = clampedY - actor.y;
      return {
        targetX: clampedX,
        targetY: clampedY,
        angle: Math.hypot(dx, dy) > 4 ? Math.atan2(dy, dx) : actor.aimAngle,
        lockedSlotId: null,
      };
    }

    // Auto-aim priority for Medic: Revivable KO ally -> lowest-HP injured ally -> self
    let bestAlly: SnowballPlayerActor | null = null;
    let bestScore = Infinity;
    for (const p of state.players) {
      if (p.team !== actor.team) continue;
      if (p.isKo && !p.revivedThisRound) {
        const score = -1000 + Math.hypot(p.x - actor.x, p.y - actor.y) * 0.2;
        if (score < bestScore) {
          bestScore = score;
          bestAlly = p;
        }
      } else if (!p.isKo && p.hp < p.maxHp) {
        const score = p.hp * 120 + Math.hypot(p.x - actor.x, p.y - actor.y) * 0.15;
        if (score < bestScore) {
          bestScore = score;
          bestAlly = p;
        }
      }
    }
    const target = bestAlly ?? actor;
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    return {
      targetX: target.x,
      targetY: target.y,
      angle: Math.hypot(dx, dy) > 4 ? Math.atan2(dy, dx) : actor.aimAngle,
      lockedSlotId: target.slotId,
    };
  }

  if (input.hasManualAim) {
    const dx = input.aimX - actor.x;
    const dy = input.aimY - actor.y;
    const angle = Math.hypot(dx, dy) > 4 ? Math.atan2(dy, dx) : actor.team === 'blue' ? 0 : Math.PI;
    return { targetX: input.aimX, targetY: input.aimY, angle, lockedSlotId: null };
  }

  // Smart Auto-Aim: choose closest alive enemy weighted strongly by lane Y proximity
  let bestEnemy: SnowballPlayerActor | null = null;
  let bestScore = Infinity;
  for (const p of state.players) {
    if (p.team === actor.team || p.isKo) continue;
    const dist = Math.hypot(p.x - actor.x, p.y - actor.y);
    const laneDiff = Math.abs(p.y - actor.y);
    const score = dist + laneDiff * 0.65 - (p.hp === 1 ? 65 : 0);
    if (score < bestScore) {
      bestScore = score;
      bestEnemy = p;
    }
  }
  if (bestEnemy) {
    const dx = bestEnemy.x - actor.x;
    const dy = bestEnemy.y - actor.y;
    return {
      targetX: bestEnemy.x,
      targetY: bestEnemy.y,
      angle: Math.atan2(dy, dx),
      lockedSlotId: bestEnemy.slotId,
    };
  }

  const fallbackAngle = actor.team === 'blue' ? 0 : Math.PI;
  return {
    targetX: actor.x + Math.cos(fallbackAngle) * 320,
    targetY: actor.y,
    angle: fallbackAngle,
    lockedSlotId: null,
  };
}

function resolveCircleVsFort(
  x: number,
  y: number,
  radius: number,
  fort: SnowballFort
): { x: number; y: number; hit: boolean } {
  const cx = clamp(x, fort.x - fort.halfW, fort.x + fort.halfW);
  const cy = clamp(y, fort.y - fort.halfH, fort.y + fort.halfH);
  const dx = x - cx;
  const dy = y - cy;
  const dSq = dx * dx + dy * dy;
  if (dSq >= radius * radius) return { x, y, hit: false };
  if (dSq > 1e-6) {
    const d = Math.sqrt(dSq);
    const push = radius - d;
    return { x: x + (dx / d) * push, y: y + (dy / d) * push, hit: true };
  }
  // Center inside box
  const penX = fort.halfW + radius - Math.abs(x - fort.x);
  const penY = fort.halfH + radius - Math.abs(y - fort.y);
  if (penX < penY) {
    return { x: fort.x + (x >= fort.x ? 1 : -1) * (fort.halfW + radius), y, hit: true };
  }
  return { x, y: fort.y + (y >= fort.y ? 1 : -1) * (fort.halfH + radius), hit: true };
}

function findCatchableProjectile(
  state: SnowballMatchState,
  actor: SnowballPlayerActor
): SnowballProjectile | null {
  let best: SnowballProjectile | null = null;
  let bestDist = SNOWBALL_CATCH_RADIUS + actor.radius;
  for (const proj of state.projectiles) {
    if (proj.team === actor.team) continue;
    if (proj.kind === 'cocoa_flask') continue;
    const dx = actor.x - proj.x;
    const dy = actor.y - proj.y;
    const dist = Math.hypot(dx, dy);
    if (dist > bestDist) continue;
    // Projectile must be moving generally toward the player
    const dot = dx * proj.vx + dy * proj.vy;
    if (dot <= -20 && dist > actor.radius + proj.radius + 8) continue;
    bestDist = dist;
    best = proj;
  }
  return best;
}

function spawnProjectile(
  state: SnowballMatchState,
  params: {
    kind: SnowballProjectileKind;
    team: SnowballTeam;
    ownerSlotId: SnowballSlotId;
    x: number;
    y: number;
    angle: number;
    speed: number;
    radius: number;
    damage: number;
    pierceForts?: boolean;
    appliesSlow?: boolean;
    aoeRadius?: number;
    maxDuration?: number;
    peakZ?: number;
    curveSide?: number;
    targetX?: number;
    targetY?: number;
  }
): void {
  const cosA = Math.cos(params.angle);
  const sinA = Math.sin(params.angle);
  const curveMag = params.curveSide ? params.curveSide * 175 : 0;
  // Perpendicular vector (-sinA, cosA)
  state.projectiles.push({
    id: state.nextEntityId++,
    kind: params.kind,
    team: params.team,
    ownerSlotId: params.ownerSlotId,
    x: params.x,
    y: params.y,
    z: 18,
    vx: cosA * params.speed,
    vy: sinA * params.speed,
    curveAccelX: -sinA * curveMag,
    curveAccelY: cosA * curveMag,
    radius: params.radius,
    damage: params.damage,
    pierceForts: Boolean(params.pierceForts),
    appliesSlow: Boolean(params.appliesSlow),
    aoeRadius: params.aoeRadius ?? 0,
    elapsed: 0,
    maxDuration: params.maxDuration ?? 1.55,
    peakZ: params.peakZ ?? 44,
    targetX: params.targetX,
    targetY: params.targetY,
  });
}

function applyDamageToActor(
  state: SnowballMatchState,
  target: SnowballPlayerActor,
  rawDamage: number,
  attackerSlotId: SnowballSlotId,
  opts: { isChargedShot?: boolean; appliesSlow?: boolean; isSuddenDeath?: boolean }
): void {
  if (target.isKo || target.invulnTimer > 0) return;

  let dmg = rawDamage;
  if (opts.isSuddenDeath) {
    dmg = Math.max(target.hp, 99);
  } else if (target.role === 'tank' && opts.isChargedShot && dmg >= 2) {
    // Tank Passive: reduces charged snowball damage from 2 -> 1
    dmg = 1;
  }

  target.hp = Math.max(0, target.hp - dmg);
  target.hitFlashTimer = 0.25;
  target.isCharging = false;
  target.chargeRatio = 0;

  if (opts.appliesSlow) {
    target.slowTimer = Math.max(target.slowTimer, 1.5);
  }

  const attacker = state.players.find((p) => p.slotId === attackerSlotId);
  if (attacker) {
    attacker.damageDealt += Math.min(dmg, 5);
  }

  pushFx(state, 'hit', target.x, target.y, {
    team: target.team,
    value: opts.isSuddenDeath ? 99 : dmg,
    label: opts.isSuddenDeath ? '1-HIT KO!' : `-${dmg}`,
  });

  if (target.hp <= 0) {
    target.isKo = true;
    target.vx = 0;
    target.vy = 0;
    target.shieldTimer = 0;
    target.hasGiantSnowball = false;
    if (attacker) {
      attacker.kos += 1;
    }
    pushFx(state, 'ko', target.x, target.y, {
      team: target.team,
      label: '🧊 KO!',
    });
  }
}

function triggerRoleActiveSkill(
  state: SnowballMatchState,
  actor: SnowballPlayerActor,
  input: SnowballControlInput
): void {
  const spec = SNOWBALL_ROLES[actor.role];
  actor.skillCooldown = spec.skillCooldownSec;
  actor.isCharging = false;
  actor.chargeRatio = 0;

  if (actor.role === 'tank') {
    // Reflective Ice Barrier (2.5s) + repair/rebuild 1 friendly snow fort
    actor.shieldTimer = 2.5;
    const teamForts = state.forts.filter((f) => f.team === actor.team);
    const brokenOrDamaged =
      teamForts.find((f) => f.hp <= 0) ??
      teamForts.sort((a, b) => a.hp - b.hp).find((f) => f.hp < f.maxHp);
    if (brokenOrDamaged) {
      brokenOrDamaged.hp = SNOWBALL_FORT_MAX_HP;
      brokenOrDamaged.hitFlashTimer = 0.35;
      pushFx(state, 'skill', brokenOrDamaged.x, brokenOrDamaged.y, {
        team: actor.team,
        label: '🛡️ ซ่อมป้อม!',
      });
    } else {
      pushFx(state, 'skill', actor.x, actor.y, {
        team: actor.team,
        label: '🛡️ โล่สะท้อน!',
      });
    }
    return;
  }

  if (actor.role === 'sniper') {
    const aim = resolveSmartAim(state, actor, input, 'offense');
    actor.aimAngle = aim.angle;
    spawnProjectile(state, {
      kind: 'piercing_icicle',
      team: actor.team,
      ownerSlotId: actor.slotId,
      x: actor.x + Math.cos(aim.angle) * (actor.radius + 10),
      y: actor.y + Math.sin(aim.angle) * (actor.radius + 10),
      angle: aim.angle,
      speed: 660,
      radius: 11,
      damage: 2,
      pierceForts: true,
      maxDuration: 1.9,
      peakZ: 34,
    });
    pushFx(state, 'skill', actor.x, actor.y, {
      team: actor.team,
      label: '🎯 หอกทะลวง!',
    });
    return;
  }

  if (actor.role === 'mage') {
    const aim = resolveSmartAim(state, actor, input, 'offense');
    actor.aimAngle = aim.angle;
    const offsets = [-0.24, 0, 0.24];
    for (const off of offsets) {
      spawnProjectile(state, {
        kind: 'blizzard_orb',
        team: actor.team,
        ownerSlotId: actor.slotId,
        x: actor.x + Math.cos(aim.angle + off) * (actor.radius + 8),
        y: actor.y + Math.sin(aim.angle + off) * (actor.radius + 8),
        angle: aim.angle + off,
        speed: 380,
        radius: 10,
        damage: 1,
        appliesSlow: true,
        aoeRadius: 66,
        maxDuration: 2.05,
        peakZ: 74,
      });
    }
    pushFx(state, 'skill', actor.x, actor.y, {
      team: actor.team,
      label: '❄️ พายุลูกเห็บ!',
    });
    return;
  }

  if (actor.role === 'medic') {
    const aim = resolveSmartAim(state, actor, input, 'medic_skill');
    actor.aimAngle = aim.angle;
    const dx = aim.targetX - actor.x;
    const dy = aim.targetY - actor.y;
    const dist = Math.hypot(dx, dy);
    const flightTime = clamp(dist / 520, 0.22, 0.72);
    state.projectiles.push({
      id: state.nextEntityId++,
      kind: 'cocoa_flask',
      team: actor.team,
      ownerSlotId: actor.slotId,
      x: actor.x,
      y: actor.y,
      z: 20,
      vx: dist > 1 ? dx / flightTime : 0,
      vy: dist > 1 ? dy / flightTime : 0,
      curveAccelX: 0,
      curveAccelY: 0,
      radius: 10,
      damage: 0,
      pierceForts: true,
      appliesSlow: false,
      aoeRadius: 92,
      elapsed: 0,
      maxDuration: flightTime,
      peakZ: 88,
      targetX: aim.targetX,
      targetY: aim.targetY,
    });
    pushFx(state, 'skill', actor.x, actor.y, {
      team: actor.team,
      label: '☕ โกโก้ชุบชีวิต!',
    });
    return;
  }

  // Striker: lateral/movement burst dash + 2 curved snowballs
  const aim = resolveSmartAim(state, actor, input, 'offense');
  actor.aimAngle = aim.angle;
  const moveMag = Math.hypot(input.moveX, input.moveY);
  if (moveMag > 0.15) {
    actor.dashDirX = input.moveX / moveMag;
    actor.dashDirY = input.moveY / moveMag;
  } else {
    // Lateral perpendicular sidestep
    actor.dashDirX = -Math.sin(aim.angle);
    actor.dashDirY = Math.cos(aim.angle);
  }
  actor.dashTimer = 0.2;
  actor.invulnTimer = Math.max(actor.invulnTimer, 0.22);

  for (const side of [-1, 1] as const) {
    spawnProjectile(state, {
      kind: 'curve_snowball',
      team: actor.team,
      ownerSlotId: actor.slotId,
      x: actor.x + Math.cos(aim.angle) * (actor.radius + 8),
      y: actor.y + Math.sin(aim.angle) * (actor.radius + 8),
      angle: aim.angle + side * 0.22,
      speed: 430,
      radius: 9,
      damage: 1,
      curveSide: -side,
      maxDuration: 2.15,
      peakZ: 54,
    });
  }
  pushFx(state, 'skill', actor.x, actor.y, {
    team: actor.team,
    label: '⚡ บอลโค้งคู่!',
  });
}

function triggerCocoaZoneEffect(
  state: SnowballMatchState,
  zone: SnowballGroundZone
): void {
  const medic = state.players.find((p) => p.slotId === zone.ownerSlotId);
  for (const ally of state.players) {
    if (ally.team !== zone.team) continue;
    if (zone.affectedSlots.includes(ally.slotId)) continue;
    const dist = Math.hypot(ally.x - zone.x, ally.y - zone.y);
    if (dist > zone.radius + ally.radius) continue;

    if (ally.isKo && !ally.revivedThisRound) {
      ally.isKo = false;
      ally.revivedThisRound = true;
      ally.hp = Math.min(ally.maxHp, 2);
      ally.invulnTimer = 1.1;
      ally.ammo = SNOWBALL_MAX_AMMO;
      zone.affectedSlots.push(ally.slotId);
      if (medic) medic.revives += 1;
      pushFx(state, 'revive', ally.x, ally.y, {
        team: ally.team,
        label: '💚 ชุบชีวิต!',
      });
    } else if (!ally.isKo && ally.hp < ally.maxHp) {
      ally.hp = Math.min(ally.maxHp, ally.hp + 1);
      zone.affectedSlots.push(ally.slotId);
      if (medic) medic.heals += 1;
      pushFx(state, 'heal', ally.x, ally.y, {
        team: ally.team,
        value: 1,
        label: '+1 ❤️',
      });
    }
  }
}

function triggerFrostAoeSplash(
  state: SnowballMatchState,
  x: number,
  y: number,
  radius: number,
  team: SnowballTeam,
  ownerSlotId: SnowballSlotId,
  skipSlotId?: SnowballSlotId
): void {
  state.zones.push({
    id: state.nextEntityId++,
    kind: 'frost_aoe',
    team,
    ownerSlotId,
    x,
    y,
    radius,
    timer: 0.45,
    maxDuration: 0.45,
    affectedSlots: [],
  });
  pushFx(state, 'aoe_frost', x, y, { team, value: radius });
  const isSd = state.phase === 'sudden_death';
  for (const p of state.players) {
    if (p.team === team || p.isKo || p.slotId === skipSlotId) continue;
    if (Math.hypot(p.x - x, p.y - y) <= radius + p.radius) {
      p.slowTimer = Math.max(p.slowTimer, 2.2);
      applyDamageToActor(state, p, 1, ownerSlotId, {
        appliesSlow: true,
        isSuddenDeath: isSd,
      });
    }
  }
}

function computeMatchMvp(state: SnowballMatchState): SnowballSlotId {
  let bestSlot: SnowballSlotId = state.players[0].slotId;
  let bestScore = -1;
  for (const p of state.players) {
    const winBonus = state.winnerTeam && p.team === state.winnerTeam ? 25 : 0;
    const score =
      winBonus +
      p.kos * 35 +
      p.revives * 32 +
      p.catches * 22 +
      p.damageDealt * 8 +
      p.heals * 12;
    if (score > bestScore) {
      bestScore = score;
      bestSlot = p.slotId;
    }
  }
  return bestSlot;
}

function finishRound(
  state: SnowballMatchState,
  winner: SnowballTeam,
  reasonTh: string
): void {
  if (winner === 'blue') state.roundsWonBlue += 1;
  else state.roundsWonRed += 1;

  state.lastRoundWinner = winner;
  state.lastRoundReasonTh = reasonTh;
  state.projectiles = [];
  state.zones = [];

  pushFx(state, 'round_win', SNOWBALL_CENTER_X, SNOWBALL_ARENA_H * 0.5, {
    team: winner,
    label: winner === 'blue' ? '🔵 ทีมฟ้าชนะยก!' : '🔴 ทีมแดงชนะยก!',
  });

  if (
    state.roundsWonBlue >= SNOWBALL_ROUNDS_TO_WIN ||
    state.roundsWonRed >= SNOWBALL_ROUNDS_TO_WIN
  ) {
    state.phase = 'match_over';
    state.winnerTeam = state.roundsWonBlue > state.roundsWonRed ? 'blue' : 'red';
    state.mvpSlotId = computeMatchMvp(state);
    state.phaseTimerSec = 0;
  } else {
    state.phase = 'round_over';
    state.phaseTimerSec = SNOWBALL_ROUND_OVER_SEC;
  }
}

function startNextRound(state: SnowballMatchState): void {
  state.roundNumber += 1;
  state.phase = 'countdown';
  state.phaseTimerSec = SNOWBALL_COUNTDOWN_SEC;
  state.roundTimerSec = SNOWBALL_ROUND_DURATION_SEC;
  state.suddenDeathElapsed = 0;
  state.lastRoundWinner = null;
  state.lastRoundReasonTh = '';
  state.forts = createInitialForts();
  state.projectiles = [];
  state.zones = [];
  state.powerUps = [];
  state.powerUpSpawnTimer = SNOWBALL_FIRST_POWERUP_SEC;
  for (const p of state.players) {
    resetActorForRound(p);
  }
}

export function stepSnowballMatch(
  state: SnowballMatchState,
  inputs: Partial<Record<SnowballSlotId, SnowballControlInput>>,
  dtRaw: number
): void {
  const dt = clamp(dtRaw, 0, 0.05);
  if (dt <= 0 || state.phase === 'match_over') return;

  state.elapsedMatchSec += dt;

  // Phase timers: countdown / round_over
  if (state.phase === 'countdown') {
    state.phaseTimerSec -= dt;
    // Still sync input sequence baselines during countdown so buffered taps don't fire on frame 1
    for (const actor of state.players) {
      const inp = inputs[actor.slotId] ?? EMPTY_SNOWBALL_INPUT;
      actor.lastThrowSeq = inp.throwSeq;
      actor.lastDashSeq = inp.dashSeq;
      actor.lastSkillSeq = inp.skillSeq;
      if (inp.hasManualAim) {
        actor.aimAngle = Math.atan2(inp.aimY - actor.y, inp.aimX - actor.x);
      }
    }
    if (state.phaseTimerSec <= 0) {
      state.phase = 'playing';
      state.phaseTimerSec = 0;
    }
    return;
  }

  if (state.phase === 'round_over') {
    state.phaseTimerSec -= dt;
    if (state.phaseTimerSec <= 0) {
      startNextRound(state);
    }
    return;
  }

  const isSuddenDeath = state.phase === 'sudden_death';
  if (isSuddenDeath) {
    state.suddenDeathElapsed += dt;
  } else {
    state.roundTimerSec = Math.max(0, state.roundTimerSec - dt);
  }

  // Spawn mid-line power-up every 15s
  state.powerUpSpawnTimer -= dt;
  if (state.powerUpSpawnTimer <= 0) {
    state.powerUpSpawnTimer = SNOWBALL_POWERUP_INTERVAL_SEC;
    if (state.powerUps.length < 2) {
      const kinds: readonly SnowballPowerUpKind[] = [
        'giant_snowball',
        'hot_cocoa',
        'frost_boots',
      ];
      const kind = kinds[(state.nextEntityId + state.roundNumber) % kinds.length];
      const side = state.powerUpSideToggle % 2 === 0 ? -1 : 1;
      state.powerUpSideToggle += 1;
      const px = SNOWBALL_CENTER_X + side * 34;
      const py = 128 + ((state.nextEntityId * 97) % 284);
      state.powerUps.push({
        id: state.nextEntityId++,
        kind,
        x: px,
        y: py,
        ttl: 14,
      });
    }
  }

  // Decay fort flashes
  for (const f of state.forts) {
    if (f.hitFlashTimer > 0) f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
  }

  // 1. Update Players
  for (const actor of state.players) {
    const inp = inputs[actor.slotId] ?? EMPTY_SNOWBALL_INPUT;
    if (actor.hitFlashTimer > 0) actor.hitFlashTimer = Math.max(0, actor.hitFlashTimer - dt);
    if (actor.catchFlashTimer > 0) actor.catchFlashTimer = Math.max(0, actor.catchFlashTimer - dt);
    if (actor.invulnTimer > 0) actor.invulnTimer = Math.max(0, actor.invulnTimer - dt);
    if (actor.throwCooldown > 0) actor.throwCooldown = Math.max(0, actor.throwCooldown - dt);
    if (actor.dashCooldown > 0) actor.dashCooldown = Math.max(0, actor.dashCooldown - dt);
    if (actor.skillCooldown > 0) actor.skillCooldown = Math.max(0, actor.skillCooldown - dt);
    if (actor.shieldTimer > 0) actor.shieldTimer = Math.max(0, actor.shieldTimer - dt);
    if (actor.slowTimer > 0) actor.slowTimer = Math.max(0, actor.slowTimer - dt);
    if (actor.speedBoostTimer > 0) actor.speedBoostTimer = Math.max(0, actor.speedBoostTimer - dt);

    if (actor.isKo) {
      actor.lastThrowSeq = inp.throwSeq;
      actor.lastDashSeq = inp.dashSeq;
      actor.lastSkillSeq = inp.skillSeq;
      actor.isCharging = false;
      actor.chargeRatio = 0;
      continue;
    }

    const spec = SNOWBALL_ROLES[actor.role];

    // Auto-recharge snowballs (max 3)
    if (actor.ammo < SNOWBALL_MAX_AMMO) {
      const regenSpeed = actor.speedBoostTimer > 0 ? 1.45 : 1.0;
      actor.ammoRegenTimer += dt * regenSpeed;
      if (actor.ammoRegenTimer >= SNOWBALL_AMMO_REGEN_SEC) {
        actor.ammoRegenTimer -= SNOWBALL_AMMO_REGEN_SEC;
        actor.ammo = Math.min(SNOWBALL_MAX_AMMO, actor.ammo + 1);
      }
    } else {
      actor.ammoRegenTimer = 0;
    }

    // Update facing aim angle
    if (inp.hasManualAim) {
      actor.aimAngle = Math.atan2(inp.aimY - actor.y, inp.aimX - actor.x);
    } else {
      const autoAim = resolveSmartAim(state, actor, inp, 'offense');
      actor.aimAngle = autoAim.angle;
    }

    // Fresh Dash / Perfect Catch trigger
    if (inp.dashSeq > actor.lastDashSeq) {
      actor.lastDashSeq = inp.dashSeq;
      if (actor.dashCooldown <= 0 && actor.dashTimer <= 0) {
        const catchTarget = findCatchableProjectile(state, actor);
        if (catchTarget) {
          // PERFECT CATCH & COUNTER SHOT!
          const idx = state.projectiles.indexOf(catchTarget);
          if (idx >= 0) state.projectiles.splice(idx, 1);

          actor.catches += 1;
          actor.invulnTimer = Math.max(actor.invulnTimer, 0.32);
          actor.catchFlashTimer = 0.45;
          actor.dashCooldown = Math.min(1.1, spec.dashCooldownSec * 0.5);
          actor.ammo = Math.min(SNOWBALL_MAX_AMMO, actor.ammo + 1);

          // Aim counter straight back toward original thrower (or manual aim if held)
          const origThrower = state.players.find(
            (p) => p.slotId === catchTarget.ownerSlotId && !p.isKo
          );
          let counterAngle = actor.aimAngle;
          if (!inp.hasManualAim && origThrower) {
            counterAngle = Math.atan2(origThrower.y - actor.y, origThrower.x - actor.x);
          }
          spawnProjectile(state, {
            kind: 'counter',
            team: actor.team,
            ownerSlotId: actor.slotId,
            x: actor.x + Math.cos(counterAngle) * (actor.radius + 10),
            y: actor.y + Math.sin(counterAngle) * (actor.radius + 10),
            angle: counterAngle,
            speed: 580,
            radius: 12,
            damage: 2,
            maxDuration: 1.95,
            peakZ: 48,
          });
          pushFx(state, 'catch', actor.x, actor.y, {
            team: actor.team,
            label: '✨ CATCH สวน!',
          });
        } else {
          // Directional Dodge Roll with i-frames
          const mag = Math.hypot(inp.moveX, inp.moveY);
          if (mag > 0.15) {
            actor.dashDirX = inp.moveX / mag;
            actor.dashDirY = inp.moveY / mag;
          } else {
            actor.dashDirX = actor.team === 'blue' ? -1 : 1;
            actor.dashDirY = 0;
          }
          actor.dashTimer = SNOWBALL_DASH_DURATION_SEC;
          actor.invulnTimer = Math.max(actor.invulnTimer, SNOWBALL_DASH_DURATION_SEC);
          actor.dashCooldown = spec.dashCooldownSec;
          actor.isCharging = false;
          actor.chargeRatio = 0;
          pushFx(state, 'dash', actor.x, actor.y, { team: actor.team });
        }
      }
    }

    // Fresh Active Skill trigger
    if (inp.skillSeq > actor.lastSkillSeq) {
      actor.lastSkillSeq = inp.skillSeq;
      if (actor.skillCooldown <= 0 && actor.dashTimer <= 0) {
        triggerRoleActiveSkill(state, actor, inp);
      }
    }

    // Throw charging & release
    const canThrowNow = actor.throwCooldown <= 0 && (actor.ammo > 0 || actor.hasGiantSnowball);
    if (inp.throwCharging && canThrowNow && actor.dashTimer <= 0) {
      actor.isCharging = true;
      const chargeSpeedMult = actor.speedBoostTimer > 0 ? 1.4 : 1.0;
      actor.chargeRatio = clamp(
        actor.chargeRatio + (dt * chargeSpeedMult) / spec.chargeTimeSec,
        0,
        1
      );
    } else if (!inp.throwCharging && actor.lastThrowSeq === inp.throwSeq) {
      actor.isCharging = false;
      actor.chargeRatio = Math.max(0, actor.chargeRatio - dt * 3);
    }

    if (inp.throwSeq > actor.lastThrowSeq) {
      actor.lastThrowSeq = inp.throwSeq;
      if (canThrowNow && actor.dashTimer <= 0) {
        const aim = resolveSmartAim(state, actor, inp, 'offense');
        actor.aimAngle = aim.angle;
        const spawnX = actor.x + Math.cos(aim.angle) * (actor.radius + 9);
        const spawnY = actor.y + Math.sin(aim.angle) * (actor.radius + 9);

        if (actor.hasGiantSnowball) {
          actor.hasGiantSnowball = false;
          spawnProjectile(state, {
            kind: 'giant_snowball',
            team: actor.team,
            ownerSlotId: actor.slotId,
            x: spawnX,
            y: spawnY,
            angle: aim.angle,
            speed: 385,
            radius: 20,
            damage: 2,
            pierceForts: true,
            maxDuration: 2.55,
            peakZ: 68,
          });
          pushFx(state, 'charge_throw', actor.x, actor.y, {
            team: actor.team,
            label: '☃️ บอลยักษ์!',
          });
        } else {
          actor.ammo = Math.max(0, actor.ammo - 1);
          const isCharged = actor.chargeRatio >= 0.72;
          spawnProjectile(state, {
            kind: isCharged ? 'charged' : 'normal',
            team: actor.team,
            ownerSlotId: actor.slotId,
            x: spawnX,
            y: spawnY,
            angle: aim.angle,
            speed: isCharged ? 520 : 390,
            radius: isCharged ? 13 : 9,
            damage: isCharged ? 2 : 1,
            appliesSlow: actor.role === 'mage',
            maxDuration: isCharged ? 2.15 : 2.45,
            peakZ: isCharged ? 48 : 62,
          });
          pushFx(state, isCharged ? 'charge_throw' : 'throw', actor.x, actor.y, {
            team: actor.team,
          });
        }

        actor.throwCooldown = 0.24;
        actor.isCharging = false;
        actor.chargeRatio = 0;
      }
    }

    // Movement integration
    if (actor.dashTimer > 0) {
      actor.dashTimer = Math.max(0, actor.dashTimer - dt);
      actor.vx = actor.dashDirX * SNOWBALL_DASH_SPEED;
      actor.vy = actor.dashDirY * SNOWBALL_DASH_SPEED;
    } else {
      let speed = spec.moveSpeed;
      if (actor.role === 'medic') {
        const allyNeedsHelp = state.players.some(
          (p) => p.team === actor.team && p.slotId !== actor.slotId && (p.isKo || p.hp < p.maxHp)
        );
        if (allyNeedsHelp) speed *= 1.18;
      }
      if (actor.speedBoostTimer > 0) speed *= 1.3;
      if (actor.slowTimer > 0) speed *= 0.65;
      if (actor.isCharging) speed *= 0.76;
      if (actor.shieldTimer > 0) speed *= 0.82;

      const mag = Math.hypot(inp.moveX, inp.moveY);
      const accelT = 1 - Math.exp(-18 * dt);
      if (mag > 0.05) {
        const norm = mag > 1 ? 1 / mag : 1;
        const targetVx = inp.moveX * norm * speed;
        const targetVy = inp.moveY * norm * speed;
        actor.vx += (targetVx - actor.vx) * accelT;
        actor.vy += (targetVy - actor.vy) * accelT;
      } else {
        // Smooth Soccer-style snow glide deceleration damping instead of abrupt 0 snap
        const damp = Math.pow(0.72, dt * 60);
        actor.vx *= damp;
        actor.vy *= damp;
        if (Math.abs(actor.vx) < 2) actor.vx = 0;
        if (Math.abs(actor.vy) < 2) actor.vy = 0;
      }
    }

    actor.x += actor.vx * dt;
    actor.y += actor.vy * dt;

    // Collide with intact Snow Forts
    for (const fort of state.forts) {
      if (fort.hp <= 0) continue;
      const res = resolveCircleVsFort(actor.x, actor.y, actor.radius, fort);
      if (res.hit) {
        actor.x = res.x;
        actor.y = res.y;
      }
    }

    // Strict Dodgeball team half-court bounds (no crossing center line!)
    const bounds = getActiveTeamBounds(actor.team, state.suddenDeathElapsed);
    actor.x = clamp(actor.x, bounds.minX + actor.radius, bounds.maxX - actor.radius);
    actor.y = clamp(actor.y, bounds.minY + actor.radius, bounds.maxY - actor.radius);
  }

  // Soft teammate separation so players never stack on the same pixel
  for (let i = 0; i < state.players.length; i++) {
    const a = state.players[i];
    if (a.isKo) continue;
    for (let j = i + 1; j < state.players.length; j++) {
      const b = state.players[j];
      if (b.isKo || a.team !== b.team) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minD = a.radius + b.radius + 4;
      const dSq = dx * dx + dy * dy;
      if (dSq > 1e-4 && dSq < minD * minD) {
        const d = Math.sqrt(dSq);
        const push = (minD - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        const bnd = getActiveTeamBounds(a.team, state.suddenDeathElapsed);
        a.x = clamp(a.x - nx * push, bnd.minX + a.radius, bnd.maxX - a.radius);
        a.y = clamp(a.y - ny * push, bnd.minY + a.radius, bnd.maxY - a.radius);
        b.x = clamp(b.x + nx * push, bnd.minX + b.radius, bnd.maxX - b.radius);
        b.y = clamp(b.y + ny * push, bnd.minY + b.radius, bnd.maxY - b.radius);
      }
    }
  }

  // 2. Power-Up Pickups
  for (let i = state.powerUps.length - 1; i >= 0; i--) {
    const pu = state.powerUps[i];
    pu.ttl -= dt;
    if (pu.ttl <= 0) {
      state.powerUps.splice(i, 1);
      continue;
    }
    let picked = false;
    for (const actor of state.players) {
      if (actor.isKo) continue;
      if (Math.hypot(actor.x - pu.x, actor.y - pu.y) <= actor.radius + 24) {
        if (pu.kind === 'giant_snowball') {
          actor.hasGiantSnowball = true;
          pushFx(state, 'powerup', pu.x, pu.y, { team: actor.team, label: '☃️ บอลยักษ์!' });
        } else if (pu.kind === 'hot_cocoa') {
          if (actor.hp < actor.maxHp) {
            actor.hp = Math.min(actor.maxHp, actor.hp + 1);
            pushFx(state, 'heal', pu.x, pu.y, { team: actor.team, label: '☕ +1 ❤️' });
          } else {
            actor.ammo = SNOWBALL_MAX_AMMO;
            actor.skillCooldown = Math.max(0, actor.skillCooldown - 2.5);
            pushFx(state, 'powerup', pu.x, pu.y, { team: actor.team, label: '☕ รีสกิล!' });
          }
        } else {
          actor.speedBoostTimer = 6.0;
          pushFx(state, 'powerup', pu.x, pu.y, { team: actor.team, label: '⚡ สเก็ตไว!' });
        }
        picked = true;
        break;
      }
    }
    if (picked) state.powerUps.splice(i, 1);
  }

  // 3. Update Projectiles & Collisions
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const proj = state.projectiles[i];
    proj.elapsed += dt;
    proj.vx += proj.curveAccelX * dt;
    proj.vy += proj.curveAccelY * dt;
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;

    const progress = clamp(proj.elapsed / Math.max(0.05, proj.maxDuration), 0, 1);
    proj.z = 14 + 4 * proj.peakZ * progress * (1 - progress);

    // Medic Hot Cocoa Flask lands at target -> spawns heal/revive zone
    if (proj.kind === 'cocoa_flask') {
      if (proj.elapsed >= proj.maxDuration) {
        const z: SnowballGroundZone = {
          id: state.nextEntityId++,
          kind: 'cocoa_heal',
          team: proj.team,
          ownerSlotId: proj.ownerSlotId,
          x: proj.targetX ?? proj.x,
          y: proj.targetY ?? proj.y,
          radius: proj.aoeRadius || 90,
          timer: 1.8,
          maxDuration: 1.8,
          affectedSlots: [],
        };
        state.zones.push(z);
        triggerCocoaZoneEffect(state, z);
        state.projectiles.splice(i, 1);
      }
      continue;
    }

    // Expire out of arena or max flight time
    const outOfArena =
      proj.x < 16 ||
      proj.x > SNOWBALL_ARENA_W - 16 ||
      proj.y < 20 ||
      proj.y > SNOWBALL_ARENA_H - 20 ||
      proj.elapsed >= proj.maxDuration;

    if (outOfArena) {
      if (proj.kind === 'blizzard_orb' && proj.aoeRadius > 0) {
        triggerFrostAoeSplash(state, proj.x, proj.y, proj.aoeRadius, proj.team, proj.ownerSlotId);
      }
      state.projectiles.splice(i, 1);
      continue;
    }

    // Check collision with intact Snow Forts
    let consumed = false;
    for (const fort of state.forts) {
      if (fort.hp <= 0) continue;
      // Friendly throws can sail over own fort if very close to shooter
      if (fort.team === proj.team && proj.elapsed < 0.22) continue;
      const res = resolveCircleVsFort(proj.x, proj.y, proj.radius, fort);
      if (!res.hit) continue;

      if (proj.pierceForts) {
        fort.hp = 0;
        fort.hitFlashTimer = 0.35;
        pushFx(state, 'fort_break', fort.x, fort.y, {
          team: fort.team,
          label: '💥 ป้อมแตก!',
        });
      } else {
        fort.hp = Math.max(0, fort.hp - proj.damage);
        fort.hitFlashTimer = 0.25;
        pushFx(state, fort.hp <= 0 ? 'fort_break' : 'fort_hit', fort.x, fort.y, {
          team: fort.team,
          label: fort.hp <= 0 ? '💥 ป้อมพัง!' : undefined,
        });
        if (proj.kind === 'blizzard_orb' && proj.aoeRadius > 0) {
          triggerFrostAoeSplash(state, proj.x, proj.y, proj.aoeRadius, proj.team, proj.ownerSlotId);
        }
        consumed = true;
        break;
      }
    }
    if (consumed) {
      state.projectiles.splice(i, 1);
      continue;
    }

    // Check collision with enemy players (and Tank Ice Shield reflection!)
    for (const target of state.players) {
      if (target.team === proj.team || target.isKo) continue;
      const dist = Math.hypot(target.x - proj.x, target.y - proj.y);

      // Tank Reflective Ice Shield blocks & bounces enemy projectiles slightly ahead of tank
      if (target.shieldTimer > 0 && dist <= target.radius + proj.radius + 14) {
        proj.team = target.team;
        proj.ownerSlotId = target.slotId;
        proj.vx = -proj.vx * 1.2;
        proj.vy = -proj.vy * 1.1;
        proj.curveAccelX = 0;
        proj.curveAccelY = 0;
        proj.elapsed = 0;
        proj.maxDuration = 1.4;
        proj.kind = 'counter';
        target.catches += 1;
        pushFx(state, 'reflect', target.x, target.y, {
          team: target.team,
          label: '🛡️ สะท้อน!',
        });
        break;
      }

      if (dist <= target.radius + proj.radius) {
        if (target.invulnTimer > 0) continue; // Dodged via i-frame!

        applyDamageToActor(state, target, proj.damage, proj.ownerSlotId, {
          isChargedShot: proj.kind === 'charged',
          appliesSlow: proj.appliesSlow,
          isSuddenDeath,
        });
        if (proj.kind === 'blizzard_orb' && proj.aoeRadius > 0) {
          triggerFrostAoeSplash(
            state,
            proj.x,
            proj.y,
            proj.aoeRadius,
            proj.team,
            proj.ownerSlotId,
            target.slotId
          );
        }
        consumed = true;
        break;
      }
    }
    if (consumed) {
      state.projectiles.splice(i, 1);
    }
  }

  // 4. Update Ground Zones (Medic Hot Cocoa / Mage Frost Ring)
  for (let i = state.zones.length - 1; i >= 0; i--) {
    const z = state.zones[i];
    z.timer -= dt;
    if (z.kind === 'cocoa_heal') {
      triggerCocoaZoneEffect(state, z);
    }
    if (z.timer <= 0) {
      state.zones.splice(i, 1);
    }
  }

  // 5. Evaluate Round Win / Timeout / Sudden Death
  const blueAlive = state.players.filter((p) => p.team === 'blue' && !p.isKo);
  const redAlive = state.players.filter((p) => p.team === 'red' && !p.isKo);

  if (blueAlive.length === 0 && redAlive.length === 0) {
    // Extremely rare simultaneous KO -> give round to team with higher total damage this match or sudden death reset
    const blueDmg = state.players
      .filter((p) => p.team === 'blue')
      .reduce((s, p) => s + p.damageDealt, 0);
    const redDmg = state.players
      .filter((p) => p.team === 'red')
      .reduce((s, p) => s + p.damageDealt, 0);
    finishRound(state, blueDmg >= redDmg ? 'blue' : 'red', 'KO พร้อมกัน! ตัดสินจากดาเมจรวม');
    return;
  }
  if (redAlive.length === 0) {
    finishRound(state, 'blue', 'ทีมฟ้าปา KO ครบทั้ง 3 คน!');
    return;
  }
  if (blueAlive.length === 0) {
    finishRound(state, 'red', 'ทีมแดงปา KO ครบทั้ง 3 คน!');
    return;
  }

  if (!isSuddenDeath && state.roundTimerSec <= 0) {
    if (blueAlive.length !== redAlive.length) {
      const winner: SnowballTeam = blueAlive.length > redAlive.length ? 'blue' : 'red';
      finishRound(
        state,
        winner,
        `หมดเวลา! เหลือรอด ${blueAlive.length} ต่อ ${redAlive.length}`
      );
      return;
    }
    const blueHp = blueAlive.reduce((s, p) => s + p.hp, 0);
    const redHp = redAlive.reduce((s, p) => s + p.hp, 0);
    if (blueHp !== redHp) {
      const winner: SnowballTeam = blueHp > redHp ? 'blue' : 'red';
      finishRound(state, winner, `หมดเวลา! พลังชีวิตรวม ${blueHp} ต่อ ${redHp}`);
      return;
    }

    // Complete tie -> SUDDEN DEATH!
    state.phase = 'sudden_death';
    state.suddenDeathElapsed = 0;
    pushFx(state, 'sudden_death', SNOWBALL_CENTER_X, SNOWBALL_ARENA_H * 0.5, {
      label: '⚡ SUDDEN DEATH! โดน 1 ทีออก!',
    });
  }
}
