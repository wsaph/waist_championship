'use client';

import React, { useEffect, useRef, useState } from 'react';
import { TYCOON_MAX_DAILY_DICE, TYCOON_STEPS_PER_DICE } from '@/lib/tycoon_rules';

interface DiceRollerProps {
  diceQuota: number;
  bonusRolls: number;
  claimableDiceNow: number;
  dailyClaimedCount: number;
  isBankruptLocked: boolean;
  rolling: boolean;
  adminUnlocked: boolean;
  onRoll: (chargePower: number) => void;
  onClaimStepDice: () => void;
  onAdminTestRoll: (forcedTotal?: number) => void;
  onRequestAdminUnlock: () => void;
}

export function DiceRoller({
  diceQuota,
  bonusRolls,
  claimableDiceNow,
  dailyClaimedCount,
  isBankruptLocked,
  rolling,
  adminUnlocked,
  onRoll,
  onClaimStepDice,
  onAdminTestRoll,
  onRequestAdminUnlock,
}: DiceRollerProps) {
  const [charging, setCharging] = useState(false);
  const [chargePct, setChargePct] = useState(0);
  const chargeDirRef = useRef<1 | -1>(1);
  const chargeValRef = useRef(0);
  const rafRef = useRef<number>(0);

  const totalAvailableRolls = diceQuota + bonusRolls + claimableDiceNow;
  const canNormalRoll = !rolling && !isBankruptLocked && totalAvailableRolls > 0;

  useEffect(() => {
    if (!charging) {
      cancelAnimationFrame(rafRef.current);
      return;
    }

    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      let next = chargeValRef.current + chargeDirRef.current * dt * 135;
      if (next >= 100) {
        next = 100;
        chargeDirRef.current = -1;
      } else if (next <= 8) {
        next = 8;
        chargeDirRef.current = 1;
      }
      chargeValRef.current = next;
      setChargePct(Math.round(next));
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);

    return () => cancelAnimationFrame(rafRef.current);
  }, [charging]);

  const startCharge = (e: React.PointerEvent) => {
    e.preventDefault();
    if (!canNormalRoll) return;
    chargeValRef.current = 15;
    chargeDirRef.current = 1;
    setChargePct(15);
    setCharging(true);
  };

  const releaseCharge = (e: React.PointerEvent) => {
    e.preventDefault();
    if (!charging) return;
    setCharging(false);
    const power = Math.max(0.1, Math.min(1, chargeValRef.current / 100));
    setChargePct(0);
    onRoll(power);
  };

  return (
    <div className="flex flex-col items-center gap-2 select-none touch-none">
      {/* Step-to-Dice Claim Pill */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {claimableDiceNow > 0 && (
          <button
            type="button"
            disabled={rolling}
            onClick={onClaimStepDice}
            className="px-3 py-1 rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 text-slate-950 border-2 border-white font-black text-xs shadow-[0_3px_0_#064e3b] animate-bounce cursor-pointer"
          >
            👟 แลกก้าวเดินรับ +{claimableDiceNow} ลูกเต๋าฟรี!
          </button>
        )}

        <div className="px-3 py-1 rounded-full bg-slate-950/85 border border-amber-300/40 text-[11px] font-bold text-amber-100">
          ทุก {TYCOON_STEPS_PER_DICE.toLocaleString()} ก้าว = 1 ลูก • วันนี้แลกแล้ว {dailyClaimedCount}/
          {TYCOON_MAX_DAILY_DICE}
        </div>
      </div>

      {/* Hold-to-Charge Power Bar */}
      <div className="w-60 sm:w-72 h-3.5 rounded-full bg-slate-950/90 border-2 border-white/30 overflow-hidden p-0.5 shadow-inner">
        <div
          className="h-full rounded-full transition-[width] duration-75 bg-gradient-to-r from-sky-400 via-amber-300 to-rose-500"
          style={{ width: `${charging ? chargePct : 0}%` }}
        />
      </div>

      {/* Giant Main Roll Button */}
      <button
        type="button"
        disabled={!canNormalRoll}
        onPointerDown={startCharge}
        onPointerUp={releaseCharge}
        onPointerLeave={releaseCharge}
        onPointerCancel={releaseCharge}
        className={`relative min-w-[235px] sm:min-w-[275px] px-6 py-3.5 rounded-3xl border-3 font-black text-base sm:text-lg tracking-wide transition transform cursor-pointer select-none touch-none ${
          charging
            ? 'scale-95 bg-gradient-to-r from-rose-500 via-amber-400 to-yellow-300 text-slate-950 border-white shadow-[0_2px_0_#7c2d12]'
            : canNormalRoll
              ? 'bg-gradient-to-b from-amber-300 via-yellow-400 to-orange-500 text-slate-950 border-white shadow-[0_6px_0_#78350f,0_10px_24px_rgba(245,158,11,0.5)] hover:brightness-105'
              : 'bg-slate-800/90 text-slate-400 border-slate-600 cursor-not-allowed'
        }`}
      >
        <div className="flex items-center justify-center gap-2">
          <span className={`text-2xl ${rolling ? 'animate-spin' : ''}`}>🎲</span>
          <span>
            {rolling
              ? 'กำลังทอยลูกเต๋า...'
              : charging
                ? `ปล่อยเพื่อทอย! (${chargePct}%)`
                : isBankruptLocked
                  ? 'ติดล้มละลาย (รอก้าววันใหม่)'
                  : bonusRolls > 0
                    ? `ทอยฟรีเลขเบิ้ล! (+${bonusRolls})`
                    : totalAvailableRolls > 0
                      ? `กดค้างชาร์จทอยเต๋า (${totalAvailableRolls})`
                      : 'ลูกเต๋าหมด (เดินเพิ่มเพื่อแลก)'}
          </span>
        </div>
      </button>

      {/* Admin Test Roll Controls */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {!adminUnlocked ? (
          <button
            type="button"
            onClick={onRequestAdminUnlock}
            className="px-2.5 py-1 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-purple-400/40 text-[10.5px] font-bold text-purple-200 cursor-pointer transition"
          >
            🧪 โหมดทดลองทอยเต๋า (Admin Test Roll)
          </button>
        ) : (
          <div className="flex items-center gap-1 bg-purple-950/90 border border-amber-300/60 rounded-2xl px-2.5 py-1">
            <button
              type="button"
              disabled={rolling}
              onClick={() => onAdminTestRoll()}
              className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-fuchsia-400 to-amber-300 text-slate-950 font-black text-[11px] cursor-pointer disabled:opacity-50"
            >
              🧪 Test Roll สุ่มทอยฟรี!
            </button>
            {[7, 14].map((stepPreset) => (
              <button
                key={stepPreset}
                type="button"
                disabled={rolling}
                onClick={() => onAdminTestRoll(stepPreset === 14 ? 7 : 7)}
                className="hidden"
              />
            ))}
            <button
              type="button"
              disabled={rolling}
              onClick={() => onAdminTestRoll(7)}
              className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-bold text-amber-200 cursor-pointer"
              title="ทอย 7 แต้มเพื่อทดสอบเดินเข้าช่องมุมถัดไป"
            >
              +7 ช่อง
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
