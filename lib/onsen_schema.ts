import type { Client } from '@libsql/client';

export const ONSEN_TABLE_DDL: readonly string[] = [
  `
    CREATE TABLE IF NOT EXISTS onsen_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      formula_id TEXT NOT NULL DEFAULT 'default',
      actor_user_id INTEGER DEFAULT NULL,
      actor_name TEXT NOT NULL DEFAULT '',
      actor_emoji TEXT NOT NULL DEFAULT '♨️',
      expires_at_ms INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS onsen_daily_logs (
      user_id INTEGER NOT NULL,
      day_key TEXT NOT NULL,
      soak_claimed INTEGER NOT NULL DEFAULT 0,
      egg_reward_count INTEGER NOT NULL DEFAULT 0,
      yuzu_reward_count INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, day_key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
];

export async function ensureOnsenSchemas(client: Client): Promise<void> {
  await client.batch(
    [
      ...ONSEN_TABLE_DDL,
      {
        sql: `
          INSERT OR IGNORE INTO onsen_state (
            id, formula_id, actor_user_id, actor_name, actor_emoji, expires_at_ms
          ) VALUES (1, 'default', NULL, '', '♨️', 0)
        `,
        args: [],
      },
    ],
    'write'
  );
}
