import type { Client } from '@libsql/client';

/**
 * Acyclic DB schema initializer for Snowball RPG Dodgeball leaderboard & daily coin cap.
 * Must NOT import `@/lib/turso_client`.
 */
export async function ensureSnowballSchema(
  client: Client,
  safeAlter: (sql: string) => Promise<void>
): Promise<void> {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS snowball_stats (
      user_id INTEGER PRIMARY KEY,
      user_name TEXT NOT NULL,
      user_emoji TEXT DEFAULT '❄️',
      wins INTEGER NOT NULL DEFAULT 0,
      games_played INTEGER NOT NULL DEFAULT 0,
      total_kos INTEGER NOT NULL DEFAULT 0,
      total_revives INTEGER NOT NULL DEFAULT 0,
      total_catches INTEGER NOT NULL DEFAULT 0,
      mvp_count INTEGER NOT NULL DEFAULT 0,
      favorite_role TEXT DEFAULT 'tank',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await safeAlter(`ALTER TABLE users ADD COLUMN snowball_gp_date TEXT`);
  await safeAlter(`ALTER TABLE users ADD COLUMN snowball_gp_earned_today INTEGER DEFAULT 0`);
}
