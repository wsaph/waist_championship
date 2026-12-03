import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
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
      const aliasBase =
        sub.startsWith('engine/') ||
        sub.startsWith('network/') ||
        sub.startsWith('store/') ||
        sub.startsWith('types/')
          ? path.join(repoRoot, 'src', sub)
          : path.join(repoRoot, sub);
      const resolved = resolveTsFileCandidate(aliasBase);
      if (resolved) return nextResolve(resolved, context);
    }

    if (isWorkspaceParent && (specifier.startsWith('./') || specifier.startsWith('../'))) {
      const parentPath = fileURLToPath(parentUrl);
      const absBase = path.resolve(path.dirname(parentPath), specifier);
      const resolved = resolveTsFileCandidate(absBase);
      if (resolved) return nextResolve(resolved, context);
    }

    return nextResolve(specifier, context);
  },
});

const collision = await import('../src/engine/physics/island_collision.ts');
const catalog = await import('../lib/housing_catalog.ts');
const housingSchema = await import('../lib/housing_schema.ts');
const housingDb = await import('../lib/housing_db.ts');
const housing3d = await import('../src/engine/entities/housing_entity.ts');
const villageMesh = await import('../src/engine/entities/village_house_mesh.ts');
const proceduralArt = await import('../src/engine/scene/procedural_art.ts');
const toonArt = await import('../src/engine/scene/toon_art_system.ts');
const sceneMgr = await import('../src/engine/scene/scene_manager.ts');

test('2D Collision: Circle vs AABB, Rotated Box, and Circle resolves overlaps & supports wall sliding', () => {
  const bounds = { minX: -50, maxX: 50, minZ: -40, maxZ: 40 };
  const box = {
    id: 'test_house',
    kind: 'box',
    cx: 0,
    cz: 0,
    halfW: 3,
    halfD: 2,
  };
  const circle = {
    id: 'test_onsen',
    kind: 'circle',
    cx: 12,
    cz: 0,
    radius: 4,
  };
  const rotatedCafe = {
    id: 'test_cafe',
    kind: 'box',
    cx: -15,
    cz: 10,
    halfW: 2.5,
    halfD: 2.0,
    rotY: 0.35,
  };

  // Walking diagonally into south face of AABB slides smoothly along X while staying outside Z >= 2.6
  const slide = collision.resolveWalkStep({
    fromX: 0,
    fromZ: 2.65,
    deltaX: 0.5,
    deltaZ: -0.4,
    actorRadius: 0.6,
    bounds,
    obstacles: [box],
  });
  assert.equal(slide.collided, true);
  assert.ok(slide.x > 0.45, 'Sliding along south face should preserve X velocity');
  assert.ok(slide.z >= 2.59, `Actor should stay outside box south face, got z=${slide.z}`);

  // Walking into circular Onsen pushes actor outside radius + actorRadius
  const circleHit = collision.resolveWalkStep({
    fromX: 12,
    fromZ: 4.8,
    deltaX: 0,
    deltaZ: -0.8,
    actorRadius: 0.6,
    bounds,
    obstacles: [circle],
  });
  assert.equal(circleHit.collided, true);
  const distFromCenter = Math.hypot(circleHit.x - 12, circleHit.z - 0);
  assert.ok(distFromCenter >= 4.59, `Expected dist >= 4.6, got ${distFromCenter}`);

  // Tap-to-Walk inside rotated Pet Café projects cleanly outside the building
  const proj = collision.projectWalkTargetOutsideObstacles(
    -15,
    10,
    0.6,
    bounds,
    [rotatedCafe]
  );
  assert.equal(proj.adjusted, true);
  assert.equal(
    collision.isPointBlockedByObstacles(proj.x, proj.z, 0.55, [rotatedCafe]),
    false,
    'Projected tap target must be outside rotated box'
  );
});

test('North Village Layout: houses sit east of Onsen, west of Sports Park, with unobstructed doorways', () => {
  const sampleHouses = Array.from({ length: 6 }, (_, i) => ({
    userId: i + 1,
    ownerName: `Hero${i + 1}`,
    ownerEmoji: '🐰',
    tier: ((i % 3) + 1),
    roofColor: '#9a3412',
    wallColor: '#fef3c7',
    interiorTheme: 'theme_nordic_wood',
    houseName: `บ้าน ${i + 1}`,
    plotIndex: i,
  }));

  const plots = housing3d.computeNorthVillagePlotPositions({
    houses: sampleHouses,
    onsenCenter: { x: -15.5, z: -20.8 },
    sportsPlazaX: 41.5,
    trackStartX: -24,
  });

  assert.equal(plots.length, 6);
  const allObstacles = plots.map((p) => p.obstacle);
  for (const plot of plots) {
    // Doorway must NEVER be blocked by its own or any neighbor's house obstacle
    assert.equal(
      collision.isPointBlockedByObstacles(plot.doorPos.x, plot.doorPos.z, 0.5, allObstacles),
      false,
      `Doorway for house ${plot.house.userId} should be clear`
    );
    // Must stay clear of the 7-lane track (z <= -16)
    assert.ok(plot.position.z <= -20, `House must be on north meadow, got z=${plot.position.z}`);
  }
});

test('SQLite Housing DB end-to-end: buy Lv.1, upgrade Lv.2/Lv.3, buy furniture & theme, validate & save layout', async () => {
  const tmpFile = path.join(os.tmpdir(), `waist_housing_test_${Date.now()}.db`);
  const db = createClient({ url: `file:${tmpFile}` });

  try {
    await db.execute(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        avatar_emoji TEXT DEFAULT '🐰',
        points INTEGER NOT NULL DEFAULT 0
      )
    `);
    await housingSchema.ensureHousingSchemas(db);

    await db.execute({
      sql: `INSERT INTO users (id, name, avatar_emoji, points) VALUES (1, 'Alice', '🐱', 20000)`,
      args: [],
    });

    // 1. Buy Lv.1 House (1,500 pts, 8x8)
    const buyRes = await housingDb.buyHouse(db, 1);
    assert.equal(buyRes.ok, true);
    if (!buyRes.ok) return;
    assert.equal(buyRes.detail.house.tier, 1);
    assert.equal(buyRes.detail.points, 18500);
    assert.ok(buyRes.detail.inventory.some((i) => i.itemId === 'furn_rug_cozy'));
    assert.ok(buyRes.detail.inventory.some((i) => i.itemId === 'furn_plant_potted'));

    // 2. Buy Sofa (220 pts) & Sakura Theme (220 pts)
    const sofaRes = await housingDb.buyFurnitureItem(db, 1, 'furn_sofa_cream');
    assert.equal(sofaRes.ok, true);
    const themeRes = await housingDb.buyOrApplyTheme(db, 1, 'theme_sakura_tatami');
    assert.equal(themeRes.ok, true);
    if (!themeRes.ok) return;
    assert.equal(themeRes.detail.house.interiorTheme, 'theme_sakura_tatami');
    assert.equal(themeRes.detail.points, 18500 - 220 - 220);

    // 3. Reject overlapping solid placements
    const overlapRes = await housingDb.saveHousePlacements(db, 1, [
      { itemId: 'furn_sofa_cream', gridX: 0, gridZ: 0, rotation: 0 },
      { itemId: 'furn_plant_potted', gridX: 0, gridZ: 0, rotation: 0 },
    ]);
    assert.equal(overlapRes.ok, false);

    // 4. Reject out-of-bounds placement on 8x8 Lv.1 grid (2-wide sofa at gridX=7 overflows)
    const oobRes = await housingDb.saveHousePlacements(db, 1, [
      { itemId: 'furn_sofa_cream', gridX: 7, gridZ: 0, rotation: 0 },
    ]);
    assert.equal(oobRes.ok, false);

    // 5. Save valid layout (rug walkable under sofa is allowed!)
    const validSave = await housingDb.saveHousePlacements(db, 1, [
      { itemId: 'furn_rug_cozy', gridX: 1, gridZ: 1, rotation: 0 },
      { itemId: 'furn_sofa_cream', gridX: 1, gridZ: 1, rotation: 0 },
      { itemId: 'furn_plant_potted', gridX: 7, gridZ: 0, rotation: 0 },
    ]);
    assert.equal(validSave.ok, true);
    if (!validSave.ok) return;
    assert.equal(validSave.detail.placements.length, 3);

    // 6. Upgrade Lv.1 -> Lv.2 (4,000 pts) -> Lv.3 (10,000 pts)
    const up2 = await housingDb.upgradeHouse(db, 1);
    assert.equal(up2.ok, true);
    if (!up2.ok) return;
    assert.equal(up2.detail.house.tier, 2);

    const up3 = await housingDb.upgradeHouse(db, 1);
    assert.equal(up3.ok, true);
    if (!up3.ok) return;
    assert.equal(up3.detail.house.tier, 3);

    // 7. Update exterior colors & name
    const styleRes = await housingDb.updateHouseStyle(db, 1, {
      roofColor: '#be123c',
      wallColor: '#fce7f3',
      houseName: 'ปราสาทแมวสามสี',
    });
    assert.equal(styleRes.ok, true);
    const publicList = await housingDb.listPublicIslandHouses(db);
    assert.equal(publicList.length, 1);
    assert.equal(publicList[0].houseName, 'ปราสาทแมวสามสี');
    assert.equal(publicList[0].tier, 3);
  } finally {
    db.close();
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
});

test('Headless 3D Housing Builders: all 3 house tiers, 4 room themes, and all 18 furniture items build cleanly', () => {
  for (const tierDef of catalog.HOUSE_TIERS) {
    const ext = housing3d.buildHouseExteriorMesh(
      tierDef.tier,
      tierDef.defaultRoofColor,
      tierDef.defaultWallColor
    );
    assert.ok(ext.group.children.length > 0, `Tier ${tierDef.tier} exterior should have meshes`);
  }

  for (const theme of catalog.HOUSE_THEMES) {
    const room = housing3d.buildHouseInteriorRoom(8, theme.id);
    assert.ok(room.roomGroup.children.length > 0, `Theme ${theme.id} room should have meshes`);
  }

  assert.equal(catalog.HOUSE_FURNITURE_CATALOG.length, 18);
  for (const furn of catalog.HOUSE_FURNITURE_CATALOG) {
    const built = housing3d.buildFurnitureMesh(furn.id);
    assert.ok(built.group.children.length > 0, `Furniture ${furn.id} should have meshes`);
    built.animate?.(1.25);
  }

  // Verify interior furniture obstacle generation skips walkable rugs
  const obstacles = housing3d.buildInteriorFurnitureObstacles(
    [
      { itemId: 'furn_rug_cozy', gridX: 2, gridZ: 2, rotation: 0 },
      { itemId: 'furn_sofa_cream', gridX: 0, gridZ: 0, rotation: 0 },
    ],
    6
  );
  assert.equal(obstacles.length, 1);
  assert.equal(obstacles[0].kind, 'box');
});

test('Full Island Spatial Layout Audit (Hero-Scale Living Town 164×112): ZERO overlaps across Track, Ring Road, Lighthouse, Food Market, 2-Tier Onsen, South Semi-Circular Fountain Plaza, NE Villa Quarter, 2×2 Sports Park, 6 Coastal Gazebos, 2 Fishing Piers, Street Dressing & 10 Staggered Lv.3 Houses', () => {
  const streetDressing = villageMesh.buildTownStreetDressingMesh();
  const scenicHouses = villageMesh.buildScenicTownHousesMesh();
  const fishingPiers = villageMesh.buildIslandFishingPiersMesh(toonArt.ISLAND_SEA_LEVEL_Y);
  assert.equal(scenicHouses.obstacles.length, 4, 'Should build 4 unique scenic luxury villas');
  assert.equal(scenicHouses.windmillSails.length, 1, 'SE Windmill Bakery should expose 1 animated sail hub');
  assert.equal(scenicHouses.swayingLanterns.length, 2, 'SE Japanese Ryokan should expose 2 swaying Chōchin lanterns');
  assert.equal(scenicHouses.smokePuffs.length, 12, 'All 4 scenic houses should emit curling chimney smoke puffs');
  assert.equal(fishingPiers.lamps.length, 2, 'West Pier & NE Pier should each mount a glowing harbor lantern');
  assert.ok(streetDressing.lamps.length >= 14, `Expected >= 14 glowing town streetlamps, got ${streetDressing.lamps.length}`);
  assert.ok(streetDressing.obstacles.length >= 14, `Expected >= 14 street dressing obstacles, got ${streetDressing.obstacles.length}`);
  assert.ok(streetDressing.group.children.length >= 30, 'Street dressing should include lamps, fences, benches, signposts & snowmen');

  for (const houseCount of [5, 10]) {
    const trackStartX = -24.0;
    const trackEndX = 24.0;
    const trackWidth = 17.0;
    const foodZoneCenter = { x: -58.5, z: -1.0 };
    const lighthousePos = { x: -65.5, z: -39.5 };
    const onsenCenter = { x: -33.0, z: -37.5 };
    const cafePos = { x: -46.5, z: 30.5 };
    const fortunePos = { x: -32.5, z: 32.0 };
    const questBoardPos = { x: -19.0, z: 28.5 };
    const fountainPos = { x: 0.0, z: 37.5 };
    const sportsPlazaX = 50.0;
    const sportsCourtyardX = 58.5;
    const sportsPlazaBackX = 67.5;
    const islandCenterX = 0;
    const islandW = 164;
    const islandCornerRadius = 24;

    const manors = Array.from({ length: houseCount }, (_, i) => ({
      userId: i + 1,
      ownerName: `Owner${i + 1}`,
      ownerEmoji: '🏰',
      tier: 3,
      roofColor: '#6d28d9',
      wallColor: '#f8fafc',
      interiorTheme: 'theme_royal_marble',
      houseName: `คฤหาสน์ ${i + 1}`,
      plotIndex: i,
    }));

    const slots = housing3d.computeNorthVillageSlotLayouts({
      houses: manors,
      onsenCenter,
      sportsPlazaX,
      trackStartX,
    });
    const baseSouthHalfD = 56;
    const northMetrics = housing3d.computeDynamicNorthEdgeMetrics(slots, baseSouthHalfD);
    const islandD = northMetrics.northHalfD + baseSouthHalfD;
    const islandCenterZ = (baseSouthHalfD - northMetrics.northHalfD) / 2;
    const outerIslandBounds = {
      minX: islandCenterX - islandW / 2,
      maxX: islandCenterX + islandW / 2,
      minZ: islandCenterZ - islandD / 2,
      maxZ: islandCenterZ + islandD / 2,
      cornerRadius: islandCornerRadius,
    };

    if (houseCount === 5) {
      // 5 occupied plots auto-expands to 7 plots (2 rows -> +18 north expansion for Hero-scale houses)
      assert.equal(northMetrics.northHalfD, 74);
    } else {
      // 10 occupied plots auto-expands to 12 plots (3 rows -> +36 north expansion for Hero-scale houses)
      assert.equal(northMetrics.northHalfD, 92);
    }
    // Single-row village keeps exact 164×112 centered footprint despite organic Z-stagger
    const singleRowMetrics = housing3d.computeDynamicNorthEdgeMetrics(slots.slice(0, 5), baseSouthHalfD);
    assert.equal(singleRowMetrics.northHalfD, 56);
    assert.equal(singleRowMetrics.northHalfD + baseSouthHalfD, 112);

    // Verify organic Z-stagger is active across row 1 houses
    const row1Zs = slots.slice(0, 5).map((s) => s.position.z);
    assert.ok(new Set(row1Zs).size >= 3, `North village row 1 should stagger front/back, got Z=${row1Zs.join(',')}`);

    // Verify Dynamic North Edge clearance >= 4.5 units between northernmost house back and north pines/edge
    assert.ok(
      northMetrics.topHouseBackZ - northMetrics.northPineZ >= 4.5,
      `Expected >= 4.5 units clearance from top house back (${northMetrics.topHouseBackZ}) to north pines (${northMetrics.northPineZ})`
    );

    // Verify generous breathing gap between enlarged 1.25x 2-Tier Onsen East edge and Village Plot #0 West edge
    const onsenEastEdge = onsenCenter.x + 11.5; // -21.5
    const firstHouseWestEdge = slots[0].position.x - slots[0].halfW; // -2.2 - 6.5 = -8.7
    assert.ok(
      firstHouseWestEdge - onsenEastEdge >= 10.0,
      `Village Row 1 too close to 2-Tier Onsen: gap=${(firstHouseWestEdge - onsenEastEdge).toFixed(2)}`
    );

    const coastalGazebos = [
      [-66.5, 17.5],
      [-58.0, 37.5],
      [-24.0, 46.5],
      [24.0, 46.5],
      [58.0, 36.5],
      [76.5, 0.0],
    ];

    const boxes = [
      { name: 'RunningTrack7Lane', minX: trackStartX, maxX: trackEndX, minZ: -trackWidth / 2, maxZ: trackWidth / 2 },
      { name: 'FinishersPodium', minX: 30.0 - 2.1, maxX: 30.0 + 2.1, minZ: -2.4, maxZ: 2.4 },
      { name: 'GoldenDumbbell', minX: 25.8 - 1.5, maxX: 25.8 + 1.5, minZ: 9.8 - 0.9, maxZ: 9.8 + 0.9 },
      { name: 'FoodMarket', minX: foodZoneCenter.x - 12.0, maxX: foodZoneCenter.x + 12.0, minZ: foodZoneCenter.z - 9.5, maxZ: foodZoneCenter.z + 9.5 },
      { name: 'LighthouseHill', minX: lighthousePos.x - 10.0, maxX: lighthousePos.x + 10.0, minZ: lighthousePos.z - 10.0, maxZ: lighthousePos.z + 10.0 },
      { name: 'Onsen2Tier', minX: onsenCenter.x - 11.5, maxX: onsenCenter.x + 11.5, minZ: onsenCenter.z - 11.5, maxZ: onsenCenter.z + 11.5 },
      { name: 'PetCafe', minX: cafePos.x - 5.48, maxX: cafePos.x + 5.48, minZ: cafePos.z - 5.98, maxZ: cafePos.z + 5.98 },
      { name: 'FortuneBooth', minX: fortunePos.x - 4.9, maxX: fortunePos.x + 4.9, minZ: fortunePos.z - 4.9, maxZ: fortunePos.z + 4.9 },
      { name: 'QuestBoard', minX: questBoardPos.x - 3.3, maxX: questBoardPos.x + 3.3, minZ: questBoardPos.z - 2.1, maxZ: questBoardPos.z + 2.1 },
      { name: 'WinterFountain', minX: fountainPos.x - 6.2, maxX: fountainPos.x + 6.2, minZ: fountainPos.z - 6.2, maxZ: fountainPos.z + 6.2 },
      { name: 'Volleyball', minX: sportsPlazaX - 7.7, maxX: sportsPlazaX + 7.7, minZ: -15.5 - 5.0, maxZ: -15.5 + 5.0 },
      { name: 'Soccer', minX: sportsPlazaBackX - 8.0, maxX: sportsPlazaBackX + 8.0, minZ: -15.5 - 5.2, maxZ: -15.5 + 5.2 },
      { name: 'IceMonument', minX: sportsCourtyardX - 5.2, maxX: sportsCourtyardX + 5.2, minZ: -5.2, maxZ: 5.2 },
      { name: 'Sumo', minX: sportsPlazaX - 5.5, maxX: sportsPlazaX + 5.5, minZ: 15.5 - 5.5, maxZ: 15.5 + 5.5 },
      { name: 'Taekwondo', minX: sportsPlazaBackX - 5.9, maxX: sportsPlazaBackX + 5.9, minZ: 15.5 - 6.25, maxZ: 15.5 + 6.25 },
      ...coastalGazebos.map(([gx, gz], gi) => ({
        name: `CoastalGazebo#${gi}`,
        minX: gx - 2.15,
        maxX: gx + 2.15,
        minZ: gz - 1.45,
        maxZ: gz + 1.45,
      })),
      ...villageMesh.SCENIC_TOWN_HOUSES.map((sh) => {
        const c = Math.abs(Math.cos(sh.rotY));
        const s = Math.abs(Math.sin(sh.rotY));
        const extX = sh.halfW * c + sh.halfD * s;
        const extZ = sh.halfW * s + sh.halfD * c;
        return {
          name: sh.id,
          minX: sh.x - extX,
          maxX: sh.x + extX,
          minZ: sh.z - extZ,
          maxZ: sh.z + extZ,
        };
      }),
      ...slots.map((sl) => ({
        name: `Plot#${sl.plotIndex}`,
        minX: sl.position.x - sl.halfW,
        maxX: sl.position.x + sl.halfW,
        minZ: sl.position.z - sl.halfD,
        maxZ: sl.position.z + sl.halfD,
      })),
    ];

    // 1. Every single landmark center must sit safely INSIDE the rounded island shoreline
    for (const b of boxes) {
      const cx = (b.minX + b.maxX) / 2;
      const cz = (b.minZ + b.maxZ) / 2;
      const shore = collision.computeDistanceToRoundedShore(cx, cz, outerIslandBounds);
      assert.ok(
        shore.dist >= 4.0,
        `[houses=${houseCount}] ${b.name} center (${cx.toFixed(1)}, ${cz.toFixed(1)}) is too close to rounded shoreline (dist=${shore.dist.toFixed(2)})`
      );
    }

    // 2. Pairwise AABB check: NO two zones may overlap!
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapX = a.minX < b.maxX && a.maxX > b.minX;
        const overlapZ = a.minZ < b.maxZ && a.maxZ > b.minZ;
        assert.equal(
          overlapX && overlapZ,
          false,
          `[houses=${houseCount}] Layout overlap detected between ${a.name} and ${b.name}!`
        );
      }
    }

    // 3. Every village & luxury villa doorway must be strictly unobstructed by ALL island + house + sports structure + street dressing obstacles
    const sportsStructureObstacles = collision.buildSportsZoneStructureObstacles({
      sumo: { x: sportsPlazaX, z: 15.5, rotY: -0.52, scaleX: 1.64, scaleZ: 1.64 },
      taekwondo: { x: sportsPlazaBackX, z: 15.5, rotY: -0.35, scaleX: 1.84, scaleZ: 1.86 },
    });
    const allObstacles = collision.buildDefaultIslandObstacles({
      cafePos,
      cafeRotY: 0.78,
      cafeHalfW: 4.95,
      cafeHalfD: 4.15,
      fortunePos,
      fortuneRotY: 0.48,
      fortuneRadius: 4.9,
      onsenCenter,
      onsenRadius: 11.4,
      foodZoneCenter,
      foodZoneRotY: 0.12,
      foodHalfW: 4.5,
      foodHalfD: 8.2,
      foodBackOffset: 5.2,
      questBoardPos,
      questBoardRotY: 0.24,
      questHalfW: 3.2,
      questHalfD: 1.45,
      finishersPodiumPos: { x: 30.0, z: 0 },
      podiumHalfW: 2.1,
      podiumHalfD: 2.4,
      sportsCourtyardX,
      iceMonumentRadius: 5.0,
      fountainPos,
      fountainRadius: 6.0,
      lighthousePos,
      lighthouseRadius: 4.2,
      extraObstacles: [
        ...slots.map((s) => s.obstacle),
        ...streetDressing.obstacles,
        ...scenicHouses.obstacles,
        ...sportsStructureObstacles,
      ],
    });
    // Selective sports colliders leave Sumo & Taekwondo floor centers open while blocking pillars/walls
    assert.equal(
      collision.isPointBlockedByObstacles(sportsPlazaX, 15.5, 0.55, sportsStructureObstacles),
      false,
      'Sumo floor center must remain walkable'
    );
    assert.equal(
      collision.isPointBlockedByObstacles(sportsPlazaBackX, 15.5, 0.55, sportsStructureObstacles),
      false,
      'Taekwondo dojang floor center must remain walkable'
    );
    assert.ok(sportsStructureObstacles.length === 7, 'Expected 4 Sumo pillars + 1 TKD back wall + 2 TKD front pillars');

    for (const sl of slots) {
      assert.equal(
        collision.isPointBlockedByObstacles(sl.doorPos.x, sl.doorPos.z, 0.5, allObstacles),
        false,
        `[houses=${houseCount}] Doorway of Plot#${sl.plotIndex} is obstructed!`
      );
    }
    for (const sh of villageMesh.SCENIC_TOWN_HOUSES) {
      assert.equal(
        collision.isPointBlockedByObstacles(sh.doorPos.x, sh.doorPos.z, 0.5, allObstacles),
        false,
        `[houses=${houseCount}] Doorway of Luxury Villa ${sh.id} is obstructed!`
      );
    }

    // 4. Every street dressing prop (lamps, fences, benches, signposts, snowmen) stays cleanly outside all landmark & house AABBs
    for (const prop of streetDressing.obstacles) {
      for (const b of boxes) {
        const inside = prop.cx > b.minX && prop.cx < b.maxX && prop.cz > b.minZ && prop.cz < b.maxZ;
        assert.equal(
          inside,
          false,
          `[houses=${houseCount}] Street prop ${prop.id} (${prop.cx.toFixed(1)}, ${prop.cz.toFixed(1)}) sits inside ${b.name}!`
        );
      }
    }

    // 5. NE Cliff Villas face 3/4 inward toward central arena & South Overview camera (0, 68)
    const neInwardLandmarks = [
      { name: 'NordicTower', x: 65.0, z: -42.0, rotY: -0.58 },
      { name: 'AlpineConservatory', x: 71.0, z: -28.4, rotY: -0.82 },
    ];
    for (const lm of neInwardLandmarks) {
      const fx = Math.sin(lm.rotY);
      const fz = Math.cos(lm.rotY);
      const arenaLen = Math.hypot(-lm.x, -lm.z);
      const toArenaDot = (fx * -lm.x + fz * -lm.z) / arenaLen;
      const camLen = Math.hypot(-lm.x, 68 - lm.z);
      const toCamDot = (fx * -lm.x + fz * (68 - lm.z)) / camLen;
      assert.ok(
        toArenaDot >= 0.9,
        `${lm.name} should face inward toward central arena (dot=${toArenaDot.toFixed(3)})`
      );
      assert.ok(
        toCamDot >= 0.8,
        `${lm.name} should face cleanly toward South Overview camera (dot=${toCamDot.toFixed(3)})`
      );
    }

    // South-facing landmarks & arenas (SW Wing PetCafe/Fortune, SE Wing Bakery/Ryokan, and Sumo/Taekwondo)
    // must open clearly toward the South Overview camera (dot >= 0.80) so no storefront or dojang back wall turns away!
    const southFacingShowcases = [
      { name: 'PetCafe', x: cafePos.x, z: cafePos.z, rotY: 0.78, minFountainDot: 0.65 },
      { name: 'FortuneBooth', x: fortunePos.x, z: fortunePos.z, rotY: 0.48, minFountainDot: 0.55 },
      { name: 'Sumo', x: sportsPlazaX, z: 15.5, rotY: -0.52, minFountainDot: 0 },
      { name: 'Taekwondo', x: sportsPlazaBackX, z: 15.5, rotY: -0.35, minFountainDot: 0 },
      ...villageMesh.SCENIC_TOWN_HOUSES.filter(
        (h) => h.style === 'windmill_bakery' || h.style === 'japanese_ryokan'
      ).map((sh) => ({ name: sh.id, x: sh.x, z: sh.z, rotY: sh.rotY, minFountainDot: 0.65 })),
    ];
    for (const lm of southFacingShowcases) {
      const fx = Math.sin(lm.rotY);
      const fz = Math.cos(lm.rotY);
      const toCamLen = Math.hypot(-lm.x, 68 - lm.z);
      const toCamDot = (fx * -lm.x + fz * (68 - lm.z)) / toCamLen;
      assert.ok(
        toCamDot >= 0.8,
        `${lm.name} front facade should face South Overview camera cleanly (dot=${toCamDot.toFixed(3)})`
      );
      if (lm.minFountainDot > 0) {
        const toFountainLen = Math.hypot(fountainPos.x - lm.x, fountainPos.z - lm.z);
        const toFountainDot = (fx * (fountainPos.x - lm.x) + fz * (fountainPos.z - lm.z)) / toFountainLen;
        assert.ok(
          toFountainDot >= lm.minFountainDot,
          `${lm.name} should angle 3/4 toward South Fountain Plaza (dot=${toFountainDot.toFixed(3)})`
        );
      }
    }
  }
});

test('Rounded Island Physics, Sculpted Cliff Depth, Walkable Fishing Piers & Pier/Shore Fishing', () => {
  const outer = { minX: -82, maxX: 82, minZ: -56, maxZ: 56, cornerRadius: 24 };
  const walkBounds = {
    minX: -79.4,
    maxX: 79.4,
    minZ: -53.4,
    maxZ: 53.4,
    cornerRadius: 21.4,
    extensions: villageMesh.ISLAND_PIER_WALK_SPECS,
  };

  // Attempting to walk into the far SW corner (-79, +53) clamps smoothly onto the rounded corner arc!
  const clamped = collision.clampPointToRoundedBounds(-79, 53, walkBounds);
  const cornerCx = walkBounds.minX + walkBounds.cornerRadius; // -58
  const cornerCz = walkBounds.maxZ - walkBounds.cornerRadius; // +32
  const arcDist = Math.hypot(clamped.x - cornerCx, clamped.z - cornerCz);
  assert.ok(
    Math.abs(arcDist - walkBounds.cornerRadius) < 0.01,
    `Corner clamp should project onto corner arc r=${walkBounds.cornerRadius}, got ${arcDist}`
  );

  // Walkable extensions allow stepping cleanly out onto West Pier, NE Pier & South Fountain Ocean Terrace!
  const onWestPier = collision.clampPointToRoundedBounds(-88.5, 5.5, walkBounds);
  assert.ok(Math.abs(onWestPier.x - -88.5) < 0.01 && Math.abs(onWestPier.z - 5.5) < 0.01);
  const onNePier = collision.clampPointToRoundedBounds(88.5, -24.0, walkBounds);
  assert.ok(Math.abs(onNePier.x - 88.5) < 0.01 && Math.abs(onNePier.z - -24.0) < 0.01);
  const onSouthTerrace = collision.clampPointToRoundedBounds(0.0, 54.8, walkBounds);
  assert.ok(Math.abs(onSouthTerrace.x) < 0.01 && Math.abs(onSouthTerrace.z - 54.8) < 0.01);

  // Fishing evaluator triggers on West Pier (casts West), NE Pier (casts East), South Terrace (casts South) & normal rounded shoreline
  const westFish = collision.evaluateIslandShoreAndPierFishing(-89.0, 5.5, outer, villageMesh.ISLAND_PIER_WALK_SPECS, 3.8);
  assert.equal(westFish.nearOcean, true);
  assert.equal(westFish.pierId, 'west_pier');
  assert.equal(westFish.normalX, -1);

  const neFish = collision.evaluateIslandShoreAndPierFishing(89.0, -24.0, outer, villageMesh.ISLAND_PIER_WALK_SPECS, 3.8);
  assert.equal(neFish.nearOcean, true);
  assert.equal(neFish.pierId, 'ne_pier');
  assert.equal(neFish.normalX, 1);

  const terraceFish = collision.evaluateIslandShoreAndPierFishing(0, 55.2, outer, villageMesh.ISLAND_PIER_WALK_SPECS, 3.8);
  assert.equal(terraceFish.nearOcean, true);
  assert.equal(terraceFish.pierId, 'south_fountain_terrace');
  assert.equal(terraceFish.normalZ, 1);

  // Curved shore distance at straight South shore (0, +53.0) -> dist = 3.0, outward normal (0, +1)
  const southShore = collision.computeDistanceToRoundedShore(0, 53.0, outer);
  assert.ok(Math.abs(southShore.dist - 3.0) < 0.01);
  assert.ok(Math.abs(southShore.normalX) < 0.01 && southShore.normalZ > 0.99);

  // Curved shore distance near SW rounded corner arc points diagonally outward SW (-x, +z)
  const swCornerShore = collision.computeDistanceToRoundedShore(clamped.x, clamped.z, outer);
  assert.ok(swCornerShore.dist <= 3.8 && swCornerShore.dist >= 2.0, `Expected SW walk edge dist ~2.6, got ${swCornerShore.dist}`);
  assert.ok(swCornerShore.normalX < -0.5 && swCornerShore.normalZ > 0.5, 'Corner normal should point outward SW');

  // Organic rounded island snow cap + 2-tier sculpted rocky cliff skirt + protruding South Fountain Bay bulge
  assert.equal(toonArt.ISLAND_SEA_LEVEL_Y, -2.4);
  const islandGeo = toonArt.createOrganicRoundedIslandGeometry(164, 112, 24, 0.78, 3.8);
  islandGeo.computeBoundingBox();
  assert.ok(Math.abs(islandGeo.boundingBox.max.y) < 0.02, `Island top should sit at Y≈0, got ${islandGeo.boundingBox.max.y}`);
  assert.ok(islandGeo.boundingBox.min.y < -0.7, 'Overhanging snow cap lip should be thick (>= 0.78u)');
  assert.ok(islandGeo.boundingBox.max.z > 59.0, `South Fountain Bay bulge should protrude past Z=59, got ${islandGeo.boundingBox.max.z}`);

  const cliffGeo = toonArt.createIslandCliffSkirtGeometry(164, 112, 24, {
    topY: -0.52,
    bottomY: toonArt.ISLAND_SEA_LEVEL_Y - 0.85,
    southBayBulge: 3.8,
  });
  cliffGeo.computeBoundingBox();
  assert.ok(cliffGeo.boundingBox.min.y <= toonArt.ISLAND_SEA_LEVEL_Y - 0.8, 'Rocky cliff skirt must plunge deep below sea level');
  assert.ok(cliffGeo.getAttribute('position').count > 200, 'Cliff skirt should have smooth organic perimeter rings');

  const foamGeo = toonArt.createRoundedShoreFoamGeometry(164, 112, 24, 3.6, 3.8);
  foamGeo.computeBoundingBox();
  assert.ok(foamGeo.boundingBox.max.x > 84, 'Shore foam should extend past island cliff base');
});

test('Procedural Art & Ghibli Village Meshes (Phase 1): all 6 presets, 3 house tiers, Real Estate Booth, Winter Fountain & Pathways build in headless Node', () => {
  for (const preset of [
    'wood_warm',
    'wood_dark',
    'brick_hokkaido',
    'cobble_snow',
    'woven_rug',
    'window_glow',
  ]) {
    const mat = proceduralArt.createProceduralMaterial(preset, { variationSeed: 3 });
    assert.ok(mat.isMeshStandardMaterial, `Preset ${preset} should produce MeshStandardMaterial`);
  }

  for (const tier of [1, 2, 3]) {
    const built = villageMesh.buildGhibliHouseExteriorMesh(tier, '#9a3412', '#fef3c7', { seed: tier });
    assert.ok(built.group.children.length >= 6, `Ghibli Tier ${tier} house should have rich geometry`);
  }

  const booth = villageMesh.buildRealEstateBoothMesh();
  assert.ok(booth.group.children.length >= 8);

  const fountain = villageMesh.buildWinterFountainPlazaMesh();
  assert.ok(fountain.group.children.length >= 10);
  fountain.animate(1.5);

  const pathways = villageMesh.buildIslandPathwaysMesh({
    trackStartX: -22,
    trackEndX: 22,
    trackWidth: 16.6,
    foodZoneCenter: { x: -33.5, z: 0 },
    onsenCenter: { x: -18.5, z: -23.5 },
    realEstatePos: { x: -11.0, z: -23.0 },
    villageStartX: -3.0,
    villageEndX: 24.0,
    villageRowZ: -23.0,
    cafePos: { x: -28.0, z: 21.5 },
    fortunePos: { x: -13.5, z: 24.5 },
    questBoardPos: { x: 2.5, z: 21.5 },
    fountainPos: { x: 18.5, z: 23.5 },
    sportsPlazaX: 40.5,
  });
  assert.ok(pathways.children.length >= 10, 'Pathways should link all island zones');
});

test('Sims-style Hybrid North Village: pre-places 2 ready-built FOR SALE cabins + 2 fenced empty lots and auto-expands', async () => {
  // 1. Empty village starts with 4 plots: #0-#1 ready-built, #2-#3 empty lots
  const starterSlots = housing3d.computeNorthVillageSlotLayouts({
    houses: [],
    onsenCenter: { x: -18.5, z: -23.5 },
    sportsPlazaX: 40.5,
    trackStartX: -22,
  });
  assert.equal(starterSlots.length, 4);
  assert.deepEqual(
    starterSlots.map((s) => `${s.plotIndex}:${s.status}:${s.vacantKind}`),
    ['0:vacant:ready_built', '1:vacant:ready_built', '2:vacant:empty_lot', '3:vacant:empty_lot']
  );

  // All doorways must remain unobstructed by all obstacles
  const starterObstacles = starterSlots.map((s) => s.obstacle);
  for (const s of starterSlots) {
    assert.equal(
      collision.isPointBlockedByObstacles(s.doorPos.x, s.doorPos.z, 0.5, starterObstacles),
      false,
      `Doorway for starter plot #${s.plotIndex + 1} should be clear`
    );
  }

  // 2. Build 3D FOR SALE house & fenced empty lot meshes cleanly in headless Node
  const forSaleCabin = housing3d.buildHouseExteriorMesh(1, '#0f766e', '#fffbeb', { forSale: true });
  assert.equal(forSaleCabin.smokePuffs.length, 0, 'Vacant FOR SALE cabin should have no chimney smoke');
  assert.ok(forSaleCabin.group.children.length > 5);

  const emptyLot = housing3d.buildVacantEmptyLotMesh();
  assert.ok(emptyLot.group.children.length > 10);
  assert.ok(emptyLot.glowAccent);

  // 3. Auto-expansion keeps at least 2 vacant plots available
  assert.equal(catalog.computeVillageTotalPlotCount([0, 1, 2]), 5);
  assert.equal(catalog.computeVillageTotalPlotCount([0, 1, 2, 3]), 6);

  // 4. DB buyHouse with explicit plotIndex preserves ready-built colors & blocks duplicate purchase
  const tmpFile = path.join(os.tmpdir(), `waist_sims_plot_${Date.now()}.db`);
  const db = createClient({ url: `file:${tmpFile}` });
  try {
    await db.execute(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        avatar_emoji TEXT DEFAULT '🐰',
        points INTEGER NOT NULL DEFAULT 0
      )
    `);
    await housingSchema.ensureHousingSchemas(db);
    await db.execute(`INSERT INTO users (id, name, avatar_emoji, points) VALUES (1, 'Alice', '🐱', 2000)`);
    await db.execute(`INSERT INTO users (id, name, avatar_emoji, points) VALUES (2, 'Bob', '🐶', 2000)`);

    // Alice buys ready-built plot #2 (index 1 -> Pine Emerald roof #0f766e)
    const buyA = await housingDb.buyHouse(db, 1, 1);
    assert.equal(buyA.ok, true);
    if (!buyA.ok) return;
    assert.equal(buyA.detail.house.plotIndex, 1);
    assert.equal(buyA.detail.house.roofColor, '#0f766e');

    // Bob trying to buy the same plot #2 gets 409 Conflict
    const dupB = await housingDb.buyHouse(db, 2, 1);
    assert.equal(dupB.ok, false);
    if (!dupB.ok) {
      assert.equal(dupB.status, 409);
    }

    // Bob buys fenced empty lot #4 (index 3)
    const buyB = await housingDb.buyHouse(db, 2, 3);
    assert.equal(buyB.ok, true);
    if (!buyB.ok) return;
    assert.equal(buyB.detail.house.plotIndex, 3);

    const publicHouses = await housingDb.listPublicIslandHouses(db);
    const updatedSlots = housing3d.computeNorthVillageSlotLayouts({
      houses: publicHouses,
      onsenCenter: { x: -18.5, z: -23.5 },
      sportsPlazaX: 40.5,
      trackStartX: -22,
    });
    assert.equal(updatedSlots.length, 4);
    assert.equal(updatedSlots[0].status, 'vacant');
    assert.equal(updatedSlots[1].status, 'owned');
    assert.equal(updatedSlots[1].house?.userId, 1);
    assert.equal(updatedSlots[2].status, 'vacant');
    assert.equal(updatedSlots[3].status, 'owned');
    assert.equal(updatedSlots[3].house?.userId, 2);
  } finally {
    db.close();
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
});

test('Soft Lineless Toon System: gradientMap [85,145,210,255], PCFSoft Shadow Rig (-108/108/96/-84), Cool Rim Light (#9ec5f0, 0.40), ACESFilmic 1.03, Dynamic Shader Sky Dome, 1.5s Stylized Lighting Lerp & Unified Paved Plazas', () => {
  const gradMap = toonArt.createToonGradientMap();
  assert.equal(gradMap.image.width, 4);
  assert.equal(gradMap.image.height, 1);
  assert.deepEqual(Array.from(gradMap.image.data), [85, 145, 210, 255]);
  assert.equal(gradMap.generateMipmaps, false);
  assert.equal(gradMap.userData.isCachedSharedTexture, true);
  assert.equal(toonArt.createToonGradientMap(), gradMap, 'Gradient map must be singleton-cached');

  // Lineless pastel MeshToonMaterial: retains 4-band gradientMap with OutlineEffect disabled
  const propMat = toonArt.createStylizedToonMaterial({ color: '#b87a4b' });
  assert.equal(propMat.isMeshToonMaterial, true);
  assert.equal(propMat.gradientMap, gradMap);
  assert.deepEqual(propMat.userData.outlineParameters, { visible: false });

  // Ground vs Roof Snow color contrast constants (#e6f0fa pale ice-blue ground vs #ffffff roof snow)
  assert.equal(toonArt.ISLAND_SNOW_GROUND_HEX, '#e6f0fa');
  assert.equal(toonArt.ROOF_SNOW_WHITE_HEX, '#ffffff');
  assert.equal(toonArt.CONTACT_SHADOW_COLOR, '#5c7aa3');
  assert.equal(toonArt.CONTACT_SHADOW_OPACITY, 0.30);
  assert.equal(toonArt.CONTACT_SHADOW_DEFAULT_Y, 0.018);

  const groundMat = toonArt.createStylizedToonMaterial({ color: toonArt.ISLAND_SNOW_GROUND_HEX, outline: false });
  assert.equal(groundMat.isMeshToonMaterial, true);
  assert.deepEqual(groundMat.userData.outlineParameters, { visible: false });

  // Quality tiers: OutlineEffect disabled & PCFSoftShadowMap (2048 high / 1024 medium & lite)
  assert.equal(sceneMgr.getQualityConfig('lite').enableOutline, false);
  assert.equal(sceneMgr.getQualityConfig('medium').enableOutline, false);
  assert.equal(sceneMgr.getQualityConfig('high').enableOutline, false);
  assert.equal(sceneMgr.getQualityConfig('high').shadowMapSize, 2048);
  assert.equal(sceneMgr.getQualityConfig('medium').shadowMapSize, 1024);
  assert.equal(sceneMgr.getQualityConfig('lite').shadowMapSize, 1024);
  assert.equal(sceneMgr.STYLIZED_TONE_MAPPING_EXPOSURE, 1.03);

  // SceneManager sets up expanded 164×112+piers Shadow Rig (-108/108/96/-84, near 10, far 270, bias -0.0004, normalBias 0.05)
  // and Cool Rim DirectionalLight (#9ec5f0, intensity 0.40, (65, 28, -50), castShadow = false)
  const sm = new sceneMgr.SceneManager({ container: null });
  assert.equal(sm.dirLight.shadow.camera.left, -108);
  assert.equal(sm.dirLight.shadow.camera.right, 108);
  assert.equal(sm.dirLight.shadow.camera.top, 96);
  assert.equal(sm.dirLight.shadow.camera.bottom, -84);
  assert.equal(sm.dirLight.shadow.camera.near, 10);
  assert.equal(sm.dirLight.shadow.camera.far, 270);
  assert.equal(sm.dirLight.shadow.bias, -0.0004);
  assert.equal(sm.dirLight.shadow.normalBias, 0.05);
  assert.equal(sm.rimLight.color.getHex(), 0x9ec5f0);
  assert.equal(sm.rimLight.intensity, 0.4);
  assert.equal(sm.rimLight.position.x, 65);
  assert.equal(sm.rimLight.position.y, 28);
  assert.equal(sm.rimLight.position.z, -50);
  assert.equal(sm.rimLight.castShadow, false);

  // Dynamic Shader Sky Dome + IslandLightingController smooth 1.5s lerp across day -> golden -> cozy_night
  const skyDome = proceduralArt.buildPastelSkyDome(260);
  assert.deepEqual(skyDome.material.userData.outlineParameters, { visible: false });
  assert.ok(skyDome.userData.skyUniforms?.uTopColor, 'Sky dome must expose shader uniforms for smooth lerp');

  const warmHouse = villageMesh.buildGhibliHouseExteriorMesh(1, '#9a3412', '#fef3c7');
  const streetDressing = villageMesh.buildTownStreetDressingMesh();
  const lightingCtrl = new sceneMgr.IslandLightingController({
    scene: sm.scene,
    hemiLight: sm.hemiLight,
    dirLight: sm.dirLight,
    rimLight: sm.rimLight,
    skyDome,
    skyColor: sm.skyColor,
    initialTarget: sceneMgr.resolveIslandLightingTarget({ overrideMode: 'day' }),
  });
  lightingCtrl.update(0, 0, { otaruLamps: streetDressing.lamps });
  assert.ok(Math.abs(sm.dirLight.intensity - 1.45) < 1e-4);
  assert.equal(sm.dirLight.position.x, -55);
  assert.equal(sm.hemiLight.intensity, 1.15);
  assert.ok(Math.abs(sm.fog.density - 0.003) < 1e-5);

  // Transition to golden hour (low angle -78, 34, 46) over 1.5s at 60 FPS (45 frames = 0.75s midpoint, 90 frames = 1.5s)
  lightingCtrl.setTarget(sceneMgr.resolveIslandLightingTarget({ overrideMode: 'golden' }));
  for (let f = 0; f < 45; f++) {
    lightingCtrl.update(1 / 60, f / 60, { otaruLamps: streetDressing.lamps });
  }
  assert.ok(sm.dirLight.intensity > 1.55 && sm.dirLight.intensity < 1.60, `Midpoint lerp should sit ~1.575, got ${sm.dirLight.intensity}`);
  for (let f = 45; f < 90; f++) {
    lightingCtrl.update(1 / 60, f / 60, { otaruLamps: streetDressing.lamps });
  }
  assert.ok(Math.abs(sm.dirLight.intensity - 1.7) < 1e-4);
  assert.ok(Math.abs(sm.dirLight.position.x - -78) < 1e-4);
  assert.ok(Math.abs(sm.dirLight.position.y - 34) < 1e-4);

  // Transition to cozy_night -> luminous cobalt snow + #ff9a3c (1.65) warm windows & lantern glow sprites
  lightingCtrl.setTarget(sceneMgr.resolveIslandLightingTarget({ overrideMode: 'cozy_night' }));
  for (let f = 0; f < 90; f++) {
    lightingCtrl.update(1 / 60, 1.5 + f / 60, { otaruLamps: streetDressing.lamps });
  }
  assert.ok(Math.abs(sm.dirLight.intensity - 0.95) < 1e-4);
  assert.ok(Math.abs(sm.hemiLight.intensity - 0.85) < 1e-4);
  assert.ok(Math.abs(sm.fog.density - 0.0036) < 1e-5);
  assert.equal(skyDome.userData.skyUniforms.uTopColor.value.getHex(), 0x1c3163);
  assert.equal(skyDome.userData.skyUniforms.uHorizonColor.value.getHex(), 0x3a558c);
  const regWarm = toonArt.getRegisteredWarmEmissiveMaterials();
  assert.ok(regWarm.length >= 2, 'Warm house windows & lanterns must be registered for preset glow sync');
  assert.equal(regWarm[0].material.emissive.getHex(), 0xff9a3c);
  assert.ok(Math.abs(regWarm[0].material.emissiveIntensity - 1.65) < 1e-4);
  assert.equal(streetDressing.lamps[0].glowSprite.visible, true);
  assert.ok(streetDressing.lamps[0].glowSprite.material.opacity > 0.7);
  sceneMgr.disposeObject3D(warmHouse.group);
  sceneMgr.disposeObject3D(streetDressing.group);
  sm.dispose();

  // Soft Contact Shadow helper: #5c7aa3, default opacity 0.30, Y = 0.018, shared geometry & opacity-keyed material cache
  const shadowA = toonArt.createSoftContactShadowMesh(1.5, 1.2);
  const shadowB = toonArt.createSoftContactShadowMesh(2.0, 2.0);
  const shadowBuilding = toonArt.createSoftContactShadowMesh(3.5, 3.0, { opacity: 0.34 });
  assert.equal(shadowA.position.y, 0.018);
  assert.equal(shadowA.material.opacity, 0.30);
  assert.equal(shadowBuilding.material.opacity, 0.34);
  assert.equal(shadowA.material.transparent, true);
  assert.equal(shadowA.material.depthWrite, false);
  assert.equal(shadowA.userData.isContactShadow, true);
  assert.equal(shadowA.geometry, shadowB.geometry, 'Contact shadow disc must reuse shared geometry');
  assert.equal(shadowA.material, shadowB.material, 'Contact shadow disc must reuse cached material per opacity');
  assert.equal(shadowA.geometry, shadowBuilding.geometry, 'Different opacities still share unit disc geometry');
  assert.deepEqual(shadowA.material.userData.outlineParameters, { visible: false });

  // Verify soft contact shadows are attached to Snow Pines, Village Houses, Real Estate Booth, Winter Fountain & Organic Rocks (when enabled)
  const hasContactShadow = (root) => {
    let found = false;
    root.traverse((o) => {
      if (o.userData?.isContactShadow) found = true;
    });
    return found;
  };
  assert.equal(hasContactShadow(toonArt.createScallopedSnowPine(9.5, 3)), true);
  assert.equal(hasContactShadow(toonArt.createOrganicRock(1.4, 5, { contactShadow: true })), true);
  assert.equal(hasContactShadow(villageMesh.buildGhibliHouseExteriorMesh(1, '#9a3412', '#fef3c7').group), true);
  assert.equal(hasContactShadow(villageMesh.buildGhibliHouseExteriorMesh(2, '#1d4ed8', '#fef3c7').group), true);
  assert.equal(hasContactShadow(villageMesh.buildGhibliHouseExteriorMesh(3, '#6d28d9', '#f8fafc').group), true);
  assert.equal(hasContactShadow(villageMesh.buildRealEstateBoothMesh().group), true);
  assert.equal(hasContactShadow(villageMesh.buildWinterFountainPlazaMesh().group), true);

  // Hand-Painted High-Contrast Cobblestone Ring Road + South Semi-Circular Fountain Plaza + Ocean Terrace + Wooden Aprons: all outline: false
  const pathways = villageMesh.buildIslandPathwaysMesh({
    trackStartX: -24,
    trackEndX: 24,
    trackWidth: 17.0,
    foodZoneCenter: { x: -58.5, z: -1.0 },
    onsenCenter: { x: -33.0, z: -37.5 },
    villageStartX: -2.2,
    villageEndX: 51.4,
    villageRowZ: -36.5,
    cafePos: { x: -46.5, z: 30.5 },
    fortunePos: { x: -32.5, z: 32.0 },
    questBoardPos: { x: -19.0, z: 28.5 },
    fountainPos: { x: 0.0, z: 37.5 },
    sportsPlazaX: 50.0,
    sportsCourtyardX: 58.5,
    lighthousePos: { x: -65.5, z: -39.5 },
  });
  assert.ok(pathways.children.length >= 22, 'Should generate closed capsule ring road + branch ribbons + paved plazas + south ocean terrace + wooden aprons');
  let cobbleRibbons = 0;
  let pavedPlazas = 0;
  pathways.traverse((child) => {
    if (!child.isMesh) return;
    assert.deepEqual(child.material.userData.outlineParameters, { visible: false });
    if (child.userData?.isPavedPlaza) {
      pavedPlazas += 1;
      assert.ok(child.position.y >= 0.02 && child.position.y <= 0.03, 'Paved plaza slab should sit cleanly at Y ≈ 0.022');
    } else if (child.material.alphaTest === 0.1) {
      cobbleRibbons += 1;
      const posAttr = child.geometry.getAttribute('position');
      assert.ok(posAttr.count >= 22, 'Each cobblestone ribbon should be a smooth multi-segment strip');
      const y0 = posAttr.getY(0);
      assert.ok(y0 >= 0.024 && y0 <= 0.04, `Ribbon Y (${y0}) should hug island snow near 0.025`);
    }
  });
  assert.ok(cobbleRibbons >= 14, `Expected >= 14 curved cobblestone ribbons, got ${cobbleRibbons}`);
  assert.ok(pavedPlazas >= 5, `Expected >= 5 unified paved town plaza meshes, got ${pavedPlazas}`);
});

test('Organic Stylized Geometry & Mobile Cache Policy: OrganicRock, ScallopedSnowPine, SnowRoofOverhang (icicles outline:false), Lv.1-3 Houses, Booth & Cache Protection', () => {
  // 1. createOrganicRock: displaced IcosahedronGeometry + rounded snow cap (scaleY = radius * 0.45)
  const rockA = toonArt.createOrganicRock(0.8, 12);
  const rockB = toonArt.createOrganicRock(0.8, 12);
  assert.equal(rockA.children.length, 2, 'Organic rock should have boulder + snow cap');
  assert.equal(
    rockA.children[0].geometry,
    rockB.children[0].geometry,
    'Same seed variant should reuse cached shared rock geometry'
  );
  assert.equal(rockA.children[0].material, rockB.children[0].material, 'Should reuse cached rock Toon material');
  assert.ok(
    Math.abs(rockA.children[1].scale.y - 0.8 * 0.45) < 1e-6,
    'Rock snow cap scaleY should be 0.45 * radius'
  );

  // 2. createScallopedSnowPine: 3-4 scalloped tiers reusing cached geometries & pastel materials
  const pine4 = toonArt.createScallopedSnowPine(5.4, 2);
  const pine4SameVariant = toonArt.createScallopedSnowPine(4.8, 6); // 2 % 4 === 6 % 4
  const pine3 = toonArt.createScallopedSnowPine(3.2, 1);
  assert.ok(pine4.userData.crown, 'Pine should expose crown group for gentle wind sway');
  assert.equal(pine4.userData.crown.children.length, 4 * 2 + 1, 'Tall pine should have 4 foliage+snow tiers + tip puff');
  assert.equal(pine3.userData.crown.children.length, 3 * 2 + 1, 'Short pine should have 3 foliage+snow tiers + tip puff');
  assert.equal(
    pine4.userData.crown.children[0].geometry,
    pine4SameVariant.userData.crown.children[0].geometry,
    'Pines sharing a variant must share cached scalloped ConeGeometry'
  );

  // 3. createSnowRoofOverhang: bevelled ExtrudeGeometry roof + snow cap + eave blobs + icicles (outline:false)
  const roof = toonArt.createSnowRoofOverhang(4.8, 3.8, 0.72, { includeIcicles: true, seed: 5 });
  let icicleCount = 0;
  roof.traverse((obj) => {
    if (obj.isMesh && obj.material?.color?.getHex?.() === 0xc9ecff) {
      icicleCount += 1;
      assert.deepEqual(
        obj.material.userData.outlineParameters,
        { visible: false },
        'Tiny icicles must disable OutlineEffect'
      );
    }
  });
  assert.ok(icicleCount >= 8, `Expected >= 8 icicles under roof eaves, got ${icicleCount}`);

  // 4. Cached textures headless-safe + cached material survives disposeObject3D
  assert.equal(toonArt.createPaintedWoodTexture(), null);
  assert.equal(toonArt.createGlowingWindowTexture(), null);
  assert.equal(toonArt.createIslandMapCanvasTexture(), null);

  const cachedMat = toonArt.getCachedToonMaterial('test_cache_key', { color: '#b97c4c' });
  assert.equal(cachedMat.userData.isCachedSharedResource, true);
  assert.equal(toonArt.getCachedToonMaterial('test_cache_key', { color: '#000000' }), cachedMat);

  // 5. Lv.2 Chalet bunting flags disable outline; Lv.3 Manor builds double roofs, snowman & organic rocks; Booth has 2 lanterns
  const houseLv1 = villageMesh.buildGhibliHouseExteriorMesh(1, '#9a3412', '#fef3c7', { seed: 1 });
  const houseLv2 = villageMesh.buildGhibliHouseExteriorMesh(2, '#1d4ed8', '#fef3c7', { seed: 2 });
  const houseLv3 = villageMesh.buildGhibliHouseExteriorMesh(3, '#6d28d9', '#f8fafc', { seed: 3 });
  assert.ok(houseLv1.group.children.length >= 16);
  assert.ok(houseLv2.group.children.length >= 24);
  assert.ok(houseLv3.group.children.length >= 30);

  let buntingCount = 0;
  houseLv2.group.traverse((obj) => {
    if (obj.isMesh && obj.geometry?.userData?.isCachedSharedResource && obj.geometry.getAttribute('position')?.count === 3) {
      buntingCount += 1;
      assert.deepEqual(
        obj.material.userData.outlineParameters,
        { visible: false },
        'Pastel bunting flags must disable OutlineEffect'
      );
    }
  });
  assert.equal(buntingCount, 7, 'Lv.2 porch gable should carry 7 pastel bunting flags');

  const booth = villageMesh.buildRealEstateBoothMesh();
  assert.ok(booth.group.children.length >= 14, 'Real Estate Booth should include roof overhang, hanging sign, map & 2 lanterns');

  const vacantLot = housing3d.buildVacantEmptyLotMesh();
  assert.ok(vacantLot.group.children.length >= 20, 'Vacant FOR SALE lot should have RoundedBox fences, corner bushes & hanging sign');

  // Verify disposeObject3D preserves cached shared resources cleanly without throwing
  sceneMgr.disposeObject3D(houseLv2.group);
  sceneMgr.disposeObject3D(vacantLot.group);
});

test('Hokkaido Living Town Character Distribution: spreads 36 characters cleanly across all 7 districts & piers with >= 4.0u spacing & ZERO obstacle/track overlaps', () => {
  const walkBounds = {
    minX: -79.4,
    maxX: 79.4,
    minZ: -53.4,
    maxZ: 53.4,
    cornerRadius: 21.4,
    extensions: villageMesh.ISLAND_PIER_WALK_SPECS,
  };
  const streetDressing = villageMesh.buildTownStreetDressingMesh();
  const scenicHouses = villageMesh.buildScenicTownHousesMesh();
  const sportsStructureObstacles = collision.buildSportsZoneStructureObstacles({
    sumo: { x: 50.0, z: 15.5, rotY: -0.52, scaleX: 1.64, scaleZ: 1.64 },
    taekwondo: { x: 67.5, z: 15.5, rotY: -0.35, scaleX: 1.84, scaleZ: 1.86 },
  });
  const manors = Array.from({ length: 5 }, (_, i) => ({
    userId: i + 2,
    ownerName: `Owner${i + 2}`,
    ownerEmoji: '🏡',
    tier: 3,
    roofColor: '#6d28d9',
    wallColor: '#f8fafc',
    interiorTheme: 'theme_royal_marble',
    houseName: `บ้าน ${i + 2}`,
    plotIndex: i,
  }));
  const slots = housing3d.computeNorthVillageSlotLayouts({
    houses: manors,
    onsenCenter: { x: -33.0, z: -37.5 },
    sportsPlazaX: 50.0,
    trackStartX: -24.0,
  });
  const allObstacles = collision.buildDefaultIslandObstacles({
    cafePos: { x: -46.5, z: 30.5 },
    cafeRotY: 0.78,
    cafeHalfW: 4.95,
    cafeHalfD: 4.15,
    fortunePos: { x: -32.5, z: 32.0 },
    fortuneRotY: 0.48,
    fortuneRadius: 4.9,
    onsenCenter: { x: -33.0, z: -37.5 },
    onsenRadius: 9.2,
    foodZoneCenter: { x: -58.5, z: -1.0 },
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
    extraObstacles: [
      ...slots.map((s) => s.obstacle),
      ...streetDressing.obstacles,
      ...scenicHouses.obstacles,
      ...sportsStructureObstacles,
    ],
  });

  const samplePlayers = Array.from({ length: 36 }, (_, i) => ({
    id: i + 1,
    activityType: i % 3 === 0 ? 'soccer_kick' : i % 3 === 1 ? 'cheer' : 'eat',
    isFoodActivity: i % 4 === 2,
    ownsHouse: i >= 1 && i <= 5,
  }));

  const spawnMap = collision.computeIslandTownSpawnPositions({
    players: samplePlayers,
    currentUserId: 1,
    bounds: walkBounds,
    obstacles: allObstacles,
  });

  assert.equal(spawnMap.size, 36);
  const coords = Array.from(spawnMap.entries());
  const zones = new Set(coords.map(([, v]) => v.zone));
  assert.ok(zones.size >= 7, `Expected characters across >= 7 town zones, got ${Array.from(zones).join(', ')}`);

  // Cross-client determinism: changing currentUserId or shuffling player order yields 100% IDENTICAL spawns!
  const reversedPlayers = [...samplePlayers].reverse();
  const guestMap = collision.computeIslandTownSpawnPositions({
    players: reversedPlayers,
    currentUserId: null,
    bounds: walkBounds,
    obstacles: allObstacles,
  });
  const otherAccountMap = collision.computeIslandTownSpawnPositions({
    players: reversedPlayers,
    currentUserId: 12,
    bounds: walkBounds,
    obstacles: allObstacles,
  });
  for (const [uid, pos] of coords) {
    assert.deepEqual(
      guestMap.get(uid),
      pos,
      `Spawn for player #${uid} must be identical for guests & reversed order`
    );
    assert.deepEqual(
      otherAccountMap.get(uid),
      pos,
      `Spawn for player #${uid} must be identical regardless of logged-in currentUserId`
    );
  }

  // Verify even a small 8-player room spreads across ALL 4 island quadrants (ZERO clumping!)
  const smallMap = collision.computeIslandTownSpawnPositions({
    players: samplePlayers.slice(0, 8),
    currentUserId: 1,
    bounds: walkBounds,
    obstacles: allObstacles,
  });
  const smallCoords = Array.from(smallMap.values());
  assert.ok(smallCoords.some((p) => p.x < -10 && p.z < -10), '8-player room should populate NW');
  assert.ok(smallCoords.some((p) => p.x > 10 && p.z < -10), '8-player room should populate NE');
  assert.ok(smallCoords.some((p) => p.x < -10 && p.z > 10), '8-player room should populate SW');
  assert.ok(smallCoords.some((p) => p.x > 10 && p.z > 10), '8-player room should populate SE');

  // Verify ALL 4 island quadrants (NW, NE, SW, SE) are populated for 36 players
  assert.ok(coords.some(([, p]) => p.x < 0 && p.z < 0), 'NW quadrant must have characters');
  assert.ok(coords.some(([, p]) => p.x > 0 && p.z < 0), 'NE quadrant must have characters');
  assert.ok(coords.some(([, p]) => p.x < 0 && p.z > 0), 'SW quadrant must have characters');
  assert.ok(coords.some(([, p]) => p.x > 0 && p.z > 0), 'SE quadrant must have characters');

  for (const [uid, pos] of coords) {
    // 1. Strictly clear of ALL Hero obstacles (buildings, houses, streetlamps, benches, fences, snowmen)
    assert.equal(
      collision.isPointBlockedByObstacles(pos.x, pos.z, 0.55, allObstacles),
      false,
      `Spawn for player #${uid} at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) is blocked by an obstacle!`
    );
    // 2. Strictly clear of the 7-lane Running Track (|x| <= 24, |z| <= 8.5)
    const onTrack = Math.abs(pos.x) <= 24.5 && Math.abs(pos.z) <= 9.0;
    assert.equal(
      onTrack,
      false,
      `Spawn for player #${uid} at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) landed on the running track!`
    );
    // 3. Safely inside rounded shore
    const shore = collision.computeDistanceToRoundedShore(pos.x, pos.z, walkBounds);
    assert.ok(shore.dist >= 0, `Spawn for player #${uid} outside rounded island walk bounds!`);
  }

    // 4. Pairwise minimum spacing check: NO two characters spawn clumped together (< 4.0u)
  for (let i = 0; i < coords.length; i++) {
    for (let j = i + 1; j < coords.length; j++) {
      const [idA, a] = coords[i];
      const [idB, b] = coords[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(
        d >= 4.0,
        `Players #${idA} (${a.x.toFixed(1)},${a.z.toFixed(1)}) and #${idB} (${b.x.toFixed(1)},${b.z.toFixed(1)}) are too close: dist=${d.toFixed(2)}u`
      );
    }
  }
});

test('Public House Interior Tour: visitors can inspect any owned house & furniture without leaking private points or inventory', async () => {
  const tmpFile = path.join(os.tmpdir(), `waist_housing_visit_test_${Date.now()}.db`);
  const db = createClient({ url: `file:${tmpFile}` });

  try {
    await db.execute(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        avatar_emoji TEXT DEFAULT '🐰',
        points INTEGER NOT NULL DEFAULT 0
      )
    `);
    await housingSchema.ensureHousingSchemas(db);

    await db.execute(`INSERT INTO users (id, name, avatar_emoji, points) VALUES (1, 'Peace', '🌙', 5000)`);
    await db.execute(`INSERT INTO users (id, name, avatar_emoji, points) VALUES (2, 'Visitor', '🦊', 300)`);

    // Unowned house returns null for visitor tour
    const beforeBuy = await housingDb.getPublicHouseInterior(db, 1);
    assert.equal(beforeBuy, null);
    const visitorHouse = await housingDb.getPublicHouseInterior(db, 2);
    assert.equal(visitorHouse, null);

    // Owner buys house, buys extra furniture & theme, and places items
    const buy = await housingDb.buyHouse(db, 1, 0);
    assert.equal(buy.ok, true);
    const sofa = await housingDb.buyFurnitureItem(db, 1, 'furn_sofa_cream');
    assert.equal(sofa.ok, true);
    const lamp = await housingDb.buyFurnitureItem(db, 1, 'furn_lamp_warm');
    assert.equal(lamp.ok, true);
    const theme = await housingDb.buyOrApplyTheme(db, 1, 'theme_sakura_tatami');
    assert.equal(theme.ok, true);
    const style = await housingDb.updateHouseStyle(db, 1, { houseName: 'เรือนจันทร์ของ Peace' });
    assert.equal(style.ok, true);
    const saved = await housingDb.saveHousePlacements(db, 1, [
      { itemId: 'furn_rug_cozy', gridX: 2, gridZ: 2, rotation: 0 },
      { itemId: 'furn_sofa_cream', gridX: 2, gridZ: 2, rotation: 90 },
    ]);
    assert.equal(saved.ok, true);

    // Visitor fetches public interior detail
    const pub = await housingDb.getPublicHouseInterior(db, 1);
    assert.ok(pub, 'Owned house must be viewable via getPublicHouseInterior');
    assert.equal(pub.house.userId, 1);
    assert.equal(pub.house.ownerName, 'Peace');
    assert.equal(pub.house.ownerEmoji, '🌙');
    assert.equal(pub.house.houseName, 'เรือนจันทร์ของ Peace');
    assert.equal(pub.house.interiorTheme, 'theme_sakura_tatami');
    assert.equal(pub.placements.length, 2);
    assert.equal(pub.placements[1].itemId, 'furn_sofa_cream');
    assert.equal(pub.placements[1].rotation, 90);

    // Privacy guarantee: public tour payload must NOT expose owner's points, unplaced inventory, or unlocked themes
    assert.equal('points' in pub, false);
    assert.equal('inventory' in pub, false);
    assert.equal('unlockedThemes' in pub, false);
  } finally {
    db.close();
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
});
