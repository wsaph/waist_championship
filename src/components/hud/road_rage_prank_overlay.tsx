'use client';

import React, { useEffect, useState } from 'react';
import type { RoadRagePrankOverlayAction } from '@/lib/road_rage_vehicle';

export interface ActiveRoadRagePrankState {
  action: RoadRagePrankOverlayAction;
  driverName: string;
  untilMs: number;
  nonce: number;
}

export interface RoadRagePrankOverlayProps {
  prank: ActiveRoadRagePrankState | null;
  onDismiss: () => void;
}

const SMOKE_WIPE_QUOTES = [
  'ควันดำท่อผ่าเต็มจอ!! กดปัดควันออกก่อนมึง 💨🖤',
  'ยังไม่จางโว้ย!! เฮียเบิ้ลแถมให้อีกที กดปัดต่อ!! 🤬💨',
  'อีกทีเดียวควันจะหมดแล้ว... แปร๊นๆๆๆ!! 🛻🔥',
] as const;

function DieselSmokeCloudSvg({ wiping }: { wiping: boolean }) {
  return (
    <svg
      viewBox="0 0 320 220"
      className={`w-72 h-52 sm:w-80 sm:h-56 drop-shadow-[0_18px_30px_rgba(0,0,0,0.75)] transition-transform duration-150 ${
        wiping ? 'scale-90 rotate-3 opacity-80' : 'scale-100 rotate-0 opacity-100'
      }`}
      aria-hidden="true"
    >
      <circle cx="88" cy="128" r="56" fill="#18181B" opacity="0.95" />
      <circle cx="158" cy="94" r="68" fill="#09090B" opacity="0.97" />
      <circle cx="228" cy="126" r="58" fill="#18181B" opacity="0.95" />
      <circle cx="122" cy="154" r="46" fill="#27272A" opacity="0.92" />
      <circle cx="198" cy="152" r="48" fill="#27272A" opacity="0.92" />
      <circle cx="158" cy="128" r="42" fill="#3F3F46" opacity="0.6" />
      {/* Angry glowing eyes peeking through the soot */}
      <path d="M120 92 L144 102 L124 108 Z" fill="#EF4444" />
      <path d="M196 92 L172 102 L192 108 Z" fill="#EF4444" />
      <path
        d="M134 132 Q158 118 182 132"
        stroke="#F97316"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function RoadRagePrankOverlay({ prank, onDismiss }: RoadRagePrankOverlayProps) {
  const [taps, setTaps] = useState(0);
  const [wiping, setWiping] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setTaps(0);
    setWiping(false);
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
    }, 200);
    return () => clearInterval(id);
  }, [prank, onDismiss]);

  if (!prank) return null;
  const remainSec = Math.max(1, Math.ceil((prank.untilMs - nowMs) / 1000));

  if (prank.action === 'high_beam_flash') {
    return (
      <div
        className="fixed inset-0 z-[95] pointer-events-auto flex flex-col items-center justify-center px-4"
        style={{
          background:
            'radial-gradient(circle at 32% 45%, rgba(254,249,195,0.96) 0%, rgba(253,224,71,0.72) 22%, rgba(255,255,255,0.84) 48%, rgba(254,240,138,0.88) 72%, rgba(245,158,11,0.55) 100%)',
        }}
      >
        {/* Twin Xenon Headlight Blasts */}
        <div className="flex items-center justify-center gap-12 sm:gap-24 mb-5 animate-pulse">
          <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-full bg-white shadow-[0_0_90px_42px_rgba(254,249,195,1)] border-4 border-amber-200" />
          <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-full bg-white shadow-[0_0_90px_42px_rgba(254,249,195,1)] border-4 border-amber-200" />
        </div>

        <div className="rounded-2xl bg-slate-950/90 border-2 border-amber-400 px-5 py-3.5 text-center shadow-2xl max-w-sm w-full space-y-2.5">
          <div className="text-sm sm:text-base font-black text-amber-300">
            🔦 {prank.driverName} สาดไฟสูงซีนอนใส่หน้า!!
          </div>
          <div className="text-xs text-slate-300">
            แสบตาโว้ยย! เปิดไฟสูงหาพ่อมึงเหรอ ({remainSec} วิ)
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm px-5 py-2 shadow-md cursor-pointer active:scale-95 transition-transform"
          >
            🕶️ สวมแว่นกันแดดปัดแสง
          </button>
        </div>
      </div>
    );
  }

  if (prank.action === 'black_smoke_screen') {
    const handleWipe = () => {
      const next = taps + 1;
      setWiping(true);
      setTimeout(() => setWiping(false), 150);
      if (next >= 3) {
        onDismiss();
      } else {
        setTaps(next);
      }
    };

    const sootOpacity = Math.max(0.35, 0.88 - taps * 0.22);

    return (
      <div
        className="fixed inset-0 z-[95] pointer-events-auto flex flex-col items-center justify-end pb-8 sm:pb-12 px-4 backdrop-blur-[2px] transition-colors"
        style={{ backgroundColor: `rgba(9, 9, 11, ${sootOpacity})` }}
      >
        <div className="flex flex-col items-center gap-3 max-w-sm w-full">
          <div className="rounded-2xl bg-[#FFEDD5] border-[2.5px] border-red-700 px-4 py-2.5 text-center shadow-[3px_3px_0px_#18181B]">
            <div className="text-sm sm:text-base font-black text-slate-950">
              {SMOKE_WIPE_QUOTES[Math.min(taps, SMOKE_WIPE_QUOTES.length - 1)]}
            </div>
            <div className="text-[11px] font-bold text-red-700 mt-0.5">
              ควันจางเองใน {remainSec} วิ
            </div>
          </div>

          <button
            type="button"
            onClick={handleWipe}
            className="group flex flex-col items-center cursor-pointer focus:outline-none"
            aria-label="ปัดควันดำออก"
          >
            <DieselSmokeCloudSvg wiping={wiping} />
            <span className="-mt-4 rounded-full bg-orange-600 group-hover:bg-orange-500 border-2 border-slate-950 text-white font-black text-xs sm:text-sm px-5 py-2 shadow-[3px_3px_0px_#18181B] active:translate-y-0.5 transition-all">
              ปัดควันดำออก ({taps}/3) 💨🖤
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[91] pointer-events-none px-3">
      <div className="rounded-full border-2 border-orange-400 bg-red-950/92 text-orange-100 px-4 py-1.5 text-xs sm:text-sm font-black shadow-xl backdrop-blur flex items-center gap-2 whitespace-nowrap">
        <span className="text-base">📸</span>
        <span>{prank.driverName} แย่งกล้อง! หันมาฟังกูด่าก่อน!</span>
        <span className="rounded-full bg-black/40 px-2 py-0.5 text-[11px] font-mono">
          {remainSec} วิ
        </span>
      </div>
    </div>
  );
}
