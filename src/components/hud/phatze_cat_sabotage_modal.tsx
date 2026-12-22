'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buildPetMesh } from '@/engine/entities/character_entity';
import { disposeObject3D } from '@/engine/scene/scene_manager';
import {
  COIN_SABOTAGE_ACTIVITY_COPY,
  COIN_SABOTAGE_HEADLINE,
  type CoinSabotageActivity,
  type SpecialCatSabotageMode,
} from '@/lib/special_phatze_cat';

export interface PhatzeCatSabotageModalProps {
  activity: CoinSabotageActivity | null;
  sabotageMode: SpecialCatSabotageMode;
  onDismiss: () => void;
  onAllowEscape: (activity: CoinSabotageActivity) => void;
}

const STRICT_DODGE_QUOTES = [
  'บอกแล้วว่าไม่ให้โว้ย! มีแมวสามสีแล้วยังจะเอาเหรียญไปทำอะไรอีก!! 🍑💢',
  'กดไปก็เท่านั้นแหละ หันก้น 3D ขวางไว้หมดแล้ว แบร่! 😜🍑',
  'ไม่ให้ผ่านโว้ย! อยู่จ้องพุงเราตรงนี้นี่แหละ! 🐱🚫💰',
];

function MiniGachaCat3DPreview({ showButt }: { showButt: boolean }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const showButtRef = useRef(showButt);
  showButtRef.current = showButt;
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFallback(true);
      return;
    }

    const w = 220;
    const h = 175;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 40);
    camera.position.set(0, 1.15, 3.25);
    camera.lookAt(0, 0.62, 0);

    const hemi = new THREE.HemisphereLight(0xfff7ed, 0xfbcfe8, 1.35);
    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(2.5, 4, 3);
    scene.add(hemi, key);

    const pivot = new THREE.Group();
    scene.add(pivot);

    const petParts = buildPetMesh('pet_gacha_calico_cat');
    if (petParts) {
      petParts.petGroup.scale.set(1.26, 1.24, 1.32);
      pivot.add(petParts.petGroup);
    }

    // Local +X faces viewer when rotation.y = -Math.PI/2; butt (-X) faces viewer when rotation.y = +Math.PI/2
    let currentYaw = -Math.PI / 2;
    let rafId = 0;
    const clock = new THREE.Clock();
    let elapsed = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, clock.getDelta());
      elapsed += dt;

      const butt = showButtRef.current;
      const targetYaw = butt ? Math.PI / 2 : -Math.PI / 2;
      currentYaw += (targetYaw - currentYaw) * (1 - Math.exp(-12 * dt));
      pivot.rotation.y = currentYaw + (butt ? Math.sin(elapsed * 14) * 0.18 : Math.sin(elapsed * 4) * 0.12);

      if (butt) {
        pivot.rotation.z = -0.14 + Math.cos(elapsed * 14) * 0.06;
        pivot.position.y = 0.04;
      } else {
        // Rear up playfully on 2 hind legs blocking coins!
        pivot.rotation.z = 0.42 + Math.sin(elapsed * 7) * 0.08;
        pivot.position.y = 0.18 + Math.abs(Math.sin(elapsed * 7)) * 0.1;
      }

      if (petParts) {
        petParts.tailMesh.rotation.y = Math.sin(elapsed * (butt ? 18 : 11)) * 0.55;
        petParts.animateFx?.(elapsed, 0);
      }

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(rafId);
      if (petParts) petParts.petGroup.userData.disposed = true;
      disposeObject3D(scene);
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        // ignore
      }
      container.innerHTML = '';
    };
  }, []);

  if (fallback) {
    return (
      <div className="h-44 flex items-center justify-center text-6xl select-none">
        {showButt ? '🍑🐱' : '🐱🌸'}
      </div>
    );
  }

  return <div ref={hostRef} className="relative z-10 w-[220px] h-[175px] mx-auto" />;
}

export function PhatzeCatSabotageModal({
  activity,
  sabotageMode,
  onDismiss,
  onAllowEscape,
}: PhatzeCatSabotageModalProps) {
  const [step, setStep] = useState<0 | 1>(0);
  const [strictTries, setStrictTries] = useState(0);

  useEffect(() => {
    setStep(0);
    setStrictTries(0);
  }, [activity]);

  if (!activity) return null;

  const copy = COIN_SABOTAGE_ACTIVITY_COPY[activity];
  const isStrict = sabotageMode === 'strict';
  const isButtPhase = step === 1;

  const handlePrimaryClick = () => {
    if (activity === 'daily_checkin') {
      onDismiss();
      return;
    }
    if (!isButtPhase) {
      setStep(1);
      if (isStrict) setStrictTries(1);
      return;
    }
    if (isStrict) {
      setStrictTries((n) => n + 1);
      return;
    }
    onAllowEscape(activity);
  };

  const strictOffsetX =
    isStrict && strictTries > 0 ? ((strictTries % 3) - 1) * 28 : 0;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
      onClick={onDismiss}
    >
      <div
        className="relative w-full max-w-md rounded-3xl border-[3px] border-pink-400 bg-gradient-to-b from-[#FFFDF7] via-[#FFF1F5] to-[#FEF9C3] p-5 shadow-[0_18px_50px_rgba(236,72,153,0.42)] text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Special Badge */}
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pink-500 text-white px-3 py-1 text-[11px] font-extrabold tracking-wide shadow-sm">
            🌸🐱 แมวสามสีพิเศษขัดขวาง!!
          </span>
          <button
            type="button"
            onClick={onDismiss}
            className="w-7 h-7 rounded-full bg-white/90 border-2 border-slate-900 text-slate-900 text-xs font-black hover:bg-pink-100 cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            ✕
          </button>
        </div>

        {/* Authentic Live 3D Gacha Calico Cat Preview */}
        <div className="relative flex items-center justify-center my-1">
          <div className="absolute w-44 h-44 rounded-full bg-pink-300/35 blur-2xl pointer-events-none" />
          <MiniGachaCat3DPreview showButt={isButtPhase} />
          <div className="absolute right-3 top-2 z-20 rounded-2xl bg-red-500 text-white border-2 border-slate-900 px-2.5 py-1 text-xs font-black rotate-6 shadow-md">
            {isButtPhase ? '🍑 ไม่ให้โว้ย!' : '🚫💰 ห้ามเก็บ!'}
          </div>
        </div>

        {/* Speech Callout */}
        <div className="rounded-2xl bg-white border-[2.5px] border-slate-900 px-4 py-3 text-center shadow-[3px_3px_0px_#18181B]">
          <div className="font-[family-name:var(--font-kanit)] text-base sm:text-lg font-black text-pink-600 leading-snug">
            “{COIN_SABOTAGE_HEADLINE}”
          </div>
          <div className="mt-1 text-xs font-bold text-slate-700">{copy.title}</div>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            {isButtPhase
              ? isStrict && strictTries > 0
                ? STRICT_DODGE_QUOTES[(strictTries - 1) % STRICT_DODGE_QUOTES.length]
                : copy.buttTaunt
              : copy.detail}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={handlePrimaryClick}
            style={{ transform: `translateX(${strictOffsetX}px)` }}
            className={`w-full rounded-2xl border-[2.5px] border-slate-900 px-4 py-2.5 text-sm font-black shadow-[3px_3px_0px_#18181B] transition-all cursor-pointer active:translate-y-0.5 ${
              isButtPhase && !isStrict
                ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                : 'bg-amber-300 hover:bg-amber-200 text-slate-950'
            }`}
          >
            {isButtPhase
              ? isStrict
                ? `ขอเถอะนะแมวสามสี!! (โดนหันก้นใส่ไปแล้ว ${strictTries} รอบ 🍑)`
                : copy.escapeButton
              : copy.pleaButton}
          </button>

          <button
            type="button"
            onClick={onDismiss}
            className="w-full rounded-xl bg-white/80 hover:bg-white border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 cursor-pointer"
          >
            {isStrict && isButtPhase
              ? 'ก็ได้ๆ ยอมอยู่เล่นกับแมวสามสีก็ได้ 🥺🐱'
              : 'โอเคๆ ไม่หาเหรียญแล้วก็ได้ 🐱💕'}
          </button>
        </div>
      </div>
    </div>
  );
}
