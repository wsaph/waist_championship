'use client';

import React, { useEffect, useRef, useState } from 'react';
import { globalInputManager, type InputManager } from '@/engine/core/input_manager';
import type { IslandContextAction } from '@/src/components/hud/island_proximity_hud';
import type { VirtualGamepadLayoutMode } from '@/types/game_types';
import { CoinText } from '@/src/components/ui/gold_coin_icon';

export interface VirtualGamepadProps {
  visible: boolean;
  mode?: Exclude<VirtualGamepadLayoutMode, 'hidden'>;
  joystickOnly?: boolean;
  containerClassName?: string;
  inputManager?: InputManager;
  showPortraitHint?: boolean;
  /** Play-Together contextual primary action docked onto the big golden right-hand button (island mode). */
  primaryAction?: IslandContextAction | null;
  /** Secondary contextual targets rendered as a single compact chip row right above the right action arc. */
  secondaryActions?: readonly IslandContextAction[];
  /** Optional direct callbacks (used by 3v3 Soccer modal or Island quick actions) */
  onMoveChange?: (moveX: number, moveZ: number) => void;
  onPassPress?: () => void;
  onShootChargeStart?: () => void;
  onShootRelease?: () => void;
  onSprintOrTackleChange?: (pressed: boolean, freshPress: boolean) => void;
  onInteractPress?: () => void;
  onEmotePress?: () => void;
}

const CHIP_ACCENT_CLASS: Record<NonNullable<IslandContextAction['accent']>, string> = {
  gold: 'bg-amber-950/90 border-amber-300 text-amber-100',
  emerald: 'bg-emerald-950/90 border-emerald-300 text-emerald-100',
  sky: 'bg-sky-950/90 border-sky-300 text-sky-100',
  rose: 'bg-rose-950/90 border-rose-300 text-rose-100',
  purple: 'bg-purple-950/90 border-fuchsia-300 text-fuchsia-100',
};

/**
 * Multi-Touch Translucent SVG Virtual Gamepad for Mobile, iPad, and iPad Pro 12.9" (`virtual_gamepad.tsx`):
 * - Left: 360° SVG Analog Joystick (`data-joystick-zone="true"` so right-side touch rotates 3D camera freely)
 * - Right: Play-Together style Contextual Golden Primary Action + curved secondary buttons (`วิ่งไว` / `ท่าทาง`)
 *   + single compact chip row for secondary targets (never floating across center 3D screen).
 * - Feeds `input_manager.ts` imperatively via refs — ZERO React `useState` updates during 60 FPS stick dragging!
 */
export function VirtualGamepad({
  visible,
  mode = 'soccer',
  joystickOnly = false,
  containerClassName = 'bottom-3 sm:bottom-5',
  inputManager = globalInputManager,
  showPortraitHint,
  primaryAction = null,
  secondaryActions = [],
  onMoveChange,
  onPassPress,
  onShootChargeStart,
  onShootRelease,
  onSprintOrTackleChange,
  onInteractPress,
  onEmotePress,
}: VirtualGamepadProps) {
  const knobGroupRef = useRef<SVGGElement | null>(null);
  const vectorLineRef = useRef<SVGLineElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const joyCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const shootPointerIdRef = useRef<number | null>(null);
  const sprintPointerIdRef = useRef<number | null>(null);

  const [isPortrait, setIsPortrait] = useState<boolean>(false);
  const [dismissedRotateHint, setDismissedRotateHint] = useState<boolean>(false);
  const [isChargingVisual, setIsChargingVisual] = useState<boolean>(false);
  const [isSprintingVisual, setIsSprintingVisual] = useState<boolean>(false);

  const shouldCheckPortrait = showPortraitHint ?? mode === 'soccer';

  useEffect(() => {
    if (!shouldCheckPortrait) return;
    const checkOrientation = () => {
      if (typeof window === 'undefined') return;
      setIsPortrait(window.innerHeight > window.innerWidth && window.innerWidth < 900);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, [shouldCheckPortrait]);

  useEffect(() => {
    if (!visible) {
      inputManager.setVirtualJoystick(0, 0);
      inputManager.setActionButton('sprint', false);
      inputManager.setActionButton('shoot', false);
      onMoveChange?.(0, 0);
    }
    return () => {
      inputManager.setVirtualJoystick(0, 0);
      inputManager.setActionButton('sprint', false);
      inputManager.setActionButton('shoot', false);
    };
  }, [visible, inputManager, onMoveChange]);

  const setKnobSvgOffset = (svgDx: number, svgDy: number) => {
    const cx = 60 + svgDx;
    const cy = 60 + svgDy;
    if (knobGroupRef.current) {
      knobGroupRef.current.setAttribute('transform', `translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`);
    }
    if (vectorLineRef.current) {
      vectorLineRef.current.setAttribute('x2', cx.toFixed(1));
      vectorLineRef.current.setAttribute('y2', cy.toFixed(1));
    }
  };

  const emitStickAxes = (nx: number, nz: number) => {
    inputManager.setVirtualJoystick(nx, nz);
    onMoveChange?.(nx, nz);
  };

  const updateJoyFromPoint = (clientX: number, clientY: number) => {
    const maxCssRadius = 42;
    const maxSvgRadius = 34;
    const rawDx = clientX - joyCenterRef.current.x;
    const rawDy = clientY - joyCenterRef.current.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(maxCssRadius, dist);
    const ratio = dist > 0.001 ? clampedDist / maxCssRadius : 0;
    const ux = dist > 0.001 ? rawDx / dist : 0;
    const uy = dist > 0.001 ? rawDy / dist : 0;

    setKnobSvgOffset(ux * ratio * maxSvgRadius, uy * ratio * maxSvgRadius);

    if (dist < 6) {
      emitStickAxes(0, 0);
    } else {
      emitStickAxes(ux * ratio, uy * ratio);
    }
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoyFromPoint(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateJoyFromPoint(e.clientX, e.clientY);
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    joyPointerIdRef.current = null;
    setKnobSvgOffset(0, 0);
    emitStickAxes(0, 0);
  };

  const visibleSecondaryChips = secondaryActions.slice(0, 3);

  return (
    <>
      {shouldCheckPortrait && isPortrait && !dismissedRotateHint && (
        <div className="fixed top-16 inset-x-3 z-30 flex justify-center pointer-events-none">
          <div className="pointer-events-auto bg-slate-950/90 border-2 border-amber-400 rounded-2xl px-3.5 py-2 flex items-center gap-2.5 shadow-2xl max-w-sm">
            <span className="text-xl animate-bounce">📱🔄</span>
            <p className="text-[11px] font-extrabold text-amber-200 leading-snug">
              แนะนำหมุนจอเป็น <strong>แนวนอน (Landscape)</strong> เพื่อมุมมองสนามแบบเต็มตา!
            </p>
            <button
              type="button"
              onClick={() => setDismissedRotateHint(true)}
              className="px-2 py-0.5 rounded-lg bg-slate-800 text-xs font-black text-slate-300 cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {visible && (
        <div
          className={`fixed ${containerClassName} inset-x-3 sm:inset-x-6 pb-safe z-30 flex items-end justify-between pointer-events-none select-none touch-none`}
          style={{ touchAction: 'none' }}
        >
          {/* LEFT: 360° SVG Analog Thumb Joystick (isolated from right-screen camera drag) */}
          <div
            data-joystick-zone="true"
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
            className="pointer-events-auto relative w-28 h-28 sm:w-32 sm:h-32 touch-none select-none cursor-grab active:cursor-grabbing shrink-0"
          >
            <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible pointer-events-none">
              <defs>
                <radialGradient id="vgpBaseGlass" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(15,23,42,0.34)" />
                  <stop offset="100%" stopColor="rgba(15,23,42,0.72)" />
                </radialGradient>
                <linearGradient id="vgpKnobGold" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fde047" />
                  <stop offset="55%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#b45309" />
                </linearGradient>
              </defs>

              <circle
                cx="60"
                cy="60"
                r="54"
                fill="url(#vgpBaseGlass)"
                stroke="rgba(255,255,255,0.62)"
                strokeWidth="2.5"
              />
              <circle
                cx="60"
                cy="60"
                r="38"
                fill="none"
                stroke="rgba(254,240,138,0.28)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />

              {/* 4 Cardinal SVG Chevrons */}
              <polygon points="60,12 65,19 55,19" fill="rgba(255,255,255,0.7)" />
              <polygon points="60,108 65,101 55,101" fill="rgba(255,255,255,0.7)" />
              <polygon points="12,60 19,55 19,65" fill="rgba(255,255,255,0.7)" />
              <polygon points="108,60 101,55 101,65" fill="rgba(255,255,255,0.7)" />

              <line
                ref={vectorLineRef}
                x1="60"
                y1="60"
                x2="60"
                y2="60"
                stroke="#38bdf8"
                strokeWidth="4"
                strokeLinecap="round"
                opacity="0.85"
              />

              <g ref={knobGroupRef} transform="translate(60, 60)">
                <circle cx="0" cy="3" r="22" fill="rgba(0,0,0,0.45)" />
                <circle
                  cx="0"
                  cy="0"
                  r="22"
                  fill="url(#vgpKnobGold)"
                  stroke="#ffffff"
                  strokeWidth="2.5"
                />
                <circle cx="0" cy="0" r="11" fill="rgba(15,23,42,0.28)" />
              </g>
            </svg>
          </div>

          {/* RIGHT: Ergonomic Action Arc (+ Play Together Contextual Primary & Secondary Row in Island Mode) */}
          {joystickOnly ? null : mode === 'island' ? (
            <div className="flex flex-col items-end gap-2 pointer-events-none shrink-0">
              {/* Single compact row of secondary targets right above the right action arc (never floating across center) */}
              {visibleSecondaryChips.length > 0 && (
                <div
                  data-joystick-zone="true"
                  className="pointer-events-auto flex items-center justify-end gap-1.5 max-w-[min(58vw,290px)] overflow-x-auto pb-0.5"
                >
                  {visibleSecondaryChips.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        act.onClick();
                      }}
                      className={`px-2.5 py-1 rounded-full border text-[10.5px] font-extrabold shadow-lg flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition ${
                        CHIP_ACCENT_CLASS[act.accent || 'gold']
                      }`}
                    >
                      <span>{act.icon}</span>
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div
                data-joystick-zone="true"
                className="pointer-events-auto relative w-42 h-30 sm:w-44 sm:h-32 touch-none select-none"
              >
                {/* Curved Arc Secondary 1: Sprint Hold Button (Upper-Left of Primary) */}
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    sprintPointerIdRef.current = e.pointerId;
                    setIsSprintingVisual(true);
                    inputManager.setActionButton('sprint', true);
                    onSprintOrTackleChange?.(true, true);
                  }}
                  onPointerUp={(e) => {
                    if (sprintPointerIdRef.current !== e.pointerId) return;
                    sprintPointerIdRef.current = null;
                    setIsSprintingVisual(false);
                    inputManager.setActionButton('sprint', false);
                    onSprintOrTackleChange?.(false, false);
                  }}
                  onPointerCancel={(e) => {
                    if (sprintPointerIdRef.current !== e.pointerId) return;
                    sprintPointerIdRef.current = null;
                    setIsSprintingVisual(false);
                    inputManager.setActionButton('sprint', false);
                    onSprintOrTackleChange?.(false, false);
                  }}
                  className={`absolute left-5 top-0 w-13 h-13 rounded-full flex flex-col items-center justify-center cursor-pointer transition ${
                    isSprintingVisual ? 'scale-95 brightness-110' : ''
                  }`}
                  title="กดค้างเพื่อวิ่งไว"
                >
                  <svg viewBox="0 0 56 56" className="w-13 h-13 pointer-events-none">
                    <circle
                      cx="28"
                      cy="28"
                      r="25"
                      fill={isSprintingVisual ? 'rgba(6,182,212,0.95)' : 'rgba(14,116,144,0.86)'}
                      stroke="#bae6fd"
                      strokeWidth="2.5"
                    />
                    <path d="M31 13 L18 30 H27 L25 43 L38 26 H29 Z" fill="#fde047" />
                  </svg>
                  <span className="absolute -bottom-2.5 text-[9.5px] font-extrabold text-slate-950 bg-white/95 px-1.5 rounded-full shadow">
                    วิ่งไว
                  </span>
                </button>

                {/* Curved Arc Secondary 2: Emote / Radial Activity Button (Lower-Left of Primary) */}
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    inputManager.setActionButton('emote', true);
                    onEmotePress?.();
                  }}
                  onPointerUp={() => inputManager.setActionButton('emote', false)}
                  onPointerCancel={() => inputManager.setActionButton('emote', false)}
                  className="absolute left-0 bottom-1 w-12 h-12 rounded-full flex flex-col items-center justify-center cursor-pointer active:scale-95 transition"
                  title="เปลี่ยนท่าทางตัวละคร"
                >
                  <svg viewBox="0 0 52 52" className="w-12 h-12 pointer-events-none">
                    <circle
                      cx="26"
                      cy="26"
                      r="23"
                      fill="rgba(88,28,135,0.86)"
                      stroke="#e9d5ff"
                      strokeWidth="2.5"
                    />
                    <circle cx="26" cy="26" r="11" fill="none" stroke="#fde047" strokeWidth="2.2" />
                    <circle cx="22" cy="24" r="1.8" fill="#fde047" />
                    <circle cx="30" cy="24" r="1.8" fill="#fde047" />
                    <path
                      d="M21 29 Q26 34 31 29"
                      fill="none"
                      stroke="#fde047"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute -bottom-2.5 text-[9.5px] font-extrabold text-purple-950 bg-purple-100/95 px-1.5 rounded-full shadow">
                    ท่าทาง
                  </span>
                </button>

                {/* Large Golden Play-Together Contextual Primary Action Button */}
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    inputManager.setActionButton('interact', true);
                    if (primaryAction) {
                      primaryAction.onClick();
                    } else {
                      onInteractPress?.();
                    }
                  }}
                  onPointerUp={() => inputManager.setActionButton('interact', false)}
                  onPointerCancel={() => inputManager.setActionButton('interact', false)}
                  className={`absolute right-0 bottom-0 w-[84px] h-[84px] sm:w-[90px] sm:h-[90px] rounded-full flex flex-col items-center justify-center px-1.5 text-center cursor-pointer active:scale-95 transition ${
                    primaryAction
                      ? primaryAction.pulse
                        ? 'bg-gradient-to-b from-amber-200 via-yellow-400 to-rose-500 text-slate-950 border-[3px] border-white shadow-[0_0_24px_rgba(250,204,21,0.9),0_5px_0_#713f12] animate-pulse'
                        : 'rpg-btn-gold border-[3px] border-amber-100 shadow-[0_0_18px_rgba(250,204,21,0.6),0_5px_0_#713f12]'
                      : 'bg-slate-900/80 text-amber-200/80 border-2 border-amber-400/60 shadow-[0_4px_0_#1e1b0a]'
                  }`}
                  title={primaryAction ? `${primaryAction.icon} ${primaryAction.label}` : 'โต้ตอบเป้าหมายใกล้ตัว'}
                >
                  <span className="text-2xl sm:text-[26px] leading-none drop-shadow">
                    {primaryAction ? primaryAction.icon : '✋'}
                  </span>
                  <span className="font-[family-name:var(--font-kanit)] font-black text-[11px] sm:text-xs leading-tight mt-0.5 max-w-[74px] truncate">
                    {primaryAction ? primaryAction.label : 'โต้ตอบ'}
                  </span>
                  {(primaryAction?.subLabel || !primaryAction) && (
                    <span
                      className={`text-[9px] font-extrabold leading-none mt-0.5 max-w-[72px] truncate ${
                        primaryAction ? 'text-amber-950/85' : 'text-amber-200/65'
                      }`}
                    >
                      {primaryAction?.subLabel ? (
                        <CoinText text={primaryAction.subLabel} size={11} />
                      ) : (
                        'เดินเข้าใกล้'
                      )}
                    </span>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div
              data-joystick-zone="true"
              className="pointer-events-auto relative w-44 sm:w-48 h-28 sm:h-32 touch-none select-none shrink-0"
            >
              {/* 1. Pass / Call for Pass */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  inputManager.setActionButton('pass', true);
                  onPassPress?.();
                }}
                onPointerUp={() => inputManager.setActionButton('pass', false)}
                onPointerCancel={() => inputManager.setActionButton('pass', false)}
                className="absolute left-0 bottom-0 w-16 h-16 sm:w-18 sm:h-18 rounded-full flex items-center justify-center cursor-pointer active:scale-95 transition"
              >
                <svg viewBox="0 0 68 68" className="w-full h-full pointer-events-none">
                  <circle
                    cx="34"
                    cy="34"
                    r="31"
                    fill="rgba(2,132,199,0.88)"
                    stroke="#ffffff"
                    strokeWidth="2.5"
                  />
                  <text
                    x="34"
                    y="31"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="12.5"
                    fontWeight="900"
                  >
                    ส่งบอล
                  </text>
                  <text
                    x="34"
                    y="46"
                    textAnchor="middle"
                    fill="#bae6fd"
                    fontSize="10.5"
                    fontWeight="800"
                  >
                    ขอบอล
                  </text>
                </svg>
              </button>

              {/* 2. Sprint / Slide Tackle */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  sprintPointerIdRef.current = e.pointerId;
                  setIsSprintingVisual(true);
                  inputManager.setActionButton('sprint', true);
                  inputManager.setActionButton('tackle', true);
                  onSprintOrTackleChange?.(true, true);
                }}
                onPointerUp={(e) => {
                  if (sprintPointerIdRef.current !== e.pointerId) return;
                  sprintPointerIdRef.current = null;
                  setIsSprintingVisual(false);
                  inputManager.setActionButton('sprint', false);
                  inputManager.setActionButton('tackle', false);
                  onSprintOrTackleChange?.(false, false);
                }}
                onPointerCancel={(e) => {
                  if (sprintPointerIdRef.current !== e.pointerId) return;
                  sprintPointerIdRef.current = null;
                  setIsSprintingVisual(false);
                  inputManager.setActionButton('sprint', false);
                  inputManager.setActionButton('tackle', false);
                  onSprintOrTackleChange?.(false, false);
                }}
                className={`absolute left-14 sm:left-16 -top-2 w-15 h-15 sm:w-16 sm:h-16 rounded-full flex items-center justify-center cursor-pointer transition ${
                  isSprintingVisual ? 'scale-95 brightness-110' : ''
                }`}
              >
                <svg viewBox="0 0 62 62" className="w-full h-full pointer-events-none">
                  <circle
                    cx="31"
                    cy="31"
                    r="28"
                    fill={isSprintingVisual ? '#facc15' : 'rgba(217,119,6,0.9)'}
                    stroke="#fef08a"
                    strokeWidth="2.5"
                  />
                  <text
                    x="31"
                    y="29"
                    textAnchor="middle"
                    fill={isSprintingVisual ? '#0f172a' : '#ffffff'}
                    fontSize="11.5"
                    fontWeight="900"
                  >
                    สปรินต์
                  </text>
                  <text
                    x="31"
                    y="43"
                    textAnchor="middle"
                    fill={isSprintingVisual ? '#1e293b' : '#fef3c7'}
                    fontSize="10.5"
                    fontWeight="800"
                  >
                    สไลด์
                  </text>
                </svg>
              </button>

              {/* 3. Hold-to-Charge Shoot */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  shootPointerIdRef.current = e.pointerId;
                  setIsChargingVisual(true);
                  inputManager.setActionButton('shoot', true);
                  onShootChargeStart?.();
                }}
                onPointerUp={(e) => {
                  if (shootPointerIdRef.current !== e.pointerId) return;
                  shootPointerIdRef.current = null;
                  setIsChargingVisual(false);
                  inputManager.setActionButton('shoot', false);
                  onShootRelease?.();
                }}
                onPointerCancel={(e) => {
                  if (shootPointerIdRef.current !== e.pointerId) return;
                  shootPointerIdRef.current = null;
                  setIsChargingVisual(false);
                  inputManager.setActionButton('shoot', false);
                  onShootRelease?.();
                }}
                className={`absolute right-0 bottom-0 w-20 h-20 sm:w-23 sm:h-23 rounded-full flex items-center justify-center cursor-pointer transition ${
                  isChargingVisual ? 'scale-105' : ''
                }`}
              >
                <svg viewBox="0 0 88 88" className="w-full h-full pointer-events-none">
                  <circle cx="44" cy="46" r="39" fill="rgba(0,0,0,0.38)" />
                  <circle
                    cx="44"
                    cy="43"
                    r="38"
                    fill={isChargingVisual ? '#f59e0b' : '#e11d48'}
                    stroke="#ffffff"
                    strokeWidth="3"
                  />
                  <circle
                    cx="44"
                    cy="43"
                    r="32"
                    fill="none"
                    stroke="#fde047"
                    strokeWidth="3"
                    strokeDasharray={isChargingVisual ? '201 0' : '130 70'}
                  />
                  <text
                    x="44"
                    y="40"
                    textAnchor="middle"
                    fill={isChargingVisual ? '#0f172a' : '#ffffff'}
                    fontSize="15.5"
                    fontWeight="900"
                  >
                    {isChargingVisual ? 'ปล่อย=ยิง!' : 'ยิงประตู'}
                  </text>
                  <text
                    x="44"
                    y="56"
                    textAnchor="middle"
                    fill={isChargingVisual ? '#1e293b' : '#ffe4e6'}
                    fontSize="11"
                    fontWeight="800"
                  >
                    กดค้างชาร์จ
                  </text>
                </svg>
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
