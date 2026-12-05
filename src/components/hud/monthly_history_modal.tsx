'use client';

import React, { useEffect, useState } from 'react';
import {
  formatThaiMonthFull,
  getBangkokMonthCountdown,
  type AllTimeStepLeader,
  type MonthlySeasonHistoryItem,
} from '@/lib/monthly_season_helpers';

export interface MonthlyHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MonthlyHistoryModal({ isOpen, onClose }: MonthlyHistoryModalProps) {
  const [tab, setTab] = useState<'monthly' | 'all_time'>('monthly');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [months, setMonths] = useState<MonthlySeasonHistoryItem[]>([]);
  const [allTimeLeaders, setAllTimeLeaders] = useState<AllTimeStepLeader[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    fetch('/api/seasons?includeHistory=1', { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'โหลดประวัติรายเดือนไม่สำเร็จ');
        if (cancelled) return;
        setMonths(Array.isArray(data.monthlyHistory) ? data.monthlyHistory : []);
        setAllTimeLeaders(Array.isArray(data.allTimeLeaders) ? data.allTimeLeaders : []);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const countdown = getBangkokMonthCountdown();

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="rpg-panel rounded-2xl max-w-lg w-full max-h-[88dvh] flex flex-col p-4 sm:p-5 relative shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 w-8 h-8 bg-rose-600 hover:bg-rose-500 text-white rounded-lg flex items-center justify-center font-bold cursor-pointer transition"
          aria-label="ปิดทำเนียบสถิติรายเดือน"
        >
          ✕
        </button>

        <div className="flex items-center gap-2.5 mb-2.5 pr-9 shrink-0">
          <span className="text-3xl">🏅</span>
          <div className="min-w-0">
            <h3 className="font-[family-name:var(--font-kanit)] text-lg sm:text-xl font-extrabold text-amber-300 leading-tight">
              ทำเนียบแชมป์ Step Challenge รายเดือน
            </h3>
            <p className="text-[11px] text-amber-100/80 font-medium">
              รีเซ็ตยอดก้าวอัตโนมัติทุกวันที่ 1 เวลา 00:00 น. (เวลาไทย) • รอบถัดไป {countdown.nextResetThaiLabel}
            </p>
          </div>
        </div>

        <div className="bg-emerald-950/75 border border-emerald-400/40 rounded-xl px-3 py-2 text-[11px] text-emerald-100/90 font-semibold mb-3 shrink-0">
          🔄 ทุกต้นเดือนทุกคนเริ่มต้นใหม่ที่ 0 ก้าวเท่ากัน โดยประวัติรายเดือน ยอดสะสมตลอดกาล และภารกิจน้ำหนักยังคงถูกเก็บไว้ครบถ้วน
        </div>

        <div className="grid grid-cols-2 gap-2 mb-3 shrink-0">
          <button
            type="button"
            onClick={() => setTab('monthly')}
            className={`py-2 px-3 rounded-xl font-[family-name:var(--font-kanit)] font-extrabold text-xs border-2 cursor-pointer transition ${
              tab === 'monthly'
                ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-md'
                : 'bg-slate-900/90 text-amber-200/80 border-slate-700 hover:border-amber-400/60'
            }`}
          >
            📅 สถิติแยกตามเดือน ({months.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('all_time')}
            className={`py-2 px-3 rounded-xl font-[family-name:var(--font-kanit)] font-extrabold text-xs border-2 cursor-pointer transition ${
              tab === 'all_time'
                ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-md'
                : 'bg-slate-900/90 text-amber-200/80 border-slate-700 hover:border-amber-400/60'
            }`}
          >
            👑 สะสมตลอดกาล (All-Time)
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
          {loading ? (
            <div className="text-center py-8 text-xs font-bold text-amber-200/80">
              ⏳ กำลังดึงทำเนียบแชมป์รายเดือน...
            </div>
          ) : error ? (
            <div className="bg-rose-900/70 border border-rose-400/60 rounded-xl p-3 text-center text-xs font-bold text-rose-100">
              {error}
            </div>
          ) : tab === 'monthly' ? (
            months.length === 0 ? (
              <div className="text-center py-8 text-xs font-bold text-amber-100/70">
                ยังไม่มีประวัติรายเดือนในระบบ
              </div>
            ) : (
              months.map((m) => {
                const monthLabel = m.monthKey
                  ? formatThaiMonthFull(m.monthKey)
                  : m.name || `ซีซั่น #${m.id}`;
                return (
                  <div
                    key={m.id}
                    className={`rounded-2xl p-3 border-2 ${
                      m.isActive
                        ? 'bg-amber-950/35 border-amber-400/75'
                        : 'bg-slate-900/85 border-slate-700/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-[family-name:var(--font-kanit)] font-extrabold text-sm text-amber-200">
                            📅 {monthLabel}
                          </span>
                          {m.isActive ? (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950">
                              กำลังแข่งอยู่
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-600">
                              ปิดรอบแล้ว
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-amber-100/75 font-semibold mt-0.5">
                          เป้า {m.stepTarget.toLocaleString()} ก้าว • ผู้ร่วมเดิน {m.participantCount} คน • ผ่านเป้า 🏆 {m.finisherCount} คน
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] text-slate-400 font-bold">รวมทั้งสนาม</div>
                        <div className="font-[family-name:var(--font-kanit)] font-extrabold text-xs text-emerald-300">
                          {m.totalSteps.toLocaleString()} ก้าว
                        </div>
                      </div>
                    </div>

                    {m.topRankings.length === 0 ? (
                      <div className="text-[11px] text-slate-400 text-center py-2 bg-slate-950/60 rounded-xl">
                        ยังไม่มีการบันทึกก้าวเดินในเดือนนี้
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {m.topRankings.map((r, idx) => {
                          const medal =
                            idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`;
                          return (
                            <div
                              key={`${m.id}-${r.userId}`}
                              className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 border ${
                                idx === 0
                                  ? 'bg-amber-500/20 border-amber-300/60'
                                  : 'bg-slate-950/75 border-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-5 text-center font-extrabold text-xs text-amber-300 shrink-0">
                                  {medal}
                                </span>
                                <span className="text-base shrink-0">{r.emoji}</span>
                                <span className="text-xs font-extrabold text-amber-100 truncate">
                                  {r.name}
                                </span>
                                {r.reachedTarget && (
                                  <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 border border-emerald-400/50 shrink-0">
                                    ✅ พิชิตเป้า
                                  </span>
                                )}
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-xs font-extrabold text-emerald-300">
                                  {r.stepCount.toLocaleString()} ก้าว
                                </div>
                                <div className="text-[9px] font-bold text-amber-200/75">
                                  {r.progressPct}%
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : allTimeLeaders.length === 0 ? (
            <div className="text-center py-8 text-xs font-bold text-amber-100/70">
              ยังไม่มีสถิติสะสมตลอดกาล
            </div>
          ) : (
            <div className="space-y-2">
              {allTimeLeaders.map((p, idx) => {
                const medal =
                  idx === 0 ? '👑' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`;
                return (
                  <div
                    key={p.userId}
                    className={`rounded-xl p-2.5 flex items-center justify-between gap-2 border-2 ${
                      idx === 0
                        ? 'bg-amber-500/20 border-amber-300'
                        : 'bg-slate-900/85 border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 text-center font-[family-name:var(--font-kanit)] font-extrabold text-sm text-amber-300 shrink-0">
                        {medal}
                      </span>
                      <span className="text-xl shrink-0">{p.emoji}</span>
                      <div className="min-w-0">
                        <div className="font-extrabold text-xs text-amber-100 truncate">
                          {p.name}
                        </div>
                        <div className="text-[10px] font-semibold text-amber-200/75 flex flex-wrap gap-1.5 mt-0.5">
                          <span>🏆 พิชิตเป้า {p.monthsCompleted} เดือน</span>
                          <span>•</span>
                          <span>สถิติสูงสุด {p.bestMonthSteps.toLocaleString()} ก้าว/เดือน</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-[family-name:var(--font-kanit)] font-extrabold text-sm text-emerald-300">
                        {p.totalSteps.toLocaleString()}
                      </div>
                      <div className="text-[9px] font-bold text-slate-400">
                        ก้าวรวม ({p.activeMonths} เดือน)
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
