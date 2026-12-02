import './_ts_alias_loader.mjs';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const {
  clearVolleyballMatchStateOnMember,
  mergeVolleyballPresenceMember,
  resolveVolleyballLockState,
} = await import('../games/volleyball/lobbyState.ts');
const { BaseRoomController } = await import('@/network/base_room_controller');

test('mergeVolleyballPresenceMember prevents stale Presence (inMatch=true, ready=true) from overwriting fresher peer_hello after return to lobby', () => {
  const slotTs = 1_700_000_000_000;
  // Fresh peer_hello from Host returning to lobby: slotUpdatedAt unchanged, stateUpdatedAt bumped!
  const freshCached = {
    clientId: 'vb-host',
    playerId: 1,
    name: 'Host',
    emoji: '👑',
    desiredSlot: 'L1',
    slotUpdatedAt: slotTs,
    stateUpdatedAt: slotTs + 5000,
    ready: false,
    joinedAt: slotTs,
    inMatch: false,
    matchUid: undefined,
    matchRoster: undefined,
    isDesktop: true,
    pingMs: 32,
  };
  // Stale Supabase Presence snapshot still carrying inMatch=true & ready=true
  const staleIncoming = {
    ...freshCached,
    stateUpdatedAt: slotTs + 1000,
    ready: true,
    inMatch: true,
    matchUid: '7777-match-1',
    matchRoster: [{ slotId: 'L1', clientId: 'vb-host', playerId: 1, name: 'Host', emoji: '👑' }],
  };

  const merged = mergeVolleyballPresenceMember(freshCached, staleIncoming);
  assert.equal(merged.inMatch, false);
  assert.equal(merged.ready, false);
  assert.equal(merged.matchRoster, undefined);
  assert.equal(merged.stateUpdatedAt, slotTs + 5000);
});

test('resolveVolleyballLockState never locks a player returning from Practice during grace window or when they are the hostUserId', () => {
  const stalePracticeBroadcast = {
    roomCode: '7777',
    mode: '2v2',
    hostUserId: 42,
    hostName: 'ปังปอนด์',
    hostEmoji: '🐰',
    count: 1,
    max: 4,
    status: 'started',
    scoreLeft: 3,
    scoreRight: 2,
    roster: [
      { slotId: 'L1', clientId: 'vb-old-practice-id', playerId: 42, name: 'ปังปอนด์', emoji: '🐰', isBot: false },
      { slotId: 'R1', playerId: 99, name: 'บอท AI', emoji: '🤖', isBot: true },
    ],
  };

  // Case 1: Logged-in user rotated clientId on reconnect while stale 'started' is still in props
  const resUser = resolveVolleyballLockState({
    screen: 'waiting',
    roomCode: '7777',
    myClientId: 'vb-fresh-reconnected-id',
    currentUserId: 42,
    externalLobbyInfo: stalePracticeBroadcast,
    presenceMembers: [],
    amIAssignedInConnectedLobby: false,
    leftActiveMatchUid: '',
    suppressExternalLockUntilMs: 0,
    nowMs: 10_000,
  });
  assert.equal(resUser.isLockedSpectator, false);
  assert.equal(resUser.externalLockedMatch, null);

  // Case 2: Guest user (currentUserId = null) inside return grace window is also never locked out
  const resGuestGrace = resolveVolleyballLockState({
    screen: 'waiting',
    roomCode: '7777',
    myClientId: 'vb-fresh-guest-id',
    currentUserId: null,
    externalLobbyInfo: { ...stalePracticeBroadcast, hostUserId: 0 },
    presenceMembers: [],
    amIAssignedInConnectedLobby: false,
    leftActiveMatchUid: '',
    suppressExternalLockUntilMs: 12_000,
    nowMs: 10_500,
  });
  assert.equal(resGuestGrace.isLockedSpectator, false);
  assert.equal(resGuestGrace.externalLockedMatch, null);
});

test('Guest leaving mid-match enters spectator lock (preventing split-brain lobby) and auto-unlocks when Host returns to lobby', () => {
  const hostInMatch = {
    clientId: 'vb-host',
    playerId: 1,
    name: 'Host',
    emoji: '👑',
    desiredSlot: 'L1',
    slotUpdatedAt: 1000,
    stateUpdatedAt: 2000,
    ready: false,
    joinedAt: 1000,
    inMatch: true,
    matchUid: '7777-match-9',
    matchMode: '1v1',
    scoreLeft: 4,
    scoreRight: 2,
    matchRoster: [
      { slotId: 'L1', clientId: 'vb-host', playerId: 1, name: 'Host', emoji: '👑', isBot: false },
      { slotId: 'R1', clientId: 'vb-guest', playerId: 2, name: 'Guest', emoji: '🐱', isBot: false },
    ],
  };

  // Mid-match: Guest clicked return to lobby -> leftActiveMatchUid matches Host's active matchUid
  const lockedWhileHostPlays = resolveVolleyballLockState({
    screen: 'waiting',
    roomCode: '7777',
    myClientId: 'vb-guest',
    currentUserId: 2,
    externalLobbyInfo: null,
    presenceMembers: [hostInMatch],
    amIAssignedInConnectedLobby: true,
    leftActiveMatchUid: '7777-match-9',
    suppressExternalLockUntilMs: 0,
    nowMs: 5000,
  });
  assert.equal(lockedWhileHostPlays.isLockedSpectator, true);
  assert.equal(lockedWhileHostPlays.hasActivePresenceMatch, true);
  assert.ok(lockedWhileHostPlays.presenceLockedMatch);

  // Host clicks "พากลับห้องรอ" -> clearVolleyballMatchStateOnMember clears inMatch synchronously
  const hostCleared = clearVolleyballMatchStateOnMember(hostInMatch, 6000);
  assert.equal(hostCleared.inMatch, false);
  assert.equal(hostCleared.ready, false);
  assert.equal(hostCleared.matchRoster, undefined);
  assert.ok((hostCleared.stateUpdatedAt ?? 0) > hostInMatch.stateUpdatedAt);

  const unlockedAfterHostReturns = resolveVolleyballLockState({
    screen: 'waiting',
    roomCode: '7777',
    myClientId: 'vb-guest',
    currentUserId: 2,
    externalLobbyInfo: null,
    presenceMembers: [hostCleared],
    amIAssignedInConnectedLobby: true,
    leftActiveMatchUid: '',
    suppressExternalLockUntilMs: 8000,
    nowMs: 6000,
  });
  assert.equal(unlockedAfterHostReturns.isLockedSpectator, false);
  assert.equal(unlockedAfterHostReturns.hasActivePresenceMatch, false);
});

test('BaseRoomController.patchCachedPeers synchronously clears cached inMatch flags across known members', () => {
  const snapshots = [];
  const ctrl = new BaseRoomController({
    roomCode: '7777',
    topic: 'waist-vb3d-room-test',
    localBusMode: 'none',
    supabaseClientProvider: () => null,
    pingIntervalMs: 0,
    heartbeatIntervalMs: 0,
    me: {
      clientId: 'vb-me',
      playerId: 1,
      name: 'Me',
      emoji: '🏐',
      desiredSlot: 'L1',
      slotUpdatedAt: 1000,
      stateUpdatedAt: 1000,
      ready: true,
      joinedAt: 1000,
      inMatch: true,
    },
    onMembersChange: (members) => {
      snapshots.push(members);
    },
  });

  ctrl.connect();
  ctrl.patchCachedPeers((m) => clearVolleyballMatchStateOnMember(m, 2000));

  const latestMembers = snapshots[snapshots.length - 1];
  assert.equal(latestMembers.length, 1);
  assert.equal(latestMembers[0].inMatch, false);
  assert.equal(latestMembers[0].ready, false);
  assert.equal(latestMembers[0].stateUpdatedAt, 2000);

  ctrl.destroy();
});

test('Volleyball and Shabu modals use distinct React keys per screen branch and targeted DOM cleanup (prevents empty waiting-room frame)', () => {
  const vbSource = fs.readFileSync(
    path.resolve('games/volleyball/VolleyballModal.tsx'),
    'utf8'
  );
  for (const expectedKey of [
    'key="vb-leaderboard"',
    'key="vb-locked"',
    'key="vb-waiting"',
    'key="vb-playing"',
  ]) {
    assert.ok(
      vbSource.includes(expectedKey),
      `VolleyballModal.tsx must key screen branch with ${expectedKey}`
    );
  }
  assert.ok(
    !vbSource.includes('isShowcaseOnly'),
    'VolleyballModal.tsx must not render fake 3D bot-rally spectator showcase'
  );
  const lockedModalSource = fs.readFileSync(
    path.resolve('src/components/lobby/locked_arena_showcase_modal.tsx'),
    'utf8'
  );
  assert.ok(
    !lockedModalSource.includes("from 'three'"),
    'LockedArenaShowcaseModal must remain lightweight without fake 3D WebGL scene'
  );
  const lobbyBannerSource = fs.readFileSync(
    path.resolve('src/components/lobby/game_lobby_modal.tsx'),
    'utf8'
  );
  assert.ok(
    !lobbyBannerSource.includes('ดูผู้เล่น') && !lobbyBannerSource.includes('กดดูตัวละคร'),
    'Island lobby banners and proximity actions must not offer click-to-watch mode'
  );
  const vbCleanupIdx = vbSource.indexOf('renderer.dispose();');
  assert.ok(vbCleanupIdx !== -1);
  const vbCleanupBlock = vbSource.slice(vbCleanupIdx, vbCleanupIdx + 220);
  assert.ok(vbCleanupBlock.includes('renderer.domElement.remove();'));
  assert.ok(!vbCleanupBlock.includes("container.innerHTML = ''"));

  const shabuSource = fs.readFileSync(
    path.resolve('games/shabu/ShabuCoopModal.tsx'),
    'utf8'
  );
  assert.ok(shabuSource.includes('key="shabu-waiting"'));
  assert.ok(shabuSource.includes('key="shabu-playing"'));
  const shabuCleanupIdx = shabuSource.indexOf('renderer.dispose();');
  assert.ok(shabuCleanupIdx !== -1);
  assert.ok(
    shabuSource.slice(shabuCleanupIdx, shabuCleanupIdx + 120).includes('renderer.domElement.remove();')
  );
});

test('Solo bot practice never locks island arenas, island sport zones omit fake looping actors, and dead fighter file is removed', () => {
  const vbSource = fs.readFileSync(
    path.resolve('games/volleyball/VolleyballModal.tsx'),
    'utf8'
  );
  assert.ok(
    vbSource.includes('if (!amIMatchHostRef.current || isPracticeRef.current) return;'),
    'VolleyballModal must skip island match broadcast during solo bot practice'
  );

  const soccerSource = fs.readFileSync(
    path.resolve('games/soccer/SoccerArenaModal.tsx'),
    'utf8'
  );
  assert.ok(
    soccerSource.includes('if (isPlayingNow && amIMatchHost && !isPractice)'),
    'SoccerArenaModal must skip island match lock during solo AI practice'
  );

  const sumoSource = fs.readFileSync(
    path.resolve('games/sumo/SumoArenaModal.tsx'),
    'utf8'
  );
  assert.ok(
    sumoSource.includes("if (modeState === 'fighting' && !isBotMatch && mySide === 'p1')"),
    'SumoArenaModal must skip island match lock during solo bot match'
  );

  const tkdPvpSource = fs.readFileSync(
    path.resolve('games/taekwondo/TaekwondoPvpArena.tsx'),
    'utf8'
  );
  assert.ok(
    tkdPvpSource.includes("if (connStatus === 'fighting' && !isBotMatch && mySide === 'p1')"),
    'TaekwondoPvpArena must skip island match lock during solo bot sparring'
  );

  for (const zoneFile of [
    'games/volleyball/islandZone3d.ts',
    'games/soccer/islandZone3d.ts',
    'games/sumo/islandZone3d.ts',
    'games/taekwondo/islandZone3d.ts',
  ]) {
    const zoneSrc = fs.readFileSync(path.resolve(zoneFile), 'utf8');
    assert.ok(
      !zoneSrc.includes('createIslandActorShowcaseController'),
      `${zoneFile} must not render fake looping 3D showcase actors`
    );
  }

  assert.equal(
    fs.existsSync(path.resolve('games/taekwondo/TekkenTaekwondoFighter.tsx')),
    false,
    'Dead file games/taekwondo/TekkenTaekwondoFighter.tsx must be deleted'
  );
});
