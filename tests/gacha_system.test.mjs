process.env.TURSO_DATABASE_URL = ':memory:';
delete process.env.TURSO_AUTH_TOKEN;

import './_ts_alias_loader.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') {
      return nextResolve('next/server.js', context);
    }
    return nextResolve(specifier, context);
  },
});

const { turso } = await import('@/lib/turso_client');
const {
  GACHA_BANNERS,
  GACHA_RATES,
  GACHA_EXCLUSIVE_ITEMS,
  GACHA_DUPLICATE_REFUND,
  GACHA_MULTI_COUNT,
  GACHA_SPIN_COST,
  isValidGachaBannerId,
  getGachaBannerConfig,
  getGachaBannerForCategory,
  getGachaBannerItems,
  rollGachaTargetRarity,
  rollGachaGuaranteedHighRarity,
  resolveEquipColumnForCategory,
  executeGachaRolls,
} = await import('@/lib/rpg_catalog');
const { POST: postGacha } = await import('@/app/api/gacha/route');
const { POST: postRewards } = await import('@/app/api/rewards/route');
const { GET: getWeights } = await import('@/app/api/weights/route');
const { ensureCurrentMonthlySeason } = await import('@/lib/monthly_season');
const { buildMountMesh, animateMountFrame } = await import('@/engine/entities/mount_entity');
const { buildPetMesh } = await import('@/engine/entities/character_entity');

test('Gacha banners partition all 67 gacha-exclusive items across 3 non-overlapping banners with every rarity represented', () => {
  assert.deepEqual(
    GACHA_BANNERS.map((b) => b.id),
    ['fashion', 'companion', 'aura']
  );

  const seenIds = new Set();
  for (const banner of GACHA_BANNERS) {
    assert.equal(isValidGachaBannerId(banner.id), true);
    const items = getGachaBannerItems(banner.id);
    assert.ok(items.length >= 10, `Expected banner ${banner.id} to have >= 10 items, got ${items.length}`);

    const rareCount = items.filter((it) => it.rarity === 'rare').length;
    const epicCount = items.filter((it) => it.rarity === 'epic').length;
    const legCount = items.filter((it) => it.rarity === 'legendary').length;
    assert.ok(rareCount >= 1, `Banner ${banner.id} must have >= 1 rare item`);
    assert.ok(epicCount >= 1, `Banner ${banner.id} must have >= 1 epic item`);
    assert.ok(legCount >= 1, `Banner ${banner.id} must have >= 1 legendary item`);

    for (const item of items) {
      assert.equal(seenIds.has(item.id), false, `Item ${item.id} should not appear in multiple banners`);
      seenIds.add(item.id);
      assert.equal(getGachaBannerForCategory(item.category).id, banner.id);
    }
  }

  assert.equal(seenIds.size, GACHA_EXCLUSIVE_ITEMS.length);
  assert.equal(GACHA_EXCLUSIVE_ITEMS.length, 67);
  const compItems = getGachaBannerItems('companion');
  assert.equal(compItems.length, 30);
  assert.equal(compItems.filter((it) => it.rarity === 'rare').length, 10);
  assert.equal(compItems.filter((it) => it.rarity === 'epic').length, 11);
  assert.equal(compItems.filter((it) => it.rarity === 'legendary').length, 9);
  assert.ok(compItems.some((it) => it.id === 'pet_gacha_flash_racer' && it.rarity === 'legendary'));
  assert.equal(compItems.some((it) => it.id === 'mount_gacha_sloth_supercar'), false);
  assert.equal(buildMountMesh('mount_gacha_sloth_supercar'), null);
  assert.equal(isValidGachaBannerId('unknown'), false);
  assert.equal(getGachaBannerConfig('fashion').id, 'fashion');
});

test('All gacha pets and mounts in companion banner construct valid 3D meshes and animate cleanly', () => {
  const companionItems = getGachaBannerItems('companion');
  for (const item of companionItems) {
    if (item.category === 'mount') {
      const mount = buildMountMesh(item.id);
      assert.ok(mount, `Expected buildMountMesh("${item.id}") to return a 3D mount mesh`);
      assert.ok(mount.bodyBounceGroup.children.length > 0, `Mount ${item.id} should have 3D geometry`);
      const yOffset = animateMountFrame(mount, 1.25, 0, true);
      assert.ok(Number.isFinite(yOffset), `Mount ${item.id} animateMountFrame returned non-finite offset`);
    } else if (item.category === 'pet') {
      const pet = buildPetMesh(item.id);
      assert.ok(pet, `Expected buildPetMesh("${item.id}") to return a 3D pet mesh`);
      assert.ok(pet.petGroup.children.length > 0, `Pet ${item.id} should have 3D geometry`);
      assert.ok(pet.tailMesh, `Pet ${item.id} should define tailMesh`);
      if (pet.animateFx) {
        pet.animateFx(1.25, 0);
      }
    }
  }
});

test('Gacha rarity rates are 5% Legendary / 25% Epic / 70% Rare and guarantee maintains 5:25 high-tier ratio', () => {
  assert.equal(GACHA_RATES.legendary, 0.05);
  assert.equal(GACHA_RATES.epic, 0.25);
  assert.equal(GACHA_RATES.rare, 0.7);
  assert.ok(Math.abs(GACHA_RATES.legendary + GACHA_RATES.epic + GACHA_RATES.rare - 1) < 1e-9);

  assert.equal(rollGachaTargetRarity(() => 0.0), 'legendary');
  assert.equal(rollGachaTargetRarity(() => 0.04999), 'legendary');
  assert.equal(rollGachaTargetRarity(() => 0.05), 'epic');
  assert.equal(rollGachaTargetRarity(() => 0.29999), 'epic');
  assert.equal(rollGachaTargetRarity(() => 0.3), 'rare');
  assert.equal(rollGachaTargetRarity(() => 0.99999), 'rare');

  // Guaranteed Epic+ roll uses 5/(5+25) = 1/6 (~0.1667) for Legendary, rest Epic
  assert.equal(rollGachaGuaranteedHighRarity(() => 0.0), 'legendary');
  assert.equal(rollGachaGuaranteedHighRarity(() => 0.16), 'legendary');
  assert.equal(rollGachaGuaranteedHighRarity(() => 0.17), 'epic');
  assert.equal(rollGachaGuaranteedHighRarity(() => 0.99), 'epic');
});

test('executeGachaRolls stays strictly within the chosen banner and enforces the x8 Epic+ guarantee', () => {
  for (const banner of GACHA_BANNERS) {
    const allowedCats = new Set(banner.categories);

    // Force first 7 rolls to Rare (rng=0.9 for rarity, 0 for item pick), 8th guaranteed roll to Epic (rng=0.5, 0)
    let step = 0;
    const seq = [
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.5, 0.0,
    ];
    const execEpic = executeGachaRolls({
      bannerId: banner.id,
      count: GACHA_MULTI_COUNT,
      ownedIds: [],
      rng: () => seq[step++] ?? 0.5,
    });
    assert.equal(execEpic.results.length, GACHA_MULTI_COUNT);
    for (const r of execEpic.results) {
      assert.equal(allowedCats.has(r.item.category), true);
    }
    assert.equal(execEpic.results[7].item.rarity, 'epic');
    assert.equal(execEpic.bestNew?.rarity, 'epic');

    // First roll was new; rolls 2..7 picked the exact same rare item -> 6 rare duplicates
    assert.equal(execEpic.results[0].isDuplicate, false);
    assert.equal(execEpic.results[1].isDuplicate, true);
    assert.equal(execEpic.totalRefund, 6 * GACHA_DUPLICATE_REFUND.rare);

    // Force 8th guaranteed roll to Legendary (rng=0.05 < 1/6)
    let stepLeg = 0;
    const seqLeg = [
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.9, 0.0,
      0.05, 0.0,
    ];
    const execLeg = executeGachaRolls({
      bannerId: banner.id,
      count: GACHA_MULTI_COUNT,
      ownedIds: [],
      rng: () => seqLeg[stepLeg++] ?? 0.0,
    });
    assert.equal(execLeg.results[7].item.rarity, 'legendary');
    assert.equal(execLeg.bestNew?.rarity, 'legendary');
  }
});

test('resolveEquipColumnForCategory maps all 9 item categories accurately including marker -> equip_marker', () => {
  assert.equal(resolveEquipColumnForCategory('hat'), 'equip_hat');
  assert.equal(resolveEquipColumnForCategory('face'), 'equip_face');
  assert.equal(resolveEquipColumnForCategory('armor'), 'equip_armor');
  assert.equal(resolveEquipColumnForCategory('weapon'), 'equip_weapon');
  assert.equal(resolveEquipColumnForCategory('wings'), 'equip_wings');
  assert.equal(resolveEquipColumnForCategory('aura'), 'equip_aura');
  assert.equal(resolveEquipColumnForCategory('mount'), 'equip_mount');
  assert.equal(resolveEquipColumnForCategory('pet'), 'equip_pet_gear');
  assert.equal(resolveEquipColumnForCategory('marker'), 'equip_marker');
});

test('End-to-end POST /api/gacha validates bannerId, rolls inside chosen banner, and auto-equips marker to equip_marker', async () => {
  const sessionToken = 'tok-gacha-tester';
  const insertRes = await turso.execute({
    sql: `INSERT INTO users (name, points, equip_pet_gear, equip_marker, active_session_token) VALUES (?, ?, ?, ?, ?)`,
    args: ['gacha_tester', 5000, 'pet_fox_scarf', 'marker_wood', sessionToken],
  });
  const userId = Number(insertRes.lastInsertRowid);
  const makeReq = (body) =>
    new Request('http://localhost/api/gacha', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': sessionToken,
      },
      body: JSON.stringify(body),
    });

  // 1. Invalid bannerId -> 400
  const badRes = await postGacha(makeReq({ userId, count: 1, bannerId: 'invalid_banner' }));
  assert.equal(badRes.status, 400);

  // 2. Roll companion banner x8 -> all 8 items must be mount or pet
  const compRes = await postGacha(makeReq({ userId, count: 8, bannerId: 'companion' }));
  assert.equal(compRes.status, 200);
  const compData = await compRes.json();
  assert.equal(compData.bannerId, 'companion');
  assert.equal(compData.results.length, 8);
  for (const r of compData.results) {
    assert.ok(r.item.category === 'mount' || r.item.category === 'pet');
  }

  // 3. Force a marker win in the aura banner and verify equip_marker is updated while equip_pet_gear is untouched
  const auraRareItems = getGachaBannerItems('aura').filter((it) => it.rarity === 'rare');
  const markerRareIdx = auraRareItems.findIndex((it) => it.category === 'marker');
  assert.ok(markerRareIdx >= 0, 'Expected at least 1 rare marker in aura banner');

  // Reset user pet/marker before targeted marker roll
  await turso.execute({
    sql: `UPDATE users SET equip_pet_gear = 'pet_fox_scarf', equip_marker = 'marker_wood' WHERE id = ?`,
    args: [userId],
  });

  const origRandom = Math.random;
  let callIdx = 0;
  const targetFraction = (markerRareIdx + 0.1) / auraRareItems.length;
  Math.random = () => (callIdx++ === 0 ? 0.9 : targetFraction);
  try {
    const markerRes = await postGacha(makeReq({ userId, count: 1, bannerId: 'aura' }));
    assert.equal(markerRes.status, 200);
    const markerData = await markerRes.json();
    assert.equal(markerData.bannerId, 'aura');
    assert.equal(markerData.wonItem.category, 'marker');
    assert.equal(markerData.spentPoints, GACHA_SPIN_COST);

    const userAfter = await turso.execute({
      sql: `SELECT equip_pet_gear, equip_marker FROM users WHERE id = ?`,
      args: [userId],
    });
    assert.equal(String(userAfter.rows[0].equip_marker), markerData.wonItem.id);
    assert.equal(String(userAfter.rows[0].equip_pet_gear), 'pet_fox_scarf');
  } finally {
    Math.random = origRandom;
  }
});

test('WebGL lifecycle guard: WardrobeShopModal reuses a single WebGLRenderer per open session and main arena recovers from context loss', () => {
  const wardrobeSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'lobby', 'character_wardrobe_modal.tsx'),
    'utf8'
  );
  const pageSrc = fs.readFileSync(path.join(repoRoot, 'app', 'page.tsx'), 'utf8');

  // Wardrobe modal must create WebGLRenderer only once (inside [isOpen, qualityMode] effect) and release it on close
  const rendererMatches = wardrobeSrc.match(/new THREE\.WebGLRenderer\(/g) || [];
  assert.equal(rendererMatches.length, 1);
  assert.match(wardrobeSrc, /renderer\.forceContextLoss\(\)/);
  assert.match(wardrobeSrc, /\},\s*\[isOpen,\s*qualityMode\]\);/);

  // Main arena must attach webglcontextlost + webglcontextrestored handlers and clean up contexts on teardown
  assert.match(pageSrc, /addEventListener\('webglcontextlost'/);
  assert.match(pageSrc, /addEventListener\('webglcontextrestored'/);
  assert.match(pageSrc, /renderer\.forceContextLoss\(\)/);
});

test('End-to-end daily 07:00 AM champion earns +1 gacha ticket, GET /api/weights exposes it, and POST /api/gacha supports x1 and x8 ticket rolls', async () => {
  const activeSeason = await ensureCurrentMonthlySeason(turso);
  const champToken = 'tok-daily-champ';
  const runnerToken = 'tok-daily-runner';

  const champIns = await turso.execute({
    sql: `INSERT INTO users (name, points, gacha_tickets, active_session_token) VALUES (?, ?, ?, ?)`,
    args: ['champ_07am', 100, 0, champToken],
  });
  const runnerIns = await turso.execute({
    sql: `INSERT INTO users (name, points, gacha_tickets, active_session_token) VALUES (?, ?, ?, ?)`,
    args: ['runner_07am', 100, 0, runnerToken],
  });
  const champId = Number(champIns.lastInsertRowid);
  const runnerId = Number(runnerIns.lastInsertRowid);

  // Give champ 50,000 cumulative monthly steps before 07:00 AM; runner had 45,000 at 07:00 AM and +8,000 today (53,000 total now)
  await turso.execute({
    sql: `INSERT INTO season_entries (season_id, user_id, step_count) VALUES (?, ?, ?), (?, ?, ?)`,
    args: [activeSeason.id, champId, 50000, activeSeason.id, runnerId, 53000],
  });
  await turso.execute({
    sql: `INSERT INTO step_logs (season_id, user_id, steps_added, total_steps, logged_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
    args: [activeSeason.id, runnerId, 8000, 53000],
  });

  // 1. Champion daily check-in -> earns 50 coins + 1 gacha ticket
  const champCheckinRes = await postRewards(
    new Request('http://localhost/api/rewards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-session-token': champToken },
      body: JSON.stringify({ userId: champId, type: 'daily_checkin' }),
    })
  );
  assert.equal(champCheckinRes.status, 200);
  const champCheckinData = await champCheckinRes.json();
  assert.equal(champCheckinData.isMorningChampion, true);
  assert.equal(champCheckinData.earned, 50);
  assert.equal(champCheckinData.gachaTicketsEarned, 1);
  assert.equal(champCheckinData.gachaTickets, 1);
  assert.equal(champCheckinData.points, 150);

  // Duplicate check-in on the same day must be rejected without awarding a second ticket
  const dupCheckinRes = await postRewards(
    new Request('http://localhost/api/rewards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-session-token': champToken },
      body: JSON.stringify({ userId: champId, type: 'daily_checkin' }),
    })
  );
  assert.equal(dupCheckinRes.status, 400);

  // 2. Runner-up (who overtook after 07:00 AM) gets coins for 45,000 steps (45) and 0 gacha tickets
  const runnerCheckinRes = await postRewards(
    new Request('http://localhost/api/rewards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-session-token': runnerToken },
      body: JSON.stringify({ userId: runnerId, type: 'daily_checkin' }),
    })
  );
  assert.equal(runnerCheckinRes.status, 200);
  const runnerCheckinData = await runnerCheckinRes.json();
  assert.equal(runnerCheckinData.isMorningChampion, false);
  assert.equal(runnerCheckinData.earned, 45);
  assert.equal(runnerCheckinData.gachaTicketsEarned, 0);
  assert.equal(runnerCheckinData.gachaTickets, 0);

  // 3. GET /api/weights exposes gachaTickets accurately
  const weightsRes = await getWeights(
    new Request(`http://localhost/api/weights?viewerId=${champId}`, {
      headers: { 'x-session-token': champToken },
    })
  );
  assert.equal(weightsRes.status, 200);
  const weightsData = await weightsRes.json();
  const champRow = weightsData.participants.find((p) => p.id === champId);
  const runnerRow = weightsData.participants.find((p) => p.id === runnerId);
  assert.equal(champRow?.gachaTickets, 1);
  assert.equal(runnerRow?.gachaTickets, 0);

  const makeGachaReq = (userId, token, body) =>
    new Request('http://localhost/api/gacha', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-session-token': token },
      body: JSON.stringify({ userId, ...body }),
    });

  // 4. Invalid paymentMethod -> 400
  const invalidPayRes = await postGacha(
    makeGachaReq(champId, champToken, { count: 1, bannerId: 'fashion', paymentMethod: 'gold_bar' })
  );
  assert.equal(invalidPayRes.status, 400);

  // 5. Champion spends 1 ticket for x1 roll (points NOT deducted, even with only 150 < 180 points!)
  const ticketSingleRes = await postGacha(
    makeGachaReq(champId, champToken, { count: 1, bannerId: 'fashion', paymentMethod: 'ticket' })
  );
  assert.equal(ticketSingleRes.status, 200);
  const ticketSingleData = await ticketSingleRes.json();
  assert.equal(ticketSingleData.paymentMethod, 'ticket');
  assert.equal(ticketSingleData.spentPoints, 0);
  assert.equal(ticketSingleData.spentTickets, 1);
  assert.equal(ticketSingleData.gachaTickets, 0);
  assert.equal(ticketSingleData.points, 150 + ticketSingleData.totalRefund);
  assert.equal(ticketSingleData.results.length, 1);

  // 6. Spending a ticket with 0 left -> 400
  const noTicketRes = await postGacha(
    makeGachaReq(champId, champToken, { count: 1, bannerId: 'fashion', paymentMethod: 'ticket' })
  );
  assert.equal(noTicketRes.status, 400);

  // 7. Accumulate 7 tickets -> x8 ticket roll must be rejected (requires 8)
  await turso.execute({
    sql: `UPDATE users SET gacha_tickets = 7, points = 50 WHERE id = ?`,
    args: [champId],
  });
  const sevenTicketMultiRes = await postGacha(
    makeGachaReq(champId, champToken, { count: 8, bannerId: 'companion', paymentMethod: 'ticket' })
  );
  assert.equal(sevenTicketMultiRes.status, 400);

  // 8. Accumulate 9 tickets -> x8 ticket roll succeeds with Epic+ guarantee, leaves 1 ticket, keeps points + duplicate refund
  await turso.execute({
    sql: `UPDATE users SET gacha_tickets = 9, points = 50 WHERE id = ?`,
    args: [champId],
  });
  const nineTicketMultiRes = await postGacha(
    makeGachaReq(champId, champToken, { count: 8, bannerId: 'companion', paymentMethod: 'ticket' })
  );
  assert.equal(nineTicketMultiRes.status, 200);
  const nineTicketMultiData = await nineTicketMultiRes.json();
  assert.equal(nineTicketMultiData.paymentMethod, 'ticket');
  assert.equal(nineTicketMultiData.spentPoints, 0);
  assert.equal(nineTicketMultiData.spentTickets, 8);
  assert.equal(nineTicketMultiData.gachaTickets, 1);
  assert.equal(nineTicketMultiData.points, 50 + nineTicketMultiData.totalRefund);
  assert.equal(nineTicketMultiData.results.length, 8);
  assert.ok(
    nineTicketMultiData.results.some(
      (r) => r.item.rarity === 'epic' || r.item.rarity === 'legendary'
    ),
    'x8 ticket roll must guarantee at least 1 Epic+ item'
  );
  for (const r of nineTicketMultiData.results) {
    assert.ok(r.item.category === 'mount' || r.item.category === 'pet');
  }

  // Verify DB persisted final balances accurately
  const dbCheck = await turso.execute({
    sql: `SELECT points, gacha_tickets FROM users WHERE id = ?`,
    args: [champId],
  });
  assert.equal(Number(dbCheck.rows[0].gacha_tickets), 1);
  assert.equal(Number(dbCheck.rows[0].points), 50 + nineTicketMultiData.totalRefund);
});
