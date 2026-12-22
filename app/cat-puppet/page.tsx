'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArenaRealtimeSync } from '@/network/realtime_sync';
import {
  DEFAULT_SPECIAL_CAT_PUPPET_STATE,
  PHATZE_CAT_REALTIME_EVENT,
  PHATZE_PUPPET_QUICK_PRESETS,
  isPhatzeSpecialCatWindowActive,
  resolvePhatzeSpecialCatOwner,
  type SpecialCatForcedAction,
  type SpecialCatPuppetState,
  type SpecialCatSabotageMode,
  type SpecialCatScheduleOverride,
  type SpecialCatTargetMode,
} from '@/lib/special_phatze_cat';

interface SimpleParticipant {
  id: number;
  name: string;
  emoji?: string;
  role?: string;
  stepCount?: number;
  progressPct?: number;
}

interface SentLogEntry {
  at: string;
  label: string;
}

function CatPuppetConsoleInner() {
  const searchParams = useSearchParams();
  const initialKey = searchParams.get('key') || '';
  const initialSay = searchParams.get('say') || '';

  const [secretKey, setSecretKey] = useState(initialKey);
  const [unlocked, setUnlocked] = useState(Boolean(initialKey));
  const [authError, setAuthError] = useState('');

  const [catState, setCatState] = useState<SpecialCatPuppetState>(DEFAULT_SPECIAL_CAT_PUPPET_STATE);
  const [participants, setParticipants] = useState<SimpleParticipant[]>([]);
  const [speechInput, setSpeechInput] = useState(initialSay);
  const [durationSec, setDurationSec] = useState<number>(12);
  const [speakAloud, setSpeakAloud] = useState<boolean>(false);

  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [realtimeReady, setRealtimeReady] = useState(false);
  const [sentHistory, setSentHistory] = useState<SentLogEntry[]>([]);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const syncRef = useRef<ArenaRealtimeSync | null>(null);
  const clientIdRef = useRef<string>(
    `puppet-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`
  );
  const quickSayFiredRef = useRef(false);

  // Tick clock once per second for live countdown readout
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Connect lightweight Realtime Sync for instant <200ms prank broadcast to waist-arena-live
  useEffect(() => {
    const sync = new ArenaRealtimeSync({
      channelName: 'waist-arena-live',
      localChannelName: 'waist-arena-local-sync',
      clientInstanceId: clientIdRef.current,
      events: [PHATZE_CAT_REALTIME_EVENT],
      onEvent: (ev, payload) => {
        if (ev === PHATZE_CAT_REALTIME_EVENT && payload.state) {
          setCatState(payload.state as SpecialCatPuppetState);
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
      const [catRes, weightsRes] = await Promise.all([
        fetch('/api/special-cat', { cache: 'no-store' }),
        fetch('/api/weights', { cache: 'no-store' }),
      ]);
      if (catRes.ok) {
        const d = await catRes.json();
        if (d?.state) setCatState(d.state);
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
      logLabel: string
    ) => {
      if (!secretKey.trim()) {
        setAuthError('กรุณาใส่รหัสลับก่อน');
        setUnlocked(false);
        return false;
      }
      setSending(true);
      setAuthError('');
      setStatusMsg('');
      try {
        const res = await fetch('/api/special-cat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: secretKey.trim(), ...patch }),
        });
        const data = await res.json();
        if (res.status === 401) {
          setAuthError(data?.error || 'รหัสลับไม่ถูกต้อง');
          setUnlocked(false);
          return false;
        }
        if (!res.ok || !data?.ok) {
          setStatusMsg(`❌ ${data?.error || 'ส่งคำสั่งไม่สำเร็จ'}`);
          return false;
        }
        const savedState: SpecialCatPuppetState = data.state;
        setCatState(savedState);
        setUnlocked(true);

        // Broadcast instantly to all live tabs & Supabase Realtime peers!
        syncRef.current?.broadcast(PHATZE_CAT_REALTIME_EVENT, {
          state: savedState,
          sentAt: Date.now(),
        });

        const nowLabel = new Date().toLocaleTimeString('th-TH', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setSentHistory((prev) => [{ at: nowLabel, label: logLabel }, ...prev.slice(0, 9)]);
        setStatusMsg(`✅ ส่งสำเร็จ (${logLabel})`);
        return true;
      } catch {
        setStatusMsg('❌ เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ');
        return false;
      } finally {
        setSending(false);
      }
    },
    [secretKey]
  );

  // Auto-fire once if opened via quick URL `/cat-puppet?key=...&say=...`
  useEffect(() => {
    if (initialKey && initialSay && !quickSayFiredRef.current) {
      quickSayFiredRef.current = true;
      void sendCommand(
        { speechText: initialSay, durationSec: 12, speakAloud: false },
        `Quick URL: "${initialSay}"`
      );
    }
  }, [initialKey, initialSay, sendCommand]);

  const resolvedOwner = useMemo(
    () => resolvePhatzeSpecialCatOwner(participants, participants, catState),
    [participants, catState]
  );

  const isWindowLive = isPhatzeSpecialCatWindowActive(nowTick, {
    scheduleOverride: catState.scheduleOverride,
  });

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretKey.trim()) return;
    await sendCommand({}, 'ปลดล็อกคอนโซลลับ');
  };

  const handleSpeakSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = speechInput.trim();
    if (!text) return;
    const ok = await sendCommand(
      { speechText: text, durationSec, speakAloud },
      `พูด: "${text}"`
    );
    if (ok) setSpeechInput('');
  };

  if (!unlocked) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlockSubmit}
          className="w-full max-w-sm rounded-3xl border-2 border-pink-400/70 bg-slate-900 p-6 shadow-2xl space-y-4"
        >
          <div className="flex flex-col items-center text-center gap-2">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-pink-500/30 to-amber-400/30 border-2 border-pink-400 flex items-center justify-center text-4xl shadow-lg">
              🐱🌸
            </div>
            <h1 className="text-xl font-black text-pink-300">🎙️ คอนโซลลับสั่งแมวพูด</h1>
            <p className="text-xs text-slate-400">
              ใส่รหัสลับเพื่อควบคุมแมวสามสีพิเศษของ Phat แบบเรียลไทม์
            </p>
          </div>
          <input
            type="password"
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            placeholder="กรอกรหัสลับ (Secret Key)"
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white outline-none focus:border-pink-400"
            autoFocus
          />
          {authError && <div className="text-xs font-bold text-rose-400">{authError}</div>}
          <button
            type="submit"
            disabled={sending}
            className="w-full rounded-xl bg-pink-500 hover:bg-pink-400 text-white font-black py-2.5 text-sm cursor-pointer disabled:opacity-50"
          >
            {sending ? 'กำลังตรวจสอบ...' : 'ปลดล็อกคอนโซลแกล้ง 🐱🔥'}
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100 p-3 sm:p-6">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Header Card */}
        <div className="rounded-3xl border-2 border-pink-400/60 bg-slate-900/90 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-pink-500/30 to-amber-400/30 border-2 border-pink-400 flex items-center justify-center text-3xl shrink-0">
              🐱🌸
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-pink-300">
                🎙️ คอนโซลลับสั่งแมวสามสีพูดแกล้ง
              </h1>
              <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2 mt-0.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${
                    isWindowLive
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                  }`}
                >
                  {isWindowLive ? '🟢 แมวกำลังออกป่วนบนเกาะตอนนี้!' : '⛔ พักแมวชั่วคราว (Force OFF)'}
                </span>
                <span className="text-[11px] text-slate-400">
                  {realtimeReady ? '⚡ Realtime เชื่อมต่อแล้ว' : '📡 Local/DB Mode'}
                </span>
              </div>
            </div>
          </div>

          <div className="text-right text-xs">
            <div className="text-slate-400">เป้าหมายที่เกาะติดอยู่:</div>
            <div className="font-black text-amber-300 text-sm">
              {resolvedOwner
                ? `${resolvedOwner.emoji || '🤍'} ${resolvedOwner.name} (#${
                    participants.findIndex((p) => p.id === resolvedOwner.id) + 1 || '?'
                  })`
                : 'ยังไม่พบชื่อเป้าหมาย (เลือกด้านล่างได้)'}
            </div>
          </div>
        </div>

        {/* 1. Custom Live Speech Composer */}
        <section className="rounded-3xl border border-slate-700/80 bg-slate-900/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-amber-300">💬 พิมพ์คำพูดให้แมวพูดสดทันที</h2>
            <span className="text-[11px] text-slate-400">{speechInput.length}/140</span>
          </div>

          <form onSubmit={handleSpeakSubmit} className="space-y-2.5">
            <textarea
              rows={2}
              maxLength={140}
              value={speechInput}
              onChange={(e) => setSpeechInput(e.target.value)}
              placeholder="พิมพ์ประโยคแกล้ง เช่น Phat แอบกินชานมอีกแล้วใช่ไหม เรารู้นะ!! 👀🧋"
              className="w-full rounded-2xl bg-slate-950 border-2 border-slate-700 focus:border-pink-400 px-3.5 py-2.5 text-sm text-white outline-none resize-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={speakAloud}
                    onChange={(e) => setSpeakAloud(e.target.checked)}
                    className="accent-pink-500 w-4 h-4"
                  />
                  <span>🔊 อ่านออกเสียงภาษาไทยด้วย (TTS)</span>
                </label>
                <label className="flex items-center gap-1.5 text-slate-300">
                  <span>ค้างไว้:</span>
                  <select
                    value={durationSec}
                    onChange={(e) => setDurationSec(Number(e.target.value))}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white"
                  >
                    <option value={8}>8 วิ</option>
                    <option value={12}>12 วิ</option>
                    <option value={20}>20 วิ</option>
                  </select>
                </label>
              </div>

              <button
                type="submit"
                disabled={sending || !speechInput.trim()}
                className="rounded-xl bg-gradient-to-r from-pink-500 to-amber-500 hover:opacity-95 text-slate-950 font-black px-5 py-2 text-sm shadow-lg cursor-pointer disabled:opacity-40"
              >
                🎙️ ส่งให้แมวพูดเลย!
              </button>
            </div>
          </form>

          {/* Quick-Prank Presets */}
          <div className="pt-2 border-t border-slate-800">
            <div className="text-[11px] font-bold text-slate-400 mb-2">
              ⚡ ปุ่มคำพูดแกล้งสำเร็จรูป (กดแล้วแมวพูดทันที!):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PHATZE_PUPPET_QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={sending}
                  onClick={() =>
                    void sendCommand(
                      {
                        speechText: preset.text,
                        durationSec,
                        speakAloud,
                        ...(preset.action ? { forcedAction: preset.action } : {}),
                      },
                      `Preset: ${preset.label}`
                    )
                  }
                  className="rounded-full bg-slate-800 hover:bg-pink-500/25 border border-slate-700 hover:border-pink-400 px-3 py-1.5 text-xs font-bold text-slate-100 cursor-pointer transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 2. Remote Pose & Action Triggers */}
        <section className="rounded-3xl border border-slate-700/80 bg-slate-900/80 p-4 space-y-2.5">
          <h2 className="text-sm font-black text-cyan-300">🕹️ รีโมตสั่งท่ากวนตีนเดี๋ยวนี้</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                { act: 'butt', label: '🍑 หันก้นใส่กล้อง!', cls: 'bg-rose-500/20 border-rose-400/60 text-rose-200' },
                { act: 'sabotage', label: '💰 ตะโกนห้ามเก็บเหรียญ!', cls: 'bg-amber-500/20 border-amber-400/60 text-amber-200' },
                { act: 'provoke', label: '🥊 ชูอุ้งเท้าหาเรื่อง!', cls: 'bg-orange-500/20 border-orange-400/60 text-orange-200' },
                { act: 'refuse', label: '🛋️ ล้มนอนอืดไม่เข้าลู่', cls: 'bg-purple-500/20 border-purple-400/60 text-purple-200' },
                { act: 'vanish', label: '💨 ปาควันหายตัวหนี!', cls: 'bg-slate-700/40 border-slate-500/60 text-slate-200' },
                { act: 'return', label: '🐾 โผล่กลับมาหาเจ้าของ', cls: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.act}
                type="button"
                disabled={sending}
                onClick={() => void sendCommand({ forcedAction: btn.act }, `สั่งท่า: ${btn.label}`)}
                className={`rounded-2xl border px-3 py-2.5 text-xs font-black cursor-pointer hover:brightness-125 transition-all ${btn.cls}`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </section>

        {/* 3. Sabotage Mode, Schedule Override & Target Player */}
        <section className="rounded-3xl border border-slate-700/80 bg-slate-900/80 p-4 space-y-4">
          <h2 className="text-sm font-black text-pink-300">⚙️ ตั้งค่าโหมดขัดขวาง / เปิด-ปิดแมว / ตัวเป้าหมาย</h2>

          {/* Coin Sabotage Intensity */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-300">
              💰 ระดับการขัดขวางกิจกรรมหาเหรียญ (&quot;จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!!&quot;):
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'playful', label: '😈 แกล้งขวาง 2 ที (แนะนำ)' },
                  { id: 'strict', label: '🔒 ขวางแข็ง 100%!' },
                  { id: 'off', label: '😴 ปิดการขวาง' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={sending}
                  onClick={() =>
                    void sendCommand({ sabotageMode: opt.id }, `โหมดขวางเหรียญ: ${opt.label}`)
                  }
                  className={`rounded-xl border px-2.5 py-2 text-xs font-extrabold cursor-pointer ${
                    catState.sabotageMode === opt.id
                      ? 'bg-pink-500 text-white border-pink-300'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Stealth Coin Scatter Toggle */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-300">
              🪙 โหมดแอบโปรยเหรียญเจ้าของ (เดินทีแมวแอบโยน 1 เหรียญเนียนๆ ให้คนอื่นเก็บได้):
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={() =>
                  void sendCommand({ coinScatterEnabled: true }, 'โหมดแอบโปรยเหรียญ: เปิด ON')
                }
                className={`rounded-xl border px-2.5 py-2 text-xs font-extrabold cursor-pointer ${
                  catState.coinScatterEnabled
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                🪙 เปิดโปรยเหรียญเนียนๆ (-1 💰/ครั้ง)
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() =>
                  void sendCommand({ coinScatterEnabled: false }, 'โหมดแอบโปรยเหรียญ: ปิด OFF')
                }
                className={`rounded-xl border px-2.5 py-2 text-xs font-extrabold cursor-pointer ${
                  !catState.coinScatterEnabled
                    ? 'bg-slate-600 text-white border-slate-400'
                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                😴 ปิดการโปรยเหรียญ
              </button>
            </div>
          </div>

          {/* Schedule Override */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-300 flex flex-wrap justify-between gap-1">
              <span>⚡ สถานะการปล่อยแมวอ้วน (เริ่มทันทีจนกว่าจะสั่งหยุด):</span>
              <span className="text-emerald-300 font-mono">
                {isWindowLive ? 'ACTIVE NOW' : 'STOPPED'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'force_on', label: '🟢 เปิดใช้งานอยู่ (ปล่อยแมวป่วน!)' },
                  { id: 'force_off', label: '⛔ สั่งหยุด / เก็บแมวชั่วคราว' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={sending}
                  onClick={() =>
                    void sendCommand({ scheduleOverride: opt.id }, `สถานะแมว: ${opt.label}`)
                  }
                  className={`rounded-xl border px-2.5 py-2 text-xs font-extrabold cursor-pointer ${
                    (catState.scheduleOverride === opt.id ||
                      (opt.id === 'force_on' && catState.scheduleOverride === 'schedule'))
                      ? opt.id === 'force_on'
                        ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                        : 'bg-rose-500 text-white border-rose-300'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Target Selector */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-300">🎯 เลือกตัวละครที่แมวสามสีจะไปเกาะติด:</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={() =>
                  void sendCommand({ targetMode: 'auto', targetUserId: null }, 'เป้าหมาย: อัตโนมัติ (Phat)')
                }
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  catState.targetMode === 'auto'
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : 'bg-slate-950 text-slate-300 border-slate-700'
                }`}
              >
                🎯 อัตโนมัติ (ชื่อ Phat)
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() =>
                  void sendCommand({ targetMode: 'rank1', targetUserId: null }, 'เป้าหมาย: แชมป์อันดับ #1')
                }
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  catState.targetMode === 'rank1'
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : 'bg-slate-950 text-slate-300 border-slate-700'
                }`}
              >
                👑 เกาะอันดับ #1 เสมอ
              </button>

              {participants.length > 0 && (
                <select
                  value={catState.targetMode === 'user' && catState.targetUserId ? String(catState.targetUserId) : ''}
                  onChange={(e) => {
                    const uid = Number(e.target.value);
                    if (uid > 0) {
                      const pl = participants.find((p) => p.id === uid);
                      void sendCommand(
                        { targetMode: 'user', targetUserId: uid },
                        `เป้าหมาย: ${pl?.name || uid}`
                      );
                    }
                  }}
                  className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white"
                >
                  <option value="">👤 หรือเลือกผู้เล่นเจาะจง...</option>
                  {participants.map((p, idx) => (
                    <option key={p.id} value={String(p.id)}>
                      #{idx + 1} {p.emoji || '🐾'} {p.name} ({Math.round(p.progressPct ?? 0)}%)
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </section>

        {/* Status & Recent History */}
        {(statusMsg || sentHistory.length > 0) && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs space-y-1.5">
            {statusMsg && <div className="font-bold text-emerald-300">{statusMsg}</div>}
            {sentHistory.length > 0 && (
              <div className="space-y-1 text-slate-400">
                <div className="font-bold text-slate-300">ประวัติคำสั่งล่าสุด:</div>
                {sentHistory.map((item, idx) => (
                  <div key={`${item.at}-${idx}`} className="font-mono text-[11px]">
                    [{item.at}] {item.label}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}

export default function CatPuppetSecretPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm font-bold">
          กำลังโหลดคอนโซลลับแมวสามสี... 🐱🎙️
        </div>
      }
    >
      <CatPuppetConsoleInner />
    </Suspense>
  );
}
