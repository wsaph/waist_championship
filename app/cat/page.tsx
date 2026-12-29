'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArenaRealtimeSync } from '@/network/realtime_sync';
import {
  DEFAULT_SPECIAL_CAT_PUPPET_STATE,
  PHATZE_CAT_COIN_DROP_EVENT,
  PHATZE_CAT_REALTIME_EVENT,
  PHATZE_CAT_SPEECH_ACK_EVENT,
  SPECIAL_CAT_COIN_MAX_ACTIVE,
  computeSpecialCatChatDurationSec,
  isPhatzeSpecialCatWindowActive,
  resolvePhatzeSpecialCatOwner,
  type SpecialCatForcedAction,
  type SpecialCatPuppetState,
  type SpecialCatSabotageMode,
  type SpecialCatScheduleOverride,
  type SpecialCatTargetMode,
} from '@/lib/special_phatze_cat';
import {
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  NEW_YEAR_API_BASE,
  NY_ADMIN_CONTROL_EVENT,
  sanitizeNewYearControlState,
  type NewYearControlState,
  type NewYearShowOverrideMode,
} from '@/festivals/new-year/catalog';
import type { FestivalWorldOverrideMode } from '@/festivals/types';

interface SimpleParticipant {
  id: number;
  name: string;
  emoji?: string;
  role?: string;
  stepCount?: number;
  progressPct?: number;
  points?: number;
  statusText?: string;
}

interface ChatMessage {
  id: string;
  sender: 'cat' | 'owner' | 'system';
  text: string;
  at: string;
  createdAtMs: number;
  expiresAtMs?: number;
  speechId?: number;
  status?: 'sending' | 'sent' | 'error';
  ackStatus?: 'island' | 'owner';
  tts?: boolean;
}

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

function CatPuppetConsoleInner() {
  const searchParams = useSearchParams();
  const initialSay = searchParams.get('say') || '';

  const [catState, setCatState] = useState<SpecialCatPuppetState>(DEFAULT_SPECIAL_CAT_PUPPET_STATE);
  const [participants, setParticipants] = useState<SimpleParticipant[]>([]);
  const [speechInput, setSpeechInput] = useState(initialSay);
  const [speakAloud, setSpeakAloud] = useState<boolean>(false);

  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [djDrawerOpen, setDjDrawerOpen] = useState<boolean>(false);
  const [nyAdminOpen, setNyAdminOpen] = useState<boolean>(false);
  const [nyControl, setNyControl] = useState<NewYearControlState>(DEFAULT_NEW_YEAR_CONTROL_STATE);
  const [islandDjInput, setIslandDjInput] = useState<string>('');
  const [djInput, setDjInput] = useState<string>('');
  const [midnightDjInput, setMidnightDjInput] = useState<string>('');
  const [nyBusy, setNyBusy] = useState<boolean>(false);
  const [nyError, setNyError] = useState<string>('');
  const [prankMenuOpen, setPrankMenuOpen] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [droppingCoin, setDroppingCoin] = useState<boolean>(false);
  const [ownerCoinsLeft, setOwnerCoinsLeft] = useState<number | null>(null);
  const [activeGroundCoins, setActiveGroundCoins] = useState<number | null>(null);
  const [realtimeReady, setRealtimeReady] = useState<boolean>(false);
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
  const ownerStatusDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenSpeechIdsRef = useRef<Set<number>>(new Set());
  const speechAckMapRef = useRef<Map<number, 'island' | 'owner'>>(new Map());
  const initialOwnerSeededRef = useRef<boolean>(false);

  // Tick once per second for active bubble countdown badge
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const resolvedOwner = useMemo(
    () => resolvePhatzeSpecialCatOwner(participants, participants, catState),
    [participants, catState]
  );

  useEffect(() => {
    ownerIdRef.current = resolvedOwner?.id ?? null;
  }, [resolvedOwner]);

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

  // Auto-scroll chat feed when new messages or owner live typing arrive
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, ownerLiveText]);

  // Cleanup owner typing debounce timer on unmount
  useEffect(() => {
    return () => {
      if (ownerStatusDebounceRef.current) {
        clearTimeout(ownerStatusDebounceRef.current);
      }
    };
  }, []);

  // Connect lightweight Realtime Sync on waist-arena-live (cat state + island speech ACK + owner's live 'status' bubble)
  useEffect(() => {
    const sync = new ArenaRealtimeSync({
      channelName: 'waist-arena-live',
      localChannelName: 'waist-arena-local-sync',
      clientInstanceId: clientIdRef.current,
      events: [
        PHATZE_CAT_REALTIME_EVENT,
        PHATZE_CAT_SPEECH_ACK_EVENT,
        NY_ADMIN_CONTROL_EVENT,
        'status',
      ],
      onEvent: (ev, payload) => {
        if (ev === NY_ADMIN_CONTROL_EVENT && payload?.control) {
          const nextNy = sanitizeNewYearControlState(payload.control);
          setNyControl(nextNy);
          setIslandDjInput(nextNy.islandYoutubeId || '');
          setDjInput(nextNy.concertYoutubeId || '');
          setMidnightDjInput(nextNy.midnightYoutubeId || '');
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
                speechId: incoming.speechId,
                status: 'sent',
                ackStatus: speechAckMapRef.current.get(incoming.speechId),
                tts: incoming.speakAloud,
              },
            ]);
          }
        } else if (ev === 'status') {
          const uid = typeof payload.userId === 'number' ? payload.userId : Number(payload.userId);
          if (!uid || uid !== ownerIdRef.current) return;
          const nextText = String(payload.statusText ?? '').trim();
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
                // Update in-place if owner continued editing the same bubble within 4s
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
    return () => {
      sync.dispose();
      syncRef.current = null;
    };
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      const [catRes, weightsRes, nyRes] = await Promise.all([
        fetch('/api/special-cat', { cache: 'no-store' }),
        fetch('/api/weights', { cache: 'no-store' }),
        fetch(NEW_YEAR_API_BASE, { cache: 'no-store' }),
      ]);
      if (nyRes.ok) {
        const nyData = await nyRes.json();
        if (nyData?.control) {
          const cleanNy = sanitizeNewYearControlState(nyData.control);
          setNyControl(cleanNy);
          setIslandDjInput(cleanNy.islandYoutubeId || '');
          setDjInput(cleanNy.concertYoutubeId || '');
          setMidnightDjInput(cleanNy.midnightYoutubeId || '');
        }
      }
      if (catRes.ok) {
        const d = await catRes.json();
        if (d?.state) {
          setCatState(d.state);
          if (d.state.speechId > 0) {
            seenSpeechIdsRef.current.add(d.state.speechId);
          }
        }
      }
      if (weightsRes.ok) {
        const w = await weightsRes.json();
        if (Array.isArray(w?.participants)) {
          const sorted = [...w.participants].sort(
            (a: SimpleParticipant, b: SimpleParticipant) =>
              Number(b.stepCount ?? 0) - Number(a.stepCount ?? 0)
          );
          setParticipants(sorted);
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const sendCommand = useCallback(
    async (
      patch: {
        speechText?: string;
        clearSpeech?: boolean;
        durationSec?: number;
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

        // Broadcast instantly to all live island tabs & Supabase Realtime peers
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
                    ...(cachedAck ? { ackStatus: cachedAck } : {}),
                  }
                : m
            )
          );
        } else if (options?.systemLabel) {
          const now = Date.now();
          setMessages((prev) => [
            ...prev.slice(-79),
            {
              id: `sys-${now}-${Math.random().toString(36).slice(2, 6)}`,
              sender: 'system',
              text: options.systemLabel!,
              at: formatTimeTh(now),
              createdAtMs: now,
            },
          ]);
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
    []
  );

  const sendChatText = useCallback(
    async (rawText: string, ttsEnabled: boolean) => {
      const text = rawText.trim().slice(0, 140);
      if (!text) return false;
      const now = Date.now();
      const autoSec = computeSpecialCatChatDurationSec(text);
      const optimisticId = `cat-${now}-${Math.random().toString(36).slice(2, 6)}`;
      setMessages((prev) => [
        ...prev.slice(-79),
        {
          id: optimisticId,
          sender: 'cat',
          text,
          at: formatTimeTh(now),
          createdAtMs: now,
          expiresAtMs: now + autoSec * 1000,
          status: 'sending',
          tts: ttsEnabled,
        },
      ]);
      return sendCommand(
        { speechText: text, speakAloud: ttsEnabled },
        { optimisticId, silentBusy: true }
      );
    },
    [sendCommand]
  );

  // Auto-fire once if opened via quick URL `/cat?say=...`
  useEffect(() => {
    if (initialSay && !quickSayFiredRef.current) {
      quickSayFiredRef.current = true;
      setSpeechInput('');
      void sendChatText(initialSay, false);
    }
  }, [initialSay, sendChatText]);

  const isWindowLive = isPhatzeSpecialCatWindowActive(nowTick, {
    scheduleOverride: catState.scheduleOverride,
  });

  const sendNewYearAdminCommand = useCallback(
    async (
      patch: {
        worldOverride?: FestivalWorldOverrideMode;
        showOverride?: NewYearShowOverrideMode;
        islandYoutubeId?: string;
        concertYoutubeId?: string;
        midnightYoutubeId?: string;
      },
      systemLabel: string
    ) => {
      setNyBusy(true);
      setNyError('');
      try {
        const res = await fetch(NEW_YEAR_API_BASE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'admin_control', ...patch }),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok || !data?.control) {
          setNyError(data?.error || 'ส่งคำสั่งควบคุมไม่สำเร็จ');
          return false;
        }
        const saved = sanitizeNewYearControlState(data.control);
        setNyControl(saved);
        setIslandDjInput(saved.islandYoutubeId || '');
        setDjInput(saved.concertYoutubeId || '');
        setMidnightDjInput(saved.midnightYoutubeId || '');
        syncRef.current?.broadcast(NY_ADMIN_CONTROL_EVENT, {
          control: saved,
          serverNowMs: data.serverNowMs ?? Date.now(),
        });
        const now = Date.now();
        setMessages((prev) => [
          ...prev.slice(-79),
          {
            id: `ny-${now}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'system',
            text: systemLabel,
            at: formatTimeTh(now),
            createdAtMs: now,
          },
        ]);
        return true;
      } catch {
        setNyError('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ');
        return false;
      } finally {
        setNyBusy(false);
      }
    },
    []
  );

  const handleSpeakSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = speechInput.trim();
    if (!text) return;
    setSpeechInput('');
    inputRef.current?.focus();
    await sendChatText(text, speakAloud);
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
      const now = Date.now();
      if (!res.ok || !data?.ok || !data?.coin) {
        setMessages((prev) => [
          ...prev.slice(-79),
          {
            id: `sys-coin-err-${now}-${Math.random().toString(36).slice(2, 6)}`,
            sender: 'system',
            text: `🪙 ${data?.error || 'โปรยเหรียญไม่สำเร็จ'}`,
            at: formatTimeTh(now),
            createdAtMs: now,
          },
        ]);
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
      setMessages((prev) => [
        ...prev.slice(-79),
        {
          id: `sys-coin-${now}-${Math.random().toString(36).slice(2, 6)}`,
          sender: 'system',
          text: `🪙 โปรย 1 เหรียญ! (${countTxt}${balTxt})`,
          at: formatTimeTh(now),
          createdAtMs: now,
        },
      ]);
    } catch {
      const now = Date.now();
      setMessages((prev) => [
        ...prev.slice(-79),
        {
          id: `sys-coin-net-${now}`,
          sender: 'system',
          text: '🪙 เชื่อมต่อเซิร์ฟเวอร์โปรยเหรียญไม่สำเร็จ',
          at: formatTimeTh(now),
          createdAtMs: now,
        },
      ]);
    } finally {
      setDroppingCoin(false);
    }
  }, [droppingCoin]);

  const targetSelectValue =
    catState.targetMode === 'user' && catState.targetUserId
      ? `user:${catState.targetUserId}`
      : catState.targetMode;

  const handleTargetSelectChange = (val: string) => {
    if (val === 'auto') {
      void sendCommand(
        { targetMode: 'auto', targetUserId: null },
        { systemLabel: '🎯 เปลี่ยนเป้าหมาย: อัตโนมัติ (Phat)' }
      );
    } else if (val === 'rank1') {
      void sendCommand(
        { targetMode: 'rank1', targetUserId: null },
        { systemLabel: '👑 เปลี่ยนเป้าหมาย: อันดับ #1 เสมอ' }
      );
    } else if (val.startsWith('user:')) {
      const uid = Number(val.slice(5));
      if (uid > 0) {
        const pl = participants.find((p) => p.id === uid);
        void sendCommand(
          { targetMode: 'user', targetUserId: uid },
          { systemLabel: `🎯 เปลี่ยนเป้าหมาย: ${pl?.name || uid}` }
        );
      }
    }
  };

  return (
    <main className="h-[100dvh] bg-slate-950 text-slate-100 flex flex-col">
      <div className="flex-1 flex flex-col w-full max-w-xl mx-auto min-h-0 bg-slate-950 sm:border-x sm:border-slate-800/80">
        {/* Compact Chat Header */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800 bg-slate-900/90 backdrop-blur">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-10 h-10 rounded-full bg-gradient-to-br from-pink-500/30 to-amber-400/30 border border-pink-400/70 flex items-center justify-center text-xl shrink-0">
              🐱
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-900 ${
                  isWindowLive ? 'bg-emerald-400' : 'bg-rose-500'
                }`}
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-black text-white truncate">
                {resolvedOwner ? `คุยกับ ${resolvedOwner.name}` : 'แชทแทนแมวสามสี'}
              </h1>
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                <span>{realtimeReady ? '⚡ เรียลไทม์' : '📡 ซิงก์ DB'}</span>
                <span>·</span>
                <span>ฟองคำพูด 3–5 วิ</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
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
              {isWindowLive ? '🟢 เปิดอยู่' : '⛔ ปิดแมว'}
            </button>

            <button
              type="button"
              onClick={() => setDjDrawerOpen(true)}
              aria-label="ดีเจเปิดเพลง YouTube ทั้งเกาะ"
              title="เปิด/เปลี่ยนเพลง YouTube บนเกาะได้ตลอดทั้งปี (ไม่ต้องแก้โค้ด)"
              className={`h-9 rounded-full border px-2.5 flex items-center justify-center gap-1 text-xs font-black cursor-pointer transition-colors ${
                nyControl.islandYoutubeId
                  ? 'bg-sky-500/25 border-sky-300 text-sky-200'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
              }`}
            >
              <span>🎵</span>
              <span className="hidden sm:inline">ดีเจ</span>
            </button>

            <button
              type="button"
              onClick={() => setNyAdminOpen(true)}
              aria-label="ควบคุมเทศกาลปีใหม่ 2027"
              title="ควบคุมลานก้อนเมฆปีใหม่ / โชว์พลุ / พลุแมวสามสี"
              className={`h-9 rounded-full border px-2.5 flex items-center justify-center gap-1 text-xs font-black cursor-pointer transition-colors ${
                nyControl.worldOverride === 'force_on'
                  ? 'bg-amber-400/25 border-amber-300 text-amber-200'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-300'
              }`}
            >
              <span>🎆</span>
              <span className="hidden sm:inline">ปีใหม่</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="ตั้งค่าแมวสามสี"
              className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-base cursor-pointer transition-colors"
            >
              ⚙️
            </button>
          </div>
        </header>

        {/* Scrollable 2-Way Chat Feed */}
        <section className="flex-1 overflow-y-auto px-3.5 py-4 space-y-2.5">
          {messages.length === 0 && !ownerLiveText && (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 text-slate-400 gap-2">
              <div className="text-4xl">🐱💬</div>
              <div className="text-sm font-bold text-slate-300">
                พิมพ์คุยกับ {resolvedOwner?.name || 'เจ้าของ'} ได้เลย
              </div>
              <p className="text-xs text-slate-500 max-w-xs">
                ข้อความจะเด้งเป็นฟองคำพูด 💬 บนหัวแมวสามสีทันที 3–5 วินาที และถ้าเจ้าของพิมพ์บนเกาะจะเด้งขึ้นฝั่งซ้ายให้อัตโนมัติ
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

            const remainSec =
              msg.expiresAtMs && msg.expiresAtMs > nowTick
                ? Math.ceil((msg.expiresAtMs - nowTick) / 1000)
                : 0;
            const isActiveOnIsland =
              remainSec > 0 &&
              (!msg.speechId || catState.speechId === msg.speechId) &&
              msg.status !== 'error';

            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] flex flex-col items-end space-y-0.5">
                  <div
                    className={`rounded-2xl rounded-br-sm px-3.5 py-2 text-sm font-medium break-words shadow-sm ${
                      msg.status === 'error'
                        ? 'bg-rose-900/70 border border-rose-500/60 text-rose-100'
                        : 'bg-gradient-to-br from-pink-500 to-amber-500 text-slate-950 font-semibold'
                    }`}
                  >
                    {msg.text}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 text-[10px] text-slate-500 pr-1">
                    {msg.tts && <span title="อ่านออกเสียง TTS">🔊</span>}
                    {msg.status === 'sending' && <span>กำลังส่ง...</span>}
                    {msg.status === 'error' && (
                      <span className="text-rose-400">ส่งไม่สำเร็จ</span>
                    )}
                    {msg.status !== 'sending' && msg.status !== 'error' && (
                      isActiveOnIsland ? (
                        <span className="text-emerald-400 font-bold">
                          💬 กำลังพูดบนเกาะ {remainSec} วิ
                          {msg.ackStatus === 'owner'
                            ? ' · ✓✓ เจ้าของเห็นแล้ว'
                            : msg.ackStatus === 'island'
                              ? ' · ✓ ขึ้นจอแล้ว'
                              : ''}
                        </span>
                      ) : msg.ackStatus === 'owner' ? (
                        <span className="text-emerald-400 font-bold">✓✓ เจ้าของเห็นแล้ว</span>
                      ) : msg.ackStatus === 'island' ? (
                        <span className="text-cyan-400 font-semibold">✓ แมวพูดบนเกาะแล้ว</span>
                      ) : (
                        <span className="text-slate-400">✓ ส่งแล้ว</span>
                      )
                    )}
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

        {/* Minimal Quick Action Strip (5 Compact Pills + Collapsible 😈 ป่วน Popover) */}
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
                      <span>{droppingCoin ? 'กำลังโยนเหรียญ...' : 'โปรย 1 เหรียญ! (กดรัวได้)'}</span>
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
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">{prank.sub}</div>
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
                        void sendCommand({ forcedAction: btn.act }, { systemLabel: btn.pillText })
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

        {/* Bottom Chat Input Bar */}
        <form
          onSubmit={handleSpeakSubmit}
          className="shrink-0 flex items-center gap-2 px-3 py-2.5 bg-slate-900 border-t border-slate-800"
        >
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

      {/* Year-Round Island & Festival YouTube DJ Drawer (🎵) */}
      {djDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDjDrawerOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-sky-400/60 p-5 space-y-4 shadow-2xl max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-sky-300">
                  🎵 ดีเจเปิดเพลง YouTube ทั้งเกาะ
                </h2>
                <p className="text-[11px] text-slate-400">
                  วางลิงก์ YouTube เล่นสดทั้งเกาะได้ตลอดทั้งปี ไม่ต้องแก้โค้ด!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDjDrawerOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {nyError && (
              <div className="rounded-xl bg-rose-500/20 border border-rose-400/60 px-3 py-2 text-xs font-bold text-rose-200">
                ❌ {nyError}
              </div>
            )}

            {/* Slot 0: Year-Round Normal Island BGM */}
            <div className="rounded-2xl bg-slate-950/90 border border-sky-500/35 p-3.5 space-y-2">
              <label className="block text-xs font-black text-sky-200">
                🏝️ เพลงเกาะปกติ (ใช้ได้ตลอดทั้งปี!)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={islandDjInput}
                  onChange={(e) => setIslandDjInput(e.target.value)}
                  placeholder="วางลิงก์ YouTube หรือ Video ID 11 ตัว..."
                  className="flex-1 min-w-0 rounded-xl bg-slate-900 border border-slate-700 focus:border-sky-400 px-3 py-2 text-xs text-white outline-none"
                />
                <button
                  type="button"
                  disabled={nyBusy || !islandDjInput.trim()}
                  onClick={() =>
                    void sendNewYearAdminCommand(
                      { islandYoutubeId: islandDjInput.trim() },
                      `🏝️ เปลี่ยนเพลงเกาะปกติทั้งเกาะ (${islandDjInput.trim()})`
                    )
                  }
                  className="rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black px-3.5 py-2 text-xs cursor-pointer disabled:opacity-40 shrink-0"
                >
                  เปิดเลย
                </button>
              </div>
              {/* Quick Presets */}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {[
                  { label: '🎄 Christmas Piano', id: '0GJRdRBfGyA' },
                  { label: '❄️ Winter Sonata', id: 'v6qtCmCNbbM' },
                  { label: '💃 ปาร์ตี้ปีใหม่', id: 'WYqY4xiDvUY' },
                ].map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    disabled={nyBusy}
                    onClick={() =>
                      void sendNewYearAdminCommand(
                        { islandYoutubeId: pr.id },
                        `🏝️ เปิดเพลงเกาะ: ${pr.label} (${pr.id})`
                      )
                    }
                    className="rounded-full bg-slate-800 hover:bg-sky-500/25 border border-slate-700 hover:border-sky-400 px-2.5 py-1 text-[10.5px] font-bold text-slate-200 cursor-pointer"
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
              {nyControl.islandYoutubeId && (
                <div className="flex items-center justify-between text-[11px] text-sky-200 pt-1">
                  <span>กำลังเปิด: {nyControl.islandYoutubeId}</span>
                  <button
                    type="button"
                    disabled={nyBusy}
                    onClick={() =>
                      void sendNewYearAdminCommand(
                        { islandYoutubeId: '' },
                        '↩️ รีเซ็ตเพลงเกาะปกติกลับค่าเริ่มต้น'
                      )
                    }
                    className="underline text-slate-400 hover:text-white cursor-pointer"
                  >
                    รีเซ็ตค่าเริ่มต้น
                  </button>
                </div>
              )}
            </div>

            {/* Slot 1: NYE Pre-Midnight Concert (18:00-23:59) */}
            <div className="space-y-1.5 pt-1 border-t border-slate-800">
              <label className="block text-[11px] font-bold text-amber-200">
                🕕 เพลงงานปีใหม่ช่วงก่อนเที่ยงคืน (18:00–23:59 น.)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={djInput}
                  onChange={(e) => setDjInput(e.target.value)}
                  placeholder="วางลิงก์ YouTube สำหรับช่วงรอเคาท์ดาวน์..."
                  className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 px-3 py-2 text-xs text-white outline-none"
                />
                <button
                  type="button"
                  disabled={nyBusy || !djInput.trim()}
                  onClick={() =>
                    void sendNewYearAdminCommand(
                      { concertYoutubeId: djInput.trim() },
                      `🎵 ตั้งเพลงคอนเสิร์ต (18:00–23:59): ${djInput.trim()}`
                    )
                  }
                  className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-3 py-2 text-xs cursor-pointer disabled:opacity-40 shrink-0"
                >
                  เล่นเลย
                </button>
              </div>
              {nyControl.concertYoutubeId && (
                <div className="flex items-center justify-between text-[11px] text-amber-200">
                  <span>กำลังใช้: {nyControl.concertYoutubeId}</span>
                  <button
                    type="button"
                    disabled={nyBusy}
                    onClick={() =>
                      void sendNewYearAdminCommand(
                        { concertYoutubeId: '' },
                        '↩️ รีเซ็ตเพลงช่วงก่อนเที่ยงคืนเป็นค่าเริ่มต้น'
                      )
                    }
                    className="underline text-slate-400 hover:text-white cursor-pointer"
                  >
                    รีเซ็ต
                  </button>
                </div>
              )}
            </div>

            {/* Slot 2: NYE Midnight 00:00+ */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-pink-200">
                🎆 เพลงช่วงขึ้นปีใหม่ 00:00+ (ค่าเริ่มต้น: WYqY4xiDvUY สายปาร์ตี้!)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={midnightDjInput}
                  onChange={(e) => setMidnightDjInput(e.target.value)}
                  placeholder="ค่าเริ่มต้น WYqY4xiDvUY (หรือวางลิงก์อื่นแทน)"
                  className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 focus:border-pink-400 px-3 py-2 text-xs text-white outline-none"
                />
                <button
                  type="button"
                  disabled={nyBusy || !midnightDjInput.trim()}
                  onClick={() =>
                    void sendNewYearAdminCommand(
                      { midnightYoutubeId: midnightDjInput.trim() },
                      `🎆 ตั้งเพลงช่วงขึ้นปีใหม่ 00:00+: ${midnightDjInput.trim()}`
                    )
                  }
                  className="rounded-xl bg-pink-400 hover:bg-pink-300 text-slate-950 font-black px-3 py-2 text-xs cursor-pointer disabled:opacity-40 shrink-0"
                >
                  บันทึก
                </button>
              </div>
              {nyControl.midnightYoutubeId && (
                <div className="flex items-center justify-between text-[11px] text-pink-200">
                  <span>กำลังใช้: {nyControl.midnightYoutubeId}</span>
                  <button
                    type="button"
                    disabled={nyBusy}
                    onClick={() =>
                      void sendNewYearAdminCommand(
                        { midnightYoutubeId: '' },
                        '↩️ กลับไปใช้เพลงปีใหม่หลัก (WYqY4xiDvUY)'
                      )
                    }
                    className="underline text-slate-400 hover:text-white cursor-pointer"
                  >
                    กลับไปใช้ WYqY4xiDvUY
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Year 2027 Festival & Concert DJ Admin Drawer */}
      {nyAdminOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setNyAdminOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-amber-400/60 p-5 space-y-4 shadow-2xl max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-amber-300">
                  🎆 ควบคุมเทศกาลปีใหม่ 2027
                </h2>
                <p className="text-[11px] text-slate-400">
                  ซิงค์เรียลไทม์ทั้งเกาะทันที ไม่ต้องรีเฟรชหน้าเว็บ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNyAdminOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {nyError && (
              <div className="rounded-xl bg-rose-500/20 border border-rose-400/60 px-3 py-2 text-xs font-bold text-rose-200">
                ❌ {nyError}
              </div>
            )}

            {/* Quick Calico Cat Firework Rocket Launch */}
            <button
              type="button"
              disabled={busyAction}
              onClick={() => {
                void sendCommand(
                  { forcedAction: 'firework_rocket' },
                  { systemLabel: '🎆🚀 ยิงพลุแมวสามสีขึ้นฟ้า! (Broadcast ทุกคนเห็น)' }
                );
                setNyAdminOpen(false);
              }}
              className="w-full rounded-2xl bg-gradient-to-r from-pink-500 via-amber-400 to-pink-400 hover:brightness-105 text-slate-950 font-black py-3 text-sm shadow-lg cursor-pointer active:scale-98 disabled:opacity-50"
            >
              🐱🚀 ยิงพลุแมวสามสีขึ้นฟ้าเดี๋ยวนี้!
            </button>

            {/* 1. Cloud Platform World Override */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-300">
                ☁️ โหมดพื้นที่ลานก้อนเมฆ (Auto = 31 ธ.ค. 18:00 – 1 ม.ค. 07:00)
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'auto', label: '🕒 Auto' },
                    { id: 'force_on', label: '☁️ เปิดปีใหม่เลย' },
                    { id: 'force_off', label: '🏔️ เกาะปกติ' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={nyBusy}
                    onClick={() =>
                      void sendNewYearAdminCommand(
                        { worldOverride: opt.id },
                        `☁️ ตั้งค่าโหมดงานปีใหม่: ${opt.label}`
                      )
                    }
                    className={`rounded-xl border px-2 py-2 text-xs font-black cursor-pointer ${
                      nyControl.worldOverride === opt.id
                        ? 'bg-amber-400 text-slate-950 border-white'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Countdown & Fireworks Show Override */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-300">
                🎇 ทดสอบ Countdown 00:00 และโชว์พลุ 30 นาที
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={nyBusy}
                  onClick={() =>
                    void sendNewYearAdminCommand(
                      { showOverride: 'countdown_10s', worldOverride: nyControl.worldOverride === 'force_off' ? 'force_on' : nyControl.worldOverride },
                      '⏱️ เริ่มนับถอยหลังทดสอบ 10 วินาที → โชว์พลุปีใหม่ 2027!'
                    )
                  }
                  className={`rounded-xl border px-2 py-2 text-xs font-black cursor-pointer ${
                    nyControl.showOverride === 'countdown_10s'
                      ? 'bg-rose-500 text-white border-rose-200'
                      : 'bg-slate-950 text-rose-200 border-slate-800 hover:border-rose-400'
                  }`}
                >
                  ⏱️ นับถอยหลัง 10 วิ
                </button>
                <button
                  type="button"
                  disabled={nyBusy}
                  onClick={() =>
                    void sendNewYearAdminCommand(
                      { showOverride: 'fireworks_now', worldOverride: nyControl.worldOverride === 'force_off' ? 'force_on' : nyControl.worldOverride },
                      '🎆 เปิดโชว์พลุปีใหม่ทันที!'
                    )
                  }
                  className={`rounded-xl border px-2 py-2 text-xs font-black cursor-pointer ${
                    nyControl.showOverride === 'fireworks_now'
                      ? 'bg-purple-500 text-white border-purple-200'
                      : 'bg-slate-950 text-purple-200 border-slate-800 hover:border-purple-400'
                  }`}
                >
                  🎆 ยิงพลุทันที
                </button>
                <button
                  type="button"
                  disabled={nyBusy}
                  onClick={() =>
                    void sendNewYearAdminCommand(
                      { showOverride: 'auto' },
                      '🔄 กลับไปใช้เวลานับถอยหลังจริง (+07:00)'
                    )
                  }
                  className={`rounded-xl border px-2 py-2 text-xs font-black cursor-pointer ${
                    nyControl.showOverride === 'auto'
                      ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  🔄 เวลาจริง
                </button>
              </div>
            </div>

            {/* 3. Live Concert Stage YouTube DJ (Dual Slots: 18:00-23:59 + 00:00+ New Year!) */}
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="text-xs font-black text-amber-300">
                🎤 ดีเจเวทีคอนเสิร์ต (วางลิงก์ YouTube เล่นสดทั้งห้อง ไม่ต้องแก้โค้ด!)
              </div>

              {/* Slot 1: Pre-Midnight Concert (18:00 - 23:59) */}
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-300">
                  🕕 เพลงช่วงเริ่มงาน / ก่อนเที่ยงคืน (18:00–23:59 น.)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={djInput}
                    onChange={(e) => setDjInput(e.target.value)}
                    placeholder="วางลิงก์ YouTube หรือ Video ID 11 ตัว..."
                    className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 px-3 py-2 text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    disabled={nyBusy || !djInput.trim()}
                    onClick={() =>
                      void sendNewYearAdminCommand(
                        { concertYoutubeId: djInput.trim() },
                        `🎵 ตั้งเพลงคอนเสิร์ต (18:00–23:59): ${djInput.trim()}`
                      )
                    }
                    className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-3 py-2 text-xs cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    เล่นเลย
                  </button>
                </div>
                {nyControl.concertYoutubeId && (
                  <div className="flex items-center justify-between text-[11px] text-amber-200">
                    <span>กำลังใช้: {nyControl.concertYoutubeId}</span>
                    <button
                      type="button"
                      disabled={nyBusy}
                      onClick={() =>
                        void sendNewYearAdminCommand(
                          { concertYoutubeId: '' },
                          '↩️ รีเซ็ตเพลงช่วงก่อนเที่ยงคืนเป็นค่าเริ่มต้น'
                        )
                      }
                      className="underline text-slate-400 hover:text-white cursor-pointer"
                    >
                      รีเซ็ตค่าเริ่มต้น
                    </button>
                  </div>
                )}
              </div>

              {/* Slot 2: Midnight New Year Track (00:00+ — Default WYqY4xiDvUY!) */}
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-pink-200">
                  🎆 เพลงช่วงขึ้นปีใหม่ 00:00 เป็นต้นไป (ค่าเริ่มต้น: WYqY4xiDvUY สายปาร์ตี้!)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={midnightDjInput}
                    onChange={(e) => setMidnightDjInput(e.target.value)}
                    placeholder="ค่าเริ่มต้น WYqY4xiDvUY (หรือวางลิงก์อื่นแทน)"
                    className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 focus:border-pink-400 px-3 py-2 text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    disabled={nyBusy || !midnightDjInput.trim()}
                    onClick={() =>
                      void sendNewYearAdminCommand(
                        { midnightYoutubeId: midnightDjInput.trim() },
                        `🎆 ตั้งเพลงช่วงขึ้นปีใหม่ 00:00+: ${midnightDjInput.trim()}`
                      )
                    }
                    className="rounded-xl bg-pink-400 hover:bg-pink-300 text-slate-950 font-black px-3 py-2 text-xs cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    บันทึก
                  </button>
                </div>
                {nyControl.midnightYoutubeId && (
                  <div className="flex items-center justify-between text-[11px] text-pink-200">
                    <span>กำลังใช้: {nyControl.midnightYoutubeId}</span>
                    <button
                      type="button"
                      disabled={nyBusy}
                      onClick={() =>
                        void sendNewYearAdminCommand(
                          { midnightYoutubeId: '' },
                          '↩️ กลับไปใช้เพลงปีใหม่หลัก (WYqY4xiDvUY)'
                        )
                      }
                      className="underline text-slate-400 hover:text-white cursor-pointer"
                    >
                      กลับไปใช้ WYqY4xiDvUY
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Settings Drawer (Hidden Unless ⚙️ Clicked) */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-slate-700 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-pink-300">⚙️ ตั้งค่าแมวสามสี</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* 1. Cat On / Pause */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-bold text-slate-100">ปล่อยแมวป่วนบนเกาะ</div>
                <div className="text-[11px] text-slate-400">
                  {isWindowLive ? 'กำลังแสดงตัวอยู่ตอนนี้' : 'เก็บแมวพักชั่วคราว'}
                </div>
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  void sendCommand(
                    { scheduleOverride: isWindowLive ? 'force_off' : 'force_on' },
                    { systemLabel: isWindowLive ? '⛔ พักแมวชั่วคราว' : '🟢 ปล่อยแมวออกป่วนแล้ว' }
                  )
                }
                className={`rounded-full px-3.5 py-1.5 text-xs font-black cursor-pointer transition-colors ${
                  isWindowLive
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-700 text-slate-200'
                }`}
              >
                {isWindowLive ? 'เปิดอยู่' : 'ปิดอยู่'}
              </button>
            </div>

            {/* 2. Stealth Coin Scatter Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-bold text-slate-100">🪙 แอบโปรยเหรียญเจ้าของ</div>
                <div className="text-[11px] text-slate-400">
                  เดินทีแอบโยน 1 เหรียญให้คนอื่นเก็บเนียนๆ
                </div>
              </div>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  void sendCommand(
                    { coinScatterEnabled: !catState.coinScatterEnabled },
                    {
                      systemLabel: catState.coinScatterEnabled
                        ? '😴 ปิดโหมดแอบโปรยเหรียญ'
                        : '🪙 เปิดโหมดแอบโปรยเหรียญ',
                    }
                  )
                }
                className={`rounded-full px-3.5 py-1.5 text-xs font-black cursor-pointer transition-colors ${
                  catState.coinScatterEnabled
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-700 text-slate-200'
                }`}
              >
                {catState.coinScatterEnabled ? 'เปิดอยู่' : 'ปิดอยู่'}
              </button>
            </div>

            {/* 3. Coin Sabotage Mode */}
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-300">💰 ระดับการขวางหาเหรียญ</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'playful', label: '😈 แกล้ง 2 ที' },
                    { id: 'strict', label: '🔒 ขวาง 100%' },
                    { id: 'off', label: '😴 ปิด' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      void sendCommand(
                        { sabotageMode: opt.id },
                        { systemLabel: `💰 โหมดขวางเหรียญ: ${opt.label}` }
                      )
                    }
                    className={`rounded-xl border px-2 py-2 text-xs font-bold cursor-pointer ${
                      catState.sabotageMode === opt.id
                        ? 'bg-pink-500 text-white border-pink-300'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Target Owner Selector (Single Unified Dropdown) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-300">
                🎯 เป้าหมายที่แมวเกาะติด
              </label>
              <select
                value={targetSelectValue}
                disabled={busyAction}
                onChange={(e) => handleTargetSelectChange(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-pink-400"
              >
                <option value="auto">🎯 อัตโนมัติ (ชื่อ Phat / phatze)</option>
                <option value="rank1">👑 เกาะแชมป์อันดับ #1 เสมอ</option>
                {participants.map((p, idx) => (
                  <option key={p.id} value={`user:${p.id}`}>
                    👤 #{idx + 1} {p.emoji || '🐾'} {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Utility: Clear bubble immediately */}
            <div className="pt-1 border-t border-slate-800 flex justify-end">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => {
                  void sendCommand({ clearSpeech: true }, { systemLabel: '🧹 ล้างฟองคำพูดบนหัวแมว' });
                  setSettingsOpen(false);
                }}
                className="text-xs font-bold text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                🧹 ล้างฟองคำพูดบนหัวแมวตอนนี้
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function CatPuppetSecretPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-slate-950 text-slate-300 flex items-center justify-center text-sm font-bold">
          กำลังเข้าห้องแชทแมวสามสี... 🐱💬
        </div>
      }
    >
      <CatPuppetConsoleInner />
    </Suspense>
  );
}
