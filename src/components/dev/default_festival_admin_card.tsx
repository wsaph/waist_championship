'use client';

import React from 'react';
import type { FestivalAdminConsoleProps, FestivalPhase } from '@/festivals/types';

function formatBangkokDateTime(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

const PHASE_BADGE: Record<FestivalPhase, { label: string; cls: string }> = {
  live: {
    label: '🟢 LIVE ตอนนี้',
    cls: 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200',
  },
  encore: {
    label: '✨ ENCORE (ควันหลง)',
    cls: 'bg-amber-500/20 border-amber-400/60 text-amber-200',
  },
  upcoming: {
    label: '🕒 รอถึงกำหนด',
    cls: 'bg-sky-500/20 border-sky-400/60 text-sky-200',
  },
  ended: {
    label: '⚫ จบช่วงเทศกาลแล้ว',
    cls: 'bg-slate-800 border-slate-700 text-slate-400',
  },
};

export function DefaultFestivalAdminCard({ definition, phase }: FestivalAdminConsoleProps) {
  const badge = PHASE_BADGE[phase];

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center text-2xl shrink-0">
            {definition.emoji}
          </div>
          <div>
            <h2 className="text-base font-black text-white">{definition.nameTh}</h2>
            <p className="text-xs text-slate-400">{definition.nameEn}</p>
          </div>
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold shrink-0 ${badge.cls}`}>
          {badge.label}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3">
          <div className="text-[10.5px] text-slate-400">เริ่มช่วง Live (+07:00)</div>
          <div className="font-bold text-slate-200 mt-0.5">
            {formatBangkokDateTime(definition.schedule.liveStartMs)}
          </div>
        </div>
        <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3">
          <div className="text-[10.5px] text-slate-400">สิ้นสุดช่วง Live (+07:00)</div>
          <div className="font-bold text-slate-200 mt-0.5">
            {formatBangkokDateTime(definition.schedule.liveEndMs)}
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-slate-950/60 border border-dashed border-slate-800 p-3 text-xs text-slate-400 leading-relaxed">
        เทศกาลนี้ยังไม่ได้สร้างแผงควบคุมพิเศษเฉพาะ (สามารถเพิ่ม{' '}
        <code className="text-slate-200 font-mono">AdminConsoleComponent</code> ใน{' '}
        <code className="text-slate-200 font-mono">festivals/{definition.id}/index.ts</code>{' '}
        เพื่อให้โผล่ตรงนี้อัตโนมัติ)
      </div>

      <div className="flex flex-wrap gap-2">
        <a
          href={`/?festival=${encodeURIComponent(definition.id)}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black px-4 py-2 text-xs transition-colors"
        >
          <span>🔍 เปิดพรีวิวเทศกาลนี้บนเกาะ</span>
          <span>↗</span>
        </a>
      </div>
    </section>
  );
}
