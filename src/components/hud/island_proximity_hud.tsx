'use client';

import React from 'react';
import { FISHING_RARITY_META, type FishingCatch } from '@/lib/fishing_catalog';
import type { ActiveFestivalController } from '@/festivals/useActiveFestival';
import type { IslandGamesController } from '@/games/useIslandGames';
import { FestivalShoreActions } from '@/src/components/hud/festival_hud';
import { GameProximityActions } from '@/src/components/lobby/game_lobby_modal';
import type { PublicIslandHouse } from '@/lib/housing_catalog';
import type { PlayerProfile } from '@/types/game_types';

export const GROUP_PAIR_ACTIVITIES: ReadonlyArray<{ animType: string; label: string }> = [
  { animType: 'soccer_kick', label: '⚽ เตะบอลโกลหนูด้วยกัน' },
  { animType: 'volleyball', label: '🏐 ตีวอลเลย์บอลด้วยกัน' },
  { animType: 'picnic_shabu', label: '🍲 ตั้งวงชาบูด้วยกัน' },
  { animType: 'play_cards', label: '🃏 ตั้งวงเล่นไพ่ด้วยกัน' },
  { animType: 'boxing', label: '🥊 ซ้อมมวยคู่กัน' },
  { animType: 'dumbbell', label: '🏋️ ยกดัมเบลด้วยกัน' },
];

export interface FishingResultState {
  caught: FishingCatch;
  coinsEarned: number;
  dailyRewardCount: number;
  dailyRewardLimit: number;
  quotaReached?: boolean;
}

export interface IslandProximityHudProps {
  walkingSpectatorId: number | null;
  currentUserId: number | null;
  players: PlayerProfile[];
  nearbySpectator: PlayerProfile | null;
  nearbyMeshWorkout?: { animType: string; label: string } | null;
  isPairMenuOpen: boolean;
  isNearGuard: boolean;
  isNearFoodStall: boolean;
  isNearCafe: boolean;
  isNearFortune: boolean;
  isNearQuestBoard: boolean;
  isNearOcean: boolean;
  nearbyHouse?: { house: PublicIslandHouse; isOwner: boolean } | null;
  fishingPhase: 'idle' | 'waiting' | 'bite' | 'reeling';
  fishingResult: FishingResultState | null;
  quickStatusInput: string;
  togglingRoam: boolean;
  games: IslandGamesController;
  festival: ActiveFestivalController;
  onTogglePairMenu: () => void;
  onCopyNearbyActivity: (animType: string, label: string) => void;
  onSelectGroupPairActivity: (animType: string, label: string) => void;
  onOpenGuardPrankMenu: () => void;
  onOpenPetCafe: () => void;
  onOpenFortune: () => void;
  onOpenQuestBoard: () => void;
  onEnterOwnHouse?: () => void;
  onStartFishing: () => void;
  onReelInFish: () => void;
  onCancelFishing: () => void;
  onClearFishingResult: () => void;
  onQuickStatusFocusChange: (focused: boolean) => void;
  onQuickStatusChange: (val: string) => void;
  onOpenRadialMenu: () => void;
  onToggleRoam: () => void;
}

export function IslandProximityHud({
  walkingSpectatorId,
  currentUserId,
  players,
  nearbySpectator,
  nearbyMeshWorkout,
  isPairMenuOpen,
  isNearGuard,
  isNearFoodStall,
  isNearCafe,
  isNearFortune,
  isNearQuestBoard,
  isNearOcean,
  nearbyHouse,
  fishingPhase,
  fishingResult,
  quickStatusInput,
  togglingRoam,
  games,
  festival,
  onTogglePairMenu,
  onCopyNearbyActivity,
  onSelectGroupPairActivity,
  onOpenGuardPrankMenu,
  onOpenPetCafe,
  onOpenFortune,
  onOpenQuestBoard,
  onEnterOwnHouse,
  onStartFishing,
  onReelInFish,
  onCancelFishing,
  onClearFishingResult,
  onQuickStatusFocusChange,
  onQuickStatusChange,
  onOpenRadialMenu,
  onToggleRoam,
}: IslandProximityHudProps) {
  if (walkingSpectatorId === null) return null;

  const walker = players.find((pl) => pl.id === walkingSpectatorId);

  return (
    <div className="fixed bottom-3 sm:bottom-4 pb-safe left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 max-w-[95vw]">
      {nearbySpectator && isPairMenuOpen && (
        <div className="neo-card bg-white rounded-2xl p-2.5 space-y-2 shadow-[4px_4px_0px_#18181B]">
          {nearbyMeshWorkout && (
            <button
              type="button"
              onClick={() =>
                onCopyNearbyActivity(nearbyMeshWorkout.animType, nearbyMeshWorkout.label)
              }
              className="w-full border-2 border-black bg-[#38BDF8] hover:bg-[#7dd3fc] text-black rounded-xl px-3 py-2 text-xs font-extrabold cursor-pointer transition"
            >
              👯 ทำตาม {nearbySpectator.name}: {nearbyMeshWorkout.label}
            </button>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {GROUP_PAIR_ACTIVITIES.map((act) => (
              <button
                key={act.animType}
                type="button"
                onClick={() => onSelectGroupPairActivity(act.animType, act.label)}
                className={`border-2 border-black rounded-xl px-2.5 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                  act.animType === 'volleyball'
                    ? 'bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400 text-black hover:brightness-105 shadow'
                    : act.animType === 'picnic_shabu'
                      ? 'bg-gradient-to-r from-orange-300 via-amber-300 to-red-400 text-black hover:brightness-105 shadow'
                      : act.animType === 'play_cards'
                        ? 'bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 text-black hover:brightness-105 shadow'
                        : 'bg-[#FEF08A] hover:bg-[#FFE600] text-black'
                }`}
              >
                {games.formatPairActivityLabel(act.animType, act.label)}
              </button>
            ))}
          </div>
        </div>
      )}

      {fishingPhase === 'idle' && !fishingResult && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-[94vw]">
          {nearbySpectator && (
            <button
              type="button"
              onClick={onTogglePairMenu}
              className="neo-btn bg-[#FF4D8D] text-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
            >
              🤝 ชวน {nearbySpectator.emoji} {nearbySpectator.name}
              <span className="hidden sm:inline"> ทำกิจกรรม!</span>
            </button>
          )}

          {!isPairMenuOpen && isNearGuard && (
            <button
              type="button"
              onClick={onOpenGuardPrankMenu}
              className="neo-btn bg-gradient-to-r from-rose-500 via-fuchsia-500 to-amber-400 text-white border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
            >
              😈 แกล้งพี่ยาม!
            </button>
          )}

          <GameProximityActions
            games={games}
            isPairMenuOpen={isPairMenuOpen}
            isNearGuard={isNearGuard}
            isNearFoodStall={isNearFoodStall}
          />

          {!isPairMenuOpen && isNearCafe && (
            <button
              type="button"
              onClick={onOpenPetCafe}
              className="neo-btn bg-gradient-to-r from-pink-400 via-amber-300 to-rose-400 text-stone-950 border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
            >
              ☕🐾 คาเฟ่<span className="hidden sm:inline">สัตว์เลี้ยง (Pet Café)!</span>
            </button>
          )}

          {!isPairMenuOpen && isNearFortune && (
            <button
              type="button"
              onClick={onOpenFortune}
              className="neo-btn bg-gradient-to-r from-purple-700 via-fuchsia-600 to-amber-400 text-white border-2 border-amber-200 font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#2e1065] whitespace-nowrap"
            >
              🔮 ดูดวงแม่หมอ<span className="hidden sm:inline">จันทรา (ฟรี!)</span>
            </button>
          )}

          {!isPairMenuOpen && isNearQuestBoard && (
            <button
              type="button"
              onClick={onOpenQuestBoard}
              className="neo-btn bg-gradient-to-b from-[#ffdf6b] via-[#f5a623] to-[#d97706] text-[#3d1b06] border-2 border-[#fff7d6] font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#5c2d0c] whitespace-nowrap"
            >
              📜 กระดานเควส<span className="hidden sm:inline"> • Mission Board!</span>
            </button>
          )}

          {!isPairMenuOpen && nearbyHouse && (
            nearbyHouse.isOwner && onEnterOwnHouse ? (
              <button
                type="button"
                onClick={onEnterOwnHouse}
                className="neo-btn bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-300 text-slate-950 border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
              >
                🚪 เข้าบ้านของฉัน ({nearbyHouse.house.houseName || `Lv.${nearbyHouse.house.tier}`})
              </button>
            ) : (
              <div className="bg-slate-950/90 text-amber-200 border-2 border-amber-400/70 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] sm:text-xs px-3.5 py-1.5 rounded-full shadow-lg whitespace-nowrap">
                🔒 {nearbyHouse.house.houseName || `บ้านของ ${nearbyHouse.house.ownerName}`} (เฉพาะเจ้าของเข้าได้)
              </div>
            )
          )}

          {!isPairMenuOpen && isNearOcean && (
            <button
              type="button"
              onClick={onStartFishing}
              className="neo-btn bg-gradient-to-r from-sky-400 via-cyan-400 to-teal-300 text-slate-950 border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
            >
              🎣 ตกปลา<span className="hidden sm:inline">ริมทะเล!</span>
            </button>
          )}

          <FestivalShoreActions
            festival={festival}
            isNearOcean={isNearOcean}
            fishingPhase={fishingPhase}
            isPairMenuOpen={isPairMenuOpen}
          />
        </div>
      )}

      {fishingResult && (() => {
        const rMeta = FISHING_RARITY_META[fishingResult.caught.rarity];
        return (
          <div
            className={`rpg-panel rounded-2xl px-3.5 py-2.5 shadow-2xl border-2 ${rMeta.cardBorderClass} max-w-[92vw] w-[320px] sm:w-[360px]`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-slate-900/90 border-2 border-amber-300/70 flex items-center justify-center text-2xl shrink-0">
                  {fishingResult.caught.icon}
                </div>
                <div className="min-w-0">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full border text-[9px] font-extrabold mb-0.5 ${rMeta.badgeClass}`}
                  >
                    {rMeta.label}
                  </span>
                  <div className="font-[family-name:var(--font-kanit)] font-extrabold text-sm text-amber-200 truncate">
                    {fishingResult.caught.name}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClearFishingResult}
                className="w-6 h-6 rounded-lg bg-slate-800 hover:bg-rose-600 text-amber-100 text-xs font-extrabold flex items-center justify-center cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>
            <p className="text-[11px] font-semibold text-amber-100/85 mt-1.5 leading-snug">
              {fishingResult.caught.desc}
            </p>
            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-amber-500/25">
              <div className="text-[11px] font-extrabold">
                {fishingResult.coinsEarned > 0 ? (
                  <span className="text-amber-300">
                    +{fishingResult.coinsEarned} 💰 ({fishingResult.dailyRewardCount}/
                    {fishingResult.dailyRewardLimit} วันนี้)
                  </span>
                ) : fishingResult.quotaReached ? (
                  <span className="text-rose-300">
                    👮 พี่ยามจับได้! ครบ {fishingResult.dailyRewardLimit}/
                    {fishingResult.dailyRewardLimit} ครั้งวันนี้แล้ว (แอบตกปั่นพี่ยามต่อได้!)
                  </span>
                ) : (
                  <span className="text-cyan-300">โหมดผู้ชม • ล็อกอินเพื่อสะสมเหรียญ!</span>
                )}
              </div>
              {isNearOcean && fishingPhase === 'idle' && (
                <button
                  type="button"
                  onClick={onStartFishing}
                  className="bg-cyan-400 hover:bg-cyan-300 text-slate-950 border-2 border-black rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer shrink-0"
                >
                  🎣 ตกอีกรอบ
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {fishingPhase === 'waiting' && (
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReelInFish}
              className="neo-btn bg-slate-900/95 hover:bg-slate-800 text-cyan-200 border-2 border-cyan-400 font-[family-name:var(--font-kanit)] font-extrabold text-xs sm:text-sm px-5 py-2 rounded-full cursor-pointer shadow-xl"
            >
              🎣 ดึงเบ็ด <span className="hidden sm:inline opacity-75 text-[11px]">(Space)</span>
            </button>
            <button
              type="button"
              onClick={onCancelFishing}
              className="text-[11px] font-extrabold bg-slate-800/90 hover:bg-rose-600 text-white border border-slate-500 px-3 py-2 rounded-full cursor-pointer"
            >
              ยกเลิก
            </button>
          </div>
          <span className="text-[11px] font-bold text-cyan-100/90 bg-black/55 px-3 py-0.5 rounded-full">
            👀 รอจนตัวละครสั่นและขึ้น ❗ บนหัวค่อยกดดึง!
          </span>
        </div>
      )}

      {fishingPhase === 'bite' && (
        <button
          type="button"
          onClick={onReelInFish}
          className="neo-btn bg-gradient-to-r from-red-500 via-amber-400 to-yellow-300 text-black border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-sm sm:text-base px-6 py-2.5 rounded-full cursor-pointer shadow-[0_0_24px_rgba(250,204,21,0.9)] animate-bounce"
        >
          ❗ กดดึงเบ็ดเลย!! <span className="hidden sm:inline text-xs">(Space)</span> 🎣
        </button>
      )}

      {fishingPhase === 'reeling' && (
        <div className="bg-slate-950/90 border-2 border-amber-400 rounded-full px-4 py-1.5 text-xs font-extrabold text-amber-200 shadow-xl">
          🎣 กำลังดึงเบ็ดขึ้นมา...
        </div>
      )}

      <div className="neo-card bg-[#18181B] text-white rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-2">
        <span className="text-xs font-extrabold text-[#BEF264]">
          🚩 เดินเล่น: {walker?.emoji} {walker?.name}
        </span>
        <input
          type="text"
          maxLength={60}
          placeholder="💬 พิมพ์คำพูดบนหัว..."
          value={quickStatusInput}
          onFocus={() => onQuickStatusFocusChange(true)}
          onBlur={() => onQuickStatusFocusChange(false)}
          onChange={(e) => onQuickStatusChange(e.target.value)}
          className="bg-white text-black placeholder:text-zinc-500 border-2 border-white rounded-lg px-2.5 py-1 text-xs font-semibold w-36 sm:w-44"
        />
        <button
          type="button"
          onClick={onOpenRadialMenu}
          className="bg-[#38BDF8] text-black border-2 border-white rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer"
          title="สุ่มเปลี่ยนกิจกรรมริมหาด"
        >
          🎡 กิจกรรม
        </button>
        {walker && walker.id === currentUserId && walker.isRoaming && (
          <button
            type="button"
            onClick={onToggleRoam}
            disabled={togglingRoam}
            className="bg-emerald-400 text-black border-2 border-white rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer"
            title="เก็บป้ายแล้วพาร่างกลับเข้าลู่วิ่ง"
          >
            🏃 กลับเข้าลู่
          </button>
        )}
      </div>
    </div>
  );
}
