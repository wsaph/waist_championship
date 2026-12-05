import {
  resolveOnsenSeatById,
  type OnsenPoolTier,
} from '@/lib/onsen_catalog';

export interface PlayerSavedPose {
  x: number;
  z: number;
  rotY: number;
  onsenSeatId: string | null;
  onsenTier: OnsenPoolTier | null;
}

const MAX_WORLD_COORD = 180;
const ROUND_SCALE = 100;

function round2(n: number): number {
  return Math.round(n * ROUND_SCALE) / ROUND_SCALE;
}

function clampCoord(n: number): number {
  return Math.max(-MAX_WORLD_COORD, Math.min(MAX_WORLD_COORD, n));
}

function normalizeAngle(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return round2(a);
}

/**
 * Validates & normalizes incoming client pose payloads before persisting to Turso DB.
 * Returns `null` if required horizontal coordinates (`x`, `z`) are missing or non-finite.
 */
export function sanitizePlayerPoseInput(raw: unknown): PlayerSavedPose | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawX = Number(obj.x);
  const rawZ = Number(obj.z);
  if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) {
    return null;
  }

  const rawRotY = obj.rotY !== undefined && obj.rotY !== null ? Number(obj.rotY) : 0;
  const rotY = Number.isFinite(rawRotY) ? normalizeAngle(rawRotY) : 0;

  const rawSeat =
    typeof obj.onsenSeatId === 'string' && obj.onsenSeatId.trim()
      ? obj.onsenSeatId.trim()
      : null;
  const resolvedSeat = rawSeat ? resolveOnsenSeatById(rawSeat) : null;
  const onsenSeatId = resolvedSeat ? resolvedSeat.id : null;

  let onsenTier: OnsenPoolTier | null = null;
  if (onsenSeatId) {
    if (obj.onsenTier === 'upper' || obj.onsenTier === 'lower') {
      onsenTier = obj.onsenTier;
    } else {
      onsenTier = resolvedSeat?.tier ?? 'lower';
    }
  }

  return {
    x: round2(clampCoord(rawX)),
    z: round2(clampCoord(rawZ)),
    rotY,
    onsenSeatId,
    onsenTier,
  };
}

/**
 * Parses `users` DB row columns (`last_pos_x`, `last_pos_z`, `last_rot_y`,
 * `last_onsen_seat_id`, `last_onsen_tier`) into a normalized `PlayerSavedPose`,
 * or `null` when the player has never persisted a position yet.
 */
export function parseDbPlayerPose(row: Record<string, unknown> | null | undefined): PlayerSavedPose | null {
  if (!row) return null;
  if (row.last_pos_x === null || row.last_pos_x === undefined) return null;
  if (row.last_pos_z === null || row.last_pos_z === undefined) return null;

  return sanitizePlayerPoseInput({
    x: row.last_pos_x,
    z: row.last_pos_z,
    rotY: row.last_rot_y ?? 0,
    onsenSeatId: row.last_onsen_seat_id ?? null,
    onsenTier: row.last_onsen_tier ?? null,
  });
}

/**
 * Returns `true` only when the player's pose meaningfully changed, preventing redundant DB writes.
 */
export function isPoseSignificantlyDifferent(
  prev: PlayerSavedPose | null | undefined,
  next: PlayerSavedPose | null | undefined
): boolean {
  if (!next) return false;
  if (!prev) return true;
  if (prev.onsenSeatId !== next.onsenSeatId) return true;
  if (prev.onsenTier !== next.onsenTier) return true;

  const dist = Math.hypot(next.x - prev.x, next.z - prev.z);
  if (dist >= 0.25) return true;

  let rotDiff = Math.abs(next.rotY - prev.rotY);
  if (rotDiff > Math.PI) rotDiff = Math.PI * 2 - rotDiff;
  return rotDiff >= 0.25;
}

/**
 * Compact deterministic signature for comparing two DB poses without triggering false updates.
 */
export function serializePlayerPoseKey(pose: PlayerSavedPose | null | undefined): string {
  if (!pose) return '';
  return `${pose.x.toFixed(2)},${pose.z.toFixed(2)},${pose.rotY.toFixed(2)},${pose.onsenSeatId ?? ''},${pose.onsenTier ?? ''}`;
}
