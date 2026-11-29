'use client';

import React, { useState } from 'react';
import {
  TYCOON_BOARD_TILES,
  TYCOON_CARDS,
  TYCOON_ISLAND_BAIL_COST,
  TYCOON_MINIGAME_STAKE,
  getBuildingLevelLabel,
  getTileToll,
  type TycoonCardId,
  type TycoonPlayerView,
  type TycoonTileState,
} from '@/lib/tycoon_rules';
import { DiceRoller } from '@/components/dice_roller';

interface IslandTycoonOverlayProps {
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
      {/* Compact Tycoon Wealth + Cards + Tycoon Top 5 Pill (Top-Right below main header) */}
      {currentPlayer && (
        <div className="fixed top-[58px] md:top-[68px] right-2.5 z-20 flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-1.5 rounded-2xl bg-white/95 border-2 border-slate-900 px-3 py-1.5 shadow-[0_3px_0_#0f172a]">
            <span className="text-xs font-black text-emerald-700">
              💰 {currentPlayer.cash.toLocaleString()}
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

      {/* Inspected Province Title Deed Card */}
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

      {/* Contextual Landing Popups (Buy Deed / Island Bail / Mini-Game / World Sky Warp) */}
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
                <div className="font-black text-rose-600">🏝️ ติดเกาะสามเหลี่ยมเบอร์มิวดา (พัก 1 ตา)</div>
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

      {/* Bottom Center Dice Roller + Roam Toggle (Desktop/iPad, and above mobile nav on phones) */}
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
