import {
  createDedicatedRoomSupabaseClient,
  createLocalBroadcastBus,
  getRealtimeSupabaseClient,
  isSupabaseConfigured,
  type LocalBroadcastBusHandle,
  type RealtimeChannel,
  type SupabaseClient,
} from '@/network/supabase_client';
import {
  HOST_YIELD_DELAY_MS,
  LIVE_LOBBY_EXPIRY_MS,
  generateRoomCode,
  resolveLobbyPresence,
  resolvePenaltyLobbyPresence,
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
  ClientStateInterpolator,
  FOOTBALL_BROADCAST_INTERVAL_MS,
  FootballStateInterpolator,
  HOST_BROADCAST_HZ,
  HOST_BROADCAST_INTERVAL_MS,
  IslandEntityInterpolator,
  lerpAngleRad,
  lerpScalar,
  packNetState,
  serializeFootballSnapshot,
  type FootballCompactPlayerSnap,
  type FootballNetSnapshot,
  type NetPlayerSnapshot,
  type NetStateSnapshot,
} from '@/network/state_interpolator';
import type { GameMode, PlayerInput, PlayerSlot } from '@/engine/physics/volleyball_2d_physics';
import type {
  KeeperLockChoice,
  PenaltySide,
  ResolvedTurnResult,
  ShooterLockChoice,
} from '@/engine/physics/penalty_physics';
import type { FootballSlotId, TeamControlInput } from '@/engine/physics/soccer_3v3_physics';

export {
  createDedicatedRoomSupabaseClient,
  createLocalBroadcastBus,
  getRealtimeSupabaseClient,
  isSupabaseConfigured,
  HOST_YIELD_DELAY_MS,
  LIVE_LOBBY_EXPIRY_MS,
  generateRoomCode,
  resolveLobbyPresence,
  resolvePenaltyLobbyPresence,
  ClientStateInterpolator,
  FOOTBALL_BROADCAST_INTERVAL_MS,
  FootballStateInterpolator,
  HOST_BROADCAST_HZ,
  HOST_BROADCAST_INTERVAL_MS,
  IslandEntityInterpolator,
  lerpAngleRad,
  lerpScalar,
  packNetState,
  serializeFootballSnapshot,
  type LocalBroadcastBusHandle,
  type RealtimeChannel,
  type SupabaseClient,
  type FootballLobbyMode,
  type PenaltyPresenceMember,
  type PenaltyResolvedLobby,
  type PenaltyStartPacket,
  type PresencePlayer,
  type ResolvedLobbyState,
  type RoomConfigPacket,
  type StartMatchPacket,
  type FootballCompactPlayerSnap,
  type FootballNetSnapshot,
  type NetPlayerSnapshot,
  type NetStateSnapshot,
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
}

/**
 * Dual-layer Island Realtime Sync (`BroadcastChannel('waist-arena-live')` + Supabase `waist-arena-live`).
 * Decouples WebSocket / BroadcastChannel lifecycle, idle sleep/wake, and cleanup from React UI.
 */
export interface ArenaRealtimeSyncOptions {
  channelName?: string;
  clientInstanceId: string;
  events: readonly string[];
  onEvent: (event: string, payload: Record<string, unknown>) => void;
  onHelloRequest?: (sendDirect: (event: string, payload: Record<string, unknown>) => void) => void;
  onSubscribed?: (sendDirect: (event: string, payload: Record<string, unknown>) => void) => void;
}

export class ArenaRealtimeSync {
  private readonly channelName: string;
  private readonly clientInstanceId: string;
  private readonly events: readonly string[];
  private readonly onEvent: (event: string, payload: Record<string, unknown>) => void;
  private readonly onHelloRequest?: (
    sendDirect: (event: string, payload: Record<string, unknown>) => void
  ) => void;
  private readonly onSubscribed?: (
    sendDirect: (event: string, payload: Record<string, unknown>) => void
  ) => void;

  private localBus: LocalBroadcastBusHandle<{
    event?: string;
    payload?: Record<string, unknown>;
  }> | null = null;
  private sb: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private subscribed = false;
  private sleeping = false;
  private destroyed = false;

  constructor(options: ArenaRealtimeSyncOptions) {
    this.channelName = options.channelName ?? 'waist-arena-live';
    this.clientInstanceId = options.clientInstanceId;
    this.events = options.events;
    this.onEvent = options.onEvent;
    this.onHelloRequest = options.onHelloRequest;
    this.onSubscribed = options.onSubscribed;
  }

  connect(): void {
    if (this.destroyed) return;
    if (!this.localBus) {
      this.localBus = createLocalBroadcastBus(this.channelName, (msg) => {
        if (this.destroyed || !msg?.event) return;
        const payload = (msg.payload ?? {}) as Record<string, unknown>;
        if (payload._senderInstance === this.clientInstanceId) return;
        this.onEvent(msg.event, payload);
      });
    }
    this.connectRemote();
  }

  connectRemote(): void {
    if (this.destroyed || this.sb || this.channel) return;
    const sb = createDedicatedRoomSupabaseClient(40);
    if (!sb) return;

    this.sleeping = false;
    this.sb = sb;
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
      if (this.destroyed || !this.channel) return;
      this.onHelloRequest?.((ev, pl) => this.sendRemoteOnly(ev, pl));
    });

    this.channel = ch;
    ch.subscribe((status) => {
      if (this.destroyed || this.channel !== ch) return;
      this.subscribed = status === 'SUBSCRIBED';
      if (this.subscribed) {
        this.sendRemoteOnly('hello', {});
        this.onSubscribed?.((ev, pl) => this.sendRemoteOnly(ev, pl));
      }
    });
  }

  sleepRemote(): void {
    this.sleeping = true;
    this.disconnectRemote();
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

  sendRemoteOnly(event: string, payload: Record<string, unknown>): void {
    if (this.destroyed || !this.channel || !this.subscribed) return;
    this.channel.send({
      type: 'broadcast',
      event,
      payload: { ...payload, _senderInstance: this.clientInstanceId },
    });
  }

  broadcast(event: string, payload: Record<string, unknown>): void {
    if (this.destroyed) return;
    const tagged = { ...payload, _senderInstance: this.clientInstanceId };
    this.localBus?.post({ event, payload: tagged });
    if (this.channel && this.subscribed) {
      this.channel.send({
        type: 'broadcast',
        event,
        payload: tagged,
      });
    }
  }

  private disconnectRemote(): void {
    this.subscribed = false;
    const oldSb = this.sb;
    const oldCh = this.channel;
    this.sb = null;
    this.channel = null;
    if (oldSb && oldCh) {
      void oldSb.removeChannel(oldCh).finally(() => {
        oldSb.realtime.disconnect();
      });
    } else if (oldSb) {
      oldSb.realtime.disconnect();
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

/**
 * Manages Supabase Realtime Channel (Presence + Broadcast) for 2D Volleyball 4-digit Room Codes,
 * plus automatic `BroadcastChannel` fallback when testing across local tabs without Supabase keys.
 */
export class VolleyballRoomController {
  readonly roomCode: string;
  readonly clientId: string;
  private me: PresencePlayer;
  private mode: GameMode;
  private callbacks: RoomCallbacks;
  private sb: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private channelSubscribed = false;
  private broadcastPeers = new Map<string, PresencePlayer>();
  private localBc: BroadcastChannel | null = null;
  private localPeers = new Map<string, { member: PresencePlayer; seenAt: number }>();
  private localHeartbeatIv: ReturnType<typeof setInterval> | null = null;
  private knownOnline = new Map<string, PresencePlayer>();
  private currentHostId: string | null = null;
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
  private hideYieldTimer: ReturnType<typeof setTimeout> | null = null;
  private cleanupVisListener: (() => void) | null = null;
  private inputSeq = 0;
  private destroyed = false;

  constructor(opts: {
    roomCode: string;
    initialMode: GameMode;
    me: Omit<PresencePlayer, 'joinedAt' | 'slotUpdatedAt'>;
    callbacks: RoomCallbacks;
  }) {
    this.roomCode = opts.roomCode.trim();
    this.clientId = opts.me.clientId;
    this.mode = opts.initialMode;
    this.callbacks = opts.callbacks;
    const now = Date.now();
    this.me = {
      ...opts.me,
      joinedAt: now,
      slotUpdatedAt: now,
    };
    this.knownOnline.set(this.clientId, this.me);
  }

  connect(): void {
    if (this.destroyed || this.channel || this.localBc) return;
    const sb = createDedicatedRoomSupabaseClient();

    if (sb) {
      this.sb = sb;
      const ch = sb.channel(`vb_room_${this.roomCode}`, {
        config: {
          presence: { key: this.clientId },
          broadcast: { self: false, ack: false },
        },
      });

      ch.on('presence', { event: 'sync' }, () => {
        if (this.destroyed) return;
        this.reconcileSupabasePresence(ch);
      })
        .on('presence', { event: 'join' }, () => {
          if (this.destroyed) return;
          this.reconcileSupabasePresence(ch);
        })
        .on('presence', { event: 'leave' }, ({ leftPresences }) => {
          if (this.destroyed) return;
          const leftArr = (leftPresences || []) as unknown as PresencePlayer[];
          for (const lp of leftArr) {
            if (lp?.clientId) this.broadcastPeers.delete(lp.clientId);
          }
          this.handlePresenceLeaves(leftArr, () => {
            this.reconcileSupabasePresence(ch);
          });
        })
        .on('broadcast', { event: 'peer_hello' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const p = payload as { member?: PresencePlayer; requestReply?: boolean };
          if (p.member?.clientId && p.member.clientId !== this.clientId) {
            this.broadcastPeers.set(p.member.clientId, p.member);
            this.reconcileSupabasePresence(ch);
            if (p.requestReply) {
              this.sendBroadcast('peer_hello', { member: this.me, requestReply: false });
              if (this.currentHostId === this.clientId) {
                this.sendBroadcast('room_cfg', {
                  mode: this.mode,
                  hostClientId: this.clientId,
                } satisfies RoomConfigPacket);
              }
            }
          }
        })
        .on('broadcast', { event: 'peer_bye' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const cid = (payload as { clientId?: string }).clientId;
          if (cid && cid !== this.clientId) {
            const departed = this.knownOnline.get(cid) || this.broadcastPeers.get(cid);
            this.broadcastPeers.delete(cid);
            if (departed) {
              this.handlePresenceLeaves([departed], () => this.reconcileSupabasePresence(ch));
            }
          }
        })
        .on('broadcast', { event: 'room_cfg' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const cfg = payload as RoomConfigPacket;
          if (cfg.mode === '1v1' || cfg.mode === '2v2') {
            this.mode = cfg.mode;
            this.emitLobby();
          }
        })
        .on('broadcast', { event: 'host_yield' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const p = payload as { clientId?: string; isHidden?: boolean };
          if (p.clientId && p.clientId !== this.clientId) {
            const target = this.broadcastPeers.get(p.clientId) || this.knownOnline.get(p.clientId);
            if (target) {
              this.broadcastPeers.set(p.clientId, { ...target, isHidden: Boolean(p.isHidden) });
              this.reconcileSupabasePresence(ch);
            }
          }
        })
        .on('broadcast', { event: 'start_match' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const pkt = payload as StartMatchPacket;
          this.mode = pkt.mode;
          this.callbacks.onMatchStart(pkt);
        })
        .on('broadcast', { event: 'back_to_lobby' }, () => {
          if (this.destroyed) return;
          this.callbacks.onReturnToLobby();
        })
        .on('broadcast', { event: 'guest_input' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          this.callbacks.onGuestInput(payload as GuestInputPacket);
        })
        .on('broadcast', { event: 'state_sync' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          this.callbacks.onStateSnapshot(payload as NetStateSnapshot);
        })
        .subscribe(async (status) => {
          if (this.destroyed) return;
          if (status === 'SUBSCRIBED') {
            this.channelSubscribed = true;
            this.callbacks.onConnectionStatus?.(true, 'supabase');
            this.sendBroadcast('peer_hello', { member: this.me, requestReply: true });
            await this.trackVbPresenceWithRetry(ch);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            this.channelSubscribed = false;
            this.callbacks.onConnectionStatus?.(false, 'supabase');
          }
        });

      this.channel = ch;
      this.emitLobby();
    } else if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const bc = new BroadcastChannel(`vb_local_room_${this.roomCode}`);
      this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });
      this.callbacks.onConnectionStatus?.(true, 'local_tab');

      bc.onmessage = (ev) => {
        if (this.destroyed || !ev.data) return;
        const { event, payload } = ev.data as { event: string; payload: unknown };
        if (event === 'presence_ping') {
          const peer = payload as PresencePlayer;
          if (peer?.clientId && peer.clientId !== this.clientId) {
            const isNew = !this.localPeers.has(peer.clientId);
            this.localPeers.set(peer.clientId, { member: peer, seenAt: Date.now() });
            this.syncLocalPeers();
            if (isNew && this.currentHostId === this.clientId) {
              bc.postMessage({
                event: 'room_cfg',
                payload: { mode: this.mode, hostClientId: this.clientId },
              });
            }
          }
        } else if (event === 'presence_leave') {
          const leftId = (payload as { clientId?: string })?.clientId;
          if (leftId && this.localPeers.has(leftId)) {
            const departed = this.localPeers.get(leftId)!.member;
            this.localPeers.delete(leftId);
            this.handlePresenceLeaves([departed], () => this.syncLocalPeers());
          }
        } else if (event === 'room_cfg') {
          const cfg = payload as RoomConfigPacket;
          if (cfg.mode === '1v1' || cfg.mode === '2v2') {
            this.mode = cfg.mode;
            this.emitLobby();
          }
        } else if (event === 'host_yield') {
          const p = payload as { clientId?: string; isHidden?: boolean };
          if (p?.clientId && p.clientId !== this.clientId && this.localPeers.has(p.clientId)) {
            const cur = this.localPeers.get(p.clientId)!;
            this.localPeers.set(p.clientId, {
              ...cur,
              member: { ...cur.member, isHidden: Boolean(p.isHidden) },
            });
            this.syncLocalPeers();
          }
        } else if (event === 'start_match') {
          const pkt = payload as StartMatchPacket;
          this.mode = pkt.mode;
          this.callbacks.onMatchStart(pkt);
        } else if (event === 'back_to_lobby') {
          this.callbacks.onReturnToLobby();
        } else if (event === 'guest_input') {
          this.callbacks.onGuestInput(payload as GuestInputPacket);
        } else if (event === 'state_sync') {
          this.callbacks.onStateSnapshot(payload as NetStateSnapshot);
        }
      };

      this.localBc = bc;
      bc.postMessage({ event: 'presence_ping', payload: this.me });
      this.syncLocalPeers();

      this.localHeartbeatIv = setInterval(() => {
        if (this.destroyed || !this.localBc) return;
        const now = Date.now();
        this.localPeers.set(this.clientId, { member: this.me, seenAt: now });
        this.localBc.postMessage({ event: 'presence_ping', payload: this.me });

        const expired: PresencePlayer[] = [];
        for (const [cid, entry] of this.localPeers.entries()) {
          if (cid !== this.clientId && now - entry.seenAt > 3600) {
            expired.push(entry.member);
            this.localPeers.delete(cid);
          }
        }
        if (expired.length > 0) {
          this.handlePresenceLeaves(expired, () => this.syncLocalPeers());
        }
      }, 1100);
    } else {
      this.emitLobby();
    }

    if (typeof document !== 'undefined') {
      const onVisChange = () => {
        if (this.destroyed) return;
        if (document.hidden) {
          if (!this.hideYieldTimer) {
            this.hideYieldTimer = setTimeout(() => {
              this.hideYieldTimer = null;
              if (this.destroyed || !document.hidden) return;
              if (this.knownOnline.size > 1 && !this.me.isHidden) {
                this.setLocalHiddenFlag(true);
              }
            }, HOST_YIELD_DELAY_MS);
          }
        } else {
          if (this.hideYieldTimer) {
            clearTimeout(this.hideYieldTimer);
            this.hideYieldTimer = null;
          }
          if (this.me.isHidden) {
            this.setLocalHiddenFlag(false);
          }
        }
      };
      document.addEventListener('visibilitychange', onVisChange);
      this.cleanupVisListener = () => {
        document.removeEventListener('visibilitychange', onVisChange);
      };
    }
  }

  private setLocalHiddenFlag(hidden: boolean): void {
    this.me = { ...this.me, isHidden: hidden };
    const prevHost = this.currentHostId;
    this.knownOnline.set(this.clientId, this.me);
    const resolved = this.emitLobby();
    this.sendBroadcast('host_yield', { clientId: this.clientId, isHidden: hidden });
    if (this.localBc) {
      this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });
      this.localBc.postMessage({ event: 'presence_ping', payload: this.me });
    }
    if (prevHost && resolved.hostClientId && prevHost !== resolved.hostClientId) {
      const newHost = this.knownOnline.get(resolved.hostClientId);
      if (newHost) {
        this.callbacks.onHostMigrated(newHost.clientId, newHost.name);
      }
    }
  }

  private async trackVbPresenceWithRetry(ch: RealtimeChannel): Promise<void> {
    if (this.destroyed || !this.channelSubscribed) return;
    try {
      const res = await ch.track(this.me);
      if (res !== 'ok' && !this.destroyed) {
        setTimeout(() => {
          if (!this.destroyed && this.channelSubscribed) {
            void ch.track(this.me);
          }
        }, 750);
      }
    } catch {
      // ignore
    }
  }

  private reconcileSupabasePresence(ch: RealtimeChannel): void {
    const rawState = ch.presenceState<PresencePlayer>();
    const nextMap = new Map<string, PresencePlayer>();

    for (const [cid, bPeer] of this.broadcastPeers.entries()) {
      nextMap.set(cid, bPeer);
    }

    for (const presences of Object.values(rawState)) {
      if (Array.isArray(presences) && presences.length > 0) {
        const latest = presences[presences.length - 1];
        if (latest?.clientId) {
          const cached = this.broadcastPeers.get(latest.clientId);
          const merged: PresencePlayer = cached
            ? { ...latest, isHidden: cached.isHidden }
            : latest;
          nextMap.set(latest.clientId, merged);
          this.broadcastPeers.set(latest.clientId, merged);
        }
      }
    }

    nextMap.set(this.clientId, this.me);

    const prevHost = this.currentHostId;
    this.knownOnline = nextMap;
    const resolved = this.emitLobby();

    if (
      prevHost &&
      resolved.hostClientId &&
      prevHost !== resolved.hostClientId &&
      (!nextMap.has(prevHost) || Boolean(nextMap.get(prevHost)?.isHidden))
    ) {
      const newHost = nextMap.get(resolved.hostClientId);
      if (newHost) {
        this.callbacks.onHostMigrated(newHost.clientId, newHost.name);
      }
    }

    if (resolved.hostClientId === this.clientId) {
      this.sendBroadcast('room_cfg', {
        mode: this.mode,
        hostClientId: this.clientId,
      } satisfies RoomConfigPacket);
    }
  }

  private syncLocalPeers(): void {
    const nextMap = new Map<string, PresencePlayer>();
    for (const [cid, entry] of this.localPeers.entries()) {
      nextMap.set(cid, entry.member);
    }
    const prevHost = this.currentHostId;
    this.knownOnline = nextMap;
    const resolved = this.emitLobby();

    if (
      prevHost &&
      resolved.hostClientId &&
      prevHost !== resolved.hostClientId &&
      (!nextMap.has(prevHost) || Boolean(nextMap.get(prevHost)?.isHidden))
    ) {
      const newHost = nextMap.get(resolved.hostClientId);
      if (newHost) {
        this.callbacks.onHostMigrated(newHost.clientId, newHost.name);
      }
    }
  }

  private handlePresenceLeaves(
    leftList: PresencePlayer[],
    refreshFn: () => void
  ): void {
    const prevHost = this.currentHostId;
    refreshFn();
    const nextHostMember = this.currentHostId
      ? this.knownOnline.get(this.currentHostId)
      : undefined;

    for (const left of leftList) {
      if (!left?.clientId || left.clientId === this.clientId) continue;
      if (!this.knownOnline.has(left.clientId)) {
        const migratedTo =
          prevHost === left.clientId && nextHostMember
            ? nextHostMember.name
            : undefined;
        this.callbacks.onPlayerDisconnected(left, migratedTo);
      }
    }
  }

  private emitLobby(): ResolvedLobbyState {
    const resolved = resolveLobbyPresence(
      Array.from(this.knownOnline.values()),
      this.mode
    );
    this.currentHostId = resolved.hostClientId;
    this.callbacks.onLobbyChange(resolved);
    return resolved;
  }

  private sendBroadcast(event: string, payload: unknown): void {
    if (this.destroyed) return;
    if (this.channel) {
      this.channel.send({
        type: 'broadcast',
        event,
        payload,
      });
    } else if (this.localBc) {
      this.localBc.postMessage({ event, payload });
    }
  }

  async updateMyPresence(
    patch: Partial<Pick<PresencePlayer, 'desiredSlot' | 'ready' | 'name' | 'skin' | 'color'>>
  ): Promise<void> {
    if (this.destroyed) return;
    const slotChanged =
      patch.desiredSlot !== undefined && patch.desiredSlot !== this.me.desiredSlot;
    this.me = {
      ...this.me,
      ...patch,
      slotUpdatedAt: slotChanged ? Date.now() : this.me.slotUpdatedAt,
    };
    this.knownOnline.set(this.clientId, this.me);
    this.emitLobby();

    if (this.channel) {
      this.sendBroadcast('peer_hello', { member: this.me, requestReply: false });
      if (this.channelSubscribed) {
        await this.trackVbPresenceWithRetry(this.channel);
      }
    } else if (this.localBc) {
      this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });
      this.localBc.postMessage({ event: 'presence_ping', payload: this.me });
    }
  }

  setRoomMode(nextMode: GameMode): void {
    if (this.currentHostId !== this.clientId) return;
    this.mode = nextMode;
    this.emitLobby();
    this.sendBroadcast('room_cfg', {
      mode: nextMode,
      hostClientId: this.clientId,
    } satisfies RoomConfigPacket);
  }

  broadcastMatchStart(pkt: StartMatchPacket): void {
    this.mode = pkt.mode;
    this.sendBroadcast('start_match', pkt);
  }

  broadcastReturnToLobby(): void {
    this.sendBroadcast('back_to_lobby', { ts: Date.now() });
  }

  broadcastHostState(snap: NetStateSnapshot): void {
    this.sendBroadcast('state_sync', snap);
  }

  sendGuestInputOnChange(slot: PlayerSlot, nextInput: PlayerInput): void {
    if (inputsEqual(this.lastSentInput, nextInput)) return;
    this.lastSentInput = { ...nextInput };
    this.lastInputSlot = slot;
    this.emitGuestInputPacket(slot, nextInput);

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
  }

  private emitGuestInputPacket(slot: PlayerSlot, inp: PlayerInput): void {
    this.inputSeq += 1;
    const pkt: GuestInputPacket = {
      clientId: this.clientId,
      slot,
      seq: this.inputSeq,
      inp: { ...inp },
    };
    this.sendBroadcast('guest_input', pkt);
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
    if (this.hideYieldTimer) {
      clearTimeout(this.hideYieldTimer);
      this.hideYieldTimer = null;
    }
    if (this.cleanupVisListener) {
      this.cleanupVisListener();
      this.cleanupVisListener = null;
    }
    if (this.localHeartbeatIv) {
      clearInterval(this.localHeartbeatIv);
      this.localHeartbeatIv = null;
    }
    if (this.localBc) {
      try {
        this.localBc.postMessage({
          event: 'presence_leave',
          payload: { clientId: this.clientId },
        });
        this.localBc.close();
      } catch {
        // ignore
      }
      this.localBc = null;
    }
    if (this.channel || this.sb) {
      const sb = this.sb;
      const ch = this.channel;
      const wasSub = this.channelSubscribed;
      this.channel = null;
      this.sb = null;
      this.channelSubscribed = false;
      if (ch && sb) {
        if (wasSub) {
          ch.send({ type: 'broadcast', event: 'peer_bye', payload: { clientId: this.clientId } });
        }
        void ch
          .untrack()
          .catch(() => {})
          .finally(() => {
            void sb.removeChannel(ch).finally(() => {
              sb.realtime.disconnect();
            });
          });
      } else if (sb) {
        sb.realtime.disconnect();
      }
    }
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

/**
 * Manages Supabase Realtime Channel (Presence + Broadcast) for 3v3 Street Mini-Goal & 1v1 Penalty Shootout,
 * with automatic `BroadcastChannel` fallback and full socket teardown on `destroy()`.
 */
export class PenaltyRoomController {
  readonly roomCode: string;
  readonly clientId: string;
  private me: PenaltyPresenceMember;
  private matchMode: FootballLobbyMode;
  private callbacks: PenaltyRoomCallbacks;
  private sb: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private channelSubscribed = false;
  private broadcastPeers = new Map<string, PenaltyPresenceMember>();
  private localBc: BroadcastChannel | null = null;
  private localHeartbeatIv: ReturnType<typeof setInterval> | null = null;
  private localPeers = new Map<string, { member: PenaltyPresenceMember; seenAt: number }>();
  private knownOnline = new Map<string, PenaltyPresenceMember>();
  private currentHostId: string | null = null;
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
  private hideYieldTimer: ReturnType<typeof setTimeout> | null = null;
  private cleanupVisListener: (() => void) | null = null;
  private fbInputSeq = 0;
  private destroyed = false;

  constructor(opts: {
    roomCode: string;
    initialMatchMode?: FootballLobbyMode;
    me: Omit<PenaltyPresenceMember, 'joinedAt'>;
    callbacks: PenaltyRoomCallbacks;
  }) {
    this.roomCode = opts.roomCode;
    this.clientId = opts.me.clientId;
    this.matchMode = opts.initialMatchMode || 'match_3v3';
    this.me = {
      ...opts.me,
      joinedAt: Date.now(),
    };
    this.callbacks = opts.callbacks;
    this.knownOnline.set(this.clientId, this.me);
  }

  connect(): void {
    if (this.destroyed || this.channel || this.localBc) return;
    const sb = createDedicatedRoomSupabaseClient();

    if (sb) {
      this.sb = sb;
      const ch = sb.channel(`penalty_room_${this.roomCode}`, {
        config: {
          presence: { key: this.clientId },
          broadcast: { self: false, ack: false },
        },
      });

      const syncPresence = () => {
        if (this.destroyed) return;
        const raw = ch.presenceState<PenaltyPresenceMember>();
        const nextMap = new Map<string, PenaltyPresenceMember>();
        for (const [cid, bPeer] of this.broadcastPeers.entries()) {
          nextMap.set(cid, bPeer);
        }
        for (const arr of Object.values(raw)) {
          if (Array.isArray(arr) && arr.length > 0) {
            const latest = arr[arr.length - 1];
            if (latest?.clientId) {
              const cached = this.broadcastPeers.get(latest.clientId);
              const base =
                cached && (cached.slotUpdatedAt || 0) > (latest.slotUpdatedAt || 0)
                  ? cached
                  : latest;
              const newer: PenaltyPresenceMember = cached
                ? { ...base, isHidden: cached.isHidden }
                : base;
              nextMap.set(latest.clientId, newer);
              this.broadcastPeers.set(latest.clientId, newer);
            }
          }
        }
        nextMap.set(this.clientId, this.me);
        const prevHost = this.currentHostId;
        this.knownOnline = nextMap;
        const resolved = this.emitLobby();
        if (
          prevHost &&
          resolved.hostClientId &&
          prevHost !== resolved.hostClientId &&
          nextMap.has(prevHost) &&
          Boolean(nextMap.get(prevHost)?.isHidden)
        ) {
          const newHost = nextMap.get(resolved.hostClientId);
          if (newHost) {
            this.callbacks.onHostMigrated?.(newHost.clientId, newHost.name);
          }
        }
        if (resolved.hostClientId === this.clientId) {
          this.sendBroadcast('room_mode', { matchMode: this.matchMode });
        }
      };

      ch.on('presence', { event: 'sync' }, syncPresence)
        .on('presence', { event: 'join' }, syncPresence)
        .on('presence', { event: 'leave' }, ({ leftPresences }) => {
          if (this.destroyed) return;
          const leftList = (leftPresences || []) as unknown as PenaltyPresenceMember[];
          for (const lp of leftList) {
            if (lp?.clientId) this.broadcastPeers.delete(lp.clientId);
          }
          syncPresence();
          const resolved = resolvePenaltyLobbyPresence(
            Array.from(this.knownOnline.values()),
            this.matchMode
          );
          for (const left of leftList) {
            if (!left?.clientId || left.clientId === this.clientId) continue;
            if (!this.knownOnline.has(left.clientId)) {
              this.callbacks.onOpponentLeft(left, resolved.hostClientId);
            }
          }
        })
        .on('broadcast', { event: 'peer_hello' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const p = payload as { member?: PenaltyPresenceMember; requestReply?: boolean };
          if (p.member?.clientId && p.member.clientId !== this.clientId) {
            this.broadcastPeers.set(p.member.clientId, p.member);
            syncPresence();
            if (p.requestReply) {
              this.sendBroadcast('peer_hello', { member: this.me, requestReply: false });
            }
          }
        })
        .on('broadcast', { event: 'peer_bye' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const cid = (payload as { clientId?: string }).clientId;
          if (cid && cid !== this.clientId) {
            const departed = this.knownOnline.get(cid) || this.broadcastPeers.get(cid);
            this.broadcastPeers.delete(cid);
            syncPresence();
            if (departed && !this.knownOnline.has(cid)) {
              const resolved = resolvePenaltyLobbyPresence(
                Array.from(this.knownOnline.values()),
                this.matchMode
              );
              this.callbacks.onOpponentLeft(departed, resolved.hostClientId);
            }
          }
        })
        .on('broadcast', { event: 'room_mode' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            const m = (payload as { matchMode?: string }).matchMode;
            if (m === 'penalty' || m === 'match_3v3') {
              this.matchMode = m;
              this.emitLobby();
            }
          }
        })
        .on('broadcast', { event: 'host_yield' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            const p = payload as { clientId?: string; isHidden?: boolean };
            if (p.clientId && p.clientId !== this.clientId) {
              const target = this.broadcastPeers.get(p.clientId) || this.knownOnline.get(p.clientId);
              if (target) {
                this.broadcastPeers.set(p.clientId, { ...target, isHidden: Boolean(p.isHidden) });
                syncPresence();
              }
            }
          }
        })
        .on('broadcast', { event: 'penalty_start' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            const pkt = payload as PenaltyStartPacket;
            if (pkt.matchMode) this.matchMode = pkt.matchMode;
            this.callbacks.onMatchStart(pkt);
          }
        })
        .on('broadcast', { event: 'shooter_locked_notice' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            this.callbacks.onShooterLockedNotice(Number((payload as { turnIndex: number }).turnIndex));
          }
        })
        .on('broadcast', { event: 'keeper_locked_notice' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            this.callbacks.onKeeperLockedNotice(Number((payload as { turnIndex: number }).turnIndex));
          }
        })
        .on('broadcast', { event: 'shooter_lock' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            this.callbacks.onShooterChoiceForHost(payload as PenaltyShooterLockPacket);
          }
        })
        .on('broadcast', { event: 'keeper_lock' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            this.callbacks.onKeeperChoiceForHost(payload as PenaltyKeeperLockPacket);
          }
        })
        .on('broadcast', { event: 'turn_reveal' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            this.callbacks.onTurnReveal(payload as PenaltyTurnRevealPacket);
          }
        })
        .on('broadcast', { event: 'fb_input' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            this.callbacks.onFootballGuestInput?.(payload as FootballGuestInputPacket);
          }
        })
        .on('broadcast', { event: 'fb_state' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            this.callbacks.onFootballStateSnapshot?.(payload as FootballNetSnapshot);
          }
        })
        .on('broadcast', { event: 'tie_to_penalty' }, ({ payload }) => {
          if (!this.destroyed && payload) {
            const p = payload as { matchUid?: string; tiedScore?: number };
            this.callbacks.onTieBreakToPenalty?.(
              String(p.matchUid || ''),
              typeof p.tiedScore === 'number' ? p.tiedScore : undefined
            );
          }
        })
        .on('broadcast', { event: 'back_to_lobby' }, () => {
          if (!this.destroyed) {
            this.callbacks.onReturnToLobby();
          }
        })
        .subscribe(async (status) => {
          if (this.destroyed) return;
          if (status === 'SUBSCRIBED') {
            this.channelSubscribed = true;
            this.callbacks.onConnectionStatus?.(true, 'supabase');
            this.sendBroadcast('peer_hello', { member: this.me, requestReply: true });
            await this.trackPenaltyPresenceWithRetry(ch);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            this.channelSubscribed = false;
            this.callbacks.onConnectionStatus?.(false, 'supabase');
          }
        });

      this.channel = ch;
      this.emitLobby();
    } else if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const bc = new BroadcastChannel(`penalty_local_room_${this.roomCode}`);
      this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });
      this.callbacks.onConnectionStatus?.(true, 'local_tab');

      bc.onmessage = (ev) => {
        if (this.destroyed || !ev.data) return;
        const { event, payload } = ev.data as { event: string; payload: unknown };
        if (event === 'presence_ping') {
          const peer = payload as PenaltyPresenceMember;
          if (peer?.clientId && peer.clientId !== this.clientId) {
            const isNew = !this.localPeers.has(peer.clientId);
            this.localPeers.set(peer.clientId, { member: peer, seenAt: Date.now() });
            const resolved = this.syncLocalPeers();
            if (isNew && resolved.hostClientId === this.clientId) {
              bc.postMessage({ event: 'room_mode', payload: { matchMode: this.matchMode } });
            }
          }
        } else if (event === 'presence_leave') {
          const leftId = (payload as { clientId?: string })?.clientId;
          if (leftId && this.localPeers.has(leftId)) {
            const gone = this.localPeers.get(leftId)!.member;
            this.localPeers.delete(leftId);
            const resolved = this.syncLocalPeers();
            this.callbacks.onOpponentLeft(gone, resolved.hostClientId);
          }
        } else if (event === 'room_mode') {
          const m = (payload as { matchMode?: string })?.matchMode;
          if (m === 'penalty' || m === 'match_3v3') {
            this.matchMode = m;
            this.emitLobby();
          }
        } else if (event === 'host_yield') {
          const p = payload as { clientId?: string; isHidden?: boolean };
          if (p?.clientId && p.clientId !== this.clientId && this.localPeers.has(p.clientId)) {
            const cur = this.localPeers.get(p.clientId)!;
            this.localPeers.set(p.clientId, {
              ...cur,
              member: { ...cur.member, isHidden: Boolean(p.isHidden) },
            });
            const prevHost = this.currentHostId;
            const resolved = this.syncLocalPeers();
            if (prevHost && resolved.hostClientId && prevHost !== resolved.hostClientId) {
              const newHost = this.knownOnline.get(resolved.hostClientId);
              if (newHost) {
                this.callbacks.onHostMigrated?.(newHost.clientId, newHost.name);
              }
            }
          }
        } else if (event === 'penalty_start') {
          const pkt = payload as PenaltyStartPacket;
          if (pkt.matchMode) this.matchMode = pkt.matchMode;
          this.callbacks.onMatchStart(pkt);
        } else if (event === 'shooter_locked_notice') {
          this.callbacks.onShooterLockedNotice(Number((payload as { turnIndex: number }).turnIndex));
        } else if (event === 'keeper_locked_notice') {
          this.callbacks.onKeeperLockedNotice(Number((payload as { turnIndex: number }).turnIndex));
        } else if (event === 'shooter_lock') {
          this.callbacks.onShooterChoiceForHost(payload as PenaltyShooterLockPacket);
        } else if (event === 'keeper_lock') {
          this.callbacks.onKeeperChoiceForHost(payload as PenaltyKeeperLockPacket);
        } else if (event === 'turn_reveal') {
          this.callbacks.onTurnReveal(payload as PenaltyTurnRevealPacket);
        } else if (event === 'fb_input') {
          this.callbacks.onFootballGuestInput?.(payload as FootballGuestInputPacket);
        } else if (event === 'fb_state') {
          this.callbacks.onFootballStateSnapshot?.(payload as FootballNetSnapshot);
        } else if (event === 'tie_to_penalty') {
          const p = payload as { matchUid?: string; tiedScore?: number };
          this.callbacks.onTieBreakToPenalty?.(
            String(p?.matchUid || ''),
            typeof p?.tiedScore === 'number' ? p.tiedScore : undefined
          );
        } else if (event === 'back_to_lobby') {
          this.callbacks.onReturnToLobby();
        }
      };

      this.localBc = bc;
      bc.postMessage({ event: 'presence_ping', payload: this.me });
      this.syncLocalPeers();

      this.localHeartbeatIv = setInterval(() => {
        if (this.destroyed || !this.localBc) return;
        const now = Date.now();
        this.localPeers.set(this.clientId, { member: this.me, seenAt: now });
        this.localBc.postMessage({ event: 'presence_ping', payload: this.me });
        for (const [cid, entry] of this.localPeers.entries()) {
          if (cid !== this.clientId && now - entry.seenAt > 3600) {
            this.localPeers.delete(cid);
            const resolved = this.syncLocalPeers();
            this.callbacks.onOpponentLeft(entry.member, resolved.hostClientId);
          }
        }
      }, 1100);
    } else {
      this.emitLobby();
    }

    if (typeof document !== 'undefined') {
      const onVisChange = () => {
        if (this.destroyed) return;
        if (document.hidden) {
          if (!this.hideYieldTimer) {
            this.hideYieldTimer = setTimeout(() => {
              this.hideYieldTimer = null;
              if (this.destroyed || !document.hidden) return;
              if (this.knownOnline.size > 1 && !this.me.isHidden) {
                this.setLocalHiddenFlag(true);
              }
            }, HOST_YIELD_DELAY_MS);
          }
        } else {
          if (this.hideYieldTimer) {
            clearTimeout(this.hideYieldTimer);
            this.hideYieldTimer = null;
          }
          if (this.me.isHidden) {
            this.setLocalHiddenFlag(false);
          }
        }
      };
      document.addEventListener('visibilitychange', onVisChange);
      this.cleanupVisListener = () => {
        document.removeEventListener('visibilitychange', onVisChange);
      };
    }
  }

  private setLocalHiddenFlag(hidden: boolean): void {
    this.me = { ...this.me, isHidden: hidden };
    const prevHost = this.currentHostId;
    this.knownOnline.set(this.clientId, this.me);
    const resolved = this.emitLobby();
    this.sendBroadcast('host_yield', { clientId: this.clientId, isHidden: hidden });
    if (this.localBc) {
      this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });
      this.localBc.postMessage({ event: 'presence_ping', payload: this.me });
    }
    if (prevHost && resolved.hostClientId && prevHost !== resolved.hostClientId) {
      const newHost = this.knownOnline.get(resolved.hostClientId);
      if (newHost) {
        this.callbacks.onHostMigrated?.(newHost.clientId, newHost.name);
      }
    }
  }

  private syncLocalPeers(): PenaltyResolvedLobby {
    const nextMap = new Map<string, PenaltyPresenceMember>();
    for (const [cid, entry] of this.localPeers.entries()) {
      nextMap.set(cid, entry.member);
    }
    this.knownOnline = nextMap;
    return this.emitLobby();
  }

  private emitLobby(): PenaltyResolvedLobby {
    const resolved = resolvePenaltyLobbyPresence(
      Array.from(this.knownOnline.values()),
      this.matchMode
    );
    this.currentHostId = resolved.hostClientId;
    this.callbacks.onLobbyChange(resolved);
    return resolved;
  }

  private sendBroadcast(event: string, payload: unknown): void {
    if (this.destroyed) return;
    if (this.channel) {
      this.channel.send({ type: 'broadcast', event, payload });
    } else if (this.localBc) {
      this.localBc.postMessage({ event, payload });
    }
  }

  private async trackPenaltyPresenceWithRetry(ch: RealtimeChannel): Promise<void> {
    if (this.destroyed || !this.channelSubscribed) return;
    try {
      const res = await ch.track(this.me);
      if (res !== 'ok' && !this.destroyed) {
        setTimeout(() => {
          if (!this.destroyed && this.channelSubscribed) {
            void ch.track(this.me);
          }
        }, 750);
      }
    } catch {
      // ignore
    }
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
    this.me = {
      ...this.me,
      ...patch,
      slotUpdatedAt: patch.slotUpdatedAt ?? Date.now(),
    };
    this.knownOnline.set(this.clientId, this.me);
    this.emitLobby();
    if (this.channel) {
      if (this.channelSubscribed) {
        this.sendBroadcast('peer_hello', { member: this.me, requestReply: false });
        await this.trackPenaltyPresenceWithRetry(this.channel);
      }
    } else if (this.localBc) {
      this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });
      this.localBc.postMessage({ event: 'presence_ping', payload: this.me });
    }
  }

  setLobbyMatchMode(nextMode: FootballLobbyMode): void {
    this.matchMode = nextMode;
    this.emitLobby();
    this.sendBroadcast('room_mode', { matchMode: nextMode });
  }

  broadcastMatchStart(pkt: PenaltyStartPacket): void {
    this.matchMode = pkt.matchMode;
    this.sendBroadcast('penalty_start', pkt);
  }

  broadcastFootballHostState(snap: FootballNetSnapshot): void {
    this.sendBroadcast('fb_state', snap);
  }

  sendFootballGuestInputOnChange(mySlot: FootballSlotId, rawInput: TeamControlInput): void {
    const quantized: TeamControlInput = {
      ...rawInput,
      moveX: quantizeAxis(rawInput.moveX),
      moveZ: quantizeAxis(rawInput.moveZ),
    };
    if (teamInputsEqual(this.lastSentFbInput, quantized)) return;
    this.lastSentFbInput = { ...quantized };
    this.lastFbSlot = mySlot;
    this.emitFootballInputPacket(mySlot, quantized);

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
  }

  private emitFootballInputPacket(slot: FootballSlotId, inp: TeamControlInput): void {
    this.fbInputSeq += 1;
    const pkt: FootballGuestInputPacket = {
      clientId: this.clientId,
      slot,
      seq: this.fbInputSeq,
      inp: { ...inp },
    };
    this.sendBroadcast('fb_input', pkt);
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
    this.sendBroadcast('tie_to_penalty', { matchUid, tiedScore });
  }

  sendShooterLock(pkt: PenaltyShooterLockPacket, amIHost: boolean): void {
    this.sendBroadcast('shooter_locked_notice', { turnIndex: pkt.turnIndex });
    if (!amIHost) {
      this.sendBroadcast('shooter_lock', pkt);
    }
  }

  sendKeeperLock(pkt: PenaltyKeeperLockPacket, amIHost: boolean): void {
    this.sendBroadcast('keeper_locked_notice', { turnIndex: pkt.turnIndex });
    if (!amIHost) {
      this.sendBroadcast('keeper_lock', pkt);
    }
  }

  broadcastTurnReveal(pkt: PenaltyTurnRevealPacket): void {
    this.sendBroadcast('turn_reveal', pkt);
  }

  broadcastReturnToLobby(): void {
    this.sendBroadcast('back_to_lobby', { ts: Date.now() });
  }

  getMySide(p1Id: string): PenaltySide {
    return this.clientId === p1Id ? 'p1' : 'p2';
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.resetFootballInputCache();
    if (this.hideYieldTimer) {
      clearTimeout(this.hideYieldTimer);
      this.hideYieldTimer = null;
    }
    if (this.cleanupVisListener) {
      this.cleanupVisListener();
      this.cleanupVisListener = null;
    }
    if (this.localHeartbeatIv) {
      clearInterval(this.localHeartbeatIv);
      this.localHeartbeatIv = null;
    }
    if (this.localBc) {
      try {
        this.localBc.postMessage({ event: 'presence_leave', payload: { clientId: this.clientId } });
        this.localBc.close();
      } catch {
        // ignore
      }
      this.localBc = null;
    }
    if (this.channel || this.sb) {
      const sb = this.sb;
      const ch = this.channel;
      const wasSub = this.channelSubscribed;
      this.channel = null;
      this.sb = null;
      this.channelSubscribed = false;
      if (ch && sb) {
        if (wasSub) {
          ch.send({ type: 'broadcast', event: 'peer_bye', payload: { clientId: this.clientId } });
        }
        void ch
          .untrack()
          .catch(() => {})
          .finally(() => {
            void sb.removeChannel(ch).finally(() => {
              sb.realtime.disconnect();
            });
          });
      } else if (sb) {
        sb.realtime.disconnect();
      }
    }
  }
}
