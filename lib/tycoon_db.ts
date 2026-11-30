import type { Client } from '@libsql/client';
import { turso } from '@/lib/turso_client';
import { getBangkokDateKey, resolveActiveSeason } from '@/lib/health_sync';
import {
  TYCOON_BANKRUPT_AID_CASH,
  TYCOON_BOARD_TILES,
  TYCOON_CARDS,
  TYCOON_INITIAL_CASH,
  TYCOON_ISLAND_BAIL_COST,
  TYCOON_MINIGAME_STAKE,
  TYCOON_TILE_COUNT,
  computePlayerNetWorth,
  computeStartPassBonus,
  computeStepDiceClaim,
  drawRandomTycoonCard,
  getBuildingLevelLabel,
  getTileToll,
  resolveTollSettlement,
  type TycoonCardId,
  type TycoonEventItem,
  type TycoonPendingAction,
  type TycoonPlayerView,
  type TycoonTileState,
} from '@/engine/physics/tycoon_rules';

export const TYCOON_ADMIN_PIN = '9999';

export class TycoonActionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'TycoonActionError';
    this.status = status;
  }
}

export interface TycoonRollSummary {
  actorId: number;
  die1: number;
  die2: number;
  isDouble: boolean;
  fromTile: number;
  toTile: number;
  stepsMoved: number;
  passedStart: boolean;
  salaryEarned: number;
  headline: string;
  detail: string;
  drawnCardId?: TycoonCardId;
  at: number;
}

export interface TycoonWorldSnapshot {
  players: TycoonPlayerView[];
  tiles: TycoonTileState[];
  events: TycoonEventItem[];
  todayDateKey: string;
  seasonId: number;
}

function parseHeldCards(raw: unknown): TycoonCardId[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((id): id is TycoonCardId => typeof id === 'string' && id in TYCOON_CARDS).slice(0, 5);
  } catch {
    return [];
  }
}

function computeWeightProgressPct(
  goalType: string,
  startVal: number,
  currentVal: number,
  targetVal: number
): number {
  if (!Number.isFinite(startVal) || !Number.isFinite(currentVal) || !Number.isFinite(targetVal)) {
    return 0;
  }
  if (goalType === 'reps_accumulate' || goalType === 'distance_accumulate') {
    if (targetVal <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((currentVal / targetVal) * 100)));
  }
  const totalSpan = Math.abs(startVal - targetVal);
  if (totalSpan < 0.05) return 0;
  const achieved =
    targetVal < startVal ? Math.max(0, startVal - currentVal) : Math.max(0, currentVal - startVal);
  return Math.max(0, Math.min(100, Math.round((achieved / totalSpan) * 100)));
}

export async function broadcastTycoonRealtime(
  eventName: string,
  payload: Record<string, unknown>
): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    await fetch(`${supabaseUrl.replace(/\/$/, '')}/realtime/v1/api/broadcast`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            topic: 'waist-tycoon-live',
            event: eventName,
            payload,
          },
        ],
      }),
    });
  } catch {
    // Non-blocking best-effort realtime broadcast
  } finally {
    clearTimeout(timer);
  }
}

async function logTycoonEvent(
  db: Client,
  actorId: number,
  actorName: string,
  actorEmoji: string,
  eventType: string,
  summary: string
): Promise<void> {
  await db.execute({
    sql: `INSERT INTO tycoon_events (actor_id, actor_name, actor_emoji, event_type, summary) VALUES (?, ?, ?, ?, ?)`,
    args: [actorId, actorName, actorEmoji, eventType, summary.slice(0, 260)],
  });
}

export async function getTycoonWorldSnapshot(
  db: Client = turso,
  nowMs: number = Date.now()
): Promise<TycoonWorldSnapshot> {
  const todayDateKey = getBangkokDateKey(nowMs);
  const { seasonId } = await resolveActiveSeason(undefined, db);

  // Ensure every registered user has a tycoon_players row (starter cash = 10,000, starter dice = 2)
  await db.execute(`
    INSERT OR IGNORE INTO tycoon_players (user_id, cash, current_tile, dice_quota, net_worth)
    SELECT id, ${TYCOON_INITIAL_CASH}, 0, 2, ${TYCOON_INITIAL_CASH} FROM users
  `);

  const [usersRes, tycoonPlayersRes, tilesRes, seasonEntriesRes, dailyStepsRes, eventsRes] =
    await Promise.all([
      db.execute(
        `SELECT id, name, avatar_emoji, color_hex, accessory, band_color, species, breed, equip_armor, equip_mount, equip_hat, equip_face, equip_weapon, equip_wings, equip_aura, prop_colors, start_weight, goal_weight, body_weight, height_cm FROM users ORDER BY id ASC`
      ),
      db.execute(`SELECT * FROM tycoon_players`),
      db.execute(`SELECT tile_index, owner_id, building_level, is_festival FROM tycoon_tiles ORDER BY tile_index ASC`),
      db.execute({
        sql: `SELECT user_id, goal_type, start_val, current_val, target_val, step_count FROM season_entries WHERE season_id = ?`,
        args: [seasonId],
      }),
      db.execute({
        sql: `SELECT user_id, max_synced_steps FROM daily_step_syncs WHERE season_id = ? AND sync_date = ?`,
        args: [seasonId, todayDateKey],
      }),
      db.execute(`SELECT id, actor_id, actor_name, actor_emoji, event_type, summary, created_at FROM tycoon_events ORDER BY id DESC LIMIT 18`),
    ]);

  const tiles: TycoonTileState[] = Array.from({ length: TYCOON_TILE_COUNT }, (_, idx) => {
    const found = tilesRes.rows.find((r) => Number(r.tile_index) === idx);
    return {
      tileIndex: idx,
      ownerId: found && found.owner_id !== null && found.owner_id !== undefined ? Number(found.owner_id) : null,
      buildingLevel: found ? Math.max(0, Math.min(3, Number(found.building_level ?? 0))) : 0,
      isFestival: Boolean(found && Number(found.is_festival ?? 0) > 0),
    };
  });

  const seasonEntryByUid = new Map<
    number,
    { stepCount: number; weightPct: number }
  >();
  for (const r of seasonEntriesRes.rows) {
    const uid = Number(r.user_id);
    const stepCount = Math.max(0, Number(r.step_count ?? 0));
    const weightPct = computeWeightProgressPct(
      String(r.goal_type || 'weight_loss'),
      Number(r.start_val ?? 0),
      Number(r.current_val ?? 0),
      Number(r.target_val ?? 0)
    );
    seasonEntryByUid.set(uid, { stepCount, weightPct });
  }

  const todayStepsByUid = new Map<number, number>();
  for (const r of dailyStepsRes.rows) {
    todayStepsByUid.set(Number(r.user_id), Math.max(0, Number(r.max_synced_steps ?? 0)));
  }

  const tpByUid = new Map<number, Record<string, unknown>>();
  for (const r of tycoonPlayersRes.rows) {
    tpByUid.set(Number(r.user_id), r as unknown as Record<string, unknown>);
  }

  const players: TycoonPlayerView[] = [];

  for (const u of usersRes.rows) {
    const uid = Number(u.id);
    const tp = tpByUid.get(uid) || {};
    const se = seasonEntryByUid.get(uid);
    const seasonSteps = se?.stepCount ?? 0;
    const todaySteps = todayStepsByUid.get(uid) ?? 0;

    let fallbackWeightPct = se?.weightPct ?? 0;
    if (!se) {
      fallbackWeightPct = computeWeightProgressPct(
        'weight_loss',
        Number(u.start_weight ?? 0),
        Number(u.body_weight ?? 0),
        Number(u.goal_weight ?? 0)
      );
    }

    let cash = Number(tp.cash ?? TYCOON_INITIAL_CASH);
    let isBankruptLocked = Number(tp.is_bankrupt_locked ?? 0) > 0;
    const bankruptLockDate = String(tp.bankrupt_lock_date || '');

    // Auto-relief if player was bankrupt on an earlier day and logged new steps today!
    if (isBankruptLocked && bankruptLockDate && todayDateKey > bankruptLockDate && todaySteps > 0) {
      isBankruptLocked = false;
      cash += TYCOON_BANKRUPT_AID_CASH;
      await db.execute({
        sql: `UPDATE tycoon_players SET is_bankrupt_locked = 0, bankrupt_lock_date = '', cash = ? WHERE user_id = ?`,
        args: [cash, uid],
      });
      await logTycoonEvent(
        db,
        uid,
        String(u.name || 'ผู้เล่น'),
        String(u.avatar_emoji || '👟'),
        'relief',
        `ส่งก้าวเดินวันใหม่ รับเงินช่วยเหลือฟื้นฟู +${TYCOON_BANKRUPT_AID_CASH.toLocaleString()} Coins พ้นสถานะล้มละลาย!`
      );
    }

    const totalStepsUsed = Math.max(0, Number(tp.total_steps_used ?? 0));
    const dailyClaimedDate = String(tp.daily_claimed_date || '');
    const dailyClaimedCount = Math.max(0, Number(tp.daily_claimed_count ?? 0));
    const claimPreview = computeStepDiceClaim({
      seasonSteps,
      totalStepsUsed,
      dailyClaimedDate,
      dailyClaimedCount,
      todayDateKey,
    });

    const ownedTileCount = tiles.filter((t) => t.ownerId === uid && t.buildingLevel > 0).length;
    const netWorth = computePlayerNetWorth(cash, tiles, uid);

    if (Number(tp.net_worth ?? -1) !== netWorth) {
      await db.execute({
        sql: `UPDATE tycoon_players SET net_worth = ? WHERE user_id = ?`,
        args: [netWorth, uid],
      });
    }

    let parsedPropColors: Record<string, string> = {};
    if (typeof u.prop_colors === 'string' && u.prop_colors.trim()) {
      try {
        const rawPc = JSON.parse(u.prop_colors);
        if (rawPc && typeof rawPc === 'object' && !Array.isArray(rawPc)) {
          parsedPropColors = rawPc as Record<string, string>;
        }
      } catch {
        // ignore malformed json
      }
    }

    const bw = Number(u.body_weight ?? 0);
    const hCm = Number(u.height_cm ?? 0);
    let bellyScale = 1.0;
    if (bw > 20 && hCm > 90) {
      const bmi = bw / Math.pow(hCm / 100, 2);
      bellyScale = Math.max(0.82, Math.min(1.45, 1 + (bmi - 22) * 0.035));
    }

    players.push({
      userId: uid,
      name: String(u.name || 'ผู้กล้า'),
      emoji: String(u.avatar_emoji || '🐰'),
      colorHex: String(u.color_hex || '#38bdf8'),
      accessory: String(u.accessory || 'headband'),
      bandColor: String(u.band_color || '#FFE600'),
      species: String(u.species || 'bunny'),
      breed: String(u.breed || ''),
      equipArmor: String(u.equip_armor || 'armor_none'),
      equipMount: String(u.equip_mount || 'mount_none'),
      equipHat: String(u.equip_hat || 'none'),
      equipFace: String(u.equip_face || 'face_none'),
      equipWeapon: String(u.equip_weapon || 'weapon_none'),
      equipWings: String(u.equip_wings || 'wings_none'),
      equipAura: String(u.equip_aura || 'aura_none'),
      propColors: parsedPropColors,
      bellyScale,
      cash,
      currentTile: Math.max(0, Math.min(TYCOON_TILE_COUNT - 1, Number(tp.current_tile ?? 0))),
      diceQuota: Math.max(0, Number(tp.dice_quota ?? 2)),
      bonusRolls: Math.max(0, Number(tp.bonus_rolls ?? 0)),
      totalStepsUsed,
      seasonSteps,
      todaySteps,
      weightProgressPct: fallbackWeightPct,
      dailyClaimedDate,
      dailyClaimedCount: dailyClaimedDate === todayDateKey ? dailyClaimedCount : 0,
      claimableDiceNow: claimPreview.claimableNow,
      skipTurns: Math.max(0, Number(tp.skip_turns ?? 0)),
      isBankruptLocked,
      bankruptLockDate,
      pendingAction: (String(tp.pending_action || 'none') as TycoonPendingAction) || 'none',
      heldCards: parseHeldCards(tp.held_cards),
      ownedTileCount,
      netWorth,
    });
  }

  players.sort((a, b) => b.netWorth - a.netWorth || b.cash - a.cash || a.userId - b.userId);

  const events: TycoonEventItem[] = eventsRes.rows.map((r) => ({
    id: Number(r.id),
    actorId: Number(r.actor_id),
    actorName: String(r.actor_name || ''),
    actorEmoji: String(r.actor_emoji || '🎲'),
    eventType: String(r.event_type || 'info'),
    summary: String(r.summary || ''),
    createdAt: String(r.created_at || ''),
  }));

  return {
    players,
    tiles,
    events,
    todayDateKey,
    seasonId,
  };
}

export async function claimStepDiceForUser(
  userId: number,
  db: Client = turso,
  nowMs: number = Date.now()
): Promise<{ claimed: number; snapshot: TycoonWorldSnapshot; message: string }> {
  const pre = await getTycoonWorldSnapshot(db, nowMs);
  const me = pre.players.find((p) => p.userId === userId);
  if (!me) throw new TycoonActionError('ไม่พบผู้เล่นในระบบ', 404);

  const calc = computeStepDiceClaim({
    seasonSteps: me.seasonSteps,
    totalStepsUsed: me.totalStepsUsed,
    dailyClaimedDate: me.dailyClaimedDate,
    dailyClaimedCount: me.dailyClaimedCount,
    todayDateKey: pre.todayDateKey,
  });

  if (calc.claimableNow <= 0) {
    const reason =
      me.dailyClaimedCount >= 5
        ? 'วันนี้แลกลูกเต๋าครบโควตาสูงสุด 5 ลูก/วันแล้ว พรุ่งนี้ค่อยมาแลกเพิ่มนะ!'
        : `ก้าวสะสมคงเหลือยังไม่ถึง 2,000 ก้าว (เดินเพิ่มอีกนิดเพื่อแลกลูกเต๋า!)`;
    throw new TycoonActionError(reason, 400);
  }

  const nextQuota = me.diceQuota + calc.claimableNow;
  const nextStepsUsed = me.totalStepsUsed + calc.stepsConsumed;
  const reliefBonus = me.isBankruptLocked ? TYCOON_BANKRUPT_AID_CASH : 0;

  await db.execute({
    sql: `
      UPDATE tycoon_players
      SET dice_quota = ?,
          total_steps_used = ?,
          daily_claimed_date = ?,
          daily_claimed_count = ?,
          is_bankrupt_locked = 0,
          bankrupt_lock_date = '',
          cash = cash + ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ?
    `,
    args: [nextQuota, nextStepsUsed, pre.todayDateKey, calc.nextDailyCount, reliefBonus, userId],
  });

  const msg = `แลกก้าวเดิน ${calc.stepsConsumed.toLocaleString()} ก้าว รับลูกเต๋า +${calc.claimableNow} ลูกสำเร็จ!${
    reliefBonus > 0 ? ` (รับเงินฟื้นฟู +${reliefBonus.toLocaleString()} Coins)` : ''
  }`;
  await logTycoonEvent(db, me.userId, me.name, me.emoji, 'claim_dice', msg);

  const snapshot = await getTycoonWorldSnapshot(db, nowMs);
  await broadcastTycoonRealtime('tycoon_sync', { actorId: userId, reason: 'claim_dice', message: msg });
  return { claimed: calc.claimableNow, snapshot, message: msg };
}

export async function performTycoonDiceRoll(params: {
  userId: number;
  chargePower?: number;
  isTestRoll?: boolean;
  adminPin?: string;
  forcedTotal?: number;
  db?: Client;
  nowMs?: number;
}): Promise<{ roll: TycoonRollSummary; snapshot: TycoonWorldSnapshot }> {
  const db = params.db ?? turso;
  const nowMs = params.nowMs ?? Date.now();

  if (params.isTestRoll && String(params.adminPin || '') !== TYCOON_ADMIN_PIN) {
    throw new TycoonActionError('รหัส Admin PIN สำหรับโหมดทดลองทอยเต๋าไม่ถูกต้อง', 401);
  }

  const pre = await getTycoonWorldSnapshot(db, nowMs);
  const me = pre.players.find((p) => p.userId === params.userId);
  if (!me) throw new TycoonActionError('ไม่พบข้อมูลผู้เล่นบนกระดาน', 404);

  if (me.isBankruptLocked && !params.isTestRoll) {
    throw new TycoonActionError(
      'คุณกำลังติดสถานะล้มละลายชั่วคราว! กรุณาซิงก์ก้าวเดินใหม่เพื่อรับเงินช่วยเหลือฟื้นฟูก่อนทอยเต๋า',
      400
    );
  }

  // Auto-claim any available step dice right before rolling if quota is 0!
  let currentQuota = me.diceQuota;
  let currentBonusRolls = me.bonusRolls;
  let totalStepsUsed = me.totalStepsUsed;
  let dailyClaimedDate = me.dailyClaimedDate;
  let dailyClaimedCount = me.dailyClaimedCount;

  if (!params.isTestRoll && currentBonusRolls <= 0 && currentQuota <= 0 && me.claimableDiceNow > 0) {
    const autoClaim = computeStepDiceClaim({
      seasonSteps: me.seasonSteps,
      totalStepsUsed,
      dailyClaimedDate,
      dailyClaimedCount,
      todayDateKey: pre.todayDateKey,
    });
    if (autoClaim.claimableNow > 0) {
      currentQuota += autoClaim.claimableNow;
      totalStepsUsed += autoClaim.stepsConsumed;
      dailyClaimedDate = pre.todayDateKey;
      dailyClaimedCount = autoClaim.nextDailyCount;
    }
  }

  if (!params.isTestRoll && currentBonusRolls <= 0 && currentQuota <= 0) {
    throw new TycoonActionError(
      'โควตาทอยลูกเต๋าหมดแล้ว! เดินสะสมทุกๆ 2,000 ก้าวเพื่อแลกลูกเต๋าเพิ่มได้เลย',
      400
    );
  }

  // Consume 1 roll (unless Admin Test Roll)
  if (!params.isTestRoll) {
    if (currentBonusRolls > 0) {
      currentBonusRolls -= 1;
    } else {
      currentQuota -= 1;
    }
  }

  // Roll 2d6 (influenced gently by hold-charge sweet spot for tactile fun, still fair random!)
  let die1 = Math.floor(Math.random() * 6) + 1;
  let die2 = Math.floor(Math.random() * 6) + 1;
  if (params.isTestRoll && params.forcedTotal && params.forcedTotal >= 2 && params.forcedTotal <= 12) {
    const total = Math.round(params.forcedTotal);
    die1 = Math.max(1, Math.min(6, Math.floor(total / 2)));
    die2 = total - die1;
  } else if (typeof params.chargePower === 'number' && params.chargePower > 0.72 && Math.random() < 0.25) {
    // High power charge slightly nudges higher stride excitement
    die1 = Math.max(die1, Math.floor(Math.random() * 4) + 3);
  }

  const isDouble = die1 === die2;
  let cash = me.cash;
  let skipTurns = me.skipTurns;
  const fromTile = me.currentTile;

  // Case 1: Trapped on Deserted Island (Tile 7) with skipTurns > 0
  if (skipTurns > 0 && !params.isTestRoll) {
    if (!isDouble) {
      skipTurns -= 1;
      await db.execute({
        sql: `
          UPDATE tycoon_players
          SET dice_quota = ?, bonus_rolls = ?, total_steps_used = ?, daily_claimed_date = ?, daily_claimed_count = ?, skip_turns = ?, pending_action = 'none', updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ?
        `,
        args: [currentQuota, currentBonusRolls, totalStepsUsed, dailyClaimedDate, dailyClaimedCount, skipTurns, me.userId],
      });
      const rollSummary: TycoonRollSummary = {
        actorId: me.userId,
        die1,
        die2,
        isDouble: false,
        fromTile,
        toTile: fromTile,
        stepsMoved: 0,
        passedStart: false,
        salaryEarned: 0,
        headline: `🏝️ ทอยได้ ${die1}+${die2} (ไม่เบิ้ล) พักติดเกาะร้างครบ 1 เทิร์น!`,
        detail: 'ตาถัดไปคุณสามารถออกเดินทางต่อได้ตามปกติ!',
        at: nowMs,
      };
      await logTycoonEvent(db, me.userId, me.name, me.emoji, 'island_wait', rollSummary.headline);
      const snapshot = await getTycoonWorldSnapshot(db, nowMs);
      await broadcastTycoonRealtime('tycoon_roll', { roll: rollSummary });
      return { roll: rollSummary, snapshot };
    }
    // Rolled Double -> breaks free from Island immediately!
    skipTurns = 0;
  } else {
    skipTurns = 0;
  }

  // Double grants +1 immediate free roll!
  if (isDouble) {
    currentBonusRolls += 1;
  }

  const stepsMoved = die1 + die2;
  const rawDest = fromTile + stepsMoved;
  const passedStart = rawDest >= TYCOON_TILE_COUNT;
  const toTile = rawDest % TYCOON_TILE_COUNT;

  let salaryEarned = 0;
  if (passedStart) {
    const bonus = computeStartPassBonus(me.weightProgressPct);
    salaryEarned = bonus.totalBonus;
    cash += salaryEarned;
  }

  const destDef = TYCOON_BOARD_TILES[toTile];
  const destState = pre.tiles[toTile];
  let pendingAction: TycoonPendingAction = 'none';
  let headline = `🎲 ทอยได้ ${die1}+${die2} = ${stepsMoved} ช่อง${isDouble ? ' (DOUBLE! ได้ทอยฟรี +1 ครั้ง)' : ''}`;
  let detail = `เดินมาตกช่อง "${destDef.name}"`;
  let drawnCardId: TycoonCardId | undefined;
  let heldCards = [...me.heldCards];
  let isBankruptLocked = false;
  let bankruptLockDate = '';

  if (destDef.kind === 'start') {
    detail = `จุดชั่งน้ำหนัก START! รับโบนัสเงินเดือนรวม +${salaryEarned.toLocaleString()} Coins (ตามความคืบหน้าสุขภาพ ${me.weightProgressPct}%)`;
  } else if (destDef.kind === 'island') {
    skipTurns = 1;
    headline = `🏝️ ตกเกาะร้างชีทเดย์! (หยุดพัก 1 เทิร์น)`;
    detail = `เลือกจ่ายค่าประกันตัว ${TYCOON_ISLAND_BAIL_COST.toLocaleString()} Coins เพื่อออกทันที หรือรอทอยเบิ้ลตาหน้า`;
  } else if (destDef.kind === 'minigame') {
    pendingAction = 'minigame_duel';
    headline = `🏟️ เข้าสู่ลานประลองมินิเกม 1v1!`;
    detail = `กดปุ่มประลองเพื่อสุ่มท้าดวลเพื่อนชิงเงินรางวัล ${TYCOON_MINIGAME_STAKE.toLocaleString()} Coins!`;
  } else if (destDef.kind === 'portal') {
    const myUpgradable = pre.tiles.filter((t) => t.ownerId === me.userId && t.buildingLevel > 0 && t.buildingLevel < 3);
    if (myUpgradable.length > 0) {
      pendingAction = 'sky_portal';
      headline = `🌀 เปิดประตูมิติ Sky Portal!`;
      detail = `เลือกวาร์ปไปยังที่ดินของคุณช่องไหนก็ได้ เพื่ออัปเกรดแลนด์มาร์กฟรี +1 ระดับ!`;
    } else {
      cash += 1500;
      headline = `🌀 พรแห่งประตูมิติ Sky Portal (+1,500 Coins)!`;
      detail = `คุณยังไม่มีที่ดินที่อัปเกรดต่อได้ ระบบมอบโบนัสทุนสร้างเมือง +1,500 Coins แทน!`;
    }
  } else if (destDef.kind === 'chance') {
    const card = drawRandomTycoonCard();
    drawnCardId = card.id;
    if (heldCards.length < 5) {
      heldCards = [...heldCards, card.id];
    } else {
      heldCards = [...heldCards.slice(1), card.id];
    }
    headline = `${card.icon} ได้รับการ์ดดวง "${card.name}"!`;
    detail = `${card.description} (กดใช้ได้ทันทีจากกระเป๋าการ์ดมุมขวาล่าง)`;
  } else if (destDef.kind === 'property') {
    if (destState.ownerId === null) {
      if (cash >= destDef.upgradeCosts[0]) {
        pendingAction = 'can_buy';
        detail = `ที่ดินว่าง! ซื้อสร้าง Lv.1 บ้านไม้ ในราคา ${destDef.upgradeCosts[0].toLocaleString()} Coins ได้เลย`;
      } else {
        detail = `ตกที่ดินว่าง "${destDef.name}" แต่เงินสดไม่พอซื้อ (${destDef.upgradeCosts[0].toLocaleString()} Coins)`;
      }
    } else if (destState.ownerId === me.userId) {
      if (destState.buildingLevel < 3) {
        const nextCost = destDef.upgradeCosts[destState.buildingLevel];
        if (cash >= nextCost) {
          pendingAction = 'can_upgrade';
          detail = `แวะตรวจเมืองตัวเอง! อัปเกรดเป็น ${getBuildingLevelLabel(destState.buildingLevel + 1)} ราคา ${nextCost.toLocaleString()} Coins`;
        } else {
          detail = `แวะพักเมืองตัวเอง "${destDef.name}" (เงินยังไม่พออัปเกรดขั้นถัดไป)`;
        }
      } else {
        detail = `แลนด์มาร์กทองคำ "${destDef.name}" ของคุณสง่างามระดับสูงสุดแล้ว!`;
      }
    } else {
      // Owned by another player -> Auto Toll Payment!
      const owner = pre.players.find((p) => p.userId === destState.ownerId);
      const toll = getTileToll(destDef, destState.buildingLevel, destState.isFestival);
      const myOwnedTiles = pre.tiles.filter((t) => t.ownerId === me.userId && t.buildingLevel > 0);
      const settlement = resolveTollSettlement({
        payerCash: cash,
        tollAmount: toll,
        payerTiles: myOwnedTiles,
      });

      cash = settlement.remainingCash;
      if (settlement.soldTileIndices.length > 0) {
        for (const soldIdx of settlement.soldTileIndices) {
          await db.execute({
            sql: `UPDATE tycoon_tiles SET owner_id = NULL, building_level = 0, is_festival = 0, updated_at = CURRENT_TIMESTAMP WHERE tile_index = ?`,
            args: [soldIdx],
          });
        }
      }

      if (settlement.paidToOwner > 0 && owner) {
        await db.execute({
          sql: `UPDATE tycoon_players SET cash = cash + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
          args: [settlement.paidToOwner, owner.userId],
        });
      }

      if (settlement.enteredBankruptLock) {
        isBankruptLocked = true;
        bankruptLockDate = pre.todayDateKey;
      }

      const soldMsg =
        settlement.soldTileIndices.length > 0
          ? ` (ขายทอดตลาดที่ดิน ${settlement.soldTileIndices.length} แปลงในราคา 50%)`
          : '';
      headline = `💸 จ่ายค่าผ่านทางให้ ${owner?.name || 'เพื่อน'} -${settlement.paidToOwner.toLocaleString()} Coins!`;
      detail = `ตก "${destDef.name}" (${getBuildingLevelLabel(destState.buildingLevel)}${
        destState.isFestival ? ' • เทศกาล x2!' : ''
      })${soldMsg}${settlement.enteredBankruptLock ? ' ⚠️ เงินหมดตัว ติดสถานะล้มละลายชั่วคราว!' : ''}`;
    }
  }

  const rollSummary: TycoonRollSummary = {
    actorId: me.userId,
    die1,
    die2,
    isDouble,
    fromTile,
    toTile,
    stepsMoved,
    passedStart,
    salaryEarned,
    headline,
    detail,
    drawnCardId,
    at: nowMs,
  };

  await db.execute({
    sql: `
      UPDATE tycoon_players
      SET cash = ?,
          current_tile = ?,
          dice_quota = ?,
          bonus_rolls = ?,
          total_steps_used = ?,
          daily_claimed_date = ?,
          daily_claimed_count = ?,
          skip_turns = ?,
          is_bankrupt_locked = ?,
          bankrupt_lock_date = ?,
          pending_action = ?,
          held_cards = ?,
          last_roll_json = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ?
    `,
    args: [
      cash,
      toTile,
      currentQuota,
      currentBonusRolls,
      totalStepsUsed,
      dailyClaimedDate,
      dailyClaimedCount,
      skipTurns,
      isBankruptLocked ? 1 : 0,
      bankruptLockDate,
      pendingAction,
      JSON.stringify(heldCards),
      JSON.stringify(rollSummary),
      me.userId,
    ],
  });

  await logTycoonEvent(
    db,
    me.userId,
    me.name,
    me.emoji,
    'roll',
    `${headline} — ${detail}`
  );

  const snapshot = await getTycoonWorldSnapshot(db, nowMs);
  await broadcastTycoonRealtime('tycoon_roll', { roll: rollSummary });
  return { roll: rollSummary, snapshot };
}

export async function buyOrUpgradeCurrentTile(
  userId: number,
  db: Client = turso,
  nowMs: number = Date.now()
): Promise<{ snapshot: TycoonWorldSnapshot; message: string }> {
  const pre = await getTycoonWorldSnapshot(db, nowMs);
  const me = pre.players.find((p) => p.userId === userId);
  if (!me) throw new TycoonActionError('ไม่พบผู้เล่น', 404);

  const tileIdx = me.currentTile;
  const def = TYCOON_BOARD_TILES[tileIdx];
  const state = pre.tiles[tileIdx];

  if (!def || def.kind !== 'property') {
    throw new TycoonActionError('ช่องปัจจุบันไม่สามารถซื้อหรือสร้างแลนด์มาร์กได้', 400);
  }

  let nextLevel = 1;
  let cost = def.upgradeCosts[0];

  if (state.ownerId === null) {
    nextLevel = 1;
    cost = def.upgradeCosts[0];
  } else if (state.ownerId === userId) {
    if (state.buildingLevel >= 3) {
      throw new TycoonActionError('ช่องนี้เป็น Lv.3 แลนด์มาร์กทองคำระดับสูงสุดแล้ว!', 400);
    }
    nextLevel = state.buildingLevel + 1;
    cost = def.upgradeCosts[state.buildingLevel];
  } else {
    throw new TycoonActionError('ช่องนี้มีเจ้าของคนอื่นแล้ว', 400);
  }

  if (me.cash < cost) {
    throw new TycoonActionError(`เงินสดไม่พอ (ต้องการ ${cost.toLocaleString()} Coins)`, 400);
  }

  await db.execute({
    sql: `UPDATE tycoon_players SET cash = cash - ?, pending_action = 'none', updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    args: [cost, userId],
  });

  await db.execute({
    sql: `UPDATE tycoon_tiles SET owner_id = ?, building_level = ?, updated_at = CURRENT_TIMESTAMP WHERE tile_index = ?`,
    args: [userId, nextLevel, tileIdx],
  });

  const msg =
    nextLevel === 1
      ? `🏠 ซื้อที่ดิน "${def.name}" สร้าง Lv.1 บ้านไม้ (-${cost.toLocaleString()} Coins)!`
      : `🏰 อัปเกรด "${def.name}" เป็น ${getBuildingLevelLabel(nextLevel)} (-${cost.toLocaleString()} Coins)!`;

  await logTycoonEvent(db, me.userId, me.name, me.emoji, 'build', msg);
  const snapshot = await getTycoonWorldSnapshot(db, nowMs);
  await broadcastTycoonRealtime('tycoon_sync', { actorId: userId, tileIndex: tileIdx, message: msg });
  return { snapshot, message: msg };
}

export async function payIslandBail(
  userId: number,
  db: Client = turso,
  nowMs: number = Date.now()
): Promise<{ snapshot: TycoonWorldSnapshot; message: string }> {
  const pre = await getTycoonWorldSnapshot(db, nowMs);
  const me = pre.players.find((p) => p.userId === userId);
  if (!me) throw new TycoonActionError('ไม่พบผู้เล่น', 404);
  if (me.skipTurns <= 0) throw new TycoonActionError('คุณไม่ได้ติดเกาะร้างอยู่', 400);
  if (me.cash < TYCOON_ISLAND_BAIL_COST) {
    throw new TycoonActionError(`เงินสดไม่พอจ่ายค่าประกันตัว (${TYCOON_ISLAND_BAIL_COST.toLocaleString()} Coins)`, 400);
  }

  await db.execute({
    sql: `UPDATE tycoon_players SET cash = cash - ?, skip_turns = 0, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    args: [TYCOON_ISLAND_BAIL_COST, userId],
  });

  const msg = `🚤 จ่ายค่าประกันตัว ${TYCOON_ISLAND_BAIL_COST.toLocaleString()} Coins ออกจากเกาะร้างทันที!`;
  await logTycoonEvent(db, me.userId, me.name, me.emoji, 'bail', msg);
  const snapshot = await getTycoonWorldSnapshot(db, nowMs);
  await broadcastTycoonRealtime('tycoon_sync', { actorId: userId, message: msg });
  return { snapshot, message: msg };
}

export async function executeSkyPortalWarp(
  userId: number,
  targetTileIndex: number,
  db: Client = turso,
  nowMs: number = Date.now()
): Promise<{ snapshot: TycoonWorldSnapshot; message: string }> {
  const pre = await getTycoonWorldSnapshot(db, nowMs);
  const me = pre.players.find((p) => p.userId === userId);
  if (!me) throw new TycoonActionError('ไม่พบผู้เล่น', 404);
  if (me.pendingAction !== 'sky_portal') {
    throw new TycoonActionError('คุณไม่ได้อยู่ในสถานะเลือกวาร์ป Sky Portal', 400);
  }

  const targetState = pre.tiles[targetTileIndex];
  const targetDef = TYCOON_BOARD_TILES[targetTileIndex];
  if (!targetState || !targetDef || targetState.ownerId !== userId || targetState.buildingLevel >= 3) {
    throw new TycoonActionError('กรุณาเลือกที่ดินของคุณที่ยังอัปเกรดต่อได้ (ต่ำกว่า Lv.3)', 400);
  }

  const nextLv = Math.min(3, targetState.buildingLevel + 1);
  await db.execute({
    sql: `UPDATE tycoon_players SET current_tile = ?, pending_action = 'none', updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    args: [targetTileIndex, userId],
  });
  await db.execute({
    sql: `UPDATE tycoon_tiles SET building_level = ?, updated_at = CURRENT_TIMESTAMP WHERE tile_index = ?`,
    args: [nextLv, targetTileIndex],
  });

  const msg = `🌀 วาร์ปด่วนไปที่ "${targetDef.name}" พร้อมอัปเกรดเป็น ${getBuildingLevelLabel(nextLv)} ฟรี!`;
  await logTycoonEvent(db, me.userId, me.name, me.emoji, 'portal', msg);
  const snapshot = await getTycoonWorldSnapshot(db, nowMs);
  await broadcastTycoonRealtime('tycoon_sync', { actorId: userId, tileIndex: targetTileIndex, message: msg });
  return { snapshot, message: msg };
}

export async function resolveMiniGameArenaDuel(
  userId: number,
  sportKind: 'penalty' | 'volleyball',
  db: Client = turso,
  nowMs: number = Date.now()
): Promise<{ won: boolean; rivalName: string; deltaCoins: number; snapshot: TycoonWorldSnapshot; message: string }> {
  const pre = await getTycoonWorldSnapshot(db, nowMs);
  const me = pre.players.find((p) => p.userId === userId);
  if (!me) throw new TycoonActionError('ไม่พบผู้เล่น', 404);
  if (me.pendingAction !== 'minigame_duel') {
    throw new TycoonActionError('ต้องเดินตกช่องโคลอสเซียมโรม (ช่อง #20) ก่อนท้าดวล', 400);
  }

  const others = pre.players.filter((p) => p.userId !== userId && p.cash > 0);
  const rival = others.length > 0 ? others[Math.floor(Math.random() * others.length)] : null;

  const won = Math.random() < 0.58; // Slight attacker edge for landing on Mini-Game Arena!
  const sportLabel = sportKind === 'penalty' ? '⚽ ดวลจุดโทษ 1v1' : '🏐 วอลเลย์บอลชายหาด';

  let deltaCoins = TYCOON_MINIGAME_STAKE;
  if (won) {
    if (rival) {
      deltaCoins = Math.min(TYCOON_MINIGAME_STAKE, Math.max(300, rival.cash));
      await db.execute({
        sql: `UPDATE tycoon_players SET cash = MAX(0, cash - ?), updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [deltaCoins, rival.userId],
      });
    }
    await db.execute({
      sql: `UPDATE tycoon_players SET cash = cash + ?, pending_action = 'none', updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      args: [deltaCoins, userId],
    });
  } else {
    deltaCoins = Math.min(600, me.cash);
    await db.execute({
      sql: `UPDATE tycoon_players SET cash = MAX(0, cash - ?), pending_action = 'none', updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      args: [deltaCoins, userId],
    });
    if (rival && deltaCoins > 0) {
      await db.execute({
        sql: `UPDATE tycoon_players SET cash = cash + ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [deltaCoins, rival.userId],
      });
    }
  }

  const rivalName = rival ? rival.name : 'บอทแชมป์เปี้ยน';
  const msg = won
    ? `${sportLabel} ชนะ ${rivalName}! คว้าเงินเดิมพัน +${deltaCoins.toLocaleString()} Coins!`
    : `${sportLabel} พลาดท่าแพ้ ${rivalName} เสียเงินเดิมพัน -${deltaCoins.toLocaleString()} Coins!`;

  await logTycoonEvent(db, me.userId, me.name, me.emoji, 'minigame', msg);
  const snapshot = await getTycoonWorldSnapshot(db, nowMs);
  await broadcastTycoonRealtime('tycoon_sync', { actorId: userId, message: msg });
  return { won, rivalName, deltaCoins: won ? deltaCoins : -deltaCoins, snapshot, message: msg };
}

export async function useTycoonHeldCard(params: {
  userId: number;
  cardId: TycoonCardId;
  targetTileIndex?: number;
  db?: Client;
  nowMs?: number;
}): Promise<{ snapshot: TycoonWorldSnapshot; message: string }> {
  const db = params.db ?? turso;
  const nowMs = params.nowMs ?? Date.now();
  const pre = await getTycoonWorldSnapshot(db, nowMs);
  const me = pre.players.find((p) => p.userId === params.userId);
  if (!me) throw new TycoonActionError('ไม่พบผู้เล่น', 404);

  const cardIdx = me.heldCards.indexOf(params.cardId);
  if (cardIdx === -1) {
    throw new TycoonActionError('คุณไม่มีการ์ดใบนี้ในมือ', 400);
  }

  const nextCards = [...me.heldCards];
  nextCards.splice(cardIdx, 1);
  let msg = '';

  if (params.cardId === 'steal_rank1_15pct') {
    const target = pre.players.find((p) => p.userId !== me.userId && p.cash > 0) || null;
    if (!target) {
      await db.execute({
        sql: `UPDATE tycoon_players SET cash = cash + 1200, held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [JSON.stringify(nextCards), me.userId],
      });
      msg = `🦊 ใช้การ์ดฉกกระปุกแชมป์ รับโบนัสกองกลาง +1,200 Coins!`;
    } else {
      const stolen = Math.max(200, Math.round(target.cash * 0.15));
      await db.execute({
        sql: `UPDATE tycoon_players SET cash = MAX(0, cash - ?), updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [stolen, target.userId],
      });
      await db.execute({
        sql: `UPDATE tycoon_players SET cash = cash + ?, held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [stolen, JSON.stringify(nextCards), me.userId],
      });
      msg = `🦊 แสบสุดๆ! ขโมยเงิน 15% จาก ${target.name} ได้เงินสด +${stolen.toLocaleString()} Coins!`;
    }
  } else if (params.cardId === 'mud_downgrade') {
    const enemyTiles = pre.tiles.filter((t) => t.ownerId !== null && t.ownerId !== me.userId && t.buildingLevel > 0);
    if (enemyTiles.length === 0) {
      await db.execute({
        sql: `UPDATE tycoon_players SET cash = cash + 1000, held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [JSON.stringify(nextCards), me.userId],
      });
      msg = `💩 ยังไม่มีตึกเพื่อนให้ปาโคลน แปลงการ์ดเป็นทุน +1,000 Coins แทน!`;
    } else {
      const chosen =
        params.targetTileIndex !== undefined
          ? enemyTiles.find((t) => t.tileIndex === params.targetTileIndex) || enemyTiles[0]
          : enemyTiles[Math.floor(Math.random() * enemyTiles.length)];
      const victim = pre.players.find((p) => p.userId === chosen.ownerId);
      const tDef = TYCOON_BOARD_TILES[chosen.tileIndex];
      const nextLv = Math.max(0, chosen.buildingLevel - 1);
      await db.execute({
        sql: `UPDATE tycoon_tiles SET owner_id = ?, building_level = ?, is_festival = ?, updated_at = CURRENT_TIMESTAMP WHERE tile_index = ?`,
        args: [nextLv === 0 ? null : chosen.ownerId, nextLv, nextLv === 0 ? 0 : chosen.isFestival ? 1 : 0, chosen.tileIndex],
      });
      await db.execute({
        sql: `UPDATE tycoon_players SET held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [JSON.stringify(nextCards), me.userId],
      });
      msg = `💩 ปาโคลนถล่ม "${tDef.name}" ของ ${victim?.name || 'เพื่อน'} ลดระดับเหลือ ${getBuildingLevelLabel(nextLv)}!`;
    }
  } else if (params.cardId === 'host_festival') {
    const myTiles = pre.tiles.filter((t) => t.ownerId === me.userId && t.buildingLevel > 0);
    if (myTiles.length === 0) {
      await db.execute({
        sql: `UPDATE tycoon_players SET cash = cash + 1500, held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [JSON.stringify(nextCards), me.userId],
      });
      msg = `🎪 คุณยังไม่มีเมืองของตัวเอง รับเงินขวัญถุงเทศกาล +1,500 Coins แทน!`;
    } else {
      const target =
        params.targetTileIndex !== undefined
          ? myTiles.find((t) => t.tileIndex === params.targetTileIndex) || myTiles[0]
          : myTiles.find((t) => !t.isFestival) || myTiles[0];
      const tDef = TYCOON_BOARD_TILES[target.tileIndex];
      await db.execute({
        sql: `UPDATE tycoon_tiles SET is_festival = 1, updated_at = CURRENT_TIMESTAMP WHERE tile_index = ?`,
        args: [target.tileIndex],
      });
      await db.execute({
        sql: `UPDATE tycoon_players SET held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [JSON.stringify(nextCards), me.userId],
      });
      msg = `🎪 จัดงานเทศกาลสุดคึกคักที่ "${tDef.name}" ค่าผ่านทางพุ่งเป็น x2 เท่า!`;
    }
  } else if (params.cardId === 'vitamin_bonus') {
    await db.execute({
      sql: `UPDATE tycoon_players SET cash = cash + 1800, held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
      args: [JSON.stringify(nextCards), me.userId],
    });
    msg = `🥤 ดื่มเวย์โปรตีนอัดฉีด รับทุนสายสุขภาพ +1,800 Coins!`;
  } else {
    // shield_bail
    if (me.skipTurns > 0) {
      await db.execute({
        sql: `UPDATE tycoon_players SET skip_turns = 0, held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [JSON.stringify(nextCards), me.userId],
      });
      msg = `🚁 เรียกเฮลิคอปเตอร์บินหนีออกจากเกาะร้างฟรีทันที!`;
    } else {
      await db.execute({
        sql: `UPDATE tycoon_players SET bonus_rolls = bonus_rolls + 1, held_cards = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
        args: [JSON.stringify(nextCards), me.userId],
      });
      msg = `🚁 ใช้ตั๋วเฮลิคอปเตอร์เสริมพลัง รับสิทธิ์ทอยฟรีเพิ่ม +1 ครั้ง!`;
    }
  }

  await logTycoonEvent(db, me.userId, me.name, me.emoji, 'card', msg);
  const snapshot = await getTycoonWorldSnapshot(db, nowMs);
  await broadcastTycoonRealtime('tycoon_sync', { actorId: me.userId, message: msg });
  return { snapshot, message: msg };
}
