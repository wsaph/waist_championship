import './_ts_alias_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const {
  ONLINE_PEER_STALE_TTL_MS,
  PEER_LEAVE_REALTIME_EVENT,
  applyRealtimeEventToOnlinePeers,
  countActiveOnlinePeers,
  extractPresenceUserId,
  formatOfflineLastSeenTh,
  formatOnlinePeerActivityTh,
  formatOnlineRecencyTh,
  parseLastSeenMs,
  pruneStaleOnlinePeers,
  resolveEffectiveLastSeenMs,
  sortParticipantsWithOnlineFirst,
} = await import('@/network/online_presence');

const { ArenaRealtimeSync, encodeCompactIslandMove } = await import('@/network/realtime_sync');

test('applyRealtimeEventToOnlinePeers tracks walking, overview watching, onsen, fishing, busy, festival, and peer_leave', () => {
  let peers = {};

  // 1. Walking player via hello_reply compact tuple `m`
  peers = applyRealtimeEventToOnlinePeers(
    peers,
    'hello_reply',
    {
      w: 'island',
      m: encodeCompactIslandMove({
        userId: 4,
        x: 2,
        z: -5,
        vx: 0,
        vz: 0,
        rotY: 0,
        isWalking: false,
      }),
      a: ['cheer', 'เชียร์'],
    },
    10_000
  );
  assert.equal(peers[4]?.mode, 'walking');
  assert.equal(peers[4]?.hasAvatarPose, true);
  assert.equal(peers[4]?.isWalking, false);
  assert.equal(formatOnlinePeerActivityTh(peers[4]).label, 'อยู่บนเกาะ');

  // 2. Signed-in spectator in Overview mode (no `m`, only `u`)
  peers = applyRealtimeEventToOnlinePeers(
    peers,
    'hello_reply',
    { u: 9, w: 'island' },
    10_500
  );
  assert.equal(peers[9]?.mode, 'watching');
  assert.equal(peers[9]?.hasAvatarPose, false);
  assert.equal(formatOnlinePeerActivityTh(peers[9]).label, 'กำลังชมสนาม');

  // 3. Onsen soaking via hello_reply `o`
  peers = applyRealtimeEventToOnlinePeers(
    peers,
    'hello_reply',
    { u: 12, o: 'upper_1', w: 'island' },
    11_000
  );
  assert.equal(peers[12]?.mode, 'onsen');
  assert.equal(formatOnlinePeerActivityTh(peers[12]).icon, '♨️');

  // 4. Busy mini-game overrides mode cleanly
  peers = applyRealtimeEventToOnlinePeers(
    peers,
    'busy_status',
    { userId: 9, label: 'กำลังแข่งวอลเลย์บอล' },
    12_000
  );
  assert.equal(peers[9]?.mode, 'busy');
  assert.equal(formatOnlinePeerActivityTh(peers[9]).label, 'กำลังแข่งวอลเลย์บอล');

  // 5. Cloud platform swing seat
  peers = applyRealtimeEventToOnlinePeers(
    peers,
    'ny_seat_state',
    { userId: 7, seatId: 'swing_2' },
    13_000
  );
  assert.equal(peers[7]?.mode, 'festival');
  assert.equal(formatOnlinePeerActivityTh(peers[7]).label, 'นั่งชิงช้าก้อนเมฆ');

  // 6. Walking move updates `isWalking` and clears swing seat
  peers = applyRealtimeEventToOnlinePeers(
    peers,
    'move',
    {
      d: encodeCompactIslandMove({
        userId: 7,
        x: 1,
        z: 2,
        vx: 3,
        vz: 0,
        rotY: 1,
        isWalking: true,
      }),
    },
    14_000
  );
  assert.equal(peers[7]?.isWalking, true);
  assert.equal(peers[7]?.festivalSeatId, undefined);
  // Still on cloud world -> festival label falls back to cloud platform
  assert.equal(formatOnlinePeerActivityTh(peers[7]).label, 'อยู่บนลานก้อนเมฆ');

  // 7. Moving player on normal island updates to walking
  peers = applyRealtimeEventToOnlinePeers(
    peers,
    'move',
    {
      d: encodeCompactIslandMove({
        userId: 4,
        x: 3,
        z: -4,
        vx: 2,
        vz: 1,
        rotY: 0.5,
        isWalking: true,
      }),
    },
    15_000
  );
  assert.equal(formatOnlinePeerActivityTh(peers[4]).label, 'กำลังเดินบนเกาะ');

  // 8. peer_leave removes user immediately
  peers = applyRealtimeEventToOnlinePeers(
    peers,
    PEER_LEAVE_REALTIME_EVENT,
    { userId: 12 },
    16_000
  );
  assert.equal(peers[12], undefined);
  assert.equal(countActiveOnlinePeers(peers, 16_000), 3);

  // 9. Invalid userId is safely ignored
  const beforeInvalid = peers;
  peers = applyRealtimeEventToOnlinePeers(peers, 'status', { userId: 0 }, 17_000);
  assert.equal(peers, beforeInvalid);
});

test('pruneStaleOnlinePeers returns same ref when fresh and removes peers after TTL', () => {
  let peers = {};
  peers = applyRealtimeEventToOnlinePeers(peers, 'hello_reply', { u: 1 }, 100_000);
  peers = applyRealtimeEventToOnlinePeers(peers, 'hello_reply', { u: 2 }, 150_000);

  // Still fresh at 160_000 -> exact same object reference (zero needless React re-renders)
  const unchanged = pruneStaleOnlinePeers(peers, 160_000, ONLINE_PEER_STALE_TTL_MS);
  assert.equal(unchanged, peers);
  assert.equal(countActiveOnlinePeers(unchanged, 160_000), 2);

  // At 175_000, user 1 is 75s old (> 70s TTL) while user 2 is 25s old
  const pruned = pruneStaleOnlinePeers(peers, 175_000, ONLINE_PEER_STALE_TTL_MS);
  assert.notEqual(pruned, peers);
  assert.equal(pruned[1], undefined);
  assert.ok(pruned[2]);
  assert.equal(countActiveOnlinePeers(pruned, 175_000), 1);

  assert.equal(formatOnlineRecencyTh(170_000, 175_000), 'สดตอนนี้');
  assert.equal(formatOnlineRecencyTh(150_000, 175_000), '25 วิที่แล้ว');
  assert.equal(formatOnlineRecencyTh(110_000, 175_000), '1 นาทีที่แล้ว');
});

test('sortParticipantsWithOnlineFirst puts online players on top while keeping original rank numbers', () => {
  const participants = [
    { id: 10, name: 'FM' },
    { id: 20, name: 'Phat' },
    { id: 30, name: 'Gift' },
    { id: 40, name: 'LaPomme' },
    { id: 50, name: '1021' },
  ];

  let peers = {};
  peers = applyRealtimeEventToOnlinePeers(peers, 'hello_reply', { u: 50 }, 50_000);
  peers = applyRealtimeEventToOnlinePeers(peers, 'hello_reply', { u: 20 }, 51_000);

  const sorted = sortParticipantsWithOnlineFirst(participants, peers, 52_000);
  assert.deepEqual(
    sorted.map((s) => ({ id: s.participant.id, rank: s.rank, online: Boolean(s.online) })),
    [
      { id: 20, rank: 2, online: true },
      { id: 50, rank: 5, online: true },
      { id: 10, rank: 1, online: false },
      { id: 30, rank: 3, online: false },
      { id: 40, rank: 4, online: false },
    ]
  );
});

async function waitForCondition(predicate, timeoutMs = 1500) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) return false;
    await new Promise((r) => setTimeout(r, 15));
  }
  return true;
}

test('ArenaRealtimeSync discovers local tabs via BroadcastChannel requestHello() -> onHelloRequest -> hello_reply', async () => {
  const prevWindow = globalThis.window;
  globalThis.window = { BroadcastChannel: globalThis.BroadcastChannel };

  const channelName = `waist-online-presence-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  let consolePeers = {};

  // Simulated island tab `/` with signed-in user #2
  const islandTab = new ArenaRealtimeSync({
    channelName,
    localChannelName: channelName,
    clientInstanceId: 'island-tab-a',
    events: ['hello_reply', PEER_LEAVE_REALTIME_EVENT],
    supabaseClientProvider: () => null,
    onEvent: () => {},
    onHelloRequest: (sendDirect) => {
      sendDirect('hello_reply', { u: 2, w: 'island', o: 'lower_2' });
    },
  });

  // Simulated Dev Console tab `/cat`
  const consoleTab = new ArenaRealtimeSync({
    channelName,
    localChannelName: channelName,
    clientInstanceId: 'console-tab-b',
    events: ['hello_reply', PEER_LEAVE_REALTIME_EVENT],
    supabaseClientProvider: () => null,
    onEvent: (ev, payload) => {
      consolePeers = applyRealtimeEventToOnlinePeers(consolePeers, ev, payload, 20_000);
    },
  });

  try {
    islandTab.connect();
    consoleTab.connect();
    consoleTab.requestHello();

    assert.equal(await waitForCondition(() => consolePeers[2]?.userId === 2), true);
    assert.equal(consolePeers[2]?.mode, 'onsen');

    // Island tab signs out -> sends peer_leave
    islandTab.broadcast(PEER_LEAVE_REALTIME_EVENT, { userId: 2 });
    assert.equal(await waitForCondition(() => consolePeers[2] === undefined), true);
  } finally {
    islandTab.dispose();
    consoleTab.dispose();
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('ArenaRealtimeSync.requestHello() sends remote hello on Supabase channel without opening extra channels', async () => {
  const sentMessages = [];
  const channels = [];
  const fakeSb = {
    getChannels: () => [...channels],
    channel: (topic) => {
      const ch = {
        topic: `realtime:${topic}`,
        on: () => ch,
        send: (msg) => {
          sentMessages.push(msg);
          return Promise.resolve('ok');
        },
        subscribe: (cb) => {
          cb?.('SUBSCRIBED');
          return ch;
        },
      };
      channels.push(ch);
      return ch;
    },
    removeChannel: async (ch) => {
      const idx = channels.indexOf(ch);
      if (idx >= 0) channels.splice(idx, 1);
      return 'ok';
    },
    realtime: { disconnect: () => {} },
  };

  const sync = new ArenaRealtimeSync({
    channelName: 'waist-arena-live',
    localChannelName: 'waist-arena-local-sync',
    clientInstanceId: 'console-remote-probe',
    events: ['hello_reply'],
    supabaseClientProvider: () => fakeSb,
    onEvent: () => {},
  });

  sync.connect();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(channels.length, 1);
  const initialHelloCount = sentMessages.filter((m) => m.event === 'hello').length;
  assert.equal(initialHelloCount, 1);

  sync.requestHello();
  const afterProbeHelloCount = sentMessages.filter((m) => m.event === 'hello').length;
  assert.equal(afterProbeHelloCount, 2);
  assert.equal(channels.length, 1);

  sync.dispose();
  await new Promise((r) => setTimeout(r, 15));
});

test('parseLastSeenMs, resolveEffectiveLastSeenMs, extractPresenceUserId, and formatOfflineLastSeenTh format Bangkok times accurately', () => {
  const nowMs = Date.parse('2026-12-30T14:08:00+07:00');

  // Parses ISO-8601, SQLite UTC string, and numeric ms
  assert.equal(parseLastSeenMs('2026-12-30T07:00:00.000Z'), Date.parse('2026-12-30T14:00:00+07:00'));
  assert.equal(parseLastSeenMs('2026-12-30 07:00:00'), Date.parse('2026-12-30T14:00:00+07:00'));
  assert.equal(parseLastSeenMs(''), null);
  assert.equal(parseLastSeenMs(null), null);

  // Merges DB + realtime and picks the newest timestamp
  const olderDb = '2026-12-30T06:00:00.000Z';
  const newerRt = Date.parse('2026-12-30T14:05:00+07:00');
  assert.equal(resolveEffectiveLastSeenMs(olderDb, null, newerRt), newerRt);

  // extractPresenceUserId covers hello_reply (m and u), move, and peer_leave
  assert.equal(extractPresenceUserId('hello_reply', { u: 14 }), 14);
  assert.equal(
    extractPresenceUserId('move', {
      d: encodeCompactIslandMove({ userId: 8, x: 0, z: 0, vx: 0, vz: 0, rotY: 0, isWalking: true }),
    }),
    8
  );
  assert.equal(extractPresenceUserId(PEER_LEAVE_REALTIME_EVENT, { userId: 19 }), 19);
  assert.equal(extractPresenceUserId('unknown_event', { userId: 5 }), null);

  // Null -> never recorded
  assert.deepEqual(formatOfflineLastSeenTh(null, nowMs), {
    shortLabel: 'ยังไม่เคยบันทึกเวลา',
    exactTimeTh: null,
  });

  // < 1 minute -> เมื่อสักครู่
  const justNow = formatOfflineLastSeenTh(nowMs - 30_000, nowMs);
  assert.equal(justNow.shortLabel, 'เมื่อสักครู่');
  assert.equal(justNow.exactTimeTh, '30 ธ.ค. 2569 14:07 น.');

  // 25 minutes ago
  const minsAgo = formatOfflineLastSeenTh(nowMs - 25 * 60_000, nowMs);
  assert.equal(minsAgo.shortLabel, '25 นาทีที่แล้ว');

  // Same Bangkok day, 3 hours ago
  const hoursAgo = formatOfflineLastSeenTh(Date.parse('2026-12-30T11:05:00+07:00'), nowMs);
  assert.equal(hoursAgo.shortLabel, '3 ชม.ที่แล้ว (11:05 น.)');
  assert.equal(hoursAgo.exactTimeTh, '30 ธ.ค. 2569 11:05 น.');

  // Yesterday in Bangkok calendar
  const yesterday = formatOfflineLastSeenTh(Date.parse('2026-12-29T21:45:00+07:00'), nowMs);
  assert.equal(yesterday.shortLabel, 'เมื่อวาน 21:45 น.');
  assert.equal(yesterday.exactTimeTh, '29 ธ.ค. 2569 21:45 น.');

  // Earlier in same year
  const earlierMonth = formatOfflineLastSeenTh(Date.parse('2026-12-25T09:15:00+07:00'), nowMs);
  assert.equal(earlierMonth.shortLabel, '25 ธ.ค. 09:15 น.');

  // Different year
  const prevYear = formatOfflineLastSeenTh(Date.parse('2025-12-31T23:59:00+07:00'), nowMs);
  assert.equal(prevYear.shortLabel, '31 ธ.ค. 68 23:59 น.');
  assert.equal(prevYear.exactTimeTh, '31 ธ.ค. 2568 23:59 น.');
});
