import {
  getActiveSlots,
  type ChibiSkinId,
  type GameMode,
  type PlayerSlot,
} from '@/engine/physics/volleyball_2d_physics';
import type { FootballAvatarProfile } from '@/engine/physics/penalty_physics';
import {
  ALL_FOOTBALL_SLOTS,
  BLUE_SLOTS,
  RED_SLOTS,
  type FootballSlotId,
} from '@/engine/physics/soccer_3v3_physics';

export const HOST_YIELD_DELAY_MS = 1500;
export const LIVE_LOBBY_EXPIRY_MS = 15_000;

export function generateRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export interface PresencePlayer {
  clientId: string;
  userId?: number | null;
  name: string;
  skin: ChibiSkinId;
  color: string;
  desiredSlot: PlayerSlot;
  slotUpdatedAt: number;
  ready: boolean;
  joinedAt: number;
  isCreator: boolean;
  isHidden?: boolean;
}

export interface ResolvedLobbyState {
  mode: GameMode;
  hostClientId: string | null;
  slots: Partial<Record<PlayerSlot, PresencePlayer>>;
  onlinePlayers: PresencePlayer[];
  allSlotsFilled: boolean;
  allReady: boolean;
}

export interface StartMatchPacket {
  matchUid: string;
  mode: GameMode;
  hostClientId: string;
  slots: Partial<Record<PlayerSlot, PresencePlayer>>;
  startedAt: number;
}

export interface RoomConfigPacket {
  mode: GameMode;
  hostClientId: string;
}

/**
 * Deterministic Host Election & Conflict-Free Slot Assignment across all Presence members.
 * Foreground tabs take priority for Host election, while earliest claim wins slot assignment.
 */
export function resolveLobbyPresence(
  members: PresencePlayer[],
  mode: GameMode
): ResolvedLobbyState {
  const byHostOrder = [...members].sort((a, b) => {
    if (Boolean(a.isHidden) !== Boolean(b.isHidden)) return a.isHidden ? 1 : -1;
    if (a.isCreator !== b.isCreator) return a.isCreator ? -1 : 1;
    if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
    return a.clientId.localeCompare(b.clientId);
  });

  const hostClientId = byHostOrder[0]?.clientId ?? null;
  const validSlots = getActiveSlots(mode);
  const assigned: Partial<Record<PlayerSlot, PresencePlayer>> = {};
  const overflow: PresencePlayer[] = [];

  const bySlotClaim = [...members].sort((a, b) => {
    if (a.slotUpdatedAt !== b.slotUpdatedAt) return a.slotUpdatedAt - b.slotUpdatedAt;
    if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
    return a.clientId.localeCompare(b.clientId);
  });

  for (const m of bySlotClaim) {
    if (validSlots.includes(m.desiredSlot) && !assigned[m.desiredSlot]) {
      assigned[m.desiredSlot] = m;
    } else {
      overflow.push(m);
    }
  }

  const balancedOrder: PlayerSlot[] =
    mode === '2v2' ? ['P1', 'P3', 'P2', 'P4'] : ['P1', 'P3'];
  for (const m of overflow) {
    const fallbackSlot =
      balancedOrder.find((s) => !assigned[s]) ||
      validSlots.find((s) => !assigned[s]);
    if (fallbackSlot) {
      assigned[fallbackSlot] = m;
    }
  }

  const filledCount = validSlots.filter((s) => Boolean(assigned[s])).length;
  const allSlotsFilled = filledCount === validSlots.length;
  const allReady =
    allSlotsFilled &&
    validSlots.every((s) => {
      const occupant = assigned[s];
      if (!occupant) return false;
      return occupant.clientId === hostClientId || occupant.ready;
    });

  return {
    mode,
    hostClientId,
    slots: assigned,
    onlinePlayers: byHostOrder,
    allSlotsFilled,
    allReady,
  };
}

export type FootballLobbyMode = 'penalty' | 'match_3v3';

const BALANCED_SLOT_CASCADE: readonly FootballSlotId[] = [
  'B1',
  'R1',
  'B2',
  'R2',
  'B3',
  'R3',
] as const;

export interface PenaltyPresenceMember {
  clientId: string;
  userId?: number | null;
  name: string;
  modelId: string;
  avatar?: FootballAvatarProfile | null;
  desiredSlot?: FootballSlotId;
  slotUpdatedAt?: number;
  ready: boolean;
  joinedAt: number;
  isCreator: boolean;
  isHidden?: boolean;
}

export interface PenaltyResolvedLobby {
  matchMode: FootballLobbyMode;
  hostClientId: string | null;
  slots: Partial<Record<FootballSlotId, PenaltyPresenceMember>>;
  p1: PenaltyPresenceMember | null;
  p2: PenaltyPresenceMember | null;
  onlinePlayers: PenaltyPresenceMember[];
  humanCount: number;
  maxPlayers: 2 | 6;
  bothPresent: boolean;
  allSlotsFilled: boolean;
  allHumansReady: boolean;
  allReady: boolean;
}

export interface PenaltyStartPacket {
  matchUid: string;
  roomCode: string;
  matchMode: FootballLobbyMode;
  hostClientId: string;
  slots: Partial<Record<FootballSlotId, PenaltyPresenceMember>>;
  slotAvatars?: Partial<Record<FootballSlotId, FootballAvatarProfile>>;
  slotModels?: Partial<Record<FootballSlotId, string>>;
  slotNames?: Partial<Record<FootballSlotId, string>>;
  p1: PenaltyPresenceMember;
  p2: PenaltyPresenceMember;
  startedAt: number;
}

export function resolvePenaltyLobbyPresence(
  members: PenaltyPresenceMember[],
  matchMode: FootballLobbyMode = 'match_3v3'
): PenaltyResolvedLobby {
  const maxPlayers: 2 | 6 = matchMode === 'match_3v3' ? 6 : 2;
  if (members.length === 0) {
    return {
      matchMode,
      hostClientId: null,
      slots: {},
      p1: null,
      p2: null,
      onlinePlayers: [],
      humanCount: 0,
      maxPlayers,
      bothPresent: false,
      allSlotsFilled: false,
      allHumansReady: false,
      allReady: false,
    };
  }

  const sorted = [...members].sort((a, b) => {
    if (Boolean(a.isHidden) !== Boolean(b.isHidden)) return a.isHidden ? 1 : -1;
    if (a.isCreator !== b.isCreator) return a.isCreator ? -1 : 1;
    if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
    return a.clientId.localeCompare(b.clientId);
  });

  const hostClientId = sorted[0]?.clientId ?? null;
  const activeMembers = [...members]
    .sort((a, b) => {
      if (a.isCreator !== b.isCreator) return a.isCreator ? -1 : 1;
      if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
      return a.clientId.localeCompare(b.clientId);
    })
    .slice(0, maxPlayers);
  const allowedSlots: readonly FootballSlotId[] =
    matchMode === 'match_3v3' ? ALL_FOOTBALL_SLOTS : (['B1', 'R1'] as const);
  const cascadeOrder: readonly FootballSlotId[] =
    matchMode === 'match_3v3' ? BALANCED_SLOT_CASCADE : (['B1', 'R1'] as const);

  const slots: Partial<Record<FootballSlotId, PenaltyPresenceMember>> = {};
  const unplaced: PenaltyPresenceMember[] = [];

  const bySlotClaim = [...activeMembers].sort((a, b) => {
    const ta = a.slotUpdatedAt ?? a.joinedAt;
    const tb = b.slotUpdatedAt ?? b.joinedAt;
    if (ta !== tb) return ta - tb;
    return a.joinedAt - b.joinedAt;
  });

  for (const m of bySlotClaim) {
    const want = m.desiredSlot;
    if (want && allowedSlots.includes(want) && !slots[want]) {
      slots[want] = m;
    } else {
      unplaced.push(m);
    }
  }

  for (const m of unplaced) {
    const openSlot = cascadeOrder.find((s) => !slots[s]);
    if (openSlot) {
      slots[openSlot] = m;
    }
  }

  const firstBlue =
    BLUE_SLOTS.map((s) => slots[s]).find((x): x is PenaltyPresenceMember => Boolean(x)) ?? null;
  const firstRed =
    RED_SLOTS.map((s) => slots[s]).find((x): x is PenaltyPresenceMember => Boolean(x)) ?? null;

  const seatedMembers = Object.values(slots).filter(
    (x): x is PenaltyPresenceMember => Boolean(x)
  );
  const humanCount = seatedMembers.length;
  const bothPresent = Boolean(firstBlue && firstRed);
  const allSlotsFilled = humanCount >= maxPlayers;
  const allHumansReady =
    humanCount >= 1 &&
    seatedMembers.every((m) => m.clientId === hostClientId || m.ready);

  const allReady =
    matchMode === 'penalty'
      ? Boolean(slots.B1 && slots.R1 && allHumansReady)
      : Boolean(bothPresent && allHumansReady);

  return {
    matchMode,
    hostClientId,
    slots,
    p1: firstBlue,
    p2: firstRed,
    onlinePlayers: sorted.slice(0, 6),
    humanCount,
    maxPlayers,
    bothPresent,
    allSlotsFilled,
    allHumansReady,
    allReady,
  };
}
