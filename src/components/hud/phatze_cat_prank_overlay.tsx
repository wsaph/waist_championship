'use client';

import React, { useEffect, useState } from 'react';
import type { SpecialCatOwnerPrankAction } from '@/lib/special_phatze_cat';

export interface ActiveOwnerPrankState {
  action: SpecialCatOwnerPrankAction;
  untilMs: number;
  nonce: number;
}

export interface PhatzeCatPrankOverlayProps {
  prank: ActiveOwnerPrankState | null;
  onDismiss: () => void;
}

const PAW_TAP_QUOTES = [
  'ห้ามมองจออื่น!! มองอุ้งเท้าชมพูก่อน 🐾😜',
  'อย่าปัดสิ!! อุ้งเท้านุ่มนะ กดอีกทีซิ 🐾💕',
  'อีกทีเดียวจะยอมหดเท้าก็ได้... แบร่!! 🐱🌸',
] as const;

const BANNER_META: Record<
  Exclude<SpecialCatOwnerPrankAction, 'paw_screen'>,
  { emoji: string; label: string; tone: string }
> = {
  leash_pull: {
    emoji: '🧲',
    label: 'แมวสามสีคล้องสายจูงลากกลับ!',
    tone: 'border-pink-400 bg-pink-950/90 text-pink-100',
  },
  trip_walk: {
    emoji: '🌀',
    label: 'แมวพันแข้งพันขา! ปุ่มเดินสลับทิศ',
    tone: 'border-amber-400 bg-amber-950/90 text-amber-100',
  },
  hijack_cam: {
    emoji: '📸',
    label: 'แมวสามสีแย่งกล้อง! ดูเราสิทาส',
    tone: 'border-cyan-400 bg-cyan-950/90 text-cyan-100',
  },
};

function CalicoPawSvg({ wiggling }: { wiggling: boolean }) {
  return (
    <svg
      viewBox="0 0 260 280"
      className={`w-56 h-60 sm:w-64 sm:h-72 drop-shadow-[0_18px_28px_rgba(24,24,27,0.5)] transition-transform duration-150 ${
        wiggling ? 'scale-95 -rotate-6' : 'scale-100 rotate-0'
      }`}
      aria-hidden="true"
    >
      {/* Arm & Paw Base (Creamy White) */}
      <path
        d="M62 278 L66 155 C52 130 56 85 88 74 C98 52 128 46 144 64 C162 48 194 56 200 84 C224 98 220 144 198 164 L204 278 Z"
        fill="#FFFDF7"
        stroke="#18181B"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      {/* Calico Orange Patch (Left) */}
      <path
        d="M66 168 C88 158 108 174 106 205 C104 236 86 260 63 266 Z"
        fill="#FB923C"
      />
      {/* Calico Dark Brown/Black Patch (Right) */}
      <path
        d="M199 178 C176 172 162 194 166 226 C169 250 184 268 203 272 Z"
        fill="#3F2E26"
      />
      {/* Small Orange Ear-like Patch on top-left */}
      <ellipse cx="94" cy="96" rx="18" ry="14" fill="#FB923C" opacity="0.88" />
      {/* Cute Pink Toe Beans */}
      <ellipse cx="86" cy="112" rx="18" ry="22" transform="rotate(-18 86 112)" fill="#F9A8D4" stroke="#EC4899" strokeWidth="3.5" />
      <ellipse cx="122" cy="86" rx="19" ry="24" transform="rotate(-6 122 86)" fill="#F9A8D4" stroke="#EC4899" strokeWidth="3.5" />
      <ellipse cx="163" cy="90" rx="19" ry="24" transform="rotate(8 163 90)" fill="#F9A8D4" stroke="#EC4899" strokeWidth="3.5" />
      <ellipse cx="192" cy="122" rx="17" ry="21" transform="rotate(20 192 122)" fill="#F9A8D4" stroke="#EC4899" strokeWidth="3.5" />
      {/* Center Main Toe Bean */}
      <path
        d="M135 128 C164 128 182 152 174 176 C166 196 148 194 135 186 C122 194 104 196 96 176 C88 152 106 128 135 128 Z"
        fill="#F472B6"
        stroke="#DB2777"
        strokeWidth="4"
      />
      {/* Glossy Bean Highlights */}
      <ellipse cx="123" cy="150" rx="7" ry="4" transform="rotate(-20 123 150)" fill="#FDF2F8" opacity="0.8" />
      <ellipse cx="118" cy="79" rx="5" ry="3" fill="#FDF2F8" opacity="0.75" />
      <ellipse cx="159" cy="83" rx="5" ry="3" fill="#FDF2F8" opacity="0.75" />
    </svg>
  );
}

export function PhatzeCatPrankOverlay({ prank, onDismiss }: PhatzeCatPrankOverlayProps) {
  const [taps, setTaps] = useState(0);
  const [wiggling, setWiggling] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setTaps(0);
    setWiggling(false);
    setNowMs(Date.now());
  }, [prank?.nonce]);

  useEffect(() => {
    if (!prank) return;
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= prank.untilMs) {
        onDismiss();
      }
    }, 250);
    return () => clearInterval(id);
  }, [prank, onDismiss]);

  if (!prank) return null;
  const remainSec = Math.max(1, Math.ceil((prank.untilMs - nowMs) / 1000));

  if (prank.action === 'paw_screen') {
    const handleSwipeTap = () => {
      const next = taps + 1;
      setWiggling(true);
      setTimeout(() => setWiggling(false), 160);
      if (next >= 3) {
        onDismiss();
      } else {
        setTaps(next);
      }
    };

    return (
      <div className="fixed inset-0 z-[94] pointer-events-auto flex flex-col items-center justify-end pb-6 sm:pb-10 px-4 bg-slate-950/35 backdrop-blur-[1.5px]">
        <div className="flex flex-col items-center gap-3 max-w-sm w-full animate-bounce">
          <div className="rounded-2xl bg-[#FEF08A] border-[2.5px] border-slate-900 px-4 py-2.5 text-center shadow-[3px_3px_0px_#18181B]">
            <div className="text-sm sm:text-base font-black text-slate-900">
              {PAW_TAP_QUOTES[Math.min(taps, PAW_TAP_QUOTES.length - 1)]}
            </div>
            <div className="text-[11px] font-bold text-pink-700 mt-0.5">
              หดเท้าเองใน {remainSec} วิ
            </div>
          </div>

          <button
            type="button"
            onClick={handleSwipeTap}
            className="group flex flex-col items-center cursor-pointer focus:outline-none"
            aria-label="ปัดอุ้งเท้าแมวออก"
          >
            <CalicoPawSvg wiggling={wiggling} />
            <span className="-mt-4 rounded-full bg-pink-500 group-hover:bg-pink-400 border-2 border-slate-900 text-white font-black text-xs sm:text-sm px-5 py-2 shadow-[3px_3px_0px_#18181B] active:translate-y-0.5 transition-all">
              ปัดอุ้งเท้าออก ({taps}/3) 🐾
            </span>
          </button>
        </div>
      </div>
    );
  }

  const meta = BANNER_META[prank.action];
  return (
    <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[90] pointer-events-none px-3">
      <div
        className={`rounded-full border-2 px-4 py-1.5 text-xs sm:text-sm font-black shadow-xl backdrop-blur flex items-center gap-2 whitespace-nowrap ${meta.tone}`}
      >
        <span className="text-base">{meta.emoji}</span>
        <span>{meta.label}</span>
        <span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-mono">
          {remainSec} วิ
        </span>
      </div>
    </div>
  );
}
