import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';

const {
  EMPTY_SNOWBALL_INPUT,
  SNOWBALL_CENTER_X,
  SNOWBALL_ROLES,
  SNOWBALL_ROLE_LIST,
  canSelectSnowballRole,
  createSnowballMatchState,
  stepSnowballMatch,
} = await import('../src/engine/physics/snowball_physics.ts');

const {
  computeSnowballBotInput,
  createBotMemoryMap,
  pickBalancedBotRole,
} = await import('../src/engine/physics/snowball_ai.ts');

const {
  SNOWBALL_CANVAS_H,
  SNOWBALL_CANVAS_W,
  Snowball2DRenderer,
  projectArenaToScreen,
  screenToArenaPoint,
} = await import('../src/engine/scene/snowball_2d_renderer.ts');

const {
  arenaToWorld,
  resolveSnowballSlotAppearances,
  worldToArena,
} = await import('../src/engine/scene/snowball_3d_renderer.ts');

const {
  SNOWBALL_ISLET_WALK_EXTENSIONS,
  buildSportsZoneStructureObstacles,
  evaluateIslandShoreAndPierFishing,
  resolveIslandBridgeSteerTarget,
  resolveWalkStep,
} = await import('../src/engine/physics/island_collision.ts');

const {
  ISLAND_PIER_WALK_SPECS,
} = await import('../src/engine/entities/village_house_mesh.ts');

const {
  minimapPointToWorld,
  renderIslandMinimap,
  worldToMinimapPoint,
} = await import('../src/engine/scene/minimap_renderer.ts');

const { ensureSnowballSchema } = await import('../games/snowball/schema.ts');
const {
  listSnowballLeaderboard,
  recordSnowballMatchStat,
} = await import('../games/snowball/server.ts');
const {
  SNOWBALL_DEFAULT_POS,
  SNOWBALL_MINIMAP_EXTENSIONS,
} = await import('../games/snowball/islandZone3d.ts');

function createStandardState(overrides = {}) {
  const base = [
    { slotId: 'B1', userId: 1, name: 'BlueTank', emoji: '🛡️', colorHex: '#38bdf8', role: 'tank', isBot: false },
    { slotId: 'B2', userId: 2, name: 'BlueSniper', emoji: '🎯', colorHex: '#facc15', role: 'sniper', isBot: false },
    { slotId: 'B3', userId: 3, name: 'BlueMedic', emoji: '💚', colorHex: '#34d399', role: 'medic', isBot: false },
    { slotId: 'R1', userId: 4, name: 'RedTank', emoji: '🛡️', colorHex: '#fb7185', role: 'tank', isBot: false },
    { slotId: 'R2', userId: 5, name: 'RedMage', emoji: '❄️', colorHex: '#c084fc', role: 'mage', isBot: false },
    { slotId: 'R3', userId: 6, name: 'RedStriker', emoji: '⚡', colorHex: '#f43f5e', role: 'striker', isBot: false },
  ];
  const merged = base.map((s) => (overrides[s.slotId] ? { ...s, ...overrides[s.slotId] } : s));
  const st = createSnowballMatchState(merged);
  st.phase = 'playing';
  st.phaseTimerSec = 0;
  return st;
}

test('Snowball RPG Roles: all 5 roles are freely selectable with no per-team limit', () => {
  assert.deepEqual(SNOWBALL_ROLE_LIST, ['tank', 'sniper', 'mage', 'medic', 'striker']);
  assert.equal(SNOWBALL_ROLES.tank.maxHp, 5);
  assert.equal(SNOWBALL_ROLES.medic.maxHp, 4);
  assert.equal(SNOWBALL_ROLES.medic.maxPerTeam, 3);

  const roster = [
    { slotId: 'B1', role: 'medic' },
    { slotId: 'B2', role: 'medic' },
    { slotId: 'B3', role: 'tank' },
    { slotId: 'R1', role: 'sniper' },
  ];
  // All roles (including Medic) can be freely picked by any teammate
  assert.equal(canSelectSnowballRole(roster, 'B3', 'medic'), true);
  assert.equal(canSelectSnowballRole(roster, 'R2', 'medic'), true);
  assert.equal(canSelectSnowballRole(roster, 'B3', 'sniper'), true);

  // Balanced bot role picker still builds varied team compositions
  const picked = pickBalancedBotRole(['tank', 'medic'], 2);
  assert.ok(SNOWBALL_ROLE_LIST.includes(picked));
});

test('Snowball Dodgeball Bounds, Auto-Recharge Ammo, Tank Passive & Breakable Forts', () => {
  const st = createStandardState();
  const b1 = st.players.find((p) => p.slotId === 'B1');
  const r1 = st.players.find((p) => p.slotId === 'R1');

  // Blue pushes right hard -> strictly clamped behind center snow line
  for (let i = 0; i < 60; i++) {
    stepSnowballMatch(st, { B1: { ...EMPTY_SNOWBALL_INPUT, moveX: 1, moveY: 0 } }, 0.04);
  }
  assert.ok(b1.x < SNOWBALL_CENTER_X - 20, `Blue must not cross center line, got x=${b1.x}`);

  // Sniper charges a shot against Red Tank -> Tank passive reduces 2-DMG charged shot to 1 DMG!
  const b2 = st.players.find((p) => p.slotId === 'B2');
  b2.x = 300;
  b2.y = 270;
  r1.x = 640;
  r1.y = 270;
  st.forts.forEach((f) => (f.hp = 0)); // Clear forts for direct shot test

  // Charge to full
  for (let i = 0; i < 20; i++) {
    stepSnowballMatch(
      st,
      {
        B2: {
          ...EMPTY_SNOWBALL_INPUT,
          hasManualAim: true,
          aimX: r1.x,
          aimY: r1.y,
          throwCharging: true,
          throwSeq: 0,
        },
      },
      0.04
    );
  }
  assert.ok(b2.chargeRatio >= 0.72);
  // Release throw
  stepSnowballMatch(
    st,
    {
      B2: {
        ...EMPTY_SNOWBALL_INPUT,
        hasManualAim: true,
        aimX: r1.x,
        aimY: r1.y,
        throwCharging: false,
        throwSeq: 1,
      },
    },
    0.02
  );
  assert.equal(b2.ammo, 2);

  // Advance until hit
  for (let i = 0; i < 40; i++) {
    stepSnowballMatch(st, {}, 0.025);
  }
  assert.equal(r1.hp, 4, 'Tank passive reduces charged shot damage from 2 to 1 (5 -> 4 HP)');
  assert.equal(b2.ammo, 3, 'Spent snowball auto-recharges back to 3');
});

test('RPG Skills: Sniper Piercing Icicle shatters fort, Tank reflects & repairs, Medic revives KO once per round', () => {
  const st = createStandardState();
  const b1 = st.players.find((p) => p.slotId === 'B1'); // Blue Tank
  const b2 = st.players.find((p) => p.slotId === 'B2'); // Blue Sniper
  const b3 = st.players.find((p) => p.slotId === 'B3'); // Blue Medic
  const r2 = st.players.find((p) => p.slotId === 'R2'); // Red Mage
  const redTopFort = st.forts.find((f) => f.id === 'red_fort_top');

  // Position Sniper straight across from Red Top Fort + Red Mage behind it
  b2.x = 460;
  b2.y = redTopFort.y;
  r2.x = redTopFort.x + 85;
  r2.y = redTopFort.y;

  // Fire Sniper Piercing Icicle!
  stepSnowballMatch(
    st,
    {
      B2: {
        ...EMPTY_SNOWBALL_INPUT,
        hasManualAim: true,
        aimX: r2.x,
        aimY: r2.y,
        skillSeq: 1,
      },
    },
    0.02
  );
  for (let i = 0; i < 45; i++) {
    stepSnowballMatch(st, {}, 0.02);
  }
  assert.equal(redTopFort.hp, 0, 'Piercing Icicle shatters the snow fort');
  assert.equal(r2.hp, 1, 'Piercing Icicle continues through fort and deals 2 DMG to Red Mage (3 -> 1)');

  // Tank skill rebuilds a broken friendly fort + activates reflective ice shield
  const blueTopFort = st.forts.find((f) => f.id === 'blue_fort_top');
  blueTopFort.hp = 0;
  stepSnowballMatch(st, { B1: { ...EMPTY_SNOWBALL_INPUT, skillSeq: 1 } }, 0.02);
  assert.equal(blueTopFort.hp, 3, 'Tank Ice Barrier rebuilds destroyed friendly fort');
  assert.ok(b1.shieldTimer > 2.0, 'Tank reflective shield is active');

  // Medic Hot Cocoa revives frozen KO ally once per round at 2 HP
  b2.hp = 0;
  b2.isKo = true;
  b2.revivedThisRound = false;
  b3.x = b2.x - 40;
  b3.y = b2.y;
  stepSnowballMatch(st, { B3: { ...EMPTY_SNOWBALL_INPUT, skillSeq: 1 } }, 0.02);
  for (let i = 0; i < 45; i++) {
    stepSnowballMatch(st, {}, 0.02);
  }
  assert.equal(b2.isKo, false, 'Medic Hot Cocoa melts and revives frozen KO teammate');
  assert.equal(b2.hp, 2, 'Revived teammate returns with 2 HP');
  assert.equal(b2.revivedThisRound, true);
  assert.equal(b3.revives, 1);
});

test('Perfect Catch intercepts enemy snowball and launches golden counter shot; Sudden Death triggers on tie timeout', () => {
  const st = createStandardState();
  const b1 = st.players.find((p) => p.slotId === 'B1');
  st.projectiles.push({
    id: 999,
    kind: 'normal',
    team: 'red',
    ownerSlotId: 'R2',
    x: b1.x + 42,
    y: b1.y,
    z: 18,
    vx: -580,
    vy: 0,
    curveAccelX: 0,
    curveAccelY: 0,
    radius: 9,
    damage: 1,
    pierceForts: false,
    appliesSlow: false,
    aoeRadius: 0,
    elapsed: 0.1,
    maxDuration: 1.4,
    peakZ: 40,
  });

  stepSnowballMatch(st, { B1: { ...EMPTY_SNOWBALL_INPUT, dashSeq: 1 } }, 0.016);
  assert.equal(b1.catches, 1, 'Pressing Dash/Catch when enemy snowball is close triggers Perfect Catch');
  assert.ok(
    st.projectiles.some((p) => p.kind === 'counter' && p.team === 'blue'),
    'Perfect Catch fires a golden counter snowball back'
  );

  // Equal survivors & equal HP at 0s -> Sudden Death!
  st.players.forEach((p) => {
    p.isKo = false;
    p.hp = 2;
  });
  st.roundTimerSec = 0.01;
  stepSnowballMatch(st, {}, 0.02);
  assert.equal(st.phase, 'sudden_death', 'Exact tie on round expiry enters Sudden Death');
});

test('Snowball AI & Headless 2.5D Renderer execute cleanly with exact perspective projection round-trip', () => {
  const pt = projectArenaToScreen(310, 225);
  const back = screenToArenaPoint(pt.sx, pt.sy);
  assert.ok(Math.abs(back.x - 310) < 1e-4);
  assert.ok(Math.abs(back.y - 225) < 1e-4);

  const st = createStandardState();
  const botMem = createBotMemoryMap();
  const renderer = new Snowball2DRenderer();

  let drawOps = 0;
  const grad = { addColorStop() {} };
  const mockCtx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setLineDash() {},
    fillRect() { drawOps++; },
    beginPath() { drawOps++; },
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() { drawOps++; },
    ellipse() { drawOps++; },
    fill() { drawOps++; },
    stroke() { drawOps++; },
    fillText() { drawOps++; },
    strokeText() { drawOps++; },
    measureText(t) { return { width: String(t || '').length * 6 }; },
    createLinearGradient() { return grad; },
  };

  for (let i = 0; i < 15; i++) {
    const inputs = {};
    for (const p of st.players) {
      inputs[p.slotId] = computeSnowballBotInput(st, p, botMem[p.slotId], 0.03);
    }
    stepSnowballMatch(st, inputs, 0.03);
    renderer.render(mockCtx, {
      state: st,
      localSlotId: 'B2',
      localInput: inputs.B2,
      elapsedSec: i * 0.03,
      dt: 0.03,
    });
  }
  assert.ok(drawOps > 200, '2.5D renderer drew arena, forts, players, and effects cleanly');
});

test('East Snow Fort Islet walkability, zero false pier-fishing triggers & minimap click navigation', () => {
  const outerBounds = { minX: -82, maxX: 82, minZ: -56, maxZ: 56, cornerRadius: 24 };
  const walkBounds = {
    minX: -79.4,
    maxX: 79.4,
    minZ: -53.4,
    maxZ: 53.4,
    cornerRadius: 21.4,
    extensions: [...ISLAND_PIER_WALK_SPECS, ...SNOWBALL_ISLET_WALK_EXTENSIONS],
  };

  // Walk smoothly from east coast across bridge onto East Snow Fort Islet!
  let x = 78.5;
  let z = 0;
  for (let i = 0; i < 30; i++) {
    const step = resolveWalkStep({
      fromX: x,
      fromZ: z,
      deltaX: 1.0,
      deltaZ: 0,
      actorRadius: 0.5,
      bounds: walkBounds,
      obstacles: [],
    });
    x = step.x;
    z = step.z;
  }
  assert.ok(x >= 106.0, `Expected player to walk onto East Snow Fort Islet, reached x=${x}`);

  // Auto-walk routing crosses cleanly between main island and East Snow Fort Islet with real obstacles!
  const obstacles = [
    { id: 'landmark_ice_monument', kind: 'circle', cx: 58.5, cz: 0, radius: 5.0 },
    ...buildSportsZoneStructureObstacles({
      snowball: { x: SNOWBALL_DEFAULT_POS.x, z: SNOWBALL_DEFAULT_POS.z },
    }),
  ];

  const simulateWalk = (startX, startZ, destX, destZ) => {
    let cx = startX;
    let cz = startZ;
    for (let i = 0; i < 450; i++) {
      if (Math.hypot(destX - cx, destZ - cz) <= 0.3) break;
      const steer = resolveIslandBridgeSteerTarget(cx, cz, destX, destZ);
      const dx = steer.x - cx;
      const dz = steer.z - cz;
      const d = Math.hypot(dx, dz) || 1;
      const step = resolveWalkStep({
        fromX: cx,
        fromZ: cz,
        deltaX: (dx / d) * 0.2,
        deltaZ: (dz / d) * 0.2,
        actorRadius: 0.62,
        bounds: walkBounds,
        obstacles,
      });
      cx = step.x;
      cz = step.z;
    }
    return { x: cx, z: cz, dist: Math.hypot(destX - cx, destZ - cz) };
  };

  // From behind Ice Monument (50, 0), from Soccer shore (79, -12), and returning from Islet (106.5, 8) -> (50, 8)
  const r1 = simulateWalk(50, 0, SNOWBALL_DEFAULT_POS.x, SNOWBALL_DEFAULT_POS.z);
  assert.ok(r1.dist < 0.6, `Expected walk from (50,0) to reach islet center, ended at (${r1.x.toFixed(1)}, ${r1.z.toFixed(1)})`);

  const r2 = simulateWalk(79, -12, 106.5, -6);
  assert.ok(r2.dist < 0.6, `Expected walk from east shore (79,-12) to reach islet (106.5,-6), ended at (${r2.x.toFixed(1)}, ${r2.z.toFixed(1)})`);

  const r3 = simulateWalk(106.5, 8, 50, 8);
  assert.ok(r3.dist < 0.6, `Expected return walk from islet (106.5,8) to main island (50,8), ended at (${r3.x.toFixed(1)}, ${r3.z.toFixed(1)})`);

  // Walking East or West slightly off-center (Z = ±4.2) funnels smoothly onto the wooden bridge with ZERO corner snag!
  for (const startZ of [-4.2, 4.2]) {
    let fx = 76.0;
    let fz = startZ;
    for (let i = 0; i < 180; i++) {
      const step = resolveWalkStep({
        fromX: fx,
        fromZ: fz,
        deltaX: 0.16,
        deltaZ: 0,
        actorRadius: 0.62,
        bounds: walkBounds,
        obstacles,
      });
      fx = step.x;
      fz = step.z;
    }
    assert.ok(
      fx >= 100.0,
      `Expected off-center WASD East (z=${startZ}) to funnel cleanly onto islet, ended at (${fx.toFixed(1)}, ${fz.toFixed(1)})`
    );

    let bx = 98.0;
    let bz = startZ;
    for (let i = 0; i < 180; i++) {
      const step = resolveWalkStep({
        fromX: bx,
        fromZ: bz,
        deltaX: -0.16,
        deltaZ: 0,
        actorRadius: 0.62,
        bounds: walkBounds,
        obstacles,
      });
      bx = step.x;
      bz = step.z;
    }
    assert.ok(
      bx <= 74.0,
      `Expected off-center WASD West (z=${startZ}) to funnel cleanly back onto main island, ended at (${bx.toFixed(1)}, ${bz.toFixed(1)})`
    );
  }

  // Tapping directly on the middle of the wooden bridge arrives cleanly without oscillating!
  const rMidBridge = simulateWalk(74, 0, 86, 1.5);
  assert.ok(
    rMidBridge.dist < 0.4,
    `Expected mid-bridge click (86,1.5) to arrive cleanly, ended at (${rMidBridge.x.toFixed(1)}, ${rMidBridge.z.toFixed(1)})`
  );
  const rMidBridgeBack = simulateWalk(104, -5, 86, 1.5);
  assert.ok(
    rMidBridgeBack.dist < 0.4,
    `Expected islet-to-bridge click (86,1.5) to arrive cleanly, ended at (${rMidBridgeBack.x.toFixed(1)}, ${rMidBridgeBack.z.toFixed(1)})`
  );

  // Walking on the Snow Fort bridge or islet must NOT trigger fishing prompts!
  const fishOnBridge = evaluateIslandShoreAndPierFishing(86, 0, outerBounds, ISLAND_PIER_WALK_SPECS);
  assert.equal(fishOnBridge.pierId, null);
  assert.equal(fishOnBridge.nearOcean, false);
  const fishOnIslet = evaluateIslandShoreAndPierFishing(106.5, 0, outerBounds, ISLAND_PIER_WALK_SPECS);
  assert.equal(fishOnIslet.nearOcean, false);

  // Minimap projects and clicks East Snow Fort Islet accurately
  const mmBounds = {
    ...outerBounds,
    extensions: SNOWBALL_MINIMAP_EXTENSIONS,
  };
  const px = worldToMinimapPoint(SNOWBALL_DEFAULT_POS.x, SNOWBALL_DEFAULT_POS.z, mmBounds, 520, 368, 22);
  const backWorld = minimapPointToWorld(px.x, px.y, mmBounds, 520, 368, 22, 2.6);
  assert.ok(
    Math.abs(backWorld.x - SNOWBALL_DEFAULT_POS.x) < 1.0,
    `Expected minimap click to land on East Snow Fort Islet (${SNOWBALL_DEFAULT_POS.x}), got ${backWorld.x}`
  );

  // Render minimap with extensions without throwing
  const grad = { addColorStop() {} };
  const ctx = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
    textAlign: 'left', textBaseline: 'alphabetic',
    clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, quadraticCurveTo() {}, arc() {}, fill() {}, stroke() {},
    save() {}, restore() {}, translate() {}, rotate() {}, fillText() {},
    measureText(t) { return { width: String(t || '').length * 6 }; },
    createLinearGradient() { return grad; },
  };
  assert.doesNotThrow(() =>
    renderIslandMinimap(ctx, 520, 368, {
      bounds: mmBounds,
      trackRect: { minX: -24, maxX: 24, minZ: -8.5, maxZ: 8.5 },
      cameraYawRad: 0,
      players: [],
      houses: [],
      landmarks: [
        { id: 'snowball', x: SNOWBALL_DEFAULT_POS.x, z: SNOWBALL_DEFAULT_POS.z, color: '#38bdf8', icon: '❄️', label: 'ปาหิมะ RPG', kind: 'sport', isLive: true },
      ],
      walkTarget: null,
      elapsedSec: 1.2,
    }, { showLabels: true })
  );
});

test('Snowball Turso DB schema & leaderboard upsert work cleanly in-memory', async () => {
  const mem = createClient({ url: ':memory:' });
  await mem.execute(`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, avatar_emoji TEXT)`);
  await mem.execute(`INSERT INTO users (id, name, avatar_emoji) VALUES (1, 'มินนี่', '🦊')`);

  await ensureSnowballSchema(mem, async (sql) => {
    try { await mem.execute(sql); } catch { /* ignore duplicate col */ }
  });

  await recordSnowballMatchStat(
    { userId: 1, won: true, kos: 4, revives: 1, catches: 2, isMvp: true, role: 'medic' },
    mem
  );
  await recordSnowballMatchStat(
    { userId: 1, won: false, kos: 2, revives: 0, catches: 1, isMvp: false, role: 'sniper' },
    mem
  );

  const lb = await listSnowballLeaderboard(mem, 10);
  assert.equal(lb.length, 1);
  assert.equal(lb[0].userName, 'มินนี่');
  assert.equal(lb[0].wins, 1);
  assert.equal(lb[0].gamesPlayed, 2);
  assert.equal(lb[0].totalKos, 6);
  assert.equal(lb[0].totalRevives, 1);
  assert.equal(lb[0].totalCatches, 3);
  assert.equal(lb[0].mvpCount, 1);
  assert.equal(lb[0].favoriteRole, 'sniper');
});

test('Snowball 3D Renderer: arenaToWorld/worldToArena bijection & real island character appearance resolution', () => {
  for (const [ax, ay] of [[550, 270], [180, 155], [920, 385], [382, 174]]) {
    const w = arenaToWorld(ax, ay);
    const back = worldToArena(w.wx, w.wz);
    assert.ok(Math.abs(back.x - ax) < 1e-4, `Expected x=${ax}, got ${back.x}`);
    assert.ok(Math.abs(back.y - ay) < 1e-4, `Expected y=${ay}, got ${back.y}`);
  }

  const islandPlayers = [
    {
      id: 10,
      name: 'Peace',
      emoji: '🦊',
      colorHex: '#f97316',
      species: 'fox',
      equipHat: 'hat_crown',
      equipWings: 'wings_angel',
      equipAura: 'aura_gold',
      bellyScale: 1.1,
    },
    {
      id: 20,
      name: 'Minnie',
      emoji: '🐰',
      colorHex: '#f472b6',
      species: 'bunny',
      equipHat: 'hat_beret',
    },
    {
      id: 30,
      name: 'Kaito',
      emoji: '🐺',
      colorHex: '#38bdf8',
      species: 'husky',
      equipArmor: 'armor_knight',
    },
  ];

  const roster = [
    { slotId: 'B1', userId: 10, name: 'Peace', emoji: '🦊', colorHex: '#f97316', role: 'sniper', isBot: false },
    { slotId: 'B2', userId: 0, name: 'Bot2', emoji: '🛡️', colorHex: '#38bdf8', role: 'tank', isBot: true },
    { slotId: 'B3', userId: 0, name: 'Bot3', emoji: '💚', colorHex: '#34d399', role: 'medic', isBot: true },
    { slotId: 'R1', userId: 0, name: 'Bot4', emoji: '🛡️', colorHex: '#fb7185', role: 'tank', isBot: true },
    { slotId: 'R2', userId: 0, name: 'Bot5', emoji: '❄️', colorHex: '#c084fc', role: 'mage', isBot: true },
    { slotId: 'R3', userId: 0, name: 'Bot6', emoji: '⚡', colorHex: '#f43f5e', role: 'striker', isBot: true },
  ];

  const resolved = resolveSnowballSlotAppearances(roster, islandPlayers);
  // Human slot preserves exact island character & cosmetics!
  assert.equal(resolved.B1.name, 'Peace');
  assert.equal(resolved.B1.species, 'fox');
  assert.equal(resolved.B1.equipHat, 'hat_crown');
  assert.equal(resolved.B1.equipWings, 'wings_angel');

  // First two bot slots borrow unused real island friends without duplicating human player Peace
  assert.equal(resolved.B2.id, 20);
  assert.equal(resolved.B2.species, 'bunny');
  assert.equal(resolved.B3.id, 30);
  assert.equal(resolved.B3.species, 'husky');

  // Remaining bot slots gracefully fall back to Hokkaido animal species
  assert.ok(resolved.R1.species && resolved.R1.species.length > 0);
  assert.ok(resolved.R2.species && resolved.R2.species.length > 0);
  assert.ok(resolved.R3.species && resolved.R3.species.length > 0);
});
