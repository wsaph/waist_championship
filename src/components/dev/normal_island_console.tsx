'use client';

import React, { useMemo, useState } from 'react';
import type {
  SpecialCatPuppetState,
  SpecialCatSabotageMode,
  SpecialCatScheduleOverride,
  SpecialCatTargetMode,
} from '@/lib/special_phatze_cat';
import {
  formatOfflineLastSeenTh,
  formatOnlinePeerActivityTh,
  formatOnlineRecencyTh,
  isOnlinePeerActive,
  resolveEffectiveLastSeenMs,
  sortParticipantsWithOnlineFirst,
  type OnlinePeerInfo,
} from '@/network/online_presence';

export interface DevConsoleParticipant {
  id: number;
  name: string;
  emoji?: string;
  role?: string;
  stepCount?: number;
  progressPct?: number;
  points?: number;
  statusText?: string;
  lastSeenAt?: string | null;
}

export interface NormalIslandConsoleProps {
  // Year-round Island YouTube DJ
  islandYoutubeId: string;
  djBusy: boolean;
  djError: string;
  onUpdateIslandYoutube: (nextId: string, logLabel: string) => Promise<boolean> | void;

  // Calico Cat Settings
  catState: SpecialCatPuppetState;
  isCatWindowLive: boolean;
  catBusy: boolean;
  resolvedOwner: DevConsoleParticipant | null;
  onUpdateCat: (
    patch: {
      clearSpeech?: boolean;
      targetMode?: SpecialCatTargetMode;
      targetUserId?: number | null;
      scheduleOverride?: SpecialCatScheduleOverride;
      sabotageMode?: SpecialCatSabotageMode;
      coinScatterEnabled?: boolean;
    },
    logLabel: string
  ) => Promise<boolean> | void;

  // Live Players Monitor
  participants: DevConsoleParticipant[];
  onlinePeers?: Record<number, OnlinePeerInfo>;
  lastSeenHistory?: Record<number, number>;
  nowTick?: number;
  realtimeReady?: boolean;
  onRefreshParticipants: () => Promise<void> | void;

  // Optional Road-Rage Vehicle Quick Lock
  roadRageResolvedTarget?: DevConsoleParticipant | null;
  roadRageBusy?: boolean;
  onLockRoadRageTarget?: (userId: number, name: string) => Promise<boolean> | void;
}

const ISLAND_DJ_PRESETS = [
  { label: '🎄 Christmas Piano', id: '0GJRdRBfGyA' },
  { label: '❄️ Winter Sonata', id: 'v6qtCmCNbbM' },
  { label: '💃 ปาร์ตี้ปีใหม่', id: 'WYqY4xiDvUY' },
] as const;

export function NormalIslandConsole({
  islandYoutubeId,
  djBusy,
  djError,
  onUpdateIslandYoutube,
  catState,
  isCatWindowLive,
  catBusy,
  resolvedOwner,
  onUpdateCat,
  participants,
  onlinePeers = {},
  lastSeenHistory = {},
  nowTick,
  realtimeReady = false,
  onRefreshParticipants,
  roadRageResolvedTarget = null,
  roadRageBusy = false,
  onLockRoadRageTarget,
}: NormalIslandConsoleProps) {
  const [djInput, setDjInput] = useState<string>(islandYoutubeId || '');
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [playerFilter, setPlayerFilter] = useState<'all' | 'online'>('all');

  const effectiveNow = nowTick ?? Date.now();
  const rankedPlayers = useMemo(
    () => sortParticipantsWithOnlineFirst(participants, onlinePeers, effectiveNow),
    [participants, onlinePeers, effectiveNow]
  );
  const onlineCount = useMemo(
    () => rankedPlayers.filter((entry) => entry.online !== null).length,
    [rankedPlayers]
  );
  const visiblePlayers = useMemo(
    () =>
      playerFilter === 'online'
        ? rankedPlayers.filter((entry) => entry.online !== null)
        : rankedPlayers,
    [rankedPlayers, playerFilter]
  );

  const targetSelectValue =
    catState.targetMode === 'user' && catState.targetUserId
      ? `user:${catState.targetUserId}`
      : catState.targetMode;

  const handleTargetChange = (val: string) => {
    if (val === 'auto') {
      void onUpdateCat(
        { targetMode: 'auto', targetUserId: null },
        '🎯 เปลี่ยนเป้าหมายแมว: อัตโนมัติ (Phat)'
      );
    } else if (val === 'rank1') {
      void onUpdateCat(
        { targetMode: 'rank1', targetUserId: null },
        '👑 เปลี่ยนเป้าหมายแมว: อันดับ #1 เสมอ'
      );
    } else if (val.startsWith('user:')) {
      const uid = Number(val.slice(5));
      if (uid > 0) {
        const pl = participants.find((p) => p.id === uid);
        void onUpdateCat(
          { targetMode: 'user', targetUserId: uid },
          `🎯 เปลี่ยนเป้าหมายแมว: ${pl?.name || uid}`
        );
      }
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshParticipants();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Card 1: Year-Round Island YouTube DJ */}
      <section className="rounded-2xl border border-sky-400/35 bg-slate-900/90 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-sky-300">🎵 ดีเจเพลงเกาะปกติ (YouTube)</h2>
            <p className="text-[11px] text-slate-400">
              วางลิงก์ YouTube หรือ Video ID เล่นสดทั้งเกาะได้ตลอดทั้งปี
            </p>
          </div>
          {islandYoutubeId && (
            <span className="rounded-full bg-sky-500/20 border border-sky-400/50 px-2.5 py-0.5 text-[10px] font-mono font-bold text-sky-200 shrink-0">
              ▶ {islandYoutubeId}
            </span>
          )}
        </div>

        {djError && (
          <div className="rounded-xl bg-rose-500/20 border border-rose-400/60 px-3 py-2 text-xs font-bold text-rose-200">
            ❌ {djError}
          </div>
        )}

        <div className="flex gap-1.5">
          <input
            type="text"
            value={djInput}
            onChange={(e) => setDjInput(e.target.value)}
            placeholder="วางลิงก์ YouTube หรือ Video ID 11 ตัว..."
            className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 px-3 py-2 text-xs text-white outline-none"
          />
          <button
            type="button"
            disabled={djBusy || !djInput.trim()}
            onClick={() =>
              void onUpdateIslandYoutube(
                djInput.trim(),
                `🏝️ เปลี่ยนเพลงเกาะปกติทั้งเกาะ (${djInput.trim()})`
              )
            }
            className="rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black px-3.5 py-2 text-xs cursor-pointer disabled:opacity-40 shrink-0"
          >
            เปิดเลย
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {ISLAND_DJ_PRESETS.map((pr) => (
              <button
                key={pr.id}
                type="button"
                disabled={djBusy}
                onClick={() => {
                  setDjInput(pr.id);
                  void onUpdateIslandYoutube(pr.id, `🏝️ เปิดเพลงเกาะ: ${pr.label} (${pr.id})`);
                }}
                className={`rounded-full border px-2.5 py-1 text-[10.5px] font-bold cursor-pointer transition-colors ${
                  islandYoutubeId === pr.id
                    ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                    : 'bg-slate-800 hover:bg-sky-500/20 border-slate-700 text-slate-200'
                }`}
              >
                {pr.label}
              </button>
            ))}
          </div>
          {islandYoutubeId && (
            <button
              type="button"
              disabled={djBusy}
              onClick={() => {
                setDjInput('');
                void onUpdateIslandYoutube('', '↩️ รีเซ็ตเพลงเกาะปกติกลับค่าเริ่มต้น');
              }}
              className="text-[11px] underline text-slate-400 hover:text-white cursor-pointer"
            >
              รีเซ็ตค่าเริ่มต้น
            </button>
          )}
        </div>
      </section>

      {/* Card 2: Calico Cat Settings */}
      <section className="rounded-2xl border border-pink-400/35 bg-slate-900/90 p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black text-pink-300">🐱 ตั้งค่าแมวสามสีพิเศษ</h2>
          <button
            type="button"
            disabled={catBusy}
            onClick={() => void onUpdateCat({ clearSpeech: true }, '🧹 ล้างฟองคำพูดบนหัวแมว')}
            className="rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-300 cursor-pointer disabled:opacity-50"
          >
            🧹 ล้างฟองคำพูด
          </button>
        </div>

        {/* Cat On/Off */}
        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5">
          <div>
            <div className="text-xs font-bold text-slate-100">ปล่อยแมวป่วนบนเกาะ</div>
            <div className="text-[11px] text-slate-400">
              {isCatWindowLive ? 'กำลังแสดงตัวอยู่ตอนนี้' : 'เก็บแมวพักชั่วคราว (เล่นปกติ)'}
            </div>
          </div>
          <button
            type="button"
            disabled={catBusy}
            onClick={() =>
              void onUpdateCat(
                { scheduleOverride: isCatWindowLive ? 'force_off' : 'force_on' },
                isCatWindowLive ? '⛔ ปิดแมวสามสี (กลับไปเล่นปกติ)' : '🟢 เปิดแมวสามสีออกป่วนแล้ว!'
              )
            }
            className={`rounded-full px-3.5 py-1.5 text-xs font-black cursor-pointer transition-colors disabled:opacity-50 ${
              isCatWindowLive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-200'
            }`}
          >
            {isCatWindowLive ? 'เปิดอยู่' : 'ปิดอยู่'}
          </button>
        </div>

        {/* Stealth Coin Scatter */}
        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5">
          <div>
            <div className="text-xs font-bold text-slate-100">🪙 แอบโปรยเหรียญเจ้าของอัตโนมัติ</div>
            <div className="text-[11px] text-slate-400">
              เดินทีแอบโยน 1 เหรียญให้คนอื่นเก็บเนียนๆ
            </div>
          </div>
          <button
            type="button"
            disabled={catBusy}
            onClick={() =>
              void onUpdateCat(
                { coinScatterEnabled: !catState.coinScatterEnabled },
                catState.coinScatterEnabled
                  ? '😴 ปิดโหมดแอบโปรยเหรียญ'
                  : '🪙 เปิดโหมดแอบโปรยเหรียญ'
              )
            }
            className={`rounded-full px-3.5 py-1.5 text-xs font-black cursor-pointer transition-colors disabled:opacity-50 ${
              catState.coinScatterEnabled
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-700 text-slate-200'
            }`}
          >
            {catState.coinScatterEnabled ? 'เปิดอยู่' : 'ปิดอยู่'}
          </button>
        </div>

        {/* Coin Sabotage Mode */}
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
                disabled={catBusy}
                onClick={() =>
                  void onUpdateCat(
                    { sabotageMode: opt.id },
                    `💰 โหมดขวางเหรียญ: ${opt.label}`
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

        {/* Target Selector */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-300">
            🎯 เป้าหมายที่แมวเกาะติด
          </label>
          <select
            value={targetSelectValue}
            disabled={catBusy}
            onChange={(e) => handleTargetChange(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white outline-none focus:border-pink-400"
          >
            <option value="auto">🎯 อัตโนมัติ (ชื่อ Phat / phatze)</option>
            <option value="rank1">👑 เกาะแชมป์อันดับ #1 เสมอ</option>
            {participants.map((p, idx) => {
              const isOnline = isOnlinePeerActive(onlinePeers[p.id], effectiveNow);
              return (
                <option key={p.id} value={`user:${p.id}`}>
                  {isOnline ? '🟢 ' : ''}👤 #{idx + 1} {p.emoji || '🐾'} {p.name}
                  {isOnline ? ' (ออนไลน์)' : ''}
                </option>
              );
            })}
          </select>
        </div>
      </section>

      {/* Card 3: Live Players Monitor */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-emerald-300">
                👥 รายชื่อผู้เล่นสด ({participants.length})
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-black ${
                  onlineCount > 0
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-slate-800/90 border-slate-700 text-slate-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    onlineCount > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                  }`}
                />
                <span>
                  ออนไลน์ {onlineCount} / {participants.length}
                </span>
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              เรียงคนออนไลน์อยู่บนสุดอัตโนมัติ · เช็กสถานะสดและกดล็อกเป้าหมายแมวได้ใน 1 คลิก
            </p>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            title="อัปเดตข้อมูลผู้เล่นและส่งสัญญาณเช็กคนออนไลน์ทันที"
            className="rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-200 cursor-pointer disabled:opacity-50 shrink-0"
          >
            {refreshing ? 'กำลังเช็ก...' : '🔄 รีเฟรช'}
          </button>
        </div>

        {/* Filter Pills + Realtime Transport Hint */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlayerFilter('all')}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                playerFilter === 'all'
                  ? 'bg-slate-100 text-slate-950 border-white'
                  : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              ทั้งหมด ({participants.length})
            </button>
            <button
              type="button"
              onClick={() => setPlayerFilter('online')}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors flex items-center gap-1 ${
                playerFilter === 'online'
                  ? 'bg-emerald-400 text-slate-950 border-emerald-200'
                  : 'bg-slate-950 hover:bg-emerald-500/15 border-slate-700 text-emerald-300'
              }`}
            >
              <span>🟢</span>
              <span>ออนไลน์ตอนนี้ ({onlineCount})</span>
            </button>
          </div>
          <span className="text-[10px] text-slate-500">
            {realtimeReady ? '⚡ Realtime สด' : '🖥️ Local Tab'}
          </span>
        </div>

        {participants.length === 0 ? (
          <div className="text-xs text-slate-500 text-center py-4">ยังไม่มีข้อมูลผู้เล่น</div>
        ) : visiblePlayers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 px-3 py-5 text-center space-y-1">
            <div className="text-xs font-bold text-slate-300">
              ยังไม่มีผู้เล่นที่ล็อกอินเปิดหน้าเกาะอยู่ตอนนี้
            </div>
            <p className="text-[11px] text-slate-500">
              เมื่อมีคนเปิดหน้าเกาะและล็อกอินตัวละคร สถานะ 🟢 ออนไลน์ จะเด้งขึ้นอัตโนมัติทันที
            </p>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-80 overflow-y-auto pr-0.5">
            {visiblePlayers.map(({ participant: p, rank, online }) => {
              const isCurrentTarget = resolvedOwner?.id === p.id;
              const isCurrentVehicleTarget = roadRageResolvedTarget?.id === p.id;
              const activity = online ? formatOnlinePeerActivityTh(online) : null;
              const recency = online ? formatOnlineRecencyTh(online.lastSeenAt, effectiveNow) : null;
              const lastSeenMs = resolveEffectiveLastSeenMs(
                p.lastSeenAt,
                online,
                lastSeenHistory[p.id]
              );
              const offlineLastSeen = !online
                ? formatOfflineLastSeenTh(lastSeenMs, effectiveNow)
                : null;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                    isCurrentTarget
                      ? 'bg-pink-500/15 border-pink-400/60'
                      : online
                        ? 'bg-emerald-500/[0.07] border-emerald-400/45'
                        : 'bg-slate-950/70 border-slate-800/90 opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-100">
                      <span className="text-slate-500 font-mono text-[10px]">#{rank}</span>
                      <span className="relative inline-flex items-center">
                        <span>{p.emoji || '🐾'}</span>
                        {online && (
                          <span
                            className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-slate-950"
                            title="กำลังออนไลน์อยู่"
                          />
                        )}
                      </span>
                      <span className="truncate">{p.name}</span>
                      {online ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 px-1.5 py-0.5 text-[9.5px] font-black shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span>ออนไลน์</span>
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-800/90 text-slate-400 px-1.5 py-0.5 text-[9.5px] font-bold shrink-0">
                          ออฟไลน์
                        </span>
                      )}
                      {isCurrentTarget && (
                        <span className="rounded-full bg-pink-500/30 text-pink-200 px-1.5 py-0.5 text-[9.5px] font-black shrink-0">
                          🐱 เป้าหมาย
                        </span>
                      )}
                      {isCurrentVehicleTarget && (
                        <span className="rounded-full bg-orange-500/30 text-orange-200 px-1.5 py-0.5 text-[9.5px] font-black shrink-0">
                          🚗 บนรถซิ่ง
                        </span>
                      )}
                    </div>

                    {online && activity ? (
                      <div className="text-[10.5px] text-emerald-200/90 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="font-bold">
                          {activity.icon} {activity.label}
                        </span>
                        {recency && <span className="text-slate-400">· {recency}</span>}
                      </div>
                    ) : (
                      offlineLastSeen && (
                        <div
                          className="text-[10.5px] text-slate-400/90 flex items-center gap-1 mt-0.5"
                          title={
                            offlineLastSeen.exactTimeTh
                              ? `ออนไลน์ล่าสุด: ${offlineLastSeen.exactTimeTh}`
                              : 'จะเริ่มบันทึกเมื่อผู้เล่นเปิดหน้าเกาะครั้งถัดไป'
                          }
                        >
                          <span>🕒</span>
                          <span>
                            {offlineLastSeen.exactTimeTh
                              ? `ออนไลน์ล่าสุด ${offlineLastSeen.shortLabel}`
                              : offlineLastSeen.shortLabel}
                          </span>
                        </div>
                      )
                    )}

                    <div className="text-[10.5px] text-slate-400 flex items-center gap-2 mt-0.5">
                      <span>👟 {Number(p.stepCount ?? 0).toLocaleString()} ก้าว</span>
                      <span>💰 {Number(p.points ?? 0).toLocaleString()}</span>
                      {p.statusText && (
                        <span className="truncate text-amber-200/80 max-w-[140px]">
                          💬 {p.statusText}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onLockRoadRageTarget && (
                      <button
                        type="button"
                        disabled={roadRageBusy || isCurrentVehicleTarget}
                        onClick={() => void onLockRoadRageTarget(p.id, p.name)}
                        title="ให้เฮียซิ่งหัวร้อนไปรับผู้เล่นคนนี้ขึ้นรถ"
                        className={`rounded-full border px-2 py-1 text-[10.5px] font-bold shrink-0 cursor-pointer transition-colors ${
                          isCurrentVehicleTarget
                            ? 'bg-orange-500/20 border-orange-400/50 text-orange-200 cursor-default'
                            : 'bg-slate-800 hover:bg-orange-500/25 border-slate-700 hover:border-orange-400 text-slate-200'
                        }`}
                      >
                        {isCurrentVehicleTarget ? '🚗 บนรถ' : '🚗 เกาะรถ'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={catBusy || isCurrentTarget}
                      onClick={() =>
                        void onUpdateCat(
                          { targetMode: 'user', targetUserId: p.id },
                          `🎯 ล็อกเป้าหมายแมวไปที่ ${p.name}`
                        )
                      }
                      className={`rounded-full border px-2.5 py-1 text-[10.5px] font-bold shrink-0 cursor-pointer transition-colors ${
                        isCurrentTarget
                          ? 'bg-pink-500/20 border-pink-400/50 text-pink-200 cursor-default'
                          : 'bg-slate-800 hover:bg-pink-500/25 border-slate-700 hover:border-pink-400 text-slate-200'
                      }`}
                    >
                      {isCurrentTarget ? 'กำลังเกาะ' : '🎯 ล็อกเป้า'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
