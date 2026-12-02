import type { Client } from '@libsql/client';

const TYCOON_PLAYER_LEGACY_COLUMNS: ReadonlyArray<{ column: string; sql: string }> = [
  { column: 'bonus_rolls', sql: `ALTER TABLE tycoon_players ADD COLUMN bonus_rolls INTEGER NOT NULL DEFAULT 0` },
  { column: 'daily_claimed_date', sql: `ALTER TABLE tycoon_players ADD COLUMN daily_claimed_date TEXT NOT NULL DEFAULT ''` },
  { column: 'daily_claimed_count', sql: `ALTER TABLE tycoon_players ADD COLUMN daily_claimed_count INTEGER NOT NULL DEFAULT 0` },
  { column: 'skip_turns', sql: `ALTER TABLE tycoon_players ADD COLUMN skip_turns INTEGER NOT NULL DEFAULT 0` },
  { column: 'is_bankrupt_locked', sql: `ALTER TABLE tycoon_players ADD COLUMN is_bankrupt_locked INTEGER NOT NULL DEFAULT 0` },
  { column: 'bankrupt_lock_date', sql: `ALTER TABLE tycoon_players ADD COLUMN bankrupt_lock_date TEXT NOT NULL DEFAULT ''` },
  { column: 'pending_action', sql: `ALTER TABLE tycoon_players ADD COLUMN pending_action TEXT NOT NULL DEFAULT 'none'` },
  { column: 'held_cards', sql: `ALTER TABLE tycoon_players ADD COLUMN held_cards TEXT NOT NULL DEFAULT '[]'` },
  { column: 'last_roll_json', sql: `ALTER TABLE tycoon_players ADD COLUMN last_roll_json TEXT NOT NULL DEFAULT '{}'` },
];

export async function ensureTycoonSchemas(
  client: Client,
  safeAlter: (sql: string) => Promise<void>
): Promise<void> {
  await client.batch(
    [
      `
        CREATE TABLE IF NOT EXISTS tycoon_players (
          user_id INTEGER PRIMARY KEY,
          cash INTEGER NOT NULL DEFAULT 10000,
          current_tile INTEGER NOT NULL DEFAULT 0,
          dice_quota INTEGER NOT NULL DEFAULT 2,
          bonus_rolls INTEGER NOT NULL DEFAULT 0,
          total_steps_used INTEGER NOT NULL DEFAULT 0,
          daily_claimed_date TEXT NOT NULL DEFAULT '',
          daily_claimed_count INTEGER NOT NULL DEFAULT 0,
          skip_turns INTEGER NOT NULL DEFAULT 0,
          is_bankrupt_locked INTEGER NOT NULL DEFAULT 0,
          bankrupt_lock_date TEXT NOT NULL DEFAULT '',
          pending_action TEXT NOT NULL DEFAULT 'none',
          held_cards TEXT NOT NULL DEFAULT '[]',
          net_worth INTEGER NOT NULL DEFAULT 10000,
          last_roll_json TEXT NOT NULL DEFAULT '{}',
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `,
      `
        CREATE TABLE IF NOT EXISTS tycoon_tiles (
          tile_index INTEGER PRIMARY KEY,
          owner_id INTEGER DEFAULT NULL,
          building_level INTEGER NOT NULL DEFAULT 0,
          is_festival INTEGER NOT NULL DEFAULT 0,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `,
      `
        CREATE TABLE IF NOT EXISTS tycoon_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          actor_id INTEGER NOT NULL,
          actor_name TEXT NOT NULL DEFAULT '',
          actor_emoji TEXT NOT NULL DEFAULT '🎲',
          event_type TEXT NOT NULL,
          summary TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `,
    ],
    'write'
  );

  const infoRes = await client.execute(`PRAGMA table_info(tycoon_players)`);
  const existingCols = new Set(infoRes.rows.map((r) => String(r.name)));
  for (const col of TYCOON_PLAYER_LEGACY_COLUMNS) {
    if (!existingCols.has(col.column)) {
      await safeAlter(col.sql);
    }
  }

  const tileSeedStmts = Array.from({ length: 40 }, (_, idx) => ({
    sql: `INSERT OR IGNORE INTO tycoon_tiles (tile_index, owner_id, building_level, is_festival) VALUES (?, NULL, 0, 0)`,
    args: [idx],
  }));
  await client.batch(tileSeedStmts, 'write');
}
