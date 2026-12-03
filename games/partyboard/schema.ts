import type { Client } from '@libsql/client';

/**
 * Acyclic schema initializer for Party Dice Board leaderboard & daily coin cap columns.
 * Must NOT import `@/lib/turso_client`.
 */
export async function ensurePartyBoardSchema(
  client: Client,
  safeAlter: (sql: string) => Promise<void>
): Promise<void> {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS partyboard_stats (
      user_id INTEGER PRIMARY KEY,
      user_name TEXT NOT NULL,
      user_emoji TEXT DEFAULT '🎲',
      wins INTEGER NOT NULL DEFAULT 0,
      games_played INTEGER NOT NULL DEFAULT 0,
      best_turns INTEGER,
      total_ladders INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await safeAlter(`ALTER TABLE users ADD COLUMN partyboard_gp_date TEXT`);
  await safeAlter(`ALTER TABLE users ADD COLUMN partyboard_gp_earned_today INTEGER DEFAULT 0`);
}
