import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const {
  awaitPendingChannelRemoval,
  disconnectSharedSocketIfIdle,
  getSharedSupabaseClient,
  removeSharedChannel,
} = await import('@/network/supabase_client');

const {
  ArenaRealtimeSync,
  ISLAND_MOVE_BROADCAST_INTERVAL_MS,
  IslandEntityInterpolator,
  computeHelloReplyJitterMs,
  decodeCompactIslandMove,
  encodeCompactIslandMove,
  shouldSendIslandMoveBroadcast,
} = await import('@/network/realtime_sync');

function createFakeSupabaseClient() {
  const channels = [];
  const removedChannels = [];
  let removeAllCalls = 0;
  let disconnectCalls = 0;

  const client = {
    getChannels: () => [...channels],
    channel: (topic, opts) => {
      const handlers = new Map();
      const sent = [];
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
        emitLocal(type, event, payload) {
          const list = handlers.get(`${type}:${event}`) || [];
          for (const cb of list) cb({ payload });
        },
        send(msg) {
          sent.push(msg);
          return Promise.resolve('ok');
        },
        subscribe(cb) {
          cb?.('SUBSCRIBED');
          return ch;
        },
      };
      channels.push(ch);
      return ch;
    },
    removeChannel: async (ch) => {
      removedChannels.push(ch.topic);
      const idx = channels.indexOf(ch);
      if (idx >= 0) channels.splice(idx, 1);
      return 'ok';
    },
    removeAllChannels: async () => {
      removeAllCalls++;
      channels.length = 0;
      return [];
    },
    realtime: {
      disconnect: () => {
        disconnectCalls++;
      },
    },
    _stats: () => ({
      activeTopics: channels.map((c) => c.topic),
      removedChannels: [...removedChannels],
      removeAllCalls,
      disconnectCalls,
    }),
  };

  return client;
}

test('getSharedSupabaseClient returns a single Singleton SupabaseClient per tab when env vars are configured', () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example-singleton-test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-singleton-test-123456';

    const first = getSharedSupabaseClient();
    const second = getSharedSupabaseClient();
    assert.ok(first, 'Expected Singleton SupabaseClient instance');
    assert.equal(first, second, 'Repeated calls must return the exact same Singleton instance');
  } finally {
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
  }
});

test('removeSharedChannel removes ONLY the target room channel and never drops active island channels or calls removeAllChannels', async () => {
  const fakeSb = createFakeSupabaseClient();
  const arenaCh = fakeSb.channel('waist-arena-live');
  const vbCh = fakeSb.channel('waist-vb3d-room-7777');

  assert.deepEqual(fakeSb._stats().activeTopics, [
    'realtime:waist-arena-live',
    'realtime:waist-vb3d-room-7777',
  ]);

  // Leaving Volleyball removes ONLY vbCh; waist-arena-live stays connected and socket is NOT disconnected
  await removeSharedChannel(fakeSb, vbCh);
  await awaitPendingChannelRemoval('waist-vb3d-room-7777');

  const afterVbLeave = fakeSb._stats();
  assert.deepEqual(afterVbLeave.activeTopics, ['realtime:waist-arena-live']);
  assert.deepEqual(afterVbLeave.removedChannels, ['realtime:waist-vb3d-room-7777']);
  assert.equal(afterVbLeave.removeAllCalls, 0);
  assert.equal(afterVbLeave.disconnectCalls, 0);

  // disconnectSharedSocketIfIdle refuses to disconnect while waist-arena-live is still open
  assert.equal(disconnectSharedSocketIfIdle(fakeSb), false);
  assert.equal(fakeSb._stats().disconnectCalls, 0);

  // Once the final channel is removed, disconnectSharedSocketIfIdle disconnects cleanly
  await removeSharedChannel(fakeSb, arenaCh);
  assert.equal(disconnectSharedSocketIfIdle(fakeSb), true);
  assert.equal(fakeSb._stats().disconnectCalls, 1);
});

test('ArenaRealtimeSync blocks Idle Auto-Sleep while a mini-game is open and applies jittered single-packet hello_reply', async () => {
  const fakeSb = createFakeSupabaseClient();
  let inMiniGame = true;
  let helloRepliesSent = 0;

  const sync = new ArenaRealtimeSync({
    channelName: 'waist-arena-live',
    localChannelName: 'waist-arena-local-sync',
    clientInstanceId: 'tab-test-1',
    events: ['move', 'hello_reply'],
    helloReplyJitter: false,
    shouldAllowSleep: () => !inMiniGame,
    supabaseClientProvider: () => fakeSb,
    onEvent: () => {},
    onHelloRequest: (sendDirect) => {
      helloRepliesSent++;
      sendDirect('hello_reply', { m: [7, 1.25, -3.5, 0, 0, 1.57, 0] }, { omitSenderTag: true });
    },
  });

  sync.connect();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(sync.isSubscribed(), true);
  assert.deepEqual(fakeSb._stats().activeTopics, ['realtime:waist-arena-live']);

  // Trigger incoming hello -> sends 1 bundled hello_reply packet
  const ch = fakeSb.getChannels()[0];
  ch.emitLocal('broadcast', 'hello', {});
  assert.equal(helloRepliesSent, 1);
  assert.equal(ch.sent.some((m) => m.event === 'hello_reply'), true);

  // Idle Auto-Sleep MUST be blocked while player is inside a mini-game
  assert.equal(sync.sleepRemote(), false);
  assert.equal(sync.isRemoteSleeping(), false);
  assert.deepEqual(fakeSb._stats().activeTopics, ['realtime:waist-arena-live']);
  assert.equal(fakeSb._stats().disconnectCalls, 0);

  // Even when mini-game finishes, if another channel is still attached, sleeping arena does NOT disconnect shared socket
  const miniGameCh = fakeSb.channel('waist-sumo-pvp-9999');
  inMiniGame = false;
  assert.equal(sync.sleepRemote(), true);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(sync.isRemoteSleeping(), true);
  assert.deepEqual(fakeSb._stats().activeTopics, ['realtime:waist-sumo-pvp-9999']);
  assert.equal(fakeSb._stats().disconnectCalls, 0);

  // Wake reconnects cleanly and dispose cleans up
  await removeSharedChannel(fakeSb, miniGameCh);
  sync.wakeRemote();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(sync.isSubscribed(), true);
  assert.deepEqual(fakeSb._stats().activeTopics, ['realtime:waist-arena-live']);

  sync.dispose();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(fakeSb._stats().removeAllCalls, 0);
  assert.equal(fakeSb._stats().disconnectCalls, 1);
});

test('Compact island move codec rounds to 2 decimals, decodes compact/envelope/legacy payloads, and feeds IslandEntityInterpolator', () => {
  const tuple = encodeCompactIslandMove({
    userId: 12,
    x: 4.2567,
    z: -8.1234,
    vx: 5.7689,
    vz: -3.204,
    rotY: 1.5742,
    isWalking: true,
  });
  assert.deepEqual(tuple, [12, 4.26, -8.12, 5.77, -3.2, 1.57, 1]);

  const fromTuple = decodeCompactIslandMove(tuple);
  assert.deepEqual(fromTuple, {
    userId: 12,
    x: 4.26,
    z: -8.12,
    vx: 5.77,
    vz: -3.2,
    rotY: 1.57,
    isWalking: true,
  });

  const fromEnvelope = decodeCompactIslandMove({ d: tuple, _senderInstance: 'tab-2' });
  assert.deepEqual(fromEnvelope, fromTuple);

  const fromLegacy = decodeCompactIslandMove({
    userId: 5,
    x: 2.5,
    y: 0.2,
    z: 6.1,
    vx: 0,
    vz: 0,
    rotY: 0.5,
    isWalking: false,
  });
  assert.equal(fromLegacy?.userId, 5);
  assert.equal(fromLegacy?.isWalking, false);

  // Works seamlessly with IslandEntityInterpolator at 90ms broadcast cadence
  const interp = new IslandEntityInterpolator(ISLAND_MOVE_BROADCAST_INTERVAL_MS);
  interp.recordMove({ ...fromTuple, x: 3.26, z: -7.62 }, 1000);
  interp.recordMove(fromTuple, 1090);
  const pose = interp.samplePose(12, 3.26, 0.2, -7.62, 0, 1135, 1 / 60);
  assert.ok(pose);
  assert.ok(pose.x > 3.26 && pose.x < 4.26);
  assert.equal(pose.isWalking, true);
});

test('shouldSendIslandMoveBroadcast enforces 10-12 Hz cadence with immediate start/stop/sharp-turn transmission, and hello jitter stays within 50-350ms', () => {
  // Idle -> idle: do not send
  assert.equal(
    shouldSendIslandMoveBroadcast({
      nowMs: 1000,
      lastSentAtMs: 0,
      isWalking: false,
      wasWalking: false,
      dx: 0,
      dz: 0,
      lastDx: 0,
      lastDz: 0,
    }),
    false
  );

  // Stop walking: immediate send even 10ms after previous packet
  assert.equal(
    shouldSendIslandMoveBroadcast({
      nowMs: 1010,
      lastSentAtMs: 1000,
      isWalking: false,
      wasWalking: true,
      dx: 0,
      dz: 0,
      lastDx: 1,
      lastDz: 0,
    }),
    true
  );

  // Steady straight walk at 50ms (< 90ms): throttled
  assert.equal(
    shouldSendIslandMoveBroadcast({
      nowMs: 1050,
      lastSentAtMs: 1000,
      isWalking: true,
      wasWalking: true,
      dx: 1,
      dz: 0,
      lastDx: 1,
      lastDz: 0,
    }),
    false
  );

  // Steady straight walk at 90ms: send
  assert.equal(
    shouldSendIslandMoveBroadcast({
      nowMs: 1090,
      lastSentAtMs: 1000,
      isWalking: true,
      wasWalking: true,
      dx: 1,
      dz: 0,
      lastDx: 1,
      lastDz: 0,
    }),
    true
  );

  // Sharp 90-degree turn after 40ms: immediate send!
  assert.equal(
    shouldSendIslandMoveBroadcast({
      nowMs: 1040,
      lastSentAtMs: 1000,
      isWalking: true,
      wasWalking: true,
      dx: 0,
      dz: 1,
      lastDx: 1,
      lastDz: 0,
    }),
    true
  );

  // Hello jitter range [50, 350]
  assert.equal(computeHelloReplyJitterMs(() => 0), 50);
  assert.equal(computeHelloReplyJitterMs(() => 0.99999), 350);
  for (let i = 0; i < 50; i++) {
    const j = computeHelloReplyJitterMs();
    assert.ok(j >= 50 && j <= 350, `Expected jitter in [50, 350], got ${j}`);
  }
});

test('Static Audit: All Supabase Realtime callers use Singleton client, call removeChannel on unmount, and never call removeAllChannels or disconnect in mini-games', () => {
  const multiplexedFiles = [
    'app/page.tsx',
    'games/volleyball/VolleyballModal.tsx',
    'games/sumo/SumoArenaModal.tsx',
    'games/taekwondo/TaekwondoPvpArena.tsx',
    'games/casino/CasinoCardModal.tsx',
    'games/shabu/ShabuCoopModal.tsx',
    'lib/use_island_tycoon.ts',
    'components/tycoon_standalone_page.tsx',
    'src/network/base_room_controller.ts',
    'src/network/realtime_sync.ts',
  ];

  for (const rel of multiplexedFiles) {
    const full = path.join(repoRoot, rel);
    const code = fs.readFileSync(full, 'utf8');

    assert.ok(
      !/\bcreateClient\s*\(/.test(code),
      `${rel} must NOT call createClient(...) directly — use getSharedSupabaseClient()`
    );
    assert.ok(
      !/\.removeAllChannels\s*\(/.test(code),
      `${rel} must NEVER call removeAllChannels()`
    );
    if (rel.startsWith('games/') || rel.includes('tycoon') || rel === 'src/network/base_room_controller.ts') {
      assert.ok(
        !/\.realtime\.disconnect\s*\(/.test(code),
        `Mini-game / Tycoon / RoomController module ${rel} must NEVER call realtime.disconnect()`
      );
      if (rel.startsWith('games/')) {
        assert.ok(
          /BaseRoomController|removeSharedChannel\s*\(/.test(code),
          `${rel} must delegate cleanup to BaseRoomController or call removeSharedChannel(sb, ch)`
        );
      } else {
        assert.ok(
          /removeSharedChannel\s*\(/.test(code),
          `${rel} must call removeSharedChannel(sb, ch) on cleanup/unmount`
        );
      }
    }
  }

  // Verify app/page.tsx no longer runs localStorage.setItem or busy-badge querySelector inside requestAnimationFrame/onFrame
  const pageCode = fs.readFileSync(path.join(repoRoot, 'app/page.tsx'), 'utf8');
  assert.ok(
    !/c\.tagEl\.querySelector\s*\(\s*['"]\[data-busy-badge\]['"]\s*\)/.test(pageCode),
    'app/page.tsx must use cached c.busyBadgeEl instead of per-frame querySelector'
  );
  assert.ok(
    /new Map<number,\s*any>\(\)/.test(pageCode),
    'app/page.tsx must maintain meshMap = new Map<number, any>() for O(1) lookups'
  );
  assert.ok(
    /\},\s*\[playersLoadedOnce,\s*qualityMode,\s*festival\.definition\?\.id,\s*villageRowCount(?:,\s*arenaWebglRecoveryKey)?\]\);/.test(pageCode),
    'THREE.Scene useEffect must exclude high-frequency player/activity/currentUserId/house-color dependencies'
  );
});
