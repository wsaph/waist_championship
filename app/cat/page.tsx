'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArenaRealtimeSync } from '@/network/realtime_sync';
import {
  ONLINE_PEER_PROBE_INTERVAL_MS,
  ONLINE_PRESENCE_WATCHED_EVENTS,
  applyRealtimeEventToOnlinePeers,
  countActiveOnlinePeers,
  extractPresenceUserId,
  isOnlinePeerActive,
  pruneStaleOnlinePeers,
  type OnlinePeerInfo,
} from '@/network/online_presence';
import {
  DEFAULT_SPECIAL_CAT_PUPPET_STATE,
  PHATZE_CAT_COIN_DROP_EVENT,
  PHATZE_CAT_REALTIME_EVENT,
  PHATZE_CAT_SPEECH_ACK_EVENT,
  SPECIAL_CAT_COIN_MAX_ACTIVE,
  SPECIAL_CAT_PINNED_SPEECH_MS,
  computeSpecialCatChatDurationSec,
  isPhatzeSpecialCatWindowActive,
  isSpecialCatSpeechPinned,
  resolvePhatzeSpecialCatOwner,
  type SpecialCatForcedAction,
  type SpecialCatPuppetState,
  type SpecialCatSabotageMode,
  type SpecialCatScheduleOverride,
  type SpecialCatTargetMode,
} from '@/lib/special_phatze_cat';
import { FESTIVAL_MODULES, computeFestivalPhase } from '@/festivals/registry';
import {
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  NEW_YEAR_API_BASE,
  NEW_YEAR_FESTIVAL_ID,
  NY_ADMIN_CONTROL_EVENT,
  sanitizeNewYearControlState,
  type NewYearControlState,
} from '@/festivals/new-year/catalog';
import {
  NormalIslandConsole,
  type DevConsoleParticipant,
} from '@/src/components/dev/normal_island_console';
import { DefaultFestivalAdminCard } from '@/src/components/dev/default_festival_admin_card';
import {
  RoadRageVehicleConsole,
  computeOptimisticVehicleSpeechDurationMs,
  type RoadRageVehiclePatch,
  type VehicleChatMessage,
  type VehicleSpeechDurationPreset,
} from '@/src/components/dev/road_rage_vehicle_console';
import {
  DEFAULT_ROAD_RAGE_VEHICLE_STATE,
  ROAD_RAGE_COUNTER_EVENT,
  ROAD_RAGE_REALTIME_EVENT,
  ROAD_RAGE_SPEECH_ACK_EVENT,
  getRoadRageVehicleMeta,
  isRoadRageSpeechPinned,
  isRoadRageVehicleActive,
  resolveRoadRageTargetOwner,
  type RoadRageCounterEventPayload,
  type RoadRageVehiclePuppetState,
} from '@/lib/road_rage_vehicle';

type ConsoleViewMode = 'chat' | 'vehicle' | 'control';
type SpeechDurationPreset = 'auto' | '8' | '15' | 'pin';

interface ChatMessage {
  id: string;
  sender: 'cat' | 'owner' | 'system';
  text: string;
  at: string;
  createdAtMs: number;
  expiresAtMs?: number;
  speechId?: number;
  pinned?: boolean;
  status?: 'sending' | 'sent' | 'error';
  ackStatus?: 'island' | 'owner';
  tts?: boolean;
}

const DURATION_PRESETS: ReadonlyArray<{
  id: SpeechDurationPreset;
  label: string;
  shortLabel: string;
}> = [
  { id: 'auto', label: 'อัตโนมัติ (3–5 วิ)', shortLabel: 'Auto 3-5 วิ' },
  { id: '8', label: 'ค้าง 8 วิ', shortLabel: '8 วิ' },
  { id: '15', label: 'ค้าง 15 วิ', shortLabel: '15 วิ' },
  { id: 'pin', label: 'ค้างไว้จนกว่าจะส่งใหม่หรือกดดับ', shortLabel: '📌 ค้างไว้' },
];

const QUICK_ACTIONS: ReadonlyArray<{
  act: SpecialCatForcedAction;
  emoji: string;
  label: string;
  pillText: string;
}> = [
  { act: 'butt', emoji: '🍑', label: 'หันก้น', pillText: '🍑 สั่งแมวหันก้นใส่กล้อง' },
  { act: 'clone', emoji: '👥', label: 'แยกร่าง', pillText: '👥 คาถาแยกร่างแมว 4 ตัว!' },
  { act: 'giant', emoji: '🦖', label: 'ขยายร่าง', pillText: '🦖 ขยายร่างแมวไคจูยักษ์!' },
];

const PRANK_MENU_ACTIONS: ReadonlyArray<{
  act: SpecialCatForcedAction;
  emoji: string;
  label: string;
  sub: string;
  pillText: string;
}> = [
  {
    act: 'firework_rocket',
    emoji: '🎆',
    label: 'พุ่งเป็นพลุแมวสามสี!',
    sub: 'ชาร์จพลังพุ่งขึ้นฟ้า ระเบิดรูปแมวสามสี!',
    pillText: '🎆🚀 แปลงร่างเป็นพลุแมวสามสีพุ่งขึ้นฟ้า!!',
  },
  {
    act: 'paw_screen',
    emoji: '🐾',
    label: 'อุ้งเท้าแปะจอ',
    sub: 'บังจอเจ้าของ ต้องปัด 3 ที',
    pillText: '🐾 แปะอุ้งเท้าบังจอเจ้าของ!',
  },
  {
    act: 'leash_pull',
    emoji: '🧲',
    label: 'ลากเจ้าของกลับ',
    sub: 'สายจูงชมพู 3D ดึงกลับมา',
    pillText: '🧲 คล้องสายจูงชมพูลากเจ้าของกลับ!',
  },
  {
    act: 'trip_walk',
    emoji: '🌀',
    label: 'สลับปุ่มเดิน',
    sub: 'พันแข้งพันขา เดินกลับด้าน 6 วิ',
    pillText: '🌀 วิ่งพันแข้งพันขา สลับปุ่มเดิน 6 วิ!',
  },
  {
    act: 'hijack_cam',
    emoji: '📸',
    label: 'แย่งกล้องซูมแมว',
    sub: 'ดึงกล้องเจ้าของมาซูมแมว 4.5 วิ',
    pillText: '📸 แย่งกล้องเจ้าของมาซูมแมว!',
  },
  {
    act: 'provoke',
    emoji: '🥊',
    label: 'ชูอุ้งเท้าหาเรื่อง',
    sub: 'ยืนสองขากวนโอ๊ย',
    pillText: '🥊 สั่งแมวชูอุ้งเท้าหาเรื่อง',
  },
];

function formatTimeTh(ms: number): string {
  return new Date(ms).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function CatDevConsoleInner() {
  const searchParams = useSearchParams();
  const initialSay = searchParams.get('say') || '';
  const initialModeParam = searchParams.get('mode');
  const initialTabParam = searchParams.get('tab');

  const [viewMode, setViewMode] = useState<ConsoleViewMode>(
    initialTabParam === 'vehicle'
      ? 'vehicle'
      : initialModeParam === 'control'
        ? 'control'
        : 'chat'
  );
  const [activeControlTab, setActiveControlTab] = useState<string>('normal');

  const [catState, setCatState] = useState<SpecialCatPuppetState>(DEFAULT_SPECIAL_CAT_PUPPET_STATE);
  const [vehicleState, setVehicleState] = useState<RoadRageVehiclePuppetState>(
    DEFAULT_ROAD_RAGE_VEHICLE_STATE
  );
  const [vehicleBusy, setVehicleBusy] = useState<boolean>(false);
  const [vehicleMessages, setVehicleMessages] = useState<VehicleChatMessage[]>([]);
  const [vehiclePassengerLiveText, setVehiclePassengerLiveText] = useState<string>('');
  const [participants, setParticipants] = useState<DevConsoleParticipant[]>([]);
  const [speechInput, setSpeechInput] = useState(initialSay);
  const [durationPreset, setDurationPreset] = useState<SpeechDurationPreset>('auto');
  const [speakAloud, setSpeakAloud] = useState<boolean>(false);

  const [nyControl, setNyControl] = useState<NewYearControlState>(DEFAULT_NEW_YEAR_CONTROL_STATE);
  const [djBusy, setDjBusy] = useState<boolean>(false);
  const [djError, setDjError] = useState<string>('');

  const [prankMenuOpen, setPrankMenuOpen] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [droppingCoin, setDroppingCoin] = useState<boolean>(false);
  const [ownerCoinsLeft, setOwnerCoinsLeft] = useState<number | null>(null);
  const [activeGroundCoins, setActiveGroundCoins] = useState<number | null>(null);
  const [realtimeReady, setRealtimeReady] = useState<boolean>(false);
  const [onlinePeers, setOnlinePeers] = useState<Record<number, OnlinePeerInfo>>({});
  const [lastSeenHistory, setLastSeenHistory] = useState<Record<number, number>>({});
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [ownerLiveText, setOwnerLiveText] = useState<string>('');
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const syncRef = useRef<ArenaRealtimeSync | null>(null);
  const clientIdRef = useRef<string>(
    `puppet-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`
  );
  const quickSayFiredRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const ownerIdRef = useRef<number | null>(null);
  const vehicleTargetIdRef = useRef<number | null>(null);
  const ownerStatusDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vehicleStatusDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenSpeechIdsRef = useRef<Set<number>>(new Set());
  const speechAckMapRef = useRef<Map<number, 'island' | 'owner'>>(new Map());
  const seenVehicleSpeechIdsRef = useRef<Set<number>>(new Set());
  const vehicleSpeechAckMapRef = useRef<Map<number, 'island' | 'owner'>>(new Map());
  const initialOwnerSeededRef = useRef<boolean>(false);

  // Tick once per second for live speech countdown & expired status transitions
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Automatically prune stale online peers whose heartbeat timed out (returns same ref if unchanged)
  useEffect(() => {
    setOnlinePeers((prev) => pruneStaleOnlinePeers(prev, nowTick));
  }, [nowTick]);

  const resolvedOwner = useMemo(
    () => resolvePhatzeSpecialCatOwner(participants, participants, catState),
    [participants, catState]
  );

  const resolvedVehicleTarget = useMemo(
    () =>
      resolveRoadRageTargetOwner(
        participants,
        participants,
        vehicleState,
        resolvedOwner?.id ?? null
      ),
    [participants, vehicleState, resolvedOwner]
  );

  useEffect(() => {
    ownerIdRef.current = resolvedOwner?.id ?? null;
  }, [resolvedOwner]);

  useEffect(() => {
    vehicleTargetIdRef.current = resolvedVehicleTarget?.id ?? null;
  }, [resolvedVehicleTarget]);

  // Seed owner's existing island bubble once on load if present
  useEffect(() => {
    if (initialOwnerSeededRef.current || !resolvedOwner) return;
    const existing = String(resolvedOwner.statusText ?? '').trim();
    initialOwnerSeededRef.current = true;
    if (existing) {
      const now = Date.now();
      setMessages((prev) => [
        ...prev,
        {
          id: `owner-init-${now}`,
          sender: 'owner',
          text: existing,
          at: formatTimeTh(now),
          createdAtMs: now,
        },
      ]);
    }
  }, [resolvedOwner]);

  // Auto-scroll chat feed when new messages or owner live typing arrive in chat mode
  useEffect(() => {
    if (viewMode === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, ownerLiveText, viewMode]);

  useEffect(() => {
    return () => {
      if (ownerStatusDebounceRef.current) {
        clearTimeout(ownerStatusDebounceRef.current);
      }
      if (vehicleStatusDebounceRef.current) {
        clearTimeout(vehicleStatusDebounceRef.current);
      }
    };
  }, []);

  const appendVehicleSystemMessage = useCallback((label: string) => {
    const now = Date.now();
    setVehicleMessages((prev) => [
      ...prev.slice(-79),
      {
        id: `vsys-${now}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'system',
        text: label,
        at: formatTimeTh(now),
        createdAtMs: now,
      },
    ]);
  }, []);

  const appendSystemMessage = useCallback((label: string) => {
    const now = Date.now();
    setMessages((prev) => [
      ...prev.slice(-79),
      {
        id: `sys-${now}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'system',
        text: label,
        at: formatTimeTh(now),
        createdAtMs: now,
      },
    ]);
  }, []);

  // Connect lightweight Realtime Sync on waist-arena-live (reuses existing channel for zero extra WebSocket quota)
  useEffect(() => {
    const sync = new ArenaRealtimeSync({
      channelName: 'waist-arena-live',
      localChannelName: 'waist-arena-local-sync',
      clientInstanceId: clientIdRef.current,
      events: [
        PHATZE_CAT_REALTIME_EVENT,
        PHATZE_CAT_SPEECH_ACK_EVENT,
        ROAD_RAGE_REALTIME_EVENT,
        ROAD_RAGE_SPEECH_ACK_EVENT,
        ROAD_RAGE_COUNTER_EVENT,
        NY_ADMIN_CONTROL_EVENT,
        ...ONLINE_PRESENCE_WATCHED_EVENTS,
      ],
      onEvent: (ev, payload) => {
        const now = Date.now();
        setOnlinePeers((prev) => applyRealtimeEventToOnlinePeers(prev, ev, payload, now));
        const presenceUid = extractPresenceUserId(ev, payload);
        if (presenceUid) {
          setLastSeenHistory((hist) =>
            hist[presenceUid] === now ? hist : { ...hist, [presenceUid]: now }
          );
        }
        if (ev === NY_ADMIN_CONTROL_EVENT && payload?.control) {
          setNyControl(sanitizeNewYearControlState(payload.control));
        } else if (ev === ROAD_RAGE_SPEECH_ACK_EVENT) {
          const sid = Number(payload.speechId ?? 0);
          if (!sid) return;
          const level: 'island' | 'owner' = payload.viewerIsOwner ? 'owner' : 'island';
          const prevLevel = vehicleSpeechAckMapRef.current.get(sid);
          if (prevLevel === 'owner') return;
          vehicleSpeechAckMapRef.current.set(sid, level);
          setVehicleMessages((prev) =>
            prev.map((m) =>
              m.speechId === sid && m.ackStatus !== 'owner' ? { ...m, ackStatus: level } : m
            )
          );
        } else if (ev === ROAD_RAGE_REALTIME_EVENT && payload.state) {
          const incoming = payload.state as RoadRageVehiclePuppetState;
          setVehicleState(incoming);
          if (
            incoming.speechId > 0 &&
            incoming.speechText &&
            !seenVehicleSpeechIdsRef.current.has(incoming.speechId)
          ) {
            seenVehicleSpeechIdsRef.current.add(incoming.speechId);
            const tNow = Date.now();
            setVehicleMessages((prev) => [
              ...prev.slice(-79),
              {
                id: `veh-sync-${incoming.speechId}`,
                sender: 'driver',
                text: incoming.speechText,
                at: formatTimeTh(tNow),
                createdAtMs: tNow,
                expiresAtMs: incoming.speechExpiresAt,
                pinned: isRoadRageSpeechPinned(incoming, tNow),
                speechId: incoming.speechId,
                status: 'sent',
                ackStatus: vehicleSpeechAckMapRef.current.get(incoming.speechId),
                tts: incoming.speakAloud,
              },
            ]);
          }
        } else if (ev === ROAD_RAGE_COUNTER_EVENT) {
          const cPayload = payload as unknown as Partial<RoadRageCounterEventPayload>;
          const line = String(cPayload.line ?? '').trim();
          if (!line) return;
          const tNow = Date.now();
          setVehicleMessages((prev) => [
            ...prev.slice(-79),
            {
              id: `vcounter-${tNow}-${Math.random().toString(36).slice(2, 6)}`,
              sender: 'counter',
              actorName: String(cPayload.actorName ?? 'ผู้เล่นบนเกาะ'),
              counterKind: cPayload.kind,
              text: line,
              at: formatTimeTh(tNow),
              createdAtMs: tNow,
            },
          ]);
        } else if (ev === PHATZE_CAT_SPEECH_ACK_EVENT) {
          const sid = Number(payload.speechId ?? 0);
          if (!sid) return;
          const level: 'island' | 'owner' = payload.viewerIsOwner ? 'owner' : 'island';
          const prevLevel = speechAckMapRef.current.get(sid);
          if (prevLevel === 'owner') return;
          speechAckMapRef.current.set(sid, level);
          setMessages((prev) =>
            prev.map((m) =>
              m.speechId === sid && m.ackStatus !== 'owner' ? { ...m, ackStatus: level } : m
            )
          );
        } else if (ev === PHATZE_CAT_REALTIME_EVENT && payload.state) {
          const incoming = payload.state as SpecialCatPuppetState;
          setCatState(incoming);
          if (
            incoming.speechId > 0 &&
            incoming.speechText &&
            !seenSpeechIdsRef.current.has(incoming.speechId)
          ) {
            seenSpeechIdsRef.current.add(incoming.speechId);
            const now = Date.now();
            setMessages((prev) => [
              ...prev.slice(-79),
              {
                id: `cat-sync-${incoming.speechId}`,
                sender: 'cat',
                text: incoming.speechText,
                at: formatTimeTh(now),
                createdAtMs: now,
                expiresAtMs: incoming.speechExpiresAt,
                pinned: isSpecialCatSpeechPinned(incoming.speechExpiresAt, now),
                speechId: incoming.speechId,
                status: 'sent',
                ackStatus: speechAckMapRef.current.get(incoming.speechId),
                tts: incoming.speakAloud,
              },
            ]);
          }
        } else if (ev === 'status') {
          const uid = typeof payload.userId === 'number' ? payload.userId : Number(payload.userId);
          const nextText = String(payload.statusText ?? '').trim();
          if (uid && uid === vehicleTargetIdRef.current) {
            setVehiclePassengerLiveText(nextText);
            if (vehicleStatusDebounceRef.current) {
              clearTimeout(vehicleStatusDebounceRef.current);
            }
            if (nextText) {
              vehicleStatusDebounceRef.current = setTimeout(() => {
                const committed = nextText;
                const tNow = Date.now();
                setVehiclePassengerLiveText('');
                setVehicleMessages((prev) => {
                  const last = prev[prev.length - 1];
                  if (last && last.sender === 'passenger' && last.text === committed) return prev;
                  return [
                    ...prev.slice(-79),
                    {
                      id: `vpass-${tNow}-${Math.random().toString(36).slice(2, 6)}`,
                      sender: 'passenger',
                      text: committed,
                      at: formatTimeTh(tNow),
                      createdAtMs: tNow,
                    },
                  ];
                });
              }, 1400);
            }
          }
          if (!uid || uid !== ownerIdRef.current) return;
          setOwnerLiveText(nextText);
          if (ownerStatusDebounceRef.current) {
            clearTimeout(ownerStatusDebounceRef.current);
          }
          if (!nextText) return;
          ownerStatusDebounceRef.current = setTimeout(() => {
            const committed = nextText;
            const now = Date.now();
            setOwnerLiveText('');
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.sender === 'owner') {
                if (last.text === committed) return prev;
                if (now - last.createdAtMs < 4000) {
                  const copy = [...prev];
                  copy[copy.length - 1] = {
                    ...last,
                    text: committed,
                    at: formatTimeTh(now),
                    createdAtMs: now,
                  };
                  return copy;
                }
              }
              return [
                ...prev.slice(-79),
                {
                  id: `owner-${now}-${Math.random().toString(36).slice(2, 6)}`,
                  sender: 'owner',
                  text: committed,
                  at: formatTimeTh(now),
                  createdAtMs: now,
                },
              ];
            });
          }, 1400);
        }
      },
      onSubscriptionChange: (sub) => setRealtimeReady(sub),
    });
    syncRef.current = sync;
    sync.connect();

    // Gentle periodic hello probe while console tab is visible so online list stays accurate
    const probeTimer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        sync.requestHello();
      }
    }, ONLINE_PEER_PROBE_INTERVAL_MS);

    const onVisibilityProbe = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        sync.requestHello();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityProbe);

    return () => {
      clearInterval(probeTimer);
      document.removeEventListener('visibilitychange', onVisibilityProbe);
      sync.dispose();
      syncRef.current = null;
    };
  }, []);

  // Re-probe online players immediately when switching to Dev Control or Vehicle tab
  useEffect(() => {
    if (viewMode === 'control' || viewMode === 'vehicle') {
      syncRef.current?.requestHello();
    }
  }, [viewMode]);

  const loadInitialData = useCallback(async () => {
    try {
      const [catRes, vehicleRes, weightsRes, nyRes] = await Promise.all([
        fetch('/api/special-cat', { cache: 'no-store' }),
        fetch('/api/road-rage-vehicle', { cache: 'no-store' }),
        fetch('/api/weights', { cache: 'no-store' }),
        fetch(`${NEW_YEAR_API_BASE}?kind=control`, { cache: 'no-store' }),
      ]);
      if (catRes.ok) {
        const d = await catRes.json();
        if (d?.state) {
          setCatState(d.state);
          if (d.state.speechId > 0) {
            seenSpeechIdsRef.current.add(d.state.speechId);
          }
        }
      }
      if (vehicleRes.ok) {
        const vd = await vehicleRes.json();
        if (vd?.state) {
          setVehicleState(vd.state);
          if (vd.state.speechId > 0) {
            seenVehicleSpeechIdsRef.current.add(vd.state.speechId);
          }
        }
      }
      if (weightsRes.ok) {
        const w = await weightsRes.json();
        if (Array.isArray(w?.participants)) {
          const sorted = [...w.participants].sort(
            (a: DevConsoleParticipant, b: DevConsoleParticipant) =>
              Number(b.stepCount ?? 0) - Number(a.stepCount ?? 0)
          );
          setParticipants(sorted);
        }
      }
      if (nyRes.ok) {
        const ny = await nyRes.json();
        if (ny?.control) {
          setNyControl(sanitizeNewYearControlState(ny.control));
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const handleRefreshParticipants = useCallback(async () => {
    syncRef.current?.requestHello();
    await loadInitialData();
  }, [loadInitialData]);

  const broadcastRealtimeEvent = useCallback((event: string, payload: Record<string, unknown>) => {
    syncRef.current?.broadcast(event, payload);
  }, []);

  const sendCommand = useCallback(
    async (
      patch: {
        speechText?: string;
        clearSpeech?: boolean;
        durationSec?: number;
        pinSpeech?: boolean;
        speakAloud?: boolean;
        forcedAction?: SpecialCatForcedAction;
        targetMode?: SpecialCatTargetMode;
        targetUserId?: number | null;
        scheduleOverride?: SpecialCatScheduleOverride;
        sabotageMode?: SpecialCatSabotageMode;
        coinScatterEnabled?: boolean;
      },
      options?: {
        systemLabel?: string;
        optimisticId?: string;
        silentBusy?: boolean;
      }
    ) => {
      if (!options?.silentBusy) setBusyAction(true);
      try {
        const res = await fetch('/api/special-cat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          if (options?.optimisticId) {
            setMessages((prev) =>
              prev.map((m) => (m.id === options.optimisticId ? { ...m, status: 'error' } : m))
            );
          }
          return false;
        }
        const savedState: SpecialCatPuppetState = data.state;
        if (savedState.speechId > 0) {
          seenSpeechIdsRef.current.add(savedState.speechId);
        }
        setCatState(savedState);

        syncRef.current?.broadcast(PHATZE_CAT_REALTIME_EVENT, {
          state: savedState,
          sentAt: Date.now(),
        });

        if (options?.optimisticId) {
          const cachedAck = speechAckMapRef.current.get(savedState.speechId);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === options.optimisticId
                ? {
                    ...m,
                    status: 'sent',
                    speechId: savedState.speechId,
                    expiresAtMs: savedState.speechExpiresAt,
                    pinned: isSpecialCatSpeechPinned(savedState.speechExpiresAt),
                    ...(cachedAck ? { ackStatus: cachedAck } : {}),
                  }
                : m
            )
          );
        } else if (options?.systemLabel) {
          appendSystemMessage(options.systemLabel);
        }
        return true;
      } catch {
        if (options?.optimisticId) {
          setMessages((prev) =>
            prev.map((m) => (m.id === options.optimisticId ? { ...m, status: 'error' } : m))
          );
        }
        return false;
      } finally {
        if (!options?.silentBusy) setBusyAction(false);
      }
    },
    [appendSystemMessage]
  );

  const sendChatText = useCallback(
    async (rawText: string, ttsEnabled: boolean, preset: SpeechDurationPreset) => {
      const text = rawText.trim().slice(0, 140);
      if (!text) return false;
      const now = Date.now();
      const isPin = preset === 'pin';
      const explicitSec = preset === '8' ? 8 : preset === '15' ? 15 : undefined;
      const expectedMs = isPin
        ? SPECIAL_CAT_PINNED_SPEECH_MS
        : (explicitSec ?? computeSpecialCatChatDurationSec(text)) * 1000;
      const optimisticId = `cat-${now}-${Math.random().toString(36).slice(2, 6)}`;

      // Immediately mark any previous cat bubble as replaced on UI so it switches right away
      setMessages((prev) => [
        ...prev.slice(-79),
        {
          id: optimisticId,
          sender: 'cat',
          text,
          at: formatTimeTh(now),
          createdAtMs: now,
          expiresAtMs: now + expectedMs,
          pinned: isPin,
          status: 'sending',
          tts: ttsEnabled,
        },
      ]);

      return sendCommand(
        {
          speechText: text,
          speakAloud: ttsEnabled,
          ...(isPin ? { pinSpeech: true } : explicitSec ? { durationSec: explicitSec } : {}),
        },
        { optimisticId, silentBusy: true }
      );
    },
    [sendCommand]
  );

  const handleUpdateIslandYoutube = useCallback(
    async (islandYoutubeId: string, logLabel: string) => {
      setDjBusy(true);
      setDjError('');
      try {
        const res = await fetch(NEW_YEAR_API_BASE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'admin_control', islandYoutubeId }),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok || !data?.control) {
          setDjError(data?.error || 'เปลี่ยนเพลงเกาะไม่สำเร็จ');
          return false;
        }
        const saved = sanitizeNewYearControlState(data.control);
        setNyControl(saved);
        syncRef.current?.broadcast(NY_ADMIN_CONTROL_EVENT, {
          control: saved,
          sentAt: Date.now(),
        });
        appendSystemMessage(logLabel);
        return true;
      } catch {
        setDjError('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ');
        return false;
      } finally {
        setDjBusy(false);
      }
    },
    [appendSystemMessage]
  );

  // Auto-fire once if opened via quick URL `/cat?say=...`
  useEffect(() => {
    if (initialSay && !quickSayFiredRef.current) {
      quickSayFiredRef.current = true;
      setSpeechInput('');
      void sendChatText(initialSay, false, 'auto');
    }
  }, [initialSay, sendChatText]);

  const sendVehicleCommand = useCallback(
    async (
      patch: RoadRageVehiclePatch,
      options?: {
        systemLabel?: string;
        optimisticId?: string;
        silentBusy?: boolean;
      }
    ) => {
      if (!options?.silentBusy) setVehicleBusy(true);
      try {
        const res = await fetch('/api/road-rage-vehicle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          if (options?.optimisticId) {
            setVehicleMessages((prev) =>
              prev.map((m) => (m.id === options.optimisticId ? { ...m, status: 'error' } : m))
            );
          }
          return false;
        }
        const savedState: RoadRageVehiclePuppetState = data.state;
        if (savedState.speechId > 0) {
          seenVehicleSpeechIdsRef.current.add(savedState.speechId);
        }
        setVehicleState(savedState);

        syncRef.current?.broadcast(ROAD_RAGE_REALTIME_EVENT, {
          state: savedState,
          sentAt: Date.now(),
        });

        if (options?.optimisticId) {
          const cachedAck = vehicleSpeechAckMapRef.current.get(savedState.speechId);
          setVehicleMessages((prev) =>
            prev.map((m) =>
              m.id === options.optimisticId
                ? {
                    ...m,
                    status: 'sent',
                    speechId: savedState.speechId,
                    expiresAtMs: savedState.speechExpiresAt,
                    pinned: isRoadRageSpeechPinned(savedState),
                    ...(cachedAck ? { ackStatus: cachedAck } : {}),
                  }
                : m
            )
          );
        } else if (options?.systemLabel) {
          appendVehicleSystemMessage(options.systemLabel);
        }
        return true;
      } catch {
        if (options?.optimisticId) {
          setVehicleMessages((prev) =>
            prev.map((m) => (m.id === options.optimisticId ? { ...m, status: 'error' } : m))
          );
        }
        return false;
      } finally {
        if (!options?.silentBusy) setVehicleBusy(false);
      }
    },
    [appendVehicleSystemMessage]
  );

  const sendVehicleChatText = useCallback(
    async (rawText: string, ttsEnabled: boolean, preset: VehicleSpeechDurationPreset) => {
      const text = rawText.trim().slice(0, 140);
      if (!text) return false;
      const now = Date.now();
      const isPin = preset === 'pin';
      const explicitSec = preset === '8' ? 8 : preset === '15' ? 15 : undefined;
      const expectedMs = computeOptimisticVehicleSpeechDurationMs(text, preset);
      const optimisticId = `veh-${now}-${Math.random().toString(36).slice(2, 6)}`;

      setVehicleMessages((prev) => [
        ...prev.slice(-79),
        {
          id: optimisticId,
          sender: 'driver',
          text,
          at: formatTimeTh(now),
          createdAtMs: now,
          expiresAtMs: now + expectedMs,
          pinned: isPin,
          status: 'sending',
          tts: ttsEnabled,
        },
      ]);

      return sendVehicleCommand(
        {
          speechText: text,
          speakAloud: ttsEnabled,
          ...(isPin ? { pinSpeech: true } : explicitSec ? { durationSec: explicitSec } : {}),
        },
        { optimisticId, silentBusy: true }
      );
    },
    [sendVehicleCommand]
  );

  const isWindowLive = isPhatzeSpecialCatWindowActive(nowTick, {
    scheduleOverride: catState.scheduleOverride,
  });
  const isVehicleLive = isRoadRageVehicleActive(vehicleState);
  const activeVehicleMeta = useMemo(
    () => getRoadRageVehicleMeta(vehicleState.vehicleModel),
    [vehicleState.vehicleModel]
  );

  const handleSpeakSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = speechInput.trim();
    if (!text) return;
    setSpeechInput('');
    inputRef.current?.focus();
    await sendChatText(text, speakAloud, durationPreset);
  };

  const handleDropOneCoin = useCallback(async () => {
    if (droppingCoin) return;
    setDroppingCoin(true);
    try {
      const res = await fetch('/api/special-cat/coins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'puppet_drop' }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.coin) {
        appendSystemMessage(`🪙 ${data?.error || 'โปรยเหรียญไม่สำเร็จ'}`);
        return;
      }
      if (typeof data.ownerPoints === 'number') setOwnerCoinsLeft(data.ownerPoints);
      if (typeof data.activeCount === 'number') setActiveGroundCoins(data.activeCount);

      syncRef.current?.broadcast(PHATZE_CAT_COIN_DROP_EVENT, {
        coin: data.coin,
        ownerPoints: data.ownerPoints,
      });

      const countTxt =
        typeof data.activeCount === 'number'
          ? `บนพื้น ${data.activeCount}/${SPECIAL_CAT_COIN_MAX_ACTIVE}`
          : 'โยนลงเกาะแล้ว';
      const balTxt =
        typeof data.ownerPoints === 'number' ? ` · เจ้าของเหลือ ${data.ownerPoints} 💰` : '';
      appendSystemMessage(`🪙 โปรย 1 เหรียญ! (${countTxt}${balTxt})`);
    } catch {
      appendSystemMessage('🪙 เชื่อมต่อเซิร์ฟเวอร์โปรยเหรียญไม่สำเร็จ');
    } finally {
      setDroppingCoin(false);
    }
  }, [droppingCoin, appendSystemMessage]);

  // Compute festival tabs from registry
  const festivalTabs = useMemo(
    () =>
      FESTIVAL_MODULES.map((mod) => {
        const phase = computeFestivalPhase(mod.definition.schedule, nowTick);
        const isForceOn =
          mod.definition.id === NEW_YEAR_FESTIVAL_ID && nyControl.worldOverride === 'force_on';
        const isLive = isForceOn || phase === 'live' || phase === 'encore';
        return { mod, phase, isLive };
      }),
    [nowTick, nyControl.worldOverride]
  );

  const onlineCount = useMemo(
    () => countActiveOnlinePeers(onlinePeers, nowTick),
    [onlinePeers, nowTick]
  );

  const isResolvedOwnerOnline = useMemo(
    () =>
      resolvedOwner ? isOnlinePeerActive(onlinePeers[resolvedOwner.id], nowTick) : false,
    [resolvedOwner, onlinePeers, nowTick]
  );

  const isResolvedVehicleTargetOnline = useMemo(
    () =>
      resolvedVehicleTarget
        ? isOnlinePeerActive(onlinePeers[resolvedVehicleTarget.id], nowTick)
        : false,
    [resolvedVehicleTarget, onlinePeers, nowTick]
  );

  // Track latest cat message id so only the current active bubble shows "กำลังโชว์"
  const latestCatMsgId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender === 'cat' && messages[i].status !== 'error') {
        return messages[i].id;
      }
    }
    return null;
  }, [messages]);

  const activeFestivalTabEntry = festivalTabs.find(
    (entry) => entry.mod.definition.id === activeControlTab
  );

  return (
    <main className="h-[100dvh] bg-slate-950 text-slate-100 flex flex-col">
      <div className="flex-1 flex flex-col w-full max-w-2xl mx-auto min-h-0 bg-slate-950 sm:border-x sm:border-slate-800/80">
        {/* Top Header */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`relative w-10 h-10 rounded-full border flex items-center justify-center text-xl shrink-0 ${
                viewMode === 'vehicle'
                  ? 'bg-gradient-to-br from-orange-500/30 to-red-500/30 border-orange-400/70'
                  : 'bg-gradient-to-br from-pink-500/30 to-amber-400/30 border-pink-400/70'
              }`}
            >
              {viewMode === 'chat' ? '🐱' : viewMode === 'vehicle' ? activeVehicleMeta.emoji : '🎛️'}
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-900 ${
                  (viewMode === 'vehicle' ? isVehicleLive : isWindowLive)
                    ? 'bg-emerald-400'
                    : 'bg-rose-500'
                }`}
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-black text-white truncate">
                {viewMode === 'chat'
                  ? resolvedOwner
                    ? `คุยกับ ${resolvedOwner.name}`
                    : 'แชทแทนแมวสามสี'
                  : viewMode === 'vehicle'
                    ? `${vehicleState.driverName} (${activeVehicleMeta.shortLabel})`
                    : 'แผงควบคุมเกม (Dev Console)'}
              </h1>
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                <span>{realtimeReady ? '⚡ เรียลไทม์' : '📡 ซิงก์ DB'}</span>
                <span>·</span>
                <span
                  className={
                    onlineCount > 0 ? 'text-emerald-300 font-bold' : 'text-slate-400'
                  }
                >
                  🟢 {onlineCount} ออนไลน์
                </span>
                {viewMode === 'chat' && resolvedOwner && (
                  <>
                    <span>·</span>
                    <span
                      className={
                        isResolvedOwnerOnline ? 'text-emerald-300 font-bold' : 'text-slate-500'
                      }
                    >
                      {isResolvedOwnerOnline ? 'เจ้าของอยู่ในเกม' : 'เจ้าของออฟไลน์'}
                    </span>
                  </>
                )}
                {viewMode === 'vehicle' && (
                  <>
                    <span>·</span>
                    <span
                      className={
                        vehicleState.targetMode === 'roam'
                          ? 'text-orange-300 font-bold'
                          : isResolvedVehicleTargetOnline
                            ? 'text-emerald-300 font-bold'
                            : 'text-slate-400'
                      }
                    >
                      {vehicleState.targetMode === 'roam'
                        ? 'วิ่งเดี่ยว'
                        : resolvedVehicleTarget
                          ? `รับ ${resolvedVehicleTarget.name}`
                          : 'ไม่มีเป้าหมาย'}
                    </span>
                  </>
                )}
                {viewMode === 'control' && (
                  <>
                    <span>·</span>
                    <span>{isWindowLive ? '🐱' : '⛔'} / {isVehicleLive ? '🚗' : '⛔'}</span>
                  </>
                )}
                {nyControl.islandYoutubeId && (
                  <>
                    <span>·</span>
                    <span className="text-sky-300 truncate">🎵 DJ</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {viewMode === 'vehicle' ? (
              <button
                type="button"
                disabled={vehicleBusy}
                onClick={() =>
                  void sendVehicleCommand(
                    { scheduleOverride: isVehicleLive ? 'force_off' : 'force_on' },
                    {
                      systemLabel: isVehicleLive
                        ? '⛔ เก็บรถซิ่งหัวร้อนเข้าอู่แล้ว'
                        : '🟢 ปล่อยรถซิ่งหัวร้อนออกป่วนเกาะแล้ว!',
                    }
                  )
                }
                title={isVehicleLive ? 'กดเพื่อปิดรถซิ่งหัวร้อน' : 'กดเพื่อเปิดรถซิ่งหัวร้อน'}
                className={`rounded-full border px-2.5 py-1.5 text-[11px] font-black cursor-pointer transition-all active:scale-95 disabled:opacity-50 ${
                  isVehicleLive
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/60 text-emerald-300'
                    : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/60 text-rose-300'
                }`}
              >
                {isVehicleLive ? '🟢 รถเปิดอยู่' : '⛔ ปิดรถ'}
              </button>
            ) : (
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  void sendCommand(
                    { scheduleOverride: isWindowLive ? 'force_off' : 'force_on' },
                    {
                      systemLabel: isWindowLive
                        ? '⛔ ปิดแมวสามสี (กลับไปเล่นปกติ)'
                        : '🟢 เปิดแมวสามสีออกป่วนแล้ว!',
                    }
                  )
                }
                title={isWindowLive ? 'กดเพื่อปิดแมวสามสีกลับไปเล่นปกติ' : 'กดเพื่อเปิดแมวสามสีอีกครั้ง'}
                className={`rounded-full border px-2.5 py-1.5 text-[11px] font-black cursor-pointer transition-all active:scale-95 disabled:opacity-50 ${
                  isWindowLive
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/60 text-emerald-300'
                    : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/60 text-rose-300'
                }`}
              >
                {isWindowLive ? '🟢 แมวเปิดอยู่' : '⛔ ปิดแมว'}
              </button>
            )}
          </div>
        </header>

        {/* Primary 3-Tab Switcher: [🐱 แมวสามสี] | [🚗 รถหัวร้อน] | [🎛️ ควบคุมเกม] */}
        <nav
          aria-label="แท็บหลักคอนโซล"
          className="shrink-0 grid grid-cols-3 gap-1.5 px-3 py-2 border-b border-slate-800 bg-slate-900/80"
        >
          <button
            type="button"
            onClick={() => {
              setPrankMenuOpen(false);
              setViewMode('chat');
            }}
            className={`rounded-xl border px-2 py-1.5 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              viewMode === 'chat'
                ? 'bg-gradient-to-r from-pink-500/30 to-amber-500/25 border-pink-400 text-pink-100 shadow-sm'
                : 'bg-slate-950/80 hover:bg-slate-800 border-slate-800 text-slate-300'
            }`}
          >
            <span>🐱</span>
            <span className="truncate">แมวสามสี</span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isWindowLive ? 'bg-emerald-400' : 'bg-rose-500'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              setPrankMenuOpen(false);
              setViewMode('vehicle');
            }}
            className={`rounded-xl border px-2 py-1.5 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              viewMode === 'vehicle'
                ? 'bg-gradient-to-r from-orange-500/30 to-red-500/25 border-orange-400 text-orange-100 shadow-sm'
                : 'bg-slate-950/80 hover:bg-slate-800 border-slate-800 text-slate-300'
            }`}
          >
            <span>🚗</span>
            <span className="truncate">รถหัวร้อน</span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isVehicleLive ? 'bg-emerald-400' : 'bg-rose-500'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              setPrankMenuOpen(false);
              setViewMode('control');
            }}
            className={`rounded-xl border px-2 py-1.5 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              viewMode === 'control'
                ? 'bg-sky-500/25 border-sky-400 text-sky-100 shadow-sm'
                : 'bg-slate-950/80 hover:bg-slate-800 border-slate-800 text-slate-300'
            }`}
          >
            <span>🎛️</span>
            <span className="truncate">ควบคุมเกม</span>
          </button>
        </nav>

        {/* MODE 1: CAT CHAT CONSOLE (DEFAULT) */}
        {viewMode === 'chat' ? (
          <>
            {/* Scrollable 2-Way Chat Feed */}
            <section className="flex-1 overflow-y-auto px-3.5 py-4 space-y-2.5">
              {messages.length === 0 && !ownerLiveText && (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 text-slate-400 gap-2">
                  <div className="text-4xl">🐱💬</div>
                  <div className="text-sm font-bold text-slate-300">
                    พิมพ์คุยกับ {resolvedOwner?.name || 'เจ้าของ'} ได้เลย
                  </div>
                  <p className="text-xs text-slate-500 max-w-xs">
                    ปรับเวลาค้างข้อความได้ข้างล่าง ส่งประโยคใหม่จะสลับทับทันที และดูสถานะได้ว่าข้อความยังค้างอยู่หรือดับไปแล้ว
                  </p>
                </div>
              )}

              {messages.map((msg) => {
                if (msg.sender === 'system') {
                  return (
                    <div key={msg.id} className="flex justify-center">
                      <span className="rounded-full bg-slate-900 border border-slate-800 px-3 py-1 text-[11px] text-slate-400">
                        {msg.text} · {msg.at}
                      </span>
                    </div>
                  );
                }

                if (msg.sender === 'owner') {
                  return (
                    <div key={msg.id} className="flex items-end gap-2 max-w-[85%]">
                      <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs shrink-0">
                        {resolvedOwner?.emoji || '🤍'}
                      </div>
                      <div className="space-y-0.5">
                        <div className="rounded-2xl rounded-bl-sm bg-slate-800 border border-slate-700/80 px-3.5 py-2 text-sm text-slate-100 break-words">
                          {msg.text}
                        </div>
                        <div className="text-[10px] text-slate-500 pl-1">
                          {resolvedOwner?.name || 'เจ้าของ'} · {msg.at}
                        </div>
                      </div>
                    </div>
                  );
                }

                const isLatestCatMsg = msg.id === latestCatMsgId;
                const isClearedByState =
                  msg.status === 'sent' && (!catState.speechText || catState.speechExpiresAt === 0);
                const matchesServerSpeech =
                  msg.status === 'sending' ||
                  !msg.speechId ||
                  catState.speechId === msg.speechId;
                const isPinnedMsg =
                  Boolean(msg.pinned) ||
                  (msg.expiresAtMs ? isSpecialCatSpeechPinned(msg.expiresAtMs, nowTick) : false);
                const remainSec =
                  msg.expiresAtMs && msg.expiresAtMs > nowTick
                    ? Math.ceil((msg.expiresAtMs - nowTick) / 1000)
                    : 0;
                const isActiveOnIsland =
                  isLatestCatMsg &&
                  matchesServerSpeech &&
                  !isClearedByState &&
                  msg.status !== 'error' &&
                  (isPinnedMsg || remainSec > 0);

                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[88%] flex flex-col items-end space-y-1">
                      <div
                        className={`rounded-2xl rounded-br-sm px-3.5 py-2 text-sm break-words shadow-sm ${
                          msg.status === 'error'
                            ? 'bg-rose-900/70 border border-rose-500/60 text-rose-100'
                            : 'bg-gradient-to-br from-pink-500 to-amber-500 text-slate-950 font-semibold'
                        }`}
                      >
                        {msg.text}
                      </div>

                      {/* Clear Live / Expired Bubble Status + Inline Clear Button */}
                      <div className="flex flex-wrap items-center justify-end gap-1.5 text-[10.5px] text-slate-500 pr-1">
                        {msg.tts && <span title="อ่านออกเสียง TTS">🔊</span>}

                        {msg.status === 'sending' && (
                          <span className="text-amber-300 font-bold">⏳ กำลังส่ง...</span>
                        )}
                        {msg.status === 'error' && (
                          <span className="text-rose-400 font-bold">❌ ส่งไม่สำเร็จ</span>
                        )}

                        {msg.status !== 'sending' && msg.status !== 'error' && (
                          isActiveOnIsland ? (
                            <>
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 px-2 py-0.5 text-emerald-300 font-bold">
                                <span>🟢</span>
                                <span>
                                  {isPinnedMsg
                                    ? 'ค้างแสดงอยู่'
                                    : `กำลังโชว์ ${remainSec} วิ`}
                                </span>
                              </span>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() =>
                                  void sendCommand(
                                    { clearSpeech: true },
                                    { systemLabel: '🧹 ดับฟองคำพูดบนหัวแมวแล้ว' }
                                  )
                                }
                                title="ดับข้อความบนหัวแมวทันที"
                                className="inline-flex items-center gap-0.5 rounded-full bg-slate-800 hover:bg-rose-500/25 border border-slate-700 hover:border-rose-400/60 px-2 py-0.5 text-slate-300 hover:text-rose-200 font-bold cursor-pointer transition-colors disabled:opacity-50"
                              >
                                🧹 ดับเลย
                              </button>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-400 font-semibold">
                              <span>⚫ ดับแล้ว</span>
                            </span>
                          )
                        )}

                        {msg.ackStatus === 'owner' ? (
                          <span className="text-emerald-400 font-bold">· ✓✓ เจ้าของเห็นแล้ว</span>
                        ) : msg.ackStatus === 'island' ? (
                          <span className="text-cyan-400 font-semibold">· ✓ ขึ้นจอแล้ว</span>
                        ) : null}

                        <span>{msg.at}</span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Owner Live Typing Preview from Island Speech Bubble */}
              {ownerLiveText && (
                <div className="flex items-end gap-2 max-w-[85%] opacity-85">
                  <div className="w-7 h-7 rounded-full bg-slate-800 border border-amber-400/50 flex items-center justify-center text-xs shrink-0">
                    {resolvedOwner?.emoji || '🤍'}
                  </div>
                  <div className="space-y-0.5">
                    <div className="rounded-2xl rounded-bl-sm bg-slate-800/80 border border-dashed border-amber-400/50 px-3.5 py-2 text-sm text-slate-200 break-words">
                      {ownerLiveText}
                    </div>
                    <div className="text-[10px] text-amber-300/80 pl-1">กำลังพิมพ์บนเกาะ...</div>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </section>

            {/* Quick Action Strip (5 Compact Pills + Collapsible 😈 ป่วน Popover) */}
            <div className="relative shrink-0 px-2.5 pt-2 pb-1.5 border-t border-slate-800/80 bg-slate-900/60">
              {prankMenuOpen && (
                <div className="mb-2 rounded-2xl border border-pink-400/50 bg-slate-900/95 p-2.5 shadow-2xl space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-black text-pink-300">
                      😈 เลือกท่าป่วนชีวิตเจ้าของ
                    </span>
                    <button
                      type="button"
                      onClick={() => setPrankMenuOpen(false)}
                      className="text-xs font-bold text-slate-400 hover:text-white cursor-pointer px-1.5"
                      aria-label="ปิดเมนูป่วน"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={droppingCoin || !isWindowLive}
                      onClick={() => void handleDropOneCoin()}
                      className="col-span-2 rounded-xl border border-amber-400/70 bg-gradient-to-r from-amber-500/25 via-yellow-500/20 to-amber-500/25 hover:from-amber-500/35 hover:to-amber-500/35 px-3 py-2 text-left cursor-pointer transition-all active:scale-[0.98] disabled:opacity-45 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                          <span>🪙</span>
                          <span>
                            {droppingCoin ? 'กำลังโยนเหรียญ...' : 'โปรย 1 เหรียญ! (กดรัวได้)'}
                          </span>
                        </div>
                        <div className="text-[10px] text-amber-200/75 mt-0.5">
                          โยนออกจากกระเป๋าเจ้าของทีละ 1 เหรียญ ให้คนอื่นวิ่งแย่งเก็บ
                        </div>
                      </div>
                      <div className="text-right text-[10px] font-mono text-amber-200 shrink-0">
                        <div>
                          💰{' '}
                          {ownerCoinsLeft !== null
                            ? ownerCoinsLeft
                            : typeof resolvedOwner?.points === 'number'
                              ? resolvedOwner.points
                              : '—'}
                        </div>
                        {activeGroundCoins !== null && (
                          <div className="text-amber-300/80">
                            พื้น {activeGroundCoins}/{SPECIAL_CAT_COIN_MAX_ACTIVE}
                          </div>
                        )}
                      </div>
                    </button>
                    {PRANK_MENU_ACTIONS.map((prank) => {
                      const isActive =
                        catState.forcedAction === prank.act && catState.forcedActionUntil > nowTick;
                      return (
                        <button
                          key={prank.act}
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            setPrankMenuOpen(false);
                            void sendCommand(
                              { forcedAction: prank.act },
                              { systemLabel: prank.pillText }
                            );
                          }}
                          className={`rounded-xl border px-2.5 py-2 text-left cursor-pointer transition-all active:scale-[0.98] disabled:opacity-50 ${
                            isActive
                              ? 'bg-pink-500/25 border-pink-400 text-pink-100'
                              : 'bg-slate-950/90 hover:bg-slate-800 border-slate-800 hover:border-pink-400/50 text-slate-100'
                          }`}
                        >
                          <div className="text-xs font-black flex items-center gap-1">
                            <span>{prank.emoji}</span>
                            <span className="truncate">{prank.label}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {prank.sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(() => {
                const isVanishedNow =
                  catState.forcedAction === 'vanish' && catState.forcedActionUntil > nowTick;
                const isAnyPrankActive = PRANK_MENU_ACTIONS.some(
                  (p) => catState.forcedAction === p.act && catState.forcedActionUntil > nowTick
                );
                return (
                  <div className="grid grid-cols-5 gap-1">
                    {QUICK_ACTIONS.map((btn) => {
                      const isActive =
                        catState.forcedAction === btn.act && catState.forcedActionUntil > nowTick;
                      return (
                        <button
                          key={btn.act}
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            void sendCommand(
                              { forcedAction: btn.act },
                              { systemLabel: btn.pillText }
                            )
                          }
                          className={`rounded-full active:scale-95 border px-1.5 py-1.5 text-[11px] font-bold flex items-center justify-center gap-0.5 cursor-pointer transition-all disabled:opacity-50 ${
                            isActive
                              ? 'bg-pink-500/25 border-pink-400 text-pink-200'
                              : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700/80 text-slate-100'
                          }`}
                        >
                          <span>{btn.emoji}</span>
                          <span className="truncate">{btn.label}</span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        void sendCommand(
                          { forcedAction: isVanishedNow ? 'return' : 'vanish' },
                          {
                            systemLabel: isVanishedNow
                              ? '🐾 เรียกแมวกลับมาหาเจ้าของ'
                              : '💨 สั่งแมวปาควันหายตัว',
                          }
                        )
                      }
                      className={`rounded-full active:scale-95 border px-1.5 py-1.5 text-[11px] font-bold flex items-center justify-center gap-0.5 cursor-pointer transition-all disabled:opacity-50 ${
                        isVanishedNow
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                          : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700/80 text-slate-100'
                      }`}
                    >
                      <span>{isVanishedNow ? '🐾' : '💨'}</span>
                      <span className="truncate">{isVanishedNow ? 'กลับมา' : 'หายตัว'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrankMenuOpen((v) => !v)}
                      className={`rounded-full active:scale-95 border px-1.5 py-1.5 text-[11px] font-bold flex items-center justify-center gap-0.5 cursor-pointer transition-all ${
                        prankMenuOpen || isAnyPrankActive
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700/80 text-slate-100'
                      }`}
                    >
                      <span>😈</span>
                      <span className="truncate">ป่วน</span>
                    </button>
                  </div>
                );
              })()}
            </div>

            {/* Compact Speech Duration Selector + Bottom Chat Input Bar */}
            <div className="shrink-0 bg-slate-900 border-t border-slate-800 px-3 pt-2 pb-2.5 space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10.5px] font-bold text-slate-400 shrink-0">
                  ⏱️ ค้างข้อความ:
                </span>
                <div className="flex items-center gap-1 overflow-x-auto">
                  {DURATION_PRESETS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      onClick={() => setDurationPreset(opt.id)}
                      className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        durationPreset === opt.id
                          ? 'bg-pink-500/25 border-pink-400 text-pink-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSpeakSubmit} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSpeakAloud((v) => !v)}
                  title={speakAloud ? 'ปิดเสียงอ่านภาษาไทย (TTS)' : 'เปิดเสียงอ่านภาษาไทย (TTS)'}
                  className={`w-9 h-9 rounded-full border flex items-center justify-center text-base shrink-0 cursor-pointer transition-colors ${
                    speakAloud
                      ? 'bg-pink-500/25 border-pink-400 text-pink-200'
                      : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {speakAloud ? '🔊' : '🔇'}
                </button>

                <input
                  ref={inputRef}
                  type="text"
                  maxLength={140}
                  value={speechInput}
                  onChange={(e) => setSpeechInput(e.target.value)}
                  placeholder={`พิมพ์ให้แมวคุยกับ ${resolvedOwner?.name || 'เจ้าของ'}...`}
                  className="flex-1 min-w-0 rounded-full bg-slate-950 border border-slate-700 focus:border-pink-400 px-4 py-2 text-sm text-white placeholder:text-slate-500 outline-none"
                />

                <button
                  type="submit"
                  disabled={!speechInput.trim()}
                  aria-label="ส่งข้อความ"
                  className="w-9 h-9 rounded-full bg-gradient-to-br from-pink-500 to-amber-500 hover:brightness-110 text-slate-950 font-black flex items-center justify-center text-sm shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-all"
                >
                  ➤
                </button>
              </form>
            </div>
          </>
        ) : viewMode === 'vehicle' ? (
          /* MODE 2: ROAD-RAGE VEHICLE CONSOLE TAB */
          <RoadRageVehicleConsole
            vehicleState={vehicleState}
            isVehicleLive={isVehicleLive}
            busyAction={vehicleBusy}
            resolvedTarget={resolvedVehicleTarget}
            participants={participants}
            onlinePeers={onlinePeers}
            nowTick={nowTick}
            messages={vehicleMessages}
            passengerLiveText={vehiclePassengerLiveText}
            onSendCommand={sendVehicleCommand}
            onSendSpeechText={sendVehicleChatText}
          />
        ) : (
          /* MODE 3: MODULAR DEV GAME CONTROL PANEL */
          <div className="flex-1 flex flex-col min-h-0">
            {/* Console Mode Tabs: [🏝️ เกาะปกติ] + Auto-discovered Festival Tabs */}
            <nav
              aria-label="เลือกโหมดแผงควบคุมเกม"
              className="shrink-0 flex items-center gap-1.5 px-3.5 py-2.5 border-b border-slate-800 bg-slate-900/60 overflow-x-auto"
            >
              <button
                type="button"
                onClick={() => setActiveControlTab('normal')}
                className={`rounded-full border px-3 py-1.5 text-xs font-black flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  activeControlTab === 'normal'
                    ? 'bg-sky-400 text-slate-950 border-sky-200'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                }`}
              >
                <span>🏝️</span>
                <span>เกาะปกติ</span>
              </button>

              {festivalTabs.map(({ mod, isLive }) => {
                const isSelected = activeControlTab === mod.definition.id;
                return (
                  <button
                    key={mod.definition.id}
                    type="button"
                    onClick={() => setActiveControlTab(mod.definition.id)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-black flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : isLive
                          ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/50 text-amber-200'
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    <span>{mod.definition.emoji}</span>
                    <span>{mod.definition.nameTh}</span>
                    {isLive && (
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isSelected ? 'bg-emerald-700' : 'bg-emerald-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Scrollable Tab Content */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4">
              {activeControlTab === 'normal' ? (
                <NormalIslandConsole
                  islandYoutubeId={nyControl.islandYoutubeId || ''}
                  djBusy={djBusy}
                  djError={djError}
                  onUpdateIslandYoutube={handleUpdateIslandYoutube}
                  catState={catState}
                  isCatWindowLive={isWindowLive}
                  catBusy={busyAction}
                  resolvedOwner={resolvedOwner}
                  onUpdateCat={(patch, logLabel) => sendCommand(patch, { systemLabel: logLabel })}
                  participants={participants}
                  onlinePeers={onlinePeers}
                  lastSeenHistory={lastSeenHistory}
                  nowTick={nowTick}
                  realtimeReady={realtimeReady}
                  onRefreshParticipants={handleRefreshParticipants}
                  roadRageResolvedTarget={resolvedVehicleTarget}
                  roadRageBusy={vehicleBusy}
                  onLockRoadRageTarget={(uid, name) =>
                    sendVehicleCommand(
                      { targetMode: 'user', targetUserId: uid },
                      { systemLabel: `🚗 ล็อกรถซิ่งไปรับ ${name}` }
                    )
                  }
                />
              ) : activeFestivalTabEntry ? (
                (() => {
                  const { mod, phase } = activeFestivalTabEntry;
                  const FestivalConsole = mod.AdminConsoleComponent ?? DefaultFestivalAdminCard;
                  return (
                    <FestivalConsole
                      definition={mod.definition}
                      phase={phase}
                      broadcastRealtimeEvent={broadcastRealtimeEvent}
                      onLogSystem={appendSystemMessage}
                      onTriggerCatAction={(action, label) =>
                        sendCommand(
                          { forcedAction: action as SpecialCatForcedAction },
                          { systemLabel: label }
                        )
                      }
                      catBusy={busyAction}
                    />
                  );
                })()
              ) : null}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default function CatPuppetSecretPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-slate-950 text-slate-300 flex items-center justify-center text-sm font-bold">
          กำลังเข้าคอนโซลแมวสามสี... 🐱💬
        </div>
      }
    >
      <CatDevConsoleInner />
    </Suspense>
  );
}
