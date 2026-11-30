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
  TYCOON_BOARD_TILES,
  TYCOON_CONTINENTS,
  TYCOON_TILE_COUNT,
  computePlayerNetWorth,
  computeStartPassBonus,
  computeStepDiceClaim,
  getBoardTileTransform,
  getPawnGridOffset,
  resolveTollSettlement,
  selectTopActiveStepChasers,
} = await import('../src/engine/physics/tycoon_rules.ts');

const {
  ISLAND_BOARD_HALF_X,
  ISLAND_BOARD_HALF_Z,
  getIslandBoardTileWorldPos,
  getIslandPawnBoardSlotPos,
} = await import('../src/engine/entities/tycoon_board_entity.ts');

const { ensureTycoonSchemas } = await import('../lib/tycoon_schema.ts');
const {
  buyOrUpgradeCurrentTile,
  claimStepDiceForUser,
  getTycoonWorldSnapshot,
  performTycoonDiceRoll,
} = await import('../lib/tycoon_db.ts');

test('40-tile World Tour 4-Continent board places corners at 0, 10, 20, 30, transit hubs at 5/15/25/35, and unique grid offsets for 25 pawns', () => {
  assert.equal(TYCOON_TILE_COUNT, 40);
  assert.equal(TYCOON_BOARD_TILES.length, TYCOON_TILE_COUNT);
  assert.equal(TYCOON_CONTINENTS.length, 4);
  assert.equal(TYCOON_BOARD_TILES[0].kind, 'start');
  assert.ok(TYCOON_BOARD_TILES[0].shortName.includes('กรุงเทพ'));
  assert.equal(TYCOON_BOARD_TILES[10].kind, 'island');
  assert.equal(TYCOON_BOARD_TILES[20].kind, 'minigame');
  assert.equal(TYCOON_BOARD_TILES[30].kind, 'portal');
  assert.equal(TYCOON_BOARD_TILES[39].shortName, 'นิวยอร์ก');

  for (const cIdx of [0, 10, 20, 30]) {
    const tf = getBoardTileTransform(cIdx, 19.5);
    assert.equal(tf.isCorner, true);
  }
  for (const tIdx of [5, 15, 25, 35]) {
    assert.equal(TYCOON_BOARD_TILES[tIdx].district, 'คมนาคมระดับโลก');
  }

  // Verify 25 players standing on the exact same tile get 25 unique (dx, dz) coordinates
  const coords = new Set();
  for (let i = 0; i < 25; i++) {
    const off = getPawnGridOffset(i, 25, true);
    coords.add(`${off.dx.toFixed(3)},${off.dz.toFixed(3)}`);
  }
  assert.equal(coords.size, 25);
});

test('Step-to-Dice Engine converts 2,000 steps = 1 dice and enforces max 5 dice/day cap', () => {
  const res1 = computeStepDiceClaim({
    seasonSteps: 14500,
    totalStepsUsed: 0,
    dailyClaimedDate: '2026-11-29',
    dailyClaimedCount: 0,
    todayDateKey: '2026-11-29',
  });
  assert.equal(res1.claimableNow, 5);
  assert.equal(res1.stepsConsumed, 10000);
  assert.equal(res1.nextDailyCount, 5);

  const resNextDay = computeStepDiceClaim({
    seasonSteps: 14500,
    totalStepsUsed: 10000,
    dailyClaimedDate: '2026-11-29',
    dailyClaimedCount: 5,
    todayDateKey: '2026-11-30',
  });
  assert.equal(resNextDay.claimableNow, 2);
  assert.equal(resNextDay.stepsConsumed, 4000);
});

test('Toll settlement liquidates properties at 50% value when cash is short and locks on bankruptcy', () => {
  const payerTiles = [
    { tileIndex: 1, ownerId: 2, buildingLevel: 1, isFestival: false },
  ];
  const solvent = resolveTollSettlement({
    payerCash: 400,
    tollAmount: 800,
    payerTiles,
  });
  assert.equal(solvent.paidToOwner, 800);
  assert.equal(solvent.remainingCash, 100);
  assert.deepEqual(solvent.soldTileIndices, [1]);
  assert.equal(solvent.enteredBankruptLock, false);

  const bankrupt = resolveTollSettlement({
    payerCash: 100,
    tollAmount: 2500,
    payerTiles,
  });
  assert.equal(bankrupt.paidToOwner, 600);
  assert.equal(bankrupt.remainingCash, 0);
  assert.equal(bankrupt.enteredBankruptLock, true);

  const nw = computePlayerNetWorth(5000, payerTiles, 2);
  assert.equal(nw, 6000);

  const startBonus = computeStartPassBonus(50);
  assert.equal(startBonus.baseSalary, 2000);
  assert.equal(startBonus.weightBonus, 1000);
  assert.equal(startBonus.totalBonus, 3000);
});

test('SQLite Tycoon DB end-to-end: enrolls users, claims step dice, rolls, and builds landmarks', async () => {
  const db = createClient({ url: ':memory:' });
  const safeAlter = async (sql) => {
    try {
      await db.execute(sql);
    } catch {
      // ignore
    }
  };

  await db.execute(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      avatar_emoji TEXT DEFAULT '🐰',
      color_hex TEXT DEFAULT '#38bdf8',
      accessory TEXT DEFAULT 'headband',
      band_color TEXT DEFAULT '#FFE600',
      species TEXT DEFAULT 'bunny',
      breed TEXT DEFAULT '',
      equip_armor TEXT DEFAULT 'armor_none',
      equip_mount TEXT DEFAULT 'mount_cloud',
      equip_hat TEXT DEFAULT 'none',
      equip_face TEXT DEFAULT 'face_none',
      equip_weapon TEXT DEFAULT 'weapon_none',
      equip_wings TEXT DEFAULT 'wings_none',
      equip_aura TEXT DEFAULT 'aura_none',
      prop_colors TEXT DEFAULT '{}',
      start_weight REAL DEFAULT 70,
      goal_weight REAL DEFAULT 60,
      body_weight REAL DEFAULT 65,
      height_cm REAL DEFAULT 165
    )
  `);
  await db.execute(`
    CREATE TABLE seasons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      step_target INTEGER DEFAULT 300000,
      is_active INTEGER DEFAULT 1
    )
  `);
  await db.execute(`
    CREATE TABLE season_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      goal_type TEXT DEFAULT 'weight_loss',
      start_val REAL DEFAULT 70,
      current_val REAL DEFAULT 65,
      target_val REAL DEFAULT 60,
      step_count INTEGER DEFAULT 6200
    )
  `);
  await db.execute(`
    CREATE TABLE daily_step_syncs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      sync_date TEXT NOT NULL,
      max_synced_steps INTEGER DEFAULT 6200
    )
  `);

  await ensureTycoonSchemas(db, safeAlter);
  await db.execute(`INSERT INTO seasons (name, is_active) VALUES ('S1', 1)`);
  await db.execute(`INSERT INTO users (name) VALUES ('อลิซ'), ('บ็อบ')`);
  await db.execute(`INSERT INTO season_entries (season_id, user_id, step_count) VALUES (1, 1, 6200)`);

  const snap0 = await getTycoonWorldSnapshot(db);
  assert.equal(snap0.players.length, 2);
  assert.equal(snap0.tiles.length, 40);

  const claimRes = await claimStepDiceForUser(1, db);
  assert.equal(claimRes.claimed, 3);

  const rollRes = await performTycoonDiceRoll({
    userId: 1,
    isTestRoll: true,
    adminPin: '9999',
    forcedTotal: 2,
    db,
  });
  assert.equal(rollRes.roll.toTile, 2);

  const buyRes = await buyOrUpgradeCurrentTile(1, db);
  const tile2 = buyRes.snapshot.tiles[2];
  assert.equal(tile2.ownerId, 1);
  assert.equal(tile2.buildingLevel, 1);
});

test('Top 7 Active Chasers rule excludes >=100% finishers & food-stall slackers and promotes next ranks', () => {
  const ranked = [
    { id: 101, progressPct: 112, stepCount: 336000, stepTarget: 300000 },
    { id: 102, progressPct: 100, stepCount: 300000, stepTarget: 300000 },
    { id: 103, progressPct: 88, stepCount: 264000, stepTarget: 300000 },
    { id: 104, progressPct: 75, stepCount: 225000, stepTarget: 300000, isInFoodStall: true },
    { id: 105, progressPct: 72, stepCount: 216000, stepTarget: 300000 },
    { id: 106, progressPct: 64, stepCount: 192000, stepTarget: 300000 },
    { id: 107, progressPct: 58, stepCount: 174000, stepTarget: 300000 },
    { id: 108, progressPct: 51, stepCount: 153000, stepTarget: 300000 },
    { id: 109, progressPct: 44, stepCount: 132000, stepTarget: 300000 },
    { id: 110, progressPct: 39, stepCount: 117000, stepTarget: 300000 },
    { id: 111, progressPct: 25, stepCount: 75000, stepTarget: 300000 },
  ];

  const { activeChasers, finishers } = selectTopActiveStepChasers(ranked);
  assert.deepEqual(
    finishers.map((f) => f.id),
    [101, 102]
  );
  assert.deepEqual(
    activeChasers.map((c) => c.id),
    [103, 105, 106, 107, 108, 109, 110]
  );
});

test('Expanded 40-tile 2.5D island perimeter boardwalk keeps central plaza open and spaces 16 pawns widely', () => {
  assert.ok(ISLAND_BOARD_HALF_X >= 54);
  assert.ok(ISLAND_BOARD_HALF_Z >= 36);

  for (let idx = 0; idx < TYCOON_TILE_COUNT; idx++) {
    const pos = getIslandBoardTileWorldPos(idx);
    const outsideCentralPlaza = Math.abs(pos.x) >= 50 || Math.abs(pos.z) >= 34;
    assert.equal(outsideCentralPlaza, true, `Tile #${idx} must sit on outer 40-tile perimeter`);
  }

  const slots = Array.from({ length: 16 }, (_, i) => getIslandPawnBoardSlotPos(0, i, 16));
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const dist = Math.hypot(slots[i].x - slots[j].x, slots[i].z - slots[j].z);
      assert.ok(dist >= 1.1, `Pawns ${i} and ${j} too close: ${dist}`);
    }
  }
});
