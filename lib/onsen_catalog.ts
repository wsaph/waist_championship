export type OnsenPoolTier = 'lower' | 'upper';

export type OnsenBathBombId = 'default' | 'yuzu' | 'sakura' | 'matcha' | 'milk';

export interface OnsenSeatDef {
  id: string;
  tier: OnsenPoolTier;
  labelTh: string;
  /** Local X inside onsenGroup (Ring-Road hero scale) */
  localX: number;
  /** Local Z inside onsenGroup (Ring-Road hero scale) */
  localZ: number;
  /** Local look-at target X inside onsenGroup */
  lookAtX: number;
  /** Local look-at target Z inside onsenGroup */
  lookAtZ: number;
  /** Water surface Y in world coordinates */
  waterSurfaceY: number;
}

export interface OnsenSeatWorldTransform {
  seatId: string;
  tier: OnsenPoolTier;
  x: number;
  z: number;
  waterSurfaceY: number;
  facingY: number;
}

export interface OnsenBathBombDef {
  id: OnsenBathBombId;
  nameTh: string;
  shortNameTh: string;
  icon: string;
  cost: number;
  durationMs: number;
  descTh: string;
  waterHex: string;
  emissiveHex: string;
  emissiveIntensity: number;
  cascadeHex: string;
  cascadeEmissiveHex: string;
  steamHex: string;
  steamBoost: number;
  garnish: 'none' | 'yuzu' | 'sakura' | 'matcha' | 'milk';
  pillBgClass: string;
}

export interface OnsenBathBombState {
  formulaId: OnsenBathBombId;
  actorUserId: number | null;
  actorName: string;
  actorEmoji: string;
  expiresAtMs: number;
}

export interface OnsenUserDailyStatus {
  dayKey: string;
  soakClaimed: boolean;
  eggRewardCount: number;
  eggDailyLimit: number;
  yuzuRewardCount: number;
  yuzuDailyLimit: number;
}

export type OnsenEggGradeId = 'raw' | 'soft' | 'perfect' | 'firm' | 'overcooked';

export interface OnsenEggEvalResult {
  grade: OnsenEggGradeId;
  icon: string;
  titleTh: string;
  descTh: string;
  baseCoins: number;
  freezeBonus: number;
  totalCoins: number;
  tempC: number;
  badgeClass: string;
}

export const ONSEN_DAILY_SOAK_REQUIRED_SEC = 20;
export const ONSEN_DAILY_BASE_COINS = 10;
export const ONSEN_DAILY_FREEZE_BONUS_COINS = 5;
export const ONSEN_DETOX_TEMPT_RELIEF = 3;
export const ONSEN_EGG_DAILY_LIMIT = 3;
export const ONSEN_EGG_FREEZE_BONUS_COINS = 2;
export const ONSEN_YUZU_DAILY_LIMIT = 3;
export const ONSEN_YUZU_REWARD_COINS = 2;
export const ONSEN_BATH_BOMB_DURATION_MS = 15 * 60 * 1000;

export const ONSEN_LOWER_WATER_Y = 0.36;
export const ONSEN_UPPER_WATER_Y = 1.0;
/** Enlarged Ring-Road Hero Onsen horizontal multiplier (1.25x radius ≈ 56% larger pool surface area) */
export const ONSEN_HERO_SCALE = 1.25;
export const ONSEN_COLLIDER_RADIUS = 11.4;
/** Local staircase ray angle (rad) from Upper Terrace center (-3.0, -3.125) down into Lower Pool */
export const ONSEN_STAIR_ANGLE_RAD = 1.28;
export const ONSEN_STAIR_HALF_WIDTH = 1.45;
export const ONSEN_STAIR_TOP_R = 3.45;
export const ONSEN_STAIR_BOTTOM_R = 7.35;

/**
 * 9 curated soaking seats across the 2-Tier Hokkaido Rotenburo Onsen:
 * - 6 seats in the Lower Turquoise Pool (clear of upper terrace, waterfall, capybaras & outer rocks)
 * - 3 seats in the Upper Cascading Terrace Pool (overlooking the waterfall & entire island!)
 */
export const ONSEN_SEATS: readonly OnsenSeatDef[] = [
  {
    id: 'lower_s',
    tier: 'lower',
    labelTh: 'บ่อล่าง • หน้าบ่อ',
    localX: -1.1,
    localZ: 4.9,
    lookAtX: -0.2,
    lookAtZ: 8.8,
    waterSurfaceY: ONSEN_LOWER_WATER_Y,
  },
  {
    id: 'lower_se',
    tier: 'lower',
    labelTh: 'บ่อล่าง • มุมตะวันออกเฉียงใต้',
    localX: 2.8,
    localZ: 4.2,
    lookAtX: 0.4,
    lookAtZ: 7.5,
    waterSurfaceY: ONSEN_LOWER_WATER_Y,
  },
  {
    id: 'lower_sw',
    tier: 'lower',
    labelTh: 'บ่อล่าง • ข้างน้องคาปิบาร่า',
    localX: -4.4,
    localZ: 3.6,
    lookAtX: -0.5,
    lookAtZ: 5.5,
    waterSurfaceY: ONSEN_LOWER_WATER_Y,
  },
  {
    id: 'lower_e',
    tier: 'lower',
    labelTh: 'บ่อล่าง • ฝั่งตะวันออก',
    localX: 5.3,
    localZ: 1.3,
    lookAtX: 0.5,
    lookAtZ: 2.2,
    waterSurfaceY: ONSEN_LOWER_WATER_Y,
  },
  {
    id: 'lower_ne',
    tier: 'lower',
    labelTh: 'บ่อล่าง • ใกล้น้ำตก',
    localX: 4.6,
    localZ: -2.7,
    lookAtX: 0.6,
    lookAtZ: 1.2,
    waterSurfaceY: ONSEN_LOWER_WATER_Y,
  },
  {
    id: 'lower_n',
    tier: 'lower',
    labelTh: 'บ่อล่าง • ริมรั้วไม้ไผ่',
    localX: 3.2,
    localZ: -4.5,
    lookAtX: 1.2,
    lookAtZ: 1.6,
    waterSurfaceY: ONSEN_LOWER_WATER_Y,
  },
  {
    id: 'upper_e',
    tier: 'upper',
    labelTh: 'บ่อชั้นบน • ขอบน้ำตก',
    localX: -0.9,
    localZ: -2.7,
    lookAtX: 1.6,
    lookAtZ: 2.4,
    waterSurfaceY: ONSEN_UPPER_WATER_Y,
  },
  {
    id: 'upper_n',
    tier: 'upper',
    labelTh: 'บ่อชั้นบน • จุดชมวิวสูงสุด',
    localX: -2.3,
    localZ: -4.1,
    lookAtX: -1.4,
    lookAtZ: 2.0,
    waterSurfaceY: ONSEN_UPPER_WATER_Y,
  },
  {
    id: 'upper_w',
    tier: 'upper',
    labelTh: 'บ่อชั้นบน • มุมภูเขาไฟโยเทย์',
    localX: -4.1,
    localZ: -2.1,
    lookAtX: -0.6,
    lookAtZ: 2.2,
    waterSurfaceY: ONSEN_UPPER_WATER_Y,
  },
];

export const ONSEN_BATH_BOMBS: readonly OnsenBathBombDef[] = [
  {
    id: 'default',
    nameTh: 'น้ำแร่ฮอกไกโดธรรมชาติ',
    shortNameTh: 'น้ำแร่ใส',
    icon: '♨️',
    cost: 0,
    durationMs: 0,
    descTh: 'น้ำพุร้อนแร่ธาตุธรรมชาติสีฟ้าเทอร์ควอยซ์อุ่นสบาย',
    waterHex: '#8be0e8',
    emissiveHex: '#4ec5d6',
    emissiveIntensity: 0.28,
    cascadeHex: '#b8f3fa',
    cascadeEmissiveHex: '#6ad8e8',
    steamHex: '#f8fafc',
    steamBoost: 1.0,
    garnish: 'none',
    pillBgClass: 'from-cyan-500 to-sky-400 text-slate-950',
  },
  {
    id: 'yuzu',
    nameTh: 'บ่อส้มยูซุทองคำ',
    shortNameTh: 'ส้มยูซุ',
    icon: '🍊',
    cost: 30,
    durationMs: ONSEN_BATH_BOMB_DURATION_MS,
    descTh: 'หอมสดชื่นผ่อนคลาย น้ำสีทองอมส้มพร้อมส้มยูซุลอยเพิ่มทั่วบ่อ!',
    waterHex: '#fcd34d',
    emissiveHex: '#f59e0b',
    emissiveIntensity: 0.34,
    cascadeHex: '#fef08a',
    cascadeEmissiveHex: '#fbbf24',
    steamHex: '#fffbeb',
    steamBoost: 1.12,
    garnish: 'yuzu',
    pillBgClass: 'from-amber-400 to-orange-400 text-slate-950',
  },
  {
    id: 'sakura',
    nameTh: 'บ่อซากุระฮอกไกโด',
    shortNameTh: 'ซากุระ',
    icon: '🌸',
    cost: 40,
    durationMs: ONSEN_BATH_BOMB_DURATION_MS,
    descTh: 'น้ำแร่สีชมพูละมุนพร้อมกลีบซากุระลอยพริ้วโรแมนติกทั้งบ่อ!',
    waterHex: '#f9a8d4',
    emissiveHex: '#ec4899',
    emissiveIntensity: 0.32,
    cascadeHex: '#fbcfe8',
    cascadeEmissiveHex: '#f472b6',
    steamHex: '#fff1f2',
    steamBoost: 1.14,
    garnish: 'sakura',
    pillBgClass: 'from-pink-400 to-rose-300 text-slate-950',
  },
  {
    id: 'matcha',
    nameTh: 'บ่อมัทฉะชาเขียว',
    shortNameTh: 'มัทฉะ',
    icon: '🍵',
    cost: 35,
    durationMs: ONSEN_BATH_BOMB_DURATION_MS,
    descTh: 'แช่ชาเขียวมัทฉะเข้มข้น หอมสมุนไพรสดชื่นเบิร์นแคลใจสงบ!',
    waterHex: '#4ade80',
    emissiveHex: '#16a34a',
    emissiveIntensity: 0.3,
    cascadeHex: '#bbf7d0',
    cascadeEmissiveHex: '#22c55e',
    steamHex: '#ecfdf5',
    steamBoost: 1.12,
    garnish: 'matcha',
    pillBgClass: 'from-emerald-400 to-green-500 text-slate-950',
  },
  {
    id: 'milk',
    nameTh: 'บ่อนมสดฮอกไกโด',
    shortNameTh: 'นมสดฮอกไกโด',
    icon: '🥛',
    cost: 50,
    durationMs: ONSEN_BATH_BOMB_DURATION_MS,
    descTh: 'น้ำนมฮอกไกโดสีขาวนุ่มฟู ไอน้ำหนานุ่มละมุนผิวสุดพรีเมียม!',
    waterHex: '#f8fafc',
    emissiveHex: '#cbd5e1',
    emissiveIntensity: 0.36,
    cascadeHex: '#ffffff',
    cascadeEmissiveHex: '#e2e8f0',
    steamHex: '#ffffff',
    steamBoost: 1.32,
    garnish: 'milk',
    pillBgClass: 'from-slate-100 to-sky-100 text-slate-950',
  },
];

export const PURCHASEABLE_BATH_BOMBS: readonly OnsenBathBombDef[] = ONSEN_BATH_BOMBS.filter(
  (b) => b.id !== 'default'
);

export const CAPYBARA_YUZU_QUOTES: readonly string[] = [
  '🍊 งั่มๆ ส้มยูซุหวานฉ่ำ... ชีวิตไม่ต้องรีบ เดี๋ยวเอวก็เอสเอง~',
  '♨️ อ่าาา น้ำอุ่นกำลังดี แคลอรี่ละลายหายไปกับไอน้ำแล้วนะ!',
  '🍊 คาปิบาร่าขออวยพร: วันนี้ขอให้ไม่โดนเพื่อนล่อชาบูนะจ๊ะ',
  '💤 ปล่อยวางเรื่องของทอด แล้วมาแช่น้ำร้อนชิลๆ ด้วยกันเถอะ~',
  '🍊 ส้มลูกนี้หอมมาก! น้องให้พรก้าวเดินทะลุหมื่นก้าววันนี้เลย!',
  '♨️ หนาวแค่ไหนก็ไม่หวั่น ถ้ามีบ่อออนเซ็นกับส้มยูซุบนหัว!',
  '🍊 กะปิปลาร้าให้ 10/10! แช่น้ำเสร็จแล้วอย่าลืมยืดเส้นเบาๆ นะ',
  '✨ ความลับของหุ่นดีคือใจนิ่งสงบ... เหมือนคาปิบาร่าเทินส้ม!',
];

export const ALL_ONSEN_REALTIME_EVENTS: readonly string[] = [
  'onsen_soak',
  'onsen_splash',
  'onsen_yuzu',
  'onsen_bath_bomb',
];

export function resolveBathBombDef(id?: string | null): OnsenBathBombDef {
  return ONSEN_BATH_BOMBS.find((b) => b.id === id) ?? ONSEN_BATH_BOMBS[0];
}

export function getActiveBathBombState(
  raw: OnsenBathBombState | null | undefined,
  nowMs: number = Date.now()
): OnsenBathBombState {
  if (!raw || raw.formulaId === 'default' || raw.expiresAtMs <= nowMs) {
    return {
      formulaId: 'default',
      actorUserId: null,
      actorName: '',
      actorEmoji: '♨️',
      expiresAtMs: 0,
    };
  }
  return raw;
}

export function resolveOnsenSeatById(seatId: string | null | undefined): OnsenSeatDef | null {
  if (!seatId) return null;
  return ONSEN_SEATS.find((s) => s.id === seatId) ?? null;
}

/**
 * Picks a free seat in the requested tier (or any free seat if full, falling back cleanly).
 */
export function pickAvailableOnsenSeat(
  occupiedSeatIds: Iterable<string>,
  preferredTier: OnsenPoolTier = 'lower',
  isRingRoad: boolean = true
): OnsenSeatDef {
  const taken = new Set(occupiedSeatIds);
  const candidates = isRingRoad
    ? ONSEN_SEATS
    : ONSEN_SEATS.filter((s) => s.tier === 'lower');
  const tierPool = candidates.filter((s) => s.tier === preferredTier);
  const freeInTier = tierPool.find((s) => !taken.has(s.id));
  if (freeInTier) return freeInTier;
  const freeAny = candidates.find((s) => !taken.has(s.id));
  if (freeAny) return freeAny;
  return tierPool[0] ?? candidates[0] ?? ONSEN_SEATS[0];
}

/**
 * Picks the next seat when switching pools or cycling seats while soaking.
 */
export function pickNextOnsenSeat(
  currentSeatId: string | null,
  occupiedSeatIds: Iterable<string>,
  targetTier?: OnsenPoolTier,
  isRingRoad: boolean = true
): OnsenSeatDef {
  const taken = new Set(occupiedSeatIds);
  if (currentSeatId) taken.delete(currentSeatId);
  const pool = isRingRoad
    ? ONSEN_SEATS
    : ONSEN_SEATS.filter((s) => s.tier === 'lower');
  const filtered = targetTier ? pool.filter((s) => s.tier === targetTier) : pool;
  const currentIdx = filtered.findIndex((s) => s.id === currentSeatId);
  for (let offset = 1; offset <= filtered.length; offset++) {
    const candidate = filtered[(Math.max(0, currentIdx) + offset) % filtered.length];
    if (candidate && candidate.id !== currentSeatId && !taken.has(candidate.id)) {
      return candidate;
    }
  }
  return filtered.find((s) => s.id !== currentSeatId) ?? filtered[0] ?? ONSEN_SEATS[0];
}

/**
 * Converts an OnsenSeatDef local coordinate into exact 3D world position & facing angle,
 * respecting `onsenGroup.rotation.y` and Ring-Road vs Tycoon scale.
 */
export function resolveOnsenSeatWorld(
  seatOrId: OnsenSeatDef | string,
  onsenCenter: { x: number; z: number },
  onsenRotY: number,
  isRingRoad: boolean = true
): OnsenSeatWorldTransform {
  const seat =
    typeof seatOrId === 'string'
      ? resolveOnsenSeatById(seatOrId) ?? ONSEN_SEATS[0]
      : seatOrId;

  const scaleFactor = isRingRoad ? ONSEN_HERO_SCALE : 0.34;
  const lx = seat.localX * scaleFactor;
  const lz = seat.localZ * scaleFactor;
  const lookLx = seat.lookAtX * scaleFactor;
  const lookLz = seat.lookAtZ * scaleFactor;

  const cosR = Math.cos(onsenRotY);
  const sinR = Math.sin(onsenRotY);

  const worldX = onsenCenter.x + lx * cosR + lz * sinR;
  const worldZ = onsenCenter.z - lx * sinR + lz * cosR;
  const lookWorldX = onsenCenter.x + lookLx * cosR + lookLz * sinR;
  const lookWorldZ = onsenCenter.z - lookLx * sinR + lookLz * cosR;

  const dx = lookWorldX - worldX;
  const dz = lookWorldZ - worldZ;
  const facingY = Math.atan2(-dz, dx);

  return {
    seatId: seat.id,
    tier: isRingRoad ? seat.tier : 'lower',
    x: worldX,
    z: worldZ,
    waterSurfaceY: isRingRoad ? seat.waterSurfaceY : ONSEN_LOWER_WATER_Y,
    facingY,
  };
}

/**
 * Safe dry stone courtyard exit point right in front of the 2-Tier Onsen.
 */
export function resolveOnsenExitWorld(
  onsenCenter: { x: number; z: number },
  isRingRoad: boolean = true
): { x: number; z: number; facingY: number } {
  return {
    x: onsenCenter.x + (isRingRoad ? 0.4 : 0.2),
    z: onsenCenter.z + (isRingRoad ? 12.8 : 5.3),
    facingY: -Math.PI / 2,
  };
}

/**
 * Clamps & resolves a wading player's world (x, z) smoothly across BOTH tiers of the 2-Tier Onsen:
 * - Wide elliptical Lower Pool (sliding around upper terrace stone wall & lower Capybaras)
 * - Elevated Upper Terrace Pool (sliding around upper boulders & upper Capybara)
 * - Seamless 4-step Volcanic Stone Staircase corridor (`ONSEN_STAIR_ANGLE_RAD = 1.28 rad`) allowing
 *   WASD / Arrow walking continuously up & down between Lower and Upper pools with smooth elevation!
 */
export function clampOnsenWadePosition(params: {
  worldX: number;
  worldZ: number;
  tier: OnsenPoolTier;
  onsenCenter: { x: number; z: number };
  onsenRotY: number;
  isRingRoad?: boolean;
}): {
  x: number;
  z: number;
  tier: OnsenPoolTier;
  waterSurfaceY: number;
  stairLift: number;
  onStairs: boolean;
} {
  const { worldX, worldZ, onsenCenter, onsenRotY, isRingRoad = true } = params;
  let effectiveTier: OnsenPoolTier = isRingRoad ? params.tier : 'lower';
  const grand = isRingRoad ? ONSEN_HERO_SCALE : 0.34;

  // World -> onsenGroup local space (inverse rotation by -onsenRotY)
  const cosR = Math.cos(onsenRotY);
  const sinR = Math.sin(onsenRotY);
  const dx = worldX - onsenCenter.x;
  const dz = worldZ - onsenCenter.z;
  let lx = dx * cosR - dz * sinR;
  let lz = dx * sinR + dz * cosR;

  let waterSurfaceY = effectiveTier === 'upper' ? ONSEN_UPPER_WATER_Y : ONSEN_LOWER_WATER_Y;
  let stairLift = 0;
  let onStairs = false;

  if (isRingRoad) {
    const ucx = -2.4 * grand; // -3.0
    const ucz = -2.5 * grand; // -3.125
    const stairDirX = Math.cos(ONSEN_STAIR_ANGLE_RAD);
    const stairDirZ = Math.sin(ONSEN_STAIR_ANGLE_RAD);

    const odx = lx - ucx;
    const odz = lz - ucz;
    const along = odx * stairDirX + odz * stairDirZ;
    const signedPerp = -odx * stairDirZ + odz * stairDirX;
    const absPerp = Math.abs(signedPerp);

    const upperMaxR = 3.65;
    const terraceSolidR = 7.15;
    const inStairCorridor =
      absPerp <= ONSEN_STAIR_HALF_WIDTH &&
      along >= ONSEN_STAIR_TOP_R - 0.55 &&
      along <= ONSEN_STAIR_BOTTOM_R + 0.55;

    if (inStairCorridor) {
      // Smooth continuous climbing/descending along the 4 stone steps!
      const clampedAlong = Math.max(
        ONSEN_STAIR_TOP_R - 0.55,
        Math.min(ONSEN_STAIR_BOTTOM_R + 0.55, along)
      );
      const clampedPerp =
        clampedAlong > upperMaxR && clampedAlong < terraceSolidR
          ? Math.max(-ONSEN_STAIR_HALF_WIDTH * 0.86, Math.min(ONSEN_STAIR_HALF_WIDTH * 0.86, signedPerp))
          : signedPerp;

      lx = ucx + stairDirX * clampedAlong - stairDirZ * clampedPerp;
      lz = ucz + stairDirZ * clampedAlong + stairDirX * clampedPerp;

      const t = Math.max(
        0,
        Math.min(
          1,
          (ONSEN_STAIR_BOTTOM_R - clampedAlong) / (ONSEN_STAIR_BOTTOM_R - ONSEN_STAIR_TOP_R)
        )
      );
      effectiveTier = t >= 0.52 ? 'upper' : 'lower';
      waterSurfaceY =
        ONSEN_LOWER_WATER_Y + t * (ONSEN_UPPER_WATER_Y - ONSEN_LOWER_WATER_Y);
      onStairs = t > 0.06 && t < 0.94;
      // Gently rise slightly as you step up the stone stairs out of lower water & back into upper pool!
      stairLift = Math.sin(t * Math.PI) * 0.26;
    } else if (effectiveTier === 'upper') {
      const capyUpper = { cx: -3.5 * grand, cz: -2.8 * grand, r: 1.05 };
      for (let iter = 0; iter < 2; iter++) {
        const cx = lx - capyUpper.cx;
        const cz = lz - capyUpper.cz;
        const cd = Math.hypot(cx, cz);
        if (cd < capyUpper.r) {
          if (cd > 1e-5) {
            lx = capyUpper.cx + (cx / cd) * capyUpper.r;
            lz = capyUpper.cz + (cz / cd) * capyUpper.r;
          } else {
            lx = capyUpper.cx + capyUpper.r;
          }
        }
        const rx = lx - ucx;
        const rz = lz - ucz;
        const dist = Math.hypot(rx, rz);
        if (dist > upperMaxR && dist > 1e-6) {
          lx = ucx + (rx / dist) * upperMaxR;
          lz = ucz + (rz / dist) * upperMaxR;
        }
      }
      waterSurfaceY = ONSEN_UPPER_WATER_Y;
    } else {
      const innerRx = 6.8 * grand; // 8.5u
      const innerRz = 6.15 * grand; // 7.68u
      const obstacles: Array<{ cx: number; cz: number; r: number }> = [
        // Upper terrace stone base + waterfall cascade apron
        { cx: ucx, cz: ucz, r: terraceSolidR },
        // Lower pool soaking capybaras (clear of the stone staircase!)
        { cx: 3.0 * grand, cz: -1.2 * grand, r: 1.15 },
        { cx: -3.8 * grand, cz: 2.8 * grand, r: 1.15 },
      ];

      for (let iter = 0; iter < 2; iter++) {
        for (let oi = 0; oi < obstacles.length; oi++) {
          const ob = obstacles[oi];
          const ox = lx - ob.cx;
          const oz = lz - ob.cz;
          const d = Math.hypot(ox, oz);
          if (d < ob.r) {
            if (d > 1e-5) {
              lx = ob.cx + (ox / d) * ob.r;
              lz = ob.cz + (oz / d) * ob.r;
            } else {
              lx = ob.cx + ob.r;
            }
          }
        }
        const norm = Math.hypot(lx / innerRx, lz / innerRz);
        if (norm > 1.0 && norm > 1e-6) {
          lx /= norm;
          lz /= norm;
        }
      }
      waterSurfaceY = ONSEN_LOWER_WATER_Y;
    }
  } else {
    const innerRx = 2.1;
    const innerRz = 1.8;
    const obstacles: Array<{ cx: number; cz: number; r: number }> = [
      { cx: -0.78, cz: -0.12, r: 0.72 },
      { cx: 0.58, cz: -0.32, r: 0.72 },
    ];
    for (let iter = 0; iter < 2; iter++) {
      for (let oi = 0; oi < obstacles.length; oi++) {
        const ob = obstacles[oi];
        const ox = lx - ob.cx;
        const oz = lz - ob.cz;
        const d = Math.hypot(ox, oz);
        if (d < ob.r) {
          lx = ob.cx + (d > 1e-5 ? (ox / d) * ob.r : ob.r);
          lz = ob.cz + (d > 1e-5 ? (oz / d) * ob.r : 0);
        }
      }
      const norm = Math.hypot(lx / innerRx, lz / innerRz);
      if (norm > 1.0 && norm > 1e-6) {
        lx /= norm;
        lz /= norm;
      }
    }
    waterSurfaceY = ONSEN_LOWER_WATER_Y;
  }

  // Local -> world space (rotation by +onsenRotY)
  const outX = onsenCenter.x + lx * cosR + lz * sinR;
  const outZ = onsenCenter.z - lx * sinR + lz * cosR;
  return {
    x: outX,
    z: outZ,
    tier: effectiveTier,
    waterSurfaceY,
    stairLift,
    onStairs,
  };
}

export interface OnsenClickTargetResult {
  x: number;
  z: number;
  tier: OnsenPoolTier;
  waterSurfaceY: number;
  shouldSwitchTier: boolean;
  onStairs: boolean;
}

/**
 * Classifies a 3D raycast hit on the Onsen group geometrically in local pool space so:
 * - Clicking the upper pool water or upper terrace rim selects `'upper'`
 * - Clicking lower-pool outer boulders or the tall bamboo fence NEVER falsely warps to `'upper'`
 * - Clicking on the 4-step stone staircase lets the player wade continuously along the steps
 */
export function resolveOnsenClickTarget(params: {
  hitX: number;
  hitY: number;
  hitZ: number;
  hitIsUpperPoolMesh?: boolean;
  currentTier: OnsenPoolTier;
  onsenCenter: { x: number; z: number };
  onsenRotY: number;
  isRingRoad?: boolean;
}): OnsenClickTargetResult {
  const {
    hitX,
    hitZ,
    hitIsUpperPoolMesh = false,
    currentTier,
    onsenCenter,
    onsenRotY,
    isRingRoad = true,
  } = params;

  if (!isRingRoad) {
    const clamped = clampOnsenWadePosition({
      worldX: hitX,
      worldZ: hitZ,
      tier: 'lower',
      onsenCenter,
      onsenRotY,
      isRingRoad: false,
    });
    return {
      x: clamped.x,
      z: clamped.z,
      tier: 'lower',
      waterSurfaceY: clamped.waterSurfaceY,
      shouldSwitchTier: false,
      onStairs: false,
    };
  }

  const grand = ONSEN_HERO_SCALE;
  const cosR = Math.cos(onsenRotY);
  const sinR = Math.sin(onsenRotY);
  const dx = hitX - onsenCenter.x;
  const dz = hitZ - onsenCenter.z;
  const lx = dx * cosR - dz * sinR;
  const lz = dx * sinR + dz * cosR;

  const ucx = -2.4 * grand; // -3.0
  const ucz = -2.5 * grand; // -3.125
  const odx = lx - ucx;
  const odz = lz - ucz;
  const distToUpper = Math.hypot(odx, odz);

  const stairDirX = Math.cos(ONSEN_STAIR_ANGLE_RAD);
  const stairDirZ = Math.sin(ONSEN_STAIR_ANGLE_RAD);
  const along = odx * stairDirX + odz * stairDirZ;
  const absPerp = Math.abs(-odx * stairDirZ + odz * stairDirX);
  const inStairCorridor =
    absPerp <= ONSEN_STAIR_HALF_WIDTH + 0.25 &&
    along >= ONSEN_STAIR_TOP_R - 0.35 &&
    along <= ONSEN_STAIR_BOTTOM_R + 0.55;

  // Upper pool radius is 3.85 * grand (4.8125); 4.15 * grand (5.19) covers upper pool + rim cleanly
  // while staying well inside the outer lower boulders (>= 6.29) and bamboo fence (>= 7.62).
  const clickedUpper =
    hitIsUpperPoolMesh || (!inStairCorridor && distToUpper <= 4.15 * grand);

  const targetTier: OnsenPoolTier = clickedUpper
    ? 'upper'
    : inStairCorridor
      ? currentTier
      : 'lower';
  const shouldSwitchTier = !inStairCorridor && targetTier !== currentTier;

  const clamped = clampOnsenWadePosition({
    worldX: hitX,
    worldZ: hitZ,
    tier: targetTier,
    onsenCenter,
    onsenRotY,
    isRingRoad: true,
  });

  return {
    x: clamped.x,
    z: clamped.z,
    tier: clamped.tier,
    waterSurfaceY: clamped.waterSurfaceY,
    shouldSwitchTier,
    onStairs: clamped.onStairs,
  };
}

export interface OnsenClickWalkStepResult {
  x: number;
  z: number;
  tier: OnsenPoolTier;
  waterSurfaceY: number;
  stairLift: number;
  onStairs: boolean;
  dx: number;
  dz: number;
  movedDist: number;
  arrived: boolean;
  blocked: boolean;
}

const CLICK_WALK_DEFLECTION_ANGLES: readonly number[] = [
  0,
  0.6,
  -0.6,
  1.15,
  -1.15,
  1.65,
  -1.65,
  2.1,
  -2.1,
];

/**
 * Advances one click-to-walk frame inside the Onsen pool with obstacle sliding around
 * the upper terrace stone base, capybaras, and curved pool rim so cursor clicks anywhere
 * in the pool glide smoothly instead of aborting on first contact.
 */
export function stepOnsenClickWalk(params: {
  curX: number;
  curZ: number;
  curTier: OnsenPoolTier;
  targetX: number;
  targetZ: number;
  stepSpeed: number;
  prevDirX?: number;
  prevDirZ?: number;
  onsenCenter: { x: number; z: number };
  onsenRotY: number;
  isRingRoad?: boolean;
  arrivalRadius?: number;
}): OnsenClickWalkStepResult {
  const {
    curX,
    curZ,
    curTier,
    targetX,
    targetZ,
    stepSpeed,
    prevDirX = 0,
    prevDirZ = 0,
    onsenCenter,
    onsenRotY,
    isRingRoad = true,
    arrivalRadius = 0.24,
  } = params;

  const toX = targetX - curX;
  const toZ = targetZ - curZ;
  const dist = Math.hypot(toX, toZ);
  if (dist <= arrivalRadius) {
    const stay = clampOnsenWadePosition({
      worldX: curX,
      worldZ: curZ,
      tier: curTier,
      onsenCenter,
      onsenRotY,
      isRingRoad,
    });
    return {
      ...stay,
      dx: 0,
      dz: 0,
      movedDist: 0,
      arrived: true,
      blocked: false,
    };
  }

  const desiredX = toX / dist;
  const desiredZ = toZ / dist;
  const effStep = Math.min(stepSpeed, dist);

  const curEval = clampOnsenWadePosition({
    worldX: curX,
    worldZ: curZ,
    tier: curTier,
    onsenCenter,
    onsenRotY,
    isRingRoad,
  });
  const targetEval = clampOnsenWadePosition({
    worldX: targetX,
    worldZ: targetZ,
    tier: curTier,
    onsenCenter,
    onsenRotY,
    isRingRoad,
  });
  // Only enter the stone staircase during click-to-walk if the player is already on the stairs
  // OR explicitly clicked on the stairs / opposite tier — never climb upstairs accidentally while crossing the lower pool!
  const avoidUnintendedStairs =
    isRingRoad && curTier === 'lower' && !curEval.onStairs && !targetEval.onStairs && targetEval.tier === 'lower';

  const isStairViolation = (res: ReturnType<typeof clampOnsenWadePosition>): boolean =>
    avoidUnintendedStairs && (res.onStairs || res.tier !== curTier);

  // Fast path: try direct heading first
  const directClamped = clampOnsenWadePosition({
    worldX: curX + desiredX * effStep,
    worldZ: curZ + desiredZ * effStep,
    tier: curTier,
    onsenCenter,
    onsenRotY,
    isRingRoad,
  });
  const directDeltaX = directClamped.x - curX;
  const directDeltaZ = directClamped.z - curZ;
  const directMoved = Math.hypot(directDeltaX, directDeltaZ);
  const directNextDist = Math.hypot(targetX - directClamped.x, targetZ - directClamped.z);
  const directProgress = dist - directNextDist;

  if (
    !isStairViolation(directClamped) &&
    directMoved >= effStep * 0.58 &&
    directProgress >= effStep * 0.2
  ) {
    return {
      ...directClamped,
      dx: directDeltaX / directMoved,
      dz: directDeltaZ / directMoved,
      movedDist: directMoved,
      arrived: directNextDist <= arrivalRadius,
      blocked: false,
    };
  }

  // Sliding fallback: evaluate deflected headings + curved crescent-arc tangent around the upper terrace
  const hasPrevDir = Math.hypot(prevDirX, prevDirZ) > 0.1;

  // Compute curved lower-pool arc tangent around upper terrace center (-3.0, -3.125) toward target's angle
  let arcDirX = 0;
  let arcDirZ = 0;
  let hasArcDir = false;
  if (isRingRoad && curTier === 'lower') {
    const cosR = Math.cos(onsenRotY);
    const sinR = Math.sin(onsenRotY);
    const ucx = -2.4 * ONSEN_HERO_SCALE;
    const ucz = -2.5 * ONSEN_HERO_SCALE;
    const curDxW = curX - onsenCenter.x;
    const curDzW = curZ - onsenCenter.z;
    const curLx = curDxW * cosR - curDzW * sinR;
    const curLz = curDxW * sinR + curDzW * cosR;

    const tgtDxW = targetX - onsenCenter.x;
    const tgtDzW = targetZ - onsenCenter.z;
    const tgtLx = tgtDxW * cosR - tgtDzW * sinR;
    const tgtLz = tgtDxW * sinR + tgtDzW * cosR;

    const curAng = Math.atan2(curLz - ucz, curLx - ucx);
    const tgtAng = Math.atan2(tgtLz - ucz, tgtLx - ucx);
    // Open lower-pool crescent spans roughly [-0.95 rad (N/NE) .. +2.15 rad (SW)]; stay inside that open span
    let angDelta = tgtAng - curAng;
    if (angDelta > Math.PI) angDelta -= Math.PI * 2;
    if (angDelta < -Math.PI) angDelta += Math.PI * 2;
    if (Math.abs(angDelta) > 0.04) {
      const stepAng = curAng + Math.sign(angDelta) * 0.18;
      const arcR = 7.75;
      const nextLx = ucx + Math.cos(stepAng) * arcR;
      const nextLz = ucz + Math.sin(stepAng) * arcR;
      const nextWx = onsenCenter.x + nextLx * cosR + nextLz * sinR;
      const nextWz = onsenCenter.z - nextLx * sinR + nextLz * cosR;
      const adx = nextWx - curX;
      const adz = nextWz - curZ;
      const alen = Math.hypot(adx, adz);
      if (alen > 1e-4) {
        arcDirX = adx / alen;
        arcDirZ = adz / alen;
        hasArcDir = true;
      }
    }
  }

  let best: {
    res: ReturnType<typeof clampOnsenWadePosition>;
    dx: number;
    dz: number;
    moved: number;
    nextDist: number;
    score: number;
  } | null = null;

  const candidateDirs: Array<{ dx: number; dz: number; penalty: number }> = [];
  if (hasArcDir) {
    candidateDirs.push({ dx: arcDirX, dz: arcDirZ, penalty: -0.35 });
  }
  for (let i = 0; i < CLICK_WALK_DEFLECTION_ANGLES.length; i++) {
    const ang = CLICK_WALK_DEFLECTION_ANGLES[i];
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    candidateDirs.push({
      dx: desiredX * cosA - desiredZ * sinA,
      dz: desiredX * sinA + desiredZ * cosA,
      penalty: Math.abs(ang) * 0.08,
    });
  }

  for (let i = 0; i < candidateDirs.length; i++) {
    const cand = candidateDirs[i];
    const clamped = clampOnsenWadePosition({
      worldX: curX + cand.dx * effStep,
      worldZ: curZ + cand.dz * effStep,
      tier: curTier,
      onsenCenter,
      onsenRotY,
      isRingRoad,
    });
    if (isStairViolation(clamped)) continue;
    const mvX = clamped.x - curX;
    const mvZ = clamped.z - curZ;
    const moved = Math.hypot(mvX, mvZ);
    if (moved < effStep * 0.3) continue;

    const actDx = mvX / moved;
    const actDz = mvZ / moved;
    const nextDist = Math.hypot(targetX - clamped.x, targetZ - clamped.z);
    const dotTarget = actDx * desiredX + actDz * desiredZ;
    const dotPrev = hasPrevDir ? actDx * prevDirX + actDz * prevDirZ : 0;
    const dotArc = hasArcDir ? actDx * arcDirX + actDz * arcDirZ : 0;
    const progressRatio = (dist - nextDist) / Math.max(1e-4, effStep);
    const score =
      dotTarget * 0.85 +
      dotArc * 1.15 +
      progressRatio * 0.55 +
      dotPrev * 0.75 -
      cand.penalty;

    if (!best || score > best.score) {
      best = { res: clamped, dx: actDx, dz: actDz, moved, nextDist, score };
    }
  }

  if (!best) {
    return {
      ...directClamped,
      dx: desiredX,
      dz: desiredZ,
      movedDist: directMoved,
      arrived: false,
      blocked: true,
    };
  }

  return {
    ...best.res,
    dx: best.dx,
    dz: best.dz,
    movedDist: best.moved,
    arrived: best.nextDist <= arrivalRadius,
    blocked: false,
  };
}

/**
 * Computes the character root Y position so the water surface slices cleanly at mid-chest height.
 */
export function computeOnsenSubmergedRootY(
  waterSurfaceY: number,
  options?: {
    rankScale?: number;
    formHeightScale?: number;
    isChibiAnimalGlb?: boolean;
  }
): number {
  const rankScale = options?.rankScale ?? 1;
  const formHeightScale = options?.formHeightScale ?? 1;
  const chestLocalY = options?.isChibiAnimalGlb ? 0.8 : 0.96;
  return waterSurfaceY - chestLocalY * rankScale * formHeightScale;
}

/**
 * Evaluates an Onsen Tamago (Hot Spring Egg) boil temperature in °C.
 * Sweet spot: 65.0°C – 72.5°C = Perfect runny-creamy Onsen Tamago!
 */
export function evaluateOnsenEggBoil(
  rawTempC: number,
  hokkaidoTempC?: number | null
): OnsenEggEvalResult {
  const tempC = Math.max(20, Math.min(100, Math.round(rawTempC * 10) / 10));
  const isFreezingBonus = typeof hokkaidoTempC === 'number' && Number.isFinite(hokkaidoTempC) && hokkaidoTempC <= 0;

  if (tempC < 58) {
    return {
      grade: 'raw',
      icon: '🥚',
      titleTh: 'ไข่ดิบเหลวไปนิด!',
      descTh: 'ยกขึ้นไวไปหน่อย ไข่ขาวยังไม่ทันเซ็ตตัวเลย รอให้อุ่นขึ้นอีกนิดนะ',
      baseCoins: 1,
      freezeBonus: 0,
      totalCoins: 1,
      tempC,
      badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/60',
    };
  }
  if (tempC < 65) {
    return {
      grade: 'soft',
      icon: '🍳',
      titleTh: 'ไข่ลวกนุ่มละมุน!',
      descTh: 'เกือบเป๊ะแล้ว! ไข่แดงเริ่มข้นหอม กินกับโชยุกำลังดี',
      baseCoins: 3,
      freezeBonus: 0,
      totalCoins: 3,
      tempC,
      badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/60',
    };
  }
  if (tempC <= 72.5) {
    const freezeBonus = isFreezingBonus ? ONSEN_EGG_FREEZE_BONUS_COINS : 0;
    return {
      grade: 'perfect',
      icon: '🥇',
      titleTh: 'ไข่ออนเซ็นยางมะตูมเยิ้มๆ PERFECT!!',
      descTh: isFreezingBonus
        ? 'เป๊ะระดับเชฟฮอกไกโด! ไข่ขาวนุ่มเด้ง ไข่แดงเยิ้มครีมมี่ + โบนัสอากาศติดลบ!'
        : 'เป๊ะระดับเชฟฮอกไกโด! ไข่ขาวนุ่มเด้ง ไข่แดงเยิ้มครีมมี่สุดฟิน!',
      baseCoins: 6,
      freezeBonus,
      totalCoins: 6 + freezeBonus,
      tempC,
      badgeClass: 'bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 border-white',
    };
  }
  if (tempC <= 82) {
    return {
      grade: 'firm',
      icon: '🥚',
      titleTh: 'ไข่ต้มเกือบสุกแข็ง!',
      descTh: 'แช่เพลินไปนิด ไข่แดงเริ่มสุกแน่นแล้ว แต่ยังอร่อยโปรตีนเน้นๆ!',
      baseCoins: 3,
      freezeBonus: 0,
      totalCoins: 3,
      tempC,
      badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/60',
    };
  }
  return {
    grade: 'overcooked',
    icon: '🪨',
    titleTh: 'ไข่สุกแข็งโป๊ก!',
    descTh: 'ร้อนจัดเกินไปจนกลายเป็นไข่ต้มปาหัวแตกแล้ว ฮ่าๆ ลองจับจังหวะใหม่นะ!',
    baseCoins: 1,
    freezeBonus: 0,
    totalCoins: 1,
    tempC,
    badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/60',
  };
}
