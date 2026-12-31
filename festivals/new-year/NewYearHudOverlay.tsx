'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FestivalOverlayProps } from '../types';
import {
  CLOUD_DRINKS,
  DEFAULT_NEW_YEAR_CONTROL_STATE,
  FIRECRACKER_TYPES,
  FIREWORK_ANIMALS,
  FIREWORK_STYLES,
  LUCKY_AURA_OPTIONS,
  NEW_YEAR_LIVE_SCREEN_COUNT,
  NY_SIAM_SEE_FORTUNES,
  computeNewYearShowState,
  isValidCloudDrinkId,
  type AuraColorId,
  type FirecrackerTypeId,
  type FireworkAnimalId,
  type FireworkStyleId,
  type NewYearControlState,
  type NewYearWishItem,
} from './catalog';
import type { NewYearSceneUiSnapshot } from './sceneController';

function formatHms(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function NewYearHudOverlay({
  player,
  currentUserId,
  isWalking,
  isSkyGaze,
  onToggleSkyGaze,
  getServerNowMs,
  adminControl,
  sceneUiState,
  items,
  onOpenModal,
  onSceneCommand,
  showToast,
}: FestivalOverlayProps) {
  const ui = sceneUiState as unknown as Partial<NewYearSceneUiSnapshot>;
  const ctrl = (adminControl as NewYearControlState | null) ?? DEFAULT_NEW_YEAR_CONTROL_STATE;

  const [nowTick, setNowTick] = useState(() => getServerNowMs());
  const [openDrawer, setOpenDrawer] = useState<
    null | 'firecrackers' | 'drinks' | 'superstitions' | 'player_firework'
  >(null);

  // Interactive mini-activity state (12 Grapes under table & Counting Money!)
  const [activeRitual, setActiveRitual] = useState<
    null | { kind: 'grapes_12'; count: number } | { kind: 'count_money'; count: number } | { kind: 'siam_see'; fortune: (typeof NY_SIAM_SEE_FORTUNES)[number] } | { kind: 'lucky_aura' }
  >(null);

  const firecrackerCooldownRef = useRef<Record<string, number>>({});
  const fireworkCooldownRef = useRef<number>(0);
  const [selectedFwStyle, setSelectedFwStyle] = useState<FireworkStyleId>('chrysanthemum');
  const [selectedFwAnimal, setSelectedFwAnimal] = useState<FireworkAnimalId | ''>('');
  const [selectedFwColor, setSelectedFwColor] = useState('#FBBF24');

  useEffect(() => {
    const id = setInterval(() => setNowTick(getServerNowMs()), 500);
    return () => clearInterval(id);
  }, [getServerNowMs]);

  const showState = useMemo(
    () => computeNewYearShowState(nowTick, ctrl),
    [nowTick, ctrl]
  );

  const myLatestWish = useMemo(() => {
    const list = items as NewYearWishItem[];
    if (!currentUserId) return null;
    return list.find((w) => w.userId === currentUserId) ?? null;
  }, [items, currentUserId]);

  const handleTriggerFirecracker = (typeId: FirecrackerTypeId) => {
    const meta = FIRECRACKER_TYPES.find((f) => f.id === typeId);
    if (!meta) return;
    const now = Date.now();
    const readyAt = firecrackerCooldownRef.current[typeId] ?? 0;
    if (now < readyAt) {
      showToast('⏳', 'รอแป๊บนะ!', `จุด${meta.name}ได้อีกทีใน ${Math.ceil((readyAt - now) / 1000)} วิ`);
      return;
    }
    firecrackerCooldownRef.current[typeId] = now + meta.cooldownMs;
    onSceneCommand('firecracker', { type: typeId });
  };

  const handleLaunchCustomFirework = (useMyWish: boolean) => {
    const now = Date.now();
    if (now < fireworkCooldownRef.current) {
      showToast(
        '⏳',
        'กำลังบรรจุดินปืนพลุ!',
        `ยิงได้อีกทีใน ${Math.ceil((fireworkCooldownRef.current - now) / 1000)} วิ`
      );
      return;
    }
    fireworkCooldownRef.current = now + 4000;
    onSceneCommand('launch_player_firework', {
      styleId: selectedFwStyle,
      animalId: !useMyWish && selectedFwAnimal ? selectedFwAnimal : undefined,
      colorHex: useMyWish && myLatestWish ? myLatestWish.colorHex : selectedFwColor,
      wishText: useMyWish && myLatestWish ? myLatestWish.wishText : '',
      senderName: `${player.emoji} ${player.name}`,
    });
    showToast('🎆', 'ยิงพลุขึ้นฟ้าแล้ว!', 'เงยหน้ามองท้องฟ้าได้เลย!');
  };

  const startRitual = (kind: 'grapes_12' | 'count_money' | 'siam_see' | 'lucky_aura') => {
    setOpenDrawer(null);
    if (kind === 'grapes_12') {
      onSceneCommand('superstition_start', { kind: 'grapes_12' });
      setActiveRitual({ kind: 'grapes_12', count: 0 });
    } else if (kind === 'count_money') {
      onSceneCommand('superstition_start', { kind: 'count_money' });
      setActiveRitual({ kind: 'count_money', count: 0 });
    } else if (kind === 'siam_see') {
      const f =
        NY_SIAM_SEE_FORTUNES[Math.floor(Math.random() * NY_SIAM_SEE_FORTUNES.length)];
      onSceneCommand('superstition_complete', {
        auraId: 'lucky_purple',
        bubble: `🔮 เซียมซี${f.grade}`,
      });
      setActiveRitual({ kind: 'siam_see', fortune: f });
    } else {
      setActiveRitual({ kind: 'lucky_aura' });
    }
  };

  const handleRitualTap = () => {
    if (!activeRitual) return;
    if (activeRitual.kind === 'grapes_12') {
      const next = activeRitual.count + 1;
      onSceneCommand('superstition_step', { step: next });
      if (next >= 12) {
        onSceneCommand('superstition_complete', {
          auraId: 'pink_heart',
          bubble: '🍇 กินองุ่นครบ 12 เม็ดใต้โต๊ะแล้ว!! ขอให้สมหวังความรักปี 2027 💖',
        });
        showToast('💖', 'กินองุ่นครบ 12 เม็ดแล้ว!', 'ได้รับออร่าหัวใจสีชมพูรับปีใหม่ 2027!');
        setActiveRitual(null);
      } else {
        setActiveRitual({ kind: 'grapes_12', count: next });
      }
    } else if (activeRitual.kind === 'count_money') {
      const next = activeRitual.count + 1;
      onSceneCommand('superstition_step', { step: next });
      if (next >= 10) {
        onSceneCommand('superstition_complete', {
          auraId: 'gold_wealth',
          bubble: '💵 นับแบงก์รับทรัพย์ครบแล้ว!! ปี 2027 รวย ๆ เฮง ๆ 💰✨',
        });
        showToast('💰', 'นับเงินรับทรัพย์สำเร็จ!', 'ได้รับออร่าทองสายเปย์รับปี 2027!');
        setActiveRitual(null);
      } else {
        setActiveRitual({ kind: 'count_money', count: next });
      }
    }
  };

  const isHoldingDrink = isValidCloudDrinkId(ui.heldProp);

  return (
    <>
      {/* 1. Compact Top Countdown Banner + Sky-Gaze & Quick Party Pills */}
      <div className="fixed top-[58px] left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-1.5 px-2 max-w-[96vw]">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
          {/* Live Countdown / Show Status Pill */}
          <div
            className={`rounded-full border px-3 py-1 text-[11px] sm:text-xs font-black shadow-lg backdrop-blur-md flex items-center gap-1.5 ${
              showState.phase === 'countdown_10s'
                ? 'bg-rose-600/90 border-amber-200 text-white animate-pulse'
                : showState.isFireworksActive
                  ? 'bg-gradient-to-r from-indigo-950/90 via-purple-900/90 to-amber-900/90 border-amber-300 text-amber-200'
                  : 'bg-slate-950/80 border-indigo-400/60 text-amber-200'
            }`}
          >
            <span>{showState.isFireworksActive ? '🎆' : '☁️'}</span>
            {showState.phase === 'countdown_10s' ? (
              <span>นับถอยหลังปีใหม่ 2027: {showState.countdownSec} วิ!!</span>
            ) : showState.isFireworksActive ? (
              <span>
                โชว์พลุปีใหม่ 2027 ({showState.phase === 'act1_opening' ? 'องก์เปิดตัว' : showState.phase === 'act3_finale' ? 'Grand Finale!' : 'พลุสัตว์ & คำอวยพร'})
              </span>
            ) : showState.phase === 'post_show' ? (
              <span>✨ สวัสดีปีใหม่ 2027 บนลานก้อนเมฆ!</span>
            ) : (
              <span>
                เคาท์ดาวน์ 2027:{' '}
                <span className="font-mono text-white">{formatHms(showState.msToMidnight)}</span>
              </span>
            )}
          </div>

          {/* Sky-Gaze Camera Button */}
          <button
            type="button"
            onClick={onToggleSkyGaze}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-black shadow cursor-pointer transition ${
              isSkyGaze
                ? 'bg-amber-400 border-white text-slate-950'
                : 'bg-slate-950/80 border-sky-400/60 text-sky-200 hover:bg-slate-900'
            }`}
          >
            👀 {isSkyGaze ? 'มองปกติ' : 'แหงนมองฟ้าชมพลุ'}
          </button>

          {/* Wish Box Button */}
          <button
            type="button"
            onClick={() => {
              setOpenDrawer(null);
              if (activeRitual) {
                onSceneCommand('superstition_cancel');
                setActiveRitual(null);
              }
              onOpenModal();
            }}
            className="rounded-full border border-pink-400/60 bg-indigo-950/85 hover:bg-indigo-900 px-2.5 py-1 text-[11px] font-black text-pink-200 shadow cursor-pointer"
          >
            ✨ ฝากคำอวยพรพลุ
          </button>

          {/* Player Firework Launch Button (Active during 00:00-00:30 or Admin Preview!) */}
          {showState.isFireworksActive && (
            <button
              type="button"
              onClick={() =>
                setOpenDrawer((d) => (d === 'player_firework' ? null : 'player_firework'))
              }
              className="rounded-full border border-amber-200 bg-gradient-to-r from-amber-400 to-pink-400 text-slate-950 px-3 py-1 text-[11px] font-black shadow-lg cursor-pointer animate-bounce"
            >
              🎆 ยิงพลุของฉัน!
            </button>
          )}
        </div>
      </div>

      {/* 2. Bottom Context-Sensitive Cloud Platform Action Bar (stacked cleanly above island bottom dock) */}
      {isWalking && (
        <div className="fixed bottom-[96px] sm:bottom-[80px] xl:bottom-[86px] left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-2 max-w-[96vw]">
          {/* Expandable Drawers */}
          {openDrawer === 'firecrackers' && (
            <div className="pointer-events-auto rounded-2xl border border-amber-400/60 bg-slate-950/92 backdrop-blur-md p-2.5 shadow-2xl w-[330px] max-w-[92vw] space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-amber-300">
                <span>🧨 เลือกจุดประทัดฟรี! (ซิงค์ทุกคนเห็น)</span>
                <button
                  type="button"
                  onClick={() => setOpenDrawer(null)}
                  className="text-slate-400 hover:text-white cursor-pointer px-1"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {FIRECRACKER_TYPES.map((fc) => (
                  <button
                    key={fc.id}
                    type="button"
                    onClick={() => handleTriggerFirecracker(fc.id)}
                    className="rounded-xl bg-slate-900 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-300 px-2.5 py-2 text-left cursor-pointer transition"
                  >
                    <div className="text-xs font-black text-white flex items-center gap-1">
                      <span>{fc.emoji}</span>
                      <span className="truncate">{fc.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 line-clamp-1 mt-0.5">{fc.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {openDrawer === 'drinks' && (
            <div className="pointer-events-auto rounded-2xl border border-pink-400/60 bg-slate-950/92 backdrop-blur-md p-2.5 shadow-2xl w-[330px] max-w-[92vw] space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-pink-300">
                <span>🍺 บูธเครื่องดื่มก้อนเมฆ (หยิบฟรี!)</span>
                <button
                  type="button"
                  onClick={() => setOpenDrawer(null)}
                  className="text-slate-400 hover:text-white cursor-pointer px-1"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {CLOUD_DRINKS.map((dr) => (
                  <button
                    key={dr.id}
                    type="button"
                    onClick={() => {
                      onSceneCommand('grab_drink', { drinkId: dr.id });
                      setOpenDrawer(null);
                    }}
                    className="rounded-xl bg-slate-900 hover:bg-pink-500/20 border border-slate-700 hover:border-pink-300 px-2.5 py-2 text-left cursor-pointer transition"
                  >
                    <div className="text-xs font-black text-white flex items-center gap-1">
                      <span>{dr.emoji}</span>
                      <span className="truncate">{dr.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 line-clamp-1 mt-0.5">{dr.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {openDrawer === 'superstitions' && (
            <div className="pointer-events-auto rounded-2xl border border-emerald-400/60 bg-slate-950/92 backdrop-blur-md p-2.5 shadow-2xl w-[330px] max-w-[92vw] space-y-2">
              <div className="flex items-center justify-between text-xs font-black text-emerald-300">
                <span>🍇 ซุ้มความเชื่อรับปีใหม่ 2027</span>
                <button
                  type="button"
                  onClick={() => setOpenDrawer(null)}
                  className="text-slate-400 hover:text-white cursor-pointer px-1"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => startRitual('grapes_12')}
                  className="rounded-xl bg-slate-900 hover:bg-pink-500/20 border border-slate-700 hover:border-pink-300 px-2.5 py-2 text-left cursor-pointer"
                >
                  <div className="text-xs font-black text-pink-200">🍇 กินองุ่น 12 เม็ดใต้โต๊ะ</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">มุดใต้โต๊ะรับออร่าความรัก 💖</div>
                </button>
                <button
                  type="button"
                  onClick={() => startRitual('count_money')}
                  className="rounded-xl bg-slate-900 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-300 px-2.5 py-2 text-left cursor-pointer"
                >
                  <div className="text-xs font-black text-amber-200">💵 นับเงินรับทรัพย์</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">ปัดแบงก์รัว ๆ รับออร่าทอง 💰</div>
                </button>
                <button
                  type="button"
                  onClick={() => startRitual('siam_see')}
                  className="rounded-xl bg-slate-900 hover:bg-purple-500/20 border border-slate-700 hover:border-purple-300 px-2.5 py-2 text-left cursor-pointer"
                >
                  <div className="text-xs font-black text-purple-200">🔮 เสี่ยงเซียมซี 2027</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">รับคำทำนายเอวเอส/การเงิน</div>
                </button>
                <button
                  type="button"
                  onClick={() => startRitual('lucky_aura')}
                  className="rounded-xl bg-slate-900 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-300 px-2.5 py-2 text-left cursor-pointer"
                >
                  <div className="text-xs font-black text-emerald-200">✨ ออร่าสีมงคลข้ามปี</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">เลือกสีมงคลเรืองแสงรอบตัว</div>
                </button>
              </div>
            </div>
          )}

          {openDrawer === 'player_firework' && (
            <div className="pointer-events-auto rounded-2xl border border-amber-300 bg-slate-950/94 backdrop-blur-md p-3 shadow-2xl w-[340px] max-w-[92vw] space-y-2.5">
              <div className="flex items-center justify-between text-xs font-black text-amber-300">
                <span>🎆 ยิงพลุของฉันขึ้นฟ้า! (Realtime)</span>
                <button
                  type="button"
                  onClick={() => setOpenDrawer(null)}
                  className="text-slate-400 hover:text-white cursor-pointer px-1"
                >
                  ✕
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {FIREWORK_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setSelectedFwStyle(st.id);
                      setSelectedFwAnimal('');
                    }}
                    className={`rounded-full px-2 py-1 text-[10.5px] font-bold border cursor-pointer ${
                      !selectedFwAnimal && selectedFwStyle === st.id
                        ? 'bg-amber-400 text-slate-950 border-white'
                        : 'bg-slate-900 text-slate-300 border-slate-700'
                    }`}
                  >
                    {st.emoji} {st.name}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {FIREWORK_ANIMALS.map((an) => (
                  <button
                    key={an.id}
                    type="button"
                    onClick={() => setSelectedFwAnimal(an.id)}
                    className={`rounded-full px-2 py-1 text-[10.5px] font-bold border cursor-pointer ${
                      selectedFwAnimal === an.id
                        ? 'bg-pink-400 text-slate-950 border-white'
                        : 'bg-slate-900 text-slate-300 border-slate-700'
                    }`}
                  >
                    {an.emoji} {an.name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                {['#FBBF24', '#F472B6', '#38BDF8', '#34D399', '#A78BFA', '#FB7185'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setSelectedFwColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`w-6 h-6 rounded-full cursor-pointer ${
                      selectedFwColor === hex ? 'ring-2 ring-white scale-110' : 'opacity-75'
                    }`}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleLaunchCustomFirework(false)}
                  className="rounded-xl bg-gradient-to-r from-amber-400 to-pink-400 text-slate-950 font-black py-2 text-xs cursor-pointer"
                >
                  🚀 ยิงพลุที่เลือก!
                </button>
                <button
                  type="button"
                  disabled={!myLatestWish}
                  onClick={() => handleLaunchCustomFirework(true)}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black py-2 text-xs cursor-pointer disabled:opacity-40"
                >
                  {myLatestWish ? '✨ ยิงคำอวยพรฉัน!' : 'ฝากคำอวยพรก่อน'}
                </button>
              </div>
            </div>
          )}

          {/* Primary Context Pill Strip */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
            {/* Seated Actions (Swing / Picnic) */}
            {ui.seatedGroup === 'swing' && (
              <>
                <button
                  type="button"
                  onClick={() => onSceneCommand('boost_swing')}
                  className="rounded-full bg-gradient-to-r from-amber-400 to-pink-400 text-slate-950 font-black px-3.5 py-1.5 text-xs shadow-lg cursor-pointer"
                >
                  🚀 แกว่งแรงขึ้น!
                </button>
                <button
                  type="button"
                  onClick={() => onSceneCommand('stand_up')}
                  className="rounded-full bg-slate-900/90 border border-slate-600 text-slate-200 font-bold px-3 py-1.5 text-xs cursor-pointer"
                >
                  🚶 ลุกจากชิงช้า
                </button>
              </>
            )}

            {ui.seatedGroup &&
              ui.seatedGroup !== 'swing' &&
              ui.seatedGroup !== 'grape_table' && (
                <button
                  type="button"
                  onClick={() => onSceneCommand('stand_up')}
                  className="rounded-full bg-slate-900/90 border border-slate-600 text-slate-200 font-bold px-3 py-1.5 text-xs cursor-pointer"
                >
                  🚶 ลุกจากเสื่อปิกนิก
                </button>
              )}

            {/* Proximity Actions when standing */}
            {!ui.seatedGroup && ui.nearZone === 'swing' && (
              <button
                type="button"
                onClick={() => onSceneCommand('sit_group', { group: 'swing' })}
                className="rounded-full bg-gradient-to-r from-amber-400 to-pink-400 text-slate-950 font-black px-3.5 py-1.5 text-xs shadow-lg cursor-pointer"
              >
                🎢 นั่งชิงช้ายาว ({ui.swingOccupiedCount ?? 0}/6)
              </button>
            )}

            {!ui.seatedGroup &&
              (ui.nearZone === 'picnic_0' ||
                ui.nearZone === 'picnic_1' ||
                ui.nearZone === 'picnic_2') && (
                <button
                  type="button"
                  onClick={() => onSceneCommand('sit_group', { group: ui.nearZone })}
                  className="rounded-full bg-gradient-to-r from-sky-400 to-indigo-400 text-slate-950 font-black px-3.5 py-1.5 text-xs shadow-lg cursor-pointer"
                >
                  🧺 นั่งเสื่อปิกนิกชมพลุ
                </button>
              )}

            {ui.nearZone === 'live_screen' &&
              (Boolean(ctrl.liveYoutubeId) ||
                Boolean(ctrl.liveScreens?.some((s) => s.videoId.length > 0))) && (() => {
                const nearSlot =
                  typeof ui.nearLiveSlot === 'number' &&
                  ui.nearLiveSlot >= 0 &&
                  ui.nearLiveSlot < NEW_YEAR_LIVE_SCREEN_COUNT
                    ? ui.nearLiveSlot
                    : 0;
                const nearEntry = ctrl.liveScreens?.find(
                  (s) => s.slot === nearSlot && s.videoId.length > 0
                );
                const shortTitle = nearEntry?.title?.trim()
                  ? ` (${nearEntry.title.trim().slice(0, 14)})`
                  : '';
                const isFb = nearEntry?.provider === 'facebook';
                return (
                  <button
                    type="button"
                    onClick={() => onSceneCommand('toggle_live_pip', { slot: nearSlot })}
                    className={`rounded-full text-white font-black px-3.5 py-1.5 text-xs shadow-lg cursor-pointer ${
                      isFb
                        ? 'bg-gradient-to-r from-blue-600 to-sky-500'
                        : 'bg-gradient-to-r from-red-500 to-orange-400'
                    }`}
                  >
                    {isFb ? '📘' : '📺'} พกจอ {nearSlot + 1}{shortTitle} ติดมุมจอ (PiP)
                  </button>
                );
              })()}

            {ui.nearZone === 'concert_stage' && (
              <button
                type="button"
                onClick={() => onSceneCommand('wave_glowstick')}
                className="rounded-full bg-gradient-to-r from-fuchsia-500 to-cyan-400 text-slate-950 font-black px-3.5 py-1.5 text-xs shadow-lg cursor-pointer"
              >
                🎤 โบกแท่งไฟเต้นหน้าเวทีพี่ยาม!
              </button>
            )}

            {ui.nearZone === 'wish_box' && (
              <button
                type="button"
                onClick={onOpenModal}
                className="rounded-full bg-gradient-to-r from-amber-300 to-pink-300 text-slate-950 font-black px-3.5 py-1.5 text-xs shadow-lg cursor-pointer"
              >
                ✨ เขียนคำอวยพรขึ้นพลุ
              </button>
            )}

            {/* Always-handy Party Tools + Highlighted when near their Booths */}
            <button
              type="button"
              onClick={() => setOpenDrawer((d) => (d === 'firecrackers' ? null : 'firecrackers'))}
              className={`rounded-full border px-3 py-1.5 text-xs font-black shadow cursor-pointer ${
                ui.nearZone === 'firecrackers' || openDrawer === 'firecrackers'
                  ? 'bg-amber-400 border-white text-slate-950'
                  : 'bg-slate-950/85 border-amber-400/50 text-amber-200'
              }`}
            >
              🧨 ประทัด
            </button>

            <button
              type="button"
              onClick={() => setOpenDrawer((d) => (d === 'drinks' ? null : 'drinks'))}
              className={`rounded-full border px-3 py-1.5 text-xs font-black shadow cursor-pointer ${
                ui.nearZone === 'drink_bar' || openDrawer === 'drinks'
                  ? 'bg-pink-400 border-white text-slate-950'
                  : 'bg-slate-950/85 border-pink-400/50 text-pink-200'
              }`}
            >
              🍺 เครื่องดื่ม
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenDrawer((d) => (d === 'superstitions' ? null : 'superstitions'))
              }
              className={`rounded-full border px-3 py-1.5 text-xs font-black shadow cursor-pointer ${
                ui.nearZone === 'superstitions' || openDrawer === 'superstitions'
                  ? 'bg-emerald-400 border-white text-slate-950'
                  : 'bg-slate-950/85 border-emerald-400/50 text-emerald-200'
              }`}
            >
              🍇 ความเชื่อปีใหม่
            </button>

            {/* Held Drink Actions (Sip / Cheers / Drop) */}
            {isHoldingDrink && (
              <>
                <button
                  type="button"
                  onClick={() => onSceneCommand('sip_drink')}
                  className="rounded-full bg-amber-500/90 hover:bg-amber-400 text-slate-950 font-black px-3 py-1.5 text-xs shadow cursor-pointer"
                >
                  🥃 ยกดื่ม
                </button>
                {ui.canCheersWithUserId && (
                  <button
                    type="button"
                    onClick={() =>
                      onSceneCommand('cheers', {
                        targetUserId: ui.canCheersWithUserId,
                        targetName: ui.canCheersWithName,
                      })
                    }
                    className="rounded-full bg-gradient-to-r from-yellow-300 to-amber-400 text-slate-950 font-black px-3.5 py-1.5 text-xs shadow-lg cursor-pointer animate-pulse"
                  >
                    🍻 ชนแก้วกับ {ui.canCheersWithName}!
                  </button>
                )}
              </>
            )}

            {ui.heldProp && (
              <button
                type="button"
                onClick={() => onSceneCommand('drop_prop')}
                className="rounded-full bg-slate-900/80 border border-slate-700 text-slate-400 hover:text-white px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
              >
                วางของ
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. Superstition Interactive Mini-Modal (12 Grapes Under Table / Count Money / Siam-See / Lucky Aura) */}
      {activeRitual && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl border-2 border-amber-300/70 bg-slate-900 text-slate-100 p-5 shadow-2xl space-y-4 text-center">
            {activeRitual.kind === 'grapes_12' && (
              <>
                <div className="text-4xl">🍇🪑💖</div>
                <h3 className="text-lg font-black text-pink-300">
                  กินองุ่น 12 เม็ดใต้โต๊ะ! ({activeRitual.count}/12)
                </h3>
                <p className="text-xs text-slate-300">
                  ตัวละครของคุณมุดลงไปใต้โต๊ะแล้ว! กดปุ่มรัว ๆ ให้ครบ 12 เม็ดเพื่อขอพรความรักปี 2027
                </p>
                <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-pink-400 transition-all"
                    style={{ width: `${(activeRitual.count / 12) * 100}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleRitualTap}
                  className="w-full rounded-2xl bg-gradient-to-r from-emerald-400 to-pink-400 text-slate-950 font-black py-3 text-base shadow-lg active:scale-95 cursor-pointer"
                >
                  🍇 งั่ม! กินเม็ดที่ {activeRitual.count + 1}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSceneCommand('superstition_cancel');
                    setActiveRitual(null);
                  }}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  ลุกออกจากใต้โต๊ะ
                </button>
              </>
            )}

            {activeRitual.kind === 'count_money' && (
              <>
                <div className="text-4xl">💵💰✨</div>
                <h3 className="text-lg font-black text-amber-300">
                  นับเงินรับทรัพย์ปี 2027! ({activeRitual.count}/10)
                </h3>
                <p className="text-xs text-slate-300">
                  กดปัดนับแบงก์เทารัว ๆ รับออร่าทองสายเปย์ตลอดปี!
                </p>
                <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-300 to-yellow-500 transition-all"
                    style={{ width: `${(activeRitual.count / 10) * 100}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleRitualTap}
                  className="w-full rounded-2xl bg-gradient-to-r from-amber-300 to-yellow-500 text-slate-950 font-black py-3 text-base shadow-lg active:scale-95 cursor-pointer"
                >
                  💵 ปัดนับแบงก์! (+1,000)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSceneCommand('superstition_cancel');
                    setActiveRitual(null);
                  }}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  ปิดหน้าต่าง
                </button>
              </>
            )}

            {activeRitual.kind === 'siam_see' && (
              <>
                <div className="text-4xl">🔮🎋✨</div>
                <h3 className="text-base font-black text-purple-300">
                  {activeRitual.fortune.grade}
                </h3>
                <p className="text-sm font-bold text-amber-100 leading-relaxed bg-slate-950/80 border border-purple-400/40 rounded-2xl p-3">
                  “{activeRitual.fortune.text}”
                </p>
                <button
                  type="button"
                  onClick={() => setActiveRitual(null)}
                  className="w-full rounded-2xl bg-purple-500 hover:bg-purple-400 text-white font-black py-2.5 text-sm cursor-pointer"
                >
                  สาธุ! รับคำทำนาย 🙏
                </button>
              </>
            )}

            {activeRitual.kind === 'lucky_aura' && (
              <>
                <div className="text-3xl">✨🌈</div>
                <h3 className="text-base font-black text-amber-300">
                  เลือกออร่าสีมงคลข้ามปี 2027
                </h3>
                <div className="grid grid-cols-2 gap-2 text-left">
                  {LUCKY_AURA_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onSceneCommand('superstition_complete', {
                          auraId: opt.id as AuraColorId,
                          bubble: `${opt.emoji} รับออร่า${opt.label}ข้ามปี 2027!`,
                        });
                        showToast(opt.emoji, `ออร่า${opt.label}!`, opt.meaning);
                        setActiveRitual(null);
                      }}
                      className="rounded-xl bg-slate-950 border border-slate-700 hover:border-amber-300 p-2.5 cursor-pointer"
                    >
                      <div className="text-xs font-black flex items-center gap-1" style={{ color: opt.cssHex }}>
                        <span>{opt.emoji}</span>
                        <span>{opt.label}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">
                        {opt.meaning}
                      </div>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onSceneCommand('superstition_cancel');
                    setActiveRitual(null);
                  }}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  ปิดหน้าต่าง
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
