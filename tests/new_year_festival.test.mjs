import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createClient } from '@libsql/client';

const {
  computeFestivalPhase,
  selectActiveFestivalDefinition,
} = await import('../festivals/schedule.ts');

const {
  CLOUD_SEATS,
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  FIRECRACKER_TYPES,
  FIREWORK_ANIMALS,
  FIREWORK_STYLES,
  NEW_YEAR_DEFINITION,
  NEW_YEAR_FESTIVAL_ID,
  NEW_YEAR_SCHEDULE,
  NY_FIREWORKS_END_MS,
  NY_LIVE_END_MS,
  NY_LIVE_START_MS,
  NY_MIDNIGHT_MS,
  NY_WISH_MAX_LENGTH,
  computeNewYearShowState,
  parseYoutubeVideoId,
  pickAvailableCloudSeat,
  sanitizeNewYearControlState,
  sanitizeNewYearWishPayload,
  sanitizeNewYearWishText,
} = await import('../festivals/new-year/catalog.ts');

const { ensureNewYearSchema } = await import('../festivals/new-year/schema.ts');
const { handleGetNewYear, handlePostNewYear } = await import(
  '../festivals/new-year/server.ts'
);
const { buildCloudPlatform3D } = await import('../festivals/new-year/cloudPlatform3d.ts');
const { createNewYearCloudNightSky } = await import('../festivals/new-year/sky3d.ts');
const {
  buildAnimalFireworkPattern,
  createNewYearFireworksController,
  sampleFirework360Position,
} = await import('../festivals/new-year/fireworks3d.ts');
const { createFirecrackersController } = await import(
  '../festivals/new-year/firecrackers3d.ts'
);
const { createCalicoFireworkFx } = await import(
  '../src/engine/entities/calico_firework_fx.ts'
);
const {
  getSpecialCatForcedActionDurationMs,
  isValidSpecialCatForcedAction,
  sanitizeSpecialCatPuppetState,
} = await import('../lib/special_phatze_cat.ts');

test('New Year Schedule (+07:00) & Admin worldOverride resolution', () => {
  assert.equal(computeFestivalPhase(NEW_YEAR_SCHEDULE, NY_LIVE_START_MS - 1), 'upcoming');
  assert.equal(computeFestivalPhase(NEW_YEAR_SCHEDULE, NY_LIVE_START_MS), 'live');
  assert.equal(computeFestivalPhase(NEW_YEAR_SCHEDULE, NY_MIDNIGHT_MS), 'live');
  assert.equal(computeFestivalPhase(NEW_YEAR_SCHEDULE, NY_FIREWORKS_END_MS), 'live');
  assert.equal(computeFestivalPhase(NEW_YEAR_SCHEDULE, NY_LIVE_END_MS), 'ended');

  const candidates = [
    {
      definition: {
        ...NEW_YEAR_DEFINITION,
        id: 'loy_krathong',
        priority: 10,
        schedule: { liveStartMs: NY_LIVE_START_MS, liveEndMs: NY_LIVE_END_MS },
      },
    },
    { definition: NEW_YEAR_DEFINITION },
  ];

  // Priority 20 beats 10 when both live
  const pickedLive = selectActiveFestivalDefinition(candidates, NY_MIDNIGHT_MS);
  assert.equal(pickedLive?.entry.definition.id, NEW_YEAR_FESTIVAL_ID);
  assert.equal(pickedLive?.phase, 'live');

  // Force ON activates NYE even before Dec 31 18:00
  const forcedOn = selectActiveFestivalDefinition(
    [{ definition: NEW_YEAR_DEFINITION }],
    NY_LIVE_START_MS - 48 * 3600 * 1000,
    { overrideByFestivalId: { [NEW_YEAR_FESTIVAL_ID]: 'force_on' } }
  );
  assert.equal(forcedOn?.entry.definition.id, NEW_YEAR_FESTIVAL_ID);
  assert.equal(forcedOn?.phase, 'live');

  // Force OFF suppresses NYE even at midnight
  const forcedOff = selectActiveFestivalDefinition(
    [{ definition: NEW_YEAR_DEFINITION }],
    NY_MIDNIGHT_MS,
    { overrideByFestivalId: { [NEW_YEAR_FESTIVAL_ID]: 'force_off' } }
  );
  assert.equal(forcedOff, null);
});

test('3-Act Fireworks Show Timeline (00:00–00:30) and Virtual Countdown Test Anchors', () => {
  const pre = computeNewYearShowState(NY_MIDNIGHT_MS - 60_000, DEFAULT_NEW_YEAR_CONTROL_STATE);
  assert.equal(pre.phase, 'pre_party');
  assert.equal(pre.isFireworksActive, false);

  const cd5 = computeNewYearShowState(NY_MIDNIGHT_MS - 4_200, DEFAULT_NEW_YEAR_CONTROL_STATE);
  assert.equal(cd5.phase, 'countdown_10s');
  assert.equal(cd5.countdownSec, 5);
  assert.equal(cd5.isFireworksActive, false);

  const act1 = computeNewYearShowState(NY_MIDNIGHT_MS + 60_000, DEFAULT_NEW_YEAR_CONTROL_STATE);
  assert.equal(act1.phase, 'act1_opening');
  assert.equal(act1.isFireworksActive, true);

  const act2 = computeNewYearShowState(NY_MIDNIGHT_MS + 10 * 60_000, DEFAULT_NEW_YEAR_CONTROL_STATE);
  assert.equal(act2.phase, 'act2_variety');
  assert.equal(act2.isFireworksActive, true);

  const act3 = computeNewYearShowState(NY_MIDNIGHT_MS + 27 * 60_000, DEFAULT_NEW_YEAR_CONTROL_STATE);
  assert.equal(act3.phase, 'act3_finale');
  assert.equal(act3.isFireworksActive, true);

  const post = computeNewYearShowState(NY_FIREWORKS_END_MS + 1_000, DEFAULT_NEW_YEAR_CONTROL_STATE);
  assert.equal(post.phase, 'post_show');
  assert.equal(post.isFireworksActive, false);

  // Admin Test: Countdown T-10s anchor
  const anchor = 1_700_000_000_000;
  const vCountdown = computeNewYearShowState(anchor + 5_000, {
    showOverride: 'countdown_10s',
    showOverrideAnchorMs: anchor,
  });
  assert.equal(vCountdown.phase, 'countdown_10s');
  assert.equal(vCountdown.countdownSec, 6);
  assert.equal(vCountdown.isVirtualTest, true);

  const vAfterZero = computeNewYearShowState(anchor + 15_000, {
    showOverride: 'countdown_10s',
    showOverrideAnchorMs: anchor,
  });
  assert.equal(vAfterZero.phase, 'act1_opening');
  assert.equal(vAfterZero.isFireworksActive, true);
});

test('Wish Sanitization, YouTube ID Parser, and 6-Seat Swing / Picnic / Table Seating', () => {
  const clean = sanitizeNewYearWishText('  <script>สวัสดีปีใหม่ 2570 รวย ๆ เฮง ๆ ยาวมากกกกกก</script>  ');
  assert.ok(clean.length <= NY_WISH_MAX_LENGTH);
  assert.ok(!clean.includes('<') && !clean.includes('>'));

  const payload = sanitizeNewYearWishPayload({
    userId: 7,
    userName: 'Phat',
    wishText: 'เอวเอส 2027!',
    fireworkStyle: 'willow',
    colorHex: '#F472B6',
  });
  assert.equal(payload.uid, 7);
  assert.equal(payload.fireworkStyle, 'willow');
  assert.equal(payload.colorHex, '#F472B6');

  assert.equal(parseYoutubeVideoId('3Uo0JAUWijM'), '3Uo0JAUWijM');
  assert.equal(parseYoutubeVideoId('https://www.youtube.com/watch?v=95s3Y8nVMV4&t=12s'), '95s3Y8nVMV4');
  assert.equal(parseYoutubeVideoId('https://youtu.be/aAkMkVFwAoo?si=abc'), 'aAkMkVFwAoo');
  assert.equal(parseYoutubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(parseYoutubeVideoId('not-a-valid-url'), '');

  // Verify 6 swing seats + 15 picnic seats + 4 grape table seats
  const swingSeats = CLOUD_SEATS.filter((s) => s.group === 'swing');
  assert.equal(swingSeats.length, 6);
  const occupied = new Set(swingSeats.slice(0, 5).map((s) => s.seatId));
  const lastFree = pickAvailableCloudSeat('swing', occupied);
  assert.equal(lastFree?.seatId, 'swing_5');
  occupied.add('swing_5');
  assert.equal(pickAvailableCloudSeat('swing', occupied), null);

  assert.equal(FIRECRACKER_TYPES.length, 5);
  assert.equal(FIREWORK_STYLES.length, 6);
  assert.equal(FIREWORK_ANIMALS.length, 7);
});

test('Turso DB Schema & /api/festivals/new_year GET/POST (wishes + admin_control + serverNowMs)', async () => {
  const db = createClient({ url: ':memory:' });
  await ensureNewYearSchema(db, async (sql) => {
    await db.execute(sql);
  });

  // Initial GET
  const get1 = await handleGetNewYear(db);
  assert.equal(get1.status, 200);
  const d1 = await get1.json();
  assert.equal(d1.ok, true);
  assert.ok(typeof d1.serverNowMs === 'number' && d1.serverNowMs > 0);
  assert.equal(d1.control.worldOverride, 'auto');
  assert.equal(d1.wishes.length, 0);

  // Submit Wish
  const postWish = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'submit_wish',
        userId: 12,
        userName: 'Wasin',
        userEmoji: '🔥',
        wishText: 'สวัสดีปีใหม่ 2570!',
        fireworkStyle: 'ring',
        colorHex: '#38BDF8',
      }),
    }),
    db
  );
  assert.equal(postWish.status, 200);
  const wData = await postWish.json();
  assert.equal(wData.ok, true);
  assert.equal(wData.wish.wishText, 'สวัสดีปีใหม่ 2570!');

  // Admin Control update (Force NYE + Countdown 10s + Dual Live YouTube DJ slots)
  const postAdmin = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_control',
        worldOverride: 'force_on',
        showOverride: 'countdown_10s',
        islandYoutubeId: 'https://youtu.be/v6qtCmCNbbM',
        concertYoutubeId: 'https://youtu.be/95s3Y8nVMV4',
        midnightYoutubeId: 'https://www.youtube.com/watch?v=WYqY4xiDvUY&list=RDWYqY4xiDvUY&start_radio=1',
      }),
    }),
    db
  );
  assert.equal(postAdmin.status, 200);
  const aData = await postAdmin.json();
  assert.equal(aData.ok, true);
  assert.equal(aData.control.worldOverride, 'force_on');
  assert.equal(aData.control.showOverride, 'countdown_10s');
  assert.ok(aData.control.showOverrideAnchorMs > 0);
  assert.equal(aData.control.islandYoutubeId, 'v6qtCmCNbbM');
  assert.equal(aData.control.concertYoutubeId, '95s3Y8nVMV4');
  assert.equal(aData.control.midnightYoutubeId, 'WYqY4xiDvUY');

  // Invalid YouTube URL returns 400
  const badDj = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_control',
        concertYoutubeId: 'invalid-yt-string',
      }),
    }),
    db
  );
  assert.equal(badDj.status, 400);

  // Subsequent GET reflects persisted state
  const get2 = await handleGetNewYear(db);
  const d2 = await get2.json();
  assert.equal(d2.wishes.length, 1);
  assert.equal(d2.control.worldOverride, 'force_on');
  assert.equal(d2.control.concertYoutubeId, '95s3Y8nVMV4');

  const cleanCtrl = sanitizeNewYearControlState(d2.control);
  assert.equal(cleanCtrl.concertYoutubeId, '95s3Y8nVMV4');

  // Admin sets Stage-Side YouTube Live Countdown video (supports youtube.com/live/...)
  const setLiveRes = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_control',
        liveYoutubeId: 'https://www.youtube.com/live/jfKfPfyJRdk?si=test123',
        liveYoutubeTitle: 'CentralWorld Countdown 2027',
      }),
    }),
    db
  );
  assert.equal(setLiveRes.status, 200);
  const setLiveJson = await setLiveRes.json();
  assert.equal(setLiveJson.control.liveYoutubeId, 'jfKfPfyJRdk');
  assert.equal(setLiveJson.control.liveYoutubeTitle, 'CentralWorld Countdown 2027');

  const badLiveRes = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_control',
        liveYoutubeId: 'not-a-valid-live-url',
      }),
    }),
    db
  );
  assert.equal(badLiveRes.status, 400);

  const get3 = await handleGetNewYear(db);
  const d3 = await get3.json();
  assert.equal(d3.control.liveYoutubeId, 'jfKfPfyJRdk');
  assert.equal(d3.control.liveYoutubeTitle, 'CentralWorld Countdown 2027');
});

test('Special Calico Cat firework_rocket action validation & 4-stage 3D FX lifecycle', () => {
  assert.equal(isValidSpecialCatForcedAction('firework_rocket'), true);
  assert.equal(getSpecialCatForcedActionDurationMs('firework_rocket'), 9_000);
  const st = sanitizeSpecialCatPuppetState({
    forcedAction: 'firework_rocket',
    forcedActionUntil: 9999999999999,
  });
  assert.equal(st.forcedAction, 'firework_rocket');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
  camera.position.set(0, 6, 20);
  const fx = createCalicoFireworkFx(scene);

  assert.equal(fx.isActive(), false);
  fx.trigger({ x: 2, y: 0.2, z: 3 });
  assert.equal(fx.isActive(), true);

  const stagesSeen = new Set();
  let landed = false;
  for (let i = 0; i < 200; i++) {
    const res = fx.update(0.05, camera, { x: 4, y: 0.2, z: 4 });
    stagesSeen.add(res.stage);
    if (res.landedThisFrame) {
      landed = true;
      break;
    }
  }
  assert.ok(stagesSeen.has('charge'));
  assert.ok(stagesSeen.has('ascent'));
  assert.ok(stagesSeen.has('burst'));
  assert.ok(stagesSeen.has('parachute'));
  assert.equal(landed, true);
  assert.equal(fx.isActive(), false);
  fx.dispose();
});

test('Headless Three.js Cloud Platform, Aurora Sky, Fireworks (7 Animals), and Firecrackers build & dispose cleanly', () => {
  const scene = new THREE.Scene();
  const sky = createNewYearCloudNightSky({
    scene,
    islandCenterX: 0,
    islandW: 164,
    islandD: 112,
    qualityTier: 'medium',
    starCount: 120,
    initialVisible: true,
  });
  sky.update(1.5, true);

  const platform = buildCloudPlatform3D('medium');
  platform.boostSwing(0.25);
  const showAct2 = computeNewYearShowState(NY_MIDNIGHT_MS + 8 * 60_000);
  platform.update(0.016, 4.2, showAct2, {
    liveYoutubeId: 'jfKfPfyJRdk',
    liveYoutubeTitle: 'CentralWorld Live Countdown 2027',
  });
  assert.ok(
    platform.group.getObjectByName('ny-live-countdown-screen'),
    'Expected 3D floating stage-side live screen in Cloud Platform'
  );
  const seatPos = platform.getSwingSeatWorldPos(2);
  assert.ok(Number.isFinite(seatPos.x) && Number.isFinite(seatPos.y) && Number.isFinite(seatPos.z));
  assert.ok(platform.walkableTargets.length >= 1);

  for (const animal of FIREWORK_ANIMALS) {
    const pts = buildAnimalFireworkPattern(animal.id);
    assert.ok(pts.length >= 40, `Expected rich point pattern for ${animal.id}`);
  }

  const fw = createNewYearFireworksController('medium');
  fw.spawnPlayerFirework({ styleId: 'willow', colorHex: '#FBBF24' });
  fw.spawnPlayerFirework({ animalId: 'calico_cat', senderName: 'Phat' });
  fw.spawnPlayerFirework({ wishText: 'สวัสดีปีใหม่ 2570!', senderName: 'Wasin' });
  for (let i = 0; i < 60; i++) {
    fw.update(0.03, showAct2, [], false);
  }

  const fc = createFirecrackersController('medium');
  let popCount = 0;
  fc.spawn({ type: 'pop_snap', fromX: 0, fromZ: 0, dirX: 1, dirZ: 0, allowAudio: false });
  fc.spawn({ type: 'spinner', fromX: 2, fromZ: 2, dirX: 0, dirZ: -1, allowAudio: false });
  fc.spawn({ type: 'fountain', fromX: -2, fromZ: 1, dirX: 0, dirZ: -1, allowAudio: false });
  fc.spawn({ type: 'string_cracker', fromX: 3, fromZ: 0, dirX: 1, dirZ: 0, allowAudio: false });
  for (let i = 0; i < 80; i++) {
    fc.update(0.03, () => {
      popCount++;
    });
  }
  assert.ok(popCount >= 1, 'Expected garlic pop-snap firecracker to detonate on ground');

  fc.dispose();
  fw.dispose();
  platform.dispose();
  scene.remove(sky.group);
});

test('Anti-Overlap Regression: Festival held props hide permanent right-hand gear, seated poses hide groundPropGroup & use X-axis sit, and rituals restore drinks', async () => {
  const { createAvatarPropsManager } = await import('../festivals/new-year/avatarProps3d.ts');
  const { createNewYearSceneController } = await import('../festivals/new-year/sceneController.ts');

  // 1. Permanent weapon/food child on armRightBone gets hidden when holding Beer, then restored when dropped
  const rootGroup = new THREE.Group();
  const bounceGroup = new THREE.Group();
  const armRightBone = new THREE.Group();
  const armLeftBone = new THREE.Group();
  const legLeftBone = new THREE.Group();
  const legRightBone = new THREE.Group();
  const torsoBone = new THREE.Group();
  const headBone = new THREE.Group();
  const groundPropGroup = new THREE.Group();
  groundPropGroup.visible = true;

  const permanentWeaponHolder = new THREE.Group();
  permanentWeaponHolder.name = 'propHolderR';
  permanentWeaponHolder.visible = true;
  armRightBone.add(permanentWeaponHolder);
  rootGroup.add(bounceGroup, groundPropGroup);

  const avatars = new Map([
    [
      42,
      {
        id: 42,
        name: 'Tester',
        emoji: '🐱',
        rootGroup,
        targetPos: new THREE.Vector3(),
        bounceGroup,
        groundPropGroup,
        isChibiAnimalGlb: false,
        rpgBones: {
          torsoBone,
          headBone,
          armLeftBone,
          armRightBone,
          legLeftBone,
          legRightBone,
        },
      },
    ],
  ]);

  const propsMgr = createAvatarPropsManager();
  propsMgr.setProp(42, 'beer', 60_000);
  propsMgr.update(1.0, Date.now(), avatars);
  assert.equal(permanentWeaponHolder.visible, false, 'Permanent weapon must hide while holding beer');
  assert.equal(groundPropGroup.visible, false, 'Ground yoga/shabu prop must hide while holding beer');
  assert.equal(propsMgr.hasActiveHeldProp(42), true);

  propsMgr.setProp(42, '', 0);
  propsMgr.update(1.5, Date.now(), avatars);
  assert.equal(permanentWeaponHolder.visible, true, 'Permanent weapon must restore after dropping beer');
  propsMgr.dispose();

  // 2. Scene controller: sitting on swing hides groundPropGroup & bends legs forward on X-axis (NOT sideways Z),
  //    and starting/cancelling grape ritual while holding beer restores beer!
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
  const ctrl = createNewYearSceneController({
    scene,
    labelsContainer: null,
    qualityTier: 'lite',
    islandCenterX: 0,
    islandW: 164,
    islandD: 112,
    showToast: () => {},
    onFocusItem: () => {},
  });

  const stepFrame = (elapsed) =>
    ctrl.update({
      elapsed,
      delta: 0.016,
      nowPerfMs: elapsed * 1000,
      nowWallMs: Date.now(),
      serverNowMs: Date.now(),
      isVisible: true,
      viewerUserId: 42,
      localUserId: 42,
      localPlayerPos: { x: 0, y: 0.2, z: 19 },
      avatars,
      items: [],
      itemsSig: '0',
      focusedItemId: null,
      focusedUntilPerfMs: 0,
      camera,
      viewportWidth: 1280,
      viewportHeight: 720,
    });

  stepFrame(0.1);
  ctrl.handleCommand('grab_drink', { drinkId: 'beer' });
  ctrl.handleCommand('sit_group', { group: 'swing' });
  groundPropGroup.visible = true;
  stepFrame(0.2);

  assert.equal(ctrl.isPlayerMovementLocked(42), true);
  assert.equal(ctrl.shouldSuppressIdleActivity(42), true);
  assert.equal(groundPropGroup.visible, false, 'Seated swing must hide groundPropGroup');
  assert.ok(legLeftBone.rotation.x < -0.9, 'Legs should bend forward on X-axis while sitting');
  assert.equal(legLeftBone.rotation.z, 0, 'Legs must NOT split sideways on Z-axis while sitting');

  // Start 12-grape ritual while holding beer, then cancel -> beer restores & stands up!
  ctrl.handleCommand('superstition_start', { kind: 'grapes_12' });
  stepFrame(0.3);
  ctrl.handleCommand('superstition_cancel');
  stepFrame(0.4);

  assert.equal(ctrl.isPlayerMovementLocked(42), false);
  const hello = ctrl.getHelloReplyPayload();
  assert.equal(hello?.p, 'beer', 'Previous held beer must restore after cancelling ritual');
  assert.equal(hello?.s, undefined, 'Seat must clear after cancelling under-table ritual');

  ctrl.dispose();
});

test('New Year 360° Surround Fireworks, Overhead Zenith, 3D Flash Lights & Double Burst', () => {
  // 1. Sector sampler covers all 4 compass quadrants & Zenith overhead
  const quadrants = new Set();
  for (let s = 0; s < 4; s++) {
    const p = sampleFirework360Position(() => 0.5, { sectorIndex: s, sectorCount: 4 });
    quadrants.add(`${p.x >= 0 ? '+' : '-'}${p.z >= 0 ? '+' : '-'}`);
    assert.equal(p.isZenith, false);
  }
  assert.ok(quadrants.size >= 3, `Expected multi-quadrant 360° spread, got ${[...quadrants]}`);

  const zenith = sampleFirework360Position(() => 0.5, { forceZenith: true });
  assert.equal(zenith.isZenith, true);
  assert.ok(zenith.targetY >= 37, `Expected zenith height >= 37, got ${zenith.targetY}`);

  // 2. Act 1 opening launches 360° compass ring + overhead zenith, triggers 3D flash + halos + double bursts
  const fw = createNewYearFireworksController('high');
  let sawFlash = false;
  let sawHalo = false;
  let sawSubBurst = false;
  let sawZenithBurst = false;

  for (let step = 0; step < 60; step++) {
    const t = step * 0.05;
    fw.update(
      0.05,
      {
        phase: 'act1_opening',
        isFireworksActive: true,
        countdownSec: 0,
        showElapsedSec: t,
        showRemainingSec: 1800 - t,
        isVirtualTest: false,
      },
      [],
      false
    );
    const st = fw.getDebugStats();
    if (st.peakFlashIntensity > 5) sawFlash = true;
    if (st.activeHalos > 0) sawHalo = true;
    if (st.pendingSubBursts > 0) sawSubBurst = true;
    if (st.recentBurstCoords.some((c) => c.isZenith)) sawZenithBurst = true;
  }

  const finalStats = fw.getDebugStats();
  const hasSouthOrEastOrWest = finalStats.recentBurstCoords.some((c) => c.z > 0 || Math.abs(c.x) > 25);
  assert.equal(hasSouthOrEastOrWest, true, 'Fireworks must burst in 360° directions, not only North (-Z)');
  assert.equal(sawFlash, true, 'Detonations must trigger pooled 3D PointLight flash illumination');
  assert.equal(sawHalo, true, 'Detonations must spawn additive Burst Glow Halos');
  assert.equal(sawSubBurst, true, 'Hero/Giant shells must schedule Double-Burst sub-explosions');
  assert.equal(sawZenithBurst, true, 'Act 1 opening must fire an overhead Zenith firework');

  fw.dispose();
  assert.equal(fw.getDebugStats().activeParticles, 0);
  assert.equal(fw.getDebugStats().activeHalos, 0);
  assert.equal(fw.getDebugStats().peakFlashIntensity, 0);
});

test('Hybrid Stage-Side CSS3D Live Screen: back-face & distance culling, stage3d vs pip toggle, and clean disposal', async () => {
  const {
    computeStageLiveScreenVisibility,
    createStageLiveCss3dController,
  } = await import('@/engine/scene/stage_live_css3d');

  // 1. Pure geometric front-face vs back-face & distance culling
  const screenPos = { x: 12.2, y: 4.4, z: -14.8 };
  const screenRotY = -0.38;

  // Camera standing in front of stage (center dance plaza facing North)
  const frontVis = computeStageLiveScreenVisibility({
    cameraPos: { x: 4, y: 5, z: 4 },
    screenPos,
    screenRotY,
    maxVisibleDistance: 90,
  });
  assert.equal(frontVis.isFrontVisible, true, 'Camera in front of stage must see 3D screen');

  // Camera standing BEHIND the 3D LED screen (far North)
  const backVis = computeStageLiveScreenVisibility({
    cameraPos: { x: 16, y: 5, z: -26 },
    screenPos,
    screenRotY,
    maxVisibleDistance: 90,
  });
  assert.equal(backVis.isFrontVisible, false, 'Camera behind 3D screen must cull video');

  // Camera too far away (> maxVisibleDistance)
  const farVis = computeStageLiveScreenVisibility({
    cameraPos: { x: 0, y: 40, z: 120 },
    screenPos,
    screenRotY,
    maxVisibleDistance: 90,
  });
  assert.equal(farVis.isFrontVisible, false, 'Camera beyond max distance must cull video');

  // 2. Headless controller lifecycle: stage3d ON -> PiP OFF -> dispose
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
  camera.position.set(4, 6, 4);
  camera.lookAt(12.2, 4.4, -14.8);

  const cssCtrl = createStageLiveCss3dController({
    container: null,
    initialWidth: 1280,
    initialHeight: 720,
  });
  cssCtrl.syncConfig({
    videoId: 'jfKfPfyJRdk',
    title: 'Countdown 2027 Live',
    enabled3d: true,
    muted: true,
  });
  cssCtrl.update(camera, 1.2);
  assert.equal(cssCtrl.getDebugState().enabled3d, true);
  assert.equal(cssCtrl.getDebugState().isFrontVisible, true);

  // Move camera behind the screen -> auto-culls
  camera.position.set(16, 6, -28);
  cssCtrl.update(camera, 1.5);
  assert.equal(cssCtrl.getDebugState().isFrontVisible, false);

  // Switch to PiP mode (`enabled3d: false`) -> 3D screen turns off immediately
  camera.position.set(4, 6, 4);
  cssCtrl.syncConfig({
    videoId: 'jfKfPfyJRdk',
    title: 'Countdown 2027 Live',
    enabled3d: false,
    muted: false,
  });
  cssCtrl.update(camera, 2.0);
  assert.equal(cssCtrl.getDebugState().enabled3d, false);
  assert.equal(cssCtrl.getDebugState().isFrontVisible, false);

  cssCtrl.resize(1920, 1080);
  cssCtrl.dispose();
  assert.equal(cssCtrl.getDebugState().hasActiveIframe, false);
});

