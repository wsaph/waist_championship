import type { Client } from '@libsql/client';
import { turso } from '@/lib/turso_client';
import type { SnowballRoleId } from '@/engine/physics/snowball_physics';

export interface SnowballLeaderboardEntry {
  userId: number;
  userName: string;
  userEmoji: string;
  wins: number;
  gamesPlayed: number;
  totalKos: number;
  totalRevives: number;
  totalCatches: number;
  mvpCount: number;
  favoriteRole: SnowballRoleId;
}

const VALID_ROLES = new Set<SnowballRoleId>(['tank', 'sniper', 'mage', 'medic', 'striker']);

function sanitizeRole(raw: unknown): SnowballRoleId {
  const s = String(raw || 'tank') as SnowballRoleId;
  return VALID_ROLES.has(s) ? s : 'tank';
}

export async function listSnowballLeaderboard(
  db: Client = turso,
  limit = 15
): Promise<SnowballLeaderboardEntry[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
  const res = await db.execute({
    sql: `
      SELECT
        user_id,
        user_name,
        user_emoji,
        wins,
        games_played,
        total_kos,
        total_revives,
        total_catches,
        mvp_count,
        favorite_role
      FROM snowball_stats
      ORDER BY wins DESC, total_kos DESC, mvp_count DESC, games_played DESC, user_id ASC
      LIMIT ?
    `,
    args: [safeLimit],
  });

  return res.rows.map((r) => ({
    userId: Number(r.user_id),
    userName: String(r.user_name || 'ผู้เล่น'),
    userEmoji: String(r.user_emoji || '❄️'),
    wins: Number(r.wins ?? 0),
    gamesPlayed: Number(r.games_played ?? 0),
    totalKos: Number(r.total_kos ?? 0),
    totalRevives: Number(r.total_revives ?? 0),
    totalCatches: Number(r.total_catches ?? 0),
    mvpCount: Number(r.mvp_count ?? 0),
    favoriteRole: sanitizeRole(r.favorite_role),
  }));
}

export async function recordSnowballMatchStat(
  params: {
    userId: number;
    userName?: string;
    userEmoji?: string;
    won: boolean;
    kos: number;
    revives: number;
    catches: number;
    isMvp: boolean;
    role: SnowballRoleId;
  },
  db: Client = turso
): Promise<SnowballLeaderboardEntry> {
  const uid = Math.trunc(Number(params.userId));
  const wonInc = params.won ? 1 : 0;
  const kos = Math.max(0, Math.min(99, Math.trunc(Number(params.kos || 0))));
  const revives = Math.max(0, Math.min(50, Math.trunc(Number(params.revives || 0))));
  const catches = Math.max(0, Math.min(99, Math.trunc(Number(params.catches || 0))));
  const mvpInc = params.isMvp ? 1 : 0;
  const role = sanitizeRole(params.role);

  let userName = String(params.userName || 'ผู้เล่น').trim().slice(0, 32) || 'ผู้เล่น';
  let userEmoji = String(params.userEmoji || '❄️').trim().slice(0, 8) || '❄️';

  try {
    const uRes = await db.execute({
      sql: 'SELECT name, avatar_emoji FROM users WHERE id = ? LIMIT 1',
      args: [uid],
    });
    if (uRes.rows.length > 0) {
      userName = String(uRes.rows[0].name || userName);
      userEmoji = String(uRes.rows[0].avatar_emoji || userEmoji);
    }
  } catch {
    // Allow standalone in-memory DB tests without users table
  }

  await db.execute({
    sql: `
      INSERT INTO snowball_stats (
        user_id, user_name, user_emoji, wins, games_played,
        total_kos, total_revives, total_catches, mvp_count, favorite_role, updated_at
      )
      VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        user_name = excluded.user_name,
        user_emoji = excluded.user_emoji,
        wins = snowball_stats.wins + excluded.wins,
        games_played = snowball_stats.games_played + 1,
        total_kos = snowball_stats.total_kos + excluded.total_kos,
        total_revives = snowball_stats.total_revives + excluded.total_revives,
        total_catches = snowball_stats.total_catches + excluded.total_catches,
        mvp_count = snowball_stats.mvp_count + excluded.mvp_count,
        favorite_role = excluded.favorite_role,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [uid, userName, userEmoji, wonInc, kos, revives, catches, mvpInc, role],
  });

  const rowRes = await db.execute({
    sql: `
      SELECT user_id, user_name, user_emoji, wins, games_played,
             total_kos, total_revives, total_catches, mvp_count, favorite_role
      FROM snowball_stats
      WHERE user_id = ?
      LIMIT 1
    `,
    args: [uid],
  });
  const r = rowRes.rows[0];
  return {
    userId: Number(r.user_id),
    userName: String(r.user_name || userName),
    userEmoji: String(r.user_emoji || userEmoji),
    wins: Number(r.wins ?? wonInc),
    gamesPlayed: Number(r.games_played ?? 1),
    totalKos: Number(r.total_kos ?? kos),
    totalRevives: Number(r.total_revives ?? revives),
    totalCatches: Number(r.total_catches ?? catches),
    mvpCount: Number(r.mvp_count ?? mvpInc),
    favoriteRole: sanitizeRole(r.favorite_role),
  };
}
