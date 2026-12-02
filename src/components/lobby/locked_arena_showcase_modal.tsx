'use client';

import React from 'react';
import type { GameLobbyBroadcastInfo } from '@/games/types';

export interface LockedArenaShowcaseModalProps {
  gameTitleTh: string;
  lobby: GameLobbyBroadcastInfo;
  onClose: () => void;
  closeLabelTh?: string;
}

/**
 * Lightweight non-3D notice shown ONLY if a player was already inside a game's waiting
 * room when another round started (click-to-watch from the island is disabled).
 */
export function LockedArenaShowcaseModal({
  gameTitleTh,
  lobby,
  onClose,
  closeLabelTh = '🏖️ กลับเกาะหลัก',
}: LockedArenaShowcaseModalProps) {
  const hasScores =
    typeof lobby.scoreLeft === 'number' && typeof lobby.scoreRight === 'number';
  const rosterText =
    (lobby.roster || []).map((r) => `${r.emoji} ${r.name}`).join('  •  ') ||
    `${lobby.hostEmoji} ${lobby.hostName}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4 select-none">
      <div className="rpg-stone-frame rounded-2xl max-w-md w-full p-5 space-y-3.5 shadow-2xl border-2 border-amber-400/90">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-rose-600 border border-amber-300 flex items-center justify-center text-lg shadow shrink-0">
            🔒
          </span>
          <div className="min-w-0">
            <h3 className="font-[family-name:var(--font-kanit)] text-base sm:text-lg font-extrabold text-amber-300 leading-tight">
              {gameTitleTh} — สนามไม่ว่าง
            </h3>
            <p className="text-xs text-amber-100/85 font-semibold mt-0.5">
              กำลังแข่งขันอยู่ (จำกัดเล่นทีละ 1 รอบ) • จบรอบนี้แล้วเข้าเล่นต่อได้ทันที
            </p>
          </div>
        </div>

        <div className="bg-slate-900/90 border border-amber-400/40 rounded-xl px-3.5 py-2.5 space-y-1.5">
          {hasScores && (
            <div className="flex items-center justify-between text-xs font-extrabold text-amber-200">
              <span>สกอร์ล่าสุด</span>
              <span className="font-[family-name:var(--font-kanit)] text-base font-black text-white">
                {lobby.scoreLeft} - {lobby.scoreRight}
              </span>
            </div>
          )}
          <div className="text-xs font-bold text-amber-100 truncate">
            👥 กำลังเล่น: {rosterText}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rpg-btn-gold py-2.5 px-4 rounded-xl text-sm font-extrabold cursor-pointer"
        >
          {closeLabelTh}
        </button>
      </div>
    </div>
  );
}
