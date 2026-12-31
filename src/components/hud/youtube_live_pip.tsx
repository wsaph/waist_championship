'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import {
  buildLiveEmbedUrl,
  buildLiveWatchUrl,
  detectLiveStreamProvider,
  type LiveStreamProvider,
} from '@/festivals/new-year/catalog';
import type { StageLiveStreamMode } from '@/engine/scene/stage_live_css3d';

export type YoutubeLiveDisplayMode = 'stage3d' | 'pip' | 'theater' | 'minimized';

export interface YoutubeLiveChannelOption {
  slot: number;
  provider?: LiveStreamProvider;
  videoId: string;
  title: string;
}

export interface YoutubeLivePipProps {
  /** Active YouTube / Facebook Live streams (up to 8 slots matching the 4×2 curved left-arc wall) */
  screens?: readonly YoutubeLiveChannelOption[];
  /** Currently selected screen slot (0..7) */
  activeSlot?: number;
  onSelectSlot?: (slot: number) => void;
  /** Legacy single-screen fallback props */
  videoId?: string;
  title?: string;
  /** True when the 3D floating stage-side screens are active (e.g., New Year Cloud Platform) */
  canUseStage3d: boolean;
  mode: YoutubeLiveDisplayMode;
  muted: boolean;
  /** 3-tier stream concurrency mode in 3D view: 'all' (up to 8), 'active_row' (4), 'single' (1) */
  streamMode?: StageLiveStreamMode;
  onCycleStreamMode?: () => void;
  onModeChange: (next: YoutubeLiveDisplayMode) => void;
  onToggleMute: () => void;
}

/**
 * Hybrid Multi-Screen Live Countdown HUD Controller (YouTube Live + Facebook Live · Up to 8 Screens):
 * - `'stage3d'`  : Videos play live ON the 4×2 curved 3D stage-side wall via Three.js `CSS3DRenderer`
 *                  with 1–8 channel switcher, 1-click "📺 พกติดมุมจอ (PiP)", 3-mode budget toggle, & Sound Toggle!
 * - `'pip'`      : Floating 16:9 corner player with 1–8 channel switcher so players can walk to
 *                  Fish / Onsen while watching and switching channels!
 * - `'theater'`  : Large centered 16:9 countdown viewer with 1–8 channel switcher.
 * - `'minimized'`: Tiny pulsing pill at top-right to restore anytime.
 */
export function YoutubeLivePip({
  screens,
  activeSlot = 0,
  onSelectSlot,
  videoId,
  title,
  canUseStage3d,
  mode,
  muted,
  streamMode = 'all',
  onCycleStreamMode,
  onModeChange,
  onToggleMute,
}: YoutubeLivePipProps) {
  const effectiveScreens: Array<YoutubeLiveChannelOption & { provider: LiveStreamProvider }> =
    screens && screens.length > 0
      ? screens
          .filter((s) => s.videoId.trim().length > 0)
          .map((s) => ({
            ...s,
            provider: detectLiveStreamProvider(s.videoId, s.provider),
          }))
      : videoId?.trim()
        ? [
            {
              slot: 0,
              provider: detectLiveStreamProvider(videoId),
              videoId: videoId.trim(),
              title: title?.trim() || '',
            },
          ]
        : [];

  const activeScreen =
    effectiveScreens.find((s) => s.slot === activeSlot) ?? effectiveScreens[0] ?? null;
  const cleanId = activeScreen?.videoId.trim() ?? '';
  const activeProvider: LiveStreamProvider = activeScreen?.provider ?? 'youtube';
  const activeRow = activeScreen ? Math.floor(activeScreen.slot / 4) : 0;
  const displayTitle =
    activeScreen?.title.trim() ||
    (activeScreen && effectiveScreens.length > 1
      ? `LIVE COUNTDOWN จอ ${activeScreen.slot + 1}`
      : 'LIVE COUNTDOWN 2027');

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const initialMuteAtMountRef = useRef<boolean>(muted);
  const lastMountedKeyRef = useRef<string>('');

  const effectiveMode: YoutubeLiveDisplayMode =
    mode === 'stage3d' && !canUseStage3d ? 'pip' : mode;

  const is2dPlayerVisible = effectiveMode === 'pip' || effectiveMode === 'theater';
  const mountKey = is2dPlayerVisible && cleanId ? `${activeProvider}:${cleanId}:2d` : '';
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

  // Keep 2D YouTube iframe audio synchronized via zero-reload postMessage
  useEffect(() => {
    if (!is2dPlayerVisible || activeProvider !== 'youtube') return;
    if (!muted) {
      sendYtCommand('unMute');
      sendYtCommand('setVolume', [100]);
      sendYtCommand('playVideo');
    } else {
      sendYtCommand('mute');
    }
  }, [muted, is2dPlayerVisible, activeProvider, sendYtCommand]);

  if (!cleanId || !activeScreen) return null;

  const hasMultiChannels = effectiveScreens.length > 1;
  const watchUrl = buildLiveWatchUrl({ provider: activeProvider, videoId: cleanId });

  const renderStreamModeButton = () => {
    if (!hasMultiChannels || !onCycleStreamMode) return null;
    const isSingle = streamMode === 'single';
    const isRow = streamMode === 'active_row';
    const label = isSingle
      ? '⚡ 1 จอ'
      : isRow
        ? `📺 4 จอ (${activeRow === 1 ? 'แถวบน' : 'แถวล่าง'})`
        : `🔥 ครบ (${effectiveScreens.length} จอ)`;
    const tip = isSingle
      ? 'โหมดประหยัด: เล่นสดเฉพาะช่องที่เลือก (คลิกเพื่อสลับโหมด)'
      : isRow
        ? 'โหมดสมดุล: เล่นสดเฉพาะแถวที่มีช่องที่เลือกอยู่ 4 จอ (คลิกเพื่อสลับโหมด)'
        : `เปิดสดพร้อมกันครบ ${effectiveScreens.length} จอ (คลิกเพื่อลดจำนวนจอให้ลื่นขึ้น)`;
    return (
      <button
        type="button"
        onClick={onCycleStreamMode}
        title={tip}
        className={`rounded-xl border px-2 py-1 text-[10.5px] font-black cursor-pointer transition-colors ${
          isSingle
            ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/60 text-amber-200'
            : isRow
              ? 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/60 text-sky-200'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
        }`}
      >
        {label}
      </button>
    );
  };

  const renderChannelPills = () => {
    if (!hasMultiChannels || !onSelectSlot) return null;
    return (
      <div className="flex flex-wrap items-center gap-1 max-h-[68px] overflow-y-auto">
        {effectiveScreens.map((sc) => {
          const isSel = sc.slot === activeScreen.slot;
          const isFb = sc.provider === 'facebook';
          const shortTitle = sc.title.trim()
            ? sc.title.trim().slice(0, 12)
            : `จอ ${sc.slot + 1}`;
          return (
            <button
              key={sc.slot}
              type="button"
              onClick={() => onSelectSlot(sc.slot)}
              title={`สลับไปดู จอ ${sc.slot + 1} (${isFb ? 'Facebook Live' : 'YouTube Live'}): ${sc.title.trim() || 'LIVE'}`}
              className={`rounded-lg border px-1.5 py-0.5 text-[10px] font-black cursor-pointer transition-all truncate max-w-[112px] ${
                isSel
                  ? 'bg-amber-400 border-amber-200 text-slate-950 shadow'
                  : isFb
                    ? 'bg-blue-950/85 hover:bg-blue-900 border-blue-500/60 text-blue-100'
                    : 'bg-slate-900/90 hover:bg-slate-800 border-slate-600 text-slate-200'
              }`}
            >
              {isSel ? '⭐' : isFb ? '📘' : '🔴'} {sc.slot + 1}: {shortTitle}
            </button>
          );
        })}
      </div>
    );
  };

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
          <span>
            📺 เปิดดูไลฟ์{hasMultiChannels ? ` (${effectiveScreens.length} จอ)` : ''}: {displayTitle}
          </span>
        </button>
      </div>
    );
  }

  // MODE 2: STAGE 3D (CSS3DRenderer renders up to 8 live videos IN the 3D scene!)
  if (effectiveMode === 'stage3d') {
    return (
      <div className="fixed top-[72px] sm:top-[76px] right-2.5 sm:right-4 z-[42] pointer-events-auto max-w-[92vw] sm:max-w-[380px]">
        <div
          className={`rounded-2xl border-2 bg-slate-950/90 backdrop-blur-md shadow-[0_10px_28px_rgba(0,0,0,0.55)] px-2.5 py-2 space-y-1.5 ${
            activeProvider === 'facebook' ? 'border-blue-400/85' : 'border-red-400/85'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-black text-white shrink-0 ${
                  activeProvider === 'facebook' ? 'bg-blue-600' : 'bg-red-600'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                {activeProvider === 'facebook' ? 'FB' : 'YT'} จอ {activeScreen.slot + 1}
              </span>
              <span className="text-[11px] sm:text-xs font-black text-amber-100 truncate max-w-[165px] sm:max-w-[215px]">
                {displayTitle}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={
                  activeProvider === 'facebook'
                    ? 'เปิดดูบน Facebook (กรณี Safari/Brave บล็อกฝังจอ)'
                    : 'เปิดดูบน YouTube (กรณีช่องปิดฝังจอ)'
                }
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

          {renderChannelPills()}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'เปิดเสียงไลฟ์ช่องที่เลือก (ปิดเพลงเกาะชั่วคราว)' : 'ปิดเสียงไลฟ์'}
              className={`rounded-xl border px-2.5 py-1 text-[11px] font-black cursor-pointer transition-colors ${
                muted
                  ? 'bg-amber-400 hover:bg-amber-300 border-amber-200 text-slate-950 animate-pulse'
                  : 'bg-emerald-500/25 hover:bg-emerald-500/35 border-emerald-400/60 text-emerald-200'
              }`}
            >
              {muted ? '🔇 เปิดเสียง' : '🔊 เสียงเปิด'}
            </button>

            <button
              type="button"
              onClick={() => onModeChange('pip')}
              title="ดึงช่องที่เลือกมาพกติดมุมจอ เดินไปตกปลาหรือแช่ออนเซ็นพร้อมดูต่อได้เลย!"
              className="rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:brightness-110 border border-sky-300/70 px-2.5 py-1 text-[11px] font-black text-white cursor-pointer shadow"
            >
              📺 พกติดมุมจอ (PiP)
            </button>

            {renderStreamModeButton()}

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
  const embedUrl = buildLiveEmbedUrl({
    provider: activeProvider,
    videoId: cleanId,
    muted: activeProvider === 'facebook' ? muted : initialMuteAtMountRef.current,
    controls: true,
  });

  return (
    <div
      className={
        isTheater
          ? 'fixed top-[72px] sm:top-[78px] left-1/2 -translate-x-1/2 z-[46] w-[94vw] sm:w-[580px] md:w-[680px] pointer-events-auto'
          : 'fixed top-[72px] sm:top-[76px] right-2.5 sm:right-4 z-[42] w-[264px] sm:w-[340px] md:w-[390px] pointer-events-auto'
      }
    >
      <div
        className={`rounded-2xl overflow-hidden border-2 bg-slate-950/95 shadow-[0_14px_38px_rgba(0,0,0,0.65)] backdrop-blur-md ${
          activeProvider === 'facebook' ? 'border-blue-400/85' : 'border-red-400/85'
        }`}
      >
        {/* Title & Controls Bar */}
        <div
          className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b ${
            activeProvider === 'facebook'
              ? 'bg-gradient-to-r from-blue-950/95 via-slate-950 to-indigo-950/95 border-blue-400/35'
              : 'bg-gradient-to-r from-red-950/95 via-slate-950 to-indigo-950/95 border-red-400/35'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-black text-white shrink-0 ${
                activeProvider === 'facebook' ? 'bg-blue-600' : 'bg-red-600'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              {activeProvider === 'facebook' ? 'FB' : 'YT'} จอ {activeScreen.slot + 1}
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
                title="ส่งวิดีโอกลับไปฉายบนผนังจอ 3D ข้างเวที"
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
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={
                activeProvider === 'facebook'
                  ? 'เปิดดูบน Facebook (กรณี Safari/Brave บล็อกฝังจอ)'
                  : 'เปิดดูบน YouTube (กรณีช่องปิดฝังจอ)'
              }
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

        {/* Multi-Channel Switcher Bar (1–8) inside PiP / Theater */}
        {hasMultiChannels && onSelectSlot && (
          <div className="px-2.5 py-1.5 bg-slate-950/95 border-b border-slate-800">
            {renderChannelPills()}
          </div>
        )}

        {/* 16:9 Official YouTube / Facebook Live IFrame */}
        <div className="relative w-full aspect-video bg-black">
          <iframe
            ref={iframeRef}
            key={activeProvider === 'facebook' ? `${cleanId}:${muted ? 'm' : 'u'}` : cleanId}
            src={embedUrl}
            title={displayTitle}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="w-full h-full border-0"
          />

          {muted && activeProvider === 'youtube' && (
            <button
              type="button"
              onClick={onToggleMute}
              className="absolute bottom-2 right-2 rounded-full bg-slate-950/85 hover:bg-amber-400 hover:text-slate-950 border border-amber-300/80 px-2.5 py-1 text-[10.5px] font-black text-amber-200 shadow-lg cursor-pointer transition-colors"
            >
              🔊 กดเปิดเสียงไลฟ์
            </button>
          )}
        </div>

        {activeProvider === 'facebook' && (
          <div className="px-2.5 py-1 bg-blue-950/60 border-t border-blue-400/25 flex items-center justify-between gap-2 text-[10px] text-blue-200/90">
            <span className="truncate">📘 Facebook Live (กดลำโพงในจอหรือปุ่มด้านบนได้)</span>
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-bold text-blue-100 hover:text-white shrink-0"
            >
              เปิดบน FB ↗
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
