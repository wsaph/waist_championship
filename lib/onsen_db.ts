import { turso } from '@/lib/turso_client';
import { getBangkok7AmDayKey } from '@/lib/spectator_activities';
import {
  CAPYBARA_YUZU_QUOTES,
  ONSEN_BATH_BOMB_DURATION_MS,
  ONSEN_DAILY_BASE_COINS,
  ONSEN_DAILY_FREEZE_BONUS_COINS,
  ONSEN_DETOX_TEMPT_RELIEF,
  ONSEN_EGG_DAILY_LIMIT,
  ONSEN_YUZU_DAILY_LIMIT,
  ONSEN_YUZU_REWARD_COINS,
  evaluateOnsenEggBoil,
  getActiveBathBombState,
  resolveBathBombDef,
  type OnsenBathBombId,
  type OnsenBathBombState,
  type OnsenUserDailyStatus,
} from '@/lib/onsen_catalog';

export async function getOnsenPublicStatus(
  userId?: number | null,
  nowMs: number = Date.now()
): Promise<{
  bathBomb: OnsenBathBombState;
  daily: OnsenUserDailyStatus;
}> {
  const dayKey = getBangkok7AmDayKey();

  const stateRes = await turso.execute(
    `SELECT formula_id, actor_user_id, actor_name, actor_emoji, expires_at_ms FROM onsen_state WHERE id = 1 LIMIT 1`
  );
  const row = stateRes.rows[0];
  const rawBomb: OnsenBathBombState | null = row
    ? {
        formulaId: resolveBathBombDef(String(row.formula_id ?? 'default')).id,
        actorUserId: row.actor_user_id != null ? Number(row.actor_user_id) : null,
        actorName: String(row.actor_name ?? ''),
        actorEmoji: String(row.actor_emoji ?? '♨️'),
        expiresAtMs: Number(row.expires_at_ms ?? 0),
      }
    : null;
  const bathBomb = getActiveBathBombState(rawBomb, nowMs);

  let soakClaimed = false;
  let eggRewardCount = 0;
  let yuzuRewardCount = 0;

  if (userId && userId > 0) {
    const dailyRes = await turso.execute({
      sql: `
        SELECT soak_claimed, egg_reward_count, yuzu_reward_count
        FROM onsen_daily_logs
        WHERE user_id = ? AND day_key = ?
        LIMIT 1
      `,
      args: [userId, dayKey],
    });
    if (dailyRes.rows.length > 0) {
      soakClaimed = Number(dailyRes.rows[0].soak_claimed ?? 0) > 0;
      eggRewardCount = Number(dailyRes.rows[0].egg_reward_count ?? 0);
      yuzuRewardCount = Number(dailyRes.rows[0].yuzu_reward_count ?? 0);
    }
  }

  return {
    bathBomb,
    daily: {
      dayKey,
      soakClaimed,
      eggRewardCount,
      eggDailyLimit: ONSEN_EGG_DAILY_LIMIT,
      yuzuRewardCount,
      yuzuDailyLimit: ONSEN_YUZU_DAILY_LIMIT,
    },
  };
}

export async function claimDailyOnsenSoak(
  userId: number,
  hokkaidoTempC?: number | null
): Promise<{
  alreadyClaimed: boolean;
  coinsEarned: number;
  freezeBonus: number;
  detoxRemoved: number;
  points: number;
  cheerCount: number;
  temptCount: number;
  netPower: number;
  dayKey: string;
}> {
  const dayKey = getBangkok7AmDayKey();
  const userRes = await turso.execute({
    sql: `SELECT id, points FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  if (userRes.rows.length === 0) {
    throw new Error('USER_NOT_FOUND');
  }
  const currentPoints = Number(userRes.rows[0].points ?? 100);

  const existingRes = await turso.execute({
    sql: `SELECT soak_claimed FROM onsen_daily_logs WHERE user_id = ? AND day_key = ? LIMIT 1`,
    args: [userId, dayKey],
  });
  const alreadyClaimed =
    existingRes.rows.length > 0 && Number(existingRes.rows[0].soak_claimed ?? 0) > 0;

  const readPowerCounts = async () => {
    const pRes = await turso.execute({
      sql: `
        SELECT kind, COUNT(*) AS cnt
        FROM interactions
        WHERE target_user_id = ? AND date(created_at) = date('now')
        GROUP BY kind
      `,
      args: [userId],
    });
    let cheerCount = 0;
    let temptCount = 0;
    for (const r of pRes.rows) {
      if (r.kind === 'tempt') temptCount = Number(r.cnt ?? 0);
      else cheerCount = Number(r.cnt ?? 0);
    }
    return { cheerCount, temptCount, netPower: cheerCount - temptCount };
  };

  if (alreadyClaimed) {
    const counts = await readPowerCounts();
    return {
      alreadyClaimed: true,
      coinsEarned: 0,
      freezeBonus: 0,
      detoxRemoved: 0,
      points: currentPoints,
      ...counts,
      dayKey,
    };
  }

  const isFreezing =
    typeof hokkaidoTempC === 'number' && Number.isFinite(hokkaidoTempC) && hokkaidoTempC <= 0;
  const freezeBonus = isFreezing ? ONSEN_DAILY_FREEZE_BONUS_COINS : 0;
  const coinsEarned = ONSEN_DAILY_BASE_COINS + freezeBonus;

  // Claim atomically via UPSERT
  await turso.execute({
    sql: `
      INSERT INTO onsen_daily_logs (user_id, day_key, soak_claimed, updated_at)
      VALUES (?, ?, 1, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, day_key) DO UPDATE SET
        soak_claimed = 1,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [userId, dayKey],
  });

  const nextPoints = currentPoints + coinsEarned;
  await turso.execute({
    sql: `UPDATE users SET points = ? WHERE id = ?`,
    args: [nextPoints, userId],
  });

  // Sauna Detox: remove up to ONSEN_DETOX_TEMPT_RELIEF of today's 'tempt' interactions to relieve Food Coma / Kabigon!
  let detoxRemoved = 0;
  const temptRows = await turso.execute({
    sql: `
      SELECT id FROM interactions
      WHERE target_user_id = ? AND kind = 'tempt' AND date(created_at) = date('now')
      ORDER BY id DESC
      LIMIT ?
    `,
    args: [userId, ONSEN_DETOX_TEMPT_RELIEF],
  });
  if (temptRows.rows.length > 0) {
    const ids = temptRows.rows.map((r) => Number(r.id)).filter((id) => id > 0);
    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(', ');
      const delRes = await turso.execute({
        sql: `DELETE FROM interactions WHERE id IN (${placeholders})`,
        args: ids,
      });
      detoxRemoved = Number(delRes.rowsAffected ?? ids.length);
    }
  }

  const counts = await readPowerCounts();

  return {
    alreadyClaimed: false,
    coinsEarned,
    freezeBonus,
    detoxRemoved,
    points: nextPoints,
    ...counts,
    dayKey,
  };
}

export async function activateOnsenBathBomb(
  userId: number,
  formulaId: OnsenBathBombId,
  nowMs: number = Date.now()
): Promise<{
  points: number;
  bathBomb: OnsenBathBombState;
  cost: number;
}> {
  const def = resolveBathBombDef(formulaId);
  if (def.id === 'default' || def.cost <= 0) {
    throw new Error('INVALID_FORMULA');
  }

  const userRes = await turso.execute({
    sql: `SELECT id, name, avatar_emoji, points FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  if (userRes.rows.length === 0) {
    throw new Error('USER_NOT_FOUND');
  }
  const userName = String(userRes.rows[0].name ?? 'ผู้กล้า');
  const userEmoji = String(userRes.rows[0].avatar_emoji ?? '♨️');

  const deductRes = await turso.execute({
    sql: `UPDATE users SET points = points - ? WHERE id = ? AND points >= ?`,
    args: [def.cost, userId, def.cost],
  });
  if (Number(deductRes.rowsAffected ?? 0) === 0) {
    throw new Error('INSUFFICIENT_COINS');
  }

  const afterRes = await turso.execute({
    sql: `SELECT points FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  const nextPoints = Number(afterRes.rows[0]?.points ?? 0);

  const expiresAtMs = nowMs + (def.durationMs || ONSEN_BATH_BOMB_DURATION_MS);
  await turso.execute({
    sql: `
      INSERT INTO onsen_state (id, formula_id, actor_user_id, actor_name, actor_emoji, expires_at_ms, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        formula_id = excluded.formula_id,
        actor_user_id = excluded.actor_user_id,
        actor_name = excluded.actor_name,
        actor_emoji = excluded.actor_emoji,
        expires_at_ms = excluded.expires_at_ms,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [def.id, userId, userName, userEmoji, expiresAtMs],
  });

  return {
    points: nextPoints,
    cost: def.cost,
    bathBomb: {
      formulaId: def.id,
      actorUserId: userId,
      actorName: userName,
      actorEmoji: userEmoji,
      expiresAtMs,
    },
  };
}

export async function claimOnsenEggReward(
  userId: number | null,
  rawTempC: number,
  hokkaidoTempC?: number | null
) {
  const result = evaluateOnsenEggBoil(rawTempC, hokkaidoTempC);
  const dayKey = getBangkok7AmDayKey();

  if (!userId || userId <= 0) {
    return {
      result,
      coinsEarned: 0,
      points: null as number | null,
      eggRewardCount: 0,
      eggDailyLimit: ONSEN_EGG_DAILY_LIMIT,
      quotaReached: false,
      guestMode: true,
    };
  }

  const userRes = await turso.execute({
    sql: `SELECT id, points FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  if (userRes.rows.length === 0) {
    throw new Error('USER_NOT_FOUND');
  }
  const currentPoints = Number(userRes.rows[0].points ?? 100);

  const dailyRes = await turso.execute({
    sql: `SELECT egg_reward_count FROM onsen_daily_logs WHERE user_id = ? AND day_key = ? LIMIT 1`,
    args: [userId, dayKey],
  });
  const prevCount =
    dailyRes.rows.length > 0 ? Number(dailyRes.rows[0].egg_reward_count ?? 0) : 0;

  if (prevCount >= ONSEN_EGG_DAILY_LIMIT) {
    return {
      result,
      coinsEarned: 0,
      points: currentPoints,
      eggRewardCount: prevCount,
      eggDailyLimit: ONSEN_EGG_DAILY_LIMIT,
      quotaReached: true,
      guestMode: false,
    };
  }

  const nextCount = prevCount + 1;
  const nextPoints = currentPoints + result.totalCoins;

  await turso.execute({
    sql: `
      INSERT INTO onsen_daily_logs (user_id, day_key, egg_reward_count, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, day_key) DO UPDATE SET
        egg_reward_count = excluded.egg_reward_count,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [userId, dayKey, nextCount],
  });
  await turso.execute({
    sql: `UPDATE users SET points = ? WHERE id = ?`,
    args: [nextPoints, userId],
  });

  return {
    result,
    coinsEarned: result.totalCoins,
    points: nextPoints,
    eggRewardCount: nextCount,
    eggDailyLimit: ONSEN_EGG_DAILY_LIMIT,
    quotaReached: false,
    guestMode: false,
  };
}

export async function claimCapybaraYuzuFeed(userId: number | null) {
  const quote =
    CAPYBARA_YUZU_QUOTES[Math.floor(Math.random() * CAPYBARA_YUZU_QUOTES.length)];
  const dayKey = getBangkok7AmDayKey();

  if (!userId || userId <= 0) {
    return {
      quote,
      coinsEarned: 0,
      points: null as number | null,
      yuzuRewardCount: 0,
      yuzuDailyLimit: ONSEN_YUZU_DAILY_LIMIT,
      quotaReached: false,
    };
  }

  const userRes = await turso.execute({
    sql: `SELECT id, points FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  if (userRes.rows.length === 0) {
    throw new Error('USER_NOT_FOUND');
  }
  const currentPoints = Number(userRes.rows[0].points ?? 100);

  const dailyRes = await turso.execute({
    sql: `SELECT yuzu_reward_count FROM onsen_daily_logs WHERE user_id = ? AND day_key = ? LIMIT 1`,
    args: [userId, dayKey],
  });
  const prevCount =
    dailyRes.rows.length > 0 ? Number(dailyRes.rows[0].yuzu_reward_count ?? 0) : 0;

  if (prevCount >= ONSEN_YUZU_DAILY_LIMIT) {
    return {
      quote,
      coinsEarned: 0,
      points: currentPoints,
      yuzuRewardCount: prevCount,
      yuzuDailyLimit: ONSEN_YUZU_DAILY_LIMIT,
      quotaReached: true,
    };
  }

  const nextCount = prevCount + 1;
  const nextPoints = currentPoints + ONSEN_YUZU_REWARD_COINS;

  await turso.execute({
    sql: `
      INSERT INTO onsen_daily_logs (user_id, day_key, yuzu_reward_count, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, day_key) DO UPDATE SET
        yuzu_reward_count = excluded.yuzu_reward_count,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [userId, dayKey, nextCount],
  });
  await turso.execute({
    sql: `UPDATE users SET points = ? WHERE id = ?`,
    args: [nextPoints, userId],
  });

  return {
    quote,
    coinsEarned: ONSEN_YUZU_REWARD_COINS,
    points: nextPoints,
    yuzuRewardCount: nextCount,
    yuzuDailyLimit: ONSEN_YUZU_DAILY_LIMIT,
    quotaReached: false,
  };
}
