'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ONSEN_DAILY_BASE_COINS,
  ONSEN_DAILY_FREEZE_BONUS_COINS,
  ONSEN_DAILY_SOAK_REQUIRED_SEC,
  ONSEN_EGG_FREEZE_BONUS_COINS,
  PURCHASEABLE_BATH_BOMBS,
  resolveBathBombDef,
  type OnsenBathBombId,
  type OnsenBathBombState,
  type OnsenEggEvalResult,
  type OnsenPoolTier,
  type OnsenUserDailyStatus,
} from '@/lib/onsen_catalog';
import { GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';

export interface OnsenEggClaimOutcome {
  result: OnsenEggEvalResult;
  coinsEarned: number;
  points: number | null;
  eggRewardCount: number;
  eggDailyLimit: number;
  quotaReached: boolean;
  guestMode?: boolean;
}

export interface OnsenSoakHudProps {
  myTier: OnsenPoolTier | null;
  isRingRoad: boolean;
  batherCount: number;
  soakElapsedSec: number;
  dailyStatus: OnsenUserDailyStatus;
  activeBathBomb: OnsenBathBombState;
  currentUserPoints: number | null;
  isLoggedIn: boolean;
  hokkaidoTempC: number | null;
  claimingSoak: boolean;
  buyingBathBombId: OnsenBathBombId | null;
  splashCooldown: boolean;
  yuzuCooldown: boolean;
  onExitOnsen: () => void;
  onSwitchTier: (tier: OnsenPoolTier) => void;
  onSplash: () => void;
  onFeedYuzu: () => void;
  onClaimDailySoak: () => void;
  onBuyBathBomb: (formulaId: OnsenBathBombId) => void;
  onOpenEggGame: () => void;
}

function formatRemainingMmSs(expiresAtMs: number, nowMs: number): string {
  const sec = Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function OnsenSoakHud({
  myTier,
  isRingRoad,
  batherCount,
  soakElapsedSec,
  dailyStatus,
  activeBathBomb,
  currentUserPoints,
  isLoggedIn,
  hokkaidoTempC,
  claimingSoak,
  buyingBathBombId,
  splashCooldown,
  yuzuCooldown,
  onExitOnsen,
  onSwitchTier,
  onSplash,
  onFeedYuzu,
  onClaimDailySoak,
  onBuyBathBomb,
  onOpenEggGame,
}: OnsenSoakHudProps) {
  const [showBathBombs, setShowBathBombs] = useState(false);
  const [clockNow, setClockNow] = useState(() => Date.now());

  useEffect(() => {
    if (!myTier) {
      setShowBathBombs(false);
      return;
    }
    const iv = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [myTier]);

  if (!myTier) return null;

  const currentTier: OnsenPoolTier = myTier;
  const tierLabel = currentTier === 'upper' ? 'บ่อชั้นบน • เดินเล่นในน้ำได้' : 'บ่อล่าง • เดินเล่นในน้ำได้';
  const bombDef = resolveBathBombDef(activeBathBomb.formulaId);
  const isCustomBombActive =
    activeBathBomb.formulaId !== 'default' && activeBathBomb.expiresAtMs > clockNow;
  const isFreezing = typeof hokkaidoTempC === 'number' && hokkaidoTempC <= 0;
  const potentialDailyCoins =
    ONSEN_DAILY_BASE_COINS + (isFreezing ? ONSEN_DAILY_FREEZE_BONUS_COINS : 0);

  const clampedSec = Math.min(ONSEN_DAILY_SOAK_REQUIRED_SEC, Math.floor(soakElapsedSec));
  const soakPct = Math.min(100, (soakElapsedSec / ONSEN_DAILY_SOAK_REQUIRED_SEC) * 100);
  const canClaimSoak =
    isLoggedIn && !dailyStatus.soakClaimed && soakElapsedSec >= ONSEN_DAILY_SOAK_REQUIRED_SEC;

  return (
    <div className="fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 max-w-[96vw] w-[540px] pointer-events-none">
      {/* Popover: Bath Bomb Formula Selector */}
      {showBathBombs && (
        <div className="pointer-events-auto w-full max-w-[430px] rpg-panel rounded-2xl p-3 border-2 border-cyan-300/80 shadow-2xl animate-fade-in">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <div className="font-[family-name:var(--font-kanit)] font-extrabold text-sm text-amber-200 flex items-center gap-1.5">
                <span>💣 โยนบาธบอมบ์เปลี่ยนสูตรน้ำแร่ทั้งเกาะ</span>
              </div>
              <p className="text-[10.5px] font-semibold text-cyan-100/80">
                เปลี่ยนสีบ่อ + เอฟเฟกต์ลอยน้ำให้ทุกคนบนเกาะเห็นพร้อมกันนาน 15 นาที!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBathBombs(false)}
              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-rose-600 text-white text-xs font-extrabold flex items-center justify-center cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {PURCHASEABLE_BATH_BOMBS.map((b) => {
              const isSelectedActive = isCustomBombActive && activeBathBomb.formulaId === b.id;
              const isBusy = buyingBathBombId === b.id;
              const cantAfford =
                isLoggedIn && currentUserPoints !== null && currentUserPoints < b.cost;
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={!isLoggedIn || Boolean(buyingBathBombId) || cantAfford}
                  onClick={() => {
                    onBuyBathBomb(b.id);
                    setShowBathBombs(false);
                  }}
                  className={`text-left rounded-xl p-2.5 border-2 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    isSelectedActive
                      ? 'bg-cyan-950/90 border-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.45)]'
                      : 'bg-slate-900/90 hover:bg-slate-800/95 border-white/20 hover:border-cyan-300/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <span className="flex items-center gap-1.5 font-[family-name:var(--font-kanit)] font-extrabold text-xs text-white truncate">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/80 shrink-0"
                        style={{ backgroundColor: b.waterHex }}
                      />
                      <span>{b.icon} {b.shortNameTh}</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-amber-300 shrink-0">
                      <span>{isBusy ? '...' : b.cost}</span>
                      <GoldCoinIcon size={12} />
                    </span>
                  </div>
                  <p className="text-[10px] font-medium text-slate-300 leading-snug line-clamp-2">
                    {b.descTh}
                  </p>
                </button>
              );
            })}
          </div>

          {!isLoggedIn && (
            <div className="mt-2 text-center text-[10.5px] font-bold text-amber-300">
              กรุณาเข้าสู่ระบบตัวละครก่อนใช้เหรียญโยนบาธบอมบ์ครับ
            </div>
          )}
        </div>
      )}

      {/* Main Compact Soak Dock */}
      <div className="pointer-events-auto w-full rpg-panel rounded-2xl px-3 py-2.5 border-2 border-cyan-300/75 shadow-[0_12px_36px_rgba(0,0,0,0.65)] space-y-2">
        {/* Top Row: Pool Status + Active Bath Bomb + Bather Count */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-extrabold bg-gradient-to-r ${bombDef.pillBgClass} border border-white/80 shadow-xs`}
            >
              <span>{bombDef.icon}</span>
              <span>{isCustomBombActive ? bombDef.shortNameTh : tierLabel}</span>
              {isCustomBombActive && (
                <span className="opacity-85 text-[10px]">
                  • {formatRemainingMmSs(activeBathBomb.expiresAtMs, clockNow)}
                </span>
              )}
            </span>
            {isCustomBombActive && activeBathBomb.actorName && (
              <span className="text-[10px] font-bold text-cyan-200/85">
                โดย {activeBathBomb.actorEmoji} {activeBathBomb.actorName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full bg-slate-900/90 border border-cyan-400/40 text-cyan-200 font-extrabold text-[10.5px]">
              ♨️ แช่ด้วยกัน {Math.max(1, batherCount)} คน
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onExitOnsen();
              }}
              className="bg-rose-500 hover:bg-rose-400 text-white border-2 border-white rounded-full px-2.5 py-0.5 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] cursor-pointer shadow-xs"
            >
              🚪 ขึ้นจากบ่อ
            </button>
          </div>
        </div>

        {/* Middle Row: Daily 20s Check-in + Detox Progress Strip */}
        {!dailyStatus.soakClaimed ? (
          canClaimSoak ? (
            <button
              type="button"
              disabled={claimingSoak}
              onClick={onClaimDailySoak}
              className="w-full neo-btn bg-gradient-to-r from-amber-300 via-yellow-300 to-emerald-300 text-slate-950 border-2 border-white rounded-xl py-1.5 px-3 font-[family-name:var(--font-kanit)] font-extrabold text-xs sm:text-sm cursor-pointer shadow-[0_3px_0_#000] animate-pulse flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <span>🎁 {claimingSoak ? 'กำลังรับรางวัล...' : `เช็กอินแช่ออนเซ็นครบแล้ว! กดรับ +${potentialDailyCoins}`}</span>
              <GoldCoinIcon size={14} />
              <span className="text-[11px] opacity-90">& คลายแต้มอิ่ม!</span>
            </button>
          ) : (
            <div className="bg-slate-950/85 border border-cyan-400/35 rounded-xl px-2.5 py-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-extrabold text-cyan-100 mb-1">
                <span className="inline-flex items-center gap-1">
                  <span>♨️ แช่ครบ {ONSEN_DAILY_SOAK_REQUIRED_SEC} วิ รับ +{potentialDailyCoins}</span>
                  <GoldCoinIcon size={11} />
                  <span>& คลายแต้มอิ่ม</span>
                  {isFreezing && <span className="text-sky-300">(❄️ โบนัสติดลบ!)</span>}
                </span>
                <span className="text-amber-300 tabular-nums">
                  {isLoggedIn ? `${clampedSec}/${ONSEN_DAILY_SOAK_REQUIRED_SEC} วิ` : 'โหมดผู้ชม'}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden border border-black/60">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 via-teal-300 to-amber-300 transition-all duration-300"
                  style={{ width: `${soakPct}%` }}
                />
              </div>
            </div>
          )
        ) : (
          <div className="flex items-center justify-between bg-emerald-950/60 border border-emerald-400/40 rounded-xl px-2.5 py-1 text-[10.5px] font-bold text-emerald-200">
            <span>✅ เช็กอินแช่ออนเซ็น + ดีท็อกซ์วันนี้เรียบร้อยแล้ว!</span>
            <span className="text-cyan-200/80">ผ่อนคลายตามสบาย ♨️</span>
          </div>
        )}

        {/* Bottom Row: Interactive Onsen Actions */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {isRingRoad && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onSwitchTier(currentTier === 'lower' ? 'upper' : 'lower');
              }}
              className="neo-btn bg-sky-400 hover:bg-sky-300 text-slate-950 border-2 border-white rounded-full px-2.5 py-1 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] cursor-pointer shadow-[0_2px_0_#000]"
            >
              {currentTier === 'lower' ? '🔼 ขึ้นบ่อชั้นบน' : '🔽 ลงบ่อล่าง'}
            </button>
          )}

          <button
            type="button"
            disabled={splashCooldown}
            onClick={(e) => {
              e.currentTarget.blur();
              onSplash();
            }}
            className="neo-btn bg-gradient-to-r from-cyan-400 to-teal-300 text-slate-950 border-2 border-white rounded-full px-2.5 py-1 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] cursor-pointer shadow-[0_2px_0_#000] disabled:opacity-55"
          >
            💧 สาดน้ำ
          </button>

          <button
            type="button"
            disabled={yuzuCooldown}
            onClick={(e) => {
              e.currentTarget.blur();
              onFeedYuzu();
            }}
            className="neo-btn bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 border-2 border-white rounded-full px-2.5 py-1 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] cursor-pointer shadow-[0_2px_0_#000] disabled:opacity-55"
          >
            🍊 โยนส้มให้คาปิบาร่า
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setShowBathBombs((v) => !v);
            }}
            className={`neo-btn border-2 border-white rounded-full px-2.5 py-1 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] cursor-pointer shadow-[0_2px_0_#000] ${
              showBathBombs
                ? 'bg-pink-400 text-slate-950'
                : 'bg-gradient-to-r from-fuchsia-400 to-pink-400 text-slate-950'
            }`}
          >
            💣 บาธบอมบ์
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenEggGame();
            }}
            className="neo-btn bg-gradient-to-r from-yellow-300 to-amber-400 text-slate-950 border-2 border-white rounded-full px-2.5 py-1 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] cursor-pointer shadow-[0_2px_0_#000]"
          >
            🥚 ต้มไข่ออนเซ็น
          </button>
        </div>
      </div>
    </div>
  );
}

export interface OnsenEggModalProps {
  isOpen: boolean;
  dailyStatus: OnsenUserDailyStatus;
  hokkaidoTempC: number | null;
  isLoggedIn: boolean;
  onClose: () => void;
  onSubmitBoil: (tempC: number) => Promise<OnsenEggClaimOutcome | null>;
}

const EGG_MIN_TEMP = 24;
const EGG_MAX_TEMP = 98;
const SWEET_LOW = 65;
const SWEET_HIGH = 72.5;

export function OnsenEggModal({
  isOpen,
  dailyStatus,
  hokkaidoTempC,
  isLoggedIn,
  onClose,
  onSubmitBoil,
}: OnsenEggModalProps) {
  const [phase, setPhase] = useState<'idle' | 'boiling' | 'submitting' | 'result'>('idle');
  const [tempC, setTempC] = useState(EGG_MIN_TEMP);
  const [outcome, setOutcome] = useState<OnsenEggClaimOutcome | null>(null);

  const rafRef = useRef<number | null>(null);
  const startMsRef = useRef<number>(0);
  const speedRef = useRef<number>(12.0);
  const tempRef = useRef<number>(EGG_MIN_TEMP);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopLoop();
      setPhase('idle');
      setTempC(EGG_MIN_TEMP);
      setOutcome(null);
    }
    return stopLoop;
  }, [isOpen, stopLoop]);

  const finishBoil = useCallback(
    async (finalTemp: number) => {
      stopLoop();
      setPhase('submitting');
      const res = await onSubmitBoil(finalTemp);
      setOutcome(res);
      setPhase('result');
    },
    [onSubmitBoil, stopLoop]
  );

  const startBoiling = useCallback(() => {
    stopLoop();
    setOutcome(null);
    setTempC(EGG_MIN_TEMP);
    tempRef.current = EGG_MIN_TEMP;
    // Slight natural geothermal speed variation (~11.5 - 15.0 °C/sec) so every boil tests timing!
    speedRef.current = 11.4 + Math.random() * 3.8;
    startMsRef.current = performance.now();
    setPhase('boiling');

    const tick = (nowMs: number) => {
      const sec = (nowMs - startMsRef.current) / 1000;
      // Gentle acceleration as water heats up
      const nextTemp =
        EGG_MIN_TEMP + sec * speedRef.current + Math.sin(sec * 5.2) * 0.65;
      if (nextTemp >= EGG_MAX_TEMP) {
        tempRef.current = EGG_MAX_TEMP;
        setTempC(EGG_MAX_TEMP);
        void finishBoil(EGG_MAX_TEMP);
        return;
      }
      tempRef.current = nextTemp;
      setTempC(nextTemp);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [finishBoil, stopLoop]);

  const handlePullUp = useCallback(() => {
    if (phase !== 'boiling') return;
    void finishBoil(tempRef.current);
  }, [finishBoil, phase]);

  // Allow pressing Space while boiling for crisp desktop timing!
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (phase === 'idle' || phase === 'result') startBoiling();
        else if (phase === 'boiling') handlePullUp();
      } else if (e.code === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, phase, startBoiling, handlePullUp, onClose]);

  if (!isOpen) return null;

  const pct = Math.max(
    0,
    Math.min(100, ((tempC - EGG_MIN_TEMP) / (EGG_MAX_TEMP - EGG_MIN_TEMP)) * 100)
  );
  const sweetLeftPct = ((SWEET_LOW - EGG_MIN_TEMP) / (EGG_MAX_TEMP - EGG_MIN_TEMP)) * 100;
  const sweetWidthPct = ((SWEET_HIGH - SWEET_LOW) / (EGG_MAX_TEMP - EGG_MIN_TEMP)) * 100;
  const inSweetSpot = tempC >= SWEET_LOW && tempC <= SWEET_HIGH;
  const isFreezing = typeof hokkaidoTempC === 'number' && hokkaidoTempC <= 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="rpg-panel rounded-3xl max-w-md w-full p-5 border-2 border-amber-300/80 shadow-2xl relative space-y-4"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-xl bg-slate-800 hover:bg-rose-600 text-white font-extrabold flex items-center justify-center cursor-pointer"
        >
          ✕
        </button>

        {/* Header */}
        <div className="pr-8">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🥚</span>
            <h3 className="font-[family-name:var(--font-kanit)] text-lg sm:text-xl font-extrabold text-amber-300">
              มินิเกมต้มไข่ออนเซ็น (Onsen Tamago)
            </h3>
          </div>
          <p className="text-xs font-semibold text-cyan-100/85 mt-0.5">
            หย่อนตะกร้าไข่ลงบ่อน้ำพุร้อน แล้วกดยกขึ้นตอน{' '}
            <span className="text-emerald-300 font-extrabold">65.0°C – 72.5°C</span>{' '}
            เพื่อให้ได้ไข่มะตูมเยิ้มๆ ระดับเชฟ!
          </p>
        </div>

        {/* Quota & Weather Info */}
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold bg-slate-950/80 border border-amber-400/35 rounded-xl px-3 py-1.5">
          <span className="text-amber-200">
            🪙 โควตารับเหรียญวันนี้: {dailyStatus.eggRewardCount}/{dailyStatus.eggDailyLimit} ครั้ง
          </span>
          {isFreezing ? (
            <span className="text-sky-300">
              ❄️ อากาศ {hokkaidoTempC}°C (Perfect +{ONSEN_EGG_FREEZE_BONUS_COINS} โบนัส!)
            </span>
          ) : (
            <span className="text-cyan-200/80">♨️ น้ำพุร้อนฮอกไกโด</span>
          )}
        </div>

        {/* Visual Bubbling Onsen Basket Scene */}
        <div className="relative h-36 rounded-2xl overflow-hidden border-2 border-cyan-400/50 bg-gradient-to-b from-slate-900 via-cyan-950/80 to-cyan-600/75 flex flex-col items-center justify-center">
          {/* Rising steam glow */}
          <div
            className={`absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-cyan-400/65 via-teal-300/35 to-transparent transition-opacity ${
              phase === 'boiling' ? 'opacity-100 animate-pulse' : 'opacity-75'
            }`}
          />
          {/* Egg basket */}
          <div
            className={`relative z-10 flex flex-col items-center transition-transform duration-300 ${
              phase === 'boiling' ? 'translate-y-5' : '-translate-y-2'
            }`}
          >
            <div className="w-0.5 h-8 bg-amber-300/80" />
            <div
              className={`px-5 py-2.5 rounded-b-2xl rounded-t-md border-2 border-amber-300 bg-amber-900/90 shadow-lg flex items-center gap-1.5 ${
                phase === 'boiling' ? 'animate-bounce' : ''
              }`}
            >
              <span className="text-2xl">🥚</span>
              <span className="text-2xl">🥚</span>
              <span className="text-2xl">🥚</span>
            </div>
          </div>

          {/* Live Temperature Readout Badge */}
          <div
            className={`absolute top-2.5 left-3 px-2.5 py-1 rounded-full border text-xs font-extrabold tabular-nums ${
              inSweetSpot
                ? 'bg-emerald-400 text-slate-950 border-white shadow-[0_0_16px_rgba(52,211,153,0.9)]'
                : 'bg-slate-950/85 text-amber-200 border-amber-400/50'
            }`}
          >
            🌡️ {tempC.toFixed(1)}°C {inSweetSpot ? '✨ PERFECT!' : ''}
          </div>
        </div>

        {/* Thermometer Bar with Sweet Spot */}
        <div className="space-y-1">
          <div className="relative w-full h-5 rounded-full bg-slate-900 border-2 border-black overflow-hidden">
            {/* Sweet Spot Zone Highlight (65°C - 72.5°C) */}
            <div
              className="absolute top-0 bottom-0 bg-emerald-400/45 border-x-2 border-emerald-300 z-10"
              style={{ left: `${sweetLeftPct}%`, width: `${sweetWidthPct}%` }}
            />
            {/* Temperature Fill */}
            <div
              className={`h-full transition-none ${
                tempC > SWEET_HIGH
                  ? 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500'
                  : inSweetSpot
                    ? 'bg-gradient-to-r from-cyan-400 via-emerald-400 to-yellow-300'
                    : 'bg-gradient-to-r from-sky-500 via-cyan-400 to-amber-300'
              }`}
              style={{ width: `${pct}%` }}
            />
            {/* Live Pointer */}
            <div
              className="absolute top-0 bottom-0 w-1.5 bg-white shadow-[0_0_8px_#fff] z-20 -translate-x-1/2"
              style={{ left: `${pct}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-bold text-slate-300 px-0.5">
            <span>🥚 ดิบ (24°C)</span>
            <span className="text-emerald-300 font-extrabold">🥇 ยางมะตูม (65–72.5°C)</span>
            <span>🪨 สุกแข็ง (98°C)</span>
          </div>
        </div>

        {/* Result Card */}
        {phase === 'result' && outcome && (
          <div className="rounded-2xl bg-slate-950/90 border-2 border-amber-400/70 p-3 space-y-1.5 animate-fade-in">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-extrabold ${outcome.result.badgeClass}`}
              >
                <span>{outcome.result.icon}</span>
                <span>{outcome.result.titleTh}</span>
              </span>
              <span className="text-xs font-extrabold text-cyan-200 tabular-nums">
                {outcome.result.tempC.toFixed(1)}°C
              </span>
            </div>
            <p className="text-xs font-semibold text-amber-100/90 leading-snug">
              {outcome.result.descTh}
            </p>
            <div className="pt-1 border-t border-white/10 text-xs font-extrabold">
              {outcome.coinsEarned > 0 ? (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <span>ได้รับ +{outcome.coinsEarned}</span>
                  <GoldCoinIcon size={13} />
                  <span>
                    ({outcome.eggRewardCount}/{outcome.eggDailyLimit} ครั้งวันนี้)
                  </span>
                </span>
              ) : outcome.quotaReached ? (
                <span className="text-cyan-300">
                  🍳 รับครบโควตา {outcome.eggDailyLimit}/{outcome.eggDailyLimit} ครั้งวันนี้แล้ว (ฝึกต้มเล่นต่อได้ฟรี!)
                </span>
              ) : !isLoggedIn ? (
                <span className="text-cyan-300">เข้าสู่ระบบตัวละครเพื่อสะสมเหรียญต้มไข่นะครับ!</span>
              ) : null}
            </div>
          </div>
        )}

        {/* Primary Action Button */}
        <div className="flex gap-2">
          {phase === 'boiling' ? (
            <button
              type="button"
              onClick={handlePullUp}
              className="w-full neo-btn bg-gradient-to-r from-emerald-400 via-yellow-300 to-amber-400 text-slate-950 border-2 border-white rounded-2xl py-3 font-[family-name:var(--font-kanit)] font-extrabold text-base cursor-pointer shadow-[0_4px_0_#000]"
            >
              ⬆️ ยกตะกร้าไข่ขึ้นเลย! <span className="text-xs opacity-75">(Space)</span>
            </button>
          ) : phase === 'submitting' ? (
            <button
              type="button"
              disabled
              className="w-full bg-slate-800 text-amber-200 border-2 border-amber-400/50 rounded-2xl py-3 font-[family-name:var(--font-kanit)] font-extrabold text-sm"
            >
              ♨️ กำลังตอกไข่ดูความสุก...
            </button>
          ) : (
            <button
              type="button"
              onClick={startBoiling}
              className="w-full neo-btn bg-gradient-to-r from-amber-400 via-orange-400 to-yellow-300 text-slate-950 border-2 border-white rounded-2xl py-3 font-[family-name:var(--font-kanit)] font-extrabold text-base cursor-pointer shadow-[0_4px_0_#000]"
            >
              {phase === 'result' ? '🥚 ต้มไข่ออนเซ็นอีกรอบ!' : '🥚 หย่อนตะกร้าไข่ลงบ่อ!'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
