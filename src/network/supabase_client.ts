import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

export { createClient };
export type { RealtimeChannel, SupabaseClient };

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

let singletonSupabase: SupabaseClient | null = null;

export function getRealtimeSupabaseClient(): SupabaseClient | null {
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
 * Creates an isolated SupabaseClient per room/arena controller so `sb.channel(topic)`
 * never collides with an in-flight `untrack()` or React StrictMode remount,
 * and can call `sb.realtime.disconnect()` cleanly on teardown.
 */
export function createDedicatedRoomSupabaseClient(eventsPerSecond = 40): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: {
      params: {
        eventsPerSecond,
      },
    },
  });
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
