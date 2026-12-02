import type { VbMode, VbSlotId } from '@/engine/physics/volleyball_3d_physics';

export interface VbCourtRosterSlot {
  slotId: VbSlotId;
  clientId?: string;
  playerId: number;
  name: string;
  emoji: string;
  isBot?: boolean;
}

export interface VbLobbyBroadcastInfo {
  roomCode: string;
  mode: VbMode;
  hostUserId: number;
  hostName: string;
  hostEmoji: string;
  targetName?: string;
  count: number;
  max: number;
  status: 'waiting' | 'started' | 'closed';
  scoreLeft?: number;
  scoreRight?: number;
  roster?: VbCourtRosterSlot[];
}

export interface VbPresenceSlotMember {
  clientId: string;
  playerId: number;
  name: string;
  emoji: string;
  desiredSlot: VbSlotId;
  slotUpdatedAt: number;
  /**
   * Monotonic timestamp bumped on EVERY presence mutation (`ready`, `inMatch`, `matchRoster`, slot).
   * Kept separate from `slotUpdatedAt` so deterministic slot-claim priority never changes when
   * toggling Ready or returning from a match.
   */
  stateUpdatedAt?: number;
  ready: boolean;
  joinedAt: number;
  isHidden?: boolean;
  isDesktop?: boolean;
  pingMs?: number;
  inMatch?: boolean;
  matchUid?: string;
  matchMode?: VbMode;
  scoreLeft?: number;
  scoreRight?: number;
  matchRoster?: VbCourtRosterSlot[];
}

/**
 * Merges a cached peer entry (e.g. from instant `peer_hello` broadcast) with an incoming
 * Supabase Presence snapshot without letting an older Presence snapshot resurrect stale
 * `inMatch: true` or `ready: true` flags after returning to the waiting room.
 */
export function mergeVolleyballPresenceMember<
  T extends Pick<
    VbPresenceSlotMember,
    'slotUpdatedAt' | 'stateUpdatedAt' | 'isHidden' | 'pingMs' | 'isDesktop'
  >,
>(cached: T, incoming: T): T {
  const cachedVer = cached.stateUpdatedAt ?? cached.slotUpdatedAt;
  const incomingVer = incoming.stateUpdatedAt ?? incoming.slotUpdatedAt;
  const cachedWins = cachedVer > incomingVer;
  const newer = cachedWins ? cached : incoming;
  const older = cachedWins ? incoming : cached;
  return {
    ...newer,
    isHidden: newer.isHidden ?? older.isHidden,
    pingMs: newer.pingMs ?? older.pingMs,
    isDesktop: newer.isDesktop ?? older.isDesktop,
  };
}

/**
 * Synchronously clears active-match flags (`inMatch`, `matchUid`, `matchRoster`, `ready`) across
 * cached/local members when Host returns everyone to the waiting room (`back_to_waiting`).
 */
export function clearVolleyballMatchStateOnMember(
  member: VbPresenceSlotMember,
  nowMs: number = Date.now()
): VbPresenceSlotMember {
  const prevVer = member.stateUpdatedAt ?? member.slotUpdatedAt;
  return {
    ...member,
    ready: false,
    inMatch: false,
    matchUid: undefined,
    matchRoster: undefined,
    scoreLeft: 0,
    scoreRight: 0,
    stateUpdatedAt: Math.max(nowMs, prevVer + 1),
  };
}

export interface ResolveVolleyballLockParams {
  screen: 'waiting' | 'playing' | 'leaderboard';
  roomCode: string;
  myClientId: string;
  currentUserId: number | null;
  externalLobbyInfo: VbLobbyBroadcastInfo | null;
  presenceMembers: readonly VbPresenceSlotMember[];
  amIAssignedInConnectedLobby: boolean;
  /**
   * Non-empty when this guest explicitly left an ongoing match mid-rally so they stay
   * in spectator showcase until that specific match ends instead of causing a split-brain lobby.
   */
  leftActiveMatchUid: string;
  /**
   * Short grace window (performance.now / Date.now) right after returning from practice or
   * receiving `back_to_waiting` so stale in-flight `'started'` island broadcasts do not lock
   * the returning player out of the waiting room.
   */
  suppressExternalLockUntilMs: number;
  nowMs: number;
}

export interface ResolvedVolleyballLock {
  externalLockedMatch: VbLobbyBroadcastInfo | null;
  presenceLockedMatch: VbLobbyBroadcastInfo | null;
  lockedMatchInfo: VbLobbyBroadcastInfo | null;
  isLockedSpectator: boolean;
  hasActivePresenceMatch: boolean;
}

export function resolveVolleyballLockState(
  params: ResolveVolleyballLockParams
): ResolvedVolleyballLock {
  const {
    screen,
    roomCode,
    myClientId,
    currentUserId,
    externalLobbyInfo,
    presenceMembers,
    amIAssignedInConnectedLobby,
    leftActiveMatchUid,
    suppressExternalLockUntilMs,
    nowMs,
  } = params;

  const activeHost = presenceMembers.find(
    (m) => Boolean(m.inMatch) && m.clientId !== myClientId
  );
  const hasActivePresenceMatch = Boolean(activeHost);

  if (screen === 'playing') {
    return {
      externalLockedMatch: null,
      presenceLockedMatch: null,
      lockedMatchInfo: null,
      isLockedSpectator: false,
      hasActivePresenceMatch,
    };
  }

  let presenceLockedMatch: VbLobbyBroadcastInfo | null = null;
  if (activeHost) {
    const mRoster = activeHost.matchRoster || [];
    const explicitlyLeftThisMatch =
      Boolean(leftActiveMatchUid) &&
      (!activeHost.matchUid || activeHost.matchUid === leftActiveMatchUid);
    const amIListed =
      !explicitlyLeftThisMatch &&
      mRoster.some((r) => !r.isBot && r.clientId === myClientId);
    if (!amIListed) {
      const mMode: VbMode = activeHost.matchMode === '1v1' ? '1v1' : '2v2';
      presenceLockedMatch = {
        roomCode,
        mode: mMode,
        hostUserId: activeHost.playerId,
        hostName: activeHost.name,
        hostEmoji: activeHost.emoji,
        count: mRoster.filter((r) => !r.isBot).length || 1,
        max: mMode === '2v2' ? 4 : 2,
        status: 'started',
        scoreLeft: activeHost.scoreLeft ?? 0,
        scoreRight: activeHost.scoreRight ?? 0,
        roster: mRoster,
      };
    }
  }

  let externalLockedMatch: VbLobbyBroadcastInfo | null = null;
  if (
    externalLobbyInfo &&
    externalLobbyInfo.status === 'started' &&
    nowMs >= suppressExternalLockUntilMs
  ) {
    const roster = externalLobbyInfo.roster || [];
    const amIInExternalMatch =
      roster.some(
        (r) =>
          !r.isBot &&
          (r.clientId === myClientId ||
            Boolean(currentUserId && currentUserId > 0 && r.playerId === currentUserId))
      ) ||
      Boolean(
        currentUserId && currentUserId > 0 && externalLobbyInfo.hostUserId === currentUserId
      );

    if (!amIInExternalMatch && !amIAssignedInConnectedLobby) {
      externalLockedMatch = externalLobbyInfo;
    }
  }

  const lockedMatchInfo = externalLockedMatch || presenceLockedMatch;
  return {
    externalLockedMatch,
    presenceLockedMatch,
    lockedMatchInfo,
    isLockedSpectator: Boolean(lockedMatchInfo),
    hasActivePresenceMatch,
  };
}
