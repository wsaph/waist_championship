import type { Client } from '@libsql/client';
import { turso } from '@/lib/turso_client';

export interface PartyBoardLeaderboardEntry {
  userId: number;
  userName: string;
  userEmoji: string;
  wins: number;
  gamesPlayed: number;
  bestTurns: number | null;
  totalLadders: number;
}

export async function listPartyBoardLeaderboard(
  db: Client = turso,
  limit = 15
): Promise<PartyBoardLeaderboardEntry[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
  const res = await db.execute({
    sql: `
      SELECT
        user_id,
        user_name,
        user_emoji,
        wins,
        games_played,
        best_turns,
        total_ladders
      FROM partyboard_stats
      ORDER BY wins DESC, COALESCE(best_turns, 9999) ASC, games_played DESC, user_id ASC
      LIMIT ?
    `,
    args: [safeLimit],
  });

  return res.rows.map((r) => ({
    userId: Number(r.user_id),
    userName: String(r.user_name || 'ผู้เล่น'),
    userEmoji: String(r.user_emoji || '🎲'),
    wins: Number(r.wins ?? 0),
    gamesPlayed: Number(r.games_played ?? 0),
    bestTurns: r.best_turns !== null && r.best_turns !== undefined ? Number(r.best_turns) : null,
    totalLadders: Number(r.total_ladders ?? 0),
  }));
}

export async function recordPartyBoardMatchStat(
  params: {
    userId: number;
    userName?: string;
    userEmoji?: string;
    won: boolean;
    turnsTaken: number;
    laddersClimbed: number;
  },
  db: Client = turso
): Promise<PartyBoardLeaderboardEntry> {
  const uid = Math.trunc(Number(params.userId));
  const wonInc = params.won ? 1 : 0;
  const turns = Math.max(1, Math.min(999, Math.trunc(Number(params.turnsTaken || 1))));
  const ladders = Math.max(0, Math.min(100, Math.trunc(Number(params.laddersClimbed || 0))));

  let userName = String(params.userName || 'ผู้เล่น').trim().slice(0, 32) || 'ผู้เล่น';
  let userEmoji = String(params.userEmoji || '🎲').trim().slice(0, 8) || '🎲';

  const uRes = await db.execute({
    sql: 'SELECT name, avatar_emoji FROM users WHERE id = ? LIMIT 1',
    args: [uid],
  });
  if (uRes.rows.length > 0) {
    userName = String(uRes.rows[0].name || userName);
    userEmoji = String(uRes.rows[0].avatar_emoji || userEmoji);
  }

  const candidateBest = params.won ? turns : null;

  await db.execute({
    sql: `
      INSERT INTO partyboard_stats (user_id, user_name, user_emoji, wins, games_played, best_turns, total_ladders, updated_at)
      VALUES (?, ?, ?, ?, 1, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET
        user_name = excluded.user_name,
        user_emoji = excluded.user_emoji,
        wins = partyboard_stats.wins + excluded.wins,
        games_played = partyboard_stats.games_played + 1,
        best_turns = CASE
          WHEN excluded.best_turns IS NULL THEN partyboard_stats.best_turns
          WHEN partyboard_stats.best_turns IS NULL THEN excluded.best_turns
          WHEN excluded.best_turns < partyboard_stats.best_turns THEN excluded.best_turns
          ELSE partyboard_stats.best_turns
        END,
        total_ladders = partyboard_stats.total_ladders + excluded.total_ladders,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [uid, userName, userEmoji, wonInc, candidateBest, ladders],
  });

  const rowRes = await db.execute({
    sql: `
      SELECT user_id, user_name, user_emoji, wins, games_played, best_turns, total_ladders
      FROM partyboard_stats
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
    bestTurns: r.best_turns !== null && r.best_turns !== undefined ? Number(r.best_turns) : null,
    totalLadders: Number(r.total_ladders ?? ladders),
  };
}
