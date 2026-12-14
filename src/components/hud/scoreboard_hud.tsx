'use client';

import React, { useEffect } from 'react';
import { resolvePowerBoostMeta } from '@/lib/power_boost';
import {
  formatThaiMonthShort,
  getBangkokMonthCountdown,
} from '@/lib/monthly_season_helpers';
import { useGameUiStore } from '@/store/game_ui_store';
import type { ActiveSeasonSummary, PlayerProfile } from '@/types/game_types';
import { GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';

export interface IslandScoreboardDrawerProps {
  isOpen: boolean;
  rankedPlayers: PlayerProfile[];
  petWalkingUserIds?: Set<number>;
  activeSeason: ActiveSeasonSummary | null;
  onOpenStepAdmin: () => void;
  onOpenMonthlyHistory?: () => void;
  onFocusPlayer: (playerId: number) => void;
  onCloseMobileDrawer: () => void;
}

export function IslandScoreboardDrawer({
  isOpen,
  rankedPlayers,
  petWalkingUserIds,
  activeSeason,
  onOpenStepAdmin,
  onOpenMonthlyHistory,
  onFocusPlayer,
  onCloseMobileDrawer,
}: IslandScoreboardDrawerProps) {
  const stepTarget = activeSeason?.stepTarget || 300000;
  const countdown = getBangkokMonthCountdown();
  const displayMonthShort = activeSeason?.monthKey
    ? formatThaiMonthShort(activeSeason.monthKey)
    : countdown.thaiShortLabel;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && typeof window !== 'undefined' && window.innerWidth < 1280) {
        onCloseMobileDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onCloseMobileDrawer]);

  return (
    <>
      {/* Translucent Backdrop on Mobile & iPad (< xl): tap outside to close Slide-over Drawer */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobileDrawer}
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px] xl:hidden transition-opacity"
        />
      )}

      <aside
        className={`fixed inset-y-0 right-0 h-dvh w-[min(86vw,360px)] z-40 pt-safe pb-safe flex flex-col transition-transform duration-300 pointer-events-none xl:inset-y-auto xl:top-[calc(var(--header-h,56px)+16px)] xl:right-3 xl:bottom-3 xl:h-auto xl:w-[345px] xl:z-20 xl:pt-0 xl:pb-0 ${
          isOpen ? 'translate-x-0' : 'translate-x-[120%]'
        }`}
      >
        <div className="rpg-panel h-full rounded-l-2xl rounded-r-none xl:h-auto xl:max-h-[56%] xl:rounded-2xl p-3.5 pointer-events-auto flex flex-col shadow-2xl">
          <div className="flex items-center justify-between pb-2 mb-1.5 border-b-2 border-amber-500/40 shrink-0 gap-1.5">
            <h2 className="font-[family-name:var(--font-kanit)] font-extrabold text-base text-amber-300 flex items-center gap-1.5 min-w-0 truncate">
              <span className="truncate">🏆 อันดับ Step Challenge</span>
            </h2>
            <div className="flex items-center gap-1 shrink-0">
              <span
                className="text-[10px] font-extrabold bg-amber-400 text-black px-2 py-0.5 rounded-full whitespace-nowrap"
                title={`เป้ารายเดือน (${displayMonthShort}): ${stepTarget.toLocaleString()} ก้าว`}
              >
                👟 {(stepTarget / 1000).toFixed(0)}k
              </span>
              <button
                type="button"
                onClick={onOpenStepAdmin}
                className="w-6 h-6 rounded-full bg-slate-800 hover:bg-amber-400 hover:text-black text-amber-200 border border-amber-500/60 text-[11px] flex items-center justify-center cursor-pointer transition"
                title="Admin: ปรับเป้าก้าวเดินรายเดือน"
              >
                ⚙️
              </button>
              <button
                type="button"
                onClick={onCloseMobileDrawer}
                className="xl:hidden w-7 h-7 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white border border-amber-200/70 text-xs font-extrabold flex items-center justify-center cursor-pointer transition"
                aria-label="ปิดกระดานอันดับ"
                title="ปิดกระดานอันดับ"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 mb-2 px-2 py-1 rounded-xl bg-slate-900/80 border border-amber-500/30 shrink-0">
            <span
              className="text-[10px] font-bold text-amber-100/90 truncate"
              title={`รีเซ็ตยอดก้าวอัตโนมัติทุกวันที่ 1 เวลา 00:00 น. (รอบถัดไป ${countdown.nextResetThaiLabel})`}
            >
              📅 {displayMonthShort} • รีเซ็ตวันที่ 1 ({countdown.daysLeft === 0 ? 'คืนนี้' : `อีก ${countdown.daysLeft} วัน`})
            </span>
            {onOpenMonthlyHistory && (
              <button
                type="button"
                onClick={onOpenMonthlyHistory}
                className="text-[10px] font-extrabold px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-400 hover:text-slate-950 text-amber-200 border border-amber-400/50 whitespace-nowrap cursor-pointer transition shrink-0"
                title="ดูทำเนียบแชมป์รายเดือนและสถิติสะสมตลอดกาล"
              >
                🏅 สถิติย้อนหลัง
              </button>
            )}
          </div>

          <div className="mb-2 px-2 py-1 rounded-xl bg-emerald-950/70 border border-emerald-400/45 text-[10px] font-extrabold text-emerald-200 flex items-center justify-between gap-1 shrink-0">
            <span>👑 อันดับ 1 ยอดสะสมตอน 07:00 น.</span>
            <span className="text-amber-300 whitespace-nowrap">รับฟรี +1 🎫 ใบสุ่มกาชา!</span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
            {rankedPlayers.length === 0 ? (
              <p className="text-xs text-center py-4 font-bold text-amber-100/70">
                ยังไม่มีผู้กล้าในสนาม กด &quot;+ สร้างผู้กล้า&quot; ได้เลย!
              </p>
            ) : (
              rankedPlayers.map((p, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === rankedPlayers.length - 1 && rankedPlayers.length > 1;
                const pctVal = p.progressPct ?? 0;
                const pBoost = resolvePowerBoostMeta(p.cheerCount ?? 0, p.temptCount ?? 0);

                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      onFocusPlayer(p.id);
                      if (typeof window !== 'undefined' && window.innerWidth < 1280) {
                        onCloseMobileDrawer();
                      }
                    }}
                    className={`rounded-xl p-2 flex items-center justify-between gap-2 cursor-pointer hover:translate-x-0.5 transition border-2 ${
                      isFirst
                        ? 'bg-amber-500/25 border-amber-300'
                        : isLast
                          ? 'bg-rose-900/40 border-rose-500/60'
                          : 'bg-slate-900/80 border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-amber-400 text-black font-[family-name:var(--font-kanit)] font-extrabold text-xs flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xl shrink-0">{p.emoji}</span>
                      <div className="min-w-0">
                        <div className="font-extrabold text-xs text-amber-100 truncate flex items-center gap-1">
                          <span className="truncate">{p.name}</span>
                          <span>{isFirst ? '👑' : isLast ? '💀' : ''}</span>
                          {petWalkingUserIds?.has(p.id) && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-cyan-700 text-cyan-100 border border-cyan-300 shrink-0">
                              🐾 พาสัตว์เลี้ยงเดิน
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-semibold text-amber-200/80 flex flex-wrap items-center gap-1">
                          <span className="px-1 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 font-bold">
                            👟 {(p.stepCount ?? 0).toLocaleString()} ก้าว
                          </span>
                          {pBoost.netPower !== 0 && (
                            <span
                              className={`px-1.5 rounded-full border text-[9px] font-extrabold ${pBoost.badgeBgClass}`}
                            >
                              {pBoost.shortLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`font-[family-name:var(--font-kanit)] font-extrabold text-sm ${
                          pctVal < 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {pctVal}%
                      </div>
                      <div className="text-[9px] font-bold text-amber-300/80 inline-flex items-center justify-end gap-0.5">
                        <GoldCoinIcon size={11} />
                        <span>{p.points ?? 100}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

export interface CompetitorProgressHudProps {
  me: PlayerProfile | undefined;
  defaultStepTarget: number;
  monthKey?: string;
  isWalkingFree: boolean;
  hideForTouchGamepad?: boolean;
  onInspectPlayer: (player: PlayerProfile) => void;
}

export function CompetitorProgressHud({
  me,
  defaultStepTarget,
  monthKey,
  isWalkingFree,
  hideForTouchGamepad = false,
  onInspectPlayer,
}: CompetitorProgressHudProps) {
  if (!me) return null;
  if (isWalkingFree && hideForTouchGamepad) return null;
  const pct = me.progressPct ?? 0;
  const target = me.stepTarget ?? defaultStepTarget;
  const monthLabel = monthKey
    ? formatThaiMonthShort(monthKey)
    : getBangkokMonthCountdown().thaiShortLabel;

  return (
    <div
      onClick={() => onInspectPlayer(me)}
      title="คลิกเพื่อดูเกจพลัง +/- ประจำวันของคุณ"
      className={`fixed right-3 z-20 pointer-events-auto flex-col gap-1.5 w-[300px] rpg-panel rounded-2xl p-3 cursor-pointer hover:brightness-110 transition ${
        isWalkingFree ? 'hidden xl:flex bottom-20' : 'hidden lg:flex bottom-3'
      }`}
    >
      <div className="flex items-center justify-between text-xs font-extrabold text-amber-200">
        <span>
          {me.emoji} {me.name} • 👟 Step Challenge
        </span>
        <span className="text-emerald-400">{pct}%</span>
      </div>
      <div className="w-full h-3.5 bg-slate-950 border-2 border-amber-500 rounded-full overflow-hidden">
        <div
          className="h-full transition-all duration-500 bg-gradient-to-r from-lime-400 via-emerald-400 to-amber-400"
          style={{ width: `${Math.max(5, Math.min(100, Math.max(0, pct)))}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] font-bold text-amber-100/85 gap-2">
        <span>
          👟 {(me.stepCount ?? 0).toLocaleString()} / {target.toLocaleString()} ก้าว
        </span>
        <span className="text-amber-300/80 whitespace-nowrap">
          📅 {monthLabel} • รีเซ็ตวันที่ 1
        </span>
      </div>
    </div>
  );
}

/**
 * Reactive Match Score Pill subscribing strictly to discrete score/timer state in `game_ui_store.ts`.
 */
export function MatchLiveScorePill() {
  const matchHud = useGameUiStore((s) => s.matchHud);
  if (!matchHud.activeGameId || matchHud.phase === 'idle') return null;

  const mins = Math.floor(Math.max(0, matchHud.clockSec) / 60);
  const secs = Math.floor(Math.max(0, matchHud.clockSec) % 60);

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-40 pointer-events-none select-none">
      <div className="rpg-banner rounded-2xl px-4 py-1.5 flex items-center gap-3 border-2 border-amber-300 shadow-xl">
        <span className="text-base font-black text-sky-300">{matchHud.scoreLeft}</span>
        <span className="text-xs font-extrabold text-amber-200">
          {matchHud.clockSec > 0
            ? `${mins}:${String(secs).padStart(2, '0')}`
            : matchHud.statusBanner || 'VS'}
        </span>
        <span className="text-base font-black text-rose-300">{matchHud.scoreRight}</span>
      </div>
    </div>
  );
}
