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
  buildLiveEmbedUrl,
  buildLiveWatchUrl,
  computeNewYearShowState,
  parseFacebookLiveUrl,
  parseLiveStreamSource,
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
  assert.equal(d3.control.liveScreens[0].videoId, 'jfKfPfyJRdk');
  assert.equal(d3.control.liveScreens[0].title, 'CentralWorld Countdown 2027');

  // Admin sets all 8 independent 4×2 Curved Left-Arc slots (mixed YouTube Live + Facebook Live!)
  const set8Res = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_control',
        liveScreens: [
          { slot: 0, videoId: 'https://www.youtube.com/live/jfKfPfyJRdk', title: 'CentralWorld YT' },
          { slot: 1, videoId: 'https://youtu.be/3Uo0JAUWijM', title: 'ICONSIAM YT' },
          { slot: 2, videoId: 'https://www.youtube.com/watch?v=WYqY4xiDvUY', title: 'Asiatique YT' },
          { slot: 3, videoId: '95s3Y8nVMV4', title: 'Tokyo YT' },
          {
            slot: 4,
            videoId: 'https://www.facebook.com/centralworld/videos/123456789012345/',
            title: 'CentralWorld FB',
          },
          {
            slot: 5,
            videoId: 'https://www.facebook.com/watch/live/?v=987654321098',
            title: 'ICONSIAM FB',
          },
          {
            slot: 6,
            videoId: 'https://m.facebook.com/asiatique/videos/555666777888/',
            title: 'Asiatique FB',
          },
          { slot: 7, videoId: 'https://www.youtube.com/shorts/dQw4w9WgXcQ', title: 'Bonus YT' },
        ],
      }),
    }),
    db
  );
  assert.equal(set8Res.status, 200);
  const set8Json = await set8Res.json();
  assert.equal(set8Json.control.liveScreens.length, 8);
  assert.equal(set8Json.control.liveScreens[0].provider, 'youtube');
  assert.equal(set8Json.control.liveScreens[0].videoId, 'jfKfPfyJRdk');
  assert.equal(set8Json.control.liveScreens[4].provider, 'facebook');
  assert.equal(
    set8Json.control.liveScreens[4].videoId,
    'https://www.facebook.com/centralworld/videos/123456789012345/'
  );
  assert.equal(set8Json.control.liveScreens[5].provider, 'facebook');
  assert.equal(
    set8Json.control.liveScreens[5].videoId,
    'https://www.facebook.com/watch/live/?v=987654321098'
  );
  assert.equal(set8Json.control.liveScreens[6].provider, 'facebook');
  assert.equal(
    set8Json.control.liveScreens[6].videoId,
    'https://www.facebook.com/asiatique/videos/555666777888/'
  );
  assert.equal(set8Json.control.liveScreens[7].videoId, 'dQw4w9WgXcQ');
  assert.equal(set8Json.control.liveYoutubeId, 'jfKfPfyJRdk');

  // Partial update: stop Slot 5 only -> other 7 slots remain live!
  const stopSlot5Res = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_control',
        liveScreens: [{ slot: 5, videoId: '', title: '' }],
      }),
    }),
    db
  );
  assert.equal(stopSlot5Res.status, 200);
  const stopSlot5Json = await stopSlot5Res.json();
  assert.equal(stopSlot5Json.control.liveScreens[5].videoId, '');
  assert.equal(stopSlot5Json.control.liveScreens[4].provider, 'facebook');
  assert.equal(stopSlot5Json.control.liveScreens[7].videoId, 'dQw4w9WgXcQ');

  // Invalid URL in Slot 7 & out-of-range slot 8 both return 400
  const badSlotRes = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_control',
        liveScreens: [{ slot: 7, videoId: 'http://evil.example.com/videos/1234567', title: 'Bad' }],
      }),
    }),
    db
  );
  assert.equal(badSlotRes.status, 400);

  const outOfRangeRes = await handlePostNewYear(
    new Request('http://localhost/api/festivals/new_year', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'admin_control',
        liveScreens: [{ slot: 8, videoId: 'jfKfPfyJRdk', title: 'Overflow' }],
      }),
    }),
    db
  );
  assert.equal(outOfRangeRes.status, 400);

  // Subsequent GET confirms Turso persistence of 8-slot YT + FB live_screens_json
  const get4 = await handleGetNewYear(db);
  const d4 = await get4.json();
  assert.equal(d4.control.liveScreens.length, 8);
  assert.equal(d4.control.liveScreens[0].videoId, 'jfKfPfyJRdk');
  assert.equal(d4.control.liveScreens[4].provider, 'facebook');
  assert.equal(d4.control.liveScreens[5].videoId, '');
  assert.equal(d4.control.liveScreens[7].videoId, 'dQw4w9WgXcQ');
});

test('Unified Live Stream Parser & Embed Builder (YouTube Live + Public Facebook Live security checks)', () => {
  // Valid YouTube
  const yt = parseLiveStreamSource('https://www.youtube.com/live/jfKfPfyJRdk?si=abc');
  assert.deepEqual(yt, { provider: 'youtube', videoId: 'jfKfPfyJRdk' });
  assert.ok(
    buildLiveEmbedUrl({ provider: 'youtube', videoId: 'jfKfPfyJRdk', muted: true }).includes(
      'https://www.youtube.com/embed/jfKfPfyJRdk'
    )
  );
  assert.equal(
    buildLiveWatchUrl({ provider: 'youtube', videoId: 'jfKfPfyJRdk' }),
    'https://www.youtube.com/watch?v=jfKfPfyJRdk'
  );

  // Valid Facebook Public Live / Video / Watch / Share / fb.watch
  assert.equal(
    parseFacebookLiveUrl('https://www.facebook.com/centralworld/videos/1234567890/?mibextid=abc'),
    'https://www.facebook.com/centralworld/videos/1234567890/'
  );
  assert.equal(
    parseFacebookLiveUrl('https://m.facebook.com/watch/live/?ref=search&v=9876543210'),
    'https://www.facebook.com/watch/live/?v=9876543210'
  );
  assert.equal(
    parseFacebookLiveUrl('https://fb.watch/xYz_12345/'),
    'https://fb.watch/xYz_12345/'
  );
  assert.equal(
    parseFacebookLiveUrl('https://www.facebook.com/share/v/1AbCdEfGhI/'),
    'https://www.facebook.com/share/v/1AbCdEfGhI/'
  );

  const fbEmbed = buildLiveEmbedUrl({
    provider: 'facebook',
    videoId: 'https://www.facebook.com/centralworld/videos/1234567890/',
    muted: false,
  });
  assert.ok(fbEmbed.startsWith('https://www.facebook.com/plugins/video.php?href='));
  assert.ok(fbEmbed.includes('mute=0'));

  // Reject non-HTTPS, non-Facebook domains, recursive plugin URLs, and credentials
  assert.equal(parseFacebookLiveUrl('http://www.facebook.com/page/videos/123456789/'), '');
  assert.equal(parseFacebookLiveUrl('https://evil-facebook.com/page/videos/123456789/'), '');
  assert.equal(parseFacebookLiveUrl('https://www.facebook.com/plugins/video.php?href=x'), '');
  assert.equal(parseFacebookLiveUrl('https://user:pass@www.facebook.com/page/videos/123456/'), '');
  assert.equal(parseLiveStreamSource('javascript:alert(1)'), null);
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

  // Standby mode (all 8 slots empty): only Slot 0 is visible
  platform.update(0.016, 4.0, showAct2, { liveScreens: [] });
  const screenObjs = [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
    platform.group.getObjectByName(`ny-live-screen-${i}`)
  );
  for (let i = 0; i < 8; i++) {
    assert.ok(screenObjs[i], `Expected 3D 4×2 curved-arc live screen slot ${i}`);
    assert.ok(screenObjs[i].position.x < 0, `Slot ${i} must sit on left curved arc of stage`);
    const r = Math.hypot(screenObjs[i].position.x, screenObjs[i].position.z);
    assert.ok(r < 26, `Slot ${i} radius (${r.toFixed(1)}) must stay safely inside 34u cloud deck`);
  }
  // Horizontal non-overlap across each 4-column row
  for (const rowStart of [0, 4]) {
    for (let c = 0; c < 3; c++) {
      const chord = screenObjs[rowStart + c].position.distanceTo(
        screenObjs[rowStart + c + 1].position
      );
      assert.ok(
        chord >= 6.8,
        `Adjacent screens ${rowStart + c}-${rowStart + c + 1} must not overlap (chord=${chord.toFixed(2)})`
      );
    }
  }
  // Vertical non-overlap between bottom row (0..3) and top row (4..7)
  for (let c = 0; c < 4; c++) {
    const dy = screenObjs[c + 4].position.y - screenObjs[c].position.y;
    assert.ok(dy >= 4.2, `Column ${c} vertical separation must be >= 4.2u (got ${dy.toFixed(2)})`);
  }
  assert.equal(screenObjs[0].visible, true, 'Standby mode shows Slot 0');
  for (let i = 1; i < 8; i++) {
    assert.equal(screenObjs[i].visible, false, `Standby mode hides Slot ${i}`);
  }

  // Active mode (mixed YT + FB across bottom & top rows: Slots 0, 2, 5, 7)
  platform.update(0.016, 4.2, showAct2, {
    liveScreens: [
      { slot: 0, provider: 'youtube', videoId: 'jfKfPfyJRdk', title: 'CentralWorld' },
      { slot: 2, provider: 'youtube', videoId: 'WYqY4xiDvUY', title: 'Asiatique' },
      {
        slot: 5,
        provider: 'facebook',
        videoId: 'https://www.facebook.com/centralworld/videos/1234567890/',
        title: 'FB Top',
      },
      { slot: 7, provider: 'youtube', videoId: '95s3Y8nVMV4', title: 'Tokyo Top' },
    ],
    activeLiveSlot: 5,
  });
  assert.equal(screenObjs[0].visible, true);
  assert.equal(screenObjs[1].visible, false);
  assert.equal(screenObjs[2].visible, true);
  assert.equal(screenObjs[3].visible, false);
  assert.equal(screenObjs[4].visible, false);
  assert.equal(screenObjs[5].visible, true);
  assert.equal(screenObjs[6].visible, false);
  assert.equal(screenObjs[7].visible, true);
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

test('Hybrid 8-Screen 4×2 Curved-Arc CSS3D Pool (YT + FB): all / active_row / single modes, single-channel mute, back-face culling, and disposal', async () => {
  const {
    computeStageLiveScreenVisibility,
    createStageLiveCss3dController,
  } = await import('@/engine/scene/stage_live_css3d');

  // 1. Pure geometric front-face vs back-face & distance culling for Slot 0 on left arc
  const screenPos = { x: -11.4, y: 4.6, z: -16.8 };
  const screenRotY = 0.52;

  const frontVis = computeStageLiveScreenVisibility({
    cameraPos: { x: 0, y: 5, z: 0 },
    screenPos,
    screenRotY,
    maxVisibleDistance: 95,
  });
  assert.equal(frontVis.isFrontVisible, true, 'Camera in central plaza must see curved left-arc screen');

  const backVis = computeStageLiveScreenVisibility({
    cameraPos: { x: -24, y: 5, z: -30 },
    screenPos,
    screenRotY,
    maxVisibleDistance: 95,
  });
  assert.equal(backVis.isFrontVisible, false, 'Camera behind 3D screen must cull video');

  const farVis = computeStageLiveScreenVisibility({
    cameraPos: { x: 0, y: 40, z: 120 },
    screenPos,
    screenRotY,
    maxVisibleDistance: 95,
  });
  assert.equal(farVis.isFrontVisible, false, 'Camera beyond max distance must cull video');

  // 2. Headless 8-screen 4×2 pool lifecycle (mixed YouTube + Facebook Live!)
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 300);
  camera.position.set(2, 6, 2);
  camera.lookAt(-17, 6.8, -10);

  const eightScreens = [
    { slot: 0, provider: 'youtube', videoId: 'jfKfPfyJRdk', title: 'CentralWorld YT' },
    { slot: 1, provider: 'youtube', videoId: '3Uo0JAUWijM', title: 'ICONSIAM YT' },
    { slot: 2, provider: 'youtube', videoId: 'WYqY4xiDvUY', title: 'Asiatique YT' },
    { slot: 3, provider: 'youtube', videoId: '95s3Y8nVMV4', title: 'Tokyo YT' },
    {
      slot: 4,
      provider: 'facebook',
      videoId: 'https://www.facebook.com/centralworld/videos/1234567890/',
      title: 'CentralWorld FB',
    },
    {
      slot: 5,
      provider: 'facebook',
      videoId: 'https://www.facebook.com/watch/live/?v=9876543210',
      title: 'ICONSIAM FB',
    },
    { slot: 6, provider: 'youtube', videoId: 'dQw4w9WgXcQ', title: 'Seoul YT' },
    { slot: 7, provider: 'youtube', videoId: '5qap5aO4i9A', title: 'Sydney YT' },
  ];

  const cssCtrl = createStageLiveCss3dController({
    container: null,
    initialWidth: 1280,
    initialHeight: 720,
  });

  // Mode A: 'all' (all 8 live simultaneously, activeSlot=5 Facebook unmuted, other 7 muted!)
  cssCtrl.syncConfig({
    screens: eightScreens,
    activeSlot: 5,
    enabled3d: true,
    muted: false,
    streamMode: 'all',
  });
  cssCtrl.update(camera, 1.2);
  const allState = cssCtrl.getDebugState();
  assert.equal(allState.enabled3d, true);
  assert.equal(allState.activeScreenCount, 8);
  assert.equal(allState.activeSlot, 5);
  assert.equal(allState.activeRow, 1);
  assert.equal(allState.provider, 'facebook');
  assert.equal(allState.streamMode, 'all');
  assert.equal(allState.slots.length, 8);
  assert.equal(allState.slots.every((s) => s.isWantedIframe), true, 'All mode mounts all 8 slots');
  assert.equal(allState.slots.every((s) => s.isFrontVisible), true, 'Central plaza sees all 8 4×2 screens');
  for (let i = 0; i < 8; i++) {
    assert.equal(
      allState.slots[i].isMuted,
      i !== 5,
      `Strict single-channel audio: only slot 5 unmuted (slot ${i})`
    );
  }

  // Mode B: 'active_row' (activeSlot=5 in Row 1 -> ONLY slots 4..7 wanted; slots 0..3 off!)
  cssCtrl.syncConfig({
    screens: eightScreens,
    activeSlot: 5,
    enabled3d: true,
    muted: false,
    streamMode: 'active_row',
  });
  cssCtrl.update(camera, 1.3);
  const row1State = cssCtrl.getDebugState();
  assert.equal(row1State.streamMode, 'active_row');
  assert.equal(row1State.activeRow, 1);
  for (let i = 0; i < 4; i++) assert.equal(row1State.slots[i].isWantedIframe, false);
  for (let i = 4; i < 8; i++) assert.equal(row1State.slots[i].isWantedIframe, true);

  // Switch activeSlot=1 (Row 0) in 'active_row' -> ONLY slots 0..3 wanted; slots 4..7 off!
  cssCtrl.syncConfig({
    screens: eightScreens,
    activeSlot: 1,
    enabled3d: true,
    muted: false,
    streamMode: 'active_row',
  });
  cssCtrl.update(camera, 1.4);
  const row0State = cssCtrl.getDebugState();
  assert.equal(row0State.activeRow, 0);
  for (let i = 0; i < 4; i++) assert.equal(row0State.slots[i].isWantedIframe, true);
  for (let i = 4; i < 8; i++) assert.equal(row0State.slots[i].isWantedIframe, false);

  // Mode C: 'single' (Eco 1-screen mode -> ONLY activeSlot=1 wanted!)
  cssCtrl.syncConfig({
    screens: eightScreens,
    activeSlot: 1,
    enabled3d: true,
    muted: false,
    streamMode: 'single',
  });
  cssCtrl.update(camera, 1.5);
  const singleState = cssCtrl.getDebugState();
  assert.equal(singleState.singleStreamEcoMode, true);
  for (let i = 0; i < 8; i++) {
    assert.equal(singleState.slots[i].isWantedIframe, i === 1);
  }

  // Move camera behind the West-NW rim -> active Slot 1 back-face culls cleanly
  camera.position.set(-34, 6, -24);
  cssCtrl.update(camera, 1.6);
  assert.equal(cssCtrl.getDebugState().isFrontVisible, false);

  // Switch to PiP mode (`enabled3d: false`) -> all 8 3D streams turn off immediately
  camera.position.set(2, 6, 2);
  cssCtrl.syncConfig({
    screens: eightScreens,
    activeSlot: 1,
    enabled3d: false,
    muted: false,
    streamMode: 'all',
  });
  cssCtrl.update(camera, 2.0);
  const pipState = cssCtrl.getDebugState();
  assert.equal(pipState.enabled3d, false);
  assert.equal(pipState.slots.every((s) => !s.isWantedIframe && !s.isFrontVisible), true);

  cssCtrl.resize(1920, 1080);
  cssCtrl.dispose();
  assert.equal(cssCtrl.getDebugState().hasActiveIframe, false);
});

