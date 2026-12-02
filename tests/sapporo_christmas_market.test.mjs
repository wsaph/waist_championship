import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const {
  ACTIVE_ISLAND_MARKET_THEME,
  buildHeroChristmasTree,
  buildSapporoChristmasMarketZone,
  getActiveIslandMarketMeta,
  updateChristmasMarketAnimation,
} = await import('../src/engine/entities/sapporo_christmas_market_mesh.ts');
const {
  HOKKAIDO_TOWN_HANGOUT_SPOTS,
  buildDefaultIslandObstacles,
  isPointBlockedByObstacles,
} = await import('../src/engine/physics/island_collision.ts');
const { buildTownStreetDressingMesh } = await import('../src/engine/entities/village_house_mesh.ts');
const { convertGroupToStylizedToon } = await import('../src/engine/scene/toon_art_system.ts');
const { disposeObject3D } = await import('../src/engine/scene/scene_manager.ts');

test('Seasonal Market Metadata switches cleanly between Sapporo Christmas Fusion and Classic Sapporo', () => {
  assert.equal(ACTIVE_ISLAND_MARKET_THEME, 'sapporo_christmas_fusion');

  const xmasMeta = getActiveIslandMarketMeta('sapporo_christmas_fusion');
  assert.equal(xmasMeta.tagEmoji, '🎄');
  assert.match(xmasMeta.tagTitleTh, /คริสต์มาส/);
  assert.ok(
    xmasMeta.tagWorldOffset.y >= 16.0,
    `Expected high tag clearance above giant tree, got ${xmasMeta.tagWorldOffset.y}`
  );
  assert.ok(xmasMeta.proximityRadiusRingRoad >= 15.0);

  const classicMeta = getActiveIslandMarketMeta('sapporo_classic');
  assert.equal(classicMeta.tagEmoji, '🍜');
  assert.equal(classicMeta.tagTitleTh, 'ตลาดซัปโปโร');
});

test('Hero Giant Christmas Tree builds at hero scale (~15.6u), animates star & twinkling lights, and survives Toon conversion', () => {
  const tree = buildHeroChristmasTree({ height: 15.6, sharedRadialGlowTex: null });
  assert.equal(tree.actualHeight, 15.6);

  tree.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(tree.group);
  assert.ok(box.max.y >= 15.2, `Expected hero tree top >= 15.2u, got ${box.max.y.toFixed(2)}`);

  let instancedCount = 0;
  tree.group.traverse((obj) => {
    if (obj.isInstancedMesh) instancedCount++;
  });
  assert.ok(instancedCount >= 7, `Expected >= 7 InstancedMeshes for ornaments/lights/tinsel, got ${instancedCount}`);

  const starMatBefore = tree.animation.starCoreMat;
  convertGroupToStylizedToon(tree.group, { outline: true });
  assert.equal(tree.animation.starCoreMat, starMatBefore);

  updateChristmasMarketAnimation(tree.animation, 1.5, false);
  const dayIntensity = tree.animation.starCoreMat.emissiveIntensity;
  const rotBefore = tree.animation.starTopper.rotation.y;
  updateChristmasMarketAnimation(tree.animation, 3.0, true);
  assert.notEqual(tree.animation.starTopper.rotation.y, rotBefore);
  assert.ok(tree.animation.starCoreMat.emissiveIntensity > dayIntensity * 0.9);

  disposeObject3D(tree.group);
});

test('Expanded 30x19 U-Shaped Sapporo Christmas Market clears West Ring Road, street dressing, all hangout spots & arch walk-in', () => {
  const foodZoneCenter = { x: -58.5, z: -1.0 };
  const market = buildSapporoChristmasMarketZone({
    foodCenter: foodZoneCenter,
    rotY: 0.12,
    isRingRoad: true,
    isPlazaLayout: true,
    trackWidth: 17.0,
    sharedRadialGlowTex: null,
  });

  assert.ok(market.heroTreeHeight >= 15.5);
  assert.ok(market.animation.firepitFlames && market.animation.firepitFlames.length >= 3);
  updateChristmasMarketAnimation(market.animation, 2.25, true);

  const ids = new Set(market.obstacles.map((o) => o.id));
  assert.ok(ids.has('christmas_hero_tree'), 'Giant tree must have a circle collider');
  assert.ok(ids.has('christmas_north_hut'), 'North Cocoa & Jingisukan hut must have a box collider');
  assert.ok(ids.has('christmas_south_hut'), 'South Gifts & Gingerbread hut must have a box collider');
  assert.ok(ids.has('christmas_firepit'), 'Winter Stone Firepit must have a circle collider');
  assert.ok(
    ids.has('christmas_arch_pillar_n') && ids.has('christmas_arch_pillar_s'),
    'Entrance arch pillars must have colliders'
  );

  // Verify the expanded East Arch & colliders stay strictly west of the West Ring Road shoulder (X <= -39.4)
  for (const obs of market.obstacles) {
    const eastEdge = obs.kind === 'circle' ? obs.cx + obs.radius : obs.cx + obs.halfW;
    assert.ok(
      eastEdge <= -39.4,
      `Market obstacle ${obs.id} eastEdge=${eastEdge.toFixed(2)} must stay west of West Ring Road (-39.4)`
    );
  }

  const streetDressing = buildTownStreetDressingMesh();
  const allObstacles = buildDefaultIslandObstacles({
    cafePos: { x: -46.5, z: 30.5 },
    cafeRotY: 1.78,
    cafeHalfW: 4.95,
    cafeHalfD: 4.15,
    fortunePos: { x: -32.5, z: 32.0 },
    fortuneRotY: 1.92,
    fortuneRadius: 4.9,
    onsenCenter: { x: -33.0, z: -37.5 },
    onsenRadius: 9.2,
    foodZoneCenter,
    foodZoneRotY: 0.12,
    foodHalfW: 4.5,
    foodHalfD: 8.2,
    foodBackOffset: 5.2,
    questBoardPos: { x: -19.0, z: 28.5 },
    questBoardRotY: 0.24,
    questHalfW: 3.2,
    questHalfD: 1.45,
    finishersPodiumPos: { x: 30.0, z: 0 },
    podiumHalfW: 2.1,
    podiumHalfD: 2.4,
    sportsCourtyardX: 58.5,
    iceMonumentRadius: 5.0,
    fountainPos: { x: 0.0, z: 37.5 },
    fountainRadius: 6.0,
    lighthousePos: { x: -65.5, z: -39.5 },
    lighthouseRadius: 4.2,
    extraObstacles: [...market.obstacles, ...streetDressing.obstacles],
  });

  // 1. Every single food_market hangout spot in HOKKAIDO_TOWN_HANGOUT_SPOTS must stay strictly walkable
  const foodSpots = HOKKAIDO_TOWN_HANGOUT_SPOTS.filter((s) => s.zone === 'food_market');
  assert.ok(foodSpots.length >= 3);
  for (const spot of foodSpots) {
    assert.equal(
      isPointBlockedByObstacles(spot.x, spot.z, 0.6, allObstacles),
      false,
      `Hangout spot (${spot.x}, ${spot.z}) must not be blocked by expanded Christmas Market obstacles`
    );
  }

  // 2. Existing town snowman at (-45.2, +6.2) must NOT be overlapped by our new South Chalet / Firepit / Tree
  assert.equal(
    isPointBlockedByObstacles(-45.2, 6.2, 0.85, market.obstacles),
    false,
    'Expanded market obstacles must stay clear of town snowman (-45.2, 6.2)'
  );

  // 3. Click-to-walk entrance target AND the entire straight central promenade (lx = +16 down to +0.5, lz ∈ [-2.5, +2.5])
  //    must be 100% unobstructed so players NEVER bump into the Christmas tree walking straight into the market!
  const meta = getActiveIslandMarketMeta('sapporo_christmas_fusion');
  const walkX = foodZoneCenter.x + meta.focusWalkOffset.x;
  const walkZ = foodZoneCenter.z + meta.focusWalkOffset.z;
  assert.equal(
    isPointBlockedByObstacles(walkX, walkZ, 0.6, allObstacles),
    false,
    `Arch walk target (${walkX.toFixed(2)}, ${walkZ.toFixed(2)}) must be clear`
  );
  const rotY = 0.12;
  for (let lx = 0.5; lx <= 16.0; lx += 1.0) {
    for (const lz of [-2.4, 0, 2.4]) {
      const wx = foodZoneCenter.x + lx * Math.cos(rotY) + lz * Math.sin(rotY);
      const wz = foodZoneCenter.z - lx * Math.sin(rotY) + lz * Math.cos(rotY);
      assert.equal(
        isPointBlockedByObstacles(wx, wz, 0.6, allObstacles),
        false,
        `Central promenade point local(${lx}, ${lz}) -> world(${wx.toFixed(2)}, ${wz.toFixed(2)}) must be completely clear!`
      );
    }
  }

  // 4. Walking straight into the Hero Christmas Tree center IS properly blocked
  assert.equal(
    isPointBlockedByObstacles(market.heroTreeWorldPos.x, market.heroTreeWorldPos.z, 0.6, allObstacles),
    true,
    'Giant Christmas Tree base should block walking straight through it'
  );

  // 5. Clean GPU disposal
  convertGroupToStylizedToon(market.group, { outline: true });
  disposeObject3D(market.group);
  disposeObject3D(streetDressing.group);
});
