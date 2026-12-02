import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function resolveTsFileCandidate(absBase) {
  const candidates = [
    absBase,
    `${absBase}.ts`,
    `${absBase}.tsx`,
    `${absBase}.js`,
    path.join(absBase, 'index.ts'),
    path.join(absBase, 'index.tsx'),
    path.join(absBase, 'index.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return pathToFileURL(c).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parentUrl = context.parentURL || '';
    const isWorkspaceParent =
      parentUrl.startsWith('file:') && !parentUrl.includes('/node_modules/');
    if (isWorkspaceParent && specifier.startsWith('@/')) {
      const sub = specifier.slice(2);
      const mapped = (sub.startsWith('engine/') || sub.startsWith('network/') || sub.startsWith('store/') || sub.startsWith('types/')) ? path.join(repoRoot, 'src', sub) : path.join(repoRoot, sub);
      const target = resolveTsFileCandidate(mapped);
      if (target) return nextResolve(target, context);
    }
    if (isWorkspaceParent && (specifier.startsWith('./') || specifier.startsWith('../'))) {
      const parentDir = path.dirname(fileURLToPath(parentUrl));
      const target = resolveTsFileCandidate(path.resolve(parentDir, specifier));
      if (target) return nextResolve(target, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  ensureUserSyncKey,
  findUserBySyncKey,
  getTodaySyncStatus,
  parseStepsValue,
  recordStepsWithRewards,
} = await import('../lib/health_sync.ts');

test('parseStepsValue normalizes Thai digits, commas, and unit labels for Android/Quick URL inputs', () => {
  assert.deepEqual(parseStepsValue('๘,๔๕๐ ก้าว', false), { ok: true, steps: 8450 });
  assert.deepEqual(parseStepsValue('12,340 steps', false), { ok: true, steps: 12340 });
  assert.deepEqual(parseStepsValue('', true), { ok: true, steps: 0, emptyAsZero: true });
  const emptyStrict = parseStepsValue('', false);
  assert.equal(emptyStrict.ok, false);
});

test('Quick URL and Android Shortcut step sync computes non-duplicating daily delta and records source notes', async () => {
  const db = createClient({ url: ':memory:' });

  await db.execute(`
    CREATE TABLE seasons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      step_target INTEGER DEFAULT 100000
    )
  `);
  await db.execute(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      avatar_emoji TEXT DEFAULT '🐰',
      color_hex TEXT DEFAULT '#34d399',
      pin_code TEXT DEFAULT '1234',
      sync_key TEXT,
      points INTEGER DEFAULT 100,
      goal_type TEXT DEFAULT 'weight_loss',
      start_val REAL DEFAULT 60,
      current_val REAL DEFAULT 60,
      target_val REAL DEFAULT 55,
      start_weight REAL DEFAULT 60,
      goal_weight REAL DEFAULT 55
    )
  `);
  await db.execute(`
    CREATE TABLE season_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      goal_type TEXT DEFAULT 'weight_loss',
      start_val REAL DEFAULT 60,
      current_val REAL DEFAULT 60,
      target_val REAL DEFAULT 55,
      step_count INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(season_id, user_id)
    )
  `);
  await db.execute(`
    CREATE TABLE daily_step_syncs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      sync_date TEXT NOT NULL,
      max_synced_steps INTEGER DEFAULT 0,
      sync_count INTEGER DEFAULT 0,
      last_source TEXT DEFAULT '',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(season_id, user_id, sync_date)
    )
  `);
  await db.execute(`
    CREATE TABLE step_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      steps_added INTEGER NOT NULL,
      total_steps INTEGER NOT NULL,
      note TEXT DEFAULT '',
      logged_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await db.execute(`
    CREATE TABLE weight_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      weight REAL NOT NULL,
      logged_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await db.execute(`
    CREATE TABLE interactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER,
      target_user_id INTEGER NOT NULL,
      kind TEXT NOT NULL
    )
  `);

  await db.execute(`INSERT INTO seasons (name, is_active, step_target) VALUES ('Season Test', 1, 100000)`);
  await db.execute(`INSERT INTO users (name, avatar_emoji, points) VALUES ('มินนี่', '🐱', 100)`);
  await db.execute(`INSERT INTO users (name, avatar_emoji, points) VALUES ('เพื่อนเชียร์', '🔥', 100)`);
  await db.execute(`INSERT INTO interactions (sender_id, target_user_id, kind) VALUES (2, 1, 'cheer')`);

  const fixedNowMs = Date.UTC(2026, 10, 30, 5, 0, 0); // 12:00 Bangkok time

  const syncKey = await ensureUserSyncKey(1, db);
  assert.ok(syncKey.startsWith('wc_'));

  const lookedUp = await findUserBySyncKey(syncKey, db);
  assert.equal(Number(lookedUp?.id), 1);

  // 1) Sync 6,000 steps from /steps Quick URL -> daily log bonus (+10) only, no step % progress bonus or cheer dividend
  const res1 = await recordStepsWithRewards(
    {
      userId: 1,
      mode: 'daily_sync',
      stepsInput: 6000,
      source: 'quick_url',
      nowMs: fixedNowMs,
      broadcastServerRealtime: false,
    },
    db
  );
  assert.equal(res1.diff, 6000);
  assert.equal(res1.todaySyncedSteps, 6000);
  assert.equal(res1.stepCount, 6000);
  assert.equal(res1.dailyLogBonus, 10);
  assert.equal(res1.earnedPoints, 10);
  assert.equal(res1.points, 110);

  const statusAfterQuick = await getTodaySyncStatus(1, 1, fixedNowMs, db);
  assert.equal(statusAfterQuick.lastSource, 'quick_url');
  assert.equal(statusAfterQuick.todaySyncedSteps, 6000);

  // 2) Later in the evening, Android Shortcut sends 9,200 steps -> adds only +3,200 delta and 0 coins
  const res2 = await recordStepsWithRewards(
    {
      userId: 1,
      mode: 'daily_sync',
      stepsInput: 9200,
      source: 'android_shortcut',
      nowMs: fixedNowMs + 3600_000,
      broadcastServerRealtime: false,
    },
    db
  );
  assert.equal(res2.diff, 3200);
  assert.equal(res2.todaySyncedSteps, 9200);
  assert.equal(res2.stepCount, 9200);
  assert.equal(res2.dailyLogBonus, 0); // Already got daily log bonus today
  assert.equal(res2.earnedPoints, 0);
  assert.equal(res2.points, 110);

  // Verify cheer sender receives NO dividend payout
  const cheerSenderRes = await db.execute(`SELECT points FROM users WHERE id = 2`);
  assert.equal(Number(cheerSenderRes.rows[0]?.points), 100);

  // 3) Duplicate/lower sync (9,000) does not double count
  const res3 = await recordStepsWithRewards(
    {
      userId: 1,
      mode: 'daily_sync',
      stepsInput: 9000,
      source: 'android_shortcut',
      nowMs: fixedNowMs + 7200_000,
      broadcastServerRealtime: false,
    },
    db
  );
  assert.equal(res3.alreadySynced, true);
  assert.equal(res3.diff, 0);
  assert.equal(res3.stepCount, 9200);

  const logs = await db.execute(`SELECT note FROM step_logs ORDER BY id ASC`);
  assert.equal(logs.rows.length, 2);
  assert.match(String(logs.rows[0].note), /หน้ากรอกก้าวด่วน/);
  assert.match(String(logs.rows[1].note), /Android Auto Sync/);
});

test('/steps quick entry page stays 100% zero-3D with no Three.js imports', () => {
  const quickPageSrc = fs.readFileSync(path.join(repoRoot, 'app', 'steps', 'page.tsx'), 'utf8');
  assert.equal(/from\s+['"]three['"]/.test(quickPageSrc), false);
  assert.equal(/character_3d/.test(quickPageSrc), false);
});
