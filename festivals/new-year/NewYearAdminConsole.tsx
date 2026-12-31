'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { FestivalAdminConsoleProps, FestivalWorldOverrideMode } from '../types';
import {
  CLOUD_LIVE_SCREEN_SLOTS,
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  NEW_YEAR_API_BASE,
  NY_ADMIN_CONTROL_EVENT,
  createEmptyLiveScreens,
  parseLiveStreamSource,
  sanitizeNewYearControlState,
  type CloudLiveScreenPlacement,
  type NewYearControlState,
  type NewYearLiveScreenSlot,
  type NewYearLiveScreenSlotIndex,
  type NewYearShowOverrideMode,
} from './catalog';

const LIVE_SLOT_PLACEHOLDERS: readonly string[] = [
  'เช่น CentralWorld Countdown 2027',
  'เช่น ICONSIAM Countdown 2027',
  'เช่น Asiatique / One Bangkok Live',
  'เช่น Pattaya / Chiang Mai Live',
  'เช่น Facebook Live เวที 5',
  'เช่น Tokyo / Shibuya Live',
  'เช่น Seoul / Taipei 101 Live',
  'เช่น Sydney / Times Square Live',
];

export default function NewYearAdminConsole({
  broadcastRealtimeEvent,
  onLogSystem,
  onTriggerCatAction,
  catBusy = false,
}: FestivalAdminConsoleProps) {
  const [control, setControl] = useState<NewYearControlState>(DEFAULT_NEW_YEAR_CONTROL_STATE);
  const [concertInput, setConcertInput] = useState<string>('');
  const [midnightInput, setMidnightInput] = useState<string>('');
  const [liveDrafts, setLiveDrafts] = useState<NewYearLiveScreenSlot[]>(() =>
    createEmptyLiveScreens()
  );
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const loadControl = useCallback(async () => {
    try {
      const res = await fetch(`${NEW_YEAR_API_BASE}?kind=control`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.control) {
        const clean = sanitizeNewYearControlState(data.control);
        setControl(clean);
        setConcertInput(clean.concertYoutubeId || '');
        setMidnightInput(clean.midnightYoutubeId || '');
        setLiveDrafts(clean.liveScreens.map((s) => ({ ...s })));
      }
    } catch {
      // ignore transient network error
    }
  }, []);

  useEffect(() => {
    void loadControl();
  }, [loadControl]);

  const sendAdminPatch = useCallback(
    async (
      patch: {
        worldOverride?: FestivalWorldOverrideMode;
        showOverride?: NewYearShowOverrideMode;
        concertYoutubeId?: string;
        midnightYoutubeId?: string;
        liveScreens?: Array<{
          slot: NewYearLiveScreenSlotIndex;
          videoId: string;
          title: string;
        }>;
      },
      logLabel: string,
      syncDraftSlots?: readonly NewYearLiveScreenSlotIndex[] | 'all'
    ) => {
      setBusy(true);
      setErrorMsg('');
      try {
        const res = await fetch(NEW_YEAR_API_BASE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'admin_control', ...patch }),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok || !data?.control) {
          setErrorMsg(data?.error || 'ส่งคำสั่งปีใหม่ไม่สำเร็จ');
          return false;
        }
        const saved = sanitizeNewYearControlState(data.control);
        setControl(saved);
        setConcertInput(saved.concertYoutubeId || '');
        setMidnightInput(saved.midnightYoutubeId || '');
        if (syncDraftSlots === 'all') {
          setLiveDrafts(saved.liveScreens.map((s) => ({ ...s })));
        } else if (Array.isArray(syncDraftSlots) && syncDraftSlots.length > 0) {
          const slotSet = new Set<number>(syncDraftSlots);
          setLiveDrafts((prev) =>
            prev.map((d) => (slotSet.has(d.slot) ? { ...saved.liveScreens[d.slot] } : d))
          );
        }
        broadcastRealtimeEvent(NY_ADMIN_CONTROL_EVENT, {
          control: saved,
          sentAt: Date.now(),
        });
        onLogSystem(logLabel);
        return true;
      } catch {
        setErrorMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [broadcastRealtimeEvent, onLogSystem]
  );

  const updateLiveDraft = useCallback(
    (slot: NewYearLiveScreenSlotIndex, field: 'videoId' | 'title', value: string) => {
      setLiveDrafts((prev) =>
        prev.map((item) => (item.slot === slot ? { ...item, [field]: value } : item))
      );
    },
    []
  );

  const activeLiveCount = control.liveScreens.filter((s) => s.videoId.length > 0).length;

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="rounded-xl bg-rose-500/20 border border-rose-400/60 px-3 py-2 text-xs font-bold text-rose-200">
          ❌ {errorMsg}
        </div>
      )}

      {/* Card 1: Cloud Platform & Countdown / Fireworks Show */}
      <section className="rounded-2xl border border-amber-400/40 bg-slate-900/90 p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-amber-300">
              🎆 ลานก้อนเมฆปีใหม่ 2027 & โชว์พลุ
            </h2>
            <p className="text-[11px] text-slate-400">
              ซิงค์เรียลไทม์ทั้งเกาะทันที ไม่ต้องรีเฟรชหน้าเว็บ
            </p>
          </div>
          <span className="rounded-full bg-amber-400/15 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
            {control.worldOverride === 'force_on'
              ? '☁️ เปิดปีใหม่อยู่'
              : control.worldOverride === 'force_off'
                ? '🏔️ บังคับเกาะปกติ'
                : '🕒 Auto'}
          </span>
        </div>

        {/* Quick Calico Firework Launch */}
        {onTriggerCatAction && (
          <button
            type="button"
            disabled={catBusy}
            onClick={() =>
              void onTriggerCatAction(
                'firework_rocket',
                '🎆🚀 ยิงพลุแมวสามสีขึ้นฟ้า! (Broadcast ทุกคนเห็น)'
              )
            }
            className="w-full rounded-2xl bg-gradient-to-r from-pink-500 via-amber-400 to-pink-400 hover:brightness-105 text-slate-950 font-black py-2.5 text-xs sm:text-sm shadow-lg cursor-pointer active:scale-[0.99] disabled:opacity-50"
          >
            🐱🚀 ยิงพลุแมวสามสีขึ้นฟ้าเดี๋ยวนี้!
          </button>
        )}

        {/* World Override */}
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
                disabled={busy}
                onClick={() =>
                  void sendAdminPatch(
                    { worldOverride: opt.id },
                    `☁️ ตั้งค่าโหมดงานปีใหม่: ${opt.label}`
                  )
                }
                className={`rounded-xl border px-2 py-2 text-xs font-black cursor-pointer transition-colors ${
                  control.worldOverride === opt.id
                    ? 'bg-amber-400 text-slate-950 border-white'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Show Override */}
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-slate-300">
            🎇 ทดสอบ Countdown 00:00 และโชว์พลุ 30 นาที
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void sendAdminPatch(
                  {
                    showOverride: 'countdown_10s',
                    worldOverride:
                      control.worldOverride === 'force_off' ? 'force_on' : control.worldOverride,
                  },
                  '⏱️ เริ่มนับถอยหลังทดสอบ 10 วินาที → โชว์พลุปีใหม่ 2027!'
                )
              }
              className={`rounded-xl border px-2 py-2 text-xs font-black cursor-pointer ${
                control.showOverride === 'countdown_10s'
                  ? 'bg-rose-500 text-white border-rose-200'
                  : 'bg-slate-950 text-rose-200 border-slate-800 hover:border-rose-400'
              }`}
            >
              ⏱️ นับถอยหลัง 10 วิ
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void sendAdminPatch(
                  {
                    showOverride: 'fireworks_now',
                    worldOverride:
                      control.worldOverride === 'force_off' ? 'force_on' : control.worldOverride,
                  },
                  '🎆 เปิดโชว์พลุปีใหม่ทันที!'
                )
              }
              className={`rounded-xl border px-2 py-2 text-xs font-black cursor-pointer ${
                control.showOverride === 'fireworks_now'
                  ? 'bg-purple-500 text-white border-purple-200'
                  : 'bg-slate-950 text-purple-200 border-slate-800 hover:border-purple-400'
              }`}
            >
              🎆 ยิงพลุทันที
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void sendAdminPatch(
                  { showOverride: 'auto' },
                  '🔄 กลับไปใช้เวลานับถอยหลังจริง (+07:00)'
                )
              }
              className={`rounded-xl border px-2 py-2 text-xs font-black cursor-pointer ${
                control.showOverride === 'auto'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              🔄 เวลาจริง
            </button>
          </div>
        </div>
      </section>

      {/* Card 2: 8-Screen 2-Row Curved Left-Arc Live Countdown Manager (YouTube + Facebook) */}
      <section className="rounded-2xl border border-red-400/45 bg-slate-900/90 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-red-300 flex items-center gap-1.5">
              <span>📺</span>
              <span>ฉายวิดีโอ Live Countdown (8 จอ 2 แถว โค้งซ้ายเวที · YT + FB)</span>
            </h2>
            <p className="text-[11px] text-slate-400">
              วางลิงก์ผสมได้ทั้ง YouTube Live และ Facebook Live (เพจสาธารณะที่เปิดให้ฝังจอ) ครบ 8 จอ 2 แถว
            </p>
          </div>
          {activeLiveCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/20 border border-red-400/60 px-2.5 py-0.5 text-[10px] font-black text-red-200 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
              <span>LIVE {activeLiveCount}/8 จอ</span>
            </span>
          ) : (
            <span className="rounded-full bg-slate-800 border border-slate-700 px-2.5 py-0.5 text-[10px] font-bold text-slate-400 shrink-0">
              ปิดอยู่
            </span>
          )}
        </div>

        {(
          [
            {
              row: 1 as const,
              title: '⬆️ แถวบน (จอ 5–8 · ชั้นบนผนังโค้งซ้าย)',
              slots: CLOUD_LIVE_SCREEN_SLOTS.filter((s) => s.row === 1),
            },
            {
              row: 0 as const,
              title: '⬇️ แถวล่าง (จอ 1–4 · ระดับสายตาโค้งซ้าย)',
              slots: CLOUD_LIVE_SCREEN_SLOTS.filter((s) => s.row === 0),
            },
          ] as const
        ).map((section) => (
          <div key={section.row} className="space-y-2">
            <div className="text-[11px] font-extrabold text-sky-200/90 flex items-center justify-between">
              <span>{section.title}</span>
              <span className="text-[10px] text-slate-400">
                เปิดอยู่{' '}
                {
                  section.slots.filter(
                    (s) => (control.liveScreens[s.slot]?.videoId?.length ?? 0) > 0
                  ).length
                }
                /4 จอ
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {section.slots.map((slotMeta: CloudLiveScreenPlacement) => {
                const draft = liveDrafts[slotMeta.slot] ?? {
                  slot: slotMeta.slot,
                  provider: 'youtube' as const,
                  videoId: '',
                  title: '',
                };
                const savedSlot = control.liveScreens[slotMeta.slot] ?? {
                  slot: slotMeta.slot,
                  provider: 'youtube' as const,
                  videoId: '',
                  title: '',
                };
                const isLive = savedSlot.videoId.length > 0;
                const detectedDraft = parseLiveStreamSource(draft.videoId);
                const activeProvider = isLive
                  ? savedSlot.provider
                  : detectedDraft?.provider ?? null;

                return (
                  <div
                    key={slotMeta.slot}
                    className={`rounded-xl border p-2.5 space-y-2 ${
                      isLive
                        ? savedSlot.provider === 'facebook'
                          ? 'bg-blue-950/30 border-blue-400/55'
                          : 'bg-red-950/30 border-red-400/55'
                        : 'bg-slate-950/80 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11.5px] font-black text-amber-200 truncate">
                        {activeProvider === 'facebook' ? '📘' : '📺'} {slotMeta.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {activeProvider && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-black ${
                              activeProvider === 'facebook'
                                ? 'bg-blue-600/90 text-white'
                                : 'bg-red-600/90 text-white'
                            }`}
                          >
                            {activeProvider === 'facebook' ? 'FB' : 'YT'}
                          </span>
                        )}
                        {isLive ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-1.5 py-0.5 text-[9px] font-black text-white">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                            <span>LIVE</span>
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-400">
                            ปิดอยู่
                          </span>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      maxLength={48}
                      value={draft.title}
                      onChange={(e) => updateLiveDraft(slotMeta.slot, 'title', e.target.value)}
                      placeholder={
                        LIVE_SLOT_PLACEHOLDERS[slotMeta.slot] || 'ชื่อช่อง/เวที (ไม่บังคับ)'
                      }
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 focus:border-red-400 px-2.5 py-1.5 text-[11px] text-white outline-none"
                    />

                    <input
                      type="text"
                      value={draft.videoId}
                      onChange={(e) => updateLiveDraft(slotMeta.slot, 'videoId', e.target.value)}
                      placeholder="ลิงก์ YouTube Live / Facebook Live สาธารณะ..."
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 focus:border-red-400 px-2.5 py-1.5 text-[11px] text-white outline-none"
                    />

                    <div className="flex items-center justify-between gap-1.5">
                      <div className="font-mono text-[10px] text-slate-400 truncate min-w-0">
                        {isLive
                          ? savedSlot.provider === 'facebook'
                            ? savedSlot.videoId.replace(/^https?:\/\/(www\.)?/, '')
                            : `YT: ${savedSlot.videoId}`
                          : 'ยังไม่ใส่ลิงก์'}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={busy || !draft.videoId.trim()}
                          onClick={() =>
                            void sendAdminPatch(
                              {
                                liveScreens: [
                                  {
                                    slot: slotMeta.slot,
                                    videoId: draft.videoId.trim(),
                                    title: draft.title.trim(),
                                  },
                                ],
                              },
                              `📺 เปิดฉาย ${slotMeta.label}: ${draft.title.trim() || draft.videoId.trim()}`,
                              [slotMeta.slot]
                            )
                          }
                          className="rounded-lg bg-gradient-to-r from-red-500 to-orange-500 hover:brightness-110 text-white font-black px-2.5 py-1 text-[10.5px] cursor-pointer disabled:opacity-40"
                        >
                          🔴 ฉาย
                        </button>
                        <button
                          type="button"
                          disabled={busy || (!isLive && !draft.videoId.trim())}
                          onClick={() =>
                            void sendAdminPatch(
                              {
                                liveScreens: [{ slot: slotMeta.slot, videoId: '', title: '' }],
                              },
                              `⏹️ ปิด ${slotMeta.label} แล้ว`,
                              [slotMeta.slot]
                            )
                          }
                          className="rounded-lg bg-slate-800 hover:bg-rose-600 border border-slate-600 text-slate-100 font-black px-2 py-1 text-[10.5px] cursor-pointer disabled:opacity-40"
                        >
                          ⏹️ ปิด
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void sendAdminPatch(
                {
                  liveScreens: liveDrafts.map((d) => ({
                    slot: d.slot,
                    videoId: d.videoId.trim(),
                    title: d.title.trim(),
                  })),
                },
                '📺 บันทึกและซิงค์จอ Live ครบทั้ง 8 จอ 2 แถวแล้ว!',
                'all'
              )
            }
            className="flex-1 min-w-[180px] rounded-xl bg-gradient-to-r from-red-500 via-orange-500 to-amber-500 hover:brightness-110 text-white font-black px-3.5 py-2 text-xs cursor-pointer disabled:opacity-40 shadow"
          >
            💾 บันทึกฉายพร้อมกันทุกจอ (8 จอ)
          </button>
          <button
            type="button"
            disabled={busy || activeLiveCount === 0}
            onClick={() =>
              void sendAdminPatch(
                { liveScreens: createEmptyLiveScreens() },
                '⏹️ ปิดจอฉาย Live ทั้งหมดแล้ว',
                'all'
              )
            }
            className="rounded-xl bg-slate-800 hover:bg-rose-600 border border-slate-600 px-3.5 py-2 text-xs font-black text-white cursor-pointer disabled:opacity-40"
          >
            ⏹️ ปิดไลฟ์ทั้งหมด
          </button>
        </div>
      </section>

      {/* Card 3: Festival-Specific Concert & Midnight YouTube DJ */}
      <section className="rounded-2xl border border-pink-400/35 bg-slate-900/90 p-4 space-y-3.5">
        <div>
          <h2 className="text-sm font-black text-pink-300">🎤 ดีเจเวทีคอนเสิร์ตปีใหม่</h2>
          <p className="text-[11px] text-slate-400">
            วางลิงก์ YouTube เล่นสดเฉพาะช่วงเทศกาลปีใหม่ (เพลงเกาะปกติปรับได้ที่แท็บ เกาะปกติ)
          </p>
        </div>

        {/* Slot 1: Pre-Midnight 18:00-23:59 */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold text-amber-200">
            🕕 ช่วงเริ่มงาน / รอเคาท์ดาวน์ (18:00–23:59 น.)
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={concertInput}
              onChange={(e) => setConcertInput(e.target.value)}
              placeholder="วางลิงก์ YouTube หรือ Video ID 11 ตัว..."
              className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 px-3 py-2 text-xs text-white outline-none"
            />
            <button
              type="button"
              disabled={busy || !concertInput.trim()}
              onClick={() =>
                void sendAdminPatch(
                  { concertYoutubeId: concertInput.trim() },
                  `🎵 ตั้งเพลงคอนเสิร์ตปีใหม่ (18:00–23:59): ${concertInput.trim()}`
                )
              }
              className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-3.5 py-2 text-xs cursor-pointer disabled:opacity-40 shrink-0"
            >
              เล่นเลย
            </button>
          </div>
          {control.concertYoutubeId && (
            <div className="flex items-center justify-between text-[11px] text-amber-200">
              <span>กำลังใช้: {control.concertYoutubeId}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void sendAdminPatch(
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

        {/* Slot 2: Midnight 00:00+ */}
        <div className="space-y-1.5 pt-2 border-t border-slate-800">
          <label className="block text-[11px] font-bold text-pink-200">
            🎆 ช่วงขึ้นปีใหม่ 00:00+ (ค่าเริ่มต้น: WYqY4xiDvUY สายปาร์ตี้)
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={midnightInput}
              onChange={(e) => setMidnightInput(e.target.value)}
              placeholder="ค่าเริ่มต้น WYqY4xiDvUY (หรือวางลิงก์อื่นแทน)"
              className="flex-1 min-w-0 rounded-xl bg-slate-950 border border-slate-700 focus:border-pink-400 px-3 py-2 text-xs text-white outline-none"
            />
            <button
              type="button"
              disabled={busy || !midnightInput.trim()}
              onClick={() =>
                void sendAdminPatch(
                  { midnightYoutubeId: midnightInput.trim() },
                  `🎆 ตั้งเพลงช่วงขึ้นปีใหม่ 00:00+: ${midnightInput.trim()}`
                )
              }
              className="rounded-xl bg-pink-400 hover:bg-pink-300 text-slate-950 font-black px-3.5 py-2 text-xs cursor-pointer disabled:opacity-40 shrink-0"
            >
              บันทึก
            </button>
          </div>
          {control.midnightYoutubeId && (
            <div className="flex items-center justify-between text-[11px] text-pink-200">
              <span>กำลังใช้: {control.midnightYoutubeId}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void sendAdminPatch(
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
      </section>
    </div>
  );
}
