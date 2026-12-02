import { createClient, type Client } from '@libsql/client';
import { ensureFestivalSchemas } from '@/festivals/schema';
import { ensureGameSchemas } from '@/games/schema';
import { ensureHousingSchemas } from '@/lib/housing_schema';
import { ensureTycoonSchemas } from '@/lib/tycoon_schema';
import { ensureContractBoardSchemas } from '@/lib/contract_board_schema';

/**
 * Bump `CURRENT_SCHEMA_VERSION` whenever ANY DDL/index/column changes in:
 * - `lib/turso_client.ts`
 * - `festivals/<slug>/schema.ts`
 * - `games/<slug>/schema.ts`
 * - `lib/housing_schema.ts`
 * - `lib/tycoon_schema.ts`
 * - `lib/contract_board_schema.ts`
 *
 * History:
 * - v1: Baseline tables, legacy columns, modular schemas, and one-time spectator->competitor role update.
 * - v2: Composite performance indexes (`idx_weight_logs_user_latest`, `idx_interactions_created_target_kind`, `idx_season_entries_season_user`).
 * - v3: Special Contract Board betting & voting tables (`contract_boards`, `contract_board_bets`, `contract_board_votes`).
 */
export const CURRENT_SCHEMA_VERSION = 3;

const url = process.env.TURSO_DATABASE_URL || 'file:local.db';
const authToken = process.env.TURSO_AUTH_TOKEN;

const client = createClient({
  url,
  ...(authToken ? { authToken } : {}),
});

let schemaReady: Promise<void> | null = null;

const CORE_TABLE_DDL: readonly string[] = [
  `
    CREATE TABLE IF NOT EXISTS schema_version (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version INTEGER NOT NULL,
      updated_at TEXT
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      avatar_emoji TEXT NOT NULL DEFAULT '🐰',
      color_hex TEXT NOT NULL DEFAULT '#F8FAFC',
      accessory TEXT DEFAULT 'headband',
      band_color TEXT DEFAULT '#FFE600',
      role TEXT NOT NULL DEFAULT 'competitor',
      workout_type TEXT DEFAULT 'cheer',
      pet_type TEXT DEFAULT 'none',
      status_text TEXT DEFAULT '',
      pin_code TEXT NOT NULL DEFAULT '1234',
      start_weight REAL NOT NULL DEFAULT 0,
      goal_weight REAL NOT NULL DEFAULT 0,
      body_weight REAL NOT NULL DEFAULT 0,
      height_cm REAL NOT NULL DEFAULT 0,
      gender TEXT DEFAULT 'female',
      points INTEGER NOT NULL DEFAULT 100,
      species TEXT DEFAULT 'bunny',
      breed TEXT DEFAULT '',
      theme_id TEXT DEFAULT 'none',
      equip_hat TEXT DEFAULT 'none',
      equip_face TEXT DEFAULT 'face_none',
      equip_armor TEXT DEFAULT 'armor_none',
      equip_weapon TEXT DEFAULT 'weapon_none',
      equip_wings TEXT DEFAULT 'wings_none',
      equip_aura TEXT DEFAULT 'aura_none',
      equip_pet_gear TEXT DEFAULT 'pet_none',
      equip_mount TEXT DEFAULT 'mount_none',
      equip_marker TEXT DEFAULT 'marker_wood',
      is_roaming INTEGER NOT NULL DEFAULT 0,
      prop_colors TEXT DEFAULT '{}',
      last_checkin_date TEXT DEFAULT '',
      coin_pickups_date TEXT DEFAULT '',
      coin_pickups_count INTEGER NOT NULL DEFAULT 0,
      dividend_earned_date TEXT DEFAULT '',
      dividend_earned_today INTEGER NOT NULL DEFAULT 0,
      sync_key TEXT DEFAULT '',
      active_session_token TEXT DEFAULT '',
      last_feedback_bonus_date TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS seasons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      end_date TEXT DEFAULT '',
      step_target INTEGER NOT NULL DEFAULT 300000,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS season_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      goal_type TEXT NOT NULL DEFAULT 'weight_loss',
      start_val REAL NOT NULL DEFAULT 0,
      current_val REAL NOT NULL DEFAULT 0,
      target_val REAL NOT NULL DEFAULT 0,
      max_progress_awarded INTEGER NOT NULL DEFAULT 0,
      side_coins_awarded INTEGER NOT NULL DEFAULT 0,
      step_count INTEGER NOT NULL DEFAULT 0,
      max_steps_pct_awarded INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(season_id, user_id),
      FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS step_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      steps_added INTEGER NOT NULL DEFAULT 0,
      total_steps INTEGER NOT NULL DEFAULT 0,
      note TEXT DEFAULT '',
      logged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS daily_step_syncs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      sync_date TEXT NOT NULL,
      max_synced_steps INTEGER NOT NULL DEFAULT 0,
      sync_count INTEGER NOT NULL DEFAULT 0,
      last_source TEXT DEFAULT '',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(season_id, user_id, sync_date),
      FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS user_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      unlocked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, item_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS weight_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      weight REAL NOT NULL,
      excuse_tag TEXT DEFAULT 'พร้อมลุย!',
      roast_message TEXT,
      logged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS interactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER DEFAULT NULL,
      sender_name TEXT NOT NULL DEFAULT 'ผู้หวังดี',
      sender_emoji TEXT NOT NULL DEFAULT '📣',
      target_user_id INTEGER NOT NULL,
      kind TEXT NOT NULL DEFAULT 'cheer',
      gift_item TEXT NOT NULL,
      message TEXT DEFAULT '',
      dividend_claimed INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS beta_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER DEFAULT NULL,
      user_name TEXT NOT NULL DEFAULT 'ผู้เล่นนิรนาม',
      user_emoji TEXT NOT NULL DEFAULT '💬',
      category TEXT NOT NULL DEFAULT 'bug',
      message TEXT NOT NULL,
      device_info TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS arena_coins (
      slot_id INTEGER PRIMARY KEY,
      spawn_token TEXT NOT NULL,
      pos_x REAL NOT NULL,
      pos_z REAL NOT NULL,
      spawn_at INTEGER NOT NULL DEFAULT 0,
      claimed_by INTEGER DEFAULT NULL
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS quests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      creator_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      quest_type TEXT NOT NULL DEFAULT 'custom',
      template_key TEXT DEFAULT '',
      target_value REAL DEFAULT 0,
      target_unit TEXT DEFAULT '',
      ai_summary TEXT DEFAULT '',
      duration_days INTEGER NOT NULL DEFAULT 30,
      status TEXT NOT NULL DEFAULT 'open',
      acceptor_id INTEGER DEFAULT NULL,
      start_date TEXT DEFAULT '',
      end_date TEXT DEFAULT '',
      accepted_at TEXT DEFAULT NULL,
      betting_ends_at TEXT DEFAULT NULL,
      submitted_at TEXT DEFAULT NULL,
      resolved_at TEXT DEFAULT NULL,
      resolved_by INTEGER DEFAULT NULL,
      resolution_note TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS quest_sponsors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quest_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      payout_amount INTEGER DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(quest_id, user_id),
      FOREIGN KEY (quest_id) REFERENCES quests(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS quest_party (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quest_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      invite_status TEXT NOT NULL DEFAULT 'accepted',
      proof_text TEXT DEFAULT '',
      member_completed INTEGER NOT NULL DEFAULT 0,
      payout_amount INTEGER DEFAULT NULL,
      joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(quest_id, user_id),
      FOREIGN KEY (quest_id) REFERENCES quests(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS quest_bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quest_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      side TEXT NOT NULL,
      amount INTEGER NOT NULL,
      payout_amount INTEGER DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(quest_id, user_id),
      FOREIGN KEY (quest_id) REFERENCES quests(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS quest_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quest_id INTEGER NOT NULL,
      voter_id INTEGER NOT NULL,
      vote TEXT NOT NULL,
      comment TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(quest_id, voter_id),
      FOREIGN KEY (quest_id) REFERENCES quests(id) ON DELETE CASCADE,
      FOREIGN KEY (voter_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
];

const LEGACY_COLUMN_ALTERS: ReadonlyArray<{
  table: 'users' | 'seasons' | 'season_entries' | 'interactions';
  column: string;
  sql: string;
}> = [
  { table: 'users', column: 'points', sql: `ALTER TABLE users ADD COLUMN points INTEGER NOT NULL DEFAULT 100` },
  { table: 'users', column: 'species', sql: `ALTER TABLE users ADD COLUMN species TEXT DEFAULT 'bunny'` },
  { table: 'users', column: 'breed', sql: `ALTER TABLE users ADD COLUMN breed TEXT DEFAULT ''` },
  { table: 'users', column: 'theme_id', sql: `ALTER TABLE users ADD COLUMN theme_id TEXT DEFAULT 'none'` },
  { table: 'users', column: 'equip_hat', sql: `ALTER TABLE users ADD COLUMN equip_hat TEXT DEFAULT 'none'` },
  { table: 'users', column: 'equip_face', sql: `ALTER TABLE users ADD COLUMN equip_face TEXT DEFAULT 'face_none'` },
  { table: 'users', column: 'equip_armor', sql: `ALTER TABLE users ADD COLUMN equip_armor TEXT DEFAULT 'armor_none'` },
  { table: 'users', column: 'equip_weapon', sql: `ALTER TABLE users ADD COLUMN equip_weapon TEXT DEFAULT 'weapon_none'` },
  { table: 'users', column: 'equip_wings', sql: `ALTER TABLE users ADD COLUMN equip_wings TEXT DEFAULT 'wings_none'` },
  { table: 'users', column: 'equip_aura', sql: `ALTER TABLE users ADD COLUMN equip_aura TEXT DEFAULT 'aura_none'` },
  { table: 'users', column: 'equip_pet_gear', sql: `ALTER TABLE users ADD COLUMN equip_pet_gear TEXT DEFAULT 'pet_none'` },
  { table: 'users', column: 'equip_mount', sql: `ALTER TABLE users ADD COLUMN equip_mount TEXT DEFAULT 'mount_none'` },
  { table: 'users', column: 'equip_marker', sql: `ALTER TABLE users ADD COLUMN equip_marker TEXT DEFAULT 'marker_wood'` },
  { table: 'users', column: 'is_roaming', sql: `ALTER TABLE users ADD COLUMN is_roaming INTEGER NOT NULL DEFAULT 0` },
  { table: 'users', column: 'prop_colors', sql: `ALTER TABLE users ADD COLUMN prop_colors TEXT DEFAULT '{}'` },
  { table: 'users', column: 'body_weight', sql: `ALTER TABLE users ADD COLUMN body_weight REAL NOT NULL DEFAULT 0` },
  { table: 'users', column: 'height_cm', sql: `ALTER TABLE users ADD COLUMN height_cm REAL NOT NULL DEFAULT 0` },
  { table: 'users', column: 'gender', sql: `ALTER TABLE users ADD COLUMN gender TEXT DEFAULT 'female'` },
  { table: 'users', column: 'last_checkin_date', sql: `ALTER TABLE users ADD COLUMN last_checkin_date TEXT DEFAULT ''` },
  { table: 'users', column: 'coin_pickups_date', sql: `ALTER TABLE users ADD COLUMN coin_pickups_date TEXT DEFAULT ''` },
  { table: 'users', column: 'coin_pickups_count', sql: `ALTER TABLE users ADD COLUMN coin_pickups_count INTEGER NOT NULL DEFAULT 0` },
  { table: 'users', column: 'dividend_earned_date', sql: `ALTER TABLE users ADD COLUMN dividend_earned_date TEXT DEFAULT ''` },
  { table: 'users', column: 'dividend_earned_today', sql: `ALTER TABLE users ADD COLUMN dividend_earned_today INTEGER NOT NULL DEFAULT 0` },
  { table: 'users', column: 'sync_key', sql: `ALTER TABLE users ADD COLUMN sync_key TEXT DEFAULT ''` },
  { table: 'users', column: 'active_session_token', sql: `ALTER TABLE users ADD COLUMN active_session_token TEXT DEFAULT ''` },
  { table: 'users', column: 'last_feedback_bonus_date', sql: `ALTER TABLE users ADD COLUMN last_feedback_bonus_date TEXT DEFAULT ''` },
  { table: 'seasons', column: 'step_target', sql: `ALTER TABLE seasons ADD COLUMN step_target INTEGER NOT NULL DEFAULT 300000` },
  { table: 'season_entries', column: 'side_coins_awarded', sql: `ALTER TABLE season_entries ADD COLUMN side_coins_awarded INTEGER NOT NULL DEFAULT 0` },
  { table: 'season_entries', column: 'step_count', sql: `ALTER TABLE season_entries ADD COLUMN step_count INTEGER NOT NULL DEFAULT 0` },
  { table: 'season_entries', column: 'max_steps_pct_awarded', sql: `ALTER TABLE season_entries ADD COLUMN max_steps_pct_awarded INTEGER NOT NULL DEFAULT 0` },
  { table: 'interactions', column: 'sender_id', sql: `ALTER TABLE interactions ADD COLUMN sender_id INTEGER DEFAULT NULL` },
  { table: 'interactions', column: 'dividend_claimed', sql: `ALTER TABLE interactions ADD COLUMN dividend_claimed INTEGER NOT NULL DEFAULT 0` },
];

export const CORE_INDEX_DDL: readonly string[] = [
  `CREATE INDEX IF NOT EXISTS idx_users_sync_key ON users(sync_key)`,
  `CREATE INDEX IF NOT EXISTS idx_weight_logs_user_latest ON weight_logs(user_id, logged_at DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_interactions_created_target_kind ON interactions(created_at, target_user_id, kind)`,
  `CREATE INDEX IF NOT EXISTS idx_season_entries_season_user ON season_entries(season_id, user_id)`,
];

function createSafeAlter(targetClient: Client) {
  return async (sql: string) => {
    try {
      await targetClient.execute(sql);
    } catch {
      // Column or index already exists
    }
  };
}

export async function ensureSchemaOnClient(
  targetClient: Client
): Promise<{ migrated: boolean; fromVersion: number; toVersion: number }> {
  // Fast path: 1 single query per Cold Start when schema_version already matches CURRENT_SCHEMA_VERSION
  let currentVersion = 0;
  try {
    const verRes = await targetClient.execute(
      `SELECT version FROM schema_version WHERE id = 1`
    );
    currentVersion = Number(verRes.rows[0]?.version ?? 0);
  } catch {
    // `schema_version` table does not exist yet (fresh DB or pre-versioned production DB)
    currentVersion = 0;
  }

  if (currentVersion >= CURRENT_SCHEMA_VERSION) {
    return {
      migrated: false,
      fromVersion: currentVersion,
      toVersion: CURRENT_SCHEMA_VERSION,
    };
  }

  const safeAlter = createSafeAlter(targetClient);

  // 1. Create `schema_version` and all core tables in a single batch round-trip
  await targetClient.batch([...CORE_TABLE_DDL], 'write');

  // 2. Inspect existing columns via PRAGMA table_info in 1 read batch and only ALTER missing columns
  const [usersInfo, seasonsInfo, entriesInfo, interactionsInfo] = await targetClient.batch(
    [
      `PRAGMA table_info(users)`,
      `PRAGMA table_info(seasons)`,
      `PRAGMA table_info(season_entries)`,
      `PRAGMA table_info(interactions)`,
    ],
    'read'
  );

  const existingCols: Record<'users' | 'seasons' | 'season_entries' | 'interactions', Set<string>> = {
    users: new Set(usersInfo.rows.map((r) => String(r.name))),
    seasons: new Set(seasonsInfo.rows.map((r) => String(r.name))),
    season_entries: new Set(entriesInfo.rows.map((r) => String(r.name))),
    interactions: new Set(interactionsInfo.rows.map((r) => String(r.name))),
  };

  for (const alter of LEGACY_COLUMN_ALTERS) {
    if (!existingCols[alter.table].has(alter.column)) {
      await safeAlter(alter.sql);
    }
  }

  // 3. One-time data migration (only when upgrading from unversioned schema v0 -> v1+)
  if (currentVersion < 1) {
    await targetClient.execute(
      `UPDATE users SET role = 'competitor' WHERE role = 'spectator'`
    );
  }

  // 4. Modular schemas (festivals, games, housing, tycoon, special contract board)
  await ensureFestivalSchemas(targetClient, safeAlter);
  await ensureGameSchemas(targetClient, safeAlter);
  await ensureHousingSchemas(targetClient);
  await ensureTycoonSchemas(targetClient, safeAlter);
  await ensureContractBoardSchemas(targetClient);

  // 5. Core + composite performance indexes in a single write batch
  await targetClient.batch([...CORE_INDEX_DDL], 'write');

  // 6. Seed default season if empty (only checked during migration)
  const seasonCheck = await targetClient.execute(`SELECT id FROM seasons LIMIT 1`);
  if (seasonCheck.rows.length === 0) {
    await targetClient.execute({
      sql: `INSERT INTO seasons (name, end_date, is_active) VALUES (?, ?, 1)`,
      args: ['SEASON 1: ขุนศึกเพาะกาย & สลัดพุงมังกร', '2026-12-31'],
    });
  }

  // 7. Stamp `schema_version` only after every migration step succeeds
  await targetClient.execute({
    sql: `
      INSERT INTO schema_version (id, version, updated_at)
      VALUES (1, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        version = excluded.version,
        updated_at = excluded.updated_at
    `,
    args: [CURRENT_SCHEMA_VERSION],
  });

  return {
    migrated: true,
    fromVersion: currentVersion,
    toVersion: CURRENT_SCHEMA_VERSION,
  };
}

async function ensureSchema() {
  if (!schemaReady) {
    schemaReady = ensureSchemaOnClient(client)
      .then(() => undefined)
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  await schemaReady;
}

export const turso: Client = new Proxy(client, {
  get(target, prop, receiver) {
    if (prop === 'execute') {
      return async (...args: Parameters<Client['execute']>) => {
        await ensureSchema();
        return target.execute(...args);
      };
    }
    if (prop === 'batch') {
      return async (...args: Parameters<Client['batch']>) => {
        await ensureSchema();
        return target.batch(...args);
      };
    }
    const value = Reflect.get(target, prop, receiver);
    return typeof value === 'function' ? value.bind(target) : value;
  },
});
