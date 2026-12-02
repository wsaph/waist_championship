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
} = await import('@/network/realtime_sync');

const { createMatchState, EMPTY_PLAYER_INPUT } = await import('@/engine/physics/volleyball_2d_physics');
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
