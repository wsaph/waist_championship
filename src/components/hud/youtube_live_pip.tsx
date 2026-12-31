'use client';

import React, { useCallback, useEffect, useRef } from 'react';

export type YoutubeLiveDisplayMode = 'stage3d' | 'pip' | 'theater' | 'minimized';

export interface YoutubeLivePipProps {
  videoId: string;
  title?: string;
  /** True when the 3D floating stage-side screen is active (e.g., New Year Cloud Platform) */
  canUseStage3d: boolean;
  mode: YoutubeLiveDisplayMode;
  muted: boolean;
  onModeChange: (next: YoutubeLiveDisplayMode) => void;
  onToggleMute: () => void;
}

/**
 * Hybrid YouTube Live Countdown HUD Controller:
 * - `'stage3d'`  : Video plays live ON the 3D stage-side screen via Three.js `CSS3DRenderer`
 *                  (this component renders NO 2D iframe — only a compact top-right control pill
 *                  with 1-click "📺 พกติดมุมจอ (PiP)" & Sound Toggle!).
 * - `'pip'`      : Floating 16:9 corner player so players can walk to Fish / Onsen while watching!
 * - `'theater'`  : Large centered 16:9 countdown viewer.
 * - `'minimized'`: Tiny pulsing pill at top-right to restore anytime.
 */
export function YoutubeLivePip({
  videoId,
  title,
  canUseStage3d,
  mode,
  muted,
  onModeChange,
  onToggleMute,
}: YoutubeLivePipProps) {
  const cleanId = videoId.trim();
  const displayTitle = title?.trim() || 'LIVE COUNTDOWN 2027';
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const initialMuteAtMountRef = useRef<boolean>(muted);
  const lastMountedKeyRef = useRef<string>('');

  const effectiveMode: YoutubeLiveDisplayMode =
    mode === 'stage3d' && !canUseStage3d ? 'pip' : mode;

  const is2dPlayerVisible = effectiveMode === 'pip' || effectiveMode === 'theater';
  const mountKey = is2dPlayerVisible ? `${cleanId}:${effectiveMode === 'theater' ? '2d' : '2d'}` : '';
  if (mountKey && mountKey !== lastMountedKeyRef.current) {
    lastMountedKeyRef.current = mountKey;
    initialMuteAtMountRef.current = muted;
  } else if (!mountKey) {
    lastMountedKeyRef.current = '';
  }

  const sendYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func,
          args,
        }),
        '*'
      );
    } catch {
      // Ignore cross-origin postMessage before iframe loads
    }
  }, []);

  // Keep 2D iframe audio synchronized whenever `muted` toggles while 2D player is mounted
  useEffect(() => {
    if (!is2dPlayerVisible) return;
    if (!muted) {
      sendYtCommand('unMute');
      sendYtCommand('setVolume', [100]);
      sendYtCommand('playVideo');
    } else {
      sendYtCommand('mute');
    }
  }, [muted, is2dPlayerVisible, sendYtCommand]);

  if (!cleanId) return null;

  // MODE 1: MINIMIZED PILL
  if (effectiveMode === 'minimized') {
    return (
      <div className="fixed top-[72px] sm:top-[76px] right-2.5 sm:right-4 z-[42] pointer-events-auto">
        <button
          type="button"
          onClick={() => onModeChange(canUseStage3d ? 'stage3d' : 'pip')}
          className="flex items-center gap-2 rounded-full border-2 border-red-400/90 bg-slate-950/92 hover:bg-red-950/90 px-3.5 py-2 text-xs font-black text-white shadow-[0_8px_24px_rgba(220,38,38,0.45)] cursor-pointer transition-all active:scale-95"
        >
          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          <span>📺 เปิดดูไลฟ์: {displayTitle}</span>
        </button>
      </div>
    );
  }

  // MODE 2: STAGE 3D (CSS3DRenderer renders the live video IN the 3D scene!)
  // Show a sleek floating control bar so the user can Unmute or pop it into Corner PiP!
  if (effectiveMode === 'stage3d') {
    return (
      <div className="fixed top-[72px] sm:top-[76px] right-2.5 sm:right-4 z-[42] pointer-events-auto max-w-[92vw]">
        <div className="rounded-2xl border-2 border-red-400/85 bg-slate-950/90 backdrop-blur-md shadow-[0_10px_28px_rgba(0,0,0,0.55)] px-2.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[9.5px] font-black text-white shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                3D LIVE
              </span>
              <span className="text-[11px] sm:text-xs font-black text-amber-100 truncate max-w-[165px] sm:max-w-[210px]">
                {displayTitle}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <a
                href={`https://www.youtube.com/watch?v=${encodeURIComponent(cleanId)}`}
                target="_blank"
                rel="noopener noreferrer"
                title="เปิดดูบน YouTube (กรณีช่องปิดฝังจอ)"
                className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 hover:text-white"
              >
                ↗
              </a>
              <button
                type="button"
                onClick={() => onModeChange('minimized')}
                title="ปิดหน้าจอไลฟ์ชั่วคราว"
                className="rounded-lg bg-slate-800 hover:bg-rose-600 border border-slate-600 px-1.5 py-0.5 text-[11px] font-black text-slate-200 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'เปิดเสียงไลฟ์ (ปิดเพลงเกาะชั่วคราว)' : 'ปิดเสียงไลฟ์'}
              className={`rounded-xl border px-2.5 py-1 text-[11px] font-black cursor-pointer transition-colors ${
                muted
                  ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 animate-pulse'
                  : 'bg-emerald-500/25 hover:bg-emerald-500/35 border-emerald-400/60 text-emerald-200'
              }`}
            >
              {muted ? '🔇 เปิดเสียงไลฟ์' : '🔊 เสียงเปิดอยู่'}
            </button>

            <button
              type="button"
              onClick={() => onModeChange('pip')}
              title="ดึงจอไลฟ์มาพกติดมุมจอ เดินไปตกปลาหรือแช่ออนเซ็นพร้อมดูต่อได้เลย!"
              className="rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:brightness-110 border border-sky-300/70 px-2.5 py-1 text-[11px] font-black text-white cursor-pointer shadow"
            >
              📺 พกติดมุมจอ (PiP)
            </button>

            <button
              type="button"
              onClick={() => onModeChange('theater')}
              title="ขยายจอใหญ่เต็มตา"
              className="rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2 py-1 text-[11px] font-black text-slate-100 cursor-pointer"
            >
              ⛶
            </button>
          </div>
        </div>
      </div>
    );
  }

  // MODE 3 & 4: FLOATING 2D CORNER PiP OR CENTERED THEATER MODE
  const isTheater = effectiveMode === 'theater';
  const embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(
    cleanId
  )}?autoplay=1&mute=${initialMuteAtMountRef.current ? 1 : 0}&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`;

  return (
    <div
      className={
        isTheater
          ? 'fixed top-[72px] sm:top-[78px] left-1/2 -translate-x-1/2 z-[46] w-[94vw] sm:w-[580px] md:w-[680px] pointer-events-auto'
          : 'fixed top-[72px] sm:top-[76px] right-2.5 sm:right-4 z-[42] w-[264px] sm:w-[340px] md:w-[380px] pointer-events-auto'
      }
    >
      <div className="rounded-2xl overflow-hidden border-2 border-red-400/85 bg-slate-950/95 shadow-[0_14px_38px_rgba(0,0,0,0.65)] backdrop-blur-md">
        {/* Title & Controls Bar */}
        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-gradient-to-r from-red-950/95 via-slate-950 to-indigo-950/95 border-b border-red-400/35">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[9.5px] font-black text-white shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              PiP
            </span>
            <span className="text-[11px] sm:text-xs font-black text-amber-100 truncate">
              {displayTitle}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'เปิดเสียงไลฟ์ (ปิดเพลงเกาะชั่วคราว)' : 'ปิดเสียงไลฟ์'}
              className={`rounded-lg border px-2 py-0.5 text-[10.5px] font-black cursor-pointer transition-colors ${
                muted
                  ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 animate-pulse'
                  : 'bg-emerald-500/25 hover:bg-emerald-500/35 border-emerald-400/60 text-emerald-200'
              }`}
            >
              {muted ? '🔇 เปิดเสียง' : '🔊 เสียงเปิด'}
            </button>

            {canUseStage3d && (
              <button
                type="button"
                onClick={() => onModeChange('stage3d')}
                title="ส่งวิดีโอกลับไปฉายบนจอ 3D ข้างเวที"
                className="rounded-lg bg-indigo-500/30 hover:bg-indigo-500/45 border border-indigo-400/60 px-2 py-0.5 text-[10.5px] font-black text-indigo-100 cursor-pointer"
              >
                🎬 จอ 3D
              </button>
            )}

            <button
              type="button"
              onClick={() => onModeChange(isTheater ? 'pip' : 'theater')}
              title={isTheater ? 'ย่อกลับมุมขวา' : 'ขยายจอใหญ่'}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-1.5 py-0.5 text-[11px] font-black text-slate-100 cursor-pointer"
            >
              {isTheater ? '🗗' : '⛶'}
            </button>

            <a
              href={`https://www.youtube.com/watch?v=${encodeURIComponent(cleanId)}`}
              target="_blank"
              rel="noopener noreferrer"
              title="เปิดดูบน YouTube (กรณีช่องปิดฝังจอ)"
              className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 hover:text-white"
            >
              ↗
            </a>

            <button
              type="button"
              onClick={() => onModeChange('minimized')}
              title="พับเก็บหน้าต่างไลฟ์"
              className="rounded-lg bg-slate-800 hover:bg-rose-600 border border-slate-600 px-1.5 py-0.5 text-[11px] font-black text-slate-200 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 16:9 Official YouTube Live IFrame */}
        <div className="relative w-full aspect-video bg-black">
          <iframe
            ref={iframeRef}
            key={cleanId}
            src={embedUrl}
            title={displayTitle}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="w-full h-full border-0"
          />

          {muted && (
            <button
              type="button"
              onClick={onToggleMute}
              className="absolute bottom-2 right-2 rounded-full bg-slate-950/85 hover:bg-amber-400 hover:text-slate-950 border border-amber-300/80 px-2.5 py-1 text-[10.5px] font-black text-amber-200 shadow-lg cursor-pointer transition-colors"
            >
              🔊 กดเปิดเสียงไลฟ์
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
