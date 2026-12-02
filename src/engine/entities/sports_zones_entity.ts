import type { GameRosterSlot } from '@/games/types';

/**
 * Pure helper to determine whether a viewer is locked out of an active single-session round.
 */
export function isViewerLockedOutOfActiveMatch(opts: {
  lobby: { status?: string; roster?: readonly GameRosterSlot[] } | null | undefined;
  viewerClientId?: string | null;
  viewerUserId?: number | null;
  isCurrentlyPlayingLocally: boolean;
}): boolean {
  const { lobby, viewerClientId, viewerUserId, isCurrentlyPlayingLocally } = opts;
  if (isCurrentlyPlayingLocally) return false;
  if (!lobby || lobby.status !== 'started') return false;
  const roster = lobby.roster || [];
  const amIInRoster = roster.some(
    (r) =>
      !r.isBot &&
      ((viewerClientId && r.clientId === viewerClientId) ||
        Boolean(viewerUserId && viewerUserId > 0 && r.playerId === viewerUserId))
  );
  return !amIInRoster;
}
