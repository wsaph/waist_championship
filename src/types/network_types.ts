import type { MiniGameId } from '@/types/game_types';

export type ArenaSyncReason =
  | 'user_created'
  | 'user_updated'
  | 'weight_logged'
  | 'shop_updated'
  | 'roam_toggled'
  | 'gift_sent'
  | 'champion_checkin';

export interface IslandMovePacket {
  userId: number;
  x: number;
  y?: number;
  z: number;
  vx?: number;
  vz?: number;
  rotY?: number;
  isWalking: boolean;
  _senderInstance?: string;
}

/**
 * Compact 7-element array payload `[userId, x, z, vx, vz, rotY, isWalking(0|1)]`
 * with coordinates, velocities, and rotation rounded to 2 decimal places.
 */
export type CompactIslandMoveTuple = [
  number,
  number,
  number,
  number,
  number,
  number,
  0 | 1,
];

export interface CompactIslandMoveEnvelope {
  d: CompactIslandMoveTuple;
  _senderInstance?: string;
}

export interface IslandHelloReplyPacket {
  /** Signed-in userId when player is online in Overview mode without an active walking pose tuple `m` */
  u?: number;
  /** Optional active world context ('island' | 'cloud') */
  w?: 'island' | 'cloud';
  m?: CompactIslandMoveTuple;
  a?: [string, string];
  f?: ['waiting' | 'bite' | 'reeling', number, number];
  b?: string;
  /** Active Hokkaido Onsen seatId when player is currently soaking */
  o?: string;
  /** Optional active seasonal festival state (e.g. swing/picnic seat, held drink, aura) */
  fest?: Record<string, unknown>;
  _senderInstance?: string;
}

export interface RemoteEntitySample {
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vz: number;
  rotY: number;
  isWalking: boolean;
  updatedAt: number;
}

export interface GameRosterSlot {
  slotId: string;
  clientId?: string;
  playerId: number;
  name: string;
  emoji: string;
  team?: 'left' | 'right' | 'coop';
  isBot?: boolean;
}

export interface GameLobbyBroadcastInfo {
  gameId: MiniGameId;
  roomCode: string;
  mode?: string;
  gameType?: string;
  hostUserId: number;
  hostName: string;
  hostEmoji: string;
  targetName?: string;
  count: number;
  max: number;
  status: 'waiting' | 'started' | 'closed';
  scoreLeft?: number;
  scoreRight?: number;
  roster?: GameRosterSlot[];
  updatedAt: number;
}

export interface RoomPresenceMember<TSlot extends string = string, TSkin extends string = string> {
  clientId: string;
  userId?: number | null;
  name: string;
  skin: TSkin;
  color: string;
  desiredSlot: TSlot;
  slotUpdatedAt: number;
  ready: boolean;
  joinedAt: number;
  isCreator: boolean;
  isHidden?: boolean;
}

export interface ResolvedRoomLobbyState<
  TMode extends string = string,
  TSlot extends string = string,
  TSkin extends string = string,
> {
  mode: TMode;
  hostClientId: string | null;
  slots: Partial<Record<TSlot, RoomPresenceMember<TSlot, TSkin>>>;
  onlinePlayers: RoomPresenceMember<TSlot, TSkin>[];
  allSlotsFilled: boolean;
  allReady: boolean;
}

export interface RealtimePacketEnvelope<TPayload = Record<string, unknown>> {
  event: string;
  payload: TPayload & { _senderInstance?: string };
}
