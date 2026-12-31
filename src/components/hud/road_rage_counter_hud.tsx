'use client';

import React, { useEffect, useState } from 'react';
import type { RoadRageCounterKind } from '@/lib/road_rage_vehicle';

export interface RoadRageCounterPromptState {
  driverName: string;
  insultLine: string;
  expiresAtMs: number;
  nonce: number;
}

export interface RoadRageCounterHudProps {
  prompt: RoadRageCounterPromptState | null;
  onSelectCounter: (kind: RoadRageCounterKind) => void;
  onDismiss: () => void;
}

export function RoadRageCounterHud({
  prompt,
  onSelectCounter,
  onDismiss,
}: RoadRageCounterHudProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!prompt) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= prompt.expiresAtMs) {
        onDismiss();
      }
    }, 250);
    return () => clearInterval(id);
  }, [prompt, onDismiss]);

  if (!prompt) return null;
  const remainSec = Math.max(1, Math.ceil((prompt.expiresAtMs - nowMs) / 1000));

  return (
    <div className="fixed bottom-36 sm:bottom-[128px] left-1/2 -translate-x-1/2 z-[84] px-3 w-full max-w-md pointer-events-none">
      <div className="pointer-events-auto rounded-2xl border-2 border-orange-400/90 bg-slate-950/92 backdrop-blur-md shadow-[0_12px_30px_rgba(0,0,0,0.55)] p-2.5 sm:p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-black text-orange-300">
              <span>🤬</span>
              <span className="truncate">{prompt.driverName} โผล่หน้าหาเรื่องคุณ!</span>
              <span className="rounded-full bg-orange-500/20 border border-orange-400/40 px-1.5 py-0.5 text-[10px] font-mono text-orange-200 shrink-0">
                {remainSec}s
              </span>
            </div>
            <div className="text-[11.5px] leading-snug text-amber-100/95 break-words mt-0.5">
              “{prompt.insultLine}”
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="ปิดแถบโต้กลับ"
            className="text-slate-400 hover:text-white text-xs font-bold px-1.5 py-0.5 rounded-lg hover:bg-slate-800 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onSelectCounter('swear_back')}
            className="rounded-xl bg-gradient-to-b from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 border border-red-400/70 text-white font-black text-[11px] sm:text-xs py-2 px-2 cursor-pointer active:scale-95 transition-all shadow"
          >
            🤬 ด่าสวนกลับ!
          </button>
          <button
            type="button"
            onClick={() => onSelectCounter('mock')}
            className="rounded-xl bg-gradient-to-b from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 border border-amber-300/70 text-slate-950 font-black text-[11px] sm:text-xs py-2 px-2 cursor-pointer active:scale-95 transition-all shadow"
          >
            🤪 กวนตีนใส่
          </button>
          <button
            type="button"
            onClick={() => onSelectCounter('call_guard')}
            className="rounded-xl bg-gradient-to-b from-sky-600 to-blue-700 hover:from-sky-500 hover:to-blue-600 border border-sky-400/70 text-white font-black text-[11px] sm:text-xs py-2 px-2 cursor-pointer active:scale-95 transition-all shadow"
          >
            🚨 ฟ้องพี่รปภ.!
          </button>
        </div>
      </div>
    </div>
  );
}
