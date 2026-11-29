export const TYCOON_TILE_COUNT = 40;
export const TYCOON_TILES_PER_SIDE = 10;
export const TYCOON_INITIAL_CASH = 10_000;
export const TYCOON_STEPS_PER_DICE = 2_000;
export const TYCOON_MAX_DAILY_DICE = 5;
export const TYCOON_START_SALARY = 2_000;
export const TYCOON_ISLAND_BAIL_COST = 1_000;
export const TYCOON_BANKRUPT_AID_CASH = 2_500;
export const TYCOON_MINIGAME_STAKE = 1_200;

export type TycoonTileKind =
  | 'start'
  | 'property'
  | 'chance'
  | 'island'
  | 'minigame'
  | 'portal';

export type TycoonCardId =
  | 'steal_rank1_15pct'
  | 'mud_downgrade'
  | 'host_festival'
  | 'vitamin_bonus'
  | 'shield_bail';

export type TycoonPendingAction =
  | 'none'
  | 'can_buy'
  | 'can_upgrade'
  | 'minigame_duel'
  | 'sky_portal';

export interface TycoonTileDef {
  index: number;
  kind: TycoonTileKind;
  name: string;
  shortName: string;
  icon: string;
  district: string;
  districtColor: string;
  basePrice: number;
  upgradeCosts: [number, number, number]; // [buy Lv1, upgrade Lv2, upgrade Lv3]
  baseTolls: [number, number, number]; // [Lv1 toll, Lv2 toll, Lv3 toll]
}

export interface TycoonTileState {
  tileIndex: number;
  ownerId: number | null;
  buildingLevel: number; // 0 = empty, 1 = บ้านไม้, 2 = คฤหาสน์, 3 = แลนด์มาร์กทองคำ
  isFestival: boolean;
}

export interface TycoonCardDef {
  id: TycoonCardId;
  name: string;
  icon: string;
  description: string;
  accentClass: string;
  instantOrHold: 'hold';
}

export interface TycoonPlayerView {
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  accessory: string;
  bandColor: string;
  species: string;
  breed: string;
  equipArmor: string;
  equipMount: string;
  equipHat: string;
  equipFace: string;
  equipWeapon: string;
  equipWings: string;
  equipAura: string;
  propColors: Record<string, string>;
  bellyScale: number;
  cash: number;
  currentTile: number;
  diceQuota: number;
  bonusRolls: number;
  totalStepsUsed: number;
  seasonSteps: number;
  todaySteps: number;
  weightProgressPct: number;
  dailyClaimedDate: string;
  dailyClaimedCount: number;
  claimableDiceNow: number;
  skipTurns: number;
  isBankruptLocked: boolean;
  bankruptLockDate: string;
  pendingAction: TycoonPendingAction;
  heldCards: TycoonCardId[];
  ownedTileCount: number;
  netWorth: number;
}

export interface TycoonEventItem {
  id: number;
  actorId: number;
  actorName: string;
  actorEmoji: string;
  eventType: string;
  summary: string;
  createdAt: string;
}

export const TYCOON_CARDS: Record<TycoonCardId, TycoonCardDef> = {
  steal_rank1_15pct: {
    id: 'steal_rank1_15pct',
    name: 'ฉกกระปุกแชมป์ 15%',
    icon: '🦊',
    description: 'ดึงเงินสด 15% จากผู้เล่นที่มีสินทรัพย์อันดับ 1 เข้ากระเป๋าเราทันที!',
    accentClass: 'from-amber-400 to-orange-500',
    instantOrHold: 'hold',
  },
  mud_downgrade: {
    id: 'mud_downgrade',
    name: 'ปาโคลนถล่มตึก',
    icon: '💩',
    description: 'สุ่มโยนโคลนลดระดับสิ่งก่อสร้างของเพื่อนลง 1 ขั้น (ยกเว้นแลนด์มาร์กทองคำลดเป็นคฤหาสน์)',
    accentClass: 'from-rose-500 to-purple-700',
    instantOrHold: 'hold',
  },
  host_festival: {
    id: 'host_festival',
    name: 'จัดเทศกาล x2',
    icon: '🎪',
    description: 'เปิดงานเทศกาลในที่ดินของตัวเอง 1 ช่อง ทำให้ค่าผ่านทางพุ่งเป็น x2 เท่า!',
    accentClass: 'from-fuchsia-400 to-pink-600',
    instantOrHold: 'hold',
  },
  vitamin_bonus: {
    id: 'vitamin_bonus',
    name: 'เวย์โปรตีนอัดฉีด',
    icon: '🥤',
    description: 'รับเงินทุนสนับสนุนสายสุขภาพทันที +1,800 Coins!',
    accentClass: 'from-emerald-400 to-teal-500',
    instantOrHold: 'hold',
  },
  shield_bail: {
    id: 'shield_bail',
    name: 'ตั๋วเฮลิคอปเตอร์กู้ภัย',
    icon: '🚁',
    description: 'บินหนีออกจากเกาะร้างฟรีทันที หรือหากไม่ได้ติดเกาะ รับสิทธิ์ทอยฟรี +1 ลูก!',
    accentClass: 'from-sky-400 to-indigo-500',
    instantOrHold: 'hold',
  },
};

function propTile(
  index: number,
  name: string,
  shortName: string,
  icon: string,
  district: string,
  districtColor: string,
  basePrice: number
): TycoonTileDef {
  const lv1Cost = basePrice;
  const lv2Cost = Math.round(basePrice * 0.75);
  const lv3Cost = Math.round(basePrice * 1.15);
  return {
    index,
    kind: 'property',
    name,
    shortName,
    icon,
    district,
    districtColor,
    basePrice,
    upgradeCosts: [lv1Cost, lv2Cost, lv3Cost],
    baseTolls: [
      Math.round(basePrice * 0.35),
      Math.round(basePrice * 0.85),
      Math.round(basePrice * 1.85),
    ],
  };
}

function chanceTile(index: number, icon: string): TycoonTileDef {
  return {
    index,
    kind: 'chance',
    name: 'การ์ดดวง / แกล้งเพื่อน',
    shortName: 'การ์ดดวง',
    icon,
    district: 'Chance',
    districtColor: '#c084fc',
    basePrice: 0,
    upgradeCosts: [0, 0, 0],
    baseTolls: [0, 0, 0],
  };
}

export type TycoonContinentId = 'asia' | 'africa_oceania' | 'europe' | 'americas';

export interface TycoonContinentMeta {
  id: TycoonContinentId;
  side: 0 | 1 | 2 | 3;
  nameTh: string;
  nameEn: string;
  icon: string;
  accentHex: string;
  stripHex: string;
}

export const TYCOON_CONTINENTS: readonly TycoonContinentMeta[] = [
  {
    id: 'asia',
    side: 0,
    nameTh: 'ทวีปเอเชีย',
    nameEn: 'ASIA TOUR',
    icon: '🌏',
    accentHex: '#10b981',
    stripHex: '#a7f3d0',
  },
  {
    id: 'africa_oceania',
    side: 1,
    nameTh: 'แอฟริกา & โอเชียเนีย',
    nameEn: 'AFRICA & OCEANIA',
    icon: '🌍',
    accentHex: '#f59e0b',
    stripHex: '#fde68a',
  },
  {
    id: 'europe',
    side: 2,
    nameTh: 'ทวีปยุโรป',
    nameEn: 'EUROPE TOUR',
    icon: '🏰',
    accentHex: '#8b5cf6',
    stripHex: '#ddd6fe',
  },
  {
    id: 'americas',
    side: 3,
    nameTh: 'ทวีปอเมริกา',
    nameEn: 'THE AMERICAS',
    icon: '🗽',
    accentHex: '#ef4444',
    stripHex: '#fecdd3',
  },
];

/**
 * 40-Tile World Tour 4-Continent Loop (10 tiles per side):
 * - Side 0 (South #0..#9): 🌏 ทวีปเอเชีย (เริ่ม #0 กรุงเทพฯ START!)
 * - Side 1 (West #10..#19): 🌍 แอฟริกา & โอเชียเนีย (#10 ติดเกาะเบอร์มิวดา)
 * - Side 2 (North #20..#29): 🏰 ทวีปยุโรป (#20 โคลอสเซียมโรม 1v1)
 * - Side 3 (East #30..#39): 🗽 ทวีปอเมริกา (#30 สนามบินนานาชาติ World Warp -> #39 นิวยอร์ก)
 * Note: Uses full-color universal landmark emojis so Windows/macOS/iOS/Android Canvas2D all render vivid icons!
 */
export const TYCOON_BOARD_TILES: TycoonTileDef[] = [
  // Side 0 — 🌏 ทวีปเอเชีย (ASIA: #0 -> #9, South Edge Right-to-Left)
  {
    index: 0,
    kind: 'start',
    name: 'กรุงเทพฯ ประเทศไทย (START)',
    shortName: 'กรุงเทพฯ START',
    icon: '⛩️',
    district: 'Asia Corner',
    districtColor: '#facc15',
    basePrice: 0,
    upgradeCosts: [0, 0, 0],
    baseTolls: [0, 0, 0],
  },
  propTile(1, 'ฮานอย เวียดนาม', 'ฮานอย', '🏮', 'เอเชียอาคเนย์', '#4ade80', 1000),
  propTile(2, 'เกาะบาหลี อินโดนีเซีย', 'บาหลี', '🌺', 'เอเชียอาคเนย์', '#4ade80', 1200),
  chanceTile(3, '🃏'),
  propTile(4, 'มารีน่าเบย์ สิงคโปร์', 'สิงคโปร์', '🦁', 'เอเชียอาคเนย์', '#4ade80', 1400),
  propTile(5, 'รถไฟชินคันเซ็น', 'ชินคันเซ็น', '🚄', 'คมนาคมระดับโลก', '#0ea5e9', 2000),
  propTile(6, 'ไทเป 101 ไต้หวัน', 'ไทเป', '🧋', 'เอเชียตะวันออก', '#38bdf8', 1600),
  propTile(7, 'กรุงโซล เกาหลีใต้', 'โซล', '🌸', 'เอเชียตะวันออก', '#38bdf8', 1800),
  chanceTile(8, '🎭'),
  propTile(9, 'โตเกียว ญี่ปุ่น', 'โตเกียว', '🗼', 'เอเชียตะวันออก', '#38bdf8', 2000),

  // Side 1 — 🌍 แอฟริกา & โอเชียเนีย (AFRICA & OCEANIA: #10 -> #19, West Edge Bottom-to-Top)
  {
    index: 10,
    kind: 'island',
    name: 'ติดเกาะสามเหลี่ยมเบอร์มิวดา (พัก 1 ตา)',
    shortName: 'ติดเกาะ!',
    icon: '🏝️',
    district: 'Island Corner',
    districtColor: '#fb7185',
    basePrice: 0,
    upgradeCosts: [0, 0, 0],
    baseTolls: [0, 0, 0],
  },
  propTile(11, 'มาราเกช โมร็อกโก', 'มาราเกช', '🕌', 'มนต์ขลังแอฟริกา', '#fbbf24', 2200),
  propTile(12, 'มหาพีระมิด ไคโร อียิปต์', 'อียิปต์', '🔺', 'มนต์ขลังแอฟริกา', '#fbbf24', 2400),
  propTile(13, 'เคปทาวน์ แอฟริกาใต้', 'เคปทาวน์', '🦓', 'มนต์ขลังแอฟริกา', '#fbbf24', 2600),
  chanceTile(14, '🔮'),
  propTile(15, 'เรือสำราญรอบโลก', 'เรือสำราญ', '⛴️', 'คมนาคมระดับโลก', '#0ea5e9', 2200),
  propTile(16, 'โอ๊คแลนด์ นิวซีแลนด์', 'นิวซีแลนด์', '🥝', 'สวรรค์โอเชียเนีย', '#2dd4bf', 2800),
  propTile(17, 'ซิดนีย์ ออสเตรเลีย', 'ซิดนีย์', '🦘', 'สวรรค์โอเชียเนีย', '#2dd4bf', 3000),
  propTile(18, 'เบิร์จคาลิฟา ดูไบ', 'ดูไบ', '🐪', 'สวรรค์โอเชียเนีย', '#2dd4bf', 3200),
  propTile(19, 'หมู่เกาะมัลดีฟส์', 'มัลดีฟส์', '🐠', 'สวรรค์โอเชียเนีย', '#2dd4bf', 3400),

  // Side 2 — 🏰 ทวีปยุโรป (EUROPE: #20 -> #29, North Edge Left-to-Right)
  {
    index: 20,
    kind: 'minigame',
    name: 'โคลอสเซียมโรม (ประลอง 1v1)',
    shortName: 'โคลอสเซียม',
    icon: '🏟️',
    district: 'Arena Corner',
    districtColor: '#f43f5e',
    basePrice: 0,
    upgradeCosts: [0, 0, 0],
    baseTolls: [0, 0, 0],
  },
  propTile(21, 'ซานโตรินี & เอเธนส์ กรีซ', 'กรีซ', '🏛️', 'ยุโรปคลาสสิก', '#a855f7', 3600),
  propTile(22, 'เวนิส & โรม อิตาลี', 'อิตาลี', '🍕', 'ยุโรปคลาสสิก', '#a855f7', 3800),
  chanceTile(23, '🃏'),
  propTile(24, 'บาร์เซโลนา สเปน', 'สเปน', '💃', 'ยุโรปคลาสสิก', '#a855f7', 4000),
  propTile(25, 'รถไฟยูโรสตาร์', 'ยูโรสตาร์', '🚝', 'คมนาคมระดับโลก', '#0ea5e9', 2400),
  propTile(26, 'อัมสเตอร์ดัม เนเธอร์แลนด์', 'เนเธอร์แลนด์', '🌷', 'ยุโรปตะวันตก', '#ec4899', 4200),
  propTile(27, 'เทือกเขาแอลป์ สวิตเซอร์แลนด์', 'สวิตเซอร์แลนด์', '🏔️', 'ยุโรปตะวันตก', '#ec4899', 4500),
  chanceTile(28, '⚡'),
  propTile(29, 'หอไอเฟล ปารีส ฝรั่งเศส', 'ปารีส', '🥐', 'ยุโรปตะวันตก', '#ec4899', 4800),

  // Side 3 — 🗽 ทวีปอเมริกา (AMERICAS: #30 -> #39, East Edge Top-to-Bottom)
  {
    index: 30,
    kind: 'portal',
    name: 'สนามบินนานาชาติ (World Sky Warp)',
    shortName: 'บินรอบโลก',
    icon: '✈️',
    district: 'Portal Corner',
    districtColor: '#38bdf8',
    basePrice: 0,
    upgradeCosts: [0, 0, 0],
    baseTolls: [0, 0, 0],
  },
  propTile(31, 'มาชูปิกชู เปรู', 'เปรู', '🦙', 'ลาตินอเมริกา', '#fb923c', 5000),
  propTile(32, 'ริโอเดจาเนโร บราซิล', 'บราซิล', '🎭', 'ลาตินอเมริกา', '#fb923c', 5200),
  propTile(33, 'แคนคูน เม็กซิโก', 'เม็กซิโก', '🌮', 'ลาตินอเมริกา', '#fb923c', 5400),
  propTile(34, 'แวนคูเวอร์ แคนาดา', 'แคนาดา', '🍁', 'ลาตินอเมริกา', '#fb923c', 5600),
  propTile(35, 'สายการบินซูเปอร์โซนิก', 'ซูเปอร์โซนิก', '🚀', 'คมนาคมระดับโลก', '#0ea5e9', 2600),
  chanceTile(36, '🎴'),
  propTile(37, 'สะพานโกลเดนเกต ซานฟรานฯ', 'ซานฟรานฯ', '🌉', 'มหานครอเมริกา', '#f43f5e', 5900),
  propTile(38, 'ลาสเวกัส สหรัฐฯ', 'ลาสเวกัส', '🎰', 'มหานครอเมริกา', '#f43f5e', 6200),
  propTile(39, 'ไทม์สแควร์ นิวยอร์ก', 'นิวยอร์ก', '🗽', 'มหานครอเมริกา', '#f43f5e', 6800),
];

/**
 * Computes exact 3D board world coordinates (x, z) and inward-facing rotation for each of the 40 tiles.
 * Square perimeter spans [-halfSpan .. +halfSpan] with 10 steps per side (indices 0, 10, 20, 30 at corners).
 */
export function getBoardTileTransform(
  tileIndex: number,
  halfSpan = 19.5
): { x: number; z: number; rotY: number; isCorner: boolean; side: 0 | 1 | 2 | 3 } {
  const normIdx = ((tileIndex % TYCOON_TILE_COUNT) + TYCOON_TILE_COUNT) % TYCOON_TILE_COUNT;
  const side = Math.floor(normIdx / TYCOON_TILES_PER_SIDE) as 0 | 1 | 2 | 3;
  const stepInSide = normIdx % TYCOON_TILES_PER_SIDE; // 0..9
  const t = stepInSide / TYCOON_TILES_PER_SIDE; // 0 -> 9/10 along edge
  const span = halfSpan * 2;
  const isCorner = stepInSide === 0;

  if (side === 0) {
    // Bottom edge: Right (+halfSpan, +halfSpan) -> Left (-halfSpan, +halfSpan)
    return {
      x: halfSpan - t * span,
      z: halfSpan,
      rotY: Math.PI,
      isCorner,
      side,
    };
  }
  if (side === 1) {
    // Left edge: Bottom-Left (-halfSpan, +halfSpan) -> Top-Left (-halfSpan, -halfSpan)
    return {
      x: -halfSpan,
      z: halfSpan - t * span,
      rotY: Math.PI / 2,
      isCorner,
      side,
    };
  }
  if (side === 2) {
    // Top edge: Top-Left (-halfSpan, -halfSpan) -> Top-Right (+halfSpan, -halfSpan)
    return {
      x: -halfSpan + t * span,
      z: -halfSpan,
      rotY: 0,
      isCorner,
      side,
    };
  }
  // Side 3: Right edge: Top-Right (+halfSpan, -halfSpan) -> Bottom-Right (+halfSpan, +halfSpan)
  return {
    x: halfSpan,
    z: -halfSpan + t * span,
    rotY: -Math.PI / 2,
    isCorner,
    side,
  };
}

/**
 * Computes non-overlapping Grid Offset for 20-30+ player pawns standing on the same tile!
 */
export function getPawnGridOffset(
  slotInTile: number,
  totalOnTile: number,
  isCorner = false
): { dx: number; dz: number } {
  if (totalOnTile <= 1) return { dx: 0, dz: 0 };
  const cols =
    totalOnTile <= 4 ? 2 : totalOnTile <= 9 ? 3 : totalOnTile <= 16 ? 4 : 5;
  const rows = Math.ceil(totalOnTile / cols);
  const col = slotInTile % cols;
  const row = Math.floor(slotInTile / cols);
  const spacing = isCorner ? 0.92 : 0.78;
  return {
    dx: (col - (cols - 1) / 2) * spacing,
    dz: (row - (rows - 1) / 2) * spacing,
  };
}

export interface StepTrackCandidate {
  id: number;
  progressPct?: number;
  stepCount?: number;
  stepTarget?: number;
  isInFoodStall?: boolean;
}

/**
 * Selects ONLY the Top `maxLanes` (default 7) competitors who are still actively chasing the finish line (< 100%),
 * while separating players who have already reached >= 100% into `finishers` so the next ranks (#8, #9, ...) promote onto the track!
 */
export function selectTopActiveStepChasers<T extends StepTrackCandidate>(
  rankedCompetitors: readonly T[],
  maxLanes = 7
): {
  activeChasers: T[];
  finishers: T[];
} {
  const activeChasers: T[] = [];
  const finishers: T[] = [];

  for (const c of rankedCompetitors) {
    if (c.isInFoodStall) continue;
    const pct = Number(c.progressPct ?? 0);
    const hitTargetBySteps =
      typeof c.stepTarget === 'number' &&
      c.stepTarget > 0 &&
      typeof c.stepCount === 'number' &&
      c.stepCount >= c.stepTarget;

    if (pct >= 100 || hitTargetBySteps) {
      finishers.push(c);
    } else if (activeChasers.length < Math.max(1, maxLanes)) {
      activeChasers.push(c);
    }
  }

  return { activeChasers, finishers };
}

/**
 * Calculates total capital invested in a tile at buildingLevel (1..3).
 */
export function getTileInvestedValue(tileDef: TycoonTileDef, buildingLevel: number): number {
  if (tileDef.kind !== 'property' || buildingLevel <= 0) return 0;
  let sum = 0;
  for (let lv = 1; lv <= Math.min(3, buildingLevel); lv++) {
    sum += tileDef.upgradeCosts[lv - 1] || 0;
  }
  return sum;
}

export function getTileToll(tileDef: TycoonTileDef, buildingLevel: number, isFestival: boolean): number {
  if (tileDef.kind !== 'property' || buildingLevel <= 0) return 0;
  const idx = Math.max(0, Math.min(2, buildingLevel - 1));
  const raw = tileDef.baseTolls[idx] || 0;
  return isFestival ? raw * 2 : raw;
}

export function computePlayerNetWorth(cash: number, allTiles: TycoonTileState[], userId: number): number {
  let assetValue = 0;
  for (const t of allTiles) {
    if (t.ownerId === userId && t.buildingLevel > 0) {
      const def = TYCOON_BOARD_TILES[t.tileIndex];
      if (def) {
        assetValue += getTileInvestedValue(def, t.buildingLevel);
      }
    }
  }
  return Math.max(0, Math.round(cash + assetValue));
}

/**
 * Step-to-Dice Engine:
 * - Every 2,000 accumulated steps = 1 dice roll
 * - Capped at 5 claimed step-dice per calendar day (Asia/Bangkok)
 */
export function computeStepDiceClaim(params: {
  seasonSteps: number;
  totalStepsUsed: number;
  dailyClaimedDate: string;
  dailyClaimedCount: number;
  todayDateKey: string;
}): {
  claimableNow: number;
  stepsConsumed: number;
  nextDailyCount: number;
  remainingDailyCap: number;
} {
  const claimedToday =
    params.dailyClaimedDate === params.todayDateKey ? Math.max(0, params.dailyClaimedCount) : 0;
  const remainingDailyCap = Math.max(0, TYCOON_MAX_DAILY_DICE - claimedToday);
  const unusedSteps = Math.max(0, Math.floor(params.seasonSteps) - Math.floor(params.totalStepsUsed));
  const rawFromSteps = Math.floor(unusedSteps / TYCOON_STEPS_PER_DICE);
  const claimableNow = Math.min(rawFromSteps, remainingDailyCap);

  return {
    claimableNow,
    stepsConsumed: claimableNow * TYCOON_STEPS_PER_DICE,
    nextDailyCount: claimedToday + claimableNow,
    remainingDailyCap: remainingDailyCap - claimableNow,
  };
}

/**
 * START tile salary: 2,000 Coins + bonus scaled by real weight-loss progress % (up to +2,000 extra Coins).
 */
export function computeStartPassBonus(weightProgressPct: number): {
  baseSalary: number;
  weightBonus: number;
  totalBonus: number;
} {
  const clampedPct = Math.max(0, Math.min(100, Math.round(weightProgressPct || 0)));
  const weightBonus = Math.round(clampedPct * 20); // 100% goal -> +2,000 bonus!
  return {
    baseSalary: TYCOON_START_SALARY,
    weightBonus,
    totalBonus: TYCOON_START_SALARY + weightBonus,
  };
}

/**
 * Resolves toll payment when landing on another player's tile.
 * If cash < toll, sells owned properties at 50% value (lowest value first) until covered.
 * If still short after selling all properties, pays all remaining cash and enters temporary bankrupt lock!
 */
export function resolveTollSettlement(params: {
  payerCash: number;
  tollAmount: number;
  payerTiles: TycoonTileState[];
}): {
  paidToOwner: number;
  remainingCash: number;
  soldTileIndices: number[];
  enteredBankruptLock: boolean;
} {
  let cash = Math.max(0, params.payerCash);
  const soldTileIndices: number[] = [];

  if (cash >= params.tollAmount) {
    return {
      paidToOwner: params.tollAmount,
      remainingCash: cash - params.tollAmount,
      soldTileIndices,
      enteredBankruptLock: false,
    };
  }

  // Sort owned tiles from lowest invested value to highest so smallest properties liquidate first
  const sortable = [...params.payerTiles]
    .filter((t) => t.buildingLevel > 0)
    .map((t) => {
      const def = TYCOON_BOARD_TILES[t.tileIndex];
      const invested = def ? getTileInvestedValue(def, t.buildingLevel) : 0;
      const salePrice = Math.max(100, Math.round(invested * 0.5));
      return { tileIndex: t.tileIndex, salePrice };
    })
    .sort((a, b) => a.salePrice - b.salePrice);

  for (const item of sortable) {
    if (cash >= params.tollAmount) break;
    cash += item.salePrice;
    soldTileIndices.push(item.tileIndex);
  }

  if (cash >= params.tollAmount) {
    return {
      paidToOwner: params.tollAmount,
      remainingCash: cash - params.tollAmount,
      soldTileIndices,
      enteredBankruptLock: false,
    };
  }

  // Bankrupt temporary lock until next day's step submission grants relief aid!
  return {
    paidToOwner: cash,
    remainingCash: 0,
    soldTileIndices,
    enteredBankruptLock: true,
  };
}

export function drawRandomTycoonCard(): TycoonCardDef {
  const list = Object.values(TYCOON_CARDS);
  return list[Math.floor(Math.random() * list.length)];
}

export function getBuildingLevelLabel(level: number): string {
  if (level === 1) return 'Lv.1 บ้านไม้';
  if (level === 2) return 'Lv.2 คฤหาสน์';
  if (level >= 3) return 'Lv.3 แลนด์มาร์กทองคำ';
  return 'ที่ดินว่าง';
}
