'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  minimapPointToWorld,
  renderIslandMinimap,
  type MinimapFrameData,
} from '@/engine/scene/minimap_renderer';

export interface IslandMinimapHudProps {
  visible: boolean;
  isDrawerOpen?: boolean;
  readFrameData: () => MinimapFrameData | null;
  onNavigateWorld: (wx: number, wz: number) => void;
}

const MINI_CSS_W = 192;
const MINI_CSS_H = 136;
const EXPANDED_CSS_W = 520;
const EXPANDED_CSS_H = 368;
const REDRAW_INTERVAL_MS = 66; // ~15 FPS throttled canvas updates (0 React re-renders)

export function IslandMinimapHud({
  visible,
  isDrawerOpen = false,
  readFrameData,
  onNavigateWorld,
}: IslandMinimapHudProps) {
  const [isMobilePopoverOpen, setIsMobilePopoverOpen] = useState(false);
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(false);
  const [isExpandedOpen, setIsExpandedOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const mobileCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const desktopCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const expandedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const readFrameDataRef = useRef(readFrameData);
  readFrameDataRef.current = readFrameData;

  // Close mobile popover on outside click / Escape
  useEffect(() => {
    if (!isMobilePopoverOpen && !isExpandedOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        isMobilePopoverOpen &&
        rootRef.current &&
        !rootRef.current.contains(e.target as Node)
      ) {
        setIsMobilePopoverOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobilePopoverOpen(false);
        setIsExpandedOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isMobilePopoverOpen, isExpandedOpen]);

  useEffect(() => {
    if (!visible) {
      setIsMobilePopoverOpen(false);
      setIsExpandedOpen(false);
    }
  }, [visible]);

  // Lightweight throttled Canvas 2D draw loop (active only when at least one minimap canvas is visible)
  useEffect(() => {
    if (!visible) return;
    let rafId = 0;
    let lastDrawAt = 0;

    const paintCanvas = (
      canvas: HTMLCanvasElement | null,
      cssW: number,
      cssH: number,
      data: MinimapFrameData,
      showLabels: boolean
    ) => {
      if (!canvas) return;
      // Skip invisible CSS-hidden canvases (e.g. desktop box on mobile screen)
      if (canvas.offsetParent === null && !showLabels) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      renderIslandMinimap(ctx, cssW, cssH, data, {
        showLabels,
        paddingPx: showLabels ? 22 : 9,
      });
      ctx.restore();
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (typeof document !== 'undefined' && document.hidden) return;
      if (now - lastDrawAt < REDRAW_INTERVAL_MS) return;
      lastDrawAt = now;

      const data = readFrameDataRef.current();
      if (!data) return;

      if (isExpandedOpen) {
        paintCanvas(expandedCanvasRef.current, EXPANDED_CSS_W, EXPANDED_CSS_H, data, true);
      }
      if (isMobilePopoverOpen) {
        paintCanvas(mobileCanvasRef.current, MINI_CSS_W, MINI_CSS_H, data, false);
      }
      if (!isDesktopCollapsed) {
        paintCanvas(desktopCanvasRef.current, MINI_CSS_W, MINI_CSS_H, data, false);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [visible, isMobilePopoverOpen, isDesktopCollapsed, isExpandedOpen]);

  const handleCanvasTap = useCallback(
    (
      ev: React.MouseEvent<HTMLCanvasElement>,
      cssW: number,
      cssH: number,
      paddingPx: number,
      closeAfterTap: boolean
    ) => {
      const data = readFrameDataRef.current();
      if (!data) return;
      const rect = ev.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = ((ev.clientX - rect.left) / rect.width) * cssW;
      const py = ((ev.clientY - rect.top) / rect.height) * cssH;
      const worldPt = minimapPointToWorld(px, py, data.bounds, cssW, cssH, paddingPx);
      onNavigateWorld(worldPt.x, worldPt.z);
      if (closeAfterTap) {
        setIsExpandedOpen(false);
        setIsMobilePopoverOpen(false);
      }
    },
    [onNavigateWorld]
  );

  if (!visible) return null;

  return (
    <>
      <div
        ref={rootRef}
        className={`relative flex flex-col items-end pointer-events-auto select-none shrink-0 transition-[margin] duration-300 ${
          isDrawerOpen ? 'hidden xl:flex xl:mr-[356px]' : ''
        }`}
      >
        {/* Mobile (< md): Compact Pill + Tap Popover */}
        <div className="md:hidden relative">
          <button
            type="button"
            onClick={() => setIsMobilePopoverOpen((v) => !v)}
            aria-expanded={isMobilePopoverOpen}
            title="เปิดแผนที่นำทางรอบเกาะ (แตะจุดบนแผนที่เพื่อเดินอัตโนมัติ)"
            className={`rpg-panel rounded-full px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-extrabold shadow-lg cursor-pointer transition ${
              isMobilePopoverOpen
                ? 'ring-2 ring-amber-300 text-amber-200'
                : 'text-amber-100 hover:brightness-110'
            }`}
          >
            <span className="leading-none">🗺️</span>
            <span className="whitespace-nowrap">แผนที่</span>
            <span className="text-[10px] text-amber-300 leading-none">
              {isMobilePopoverOpen ? '▴' : '▾'}
            </span>
          </button>

          {isMobilePopoverOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-[208px] rpg-panel rounded-2xl p-2 space-y-1.5 shadow-2xl z-30">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] font-extrabold text-amber-300">
                  🗺️ แตะแผนที่เพื่อเดินไป
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobilePopoverOpen(false);
                    setIsExpandedOpen(true);
                  }}
                  title="ขยายแผนที่ใหญ่พร้อมชื่อโซน"
                  className="w-5 h-5 rounded-md bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-amber-200 text-[11px] font-bold flex items-center justify-center cursor-pointer"
                >
                  ⤢
                </button>
              </div>
              <canvas
                ref={mobileCanvasRef}
                onClick={(e) => handleCanvasTap(e, MINI_CSS_W, MINI_CSS_H, 9, false)}
                className="w-full h-[136px] rounded-xl border border-sky-300/60 cursor-crosshair block"
              />
            </div>
          )}
        </div>

        {/* Tablet & Desktop (md+): Live Interactive Minimap Card (Collapsible) */}
        <div className="hidden md:flex flex-col items-end">
          {isDesktopCollapsed ? (
            <button
              type="button"
              onClick={() => setIsDesktopCollapsed(false)}
              title="เปิดแผนที่ย่อ (Minimap)"
              className="rpg-panel rounded-full px-3 py-1.5 flex items-center gap-1.5 text-xs font-extrabold text-amber-100 hover:brightness-110 shadow-lg cursor-pointer transition"
            >
              <span>🗺️</span>
              <span>แผนที่</span>
            </button>
          ) : (
            <div className="rpg-panel rounded-2xl p-1.5 w-[184px] xl:w-[208px] shadow-2xl space-y-1">
              <div className="flex items-center justify-between px-1 gap-1">
                <span className="text-[10px] font-extrabold text-amber-300 truncate">
                  🗺️ แผนที่เกาะ
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsExpandedOpen(true)}
                    title="ขยายแผนที่ใหญ่พร้อมชื่อโซน"
                    className="w-5 h-5 rounded-md bg-slate-900/90 hover:bg-amber-400 hover:text-slate-950 text-amber-200 text-[11px] font-extrabold flex items-center justify-center cursor-pointer transition"
                  >
                    ⤢
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDesktopCollapsed(true)}
                    title="พับแผนที่เก็บชั่วคราว"
                    className="w-5 h-5 rounded-md bg-slate-900/90 hover:bg-slate-700 text-slate-300 text-[11px] font-extrabold flex items-center justify-center cursor-pointer transition"
                  >
                    −
                  </button>
                </div>
              </div>

              <canvas
                ref={desktopCanvasRef}
                onClick={(e) => handleCanvasTap(e, MINI_CSS_W, MINI_CSS_H, 9, false)}
                title="คลิกจุดบนแผนที่เพื่อสั่งตัวละครเดินไปอัตโนมัติ"
                className="w-full aspect-[192/136] rounded-xl border border-sky-300/60 cursor-crosshair block"
              />

              <div className="flex items-center justify-between px-1 text-[9px] font-bold text-amber-100/75">
                <span>แตะแผนที่เพื่อเดิน</span>
                <span>🟡 เรา • 🟢 เพื่อนเดิน</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Expanded Full-Label Interactive Island Map Modal */}
      {isExpandedOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 pointer-events-auto"
          onClick={() => setIsExpandedOpen(false)}
        >
          <div
            className="w-[min(94vw,560px)] rpg-panel rounded-3xl p-3.5 sm:p-4 shadow-2xl space-y-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-[family-name:var(--font-kanit)] font-extrabold text-sm sm:text-base text-amber-300">
                  🗺️ แผนที่หมู่บ้านเกาะฮอกไกโด
                </h3>
                <p className="text-[11px] font-bold text-amber-100/80">
                  แตะที่จุดใดก็ได้บนแผนที่เพื่อสั่งตัวละครเดินไปอัตโนมัติ!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsExpandedOpen(false)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-700 text-amber-100 border border-slate-600 text-xs font-extrabold cursor-pointer transition shrink-0"
              >
                ✕ ปิด
              </button>
            </div>

            <canvas
              ref={expandedCanvasRef}
              onClick={(e) => handleCanvasTap(e, EXPANDED_CSS_W, EXPANDED_CSS_H, 22, true)}
              className="w-full aspect-[520/368] rounded-2xl border-2 border-sky-300/75 cursor-crosshair block shadow-inner"
            />

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10.5px] font-bold text-amber-100/85">
              <span>🟡 ลูกศร = ตัวเรา</span>
              <span>🟢 วงเขียว = เพื่อนออนไลน์/เดินอยู่</span>
              <span>🔵 จุดจาง = เพื่อนอื่น</span>
              <span>🟨 บ้านฉัน / 🟧 บ้านเพื่อน</span>
              <span>🔴 วงกระพริบ = กีฬามีห้องรอ</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
