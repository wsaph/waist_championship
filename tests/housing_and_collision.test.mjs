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
      sql: `INSERT INTO users (id, name, avatar_emoji, points) VALUES (1, 'Alice', '🐱', 6000)`,
      args: [],
    });

    // 1. Buy Lv.1 House (500 pts)
    const buyRes = await housingDb.buyHouse(db, 1);
    assert.equal(buyRes.ok, true);
    if (!buyRes.ok) return;
    assert.equal(buyRes.detail.house.tier, 1);
    assert.equal(buyRes.detail.points, 5500);
    assert.ok(buyRes.detail.inventory.some((i) => i.itemId === 'furn_rug_cozy'));
    assert.ok(buyRes.detail.inventory.some((i) => i.itemId === 'furn_plant_potted'));

    // 2. Buy Sofa (220 pts) & Sakura Theme (220 pts)
    const sofaRes = await housingDb.buyFurnitureItem(db, 1, 'furn_sofa_cream');
    assert.equal(sofaRes.ok, true);
    const themeRes = await housingDb.buyOrApplyTheme(db, 1, 'theme_sakura_tatami');
    assert.equal(themeRes.ok, true);
    if (!themeRes.ok) return;
    assert.equal(themeRes.detail.house.interiorTheme, 'theme_sakura_tatami');
    assert.equal(themeRes.detail.points, 5500 - 220 - 220);

    // 3. Reject overlapping solid placements
    const overlapRes = await housingDb.saveHousePlacements(db, 1, [
      { itemId: 'furn_sofa_cream', gridX: 0, gridZ: 0, rotation: 0 },
      { itemId: 'furn_plant_potted', gridX: 0, gridZ: 0, rotation: 0 },
    ]);
    assert.equal(overlapRes.ok, false);

    // 4. Reject out-of-bounds placement on 6x6 Lv.1 grid
    const oobRes = await housingDb.saveHousePlacements(db, 1, [
      { itemId: 'furn_sofa_cream', gridX: 5, gridZ: 0, rotation: 0 },
    ]);
    assert.equal(oobRes.ok, false);

    // 5. Save valid layout (rug walkable under sofa is allowed!)
    const validSave = await housingDb.saveHousePlacements(db, 1, [
      { itemId: 'furn_rug_cozy', gridX: 1, gridZ: 1, rotation: 0 },
      { itemId: 'furn_sofa_cream', gridX: 1, gridZ: 1, rotation: 0 },
      { itemId: 'furn_plant_potted', gridX: 5, gridZ: 0, rotation: 0 },
    ]);
    assert.equal(validSave.ok, true);
    if (!validSave.ok) return;
    assert.equal(validSave.detail.placements.length, 3);

    // 6. Upgrade Lv.1 -> Lv.2 (1,200 pts) -> Lv.3 (2,500 pts)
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

test('Full Island Spatial Layout Audit: ZERO overlaps across Track, 4 Sports Zones, 7 Landmarks, and 10 Lv.3 Houses', () => {
  for (const classicHalfLen of [22, 25, 28]) {
    const trackStartX = -classicHalfLen;
    const trackEndX = classicHalfLen;
    const trackWidth = 7 * 2.2 + 1.2; // 16.6
    const foodZoneCenter = { x: -classicHalfLen - 11.5, z: 0 };
    const onsenCenter = { x: -18.5, z: -23.5 };
    const sportsPlazaX = trackEndX + 18.5;
    const sportsCourtyardX = sportsPlazaX + 9.0;
    const sportsPlazaBackX = sportsPlazaX + 16.0;
    const islandMinX = trackStartX - 26.0;
    const islandMaxX = sportsPlazaBackX + 12.0;
    const islandCenterX = (islandMinX + islandMaxX) / 2;
    const islandW = islandMaxX - islandMinX;

    const tenManors = Array.from({ length: 10 }, (_, i) => ({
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

    const villageExtraRows = Math.ceil((tenManors.length - 4) / 4);
    const islandD = Math.max(76, trackWidth + 56, 76 + villageExtraRows * 18);

    const plots = housing3d.computeNorthVillagePlotPositions({
      houses: tenManors,
      onsenCenter,
      sportsPlazaX,
      trackStartX,
    });

    const boxes = [
      { name: 'RunningTrack7Lane', minX: trackStartX, maxX: trackEndX, minZ: -trackWidth / 2, maxZ: trackWidth / 2 },
      { name: 'FinishersPodium', minX: trackEndX + 5.2 - 1.5, maxX: trackEndX + 5.2 + 1.5, minZ: -1.9, maxZ: 1.9 },
      { name: 'FoodZone', minX: foodZoneCenter.x - 4.3, maxX: foodZoneCenter.x + 2.0, minZ: -3.5, maxZ: 3.5 },
      { name: 'Onsen', minX: onsenCenter.x - 4.15, maxX: onsenCenter.x + 4.15, minZ: onsenCenter.z - 4.15, maxZ: onsenCenter.z + 4.15 },
      { name: 'PetCafe', minX: -31.5 - 2.7, maxX: -31.5 + 2.7, minZ: 23.5 - 2.4, maxZ: 23.5 + 2.4 },
      { name: 'FortuneBooth', minX: -17.5 - 2.0, maxX: -17.5 + 2.0, minZ: 23.5 - 1.8, maxZ: 23.5 + 1.8 },
      { name: 'QuestBoard', minX: -4.5 - 1.8, maxX: -4.5 + 1.8, minZ: 21.8 - 0.8, maxZ: 21.8 + 0.8 },
      { name: 'Volleyball', minX: sportsPlazaX - 6.8, maxX: sportsPlazaX + 6.8, minZ: -10.5 - 4.9, maxZ: -10.5 + 4.3 },
      { name: 'Soccer', minX: sportsPlazaX - 7.05, maxX: sportsPlazaX + 7.05, minZ: 10.5 - 4.55, maxZ: 10.5 + 4.55 },
      { name: 'IceMonument', minX: sportsCourtyardX - 3.7, maxX: sportsCourtyardX + 3.7, minZ: -3.7, maxZ: 3.7 },
      { name: 'Sumo', minX: sportsPlazaBackX - 3.4, maxX: sportsPlazaBackX + 3.4, minZ: -10.5 - 3.4, maxZ: -10.5 + 3.4 },
      { name: 'Taekwondo', minX: sportsPlazaBackX - 3.0, maxX: sportsPlazaBackX + 3.0, minZ: 10.5 - 2.8, maxZ: 10.5 + 2.8 },
      ...plots.map((pl) => ({
        name: `House#${pl.house.userId}`,
        minX: pl.position.x - pl.halfW,
        maxX: pl.position.x + pl.halfW,
        minZ: pl.position.z - pl.halfD,
        maxZ: pl.position.z + pl.halfD,
      })),
    ];

    // 1. Every single zone must fit comfortably INSIDE the island shoreline
    const halfW = islandW / 2;
    const halfD = islandD / 2;
    for (const b of boxes) {
      assert.ok(
        b.minX >= islandCenterX - halfW + 4.0 && b.maxX <= islandCenterX + halfW - 4.0,
        `[halfLen=${classicHalfLen}] ${b.name} X=[${b.minX.toFixed(1)}, ${b.maxX.toFixed(1)}] exceeds island X bounds`
      );
      assert.ok(
        b.minZ >= -halfD + 4.0 && b.maxZ <= halfD - 4.0,
        `[halfLen=${classicHalfLen}] ${b.name} Z=[${b.minZ.toFixed(1)}, ${b.maxZ.toFixed(1)}] exceeds island Z bounds (±${halfD.toFixed(1)})`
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
          `[halfLen=${classicHalfLen}] Layout overlap detected between ${a.name} and ${b.name}!`
        );
      }
    }
  }
});
