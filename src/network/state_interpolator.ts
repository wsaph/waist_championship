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
import type { IslandMovePacket, RemoteEntitySample } from '@/types/network_types';

export const HOST_BROADCAST_HZ = 20;
export const HOST_BROADCAST_INTERVAL_MS = 1000 / HOST_BROADCAST_HZ; // 50 ms
export const FOOTBALL_BROADCAST_INTERVAL_MS = 50;

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;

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

  constructor(broadcastIntervalMs = 100) {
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
  ev?: GameEvents;
}

export function packNetState(
  state: MatchState,
  seq: number,
  events?: GameEvents,
  hostId?: string
): NetStateSnapshot {
  const hasEv =
    events &&
    Boolean(events.hit || events.spike || events.dive || events.scored || events.matchWon);

  return {
    seq,
    hid: hostId,
    ts: Date.now(),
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
    ev: hasEv ? events : undefined,
  };
}

/**
 * Client-Side Linear Interpolation (Lerp) + Local Client-Side Prediction Buffer for 2D Volleyball.
 */
export class ClientStateInterpolator {
  private prevSnap: NetStateSnapshot | null = null;
  private currSnap: NetStateSnapshot | null = null;
  private currRecvPerfMs = 0;
  private expectedIntervalMs = HOST_BROADCAST_INTERVAL_MS;
  private lastSeq = -1;
  private lastHostId: string | null = null;

  reset(): void {
    this.prevSnap = null;
    this.currSnap = null;
    this.currRecvPerfMs = 0;
    this.lastSeq = -1;
    this.lastHostId = null;
  }

  pushSnapshot(snap: NetStateSnapshot, nowPerfMs: number): boolean {
    const hostChanged = Boolean(snap.hid && this.lastHostId && snap.hid !== this.lastHostId);
    const seqRestartedOnNewHost = !snap.hid && snap.seq <= 5 && this.lastSeq > 15;
    if (hostChanged || seqRestartedOnNewHost) {
      this.lastSeq = -1;
    }
    if (snap.seq <= this.lastSeq) return false;
    if (snap.hid) {
      this.lastHostId = snap.hid;
    }

    if (this.currSnap) {
      const measuredGap = nowPerfMs - this.currRecvPerfMs;
      if (measuredGap >= 25 && measuredGap <= 130) {
        this.expectedIntervalMs = this.expectedIntervalMs * 0.75 + measuredGap * 0.25;
      }
      this.prevSnap = this.currSnap;
    } else {
      this.prevSnap = snap;
    }

    this.currSnap = snap;
    this.currRecvPerfMs = nowPerfMs;
    this.lastSeq = snap.seq;
    return true;
  }

  applyInterpolated(
    target: MatchState,
    nowPerfMs: number,
    dt: number,
    localPrediction?: { slot: PlayerSlot; input: PlayerInput }
  ): boolean {
    let localDived = false;
    if (
      localPrediction &&
      target.phase !== 'finished' &&
      target.phase !== 'point_pause'
    ) {
      const mePl = target.players.find(
        (p) => p.slot === localPrediction.slot && !p.isBot
      );
      if (mePl) {
        localDived = stepLocal2dPlayer(mePl, localPrediction.input, dt);
      }
    }

    const curr = this.currSnap;
    if (!curr) return localDived;
    const prev = this.prevSnap || curr;

    if (target.screenShake > 0) {
      target.screenShake = Math.max(0, target.screenShake - dt * 3.5);
    }

    target.phase = curr.ph;
    target.phaseTimer = curr.pt;
    target.scoreBlue = curr.sb;
    target.scoreRed = curr.sr;
    target.servingTeam = curr.sv;
    target.lastScoringTeam = curr.ls;
    target.winner = curr.w;
    target.rallyHits = curr.rh;

    const elapsedMs = Math.max(0, nowPerfMs - this.currRecvPerfMs);
    const windowMs = Math.max(42, Math.min(85, this.expectedIntervalMs));
    const rawAlpha = elapsedMs / windowMs;

    const ballTeleported =
      Math.hypot(curr.bx - prev.bx, curr.by - prev.by) > 280 ||
      (curr.ph === 'serve_wait' && prev.ph !== 'serve_wait');

    if (ballTeleported) {
      target.ball.x = curr.bx;
      target.ball.y = curr.by;
    } else if (rawAlpha <= 1.0) {
      target.ball.x = prev.bx + (curr.bx - prev.bx) * rawAlpha;
      target.ball.y = prev.by + (curr.by - prev.by) * rawAlpha;
    } else {
      const extraSec = Math.min(0.06, (elapsedMs - windowMs) / 1000);
      target.ball.x = Math.max(
        31,
        Math.min(COURT_WIDTH - 31, curr.bx + curr.bvx * extraSec)
      );
      target.ball.y = Math.min(GROUND_Y - 31, curr.by + curr.bvy * extraSec);
    }

    target.ball.vx = curr.bvx;
    target.ball.vy = curr.bvy;
    target.ball.isSpiked = curr.bsp === 1;
    target.ball.rotation += (curr.bvx * 0.014) * dt;

    for (const np of curr.pl) {
      const lp = target.players.find((p) => p.slot === np.s);
      if (!lp) continue;
      lp.isBot = np.bot === 1;
      lp.spikeTimer = np.sp;

      if (localPrediction && lp.slot === localPrediction.slot && !lp.isBot) {
        const extraHostSec = Math.min(0.05, elapsedMs / 1000);
        const minX =
          lp.team === 'blue' ? PLAYER_RADIUS : NET_X + NET_HALF_WIDTH + PLAYER_RADIUS;
        const maxX =
          lp.team === 'blue'
            ? NET_X - NET_HALF_WIDTH - PLAYER_RADIUS
            : COURT_WIDTH - PLAYER_RADIUS;
        const authX = Math.max(minX, Math.min(maxX, np.x + np.vx * extraHostSec));
        const authY = Math.min(GROUND_Y, np.y + np.vy * extraHostSec);
        const errPx = Math.hypot(authX - lp.x, authY - lp.y);
        const isRallyReset = curr.ph === 'serve_wait' && prev.ph !== 'serve_wait';

        if (isRallyReset || errPx > 160) {
          lp.x = np.x;
          lp.y = np.y;
          lp.vx = np.vx;
          lp.vy = np.vy;
        } else if (errPx > 8) {
          const corr = 1 - Math.exp(-12 * dt);
          lp.x += (authX - lp.x) * corr;
          lp.y = Math.min(GROUND_Y, lp.y + (authY - lp.y) * corr);
        }
        continue;
      }

      const pp = prev.pl.find((p) => p.s === np.s) || np;
      const jumpedFar = Math.hypot(np.x - pp.x, np.y - pp.y) > 240;

      if (jumpedFar || (curr.ph === 'serve_wait' && prev.ph !== 'serve_wait')) {
        lp.x = np.x;
        lp.y = np.y;
      } else if (rawAlpha <= 1.0) {
        lp.x = pp.x + (np.x - pp.x) * rawAlpha;
        lp.y = pp.y + (np.y - pp.y) * rawAlpha;
      } else {
        const extraSec = Math.min(0.05, (elapsedMs - windowMs) / 1000);
        lp.x = np.x + np.vx * extraSec;
        lp.y = Math.min(GROUND_Y, np.y + np.vy * extraSec);
      }

      lp.vx = np.vx;
      lp.vy = np.vy;
      lp.facing = np.f;
      lp.diveTimer = np.dt;
      lp.diveDir = np.dd;
      if (Math.abs(np.vx) > 20) {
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
  gs?: Partial<Record<FootballSlotId, number>>;
  ev?: FootballFrameEvents;
}

export function serializeFootballSnapshot(
  state: FootballMatchState,
  seq: number,
  accumEvents?: FootballFrameEvents,
  hostId?: string
): FootballNetSnapshot {
  const includeGoalsMap =
    Boolean(accumEvents?.goalTeam) || state.phase === 'finished' || state.phase === 'tie_to_penalty';
  return {
    seq,
    hid: hostId,
    ts: Date.now(),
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
    gs: includeGoalsMap ? { ...state.goalsBySlot } : undefined,
    ev: accumEvents && Object.keys(accumEvents).length > 0 ? accumEvents : undefined,
  };
}

/**
 * 60 FPS Client-side Linear Interpolation (Lerp) + Guest Prediction & Reconciliation
 * for 6-Player Street Football (`match_3v3`).
 */
export class FootballStateInterpolator {
  private prev: FootballNetSnapshot | null = null;
  private curr: FootballNetSnapshot | null = null;
  private recvPerfMs = 0;
  private expectedIntervalMs = FOOTBALL_BROADCAST_INTERVAL_MS;
  private lastSeq = 0;
  private lastHostId: string | null = null;
  private predictedMe: {
    slot: FootballSlotId;
    x: number;
    z: number;
    vx: number;
    vz: number;
    yaw: number;
    stamina: number;
    shootCharge: number;
    slideTimer: number;
  } | null = null;

  pushSnapshot(snap: FootballNetSnapshot, nowPerfMs: number): boolean {
    const hostChanged = Boolean(snap.hid && this.lastHostId && snap.hid !== this.lastHostId);
    const seqRestartedOnNewHost = !snap.hid && snap.seq <= 5 && this.lastSeq > 15;
    if (hostChanged || seqRestartedOnNewHost) {
      this.lastSeq = 0;
    }
    if (snap.seq <= this.lastSeq) return false;
    if (snap.hid) {
      this.lastHostId = snap.hid;
    }
    if (this.curr) {
      const gap = nowPerfMs - this.recvPerfMs;
      if (gap >= 25 && gap <= 130) {
        this.expectedIntervalMs = this.expectedIntervalMs * 0.75 + gap * 0.25;
      }
      this.prev = this.curr;
    } else {
      this.prev = snap;
    }
    this.lastSeq = snap.seq;
    this.curr = snap;
    this.recvPerfMs = nowPerfMs;
    return true;
  }

  sample(
    nowPerfMs: number,
    localPrediction?: { slot: FootballSlotId; input: TeamControlInput; dt: number }
  ): RenderPitchSnapshot | null {
    if (!this.curr) return null;
    const a = this.prev || this.curr;
    const b = this.curr;
    const windowMs = Math.max(42, Math.min(85, this.expectedIntervalMs));
    const elapsedMs = Math.max(0, nowPerfMs - this.recvPerfMs);
    const rawAlpha = elapsedMs / windowMs;
    const t = Math.min(1, rawAlpha);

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
    } else if (rawAlpha <= 1.0) {
      ballX = a.bx + (b.bx - a.bx) * t;
      ballY = a.by + (b.by - a.by) * t;
      ballZ = a.bz + (b.bz - a.bz) * t;
    } else {
      const extraSec = Math.min(0.05, (elapsedMs - windowMs) / 1000);
      ballX = Math.max(-PITCH_HALF_W, Math.min(PITCH_HALF_W, b.bx + b.bvx * extraSec));
      ballY = b.by;
      ballZ = Math.max(-PITCH_HALF_D, Math.min(PITCH_HALF_D, b.bz + b.bvz * extraSec));
    }

    const players: RenderPlayerFrame[] = b.pl.map((bp) => {
      if (
        localPrediction &&
        bp.id === localPrediction.slot &&
        bp.b !== 1 &&
        b.ph === 'playing'
      ) {
        const dt = Math.min(0.05, Math.max(0.001, localPrediction.dt));
        const inp = localPrediction.input;
        if (!this.predictedMe || this.predictedMe.slot !== bp.id) {
          this.predictedMe = {
            slot: bp.id,
            x: bp.x,
            z: bp.z,
            vx: bp.vx,
            vz: bp.vz,
            yaw: bp.y,
            stamina: bp.st,
            shootCharge: bp.ch,
            slideTimer: bp.sl,
          };
        }
        const pm = this.predictedMe;

        const moveLen = Math.hypot(inp.moveX, inp.moveZ);
        if (bp.sl > 0.02) {
          pm.vx = bp.vx;
          pm.vz = bp.vz;
        } else if (moveLen > 0.08) {
          const nx = inp.moveX / Math.max(1, moveLen);
          const nz = inp.moveZ / Math.max(1, moveLen);
          const canSprint = inp.sprint && pm.stamina > 6;
          const speed = canSprint ? 7.05 * 1.38 : 7.05;
          pm.vx = nx * speed;
          pm.vz = nz * speed;
          pm.yaw = Math.atan2(nz, nx);
          pm.stamina = canSprint
            ? Math.max(0, pm.stamina - dt * 26)
            : Math.min(100, pm.stamina + dt * 14);
        } else {
          pm.vx *= 0.72;
          pm.vz *= 0.72;
          pm.stamina = Math.min(100, pm.stamina + dt * 20);
        }
        pm.x = Math.max(-PITCH_HALF_W + 0.45, Math.min(PITCH_HALF_W - 0.45, pm.x + pm.vx * dt));
        pm.z = Math.max(-PITCH_HALF_D + 0.45, Math.min(PITCH_HALF_D - 0.45, pm.z + pm.vz * dt));
        pm.shootCharge = inp.shootCharging
          ? Math.min(100, pm.shootCharge + dt * 118)
          : bp.ch;

        const extraHostSec = Math.min(0.05, elapsedMs / 1000);
        const authX = Math.max(
          -PITCH_HALF_W + 0.45,
          Math.min(PITCH_HALF_W - 0.45, bp.x + bp.vx * extraHostSec)
        );
        const authZ = Math.max(
          -PITCH_HALF_D + 0.45,
          Math.min(PITCH_HALF_D - 0.45, bp.z + bp.vz * extraHostSec)
        );
        const errDist = Math.hypot(authX - pm.x, authZ - pm.z);
        if (errDist > 3.2) {
          pm.x = bp.x;
          pm.z = bp.z;
          pm.vx = bp.vx;
          pm.vz = bp.vz;
        } else if (errDist > 0.14) {
          const corr = 1 - Math.exp(-11 * dt);
          pm.x += (authX - pm.x) * corr;
          pm.z += (authZ - pm.z) * corr;
        }
        pm.stamina += (bp.st - pm.stamina) * 0.18;

        return {
          id: bp.id,
          isBot: false,
          x: pm.x,
          z: pm.z,
          vx: pm.vx,
          vz: pm.vz,
          yaw: pm.yaw,
          stamina: Math.round(pm.stamina),
          shootCharge: Math.round(pm.shootCharge),
          slideTimer: bp.sl,
          callForPass: bp.cp === 1,
        };
      }

      const ap = a.pl.find((x) => x.id === bp.id) || bp;
      const pJump = Math.hypot(bp.x - ap.x, bp.z - ap.z) > 6.5;
      let px: number;
      let pz: number;
      if (pJump) {
        px = bp.x;
        pz = bp.z;
      } else if (rawAlpha <= 1.0) {
        px = ap.x + (bp.x - ap.x) * t;
        pz = ap.z + (bp.z - ap.z) * t;
      } else {
        const extraSec = Math.min(0.045, (elapsedMs - windowMs) / 1000);
        px = Math.max(-PITCH_HALF_W + 0.45, Math.min(PITCH_HALF_W - 0.45, bp.x + bp.vx * extraSec));
        pz = Math.max(-PITCH_HALF_D + 0.45, Math.min(PITCH_HALF_D - 0.45, bp.z + bp.vz * extraSec));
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
    this.prev = null;
    this.curr = null;
    this.lastSeq = 0;
    this.lastHostId = null;
    this.predictedMe = null;
  }
}
