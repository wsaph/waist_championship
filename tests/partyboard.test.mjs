import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import * as THREE from 'three';

const {
  PARTYBOARD_FINISH_TILE,
  PARTYBOARD_DEFAULT_MAX_ROUNDS,
  PARTYBOARD_TILES,
  PARTYBOARD_ITEMS,
  PARTYBOARD_ITEM_LIST,
  PARTYBOARD_BOT_PRESETS,
  advanceWithExactFinishBounce,
  createInitialPartyBoardState,
  applyUsePartyItem,
  applyDiceRoll,
  applyDuelChoice,
  resolveDuelOutcome,
  computePartyBoardRankings,
  decideBotTurnAction,
  pickBotDuelMove,
} = await import('@/engine/physics/partyboard_rules');

const { buildSportsZoneStructureObstacles, resolveCircleVsObstacle } = await import(
  '@/engine/physics/island_collision'
);
const { createPartyBoardIslandZone, PARTYBOARD_DEFAULT_POS } = await import(
  '../games/partyboard/islandZone3d.ts'
);
const { ensurePartyBoardSchema } = await import('../games/partyboard/schema.ts');
const { listPartyBoardLeaderboard, recordPartyBoardMatchStat } = await import(
  '../games/partyboard/server.ts'
);

function makeRoster() {
  return [
    { slotId: 'p1', userId: 1, name: 'มีนา', emoji: '🐰', colorHex: '#38bdf8', isBot: false },
    { slotId: 'p2', userId: 2, name: 'ไคโตะ', emoji: '🦊', colorHex: '#f43f5e', isBot: false },
    { slotId: 'b1', userId: -1, name: 'บอทซัมเมอร์', emoji: '🐻', colorHex: '#f59e0b', isBot: true },
  ];
}

function makeMockElement(tag = 'div') {
  const children = [];
  const styleProps = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    innerHTML: '',
    onclick: null,
    children,
    style: {
      opacity: '1',
      setProperty(k, v) {
        styleProps.set(k, v);
      },
      getPropertyValue(k) {
        return styleProps.get(k) || '';
      },
    },
    appendChild(child) {
      child.parentElement = el;
      children.push(child);
      return child;
    },
    remove() {
      if (el.parentElement) {
        const idx = el.parentElement.children.indexOf(el);
        if (idx !== -1) el.parentElement.children.splice(idx, 1);
        el.parentElement = null;
      }
    },
  };
  return el;
}

test('PARTYBOARD_TILES has 31 valid tiles (0..30) with normalized layout and chain-free ladders/slides', () => {
  assert.equal(PARTYBOARD_TILES.length, PARTYBOARD_FINISH_TILE + 1);
  assert.equal(PARTYBOARD_TILES[0].kind, 'start');
  assert.equal(PARTYBOARD_TILES[PARTYBOARD_FINISH_TILE].kind, 'finish');

  let ladders = 0;
  let slides = 0;
  for (let i = 0; i < PARTYBOARD_TILES.length; i++) {
    const t = PARTYBOARD_TILES[i];
    assert.equal(t.index, i);
    assert.ok(t.nx > 0 && t.nx < 1, `Tile ${i} nx out of (0,1): ${t.nx}`);
    assert.ok(t.ny > 0 && t.ny < 1, `Tile ${i} ny out of (0,1): ${t.ny}`);

    if (t.kind === 'ladder') {
      ladders++;
      assert.ok(typeof t.targetTile === 'number' && t.targetTile > i && t.targetTile < PARTYBOARD_FINISH_TILE);
      const dest = PARTYBOARD_TILES[t.targetTile];
      assert.notEqual(dest.kind, 'ladder', `Ladder ${i} should not chain into another ladder`);
      assert.notEqual(dest.kind, 'slide', `Ladder ${i} should not land directly on a slide`);
    }
    if (t.kind === 'slide') {
      slides++;
      assert.ok(typeof t.targetTile === 'number' && t.targetTile >= 1 && t.targetTile < i);
      const dest = PARTYBOARD_TILES[t.targetTile];
      assert.notEqual(dest.kind, 'slide', `Slide ${i} should not chain into another slide`);
      assert.notEqual(dest.kind, 'ladder', `Slide ${i} should not bounce into a ladder`);
    }
  }
  assert.equal(ladders, 3);
  assert.equal(slides, 3);
});

test('advanceWithExactFinishBounce lands cleanly on 30 and bounces step-by-step on overshoot', () => {
  const exact = advanceWithExactFinishBounce(28, 2);
  assert.equal(exact.landedTile, 30);
  assert.deepEqual(exact.path, [29, 30]);
  assert.equal(exact.bounced, false);

  const overshoot = advanceWithExactFinishBounce(28, 5);
  assert.equal(overshoot.landedTile, 27);
  assert.deepEqual(overshoot.path, [29, 30, 29, 28, 27]);
  assert.equal(overshoot.bounced, true);

  const from29Roll6 = advanceWithExactFinishBounce(29, 6);
  assert.equal(from29Roll6.landedTile, 25);
  assert.deepEqual(from29Roll6.path, [30, 29, 28, 27, 26, 25]);
  assert.equal(from29Roll6.bounced, true);

  const zeroSteps = advanceWithExactFinishBounce(10, 0);
  assert.equal(zeroSteps.landedTile, 10);
  assert.deepEqual(zeroSteps.path, []);
  assert.equal(zeroSteps.bounced, false);
});

test('Tile effects resolve accurately: coin, ladder, boost, trap, item, slide, swap, duel, exact finish & bounce', () => {
  // Coin tile (2): +15 partyCoins
  let s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s = applyDiceRoll(s, 0, { forcedDice: [2], nowMs: 1100 });
  assert.equal(s.players[0].tile, 2);
  assert.equal(s.players[0].partyCoins, 15);
  assert.equal(s.currentTurnIndex, 1);

  // Ladder tile (3 -> 10)
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  assert.equal(s.players[0].tile, 10);
  assert.equal(s.players[0].laddersClimbed, 1);
  assert.equal(s.lastRoll?.specialJump?.kind, 'ladder');

  // Item tile (4): grants an item from PARTYBOARD_ITEM_LIST
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s = applyDiceRoll(s, 0, { forcedDice: [4], rng: () => 0.0, nowMs: 1100 });
  assert.equal(s.players[0].tile, 4);
  assert.ok(PARTYBOARD_ITEM_LIST.includes(s.players[0].heldItem));

  // Boost tile (5): +2 -> tile 7
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s = applyDiceRoll(s, 0, { forcedDice: [5], nowMs: 1100 });
  assert.equal(s.players[0].tile, 7);
  assert.equal(s.lastRoll?.specialJump?.kind, 'boost');

  // Trap tile (8): -2 -> tile 6 (and blocked by shield!)
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 5;
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  assert.equal(s.players[0].tile, 6);
  assert.equal(s.lastRoll?.specialJump?.kind, 'trap');

  // Trap tile (8) with shield: stays on 8 and consumes shield
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 5;
  s.players[0].hasShield = true;
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  assert.equal(s.players[0].tile, 8);
  assert.equal(s.players[0].hasShield, false);

  // Slide tile (15 -> 9) without shield vs with shield
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 12;
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  assert.equal(s.players[0].tile, 9);
  assert.equal(s.lastRoll?.specialJump?.kind, 'slide');

  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 12;
  s.players[0].hasShield = true;
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  assert.equal(s.players[0].tile, 15);
  assert.equal(s.players[0].hasShield, false);

  // Swap tile (19): swaps tile with the leader ahead (unless leader has shield)
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 16;
  s.players[1].tile = 26;
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  assert.equal(s.players[0].tile, 26);
  assert.equal(s.players[1].tile, 19);
  assert.equal(s.lastRoll?.specialJump?.kind, 'swap');

  // Exact roll finish on tile 30 -> immediate win
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 26;
  s = applyDiceRoll(s, 0, { forcedDice: [4], nowMs: 1100 });
  assert.equal(s.phase, 'finished');
  assert.equal(s.winnerSlotId, 'p1');
  assert.equal(s.players[0].tile, 30);

  // Overshoot bounce-back landing on slide tile 29 -> slides all the way to 20!
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 28;
  // 28 + 3 -> 29 -> 30 -> 29 (slide 29 -> 20!)
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  assert.equal(s.phase, 'playing');
  assert.equal(s.lastRoll?.bouncedFromFinish, true);
  assert.equal(s.players[0].tile, 20);
  assert.equal(s.lastRoll?.specialJump?.kind, 'slide');
});

test('All 4 items (double_dice, shield, banana, magnet) behave according to specification', () => {
  // 1. double_dice: arms 2 dice on next roll and clears after rolling
  let s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].heldItem = 'double_dice';
  s = applyUsePartyItem(s, 0, 1050);
  assert.equal(s.players[0].heldItem, null);
  assert.equal(s.players[0].doubleDiceArmed, true);
  assert.equal(s.currentTurnIndex, 0); // still player 0's turn to roll!
  s = applyDiceRoll(s, 0, { rng: () => 0.0, nowMs: 1100 }); // two 1s = 2 -> coin tile
  assert.equal(s.lastRoll?.dice.length, 2);
  assert.equal(s.players[0].doubleDiceArmed, false);

  // 2. shield: enables hasShield
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].heldItem = 'shield';
  s = applyUsePartyItem(s, 0, 1050);
  assert.equal(s.players[0].hasShield, true);
  assert.equal(s.players[0].heldItem, null);

  // 3. banana: knocks leader back 2 tiles (or breaks leader's shield)
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].heldItem = 'banana';
  s.players[1].tile = 18;
  s = applyUsePartyItem(s, 0, 1050);
  assert.equal(s.players[1].tile, 16);

  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].heldItem = 'banana';
  s.players[1].tile = 18;
  s.players[1].hasShield = true;
  s = applyUsePartyItem(s, 0, 1050);
  assert.equal(s.players[1].tile, 18);
  assert.equal(s.players[1].hasShield, false);

  // 4. magnet: pulls +3 tiles with exact-finish bounce (27 + 3 = 30 wins immediately!)
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 27;
  s.players[0].heldItem = 'magnet';
  s = applyUsePartyItem(s, 0, 1050);
  assert.equal(s.phase, 'finished');
  assert.equal(s.winnerSlotId, 'p1');
  assert.equal(s.players[0].tile, 30);

  // Magnet overshoot bounces: 29 + 3 -> 30 -> 29 -> 28
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 29;
  s.players[0].heldItem = 'magnet';
  s = applyUsePartyItem(s, 0, 1050);
  assert.equal(s.phase, 'playing');
  assert.equal(s.players[0].tile, 28);
});

test('RPS Duel tile (11 & 25) enters duel phase, resolves win/lose/draw/shield/timeout, and advances turn', () => {
  // Land on Duel tile 11
  let s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 8;
  s.players[1].tile = 14;
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  assert.equal(s.phase, 'duel');
  assert.ok(s.duel);
  assert.equal(s.duel.challengerSlotId, 'p1');
  assert.equal(s.duel.opponentSlotId, 'p2');

  // Challenger picks rock, opponent picks scissors -> challenger wins (+3 -> 14), opponent loses (-2 -> 12)
  s = applyDuelChoice(s, 'p1', 'rock', 1200);
  assert.equal(s.phase, 'duel'); // still waiting for opponent
  s = applyDuelChoice(s, 'p2', 'scissors', 1300);
  assert.equal(s.phase, 'playing');
  assert.equal(s.duel, null);
  assert.equal(s.players[0].tile, 14);
  assert.equal(s.players[1].tile, 12);
  assert.equal(s.currentTurnIndex, 1);

  // Draw duel -> neither player moves
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 8;
  s.players[1].tile = 14;
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  s = applyDuelChoice(s, 'p1', 'paper', 1200);
  s = applyDuelChoice(s, 'p2', 'paper', 1300);
  assert.equal(s.phase, 'playing');
  assert.equal(s.players[0].tile, 11);
  assert.equal(s.players[1].tile, 14);

  // Timeout auto-resolution picks random moves so duel never deadlocks
  s = createInitialPartyBoardState(makeRoster(), { nowMs: 1000 });
  s.players[0].tile = 8;
  s.players[1].tile = 14;
  s = applyDiceRoll(s, 0, { forcedDice: [3], nowMs: 1100 });
  s = resolveDuelOutcome(s, { rng: () => 0.0, nowMs: 8000 });
  assert.equal(s.phase, 'playing');
  assert.equal(s.duel, null);
});

test('Full 4-bot match simulation completes cleanly within maxRounds and produces valid rankings', () => {
  const bots = [
    { slotId: 'p1', userId: 1, name: 'มีนา', emoji: '🐰', colorHex: '#38bdf8', isBot: true },
    ...PARTYBOARD_BOT_PRESETS.slice(0, 3).map((b, i) => ({ ...b, slotId: `bot_${i + 1}` })),
  ];

  // Deterministic PRNG (LCG)
  let seed = 424242;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  let state = createInitialPartyBoardState(bots, {
    maxRounds: PARTYBOARD_DEFAULT_MAX_ROUNDS,
    nowMs: 1000,
  });

  let guardSteps = 0;
  while (state.phase !== 'finished' && guardSteps < 400) {
    guardSteps++;
    if (state.phase === 'duel' && state.duel) {
      const m1 = pickBotDuelMove(rng);
      const m2 = pickBotDuelMove(rng);
      state = applyDuelChoice(state, state.duel.challengerSlotId, m1, 1000 + guardSteps * 100);
      if (state.phase === 'duel' && state.duel) {
        state = applyDuelChoice(state, state.duel.opponentSlotId, m2, 1050 + guardSteps * 100);
      }
    } else {
      const idx = state.currentTurnIndex;
      const action = decideBotTurnAction(state, idx);
      if (action === 'use_item') {
        state = applyUsePartyItem(state, idx, 1000 + guardSteps * 100);
      } else {
        state = applyDiceRoll(state, idx, { rng, nowMs: 1000 + guardSteps * 100 });
      }
    }
  }

  assert.equal(state.phase, 'finished', 'Match must finish within round cap');
  assert.ok(state.winnerSlotId, 'Finished match must declare a winner');
  assert.ok(state.round <= PARTYBOARD_DEFAULT_MAX_ROUNDS);
  assert.ok(Object.keys(PARTYBOARD_ITEMS).length === 4);

  const rankings = computePartyBoardRankings(state);
  assert.equal(rankings.length, 4);
  assert.equal(rankings[0].slotId, state.winnerSlotId);
  for (let i = 1; i < rankings.length; i++) {
    assert.ok(rankings[i - 1].tile >= rankings[i].tile);
  }
});

test('3D PartyBoard pavilion mounts cleanly at non-overlapping (58.5, 26.5), adds table obstacle, and disposes completely', () => {
  if (typeof globalThis.document === 'undefined') {
    globalThis.document = { createElement: (tag) => makeMockElement(tag) };
  }

  // Verify generous clearance from East Sports Park & south-east landmarks
  const neighbors = [
    { name: 'Sumo Dohyo', x: 50.0, z: 15.5, minDist: 10.0 },
    { name: 'Taekwondo Dojang', x: 67.5, z: 15.5, minDist: 10.0 },
    { name: 'Japanese Ryokan', x: 40.0, z: 34.5, minDist: 15.0 },
    { name: 'Coastal Gazebo #4', x: 58.0, z: 36.5, minDist: 8.5 },
  ];
  for (const nb of neighbors) {
    const dist = Math.hypot(PARTYBOARD_DEFAULT_POS.x - nb.x, PARTYBOARD_DEFAULT_POS.z - nb.z);
    assert.ok(
      dist >= nb.minDist,
      `PartyBoard pavilion (${PARTYBOARD_DEFAULT_POS.x}, ${PARTYBOARD_DEFAULT_POS.z}) is too close to ${nb.name}: ${dist.toFixed(2)}m`
    );
  }

  // Verify obstacle collider pushes walking avatar cleanly outside center table
  const obstacles = buildSportsZoneStructureObstacles({
    partyboard: { x: PARTYBOARD_DEFAULT_POS.x, z: PARTYBOARD_DEFAULT_POS.z, radius: 2.9 },
  });
  assert.equal(obstacles.length, 1);
  assert.equal(obstacles[0].id, 'sports_partyboard_table');
  const pushed = resolveCircleVsObstacle(
    PARTYBOARD_DEFAULT_POS.x + 1.0,
    PARTYBOARD_DEFAULT_POS.z,
    0.62,
    obstacles[0]
  );
  assert.equal(pushed.hit, true);
  assert.ok(
    Math.hypot(pushed.x - PARTYBOARD_DEFAULT_POS.x, pushed.z - PARTYBOARD_DEFAULT_POS.z) >= 3.51
  );

  // Mount & animate & dispose headless 3D pavilion
  const scene = new THREE.Scene();
  const labelsContainer = makeMockElement('div');
  const zone = createPartyBoardIslandZone({
    scene,
    labelsContainer,
    qualityTier: 'high',
    islandCenterX: 11.5,
    islandW: 102,
    islandD: 60,
    sportsPlazaX: 50,
    zoneOverrides: {
      partyboard: { x: 58.5, z: 26.5, rotY: -0.42, proximityRadius: 6.8 },
    },
    getPlayers: () => [],
    getLiveLobby: () => null,
    getWalkingSpectatorId: () => 1,
    isNearZone: () => false,
    focusCamera: () => {},
    walkSpectatorTo: () => {},
    openGame: () => {},
  });

  assert.equal(zone.gameId, 'partyboard');
  assert.equal(zone.position.x, 58.5);
  assert.equal(zone.position.z, 26.5);
  assert.equal(zone.proximityRadius, 6.8);
  assert.equal(labelsContainer.children.length, 1);

  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
  camera.position.set(58.5, 12, 42);
  camera.lookAt(58.5, 1, 26.5);
  camera.updateMatrixWorld();

  zone.update({ elapsed: 1.2, delta: 0.016, camera, viewportWidth: 1280, viewportHeight: 720 });
  zone.dispose();
  assert.equal(labelsContainer.children.length, 0);
  assert.equal(scene.children.length, 0);
});

test('PartyBoard SQLite schema, match stat recording, bestTurns improvement, and leaderboard ordering work cleanly', async () => {
  const db = createClient({ url: ':memory:' });
  await db.execute(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      avatar_emoji TEXT NOT NULL DEFAULT '🐰',
      points INTEGER NOT NULL DEFAULT 100
    )
  `);
  await db.execute(`INSERT INTO users (id, name, avatar_emoji) VALUES (1, 'มีนา', '🐰')`);
  await db.execute(`INSERT INTO users (id, name, avatar_emoji) VALUES (2, 'ไคโตะ', '🦊')`);

  const safeAlter = async (sql) => {
    try {
      await db.execute(sql);
    } catch {
      // column exists
    }
  };

  // Run twice to confirm idempotency
  await ensurePartyBoardSchema(db, safeAlter);
  await ensurePartyBoardSchema(db, safeAlter);

  // User 1 wins in 11 turns (2 ladders), then wins in 8 turns (bestTurns improves to 8), then loses in 15 turns (bestTurns stays 8)
  const first = await recordPartyBoardMatchStat(
    { userId: 1, won: true, turnsTaken: 11, laddersClimbed: 2 },
    db
  );
  assert.equal(first.wins, 1);
  assert.equal(first.gamesPlayed, 1);
  assert.equal(first.bestTurns, 11);
  assert.equal(first.totalLadders, 2);

  const second = await recordPartyBoardMatchStat(
    { userId: 1, won: true, turnsTaken: 8, laddersClimbed: 1 },
    db
  );
  assert.equal(second.wins, 2);
  assert.equal(second.gamesPlayed, 2);
  assert.equal(second.bestTurns, 8);
  assert.equal(second.totalLadders, 3);

  const third = await recordPartyBoardMatchStat(
    { userId: 1, won: false, turnsTaken: 15, laddersClimbed: 1 },
    db
  );
  assert.equal(third.wins, 2);
  assert.equal(third.gamesPlayed, 3);
  assert.equal(third.bestTurns, 8);
  assert.equal(third.totalLadders, 4);

  // User 2 wins once in 7 turns -> still ranked #2 because User 1 has 2 wins
  await recordPartyBoardMatchStat(
    { userId: 2, won: true, turnsTaken: 7, laddersClimbed: 3 },
    db
  );

  const board = await listPartyBoardLeaderboard(db, 10);
  assert.equal(board.length, 2);
  assert.equal(board[0].userId, 1);
  assert.equal(board[0].wins, 2);
  assert.equal(board[0].bestTurns, 8);
  assert.equal(board[1].userId, 2);
  assert.equal(board[1].wins, 1);
  assert.equal(board[1].bestTurns, 7);
});
