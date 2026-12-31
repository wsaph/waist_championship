import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createClient } from '@libsql/client';

test('Road-Rage Vehicle Domain: defaults ON, 5 switchable models, sanitization & target separation from Calico Cat', async () => {
  const {
    DEFAULT_ROAD_RAGE_VEHICLE_STATE,
    ROAD_RAGE_DEFAULT_DRIVER_NAME,
    ROAD_RAGE_VEHICLE_CATALOG,
    ROAD_RAGE_VEHICLE_MODEL_IDS,
    ROAD_RAGE_PASS_LINES,
    isRoadRageVehicleActive,
    isRoadRagePrankOverlayAction,
    isValidRoadRageVehicleModel,
    pickRandomRoadRageLine,
    resolveRoadRageTargetOwner,
    sanitizeRoadRageVehicleState,
  } = await import('@/lib/road_rage_vehicle');

  assert.equal(DEFAULT_ROAD_RAGE_VEHICLE_STATE.scheduleOverride, 'force_on');
  assert.equal(DEFAULT_ROAD_RAGE_VEHICLE_STATE.vehicleModel, 'pickup_smoke');
  assert.equal(DEFAULT_ROAD_RAGE_VEHICLE_STATE.driverName, ROAD_RAGE_DEFAULT_DRIVER_NAME);
  assert.equal(ROAD_RAGE_VEHICLE_CATALOG.length, 5);
  assert.deepEqual([...ROAD_RAGE_VEHICLE_MODEL_IDS], [
    'pickup_smoke',
    'tuktuk_turbo',
    'saleng_turbo',
    'bus_8',
    'supercar_red',
  ]);
  for (const id of ROAD_RAGE_VEHICLE_MODEL_IDS) {
    assert.equal(isValidRoadRageVehicleModel(id), true);
  }
  assert.equal(isValidRoadRageVehicleModel('spaceship_invalid'), false);
  assert.equal(isRoadRageVehicleActive(DEFAULT_ROAD_RAGE_VEHICLE_STATE), true);
  assert.equal(isRoadRageVehicleActive({ scheduleOverride: 'force_off' }), false);

  assert.equal(isRoadRagePrankOverlayAction('high_beam_flash'), true);
  assert.equal(isRoadRagePrankOverlayAction('black_smoke_screen'), true);
  assert.equal(isRoadRagePrankOverlayAction('hijack_cam'), true);
  assert.equal(isRoadRagePrankOverlayAction('donut_drift'), false);

  const sanitized = sanitizeRoadRageVehicleState({
    vehicleModel: 'invalid_car',
    driverName: '   ',
    targetMode: 'bogus',
    driveStyle: 'unknown',
    scheduleOverride: 'nope',
    forcedAction: 'bad_action',
    speechText: '  เฮ้ย หลบไป๊!  ',
  });
  assert.equal(sanitized.vehicleModel, 'pickup_smoke');
  assert.equal(sanitized.driverName, ROAD_RAGE_DEFAULT_DRIVER_NAME);
  assert.equal(sanitized.targetMode, 'auto');
  assert.equal(sanitized.driveStyle, 'patrol');
  assert.equal(sanitized.scheduleOverride, 'force_on');
  assert.equal(sanitized.forcedAction, '');
  assert.equal(sanitized.speechText, 'เฮ้ย หลบไป๊!');

  const players = [
    { id: 1, name: 'Phat' },
    { id: 2, name: 'Momo' },
    { id: 3, name: 'Bank' },
  ];
  // Auto mode avoids colliding with Calico Cat owner (id 1) when >1 players exist
  assert.equal(
    resolveRoadRageTargetOwner(players, players, { targetMode: 'auto', targetUserId: null, scheduleOverride: 'force_on' }, 1)?.id,
    2
  );
  // Explicit rank1 picks #1 regardless
  assert.equal(
    resolveRoadRageTargetOwner(players, players, { targetMode: 'rank1', targetUserId: null, scheduleOverride: 'force_on' }, 1)?.id,
    1
  );
  // Explicit user picks chosen user
  assert.equal(
    resolveRoadRageTargetOwner(players, players, { targetMode: 'user', targetUserId: 3, scheduleOverride: 'force_on' }, 1)?.id,
    3
  );
  // Solo roam mode carries no passenger
  assert.equal(
    resolveRoadRageTargetOwner(players, players, { targetMode: 'roam', targetUserId: null, scheduleOverride: 'force_on' }, 1),
    null
  );
  // Force OFF returns null
  assert.equal(
    resolveRoadRageTargetOwner(players, players, { targetMode: 'auto', targetUserId: null, scheduleOverride: 'force_off' }, 1),
    null
  );

  const line = pickRandomRoadRageLine(ROAD_RAGE_PASS_LINES, { name: 'ต้น' });
  assert.ok(line.includes('ต้น'), `Expected victim name interpolation in "${line}"`);
});

test('Road-Rage Vehicle Turso Schema: idempotent migration, default force_on, read & write persistence', async () => {
  const {
    ensureRoadRageVehicleSchema,
    readRoadRageVehicleState,
    writeRoadRageVehicleState,
  } = await import('@/lib/road_rage_vehicle_schema');
  const { DEFAULT_ROAD_RAGE_VEHICLE_STATE } = await import('@/lib/road_rage_vehicle');

  const client = createClient({ url: ':memory:' });
  await ensureRoadRageVehicleSchema(client);
  await ensureRoadRageVehicleSchema(client); // idempotent second call

  const initial = await readRoadRageVehicleState(client);
  assert.equal(initial.scheduleOverride, 'force_on');
  assert.equal(initial.vehicleModel, 'pickup_smoke');

  const now = Date.now();
  const saved = await writeRoadRageVehicleState(client, {
    ...DEFAULT_ROAD_RAGE_VEHICLE_STATE,
    speechId: now,
    speechText: 'หลบไป๊สาย 8 มาแล้วโว้ย!',
    speechExpiresAt: now + 8000,
    speakAloud: true,
    forcedAction: 'donut_drift',
    forcedActionUntil: now + 9500,
    vehicleModel: 'bus_8',
    driverName: 'ลุงสายแปด',
    targetMode: 'user',
    targetUserId: 7,
    driveStyle: 'tailgate',
    scheduleOverride: 'force_on',
    updatedAt: now,
  });

  const reloaded = await readRoadRageVehicleState(client);
  assert.deepEqual(reloaded, saved);
  assert.equal(reloaded.vehicleModel, 'bus_8');
  assert.equal(reloaded.driverName, 'ลุงสายแปด');
  assert.equal(reloaded.targetUserId, 7);
  assert.equal(reloaded.driveStyle, 'tailgate');
  client.close();
});

test('Road-Rage 3D Controller: 5 open-air vehicle swaps, mount-style walk bounds, proximity lean-out rage, NPC rivalries & forced actions', async () => {
  const {
    DEFAULT_ROAD_RAGE_VEHICLE_STATE,
    ROAD_RAGE_VEHICLE_MODEL_IDS,
  } = await import('@/lib/road_rage_vehicle');
  const { createRoadRageVehicleController } = await import(
    '@/engine/entities/road_rage_vehicle_entity'
  );

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 200);
  camera.position.set(0, 18, 28);
  const walkBounds = { minX: -60, maxX: 60, minZ: -45, maxZ: 45, cornerRadius: 12 };
  const obstacles = [{ id: 'fountain', kind: 'circle', cx: 0, cz: 0, radius: 3.5 }];

  const ctrl = createRoadRageVehicleController({
    scene,
    initialPos: { x: 10, z: 12 },
  });

  let nowWall = 2_000_000;
  let elapsed = 0;

  // 1. Live swap across all 5 open-air vehicles and verify visible passenger seat pose
  for (const modelId of ROAD_RAGE_VEHICLE_MODEL_IDS) {
    ctrl.applyPuppetCommand(
      {
        ...DEFAULT_ROAD_RAGE_VEHICLE_STATE,
        vehicleModel: modelId,
      },
      nowWall
    );
    ctrl.update({
      delta: 0.03,
      elapsed,
      nowWallMs: nowWall,
      active: true,
      ownerUserId: 10,
      ownerName: 'ผู้โดยสาร',
      ownerPos: new THREE.Vector3(10, 0.2, 12),
      isLocalOwnerClient: true,
      isRemoteOwnerOnline: false,
      peers: [],
      walkBounds,
      obstacles,
      camera,
    });
    const dbg = ctrl.getDebugState();
    assert.equal(dbg.vehicleModel, modelId);
    assert.equal(dbg.isVisible, true);
    assert.equal(ctrl.isControllingPassenger(10), true);
    assert.ok(dbg.passengerSeatWorld !== null, `Expected passenger seat pose for ${modelId}`);
    assert.ok(
      dbg.passengerSeatWorld.y > 0.4,
      `Passenger should sit elevated on ${modelId}, got y=${dbg.passengerSeatWorld.y}`
    );
    elapsed += 0.03;
    nowWall += 30;
  }

  // 2. Player steer drives smoothly using normal island walkBounds (no running-track wall!)
  const startPos = ctrl.getWorldPosition();
  for (let i = 0; i < 15; i++) {
    ctrl.update({
      delta: 0.04,
      elapsed,
      nowWallMs: nowWall,
      active: true,
      ownerUserId: 10,
      ownerName: 'ผู้โดยสาร',
      ownerPos: ctrl.getWorldPosition(),
      isLocalOwnerClient: true,
      isRemoteOwnerOnline: false,
      localSteerDir: { dx: 1, dz: 0, sprinting: true },
      peers: [],
      walkBounds,
      obstacles,
      camera,
    });
    elapsed += 0.04;
    nowWall += 40;
  }
  assert.ok(
    ctrl.getWorldPosition().x > startPos.x + 2,
    'Vehicle should move freely across normal walk bounds when passenger steers'
  );

  // 2b. Mount-first idle: when online local owner stops steering in default 'patrol',
  //     vehicle stays parked idling (does NOT drag player away!), while offline / solo roam auto-drives.
  const stoppedPos = ctrl.getWorldPosition();
  for (let i = 0; i < 20; i++) {
    ctrl.update({
      delta: 0.04,
      elapsed,
      nowWallMs: nowWall,
      active: true,
      ownerUserId: 10,
      ownerName: 'ผู้โดยสาร',
      ownerPos: stoppedPos,
      isLocalOwnerClient: true,
      isRemoteOwnerOnline: false,
      localSteerDir: null,
      peers: [],
      walkBounds,
      obstacles,
      camera,
    });
    elapsed += 0.04;
    nowWall += 40;
  }
  assert.equal(ctrl.getDebugState().aiState, 'park_ambush');
  assert.ok(
    ctrl.getDebugState().speedUnits < 0.3,
    'Online rider releasing WASD should bring vehicle to idle park instead of auto-driving away'
  );

  // 2c. Offline owner auto-drives around the island ('free_roam')
  ctrl.update({
    delta: 0.04,
    elapsed,
    nowWallMs: nowWall,
    active: true,
    ownerUserId: 10,
    ownerName: 'ผู้โดยสาร',
    ownerPos: ctrl.getWorldPosition(),
    isLocalOwnerClient: false,
    isRemoteOwnerOnline: false,
    peers: [],
    walkBounds,
    obstacles,
    camera,
  });
  assert.equal(ctrl.getDebugState().aiState, 'free_roam');

  // 3. Park ambush: when another player walks near a PARKED vehicle, driver leans out & yells!
  const provokedEvents = [];
  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_ROAD_RAGE_VEHICLE_STATE,
      vehicleModel: 'pickup_smoke',
      driveStyle: 'park_ambush',
    },
    nowWall
  );
  const carPos = ctrl.getWorldPosition();
  for (let i = 0; i < 12; i++) {
    ctrl.update({
      delta: 0.04,
      elapsed,
      nowWallMs: nowWall,
      active: true,
      ownerUserId: 10,
      ownerName: 'ผู้โดยสาร',
      ownerPos: carPos,
      isLocalOwnerClient: true,
      isRemoteOwnerOnline: false,
      peers: [{ id: 99, name: 'บอย', position: new THREE.Vector3(carPos.x + 4, 0.2, carPos.z) }],
      walkBounds,
      obstacles,
      camera,
      onVictimProvoked: (ev) => provokedEvents.push(ev),
    });
    elapsed += 0.04;
    nowWall += 40;
  }
  assert.equal(provokedEvents.length, 1, 'Walking near parked vehicle must trigger road-rage provocation');
  assert.equal(provokedEvents[0].victimId, 99);
  assert.ok(provokedEvents[0].line.includes('บอย'));
  assert.equal(ctrl.getDebugState().isLeaningOut, true, 'Driver must lean out of vehicle while yelling');
  assert.ok(ctrl.getDebugState().bubbleText.includes('บอย'));

  // 4. Calico Cat & Security Guard rivalry triggers
  let guardProvokedCount = 0;
  nowWall += 5000;
  ctrl.update({
    delta: 0.04,
    elapsed,
    nowWallMs: nowWall,
    active: true,
    ownerUserId: 10,
    ownerName: 'ผู้โดยสาร',
    ownerPos: carPos,
    isLocalOwnerClient: true,
    isRemoteOwnerOnline: false,
    peers: [],
    calicoCatPos: new THREE.Vector3(carPos.x + 3, 0.2, carPos.z),
    guardPos: new THREE.Vector3(carPos.x + 4, 0.2, carPos.z + 1),
    walkBounds,
    obstacles,
    camera,
    onGuardProvoked: () => {
      guardProvokedCount++;
    },
  });
  assert.equal(guardProvokedCount, 1, 'Passing near Security Guard must fire onGuardProvoked');

  // 5. Forced actions: donut_drift, smoke_blast, horn_highbeam, nitro_vanish + return
  const actionsToCheck = ['donut_drift', 'smoke_blast', 'horn_highbeam', 'tailgate_chase'];
  for (const act of actionsToCheck) {
    nowWall += 1000;
    ctrl.applyPuppetCommand(
      {
        ...DEFAULT_ROAD_RAGE_VEHICLE_STATE,
        forcedAction: act,
        forcedActionUntil: nowWall + 5000,
      },
      nowWall
    );
    ctrl.update({
      delta: 0.04,
      elapsed,
      nowWallMs: nowWall,
      active: true,
      ownerUserId: 10,
      ownerName: 'ผู้โดยสาร',
      ownerPos: carPos,
      isLocalOwnerClient: true,
      isRemoteOwnerOnline: false,
      peers: [{ id: 55, name: 'นิว', position: new THREE.Vector3(carPos.x + 12, 0.2, carPos.z) }],
      walkBounds,
      obstacles,
      camera,
    });
    assert.equal(ctrl.getDebugState().aiState, act);
    elapsed += 0.04;
  }

  // Nitro Vanish hides vehicle and releases passenger; Return brings it back
  nowWall += 1000;
  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_ROAD_RAGE_VEHICLE_STATE,
      forcedAction: 'nitro_vanish',
      forcedActionUntil: nowWall + 12000,
    },
    nowWall
  );
  ctrl.update({
    delta: 0.04,
    elapsed,
    nowWallMs: nowWall,
    active: true,
    ownerUserId: 10,
    ownerName: 'ผู้โดยสาร',
    ownerPos: carPos,
    isLocalOwnerClient: true,
    isRemoteOwnerOnline: false,
    peers: [],
    walkBounds,
    obstacles,
    camera,
  });
  assert.equal(ctrl.getDebugState().isVanished, true);
  assert.equal(ctrl.getDebugState().isVisible, false);
  assert.equal(ctrl.isControllingPassenger(10), false);

  nowWall += 500;
  ctrl.applyPuppetCommand(
    {
      ...DEFAULT_ROAD_RAGE_VEHICLE_STATE,
      forcedAction: 'return',
      forcedActionUntil: nowWall + 4000,
    },
    nowWall
  );
  ctrl.update({
    delta: 0.04,
    elapsed,
    nowWallMs: nowWall,
    active: true,
    ownerUserId: 10,
    ownerName: 'ผู้โดยสาร',
    ownerPos: carPos,
    isLocalOwnerClient: true,
    isRemoteOwnerOnline: false,
    peers: [],
    walkBounds,
    obstacles,
    camera,
  });
  assert.equal(ctrl.getDebugState().isVanished, false);
  assert.equal(ctrl.getDebugState().isVisible, true);

  // 6. Counter-taunt reaction triggers fiery driver retort
  ctrl.triggerCounterReaction({ actorName: 'บอย', kind: 'call_guard', nowWallMs: nowWall + 100 });
  ctrl.update({
    delta: 0.04,
    elapsed: elapsed + 0.04,
    nowWallMs: nowWall + 150,
    active: true,
    ownerUserId: 10,
    ownerName: 'ผู้โดยสาร',
    ownerPos: carPos,
    isLocalOwnerClient: true,
    isRemoteOwnerOnline: false,
    peers: [],
    walkBounds,
    obstacles,
    camera,
  });
  assert.ok(ctrl.getDebugState().bubbleText.includes('บอย'));

  // 7. Clean disposal removes rootGroup from scene
  ctrl.dispose();
  assert.equal(scene.children.includes(ctrl.rootGroup), false);
});

test('Road-Rage Bugfix Regressions: no in-place spin while yelling, dynamic left/right lean, target-switch car relocation, parked bounds clamp & TagLayout dedup', async () => {
  const { DEFAULT_ROAD_RAGE_VEHICLE_STATE } = await import('@/lib/road_rage_vehicle');
  const { createRoadRageVehicleController } = await import(
    '@/engine/entities/road_rage_vehicle_entity'
  );
  const { createIslandTagLayoutManager } = await import('@/engine/scene/tag_layout_manager');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 200);
  camera.position.set(0, 20, 30);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  const walkBounds = { minX: -60, maxX: 60, minZ: -45, maxZ: 45, cornerRadius: 12 };
  const ctrl = createRoadRageVehicleController({
    scene,
    initialPos: { x: 0, z: 0 },
  });

  let nowWall = 5_000_000;
  let elapsed = 0;

  // Initialize facing +X (yaw = 0) with owner 10 parked
  ctrl.applyPuppetCommand(
    { ...DEFAULT_ROAD_RAGE_VEHICLE_STATE, driveStyle: 'park_ambush' },
    nowWall
  );
  ctrl.update({
    delta: 0.04,
    elapsed,
    nowWallMs: nowWall,
    active: true,
    ownerUserId: 10,
    ownerName: 'เอ',
    ownerPos: new THREE.Vector3(0, 0.2, 0),
    ownerRotY: 0,
    isLocalOwnerClient: true,
    isRemoteOwnerOnline: false,
    peers: [],
    walkBounds,
    obstacles: [],
    camera,
  });
  const initialYaw = ctrl.getDebugState().yawRad;

  // Bug #1a: Victim stands on the LEFT side (z = -4, +X forward -> -Z is left -> leanSide = -1)
  for (let i = 0; i < 10; i++) {
    elapsed += 0.04;
    nowWall += 40;
    ctrl.update({
      delta: 0.04,
      elapsed,
      nowWallMs: nowWall,
      active: true,
      ownerUserId: 10,
      ownerName: 'เอ',
      ownerPos: new THREE.Vector3(0, 0.2, 0),
      isLocalOwnerClient: true,
      isRemoteOwnerOnline: false,
      peers: [{ id: 88, name: 'ซ้าย', position: new THREE.Vector3(0.5, 0.2, -4) }],
      walkBounds,
      obstacles: [],
      camera,
    });
  }
  assert.ok(
    Math.abs(ctrl.getDebugState().yawRad - initialYaw) < 1e-6,
    `Vehicle MUST NOT spin in place when yelling (expected yaw=${initialYaw}, got ${ctrl.getDebugState().yawRad})`
  );
  assert.equal(ctrl.getDebugState().isLeaningOut, true);
  assert.equal(ctrl.getDebugState().leanSide, -1, 'Driver should lean left (-1) toward victim on -Z');

  // Bug #1b: Victim stands on the RIGHT side (z = +4 -> leanSide = 1), yaw still unchanged
  nowWall += 5000;
  for (let i = 0; i < 10; i++) {
    elapsed += 0.04;
    nowWall += 40;
    ctrl.update({
      delta: 0.04,
      elapsed,
      nowWallMs: nowWall,
      active: true,
      ownerUserId: 10,
      ownerName: 'เอ',
      ownerPos: new THREE.Vector3(0, 0.2, 0),
      isLocalOwnerClient: true,
      isRemoteOwnerOnline: false,
      peers: [{ id: 89, name: 'ขวา', position: new THREE.Vector3(0.5, 0.2, 4) }],
      walkBounds,
      obstacles: [],
      camera,
    });
  }
  assert.ok(
    Math.abs(ctrl.getDebugState().yawRad - initialYaw) < 1e-6,
    'Vehicle heading must remain steady when yelling to the right too'
  );
  assert.equal(ctrl.getDebugState().leanSide, 1, 'Driver should lean right (+1) toward victim on +Z');

  // Bug #2: Switching target to user 20 at (-30, -20) relocates the vehicle to (-30, -20)
  nowWall += 1000;
  ctrl.update({
    delta: 0.04,
    elapsed,
    nowWallMs: nowWall,
    active: true,
    ownerUserId: 20,
    ownerName: 'บี',
    ownerPos: new THREE.Vector3(-30, 0.2, -20),
    ownerRotY: 0.5,
    isLocalOwnerClient: true,
    isRemoteOwnerOnline: false,
    peers: [],
    walkBounds,
    obstacles: [],
    camera,
  });
  const relocatedPos = ctrl.getWorldPosition();
  assert.ok(
    Math.hypot(relocatedPos.x - -30, relocatedPos.z - -20) < 0.1,
    `Expected car to relocate to new owner (-30,-20), got (${relocatedPos.x}, ${relocatedPos.z})`
  );

  // Bug #4: Shrinking walkBounds (e.g. entering New Year Cloud Platform) clamps parked car inside bounds
  const smallFestivalBounds = { minX: -18, maxX: 18, minZ: -14, maxZ: 14, cornerRadius: 4 };
  ctrl.update({
    delta: 0.04,
    elapsed: elapsed + 0.04,
    nowWallMs: nowWall + 40,
    active: true,
    ownerUserId: 20,
    ownerName: 'บี',
    ownerPos: new THREE.Vector3(-30, 0.2, -20),
    isLocalOwnerClient: true,
    isRemoteOwnerOnline: false,
    peers: [],
    walkBounds: smallFestivalBounds,
    obstacles: [],
    camera,
  });
  const clampedPos = ctrl.getWorldPosition();
  assert.ok(
    clampedPos.x >= -18.01 && clampedPos.x <= 18.01 && clampedPos.z >= -14.01 && clampedPos.z <= 14.01,
    `Expected parked car clamped inside festival bounds, got (${clampedPos.x}, ${clampedPos.z})`
  );

  ctrl.dispose();

  // Bug #3: TagLayout deduplicates duplicate submissions of the same DOM element in a single frame
  const makeMockEl = () => {
    const vars = new Map();
    const classes = new Set();
    return {
      style: {
        opacity: '',
        zIndex: '',
        pointerEvents: '',
        setProperty: (k, v) => vars.set(k, v),
        getProperty: (k) => vars.get(k),
      },
      classList: {
        toggle: (cls, force) => {
          if (force) classes.add(cls);
          else classes.delete(cls);
        },
      },
    };
  };

  const tagLayout = createIslandTagLayoutManager();
  const singleEl = makeMockEl();
  const refEl = makeMockEl();

  // Baseline: submit once
  tagLayout.beginFrame({
    camera,
    viewportWidth: 1280,
    viewportHeight: 720,
    headerBottom: 64,
    cameraMode: 'overview',
    walkerPos: new THREE.Vector3(0, 0, 0),
  });
  tagLayout.submit({
    el: refEl,
    worldX: 0,
    worldY: 3,
    worldZ: 0,
    category: 'player',
    fullWidth: 140,
    height: 36,
    forceExpanded: true,
  });
  tagLayout.resolveAndApply();
  const baselineY = refEl.style.getProperty('--tag-y');

  // Now submit singleEl TWICE in the same frame -> must produce identical Y (no self-overlap lift!)
  tagLayout.beginFrame({
    camera,
    viewportWidth: 1280,
    viewportHeight: 720,
    headerBottom: 64,
    cameraMode: 'overview',
    walkerPos: new THREE.Vector3(0, 0, 0),
  });
  tagLayout.submit({
    el: singleEl,
    worldX: 0,
    worldY: 2.5,
    worldZ: 0,
    category: 'player',
    fullWidth: 140,
    height: 36,
    forceExpanded: true,
  });
  tagLayout.submit({
    el: singleEl,
    worldX: 0,
    worldY: 3,
    worldZ: 0,
    category: 'player',
    fullWidth: 140,
    height: 36,
    forceExpanded: true,
  });
  tagLayout.resolveAndApply();
  assert.equal(
    singleEl.style.getProperty('--tag-y'),
    baselineY,
    'Duplicate tagLayout.submit for same element must deduplicate instead of self-overlapping'
  );
});
