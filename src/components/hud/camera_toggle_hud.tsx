'use client';

import React from 'react';
import { useGameUiStore } from '@/store/game_ui_store';
import type { CameraMode, CameraStylePreset } from '@/types/game_types';

export interface CameraToggleHudProps {
  visible: boolean;
  cameraMode?: CameraMode;
  cameraPreset?: CameraStylePreset;
  pointerLocked?: boolean;
  canStartFreeWalk?: boolean;
  togglingRoam?: boolean;
  onSelectMode: (mode: CameraMode) => void;
  onSelectPreset: (preset: 'over_shoulder' | 'wide_center') => void;
  onTriggerActionZoom: () => void;
  onTogglePointerLock: () => void;
  onStartFreeWalk?: () => void;
}

const CAMERA_MODE_OPTIONS: ReadonlyArray<{
  id: CameraMode;
  label: string;
  title: string;
}> = [
  {
    id: 'follow',
    label: 'ตามตัวละคร',
    title: 'มุมมองบุคคลที่ 3 ตามตัวละคร (ลากเมาส์หรือใช้นิ้วลากหมุนรอบตัว 360°)',
  },
  {
    id: 'closeup',
    label: 'โคลสอัป',
    title: 'มุมมองซูมใกล้ด้านหน้าดูชุดและสัตว์ขี่ (FOV 35°)',
  },
  {
    id: 'overview',
    label: 'มุมสูง',
    title: 'มุมมองภาพรวมทั้งเกาะ',
  },
];

export function CameraToggleHud({
  visible,
  cameraMode: propMode,
  cameraPreset: propPreset,
  pointerLocked: propPointerLocked,
  canStartFreeWalk = false,
  togglingRoam = false,
  onSelectMode,
  onSelectPreset,
  onTriggerActionZoom,
  onTogglePointerLock,
  onStartFreeWalk,
}: CameraToggleHudProps) {
  const storeMode = useGameUiStore((s) => s.cameraMode);
  const storePreset = useGameUiStore((s) => s.cameraPreset);
  const storeLocked = useGameUiStore((s) => s.pointerLocked);

  if (!visible) return null;

  const activeMode = propMode ?? storeMode;
  const activePreset = propPreset ?? storePreset;
  const isLocked = propPointerLocked ?? storeLocked;

  return (
    <div className="fixed top-[58px] md:top-[68px] left-2 sm:left-3 z-20 flex flex-col items-start gap-1 pointer-events-auto select-none">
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
            className={`px-2 py-1 rounded-lg text-[10.5px] sm:text-[11px] font-extrabold transition cursor-pointer ${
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

          {activeMode === 'follow' && (
            <button
              type="button"
              title="ล็อกเมาส์หมุนกล้องตามการขยับเมาส์บน PC (กด Esc เพื่อปลดล็อก)"
              onClick={onTogglePointerLock}
              className={`hidden md:inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer transition ${
                isLocked
                  ? 'bg-amber-300 text-black'
                  : 'bg-slate-800 text-amber-200 hover:bg-slate-700'
              }`}
            >
              {isLocked ? '🔓 ปลดเมาส์' : '🎯 ล็อกเมาส์'}
            </button>
          )}

          {activeMode === 'follow' && canStartFreeWalk && onStartFreeWalk && (
            <button
              type="button"
              disabled={togglingRoam}
              onClick={onStartFreeWalk}
              title="ปักป้ายไว้ในลู่แล้วออกมาบังคับตัวละครเดินเล่นอิสระ (WASD / จอยจำลอง / แตะพื้น)"
              className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer transition disabled:opacity-50"
            >
              🏃 เดินอิสระ
            </button>
          )}
        </div>
      )}
    </div>
  );
}
