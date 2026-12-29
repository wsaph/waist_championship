'use client';

import React, { useState } from 'react';
import type { FestivalModalProps } from '../types';
import {
  FIREWORK_STYLES,
  NY_WISH_MAX_LENGTH,
  type FireworkStyleId,
} from './catalog';
import type { NewYearWishLaunchInput } from './clientAdapter';

const COLOR_SWATCHES = [
  { hex: '#FBBF24', label: 'ทอง' },
  { hex: '#F472B6', label: 'ชมพู' },
  { hex: '#38BDF8', label: 'ฟ้า' },
  { hex: '#34D399', label: 'เขียว' },
  { hex: '#A78BFA', label: 'ม่วง' },
  { hex: '#FB7185', label: 'แดงกุหลาบ' },
];

const QUICK_WISH_SUGGESTIONS = [
  'ปี 2027 เอวเอสแน่!',
  'รวย ๆ เฮง ๆ ตลอดปี 💰',
  'ขอให้เจอเนื้อคู่ปีนี้ 💖',
  'กินชาบูไม่ลงพุง 🍲',
  'โบนัสปัง ๆ เงินไหลมา ✨',
];

export default function NewYearWishModal({
  isOpen,
  onClose,
  player,
  submitting,
  onLaunch,
}: FestivalModalProps<NewYearWishLaunchInput>) {
  const [wishText, setWishText] = useState('');
  const [styleId, setStyleId] = useState<FireworkStyleId>('chrysanthemum');
  const [colorHex, setColorHex] = useState('#FBBF24');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = wishText.trim().slice(0, NY_WISH_MAX_LENGTH);
    if (!clean || submitting) return;
    await onLaunch({ wishText: clean, fireworkStyle: styleId, colorHex });
    setWishText('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border-2 border-amber-300/70 bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-950 text-slate-100 p-5 shadow-[0_0_40px_rgba(251,191,36,0.28)] space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-amber-300 flex items-center gap-1.5">
              <span>🎆</span>
              <span>ฝากคำอวยพรขึ้นพลุปีใหม่ 2027</span>
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              คำอวยพรของ {player.emoji} {player.name} จะถูกบันทึกและสุ่มยิงขึ้นฟ้าช่วง 00:00–00:30 น.!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-bold text-amber-200">✍️ ข้อความบนท้องฟ้า</span>
              <span className="text-slate-400">
                {wishText.length}/{NY_WISH_MAX_LENGTH}
              </span>
            </div>
            <input
              type="text"
              maxLength={NY_WISH_MAX_LENGTH}
              value={wishText}
              onChange={(e) => setWishText(e.target.value)}
              placeholder="เช่น สวัสดีปีใหม่ 2570 รวย ๆ!"
              className="w-full rounded-xl bg-slate-950 border-2 border-indigo-500/50 focus:border-amber-300 px-3.5 py-2.5 text-sm text-white outline-none"
              autoFocus
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {QUICK_WISH_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setWishText(s.slice(0, NY_WISH_MAX_LENGTH))}
                  className="text-[11px] rounded-full bg-indigo-900/70 hover:bg-indigo-800 border border-indigo-400/40 px-2.5 py-1 text-indigo-100 cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-amber-200 mb-1.5">🎇 สไตล์พลุประจำคำอวยพร</div>
            <div className="grid grid-cols-2 gap-1.5">
              {FIREWORK_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStyleId(st.id)}
                  className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold text-left flex items-center gap-1.5 cursor-pointer transition ${
                    styleId === st.id
                      ? 'bg-amber-400/20 border-amber-300 text-amber-200'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <span>{st.emoji}</span>
                  <span className="truncate">{st.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-amber-200 mb-1.5">🎨 สีแสงพลุ</div>
            <div className="flex items-center gap-2">
              {COLOR_SWATCHES.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  onClick={() => setColorHex(c.hex)}
                  style={{ backgroundColor: c.hex }}
                  className={`w-8 h-8 rounded-full cursor-pointer transition-transform ${
                    colorHex === c.hex
                      ? 'ring-2 ring-white scale-110 shadow-lg'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !wishText.trim()}
            className="w-full rounded-2xl bg-gradient-to-r from-amber-400 via-pink-400 to-amber-300 hover:brightness-105 text-slate-950 font-black py-2.5 text-sm shadow-lg cursor-pointer disabled:opacity-40"
          >
            {submitting ? 'กำลังบันทึกคำอวยพร...' : '🎆 บันทึกคำอวยพรขึ้นฟ้าปีใหม่!'}
          </button>
        </form>
      </div>
    </div>
  );
}
