/**
 * Pure TypeScript Party Dice Board Rules Engine (`src/engine/**` — ZERO React imports).
 *
 * Fast 3–5 minute 2–4 player Mario Party × Snakes & Ladders race (30 tiles):
 * - Exact-roll finish rule: players must land EXACTLY on tile 30 (`🏆 บัลลังก์เอวเอส`);
 *   overshooting bounces backward step-by-step from 30 and evaluates the landed tile!
 * - 8 tile types: start, normal, coin, ladder, slide, boost, trap, item, swap, duel, finish
 * - 4 sabotage/boost items (max 1 held): double_dice, shield, banana, magnet
 * - 6-second Rock-Paper-Scissors (`duel`) tile showdown (+3 forward / -2 back)
 */

export const PARTYBOARD_FINISH_TILE = 30;
export const PARTYBOARD_DEFAULT_MAX_ROUNDS = 18;
export const PARTYBOARD_TURN_TIMEOUT_SEC = 15;
export const PARTYBOARD_DUEL_TIMEOUT_SEC = 6;
export const PARTYBOARD_MIN_PLAYERS = 2;
export const PARTYBOARD_MAX_PLAYERS = 4;

export type PartyBoardTileKind =
  | 'start'
  | 'normal'
  | 'coin'
  | 'ladder'
  | 'slide'
  | 'boost'
  | 'trap'
  | 'item'
  | 'swap'
  | 'duel'
  | 'finish';

export type PartyBoardItemId = 'double_dice' | 'shield' | 'banana' | 'magnet';
export type PartyBoardDuelMove = 'rock' | 'paper' | 'scissors';

export interface PartyBoardItemDef {
  id: PartyBoardItemId;
  emoji: string;
  nameTh: string;
  shortDescTh: string;
  colorHex: string;
}

export const PARTYBOARD_ITEMS: Readonly<Record<PartyBoardItemId, PartyBoardItemDef>> = {
  double_dice: {
    id: 'double_dice',
    emoji: '🚀',
    nameTh: 'เต๋าคู่เทอร์โบ',
    shortDescTh: 'เทิร์นนี้ทอยลูกเต๋า 2 ลูก (2–12 ช่อง!)',
    colorHex: '#f59e0b',
  },
  shield: {
    id: 'shield',
    emoji: '🛡️',
    nameTh: 'โล่กันตบะแตก',
    shortDescTh: 'กันสไลด์ / กับดักพี่ยาม / สลับที่ อัตโนมัติ 1 ครั้ง',
    colorHex: '#38bdf8',
  },
  banana: {
    id: 'banana',
    emoji: '🍌',
    nameTh: 'เปลือกกล้วยป่วน',
    shortDescTh: 'ปาใส่ตัวเต็งอันดับ 1 ให้ถอยหลัง 2 ช่อง!',
    colorHex: '#facc15',
  },
  magnet: {
    id: 'magnet',
    emoji: '🧲',
    nameTh: 'แม่เหล็กพุ่งตัว',
    shortDescTh: 'ดึงตัวพุ่งไปข้างหน้า +3 ช่องก่อนทอยเต๋า!',
    colorHex: '#ec4899',
  },
};

export const PARTYBOARD_ITEM_LIST: readonly PartyBoardItemId[] = [
  'double_dice',
  'shield',
  'banana',
  'magnet',
];

export interface PartyBoardTileDef {
  index: number;
  kind: PartyBoardTileKind;
  labelTh: string;
  emoji: string;
  /** Normalized board position [0..1] for 2.5D illustrated renderer */
  nx: number;
  ny: number;
  /** Target tile for 'ladder' or 'slide' */
  targetTile?: number;
  /** Coin delta for 'coin' or step delta for 'boost'/'trap' */
  amount?: number;
}

/**
 * Computes clean serpentine 5-row layout (Row 0 has 7 tiles 0..6; Rows 1–4 have 6 tiles each = 31 tiles total).
 * Row 0 (bottom) runs L->R, Row 1 R->L, Row 2 L->R, Row 3 R->L, Row 4 (top) L->R ending at Tile 30 (top-right).
 */
function computeTileNormalizedPos(index: number): { nx: number; ny: number } {
  const rowYs = [0.87, 0.69, 0.51, 0.33, 0.15];
  if (index <= 6) {
    // Row 0: 7 tiles (0..6) from x = 0.08 to 0.92
    const nx = 0.08 + (index / 6) * 0.84;
    return { nx: Number(nx.toFixed(4)), ny: rowYs[0] };
  }
  const rem = index - 7; // 0..23 across 4 rows of 6 tiles
  const rowOffset = Math.floor(rem / 6); // 0..3 => actual row 1..4
  const colRaw = rem % 6; // 0..5
  const row = rowOffset + 1;
  const col = row % 2 === 1 ? 5 - colRaw : colRaw;
  const nx = 0.12 + (col / 5) * 0.78;
  return { nx: Number(nx.toFixed(4)), ny: rowYs[row] };
}

interface TileSpecSeed {
  kind: PartyBoardTileKind;
  labelTh: string;
  emoji: string;
  targetTile?: number;
  amount?: number;
}

const TILE_SPECS: readonly TileSpecSeed[] = [
  /* 0  */ { kind: 'start', labelTh: 'จุดสตาร์ท', emoji: '🏁' },
  /* 1  */ { kind: 'normal', labelTh: 'ลานหิมะ', emoji: '❄️' },
  /* 2  */ { kind: 'coin', labelTh: 'โบนัส +15', emoji: '💰', amount: 15 },
  /* 3  */ { kind: 'ladder', labelTh: 'บันไดลัด →10', emoji: '🪜', targetTile: 10 },
  /* 4  */ { kind: 'item', labelTh: 'กล่องสุ่ม', emoji: '🎴' },
  /* 5  */ { kind: 'boost', labelTh: 'บูสต์ +2', emoji: '⚡', amount: 2 },
  /* 6  */ { kind: 'coin', labelTh: 'โบนัส +15', emoji: '💰', amount: 15 },
  /* 7  */ { kind: 'normal', labelTh: 'สวนสน', emoji: '🌲' },
  /* 8  */ { kind: 'trap', labelTh: 'พี่ยามตรวจ -2', emoji: '💣', amount: -2 },
  /* 9  */ { kind: 'normal', labelTh: 'สะพานไม้', emoji: '🌉' },
  /* 10 */ { kind: 'normal', labelTh: 'ลานโคมไฟ', emoji: '🏮' },
  /* 11 */ { kind: 'duel', labelTh: 'ดวลเป่ายิ้งฉุบ!', emoji: '✊' },
  /* 12 */ { kind: 'item', labelTh: 'กล่องสุ่ม', emoji: '🎴' },
  /* 13 */ { kind: 'ladder', labelTh: 'บันไดหิมะ →23', emoji: '🪜', targetTile: 23 },
  /* 14 */ { kind: 'normal', labelTh: 'บ่อน้ำพุ', emoji: '⛲' },
  /* 15 */ { kind: 'slide', labelTh: 'ซุ้มหมูกระทะ →9', emoji: '🐍', targetTile: 9 },
  /* 16 */ { kind: 'boost', labelTh: 'สปรินต์ +2', emoji: '⚡', amount: 2 },
  /* 17 */ { kind: 'ladder', labelTh: 'กระเช้าสกี →28', emoji: '🪜', targetTile: 28 },
  /* 18 */ { kind: 'coin', labelTh: 'โบนัส +15', emoji: '💰', amount: 15 },
  /* 19 */ { kind: 'swap', labelTh: 'สลับตำแหน่ง!', emoji: '🔀' },
  /* 20 */ { kind: 'normal', labelTh: 'ศาลเจ้าหิมะ', emoji: '⛩️' },
  /* 21 */ { kind: 'slide', labelTh: 'ลื่นชาบู →14', emoji: '🐍', targetTile: 14 },
  /* 22 */ { kind: 'item', labelTh: 'กล่องสุ่ม', emoji: '🎴' },
  /* 23 */ { kind: 'normal', labelTh: 'ยอดเขาหิมะ', emoji: '🏔️' },
  /* 24 */ { kind: 'coin', labelTh: 'โบนัส +20', emoji: '💰', amount: 20 },
  /* 25 */ { kind: 'duel', labelTh: 'ดวลเป่ายิ้งฉุบ!', emoji: '✊' },
  /* 26 */ { kind: 'trap', labelTh: 'พี่ยามดัก -2', emoji: '💣', amount: -2 },
  /* 27 */ { kind: 'swap', labelTh: 'สลับตำแหน่ง!', emoji: '🔀' },
  /* 28 */ { kind: 'normal', labelTh: 'หน้าเส้นชัย', emoji: '✨' },
  /* 29 */ { kind: 'slide', labelTh: 'ตบะแตก! →20', emoji: '🐍', targetTile: 20 },
  /* 30 */ { kind: 'finish', labelTh: 'บัลลังก์เอวเอส!', emoji: '🏆' },
];

export const PARTYBOARD_TILES: readonly PartyBoardTileDef[] = TILE_SPECS.map((spec, index) => {
  const { nx, ny } = computeTileNormalizedPos(index);
  return {
    index,
    ...spec,
    nx,
    ny,
  };
});

export interface PartyBoardRosterInput {
  slotId: string;
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  isBot?: boolean;
}

export interface PartyBoardPlayerState {
  slotId: string;
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  isBot: boolean;
  tile: number;
  partyCoins: number;
  heldItem: PartyBoardItemId | null;
  hasShield: boolean;
  doubleDiceArmed: boolean;
  turnsTaken: number;
  laddersClimbed: number;
  slidesHit: number;
  duelsWon: number;
}

export interface PartyBoardDuelState {
  challengerSlotId: string;
  opponentSlotId: string;
  choices: Record<string, PartyBoardDuelMove>;
  startedAt: number;
  resolved?: {
    winnerSlotId: string | null; // null = draw
    challengerMove: PartyBoardDuelMove;
    opponentMove: PartyBoardDuelMove;
    summaryTh: string;
  };
}

export interface PartyBoardRollVisual {
  seq: number;
  actorSlotId: string;
  dice: number[];
  total: number;
  pathTiles: number[];
  bouncedFromFinish: boolean;
  specialJump?: {
    kind: 'ladder' | 'slide' | 'boost' | 'trap' | 'swap' | 'banana' | 'magnet' | 'duel';
    fromTile: number;
    toTile: number;
    otherSlotId?: string;
    otherFromTile?: number;
    otherToTile?: number;
  };
  headlineTh: string;
  tone: 'neutral' | 'good' | 'bad' | 'epic';
}

export interface PartyBoardLogEntry {
  id: number;
  icon: string;
  text: string;
  tone: 'neutral' | 'good' | 'bad' | 'epic';
}

export interface PartyBoardGameState {
  phase: 'playing' | 'duel' | 'finished';
  players: PartyBoardPlayerState[];
  currentTurnIndex: number;
  round: number;
  maxRounds: number;
  turnSeq: number;
  turnStartedAt: number;
  winnerSlotId: string | null;
  finishReasonTh: string;
  duel: PartyBoardDuelState | null;
  lastRoll: PartyBoardRollVisual | null;
  logs: PartyBoardLogEntry[];
}

export const PARTYBOARD_BOT_PRESETS: readonly Omit<PartyBoardRosterInput, 'slotId'>[] = [
  { userId: -101, name: 'บอทพี่ยาม', emoji: '👮', colorHex: '#f59e0b', isBot: true },
  { userId: -102, name: 'บอทข้าวคั่ว', emoji: '🐺', colorHex: '#38bdf8', isBot: true },
  { userId: -103, name: 'บอทหมูเด้ง', emoji: '🦛', colorHex: '#ec4899', isBot: true },
];

/**
 * Moves forward from `fromTile` by `steps` with Exact-Roll Bounce-Back on `finishTile` (30).
 * Example: fromTile = 28, steps = 5 => path = [29, 30, 29, 28, 27], landedTile = 27, bounced = true.
 */
export function advanceWithExactFinishBounce(
  fromTile: number,
  steps: number,
  finishTile = PARTYBOARD_FINISH_TILE
): { landedTile: number; path: number[]; bounced: boolean } {
  const safeSteps = Math.max(0, Math.trunc(steps));
  let cur = Math.max(0, Math.min(finishTile, Math.trunc(fromTile)));
  let dir = 1;
  let bounced = false;
  const path: number[] = [];

  for (let i = 0; i < safeSteps; i++) {
    if (cur === finishTile && dir === 1) {
      dir = -1;
      bounced = true;
    }
    cur = Math.max(0, cur + dir);
    path.push(cur);
    if (cur === 0 && dir === -1) {
      dir = 1;
    }
  }

  return { landedTile: cur, path, bounced };
}

function cloneState(state: PartyBoardGameState): PartyBoardGameState {
  return {
    ...state,
    players: state.players.map((p) => ({ ...p })),
    duel: state.duel
      ? {
          ...state.duel,
          choices: { ...state.duel.choices },
          resolved: state.duel.resolved ? { ...state.duel.resolved } : undefined,
        }
      : null,
    lastRoll: state.lastRoll
      ? {
          ...state.lastRoll,
          dice: [...state.lastRoll.dice],
          pathTiles: [...state.lastRoll.pathTiles],
          specialJump: state.lastRoll.specialJump ? { ...state.lastRoll.specialJump } : undefined,
        }
      : null,
    logs: state.logs.slice(0, 12),
  };
}

function pushLog(
  state: PartyBoardGameState,
  icon: string,
  text: string,
  tone: PartyBoardLogEntry['tone'] = 'neutral'
): void {
  const nextId = (state.logs[0]?.id ?? 0) + 1;
  state.logs = [{ id: nextId, icon, text, tone }, ...state.logs].slice(0, 10);
}

export function createInitialPartyBoardState(
  roster: readonly PartyBoardRosterInput[],
  options?: { maxRounds?: number; nowMs?: number }
): PartyBoardGameState {
  const capped = roster.slice(0, PARTYBOARD_MAX_PLAYERS);
  const players: PartyBoardPlayerState[] = capped.map((r) => ({
    slotId: r.slotId,
    userId: r.userId,
    name: r.name,
    emoji: r.emoji || '🎲',
    colorHex: r.colorHex || '#38bdf8',
    isBot: Boolean(r.isBot),
    tile: 0,
    partyCoins: 0,
    heldItem: null,
    hasShield: false,
    doubleDiceArmed: false,
    turnsTaken: 0,
    laddersClimbed: 0,
    slidesHit: 0,
    duelsWon: 0,
  }));

  const nowMs = options?.nowMs ?? Date.now();
  return {
    phase: 'playing',
    players,
    currentTurnIndex: 0,
    round: 1,
    maxRounds: options?.maxRounds ?? PARTYBOARD_DEFAULT_MAX_ROUNDS,
    turnSeq: 1,
    turnStartedAt: nowMs,
    winnerSlotId: null,
    finishReasonTh: '',
    duel: null,
    lastRoll: null,
    logs: [
      {
        id: 1,
        icon: '🎲',
        text: 'เริ่มศึกบอร์ดปาร์ตี้! ทอยให้ลงช่อง 30 เป๊ะ ๆ เพื่อคว้าบัลลังก์เอวเอส 🏆',
        tone: 'epic',
      },
    ],
  };
}

function advanceTurnOrFinishByRounds(state: PartyBoardGameState, nowMs: number): void {
  if (state.phase === 'finished') return;
  const nextIdx = (state.currentTurnIndex + 1) % state.players.length;
  let nextRound = state.round;
  if (nextIdx === 0) {
    nextRound += 1;
  }

  if (nextRound > state.maxRounds) {
    const rankings = computePartyBoardRankings(state);
    const champ = rankings[0] ?? state.players[0];
    state.phase = 'finished';
    state.winnerSlotId = champ?.slotId ?? null;
    state.finishReasonTh = `ครบ ${state.maxRounds} รอบ! ${champ?.emoji ?? ''} ${champ?.name ?? ''} นำไกลสุดที่ช่อง ${champ?.tile ?? 0} คว้าแชมป์!`;
    pushLog(state, '👑', state.finishReasonTh, 'epic');
    return;
  }

  state.currentTurnIndex = nextIdx;
  state.round = nextRound;
  state.turnSeq += 1;
  state.turnStartedAt = nowMs;
}

/**
 * Uses the active player's held item BEFORE rolling dice in their turn.
 */
export function applyUsePartyItem(
  prevState: PartyBoardGameState,
  playerIndex: number,
  nowMs = Date.now()
): PartyBoardGameState {
  if (prevState.phase !== 'playing' || playerIndex !== prevState.currentTurnIndex) {
    return prevState;
  }
  const actor = prevState.players[playerIndex];
  if (!actor || !actor.heldItem) return prevState;

  const state = cloneState(prevState);
  const p = state.players[playerIndex];
  const item = p.heldItem!;
  p.heldItem = null;

  if (item === 'double_dice') {
    p.doubleDiceArmed = true;
    const msg = `${p.emoji} ${p.name} เปิดใช้ 🚀 เต๋าคู่! เทิร์นนี้ทอย 2 ลูก!`;
    pushLog(state, '🚀', msg, 'good');
    state.lastRoll = {
      seq: (state.lastRoll?.seq ?? 0) + 1,
      actorSlotId: p.slotId,
      dice: [],
      total: 0,
      pathTiles: [],
      bouncedFromFinish: false,
      headlineTh: msg,
      tone: 'good',
    };
    return state;
  }

  if (item === 'shield') {
    p.hasShield = true;
    const msg = `${p.emoji} ${p.name} กาง 🛡️ โล่กันตบะแตก พร้อมลุย!`;
    pushLog(state, '🛡️', msg, 'good');
    state.lastRoll = {
      seq: (state.lastRoll?.seq ?? 0) + 1,
      actorSlotId: p.slotId,
      dice: [],
      total: 0,
      pathTiles: [],
      bouncedFromFinish: false,
      headlineTh: msg,
      tone: 'good',
    };
    return state;
  }

  if (item === 'banana') {
    // Target highest-tile opponent (tie-break by partyCoins)
    const opponents = state.players
      .filter((o) => o.slotId !== p.slotId)
      .sort((a, b) => b.tile - a.tile || b.partyCoins - a.partyCoins);
    const target = opponents[0];
    if (target) {
      if (target.hasShield) {
        target.hasShield = false;
        const msg = `${p.emoji} ${p.name} ปา 🍌 ใส่ ${target.name} แต่ 🛡️ โล่กันไว้ได้!`;
        pushLog(state, '🛡️', msg, 'neutral');
        state.lastRoll = {
          seq: (state.lastRoll?.seq ?? 0) + 1,
          actorSlotId: p.slotId,
          dice: [],
          total: 0,
          pathTiles: [],
          bouncedFromFinish: false,
          headlineTh: msg,
          tone: 'neutral',
        };
      } else {
        const prevTile = target.tile;
        target.tile = Math.max(0, target.tile - 2);
        const msg = `${p.emoji} ${p.name} ปา 🍌 เปลือกกล้วย! ${target.emoji} ${target.name} ลื่นถอย ${prevTile} → ${target.tile}`;
        pushLog(state, '🍌', msg, 'bad');
        state.lastRoll = {
          seq: (state.lastRoll?.seq ?? 0) + 1,
          actorSlotId: p.slotId,
          dice: [],
          total: 0,
          pathTiles: [],
          bouncedFromFinish: false,
          specialJump: {
            kind: 'banana',
            fromTile: prevTile,
            toTile: target.tile,
            otherSlotId: target.slotId,
            otherFromTile: prevTile,
            otherToTile: target.tile,
          },
          headlineTh: msg,
          tone: 'bad',
        };
      }
    }
    return state;
  }

  if (item === 'magnet') {
    const fromTile = p.tile;
    const move = advanceWithExactFinishBounce(fromTile, 3, PARTYBOARD_FINISH_TILE);
    p.tile = move.landedTile;
    if (p.tile === PARTYBOARD_FINISH_TILE) {
      state.phase = 'finished';
      state.winnerSlotId = p.slotId;
      state.finishReasonTh = `${p.emoji} ${p.name} ใช้ 🧲 แม่เหล็กพุ่งลงช่อง 30 เป๊ะ ๆ คว้าแชมป์!`;
      pushLog(state, '🏆', state.finishReasonTh, 'epic');
    } else {
      const bounceTxt = move.bounced ? ' (เด้งกลับจาก 30!)' : '';
      const msg = `${p.emoji} ${p.name} ใช้ 🧲 แม่เหล็กพุ่งตัว ${fromTile} → ${p.tile}${bounceTxt}`;
      pushLog(state, '🧲', msg, 'good');
      state.lastRoll = {
        seq: (state.lastRoll?.seq ?? 0) + 1,
        actorSlotId: p.slotId,
        dice: [],
        total: 3,
        pathTiles: move.path,
        bouncedFromFinish: move.bounced,
        specialJump: {
          kind: 'magnet',
          fromTile,
          toTile: p.tile,
        },
        headlineTh: msg,
        tone: 'good',
      };
    }
    state.turnStartedAt = nowMs;
    return state;
  }

  return state;
}

function rollDie(rng: () => number): number {
  return Math.min(6, Math.max(1, Math.floor(rng() * 6) + 1));
}

function pickRandomItem(rng: () => number): PartyBoardItemId {
  const idx = Math.floor(rng() * PARTYBOARD_ITEM_LIST.length) % PARTYBOARD_ITEM_LIST.length;
  return PARTYBOARD_ITEM_LIST[idx];
}

function findSwapTarget(
  players: readonly PartyBoardPlayerState[],
  actor: PartyBoardPlayerState,
  rng: () => number
): PartyBoardPlayerState | null {
  const ahead = players
    .filter((o) => o.slotId !== actor.slotId && o.tile > actor.tile)
    .sort((a, b) => b.tile - a.tile);
  if (ahead.length > 0) return ahead[0];

  const others = players.filter((o) => o.slotId !== actor.slotId);
  if (others.length === 0) return null;
  const idx = Math.floor(rng() * others.length) % others.length;
  return others[idx];
}

function findDuelOpponent(
  players: readonly PartyBoardPlayerState[],
  actor: PartyBoardPlayerState
): PartyBoardPlayerState | null {
  const others = players
    .filter((o) => o.slotId !== actor.slotId)
    .sort(
      (a, b) =>
        Math.abs(a.tile - actor.tile) - Math.abs(b.tile - actor.tile) ||
        b.tile - a.tile
    );
  return others[0] ?? null;
}

/**
 * Rolls 1 (or 2 if `doubleDiceArmed`) dice for the active player, moves with exact-finish bounce,
 * resolves the landed tile effect, and advances to either `'duel'`, `'finished'`, or the next turn.
 */
export function applyDiceRoll(
  prevState: PartyBoardGameState,
  playerIndex: number,
  options?: { rng?: () => number; forcedDice?: number[]; nowMs?: number }
): PartyBoardGameState {
  if (prevState.phase !== 'playing' || playerIndex !== prevState.currentTurnIndex) {
    return prevState;
  }

  const rng = options?.rng ?? Math.random;
  const nowMs = options?.nowMs ?? Date.now();
  const state = cloneState(prevState);
  const p = state.players[playerIndex];
  if (!p) return prevState;

  const diceCount = p.doubleDiceArmed ? 2 : 1;
  p.doubleDiceArmed = false;

  const dice: number[] =
    options?.forcedDice && options.forcedDice.length > 0
      ? options.forcedDice.slice(0, 2).map((d) => Math.min(6, Math.max(1, Math.trunc(d))))
      : Array.from({ length: diceCount }, () => rollDie(rng));
  const total = dice.reduce((sum, d) => sum + d, 0);

  const startTile = p.tile;
  const move = advanceWithExactFinishBounce(startTile, total, PARTYBOARD_FINISH_TILE);
  p.tile = move.landedTile;
  p.turnsTaken += 1;

  const landedDef = PARTYBOARD_TILES[p.tile] ?? PARTYBOARD_TILES[0];
  const rollSeq = (state.lastRoll?.seq ?? 0) + 1;
  const bounceNote = move.bounced ? ' (ทอยเกิน 30 เด้งถอยหลัง!)' : '';
  let headlineTh = `${p.emoji} ${p.name} ทอยได้ ${dice.join('+')} (${total}) → ช่อง ${p.tile}${bounceNote}`;
  let tone: PartyBoardRollVisual['tone'] = move.bounced ? 'bad' : 'neutral';
  let specialJump: PartyBoardRollVisual['specialJump'];

  // 1. Exact Finish Win!
  if (p.tile === PARTYBOARD_FINISH_TILE) {
    p.partyCoins += 30;
    state.phase = 'finished';
    state.winnerSlotId = p.slotId;
    state.finishReasonTh = `${p.emoji} ${p.name} ทอยลงช่อง 30 เป๊ะ ๆ คว้าบัลลังก์เอวเอส! 🏆`;
    headlineTh = state.finishReasonTh;
    tone = 'epic';
    state.lastRoll = {
      seq: rollSeq,
      actorSlotId: p.slotId,
      dice,
      total,
      pathTiles: move.path,
      bouncedFromFinish: false,
      headlineTh,
      tone,
    };
    pushLog(state, '🏆', headlineTh, 'epic');
    return state;
  }

  // 2. Tile Effects
  if (landedDef.kind === 'normal') {
    p.partyCoins += 5;
  } else if (landedDef.kind === 'coin') {
    const gain = landedDef.amount ?? 15;
    p.partyCoins += gain;
    headlineTh = `${p.emoji} ${p.name} ได้ 💰 +${gain} แต้มปาร์ตี้! (ช่อง ${p.tile})${bounceNote}`;
    tone = 'good';
  } else if (landedDef.kind === 'ladder' && typeof landedDef.targetTile === 'number') {
    const fromT = p.tile;
    p.tile = landedDef.targetTile;
    p.laddersClimbed += 1;
    p.partyCoins += 10;
    specialJump = { kind: 'ladder', fromTile: fromT, toTile: p.tile };
    headlineTh = `${p.emoji} ${p.name} ปีน 🪜 บันไดทางลัด ${fromT} → ${p.tile}!`;
    tone = 'epic';
  } else if (landedDef.kind === 'slide' && typeof landedDef.targetTile === 'number') {
    if (p.hasShield) {
      p.hasShield = false;
      headlineTh = `${p.emoji} ${p.name} เจอสไลด์ช่อง ${p.tile} แต่ 🛡️ โล่กันตบะแตกช่วยไว้ได้!`;
      tone = 'good';
    } else {
      const fromT = p.tile;
      p.tile = landedDef.targetTile;
      p.slidesHit += 1;
      specialJump = { kind: 'slide', fromTile: fromT, toTile: p.tile };
      headlineTh = `${p.emoji} ${p.name} ตบะแตก! 🐍 ลื่นไถล ${fromT} → ${p.tile}!`;
      tone = 'bad';
    }
  } else if (landedDef.kind === 'boost') {
    const fromT = p.tile;
    const boostAmt = landedDef.amount ?? 2;
    const boostMove = advanceWithExactFinishBounce(fromT, boostAmt, PARTYBOARD_FINISH_TILE);
    p.tile = boostMove.landedTile;
    specialJump = { kind: 'boost', fromTile: fromT, toTile: p.tile };
    headlineTh = `${p.emoji} ${p.name} เหยียบ ⚡ บูสต์เทอร์โบ พุ่ง ${fromT} → ${p.tile}!`;
    tone = 'good';
  } else if (landedDef.kind === 'trap') {
    if (p.hasShield) {
      p.hasShield = false;
      headlineTh = `${p.emoji} ${p.name} เจอพี่ยามดักช่อง ${p.tile} แต่ 🛡️ โล่กันไว้ได้!`;
      tone = 'good';
    } else {
      const fromT = p.tile;
      const backAmt = Math.abs(landedDef.amount ?? 2);
      p.tile = Math.max(0, fromT - backAmt);
      p.slidesHit += 1;
      specialJump = { kind: 'trap', fromTile: fromT, toTile: p.tile };
      headlineTh = `${p.emoji} ${p.name} โดน 💣 พี่ยามเรียกตรวจ! ถอย ${fromT} → ${p.tile}`;
      tone = 'bad';
    }
  } else if (landedDef.kind === 'item') {
    const picked = pickRandomItem(rng);
    p.heldItem = picked;
    const def = PARTYBOARD_ITEMS[picked];
    headlineTh = `${p.emoji} ${p.name} เก็บได้การ์ด ${def.emoji} ${def.nameTh}!`;
    tone = 'good';
  } else if (landedDef.kind === 'swap') {
    const target = findSwapTarget(state.players, p, rng);
    if (target) {
      if (target.hasShield) {
        target.hasShield = false;
        headlineTh = `${p.emoji} ${p.name} ตกช่อง 🔀 สลับที่กับ ${target.name} แต่ 🛡️ โล่กันไว้ได้!`;
        tone = 'neutral';
      } else {
        const myOld = p.tile;
        const theirOld = target.tile;
        p.tile = theirOld;
        target.tile = myOld;
        specialJump = {
          kind: 'swap',
          fromTile: myOld,
          toTile: p.tile,
          otherSlotId: target.slotId,
          otherFromTile: theirOld,
          otherToTile: target.tile,
        };
        headlineTh = `🔀 พลิกเกม! ${p.emoji} ${p.name} (${myOld}) สลับที่กับ ${target.emoji} ${target.name} (${theirOld})!`;
        tone = 'epic';
      }
    }
  } else if (landedDef.kind === 'duel') {
    const opponent = findDuelOpponent(state.players, p);
    if (opponent) {
      state.phase = 'duel';
      state.duel = {
        challengerSlotId: p.slotId,
        opponentSlotId: opponent.slotId,
        choices: {},
        startedAt: nowMs,
      };
      headlineTh = `✊✌️🖐️ ดวลเป่ายิ้งฉุบ! ${p.emoji} ${p.name} ปะทะ ${opponent.emoji} ${opponent.name} (ชนะ +3 / แพ้ -2)`;
      tone = 'epic';
      state.lastRoll = {
        seq: rollSeq,
        actorSlotId: p.slotId,
        dice,
        total,
        pathTiles: move.path,
        bouncedFromFinish: move.bounced,
        headlineTh,
        tone,
      };
      pushLog(state, '✊', headlineTh, 'epic');
      return state;
    }
  }

  state.lastRoll = {
    seq: rollSeq,
    actorSlotId: p.slotId,
    dice,
    total,
    pathTiles: move.path,
    bouncedFromFinish: move.bounced,
    specialJump,
    headlineTh,
    tone,
  };
  pushLog(state, landedDef.emoji, headlineTh, tone);

  advanceTurnOrFinishByRounds(state, nowMs);
  return state;
}

const DUEL_MOVES: readonly PartyBoardDuelMove[] = ['rock', 'paper', 'scissors'];

const DUEL_MOVE_EMOJI: Record<PartyBoardDuelMove, string> = {
  rock: '✊ ค้อน',
  paper: '🖐️ กระดาษ',
  scissors: '✌️ กรรไกร',
};

function compareDuelMoves(a: PartyBoardDuelMove, b: PartyBoardDuelMove): -1 | 0 | 1 {
  if (a === b) return 0;
  if (
    (a === 'rock' && b === 'scissors') ||
    (a === 'scissors' && b === 'paper') ||
    (a === 'paper' && b === 'rock')
  ) {
    return 1;
  }
  return -1;
}

/**
 * Records a Rock-Paper-Scissors choice during `'duel'` phase.
 * Automatically resolves as soon as both participants have chosen.
 */
export function applyDuelChoice(
  prevState: PartyBoardGameState,
  slotId: string,
  move: PartyBoardDuelMove,
  nowMs = Date.now()
): PartyBoardGameState {
  if (prevState.phase !== 'duel' || !prevState.duel || prevState.duel.resolved) {
    return prevState;
  }
  const { challengerSlotId, opponentSlotId } = prevState.duel;
  if (slotId !== challengerSlotId && slotId !== opponentSlotId) {
    return prevState;
  }
  if (prevState.duel.choices[slotId]) {
    return prevState;
  }

  const state = cloneState(prevState);
  if (!state.duel) return prevState;
  state.duel.choices[slotId] = move;

  if (state.duel.choices[challengerSlotId] && state.duel.choices[opponentSlotId]) {
    return resolveDuelOutcome(state, { nowMs });
  }
  return state;
}

/**
 * Resolves an active duel (filling missing choices randomly on timeout) and resumes turns.
 */
export function resolveDuelOutcome(
  prevState: PartyBoardGameState,
  options?: { rng?: () => number; nowMs?: number }
): PartyBoardGameState {
  if (prevState.phase !== 'duel' || !prevState.duel) return prevState;

  const rng = options?.rng ?? Math.random;
  const nowMs = options?.nowMs ?? Date.now();
  const state = cloneState(prevState);
  const duel = state.duel!;

  const pickRandomMove = (): PartyBoardDuelMove =>
    DUEL_MOVES[Math.floor(rng() * DUEL_MOVES.length) % DUEL_MOVES.length];

  const cMove = duel.choices[duel.challengerSlotId] ?? pickRandomMove();
  const oMove = duel.choices[duel.opponentSlotId] ?? pickRandomMove();
  duel.choices[duel.challengerSlotId] = cMove;
  duel.choices[duel.opponentSlotId] = oMove;

  const challenger = state.players.find((p) => p.slotId === duel.challengerSlotId);
  const opponent = state.players.find((p) => p.slotId === duel.opponentSlotId);
  if (!challenger || !opponent) {
    state.phase = 'playing';
    state.duel = null;
    advanceTurnOrFinishByRounds(state, nowMs);
    return state;
  }

  const cmp = compareDuelMoves(cMove, oMove);
  let winner: PartyBoardPlayerState | null = null;
  let loser: PartyBoardPlayerState | null = null;
  if (cmp === 1) {
    winner = challenger;
    loser = opponent;
  } else if (cmp === -1) {
    winner = opponent;
    loser = challenger;
  }

  const seq = (state.lastRoll?.seq ?? 0) + 1;
  if (!winner || !loser) {
    const summaryTh = `🤝 เสมอกัน! ${challenger.name} (${DUEL_MOVE_EMOJI[cMove]}) = ${opponent.name} (${DUEL_MOVE_EMOJI[oMove]}) ไม่เสียช่อง!`;
    duel.resolved = {
      winnerSlotId: null,
      challengerMove: cMove,
      opponentMove: oMove,
      summaryTh,
    };
    state.lastRoll = {
      seq,
      actorSlotId: challenger.slotId,
      dice: [],
      total: 0,
      pathTiles: [],
      bouncedFromFinish: false,
      headlineTh: summaryTh,
      tone: 'neutral',
    };
    pushLog(state, '🤝', summaryTh, 'neutral');
  } else {
    const wFrom = winner.tile;
    const wMove = advanceWithExactFinishBounce(wFrom, 3, PARTYBOARD_FINISH_TILE);
    winner.tile = wMove.landedTile;
    winner.duelsWon += 1;
    winner.partyCoins += 15;

    const lFrom = loser.tile;
    const lShielded = loser.hasShield;
    if (lShielded) {
      loser.hasShield = false;
    } else {
      loser.tile = Math.max(0, lFrom - 2);
    }

    const summaryTh = `🔥 ${winner.emoji} ${winner.name} ชนะดวล (${DUEL_MOVE_EMOJI[winner === challenger ? cMove : oMove]}) พุ่ง ${wFrom}→${winner.tile}! ${loser.name} ${lShielded ? 'ใช้โล่กันไว้ได้!' : `ถอย ${lFrom}→${loser.tile}`}`;
    duel.resolved = {
      winnerSlotId: winner.slotId,
      challengerMove: cMove,
      opponentMove: oMove,
      summaryTh,
    };
    state.lastRoll = {
      seq,
      actorSlotId: winner.slotId,
      dice: [],
      total: 3,
      pathTiles: wMove.path,
      bouncedFromFinish: wMove.bounced,
      specialJump: {
        kind: 'duel',
        fromTile: wFrom,
        toTile: winner.tile,
        otherSlotId: loser.slotId,
        otherFromTile: lFrom,
        otherToTile: loser.tile,
      },
      headlineTh: summaryTh,
      tone: 'epic',
    };
    pushLog(state, '🔥', summaryTh, 'epic');

    if (winner.tile === PARTYBOARD_FINISH_TILE) {
      state.phase = 'finished';
      state.winnerSlotId = winner.slotId;
      state.finishReasonTh = `${winner.emoji} ${winner.name} ชนะดวลพุ่งเข้าช่อง 30 เป๊ะ ๆ คว้าแชมป์! 🏆`;
      state.duel = null;
      return state;
    }
  }

  state.phase = 'playing';
  state.duel = null;
  advanceTurnOrFinishByRounds(state, nowMs);
  return state;
}

export function computePartyBoardRankings(
  state: PartyBoardGameState
): PartyBoardPlayerState[] {
  return [...state.players].sort((a, b) => {
    if (state.winnerSlotId) {
      if (a.slotId === state.winnerSlotId) return -1;
      if (b.slotId === state.winnerSlotId) return 1;
    }
    return (
      b.tile - a.tile ||
      b.partyCoins - a.partyCoins ||
      b.laddersClimbed - a.laddersClimbed ||
      b.duelsWon - a.duelsWon
    );
  });
}

/**
 * Smart lightweight AI decision for bot turns: uses items sensibly before rolling.
 */
export function decideBotTurnAction(
  state: PartyBoardGameState,
  botIndex: number
): 'use_item' | 'roll' {
  const bot = state.players[botIndex];
  if (!bot || !bot.heldItem) return 'roll';
  const distToFinish = PARTYBOARD_FINISH_TILE - bot.tile;

  if (bot.heldItem === 'shield' && !bot.hasShield) {
    return 'use_item';
  }
  if (bot.heldItem === 'double_dice' && distToFinish >= 7) {
    return 'use_item';
  }
  if (bot.heldItem === 'magnet' && (distToFinish === 3 || distToFinish >= 6)) {
    return 'use_item';
  }
  if (bot.heldItem === 'banana') {
    const leader = state.players
      .filter((o) => o.slotId !== bot.slotId)
      .sort((a, b) => b.tile - a.tile)[0];
    if (leader && leader.tile >= 4) {
      return 'use_item';
    }
  }
  return 'roll';
}

export function pickBotDuelMove(rng: () => number = Math.random): PartyBoardDuelMove {
  return DUEL_MOVES[Math.floor(rng() * DUEL_MOVES.length) % DUEL_MOVES.length];
}
