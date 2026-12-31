import type { IslandHelloReplyPacket } from '@/types/network_types';
import { decodeCompactIslandMove } from '@/network/realtime_sync';

export type OnlinePeerMode =
  | 'walking'
  | 'watching'
  | 'onsen'
  | 'fishing'
  | 'busy'
  | 'festival';

export interface OnlinePeerInfo {
  userId: number;
  lastSeenAt: number;
  mode: OnlinePeerMode;
  hasAvatarPose: boolean;
  isWalking: boolean;
  activityLabel?: string;
  busyLabel?: string;
  onsenSeatId?: string;
  fishingPhase?: 'waiting' | 'bite' | 'reeling';
  festivalSeatId?: string;
  festivalPropId?: string;
  world?: 'island' | 'cloud';
}

export const PEER_LEAVE_REALTIME_EVENT = 'peer_leave';

/** Peers not heard from within 70s (~2.8x probe interval) are pruned as offline */
export const ONLINE_PEER_STALE_TTL_MS = 70_000;

/** Gentle heartbeat probe interval while Dev Console is visible (1 tiny hello broadcast) */
export const ONLINE_PEER_PROBE_INTERVAL_MS = 25_000;

/** Realtime events on `waist-arena-live` monitored for zero-extra-quota online presence */
export const ONLINE_PRESENCE_WATCHED_EVENTS = [
  'hello_reply',
  'move',
  'status',
  'busy_status',
  'onsen_soak',
  'fishing',
  'ny_seat_state',
  'ny_prop_state',
  'ny_firecracker',
  'ny_cheers',
  'ny_superstition',
  'ny_swing_boost',
  PEER_LEAVE_REALTIME_EVENT,
] as const;

function resolvePositiveUserId(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.trunc(n);
}

/**
 * Extracts the affected `userId` from any watched presence event (`hello_reply`, `move`, `peer_leave`, etc.).
 */
export function extractPresenceUserId(
  event: string,
  payload: Record<string, unknown>
): number | null {
  if (!payload || typeof payload !== 'object') return null;
  if (event === 'hello_reply') {
    const reply = payload as IslandHelloReplyPacket;
    const movePkt = reply.m ? decodeCompactIslandMove(reply.m) : null;
    return movePkt?.userId ?? resolvePositiveUserId(reply.u);
  }
  if (event === 'move') {
    const movePkt = decodeCompactIslandMove(payload);
    return movePkt && movePkt.userId > 0 ? movePkt.userId : null;
  }
  if ((ONLINE_PRESENCE_WATCHED_EVENTS as readonly string[]).includes(event)) {
    return resolvePositiveUserId(payload.userId);
  }
  return null;
}

function resolveOnlinePeerMode(peer: Omit<OnlinePeerInfo, 'mode'>): OnlinePeerMode {
  if (peer.busyLabel) return 'busy';
  if (peer.onsenSeatId) return 'onsen';
  if (peer.fishingPhase) return 'fishing';
  if (peer.festivalSeatId || peer.world === 'cloud') return 'festival';
  if (peer.hasAvatarPose) return 'walking';
  return 'watching';
}

function withResolvedMode(
  base: Omit<OnlinePeerInfo, 'mode'>
): OnlinePeerInfo {
  return {
    ...base,
    mode: resolveOnlinePeerMode(base),
  };
}

/**
 * Pure reducer that updates the live online peer map from existing `waist-arena-live` events.
 * Zero React imports and zero extra Supabase channels required.
 */
export function applyRealtimeEventToOnlinePeers(
  prev: Record<number, OnlinePeerInfo>,
  event: string,
  payload: Record<string, unknown>,
  nowMs: number = Date.now()
): Record<number, OnlinePeerInfo> {
  if (!payload || typeof payload !== 'object') return prev;

  if (event === PEER_LEAVE_REALTIME_EVENT) {
    const uid = resolvePositiveUserId(payload.userId);
    if (!uid || !(uid in prev)) return prev;
    const next = { ...prev };
    delete next[uid];
    return next;
  }

  if (event === 'hello_reply') {
    const reply = payload as IslandHelloReplyPacket;
    const movePkt = reply.m ? decodeCompactIslandMove(reply.m) : null;
    const uid = movePkt?.userId ?? resolvePositiveUserId(reply.u);
    if (!uid || uid <= 0) return prev;

    const busyLabel =
      typeof reply.b === 'string' && reply.b.trim() ? reply.b.trim() : undefined;
    const onsenSeatId =
      typeof reply.o === 'string' && reply.o.trim() ? reply.o.trim() : undefined;
    const fishingPhase =
      Array.isArray(reply.f) &&
      (reply.f[0] === 'waiting' || reply.f[0] === 'bite' || reply.f[0] === 'reeling')
        ? reply.f[0]
        : undefined;
    const activityLabel =
      Array.isArray(reply.a) && typeof reply.a[1] === 'string' && reply.a[1].trim()
        ? reply.a[1].trim()
        : undefined;
    const festObj =
      reply.fest && typeof reply.fest === 'object' ? reply.fest : null;
    const festivalSeatId =
      festObj && typeof festObj.s === 'string' && festObj.s.trim()
        ? festObj.s.trim()
        : undefined;
    const festivalPropId =
      festObj && typeof festObj.p === 'string' && festObj.p.trim()
        ? festObj.p.trim()
        : undefined;
    const world: 'island' | 'cloud' | undefined =
      reply.w === 'cloud' || festivalSeatId || festivalPropId
        ? 'cloud'
        : reply.w === 'island'
          ? 'island'
          : undefined;

    const entry = withResolvedMode({
      userId: uid,
      lastSeenAt: nowMs,
      hasAvatarPose: Boolean(movePkt),
      isWalking: Boolean(movePkt?.isWalking),
      activityLabel,
      busyLabel,
      onsenSeatId,
      fishingPhase,
      festivalSeatId,
      festivalPropId,
      world,
    });

    return { ...prev, [uid]: entry };
  }

  if (event === 'move') {
    const movePkt = decodeCompactIslandMove(payload);
    if (!movePkt || movePkt.userId <= 0) return prev;
    const existing = prev[movePkt.userId];
    const entry = withResolvedMode({
      userId: movePkt.userId,
      lastSeenAt: nowMs,
      hasAvatarPose: true,
      isWalking: Boolean(movePkt.isWalking),
      activityLabel: existing?.activityLabel,
      busyLabel: existing?.busyLabel,
      onsenSeatId: existing?.onsenSeatId,
      fishingPhase: movePkt.isWalking ? undefined : existing?.fishingPhase,
      festivalSeatId: movePkt.isWalking ? undefined : existing?.festivalSeatId,
      festivalPropId: existing?.festivalPropId,
      world: existing?.world,
    });
    return { ...prev, [movePkt.userId]: entry };
  }

  if (event === 'busy_status') {
    const uid = resolvePositiveUserId(payload.userId);
    if (!uid) return prev;
    const existing = prev[uid];
    const lbl = typeof payload.label === 'string' ? payload.label.trim() : '';
    const entry = withResolvedMode({
      userId: uid,
      lastSeenAt: nowMs,
      hasAvatarPose: existing?.hasAvatarPose ?? false,
      isWalking: existing?.isWalking ?? false,
      activityLabel: existing?.activityLabel,
      busyLabel: lbl || undefined,
      onsenSeatId: existing?.onsenSeatId,
      fishingPhase: existing?.fishingPhase,
      festivalSeatId: existing?.festivalSeatId,
      festivalPropId: existing?.festivalPropId,
      world: existing?.world,
    });
    return { ...prev, [uid]: entry };
  }

  if (event === 'onsen_soak') {
    const uid = resolvePositiveUserId(payload.userId);
    if (!uid) return prev;
    const existing = prev[uid];
    const seatId = typeof payload.seatId === 'string' && payload.seatId.trim()
      ? payload.seatId.trim()
      : undefined;
    const entry = withResolvedMode({
      userId: uid,
      lastSeenAt: nowMs,
      hasAvatarPose: true,
      isWalking: false,
      activityLabel: existing?.activityLabel,
      busyLabel: existing?.busyLabel,
      onsenSeatId: seatId,
      fishingPhase: seatId ? undefined : existing?.fishingPhase,
      festivalSeatId: existing?.festivalSeatId,
      festivalPropId: existing?.festivalPropId,
      world: 'island',
    });
    return { ...prev, [uid]: entry };
  }

  if (event === 'fishing') {
    const uid = resolvePositiveUserId(payload.userId);
    if (!uid) return prev;
    const existing = prev[uid];
    const ph = payload.phase;
    const fishingPhase =
      ph === 'waiting' || ph === 'bite' || ph === 'reeling' ? ph : undefined;
    const entry = withResolvedMode({
      userId: uid,
      lastSeenAt: nowMs,
      hasAvatarPose: true,
      isWalking: false,
      activityLabel: existing?.activityLabel,
      busyLabel: existing?.busyLabel,
      onsenSeatId: existing?.onsenSeatId,
      fishingPhase,
      festivalSeatId: existing?.festivalSeatId,
      festivalPropId: existing?.festivalPropId,
      world: existing?.world,
    });
    return { ...prev, [uid]: entry };
  }

  if (event === 'ny_seat_state') {
    const uid = resolvePositiveUserId(payload.userId);
    if (!uid) return prev;
    const existing = prev[uid];
    const seatId =
      typeof payload.seatId === 'string' && payload.seatId.trim()
        ? payload.seatId.trim()
        : undefined;
    const entry = withResolvedMode({
      userId: uid,
      lastSeenAt: nowMs,
      hasAvatarPose: true,
      isWalking: false,
      activityLabel: existing?.activityLabel,
      busyLabel: existing?.busyLabel,
      onsenSeatId: undefined,
      fishingPhase: undefined,
      festivalSeatId: seatId,
      festivalPropId: existing?.festivalPropId,
      world: 'cloud',
    });
    return { ...prev, [uid]: entry };
  }

  if (event === 'ny_prop_state') {
    const uid = resolvePositiveUserId(payload.userId);
    if (!uid) return prev;
    const existing = prev[uid];
    const propId =
      typeof payload.propId === 'string' && payload.propId.trim()
        ? payload.propId.trim()
        : undefined;
    const entry = withResolvedMode({
      userId: uid,
      lastSeenAt: nowMs,
      hasAvatarPose: existing?.hasAvatarPose ?? true,
      isWalking: existing?.isWalking ?? false,
      activityLabel: existing?.activityLabel,
      busyLabel: existing?.busyLabel,
      onsenSeatId: existing?.onsenSeatId,
      fishingPhase: existing?.fishingPhase,
      festivalSeatId: existing?.festivalSeatId,
      festivalPropId: propId,
      world: 'cloud',
    });
    return { ...prev, [uid]: entry };
  }

  if (
    event === 'ny_firecracker' ||
    event === 'ny_cheers' ||
    event === 'ny_superstition' ||
    event === 'ny_swing_boost'
  ) {
    const uid = resolvePositiveUserId(payload.userId);
    if (!uid) return prev;
    const existing = prev[uid];
    const entry = withResolvedMode({
      userId: uid,
      lastSeenAt: nowMs,
      hasAvatarPose: existing?.hasAvatarPose ?? true,
      isWalking: existing?.isWalking ?? false,
      activityLabel: existing?.activityLabel,
      busyLabel: existing?.busyLabel,
      onsenSeatId: existing?.onsenSeatId,
      fishingPhase: existing?.fishingPhase,
      festivalSeatId: existing?.festivalSeatId,
      festivalPropId: existing?.festivalPropId,
      world: 'cloud',
    });
    return { ...prev, [uid]: entry };
  }

  if (event === 'status') {
    const uid = resolvePositiveUserId(payload.userId);
    if (!uid) return prev;
    const existing = prev[uid];
    const entry = withResolvedMode({
      userId: uid,
      lastSeenAt: nowMs,
      hasAvatarPose: existing?.hasAvatarPose ?? true,
      isWalking: existing?.isWalking ?? false,
      activityLabel: existing?.activityLabel,
      busyLabel: existing?.busyLabel,
      onsenSeatId: existing?.onsenSeatId,
      fishingPhase: existing?.fishingPhase,
      festivalSeatId: existing?.festivalSeatId,
      festivalPropId: existing?.festivalPropId,
      world: existing?.world,
    });
    return { ...prev, [uid]: entry };
  }

  return prev;
}

export function isOnlinePeerActive(
  peer: OnlinePeerInfo | undefined,
  nowMs: number = Date.now(),
  ttlMs: number = ONLINE_PEER_STALE_TTL_MS
): peer is OnlinePeerInfo {
  if (!peer) return false;
  return nowMs - peer.lastSeenAt <= ttlMs;
}

export function pruneStaleOnlinePeers(
  peers: Record<number, OnlinePeerInfo>,
  nowMs: number = Date.now(),
  ttlMs: number = ONLINE_PEER_STALE_TTL_MS
): Record<number, OnlinePeerInfo> {
  let pruned = false;
  const next: Record<number, OnlinePeerInfo> = {};
  for (const key of Object.keys(peers)) {
    const uid = Number(key);
    const entry = peers[uid];
    if (isOnlinePeerActive(entry, nowMs, ttlMs)) {
      next[uid] = entry;
    } else {
      pruned = true;
    }
  }
  return pruned ? next : peers;
}

export function countActiveOnlinePeers(
  peers: Record<number, OnlinePeerInfo>,
  nowMs: number = Date.now(),
  ttlMs: number = ONLINE_PEER_STALE_TTL_MS
): number {
  let count = 0;
  for (const key of Object.keys(peers)) {
    const entry = peers[Number(key)];
    if (isOnlinePeerActive(entry, nowMs, ttlMs)) {
      count++;
    }
  }
  return count;
}

export interface RankedParticipantWithPresence<T extends { id: number }> {
  participant: T;
  rank: number;
  online: OnlinePeerInfo | null;
}

/**
 * Sorts participants so active online players appear at the top (ordered by original rank),
 * followed by offline players (also ordered by original rank).
 */
export function sortParticipantsWithOnlineFirst<T extends { id: number }>(
  participants: readonly T[],
  onlinePeers: Record<number, OnlinePeerInfo>,
  nowMs: number = Date.now(),
  ttlMs: number = ONLINE_PEER_STALE_TTL_MS
): RankedParticipantWithPresence<T>[] {
  const enriched: RankedParticipantWithPresence<T>[] = participants.map((participant, idx) => {
    const peer = onlinePeers[participant.id];
    return {
      participant,
      rank: idx + 1,
      online: isOnlinePeerActive(peer, nowMs, ttlMs) ? peer : null,
    };
  });

  return enriched.sort((a, b) => {
    const aOn = a.online !== null ? 1 : 0;
    const bOn = b.online !== null ? 1 : 0;
    if (aOn !== bOn) return bOn - aOn;
    return a.rank - b.rank;
  });
}

export function formatOnlinePeerActivityTh(peer: OnlinePeerInfo): { icon: string; label: string } {
  if (peer.mode === 'busy') {
    return { icon: '🎮', label: peer.busyLabel || 'กำลังทำกิจกรรม' };
  }
  if (peer.mode === 'onsen') {
    return { icon: '♨️', label: 'แช่ออนเซ็น' };
  }
  if (peer.mode === 'fishing') {
    return { icon: '🎣', label: 'กำลังตกปลา' };
  }
  if (peer.mode === 'festival') {
    if (peer.festivalSeatId?.startsWith('swing')) {
      return { icon: '🎡', label: 'นั่งชิงช้าก้อนเมฆ' };
    }
    if (peer.festivalSeatId?.startsWith('picnic')) {
      return { icon: '🧺', label: 'นั่งเสื่อปิกนิกเมฆ' };
    }
    return { icon: '☁️', label: 'อยู่บนลานก้อนเมฆ' };
  }
  if (peer.mode === 'walking') {
    return peer.isWalking
      ? { icon: '🚶', label: 'กำลังเดินบนเกาะ' }
      : { icon: '🧍', label: 'อยู่บนเกาะ' };
  }
  return { icon: '👀', label: 'กำลังชมสนาม' };
}

export function formatOnlineRecencyTh(lastSeenAt: number, nowMs: number = Date.now()): string {
  const diffMs = Math.max(0, nowMs - lastSeenAt);
  if (diffMs < 8_000) return 'สดตอนนี้';
  if (diffMs < 60_000) return `${Math.floor(diffMs / 1000)} วิที่แล้ว`;
  return `${Math.floor(diffMs / 60_000)} นาทีที่แล้ว`;
}

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

/**
 * Parses an ISO-8601 string, SQLite UTC timestamp (`YYYY-MM-DD HH:MM:SS`), or epoch ms into ms.
 */
export function parseLastSeenMs(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Merges DB `lastSeenAt` with live realtime observations and returns the newest known timestamp.
 */
export function resolveEffectiveLastSeenMs(
  dbLastSeenAt: unknown,
  livePeer?: OnlinePeerInfo | null,
  realtimeLastSeenMs?: number | null
): number | null {
  const candidates = [
    parseLastSeenMs(dbLastSeenAt),
    livePeer ? parseLastSeenMs(livePeer.lastSeenAt) : null,
    parseLastSeenMs(realtimeLastSeenMs),
  ].filter((v): v is number => v !== null);
  if (candidates.length === 0) return null;
  return Math.max(...candidates);
}

function toBangkokParts(epochMs: number) {
  const shifted = new Date(epochMs + BANGKOK_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const hour = String(shifted.getUTCHours()).padStart(2, '0');
  const minute = String(shifted.getUTCMinutes()).padStart(2, '0');
  const daySerial = Math.floor(Date.UTC(year, month, day) / 86_400_000);
  return {
    year,
    beYearFull: year + 543,
    beYearShort: String(year + 543).slice(-2),
    month,
    monthTh: THAI_SHORT_MONTHS[month] ?? '',
    day,
    timeLabel: `${hour}:${minute} น.`,
    daySerial,
  };
}

/**
 * Formats an offline player's last-seen timestamp in clear Thai + Asia/Bangkok clock time.
 */
export function formatOfflineLastSeenTh(
  lastSeenMs: number | null,
  nowMs: number = Date.now()
): { shortLabel: string; exactTimeTh: string | null } {
  if (lastSeenMs === null || !Number.isFinite(lastSeenMs) || lastSeenMs <= 0) {
    return {
      shortLabel: 'ยังไม่เคยบันทึกเวลา',
      exactTimeTh: null,
    };
  }

  const seenBkk = toBangkokParts(lastSeenMs);
  const nowBkk = toBangkokParts(nowMs);
  const exactTimeTh = `${seenBkk.day} ${seenBkk.monthTh} ${seenBkk.beYearFull} ${seenBkk.timeLabel}`;
  const diffMs = Math.max(0, nowMs - lastSeenMs);

  if (diffMs < 60_000) {
    return { shortLabel: 'เมื่อสักครู่', exactTimeTh };
  }
  if (diffMs < 60 * 60_000) {
    const mins = Math.floor(diffMs / 60_000);
    return { shortLabel: `${mins} นาทีที่แล้ว`, exactTimeTh };
  }

  const dayDiff = nowBkk.daySerial - seenBkk.daySerial;
  if (dayDiff === 0) {
    const hours = Math.floor(diffMs / 3_600_000);
    return { shortLabel: `${hours} ชม.ที่แล้ว (${seenBkk.timeLabel})`, exactTimeTh };
  }
  if (dayDiff === 1) {
    return { shortLabel: `เมื่อวาน ${seenBkk.timeLabel}`, exactTimeTh };
  }
  if (seenBkk.year === nowBkk.year) {
    return {
      shortLabel: `${seenBkk.day} ${seenBkk.monthTh} ${seenBkk.timeLabel}`,
      exactTimeTh,
    };
  }
  return {
    shortLabel: `${seenBkk.day} ${seenBkk.monthTh} ${seenBkk.beYearShort} ${seenBkk.timeLabel}`,
    exactTimeTh,
  };
}
