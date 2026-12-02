'use client';

import React from 'react';

export interface RoomPingBadgeProps {
  rttMs: number | null | undefined;
  jitterMs?: number | null;
  hidden?: boolean;
  className?: string;
}

/**
 * Compact live RTT Ping indicator for mini-game HUDs:
 *   - Green  (< 60 ms):  low latency / responsive
 *   - Yellow (60–120 ms): moderate latency
 *   - Red    (> 120 ms): high latency / jitter warning
 */
export function RoomPingBadge({
  rttMs,
  jitterMs,
  hidden = false,
  className = '',
}: RoomPingBadgeProps) {
  if (hidden) return null;

  const hasPing = typeof rttMs === 'number' && Number.isFinite(rttMs) && rttMs >= 0;
  const rounded = hasPing ? Math.round(rttMs) : null;
  const roundedJitter =
    typeof jitterMs === 'number' && Number.isFinite(jitterMs) && jitterMs >= 0
      ? Math.round(jitterMs)
      : null;

  let toneClasses = 'border-slate-500/40 bg-slate-900/75 text-slate-300';
  let dotClass = 'bg-slate-400';

  if (rounded !== null) {
    if (rounded < 60) {
      toneClasses = 'border-emerald-400/45 bg-emerald-950/75 text-emerald-200';
      dotClass = 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]';
    } else if (rounded <= 120) {
      toneClasses = 'border-amber-400/45 bg-amber-950/75 text-amber-200';
      dotClass = 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.85)]';
    } else {
      toneClasses = 'border-rose-400/50 bg-rose-950/80 text-rose-200';
      dotClass = 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.9)]';
    }
  }

  const tooltip =
    rounded !== null
      ? roundedJitter !== null
        ? `Live Ping: ${rounded} ms (±${roundedJitter} ms jitter)`
        : `Live Ping: ${rounded} ms`
      : 'Measuring live room RTT...';

  return (
    <span
      title={tooltip}
      aria-label={tooltip}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-tight tabular-nums backdrop-blur-sm select-none shrink-0 ${toneClasses} ${className}`.trim()}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
      <span>{rounded !== null ? `${rounded}ms` : '--ms'}</span>
    </span>
  );
}
