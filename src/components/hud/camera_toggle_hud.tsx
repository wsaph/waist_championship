'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useGameUiStore } from '@/store/game_ui_store';
import type { CameraMode } from '@/types/game_types';

export interface CameraToggleHudProps {
  visible: boolean;
  cameraMode?: CameraMode;
  onSelectMode: (mode: CameraMode) => void;
}

const CAMERA_MODE_OPTIONS: ReadonlyArray<{
  id: CameraMode;
  icon: string;
  label: string;
  shortLabel: string;
  title: string;
}> = [
  {
    id: 'follow',
    icon: '🚶',
    label: 'เดินเมือง',
    shortLabel: 'เดินเมือง',
    title: 'มุมมองเดินในเมืองตามตัวละครและสัตว์เลี้ยง (ลากหมุนรอบตัว 360° • ซูมเข้า-ออกได้)',
  },
  {
    id: 'closeup',
    icon: '📸',
    label: 'โคลสอัป',
    shortLabel: 'โคลสอัป',
    title: 'มุมมองซูมใกล้ด้านหน้าดูชุดแฟชั่นและสัตว์ขี่ (FOV 35°)',
  },
  {
    id: 'overview',
    icon: '🦅',
    label: 'มุมสูง',
    shortLabel: 'มุมสูง',
    title: 'มุมมองภาพรวมทั้งเกาะ (ลากหมุนรอบเกาะได้อิสระ 360° • ซูมเข้า-ออกได้)',
  },
];

export function CameraToggleHud({
  visible,
  cameraMode: propMode,
  onSelectMode,
}: CameraToggleHudProps) {
  const storeMode = useGameUiStore((s) => s.cameraMode);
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
  const activeModeMeta =
    CAMERA_MODE_OPTIONS.find((m) => m.id === activeMode) ?? CAMERA_MODE_OPTIONS[0];

  return (
    <div
      ref={rootRef}
      className="relative flex flex-col items-start pointer-events-auto select-none shrink-0"
    >
      {/* Compact Pill + 3-Mode Popover on Mobile / iPad (< xl) */}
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
          <span className="whitespace-nowrap">{activeModeMeta.shortLabel}</span>
          <span className="text-[10px] text-amber-300 leading-none">
            {isPopoverOpen ? '▴' : '▾'}
          </span>
        </button>

        {isPopoverOpen && (
          <div className="absolute left-0 top-full mt-1.5 w-56 rpg-panel rounded-2xl p-1.5 shadow-2xl z-30">
            <div className="grid grid-cols-3 gap-1">
              {CAMERA_MODE_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.title}
                  onClick={() => {
                    onSelectMode(m.id);
                    setIsPopoverOpen(false);
                  }}
                  className={`px-1.5 py-1.5 rounded-xl text-[10.5px] font-extrabold transition cursor-pointer flex flex-col items-center gap-0.5 ${
                    activeMode === m.id
                      ? 'bg-amber-400 text-slate-950 shadow-[0_1px_0_#000]'
                      : 'bg-slate-900/90 text-amber-100/90 hover:bg-slate-800 hover:text-white border border-slate-700'
                  }`}
                >
                  <span className="text-xs leading-none">{m.icon}</span>
                  <span className="leading-none">{m.shortLabel}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Single-Row Clean 3-Mode Bar on Wide Desktop (xl+) */}
      <div className="hidden xl:flex rpg-panel rounded-xl p-1 items-center gap-0.5 shadow-lg">
        <span className="text-[11px] px-1" title="สลับมุมมองกล้อง 3D">
          🎥
        </span>
        {CAMERA_MODE_OPTIONS.map((m) => (
          <button
            key={m.id}
            type="button"
            title={m.title}
            onClick={() => onSelectMode(m.id)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap flex items-center gap-1 ${
              activeMode === m.id
                ? 'bg-amber-400 text-slate-950 shadow-[0_1px_0_#000]'
                : 'text-amber-100/85 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span>{m.icon}</span>
            <span>{m.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
