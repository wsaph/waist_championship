'use client';

import React, { useEffect, useRef, useState } from 'react';
import { FISHING_RARITY_META, type FishingCatch } from '@/lib/fishing_catalog';
import type { ActiveFestivalController } from '@/festivals/useActiveFestival';
import { GAME_MODULES } from '@/games/registry';
import type { IslandGamesController } from '@/games/useIslandGames';
import { FestivalShoreActions } from '@/src/components/hud/festival_hud';
import { GameProximityActions } from '@/src/components/lobby/game_lobby_modal';
import {
  getHouseTierDef,
  type PublicIslandHouse,
  type VacantPlotKind,
} from '@/lib/housing_catalog';
import type { PlayerProfile } from '@/types/game_types';

export interface IslandContextAction {
  id: string;
  icon: string;
  label: string;
  subLabel?: string;
  accent?: 'gold' | 'emerald' | 'sky' | 'rose' | 'purple';
  pulse?: boolean;
  onClick: () => void;
}

export type NearbyVillageTarget =
  | {
      kind: 'owned';
      plotIndex: number;
      house: PublicIslandHouse;
      isOwner: boolean;
    }
  | {
      kind: 'vacant';
      plotIndex: number;
      vacantKind: VacantPlotKind;
    };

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

export interface BuildIslandContextActionsParams {
  nearbySpectator: PlayerProfile | null;
  isPairMenuOpen: boolean;
  isNearGuard: boolean;
  isNearFoodStall: boolean;
  isNearCafe: boolean;
  isNearFortune: boolean;
  isNearQuestBoard: boolean;
  isNearQuestBoardBack?: boolean;
  isNearRealEstate: boolean;
  isNearOcean: boolean;
  nearbyHouse: NearbyVillageTarget | null;
  currentUserOwnsHouse: boolean;
  fishingPhase: 'idle' | 'waiting' | 'bite' | 'reeling';
  games: IslandGamesController;
  festival: ActiveFestivalController;
  onTogglePairMenu: () => void;
  onOpenGuardPrankMenu: () => void;
  onOpenPetCafe: () => void;
  onOpenFortune: () => void;
  onOpenQuestBoard: () => void;
  onOpenContractBoard?: () => void;
  onOpenRealEstateBooth: () => void;
  onEnterOwnHouse: () => void;
  onVisitFriendHouse: (house: PublicIslandHouse) => void;
  onBuyVacantPlot: (plotIndex: number) => void;
  onStartFishing: () => void;
  onReelInFish: () => void;
  onCancelFishing: () => void;
}

/**
 * Builds prioritized contextual actions for the Play-Together right-hand VirtualGamepad cluster.
 * Index 0 becomes the large golden Primary Button; remaining items appear as a single compact chip row above it.
 */
export function buildIslandContextActions(
  params: BuildIslandContextActionsParams
): IslandContextAction[] {
  const {
    nearbySpectator,
    isPairMenuOpen,
    isNearGuard,
    isNearFoodStall,
    isNearCafe,
    isNearFortune,
    isNearQuestBoard,
    isNearQuestBoardBack = false,
    isNearRealEstate,
    isNearOcean,
    nearbyHouse,
    currentUserOwnsHouse,
    fishingPhase,
    games,
    festival,
    onTogglePairMenu,
    onOpenGuardPrankMenu,
    onOpenPetCafe,
    onOpenFortune,
    onOpenQuestBoard,
    onOpenContractBoard,
    onOpenRealEstateBooth,
    onEnterOwnHouse,
    onVisitFriendHouse,
    onBuyVacantPlot,
    onStartFishing,
    onReelInFish,
    onCancelFishing,
  } = params;

  const actions: IslandContextAction[] = [];

  if (fishingPhase === 'bite') {
    actions.push({
      id: 'fishing_bite',
      icon: '❗',
      label: 'ดึงเบ็ด!',
      subLabel: 'ปลากินแล้ว!',
      accent: 'rose',
      pulse: true,
      onClick: onReelInFish,
    });
    return actions;
  }

  if (fishingPhase === 'waiting') {
    actions.push({
      id: 'fishing_reel',
      icon: '🎣',
      label: 'ดึงเบ็ด',
      subLabel: 'รอ ❗ ขึ้นหัว',
      accent: 'sky',
      onClick: onReelInFish,
    });
    actions.push({
      id: 'fishing_cancel',
      icon: '✕',
      label: 'ยกเลิกตกปลา',
      accent: 'rose',
      onClick: onCancelFishing,
    });
    return actions;
  }

  if (fishingPhase === 'reeling') {
    actions.push({
      id: 'fishing_reeling',
      icon: '🎣',
      label: 'กำลังดึง...',
      accent: 'gold',
      onClick: () => {},
    });
    return actions;
  }

  // 1. Sports & Mini-Game Zones (own_zone, guard casino, food_stall shabu)
  if (!isPairMenuOpen) {
    for (const mod of GAME_MODULES) {
      const def = mod.definition;
      const isNear =
        def.proximitySource === 'guard'
          ? isNearGuard
          : def.proximitySource === 'food_stall'
            ? isNearFoodStall
            : Boolean(games.nearZones[def.id]);
      if (!isNear) continue;

      const lobby = games.liveLobbies[def.id];
      const isLockedActive = Boolean(lobby?.status === 'started' && def.singleSessionLock);
      const hasScore =
        isLockedActive &&
        typeof lobby?.scoreLeft === 'number' &&
        typeof lobby?.scoreRight === 'number';

      actions.push({
        id: `game_${def.id}`,
        icon: isLockedActive ? '🔒' : def.emoji,
        label: isLockedActive ? `ดู${def.shortNameTh}` : def.shortNameTh,
        subLabel: isLockedActive
          ? hasScore
            ? `${lobby!.scoreLeft}-${lobby!.scoreRight}`
            : 'กำลังแข่ง'
          : lobby && lobby.count > 0
            ? `${lobby.count}/${lobby.max} คนรอ`
            : 'เข้าสนาม',
        accent: isLockedActive ? 'rose' : 'gold',
        onClick: () =>
          games.openGame({
            gameId: def.id,
            roomCode: lobby?.roomCode || def.defaultRoomCode,
            mode: lobby?.mode || def.defaultMode,
            isHost: false,
          }),
      });
    }
  }

  // 2. Village Houses & Vacant Plots
  if (!isPairMenuOpen && nearbyHouse) {
    if (nearbyHouse.kind === 'owned') {
      if (nearbyHouse.isOwner) {
        actions.push({
          id: 'house_enter_own',
          icon: '🚪',
          label: 'เข้าบ้าน',
          subLabel: 'บ้านของฉัน',
          accent: 'emerald',
          onClick: onEnterOwnHouse,
        });
      } else {
        actions.push({
          id: 'house_visit_friend',
          icon: '🏡',
          label: 'เยี่ยมบ้าน',
          subLabel: nearbyHouse.house.ownerName,
          accent: 'sky',
          onClick: () => onVisitFriendHouse(nearbyHouse.house),
        });
      }
    } else if (!currentUserOwnsHouse) {
      actions.push({
        id: `house_buy_${nearbyHouse.plotIndex}`,
        icon: nearbyHouse.vacantKind === 'ready_built' ? '🏡' : '🪵',
        label: `ซื้อแปลง #${nearbyHouse.plotIndex + 1}`,
        subLabel: `${getHouseTierDef(1).cost.toLocaleString()} 🪙`,
        accent: 'gold',
        pulse: true,
        onClick: () => onBuyVacantPlot(nearbyHouse.plotIndex),
      });
    }
  }

  // 3. Landmark Booths (Real Estate, Pet Café, Fortune Teller, Quest Board)
  if (!isPairMenuOpen && isNearRealEstate) {
    actions.push({
      id: 'real_estate',
      icon: '🏡',
      label: currentUserOwnsHouse ? 'แต่งบ้าน' : 'ซื้อบ้าน',
      subLabel: 'นายหน้า',
      accent: 'gold',
      onClick: onOpenRealEstateBooth,
    });
  }

  if (!isPairMenuOpen && isNearCafe) {
    actions.push({
      id: 'pet_cafe',
      icon: '☕',
      label: 'Pet Café',
      subLabel: 'คาเฟ่สัตว์',
      accent: 'gold',
      onClick: onOpenPetCafe,
    });
  }

  if (!isPairMenuOpen && isNearFortune) {
    actions.push({
      id: 'fortune',
      icon: '🔮',
      label: 'ดูดวงฟรี',
      subLabel: 'แม่หมอ',
      accent: 'purple',
      onClick: onOpenFortune,
    });
  }

  if (!isPairMenuOpen && isNearQuestBoard) {
    const viewContractAction: IslandContextAction | null = onOpenContractBoard
      ? {
          id: 'contract_board',
          icon: '📋',
          label: 'ดูบอร์ด',
          subLabel: 'สัญญาประกาศ',
          accent: 'sky',
          pulse: isNearQuestBoardBack,
          onClick: onOpenContractBoard,
        }
      : null;
    const questAction: IslandContextAction = {
      id: 'quest_board',
      icon: '📜',
      label: 'กระดานเควส',
      subLabel: 'ภารกิจ',
      accent: 'gold',
      onClick: onOpenQuestBoard,
    };
    if (isNearQuestBoardBack && viewContractAction) {
      actions.push(viewContractAction, questAction);
    } else {
      actions.push(questAction);
      if (viewContractAction) actions.push(viewContractAction);
    }
  }

  // 4. Ocean Fishing & Seasonal Festival Shore Actions
  if (!isPairMenuOpen && isNearOcean) {
    actions.push({
      id: 'ocean_fish',
      icon: '🎣',
      label: 'ตกปลา',
      subLabel: 'ริมทะเล',
      accent: 'sky',
      onClick: onStartFishing,
    });
    if (festival.isWorldActive && festival.phase !== 'ended' && festival.definition) {
      actions.push({
        id: `festival_launch_${festival.definition.id}`,
        icon: '🪷',
        label: 'ลอยกระทง',
        subLabel: 'เทศกาล',
        accent: 'gold',
        onClick: festival.openModal,
      });
    }
  }

  if (
    !isPairMenuOpen &&
    festival.isWorldActive &&
    festival.phase !== 'ended' &&
    festival.myItemsCount > 0
  ) {
    actions.push({
      id: 'festival_my_items',
      icon: '🔍',
      label: `กระทงฉัน (${festival.myItemsCount})`,
      accent: 'purple',
      onClick: festival.cycleMyItems,
    });
  }

  // 5. Guard & Nearby Player
  if (!isPairMenuOpen && isNearGuard) {
    actions.push({
      id: 'guard_prank',
      icon: '😈',
      label: 'แกล้งพี่ยาม',
      subLabel: 'เลือกมุก',
      accent: 'rose',
      onClick: onOpenGuardPrankMenu,
    });
  }

  if (nearbySpectator) {
    actions.push({
      id: `pair_${nearbySpectator.id}`,
      icon: '🤝',
      label: isPairMenuOpen ? 'ปิดเมนูคู่' : 'ชวนเพื่อน',
      subLabel: nearbySpectator.name,
      accent: 'rose',
      onClick: onTogglePairMenu,
    });
  }

  return actions;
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
  isNearQuestBoardBack?: boolean;
  isNearRealEstate?: boolean;
  isNearOcean: boolean;
  nearbyHouse?: NearbyVillageTarget | null;
  currentUserOwnsHouse?: boolean;
  fishingPhase: 'idle' | 'waiting' | 'bite' | 'reeling';
  fishingResult: FishingResultState | null;
  quickStatusInput: string;
  togglingRoam: boolean;
  canTogglePetWalk?: boolean;
  isWalkingPet?: boolean;
  /** True when VirtualGamepad is active on screen (touch mode / Play Together layout). */
  useTouchGamepadLayout?: boolean;
  games: IslandGamesController;
  festival: ActiveFestivalController;
  onTogglePairMenu: () => void;
  onCopyNearbyActivity: (animType: string, label: string) => void;
  onSelectGroupPairActivity: (animType: string, label: string) => void;
  onOpenGuardPrankMenu: () => void;
  onOpenPetCafe: () => void;
  onOpenFortune: () => void;
  onOpenQuestBoard: () => void;
  onOpenContractBoard?: () => void;
  onOpenRealEstateBooth?: () => void;
  onEnterOwnHouse?: () => void;
  onVisitFriendHouse?: (house: PublicIslandHouse) => void;
  onBuyVacantPlot?: (plotIndex: number) => void;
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
  isNearQuestBoardBack = false,
  isNearRealEstate = false,
  isNearOcean,
  nearbyHouse,
  currentUserOwnsHouse = false,
  fishingPhase,
  fishingResult,
  quickStatusInput,
  togglingRoam,
  canTogglePetWalk = false,
  isWalkingPet = false,
  useTouchGamepadLayout = false,
  games,
  festival,
  onTogglePairMenu,
  onCopyNearbyActivity,
  onSelectGroupPairActivity,
  onOpenGuardPrankMenu,
  onOpenPetCafe,
  onOpenFortune,
  onOpenQuestBoard,
  onOpenContractBoard,
  onOpenRealEstateBooth,
  onEnterOwnHouse,
  onVisitFriendHouse,
  onBuyVacantPlot,
  onStartFishing,
  onReelInFish,
  onCancelFishing,
  onClearFishingResult,
  onQuickStatusFocusChange,
  onQuickStatusChange,
  onOpenRadialMenu,
  onToggleRoam,
}: IslandProximityHudProps) {
  const [isQuickChatOverlayOpen, setIsQuickChatOverlayOpen] = useState(false);
  const overlayInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (walkingSpectatorId === null) {
      setIsQuickChatOverlayOpen(false);
    }
  }, [walkingSpectatorId]);

  useEffect(() => {
    if (isQuickChatOverlayOpen) {
      requestAnimationFrame(() => overlayInputRef.current?.focus());
    }
  }, [isQuickChatOverlayOpen]);

  if (walkingSpectatorId === null) return null;

  const walker = players.find((pl) => pl.id === walkingSpectatorId);
  const showPetWalkBtn = Boolean(walker && walker.id === currentUserId && canTogglePetWalk);

  return (
    <>
      {/* Compact Circular Icon Strip (💬, 🎡, 🐾) for Mobile/iPad (< xl) or Touch Gamepad Mode */}
      <div
        className={`${
          useTouchGamepadLayout
            ? 'flex left-3 sm:left-6 bottom-[136px] sm:bottom-[158px]'
            : 'flex xl:hidden left-3 bottom-3'
        } fixed pb-safe z-30 items-center gap-1.5 pointer-events-auto select-none`}
      >
        <button
          type="button"
          onClick={() => setIsQuickChatOverlayOpen((v) => !v)}
          className={`w-10 h-10 rounded-full rpg-panel flex items-center justify-center text-base cursor-pointer transition active:scale-95 ${
            isQuickChatOverlayOpen || quickStatusInput.trim()
              ? 'ring-2 ring-amber-300 text-amber-200'
              : 'text-white'
          }`}
          title="พิมพ์คำพูดบนหัวตัวละคร"
          aria-label="พิมพ์คำพูดบนหัวตัวละคร"
        >
          <span>💬</span>
        </button>

        <button
          type="button"
          onClick={onOpenRadialMenu}
          className="w-10 h-10 rounded-full rpg-panel flex items-center justify-center text-base cursor-pointer transition active:scale-95 hover:brightness-110"
          title="สุ่มเปลี่ยนกิจกรรมริมหาด"
          aria-label="เปลี่ยนกิจกรรมริมหาด"
        >
          <span>🎡</span>
        </button>

        {showPetWalkBtn && (
          <button
            type="button"
            onClick={onToggleRoam}
            disabled={togglingRoam}
            className={`w-10 h-10 rounded-full border-2 border-amber-300 shadow-lg flex items-center justify-center text-base cursor-pointer transition active:scale-95 disabled:opacity-55 ${
              isWalkingPet
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-amber-400 text-slate-950'
            }`}
            title={
              isWalkingPet
                ? 'เก็บป้ายในลู่ แล้วส่งสัตว์เลี้ยงกลับไปวิ่งแข่งต่อ'
                : 'ปักป้ายประจำตัวไว้ในลู่ แล้วพาสัตว์เลี้ยงออกมาเดินเล่นด้วยกัน'
            }
            aria-label={isWalkingPet ? 'ส่งสัตว์เลี้ยงกลับลู่' : 'พาสัตว์เลี้ยงเดินเล่น'}
          >
            <span>{isWalkingPet ? '🏁' : '🐾'}</span>
          </button>
        )}
      </div>

      {/* Floating Overlay Input Bar when tapping 💬 on Mobile/iPad/Touch (never collides with VirtualGamepad or keyboard) */}
      {isQuickChatOverlayOpen && (
        <div
          className="fixed inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-[min(92vw,400px)] z-40 pointer-events-auto"
          style={{ top: 'calc(var(--header-h, 48px) + env(safe-area-inset-top, 0px) + 52px)' }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setIsQuickChatOverlayOpen(false);
              onQuickStatusFocusChange(false);
            }}
            className="rpg-panel rounded-2xl px-3 py-2 flex items-center gap-2 shadow-2xl"
          >
            <span className="text-sm shrink-0" title={walker?.name}>
              {walker?.emoji || '💬'}
            </span>
            <input
              ref={overlayInputRef}
              type="text"
              maxLength={60}
              placeholder="💬 พิมพ์คำพูดบนหัว..."
              value={quickStatusInput}
              onFocus={() => onQuickStatusFocusChange(true)}
              onBlur={() => onQuickStatusFocusChange(false)}
              onChange={(e) => onQuickStatusChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsQuickChatOverlayOpen(false);
                  onQuickStatusFocusChange(false);
                }
              }}
              className="flex-1 min-w-0 bg-slate-950 text-amber-100 placeholder:text-slate-400 border border-amber-400/70 focus:border-amber-300 outline-none rounded-xl px-2.5 py-1.5 text-xs font-semibold"
            />
            {quickStatusInput && (
              <button
                type="button"
                onClick={() => onQuickStatusChange('')}
                className="px-2 py-1 rounded-lg bg-slate-800 text-amber-200 text-[11px] font-extrabold cursor-pointer shrink-0"
                title="ล้างข้อความ"
              >
                ล้าง
              </button>
            )}
            <button
              type="submit"
              className="rpg-btn-gold px-3 py-1 rounded-xl text-xs font-extrabold cursor-pointer shrink-0"
            >
              ตกลง
            </button>
          </form>
        </div>
      )}

      {/* Center-Bottom Overlay Stack: Pair Menu, Fishing Status/Result, & Desktop (PC) Proximity + Chat Bar */}
      <div
        className={`fixed ${
          useTouchGamepadLayout
            ? 'bottom-[138px] sm:bottom-[156px]'
            : 'bottom-3 sm:bottom-4'
        } pb-safe left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 max-w-[94vw] pointer-events-none`}
      >
        {nearbySpectator && isPairMenuOpen && (
          <div className="neo-card bg-white rounded-2xl p-2.5 space-y-2 shadow-[4px_4px_0px_#18181B] pointer-events-auto">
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

        {/* Proximity Action Pills (shown in center-bottom ONLY on non-touch desktop mode; touch mode docks them onto right VirtualGamepad!) */}
        {!useTouchGamepadLayout && fishingPhase === 'idle' && !fishingResult && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-[94vw] pointer-events-auto">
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

            {!isPairMenuOpen && isNearQuestBoard && isNearQuestBoardBack && onOpenContractBoard && (
              <button
                type="button"
                onClick={onOpenContractBoard}
                className="neo-btn bg-gradient-to-r from-sky-200 via-white to-amber-200 text-slate-950 border-2 border-slate-900 font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
              >
                📋 ดูบอร์ด<span className="hidden sm:inline"> • สัญญาประกาศ!</span>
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

            {!isPairMenuOpen && isNearQuestBoard && !isNearQuestBoardBack && onOpenContractBoard && (
              <button
                type="button"
                onClick={onOpenContractBoard}
                className="neo-btn bg-gradient-to-r from-sky-200 via-white to-amber-200 text-slate-950 border-2 border-slate-900 font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
              >
                📋 ดูบอร์ด<span className="hidden sm:inline"> • สัญญาประกาศ!</span>
              </button>
            )}

            {!isPairMenuOpen && isNearRealEstate && onOpenRealEstateBooth && (
              <button
                type="button"
                onClick={onOpenRealEstateBooth}
                className="neo-btn bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 text-slate-950 border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
              >
                🏡 ซุ้มนายหน้าขายบ้าน • {currentUserOwnsHouse ? 'อัปเกรด/แต่งบ้าน' : 'ซื้อบ้าน 3D!'}
              </button>
            )}

            {!isPairMenuOpen && nearbyHouse && (
              nearbyHouse.kind === 'owned' ? (
                nearbyHouse.isOwner && onEnterOwnHouse ? (
                  <button
                    type="button"
                    onClick={onEnterOwnHouse}
                    className="neo-btn bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-300 text-slate-950 border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
                  >
                    🚪 เข้าบ้านของ {nearbyHouse.house.ownerName}
                  </button>
                ) : onVisitFriendHouse ? (
                  <button
                    type="button"
                    onClick={() => onVisitFriendHouse(nearbyHouse.house)}
                    className="neo-btn bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-200 text-slate-950 border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap"
                  >
                    🚪 เข้าบ้านของ {nearbyHouse.house.ownerName}
                  </button>
                ) : (
                  <div className="bg-slate-950/90 text-amber-200 border-2 border-amber-400/70 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] sm:text-xs px-3.5 py-1.5 rounded-full shadow-lg whitespace-nowrap">
                    🏡 {nearbyHouse.house.houseName || `บ้านของ ${nearbyHouse.house.ownerName}`}
                  </div>
                )
              ) : !currentUserOwnsHouse && onBuyVacantPlot ? (
                <button
                  type="button"
                  onClick={() => onBuyVacantPlot(nearbyHouse.plotIndex)}
                  className="neo-btn bg-gradient-to-r from-amber-300 via-yellow-300 to-emerald-400 text-slate-950 border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-[11.5px] sm:text-sm px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap animate-pulse"
                >
                  {nearbyHouse.vacantKind === 'ready_built'
                    ? `🏡 ซื้อบ้านแปลง #${nearbyHouse.plotIndex + 1} (${getHouseTierDef(1).cost.toLocaleString()} 🪙)`
                    : `🪵 ซื้อที่ดินแปลง #${nearbyHouse.plotIndex + 1} สร้างบ้าน (${getHouseTierDef(1).cost.toLocaleString()} 🪙)`}
                </button>
              ) : (
                <div className="bg-slate-950/90 text-emerald-200 border-2 border-emerald-400/70 font-[family-name:var(--font-kanit)] font-extrabold text-[11px] sm:text-xs px-3.5 py-1.5 rounded-full shadow-lg whitespace-nowrap">
                  🏷️ แปลง #{nearbyHouse.plotIndex + 1} ว่างอยู่ • คุณมีบ้านของตัวเองแล้ว!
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
              className={`rpg-panel rounded-2xl px-3.5 py-2.5 shadow-2xl border-2 ${rMeta.cardBorderClass} max-w-[92vw] w-[320px] sm:w-[360px] pointer-events-auto`}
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
                    <span className="text-cyan-300">เข้าสู่ระบบเพื่อสะสมเหรียญ!</span>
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
          <div className="flex flex-col items-center gap-1.5 pointer-events-auto">
            {!useTouchGamepadLayout && (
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
            )}
            <span className="text-[11px] font-bold text-cyan-100/90 bg-black/65 border border-cyan-400/40 px-3 py-0.5 rounded-full">
              👀 รอจนตัวละครสั่นและขึ้น ❗ บนหัวค่อยกดดึง!
            </span>
          </div>
        )}

        {fishingPhase === 'bite' && !useTouchGamepadLayout && (
          <button
            type="button"
            onClick={onReelInFish}
            className="pointer-events-auto neo-btn bg-gradient-to-r from-red-500 via-amber-400 to-yellow-300 text-black border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-sm sm:text-base px-6 py-2.5 rounded-full cursor-pointer shadow-[0_0_24px_rgba(250,204,21,0.9)] animate-bounce"
          >
            ❗ กดดึงเบ็ดเลย!! <span className="hidden sm:inline text-xs">(Space)</span> 🎣
          </button>
        )}

        {fishingPhase === 'reeling' && (
          <div className="bg-slate-950/90 border-2 border-amber-400 rounded-full px-4 py-1.5 text-xs font-extrabold text-amber-200 shadow-xl pointer-events-auto">
            🎣 กำลังดึงเบ็ดขึ้นมา...
          </div>
        )}

        {/* Desktop PC (xl+ & non-touch): Classic Compact Single-Row Bottom-Center Chat & Action Bar */}
        {!useTouchGamepadLayout && (
          <div className="hidden xl:flex neo-card bg-[#18181B] text-white rounded-2xl px-4 py-2 items-center justify-center gap-2 pointer-events-auto">
            <span className="text-xs font-extrabold text-[#BEF264] whitespace-nowrap">
              🏖️ {walker?.emoji} {walker?.name}
            </span>
            <input
              type="text"
              maxLength={60}
              placeholder="💬 พิมพ์คำพูดบนหัว..."
              value={quickStatusInput}
              onFocus={() => onQuickStatusFocusChange(true)}
              onBlur={() => onQuickStatusFocusChange(false)}
              onChange={(e) => onQuickStatusChange(e.target.value)}
              className="bg-white text-black placeholder:text-zinc-500 border-2 border-white rounded-lg px-2.5 py-1 text-xs font-semibold w-44"
            />
            <button
              type="button"
              onClick={onOpenRadialMenu}
              className="bg-[#38BDF8] text-black border-2 border-white rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer whitespace-nowrap"
              title="สุ่มเปลี่ยนกิจกรรมริมหาด"
            >
              🎡 กิจกรรม
            </button>
            {showPetWalkBtn && (
              <button
                type="button"
                onClick={onToggleRoam}
                disabled={togglingRoam}
                className={`${
                  isWalkingPet
                    ? 'bg-emerald-400 text-black'
                    : 'bg-amber-300 text-black'
                } border-2 border-white rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer disabled:opacity-55 whitespace-nowrap`}
                title={
                  isWalkingPet
                    ? 'เก็บป้ายในลู่ แล้วส่งสัตว์เลี้ยงกลับไปวิ่งแข่งต่อ'
                    : 'ปักป้ายประจำตัวไว้ในลู่ แล้วพาสัตว์เลี้ยงออกมาเดินเล่นด้วยกัน'
                }
              >
                {isWalkingPet ? '🏁 ส่งสัตว์เลี้ยงกลับลู่' : '🐾 พาสัตว์เลี้ยงเดินเล่น'}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
