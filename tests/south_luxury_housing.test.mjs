import './_ts_alias_loader.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createClient } from '@libsql/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const {
  SOUTH_LUXURY_HOUSES,
  SOUTH_LUXURY_PLOT_BASE,
  computeVillageTotalPlotCount,
  getSouthLuxuryHouseByPlot,
  getVacantPlotMeta,
  isSouthLuxuryPlotIndex,
} = await import('@/lib/housing_catalog');
const { ensureHousingSchemas } = await import('@/lib/housing_schema');
const { buyHouse, getPublicHouseInterior, listPublicIslandHouses, upgradeHouse } = await import(
  '@/lib/housing_db'
);
const { SCENIC_TOWN_HOUSES } = await import('@/engine/entities/village_house_mesh');
const {
  computeNorthVillageSlotLayouts,
  computeSouthLuxurySlotLayouts,
  createIslandVillageController,
} = await import('@/engine/entities/housing_entity');

test('All 4 Scenic Luxury Houses are registered at plotIndex 100..103 and stay synced with SCENIC_TOWN_HOUSES', () => {
  assert.equal(SOUTH_LUXURY_HOUSES.length, 4);
  assert.equal(SCENIC_TOWN_HOUSES.length, 4);

  for (let i = 0; i < SOUTH_LUXURY_HOUSES.length; i++) {
    const def = SOUTH_LUXURY_HOUSES[i];
    const meshSpec = SCENIC_TOWN_HOUSES[i];
    const plotIndex = SOUTH_LUXURY_PLOT_BASE + i;
    assert.equal(def.plotIndex, plotIndex);
    assert.equal(isSouthLuxuryPlotIndex(plotIndex), true);
    assert.equal(getSouthLuxuryHouseByPlot(plotIndex)?.id, def.id);
    assert.equal(meshSpec.id, def.id);
    assert.equal(meshSpec.plotIndex, def.plotIndex);
    assert.equal(meshSpec.price, def.price);
    assert.equal(meshSpec.x, def.x);
    assert.equal(meshSpec.z, def.z);
    assert.equal(def.tier, 3);

    const meta = getVacantPlotMeta(plotIndex);
    assert.equal(meta.kind, 'south_luxury');
    assert.equal(meta.price, def.price);
    assert.equal(meta.label, def.label);
  }

  // Owning luxury houses (100..103) must NOT inflate North Village starter plot count
  assert.equal(computeVillageTotalPlotCount([100, 101, 102, 103]), 4);
  assert.equal(isSouthLuxuryPlotIndex(0), false);
  assert.equal(isSouthLuxuryPlotIndex(104), false);
});

test('SQLite buyHouse supports purchasing the 4 Scenic Luxury Houses at exact price, Lv.3 tier, signature theme, and conflict protection', async () => {
  const db = createClient({ url: ':memory:' });
  await db.execute(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      avatar_emoji TEXT NOT NULL DEFAULT '🐰',
      points INTEGER NOT NULL DEFAULT 0
    )
  `);
  await ensureHousingSchemas(db);

  await db.execute({ sql: `INSERT INTO users (id, name, avatar_emoji, points) VALUES (1, 'Richie', '👑', 20000)`, args: [] });
  await db.execute({ sql: `INSERT INTO users (id, name, avatar_emoji, points) VALUES (2, 'Saver', '🐻', 5000)`, args: [] });
  await db.execute({ sql: `INSERT INTO users (id, name, avatar_emoji, points) VALUES (3, 'Whale', '🐳', 25000)`, args: [] });

  // Insufficient coins for Ryokan (plotIndex 101, 15,000 coins)
  const poorAttempt = await buyHouse(db, 2, 101);
  assert.equal(poorAttempt.ok, false);
  assert.equal(poorAttempt.status, 400);

  // Successful purchase of Ryokan (plotIndex 101)
  const bought = await buyHouse(db, 1, 101);
  assert.equal(bought.ok, true);
  if (bought.ok) {
    assert.equal(bought.detail.house.plotIndex, 101);
    assert.equal(bought.detail.house.tier, 3);
    assert.equal(bought.detail.house.interiorTheme, 'theme_sakura_tatami');
    assert.equal(bought.detail.points, 5000);
    assert.equal(bought.detail.unlockedThemes.includes('theme_sakura_tatami'), true);
    assert.equal(bought.detail.unlockedThemes.includes('theme_nordic_wood'), true);
  }

  // Second player cannot buy the same already-owned luxury villa -> 409
  const conflict = await buyHouse(db, 3, 101);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.status, 409);

  // Already Tier 3 -> upgradeHouse reports max level
  const upg = await upgradeHouse(db, 1);
  assert.equal(upg.ok, false);

  // Visitor can inspect the purchased luxury house interior
  const tour = await getPublicHouseInterior(db, 1);
  assert.ok(tour);
  assert.equal(tour.house.plotIndex, 101);
  assert.equal(tour.house.tier, 3);

  // Another player can still buy North Village plot #1 (plotIndex 0) at 1,500 coins
  const northBuy = await buyHouse(db, 2, 0);
  assert.equal(northBuy.ok, true);
  if (northBuy.ok) {
    assert.equal(northBuy.detail.house.plotIndex, 0);
    assert.equal(northBuy.detail.house.tier, 1);
    assert.equal(northBuy.detail.points, 3500);
  }

  const allPublic = await listPublicIslandHouses(db);
  assert.equal(allPublic.length, 2);
});

test('createIslandVillageController({ includeSouthLuxury: true }) mounts all 4 luxury villas, shows owner/vacant state, and detects door proximity', () => {
  const prevDoc = globalThis.document;
  const createdEls = [];
  const makeFakeEl = () => ({
    className: '',
    innerHTML: '',
    onclick: null,
    style: { opacity: '1', pointerEvents: 'auto', setProperty: () => {} },
    classList: { toggle: () => {}, add: () => {}, remove: () => {} },
    remove() {
      const i = createdEls.indexOf(this);
      if (i >= 0) createdEls.splice(i, 1);
    },
  });
  globalThis.document = {
    createElement: (tag) =>
      tag === 'canvas'
        ? { width: 0, height: 0, getContext: () => null }
        : makeFakeEl(),
  };

  try {
    const scene = new THREE.Scene();
    const labelsContainer = {
      children: createdEls,
      appendChild(el) {
        createdEls.push(el);
      },
    };
    const ownedRyokan = {
      userId: 7,
      ownerName: 'Peace',
      ownerEmoji: '🐰',
      tier: 3,
      roofColor: '#1e293b',
      wallColor: '#fffbeb',
      interiorTheme: 'theme_sakura_tatami',
      houseName: 'บ้านของPeace',
      plotIndex: 101,
    };

    // North Village must ignore plotIndex 101 so it remains 4 vacant starter slots
    const northSlots = computeNorthVillageSlotLayouts({
      houses: [ownedRyokan],
      onsenCenter: { x: -33, z: -37.5 },
      sportsPlazaX: 50,
      trackStartX: -24,
    });
    assert.equal(northSlots.length, 4);
    assert.equal(northSlots.every((s) => s.status === 'vacant'), true);

    const luxSlots = computeSouthLuxurySlotLayouts([ownedRyokan]);
    assert.equal(luxSlots.length, 4);
    assert.equal(luxSlots[0].status, 'vacant');
    assert.equal(luxSlots[1].status, 'owned');
    assert.equal(luxSlots[1].house?.ownerName, 'Peace');

    const ctrl = createIslandVillageController({
      scene,
      labelsContainer,
      houses: [ownedRyokan],
      onsenCenter: { x: -33, z: -37.5 },
      sportsPlazaX: 50,
      trackStartX: -24,
      includeSouthLuxury: true,
      onSelectHouse: () => {},
      onSelectVacantPlot: () => {},
    });

    // 4 North slots + 4 Scenic Luxury Villas = 8 slots & 8 tags
    assert.equal(ctrl.slots.length, 8);
    assert.equal(createdEls.length, 8);

    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
    camera.position.set(0, 35, 60);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // Stand near vacant Windmill Bakery door -> returns vacant south_luxury proximity hit
    const bakeryDoor = SOUTH_LUXURY_HOUSES[0].doorPos;
    const nearVacant = ctrl.update(
      1.0,
      camera,
      1280,
      720,
      new THREE.Vector3(bakeryDoor.x, 0.2, bakeryDoor.z),
      99
    );
    assert.ok(nearVacant);
    assert.equal(nearVacant.kind, 'vacant');
    assert.equal(nearVacant.plotIndex, 100);
    assert.equal(nearVacant.vacantKind, 'south_luxury');

    // Stand near owned Ryokan door -> returns owned proximity hit (owner vs visitor)
    const ryokanDoor = SOUTH_LUXURY_HOUSES[1].doorPos;
    const nearAsOwner = ctrl.update(
      1.2,
      camera,
      1280,
      720,
      new THREE.Vector3(ryokanDoor.x, 0.2, ryokanDoor.z),
      7
    );
    assert.ok(nearAsOwner);
    assert.equal(nearAsOwner.kind, 'owned');
    assert.equal(nearAsOwner.plotIndex, 101);
    assert.equal(nearAsOwner.isOwner, true);

    const nearAsVisitor = ctrl.update(
      1.4,
      camera,
      1280,
      720,
      new THREE.Vector3(ryokanDoor.x, 0.2, ryokanDoor.z),
      99
    );
    assert.ok(nearAsVisitor);
    assert.equal(nearAsVisitor.kind, 'owned');
    assert.equal(nearAsVisitor.isOwner, false);

    ctrl.dispose();
    assert.equal(createdEls.length, 0);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Real Estate Booth (จุดนายหน้า) is removed from app/page.tsx and IslandProximityHud so players buy houses directly', () => {
  const pageSrc = fs.readFileSync(path.join(repoRoot, 'app', 'page.tsx'), 'utf8');
  const hudSrc = fs.readFileSync(
    path.join(repoRoot, 'src', 'components', 'hud', 'island_proximity_hud.tsx'),
    'utf8'
  );

  assert.equal(/buildRealEstateBoothMesh|realEstateBoothGroup|isNearRealEstate/.test(pageSrc), false);
  assert.equal(/นายหน้า/.test(pageSrc), false);
  assert.equal(/isNearRealEstate|onOpenRealEstateBooth|นายหน้า/.test(hudSrc), false);
  assert.match(pageSrc, /includeSouthLuxury:\s*!TYCOON_FEATURE_ENABLED/);
});
