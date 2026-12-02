import {
  awaitPendingChannelRemoval,
  getSharedSupabaseClient,
  removeSharedChannel,
  type RealtimeChannel,
  type SupabaseClient,
} from '@/network/supabase_client';
import {
  HOST_PING_BUCKET_MS,
  HOST_YIELD_DELAY_MS,
  compareHostCandidates,
  detectIsDesktopDevice,
  type BaseHostCandidate,
} from '@/network/room_presence';
import { HOST_BROADCAST_INTERVAL_MS } from '@/network/state_interpolator';

export const ROOM_PING_INTERVAL_MS = 4000;
export const ROOM_HEARTBEAT_INTERVAL_MS = 4000;
export const WATCHDOG_BASE_DELAY_MS = 1200;
export const WATCHDOG_MAX_DELAY_MS = 8000;

export type RoomPingQuality = 'good' | 'fair' | 'poor' | 'unknown';

export interface RoomNetworkMetrics {
  rttMs: number | null;
  jitterMs: number;
  quality: RoomPingQuality;
}

export interface RoomHeartbeatPacket {
  roomCode: string;
  status: string;
  ts: number;
}

export interface BaseRoomMember extends BaseHostCandidate {
  clientId: string;
  name?: string;
  joinedAt: number;
  isCreator?: boolean;
  isHidden?: boolean;
  isDesktop?: boolean;
  pingMs?: number;
}

export interface BaseRoomControllerOptions<TMember extends BaseRoomMember> {
  roomCode: string;
  topic: string;
  localChannelName?: string;
  localBusMode?: 'fallback' | 'dual' | 'none';
  me: TMember;
  /**
   * Broadcast event names to subscribe on Supabase Realtime.
   * Built-in internal events (`peer_hello`, `peer_bye`, `host_yield`, `host_meta`,
   * `net_ping`, `net_pong`, `room_hb`) are always wired automatically.
   */
  events?: readonly string[];
  enablePresence?: boolean;
  /**
   * When true (default), BaseRoomController automatically handles `peer_hello` / `peer_bye`
   * and BroadcastChannel `presence_ping` / `presence_leave` to populate `members`.
   * Set false for rooms that keep legacy peer-handshake payloads (e.g. `hello_peer`/`bye_peer`).
   */
  autoHandleHelloBye?: boolean;
  byeEventName?: string | null;
  /**
   * Returns true while a live match is in progress so Host does NOT flip-flop mid-match
   * due to minor ping changes — only migrating if the current Host disconnects or hides (> 1.5s).
   */
  isMatchActive?: () => boolean;
  /** Current room phase/status string for lightweight `room_hb` packets (e.g. `'waiting' | 'playing'`). */
  getRoomStatus?: () => string;
  /** Optional merge hook when combining Supabase Presence entries with cached broadcast peer data. */
  mergeMember?: (cached: TMember, incoming: TMember) => TMember;
  onMembersChange?: (members: TMember[], hostClientId: string | null) => void;
  onMemberLeft?: (left: TMember, nextHostClientId: string | null, remaining: TMember[]) => void;
  onHostMigrated?: (newHost: TMember, prevHostClientId: string) => void;
  onPeerHelloRequest?: (peer: TMember) => void;
  onEvent?: (event: string, payload: Record<string, unknown>) => void;
  onConnectionStatus?: (connected: boolean, transport: 'supabase' | 'local_tab') => void;
  onSubscribed?: (transport: 'supabase' | 'local_tab') => void;
  onPingUpdate?: (metrics: RoomNetworkMetrics) => void;
  onRoomHeartbeat?: (hb: RoomHeartbeatPacket) => void;
  /** Injectable Supabase provider for unit tests (defaults to `getSharedSupabaseClient`). */
  supabaseClientProvider?: () => SupabaseClient | null;
  pingIntervalMs?: number;
  heartbeatIntervalMs?: number;
  hostYieldDelayMs?: number;
}

interface PendingPingEntry {
  sentAt: number;
}

const ALWAYS_INTERNAL_EVENTS = new Set<string>([
  'host_yield',
  'host_meta',
  'net_ping',
  'net_pong',
  'room_hb',
]);

function computePingQuality(rttMs: number | null): RoomPingQuality {
  if (rttMs === null || !Number.isFinite(rttMs)) return 'unknown';
  if (rttMs < 60) return 'good';
  if (rttMs <= 120) return 'fair';
  return 'poor';
}

function nowPerfMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Unified Pure-TypeScript Room Controller shared by all 6 mini-games:
 *  - Multiplexes onto the Singleton `getSharedSupabaseClient()` WebSocket (1 socket/tab)
 *  - Cleans up ONLY its own channel via `removeSharedChannel(sb, ch)` (never `removeAllChannels()`)
 *  - Presence tracking + `peer_hello`/`peer_bye` fallback + BroadcastChannel (`fallback` or `dual`)
 *  - Live RTT Ping/Pong every 4s with EWMA Ping & Jitter estimation
 *  - Smart Host Election (`!isHidden > Desktop > Lowest Ping > Creator > joinedAt`)
 *  - Auto Host Migration after 1.5s background tab hide (`HOST_YIELD_DELAY_MS`)
 *  - Background Host 50ms ticker when `document.hidden`
 *  - Lightweight 4s room heartbeat `{ roomCode, status, ts }`
 *  - Watchdog reconnect with capped exponential backoff on `CHANNEL_ERROR` / `TIMED_OUT`
 */
export class BaseRoomController<TMember extends BaseRoomMember = BaseRoomMember> {
  readonly roomCode: string;
  readonly topic: string;
  readonly clientId: string;

  private readonly localChannelName: string;
  private readonly localBusMode: 'fallback' | 'dual' | 'none';
  private readonly customEvents: readonly string[];
  private readonly enablePresence: boolean;
  private readonly autoHandleHelloBye: boolean;
  private readonly byeEventName: string | null;
  private readonly isMatchActive?: () => boolean;
  private readonly getRoomStatus?: () => string;
  private readonly mergeMember?: (cached: TMember, incoming: TMember) => TMember;
  private readonly onMembersChange?: (members: TMember[], hostClientId: string | null) => void;
  private readonly onMemberLeft?: (
    left: TMember,
    nextHostClientId: string | null,
    remaining: TMember[]
  ) => void;
  private readonly onHostMigrated?: (newHost: TMember, prevHostClientId: string) => void;
  private readonly onPeerHelloRequest?: (peer: TMember) => void;
  private readonly onEvent?: (event: string, payload: Record<string, unknown>) => void;
  private readonly onConnectionStatus?: (
    connected: boolean,
    transport: 'supabase' | 'local_tab'
  ) => void;
  private readonly onSubscribed?: (transport: 'supabase' | 'local_tab') => void;
  private readonly onPingUpdate?: (metrics: RoomNetworkMetrics) => void;
  private readonly onRoomHeartbeat?: (hb: RoomHeartbeatPacket) => void;
  private readonly getSupabaseClient: () => SupabaseClient | null;
  private readonly pingIntervalMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly hostYieldDelayMs: number;

  private me: TMember;
  private sb: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private channelSubscribed = false;
  private connectEpoch = 0;

  private localBc: BroadcastChannel | null = null;
  private localPeers = new Map<string, { member: TMember; seenAt: number }>();
  private localHeartbeatIv: ReturnType<typeof setInterval> | null = null;

  private broadcastPeers = new Map<string, TMember>();
  private knownOnline = new Map<string, TMember>();
  private currentHostId: string | null = null;
  private hasRemotePeers = false;

  // Live Ping (EWMA) + Jitter state
  private pingIv: ReturnType<typeof setInterval> | null = null;
  private pingSeq = 0;
  private pendingPings = new Map<number, PendingPingEntry>();
  private lastRepliedPingIdByPeer = new Map<string, number>();
  private ewmaRttMs: number | null = null;
  private ewmaJitterMs = 0;
  private lastBroadcastPingBucket: number | null = null;

  // Lightweight Heartbeat state
  private roomHeartbeatIv: ReturnType<typeof setInterval> | null = null;
  private lastRemoteHeartbeatAt = 0;

  // Visibility & Auto Host Migration (1.5s)
  private hideYieldTimer: ReturnType<typeof setTimeout> | null = null;
  private cleanupVisListener: (() => void) | null = null;

  // Background Host 50ms ticker
  private bgHostTickFn: ((nowMs: number) => void) | null = null;
  private bgHostIntervalMs = HOST_BROADCAST_INTERVAL_MS;
  private bgHostIv: ReturnType<typeof setInterval> | null = null;
  private cleanupBgVisListener: (() => void) | null = null;

  // Watchdog reconnect
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;

  private eventHandlers = new Map<string, Set<(payload: Record<string, unknown>) => void>>();
  private connected = false;
  private destroyed = false;

  constructor(opts: BaseRoomControllerOptions<TMember>) {
    this.roomCode = opts.roomCode.trim();
    this.topic = opts.topic;
    this.localChannelName = opts.localChannelName ?? `${opts.topic}_local`;
    this.localBusMode = opts.localBusMode ?? 'fallback';
    this.customEvents = opts.events ?? [];
    this.enablePresence = opts.enablePresence ?? true;
    this.autoHandleHelloBye = opts.autoHandleHelloBye ?? true;
    this.byeEventName = opts.byeEventName === undefined ? 'peer_bye' : opts.byeEventName;
    this.isMatchActive = opts.isMatchActive;
    this.getRoomStatus = opts.getRoomStatus;
    this.mergeMember = opts.mergeMember;
    this.onMembersChange = opts.onMembersChange;
    this.onMemberLeft = opts.onMemberLeft;
    this.onHostMigrated = opts.onHostMigrated;
    this.onPeerHelloRequest = opts.onPeerHelloRequest;
    this.onEvent = opts.onEvent;
    this.onConnectionStatus = opts.onConnectionStatus;
    this.onSubscribed = opts.onSubscribed;
    this.onPingUpdate = opts.onPingUpdate;
    this.onRoomHeartbeat = opts.onRoomHeartbeat;
    this.getSupabaseClient = opts.supabaseClientProvider ?? getSharedSupabaseClient;
    this.pingIntervalMs = opts.pingIntervalMs ?? ROOM_PING_INTERVAL_MS;
    this.heartbeatIntervalMs = opts.heartbeatIntervalMs ?? ROOM_HEARTBEAT_INTERVAL_MS;
    this.hostYieldDelayMs = opts.hostYieldDelayMs ?? HOST_YIELD_DELAY_MS;

    this.me = {
      ...opts.me,
      isDesktop: opts.me.isDesktop ?? detectIsDesktopDevice(),
      isHidden: opts.me.isHidden ?? (typeof document !== 'undefined' ? document.hidden : false),
    };
    this.clientId = this.me.clientId;
    this.knownOnline.set(this.clientId, this.me);
  }

  /** Register an extra runtime listener for a custom broadcast event. Returns an unsubscribe fn. */
  on(event: string, handler: (payload: Record<string, unknown>) => void): () => void {
    let set = this.eventHandlers.get(event);
    if (!set) {
      set = new Set();
      this.eventHandlers.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  getMe(): TMember {
    return this.me;
  }

  getHostClientId(): string | null {
    return this.currentHostId;
  }

  isHost(): boolean {
    return this.currentHostId === this.clientId;
  }

  isSubscribed(): boolean {
    return this.channelSubscribed || Boolean(this.localBc);
  }

  getMembers(): TMember[] {
    return Array.from(this.knownOnline.values());
  }

  getMember(clientId: string): TMember | undefined {
    return this.knownOnline.get(clientId);
  }

  /**
   * Synchronously patches all cached peer entries (both `broadcastPeers` and `knownOnline`,
   * plus local BroadcastChannel peers) so transient remote state such as `inMatch: true`
   * cannot flash or resurrect after a `back_to_waiting` broadcast arrives before Presence syncs.
   */
  patchCachedPeers(updater: (member: TMember) => TMember): void {
    if (this.destroyed) return;
    for (const [cid, peer] of this.broadcastPeers.entries()) {
      this.broadcastPeers.set(cid, updater(peer));
    }
    for (const [cid, peer] of this.knownOnline.entries()) {
      const next = updater(peer);
      this.knownOnline.set(cid, next);
      if (cid === this.clientId) {
        this.me = next;
      }
    }
    for (const [cid, entry] of this.localPeers.entries()) {
      this.localPeers.set(cid, { ...entry, member: updater(entry.member) });
    }
    this.emitMembers(false);
  }

  getMetrics(): RoomNetworkMetrics {
    return {
      rttMs: this.ewmaRttMs !== null ? Math.round(this.ewmaRttMs) : null,
      jitterMs: Math.round(this.ewmaJitterMs),
      quality: computePingQuality(this.ewmaRttMs),
    };
  }

  getReconnectAttempts(): number {
    return this.reconnectAttempts;
  }

  getLastRemoteHeartbeatAt(): number {
    return this.lastRemoteHeartbeatAt;
  }

  /**
   * Connects to the shared Supabase Realtime channel and/or BroadcastChannel.
   * Synchronously emits initial self-presence before waiting for WebSocket handshake.
   */
  connect(): void {
    if (this.destroyed || this.connected) return;
    this.connected = true;

    const sb = this.getSupabaseClient();
    const shouldAttachLocal =
      this.localBusMode === 'dual' || (this.localBusMode === 'fallback' && !sb);

    if (shouldAttachLocal) {
      this.attachLocalBus();
    }

    if (sb) {
      this.sb = sb;
      // Instant self-presence synchronously without waiting for WebSocket
      this.emitMembers(false);
      this.attachSupabaseChannel(sb);
    } else if (!this.localBc) {
      this.emitMembers(false);
    }

    this.attachVisibilityAutoYield();
    this.startNetworkTimers();
  }

  private attachSupabaseChannel(sb: SupabaseClient): void {
    if (this.destroyed) return;
    const epoch = ++this.connectEpoch;

    const mount = () => {
      if (this.destroyed || epoch !== this.connectEpoch || this.channel || this.sb !== sb) return;

      const ch = sb.channel(this.topic, {
        config: {
          ...(this.enablePresence ? { presence: { key: this.clientId } } : {}),
          broadcast: { self: false, ack: false },
        },
      });

      if (this.enablePresence) {
        ch.on('presence', { event: 'sync' }, () => {
          if (this.destroyed || this.channel !== ch) return;
          this.reconcileSupabasePresence(ch);
        })
          .on('presence', { event: 'join' }, () => {
            if (this.destroyed || this.channel !== ch) return;
            this.reconcileSupabasePresence(ch);
          })
          .on('presence', { event: 'leave' }, ({ leftPresences }) => {
            if (this.destroyed || this.channel !== ch) return;
            const leftArr = (leftPresences || []) as unknown as TMember[];
            for (const lp of leftArr) {
              if (lp?.clientId) this.broadcastPeers.delete(lp.clientId);
            }
            this.handleMemberDepartures(leftArr, () => this.reconcileSupabasePresence(ch));
          });
      }

      if (this.autoHandleHelloBye) {
        ch.on('broadcast', { event: 'peer_hello' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          this.handlePeerHelloPayload(payload as Record<string, unknown>, ch);
        });
        ch.on('broadcast', { event: 'peer_bye' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          this.handlePeerByePayload(payload as Record<string, unknown>, ch);
        });
      }

      ch.on('broadcast', { event: 'host_yield' }, ({ payload }) => {
        if (this.destroyed || !payload) return;
        this.handleHostYieldPayload(payload as Record<string, unknown>, ch);
      })
        .on('broadcast', { event: 'host_meta' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          this.handleHostMetaPayload(payload as Record<string, unknown>, ch);
        })
        .on('broadcast', { event: 'net_ping' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          this.handleNetPing(payload as Record<string, unknown>);
        })
        .on('broadcast', { event: 'net_pong' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          this.handleNetPong(payload as Record<string, unknown>);
        })
        .on('broadcast', { event: 'room_hb' }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          this.handleRoomHeartbeat(payload as Record<string, unknown>);
        });

      const subscribedCustom = new Set<string>(this.customEvents);
      for (const evName of subscribedCustom) {
        if (ALWAYS_INTERNAL_EVENTS.has(evName)) continue;
        if (this.autoHandleHelloBye && (evName === 'peer_hello' || evName === 'peer_bye')) continue;
        ch.on('broadcast', { event: evName }, ({ payload }) => {
          if (this.destroyed || !payload) return;
          const data = payload as Record<string, unknown>;
          if (data._senderClientId === this.clientId) return;
          this.hasRemotePeers = true;
          this.dispatchCustomEvent(evName, data);
        });
      }

      this.channel = ch;
      ch.subscribe(async (status) => {
        if (this.destroyed || this.channel !== ch) return;
        if (status === 'SUBSCRIBED') {
          this.channelSubscribed = true;
          this.reconnectAttempts = 0;
          this.clearReconnectTimer();
          this.onConnectionStatus?.(true, 'supabase');
          if (this.autoHandleHelloBye) {
            this.sendRemoteOnly('peer_hello', { member: this.me, requestReply: true });
          }
          if (this.enablePresence) {
            await this.trackPresenceWithRetry(ch);
          }
          this.onSubscribed?.('supabase');
          // Trigger an early ping sample shortly after join if peers are present
          setTimeout(() => {
            if (!this.destroyed && this.channelSubscribed) {
              this.sendPingProbe();
            }
          }, 450);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.channelSubscribed = false;
          this.onConnectionStatus?.(false, 'supabase');
          this.scheduleWatchdogReconnect(ch);
        }
      });
    };

    void awaitPendingChannelRemoval(this.topic).then(mount);
  }

  private scheduleWatchdogReconnect(failedChannel: RealtimeChannel): void {
    if (this.destroyed || !this.sb || this.reconnectTimer !== null) return;
    const delay = Math.min(
      WATCHDOG_MAX_DELAY_MS,
      WATCHDOG_BASE_DELAY_MS * Math.pow(2, this.reconnectAttempts)
    );
    this.reconnectAttempts += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || !this.sb) return;
      const sb = this.sb;
      if (this.channel === failedChannel) {
        this.channel = null;
        this.channelSubscribed = false;
        void removeSharedChannel(sb, failedChannel).finally(() => {
          if (!this.destroyed && this.sb === sb && !this.channel) {
            this.attachSupabaseChannel(sb);
          }
        });
      } else if (!this.channel) {
        this.attachSupabaseChannel(sb);
      }
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private attachLocalBus(): void {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window) || this.localBc) {
      return;
    }

    const bc = new BroadcastChannel(this.localChannelName);
    this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });

    bc.onmessage = (ev) => {
      if (this.destroyed || !ev.data) return;
      const { event, payload } = ev.data as {
        event?: string;
        payload?: Record<string, unknown>;
      };
      if (!event) return;
      const data = (payload ?? {}) as Record<string, unknown>;
      if (data._senderClientId === this.clientId) return;

      if (event === 'presence_ping' && this.autoHandleHelloBye) {
        const peer = data as unknown as TMember;
        if (peer?.clientId && peer.clientId !== this.clientId) {
          const isNew = !this.localPeers.has(peer.clientId);
          this.localPeers.set(peer.clientId, { member: peer, seenAt: Date.now() });
          this.hasRemotePeers = true;
          this.syncLocalPeers();
          if (isNew) {
            this.onPeerHelloRequest?.(peer);
          }
        }
        return;
      }

      if (event === 'presence_leave' && this.autoHandleHelloBye) {
        const leftId = typeof data.clientId === 'string' ? data.clientId : '';
        if (leftId && this.localPeers.has(leftId)) {
          const departed = this.localPeers.get(leftId)!.member;
          this.localPeers.delete(leftId);
          this.handleMemberDepartures([departed], () => this.syncLocalPeers());
        }
        return;
      }

      if (event === 'host_yield') {
        this.handleHostYieldPayload(data, null);
        return;
      }
      if (event === 'host_meta') {
        this.handleHostMetaPayload(data, null);
        return;
      }
      if (event === 'net_ping') {
        this.handleNetPing(data);
        return;
      }
      if (event === 'net_pong') {
        this.handleNetPong(data);
        return;
      }
      if (event === 'room_hb') {
        this.handleRoomHeartbeat(data);
        return;
      }

      this.hasRemotePeers = true;
      this.dispatchCustomEvent(event, data);
    };

    this.localBc = bc;

    if (!this.sb) {
      this.onConnectionStatus?.(true, 'local_tab');
      if (this.autoHandleHelloBye) {
        bc.postMessage({ event: 'presence_ping', payload: this.me });
        this.syncLocalPeers();
        this.localHeartbeatIv = setInterval(() => {
          if (this.destroyed || !this.localBc) return;
          const now = Date.now();
          this.localPeers.set(this.clientId, { member: this.me, seenAt: now });
          this.localBc.postMessage({ event: 'presence_ping', payload: this.me });

          const expired: TMember[] = [];
          for (const [cid, entry] of this.localPeers.entries()) {
            if (cid !== this.clientId && now - entry.seenAt > 3600) {
              expired.push(entry.member);
              this.localPeers.delete(cid);
            }
          }
          if (expired.length > 0) {
            this.handleMemberDepartures(expired, () => this.syncLocalPeers());
          }
        }, 1100);
      }
      this.onSubscribed?.('local_tab');
    }
  }

  private dispatchCustomEvent(event: string, payload: Record<string, unknown>): void {
    this.onEvent?.(event, payload);
    const listeners = this.eventHandlers.get(event);
    if (listeners && listeners.size > 0) {
      for (const fn of listeners) {
        fn(payload);
      }
    }
  }

  private handlePeerHelloPayload(payload: Record<string, unknown>, ch: RealtimeChannel): void {
    const p = payload as { member?: TMember; requestReply?: boolean };
    if (p.member?.clientId && p.member.clientId !== this.clientId) {
      this.broadcastPeers.set(p.member.clientId, p.member);
      this.hasRemotePeers = true;
      this.reconcileSupabasePresence(ch);
      if (p.requestReply) {
        this.sendRemoteOnly('peer_hello', { member: this.me, requestReply: false });
        this.onPeerHelloRequest?.(p.member);
      }
    }
  }

  private handlePeerByePayload(payload: Record<string, unknown>, ch: RealtimeChannel): void {
    const cid = typeof payload.clientId === 'string' ? payload.clientId : '';
    if (cid && cid !== this.clientId) {
      const departed = this.knownOnline.get(cid) || this.broadcastPeers.get(cid);
      this.broadcastPeers.delete(cid);
      if (departed) {
        this.handleMemberDepartures([departed], () => this.reconcileSupabasePresence(ch));
      }
    }
  }

  private handleHostYieldPayload(
    payload: Record<string, unknown>,
    ch: RealtimeChannel | null
  ): void {
    const cid = typeof payload.clientId === 'string' ? payload.clientId : '';
    if (!cid || cid === this.clientId) return;
    const isHidden = Boolean(payload.isHidden);
    const pingMs = typeof payload.pingMs === 'number' ? payload.pingMs : undefined;
    const isDesktop = typeof payload.isDesktop === 'boolean' ? payload.isDesktop : undefined;

    if (ch) {
      const target = this.broadcastPeers.get(cid) || this.knownOnline.get(cid);
      if (target) {
        this.broadcastPeers.set(cid, {
          ...target,
          isHidden,
          ...(pingMs !== undefined ? { pingMs } : {}),
          ...(isDesktop !== undefined ? { isDesktop } : {}),
        });
        this.reconcileSupabasePresence(ch);
      }
    } else if (this.localPeers.has(cid)) {
      const cur = this.localPeers.get(cid)!;
      this.localPeers.set(cid, {
        ...cur,
        member: {
          ...cur.member,
          isHidden,
          ...(pingMs !== undefined ? { pingMs } : {}),
          ...(isDesktop !== undefined ? { isDesktop } : {}),
        },
      });
      this.syncLocalPeers();
    }
  }

  private handleHostMetaPayload(
    payload: Record<string, unknown>,
    ch: RealtimeChannel | null
  ): void {
    const cid = typeof payload.clientId === 'string' ? payload.clientId : '';
    if (!cid || cid === this.clientId) return;
    const patch: Partial<BaseRoomMember> = {};
    if (typeof payload.pingMs === 'number' && Number.isFinite(payload.pingMs)) {
      patch.pingMs = payload.pingMs;
    }
    if (typeof payload.isDesktop === 'boolean') {
      patch.isDesktop = payload.isDesktop;
    }
    if (typeof payload.isHidden === 'boolean') {
      patch.isHidden = payload.isHidden;
    }

    if (ch) {
      const target = this.broadcastPeers.get(cid) || this.knownOnline.get(cid);
      if (target) {
        this.broadcastPeers.set(cid, { ...target, ...patch });
        this.reconcileSupabasePresence(ch);
      }
    } else if (this.localPeers.has(cid)) {
      const cur = this.localPeers.get(cid)!;
      this.localPeers.set(cid, { ...cur, member: { ...cur.member, ...patch } });
      this.syncLocalPeers();
    }
  }

  private handleNetPing(payload: Record<string, unknown>): void {
    const from = typeof payload.from === 'string' ? payload.from : '';
    const id = typeof payload.id === 'number' ? payload.id : 0;
    const sentAt = typeof payload.sentAt === 'number' ? payload.sentAt : 0;
    const target = typeof payload.target === 'string' ? payload.target : '';
    if (!from || from === this.clientId || !id) return;
    this.hasRemotePeers = true;
    // If targeted to a specific peer (usually Host), only that peer replies to avoid N-1 pong amplification
    if (target && target !== this.clientId) return;
    // Deduplicate dual-layer (Supabase + BroadcastChannel) duplicate ping arrivals
    if (this.lastRepliedPingIdByPeer.get(from) === id) return;
    this.lastRepliedPingIdByPeer.set(from, id);

    this.broadcast('net_pong', {
      from: this.clientId,
      to: from,
      id,
      sentAt,
    });
  }

  private handleNetPong(payload: Record<string, unknown>): void {
    const to = typeof payload.to === 'string' ? payload.to : '';
    const id = typeof payload.id === 'number' ? payload.id : 0;
    if (to !== this.clientId || !id) return;

    const pending = this.pendingPings.get(id);
    if (!pending) return;
    this.pendingPings.delete(id);
    this.hasRemotePeers = true;

    const rawRtt = Math.max(1, Math.min(2000, nowPerfMs() - pending.sentAt));
    this.recordRttSample(rawRtt);
  }

  /**
   * Feeds an RTT sample (ms) into the EWMA Ping + Jitter estimator, notifies HUD callbacks,
   * and syncs `pingMs` to room peers whenever the 25ms host-election bucket changes.
   */
  recordRttSample(rawRttMs: number): RoomNetworkMetrics {
    const clamped = Math.max(1, Math.min(2000, rawRttMs));
    if (this.ewmaRttMs === null) {
      this.ewmaRttMs = clamped;
      this.ewmaJitterMs = 0;
    } else {
      const diff = Math.abs(clamped - this.ewmaRttMs);
      this.ewmaRttMs = this.ewmaRttMs * 0.75 + clamped * 0.25;
      this.ewmaJitterMs = this.ewmaJitterMs * 0.75 + diff * 0.25;
    }

    const metrics = this.getMetrics();
    const roundedPing = metrics.rttMs ?? Math.round(clamped);
    this.me = { ...this.me, pingMs: roundedPing };
    this.knownOnline.set(this.clientId, this.me);
    this.onPingUpdate?.(metrics);

    const bucket = Math.floor(roundedPing / HOST_PING_BUCKET_MS);
    if (bucket !== this.lastBroadcastPingBucket) {
      this.lastBroadcastPingBucket = bucket;
      this.broadcast('host_meta', {
        clientId: this.clientId,
        pingMs: roundedPing,
        isDesktop: this.me.isDesktop,
        isHidden: this.me.isHidden,
      });
      if (!this.isMatchActive?.()) {
        this.emitMembers(true);
      }
    }

    return metrics;
  }

  private handleRoomHeartbeat(payload: Record<string, unknown>): void {
    const roomCode = typeof payload.roomCode === 'string' ? payload.roomCode : this.roomCode;
    const status = typeof payload.status === 'string' ? payload.status : 'waiting';
    const ts = typeof payload.ts === 'number' ? payload.ts : Date.now();
    this.lastRemoteHeartbeatAt = Date.now();
    this.hasRemotePeers = true;
    this.onRoomHeartbeat?.({ roomCode, status, ts });
  }

  /** Sends one `net_ping` probe if another peer is present in the room. */
  sendPingProbe(): void {
    if (this.destroyed || !this.isSubscribed()) return;
    const remotePeerIds = Array.from(this.knownOnline.keys()).filter(
      (cid) => cid !== this.clientId
    );
    if (remotePeerIds.length === 0 && !this.hasRemotePeers) return;

    // Pick a single target so 6-player rooms produce 1 ping + 1 pong instead of 5 pongs:
    // Guests ping the current Host; Host pings the first remote peer.
    let target = '';
    if (this.currentHostId && this.currentHostId !== this.clientId && this.knownOnline.has(this.currentHostId)) {
      target = this.currentHostId;
    } else if (remotePeerIds.length > 0) {
      target = remotePeerIds[0];
    }

    this.pingSeq += 1;
    const id = this.pingSeq;
    const sentAt = nowPerfMs();
    this.pendingPings.set(id, { sentAt });
    // Prune stale unanswered pings (> 12s)
    if (this.pendingPings.size > 16) {
      for (const [oldId, entry] of this.pendingPings.entries()) {
        if (sentAt - entry.sentAt > 12_000) {
          this.pendingPings.delete(oldId);
        }
      }
    }

    this.broadcast('net_ping', {
      from: this.clientId,
      target,
      id,
      sentAt,
    });
  }

  /** Sends a lightweight `{ roomCode, status, ts }` heartbeat packet. */
  sendRoomHeartbeat(explicitStatus?: string): void {
    if (this.destroyed || !this.isSubscribed()) return;
    const packet: RoomHeartbeatPacket = {
      roomCode: this.roomCode,
      status: explicitStatus ?? this.getRoomStatus?.() ?? 'waiting',
      ts: Date.now(),
    };
    this.broadcast('room_hb', packet);
  }

  private startNetworkTimers(): void {
    if (this.pingIntervalMs > 0 && !this.pingIv) {
      this.pingIv = setInterval(() => {
        if (this.destroyed) return;
        this.sendPingProbe();
      }, this.pingIntervalMs);
    }

    if (this.heartbeatIntervalMs > 0 && !this.roomHeartbeatIv) {
      this.roomHeartbeatIv = setInterval(() => {
        if (this.destroyed || !this.isSubscribed()) return;
        // Only the Host emits lightweight room_hb to keep Realtime traffic minimal
        if (this.isHost() && (this.knownOnline.size > 1 || this.hasRemotePeers)) {
          this.sendRoomHeartbeat();
        }
      }, this.heartbeatIntervalMs);
    }
  }

  private attachVisibilityAutoYield(): void {
    if (typeof document === 'undefined' || this.cleanupVisListener) return;
    const onVisChange = () => {
      if (this.destroyed) return;
      if (document.hidden) {
        if (!this.hideYieldTimer) {
          this.hideYieldTimer = setTimeout(() => {
            this.hideYieldTimer = null;
            if (this.destroyed || !document.hidden) return;
            if ((this.knownOnline.size > 1 || this.hasRemotePeers) && !this.me.isHidden) {
              this.setLocalHiddenFlag(true);
            }
          }, this.hostYieldDelayMs);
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

  /** Explicitly sets local `isHidden` flag (also triggered automatically after 1.5s tab hide). */
  setLocalHiddenFlag(hidden: boolean): void {
    if (this.destroyed) return;
    this.me = { ...this.me, isHidden: hidden };
    this.knownOnline.set(this.clientId, this.me);
    this.broadcast('host_yield', {
      clientId: this.clientId,
      isHidden: hidden,
      isDesktop: this.me.isDesktop,
      pingMs: this.me.pingMs,
    });
    if (this.localBc && this.autoHandleHelloBye && !this.sb) {
      this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });
      this.localBc.postMessage({ event: 'presence_ping', payload: this.me });
    }
    if (this.channel && this.channelSubscribed && this.enablePresence) {
      void this.trackPresenceWithRetry(this.channel);
    }
    this.emitMembers(true);
  }

  /**
   * Registers a 50ms fallback ticker that runs ONLY while `document.hidden` is true,
   * keeping Host physics advancing smoothly when a browser throttles `requestAnimationFrame`.
   * Pass `null` to stop it. Automatically disposed on `destroy()`.
   */
  setBackgroundHostTick(
    fn: ((nowPerfMs: number) => void) | null,
    intervalMs = HOST_BROADCAST_INTERVAL_MS
  ): void {
    this.stopBackgroundHostTicker();
    this.bgHostTickFn = fn;
    this.bgHostIntervalMs = intervalMs;
    if (!fn || this.destroyed || typeof document === 'undefined') return;

    const sync = () => {
      if (this.destroyed || !this.bgHostTickFn) return;
      if (document.hidden) {
        if (!this.bgHostIv) {
          this.bgHostIv = setInterval(() => {
            if (!this.destroyed && this.bgHostTickFn) {
              this.bgHostTickFn(nowPerfMs());
            }
          }, this.bgHostIntervalMs);
        }
      } else if (this.bgHostIv) {
        clearInterval(this.bgHostIv);
        this.bgHostIv = null;
      }
    };

    document.addEventListener('visibilitychange', sync);
    this.cleanupBgVisListener = () => {
      document.removeEventListener('visibilitychange', sync);
    };
    sync();
  }

  private stopBackgroundHostTicker(): void {
    if (this.cleanupBgVisListener) {
      this.cleanupBgVisListener();
      this.cleanupBgVisListener = null;
    }
    if (this.bgHostIv) {
      clearInterval(this.bgHostIv);
      this.bgHostIv = null;
    }
    this.bgHostTickFn = null;
  }

  private async trackPresenceWithRetry(ch: RealtimeChannel): Promise<void> {
    if (this.destroyed || !this.channelSubscribed || !this.enablePresence) return;
    try {
      const res = await ch.track(this.me);
      if (res !== 'ok' && !this.destroyed) {
        setTimeout(() => {
          if (!this.destroyed && this.channelSubscribed && this.channel === ch) {
            void ch.track(this.me);
          }
        }, 750);
      }
    } catch {
      // Ignore transient Realtime track errors
    }
  }

  private reconcileSupabasePresence(ch: RealtimeChannel): void {
    const rawState = this.enablePresence ? ch.presenceState<TMember>() : {};
    const nextMap = new Map<string, TMember>();

    for (const [cid, bPeer] of this.broadcastPeers.entries()) {
      nextMap.set(cid, bPeer);
    }

    for (const presences of Object.values(rawState)) {
      if (Array.isArray(presences) && presences.length > 0) {
        const latest = presences[presences.length - 1];
        if (latest?.clientId) {
          const cached = this.broadcastPeers.get(latest.clientId);
          let merged: TMember;
          if (cached) {
            merged = this.mergeMember
              ? this.mergeMember(cached, latest)
              : {
                  ...latest,
                  isHidden: cached.isHidden ?? latest.isHidden,
                  pingMs: cached.pingMs ?? latest.pingMs,
                  isDesktop: cached.isDesktop ?? latest.isDesktop,
                };
          } else {
            merged = latest;
          }
          nextMap.set(latest.clientId, merged);
          this.broadcastPeers.set(latest.clientId, merged);
        }
      }
    }

    nextMap.set(this.clientId, this.me);
    if (nextMap.size > 1) {
      this.hasRemotePeers = true;
    }
    this.knownOnline = nextMap;
    this.emitMembers(true);
  }

  private syncLocalPeers(): void {
    const nextMap = new Map<string, TMember>();
    for (const [cid, entry] of this.localPeers.entries()) {
      nextMap.set(cid, entry.member);
    }
    nextMap.set(this.clientId, this.me);
    if (nextMap.size > 1) {
      this.hasRemotePeers = true;
    }
    this.knownOnline = nextMap;
    this.emitMembers(true);
  }

  private handleMemberDepartures(leftList: TMember[], refreshFn: () => void): void {
    refreshFn();
    const remaining = this.getMembers();
    for (const left of leftList) {
      if (!left?.clientId || left.clientId === this.clientId) continue;
      if (!this.knownOnline.has(left.clientId)) {
        this.onMemberLeft?.(left, this.currentHostId, remaining);
      }
    }
  }

  private electHost(members: TMember[], prevHostId: string | null): string | null {
    if (members.length === 0) return null;

    // While a match is actively running, keep the current Host sticky as long as they remain
    // online AND visible (`!isHidden`), preventing jittery mid-match authority swaps.
    if (prevHostId && this.isMatchActive?.()) {
      const existingHost = members.find((m) => m.clientId === prevHostId);
      if (existingHost && !existingHost.isHidden) {
        return prevHostId;
      }
    }

    const sorted = [...members].sort(compareHostCandidates);
    return sorted[0]?.clientId ?? null;
  }

  private emitMembers(allowMigrationCallback: boolean): {
    members: TMember[];
    hostClientId: string | null;
  } {
    const members = Array.from(this.knownOnline.values());
    const prevHostId = this.currentHostId;
    const nextHostId = this.electHost(members, prevHostId);
    this.currentHostId = nextHostId;

    this.onMembersChange?.(members, nextHostId);

    if (
      allowMigrationCallback &&
      prevHostId &&
      nextHostId &&
      prevHostId !== nextHostId
    ) {
      const prevStillOnline = this.knownOnline.get(prevHostId);
      const shouldNotifyMigration =
        !prevStillOnline ||
        Boolean(prevStillOnline.isHidden) ||
        !this.isMatchActive?.();
      if (shouldNotifyMigration) {
        const newHost = this.knownOnline.get(nextHostId);
        if (newHost) {
          this.onHostMigrated?.(newHost, prevHostId);
        }
      }
    }

    return { members, hostClientId: nextHostId };
  }

  /** Updates local member presence metadata and synchronizes across Presence & Broadcast peers. */
  async updateMyPresence(patch: Partial<TMember>): Promise<void> {
    if (this.destroyed) return;
    this.me = {
      ...this.me,
      ...patch,
      clientId: this.clientId,
    };
    this.knownOnline.set(this.clientId, this.me);
    this.emitMembers(false);

    if (this.channel) {
      if (this.autoHandleHelloBye && this.channelSubscribed) {
        this.sendRemoteOnly('peer_hello', { member: this.me, requestReply: false });
      }
      if (this.enablePresence && this.channelSubscribed) {
        await this.trackPresenceWithRetry(this.channel);
      }
    } else if (this.localBc && this.autoHandleHelloBye) {
      this.localPeers.set(this.clientId, { member: this.me, seenAt: Date.now() });
      this.localBc.postMessage({ event: 'presence_ping', payload: this.me });
    }
  }

  /** Broadcasts an event across the active transport(s): Supabase (and local BroadcastChannel if dual/fallback). */
  broadcast(event: string, payload: unknown): void {
    if (this.destroyed) return;
    if (this.channel && this.channelSubscribed) {
      this.channel.send({ type: 'broadcast', event, payload });
    } else if (this.channel && !this.localBc) {
      // Allow immediate send right as subscribe settles (preserves legacy behavior)
      this.channel.send({ type: 'broadcast', event, payload });
    }
    if (this.localBc && (this.localBusMode === 'dual' || !this.channel)) {
      try {
        this.localBc.postMessage({ event, payload });
      } catch {
        // Ignore closed channel race
      }
    }
  }

  sendRemoteOnly(event: string, payload: unknown): void {
    if (this.destroyed || !this.channel) return;
    this.channel.send({ type: 'broadcast', event, payload });
  }

  sendLocalOnly(event: string, payload: unknown): void {
    if (this.destroyed || !this.localBc) return;
    try {
      this.localBc.postMessage({ event, payload });
    } catch {
      // Ignore
    }
  }

  /**
   * Deterministic teardown:
   *  - Stops all timers, visibility listeners, background host ticker, and watchdog
   *  - Closes local BroadcastChannel (if opened)
   *  - Removes ONLY this room's channel via `removeSharedChannel(sb, ch)`
   *    (NEVER calls `removeAllChannels()` or `realtime.disconnect()`)
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.clearReconnectTimer();
    this.stopBackgroundHostTicker();

    if (this.pingIv) {
      clearInterval(this.pingIv);
      this.pingIv = null;
    }
    if (this.roomHeartbeatIv) {
      clearInterval(this.roomHeartbeatIv);
      this.roomHeartbeatIv = null;
    }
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

    this.pendingPings.clear();
    this.lastRepliedPingIdByPeer.clear();
    this.eventHandlers.clear();

    if (this.localBc) {
      try {
        if (this.autoHandleHelloBye && !this.sb) {
          this.localBc.postMessage({
            event: 'presence_leave',
            payload: { clientId: this.clientId },
          });
        } else if (this.byeEventName && this.localBusMode === 'dual') {
          this.localBc.postMessage({
            event: this.byeEventName,
            payload: { clientId: this.clientId },
          });
        }
        this.localBc.close();
      } catch {
        // Ignore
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
        if (wasSub && this.byeEventName) {
          ch.send({
            type: 'broadcast',
            event: this.byeEventName,
            payload: { clientId: this.clientId },
          });
        }
        if (this.enablePresence) {
          void ch.untrack().catch(() => {});
        }
        void removeSharedChannel(sb, ch);
      }
    }
  }
}
