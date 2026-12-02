'use client';

import React from 'react';
import { CoinText, GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';

export type ToastKind = 'success' | 'warning' | 'info';

export interface ToastEntry {
  id: number;
  emoji: string;
  title: string;
  text: string;
  kind: ToastKind;
  exiting?: boolean;
}

const WARNING_EMOJIS = new Set([
  '⚠️',
  '🚨',
  '🔒',
  '🍖',
  '❌',
  '💨',
  '🤬',
  '⏳',
  '🚫',
  '🛑',
  '👮',
]);

const SUCCESS_EMOJIS = new Set([
  '🎉',
  '✅',
  '🏆',
  '✨',
  '💰',
  '👯',
  '🤝',
  '🏡',
  '🎣',
  '🌟',
  '👑',
  '🎁',
  '👟',
  '🐾',
  '🪷',
]);

export function inferToastKind(emoji: string, title: string): ToastKind {
  const e = (emoji || '').trim();
  const t = (title || '').trim();
  if (
    WARNING_EMOJIS.has(e) ||
    /ไม่สำเร็จ|ไม่พอ|ผิดพลาด|โดนพี่ยาม|ออกจากระบบ|เตือน|เต็ม|ล็อก|ห้าม/.test(t)
  ) {
    return 'warning';
  }
  if (
    SUCCESS_EMOJIS.has(e) ||
    /สำเร็จ|ชนะ|ได้รับ|โบนัส|ปลดล็อก|ยินดี|จับได้|เพิ่ม/.test(t)
  ) {
    return 'success';
  }
  return 'info';
}

const KIND_META: Record<
  ToastKind,
  {
    ringClass: string;
    badgeBgClass: string;
    badgeText: string;
    titleColorClass: string;
  }
> = {
  success: {
    ringClass: 'border-emerald-300/80 bg-emerald-950/90',
    badgeBgClass: 'bg-emerald-400 text-slate-950',
    badgeText: '✓',
    titleColorClass: 'text-amber-200',
  },
  warning: {
    ringClass: 'border-rose-300/85 bg-rose-950/90',
    badgeBgClass: 'bg-rose-500 text-white',
    badgeText: '!',
    titleColorClass: 'text-rose-200',
  },
  info: {
    ringClass: 'border-sky-300/80 bg-sky-950/90',
    badgeBgClass: 'bg-sky-400 text-slate-950',
    badgeText: 'i',
    titleColorClass: 'text-amber-200',
  },
};

export interface ToastStackProps {
  items: readonly ToastEntry[];
}

/**
 * Stacked RPG Golden-Bordered Toast Notification Renderer (`z-40`, `pointer-events-none`).
 * Displays up to 2 notifications vertically inside `TopHudStack` without blocking Header or canvas touch/clicks.
 */
export function ToastStack({ items }: ToastStackProps) {
  if (!items || items.length === 0) return null;

  const visibleItems = items.slice(-2);

  return (
    <div
      role="status"
      aria-live="polite"
      className="relative z-40 w-full flex flex-col items-center gap-1.5 pointer-events-none select-none"
    >
      {visibleItems.map((item) => {
        const meta = KIND_META[item.kind] ?? KIND_META.info;
        return (
          <div
            key={item.id}
            className={`w-full max-w-[min(92vw,390px)] rpg-panel rounded-2xl px-3 py-2 flex items-center gap-2.5 shadow-2xl pointer-events-none transition-all duration-300 ${
              item.exiting
                ? 'opacity-0 -translate-y-2 scale-95'
                : 'toast-slide-in opacity-100 translate-y-0 scale-100'
            }`}
          >
            <div
              className={`relative w-9 h-9 rounded-xl border-2 flex items-center justify-center text-lg shrink-0 shadow-inner ${meta.ringClass}`}
            >
              {item.emoji === '💰' || item.emoji === '🪙' ? (
                <GoldCoinIcon size={22} />
              ) : (
                <span className="leading-none">{item.emoji || '✨'}</span>
              )}
              <span
                className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border border-slate-950 text-[9px] font-black flex items-center justify-center leading-none shadow ${meta.badgeBgClass}`}
              >
                {meta.badgeText}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div
                className={`font-[family-name:var(--font-kanit)] font-extrabold text-xs sm:text-[13px] leading-tight truncate ${meta.titleColorClass}`}
              >
                <CoinText text={item.title} size={13} />
              </div>
              {item.text && (
                <div className="text-[10.5px] sm:text-[11px] font-semibold text-amber-50/90 leading-snug line-clamp-2 mt-0.5">
                  <CoinText text={item.text} size={12} />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
