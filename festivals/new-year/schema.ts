import type { Client } from '@libsql/client';

export async function ensureNewYearSchema(
  client: Client,
  safeAlter: (sql: string) => Promise<void>
): Promise<void> {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS ny_wishes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER DEFAULT NULL,
      user_name TEXT NOT NULL DEFAULT 'ผู้ร่วมเคาท์ดาวน์',
      user_emoji TEXT NOT NULL DEFAULT '🎆',
      wish_text TEXT NOT NULL DEFAULT '',
      firework_style TEXT NOT NULL DEFAULT 'chrysanthemum',
      color_hex TEXT NOT NULL DEFAULT '#FBBF24',
      created_at INTEGER NOT NULL
    )
  `);
  await safeAlter(
    `CREATE INDEX IF NOT EXISTS idx_ny_wishes_created_at ON ny_wishes(created_at DESC)`
  );

  await client.execute(`
    CREATE TABLE IF NOT EXISTS ny_festival_control (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      world_override TEXT NOT NULL DEFAULT 'auto',
      show_override TEXT NOT NULL DEFAULT 'auto',
      show_override_anchor_ms INTEGER NOT NULL DEFAULT 0,
      island_youtube_id TEXT NOT NULL DEFAULT '',
      concert_youtube_id TEXT NOT NULL DEFAULT '',
      midnight_youtube_id TEXT NOT NULL DEFAULT '',
      live_youtube_id TEXT NOT NULL DEFAULT '',
      live_youtube_title TEXT NOT NULL DEFAULT '',
      live_screens_json TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL DEFAULT 0
    )
  `);
  try {
    await safeAlter(
      `ALTER TABLE ny_festival_control ADD COLUMN island_youtube_id TEXT NOT NULL DEFAULT ''`
    );
  } catch {
    // Column already exists
  }
  try {
    await safeAlter(
      `ALTER TABLE ny_festival_control ADD COLUMN midnight_youtube_id TEXT NOT NULL DEFAULT ''`
    );
  } catch {
    // Column already exists on fresh tables or migrated DBs
  }
  try {
    await safeAlter(
      `ALTER TABLE ny_festival_control ADD COLUMN live_youtube_id TEXT NOT NULL DEFAULT ''`
    );
  } catch {
    // Column already exists
  }
  try {
    await safeAlter(
      `ALTER TABLE ny_festival_control ADD COLUMN live_youtube_title TEXT NOT NULL DEFAULT ''`
    );
  } catch {
    // Column already exists
  }
  try {
    await safeAlter(
      `ALTER TABLE ny_festival_control ADD COLUMN live_screens_json TEXT NOT NULL DEFAULT '[]'`
    );
  } catch {
    // Column already exists
  }
  await client.execute(
    `INSERT OR IGNORE INTO ny_festival_control (id) VALUES (1)`
  );
}
