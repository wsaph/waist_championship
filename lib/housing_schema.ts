import type { Client } from '@libsql/client';

/**
 * Idempotent SQLite/Turso migrations for the 3D Player Housing System.
 * Called automatically by `ensureSchema()` in `lib/turso_client.ts`.
 */
export async function ensureHousingSchemas(client: Client): Promise<void> {
  await client.batch(
    [
      `
        CREATE TABLE IF NOT EXISTS user_houses (
          user_id INTEGER PRIMARY KEY,
          tier INTEGER NOT NULL DEFAULT 1,
          roof_color TEXT NOT NULL DEFAULT '#9a3412',
          wall_color TEXT NOT NULL DEFAULT '#fef3c7',
          interior_theme TEXT NOT NULL DEFAULT 'theme_nordic_wood',
          house_name TEXT NOT NULL DEFAULT '',
          plot_index INTEGER NOT NULL UNIQUE,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
      `,
      `
        CREATE TABLE IF NOT EXISTS user_house_inventory (
          user_id INTEGER NOT NULL,
          item_id TEXT NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, item_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
      `,
      `
        CREATE TABLE IF NOT EXISTS user_house_placements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          item_id TEXT NOT NULL,
          grid_x INTEGER NOT NULL,
          grid_z INTEGER NOT NULL,
          rotation INTEGER NOT NULL DEFAULT 0,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
      `,
      `
        CREATE INDEX IF NOT EXISTS idx_house_placements_user
        ON user_house_placements(user_id)
      `,
    ],
    'write'
  );
}
