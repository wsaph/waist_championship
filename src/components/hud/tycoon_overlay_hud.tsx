'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  TYCOON_BOARD_TILES,
  TYCOON_CARDS,
  TYCOON_ISLAND_BAIL_COST,
  TYCOON_MAX_DAILY_DICE,
  TYCOON_MINIGAME_STAKE,
  TYCOON_STEPS_PER_DICE,
  getBuildingLevelLabel,
  getTileToll,
  type TycoonCardId,
  type TycoonEventItem,
  type TycoonPlayerView,
  type TycoonTileState,
} from '@/engine/physics/tycoon_rules';
import { GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';

export interface DiceRollerProps {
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

      <div className="w-60 sm:w-72 h-3.5 rounded-full bg-slate-950/90 border-2 border-white/30 overflow-hidden p-0.5 shadow-inner">
        <div
          className="h-full rounded-full transition-[width] duration-75 bg-gradient-to-r from-sky-400 via-amber-300 to-rose-500"
          style={{ width: `${charging ? chargePct : 0}%` }}
        />
      </div>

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

export interface IslandTycoonOverlayProps {
  visible: boolean;
  isRoaming: boolean;
  players: TycoonPlayerView[];
  tiles: TycoonTileState[];
  currentPlayer: TycoonPlayerView | null;
  inspectedTileIndex: number | null;
  rolling: boolean;
  busy: boolean;
  adminUnlocked: boolean;
  onCloseInspectTile: () => void;
  onRoll: (chargePower: number) => void;
  onClaimStepDice: () => void;
  onAdminTestRoll: (forcedTotal?: number) => void;
  onUnlockAdminPin: (pin: string) => boolean;
  onBuyOrUpgrade: () => void;
  onPayBail: () => void;
  onPlayMiniGame: (sport: 'penalty' | 'volleyball') => void;
  onSkyWarp: (targetTileIndex: number) => void;
  onUseCard: (cardId: TycoonCardId) => void;
  onToggleRoam?: () => void;
  togglingRoam?: boolean;
  onFocusBoard25D?: () => void;
}

export function IslandTycoonOverlay({
  visible,
  isRoaming,
  players,
  tiles,
  currentPlayer,
  inspectedTileIndex,
  rolling,
  busy,
  adminUnlocked,
  onCloseInspectTile,
  onRoll,
  onClaimStepDice,
  onAdminTestRoll,
  onUnlockAdminPin,
  onBuyOrUpgrade,
  onPayBail,
  onPlayMiniGame,
  onSkyWarp,
  onUseCard,
  onToggleRoam,
  togglingRoam,
  onFocusBoard25D,
}: IslandTycoonOverlayProps) {
  const [cardsOpen, setCardsOpen] = useState(false);
  const [rankingOpen, setRankingOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinErr, setPinErr] = useState('');

  if (!visible) return null;

  const currentTileDef = currentPlayer ? TYCOON_BOARD_TILES[currentPlayer.currentTile] : null;
  const currentTileState = currentPlayer ? tiles[currentPlayer.currentTile] : null;

  const inspectedDef = inspectedTileIndex !== null ? TYCOON_BOARD_TILES[inspectedTileIndex] : null;
  const inspectedState = inspectedTileIndex !== null ? tiles[inspectedTileIndex] : null;
  const inspectedOwner =
    inspectedState?.ownerId != null
      ? players.find((p) => p.userId === inspectedState.ownerId) || null
      : null;

  const myUpgradableTiles = currentPlayer
    ? tiles.filter(
        (t) => t.ownerId === currentPlayer.userId && t.buildingLevel > 0 && t.buildingLevel < 3
      )
    : [];

  return (
    <div className="font-[family-name:var(--font-kanit)] select-none">
      {currentPlayer && (
        <div className="fixed top-[58px] md:top-[68px] right-2.5 z-20 flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-1.5 rounded-2xl bg-white/95 border-2 border-slate-900 px-3 py-1.5 shadow-[0_3px_0_#0f172a]">
            <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-700">
              <GoldCoinIcon size={14} />
              <span>{currentPlayer.cash.toLocaleString()}</span>
            </span>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => {
                setRankingOpen((v) => !v);
                setCardsOpen(false);
              }}
              className="text-xs font-black text-amber-700 hover:underline cursor-pointer"
              title="ดูอันดับทรัพย์สินเกมเศรษฐี"
            >
              👑 {currentPlayer.netWorth.toLocaleString()} ▾
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => {
                setCardsOpen((v) => !v);
                setRankingOpen(false);
              }}
              className="px-2 py-0.5 rounded-lg bg-purple-600 text-white text-[11px] font-black cursor-pointer"
            >
              🃏 การ์ด ({currentPlayer.heldCards.length})
            </button>
            {onFocusBoard25D && (
              <button
                type="button"
                onClick={onFocusBoard25D}
                className="px-2 py-0.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white text-[11px] font-black cursor-pointer"
                title="ปรับมุมกล้องดูทั้งกระดาน 40 ช่องแบบ 2.5D"
              >
                🎲 2.5D
              </button>
            )}
          </div>

          {rankingOpen && (
            <div className="w-64 rounded-2xl bg-white/95 border-2 border-slate-900 p-2.5 shadow-[0_5px_0_#0f172a] space-y-1.5">
              <div className="flex items-center justify-between text-xs font-black text-slate-900 border-b border-slate-200 pb-1">
                <span>🌍 มหาเศรษฐีรอบโลก Top 5</span>
                <button
                  type="button"
                  onClick={() => setRankingOpen(false)}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              {players.slice(0, 5).map((p, idx) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between text-[11px] bg-slate-50 rounded-xl px-2 py-1 border border-slate-200"
                >
                  <span className="font-black text-slate-900 truncate">
                    {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}{' '}
                    {p.emoji} {p.name}
                  </span>
                  <span className="font-black text-amber-700 shrink-0">
                    👑 {(p.netWorth / 1000).toFixed(1)}k
                  </span>
                </div>
              ))}
            </div>
          )}

          {cardsOpen && (
            <div className="w-64 rounded-2xl bg-white/95 border-2 border-slate-900 p-2.5 shadow-[0_5px_0_#0f172a] space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-purple-900">
                <span>🃏 การ์ดดวง / แกล้งเพื่อน</span>
                <button
                  type="button"
                  onClick={() => setCardsOpen(false)}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              {currentPlayer.heldCards.length === 0 ? (
                <p className="text-[11px] font-bold text-slate-500 text-center py-2">
                  ยังไม่มีการ์ด (เดินตกช่อง 🃏 การ์ดดวง เพื่อสุ่มรับ!)
                </p>
              ) : (
                <div className="space-y-1.5 max-h-52 overflow-y-auto">
                  {currentPlayer.heldCards.map((cid, i) => {
                    const cDef = TYCOON_CARDS[cid];
                    if (!cDef) return null;
                    return (
                      <div
                        key={`${cid}-${i}`}
                        className="rounded-xl border border-purple-200 bg-purple-50 p-2 space-y-1"
                      >
                        <div className="text-xs font-black text-purple-950">
                          {cDef.icon} {cDef.name}
                        </div>
                        <p className="text-[10px] text-slate-700 leading-tight">
                          {cDef.description}
                        </p>
                        <button
                          type="button"
                          disabled={busy || rolling}
                          onClick={() => {
                            onUseCard(cid);
                            setCardsOpen(false);
                          }}
                          className={`w-full py-1 rounded-lg bg-gradient-to-r ${cDef.accentClass} text-slate-950 border border-slate-900 font-black text-[10.5px] cursor-pointer`}
                        >
                          ⚡ กดใช้ทันที!
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {inspectedDef && inspectedState && (
        <div className="fixed bottom-44 right-2.5 z-30 w-64 rounded-3xl bg-white border-3 border-slate-900 overflow-hidden shadow-[0_6px_0_#0f172a] pointer-events-auto">
          <div
            className="px-3 py-1.5 flex items-center justify-between border-b-2 border-slate-900"
            style={{ backgroundColor: inspectedDef.districtColor }}
          >
            <span className="text-xs font-black text-slate-950 truncate">
              {inspectedDef.icon} #{inspectedDef.index} {inspectedDef.name}
            </span>
            <button
              type="button"
              onClick={onCloseInspectTile}
              className="w-5 h-5 rounded-full bg-white/80 text-slate-900 text-[11px] font-black cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="p-2.5 text-[11px] space-y-1 text-slate-800">
            {inspectedDef.kind === 'property' ? (
              <>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">เจ้าของ:</span>
                  <b>
                    {inspectedOwner ? `${inspectedOwner.emoji} ${inspectedOwner.name}` : 'ยังว่าง'}
                  </b>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">ระดับ:</span>
                  <b className="text-indigo-700">
                    {getBuildingLevelLabel(inspectedState.buildingLevel)}
                  </b>
                </div>
                <div className="rounded-lg bg-slate-100 p-1.5 space-y-0.5 text-[10.5px]">
                  <div className="flex justify-between">
                    <span>🏠 บ้านไม้</span>
                    <b>ค่าผ่านทาง {inspectedDef.baseTolls[0].toLocaleString()}</b>
                  </div>
                  <div className="flex justify-between">
                    <span>🏡 คฤหาสน์</span>
                    <b>ค่าผ่านทาง {inspectedDef.baseTolls[1].toLocaleString()}</b>
                  </div>
                  <div className="flex justify-between text-amber-700">
                    <span>🏰 แลนด์มาร์กทองคำ</span>
                    <b>ค่าผ่านทาง {inspectedDef.baseTolls[2].toLocaleString()}</b>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-slate-600 font-bold">ช่องพิเศษประจำกระดานทัวร์รอบโลก 4 ทวีป</p>
            )}
          </div>
        </div>
      )}

      {!isRoaming && currentPlayer && (
        <div className="fixed bottom-36 md:bottom-32 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-md pointer-events-auto">
          {(currentPlayer.pendingAction === 'can_buy' ||
            currentPlayer.pendingAction === 'can_upgrade') &&
            currentTileDef &&
            currentTileState &&
            currentTileDef.kind === 'property' &&
            (() => {
              const targetLv =
                currentTileState.ownerId === null ? 1 : currentTileState.buildingLevel + 1;
              const cost = currentTileDef.upgradeCosts[targetLv - 1] || currentTileDef.basePrice;
              const nextToll = getTileToll(
                currentTileDef,
                targetLv,
                currentTileState.isFestival
              );
              return (
                <div className="rounded-3xl bg-white border-3 border-slate-900 overflow-hidden shadow-[0_6px_0_#0f172a]">
                  <div
                    className="px-3.5 py-1.5 border-b-2 border-slate-900 flex items-center justify-between"
                    style={{ backgroundColor: currentTileDef.districtColor }}
                  >
                    <span className="text-xs font-black text-slate-950">
                      📜 โฉนดเมือง #{currentTileDef.index} • {currentTileDef.name}
                    </span>
                    <span>{currentTileDef.icon}</span>
                  </div>
                  <div className="p-3 flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-slate-900">
                        {targetLv === 1
                          ? 'ซื้อที่ดินสร้าง Lv.1 บ้านไม้'
                          : `อัปเกรดเป็น ${getBuildingLevelLabel(targetLv)}`}
                      </div>
                      <div className="text-[11px] font-bold text-emerald-700">
                        ค่าผ่านทาง {nextToll.toLocaleString()} Coins
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy || rolling || currentPlayer.cash < cost}
                      onClick={onBuyOrUpgrade}
                      className="px-3.5 py-2 rounded-2xl bg-gradient-to-b from-emerald-400 to-green-500 text-slate-950 border-2 border-slate-900 font-black text-xs whitespace-nowrap shadow-[0_3px_0_#0f172a] cursor-pointer disabled:opacity-50"
                    >
                      {targetLv === 1 ? '🏠 ซื้อเลย' : '🏰 อัปเกรด'} ({cost.toLocaleString()})
                    </button>
                  </div>
                </div>
              );
            })()}

          {currentPlayer.skipTurns > 0 && (
            <div className="rounded-3xl bg-white border-3 border-slate-900 p-3 shadow-[0_5px_0_#0f172a] flex items-center justify-between gap-2 mt-1.5">
              <div className="text-xs text-slate-800">
                <div className="font-black text-rose-600">
                  🏝️ ติดเกาะสามเหลี่ยมเบอร์มิวดา (พัก 1 ตา)
                </div>
                <div className="text-[10.5px]">ประกันตัวออกทันที หรือรอทอยเลขเบิ้ล</div>
              </div>
              <button
                type="button"
                disabled={busy || rolling || currentPlayer.cash < TYCOON_ISLAND_BAIL_COST}
                onClick={onPayBail}
                className="px-3 py-2 rounded-xl bg-amber-300 text-slate-950 font-black text-xs border-2 border-slate-900 cursor-pointer shrink-0 disabled:opacity-50"
              >
                🚤 ประกันตัว ({TYCOON_ISLAND_BAIL_COST.toLocaleString()})
              </button>
            </div>
          )}

          {currentPlayer.pendingAction === 'minigame_duel' && (
            <div className="rounded-3xl bg-white border-3 border-slate-900 p-3 shadow-[0_5px_0_#0f172a] space-y-1.5 mt-1.5">
              <div className="text-xs font-black text-purple-900 text-center">
                🏟️ โคลอสเซียมโรม! ท้าดวลชิงเงิน {TYCOON_MINIGAME_STAKE.toLocaleString()} Coins
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onPlayMiniGame('penalty')}
                  className="py-1.5 rounded-xl bg-emerald-400 text-slate-950 font-black text-xs border-2 border-slate-900 cursor-pointer"
                >
                  ⚽ ดวลจุดโทษ 1v1
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onPlayMiniGame('volleyball')}
                  className="py-1.5 rounded-xl bg-amber-300 text-slate-950 font-black text-xs border-2 border-slate-900 cursor-pointer"
                >
                  🏐 ดวลวอลเลย์บอล
                </button>
              </div>
            </div>
          )}

          {currentPlayer.pendingAction === 'sky_portal' && myUpgradableTiles.length > 0 && (
            <div className="rounded-3xl bg-white border-3 border-slate-900 p-3 shadow-[0_5px_0_#0f172a] space-y-1.5 mt-1.5">
              <div className="text-xs font-black text-sky-800 text-center">
                ✈️ สนามบินนานาชาติ! เลือกเมืองของคุณเพื่อบินไปอัปเกรดฟรี +1 ขั้น
              </div>
              <div className="flex flex-wrap justify-center gap-1.5 max-h-24 overflow-y-auto">
                {myUpgradableTiles.map((st) => {
                  const d = TYCOON_BOARD_TILES[st.tileIndex];
                  return (
                    <button
                      key={st.tileIndex}
                      type="button"
                      disabled={busy}
                      onClick={() => onSkyWarp(st.tileIndex)}
                      className="px-2.5 py-1 rounded-xl bg-sky-100 hover:bg-sky-200 border-2 border-slate-900 text-slate-900 text-[11px] font-black cursor-pointer"
                    >
                      {d.icon} {d.shortName} (Lv.{st.buildingLevel}➔{st.buildingLevel + 1})
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {!isRoaming && currentPlayer && (
        <div className="fixed bottom-[76px] md:bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 pointer-events-auto">
          <DiceRoller
            diceQuota={currentPlayer.diceQuota}
            bonusRolls={currentPlayer.bonusRolls}
            claimableDiceNow={currentPlayer.claimableDiceNow}
            dailyClaimedCount={currentPlayer.dailyClaimedCount}
            isBankruptLocked={currentPlayer.isBankruptLocked}
            rolling={rolling}
            adminUnlocked={adminUnlocked}
            onRoll={onRoll}
            onClaimStepDice={onClaimStepDice}
            onAdminTestRoll={onAdminTestRoll}
            onRequestAdminUnlock={() => {
              setPinInput('');
              setPinErr('');
              setAdminModalOpen(true);
            }}
          />

          {onToggleRoam && (
            <button
              type="button"
              disabled={togglingRoam}
              onClick={onToggleRoam}
              className="hidden md:flex neo-btn bg-gradient-to-r from-cyan-400 to-teal-300 text-slate-950 border-2 border-white font-extrabold text-xs px-3.5 py-1 rounded-full items-center gap-1 cursor-pointer shadow-[0_2px_0_#000]"
            >
              <span>🚩</span>
              <span>ลงจากกระดานไปเดินเล่นริมหาด</span>
            </button>
          )}
        </div>
      )}

      {adminModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAdminModalOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-3xl bg-slate-950 border-2 border-amber-300 p-5 space-y-3 text-amber-50"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-amber-300">
              🧪 เปิดโหมดทดลองทอยเต๋า (Admin)
            </h3>
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="ใส่รหัส Admin PIN"
              className="w-full rounded-xl bg-slate-900 border-2 border-purple-400 px-3 py-2 text-center font-black text-base text-amber-200 outline-none"
            />
            {pinErr && <p className="text-xs font-bold text-rose-400 text-center">{pinErr}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onUnlockAdminPin(pinInput.trim())) {
                    setAdminModalOpen(false);
                  } else {
                    setPinErr('รหัส Admin PIN ไม่ถูกต้อง');
                  }
                }}
                className="py-2 rounded-xl bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
              >
                ปลดล็อก
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export interface TycoonHudProps {
  players: TycoonPlayerView[];
  tiles: TycoonTileState[];
  events: TycoonEventItem[];
  currentPlayer: TycoonPlayerView | null;
  inspectedTileIndex: number | null;
  busy: boolean;
  bannerToast: { headline: string; detail: string } | null;
  onCloseInspectTile: () => void;
  onSelectActiveUser: (userId: number) => void;
  onFocusTile: (tileIndex: number) => void;
  onBuyOrUpgrade: () => void;
  onPayBail: () => void;
  onPlayMiniGame: (sport: 'penalty' | 'volleyball') => void;
  onSkyWarp: (targetTileIndex: number) => void;
  onUseCard: (cardId: TycoonCardId) => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetCamera: () => void;
}

export function TycoonHud({
  players,
  tiles,
  events,
  currentPlayer,
  inspectedTileIndex,
  busy,
  bannerToast,
  onCloseInspectTile,
  onSelectActiveUser,
  onFocusTile,
  onBuyOrUpgrade,
  onPayBail,
  onPlayMiniGame,
  onSkyWarp,
  onUseCard,
  onRotateLeft,
  onRotateRight,
  onZoomIn,
  onZoomOut,
  onResetCamera,
}: TycoonHudProps) {
  const [leaderboardOpen, setLeaderboardOpen] = useState(true);
  const [cardsOpen, setCardsOpen] = useState(false);

  const top5 = players.slice(0, 5);
  const topNetWorth = Math.max(1, top5[0]?.netWorth || 10000);
  const currentTileDef = currentPlayer ? TYCOON_BOARD_TILES[currentPlayer.currentTile] : null;
  const currentTileState = currentPlayer ? tiles[currentPlayer.currentTile] : null;

  const inspectedDef = inspectedTileIndex !== null ? TYCOON_BOARD_TILES[inspectedTileIndex] : null;
  const inspectedState = inspectedTileIndex !== null ? tiles[inspectedTileIndex] : null;
  const inspectedOwner =
    inspectedState?.ownerId != null
      ? players.find((p) => p.userId === inspectedState.ownerId) || null
      : null;

  const myUpgradableTiles = currentPlayer
    ? tiles.filter(
        (t) => t.ownerId === currentPlayer.userId && t.buildingLevel > 0 && t.buildingLevel < 3
      )
    : [];

  return (
    <div className="font-[family-name:var(--font-kanit)]">
      <div className="fixed top-2.5 left-2.5 right-2.5 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none select-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <Link
            href="/"
            className="px-3.5 py-2 rounded-2xl bg-white hover:bg-amber-50 border-3 border-slate-900 text-slate-900 text-xs sm:text-sm font-black shadow-[0_4px_0_#0f172a] flex items-center gap-1.5 transition"
          >
            <span>🏝️</span>
            <span>กลับเกาะหลัก</span>
          </Link>

          <div className="hidden md:flex items-center gap-2.5 px-4 py-1.5 rounded-2xl bg-gradient-to-r from-amber-300 via-yellow-300 to-orange-300 border-3 border-slate-900 text-slate-950 shadow-[0_4px_0_#0f172a]">
            <span className="text-xl">🎲</span>
            <div>
              <div className="text-sm font-black leading-none">เกมเศรษฐีสายสุขภาพ 3D</div>
              <div className="text-[10.5px] font-bold text-amber-950/80 mt-0.5">
                แตะช่องบนกระดานเพื่อดูโฉนด • ตัวหมากคือตัวละครของคุณจริง!
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {players.length > 0 && (
            <div className="flex items-center gap-1.5 rounded-2xl bg-white/95 border-3 border-slate-900 px-2.5 py-1.5 shadow-[0_4px_0_#0f172a]">
              <span className="text-xs font-black text-slate-600 hidden sm:inline">ผู้เล่น:</span>
              <select
                aria-label="เลือกตัวละครผู้เล่น"
                value={currentPlayer?.userId ?? ''}
                onChange={(e) => onSelectActiveUser(Number(e.target.value))}
                className="bg-transparent text-slate-900 text-xs sm:text-sm font-black outline-none cursor-pointer"
              >
                {players.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {p.emoji} {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {currentPlayer && (
            <div className="flex items-center gap-2.5 rounded-2xl bg-gradient-to-b from-slate-900 to-indigo-950 border-3 border-amber-300 px-3.5 py-1.5 shadow-[0_4px_0_#0f172a]">
              {currentTileDef && (
                <button
                  type="button"
                  onClick={() => onFocusTile(currentPlayer.currentTile)}
                  className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-extrabold text-sky-200 cursor-pointer transition"
                  title="ซูมไปที่ตัวละครของคุณ"
                >
                  <span>📍</span>
                  <span>
                    #{currentTileDef.index} {currentTileDef.shortName}
                  </span>
                </button>
              )}
              <div className="text-right">
                <div className="text-[10px] font-bold text-emerald-200/80 leading-none">เงินสด</div>
                <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-black text-emerald-300">
                  <GoldCoinIcon size={14} />
                  <span>{currentPlayer.cash.toLocaleString()}</span>
                </div>
              </div>
              <div className="h-6 w-px bg-white/20" />
              <div className="text-right">
                <div className="text-[10px] font-bold text-amber-200/80 leading-none">
                  ทรัพย์สินรวม
                </div>
                <div className="text-xs sm:text-sm font-black text-amber-300">
                  👑 {currentPlayer.netWorth.toLocaleString()}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {bannerToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 max-w-[92vw] w-[440px] pointer-events-none select-none">
          <div className="rounded-3xl bg-white/95 border-3 border-slate-900 px-4 py-2.5 text-center shadow-[0_6px_0_#0f172a,0_12px_28px_rgba(0,0,0,0.35)]">
            <div className="text-xs sm:text-sm font-black text-purple-900">
              {bannerToast.headline}
            </div>
            {bannerToast.detail && (
              <div className="text-[11px] font-bold text-slate-600 mt-0.5 leading-snug">
                {bannerToast.detail}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="fixed top-16 left-2.5 z-20 w-64 sm:w-72 pointer-events-auto select-none">
        <div className="rounded-3xl bg-white/92 backdrop-blur-md border-3 border-slate-900 shadow-[0_6px_0_#0f172a] overflow-hidden">
          <button
            type="button"
            onClick={() => setLeaderboardOpen((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 border-b-2 border-slate-900 text-left cursor-pointer"
          >
            <span className="text-xs sm:text-sm font-black text-slate-950">
              🏆 อันดับเศรษฐีสายฟิต Top 5
            </span>
            <span className="text-[10.5px] font-black text-slate-800 bg-white/70 px-2 py-0.5 rounded-full">
              {leaderboardOpen ? 'ย่อ ▲' : 'เปิด ▼'}
            </span>
          </button>

          {leaderboardOpen && (
            <div className="p-2.5 space-y-1.5 max-h-[40vh] overflow-y-auto">
              {top5.map((p, idx) => {
                const rankBadge =
                  idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                const isMe = p.userId === currentPlayer?.userId;
                const barPct = Math.max(
                  12,
                  Math.min(100, Math.round((p.netWorth / topNetWorth) * 100))
                );
                return (
                  <button
                    key={p.userId}
                    type="button"
                    onClick={() => onFocusTile(p.currentTile)}
                    className={`w-full text-left rounded-2xl p-2 border-2 transition cursor-pointer ${
                      isMe
                        ? 'bg-amber-100 border-amber-500 shadow-sm'
                        : 'bg-slate-50 border-slate-200 hover:border-sky-400'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-base font-black w-5 text-center shrink-0">
                        {rankBadge}
                      </span>
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-base shrink-0 border-2 border-slate-900 shadow-sm"
                        style={{ backgroundColor: p.colorHex }}
                      >
                        {p.emoji}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-black text-slate-900 truncate">
                            {p.name}
                          </span>
                          <span className="text-xs font-black text-amber-700 shrink-0">
                            👑 {p.netWorth.toLocaleString()}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden my-1">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <GoldCoinIcon size={12} />
                            <span>{p.cash.toLocaleString()} • 🏠 {p.ownedTileCount} เมือง</span>
                          </span>
                          <span className="text-emerald-700">
                            👟 {p.todaySteps.toLocaleString()} ก้าว
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}

              {events.length > 0 && (
                <div className="pt-2 mt-1 border-t border-slate-200 space-y-1">
                  <div className="text-[10.5px] font-black text-purple-700 px-1">
                    📢 เหตุการณ์ล่าสุดบนกระดาน
                  </div>
                  {events.slice(0, 3).map((ev) => (
                    <div
                      key={ev.id}
                      className="text-[10.5px] text-slate-700 bg-slate-100 rounded-xl px-2.5 py-1.5 leading-snug"
                    >
                      <b className="text-slate-900">
                        {ev.actorEmoji} {ev.actorName}:
                      </b>{' '}
                      {ev.summary}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="fixed top-16 right-2.5 z-20 flex flex-col items-end gap-2 pointer-events-auto select-none">
        <div className="rounded-2xl bg-white/92 backdrop-blur-md border-2 border-slate-900 p-1.5 flex flex-col gap-1 shadow-[0_4px_0_#0f172a]">
          {currentPlayer && (
            <button
              type="button"
              onClick={() => onFocusTile(currentPlayer.currentTile)}
              className="w-9 h-9 rounded-xl bg-amber-300 hover:bg-amber-200 border border-slate-900 text-slate-950 text-sm font-black cursor-pointer"
              title="ซูมหาตัวละครของฉัน"
            >
              📍
            </button>
          )}
          <button
            type="button"
            onClick={onRotateLeft}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-sky-100 text-slate-900 text-sm font-black cursor-pointer"
            title="หมุนซ้าย"
          >
            ↺
          </button>
          <button
            type="button"
            onClick={onRotateRight}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-sky-100 text-slate-900 text-sm font-black cursor-pointer"
            title="หมุนขวา"
          >
            ↻
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-sky-100 text-slate-900 text-sm font-black cursor-pointer"
            title="ซูมเข้า"
          >
            ＋
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-sky-100 text-slate-900 text-sm font-black cursor-pointer"
            title="ซูมออก"
          >
            －
          </button>
          <button
            type="button"
            onClick={onResetCamera}
            className="w-9 h-9 rounded-xl bg-sky-200 hover:bg-sky-300 text-slate-900 text-xs font-black cursor-pointer"
            title="มุมมองรวมทั้งกระดาน"
          >
            🗺️
          </button>
        </div>

        {currentPlayer && (
          <button
            type="button"
            onClick={() => setCardsOpen((v) => !v)}
            className="px-3.5 py-2 rounded-2xl bg-gradient-to-r from-fuchsia-500 to-purple-600 border-2 border-slate-900 text-white font-black text-xs shadow-[0_4px_0_#0f172a] cursor-pointer flex items-center gap-1.5"
          >
            <span>🃏</span>
            <span>การ์ดดวง ({currentPlayer.heldCards.length})</span>
          </button>
        )}

        {cardsOpen && currentPlayer && (
          <div className="w-64 rounded-3xl bg-white/95 border-3 border-slate-900 p-3 space-y-2 shadow-[0_6px_0_#0f172a]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-purple-900">🃏 การ์ดดวงในมือคุณ</span>
              <button
                type="button"
                onClick={() => setCardsOpen(false)}
                className="text-xs font-black text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                ✕
              </button>
            </div>
            {currentPlayer.heldCards.length === 0 ? (
              <p className="text-[11px] font-bold text-slate-500 py-2 text-center">
                ยังไม่มีการ์ดในมือ (เดินตกช่อง 🃏 การ์ดดวง เพื่อสุ่มรับการ์ดแกล้งเพื่อน!)
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {currentPlayer.heldCards.map((cid, idx) => {
                  const cDef = TYCOON_CARDS[cid];
                  if (!cDef) return null;
                  return (
                    <div
                      key={`${cid}-${idx}`}
                      className="rounded-2xl border-2 border-purple-200 bg-purple-50 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-black text-purple-950">
                        <span>{cDef.icon}</span>
                        <span>{cDef.name}</span>
                      </div>
                      <p className="text-[10.5px] font-medium text-slate-700 leading-snug">
                        {cDef.description}
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          onUseCard(cid);
                          setCardsOpen(false);
                        }}
                        className={`w-full py-1.5 rounded-xl bg-gradient-to-r ${cDef.accentClass} text-slate-950 border-2 border-slate-900 font-black text-[11px] shadow-[0_2px_0_#0f172a] cursor-pointer disabled:opacity-50`}
                      >
                        ⚡ กดใช้การ์ดนี้เลย!
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {inspectedDef && inspectedState && (
        <div className="fixed bottom-44 left-2.5 z-25 w-68 rounded-3xl bg-white border-3 border-slate-900 overflow-hidden shadow-[0_6px_0_#0f172a] pointer-events-auto select-none">
          <div
            className="px-3.5 py-2 flex items-center justify-between border-b-2 border-slate-900"
            style={{ backgroundColor: inspectedDef.districtColor }}
          >
            <span className="text-xs font-black text-slate-950 truncate">
              {inspectedDef.icon} #{inspectedDef.index} {inspectedDef.name}
            </span>
            <button
              type="button"
              onClick={onCloseInspectTile}
              className="w-6 h-6 rounded-full bg-white/80 text-slate-900 text-xs font-black cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="p-3 text-xs space-y-1.5 text-slate-800">
            {inspectedDef.kind === 'property' ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">เจ้าของโฉนด:</span>
                  <span className="font-black">
                    {inspectedOwner ? `${inspectedOwner.emoji} ${inspectedOwner.name}` : 'ที่ดินว่าง'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-bold">สิ่งก่อสร้าง:</span>
                  <span className="font-black text-indigo-700">
                    {getBuildingLevelLabel(inspectedState.buildingLevel)}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-100 p-2 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span>🏠 Lv.1 บ้านไม้</span>
                    <b>ค่าผ่านทาง {inspectedDef.baseTolls[0].toLocaleString()}</b>
                  </div>
                  <div className="flex justify-between">
                    <span>🏡 Lv.2 คฤหาสน์</span>
                    <b>ค่าผ่านทาง {inspectedDef.baseTolls[1].toLocaleString()}</b>
                  </div>
                  <div className="flex justify-between text-amber-700">
                    <span>🏰 Lv.3 แลนด์มาร์กทองคำ</span>
                    <b>ค่าผ่านทาง {inspectedDef.baseTolls[2].toLocaleString()}</b>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-[11px] font-bold text-slate-600">
                ช่องพิเศษประจำกระดานเกมเศรษฐีสายสุขภาพ
              </p>
            )}
          </div>
        </div>
      )}

      {currentPlayer && (
        <div className="fixed bottom-36 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-md pointer-events-auto select-none">
          {(currentPlayer.pendingAction === 'can_buy' ||
            currentPlayer.pendingAction === 'can_upgrade') &&
            currentTileDef &&
            currentTileState &&
            currentTileDef.kind === 'property' &&
            (() => {
              const targetLv =
                currentTileState.ownerId === null ? 1 : currentTileState.buildingLevel + 1;
              const cost = currentTileDef.upgradeCosts[targetLv - 1] || currentTileDef.basePrice;
              const nextToll = getTileToll(
                currentTileDef,
                targetLv,
                currentTileState.isFestival
              );
              return (
                <div className="rounded-3xl bg-white border-3 border-slate-900 overflow-hidden shadow-[0_8px_0_#0f172a,0_14px_32px_rgba(0,0,0,0.4)]">
                  <div
                    className="px-4 py-2 border-b-2 border-slate-900 flex items-center justify-between"
                    style={{ backgroundColor: currentTileDef.districtColor }}
                  >
                    <span className="text-xs sm:text-sm font-black text-slate-950">
                      📜 โฉนดที่ดิน #{currentTileDef.index} • {currentTileDef.name}
                    </span>
                    <span className="text-lg">{currentTileDef.icon}</span>
                  </div>
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-slate-900">
                        {targetLv === 1
                          ? 'ซื้อที่ดินพร้อมสร้าง Lv.1 บ้านไม้'
                          : `อัปเกรดเป็น ${getBuildingLevelLabel(targetLv)}`}
                      </div>
                      <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
                        เก็บค่าผ่านทางเพื่อนได้รอบละ {nextToll.toLocaleString()} Coins!
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy || currentPlayer.cash < cost}
                      onClick={onBuyOrUpgrade}
                      className="px-4 py-2.5 rounded-2xl bg-gradient-to-b from-emerald-400 to-green-500 text-slate-950 border-2 border-slate-900 font-black text-xs sm:text-sm whitespace-nowrap shadow-[0_3px_0_#0f172a] hover:brightness-105 cursor-pointer disabled:opacity-50"
                    >
                      {targetLv === 1 ? '🏠 ซื้อเลย' : '🏰 อัปเกรด'} ({cost.toLocaleString()})
                    </button>
                  </div>
                </div>
              );
            })()}

          {currentPlayer.skipTurns > 0 && (
            <div className="rounded-3xl bg-white border-3 border-slate-900 p-3.5 shadow-[0_6px_0_#0f172a] flex items-center justify-between gap-3 mt-2">
              <div className="text-xs text-slate-800">
                <div className="font-black text-rose-600">
                  🏝️ ติดเกาะร้าง (พัก {currentPlayer.skipTurns} เทิร์น)
                </div>
                <div className="text-[11px] font-medium">
                  จ่ายประกันตัวออกทันที หรือรอทอยเลขเบิ้ลตาหน้า
                </div>
              </div>
              <button
                type="button"
                disabled={busy || currentPlayer.cash < TYCOON_ISLAND_BAIL_COST}
                onClick={onPayBail}
                className="px-3.5 py-2 rounded-2xl bg-amber-300 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_3px_0_#0f172a] shrink-0 cursor-pointer disabled:opacity-50"
              >
                🚤 ประกันตัว ({TYCOON_ISLAND_BAIL_COST.toLocaleString()})
              </button>
            </div>
          )}

          {currentPlayer.pendingAction === 'minigame_duel' && (
            <div className="rounded-3xl bg-white border-3 border-slate-900 p-3.5 shadow-[0_6px_0_#0f172a] space-y-2 mt-2">
              <div className="text-xs font-black text-purple-900 text-center">
                🏟️ ลานประลองมินิเกม! ท้าดวลเพื่อนชิงเงินรางวัล {TYCOON_MINIGAME_STAKE.toLocaleString()} Coins
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onPlayMiniGame('penalty')}
                  className="py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_2px_0_#0f172a] cursor-pointer"
                >
                  ⚽ ดวลจุดโทษ 1v1
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onPlayMiniGame('volleyball')}
                  className="py-2 rounded-xl bg-gradient-to-r from-amber-300 to-pink-400 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_2px_0_#0f172a] cursor-pointer"
                >
                  🏐 ดวลวอลเลย์บอล
                </button>
              </div>
            </div>
          )}

          {currentPlayer.pendingAction === 'sky_portal' && myUpgradableTiles.length > 0 && (
            <div className="rounded-3xl bg-white border-3 border-slate-900 p-3.5 shadow-[0_6px_0_#0f172a] space-y-2 mt-2">
              <div className="text-xs font-black text-sky-800 text-center">
                🌀 เลือกเมืองของคุณเพื่อวาร์ปไปอัปเกรดแลนด์มาร์กฟรี +1 ระดับ!
              </div>
              <div className="flex flex-wrap justify-center gap-1.5 max-h-28 overflow-y-auto">
                {myUpgradableTiles.map((st) => {
                  const d = TYCOON_BOARD_TILES[st.tileIndex];
                  return (
                    <button
                      key={st.tileIndex}
                      type="button"
                      disabled={busy}
                      onClick={() => onSkyWarp(st.tileIndex)}
                      className="px-3 py-1.5 rounded-xl bg-sky-100 hover:bg-sky-200 border-2 border-slate-900 text-slate-900 text-[11px] font-black cursor-pointer"
                    >
                      {d.icon} {d.shortName} (Lv.{st.buildingLevel}➔{st.buildingLevel + 1})
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
