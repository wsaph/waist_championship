import {
  awaitPendingChannelRemoval,
  createDedicatedRoomSupabaseClient,
  createLocalBroadcastBus,
  disconnectSharedSocketIfIdle,
  getRealtimeSupabaseClient,
  getSharedSupabaseClient,
  isSupabaseConfigured,
  removeSharedChannel,
  type LocalBroadcastBusHandle,
  type RealtimeChannel,
  type SupabaseClient,
} from '@/network/supabase_client';
import {
  HOST_PING_BUCKET_MS,
  HOST_YIELD_DELAY_MS,
  LIVE_LOBBY_EXPIRY_MS,
  compareHostCandidates,
  detectIsDesktopDevice,
  generateRoomCode,
  resolveLobbyPresence,
  resolvePenaltyLobbyPresence,
  type BaseHostCandidate,
  type FootballLobbyMode,
  type PenaltyPresenceMember,
  type PenaltyResolvedLobby,
  type PenaltyStartPacket,
  type PresencePlayer,
  type ResolvedLobbyState,
  type RoomConfigPacket,
  type StartMatchPacket,
} from '@/network/room_presence';
import {
  AdaptiveDelayController,
  ClientStateInterpolator,
  DEFAULT_ADAPTIVE_INTERP_DELAY_MS,
  DEFAULT_INPUT_HISTORY_MAX,
  DEFAULT_SNAPSHOT_RING_SIZE,
  FOOTBALL_BROADCAST_INTERVAL_MS,
  FootballStateInterpolator,
  HOST_BROADCAST_HZ,
  HOST_BROADCAST_INTERVAL_MS,
  ISLAND_MOVE_BROADCAST_INTERVAL_MS,
  InputHistoryBuffer,
  IslandEntityInterpolator,
  MAX_ADAPTIVE_INTERP_DELAY_MS,
  MIN_ADAPTIVE_INTERP_DELAY_MS,
  SnapshotRingBuffer,
  computeHelloReplyJitterMs,
  decodeCompactIslandMove,
  encodeCompactIslandMove,
  lerpAngleRad,
  lerpScalar,
  packNetState,
  serializeFootballSnapshot,
  shouldSendIslandMoveBroadcast,
  stepWithFixedSubsteps,
  type AdaptiveDelayMetrics,
  type BufferedInputEntry,
  type FootballCompactPlayerSnap,
  type FootballNetSnapshot,
  type NetPlayerSnapshot,
  type NetStateSnapshot,
  type SnapshotBracket,
} from '@/network/state_interpolator';
import {
  BaseRoomController,
  ROOM_HEARTBEAT_INTERVAL_MS,
  ROOM_PING_INTERVAL_MS,
  WATCHDOG_BASE_DELAY_MS,
  WATCHDOG_MAX_DELAY_MS,
  type BaseRoomControllerOptions,
  type BaseRoomMember,
  type RoomHeartbeatPacket,
  type RoomNetworkMetrics,
  type RoomPingQuality,
} from '@/network/base_room_controller';
import type { GameMode, PlayerInput, PlayerSlot } from '@/engine/physics/volleyball_2d_physics';
import type {
  KeeperLockChoice,
  PenaltySide,
  ResolvedTurnResult,
  ShooterLockChoice,
} from '@/engine/physics/penalty_physics';
import type { FootballSlotId, TeamControlInput } from '@/engine/physics/soccer_3v3_physics';

export {
  awaitPendingChannelRemoval,
  createDedicatedRoomSupabaseClient,
  createLocalBroadcastBus,
  disconnectSharedSocketIfIdle,
  getRealtimeSupabaseClient,
  getSharedSupabaseClient,
  isSupabaseConfigured,
  removeSharedChannel,
  HOST_PING_BUCKET_MS,
  HOST_YIELD_DELAY_MS,
  LIVE_LOBBY_EXPIRY_MS,
  compareHostCandidates,
  detectIsDesktopDevice,
  generateRoomCode,
  resolveLobbyPresence,
  resolvePenaltyLobbyPresence,
  AdaptiveDelayController,
  ClientStateInterpolator,
  DEFAULT_ADAPTIVE_INTERP_DELAY_MS,
  DEFAULT_INPUT_HISTORY_MAX,
  DEFAULT_SNAPSHOT_RING_SIZE,
  FOOTBALL_BROADCAST_INTERVAL_MS,
  FootballStateInterpolator,
  HOST_BROADCAST_HZ,
  HOST_BROADCAST_INTERVAL_MS,
  ISLAND_MOVE_BROADCAST_INTERVAL_MS,
  InputHistoryBuffer,
  IslandEntityInterpolator,
  MAX_ADAPTIVE_INTERP_DELAY_MS,
  MIN_ADAPTIVE_INTERP_DELAY_MS,
  SnapshotRingBuffer,
  computeHelloReplyJitterMs,
  decodeCompactIslandMove,
  encodeCompactIslandMove,
  lerpAngleRad,
  lerpScalar,
  packNetState,
  serializeFootballSnapshot,
  shouldSendIslandMoveBroadcast,
  stepWithFixedSubsteps,
  BaseRoomController,
  ROOM_HEARTBEAT_INTERVAL_MS,
  ROOM_PING_INTERVAL_MS,
  WATCHDOG_BASE_DELAY_MS,
  WATCHDOG_MAX_DELAY_MS,
  type LocalBroadcastBusHandle,
  type RealtimeChannel,
  type SupabaseClient,
  type BaseHostCandidate,
  type FootballLobbyMode,
  type PenaltyPresenceMember,
  type PenaltyResolvedLobby,
  type PenaltyStartPacket,
  type PresencePlayer,
  type ResolvedLobbyState,
  type RoomConfigPacket,
  type StartMatchPacket,
  type AdaptiveDelayMetrics,
  type BufferedInputEntry,
  type FootballCompactPlayerSnap,
  type FootballNetSnapshot,
  type NetPlayerSnapshot,
  type NetStateSnapshot,
  type SnapshotBracket,
  type BaseRoomControllerOptions,
  type BaseRoomMember,
  type RoomHeartbeatPacket,
  type RoomNetworkMetrics,
  type RoomPingQuality,
};

export const STALE_GUEST_INPUT_MS = 2800;
export const GUEST_IDLE_ECHO_DELAY_MS = 150;
export const GUEST_HELD_KEEPALIVE_MS = 1200;
export const ACTION_GRACE_BUFFER_MS = 120;

/**
 * Runs a 20 Hz (50ms) fallback ticker ONLY while `document.hidden` is true,
 * preventing `requestAnimationFrame` throttling from freezing Host physics when switching tabs/apps.
 */
export function createBackgroundHostTicker(
  onBackgroundTick: (nowPerfMs: number) => void,
  intervalMs = HOST_BROADCAST_INTERVAL_MS
): () => void {
  if (typeof document === 'undefined') return () => {};
  let bgIv: ReturnType<typeof setInterval> | null = null;

  const syncVisibility = () => {
    if (document.hidden) {
      if (!bgIv) {
        bgIv = setInterval(() => {
          onBackgroundTick(performance.now());
        }, intervalMs);
      }
    } else if (bgIv) {
      clearInterval(bgIv);
      bgIv = null;
    }
  };

  document.addEventListener('visibilitychange', syncVisibility);
  syncVisibility();

  return () => {
    document.removeEventListener('visibilitychange', syncVisibility);
    if (bgIv) {
      clearInterval(bgIv);
      bgIv = null;
    }
  };
}

/**
 * Host-side Watchdog that automatically decays stale Guest held inputs to neutral
 * if no packet/keepalive arrives within `STALE_GUEST_INPUT_MS` (2.8s).
 */
export class GuestInputWatchdog<TSlot extends string, TInput> {
  private entries = new Map<TSlot, { input: TInput; updatedAt: number }>();
  private readonly timeoutMs: number;

  constructor(timeoutMs = STALE_GUEST_INPUT_MS) {
    this.timeoutMs = timeoutMs;
  }

  record(slot: TSlot, input: TInput, nowPerfMs: number): void {
    this.entries.set(slot, { input, updatedAt: nowPerfMs });
  }

  read(slot: TSlot, nowPerfMs: number, neutralFallback: TInput): TInput {
    const entry = this.entries.get(slot);
    if (!entry) return neutralFallback;
    if (nowPerfMs - entry.updatedAt > this.timeoutMs) {
      this.entries.delete(slot);
      return neutralFallback;
    }
    return entry.input;
  }

  delete(slot: TSlot): void {
    this.entries.delete(slot);
  }

  clear(): void {
    this.entries.clear();
  }
}

export function inputsEqual(a: PlayerInput, b: PlayerInput): boolean {
  return (
    a.left === b.left &&
    a.right === b.right &&
    a.jump === b.jump &&
    a.down === b.down &&
    a.action === b.action
  );
}

export interface GuestInputPacket {
  clientId: string;
  slot: PlayerSlot;
  seq: number;
  inp: PlayerInput;
}

export interface RoomCallbacks {
  onLobbyChange: (lobby: ResolvedLobbyState) => void;
  onPlayerDisconnected: (member: PresencePlayer, newHostName?: string) => void;
  onHostMigrated: (newHostClientId: string, newHostName: string) => void;
  onMatchStart: (pkt: StartMatchPacket) => void;
  onReturnToLobby: () => void;
  onGuestInput: (pkt: GuestInputPacket) => void;
  onStateSnapshot: (snap: NetStateSnapshot) => void;
  onConnectionStatus?: (connected: boolean, transport: 'supabase' | 'local_tab') => void;
  onPingUpdate?: (metrics: RoomNetworkMetrics) => void;
}

/**
 * Dual-layer Island Realtime Sync (`BroadcastChannel('waist-arena-local-sync')` + Singleton Supabase `waist-arena-live`).
 * Decouples WebSocket multiplexing, BroadcastChannel lifecycle, mini-game-safe idle sleep/wake,
 * hello reply jitter, and safe `removeChannel(channel)` teardown from React UI.
 */
export interface ArenaRealtimeSyncOptions {
  channelName?: string;
  localChannelName?: string;
  clientInstanceId: string;
  events: readonly string[];
  onEvent: (event: string, payload: Record<string, unknown>) => void;
  onHelloRequest?: (
    sendDirect: (
      event: string,
      payload: Record<string, unknown>,
      opts?: { omitSenderTag?: boolean }
    ) => void
  ) => void;
  onSubscribed?: (
    sendDirect: (
      event: string,
      payload: Record<string, unknown>,
      opts?: { omitSenderTag?: boolean }
    ) => void
  ) => void;
  onSubscriptionChange?: (subscribed: boolean) => void;
  shouldAllowSleep?: () => boolean;
  helloReplyJitter?: boolean;
  supabaseClientProvider?: () => SupabaseClient | null;
}

export class ArenaRealtimeSync {
  private readonly channelName: string;
  private readonly localChannelName: string;
  private readonly clientInstanceId: string;
  private readonly events: readonly string[];
  private readonly onEvent: (event: string, payload: Record<string, unknown>) => void;
  private readonly onHelloRequest?: ArenaRealtimeSyncOptions['onHelloRequest'];
  private readonly onSubscribed?: ArenaRealtimeSyncOptions['onSubscribed'];
  private readonly onSubscriptionChange?: (subscribed: boolean) => void;
  private readonly shouldAllowSleep?: () => boolean;
  private readonly helloReplyJitter: boolean;
  private readonly getSupabaseClient: () => SupabaseClient | null;

  private localBus: LocalBroadcastBusHandle<{
    event?: string;
    payload?: Record<string, unknown>;
  }> | null = null;
  private sb: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private subscribed = false;
  private sleeping = false;
  private destroyed = false;
  private connectEpoch = 0;
  private helloReplyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: ArenaRealtimeSyncOptions) {
    this.channelName = options.channelName ?? 'waist-arena-live';
    this.localChannelName = options.localChannelName ?? 'waist-arena-local-sync';
    this.clientInstanceId = options.clientInstanceId;
    this.events = options.events;
    this.onEvent = options.onEvent;
    this.onHelloRequest = options.onHelloRequest;
    this.onSubscribed = options.onSubscribed;
    this.onSubscriptionChange = options.onSubscriptionChange;
    this.shouldAllowSleep = options.shouldAllowSleep;
    this.helloReplyJitter = options.helloReplyJitter ?? true;
    this.getSupabaseClient = options.supabaseClientProvider ?? getSharedSupabaseClient;
  }

  connect(): void {
    if (this.destroyed) return;
    if (!this.localBus) {
      this.localBus = createLocalBroadcastBus(this.localChannelName, (msg) => {
        if (this.destroyed || !msg?.event) return;
        const payload = (msg.payload ?? {}) as Record<string, unknown>;
        if (payload._senderInstance === this.clientInstanceId) return;
        if (msg.event === 'hello') {
          if (this.onHelloRequest) {
            this.onHelloRequest((ev, pl) => this.sendLocalOnly(ev, pl));
          }
          return;
        }
        this.onEvent(msg.event, payload);
      });
      // Immediately probe same-browser tabs so local multi-tab discovery works even without Supabase
      this.sendLocalOnly('hello', {});
    }
    this.connectRemote();
  }

  connectRemote(): void {
    if (this.destroyed || this.channel || this.sb) return;
    const sb = this.getSupabaseClient();
    if (!sb) return;

    this.sleeping = false;
    this.sb = sb;
    const epoch = ++this.connectEpoch;

    const attachChannel = () => {
      if (this.destroyed || epoch !== this.connectEpoch || this.channel) return;

      const ch = sb.channel(this.channelName, {
        config: { broadcast: { self: false, ack: false } },
      });

      const uniqueEvents = new Set<string>(this.events);
      for (const evName of uniqueEvents) {
        if (evName === 'hello') continue;
        ch.on('broadcast', { event: evName }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const data = payload as Record<string, unknown>;
          if (data._senderInstance === this.clientInstanceId) return;
          this.onEvent(evName, data);
        });
      }

      ch.on('broadcast', { event: 'hello' }, () => {
        if (this.destroyed || !this.channel || !this.onHelloRequest) return;
        const dispatchReply = () => {
          this.helloReplyTimer = null;
          if (this.destroyed || !this.channel || !this.subscribed) return;
          this.onHelloRequest?.((ev, pl, opts) => this.sendRemoteOnly(ev, pl, opts));
        };
        if (!this.helloReplyJitter) {
          dispatchReply();
          return;
        }
        if (this.helloReplyTimer !== null) return;
        this.helloReplyTimer = setTimeout(dispatchReply, computeHelloReplyJitterMs());
      });

      this.channel = ch;
      ch.subscribe((status) => {
        if (this.destroyed || this.channel !== ch) return;
        const nextSub = status === 'SUBSCRIBED';
        if (this.subscribed !== nextSub) {
          this.subscribed = nextSub;
          this.onSubscriptionChange?.(nextSub);
        }
        if (nextSub) {
          this.sendRemoteOnly('hello', {}, { omitSenderTag: true });
          this.onSubscribed?.((ev, pl, opts) => this.sendRemoteOnly(ev, pl, opts));
        }
      });
    };

    void awaitPendingChannelRemoval(this.channelName).then(attachChannel);
  }

  sleepRemote(): boolean {
    if (this.destroyed) return false;
    if (this.shouldAllowSleep && !this.shouldAllowSleep()) {
      return false;
    }
    this.sleeping = true;
    this.disconnectRemote();
    return true;
  }

  wakeRemote(): void {
    if (this.destroyed) return;
    if (this.sleeping || (!this.sb && !this.channel)) {
      this.connectRemote();
    }
  }

  isRemoteSleeping(): boolean {
    return this.sleeping;
  }

  isSubscribed(): boolean {
    return this.subscribed;
  }

  sendLocalOnly(event: string, payload: Record<string, unknown>): void {
    if (this.destroyed) return;
    this.localBus?.post({
      event,
      payload: { ...payload, _senderInstance: this.clientInstanceId },
    });
  }

  /**
   * Sends a lightweight `hello` discovery probe to both same-browser tabs (`BroadcastChannel`)
   * and online Supabase peers so they reply with a single bundled `hello_reply`.
   */
  requestHello(): void {
    if (this.destroyed) return;
    this.sendLocalOnly('hello', {});
    if (this.channel && this.subscribed) {
      this.sendRemoteOnly('hello', {}, { omitSenderTag: true });
    }
  }

  sendRemoteOnly(
    event: string,
    payload: Record<string, unknown>,
    opts?: { omitSenderTag?: boolean }
  ): void {
    if (this.destroyed || !this.channel || !this.subscribed) return;
    const wirePayload = opts?.omitSenderTag
      ? payload
      : { ...payload, _senderInstance: this.clientInstanceId };
    this.channel.send({
      type: 'broadcast',
      event,
      payload: wirePayload,
    });
  }

  broadcast(
    event: string,
    payload: Record<string, unknown>,
    opts?: { omitSenderTagOnRemote?: boolean }
  ): void {
    if (this.destroyed) return;
    const localTagged = { ...payload, _senderInstance: this.clientInstanceId };
    this.localBus?.post({ event, payload: localTagged });
    if (this.channel && this.subscribed) {
      this.channel.send({
        type: 'broadcast',
        event,
        payload: opts?.omitSenderTagOnRemote ? payload : localTagged,
      });
    }
  }

  private clearHelloReplyTimer(): void {
    if (this.helloReplyTimer !== null) {
      clearTimeout(this.helloReplyTimer);
      this.helloReplyTimer = null;
    }
  }

  private disconnectRemote(): void {
    this.connectEpoch++;
    this.clearHelloReplyTimer();
    const wasSub = this.subscribed;
    this.subscribed = false;
    if (wasSub) {
      this.onSubscriptionChange?.(false);
    }
    const oldSb = this.sb;
    const oldCh = this.channel;
    this.sb = null;
    this.channel = null;
    if (oldSb && oldCh) {
      void removeSharedChannel(oldSb, oldCh).finally(() => {
        disconnectSharedSocketIfIdle(oldSb);
      });
    } else if (oldSb) {
      disconnectSharedSocketIfIdle(oldSb);
    }
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.localBus?.dispose();
    this.localBus = null;
    this.disconnectRemote();
  }
}

const VOLLEYBALL_2D_EVENTS = [
  'room_cfg',
  'start_match',
  'back_to_lobby',
  'guest_input',
  'state_sync',
] as const;

/**
 * 2D Volleyball Room Controller backed by unified `BaseRoomController`:
 * inherits Singleton WebSocket multiplexing, Presence, Smart Host Election, Auto Host Migration (1.5s),
 * Live Ping/Jitter (4s), Background Host Ticker, Lightweight Heartbeat, and Watchdog Reconnect.
 */
export class VolleyballRoomController {
  readonly roomCode: string;
  readonly clientId: string;
  private mode: GameMode;
  private callbacks: RoomCallbacks;
  private base: BaseRoomController<PresencePlayer>;
  private lastKnownHostId: string | null = null;
  private lastSentInput: PlayerInput = {
    left: false,
    right: false,
    jump: false,
    down: false,
    action: false,
  };
  private lastInputSlot: PlayerSlot = 'P1';
  private idleEchoTimer: ReturnType<typeof setTimeout> | null = null;
  private keepaliveIv: ReturnType<typeof setInterval> | null = null;
  private inputSeq = 0;
  private destroyed = false;

  constructor(opts: {
    roomCode: string;
    initialMode: GameMode;
    me: Omit<PresencePlayer, 'joinedAt' | 'slotUpdatedAt'>;
    callbacks: RoomCallbacks;
    isMatchActive?: () => boolean;
    getRoomStatus?: () => string;
  }) {
    this.roomCode = opts.roomCode.trim();
    this.clientId = opts.me.clientId;
    this.mode = opts.initialMode;
    this.callbacks = opts.callbacks;
    const now = Date.now();
    const initialMe: PresencePlayer = {
      ...opts.me,
      joinedAt: now,
      slotUpdatedAt: now,
      stateUpdatedAt: now,
    };

    this.base = new BaseRoomController<PresencePlayer>({
      roomCode: this.roomCode,
      topic: `vb_room_${this.roomCode}`,
      localChannelName: `vb_local_room_${this.roomCode}`,
      localBusMode: 'fallback',
      me: initialMe,
      events: VOLLEYBALL_2D_EVENTS,
      isMatchActive: opts.isMatchActive,
      getRoomStatus: opts.getRoomStatus,
      mergeMember: (cached, incoming) => {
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
      },
      onMembersChange: (members, electedHostId) => {
        const resolved = this.emitLobby(members, electedHostId);
        if (resolved.hostClientId === this.clientId && members.length > 1) {
          this.base.broadcast('room_cfg', {
            mode: this.mode,
            hostClientId: this.clientId,
          } satisfies RoomConfigPacket);
        }
      },
      onMemberLeft: (left, nextHostClientId, remaining) => {
        const nextHostMember = nextHostClientId
          ? remaining.find((m) => m.clientId === nextHostClientId)
          : undefined;
        const migratedTo =
          this.lastKnownHostId === left.clientId && nextHostMember
            ? nextHostMember.name
            : undefined;
        this.callbacks.onPlayerDisconnected(left, migratedTo);
      },
      onHostMigrated: (newHost) => {
        this.callbacks.onHostMigrated(newHost.clientId, newHost.name);
      },
      onPeerHelloRequest: () => {
        if (this.base.isHost()) {
          this.base.broadcast('room_cfg', {
            mode: this.mode,
            hostClientId: this.clientId,
          } satisfies RoomConfigPacket);
        }
      },
      onEvent: (event, payload) => {
        if (event === 'room_cfg') {
          const cfg = payload as unknown as RoomConfigPacket;
          if (cfg.mode === '1v1' || cfg.mode === '2v2') {
            this.mode = cfg.mode;
            this.emitLobby(this.base.getMembers(), this.base.getHostClientId());
          }
        } else if (event === 'start_match') {
          const pkt = payload as unknown as StartMatchPacket;
          this.mode = pkt.mode;
          this.callbacks.onMatchStart(pkt);
        } else if (event === 'back_to_lobby') {
          this.callbacks.onReturnToLobby();
        } else if (event === 'guest_input') {
          this.callbacks.onGuestInput(payload as unknown as GuestInputPacket);
        } else if (event === 'state_sync') {
          this.callbacks.onStateSnapshot(payload as unknown as NetStateSnapshot);
        }
      },
      onConnectionStatus: opts.callbacks.onConnectionStatus,
      onPingUpdate: opts.callbacks.onPingUpdate,
    });
  }

  connect(): void {
    if (this.destroyed) return;
    this.base.connect();
  }

  getMetrics(): RoomNetworkMetrics {
    return this.base.getMetrics();
  }

  getLastInputSeq(): number {
    return this.inputSeq;
  }

  setBackgroundHostTick(fn: ((nowPerfMs: number) => void) | null): void {
    this.base.setBackgroundHostTick(fn);
  }

  private emitLobby(
    members: PresencePlayer[],
    electedHostId: string | null
  ): ResolvedLobbyState {
    const resolved = resolveLobbyPresence(members, this.mode);
    if (electedHostId && members.some((m) => m.clientId === electedHostId)) {
      resolved.hostClientId = electedHostId;
    }
    this.lastKnownHostId = resolved.hostClientId;
    this.callbacks.onLobbyChange(resolved);
    return resolved;
  }

  async updateMyPresence(
    patch: Partial<Pick<PresencePlayer, 'desiredSlot' | 'ready' | 'name' | 'skin' | 'color'>>
  ): Promise<void> {
    if (this.destroyed) return;
    const prev = this.base.getMe();
    const now = Date.now();
    const prevVer = prev.stateUpdatedAt ?? prev.slotUpdatedAt;
    const slotChanged =
      patch.desiredSlot !== undefined && patch.desiredSlot !== prev.desiredSlot;
    await this.base.updateMyPresence({
      ...patch,
      slotUpdatedAt: slotChanged ? now : prev.slotUpdatedAt,
      stateUpdatedAt: Math.max(now, prevVer + 1),
    });
  }

  setRoomMode(nextMode: GameMode): void {
    if (!this.base.isHost()) return;
    this.mode = nextMode;
    this.emitLobby(this.base.getMembers(), this.base.getHostClientId());
    this.base.broadcast('room_cfg', {
      mode: nextMode,
      hostClientId: this.clientId,
    } satisfies RoomConfigPacket);
  }

  broadcastMatchStart(pkt: StartMatchPacket): void {
    this.mode = pkt.mode;
    this.base.broadcast('start_match', pkt);
  }

  broadcastReturnToLobby(): void {
    this.base.broadcast('back_to_lobby', { ts: Date.now() });
  }

  broadcastHostState(snap: NetStateSnapshot): void {
    this.base.broadcast('state_sync', snap);
  }

  sendGuestInputOnChange(slot: PlayerSlot, nextInput: PlayerInput): number | null {
    if (inputsEqual(this.lastSentInput, nextInput)) return null;
    this.lastSentInput = { ...nextInput };
    this.lastInputSlot = slot;
    const emittedSeq = this.emitGuestInputPacket(slot, nextInput);

    const isNeutral =
      !nextInput.left &&
      !nextInput.right &&
      !nextInput.jump &&
      !nextInput.down &&
      !nextInput.action;

    if (this.idleEchoTimer) {
      clearTimeout(this.idleEchoTimer);
      this.idleEchoTimer = null;
    }

    if (isNeutral) {
      if (this.keepaliveIv) {
        clearInterval(this.keepaliveIv);
        this.keepaliveIv = null;
      }
      this.idleEchoTimer = setTimeout(() => {
        this.idleEchoTimer = null;
        if (this.destroyed) return;
        const cur = this.lastSentInput;
        if (!cur.left && !cur.right && !cur.jump && !cur.down && !cur.action) {
          this.emitGuestInputPacket(this.lastInputSlot, cur);
        }
      }, GUEST_IDLE_ECHO_DELAY_MS);
    } else if (!this.keepaliveIv) {
      this.keepaliveIv = setInterval(() => {
        if (this.destroyed) return;
        const cur = this.lastSentInput;
        if (cur.left || cur.right || cur.jump || cur.down || cur.action) {
          this.emitGuestInputPacket(this.lastInputSlot, cur);
        }
      }, GUEST_HELD_KEEPALIVE_MS);
    }

    return emittedSeq;
  }

  private emitGuestInputPacket(slot: PlayerSlot, inp: PlayerInput): number {
    this.inputSeq += 1;
    const pkt: GuestInputPacket = {
      clientId: this.clientId,
      slot,
      seq: this.inputSeq,
      inp: { ...inp },
    };
    this.base.broadcast('guest_input', pkt);
    return this.inputSeq;
  }

  resetSentInputState(): void {
    if (this.idleEchoTimer) {
      clearTimeout(this.idleEchoTimer);
      this.idleEchoTimer = null;
    }
    if (this.keepaliveIv) {
      clearInterval(this.keepaliveIv);
      this.keepaliveIv = null;
    }
    this.lastSentInput = {
      left: false,
      right: false,
      jump: false,
      down: false,
      action: false,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.resetSentInputState();
    this.base.destroy();
  }
}

export interface FootballGuestInputPacket {
  clientId: string;
  slot: FootballSlotId;
  seq: number;
  inp: TeamControlInput;
}

export interface PenaltyShooterLockPacket {
  matchUid: string;
  turnIndex: number;
  clientId: string;
  slot?: FootballSlotId;
  choice: ShooterLockChoice;
}

export interface PenaltyKeeperLockPacket {
  matchUid: string;
  turnIndex: number;
  clientId: string;
  slot?: FootballSlotId;
  choice: KeeperLockChoice;
}

export interface PenaltyTurnRevealPacket {
  matchUid: string;
  result: ResolvedTurnResult;
}

export interface PenaltyRoomCallbacks {
  onLobbyChange: (lobby: PenaltyResolvedLobby) => void;
  onOpponentLeft: (leftMember: PenaltyPresenceMember, newHostId: string | null) => void;
  onHostMigrated?: (newHostClientId: string, newHostName: string) => void;
  onMatchStart: (pkt: PenaltyStartPacket) => void;
  onShooterLockedNotice: (turnIndex: number) => void;
  onKeeperLockedNotice: (turnIndex: number) => void;
  onShooterChoiceForHost: (pkt: PenaltyShooterLockPacket) => void;
  onKeeperChoiceForHost: (pkt: PenaltyKeeperLockPacket) => void;
  onTurnReveal: (pkt: PenaltyTurnRevealPacket) => void;
  onFootballGuestInput?: (pkt: FootballGuestInputPacket) => void;
  onFootballStateSnapshot?: (snap: FootballNetSnapshot) => void;
  onTieBreakToPenalty?: (matchUid: string, tiedScore?: number) => void;
  onReturnToLobby: () => void;
  onConnectionStatus?: (connected: boolean, transport: 'supabase' | 'local_tab') => void;
  onPingUpdate?: (metrics: RoomNetworkMetrics) => void;
}

function quantizeAxis(v: number): number {
  if (Math.abs(v) < 0.08) return 0;
  return Math.round(Math.max(-1, Math.min(1, v)) * 10) / 10;
}

function teamInputsEqual(a: TeamControlInput, b: TeamControlInput): boolean {
  return (
    a.moveX === b.moveX &&
    a.moveZ === b.moveZ &&
    a.passSeq === b.passSeq &&
    a.shootCharging === b.shootCharging &&
    a.shootSeq === b.shootSeq &&
    a.sprint === b.sprint &&
    a.tackleSeq === b.tackleSeq
  );
}

const PENALTY_ROOM_EVENTS = [
  'room_mode',
  'penalty_start',
  'shooter_locked_notice',
  'keeper_locked_notice',
  'shooter_lock',
  'keeper_lock',
  'turn_reveal',
  'fb_input',
  'fb_state',
  'tie_to_penalty',
  'back_to_lobby',
] as const;

/**
 * 3v3 Street Mini-Goal & 1v1 Penalty Room Controller backed by unified `BaseRoomController`.
 */
export class PenaltyRoomController {
  readonly roomCode: string;
  readonly clientId: string;
  private matchMode: FootballLobbyMode;
  private callbacks: PenaltyRoomCallbacks;
  private base: BaseRoomController<PenaltyPresenceMember>;
  private lastSentFbInput: TeamControlInput = {
    moveX: 0,
    moveZ: 0,
    passSeq: 0,
    shootCharging: false,
    shootSeq: 0,
    sprint: false,
    tackleSeq: 0,
  };
  private lastFbSlot: FootballSlotId = 'B1';
  private fbIdleEchoTimer: ReturnType<typeof setTimeout> | null = null;
  private fbKeepaliveIv: ReturnType<typeof setInterval> | null = null;
  private fbInputSeq = 0;
  private destroyed = false;

  constructor(opts: {
    roomCode: string;
    initialMatchMode?: FootballLobbyMode;
    me: Omit<PenaltyPresenceMember, 'joinedAt'>;
    callbacks: PenaltyRoomCallbacks;
    isMatchActive?: () => boolean;
    getRoomStatus?: () => string;
  }) {
    this.roomCode = opts.roomCode;
    this.clientId = opts.me.clientId;
    this.matchMode = opts.initialMatchMode || 'match_3v3';
    this.callbacks = opts.callbacks;
    const initialMe: PenaltyPresenceMember = {
      ...opts.me,
      joinedAt: Date.now(),
    };

    this.base = new BaseRoomController<PenaltyPresenceMember>({
      roomCode: this.roomCode,
      topic: `penalty_room_${this.roomCode}`,
      localChannelName: `penalty_local_room_${this.roomCode}`,
      localBusMode: 'fallback',
      me: initialMe,
      events: PENALTY_ROOM_EVENTS,
      isMatchActive: opts.isMatchActive,
      getRoomStatus: opts.getRoomStatus,
      mergeMember: (cached, incoming) => {
        const base =
          (cached.slotUpdatedAt || 0) > (incoming.slotUpdatedAt || 0)
            ? cached
            : incoming;
        return {
          ...base,
          isHidden: cached.isHidden ?? incoming.isHidden,
          pingMs: cached.pingMs ?? incoming.pingMs,
          isDesktop: cached.isDesktop ?? incoming.isDesktop,
        };
      },
      onMembersChange: (members, electedHostId) => {
        const resolved = this.emitLobby(members, electedHostId);
        if (resolved.hostClientId === this.clientId && members.length > 1) {
          this.base.broadcast('room_mode', { matchMode: this.matchMode });
        }
      },
      onMemberLeft: (left, nextHostClientId) => {
        this.callbacks.onOpponentLeft(left, nextHostClientId);
      },
      onHostMigrated: (newHost) => {
        this.callbacks.onHostMigrated?.(newHost.clientId, newHost.name);
      },
      onPeerHelloRequest: () => {
        if (this.base.isHost()) {
          this.base.broadcast('room_mode', { matchMode: this.matchMode });
        }
      },
      onEvent: (event, payload) => {
        if (event === 'room_mode') {
          const m = (payload as { matchMode?: string }).matchMode;
          if (m === 'penalty' || m === 'match_3v3') {
            this.matchMode = m;
            this.emitLobby(this.base.getMembers(), this.base.getHostClientId());
          }
        } else if (event === 'penalty_start') {
          const pkt = payload as unknown as PenaltyStartPacket;
          if (pkt.matchMode) this.matchMode = pkt.matchMode;
          this.callbacks.onMatchStart(pkt);
        } else if (event === 'shooter_locked_notice') {
          this.callbacks.onShooterLockedNotice(
            Number((payload as { turnIndex: number }).turnIndex)
          );
        } else if (event === 'keeper_locked_notice') {
          this.callbacks.onKeeperLockedNotice(
            Number((payload as { turnIndex: number }).turnIndex)
          );
        } else if (event === 'shooter_lock') {
          this.callbacks.onShooterChoiceForHost(
            payload as unknown as PenaltyShooterLockPacket
          );
        } else if (event === 'keeper_lock') {
          this.callbacks.onKeeperChoiceForHost(
            payload as unknown as PenaltyKeeperLockPacket
          );
        } else if (event === 'turn_reveal') {
          this.callbacks.onTurnReveal(payload as unknown as PenaltyTurnRevealPacket);
        } else if (event === 'fb_input') {
          this.callbacks.onFootballGuestInput?.(
            payload as unknown as FootballGuestInputPacket
          );
        } else if (event === 'fb_state') {
          this.callbacks.onFootballStateSnapshot?.(
            payload as unknown as FootballNetSnapshot
          );
        } else if (event === 'tie_to_penalty') {
          const p = payload as { matchUid?: string; tiedScore?: number };
          this.callbacks.onTieBreakToPenalty?.(
            String(p?.matchUid || ''),
            typeof p?.tiedScore === 'number' ? p.tiedScore : undefined
          );
        } else if (event === 'back_to_lobby') {
          this.callbacks.onReturnToLobby();
        }
      },
      onConnectionStatus: opts.callbacks.onConnectionStatus,
      onPingUpdate: opts.callbacks.onPingUpdate,
    });
  }

  connect(): void {
    if (this.destroyed) return;
    this.base.connect();
  }

  getMetrics(): RoomNetworkMetrics {
    return this.base.getMetrics();
  }

  getLastFootballInputSeq(): number {
    return this.fbInputSeq;
  }

  setBackgroundHostTick(fn: ((nowPerfMs: number) => void) | null): void {
    this.base.setBackgroundHostTick(fn);
  }

  private emitLobby(
    members: PenaltyPresenceMember[],
    electedHostId: string | null
  ): PenaltyResolvedLobby {
    const resolved = resolvePenaltyLobbyPresence(members, this.matchMode);
    if (electedHostId && members.some((m) => m.clientId === electedHostId)) {
      resolved.hostClientId = electedHostId;
    }
    this.callbacks.onLobbyChange(resolved);
    return resolved;
  }

  async updateMyPresence(
    patch: Partial<
      Pick<
        PenaltyPresenceMember,
        'ready' | 'modelId' | 'name' | 'avatar' | 'desiredSlot' | 'slotUpdatedAt'
      >
    >
  ): Promise<void> {
    if (this.destroyed) return;
    await this.base.updateMyPresence({
      ...patch,
      slotUpdatedAt: patch.slotUpdatedAt ?? Date.now(),
    });
  }

  setLobbyMatchMode(nextMode: FootballLobbyMode): void {
    this.matchMode = nextMode;
    this.emitLobby(this.base.getMembers(), this.base.getHostClientId());
    this.base.broadcast('room_mode', { matchMode: nextMode });
  }

  broadcastMatchStart(pkt: PenaltyStartPacket): void {
    this.matchMode = pkt.matchMode;
    this.base.broadcast('penalty_start', pkt);
  }

  broadcastFootballHostState(snap: FootballNetSnapshot): void {
    this.base.broadcast('fb_state', snap);
  }

  sendFootballGuestInputOnChange(
    mySlot: FootballSlotId,
    rawInput: TeamControlInput
  ): number | null {
    const quantized: TeamControlInput = {
      ...rawInput,
      moveX: quantizeAxis(rawInput.moveX),
      moveZ: quantizeAxis(rawInput.moveZ),
    };
    if (teamInputsEqual(this.lastSentFbInput, quantized)) return null;
    this.lastSentFbInput = { ...quantized };
    this.lastFbSlot = mySlot;
    const emittedSeq = this.emitFootballInputPacket(mySlot, quantized);

    const isNeutral =
      quantized.moveX === 0 &&
      quantized.moveZ === 0 &&
      !quantized.shootCharging &&
      !quantized.sprint;

    if (this.fbIdleEchoTimer) {
      clearTimeout(this.fbIdleEchoTimer);
      this.fbIdleEchoTimer = null;
    }

    if (isNeutral) {
      if (this.fbKeepaliveIv) {
        clearInterval(this.fbKeepaliveIv);
        this.fbKeepaliveIv = null;
      }
      this.fbIdleEchoTimer = setTimeout(() => {
        this.fbIdleEchoTimer = null;
        if (this.destroyed) return;
        const cur = this.lastSentFbInput;
        if (cur.moveX === 0 && cur.moveZ === 0 && !cur.shootCharging && !cur.sprint) {
          this.emitFootballInputPacket(this.lastFbSlot, cur);
        }
      }, GUEST_IDLE_ECHO_DELAY_MS);
    } else if (!this.fbKeepaliveIv) {
      this.fbKeepaliveIv = setInterval(() => {
        if (this.destroyed) return;
        const cur = this.lastSentFbInput;
        if (cur.moveX !== 0 || cur.moveZ !== 0 || cur.shootCharging || cur.sprint) {
          this.emitFootballInputPacket(this.lastFbSlot, cur);
        }
      }, GUEST_HELD_KEEPALIVE_MS);
    }

    return emittedSeq;
  }

  private emitFootballInputPacket(slot: FootballSlotId, inp: TeamControlInput): number {
    this.fbInputSeq += 1;
    const pkt: FootballGuestInputPacket = {
      clientId: this.clientId,
      slot,
      seq: this.fbInputSeq,
      inp: { ...inp },
    };
    this.base.broadcast('fb_input', pkt);
    return this.fbInputSeq;
  }

  resetFootballInputCache(): void {
    if (this.fbIdleEchoTimer) {
      clearTimeout(this.fbIdleEchoTimer);
      this.fbIdleEchoTimer = null;
    }
    if (this.fbKeepaliveIv) {
      clearInterval(this.fbKeepaliveIv);
      this.fbKeepaliveIv = null;
    }
    this.lastSentFbInput = {
      moveX: 0,
      moveZ: 0,
      passSeq: 0,
      shootCharging: false,
      shootSeq: 0,
      sprint: false,
      tackleSeq: 0,
    };
  }

  broadcastTieBreakToPenalty(matchUid: string, tiedScore?: number): void {
    this.base.broadcast('tie_to_penalty', { matchUid, tiedScore });
  }

  sendShooterLock(pkt: PenaltyShooterLockPacket, amIHost: boolean): void {
    this.base.broadcast('shooter_locked_notice', { turnIndex: pkt.turnIndex });
    if (!amIHost) {
      this.base.broadcast('shooter_lock', pkt);
    }
  }

  sendKeeperLock(pkt: PenaltyKeeperLockPacket, amIHost: boolean): void {
    this.base.broadcast('keeper_locked_notice', { turnIndex: pkt.turnIndex });
    if (!amIHost) {
      this.base.broadcast('keeper_lock', pkt);
    }
  }

  broadcastTurnReveal(pkt: PenaltyTurnRevealPacket): void {
    this.base.broadcast('turn_reveal', pkt);
  }

  broadcastReturnToLobby(): void {
    this.base.broadcast('back_to_lobby', { ts: Date.now() });
  }

  getMySide(p1Id: string): PenaltySide {
    return this.clientId === p1Id ? 'p1' : 'p2';
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.resetFootballInputCache();
    this.base.destroy();
  }
}
