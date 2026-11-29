'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  TYCOON_BOARD_TILES,
  TYCOON_CARDS,
  TYCOON_ISLAND_BAIL_COST,
  TYCOON_MINIGAME_STAKE,
  getBuildingLevelLabel,
  getTileToll,
  type TycoonCardId,
  type TycoonEventItem,
  type TycoonPlayerView,
  type TycoonTileState,
} from '@/lib/tycoon_rules';

interface TycoonHudProps {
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
      {/* ==================== TOP GAME-SHOW HEADER BAR ==================== */}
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
              <div className="text-sm font-black leading-none">
                เกมเศรษฐีสายสุขภาพ 3D
              </div>
              <div className="text-[10.5px] font-bold text-amber-950/80 mt-0.5">
                แตะช่องบนกระดานเพื่อดูโฉนด • ตัวหมากคือตัวละครของคุณจริง!
              </div>
            </div>
          </div>
        </div>

        {/* Active Player Glossy Profile & Wealth HUD */}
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
                <div className="text-xs sm:text-sm font-black text-emerald-300">
                  💰 {currentPlayer.cash.toLocaleString()}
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

      {/* ==================== TOP CENTER EVENT BANNER ==================== */}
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

      {/* ==================== LEFT HUD: TOP 5 TYCOON RANKING ==================== */}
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
                const barPct = Math.max(12, Math.min(100, Math.round((p.netWorth / topNetWorth) * 100)));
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
                          <span>💰 {p.cash.toLocaleString()} • 🏠 {p.ownedTileCount} เมือง</span>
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

      {/* ==================== RIGHT HUD: CAMERA & MAGIC CARDS ==================== */}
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

      {/* ==================== INSPECTED PROPERTY TITLE DEED CARD ==================== */}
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

      {/* ==================== CONTEXTUAL LANDING TITLE DEED / ACTION POPUPS ==================== */}
      {currentPlayer && (
        <div className="fixed bottom-36 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-md pointer-events-auto select-none">
          {/* 1. Glossy Title Deed Buy/Upgrade Card */}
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

          {/* 2. Island Trap Bail */}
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

          {/* 3. Mini-Game Arena 1v1 Duel */}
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

          {/* 4. Sky Portal Free Upgrade Tile Picker */}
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
