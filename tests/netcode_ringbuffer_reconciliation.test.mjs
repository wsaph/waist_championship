import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const {
  AdaptiveDelayController,
  BaseRoomController,
  ClientStateInterpolator,
  FootballStateInterpolator,
  InputHistoryBuffer,
  MAX_ADAPTIVE_INTERP_DELAY_MS,
  MIN_ADAPTIVE_INTERP_DELAY_MS,
  SnapshotRingBuffer,
  compareHostCandidates,
  packNetState,
  serializeFootballSnapshot,
  stepWithFixedSubsteps,
} = await import('@/network/realtime_sync');

const {
  GROUND_Y,
  createMatchState,
  EMPTY_PLAYER_INPUT,
} = await import('@/engine/physics/volleyball_2d_physics');
const {
  createInitialMatchState: createInitial3dVbState,
  stepLocalVolleyballPlayer,
} = await import('@/engine/physics/volleyball_3d_physics');
const { createInitialFootballMatchState, EMPTY_TEAM_INPUT } = await import(
  '@/engine/physics/soccer_3v3_physics'
);

function createFakeRoomSupabase() {
  const channels = [];
  const removedTopics = [];
  let removeAllCalls = 0;
  let disconnectCalls = 0;

  const sb = {
    getChannels: () => [...channels],
    channel: (topic, opts) => {
      const handlers = new Map();
      const sent = [];
      let presenceStateObj = {};
      let subCb = null;
      const ch = {
        topic: `realtime:${topic}`,
        opts,
        sent,
        on(type, filter, cb) {
          const key = `${type}:${filter?.event || '*'}`;
          if (!handlers.has(key)) handlers.set(key, []);
          handlers.get(key).push(cb);
          return ch;
        },
        emitLocal(type, event, data) {
          const list = handlers.get(`${type}:${event}`) || [];
          for (const cb of list) cb(data);
        },
        setPresenceState(next) {
          presenceStateObj = next;
        },
        presenceState() {
          return presenceStateObj;
        },
        async track(payload) {
          presenceStateObj[payload.clientId || 'self'] = [payload];
          return 'ok';
        },
        async untrack() {
          return 'ok';
        },
        send(msg) {
          sent.push(msg);
          return Promise.resolve('ok');
        },
        subscribe(cb) {
          subCb = cb;
          cb?.('SUBSCRIBED');
          return ch;
        },
        triggerStatus(status) {
          subCb?.(status);
        },
      };
      channels.push(ch);
      return ch;
    },
    removeChannel: async (ch) => {
      removedTopics.push(ch.topic);
      const idx = channels.indexOf(ch);
      if (idx >= 0) channels.splice(idx, 1);
      return 'ok';
    },
    removeAllChannels: async () => {
      removeAllCalls += 1;
      channels.length = 0;
      return [];
    },
    realtime: {
      disconnect: () => {
        disconnectCalls += 1;
      },
    },
    _stats: () => ({
      activeCount: channels.length,
      activeTopics: channels.map((c) => c.topic),
      removedTopics: [...removedTopics],
      removeAllCalls,
      disconnectCalls,
    }),
  };

  return sb;
}

test('AdaptiveDelayController keeps delay in 60-90ms under normal ping and clamps <= 150ms under extreme spikes', () => {
  const ctrl = new AdaptiveDelayController();
  assert.ok(
    ctrl.getDelayMs() >= MIN_ADAPTIVE_INTERP_DELAY_MS && ctrl.getDelayMs() <= 90,
    `Initial delay should be in [60, 90]ms, got ${ctrl.getDelayMs()}`
  );

  // Normal ~45ms ping with ~6ms jitter stays inside 60-90ms
  for (let i = 0; i < 15; i++) {
    ctrl.setNetworkMetrics({ rttMs: 45, jitterMs: 6 });
    ctrl.recordArrival(1000 + i * 50);
  }
  assert.ok(
    ctrl.getDelayMs() >= 60 && ctrl.getDelayMs() <= 90,
    `Normal network delay should stay in [60, 90]ms, got ${ctrl.getDelayMs()}`
  );

  // Extreme lag spike (900ms RTT, 400ms jitter) MUST be hard-clamped <= 150ms
  for (let i = 0; i < 40; i++) {
    ctrl.setNetworkMetrics({ rttMs: 900, jitterMs: 400 });
  }
  assert.ok(
    ctrl.getDelayMs() <= MAX_ADAPTIVE_INTERP_DELAY_MS,
    `Delay must never exceed ${MAX_ADAPTIVE_INTERP_DELAY_MS}ms, got ${ctrl.getDelayMs()}`
  );
  assert.ok(ctrl.getDelayMs() >= 145, `Expected delay to scale close to clamp under spike, got ${ctrl.getDelayMs()}`);
});

test('SnapshotRingBuffer retains up to 6 timestamped snapshots, brackets renderTime, and resets cleanly on Host Migration', () => {
  const ring = new SnapshotRingBuffer(6);

  // Push 8 snapshots 50ms apart -> buffer retains latest 6 (seq 3..8)
  for (let seq = 1; seq <= 8; seq++) {
    assert.equal(ring.push({ x: seq * 10 }, seq, seq * 50, 'host-A'), true);
  }
  assert.equal(ring.size(), 6);

  // Out-of-order stale packet from same host is rejected
  assert.equal(ring.push({ x: 999 }, 7, 410, 'host-A'), false);

  // At now = 400ms with ~72ms adaptive delay -> renderTime ≈ 328ms (between seq 6 @ 300ms and seq 7 @ 350ms)
  const bracket = ring.sampleBracket(400);
  assert.ok(bracket);
  assert.equal(bracket.from.seq, 6);
  assert.equal(bracket.to.seq, 7);
  assert.ok(bracket.alpha > 0 && bracket.alpha < 1);
  assert.equal(bracket.extrapolateMs, 0);

  // Mid-match Host Migration -> new host 'host-B' starts at seq = 1 -> accepted immediately and old ring cleared
  assert.equal(ring.push({ x: 777 }, 1, 460, 'host-B'), true);
  assert.equal(ring.size(), 1);
  const afterMig = ring.sampleBracket(500);
  assert.equal(afterMig?.latest.snap.x, 777);
});

test('InputHistoryBuffer caps at 60 entries and prunes acknowledged sequences <= ackSeq', () => {
  const buf = new InputHistoryBuffer(60);
  for (let i = 1; i <= 75; i++) {
    buf.push(i, { right: true }, 1 / 60, i * 16);
  }
  assert.equal(buf.size(), 60, 'InputHistoryBuffer must cap at 60 entries');

  buf.acknowledge(70);
  const pending = buf.getPending();
  assert.equal(pending.length, 5);
  assert.deepEqual(
    pending.map((e) => e.seq),
    [71, 72, 73, 74, 75]
  );
});

test('ClientStateInterpolator (Volleyball 2D) & FootballStateInterpolator (Soccer 3v3) perform ackSeq Input Replay & smooth reconciliation', () => {
  // 1) Volleyball 2D
  const vbMatch = createMatchState('1v1', {
    P1: { name: 'Host', skin: 'pikamouse', color: '#38bdf8', isBot: false },
    P3: { name: 'Guest', skin: 'bunny', color: '#f43f5e', isBot: false },
  });
  vbMatch.phase = 'playing';
  const vbInterp = new ClientStateInterpolator();
  vbInterp.setNetworkMetrics({ rttMs: 55, jitterMs: 8 });

  // Guest predicts moving right for seq 1, 2, 3
  const rightInput = { ...EMPTY_PLAYER_INPUT, right: true };
  vbInterp.recordLocalInput(1, rightInput, 1 / 60, 1000);
  vbInterp.recordLocalInput(2, rightInput, 1 / 60, 1016);
  vbInterp.recordLocalInput(3, rightInput, 1 / 60, 1032);
  assert.equal(vbInterp.getPendingInputCount(), 3);

  // Host sends snapshot acknowledging seq = 2 for P3
  const vbSnap = packNetState(vbMatch, 10, undefined, 'host-1', { P3: 2 });
  assert.equal(vbSnap.ackSeq?.P3, 2);
  assert.equal(vbInterp.pushSnapshot(vbSnap, 1040), true);

  vbInterp.applyInterpolated(vbMatch, 1048, 1 / 60, {
    slot: 'P3',
    input: rightInput,
    inputSeq: 4,
  });
  // seq 1 & 2 pruned by ackSeq=2 -> only seq 3 & 4 remain pending!
  assert.equal(vbInterp.getPendingInputCount(), 2);

  // 2) Soccer 3v3
  const fbMatch = createInitialFootballMatchState({
    blueCaptainName: 'HostB1',
    blueModelId: 'fox_hero',
    redCaptainName: 'GuestR1',
    redModelId: 'husky_hero',
  });
  fbMatch.phase = 'playing';
  const r1Player = fbMatch.players.find((p) => p.id === 'R1');
  if (r1Player) r1Player.isBot = false;
  const fbInterp = new FootballStateInterpolator();
  fbInterp.setNetworkMetrics({ rttMs: 64, jitterMs: 10 });

  const runRight = { ...EMPTY_TEAM_INPUT, moveX: 1 };
  fbInterp.recordLocalInput(10, runRight, 1 / 60, 2000);
  fbInterp.recordLocalInput(11, runRight, 1 / 60, 2016);
  fbInterp.recordLocalInput(12, runRight, 1 / 60, 2032);

  const fbSnap = serializeFootballSnapshot(fbMatch, 25, undefined, 'host-fb-1', { R1: 11 });
  assert.equal(fbSnap.ackSeq?.R1, 11);
  assert.equal(fbInterp.pushSnapshot(fbSnap, 2040), true);

  const sampled = fbInterp.sample(2050, {
    slot: 'R1',
    input: runRight,
    dt: 1 / 60,
    inputSeq: 13,
  });
  assert.ok(sampled);
  // seq 10 & 11 pruned by ackSeq=11 -> seq 12 & 13 remain pending!
  assert.equal(fbInterp.getPendingInputCount(), 2);
});

test('compareHostCandidates prioritizes !isHidden > Desktop > lowest Ping (25ms buckets) while staying backwards-compatible', () => {
  const hiddenDesktopLowPing = {
    clientId: 'c1',
    joinedAt: 100,
    isCreator: true,
    isHidden: true,
    isDesktop: true,
    pingMs: 12,
  };
  const visibleMobileHighPing = {
    clientId: 'c2',
    joinedAt: 200,
    isCreator: false,
    isHidden: false,
    isDesktop: false,
    pingMs: 150,
  };
  const visibleDesktopHighPing = {
    clientId: 'c3',
    joinedAt: 150,
    isCreator: true,
    isHidden: false,
    isDesktop: true,
    pingMs: 110,
  };
  const visibleDesktopLowPing = {
    clientId: 'c4',
    joinedAt: 300,
    isCreator: false,
    isHidden: false,
    isDesktop: true,
    pingMs: 28,
  };

  const ranked = [
    hiddenDesktopLowPing,
    visibleMobileHighPing,
    visibleDesktopHighPing,
    visibleDesktopLowPing,
  ].sort(compareHostCandidates);

  assert.deepEqual(
    ranked.map((r) => r.clientId),
    ['c4', 'c3', 'c2', 'c1']
  );

  // Legacy peers without isDesktop/pingMs still sort deterministically by isCreator -> joinedAt -> clientId
  const legacy = [
    { clientId: 'b', joinedAt: 20, isCreator: false },
    { clientId: 'a', joinedAt: 30, isCreator: true },
    { clientId: 'c', joinedAt: 10, isCreator: false },
  ].sort(compareHostCandidates);
  assert.deepEqual(
    legacy.map((r) => r.clientId),
    ['a', 'c', 'b']
  );
});

test('BaseRoomController manages Singleton channel, RTT Ping/Pong EWMA, Lightweight Heartbeat, Mid-match Sticky Host, 1.5s Auto Yield, and Watchdog Reconnect', async () => {
  const fakeSb = createFakeRoomSupabase();
  // Keep another channel open (e.g. waist-arena-live) to prove destroy() NEVER touches it
  fakeSb.channel('waist-arena-live');

  let matchRunning = false;
  const pingHistory = [];
  const heartbeats = [];
  const migrations = [];

  const ctrl = new BaseRoomController({
    roomCode: '4321',
    topic: 'test_room_4321',
    localBusMode: 'none',
    me: {
      clientId: 'host-pc',
      name: 'DesktopHost',
      joinedAt: 1000,
      isCreator: true,
      isDesktop: true,
      isHidden: false,
    },
    events: ['custom_move'],
    isMatchActive: () => matchRunning,
    getRoomStatus: () => (matchRunning ? 'playing' : 'waiting'),
    supabaseClientProvider: () => fakeSb,
    pingIntervalMs: 0,
    heartbeatIntervalMs: 0,
    onPingUpdate: (m) => pingHistory.push(m),
    onRoomHeartbeat: (hb) => heartbeats.push(hb),
    onHostMigrated: (newHost, prevHost) => migrations.push({ from: prevHost, to: newHost.clientId }),
  });

  ctrl.connect();
  // Instant synchronous self-presence!
  assert.equal(ctrl.getHostClientId(), 'host-pc');
  assert.equal(ctrl.getMembers().length, 1);

  await new Promise((r) => setTimeout(r, 15));
  const roomCh = fakeSb.getChannels().find((c) => c.topic === 'realtime:test_room_4321');
  assert.ok(roomCh, 'Room channel must be attached on shared Singleton SupabaseClient');

  // Second peer joins via peer_hello (Desktop with lower ping 20ms)
  roomCh.emitLocal('broadcast', 'peer_hello', {
    payload: {
      member: {
        clientId: 'guest-fast',
        name: 'FastGuest',
        joinedAt: 1500,
        isCreator: false,
        isDesktop: true,
        isHidden: false,
        pingMs: 20,
      },
      requestReply: true,
    },
  });

  // In waiting lobby, FastGuest (ping 20ms, bucket 0) beats DesktopHost (unmeasured ping, bucket 3)
  assert.equal(ctrl.getHostClientId(), 'guest-fast');

  // DesktopHost records fast RTT samples (~18ms) -> becomes bucket 0 & regains Host via isCreator tie-breaker!
  ctrl.recordRttSample(18);
  ctrl.recordRttSample(22);
  assert.ok(pingHistory.length >= 2);
  assert.equal(ctrl.getMetrics().quality, 'good');
  assert.equal(ctrl.getHostClientId(), 'host-pc');

  // Test real net_ping -> net_pong round-trip handling
  ctrl.sendPingProbe();
  const pingSent = [...roomCh.sent].reverse().find((m) => m.event === 'net_ping');
  assert.ok(pingSent, 'Expected net_ping broadcast');
  roomCh.emitLocal('broadcast', 'net_pong', {
    payload: {
      from: 'guest-fast',
      to: 'host-pc',
      id: pingSent.payload.id,
      sentAt: pingSent.payload.sentAt,
    },
  });
  assert.ok(ctrl.getMetrics().rttMs !== null);

  // Test lightweight heartbeat payload contains ONLY { roomCode, status, ts }
  matchRunning = true;
  ctrl.sendRoomHeartbeat();
  const hbSent = [...roomCh.sent].reverse().find((m) => m.event === 'room_hb');
  assert.ok(hbSent, 'Expected room_hb broadcast');
  assert.deepEqual(Object.keys(hbSent.payload).sort(), ['roomCode', 'status', 'ts']);
  assert.equal(hbSent.payload.roomCode, '4321');
  assert.equal(hbSent.payload.status, 'playing');

  // Mid-match stability: if current Host's ping spikes to 140ms while STILL visible, Host must NOT flip-flop mid-match!
  for (let i = 0; i < 10; i++) ctrl.recordRttSample(150);
  assert.equal(ctrl.getHostClientId(), 'host-pc', 'Host must stay sticky mid-match while visible');

  // Auto Host Yield (1.5s background hide): setting isHidden=true MUST migrate Host immediately to 'guest-fast'!
  ctrl.setLocalHiddenFlag(true);
  assert.equal(ctrl.getHostClientId(), 'guest-fast');
  assert.equal(migrations[migrations.length - 1]?.to, 'guest-fast');

  // Watchdog reconnect on CHANNEL_ERROR schedules retry (incrementing reconnectAttempts)
  roomCh.triggerStatus('CHANNEL_ERROR');
  assert.equal(ctrl.getReconnectAttempts(), 1);

  // Destroy cleans up ONLY test_room_4321 and leaves waist-arena-live untouched!
  ctrl.destroy();
  await new Promise((r) => setTimeout(r, 15));
  const stats = fakeSb._stats();
  assert.deepEqual(stats.activeTopics, ['realtime:waist-arena-live']);
  assert.equal(stats.removeAllCalls, 0);
  assert.equal(stats.disconnectCalls, 0);
});

test('Static Audit: All 6 mini-games use BaseRoomController, render RoomPingBadge, and keep src/network pure TypeScript', () => {
  // 1) Pure TypeScript check on src/network/base_room_controller.ts
  const baseCtrlSrc = fs.readFileSync(
    path.join(repoRoot, 'src/network/base_room_controller.ts'),
    'utf8'
  );
  assert.ok(!/from\s+['"]react['"]/.test(baseCtrlSrc), 'base_room_controller.ts must have ZERO React imports');
  assert.ok(/removeSharedChannel\s*\(/.test(baseCtrlSrc), 'base_room_controller.ts must call removeSharedChannel');
  assert.ok(!/\.removeAllChannels\s*\(/.test(baseCtrlSrc), 'base_room_controller.ts must never call removeAllChannels');
  assert.ok(!/\.realtime\.disconnect\s*\(/.test(baseCtrlSrc), 'base_room_controller.ts must never call realtime.disconnect');

  // 2) All 5 migrated game modals use BaseRoomController (no direct sb.channel() calls!) & render RoomPingBadge
  const migratedModals = [
    'games/volleyball/VolleyballModal.tsx',
    'games/sumo/SumoArenaModal.tsx',
    'games/taekwondo/TaekwondoPvpArena.tsx',
    'games/shabu/ShabuCoopModal.tsx',
    'games/casino/CasinoCardModal.tsx',
  ];
  for (const rel of migratedModals) {
    const code = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.ok(code.includes('new BaseRoomController'), `${rel} must use BaseRoomController`);
    assert.ok(code.includes('<RoomPingBadge'), `${rel} must render <RoomPingBadge /> in HUD`);
    assert.ok(!/\.channel\s*\(/.test(code), `${rel} must not call sb.channel(...) directly after BaseRoomController migration`);
    assert.ok(!/\.removeAllChannels\s*\(/.test(code), `${rel} must never call removeAllChannels()`);
  }

  // 3) Volleyball 2D & Soccer 3v3/Penalty controllers wrap BaseRoomController and render RoomPingBadge
  const rtSyncSrc = fs.readFileSync(path.join(repoRoot, 'src/network/realtime_sync.ts'), 'utf8');
  assert.ok(
    (rtSyncSrc.match(/new BaseRoomController/g) || []).length >= 2,
    'VolleyballRoomController & PenaltyRoomController must both wrap BaseRoomController'
  );
  for (const rel of [
    'games/volleyball/2d/PikachuCanvasVolleyball.tsx',
    'games/soccer/SoccerArenaModal.tsx',
  ]) {
    const code = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.ok(code.includes('<RoomPingBadge'), `${rel} must render <RoomPingBadge /> in HUD`);
  }
});

test('SnapshotRingBuffer with Host simTimeMs smooths TCP/WebSocket packet bunching (no slow-mo -> teleport judder)', () => {
  const ring = new SnapshotRingBuffer(6);

  // Host sends exact 50ms snapshots (simTimeMs = 0, 50, 100, 150),
  // but TCP stalls packet #2 by 45ms so #2 and #3 arrive bunched 1ms apart!
  assert.equal(ring.push({ x: 0 }, 1, 1000, 'host-1', 0), true);
  assert.equal(ring.push({ x: 50 }, 2, 1095, 'host-1', 50), true);
  assert.equal(ring.push({ x: 100 }, 3, 1096, 'host-1', 100), true);
  assert.equal(ring.push({ x: 150 }, 4, 1150, 'host-1', 150), true);

  // Sample across render times: motion must progress smoothly without a 50-unit 1ms jump
  const b1 = ring.sampleBracket(1130);
  const b2 = ring.sampleBracket(1147);
  const b3 = ring.sampleBracket(1164);
  assert.ok(b1 && b2 && b3);

  const interpX = (b) => b.from.snap.x + (b.to.snap.x - b.from.snap.x) * b.alpha;
  const x1 = interpX(b1);
  const x2 = interpX(b2);
  const x3 = interpX(b3);

  assert.ok(x2 > x1 && x3 > x2, `Expected monotonic progress, got ${x1}, ${x2}, ${x3}`);
  assert.ok(
    x2 - x1 > 10 && x2 - x1 < 25,
    `Expected ~17 units per 17ms frame (not slow-mo/teleport), got delta=${x2 - x1}`
  );
  assert.ok(
    x3 - x2 > 10 && x3 - x2 < 25,
    `Expected ~17 units per 17ms frame (not slow-mo/teleport), got delta=${x3 - x2}`
  );
});

test('ClientStateInterpolator post-ackSeq reconciliation advances held input smoothly (zero backward rubber-banding or floor lift)', () => {
  const vbMatch = createMatchState('1v1', {
    P1: { name: 'Host', skin: 'pikamouse', color: '#38bdf8', isBot: false },
    P3: { name: 'Guest', skin: 'bunny', color: '#f43f5e', isBot: false },
  });
  vbMatch.phase = 'playing';

  const p3 = vbMatch.players.find((p) => p.slot === 'P3');
  assert.ok(p3);
  p3.x = 700;
  p3.y = GROUND_Y;

  const interp = new ClientStateInterpolator();
  interp.setNetworkMetrics({ rttMs: 120, jitterMs: 8 });

  // Simulate Guest holding Right for 120ms (RTT) before Host snapshot returns with ackSeq=1
  const rightInput = { ...EMPTY_PLAYER_INPUT, right: true };
  // Host snapshot was taken when P3 had moved 54px behind Guest (120ms RTT at 450px/s = 54px)
  const hostState = createMatchState('1v1', {
    P1: { name: 'Host', skin: 'pikamouse', color: '#38bdf8', isBot: false },
    P3: { name: 'Guest', skin: 'bunny', color: '#f43f5e', isBot: false },
  });
  hostState.phase = 'playing';
  const hostP3 = hostState.players.find((p) => p.slot === 'P3');
  hostP3.x = 700;
  hostP3.vx = 450;
  hostP3.y = GROUND_Y;

  // Guest locally is already 54px ahead at x = 754 (120ms RTT lead)
  p3.x = 754;
  p3.vx = 450;

  // Host sends snapshot acknowledging seq=1 (so pending input buffer empties!)
  const snap1 = packNetState(hostState, 1, undefined, 'host-1', { P3: 1 }, 0);
  assert.equal(interp.pushSnapshot(snap1, 1000), true);

  // Step 3 consecutive 60Hz frames between 20Hz Host snapshots while STILL holding Right (seq=1)
  let prevX = p3.x;
  for (let frame = 1; frame <= 3; frame++) {
    interp.applyInterpolated(vbMatch, 1000 + frame * 16.67, 1 / 60, {
      slot: 'P3',
      input: rightInput,
      inputSeq: 1,
    });
    assert.ok(
      p3.x > prevX + 4,
      `Guest must keep moving forward smoothly between snapshots (no backward rubber-band): prev=${prevX}, cur=${p3.x}`
    );
    prevX = p3.x;
  }

  // Jump-landing protection: Guest has landed on sand (GROUND_Y), Host snapshot is still 24px airborne descending
  p3.y = GROUND_Y;
  p3.vy = 0;
  hostP3.x = p3.x;
  hostP3.vx = 0;
  hostP3.y = GROUND_Y - 24;
  hostP3.vy = 320;
  const snap2 = packNetState(hostState, 2, undefined, 'host-1', { P3: 2 }, 50);
  assert.equal(interp.pushSnapshot(snap2, 1050), true);

  interp.applyInterpolated(vbMatch, 1066, 1 / 60, {
    slot: 'P3',
    input: EMPTY_PLAYER_INPUT,
    inputSeq: 2,
  });
  assert.equal(
    p3.y,
    GROUND_Y,
    `Landed Guest must NOT be lifted back off the ground by stale airborne Host snapshot (got y=${p3.y})`
  );
});

test('stepWithFixedSubsteps matches repeated 1/60s stepping during a 3D volleyball jump arc', () => {
  const matchA = createInitial3dVbState('1v1', { L1: false, L2: true, R1: false, R2: true });
  const matchB = createInitial3dVbState('1v1', { L1: false, L2: true, R1: false, R2: true });
  const pA = matchA.players[0];
  const pB = matchB.players[0];
  const jumpRight = { left: false, right: true, jump: true, down: false, action: false };

  // 9 manual fixed steps (= 0.15s)
  for (let i = 0; i < 9; i++) {
    stepLocalVolleyballPlayer(pA, jumpRight, matchA.court, 1 / 60);
  }
  // Equivalent call via stepWithFixedSubsteps
  stepWithFixedSubsteps(0.15, 1 / 60, (subDt) => {
    stepLocalVolleyballPlayer(pB, jumpRight, matchB.court, subDt);
  });

  assert.ok(Math.abs(pA.x - pB.x) < 1e-5, `Expected x match, got ${pA.x} vs ${pB.x}`);
  assert.ok(Math.abs(pA.y - pB.y) < 1e-5, `Expected y match, got ${pA.y} vs ${pB.y}`);
});

test('Static Audit: 3D VolleyballModal includes input grace buffer, watchdog, 3-tick sim-clock broadcast, and zero-reflow GPU tags', () => {
  const vb3dSrc = fs.readFileSync(
    path.join(repoRoot, 'games/volleyball/VolleyballModal.tsx'),
    'utf8'
  );
  assert.ok(vb3dSrc.includes('GuestInputWatchdog'), 'VolleyballModal must use GuestInputWatchdog');
  assert.ok(vb3dSrc.includes('ACTION_GRACE_BUFFER_MS'), 'VolleyballModal must latch jump/action with ACTION_GRACE_BUFFER_MS');
  assert.ok(vb3dSrc.includes('stepWithFixedSubsteps'), 'VolleyballModal must replay reconciliation with fixed sub-steps');
  assert.ok(vb3dSrc.includes('HOST_BROADCAST_EVERY_TICKS'), 'VolleyballModal must broadcast every 3 fixed ticks');
  assert.ok(vb3dSrc.includes('translate3d('), 'VolleyballModal name tags must use GPU translate3d');
  assert.ok(!vb3dSrc.includes('setShakeActive'), 'VolleyballModal should use Three.js camera shake instead of React CSS shake state');
});

test('FootballStateInterpolator smooths simTimeMs packet bunching and advances post-ackSeq held input without rubber-banding', () => {
  // Part A: TCP packet bunching smoothing via Host simTimeMs (st)
  const hostMatch = createInitialFootballMatchState({
    blueCaptainName: 'HostB1',
    blueModelId: 'fox_hero',
    redCaptainName: 'GuestR1',
    redModelId: 'husky_hero',
  });
  hostMatch.phase = 'playing';

  const bunchInterp = new FootballStateInterpolator();
  const arrivals = [
    { seq: 1, simMs: 0, recvMs: 1000, bx: 0 },
    { seq: 2, simMs: 50, recvMs: 1095, bx: 1.0 },
    { seq: 3, simMs: 100, recvMs: 1096, bx: 2.0 },
    { seq: 4, simMs: 150, recvMs: 1150, bx: 3.0 },
  ];
  for (const a of arrivals) {
    hostMatch.ball.x = a.bx;
    hostMatch.ball.vx = 20;
    const snap = serializeFootballSnapshot(hostMatch, a.seq, undefined, 'host-fb-1', undefined, a.simMs);
    assert.equal(snap.st, a.simMs);
    assert.equal(bunchInterp.pushSnapshot(snap, a.recvMs), true);
  }
  const s1 = bunchInterp.sample(1130);
  const s2 = bunchInterp.sample(1147);
  const s3 = bunchInterp.sample(1164);
  assert.ok(s1 && s2 && s3);
  assert.ok(
    s2.ballX > s1.ballX && s3.ballX > s2.ballX,
    `Expected smooth monotonic ball progress, got ${s1.ballX}, ${s2.ballX}, ${s3.ballX}`
  );
  assert.ok(
    s2.ballX - s1.ballX > 0.15 && s2.ballX - s1.ballX < 0.55,
    `Expected ~0.34u per 17ms frame without teleporting, got delta=${s2.ballX - s1.ballX}`
  );

  // Part B: Post-ackSeq held input at 120ms RTT must keep Guest moving forward smoothly (zero rubber-banding)
  const fbMatch = createInitialFootballMatchState({
    blueCaptainName: 'HostB1',
    blueModelId: 'fox_hero',
    redCaptainName: 'GuestR1',
    redModelId: 'husky_hero',
  });
  fbMatch.phase = 'playing';
  const r1 = fbMatch.players.find((p) => p.id === 'R1');
  assert.ok(r1);
  r1.isBot = false;
  r1.x = 0;
  r1.z = 0;
  r1.vx = 5.6;
  r1.vz = 0;

  const interp = new FootballStateInterpolator();
  interp.setNetworkMetrics({ rttMs: 120, jitterMs: 8 });
  const runRight = { ...EMPTY_TEAM_INPUT, moveX: 1 };

  // Seed local prediction at 120ms RTT lead (~0.67u ahead of Host snapshot at x=0)
  const snapInit = serializeFootballSnapshot(fbMatch, 1, undefined, 'host-fb-1', { R1: 1 }, 0);
  assert.equal(interp.pushSnapshot(snapInit, 1000), true);
  const firstSample = interp.sample(1000, {
    slot: 'R1',
    input: runRight,
    dt: 1 / 60,
    inputSeq: 1,
  });
  assert.ok(firstSample);
  let prevX = firstSample.players.find((p) => p.id === 'R1').x;

  // Step 3 consecutive 60Hz frames between 20Hz Host snapshots while STILL holding Right (ackSeq===seq=1)
  for (let frame = 1; frame <= 3; frame++) {
    const out = interp.sample(1000 + frame * 16.67, {
      slot: 'R1',
      input: runRight,
      dt: 1 / 60,
      inputSeq: 1,
    });
    assert.ok(out);
    const curX = out.players.find((p) => p.id === 'R1').x;
    assert.ok(
      curX > prevX + 0.04,
      `Soccer Guest must move forward smoothly between snapshots (no backward rubber-band): prev=${prevX}, cur=${curX}`
    );
    prevX = curX;
  }
});

test('Static Audit: Soccer, Sumo, Taekwondo PvP, and Shabu Co-op include simTimeMs (st), fixed-substep reconciliation, and zero-stutter safeguards', () => {
  const soccerSrc = fs.readFileSync(path.join(repoRoot, 'games/soccer/SoccerArenaModal.tsx'), 'utf8');
  assert.ok(soccerSrc.includes('GuestInputWatchdog'), 'SoccerArenaModal must guard Guest inputs with GuestInputWatchdog');
  assert.ok(soccerSrc.includes('hostSimSec'), 'SoccerArenaModal must track Host simulation clock');
  assert.ok(soccerSrc.includes('broadcastAccumSec'), 'SoccerArenaModal must broadcast with drift-free accumulator');

  const sumoSrc = fs.readFileSync(path.join(repoRoot, 'games/sumo/SumoArenaModal.tsx'), 'utf8');
  assert.ok(sumoSrc.includes('stepWithFixedSubsteps'), 'SumoArenaModal must replay Guest reconciliation with fixed sub-steps');
  assert.ok(sumoSrc.includes('Math.pow(0.0018,'), 'SumoArenaModal replay must match sumo_physics exponential damping');
  assert.ok(sumoSrc.includes('st: Math.round(hostSimSec * 1000)'), 'SumoArenaModal must stamp simTimeMs (st) on Host snapshots');

  const tkdSrc = fs.readFileSync(path.join(repoRoot, 'games/taekwondo/TaekwondoPvpArena.tsx'), 'utf8');
  assert.ok(tkdSrc.includes('stepWithFixedSubsteps'), 'TaekwondoPvpArena must replay Guest X/Y reconciliation with fixed sub-steps');
  assert.ok(tkdSrc.includes('st: Math.round(hostSimSec * 1000)'), 'TaekwondoPvpArena must stamp simTimeMs (st) on Host snapshots');
  assert.ok(tkdSrc.includes('cameraShakeRef'), 'TaekwondoPvpArena must damp hit shake inside Three.js camera');
  assert.ok(!tkdSrc.includes('setShake('), 'TaekwondoPvpArena must not trigger React re-renders for hit shake');

  const shabuSrc = fs.readFileSync(path.join(repoRoot, 'games/shabu/ShabuCoopModal.tsx'), 'utf8');
  assert.ok(shabuSrc.includes('ACTION_GRACE_BUFFER_MS'), 'ShabuCoopModal must latch interact/dash with ACTION_GRACE_BUFFER_MS');
  assert.ok(shabuSrc.includes('stepWithFixedSubsteps'), 'ShabuCoopModal must replay Guest reconciliation with fixed sub-steps');
  assert.ok(shabuSrc.includes('st: Math.round(hostSimSec * 1000)'), 'ShabuCoopModal must stamp simTimeMs (st) on Host snapshots');
});

test('Static Audit (Phase 3): Shared singleton WebAudio SFX, zero-reflow Soccer GPU HUD + single-rAF, and Sumo Three.js camera shake', () => {
  // 1) Pure TypeScript shared AudioContext helper
  const audioMgrSrc = fs.readFileSync(
    path.join(repoRoot, 'src/engine/core/audio_manager.ts'),
    'utf8'
  );
  assert.ok(
    audioMgrSrc.includes('export function getSharedSfxAudioContext'),
    'audio_manager.ts must export getSharedSfxAudioContext'
  );
  assert.ok(
    !/from\s+['"]react['"]/.test(audioMgrSrc),
    'audio_manager.ts must remain 100% pure TypeScript'
  );

  // 2) No per-SFX new AudioContext() allocations in Sumo or Taekwondo modals
  for (const rel of [
    'games/sumo/SumoArenaModal.tsx',
    'games/taekwondo/TaekwondoPvpArena.tsx',
    'games/taekwondo/TaekwondoModal.tsx',
  ]) {
    const code = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.ok(
      code.includes('getSharedSfxAudioContext'),
      `${rel} must use shared singleton getSharedSfxAudioContext()`
    );
    assert.ok(
      !/new\s+(AudioCtx|AudioContext)\s*\(/.test(code),
      `${rel} must never allocate a fresh AudioContext per sound effect`
    );
  }

  // 3) Sumo uses Three.js cameraShakeRef instead of React setShake
  const sumoSrc = fs.readFileSync(path.join(repoRoot, 'games/sumo/SumoArenaModal.tsx'), 'utf8');
  assert.ok(sumoSrc.includes('cameraShakeRef'), 'SumoArenaModal must damp shake inside Three.js camera');
  assert.ok(!sumoSrc.includes('setShake('), 'SumoArenaModal must not trigger React re-renders for hit shake');

  // 4) Soccer 3v3 uses cached viewport dims, GPU translate3d badges, camera.updateMatrixWorld(), and single-rAF external driver
  const pitchSrc = fs.readFileSync(
    path.join(repoRoot, 'src/engine/entities/soccer_pitch_entity.ts'),
    'utf8'
  );
  assert.ok(pitchSrc.includes('translate3d('), 'soccer_pitch_entity.ts must position player HUD tags with GPU translate3d');
  assert.ok(!pitchSrc.includes('vis.hudEl.style.left'), 'soccer_pitch_entity.ts must not mutate hudEl.style.left per frame');
  assert.ok(!pitchSrc.includes('vis.hudEl.style.top'), 'soccer_pitch_entity.ts must not mutate hudEl.style.top per frame');
  assert.ok(pitchSrc.includes('camera.updateMatrixWorld()'), 'soccer_pitch_entity.ts must update camera matrix before projecting HUD badges');
  assert.ok(pitchSrc.includes('driveExternalLoop'), 'soccer_pitch_entity.ts must support single-rAF driveExternalLoop');

  const soccerSrc = fs.readFileSync(
    path.join(repoRoot, 'games/soccer/SoccerArenaModal.tsx'),
    'utf8'
  );
  assert.ok(soccerSrc.includes('driveExternalLoop: true'), 'SoccerArenaModal must drive Football 3v3 scene on a single unified rAF loop');
  assert.ok(soccerSrc.includes('sceneCtrl.renderFrame(dt)'), 'SoccerArenaModal must invoke sceneCtrl.renderFrame(dt) synchronously in step3v3Tick');
});
