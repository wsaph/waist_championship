import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createClient } from '@libsql/client';

const {
  ONSEN_SEATS,
  ONSEN_LOWER_WATER_Y,
  ONSEN_UPPER_WATER_Y,
  PURCHASEABLE_BATH_BOMBS,
  clampOnsenWadePosition,
  computeOnsenSubmergedRootY,
  evaluateOnsenEggBoil,
  getActiveBathBombState,
  pickAvailableOnsenSeat,
  pickNextOnsenSeat,
  resolveBathBombDef,
  resolveOnsenClickTarget,
  resolveOnsenExitWorld,
  resolveOnsenSeatWorld,
  stepOnsenClickWalk,
} = await import('@/lib/onsen_catalog');

const {
  buildCharacterMesh,
} = await import('@/engine/entities/character_entity');

const { createIslandOnsenController } = await import('@/engine/entities/onsen_entity');
const {
  createStylizedToonMaterial,
  getCachedToonMaterial,
} = await import('@/engine/scene/toon_art_system');
const { CURRENT_SCHEMA_VERSION, ensureSchemaOnClient } = await import('@/lib/turso_client');

test('Onsen seats: all 9 seats sit cleanly inside upper/lower water, clear of rocks, terrace & capybaras', () => {
  assert.equal(ONSEN_SEATS.length, 9);
  const lowerSeats = ONSEN_SEATS.filter((s) => s.tier === 'lower');
  const upperSeats = ONSEN_SEATS.filter((s) => s.tier === 'upper');
  assert.equal(lowerSeats.length, 6);
  assert.equal(upperSeats.length, 3);

  const capyLocal = [
    [-2.2, -0.4],
    [1.8, -0.9],
    [-0.2, 1.9],
  ];

  for (const s of lowerSeats) {
    // Inside lower elliptical water (rx = 8.4, rz = 7.73) with safe rim margin
    const ellNorm = Math.hypot(s.localX / 8.4, s.localZ / (8.4 * 0.92));
    assert.ok(ellNorm < 0.78, `Lower seat ${s.id} too close to outer rock rim: norm=${ellNorm}`);
    // Clear of upper terrace stone cylinder at (-2.4, -2.5), r = 5.2
    const distTerrace = Math.hypot(s.localX - -2.4, s.localZ - -2.5);
    assert.ok(distTerrace > 5.7, `Lower seat ${s.id} overlaps upper terrace: dist=${distTerrace}`);
    // Clear of all 3 soaking capybaras
    for (const [cx, cz] of capyLocal) {
      const dc = Math.hypot(s.localX - cx, s.localZ - cz);
      assert.ok(dc > 2.2, `Lower seat ${s.id} too close to capybara (${cx},${cz}): dist=${dc}`);
    }
  }

  for (const s of upperSeats) {
    // Inside upper terrace pool at (-2.4, -2.5), r = 3.85
    const distUpper = Math.hypot(s.localX - -2.4, s.localZ - -2.5);
    assert.ok(distUpper < 2.6, `Upper seat ${s.id} too close to upper boulders: dist=${distUpper}`);
  }

  // No two seats overlap each other
  for (let i = 0; i < ONSEN_SEATS.length; i++) {
    for (let j = i + 1; j < ONSEN_SEATS.length; j++) {
      const a = ONSEN_SEATS[i];
      const b = ONSEN_SEATS[j];
      if (a.tier !== b.tier) continue;
      const d = Math.hypot(a.localX - b.localX, a.localZ - b.localZ);
      assert.ok(d >= 1.9, `Seats ${a.id} and ${b.id} are too close: dist=${d}`);
    }
  }
});

test('Onsen seat transforms, chest-deep submerged Y, exit courtyard, and seat cycling', () => {
  const center = { x: -33.0, z: -37.5 };
  const seatWorld = resolveOnsenSeatWorld('upper_e', center, 0.1, true);
  assert.equal(seatWorld.tier, 'upper');
  assert.equal(seatWorld.waterSurfaceY, ONSEN_UPPER_WATER_Y);
  assert.ok(Number.isFinite(seatWorld.facingY));

  const subLower = computeOnsenSubmergedRootY(ONSEN_LOWER_WATER_Y, {
    rankScale: 1,
    formHeightScale: 1,
  });
  // Chest height (~0.96) sits right on water surface 0.36 => rootY ≈ -0.60
  assert.ok(Math.abs(subLower - (0.36 - 0.96)) < 1e-6);

  const exitPt = resolveOnsenExitWorld(center, true);
  const exitDist = Math.hypot(exitPt.x - center.x, exitPt.z - center.z);
  // Exit must be safely outside the enlarged 11.4 radius Onsen collider (+ actorRadius 0.62)
  assert.ok(exitDist > 12.2, `Exit courtyard too close to collider: dist=${exitDist}`);

  const picked = pickAvailableOnsenSeat(['lower_s', 'lower_se'], 'lower', true);
  assert.equal(picked.id, 'lower_sw');

  const switched = pickNextOnsenSeat('lower_s', ['lower_s'], 'upper', true);
  assert.equal(switched.tier, 'upper');

  // Free-wade clamping keeps player inside lower elliptical basin & pushes cleanly outside upper terrace & capybaras
  const lowerEdge = clampOnsenWadePosition({
    worldX: center.x + 25,
    worldZ: center.z + 25,
    tier: 'lower',
    onsenCenter: center,
    onsenRotY: 0.1,
    isRingRoad: true,
  });
  assert.equal(lowerEdge.waterSurfaceY, ONSEN_LOWER_WATER_Y);
  assert.ok(Math.hypot(lowerEdge.x - center.x, lowerEdge.z - center.z) <= 8.6);

  // Pushing out of upper terrace stone base in lower tier
  const pushedOut = clampOnsenWadePosition({
    worldX: center.x - 3.0,
    worldZ: center.z - 3.1,
    tier: 'lower',
    onsenCenter: center,
    onsenRotY: 0,
    isRingRoad: true,
  });
  const distFromTerrace = Math.hypot(pushedOut.x - (center.x - 3.0), pushedOut.z - (center.z - 3.125));
  assert.ok(distFromTerrace >= 7.0, `Lower wading should slide outside upper terrace stone: dist=${distFromTerrace}`);

  // Upper terrace pool clamps cleanly inside upper water circle
  const upperClamp = clampOnsenWadePosition({
    worldX: center.x + 15,
    worldZ: center.z + 15,
    tier: 'upper',
    onsenCenter: center,
    onsenRotY: 0,
    isRingRoad: true,
  });
  assert.equal(upperClamp.waterSurfaceY, ONSEN_UPPER_WATER_Y);
  const distFromUpperCenter = Math.hypot(upperClamp.x - (center.x - 3.0), upperClamp.z - (center.z - 3.125));
  assert.ok(distFromUpperCenter <= 3.75, `Upper wading must stay inside upper pool: dist=${distFromUpperCenter}`);

  // Continuous WASD walking UP the volcanic stone staircase smoothly climbs from Lower -> Upper pool!
  const sDirX = Math.cos(1.28);
  const sDirZ = Math.sin(1.28);
  let curTier = 'lower';
  let curX = center.x - 3.0 + sDirX * 7.6;
  let curZ = center.z - 3.125 + sDirZ * 7.6;
  let sawStairs = false;
  for (let step = 0; step < 50; step++) {
    const res = clampOnsenWadePosition({
      worldX: curX - sDirX * 0.1,
      worldZ: curZ - sDirZ * 0.1,
      tier: curTier,
      onsenCenter: center,
      onsenRotY: 0,
      isRingRoad: true,
    });
    curX = res.x;
    curZ = res.z;
    curTier = res.tier;
    if (res.onStairs) sawStairs = true;
  }
  assert.equal(sawStairs, true, 'Walking up along staircase ray should enter onStairs corridor');
  assert.equal(curTier, 'upper', 'Continuous walking up staircase should smoothly reach upper tier');

  // And continuous WASD walking DOWN the same staircase smoothly descends back to Lower pool!
  for (let step = 0; step < 55; step++) {
    const res = clampOnsenWadePosition({
      worldX: curX + sDirX * 0.1,
      worldZ: curZ + sDirZ * 0.1,
      tier: curTier,
      onsenCenter: center,
      onsenRotY: 0,
      isRingRoad: true,
    });
    curX = res.x;
    curZ = res.z;
    curTier = res.tier;
  }
  assert.equal(curTier, 'lower', 'Continuous walking down staircase should smoothly return to lower tier');
});

test('Onsen Egg boiling grades & Hokkaido freezing bonus + Bath Bomb expiry resolution', () => {
  const rawRes = evaluateOnsenEggBoil(50, 5);
  assert.equal(rawRes.grade, 'raw');
  assert.equal(rawRes.totalCoins, 1);

  const softRes = evaluateOnsenEggBoil(61.5, 5);
  assert.equal(softRes.grade, 'soft');
  assert.equal(softRes.totalCoins, 3);

  const perfWarm = evaluateOnsenEggBoil(68.8, 5);
  assert.equal(perfWarm.grade, 'perfect');
  assert.equal(perfWarm.totalCoins, 6);

  const perfCold = evaluateOnsenEggBoil(68.8, -3);
  assert.equal(perfCold.grade, 'perfect');
  assert.equal(perfCold.freezeBonus, 2);
  assert.equal(perfCold.totalCoins, 8);

  const firmRes = evaluateOnsenEggBoil(77, 5);
  assert.equal(firmRes.grade, 'firm');
  assert.equal(firmRes.totalCoins, 3);

  const overRes = evaluateOnsenEggBoil(92, 5);
  assert.equal(overRes.grade, 'overcooked');
  assert.equal(overRes.totalCoins, 1);

  assert.equal(PURCHASEABLE_BATH_BOMBS.length, 4);
  assert.equal(resolveBathBombDef('sakura').icon, '🌸');

  const now = 1_700_000_000_000;
  const active = getActiveBathBombState(
    {
      formulaId: 'matcha',
      actorUserId: 1,
      actorName: 'Tester',
      actorEmoji: '🐰',
      expiresAtMs: now + 60_000,
    },
    now
  );
  assert.equal(active.formulaId, 'matcha');

  const expired = getActiveBathBombState(
    {
      formulaId: 'matcha',
      actorUserId: 1,
      actorName: 'Tester',
      actorEmoji: '🐰',
      expiresAtMs: now - 1000,
    },
    now
  );
  assert.equal(expired.formulaId, 'default');
});

test('3D Character Onsen Option 1 mode (bare fur animal & towel-wrapped hero) + IslandOnsenController FX isolation', () => {
  // Animal in Onsen mode: strips mount/wings/weapon/hat and enters onsenSoakMode
  const animalChar = buildCharacterMesh({
    colorHex: '#f8fafc',
    accessory: 'none',
    bandColor: '#facc15',
    species: 'bunny',
    equipArmor: 'armor_hoodie',
    equipHat: 'hat_knight_helm',
    equipWeapon: 'weapon_sword',
    equipWings: 'wings_angel',
    equipMount: 'mount_corgo',
    onsenSoakMode: true,
  });
  assert.equal(animalChar.onsenSoakMode, true);
  assert.equal(animalChar.mountParts, null);

  // Human/Hero avatar in Onsen mode: builds crisp white bath towel wrap + bare shoulders/arms
  const heroChar = buildCharacterMesh({
    colorHex: '#f8fafc',
    accessory: 'none',
    bandColor: '#facc15',
    species: 'disney_snow_white',
    equipArmor: 'armor_snow_dress',
    equipHat: 'hat_tiara',
    onsenSoakMode: true,
  });
  assert.equal(heroChar.onsenSoakMode, true);
  assert.ok(heroChar.rpgBones?.torsoVisualGroup);
  // Towel wrap creates >= 5 distinct meshes on torso (lower towel, upper towel, bare shoulders, top fold, stripe, tuck)
  assert.ok((heroChar.rpgBones?.torsoVisualGroup?.children.length ?? 0) >= 5);

  // Verify IslandOnsenController tints dedicated Onsen water without touching cached Lv.3 house mini-onsen material
  const houseMiniOnsenMat = getCachedToonMaterial('onsen_water_8be0e8', {
    color: '#8be0e8',
    emissive: '#4ec5d6',
    emissiveIntensity: 0.28,
    outline: false,
    transparent: true,
    opacity: 0.92,
  });
  const initialHouseHex = houseMiniOnsenMat.color.getHex();

  const scene = new THREE.Scene();
  const onsenGroup = new THREE.Group();
  onsenGroup.position.set(-33, 0, -37.5);
  onsenGroup.rotation.y = 0.1;
  const dedicatedWaterMat = createStylizedToonMaterial({
    color: '#8be0e8',
    emissive: '#4ec5d6',
    emissiveIntensity: 0.28,
    outline: false,
    transparent: true,
    opacity: 0.92,
  });
  const waterMesh = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 8.0, 0.32, 16), dedicatedWaterMat);
  const cascadeMat = createStylizedToonMaterial({
    color: '#b8f3fa',
    emissive: '#6ad8e8',
    emissiveIntensity: 0.42,
    outline: false,
    transparent: true,
    opacity: 0.86,
  });
  const cascadeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.86, 0.48), cascadeMat);
  const capybaras = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  capybaras.forEach((c) => onsenGroup.add(c));
  onsenGroup.add(waterMesh, cascadeMesh);
  scene.add(onsenGroup);

  assert.notEqual(waterMesh.material, houseMiniOnsenMat);

  const ctrl = createIslandOnsenController({
    scene,
    onsenRig: {
      group: onsenGroup,
      waterMesh,
      upperPoolMesh: null,
      cascadeMesh,
      capybaras,
      steamPuffs: [],
      center: { x: -33, z: -37.5 },
      rotY: 0.1,
      isRingRoad: true,
    },
  });
  ctrl.triggerBathBombBurst('sakura');
  assert.equal(ctrl.getFormula(), 'sakura');
  ctrl.triggerSplash({ x: -33, y: 0.36, z: -33 }, { x: -31, y: 0.36, z: -34 });
  ctrl.triggerClickRipple({ x: -32, y: 0.36, z: -34 });
  ctrl.triggerYuzuToss({ x: -33, y: 0.36, z: -33 }, 0);
  for (let step = 0; step < 30; step++) {
    ctrl.update(0.05, step * 0.05, [
      { x: -33, z: -33, waterSurfaceY: 0.36, phaseOffset: 0 },
    ]);
  }
  // Sakura bath bomb shifts main Onsen color away from turquoise while Lv.3 house mini-onsen remains untouched!
  assert.equal(houseMiniOnsenMat.color.getHex(), initialHouseHex);
  assert.notEqual(dedicatedWaterMat.color.getHex(), initialHouseHex);
  ctrl.dispose();
});

test('Onsen DB schema migration v4 creates onsen_state & onsen_daily_logs idempotently', async () => {
  const memClient = createClient({ url: ':memory:' });
  const mig = await ensureSchemaOnClient(memClient);
  assert.equal(mig.toVersion, CURRENT_SCHEMA_VERSION);
  assert.ok(CURRENT_SCHEMA_VERSION >= 4);

  const stateRes = await memClient.execute(`SELECT formula_id FROM onsen_state WHERE id = 1`);
  assert.equal(stateRes.rows.length, 1);
  assert.equal(String(stateRes.rows[0].formula_id), 'default');

  const logTables = await memClient.execute(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'onsen_daily_logs'`
  );
  assert.equal(logTables.rows.length, 1);
  memClient.close();
});

test('Onsen click-to-walk target resolution prevents false upper-pool warps on rocks/fence and slides around obstacles', () => {
  const center = { x: -33.0, z: -37.5 };
  const rotY = 0.1;

  // 1. Clicking a tall outer boulder on the lower pool rim (y = 1.45 > 0.72) must STAY in lower pool
  const outerRockClick = resolveOnsenClickTarget({
    hitX: center.x + 8.5,
    hitY: 1.45,
    hitZ: center.z + 5.0,
    hitIsUpperPoolMesh: false,
    currentTier: 'lower',
    onsenCenter: center,
    onsenRotY: rotY,
    isRingRoad: true,
  });
  assert.equal(outerRockClick.tier, 'lower');
  assert.equal(outerRockClick.shouldSwitchTier, false);

  // 2. Clicking the tall bamboo fence behind the pool (y = 2.4) must STAY in lower pool
  const fenceClick = resolveOnsenClickTarget({
    hitX: center.x - 1.5,
    hitY: 2.4,
    hitZ: center.z - 10.6,
    hitIsUpperPoolMesh: false,
    currentTier: 'lower',
    onsenCenter: center,
    onsenRotY: rotY,
    isRingRoad: true,
  });
  assert.equal(fenceClick.tier, 'lower');
  assert.equal(fenceClick.shouldSwitchTier, false);

  // 3. Clicking the upper pool water selects 'upper' and triggers tier switch from lower
  const upperSeat = resolveOnsenSeatWorld('upper_n', center, rotY, true);
  const upperClick = resolveOnsenClickTarget({
    hitX: upperSeat.x,
    hitY: ONSEN_UPPER_WATER_Y,
    hitZ: upperSeat.z,
    hitIsUpperPoolMesh: true,
    currentTier: 'lower',
    onsenCenter: center,
    onsenRotY: rotY,
    isRingRoad: true,
  });
  assert.equal(upperClick.tier, 'upper');
  assert.equal(upperClick.shouldSwitchTier, true);

  // 4. Clicking across the lower pool behind the upper terrace stone base glides around and reaches target
  const startSeat = resolveOnsenSeatWorld('lower_sw', center, rotY, true);
  const destSeat = resolveOnsenSeatWorld('lower_n', center, rotY, true);
  let curX = startSeat.x;
  let curZ = startSeat.z;
  let curTier = 'lower';
  let prevDx = 0;
  let prevDz = 0;
  let arrived = false;
  let blockedCount = 0;

  for (let frame = 0; frame < 260; frame++) {
    const step = stepOnsenClickWalk({
      curX,
      curZ,
      curTier,
      targetX: destSeat.x,
      targetZ: destSeat.z,
      stepSpeed: 0.095,
      prevDirX: prevDx,
      prevDirZ: prevDz,
      onsenCenter: center,
      onsenRotY: rotY,
      isRingRoad: true,
    });
    if (step.arrived) {
      arrived = true;
      break;
    }
    if (step.blocked) {
      blockedCount++;
      break;
    }
    curX = step.x;
    curZ = step.z;
    curTier = step.tier;
    prevDx = step.dx;
    prevDz = step.dz;
  }

  assert.equal(blockedCount, 0, 'Click-to-walk around upper terrace & capybaras should not prematurely block');
  assert.equal(arrived, true, 'Click-to-walk should slide around obstacles and arrive at clicked water spot');
});
