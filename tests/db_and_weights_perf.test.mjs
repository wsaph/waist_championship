process.env.TURSO_DATABASE_URL = ':memory:';
delete process.env.TURSO_AUTH_TOKEN;

import './_ts_alias_loader.mjs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') {
      return nextResolve('next/server.js', context);
    }
    return nextResolve(specifier, context);
  },
});

const { CURRENT_SCHEMA_VERSION, ensureSchemaOnClient, turso } = await import('@/lib/turso_client');
const {
  formatWeakEtag,
  isWithinBangkokLunchPollWindow,
  matchesIfNoneMatch,
} = await import('@/lib/weights_perf_helpers');
const { GET: getWeights } = await import('@/app/api/weights/route');
const { GET: getShop } = await import('@/app/api/shop/route');

function wrapQueryCounter(rawClient) {
  const stats = { executeCount: 0, batchCount: 0, executedSql: [] };
  const proxy = new Proxy(rawClient, {
    get(target, prop) {
      if (prop === 'execute') {
        return async (...args) => {
          stats.executeCount++;
          const first = args[0];
          stats.executedSql.push(typeof first === 'string' ? first : first?.sql || '');
          return target.execute(...args);
        };
      }
      if (prop === 'batch') {
        return async (...args) => {
          stats.batchCount++;
          return target.batch(...args);
        };
      }
      const value = Reflect.get(target, prop);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { proxy, stats };
}

test('ensureSchemaOnClient creates schema_version + composite indexes once, then skips cold-start migrations in 1 query', async () => {
  const mem = createClient({ url: ':memory:' });

  const firstRun = await ensureSchemaOnClient(mem);
  assert.equal(firstRun.migrated, true);
  assert.equal(firstRun.fromVersion, 0);
  assert.equal(firstRun.toVersion, CURRENT_SCHEMA_VERSION);

  const verRes = await mem.execute(`SELECT id, version, updated_at FROM schema_version WHERE id = 1`);
  assert.equal(verRes.rows.length, 1);
  assert.equal(Number(verRes.rows[0].version), CURRENT_SCHEMA_VERSION);
  assert.ok(String(verRes.rows[0].updated_at || '').length > 0);

  const idxRes = await mem.execute(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND name IN (
      'idx_weight_logs_user_latest',
      'idx_interactions_created_target_kind',
      'idx_season_entries_season_user'
    )`
  );
  const idxNames = new Set(idxRes.rows.map((r) => String(r.name)));
  assert.equal(idxNames.has('idx_weight_logs_user_latest'), true);
  assert.equal(idxNames.has('idx_interactions_created_target_kind'), true);
  assert.equal(idxNames.has('idx_season_entries_season_user'), true);

  const seasonsRes = await mem.execute(`SELECT COUNT(*) AS cnt FROM seasons`);
  assert.equal(Number(seasonsRes.rows[0].cnt), 1);
  const tilesRes = await mem.execute(`SELECT COUNT(*) AS cnt FROM tycoon_tiles`);
  assert.equal(Number(tilesRes.rows[0].cnt), 40);

  // Second Cold Start must execute ONLY 1 query (`SELECT version FROM schema_version WHERE id = 1`)
  const { proxy, stats } = wrapQueryCounter(mem);
  const secondRun = await ensureSchemaOnClient(proxy);
  assert.equal(secondRun.migrated, false);
  assert.equal(secondRun.fromVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(stats.executeCount, 1);
  assert.equal(stats.batchCount, 0);
  assert.match(stats.executedSql[0], /SELECT version FROM schema_version WHERE id = 1/i);
});

test('ensureSchemaOnClient runs spectator->competitor UPDATE only once during v0 upgrade, never on subsequent cold starts', async () => {
  const mem = createClient({ url: ':memory:' });

  await mem.execute(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'competitor'
    )
  `);
  await mem.execute(`INSERT INTO users (name, role) VALUES ('LegacyUser', 'spectator')`);

  const upgradeRes = await ensureSchemaOnClient(mem);
  assert.equal(upgradeRes.migrated, true);
  assert.equal(upgradeRes.fromVersion, 0);

  const afterUpgrade = await mem.execute(`SELECT role FROM users WHERE name = 'LegacyUser'`);
  assert.equal(String(afterUpgrade.rows[0].role), 'competitor');

  // After upgrade, cold start must skip UPDATE completely
  await mem.execute(`INSERT INTO users (name, role) VALUES ('PostMigrationProbe', 'spectator')`);
  const coldStart = await ensureSchemaOnClient(mem);
  assert.equal(coldStart.migrated, false);

  const probeRow = await mem.execute(`SELECT role FROM users WHERE name = 'PostMigrationProbe'`);
  assert.equal(String(probeRow.rows[0].role), 'spectator');
});

test('Optimized /api/weights SQL queries use composite indexes and match UTC daily interaction boundaries', async () => {
  const mem = createClient({ url: ':memory:' });
  await ensureSchemaOnClient(mem);

  const latestPlan = await mem.execute(`
    EXPLAIN QUERY PLAN
    SELECT
      u.id,
      COALESCE(lw.weight, u.start_weight) AS current_weight,
      COALESCE(lw.excuse_tag, 'พร้อมลุย!') AS latest_taunt
    FROM users u
    LEFT JOIN weight_logs lw
      ON lw.id = (
        SELECT w2.id
        FROM weight_logs w2
        WHERE w2.user_id = u.id
        ORDER BY w2.logged_at DESC, w2.id DESC
        LIMIT 1
      )
    ORDER BY u.id ASC
  `);
  assert.match(
    latestPlan.rows.map((r) => String(r.detail)).join('\n'),
    /idx_weight_logs_user_latest/
  );

  const interPlan = await mem.execute(`
    EXPLAIN QUERY PLAN
    SELECT target_user_id, kind, COUNT(*) AS cnt
    FROM interactions
    WHERE created_at >= datetime('now', 'start of day')
      AND created_at < datetime('now', 'start of day', '+1 day')
    GROUP BY target_user_id, kind
  `);
  assert.match(
    interPlan.rows.map((r) => String(r.detail)).join('\n'),
    /COVERING INDEX idx_interactions_created_target_kind/
  );

  const entriesPlan = await mem.execute({
    sql: `
      EXPLAIN QUERY PLAN
      SELECT * FROM season_entries
      WHERE season_id = COALESCE(
        (SELECT id FROM seasons WHERE id = ? LIMIT 1),
        (SELECT id FROM seasons WHERE is_active = 1 ORDER BY id DESC LIMIT 1),
        (SELECT id FROM seasons ORDER BY id DESC LIMIT 1),
        1
      )
    `,
    args: [0],
  });
  assert.match(
    entriesPlan.rows.map((r) => String(r.detail)).join('\n'),
    /idx_season_entries_season_user/
  );

  await mem.execute(`INSERT INTO users (name, start_weight) VALUES ('Alice', 65), ('Bob', 70)`);
  await mem.execute(`
    INSERT INTO weight_logs (user_id, weight, excuse_tag, logged_at) VALUES
      (1, 64.5, 'Day 1', '2026-11-30 10:00:00'),
      (1, 63.2, 'Latest!', '2026-12-01 01:00:00')
  `);
  await mem.execute(`
    INSERT INTO interactions (target_user_id, kind, gift_item, created_at) VALUES
      (1, 'cheer', 'yesterday', datetime('now', 'start of day', '-1 second')),
      (1, 'cheer', 'today-start', datetime('now', 'start of day')),
      (1, 'cheer', 'today-end', datetime('now', 'start of day', '+1 day', '-1 second')),
      (1, 'tempt', 'tomorrow-start', datetime('now', 'start of day', '+1 day'))
  `);

  const rangeRes = await mem.execute(`
    SELECT target_user_id, kind, COUNT(*) AS cnt
    FROM interactions
    WHERE created_at >= datetime('now', 'start of day')
      AND created_at < datetime('now', 'start of day', '+1 day')
    GROUP BY target_user_id, kind
  `);
  const legacyRes = await mem.execute(`
    SELECT target_user_id, kind, COUNT(*) AS cnt
    FROM interactions
    WHERE date(created_at) = date('now')
    GROUP BY target_user_id, kind
  `);
  assert.deepEqual(rangeRes.rows, legacyRes.rows);
  assert.equal(rangeRes.rows.length, 1);
  assert.equal(Number(rangeRes.rows[0].cnt), 2);
});

test('GET /api/weights end-to-end: viewer-only unlockedItems, full equipped items, ETag/304, Session Guard kick, and GET /api/shop', async () => {
  await turso.batch(
    [
      {
        sql: `INSERT INTO users (name, start_weight, goal_weight, equip_hat, equip_armor, active_session_token)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: ['Alice', 65, 58, 'hat_crown', 'armor_knight', 'tok-alice-device-0001'],
      },
      {
        sql: `INSERT INTO users (name, start_weight, goal_weight, equip_hat, equip_armor, active_session_token)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: ['Bob', 75, 68, 'hat_beanie', 'armor_samurai', 'tok-bob-device-0002'],
      },
    ],
    'write'
  );

  await turso.batch(
    [
      { sql: `INSERT INTO user_items (user_id, item_id) VALUES (?, ?)`, args: [1, 'hat_crown'] },
      { sql: `INSERT INTO user_items (user_id, item_id) VALUES (?, ?)`, args: [1, 'wings_angel'] },
      { sql: `INSERT INTO user_items (user_id, item_id) VALUES (?, ?)`, args: [2, 'hat_beanie'] },
      { sql: `INSERT INTO user_items (user_id, item_id) VALUES (?, ?)`, args: [2, 'mount_dragon'] },
      {
        sql: `INSERT INTO weight_logs (user_id, weight, excuse_tag, logged_at) VALUES (?, ?, ?, ?)`,
        args: [1, 63.5, 'สู้ต่อ!', '2026-12-01 02:00:00'],
      },
      {
        sql: `INSERT INTO interactions (target_user_id, kind, gift_item, created_at) VALUES (1, 'cheer', 'fire', datetime('now', 'start of day'))`,
      },
      {
        sql: `INSERT INTO interactions (target_user_id, kind, gift_item, created_at) VALUES (1, 'cheer', 'old', datetime('now', 'start of day', '-1 second'))`,
      },
    ],
    'write'
  );

  // 1. Valid viewer request -> 200 OK with ETag, viewer unlockedItems only, all equipped fields preserved
  const req1 = new Request('http://localhost/api/weights?viewerId=1', {
    headers: { 'x-session-token': 'tok-alice-device-0001' },
  });
  const res1 = await getWeights(req1);
  assert.equal(res1.status, 200);
  const etag1 = res1.headers.get('etag');
  assert.ok(etag1 && etag1.startsWith('W/"'));
  assert.equal(res1.headers.get('vary'), 'x-session-token');

  const body1 = await res1.json();
  assert.equal(body1.viewerSessionValid, true);
  const alice = body1.participants.find((p) => p.id === 1);
  const bob = body1.participants.find((p) => p.id === 2);
  assert.ok(alice && bob);

  // Alice (viewer) receives her unlockedItems & private weight fields
  assert.equal(alice.currentWeight, 63.5);
  assert.equal(alice.taunt, 'สู้ต่อ!');
  assert.equal(alice.cheerCount, 1);
  assert.ok(Array.isArray(alice.unlockedItems));
  assert.equal(alice.unlockedItems.includes('wings_angel'), true);
  assert.equal(alice.unlockedItems.includes('mount_dragon'), false);

  // Bob (other player) omits unlockedItems to shrink payload, BUT keeps all 3D equipped fields
  assert.equal(bob.unlockedItems, undefined);
  assert.equal(bob.equipHat, 'hat_beanie');
  assert.equal(bob.equipArmor, 'armor_samurai');
  assert.equal(bob.startWeight, undefined);

  // 2. Conditional GET with matching If-None-Match -> 304 Not Modified (0-byte body)
  const req2 = new Request('http://localhost/api/weights?viewerId=1', {
    headers: {
      'x-session-token': 'tok-alice-device-0001',
      'if-none-match': etag1,
    },
  });
  const res2 = await getWeights(req2);
  assert.equal(res2.status, 304);
  assert.equal(res2.headers.get('etag'), etag1);
  assert.equal(await res2.text(), '');

  // 3. Session Guard Kick: another device overwrites active_session_token -> MUST return 200 (never 304) with viewerSessionValid: false
  await turso.execute({
    sql: `UPDATE users SET active_session_token = ? WHERE id = 1`,
    args: ['tok-alice-device-0002-new'],
  });
  const req3 = new Request('http://localhost/api/weights?viewerId=1', {
    headers: {
      'x-session-token': 'tok-alice-device-0001',
      'if-none-match': etag1,
    },
  });
  const res3 = await getWeights(req3);
  assert.equal(res3.status, 200);
  const body3 = await res3.json();
  assert.equal(body3.viewerSessionValid, false);
  const kickedAlice = body3.participants.find((p) => p.id === 1);
  assert.equal(kickedAlice.unlockedItems, undefined);
  assert.equal(kickedAlice.startWeight, undefined);

  // 4. On-demand Gift Modal lookup: GET /api/shop?userId=2 returns Bob's unlockedItems
  const shopRes = await getShop(new Request('http://localhost/api/shop?userId=2'));
  assert.equal(shopRes.status, 200);
  const shopData = await shopRes.json();
  assert.equal(shopData.userId, 2);
  assert.equal(shopData.unlockedItems.includes('mount_dragon'), true);
  assert.equal(shopData.unlockedItems.includes('hat_beanie'), true);
});

test('isWithinBangkokLunchPollWindow matches Mon-Fri 11:58-13:02 Asia/Bangkok and rejects outside hours/weekends', () => {
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-01T11:57:59+07:00')), false);
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-01T11:58:00+07:00')), true);
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-01T12:00:00+07:00')), true);
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-01T12:45:30+07:00')), true);
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-01T13:02:59+07:00')), true);
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-01T13:03:00+07:00')), false);
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-01T00:00:00+07:00')), false);

  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-04T12:15:00+07:00')), true);
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-05T12:15:00+07:00')), false);
  assert.equal(isWithinBangkokLunchPollWindow(Date.parse('2026-12-06T12:15:00+07:00')), false);
});

test('ETag formatting and If-None-Match matching support weak/strong tags, multi-value headers, and wildcards', () => {
  const etag = formatWeakEtag('abc123XYZ');
  assert.equal(etag, 'W/"abc123XYZ"');

  assert.equal(matchesIfNoneMatch('W/"abc123XYZ"', etag), true);
  assert.equal(matchesIfNoneMatch('"abc123XYZ"', etag), true);
  assert.equal(matchesIfNoneMatch('W/"other", W/"abc123XYZ"', etag), true);
  assert.equal(matchesIfNoneMatch('*', etag), true);
  assert.equal(matchesIfNoneMatch('W/"different"', etag), false);
  assert.equal(matchesIfNoneMatch('', etag), false);
  assert.equal(matchesIfNoneMatch(null, etag), false);
});
