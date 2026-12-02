import type { Client } from '@libsql/client';

export const DEFAULT_CONTRACT_BOARD_SLUG = 'weight_loss_contract_2569';
export const DEFAULT_CONTRACT_PERFORMER_NAME = 'trevorleader';

export const CONTRACT_BOARD_TABLE_DDL: readonly string[] = [
  `
    CREATE TABLE IF NOT EXISTS contract_boards (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      performer_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      betting_ends_at TEXT DEFAULT NULL,
      proof_text TEXT NOT NULL DEFAULT '',
      submitted_at TEXT DEFAULT NULL,
      resolved_at TEXT DEFAULT NULL,
      resolved_by INTEGER DEFAULT NULL,
      resolution_note TEXT NOT NULL DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS contract_board_bets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      board_slug TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      side TEXT NOT NULL CHECK (side IN ('success', 'fail')),
      amount INTEGER NOT NULL,
      payout_amount INTEGER DEFAULT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(board_slug, user_id, side),
      FOREIGN KEY (board_slug) REFERENCES contract_boards(slug) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `
    CREATE TABLE IF NOT EXISTS contract_board_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      board_slug TEXT NOT NULL,
      voter_id INTEGER NOT NULL,
      vote TEXT NOT NULL CHECK (vote IN ('pass', 'fail')),
      comment TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(board_slug, voter_id),
      FOREIGN KEY (board_slug) REFERENCES contract_boards(slug) ON DELETE CASCADE,
      FOREIGN KEY (voter_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `,
  `CREATE INDEX IF NOT EXISTS idx_contract_board_bets_slug ON contract_board_bets(board_slug)`,
  `CREATE INDEX IF NOT EXISTS idx_contract_board_votes_slug ON contract_board_votes(board_slug)`,
];

export async function ensureContractBoardSchemas(client: Client): Promise<void> {
  await client.batch(
    [
      ...CONTRACT_BOARD_TABLE_DDL,
      {
        sql: `
          INSERT OR IGNORE INTO contract_boards (
            slug, title, performer_name, description, image_url, start_date, end_date, status, betting_ends_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', NULL)
        `,
        args: [
          DEFAULT_CONTRACT_BOARD_SLUG,
          'สัญญาตกลงให้รางวัลในการลดน้ำหนัก (ลด 10 กก. ใน 1 ปี)',
          DEFAULT_CONTRACT_PERFORMER_NAME,
          'ผู้รับสัญญา (trevorleader) จะต้องลดน้ำหนักให้ได้อย่างน้อย 10 กิโลกรัม ภายใน 1 ปี (27 พ.ย. 2569 – 26 พ.ย. 2570) และหากลดได้ก่อนครบสัญญา ต้องรักษาน้ำหนักไว้อย่างน้อย 2 เดือน',
          '/images/weight_loss_contract.jpg',
          '2026-11-27',
          '2027-11-26',
        ],
      },
    ],
    'write'
  );
}
