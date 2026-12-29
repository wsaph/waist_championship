import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createClient } from '@libsql/client';

test('Special Phat Cat Schedule: active immediately until stopped (or Force OFF)', async () => {
  const {
    DEFAULT_SPECIAL_CAT_PUPPET_STATE,
    PHATZE_SPECIAL_CAT_START_MS,
    PHATZE_SPECIAL_CAT_END_MS,
    isPhatzeSpecialCatWindowActive,
    getPhatzeSpecialCatRemainingMs,
  } = await import('@/lib/special_phatze_cat');

  assert.equal(DEFAULT_SPECIAL_CAT_PUPPET_STATE.scheduleOverride, 'force_on');
  assert.equal(DEFAULT_SPECIAL_CAT_PUPPET_STATE.coinScatterEnabled, true);
  assert.equal(isPhatzeSpecialCatWindowActive(PHATZE_SPECIAL_CAT_START_MS - 1000), false);
  assert.equal(isPhatzeSpecialCatWindowActive(PHATZE_SPECIAL_CAT_START_MS), true);
  assert.equal(isPhatzeSpecialCatWindowActive(Date.parse('2026-12-22T17:10:00+07:00')), true);
  assert.equal(isPhatzeSpecialCatWindowActive(Date.parse('2026-12-25T12:00:00+07:00')), true);
  assert.equal(isPhatzeSpecialCatWindowActive(PHATZE_SPECIAL_CAT_END_MS), false);

  assert.equal(
    isPhatzeSpecialCatWindowActive(PHATZE_SPECIAL_CAT_START_MS - 1000, { previewOverride: true }),
    true
  );
  assert.equal(
    isPhatzeSpecialCatWindowActive(PHATZE_SPECIAL_CAT_START_MS + 5000, {
      scheduleOverride: 'force_off',
    }),
    false
  );

  assert.ok(getPhatzeSpecialCatRemainingMs(PHATZE_SPECIAL_CAT_START_MS + 1000) > 0);
  assert.equal(getPhatzeSpecialCatRemainingMs(PHATZE_SPECIAL_CAT_END_MS + 1000), 0);
});

test('Special Phat Cat Target Resolution: matches Phat, phatze, Rank #1, and explicit override', async () => {
  const { resolvePhatzeSpecialCatOwner } = await import('@/lib/special_phatze_cat');

  const players = [
    { id: 10, name: 'Trevor', role: 'competitor' },
    { id: 22, name: 'Phat', role: 'competitor' },
    { id: 33, name: 'Phatze', role: 'competitor' },
  ];
  const ranked = [players[0], players[1], players[2]];

  assert.equal(resolvePhatzeSpecialCatOwner(players, ranked, { targetMode: 'auto', targetUserId: null })?.id, 22);
  assert.equal(resolvePhatzeSpecialCatOwner(players, ranked, { targetMode: 'rank1', targetUserId: null })?.id, 10);
  assert.equal(resolvePhatzeSpecialCatOwner(players, ranked, { targetMode: 'user', targetUserId: 33 })?.id, 33);

  const onlyPhatze = [players[0], players[2]];
  assert.equal(resolvePhatzeSpecialCatOwner(onlyPhatze, onlyPhatze, { targetMode: 'auto', targetUserId: null })?.id, 33);
});

test('Special Cat Turso Schema, State & Atomic Stealth Coin Scatter (drop & claim by anyone)', async () => {
  const {
    ensureSpecialCatSchema,
    readSpecialCatState,
    writeSpecialCatState,
    dropSpecialCatCoinAtomic,
    claimSpecialCatCoinAtomic,
    listActiveSpecialCatCoins,
  } = await import('@/lib/special_phatze_cat_schema');
  const { COIN_SABOTAGE_HEADLINE } = await import('@/lib/special_phatze_cat');

  const client = createClient({ url: ':memory:' });
  await client.execute(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      avatar_emoji TEXT DEFAULT '🤍',
      points INTEGER DEFAULT 0
    )
  `);
  await client.execute(`INSERT INTO users (id, name, avatar_emoji, points) VALUES (22, 'Phat', '🤍', 2), (10, 'Friend', '🐰', 50)`);

  await ensureSpecialCatSchema(client);
  await ensureSpecialCatSchema(client); // Idempotent check

  const initial = await readSpecialCatState(client);
  assert.equal(initial.sabotageMode, 'playful');
  assert.equal(initial.coinScatterEnabled, true);

  const now = Date.now();
  await writeSpecialCatState(client, {
    speechId: 9001,
    speechText: COIN_SABOTAGE_HEADLINE,
    speechExpiresAt: now + 12000,
    speakAloud: true,
    forcedAction: 'butt',
    forcedActionUntil: now + 9000,
    targetMode: 'rank1',
    targetUserId: 22,
    scheduleOverride: 'force_on',
    sabotageMode: 'strict',
    coinScatterEnabled: false,
    updatedAt: now,
  });
  const saved = await readSpecialCatState(client);
  assert.equal(saved.coinScatterEnabled, false);
  assert.equal(saved.sabotageMode, 'strict');

  // 1. Drop coin #1 from Phat (2 -> 1)
  const drop1 = await dropSpecialCatCoinAtomic(client, {
    ownerUserId: 22,
    ownerName: 'Phat',
    fromX: 0,
    fromZ: 10,
    x: 4,
    z: 12,
    nowMs: now,
  });
  assert.equal(drop1.ok, true);
  if (drop1.ok) {
    assert.equal(drop1.ownerPoints, 1);
    assert.equal(drop1.coin.amount, 1);
  }

  // 2. Anti-spam cooldown rejects immediate second drop within 4.5s
  const dropSpam = await dropSpecialCatCoinAtomic(client, {
    ownerUserId: 22,
    ownerName: 'Phat',
    fromX: 0,
    fromZ: 10,
    x: 5,
    z: 12,
    nowMs: now + 2500,
  });
  assert.equal(dropSpam.ok, false);
  if (!dropSpam.ok) assert.equal(dropSpam.reason, 'cooldown');

  // 3. After cooldown (>= 4.5s), drop coin #2 (1 -> 0)
  const drop2 = await dropSpecialCatCoinAtomic(client, {
    ownerUserId: 22,
    ownerName: 'Phat',
    fromX: 0,
    fromZ: 10,
    x: -4,
    z: 14,
    nowMs: now + 5000,
  });
  assert.equal(drop2.ok, true);
  if (drop2.ok) assert.equal(drop2.ownerPoints, 0);

  // 4. Out-of-coins guard prevents balance from going negative!
  const dropEmpty = await dropSpecialCatCoinAtomic(client, {
    ownerUserId: 22,
    ownerName: 'Phat',
    fromX: 0,
    fromZ: 10,
    x: -6,
    z: 14,
    nowMs: now + 10000,
  });
  assert.equal(dropEmpty.ok, false);
  if (!dropEmpty.ok) assert.equal(dropEmpty.reason, 'out_of_coins');

  const activeList = await listActiveSpecialCatCoins(client, now + 10000);
  assert.equal(activeList.length, 2);

  // 5. Friend claims coin #1 atomically (50 -> 51); second claim gets already_taken
  if (drop1.ok) {
    const claim1 = await claimSpecialCatCoinAtomic(client, {
      token: drop1.coin.token,
      claimerUserId: 10,
      nowMs: now + 11000,
    });
    assert.equal(claim1.ok, true);
    if (claim1.ok) {
      assert.equal(claim1.earned, 1);
      assert.equal(claim1.points, 51);
    }

    const claimDup = await claimSpecialCatCoinAtomic(client, {
      token: drop1.coin.token,
      claimerUserId: 22,
      nowMs: now + 11100,
    });
    assert.equal(claimDup.ok, false);
    if (!claimDup.ok) assert.equal(claimDup.reason, 'already_taken');
  }

  // 6. Stealth rule: Owner (Phat) CAN also pick up coin #2 normally (0 -> 1)!
  if (drop2.ok) {
    const ownerClaim = await claimSpecialCatCoinAtomic(client, {
      token: drop2.coin.token,
      claimerUserId: 22,
      nowMs: now + 11500,
    });
    assert.equal(ownerClaim.ok, true);
    if (ownerClaim.ok) {
      assert.equal(ownerClaim.earned, 1);
      assert.equal(ownerClaim.points, 1);
    }
  }

  client.close();
});

test('Authentic 3D Gacha Cat Controller (Option 1) & 3D Coins Controller: 360° butt turn, rear-up, lounge, toss arc, and dispose', async () => {
  const {
    createPhatzeChaoticCatController,
    createSpecialCatCoinsController,
    isPointInsideTrackRect,
  } = await import('@/engine/entities/phatze_chaotic_cat_entity');
  const { COIN_SABOTAGE_HEADLINE, DEFAULT_SPECIAL_CAT_PUPPET_STATE } = await import(
    '@/lib/special_phatze_cat'
  );

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
  const trackRect = { minX: -24, maxX: 24, minZ: -6, maxZ: 6 };
  const walkBounds = { minX: -60, maxX: 60, minZ: -45, maxZ: 45 };

  const ctrl = createPhatzeChaoticCatController({
    scene,
    labelsContainer: null,
    walkBounds,
    trackRect,
    initialPos: new THREE.Vector3(0, 0.2, 12),
    rng: () => 0.5,
  });

  const ownerPos = new THREE.Vector3(0, 0.2, 12);
  let elapsed = 0;
  const nowBase = Date.parse('2026-12-22T18:00:00+07:00');

  // 1. Far camera -> normal Gacha cat idle/walk
  camera.position.set(0, 12, 30);
  camera.lookAt(0, 0.5, 12);
  camera.updateMatrixWorld();
  ctrl.update({
    delta: 0.016,
    elapsed: (elapsed += 0.016),
    nowWallMs: nowBase,
    active: true,
    ownerPos,
    peers: [],
    camera,
    cameraMode: 'follow',
  });
  let st = ctrl.getDebugState();
  assert.equal(st.active, true);
  assert.equal(st.isButtLocked, false);

  // 2. Zoom camera closely toward cat from +Z -> true 3D 180° butt turn (angleToCam = -PI/2 -> butt yaw = +PI/2!)
  camera.position.set(0, 2.2, 17.5);
  camera.lookAt(0, 0.7, 12);
  camera.updateMatrixWorld();
  for (let i = 0; i < 30; i++) {
    ctrl.update({
      delta: 0.05,
      elapsed: (elapsed += 0.05),
      nowWallMs: nowBase + 100 + i * 50,
      active: true,
      ownerPos,
      peers: [],
      camera,
      cameraMode: 'follow',
    });
  }
  st = ctrl.getDebugState();
  assert.equal(st.aiState, 'anti_photo_butt');
  assert.equal(st.poseKind, 'butt');
  assert.equal(st.isButtLocked, true);
  // Local +X points to -Z (away from camera at +Z), meaning rotation.y ≈ +PI/2
  const diffFromExpectedButtYaw = Math.abs(Math.atan2(Math.sin(st.yawRad - Math.PI / 2), Math.cos(st.yawRad - Math.PI / 2)));
  assert.ok(diffFromExpectedButtYaw < 0.15, `Expected butt yaw near +PI/2, got ${st.yawRad}`);

  // 3. Zoom back out > 10.2m for > 0.6s -> releases butt lock
  camera.position.set(0, 14, 34);
  camera.lookAt(0, 0.5, 12);
  camera.updateMatrixWorld();
  for (let i = 0; i < 20; i++) {
    ctrl.update({
      delta: 0.05,
      elapsed: (elapsed += 0.05),
      nowWallMs: nowBase + 2000 + i * 50,
      active: true,
      ownerPos,
      peers: [],
      camera,
      cameraMode: 'follow',
    });
  }
  st = ctrl.getDebugState();
  assert.equal(st.isButtLocked, false);

  // 4. Owner steps onto red track -> cat clamps outside and flops sideways ('lounge')
  const trackOwnerPos = new THREE.Vector3(2, 0.2, 0);
  for (let i = 0; i < 40; i++) {
    ctrl.update({
      delta: 0.05,
      elapsed: (elapsed += 0.05),
      nowWallMs: nowBase + 4000 + i * 50,
      active: true,
      ownerPos: trackOwnerPos,
      ownerIsOnTrack: true,
      peers: [],
      camera,
      cameraMode: 'follow',
    });
  }
  st = ctrl.getDebugState();
  assert.equal(st.aiState, 'track_refuse');
  assert.equal(st.poseKind, 'lounge');
  assert.equal(isPointInsideTrackRect(st.position.x, st.position.z, trackRect, 0.5), false);

  // 5. Coin sabotage visual rears up on 2 hind legs ('rear_up') & shouts headline!
  ctrl.triggerCoinSabotageVisual({ x: st.position.x, z: st.position.z }, nowBase + 7000);
  ctrl.update({
    delta: 0.05,
    elapsed: (elapsed += 0.05),
    nowWallMs: nowBase + 7050,
    active: true,
    ownerPos,
    ownerIsOnTrack: false,
    peers: [],
    camera,
    cameraMode: 'follow',
  });
  st = ctrl.getDebugState();
  assert.equal(st.aiState, 'coin_sabotage');
  assert.equal(st.poseKind, 'rear_up');
  assert.equal(st.bubbleText, COIN_SABOTAGE_HEADLINE);

  // 6. Live /cat-puppet custom speech (snappy 3-5s auto duration, natural expiry, and clearSpeech)
  const { computeSpecialCatChatDurationSec } = await import('@/lib/special_phatze_cat');
  assert.equal(computeSpecialCatChatDurationSec('หิวปลาทู'), 3);
  assert.equal(computeSpecialCatChatDurationSec('Phat แอบกินชานมอีกแล้วใช่ไหม เรารู้นะ!!'), 4);
  assert.equal(
    computeSpecialCatChatDurationSec(
      'นี่คือข้อความที่ค่อนข้างยาวหน่อยเพื่อให้แมวสามสีค้างฟองคำพูดให้อ่านทันครบห้าวินาทีพอดี'
    ),
    5
  );

  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      speechId: 777,
      speechText: 'หิวปลาทู!',
      speechExpiresAt: nowBase + 11000, // 3s from nowBase + 8000
      speakAloud: false,
    },
    nowBase + 8000
  );
  st = ctrl.getDebugState();
  assert.equal(st.isPuppetBubble, true);
  assert.equal(st.bubbleText, 'หิวปลาทู!');

  // After 3.1s (nowBase + 11100), the short 3s bubble clears cleanly
  ctrl.update({
    delta: 0.05,
    elapsed: (elapsed += 0.05),
    nowWallMs: nowBase + 11100,
    active: true,
    ownerPos,
    ownerIsOnTrack: false,
    peers: [],
    camera,
    cameraMode: 'follow',
  });
  st = ctrl.getDebugState();
  assert.equal(st.bubbleText, '');
  assert.equal(st.isPuppetBubble, false);

  // clearSpeech & instant replacement + pinned speech check
  const { SPECIAL_CAT_PINNED_SPEECH_MS, isSpecialCatSpeechPinned } = await import(
    '@/lib/special_phatze_cat'
  );
  assert.equal(isSpecialCatSpeechPinned(nowBase + 15_000, nowBase), false);
  assert.equal(isSpecialCatSpeechPinned(nowBase + SPECIAL_CAT_PINNED_SPEECH_MS, nowBase), true);

  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      speechId: 778,
      speechText: 'ข้อความค้างไว้!',
      speechExpiresAt: nowBase + 11200 + SPECIAL_CAT_PINNED_SPEECH_MS,
      speakAloud: false,
    },
    nowBase + 11200
  );
  assert.equal(ctrl.getDebugState().bubbleText, 'ข้อความค้างไว้!');

  // Sending a new chat immediately replaces the active pinned bubble without waiting
  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      speechId: 779,
      speechText: 'สลับข้อความใหม่ทันที!',
      speechExpiresAt: nowBase + 19200,
      speakAloud: false,
    },
    nowBase + 11250
  );
  assert.equal(ctrl.getDebugState().bubbleText, 'สลับข้อความใหม่ทันที!');

  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      speechId: 779,
      speechText: '',
      speechExpiresAt: 0,
      speakAloud: false,
    },
    nowBase + 11300
  );
  assert.equal(ctrl.getDebugState().bubbleText, '');

  // 6b. Giant kaiju scale (`giant`) + 3D Shadow Clones (`clone`) + clean reset on `return`
  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      forcedAction: 'giant',
      forcedActionUntil: nowBase + 24000,
    },
    nowBase + 12000
  );
  for (let i = 0; i < 20; i++) {
    ctrl.update({
      delta: 0.05,
      elapsed: (elapsed += 0.05),
      nowWallMs: nowBase + 12050 + i * 50,
      active: true,
      ownerPos,
      ownerIsOnTrack: false,
      peers: [],
      camera,
      cameraMode: 'follow',
    });
  }
  st = ctrl.getDebugState();
  assert.equal(st.isGiant, true);
  assert.ok(st.scaleMult > 2.4, `Expected giant scaleMult > 2.4, got ${st.scaleMult}`);

  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      forcedAction: 'clone',
      forcedActionUntil: nowBase + 26000,
    },
    nowBase + 13100
  );
  for (let i = 0; i < 10; i++) {
    ctrl.update({
      delta: 0.05,
      elapsed: (elapsed += 0.05),
      nowWallMs: nowBase + 13150 + i * 50,
      active: true,
      ownerPos,
      ownerIsOnTrack: false,
      peers: [],
      camera,
      cameraMode: 'follow',
    });
  }
  st = ctrl.getDebugState();
  assert.equal(st.activeCloneCount, 3);
  assert.equal(st.isGiant, true); // Giant + Clone combo works simultaneously!

  // `return` resets both giant and clones cleanly
  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      forcedAction: 'return',
      forcedActionUntil: nowBase + 27000,
    },
    nowBase + 14000
  );
  ctrl.update({
    delta: 0.05,
    elapsed: (elapsed += 0.05),
    nowWallMs: nowBase + 14050,
    active: true,
    ownerPos,
    ownerIsOnTrack: false,
    peers: [],
    camera,
    cameraMode: 'follow',
  });
  st = ctrl.getDebugState();
  assert.equal(st.isGiant, false);
  assert.equal(st.activeCloneCount, 0);

  // 6c. Owner disruption pranks (`leash_pull` 3D pink leash + `trip_walk` + duration helpers)
  const {
    getSpecialCatForcedActionDurationMs,
    isOwnerPrankAction,
    isValidSpecialCatForcedAction,
  } = await import('@/lib/special_phatze_cat');
  assert.equal(isOwnerPrankAction('paw_screen'), true);
  assert.equal(isOwnerPrankAction('leash_pull'), true);
  assert.equal(isOwnerPrankAction('trip_walk'), true);
  assert.equal(isOwnerPrankAction('hijack_cam'), true);
  assert.equal(isValidSpecialCatForcedAction('keyboard_smash'), false);
  assert.equal(getSpecialCatForcedActionDurationMs('paw_screen'), 7000);
  assert.equal(getSpecialCatForcedActionDurationMs('leash_pull'), 4500);
  assert.equal(getSpecialCatForcedActionDurationMs('trip_walk'), 6000);

  const farOwnerPos = new THREE.Vector3(6, 0.2, 16);
  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      forcedAction: 'leash_pull',
      forcedActionUntil: nowBase + 20000,
    },
    nowBase + 15000
  );
  ctrl.update({
    delta: 0.05,
    elapsed: (elapsed += 0.05),
    nowWallMs: nowBase + 15050,
    active: true,
    ownerPos: farOwnerPos,
    ownerIsOnTrack: false,
    peers: [],
    camera,
    cameraMode: 'follow',
  });
  st = ctrl.getDebugState();
  assert.equal(st.leashVisible, true);
  assert.equal(st.activePrank, 'leash_pull');

  // After leash_pull expires, 3D pink leash hides cleanly
  ctrl.update({
    delta: 0.05,
    elapsed: (elapsed += 0.05),
    nowWallMs: nowBase + 20500,
    active: true,
    ownerPos: farOwnerPos,
    ownerIsOnTrack: false,
    peers: [],
    camera,
    cameraMode: 'follow',
  });
  assert.equal(ctrl.getDebugState().leashVisible, false);

  // 7. 3D Coins Controller parabolic toss + walk-over pickup after landing
  const coinsCtrl = createSpecialCatCoinsController(scene, () => 0.2);
  const droppedCoin = {
    token: 'sc_test_1',
    ownerUserId: 22,
    ownerName: 'Phat',
    amount: 1,
    fromX: 0,
    fromZ: 12,
    x: 5,
    z: 14,
    createdAt: nowBase + 9000,
    expiresAt: nowBase + 9000 + 600_000,
  };
  coinsCtrl.addCoin(droppedCoin, nowBase + 9000);
  assert.equal(coinsCtrl.getActiveCount(), 1);

  let claimedToken = '';
  // Mid-flight (200ms) -> walker at landing spot shouldn't auto-grab before coin lands
  coinsCtrl.update(1, nowBase + 9200, new THREE.Vector3(5, 0.2, 14), (c) => {
    claimedToken = c.token;
  });
  assert.equal(claimedToken, '');

  // Landed (700ms) -> walker at landing spot picks it up cleanly!
  coinsCtrl.update(2, nowBase + 9700, new THREE.Vector3(5, 0.2, 14), (c) => {
    claimedToken = c.token;
  });
  assert.equal(claimedToken, 'sc_test_1');

  coinsCtrl.dispose();
  ctrl.dispose();
  assert.equal(scene.children.includes(ctrl.rootGroup), false);
});

test('Special Cat 100-coin cap, stealth 8-14s walk interval, and 20 diverse peer provoke scenarios', async () => {
  const {
    PHATZE_CAT_LINES,
    PHATZE_PEER_PROVOKE_SCENARIOS,
    SPECIAL_CAT_COIN_COOLDOWN_MS,
    SPECIAL_CAT_COIN_MAX_ACTIVE,
    SPECIAL_CAT_COIN_WALK_MAX_INTERVAL_MS,
    SPECIAL_CAT_COIN_WALK_MIN_INTERVAL_MS,
    pickRandomProvokeScenario,
    rollNextSpecialCatWalkCoinIntervalMs,
  } = await import('@/lib/special_phatze_cat');

  assert.equal(SPECIAL_CAT_COIN_MAX_ACTIVE, 100);
  assert.equal(SPECIAL_CAT_COIN_COOLDOWN_MS, 4500);
  assert.equal(SPECIAL_CAT_COIN_WALK_MIN_INTERVAL_MS, 8000);
  assert.equal(SPECIAL_CAT_COIN_WALK_MAX_INTERVAL_MS, 14000);
  assert.equal(rollNextSpecialCatWalkCoinIntervalMs(() => 0), 8000);
  assert.equal(rollNextSpecialCatWalkCoinIntervalMs(() => 0.5), 11000);
  assert.equal(rollNextSpecialCatWalkCoinIntervalMs(() => 1), 14000);

  assert.equal(PHATZE_PEER_PROVOKE_SCENARIOS.length, 20);
  assert.equal(PHATZE_CAT_LINES.provoke.length, 20);
  assert.ok(PHATZE_CAT_LINES.guardPrank.length >= 4);

  const uniqueIds = new Set(PHATZE_PEER_PROVOKE_SCENARIOS.map((s) => s.id));
  const uniqueLines = new Set(PHATZE_PEER_PROVOKE_SCENARIOS.map((s) => s.line));
  assert.equal(uniqueIds.size, 20);
  assert.equal(uniqueLines.size, 20);

  const styleCounts = new Map();
  for (const s of PHATZE_PEER_PROVOKE_SCENARIOS) {
    styleCounts.set(s.style, (styleCounts.get(s.style) ?? 0) + 1);
  }
  assert.equal(styleCounts.get('rear_up'), 5);
  assert.equal(styleCounts.get('taunt_bounce'), 5);
  assert.equal(styleCounts.get('snob_butt'), 5);
  assert.equal(styleCounts.get('orbit_circle'), 5);

  const first = PHATZE_PEER_PROVOKE_SCENARIOS[0];
  const next = pickRandomProvokeScenario(() => 0, first.id);
  assert.notEqual(next.id, first.id);
});

test('Special Cat 3D AI: free guard prank trigger (with cooldown) & peer orbit_circle -> snob_butt finale', async () => {
  const { createPhatzeChaoticCatController } = await import(
    '@/engine/entities/phatze_chaotic_cat_entity'
  );
  const { SPECIAL_CAT_GUARD_PRANK_COOLDOWN_MS } = await import('@/lib/special_phatze_cat');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
  const trackRect = { minX: -24, maxX: 24, minZ: -6, maxZ: 6 };
  const walkBounds = { minX: -60, maxX: 60, minZ: -45, maxZ: 45 };

  // 1. Guard provoke fires onGuardProvokeHit once when reaching guard
  const guardCtrl = createPhatzeChaoticCatController({
    scene,
    labelsContainer: null,
    walkBounds,
    trackRect,
    initialPos: new THREE.Vector3(0, 0.2, 12),
    rng: () => 0.1, // nextProvokeAtSec = 14s
  });

  const ownerPos = new THREE.Vector3(0, 0.2, 12);
  const guardPos = new THREE.Vector3(4.5, 0.2, 12);
  camera.position.set(0, 14, 34);
  camera.lookAt(0, 0.5, 12);
  camera.updateMatrixWorld();

  let guardHits = 0;
  let elapsed = 0;
  const nowBase = Date.parse('2026-12-22T18:00:00+07:00');

  for (let i = 0; i < 360; i++) {
    elapsed += 0.05; // up to 18s
    guardCtrl.update({
      delta: 0.05,
      elapsed,
      nowWallMs: nowBase + Math.round(elapsed * 1000),
      active: true,
      ownerPos,
      peers: [],
      guardPos,
      camera,
      cameraMode: 'overview',
      onGuardProvokeHit: () => {
        guardHits += 1;
      },
    });
  }
  assert.equal(guardHits, 1, 'Expected exactly 1 free guard prank hit during first guard provoke');
  const guardState = guardCtrl.getDebugState();
  assert.equal(guardState.aiState, 'provoke_fight');
  assert.equal(guardState.provokeTargetIsGuard, true);
  assert.ok(SPECIAL_CAT_GUARD_PRANK_COOLDOWN_MS >= 20_000);
  guardCtrl.dispose();

  // 2. Peer orbit_circle style orbits peer then finishes with snob_butt
  const peerCtrl = createPhatzeChaoticCatController({
    scene,
    labelsContainer: null,
    walkBounds,
    trackRect,
    initialPos: new THREE.Vector3(0, 0.2, 14),
    rng: () => 0.9, // picks orbit_circle (indices 15..19 out of 20)
  });

  const peerPos = new THREE.Vector3(3.2, 0.2, 14);
  let sawOrbitPose = false;
  let sawSnobButtFinale = false;
  let pElapsed = 0;

  for (let i = 0; i < 650; i++) {
    pElapsed += 0.05; // up to 32.5s
    peerCtrl.update({
      delta: 0.05,
      elapsed: pElapsed,
      nowWallMs: nowBase + Math.round(pElapsed * 1000),
      active: true,
      ownerPos: new THREE.Vector3(0, 0.2, 14),
      peers: [{ id: 99, name: 'Buddy', position: peerPos }],
      guardPos: null,
      camera,
      cameraMode: 'overview',
    });
    const st = peerCtrl.getDebugState();
    if (st.aiState === 'provoke_fight' && st.provokeStyle === 'orbit_circle') {
      if (st.poseKind === 'orbit_circle') sawOrbitPose = true;
      if (st.poseKind === 'snob_butt') sawSnobButtFinale = true;
    }
  }
  assert.equal(sawOrbitPose, true, 'Expected cat to enter orbit_circle pose around peer');
  assert.equal(sawSnobButtFinale, true, 'Expected orbit_circle to finish with snob_butt wiggle');
  peerCtrl.dispose();
});

test('Special Cat Regression: instant coin claim cannot bypass 4.5s server cooldown', async () => {
  const {
    ensureSpecialCatSchema,
    dropSpecialCatCoinAtomic,
    claimSpecialCatCoinAtomic,
  } = await import('@/lib/special_phatze_cat_schema');

  const client = createClient({ url: ':memory:' });
  await client.execute(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      avatar_emoji TEXT DEFAULT '🤍',
      points INTEGER DEFAULT 0
    )
  `);
  await client.execute(
    `INSERT INTO users (id, name, avatar_emoji, points) VALUES (22, 'Phat', '🤍', 10), (10, 'Friend', '🐰', 0)`
  );
  await ensureSpecialCatSchema(client);

  const t0 = Date.now();
  const d1 = await dropSpecialCatCoinAtomic(client, {
    ownerUserId: 22,
    ownerName: 'Phat',
    fromX: 0,
    fromZ: 12,
    x: 4,
    z: 14,
    nowMs: t0,
  });
  assert.equal(d1.ok, true);

  // Friend claims coin immediately within 500ms
  if (d1.ok) {
    const claim = await claimSpecialCatCoinAtomic(client, {
      token: d1.coin.token,
      claimerUserId: 10,
      nowMs: t0 + 500,
    });
    assert.equal(claim.ok, true);
  }

  // Attempting another drop at t0 + 2000ms (< 4500ms) must STILL be rejected as cooldown!
  const d2Early = await dropSpecialCatCoinAtomic(client, {
    ownerUserId: 22,
    ownerName: 'Phat',
    fromX: 0,
    fromZ: 12,
    x: 5,
    z: 14,
    nowMs: t0 + 2000,
  });
  assert.equal(d2Early.ok, false);
  if (!d2Early.ok) assert.equal(d2Early.reason, 'cooldown');

  // After >= 4500ms, next drop succeeds
  const d2Ok = await dropSpecialCatCoinAtomic(client, {
    ownerUserId: 22,
    ownerName: 'Phat',
    fromX: 0,
    fromZ: 12,
    x: 6,
    z: 14,
    nowMs: t0 + 4600,
  });
  assert.equal(d2Ok.ok, true);
  client.close();
});

test('Special Cat Regression: track-edge orbit_circle approaches in walk pose without entering track, and puppet preset keeps rear_up', async () => {
  const { createPhatzeChaoticCatController, isPointInsideTrackRect } = await import(
    '@/engine/entities/phatze_chaotic_cat_entity'
  );
  const { DEFAULT_SPECIAL_CAT_PUPPET_STATE } = await import('@/lib/special_phatze_cat');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
  const trackRect = { minX: -24, maxX: 24, minZ: -6, maxZ: 6 };
  const walkBounds = { minX: -60, maxX: 60, minZ: -45, maxZ: 45 };
  camera.position.set(0, 14, 34);
  camera.lookAt(0, 0.5, 10);
  camera.updateMatrixWorld();

  // Peer stands close to the south edge of the red track (z = 7.4), cat starts further away (z = 14)
  const ctrl = createPhatzeChaoticCatController({
    scene,
    labelsContainer: null,
    walkBounds,
    trackRect,
    initialPos: new THREE.Vector3(0, 0.2, 14),
    rng: () => 0.9, // picks orbit_circle
  });

  const nowBase = Date.parse('2026-12-22T18:00:00+07:00');
  const peerEdgePos = new THREE.Vector3(0, 0.2, 7.4);
  let sawWalkApproach = false;
  let sawOrbitPose = false;
  let sawSnobButtFinale = false;
  let elapsed = 0;

  for (let i = 0; i < 650; i++) {
    elapsed += 0.05;
    ctrl.update({
      delta: 0.05,
      elapsed,
      nowWallMs: nowBase + Math.round(elapsed * 1000),
      active: true,
      ownerPos: new THREE.Vector3(0, 0.2, 14),
      peers: [{ id: 88, name: 'TrackEdgePeer', position: peerEdgePos }],
      guardPos: null,
      camera,
      cameraMode: 'overview',
    });
    const st = ctrl.getDebugState();
    assert.equal(isPointInsideTrackRect(st.position.x, st.position.z, trackRect, 0.5), false);
    if (st.aiState === 'provoke_fight' && st.provokeStyle === 'orbit_circle') {
      if (st.poseKind === 'walk' && !sawOrbitPose) sawWalkApproach = true;
      if (st.poseKind === 'orbit_circle') sawOrbitPose = true;
      if (st.poseKind === 'snob_butt') sawSnobButtFinale = true;
    }
  }
  assert.equal(sawWalkApproach, true, 'Expected normal walk pose while approaching peer from afar');
  assert.equal(sawOrbitPose, true, 'Expected orbit_circle pose after reaching peer');
  assert.equal(sawSnobButtFinale, true, 'Expected snob_butt finale at end of orbit_circle');

  // Puppet preset with custom speech + forcedAction='provoke' must stay rear_up (not turn butt away)
  const puppetNow = nowBase + 40_000;
  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_SPECIAL_CAT_PUPPET_STATE,
      speechId: 888,
      speechText: 'Phat แอบกินชานมอีกแล้วใช่ไหม เรารู้นะ!! 👀🧋',
      speechExpiresAt: puppetNow + 12_000,
      forcedAction: 'provoke',
      forcedActionUntil: puppetNow + 9_000,
    },
    puppetNow
  );
  ctrl.update({
    delta: 0.05,
    elapsed: (elapsed += 0.05),
    nowWallMs: puppetNow + 50,
    active: true,
    ownerPos: new THREE.Vector3(0, 0.2, 14),
    peers: [],
    guardPos: null,
    camera,
    cameraMode: 'overview',
  });
  const pState = ctrl.getDebugState();
  assert.equal(pState.aiState, 'provoke_fight');
  assert.equal(pState.provokeStyle, 'rear_up');
  ctrl.dispose();
});
