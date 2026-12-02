import {
  COURT_WIDTH,
  GROUND_Y,
  NET_HALF_WIDTH,
  NET_X,
  PLAYER_RADIUS,
  stepLocal2dPlayer,
  type GameEvents,
  type MatchPhase,
  type MatchState,
  type PlayerInput,
  type PlayerSlot,
  type TeamSide,
} from '@/engine/physics/volleyball_2d_physics';
import {
  PITCH_HALF_D,
  PITCH_HALF_W,
  type FootballFrameEvents,
  type FootballMatchPhase,
  type FootballMatchState,
  type FootballSlotId,
  type FootballTeam,
  type TeamControlInput,
} from '@/engine/physics/soccer_3v3_physics';
import type { RenderPitchSnapshot, RenderPlayerFrame } from '@/engine/entities/soccer_pitch_entity';
import type {
  CompactIslandMoveTuple,
  IslandMovePacket,
  RemoteEntitySample,
} from '@/types/network_types';

export const HOST_BROADCAST_HZ = 20;
export const HOST_BROADCAST_INTERVAL_MS = 1000 / HOST_BROADCAST_HZ; // 50 ms
export const FOOTBALL_BROADCAST_INTERVAL_MS = 50;
export const ISLAND_MOVE_BROADCAST_INTERVAL_MS = 90; // ~11.1 Hz (10-12 Hz target for main island)
export const ISLAND_MOVE_TURN_MIN_INTERVAL_MS = 35;
export const ISLAND_MOVE_TURN_DOT_THRESHOLD = 0.72;

export const MIN_ADAPTIVE_INTERP_DELAY_MS = 60;
export const DEFAULT_ADAPTIVE_INTERP_DELAY_MS = 72;
export const MAX_ADAPTIVE_INTERP_DELAY_MS = 150;
export const DEFAULT_SNAPSHOT_RING_SIZE = 6;
export const DEFAULT_INPUT_HISTORY_MAX = 60;

export interface AdaptiveDelayMetrics {
  rttMs?: number;
  jitterMs?: number;
}

/**
 * Adaptive Interpolation Delay Controller (target 60–90ms under normal ping,
 * scaling smoothly with live RTT/jitter and hard-clamped to [60, 150]ms).
 */
export class AdaptiveDelayController {
  private currentDelayMs = DEFAULT_ADAPTIVE_INTERP_DELAY_MS;
  private externalRttMs = 0;
  private hasExternalRtt = false;
  private externalJitterMs = 0;
  private measuredGapMs = HOST_BROADCAST_INTERVAL_MS;
  private measuredJitterMs = 0;
  private lastArrivalMs = 0;

  setNetworkMetrics(metrics: AdaptiveDelayMetrics): void {
    if (typeof metrics.rttMs === 'number' && Number.isFinite(metrics.rttMs) && metrics.rttMs >= 0) {
      this.externalRttMs = metrics.rttMs;
      this.hasExternalRtt = true;
    }
    if (
      typeof metrics.jitterMs === 'number' &&
      Number.isFinite(metrics.jitterMs) &&
      metrics.jitterMs >= 0
    ) {
      this.externalJitterMs = metrics.jitterMs;
    }
    this.recomputeDelay(0.25);
  }

  getExternalRttMs(): number | null {
    return this.hasExternalRtt ? this.externalRttMs : null;
  }

  recordArrival(nowPerfMs: number): void {
    if (this.lastArrivalMs > 0) {
      const gap = nowPerfMs - this.lastArrivalMs;
      if (gap >= 15 && gap <= 250) {
        const diff = Math.abs(gap - this.measuredGapMs);
        this.measuredGapMs = this.measuredGapMs * 0.75 + gap * 0.25;
        this.measuredJitterMs = this.measuredJitterMs * 0.8 + diff * 0.2;
      }
    }
    this.lastArrivalMs = nowPerfMs;
    this.recomputeDelay(0.15);
  }

  private recomputeDelay(slewAlpha: number): void {
    const effectiveJitter = Math.max(this.externalJitterMs, this.measuredJitterMs);
    const rttMargin = Math.max(0, this.externalRttMs - 40) * 0.22;
    const gapMargin = Math.max(0, this.measuredGapMs - HOST_BROADCAST_INTERVAL_MS) * 0.55;
    const rawTarget = MIN_ADAPTIVE_INTERP_DELAY_MS + effectiveJitter * 1.25 + rttMargin + gapMargin;
    const clampedTarget = Math.max(
      MIN_ADAPTIVE_INTERP_DELAY_MS,
      Math.min(MAX_ADAPTIVE_INTERP_DELAY_MS, rawTarget)
    );
    this.currentDelayMs = this.currentDelayMs * (1 - slewAlpha) + clampedTarget * slewAlpha;
  }

  getDelayMs(): number {
    return Math.max(
      MIN_ADAPTIVE_INTERP_DELAY_MS,
      Math.min(MAX_ADAPTIVE_INTERP_DELAY_MS, this.currentDelayMs)
    );
  }

  getExpectedGapMs(): number {
    return Math.max(35, Math.min(120, this.measuredGapMs));
  }

  reset(): void {
    this.currentDelayMs = DEFAULT_ADAPTIVE_INTERP_DELAY_MS;
    this.measuredGapMs = HOST_BROADCAST_INTERVAL_MS;
    this.measuredJitterMs = 0;
    this.lastArrivalMs = 0;
  }
}

export interface TimestampedSnapshot<TSnap> {
  snap: TSnap;
  recvPerfMs: number;
  /** Normalized playback timeline timestamp (derived from Host `simTimeMs` when available, else `recvPerfMs`). */
  playTimeMs: number;
  simTimeMs?: number;
  seq: number;
  hostId?: string;
}

export interface SnapshotBracket<TSnap> {
  from: TimestampedSnapshot<TSnap>;
  to: TimestampedSnapshot<TSnap>;
  latest: TimestampedSnapshot<TSnap>;
  alpha: number;
  extrapolateMs: number;
  delayMs: number;
}

/**
 * Splits a cumulative duration into fixed `<= fixedDt` sub-steps so replaying multi-frame
 * input segments or RTT lead-extrapolation preserves exact Euler gravity parabolas.
 */
export function stepWithFixedSubsteps(
  totalDt: number,
  fixedDt: number,
  stepFn: (dt: number) => void
): void {
  if (!Number.isFinite(totalDt) || totalDt <= 0.0001) return;
  const stepCap = Math.max(0.004, fixedDt);
  let remaining = Math.min(0.3, totalDt);
  let guard = 0;
  while (remaining > 0.0001 && guard < 24) {
    const step = Math.min(stepCap, remaining);
    stepFn(step);
    remaining -= step;
    guard++;
  }
}

/**
 * Timestamped Snapshot Ring Buffer (stores latest 4–6 snapshots) with Adaptive Interpolation Delay
 * and optional Host Simulation-Clock normalization (eliminates TCP/WebSocket packet-bunching judder).
 */
export class SnapshotRingBuffer<TSnap> {
  private readonly capacity: number;
  private readonly delayCtrl = new AdaptiveDelayController();
  private entries: TimestampedSnapshot<TSnap>[] = [];
  private lastSeq = -1;
  private lastHostId: string | null = null;
  private clockOffsetMs: number | null = null;

  constructor(capacity = DEFAULT_SNAPSHOT_RING_SIZE) {
    this.capacity = Math.max(4, Math.min(8, capacity));
  }

  setNetworkMetrics(metrics: AdaptiveDelayMetrics): void {
    this.delayCtrl.setNetworkMetrics(metrics);
  }

  getDelayMs(): number {
    return this.delayCtrl.getDelayMs();
  }

  getExternalRttMs(): number | null {
    return this.delayCtrl.getExternalRttMs();
  }

  size(): number {
    return this.entries.length;
  }

  getLatest(): TimestampedSnapshot<TSnap> | null {
    return this.entries.length > 0 ? this.entries[this.entries.length - 1] : null;
  }

  push(
    snap: TSnap,
    seq: number,
    nowPerfMs: number,
    hostId?: string,
    simTimeMs?: number
  ): boolean {
    const hostChanged = Boolean(hostId && this.lastHostId && hostId !== this.lastHostId);
    const seqRestartedOnNewHost = !hostId && seq <= 5 && this.lastSeq > 15;
    if (hostChanged || seqRestartedOnNewHost) {
      this.entries.length = 0;
      this.lastSeq = -1;
      this.clockOffsetMs = null;
      this.delayCtrl.reset();
    }
    if (seq <= this.lastSeq) return false;

    if (hostId) {
      this.lastHostId = hostId;
    }
    this.lastSeq = seq;
    this.delayCtrl.recordArrival(nowPerfMs);

    const prevEntry = this.entries.length > 0 ? this.entries[this.entries.length - 1] : null;
    let playTimeMs = nowPerfMs;
    const hasSimTime = typeof simTimeMs === 'number' && Number.isFinite(simTimeMs) && simTimeMs >= 0;

    if (hasSimTime) {
      const measuredOffset = nowPerfMs - simTimeMs;
      if (this.clockOffsetMs === null || Math.abs(measuredOffset - this.clockOffsetMs) > 400) {
        this.clockOffsetMs = measuredOffset;
      } else if (measuredOffset < this.clockOffsetMs) {
        // Packet arrived closer to true minimum latency: pull clock offset down smoothly
        this.clockOffsetMs += (measuredOffset - this.clockOffsetMs) * 0.22;
      } else {
        // Delayed/bunched TCP packet: nudge offset up very slowly so playback stays steady 1.0x
        this.clockOffsetMs += (measuredOffset - this.clockOffsetMs) * 0.04;
      }
      playTimeMs = simTimeMs + this.clockOffsetMs;
    }

    if (prevEntry && playTimeMs <= prevEntry.playTimeMs) {
      playTimeMs = prevEntry.playTimeMs + 1;
    }

    this.entries.push({
      snap,
      recvPerfMs: nowPerfMs,
      playTimeMs,
      simTimeMs: hasSimTime ? simTimeMs : undefined,
      seq,
      hostId,
    });
    if (this.entries.length > this.capacity) {
      this.entries.splice(0, this.entries.length - this.capacity);
    }
    return true;
  }

  sampleBracket(nowPerfMs: number): SnapshotBracket<TSnap> | null {
    const len = this.entries.length;
    if (len === 0) return null;

    const rawDelayMs = this.delayCtrl.getDelayMs();
    const latest = this.entries[len - 1];
    if (len === 1) {
      return {
        from: latest,
        to: latest,
        latest,
        alpha: 0,
        extrapolateMs: 0,
        delayMs: rawDelayMs,
      };
    }

    const oldest = this.entries[0];
    // During cold-start warmup (only 2 snapshots in ring), cap delay to available span
    // so playback begins interpolating immediately instead of stalling behind `oldest`.
    const totalSpanMs = Math.max(1, latest.playTimeMs - oldest.playTimeMs);
    const delayMs = len === 2 ? Math.min(rawDelayMs, totalSpanMs) : rawDelayMs;
    const renderTimeMs = nowPerfMs - delayMs;

    if (renderTimeMs <= oldest.playTimeMs) {
      return {
        from: oldest,
        to: oldest,
        latest,
        alpha: 0,
        extrapolateMs: 0,
        delayMs,
      };
    }

    if (renderTimeMs >= latest.playTimeMs) {
      const prev = this.entries[len - 2];
      return {
        from: prev,
        to: latest,
        latest,
        alpha: 1,
        extrapolateMs: Math.max(0, renderTimeMs - latest.playTimeMs),
        delayMs,
      };
    }

    for (let i = len - 2; i >= 0; i--) {
      const a = this.entries[i];
      const b = this.entries[i + 1];
      if (renderTimeMs >= a.playTimeMs && renderTimeMs <= b.playTimeMs) {
        const span = Math.max(1, b.playTimeMs - a.playTimeMs);
        const alpha = Math.max(0, Math.min(1, (renderTimeMs - a.playTimeMs) / span));
        return {
          from: a,
          to: b,
          latest,
          alpha,
          extrapolateMs: 0,
          delayMs,
        };
      }
    }

    return {
      from: latest,
      to: latest,
      latest,
      alpha: 0,
      extrapolateMs: 0,
      delayMs,
    };
  }

  reset(): void {
    this.entries.length = 0;
    this.lastSeq = -1;
    this.lastHostId = null;
    this.clockOffsetMs = null;
    this.delayCtrl.reset();
  }
}

export interface BufferedInputEntry<TInput> {
  seq: number;
  input: TInput;
  dt: number;
  sentAtMs: number;
}

/**
 * Guest-side Input History Buffer (up to 60 inputs) for authoritative `ackSeq` Reconciliation.
 */
export class InputHistoryBuffer<TInput> {
  private readonly maxEntries: number;
  private entries: BufferedInputEntry<TInput>[] = [];
  private lastAckSeq = 0;

  constructor(maxEntries = DEFAULT_INPUT_HISTORY_MAX) {
    this.maxEntries = Math.max(8, maxEntries);
  }

  push(seq: number, input: TInput, dt: number, sentAtMs: number): void {
    if (!Number.isFinite(seq) || seq <= 0 || seq <= this.lastAckSeq) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    const last = this.entries[this.entries.length - 1];
    if (last && last.seq === seq) {
      last.input = input;
      last.dt = Math.min(0.25, last.dt + clampedDt);
      last.sentAtMs = sentAtMs;
      return;
    }
    this.entries.push({ seq, input, dt: clampedDt, sentAtMs });
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
  }

  acknowledge(ackSeq: number): void {
    if (!Number.isFinite(ackSeq) || ackSeq <= this.lastAckSeq) return;
    this.lastAckSeq = ackSeq;
    let keepFrom = 0;
    while (keepFrom < this.entries.length && this.entries[keepFrom].seq <= ackSeq) {
      keepFrom++;
    }
    if (keepFrom > 0) {
      this.entries.splice(0, keepFrom);
    }
  }

  getPending(): ReadonlyArray<BufferedInputEntry<TInput>> {
    return this.entries;
  }

  getLastAckSeq(): number {
    return this.lastAckSeq;
  }

  size(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries.length = 0;
    this.lastAckSeq = 0;
  }
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Encodes an island move packet into the compact 7-element array `[u, x, z, vx, vz, r, w]`
 * with coordinates, velocities, and facing angle rounded to 2 decimal places.
 */
export function encodeCompactIslandMove(pkt: IslandMovePacket): CompactIslandMoveTuple {
  return [
    pkt.userId,
    r2(pkt.x),
    r2(pkt.z),
    r2(pkt.vx ?? 0),
    r2(pkt.vz ?? 0),
    r2(pkt.rotY ?? 0),
    pkt.isWalking ? 1 : 0,
  ];
}

/**
 * Decodes either:
 * 1. Compact array `[u, x, z, vx, vz, r, w]`
 * 2. Envelope `{ d: [u, x, z, vx, vz, r, w] }`
 * 3. Legacy object `{ userId, x, y?, z, vx?, vz?, rotY?, isWalking }`
 */
export function decodeCompactIslandMove(raw: unknown): IslandMovePacket | null {
  if (!raw) return null;

  const tupleCandidate = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && Array.isArray((raw as { d?: unknown }).d)
      ? (raw as { d: unknown[] }).d
      : null;

  if (tupleCandidate && tupleCandidate.length >= 7) {
    const userId = Number(tupleCandidate[0]);
    const x = Number(tupleCandidate[1]);
    const z = Number(tupleCandidate[2]);
    const vx = Number(tupleCandidate[3]);
    const vz = Number(tupleCandidate[4]);
    const rotY = Number(tupleCandidate[5]);
    const isWalking = Number(tupleCandidate[6]) === 1 || tupleCandidate[6] === true;
    if (
      !Number.isFinite(userId) ||
      userId <= 0 ||
      !Number.isFinite(x) ||
      !Number.isFinite(z)
    ) {
      return null;
    }
    return {
      userId,
      x,
      z,
      vx: Number.isFinite(vx) ? vx : 0,
      vz: Number.isFinite(vz) ? vz : 0,
      rotY: Number.isFinite(rotY) ? rotY : 0,
      isWalking,
    };
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.userId !== 'number' || !Number.isFinite(obj.userId)) return null;
    const x = Number(obj.x);
    const z = Number(obj.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const y = typeof obj.y === 'number' && Number.isFinite(obj.y) ? obj.y : undefined;
    return {
      userId: obj.userId,
      x,
      y,
      z,
      vx: typeof obj.vx === 'number' && Number.isFinite(obj.vx) ? obj.vx : 0,
      vz: typeof obj.vz === 'number' && Number.isFinite(obj.vz) ? obj.vz : 0,
      rotY: typeof obj.rotY === 'number' && Number.isFinite(obj.rotY) ? obj.rotY : 0,
      isWalking: Boolean(obj.isWalking),
    };
  }

  return null;
}

/**
 * Decides whether to emit an island `move` broadcast at 10-12 Hz (90ms) while sending
 * immediately on start-walk, stop-walk, or sudden direction turn.
 */
export function shouldSendIslandMoveBroadcast(params: {
  nowMs: number;
  lastSentAtMs: number;
  isWalking: boolean;
  wasWalking: boolean;
  dx: number;
  dz: number;
  lastDx: number;
  lastDz: number;
  intervalMs?: number;
}): boolean {
  const {
    nowMs,
    lastSentAtMs,
    isWalking,
    wasWalking,
    dx,
    dz,
    lastDx,
    lastDz,
    intervalMs = ISLAND_MOVE_BROADCAST_INTERVAL_MS,
  } = params;

  if (!isWalking && !wasWalking) return false;
  // Immediate transmit when stopping or starting movement
  if (isWalking !== wasWalking) return true;

  const elapsed = nowMs - lastSentAtMs;
  if (elapsed >= intervalMs) return true;

  // Immediate transmit on sudden direction turn (dot product < 0.72, i.e. > ~44 deg)
  if (elapsed >= ISLAND_MOVE_TURN_MIN_INTERVAL_MS) {
    const curLen = Math.hypot(dx, dz);
    const prevLen = Math.hypot(lastDx, lastDz);
    if (curLen > 0.01 && prevLen > 0.01) {
      const dot = (dx * lastDx + dz * lastDz) / (curLen * prevLen);
      if (dot < ISLAND_MOVE_TURN_DOT_THRESHOLD) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Random 50-350ms jitter delay to prevent simultaneous `hello` reply broadcast storms.
 */
export function computeHelloReplyJitterMs(rng: () => number = Math.random): number {
  const r = Math.max(0, Math.min(0.999999, rng()));
  return 50 + Math.floor(r * 301);
}

export function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngleRad(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * 60 FPS Remote Island Character State Interpolator.
 * Buffers network `move` packets outside React so remote avatars glide smoothly at 60 FPS
 * with zero `useState` updates per frame.
 */
export class IslandEntityInterpolator {
  private readonly samples = new Map<number, RemoteEntitySample>();
  private readonly broadcastIntervalMs: number;

  constructor(broadcastIntervalMs = ISLAND_MOVE_BROADCAST_INTERVAL_MS) {
    this.broadcastIntervalMs = broadcastIntervalMs;
  }

  recordMove(pkt: IslandMovePacket, nowPerfMs: number): void {
    const prev = this.samples.get(pkt.userId);
    const nextY = typeof pkt.y === 'number' ? pkt.y : prev?.y ?? 0;
    this.samples.set(pkt.userId, {
      x: pkt.x,
      y: nextY,
      z: pkt.z,
      prevX: prev ? prev.x : pkt.x,
      prevY: prev ? prev.y : nextY,
      prevZ: prev ? prev.z : pkt.z,
      vx: pkt.vx ?? 0,
      vz: pkt.vz ?? 0,
      rotY: pkt.rotY ?? prev?.rotY ?? 0,
      isWalking: Boolean(pkt.isWalking),
      updatedAt: nowPerfMs,
    });
  }

  getSample(userId: number): RemoteEntitySample | undefined {
    return this.samples.get(userId);
  }

  delete(userId: number): void {
    this.samples.delete(userId);
  }

  clear(): void {
    this.samples.clear();
  }

  /**
   * Computes smoothed 60 FPS target pose for a remote island entity.
   */
  samplePose(
    userId: number,
    currentX: number,
    currentY: number,
    currentZ: number,
    currentRotY: number,
    nowPerfMs: number,
    dt: number
  ): { x: number; y: number; z: number; rotY: number; isWalking: boolean } | null {
    const entry = this.samples.get(userId);
    if (!entry) return null;

    const ageMs = Math.max(0, nowPerfMs - entry.updatedAt);
    const teleported = Math.hypot(entry.x - currentX, entry.z - currentZ) > 9.0;
    if (teleported) {
      return {
        x: entry.x,
        y: entry.y,
        z: entry.z,
        rotY: entry.rotY,
        isWalking: entry.isWalking && ageMs < 900,
      };
    }

    const alpha = Math.min(1, ageMs / this.broadcastIntervalMs);
    let targetX = lerpScalar(entry.prevX, entry.x, alpha);
    const targetY = lerpScalar(entry.prevY, entry.y, alpha);
    let targetZ = lerpScalar(entry.prevZ, entry.z, alpha);

    if (ageMs > this.broadcastIntervalMs && entry.isWalking && ageMs < 350) {
      const extraSec = Math.min(0.06, (ageMs - this.broadcastIntervalMs) / 1000);
      targetX = entry.x + entry.vx * extraSec;
      targetZ = entry.z + entry.vz * extraSec;
    }

    const smoothFactor = 1 - Math.exp(-14 * Math.min(0.05, Math.max(0.001, dt)));
    return {
      x: lerpScalar(currentX, targetX, smoothFactor),
      y: lerpScalar(currentY, targetY, smoothFactor),
      z: lerpScalar(currentZ, targetZ, smoothFactor),
      rotY: lerpAngleRad(currentRotY, entry.rotY, smoothFactor),
      isWalking: entry.isWalking && ageMs < 900,
    };
  }
}

export interface NetPlayerSnapshot {
  s: PlayerSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  f: 1 | -1;
  dt: number;
  dd: 1 | -1;
  sp: number;
  ap: number;
  bot?: 1;
}

export interface NetStateSnapshot {
  seq: number;
  hid?: string;
  ts: number;
  /** Host monotonic simulation time in ms (for jitter-free Ring Buffer interpolation). */
  st?: number;
  ph: MatchPhase;
  pt: number;
  sb: number;
  sr: number;
  sv: TeamSide;
  ls: TeamSide | null;
  w: TeamSide | null;
  rh: number;
  bx: number;
  by: number;
  bvx: number;
  bvy: number;
  br: number;
  bsp: 0 | 1;
  pl: NetPlayerSnapshot[];
  ackSeq?: Record<string, number>;
  ev?: GameEvents;
}

export function packNetState(
  state: MatchState,
  seq: number,
  events?: GameEvents,
  hostId?: string,
  ackSeq?: Record<string, number>,
  simTimeMs?: number
): NetStateSnapshot {
  const hasEv =
    events &&
    Boolean(events.hit || events.spike || events.dive || events.scored || events.matchWon);
  const hasAck = Boolean(ackSeq && Object.keys(ackSeq).length > 0);
  const hasSim = typeof simTimeMs === 'number' && Number.isFinite(simTimeMs) && simTimeMs >= 0;

  return {
    seq,
    hid: hostId,
    ts: Date.now(),
    st: hasSim ? Math.round(simTimeMs) : undefined,
    ph: state.phase,
    pt: r2(state.phaseTimer),
    sb: state.scoreBlue,
    sr: state.scoreRed,
    sv: state.servingTeam,
    ls: state.lastScoringTeam,
    w: state.winner,
    rh: state.rallyHits,
    bx: r1(state.ball.x),
    by: r1(state.ball.y),
    bvx: r1(state.ball.vx),
    bvy: r1(state.ball.vy),
    br: r2(state.ball.rotation),
    bsp: state.ball.isSpiked ? 1 : 0,
    pl: state.players.map((p) => ({
      s: p.slot,
      x: r1(p.x),
      y: r1(p.y),
      vx: r1(p.vx),
      vy: r1(p.vy),
      f: p.facing,
      dt: r2(p.diveTimer),
      dd: p.diveDir,
      sp: r2(p.spikeTimer),
      ap: r2(p.animPhase),
      bot: p.isBot ? 1 : undefined,
    })),
    ackSeq: hasAck ? { ...ackSeq } : undefined,
    ev: hasEv ? events : undefined,
  };
}

const VB2D_FIXED_DT = 1 / 60;
const VB2D_GRAVITY_BALL = 940;

/**
 * Timestamped Ring-Buffer Interpolator (6 snapshots + Adaptive 60–90ms Delay, clamped <=150ms)
 * + Local Client-Side Prediction with `ackSeq` Input History Replay & Smooth Reconciliation for 2D Volleyball.
 */
export class ClientStateInterpolator {
  private readonly ring = new SnapshotRingBuffer<NetStateSnapshot>(DEFAULT_SNAPSHOT_RING_SIZE);
  private readonly inputHistory = new InputHistoryBuffer<PlayerInput>(DEFAULT_INPUT_HISTORY_MAX);
  private pendingRallyReset = false;
  private lastLocalInputSeq = 0;

  setNetworkMetrics(metrics: AdaptiveDelayMetrics): void {
    this.ring.setNetworkMetrics(metrics);
  }

  getInterpolationDelayMs(): number {
    return this.ring.getDelayMs();
  }

  getPendingInputCount(): number {
    return this.inputHistory.size();
  }

  recordLocalInput(seq: number, input: PlayerInput, dt: number, nowPerfMs: number): void {
    this.lastLocalInputSeq = Math.max(this.lastLocalInputSeq, seq);
    this.inputHistory.push(seq, { ...input }, dt, nowPerfMs);
  }

  reset(): void {
    this.ring.reset();
    this.inputHistory.clear();
    this.pendingRallyReset = false;
    this.lastLocalInputSeq = 0;
  }

  pushSnapshot(snap: NetStateSnapshot, nowPerfMs: number): boolean {
    const prevLatest = this.ring.getLatest()?.snap ?? null;
    const accepted = this.ring.push(snap, snap.seq, nowPerfMs, snap.hid, snap.st);
    if (!accepted) return false;
    if (prevLatest && snap.ph === 'serve_wait' && prevLatest.ph !== 'serve_wait') {
      this.pendingRallyReset = true;
    }
    return true;
  }

  applyInterpolated(
    target: MatchState,
    nowPerfMs: number,
    dt: number,
    localPrediction?: { slot: PlayerSlot; input: PlayerInput; inputSeq?: number }
  ): boolean {
    let localDived = false;
    if (
      localPrediction &&
      target.phase !== 'finished' &&
      target.phase !== 'point_pause'
    ) {
      if (typeof localPrediction.inputSeq === 'number' && localPrediction.inputSeq > 0) {
        this.recordLocalInput(localPrediction.inputSeq, localPrediction.input, dt, nowPerfMs);
      }
      const mePl = target.players.find(
        (p) => p.slot === localPrediction.slot && !p.isBot
      );
      if (mePl) {
        localDived = stepLocal2dPlayer(mePl, localPrediction.input, dt);
      }
    }

    const bracket = this.ring.sampleBracket(nowPerfMs);
    if (!bracket) return localDived;

    const latestSnap = bracket.latest.snap;
    const a = bracket.from.snap;
    const b = bracket.to.snap;
    const alpha = bracket.alpha;
    const extraSec = Math.min(0.08, bracket.extrapolateMs / 1000);

    if (target.screenShake > 0) {
      target.screenShake = Math.max(0, target.screenShake - dt * 3.5);
    }

    // Apply discrete authoritative match state from newest snapshot immediately
    target.phase = latestSnap.ph;
    target.phaseTimer = latestSnap.pt;
    target.scoreBlue = latestSnap.sb;
    target.scoreRed = latestSnap.sr;
    target.servingTeam = latestSnap.sv;
    target.lastScoringTeam = latestSnap.ls;
    target.winner = latestSnap.w;
    target.rallyHits = latestSnap.rh;

    const ballTeleported =
      Math.hypot(b.bx - a.bx, b.by - a.by) > 280 ||
      (b.ph === 'serve_wait' && a.ph !== 'serve_wait');

    if (ballTeleported) {
      target.ball.x = b.bx;
      target.ball.y = b.by;
    } else if (extraSec <= 0) {
      target.ball.x = a.bx + (b.bx - a.bx) * alpha;
      target.ball.y = a.by + (b.by - a.by) * alpha;
    } else {
      // Parabolic gravity extrapolation during brief buffer underruns
      const predX = b.bx + b.bvx * extraSec;
      const predY = b.by + b.bvy * extraSec + 0.5 * VB2D_GRAVITY_BALL * extraSec * extraSec;
      target.ball.x = Math.max(31, Math.min(COURT_WIDTH - 31, predX));
      target.ball.y = Math.max(49, Math.min(GROUND_Y - 31, predY));
    }

    target.ball.vx = b.bvx;
    target.ball.vy = b.bvy;
    target.ball.isSpiked = b.bsp === 1;
    target.ball.rotation += b.bvx * 0.014 * dt;

    const isRallyReset = this.pendingRallyReset;
    this.pendingRallyReset = false;

    const measuredRttMs = this.ring.getExternalRttMs();
    const rttSec = Math.max(0.012, Math.min(0.22, (measuredRttMs ?? 60) / 1000));
    const sinceRecvSec = Math.max(0, Math.min(0.12, (nowPerfMs - bracket.latest.recvPerfMs) / 1000));
    const dtLead = Math.min(0.24, rttSec + sinceRecvSec);

    for (const latestP of latestSnap.pl) {
      const lp = target.players.find((p) => p.slot === latestP.s);
      if (!lp) continue;
      lp.isBot = latestP.bot === 1;
      lp.spikeTimer = latestP.sp;

      if (localPrediction && lp.slot === localPrediction.slot && !lp.isBot) {
        const ackVal = latestSnap.ackSeq?.[localPrediction.slot];
        if (typeof ackVal === 'number' && ackVal > 0) {
          this.inputHistory.acknowledge(ackVal);
        }

        const simPlayer = {
          ...lp,
          x: latestP.x,
          y: latestP.y,
          vx: latestP.vx,
          vy: latestP.vy,
          facing: latestP.f,
          diveTimer: latestP.dt,
          diveDir: latestP.dd,
          spikeTimer: latestP.sp,
        };

        const pendingList = this.inputHistory.getPending();
        if (pendingList.length > 0) {
          let pendingTotalDt = 0;
          for (const entry of pendingList) pendingTotalDt += entry.dt;
          const preLeadDt = Math.max(0, dtLead - pendingTotalDt);
          if (preLeadDt > 0.001) {
            const preInput: PlayerInput = {
              left: latestP.vx < -20,
              right: latestP.vx > 20,
              jump: false,
              down: false,
              action: false,
            };
            stepWithFixedSubsteps(preLeadDt, VB2D_FIXED_DT, (subDt) => {
              stepLocal2dPlayer(simPlayer, preInput, subDt);
            });
          }
          for (const entry of pendingList) {
            stepWithFixedSubsteps(entry.dt, VB2D_FIXED_DT, (subDt) => {
              stepLocal2dPlayer(simPlayer, entry.input, subDt);
            });
          }
        } else if (target.phase !== 'point_pause' && target.phase !== 'finished') {
          const allowRejump = localPrediction.input.jump && lp.y < GROUND_Y - 4;
          const extrapInput: PlayerInput = {
            left: localPrediction.input.left,
            right: localPrediction.input.right,
            down: localPrediction.input.down,
            jump: allowRejump,
            action: false,
          };
          stepWithFixedSubsteps(dtLead, VB2D_FIXED_DT, (subDt) => {
            stepLocal2dPlayer(simPlayer, extrapInput, subDt);
          });
        }

        const authX = simPlayer.x;
        const authY = simPlayer.y;
        const authVx = simPlayer.vx;
        const authVy = simPlayer.vy;

        const errX = authX - lp.x;
        const errY = authY - lp.y;
        const errPx = Math.hypot(errX, errY);

        if (isRallyReset || errPx > 200) {
          lp.x = authX;
          lp.y = authY;
          lp.vx = authVx;
          lp.vy = authVy;
          if (isRallyReset) {
            this.inputHistory.clear();
          }
        } else {
          const corr = 1 - Math.exp(-dt / 0.09);
          if (Math.abs(errX) > 10) {
            lp.x += errX * corr;
          }
          const groundedLocally = lp.y >= GROUND_Y - 1 && !localPrediction.input.jump;
          if (Math.abs(errY) > (groundedLocally ? 55 : 14)) {
            lp.y = Math.min(GROUND_Y, lp.y + errY * corr);
          }
        }
        continue;
      }

      const bp = b.pl.find((p) => p.s === latestP.s) || latestP;
      const ap = a.pl.find((p) => p.s === latestP.s) || bp;
      const jumpedFar = Math.hypot(bp.x - ap.x, bp.y - ap.y) > 240;

      if (jumpedFar || (b.ph === 'serve_wait' && a.ph !== 'serve_wait')) {
        lp.x = bp.x;
        lp.y = bp.y;
      } else if (extraSec <= 0) {
        lp.x = ap.x + (bp.x - ap.x) * alpha;
        lp.y = ap.y + (bp.y - ap.y) * alpha;
      } else {
        lp.x = bp.x + bp.vx * extraSec;
        lp.y = Math.min(GROUND_Y, bp.y + bp.vy * extraSec);
      }

      lp.vx = bp.vx;
      lp.vy = bp.vy;
      lp.facing = bp.f;
      lp.diveTimer = bp.dt;
      lp.diveDir = bp.dd;
      lp.spikeTimer = bp.sp;
      if (Math.abs(bp.vx) > 20) {
        lp.animPhase += dt * 15;
      } else {
        lp.animPhase += dt * 3.5;
      }
    }
    return localDived;
  }
}

export interface FootballCompactPlayerSnap {
  id: FootballSlotId;
  b?: 1;
  cp?: 1;
  x: number;
  z: number;
  vx: number;
  vz: number;
  y: number;
  st: number;
  ch: number;
  sl: number;
}

export interface FootballNetSnapshot {
  seq: number;
  hid?: string;
  ts: number;
  /** Host monotonic simulation time in ms (eliminates TCP packet-bunching judder). */
  st?: number;
  ph: FootballMatchPhase;
  tm: number;
  sb: number;
  sr: number;
  w: FootballTeam | null;
  bx: number;
  by: number;
  bz: number;
  bvx: number;
  bvz: number;
  pw: 0 | 1;
  pl: FootballCompactPlayerSnap[];
  ackSeq?: Record<string, number>;
  gs?: Partial<Record<FootballSlotId, number>>;
  ev?: FootballFrameEvents;
}

export function serializeFootballSnapshot(
  state: FootballMatchState,
  seq: number,
  accumEvents?: FootballFrameEvents,
  hostId?: string,
  ackSeq?: Record<string, number>,
  simTimeMs?: number
): FootballNetSnapshot {
  const includeGoalsMap =
    Boolean(accumEvents?.goalTeam) || state.phase === 'finished' || state.phase === 'tie_to_penalty';
  const hasAck = Boolean(ackSeq && Object.keys(ackSeq).length > 0);
  const hasSim = typeof simTimeMs === 'number' && Number.isFinite(simTimeMs) && simTimeMs >= 0;
  return {
    seq,
    hid: hostId,
    ts: Date.now(),
    st: hasSim ? Math.round(simTimeMs) : undefined,
    ph: state.phase,
    tm: Math.round(state.timeRemaining * 10) / 10,
    sb: state.scoreBlue,
    sr: state.scoreRed,
    w: state.winner,
    bx: r2(state.ball.x),
    by: r2(state.ball.y),
    bz: r2(state.ball.z),
    bvx: r2(state.ball.vx),
    bvz: r2(state.ball.vz),
    pw: state.ball.isPowerShot ? 1 : 0,
    pl: state.players.map((p) => ({
      id: p.id,
      b: p.isBot ? 1 : undefined,
      cp: p.callForPassTimer > 0.05 ? 1 : undefined,
      x: r2(p.x),
      z: r2(p.z),
      vx: r2(p.vx),
      vz: r2(p.vz),
      y: r2(p.facingYaw),
      st: Math.round(p.stamina),
      ch: Math.round(p.shootCharge),
      sl: r2(p.slideTimer),
    })),
    ackSeq: hasAck ? { ...ackSeq } : undefined,
    gs: includeGoalsMap ? { ...state.goalsBySlot } : undefined,
    ev: accumEvents && Object.keys(accumEvents).length > 0 ? accumEvents : undefined,
  };
}

interface PredictedFootballLocalState {
  slot: FootballSlotId;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  stamina: number;
  shootCharge: number;
  slideTimer: number;
}

function stepPredictedFootballPlayer(
  pm: PredictedFootballLocalState,
  inp: TeamControlInput,
  dt: number,
  hostSlideTimer: number,
  hostVx: number,
  hostVz: number,
  hostCharge: number
): void {
  const clampedDt = Math.min(0.05, Math.max(0.001, dt));
  const moveLen = Math.hypot(inp.moveX, inp.moveZ);
  if (hostSlideTimer > 0.02) {
    pm.vx = hostVx;
    pm.vz = hostVz;
  } else if (moveLen > 0.08) {
    const nx = inp.moveX / Math.max(1, moveLen);
    const nz = inp.moveZ / Math.max(1, moveLen);
    const canSprint = inp.sprint && pm.stamina > 6;
    const speed = canSprint ? 7.05 * 1.38 : 7.05;
    pm.vx = nx * speed;
    pm.vz = nz * speed;
    pm.yaw = Math.atan2(nz, nx);
    pm.stamina = canSprint
      ? Math.max(0, pm.stamina - clampedDt * 26)
      : Math.min(100, pm.stamina + clampedDt * 14);
  } else {
    const damp = Math.pow(0.72, clampedDt * 60);
    pm.vx *= damp;
    pm.vz *= damp;
    pm.stamina = Math.min(100, pm.stamina + clampedDt * 20);
  }
  pm.x = Math.max(-PITCH_HALF_W + 0.45, Math.min(PITCH_HALF_W - 0.45, pm.x + pm.vx * clampedDt));
  pm.z = Math.max(-PITCH_HALF_D + 0.45, Math.min(PITCH_HALF_D - 0.45, pm.z + pm.vz * clampedDt));
  pm.shootCharge = inp.shootCharging
    ? Math.min(100, pm.shootCharge + clampedDt * 118)
    : hostCharge;
}

const FB_FIXED_DT = 1 / 60;

/**
 * 60 FPS Timestamped Ring-Buffer Interpolator (6 frames + Adaptive 60–90ms Delay, clamped <=150ms)
 * + Guest Prediction & RTT-Aware `ackSeq` Input History Replay Reconciliation for 6-Player Street Football (`match_3v3`).
 */
export class FootballStateInterpolator {
  private readonly ring = new SnapshotRingBuffer<FootballNetSnapshot>(DEFAULT_SNAPSHOT_RING_SIZE);
  private readonly inputHistory = new InputHistoryBuffer<TeamControlInput>(
    DEFAULT_INPUT_HISTORY_MAX
  );
  private predictedMe: PredictedFootballLocalState | null = null;
  private pendingGoalReset = false;

  setNetworkMetrics(metrics: AdaptiveDelayMetrics): void {
    this.ring.setNetworkMetrics(metrics);
  }

  getInterpolationDelayMs(): number {
    return this.ring.getDelayMs();
  }

  getPendingInputCount(): number {
    return this.inputHistory.size();
  }

  recordLocalInput(seq: number, input: TeamControlInput, dt: number, nowPerfMs: number): void {
    this.inputHistory.push(seq, { ...input }, dt, nowPerfMs);
  }

  pushSnapshot(snap: FootballNetSnapshot, nowPerfMs: number): boolean {
    const prevLatest = this.ring.getLatest()?.snap ?? null;
    const accepted = this.ring.push(snap, snap.seq, nowPerfMs, snap.hid, snap.st);
    if (!accepted) return false;
    if (prevLatest && snap.ph === 'goal_celebration' && prevLatest.ph !== 'goal_celebration') {
      this.pendingGoalReset = true;
    }
    return true;
  }

  sample(
    nowPerfMs: number,
    localPrediction?: {
      slot: FootballSlotId;
      input: TeamControlInput;
      dt: number;
      inputSeq?: number;
    }
  ): RenderPitchSnapshot | null {
    const bracket = this.ring.sampleBracket(nowPerfMs);
    if (!bracket) return null;

    const latestSnap = bracket.latest.snap;
    const a = bracket.from.snap;
    const b = bracket.to.snap;
    const t = bracket.alpha;
    const extraSec = Math.min(0.08, bracket.extrapolateMs / 1000);

    const ballJump =
      Math.hypot(b.bx - a.bx, b.bz - a.bz) > 8.5 ||
      (b.ph === 'goal_celebration' && a.ph !== 'goal_celebration');

    let ballX: number;
    let ballY: number;
    let ballZ: number;
    if (ballJump) {
      ballX = b.bx;
      ballY = b.by;
      ballZ = b.bz;
    } else if (extraSec <= 0) {
      ballX = a.bx + (b.bx - a.bx) * t;
      ballY = a.by + (b.by - a.by) * t;
      ballZ = a.bz + (b.bz - a.bz) * t;
    } else {
      ballX = Math.max(-PITCH_HALF_W, Math.min(PITCH_HALF_W, b.bx + b.bvx * extraSec));
      ballY = b.by;
      ballZ = Math.max(-PITCH_HALF_D, Math.min(PITCH_HALF_D, b.bz + b.bvz * extraSec));
    }

    const isGoalReset = this.pendingGoalReset;
    this.pendingGoalReset = false;

    const measuredRttMs = this.ring.getExternalRttMs();
    const rttSec = Math.max(0.012, Math.min(0.22, (measuredRttMs ?? 60) / 1000));
    const sinceRecvSec = Math.max(0, Math.min(0.12, (nowPerfMs - bracket.latest.recvPerfMs) / 1000));
    const dtLead = Math.min(0.24, rttSec + sinceRecvSec);

    const players: RenderPlayerFrame[] = latestSnap.pl.map((latestP) => {
      if (
        localPrediction &&
        latestP.id === localPrediction.slot &&
        latestP.b !== 1 &&
        latestSnap.ph === 'playing'
      ) {
        const dt = Math.min(0.05, Math.max(0.001, localPrediction.dt));
        const inp = localPrediction.input;
        if (typeof localPrediction.inputSeq === 'number' && localPrediction.inputSeq > 0) {
          this.recordLocalInput(localPrediction.inputSeq, inp, dt, nowPerfMs);
        }

        if (!this.predictedMe || this.predictedMe.slot !== latestP.id) {
          this.predictedMe = {
            slot: latestP.id,
            x: latestP.x,
            z: latestP.z,
            vx: latestP.vx,
            vz: latestP.vz,
            yaw: latestP.y,
            stamina: latestP.st,
            shootCharge: latestP.ch,
            slideTimer: latestP.sl,
          };
        }
        const pm = this.predictedMe;
        stepPredictedFootballPlayer(pm, inp, dt, latestP.sl, latestP.vx, latestP.vz, latestP.ch);

        // Authoritative Reconciliation: prune acked inputs, replay pending or advance live held input by dtLead
        const ackVal = latestSnap.ackSeq?.[localPrediction.slot];
        if (typeof ackVal === 'number' && ackVal > 0) {
          this.inputHistory.acknowledge(ackVal);
        }

        const replayState: PredictedFootballLocalState = {
          slot: latestP.id,
          x: latestP.x,
          z: latestP.z,
          vx: latestP.vx,
          vz: latestP.vz,
          yaw: latestP.y,
          stamina: latestP.st,
          shootCharge: latestP.ch,
          slideTimer: latestP.sl,
        };
        let replaySlide = latestP.sl;

        const pendingList = this.inputHistory.getPending();
        if (pendingList.length > 0) {
          let pendingTotalDt = 0;
          for (const entry of pendingList) pendingTotalDt += entry.dt;
          const preLeadDt = Math.max(0, dtLead - pendingTotalDt);
          if (preLeadDt > 0.001) {
            const vMag = Math.hypot(latestP.vx, latestP.vz);
            const preInput: TeamControlInput = {
              moveX: vMag > 0.5 ? latestP.vx / vMag : 0,
              moveZ: vMag > 0.5 ? latestP.vz / vMag : 0,
              passSeq: 0,
              shootCharging: false,
              shootSeq: 0,
              sprint: vMag > 7.6,
              tackleSeq: 0,
            };
            stepWithFixedSubsteps(preLeadDt, FB_FIXED_DT, (subDt) => {
              stepPredictedFootballPlayer(
                replayState,
                preInput,
                subDt,
                replaySlide,
                latestP.vx,
                latestP.vz,
                latestP.ch
              );
              replaySlide = Math.max(0, replaySlide - subDt);
            });
          }
          for (const pending of pendingList) {
            stepWithFixedSubsteps(pending.dt, FB_FIXED_DT, (subDt) => {
              stepPredictedFootballPlayer(
                replayState,
                pending.input,
                subDt,
                replaySlide,
                latestP.vx,
                latestP.vz,
                latestP.ch
              );
              replaySlide = Math.max(0, replaySlide - subDt);
            });
          }
        } else {
          stepWithFixedSubsteps(dtLead, FB_FIXED_DT, (subDt) => {
            stepPredictedFootballPlayer(
              replayState,
              inp,
              subDt,
              replaySlide,
              latestP.vx,
              latestP.vz,
              latestP.ch
            );
            replaySlide = Math.max(0, replaySlide - subDt);
          });
        }

        const authX = replayState.x;
        const authZ = replayState.z;
        const authVx = replayState.vx;
        const authVz = replayState.vz;

        const errDist = Math.hypot(authX - pm.x, authZ - pm.z);
        if (isGoalReset || errDist > 3.5) {
          pm.x = authX;
          pm.z = authZ;
          pm.vx = authVx;
          pm.vz = authVz;
          if (isGoalReset) this.inputHistory.clear();
        } else if (errDist > 0.22) {
          const corr = 1 - Math.exp(-dt / 0.09);
          pm.x += (authX - pm.x) * corr;
          pm.z += (authZ - pm.z) * corr;
        }
        pm.stamina += (latestP.st - pm.stamina) * 0.18;

        return {
          id: latestP.id,
          isBot: false,
          x: pm.x,
          z: pm.z,
          vx: pm.vx,
          vz: pm.vz,
          yaw: pm.yaw,
          stamina: Math.round(pm.stamina),
          shootCharge: Math.round(pm.shootCharge),
          slideTimer: latestP.sl,
          callForPass: latestP.cp === 1,
        };
      }

      const bp = b.pl.find((x) => x.id === latestP.id) || latestP;
      const ap = a.pl.find((x) => x.id === latestP.id) || bp;
      const pJump = Math.hypot(bp.x - ap.x, bp.z - ap.z) > 6.5;
      let px: number;
      let pz: number;
      if (pJump) {
        px = bp.x;
        pz = bp.z;
      } else if (extraSec <= 0) {
        px = ap.x + (bp.x - ap.x) * t;
        pz = ap.z + (bp.z - ap.z) * t;
      } else {
        const extraP = Math.min(0.06, extraSec);
        px = Math.max(-PITCH_HALF_W + 0.45, Math.min(PITCH_HALF_W - 0.45, bp.x + bp.vx * extraP));
        pz = Math.max(-PITCH_HALF_D + 0.45, Math.min(PITCH_HALF_D - 0.45, bp.z + bp.vz * extraP));
      }
      return {
        id: bp.id,
        isBot: bp.b === 1,
        x: px,
        z: pz,
        vx: bp.vx,
        vz: bp.vz,
        yaw: lerpAngleRad(ap.y, bp.y, pJump ? 1 : t),
        stamina: bp.st,
        shootCharge: bp.ch,
        slideTimer: bp.sl,
        callForPass: bp.cp === 1,
      };
    });

    return {
      ballX,
      ballY,
      ballZ,
      ballVx: b.bvx,
      ballVz: b.bvz,
      isPowerShot: b.pw === 1,
      players,
    };
  }

  reset(): void {
    this.ring.reset();
    this.inputHistory.clear();
    this.predictedMe = null;
    this.pendingGoalReset = false;
  }
}
