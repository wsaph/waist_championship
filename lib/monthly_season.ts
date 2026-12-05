import type { Client } from '@libsql/client';
import { turso } from '@/lib/turso_client';
import {
  DEFAULT_MONTHLY_STEP_TARGET,
  LEGACY_DEFAULT_SEASON_NAME,
  buildMonthlySeasonName,
  getBangkokIsoDate,
  getBangkokMonthKey,
  getMonthEndDate,
  parseMonthKey,
  type AllTimeStepLeader,
  type MonthlyRankingEntry,
  type MonthlySeasonHistoryItem,
} from '@/lib/monthly_season_helpers';

export type {
  AllTimeStepLeader,
  MonthlyRankingEntry,
  MonthlySeasonHistoryItem,
};

export interface ActiveMonthlySeason {
  id: number;
  name: string;
  endDate: string;
  stepTarget: number;
  monthKey: string;
  isActive: boolean;
  rolledOver: boolean;
}

interface VerifiedMonthCacheEntry {
  monthKey: string;
  season: ActiveMonthlySeason;
}

// Per-client fast-path cache so hot read endpoints (`GET /api/weights`) incur 0 extra queries within the same Bangkok month.
const verifiedMonthByClient = new WeakMap<object, VerifiedMonthCacheEntry>();

export function invalidateMonthlySeasonCache(db: Client = turso): void {
  verifiedMonthByClient.delete(db as unknown as object);
}

function normalizeStepTarget(raw: unknown): number {
  const num = Math.round(Number(raw || DEFAULT_MONTHLY_STEP_TARGET));
  if (!Number.isFinite(num) || num < 1000) return DEFAULT_MONTHLY_STEP_TARGET;
  return Math.min(10000000, num);
}

function isMissingMonthKeyColumnError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || '').toLowerCase();
  return (
    msg.includes('no such column') &&
    (msg.includes('month_key') || msg.includes('end_date'))
  );
}

async function carryOverSideGoals(
  db: Client,
  fromSeasonId: number,
  toSeasonId: number
): Promise<void> {
  if (!fromSeasonId || !toSeasonId || fromSeasonId === toSeasonId) return;
  await db.execute({
    sql: `
      INSERT OR IGNORE INTO season_entries (
        season_id, user_id, goal_type, start_val, current_val, target_val, step_count
      )
      SELECT
        ?, user_id, goal_type, start_val, current_val, target_val, 0
      FROM season_entries
      WHERE season_id = ?
    `,
    args: [toSeasonId, fromSeasonId],
  });
}

async function activateSeasonAtomically(db: Client, targetSeasonId: number): Promise<void> {
  await db.execute({
    sql: `UPDATE seasons SET is_active = CASE WHEN id = ? THEN 1 ELSE 0 END`,
    args: [targetSeasonId],
  });
}

/**
 * Ensures the active Step Challenge season matches the current Asia/Bangkok calendar month (`YYYY-MM`).
 *
 * Behavior:
 * - Resets automatically at 00:00:00 Asia/Bangkok on the 1st of every month by creating a new monthly season row,
 *   carrying over every player's side goal (`goal_type`, `start_val`, `current_val`, `target_val`) with `step_count = 0`,
 *   inheriting `step_target`, and keeping all prior months intact in `seasons` / `season_entries` / `step_logs`.
 * - Adopts an existing legacy unkeyed active season (`month_key = ''`) into the current month when still in-period,
 *   so mid-month upgrades preserve live progress without wiping players' current month steps.
 * - Safe under concurrent requests via `UNIQUE` partial index on `seasons(month_key)` + `INSERT OR IGNORE`.
 * - Zero extra DB queries on warm requests within the same month when `nowMs` is omitted.
 */
export async function ensureCurrentMonthlySeason(
  db: Client = turso,
  nowMs?: number
): Promise<ActiveMonthlySeason> {
  const effectiveNowMs = nowMs ?? Date.now();
  const useCache = nowMs === undefined;
  const currentMonthKey = getBangkokMonthKey(effectiveNowMs);
  const currentIsoDate = getBangkokIsoDate(effectiveNowMs);
  const currentMonthEndDate = getMonthEndDate(currentMonthKey);

  if (useCache) {
    const cached = verifiedMonthByClient.get(db as unknown as object);
    if (cached && cached.monthKey === currentMonthKey) {
      return cached.season;
    }
  }

  // 1) Fast DB check: does a season for the current Bangkok month already exist?
  let currentMonthRow: Record<string, unknown> | null = null;
  try {
    const res = await db.execute({
      sql: `SELECT id, name, end_date, step_target, month_key, is_active FROM seasons WHERE month_key = ? LIMIT 1`,
      args: [currentMonthKey],
    });
    currentMonthRow = res.rows.length > 0 ? (res.rows[0] as Record<string, unknown>) : null;
  } catch (err) {
    // Backwards-compatible fallback for minimal test fixtures that create `seasons` without `month_key`
    if (isMissingMonthKeyColumnError(err)) {
      const legacyRes = await db.execute(
        `SELECT id, name, step_target, is_active FROM seasons WHERE is_active = 1 ORDER BY id DESC LIMIT 1`
      );
      if (legacyRes.rows.length > 0) {
        const r = legacyRes.rows[0];
        return {
          id: Number(r.id),
          name: String(r.name || ''),
          endDate: currentMonthEndDate,
          stepTarget: normalizeStepTarget(r.step_target),
          monthKey: currentMonthKey,
          isActive: Number(r.is_active ?? 1) === 1,
          rolledOver: false,
        };
      }
      return {
        id: 1,
        name: buildMonthlySeasonName(currentMonthKey),
        endDate: currentMonthEndDate,
        stepTarget: DEFAULT_MONTHLY_STEP_TARGET,
        monthKey: currentMonthKey,
        isActive: true,
        rolledOver: false,
      };
    }
    throw err;
  }

  if (currentMonthRow) {
    const targetId = Number(currentMonthRow.id);
    const alreadyActive = Number(currentMonthRow.is_active) === 1;
    let rolledOver = false;

    if (!alreadyActive) {
      // Complete an in-flight rollover started by a concurrent request (idempotent)
      const prevActiveRes = await db.execute({
        sql: `SELECT id FROM seasons WHERE is_active = 1 AND id != ? ORDER BY id DESC LIMIT 1`,
        args: [targetId],
      });
      if (prevActiveRes.rows.length > 0) {
        await carryOverSideGoals(db, Number(prevActiveRes.rows[0].id), targetId);
      }
      await activateSeasonAtomically(db, targetId);
      rolledOver = true;
    }

    const resolved: ActiveMonthlySeason = {
      id: targetId,
      name: String(currentMonthRow.name || buildMonthlySeasonName(currentMonthKey)),
      endDate: String(currentMonthRow.end_date || currentMonthEndDate),
      stepTarget: normalizeStepTarget(currentMonthRow.step_target),
      monthKey: currentMonthKey,
      isActive: true,
      rolledOver,
    };
    if (useCache) {
      verifiedMonthByClient.set(db as unknown as object, {
        monthKey: currentMonthKey,
        season: resolved,
      });
    }
    return resolved;
  }

  // 2) No season for `currentMonthKey` yet — inspect the currently active season (or latest season)
  const activeRes = await db.execute(
    `SELECT id, name, end_date, step_target, month_key, is_active FROM seasons WHERE is_active = 1 ORDER BY id DESC LIMIT 1`
  );
  const prevRow =
    activeRes.rows.length > 0 ? (activeRes.rows[0] as Record<string, unknown>) : null;

  if (prevRow) {
    const prevId = Number(prevRow.id);
    const prevName = String(prevRow.name || '');
    const prevEndDate = String(prevRow.end_date || '').trim();
    const prevTarget = normalizeStepTarget(prevRow.step_target);
    const prevMonthKey = String(prevRow.month_key || '').trim();

    // Case A: Legacy unkeyed active season (`month_key = ''`)
    if (!prevMonthKey) {
      const legacyExpired =
        /^\d{4}-\d{2}-\d{2}$/.test(prevEndDate) && prevEndDate < currentIsoDate;

      if (!legacyExpired) {
        // Still within period: adopt existing season as current Bangkok month without wiping steps!
        const adoptedName =
          !prevName || prevName === LEGACY_DEFAULT_SEASON_NAME
            ? buildMonthlySeasonName(currentMonthKey)
            : prevName;
        try {
          await db.execute({
            sql: `
              UPDATE seasons
              SET name = ?, end_date = ?, month_key = ?, is_active = 1
              WHERE id = ? AND (month_key IS NULL OR month_key = '')
            `,
            args: [adoptedName, currentMonthEndDate, currentMonthKey, prevId],
          });
        } catch {
          // Concurrent caller already claimed `currentMonthKey` — re-read below
        }

        const reread = await db.execute({
          sql: `SELECT id, name, end_date, step_target, month_key FROM seasons WHERE month_key = ? LIMIT 1`,
          args: [currentMonthKey],
        });
        if (reread.rows.length > 0) {
          const r = reread.rows[0];
          const resolved: ActiveMonthlySeason = {
            id: Number(r.id),
            name: String(r.name || adoptedName),
            endDate: String(r.end_date || currentMonthEndDate),
            stepTarget: normalizeStepTarget(r.step_target),
            monthKey: currentMonthKey,
            isActive: true,
            rolledOver: false,
          };
          if (useCache) {
            verifiedMonthByClient.set(db as unknown as object, {
              monthKey: currentMonthKey,
              season: resolved,
            });
          }
          return resolved;
        }
      } else {
        // Legacy season's end_date already passed: stamp its historical month_key before rolling over
        const historicalKey = prevEndDate.slice(0, 7);
        if (parseMonthKey(historicalKey) && historicalKey < currentMonthKey) {
          try {
            await db.execute({
              sql: `UPDATE seasons SET month_key = ? WHERE id = ? AND (month_key IS NULL OR month_key = '')`,
              args: [historicalKey, prevId],
            });
          } catch {
            // Non-fatal if another season already owns `historicalKey`
          }
        }
      }
    } else if (parseMonthKey(prevMonthKey) && prevMonthKey > currentMonthKey) {
      // Never roll backwards if server clock lags behind an already-created future monthly season
      const resolved: ActiveMonthlySeason = {
        id: prevId,
        name: prevName,
        endDate: prevEndDate || getMonthEndDate(prevMonthKey),
        stepTarget: prevTarget,
        monthKey: prevMonthKey,
        isActive: true,
        rolledOver: false,
      };
      return resolved;
    }

    // Case B: Roll over from `prevId` into brand-new monthly season for `currentMonthKey`
    const nextName = buildMonthlySeasonName(currentMonthKey);
    await db.execute({
      sql: `
        INSERT OR IGNORE INTO seasons (name, end_date, step_target, month_key, is_active)
        VALUES (?, ?, ?, ?, 0)
      `,
      args: [nextName, currentMonthEndDate, prevTarget, currentMonthKey],
    });

    const newSeasonRes = await db.execute({
      sql: `SELECT id, name, end_date, step_target, month_key FROM seasons WHERE month_key = ? LIMIT 1`,
      args: [currentMonthKey],
    });
    const newRow = newSeasonRes.rows[0];
    const newSeasonId = Number(newRow.id);

    // Preserve every player's weight/waist side goal while resetting step_count = 0
    await carryOverSideGoals(db, prevId, newSeasonId);
    await activateSeasonAtomically(db, newSeasonId);

    const resolved: ActiveMonthlySeason = {
      id: newSeasonId,
      name: String(newRow.name || nextName),
      endDate: String(newRow.end_date || currentMonthEndDate),
      stepTarget: normalizeStepTarget(newRow.step_target),
      monthKey: currentMonthKey,
      isActive: true,
      rolledOver: true,
    };
    if (useCache) {
      verifiedMonthByClient.set(db as unknown as object, {
        monthKey: currentMonthKey,
        season: resolved,
      });
    }
    return resolved;
  }

  // Case C: `seasons` table is completely empty — create the initial monthly season
  const initName = buildMonthlySeasonName(currentMonthKey);
  await db.execute({
    sql: `
      INSERT OR IGNORE INTO seasons (name, end_date, step_target, month_key, is_active)
      VALUES (?, ?, ?, ?, 1)
    `,
    args: [initName, currentMonthEndDate, DEFAULT_MONTHLY_STEP_TARGET, currentMonthKey],
  });

  const initRes = await db.execute({
    sql: `SELECT id, name, end_date, step_target, month_key FROM seasons WHERE month_key = ? LIMIT 1`,
    args: [currentMonthKey],
  });
  const initRow = initRes.rows[0];
  const initId = Number(initRow?.id ?? 1);
  await activateSeasonAtomically(db, initId);

  const resolved: ActiveMonthlySeason = {
    id: initId,
    name: String(initRow?.name || initName),
    endDate: String(initRow?.end_date || currentMonthEndDate),
    stepTarget: normalizeStepTarget(initRow?.step_target),
    monthKey: currentMonthKey,
    isActive: true,
    rolledOver: false,
  };
  if (useCache) {
    verifiedMonthByClient.set(db as unknown as object, {
      monthKey: currentMonthKey,
      season: resolved,
    });
  }
  return resolved;
}

/**
 * Fetches archived & active monthly Step Challenge summaries plus All-Time leaders across all months.
 */
export async function getMonthlyHallOfFame(
  db: Client = turso,
  nowMs?: number
): Promise<{
  activeSeason: ActiveMonthlySeason;
  months: MonthlySeasonHistoryItem[];
  allTimeLeaders: AllTimeStepLeader[];
}> {
  const activeSeason = await ensureCurrentMonthlySeason(db, nowMs);

  const [seasonsRes, entriesRes, allTimeRes] = await db.batch(
    [
      `SELECT id, name, end_date, step_target, month_key, is_active FROM seasons ORDER BY CASE WHEN month_key != '' THEN month_key ELSE printf('%07d', id) END DESC, id DESC`,
      `
        SELECT
          se.season_id,
          se.user_id,
          se.step_count,
          u.name,
          u.avatar_emoji,
          u.color_hex
        FROM season_entries se
        INNER JOIN users u ON u.id = se.user_id
        WHERE se.step_count > 0
        ORDER BY se.season_id DESC, se.step_count DESC, u.id ASC
      `,
      `
        SELECT
          u.id AS user_id,
          u.name,
          u.avatar_emoji,
          u.color_hex,
          COALESCE(SUM(se.step_count), 0) AS total_steps,
          COALESCE(MAX(se.step_count), 0) AS best_month_steps,
          SUM(CASE WHEN se.step_count >= COALESCE(s.step_target, 300000) THEN 1 ELSE 0 END) AS months_completed,
          SUM(CASE WHEN se.step_count > 0 THEN 1 ELSE 0 END) AS active_months
        FROM season_entries se
        INNER JOIN users u ON u.id = se.user_id
        INNER JOIN seasons s ON s.id = se.season_id
        GROUP BY u.id, u.name, u.avatar_emoji, u.color_hex
        HAVING COALESCE(SUM(se.step_count), 0) > 0
        ORDER BY total_steps DESC, months_completed DESC, u.id ASC
        LIMIT 15
      `,
    ],
    'read'
  );

  const entriesBySeason = new Map<
    number,
    Array<{
      userId: number;
      name: string;
      emoji: string;
      colorHex: string;
      stepCount: number;
    }>
  >();
  for (const r of entriesRes.rows) {
    const sid = Number(r.season_id);
    const list = entriesBySeason.get(sid) || [];
    list.push({
      userId: Number(r.user_id),
      name: String(r.name || 'ผู้กล้า'),
      emoji: String(r.avatar_emoji || '👟'),
      colorHex: String(r.color_hex || '#34d399'),
      stepCount: Math.max(0, Number(r.step_count ?? 0)),
    });
    entriesBySeason.set(sid, list);
  }

  const months: MonthlySeasonHistoryItem[] = seasonsRes.rows.map((s) => {
    const sid = Number(s.id);
    const stepTarget = normalizeStepTarget(s.step_target);
    const rows = entriesBySeason.get(sid) || [];
    let totalSteps = 0;
    let finisherCount = 0;
    for (const row of rows) {
      totalSteps += row.stepCount;
      if (row.stepCount >= stepTarget) finisherCount++;
    }
    const topRankings: MonthlyRankingEntry[] = rows.slice(0, 10).map((row) => ({
      userId: row.userId,
      name: row.name,
      emoji: row.emoji,
      colorHex: row.colorHex,
      stepCount: row.stepCount,
      progressPct: Math.round((row.stepCount / Math.max(1, stepTarget)) * 1000) / 10,
      reachedTarget: row.stepCount >= stepTarget,
    }));

    return {
      id: sid,
      name: String(s.name || ''),
      monthKey: String(s.month_key || ''),
      endDate: String(s.end_date || ''),
      stepTarget,
      isActive: Number(s.is_active) === 1,
      totalSteps,
      participantCount: rows.length,
      finisherCount,
      topRankings,
    };
  });

  const allTimeLeaders: AllTimeStepLeader[] = allTimeRes.rows.map((r) => ({
    userId: Number(r.user_id),
    name: String(r.name || 'ผู้กล้า'),
    emoji: String(r.avatar_emoji || '👟'),
    colorHex: String(r.color_hex || '#34d399'),
    totalSteps: Math.max(0, Number(r.total_steps ?? 0)),
    bestMonthSteps: Math.max(0, Number(r.best_month_steps ?? 0)),
    monthsCompleted: Math.max(0, Number(r.months_completed ?? 0)),
    activeMonths: Math.max(0, Number(r.active_months ?? 0)),
  }));

  return {
    activeSeason,
    months,
    allTimeLeaders,
  };
}
