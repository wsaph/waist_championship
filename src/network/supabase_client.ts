import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

export { createClient };
export type { RealtimeChannel, SupabaseClient };

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

let singletonSupabase: SupabaseClient | null = null;
const pendingChannelRemovals = new Map<string, Promise<void>>();

/**
 * Returns the single shared `SupabaseClient` instance per browser tab so the main island
 * (`waist-arena-live`), all mini-game rooms, and Tycoon multiplex over ONE WebSocket connection.
 */
export function getSharedSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!singletonSupabase) {
    singletonSupabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 40 } },
    });
  }
  return singletonSupabase;
}

/**
 * Backwards-compatible alias for `getSharedSupabaseClient()`.
 */
export function getRealtimeSupabaseClient(): SupabaseClient | null {
  return getSharedSupabaseClient();
}

/**
 * Backwards-compatible alias that now returns the shared Singleton `SupabaseClient`
 * so every room/arena controller multiplexes channels over one WebSocket per tab.
 */
export function createDedicatedRoomSupabaseClient(_eventsPerSecond = 40): SupabaseClient | null {
  return getSharedSupabaseClient();
}

/**
 * Removes ONLY the specified `RealtimeChannel` from the shared `SupabaseClient`.
 * NEVER calls `removeAllChannels()` and NEVER disconnects the shared WebSocket while
 * other channels (e.g. `waist-arena-live` or an active mini-game room) remain subscribed.
 */
export function removeSharedChannel(
  sb: SupabaseClient | null | undefined,
  channel: RealtimeChannel | null | undefined
): Promise<void> {
  if (!sb || !channel) return Promise.resolve();
  const topic = channel.topic || '';

  const removal = Promise.resolve(sb.removeChannel(channel))
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => {
      if (topic && pendingChannelRemovals.get(topic) === removal) {
        pendingChannelRemovals.delete(topic);
      }
    });

  if (topic) {
    pendingChannelRemovals.set(topic, removal);
  }
  return removal;
}

/**
 * Waits briefly for any in-flight `removeSharedChannel()` on the exact same topic to settle
 * before re-subscribing, preventing React StrictMode remounts or rapid exit/rejoin collisions
 * on the shared Singleton `SupabaseClient`.
 */
export async function awaitPendingChannelRemoval(
  topic: string,
  timeoutMs = 600
): Promise<void> {
  if (!topic) return;
  const normalized = topic.startsWith('realtime:') ? topic : `realtime:${topic}`;
  const inflight =
    pendingChannelRemovals.get(normalized) ?? pendingChannelRemovals.get(topic);
  if (!inflight) return;

  await Promise.race([
    inflight,
    new Promise<void>((resolve) => {
      setTimeout(resolve, timeoutMs);
    }),
  ]);
}

/**
 * Disconnects the shared Realtime WebSocket ONLY when zero channels remain active on it
 * (used by main-island Idle Auto-Sleep when no mini-game room is active).
 */
export function disconnectSharedSocketIfIdle(sb?: SupabaseClient | null): boolean {
  const target = sb ?? singletonSupabase;
  if (!target) return false;
  try {
    if (target.getChannels().length === 0) {
      target.realtime.disconnect();
      return true;
    }
  } catch {
    // Ignore transient realtime client state errors
  }
  return false;
}

export interface LocalBroadcastBusHandle<TMessage = { event: string; payload: unknown }> {
  post: (msg: TMessage) => void;
  dispose: () => void;
}

/**
 * Safe browser `BroadcastChannel` helper with deterministic `dispose()`.
 */
export function createLocalBroadcastBus<TMessage = { event: string; payload: unknown }>(
  channelName: string,
  onMessage?: (msg: TMessage) => void
): LocalBroadcastBusHandle<TMessage> {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
    return {
      post: () => {},
      dispose: () => {},
    };
  }

  let closed = false;
  const bc = new BroadcastChannel(channelName);
  if (onMessage) {
    bc.onmessage = (ev: MessageEvent<TMessage>) => {
      if (closed || !ev.data) return;
      onMessage(ev.data);
    };
  }

  return {
    post: (msg: TMessage) => {
      if (closed) return;
      try {
        bc.postMessage(msg);
      } catch {
        // Ignore closed channel race
      }
    },
    dispose: () => {
      if (closed) return;
      closed = true;
      bc.onmessage = null;
      try {
        bc.close();
      } catch {
        // Ignore
      }
    },
  };
}
