import { randomUUID } from 'node:crypto';
import type { Client } from '@libsql/client';
import {
  DEFAULT_SPECIAL_CAT_PUPPET_STATE,
  SPECIAL_CAT_COIN_AMOUNT,
  SPECIAL_CAT_COIN_COOLDOWN_MS,
  SPECIAL_CAT_COIN_MAX_ACTIVE,
  SPECIAL_CAT_COIN_TTL_MS,
  sanitizeSpecialCatPuppetState,
  type SpecialCatDroppedCoin,
  type SpecialCatPuppetState,
} from '@/lib/special_phatze_cat';

export const SPECIAL_CAT_STATE_TABLE_DDL = `
  CREATE TABLE IF NOT EXISTS special_cat_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    speech_id INTEGER NOT NULL DEFAULT 0,
    speech_text TEXT NOT NULL DEFAULT '',
    speech_expires_at INTEGER NOT NULL DEFAULT 0,
    speak_aloud INTEGER NOT NULL DEFAULT 0,
    forced_action TEXT NOT NULL DEFAULT '',
    forced_action_until INTEGER NOT NULL DEFAULT 0,
    target_mode TEXT NOT NULL DEFAULT 'auto',
    target_user_id INTEGER DEFAULT NULL,
    schedule_override TEXT NOT NULL DEFAULT 'force_on',
    sabotage_mode TEXT NOT NULL DEFAULT 'playful',
    coin_scatter_enabled INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL DEFAULT 0
  )
`;

export const SPECIAL_CAT_COINS_TABLE_DDL = `
  CREATE TABLE IF NOT EXISTS special_cat_coins (
    token TEXT PRIMARY KEY,
    owner_user_id INTEGER NOT NULL,
    owner_name TEXT NOT NULL DEFAULT 'Phat',
    amount INTEGER NOT NULL DEFAULT 1,
    from_x REAL NOT NULL,
    from_z REAL NOT NULL,
    x REAL NOT NULL,
    z REAL NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    claimed_by INTEGER DEFAULT NULL,
    claimed_at INTEGER DEFAULT NULL
  )
`;

const ensuredClients = new WeakSet<Client>();

export async function ensureSpecialCatSchema(client: Client): Promise<void> {
  if (ensuredClients.has(client)) return;
  await client.batch(
    [
      SPECIAL_CAT_STATE_TABLE_DDL,
      SPECIAL_CAT_COINS_TABLE_DDL,
      `CREATE INDEX IF NOT EXISTS idx_special_cat_coins_active ON special_cat_coins(claimed_by, expires_at)`,
      `INSERT OR IGNORE INTO special_cat_state (id) VALUES (1)`,
    ],
    'write'
  );
  // Idempotent migration if `special_cat_state` existed before `coin_scatter_enabled` was added
  try {
    await client.execute(
      `ALTER TABLE special_cat_state ADD COLUMN coin_scatter_enabled INTEGER NOT NULL DEFAULT 1`
    );
  } catch {
    // Column already exists
  }
  ensuredClients.add(client);
}

export async function readSpecialCatState(client: Client): Promise<SpecialCatPuppetState> {
  await ensureSpecialCatSchema(client);
  const res = await client.execute(`SELECT * FROM special_cat_state WHERE id = 1 LIMIT 1`);
  if (res.rows.length === 0) {
    return { ...DEFAULT_SPECIAL_CAT_PUPPET_STATE };
  }
  const r = res.rows[0];
  return sanitizeSpecialCatPuppetState({
    speechId: r.speech_id,
    speechText: r.speech_text,
    speechExpiresAt: r.speech_expires_at,
    speakAloud: Number(r.speak_aloud ?? 0) === 1,
    forcedAction: r.forced_action,
    forcedActionUntil: r.forced_action_until,
    targetMode: r.target_mode,
    targetUserId: r.target_user_id,
    scheduleOverride: r.schedule_override,
    sabotageMode: r.sabotage_mode,
    coinScatterEnabled:
      r.coin_scatter_enabled === undefined ? true : Number(r.coin_scatter_enabled) === 1,
    updatedAt: r.updated_at,
  });
}

export async function writeSpecialCatState(
  client: Client,
  nextState: SpecialCatPuppetState
): Promise<SpecialCatPuppetState> {
  await ensureSpecialCatSchema(client);
  const clean = sanitizeSpecialCatPuppetState(nextState);
  await client.execute({
    sql: `
      INSERT INTO special_cat_state (
        id, speech_id, speech_text, speech_expires_at, speak_aloud,
        forced_action, forced_action_until, target_mode, target_user_id,
        schedule_override, sabotage_mode, coin_scatter_enabled, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        speech_id = excluded.speech_id,
        speech_text = excluded.speech_text,
        speech_expires_at = excluded.speech_expires_at,
        speak_aloud = excluded.speak_aloud,
        forced_action = excluded.forced_action,
        forced_action_until = excluded.forced_action_until,
        target_mode = excluded.target_mode,
        target_user_id = excluded.target_user_id,
        schedule_override = excluded.schedule_override,
        sabotage_mode = excluded.sabotage_mode,
        coin_scatter_enabled = excluded.coin_scatter_enabled,
        updated_at = excluded.updated_at
    `,
    args: [
      clean.speechId,
      clean.speechText,
      clean.speechExpiresAt,
      clean.speakAloud ? 1 : 0,
      clean.forcedAction,
      clean.forcedActionUntil,
      clean.targetMode,
      clean.targetUserId,
      clean.scheduleOverride,
      clean.sabotageMode,
      clean.coinScatterEnabled ? 1 : 0,
      clean.updatedAt,
    ],
  });
  return clean;
}

export async function listActiveSpecialCatCoins(
  client: Client,
  nowMs: number = Date.now()
): Promise<SpecialCatDroppedCoin[]> {
  await ensureSpecialCatSchema(client);
  const res = await client.execute({
    sql: `
      SELECT token, owner_user_id, owner_name, amount, from_x, from_z, x, z, created_at, expires_at
      FROM special_cat_coins
      WHERE claimed_by IS NULL AND expires_at > ?
      ORDER BY created_at DESC
      LIMIT ?
    `,
    args: [nowMs, SPECIAL_CAT_COIN_MAX_ACTIVE],
  });
  return res.rows.map((r) => ({
    token: String(r.token),
    ownerUserId: Number(r.owner_user_id),
    ownerName: String(r.owner_name ?? 'Phat'),
    amount: Math.max(1, Number(r.amount ?? SPECIAL_CAT_COIN_AMOUNT)),
    fromX: Number(r.from_x ?? 0),
    fromZ: Number(r.from_z ?? 0),
    x: Number(r.x ?? 0),
    z: Number(r.z ?? 0),
    createdAt: Number(r.created_at ?? nowMs),
    expiresAt: Number(r.expires_at ?? nowMs + SPECIAL_CAT_COIN_TTL_MS),
  }));
}

export type DropSpecialCatCoinResult =
  | { ok: true; coin: SpecialCatDroppedCoin; ownerPoints: number; activeCount: number }
  | { ok: false; reason: 'cooldown' | 'max_active' | 'out_of_coins' };

export async function dropSpecialCatCoinAtomic(
  client: Client,
  params: {
    ownerUserId: number;
    ownerName: string;
    fromX: number;
    fromZ: number;
    x: number;
    z: number;
    nowMs?: number;
    skipCooldown?: boolean;
  }
): Promise<DropSpecialCatCoinResult> {
  await ensureSpecialCatSchema(client);
  const nowMs = params.nowMs ?? Date.now();
  const amount = SPECIAL_CAT_COIN_AMOUNT;

  // Check active count & anti-spam cooldown for this owner (even if previous coin was claimed immediately)
  const statsRes = await client.execute({
    sql: `
      SELECT
        COALESCE(SUM(CASE WHEN claimed_by IS NULL AND expires_at > ? THEN 1 ELSE 0 END), 0) AS active_count,
        COALESCE(MAX(created_at), 0) AS last_created_at
      FROM special_cat_coins
      WHERE owner_user_id = ?
    `,
    args: [nowMs, params.ownerUserId],
  });
  const activeCount = Number(statsRes.rows[0]?.active_count ?? 0);
  const lastCreatedAt = Number(statsRes.rows[0]?.last_created_at ?? 0);
  if (!params.skipCooldown && nowMs - lastCreatedAt < SPECIAL_CAT_COIN_COOLDOWN_MS) {
    return { ok: false, reason: 'cooldown' };
  }
  if (activeCount >= SPECIAL_CAT_COIN_MAX_ACTIVE) {
    return { ok: false, reason: 'max_active' };
  }

  // Atomic conditional deduction so owner's balance can NEVER drop below 0
  const deductRes = await client.execute({
    sql: `UPDATE users SET points = points - ? WHERE id = ? AND points >= ?`,
    args: [amount, params.ownerUserId, amount],
  });
  if (Number(deductRes.rowsAffected ?? 0) === 0) {
    return { ok: false, reason: 'out_of_coins' };
  }

  const token = `sc_${nowMs}_${randomUUID().slice(0, 8)}`;
  const expiresAt = nowMs + SPECIAL_CAT_COIN_TTL_MS;
  const fromX = Math.round(params.fromX * 100) / 100;
  const fromZ = Math.round(params.fromZ * 100) / 100;
  const x = Math.round(params.x * 100) / 100;
  const z = Math.round(params.z * 100) / 100;

  await client.execute({
    sql: `
      INSERT INTO special_cat_coins (
        token, owner_user_id, owner_name, amount, from_x, from_z, x, z, created_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [token, params.ownerUserId, params.ownerName, amount, fromX, fromZ, x, z, nowMs, expiresAt],
  });

  const balRes = await client.execute({
    sql: `SELECT points FROM users WHERE id = ? LIMIT 1`,
    args: [params.ownerUserId],
  });
  const ownerPoints = Math.max(0, Number(balRes.rows[0]?.points ?? 0));

  return {
    ok: true,
    ownerPoints,
    activeCount: activeCount + 1,
    coin: {
      token,
      ownerUserId: params.ownerUserId,
      ownerName: params.ownerName,
      amount,
      fromX,
      fromZ,
      x,
      z,
      createdAt: nowMs,
      expiresAt,
    },
  };
}

export type ClaimSpecialCatCoinResult =
  | {
      ok: true;
      token: string;
      earned: number;
      points: number;
      winnerName: string;
      winnerEmoji: string;
    }
  | { ok: false; reason: 'already_taken' | 'not_found' };

/**
 * Atomic claim for any logged-in player (including the owner — stealth mode!).
 * Guarantees at most one winner per dropped coin token.
 */
export async function claimSpecialCatCoinAtomic(
  client: Client,
  params: {
    token: string;
    claimerUserId: number;
    nowMs?: number;
  }
): Promise<ClaimSpecialCatCoinResult> {
  await ensureSpecialCatSchema(client);
  const nowMs = params.nowMs ?? Date.now();
  const cleanToken = String(params.token || '').trim();
  if (!cleanToken) return { ok: false, reason: 'not_found' };

  const existingRes = await client.execute({
    sql: `SELECT amount, claimed_by, expires_at FROM special_cat_coins WHERE token = ? LIMIT 1`,
    args: [cleanToken],
  });
  if (existingRes.rows.length === 0) {
    return { ok: false, reason: 'not_found' };
  }
  const amount = Math.max(1, Number(existingRes.rows[0]?.amount ?? SPECIAL_CAT_COIN_AMOUNT));

  const claimRes = await client.execute({
    sql: `
      UPDATE special_cat_coins
      SET claimed_by = ?, claimed_at = ?
      WHERE token = ? AND claimed_by IS NULL AND expires_at > ?
    `,
    args: [params.claimerUserId, nowMs, cleanToken, nowMs],
  });
  if (Number(claimRes.rowsAffected ?? 0) === 0) {
    return { ok: false, reason: 'already_taken' };
  }

  await client.execute({
    sql: `UPDATE users SET points = points + ? WHERE id = ?`,
    args: [amount, params.claimerUserId],
  });

  const userRes = await client.execute({
    sql: `SELECT name, avatar_emoji, points FROM users WHERE id = ? LIMIT 1`,
    args: [params.claimerUserId],
  });
  const u = userRes.rows[0];
  return {
    ok: true,
    token: cleanToken,
    earned: amount,
    points: Math.max(0, Number(u?.points ?? amount)),
    winnerName: String(u?.name ?? 'ผู้เล่น'),
    winnerEmoji: String(u?.avatar_emoji ?? '🪙'),
  };
}
