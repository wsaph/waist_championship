'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTouchDevice } from '@/src/hooks/use_touch_device';
import { useGameUiStore } from '@/store/game_ui_store';
import type { CameraMode, CameraStylePreset } from '@/types/game_types';

export interface CameraToggleHudProps {
  visible: boolean;
  cameraMode?: CameraMode;
  cameraPreset?: CameraStylePreset;
  pointerLocked?: boolean;
  onSelectMode: (mode: CameraMode) => void;
  onSelectPreset: (preset: 'over_shoulder' | 'wide_center') => void;
  onTriggerActionZoom: () => void;
  onTogglePointerLock: () => void;
}

const CAMERA_MODE_OPTIONS: ReadonlyArray<{
  id: CameraMode;
  label: string;
  shortLabel: string;
  title: string;
}> = [
  {
    id: 'follow',
    label: 'ตามตัวละคร',
    shortLabel: 'ตามตัว',
    title: 'มุมมองบุคคลที่ 3 ตามตัวละคร (ลากเมาส์หรือใช้นิ้วลากหมุนรอบตัว 360°)',
  },
  {
    id: 'closeup',
    label: 'โคลสอัป',
    shortLabel: 'โคลสอัป',
    title: 'มุมมองซูมใกล้ด้านหน้าดูชุดและสัตว์ขี่ (FOV 35°)',
  },
  {
    id: 'overview',
    label: 'มุมสูง',
    shortLabel: 'มุมสูง',
    title: 'มุมมองภาพรวมทั้งเกาะ',
  },
];

export function CameraToggleHud({
  visible,
  cameraMode: propMode,
  cameraPreset: propPreset,
  pointerLocked: propPointerLocked,
  onSelectMode,
  onSelectPreset,
  onTriggerActionZoom,
  onTogglePointerLock,
}: CameraToggleHudProps) {
  const storeMode = useGameUiStore((s) => s.cameraMode);
  const storePreset = useGameUiStore((s) => s.cameraPreset);
  const storeLocked = useGameUiStore((s) => s.pointerLocked);
  const { isCoarsePointer } = useTouchDevice();
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isPopoverOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPopoverOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPopoverOpen]);

  useEffect(() => {
    if (!visible) setIsPopoverOpen(false);
  }, [visible]);

  if (!visible) return null;

  const activeMode = propMode ?? storeMode;
  const activePreset = propPreset ?? storePreset;
  const isLocked = propPointerLocked ?? storeLocked;
  const activeModeMeta =
    CAMERA_MODE_OPTIONS.find((m) => m.id === activeMode) ?? CAMERA_MODE_OPTIONS[0];

  return (
    <div
      ref={rootRef}
      className="relative flex flex-col items-start gap-1 pointer-events-auto select-none shrink-0"
    >
      {/* Compact Pill + Popover on Mobile / iPad (< xl) */}
      <div className="xl:hidden relative">
        <button
          type="button"
          onClick={() => setIsPopoverOpen((v) => !v)}
          aria-expanded={isPopoverOpen}
          title={`มุมกล้องปัจจุบัน: ${activeModeMeta.label}`}
          className={`rpg-panel rounded-full px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-extrabold shadow-lg cursor-pointer transition ${
            isPopoverOpen
              ? 'ring-2 ring-amber-300 text-amber-200'
              : 'text-amber-100 hover:brightness-110'
          }`}
        >
          <span className="leading-none">🎥</span>
          <span className="whitespace-nowrap">มุมกล้อง</span>
          <span className="hidden sm:inline text-[9.5px] px-1.5 py-0.2 rounded-full bg-amber-400/25 border border-amber-300/60 text-amber-200">
            {activeModeMeta.shortLabel}
          </span>
          <span className="text-[10px] text-amber-300 leading-none">
            {isPopoverOpen ? '▴' : '▾'}
          </span>
        </button>

        {isPopoverOpen && (
          <div className="absolute left-0 top-full mt-1.5 w-52 rpg-panel rounded-2xl p-2 space-y-2 shadow-2xl z-30">
            <div className="space-y-1">
              <div className="text-[10px] font-extrabold text-amber-300/90 px-1">
                🎥 โหมดมุมกล้อง
              </div>
              <div className="grid grid-cols-3 gap-1">
                {CAMERA_MODE_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    title={m.title}
                    onClick={() => {
                      onSelectMode(m.id);
                      if (m.id === 'overview') setIsPopoverOpen(false);
                    }}
                    className={`px-1.5 py-1.5 rounded-lg text-[10.5px] font-extrabold transition cursor-pointer text-center ${
                      activeMode === m.id
                        ? 'bg-amber-400 text-slate-950 shadow-[0_1px_0_#000]'
                        : 'bg-slate-900/90 text-amber-100/90 hover:bg-slate-800 hover:text-white border border-slate-700'
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {activeMode === 'follow' && (
              <div className="space-y-1 pt-1 border-t border-amber-500/25">
                <div className="text-[10px] font-extrabold text-emerald-300/90 px-1">
                  📐 ระยะมุมมอง
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    title="มุมมองเยื้องไหล่ขวา (FOV 55° • เยื้องขวา 0.6)"
                    onClick={() => onSelectPreset('over_shoulder')}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-extrabold cursor-pointer transition ${
                      activePreset === 'over_shoulder'
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-slate-900/90 text-emerald-200/85 hover:bg-slate-800 border border-slate-700'
                    }`}
                  >
                    เยื้องไหล่
                  </button>
                  <button
                    type="button"
                    title="มุมมองตัวละครกลางจอ ระยะมุมกว้าง (FOV 50°)"
                    onClick={() => onSelectPreset('wide_center')}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-extrabold cursor-pointer transition ${
                      activePreset === 'wide_center'
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-slate-900/90 text-sky-200/85 hover:bg-slate-800 border border-slate-700'
                    }`}
                  >
                    กลางจอ
                  </button>
                </div>
              </div>
            )}

            {activeMode !== 'overview' && (
              <div className="flex items-center gap-1 pt-1 border-t border-amber-500/25">
                <button
                  type="button"
                  title="ทดสอบเอฟเฟกต์ซูมกระชากและสั่นกล้อง"
                  onClick={() => {
                    onTriggerActionZoom();
                    setIsPopoverOpen(false);
                  }}
                  className="flex-1 px-2 py-1 rounded-lg text-[10.5px] font-extrabold bg-rose-500/90 hover:bg-rose-400 text-white cursor-pointer transition"
                >
                  💥 ซูมแอ็กชัน
                </button>

                {activeMode === 'follow' && !isCoarsePointer && (
                  <button
                    type="button"
                    title="ล็อกเมาส์หมุนกล้องตามการขยับเมาส์บน PC (กด Esc เพื่อปลดล็อก)"
                    onClick={() => {
                      onTogglePointerLock();
                      setIsPopoverOpen(false);
                    }}
                    className={`hide-on-coarse px-2 py-1 rounded-lg text-[10.5px] font-extrabold cursor-pointer transition ${
                      isLocked
                        ? 'bg-amber-300 text-black'
                        : 'bg-slate-800 text-amber-200 hover:bg-slate-700'
                    }`}
                  >
                    {isLocked ? '🔓 ปลด' : '🎯 ล็อก'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Expanded Full Camera Bar on Wide Desktop (xl+) */}
      <div className="hidden xl:flex flex-col items-start gap-1">
        <div className="rpg-panel rounded-xl p-1 flex items-center gap-0.5 shadow-lg">
          <span className="text-[11px] px-1" title="สลับมุมมองกล้อง 3D">
            🎥
          </span>
          {CAMERA_MODE_OPTIONS.map((m) => (
            <button
              key={m.id}
              type="button"
              title={m.title}
              onClick={() => onSelectMode(m.id)}
              className={`px-2 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap ${
                activeMode === m.id
                  ? 'bg-amber-400 text-slate-950 shadow-[0_1px_0_#000]'
                  : 'text-amber-100/85 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {activeMode !== 'overview' && (
          <div className="rpg-panel rounded-xl p-1 flex flex-wrap items-center gap-1 shadow-md">
            {activeMode === 'follow' && (
              <>
                <button
                  type="button"
                  title="มุมมองเยื้องไหล่ขวา (FOV 55° • เยื้องขวา 0.6)"
                  onClick={() => onSelectPreset('over_shoulder')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer transition ${
                    activePreset === 'over_shoulder'
                      ? 'bg-emerald-400 text-slate-950'
                      : 'text-emerald-200/80 hover:bg-slate-800'
                  }`}
                >
                  เยื้องไหล่
                </button>
                <button
                  type="button"
                  title="มุมมองตัวละครกลางจอ ระยะมุมกว้าง (FOV 50°)"
                  onClick={() => onSelectPreset('wide_center')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer transition ${
                    activePreset === 'wide_center'
                      ? 'bg-sky-400 text-slate-950'
                      : 'text-sky-200/80 hover:bg-slate-800'
                  }`}
                >
                  กลางจอมุมกว้าง
                </button>
              </>
            )}

            <button
              type="button"
              title="ทดสอบเอฟเฟกต์ซูมกระชากและสั่นกล้อง"
              onClick={onTriggerActionZoom}
              className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-500/85 hover:bg-rose-400 text-white cursor-pointer transition"
            >
              💥 ซูมแอ็กชัน
            </button>

            {activeMode === 'follow' && !isCoarsePointer && (
              <button
                type="button"
                title="ล็อกเมาส์หมุนกล้องตามการขยับเมาส์บน PC (กด Esc เพื่อปลดล็อก)"
                onClick={onTogglePointerLock}
                className={`hide-on-coarse px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer transition ${
                  isLocked
                    ? 'bg-amber-300 text-black'
                    : 'bg-slate-800 text-amber-200 hover:bg-slate-700'
                }`}
              >
                {isLocked ? '🔓 ปลดเมาส์' : '🎯 ล็อกเมาส์'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
