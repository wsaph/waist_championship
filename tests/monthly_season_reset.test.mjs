process.env.TURSO_DATABASE_URL = ':memory:';
delete process.env.TURSO_AUTH_TOKEN;

import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';

const { ensureSchemaOnClient } = await import('@/lib/turso_client');
const {
  buildMonthlySeasonName,
  formatThaiMonthFull,
  formatThaiMonthShort,
  getBangkokMonthCountdown,
  getBangkokMonthKey,
  getMonthEndDate,
} = await import('@/lib/monthly_season_helpers');
const {
  ensureCurrentMonthlySeason,
  getMonthlyHallOfFame,
} = await import('@/lib/monthly_season');
const { recordStepsWithRewards } = await import('@/lib/health_sync');

test('Bangkok month key and calendar helpers flip accurately at 00:00:00 Asia/Bangkok on the 1st', () => {
  // 2026-12-31 23:59:59 +07:00 = 2026-12-31 16:59:59 UTC -> still 2026-12
  assert.equal(getBangkokMonthKey(Date.parse('2026-12-31T23:59:59+07:00')), '2026-12');
  // 2027-01-01 00:00:00 +07:00 = 2026-12-31 17:00:00 UTC -> flips to 2027-01
  assert.equal(getBangkokMonthKey(Date.parse('2027-01-01T00:00:00+07:00')), '2027-01');

  assert.equal(getMonthEndDate('2026-12'), '2026-12-31');
  assert.equal(getMonthEndDate('2027-02'), '2027-02-28');
  assert.equal(getMonthEndDate('2028-02'), '2028-02-29'); // leap year
  assert.equal(getMonthEndDate('2027-04'), '2027-04-30');

  assert.equal(formatThaiMonthShort('2026-12'), 'ธ.ค. 2569');
  assert.equal(formatThaiMonthFull('2026-12'), 'ธันวาคม 2569');
  assert.equal(formatThaiMonthShort('2027-01'), 'ม.ค. 2570');
  assert.equal(buildMonthlySeasonName('2027-01'), 'Step Challenge ประจำเดือน มกราคม 2570');

  const countdown = getBangkokMonthCountdown(Date.parse('2026-12-25T10:00:00+07:00'));
  assert.equal(countdown.monthKey, '2026-12');
  assert.equal(countdown.dayOfMonth, 25);
  assert.equal(countdown.totalDays, 31);
  assert.equal(countdown.daysLeft, 6);
  assert.equal(countdown.nextResetThaiLabel, '1 ม.ค. 2570');
});

test('Auto monthly reset adopts legacy in-period season without wiping steps, then rolls over on 1st preserving side goals & archiving history', async () => {
  const db = createClient({ url: ':memory:' });
  await ensureSchemaOnClient(db);

  // Replace seeded season with a legacy pre-monthly-reset Season 1 (month_key = '')
  await db.execute(`DELETE FROM seasons`);
  await db.execute({
    sql: `INSERT INTO seasons (id, name, end_date, step_target, month_key, is_active) VALUES (1, ?, '2026-12-31', 250000, '', 1)`,
    args: ['SEASON 1: ขุนศึกเพาะกาย & สลัดพุงมังกร'],
  });

  await db.batch(
    [
      `INSERT INTO users (id, name, avatar_emoji, color_hex, start_weight, goal_weight, points) VALUES (1, 'อลิซ', '🐰', '#34d399', 62, 54, 100)`,
      `INSERT INTO users (id, name, avatar_emoji, color_hex, start_weight, goal_weight, points) VALUES (2, 'บ๊อบ', '🐻', '#38bdf8', 78, 70, 100)`,
      `INSERT INTO season_entries (season_id, user_id, goal_type, start_val, current_val, target_val, step_count) VALUES (1, 1, 'waist_loss', 34, 31.5, 28, 260000)`,
      `INSERT INTO season_entries (season_id, user_id, goal_type, start_val, current_val, target_val, step_count) VALUES (1, 2, 'weight_loss', 78, 74.2, 70, 145000)`,
    ],
    'write'
  );

  // 1) Mid-December check: adopts legacy Season 1 into 2026-12 WITHOUT resetting existing steps
  const decMs = Date.parse('2026-12-15T12:00:00+07:00');
  const decSeason = await ensureCurrentMonthlySeason(db, decMs);
  assert.equal(decSeason.id, 1);
  assert.equal(decSeason.monthKey, '2026-12');
  assert.equal(decSeason.stepTarget, 250000);
  assert.equal(decSeason.rolledOver, false);

  const decAlice = await db.execute(`SELECT step_count, current_val FROM season_entries WHERE season_id = 1 AND user_id = 1`);
  assert.equal(Number(decAlice.rows[0].step_count), 260000);
  assert.equal(Number(decAlice.rows[0].current_val), 31.5);

  // 2) Midnight rollover on Jan 1, 2027 00:00:01 BKK -> creates new season, resets step_count to 0, preserves side goals
  const janMs = Date.parse('2027-01-01T00:00:01+07:00');
  const janSeason = await ensureCurrentMonthlySeason(db, janMs);
  assert.notEqual(janSeason.id, 1);
  assert.equal(janSeason.monthKey, '2027-01');
  assert.equal(janSeason.endDate, '2027-01-31');
  assert.equal(janSeason.stepTarget, 250000); // inherited custom admin target!
  assert.equal(janSeason.rolledOver, true);

  // Old December season is now archived (is_active = 0) and still holds exact step counts
  const decRow = await db.execute(`SELECT is_active, month_key FROM seasons WHERE id = 1`);
  assert.equal(Number(decRow.rows[0].is_active), 0);
  assert.equal(String(decRow.rows[0].month_key), '2026-12');
  const archivedDecAlice = await db.execute(`SELECT step_count FROM season_entries WHERE season_id = 1 AND user_id = 1`);
  assert.equal(Number(archivedDecAlice.rows[0].step_count), 260000);

  // New January entries exist with step_count = 0 and preserved side goals!
  const janAlice = await db.execute({
    sql: `SELECT goal_type, start_val, current_val, target_val, step_count FROM season_entries WHERE season_id = ? AND user_id = 1`,
    args: [janSeason.id],
  });
  assert.equal(String(janAlice.rows[0].goal_type), 'waist_loss');
  assert.equal(Number(janAlice.rows[0].start_val), 34);
  assert.equal(Number(janAlice.rows[0].current_val), 31.5);
  assert.equal(Number(janAlice.rows[0].target_val), 28);
  assert.equal(Number(janAlice.rows[0].step_count), 0);

  const janBob = await db.execute({
    sql: `SELECT goal_type, current_val, step_count FROM season_entries WHERE season_id = ? AND user_id = 2`,
    args: [janSeason.id],
  });
  assert.equal(String(janBob.rows[0].goal_type), 'weight_loss');
  assert.equal(Number(janBob.rows[0].current_val), 74.2);
  assert.equal(Number(janBob.rows[0].step_count), 0);

  // 3) Stale client sending old seasonId=1 on Jan 1 MUST still record into new Jan season!
  const syncRes = await recordStepsWithRewards(
    {
      userId: 1,
      mode: 'daily_sync',
      stepsInput: 8500,
      seasonId: 1, // stale seasonId from tab open overnight!
      source: 'quick_url',
      nowMs: Date.parse('2027-01-01T08:30:00+07:00'),
    },
    db
  );
  assert.equal(syncRes.seasonId, janSeason.id);
  assert.equal(syncRes.monthKey, '2027-01');
  assert.equal(syncRes.stepCount, 8500);
  assert.equal(syncRes.diff, 8500);

  // Dec archive remains completely untouched at 260,000
  const decStillIntact = await db.execute(`SELECT step_count FROM season_entries WHERE season_id = 1 AND user_id = 1`);
  assert.equal(Number(decStillIntact.rows[0].step_count), 260000);

  // 4) Monthly Hall of Fame & All-Time Leaders aggregate accurately across both months
  const hof = await getMonthlyHallOfFame(db, Date.parse('2027-01-01T09:00:00+07:00'));
  assert.equal(hof.months.length, 2);
  assert.equal(hof.months[0].monthKey, '2027-01');
  assert.equal(hof.months[0].isActive, true);
  assert.equal(hof.months[0].totalSteps, 8500);

  assert.equal(hof.months[1].monthKey, '2026-12');
  assert.equal(hof.months[1].isActive, false);
  assert.equal(hof.months[1].finisherCount, 1); // Alice hit 260k >= 250k
  assert.equal(hof.months[1].totalSteps, 405000);
  assert.equal(hof.months[1].topRankings[0].userId, 1);
  assert.equal(hof.months[1].topRankings[0].reachedTarget, true);

  assert.equal(hof.allTimeLeaders[0].userId, 1);
  assert.equal(hof.allTimeLeaders[0].totalSteps, 268500);
  assert.equal(hof.allTimeLeaders[0].monthsCompleted, 1);
  assert.equal(hof.allTimeLeaders[0].bestMonthSteps, 260000);
  assert.equal(hof.allTimeLeaders[0].activeMonths, 2);
});

test('Concurrent rollover calls at month boundary create exactly one monthly season and never duplicate entries', async () => {
  const db = createClient({ url: ':memory:' });
  await ensureSchemaOnClient(db);

  await db.execute(`DELETE FROM seasons`);
  await db.execute(
    `INSERT INTO seasons (id, name, end_date, step_target, month_key, is_active) VALUES (1, 'Step Challenge ประจำเดือน มกราคม 2570', '2027-01-31', 300000, '2027-01', 1)`
  );
  await db.execute(`INSERT INTO users (id, name, start_weight, goal_weight) VALUES (1, 'มินนี่', 60, 52)`);
  await db.execute(
    `INSERT INTO season_entries (season_id, user_id, goal_type, start_val, current_val, target_val, step_count) VALUES (1, 1, 'weight_loss', 60, 57.5, 52, 310000)`
  );

  const febMs = Date.parse('2027-02-01T00:00:00+07:00');
  const results = await Promise.all([
    ensureCurrentMonthlySeason(db, febMs),
    ensureCurrentMonthlySeason(db, febMs),
    ensureCurrentMonthlySeason(db, febMs),
    ensureCurrentMonthlySeason(db, febMs),
    ensureCurrentMonthlySeason(db, febMs),
  ]);

  const uniqueIds = new Set(results.map((r) => r.id));
  assert.equal(uniqueIds.size, 1);
  assert.ok(results.every((r) => r.monthKey === '2027-02' && r.endDate === '2027-02-28'));

  const febCount = await db.execute(`SELECT COUNT(*) AS cnt FROM seasons WHERE month_key = '2027-02'`);
  assert.equal(Number(febCount.rows[0].cnt), 1);

  const activeCount = await db.execute(`SELECT COUNT(*) AS cnt FROM seasons WHERE is_active = 1`);
  assert.equal(Number(activeCount.rows[0].cnt), 1);

  const entries = await db.execute({
    sql: `SELECT step_count, current_val FROM season_entries WHERE season_id = ? AND user_id = 1`,
    args: [results[0].id],
  });
  assert.equal(entries.rows.length, 1);
  assert.equal(Number(entries.rows[0].step_count), 0);
  assert.equal(Number(entries.rows[0].current_val), 57.5);
});

test('Expired legacy season with past end_date archives itself and rolls over into the current month immediately', async () => {
  const db = createClient({ url: ':memory:' });
  await ensureSchemaOnClient(db);

  await db.execute(`DELETE FROM seasons`);
  await db.execute(
    `INSERT INTO seasons (id, name, end_date, step_target, month_key, is_active) VALUES (1, 'SEASON 1: ขุนศึกเพาะกาย & สลัดพุงมังกร', '2026-12-31', 300000, '', 1)`
  );
  await db.execute(`INSERT INTO users (id, name, start_weight, goal_weight) VALUES (1, 'เคน', 70, 65)`);
  await db.execute(
    `INSERT INTO season_entries (season_id, user_id, goal_type, start_val, current_val, target_val, step_count) VALUES (1, 1, 'weight_loss', 70, 68, 65, 195000)`
  );

  const jan2Ms = Date.parse('2027-01-02T10:00:00+07:00');
  const active = await ensureCurrentMonthlySeason(db, jan2Ms);
  assert.notEqual(active.id, 1);
  assert.equal(active.monthKey, '2027-01');
  assert.equal(active.rolledOver, true);

  const legacyRow = await db.execute(`SELECT month_key, is_active FROM seasons WHERE id = 1`);
  assert.equal(String(legacyRow.rows[0].month_key), '2026-12');
  assert.equal(Number(legacyRow.rows[0].is_active), 0);

  const newEntry = await db.execute({
    sql: `SELECT step_count, current_val FROM season_entries WHERE season_id = ? AND user_id = 1`,
    args: [active.id],
  });
  assert.equal(Number(newEntry.rows[0].step_count), 0);
  assert.equal(Number(newEntry.rows[0].current_val), 68);
});
