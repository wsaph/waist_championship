'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  getQualityConfig,
  disposeObject3D,
  type QualityMode,
} from '@/engine/scene/scene_manager';
import type { GoalType, PropColorMap } from '@/lib/rpg_catalog';
import {
  buildCharacterMesh,
  buildPetMesh,
  animatePetMotion,
  syncCharacterMountPose,
  type CharacterMeshParts,
} from '@/engine/entities/character_entity';
import {
  buildPhatzePedestalCatMesh,
  type PhatzePedestalCatHandle,
} from '@/engine/entities/phatze_chaotic_cat_entity';

export interface LoginGatePlayerSummary {
  id: number;
  name: string;
  emoji: string;
  role?: 'competitor' | 'spectator';
  colorHex: string;
  bandColor?: string;
  species?: string;
  breed?: string;
  equipHat?: string;
  equipFace?: string;
  equipArmor?: string;
  equipWeapon?: string;
  equipWings?: string;
  equipAura?: string;
  equipPetGear?: string;
  petType?: string;
  equipMount?: string;
  propColors?: PropColorMap;
  goalType?: GoalType;
  progressPct?: number;
  diffLabel?: string;
  bellyScale?: number;
  bmiBellyScale?: number;
  muscleScale?: number;
}

export interface LoginGateModalProps {
  isOpen: boolean;
  qualityMode?: QualityMode;
  isLoadingPlayers?: boolean;
  playersLoadError?: boolean;
  onRetryLoadPlayers?: () => void;
  players: LoginGatePlayerSummary[];
  champion: LoginGatePlayerSummary | null;
  isChampionSpecialCatActive?: boolean;
  signInUsername: string;
  setSignInUsername: (v: string) => void;
  signInError: string;
  setSignInError: (v: string) => void;
  signingIn: boolean;
  onSubmitSignIn: (e: React.FormEvent) => void;
  onOpenCreate: () => void;
}

function LoginStoneCorners() {
  const gradId = useId();
  const renderBracket = (posCls: string, rotDeg: number, suffix: string) => (
    <svg
      key={suffix}
      viewBox="0 0 44 44"
      className={`pointer-events-none absolute w-9 h-9 z-20 drop-shadow-[0_3px_4px_rgba(0,0,0,0.85)] ${posCls}`}
      style={{ transform: `rotate(${rotDeg}deg)` }}
    >
      <path
        d="M2 2 H34 L28 12 H12 V28 L2 34 Z"
        fill="#646c7a"
        stroke="#111318"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M5 5 H29 L25 10 H10 V25 L5 29 Z" fill="#464d59" />
      <path
        d="M18 4 L15 9 L19 11"
        fill="none"
        stroke="#1e2229"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <path
        d="M3 3 H21 L13 13 L3 21 Z"
        fill={`url(#${gradId}-${suffix})`}
        stroke="#271703"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id={`${gradId}-${suffix}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
      </defs>
    </svg>
  );

  return (
    <>
      {renderBracket('-top-3 -left-3', 0, 'tl')}
      {renderBracket('-top-3 -right-3', 90, 'tr')}
      {renderBracket('-bottom-3 -right-3', 180, 'br')}
      {renderBracket('-bottom-3 -left-3', 270, 'bl')}
    </>
  );
}

interface ChampionSceneRig {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  actorRoot: THREE.Group;
  charParts: CharacterMeshParts | null;
  petParts: ReturnType<typeof buildPetMesh>;
  specialCatRig: PhatzePedestalCatHandle | null;
  petType: string;
  hasMount: boolean;
}

export function LoginGateModal({
  isOpen,
  qualityMode = 'auto',
  isLoadingPlayers = false,
  playersLoadError = false,
  onRetryLoadPlayers,
  players,
  champion,
  isChampionSpecialCatActive = false,
  signInUsername,
  setSignInUsername,
  signInError,
  setSignInError,
  signingIn,
  onSubmitSignIn,
  onOpenCreate,
}: LoginGateModalProps) {
  const champContainerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<ChampionSceneRig | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Reset transient search query whenever the gate closes or re-opens
  useEffect(() => {
    if (!isOpen) {
      setFilterQuery('');
    }
  }, [isOpen]);

  const trimmedQuery = filterQuery.trim().toLowerCase();
  const filteredPlayers = useMemo(() => {
    if (!trimmedQuery) return players;
    return players.filter((pl) => pl.name.toLowerCase().includes(trimmedQuery));
  }, [players, trimmedQuery]);

  const championPropColorsSig = useMemo(
    () => JSON.stringify(champion?.propColors || {}),
    [champion?.propColors]
  );

  const championSignature = useMemo(() => {
    if (!champion) return 'default-fallback';
    return [
      champion.id,
      champion.breed || '',
      champion.species || '',
      champion.colorHex || '',
      champion.bandColor || '',
      champion.bellyScale ?? '',
      champion.bmiBellyScale ?? '',
      champion.muscleScale ?? '',
      champion.goalType || '',
      champion.equipHat || '',
      champion.equipFace || '',
      champion.equipArmor || '',
      champion.equipWeapon || '',
      champion.equipWings || '',
      champion.equipAura || '',
      champion.equipPetGear || '',
      champion.petType || '',
      champion.equipMount || '',
      championPropColorsSig,
    ].join('|');
  }, [champion, championPropColorsSig]);

  // 1) Initialize a single persistent WebGLRenderer + Pedestal while the modal is open
  //    (wait for initial players fetch so we don't thrash contexts on first paint).
  useEffect(() => {
    if (!isOpen || isLoadingPlayers || !champContainerRef.current) return;
    const container = champContainerRef.current;
    const width = Math.max(120, container.clientWidth || 360);
    const height = Math.max(120, container.clientHeight || 320);

    const qCfg = getQualityConfig(qualityMode);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: qCfg.antialias,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    setWebglUnavailable(false);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1, qCfg.maxPixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = qCfg.shadowType;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.set(0, 2.35, 6.4);
    camera.lookAt(0, 1.35, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    scene.add(new THREE.HemisphereLight(0xfef08a, 0x334155, 0.75));
    const key = new THREE.DirectionalLight(0xfffbeb, 1.35);
    key.position.set(3, 7, 5);
    key.castShadow = true;
    const cShadowSize = Math.min(1024, qCfg.shadowMapSize);
    key.shadow.mapSize.set(cShadowSize, cShadowSize);
    scene.add(key);

    // Stone & Gold Champion Pedestal
    const pedGroup = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.65, 0.45, 8),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 })
    );
    base.position.y = -0.22;
    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.32, 0.06, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 0.03;
    const glowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.25, 28),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.38 })
    );
    glowDisc.rotation.x = -Math.PI / 2;
    glowDisc.position.y = 0.02;
    pedGroup.add(base, goldRing, glowDisc);
    scene.add(pedGroup);

    const actorRoot = new THREE.Group();
    scene.add(actorRoot);

    const rig: ChampionSceneRig = {
      scene,
      camera,
      renderer,
      actorRoot,
      charParts: null,
      petParts: null,
      specialCatRig: null,
      petType: 'none',
      hasMount: false,
    };
    rigRef.current = rig;

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglUnavailable(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextW = Math.max(120, Math.round(entry.contentRect.width));
        const nextH = Math.max(120, Math.round(entry.contentRect.height));
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH);
      });
      resizeObserver.observe(container);
    }

    let frameId = 0;
    const clock = new THREE.Clock();
    let t = 0;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      if (typeof document !== 'undefined' && document.hidden) {
        clock.getDelta();
        return;
      }
      const delta = Math.min(0.05, clock.getDelta());
      t += delta;
      const activeRig = rigRef.current;
      if (activeRig?.charParts) {
        const { charParts, petParts, petType, hasMount } = activeRig;
        charParts.rootGroup.rotation.y = -Math.PI / 2 + 0.35 + Math.sin(t * 0.9) * 0.25;
        charParts.mixer?.update(delta);
        petParts?.mixer?.update(delta);
        if (charParts.auraSpinGroup) {
          charParts.auraSpinGroup.rotation.y = t * 1.45;
        }
        if (petParts) {
          animatePetMotion(petParts, charParts, petType, false, t, 0);
        }
        if (activeRig.specialCatRig) {
          activeRig.specialCatRig.update(t);
        }
        if (hasMount) {
          syncCharacterMountPose(charParts, t, 0, true, false);
        } else {
          charParts.bounceGroup.position.y = charParts.mixer ? 0 : Math.abs(Math.sin(t * 2.8)) * 0.08;
        }
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      if (rig.charParts) {
        rig.charParts.rootGroup.userData.disposed = true;
      }
      if (rig.petParts) {
        rig.petParts.petGroup.userData.disposed = true;
      }
      if (rig.specialCatRig) {
        rig.specialCatRig.dispose();
        rig.specialCatRig = null;
      }
      disposeObject3D(scene);
      renderer.dispose();
      container.innerHTML = '';
      if (rigRef.current === rig) {
        rigRef.current = null;
      }
    };
  }, [isOpen, isLoadingPlayers, qualityMode]);

  // 2) Swap ONLY the champion character mesh inside the existing scene when champion data changes
  useEffect(() => {
    const rig = rigRef.current;
    if (!isOpen || isLoadingPlayers || !rig) return;

    // Dispose any previous champion mesh cleanly without recreating WebGLRenderer
    if (rig.charParts) {
      rig.charParts.rootGroup.userData.disposed = true;
    }
    if (rig.petParts) {
      rig.petParts.petGroup.userData.disposed = true;
    }
    if (rig.specialCatRig) {
      rig.specialCatRig.dispose();
      rig.specialCatRig = null;
    }
    while (rig.actorRoot.children.length > 0) {
      const child = rig.actorRoot.children[0];
      rig.actorRoot.remove(child);
      disposeObject3D(child);
    }

    const hasMount = Boolean(champion?.equipMount && champion.equipMount !== 'mount_none');
    rig.camera.position.set(0, hasMount ? 2.85 : 2.35, hasMount ? 7.8 : 6.4);
    rig.camera.lookAt(0, hasMount ? 1.65 : 1.35, 0);

    const charParts = champion
      ? buildCharacterMesh({
          colorHex: champion.colorHex || '#F8FAFC',
          accessory: 'none',
          bandColor: champion.bandColor || '#FACC15',
          bellyScale: champion.bellyScale ?? champion.bmiBellyScale ?? 1,
          muscleScale: champion.muscleScale ?? 1,
          showDumbbells: champion.goalType === 'muscle_gain',
          species: champion.breed || champion.species || 'bunny',
          equipHat: champion.equipHat || 'none',
          equipFace: champion.equipFace || 'face_none',
          equipArmor: champion.equipArmor || 'armor_none',
          equipWeapon: champion.equipWeapon || 'weapon_none',
          equipWings: champion.equipWings || 'wings_none',
          equipAura: champion.equipAura || 'aura_none',
          equipMount: champion.equipMount || 'mount_none',
          propColors: champion.propColors,
          animMode: 'cheer',
        })
      : buildCharacterMesh({
          colorHex: '#F8FAFC',
          accessory: 'headband',
          bandColor: '#FACC15',
          bellyScale: 1,
          species: 'bunny',
          equipHat: 'hat_tiara',
          equipFace: 'face_none',
          equipArmor: 'armor_snow_dress',
          equipWeapon: 'weapon_light_sword',
          equipWings: 'wings_gold_archangel',
          equipAura: 'aura_stars',
          animMode: 'cheer',
        });
    charParts.rootGroup.rotation.y = -Math.PI / 2 + 0.35;

    const champPetType = champion
      ? champion.equipPetGear && champion.equipPetGear !== 'pet_none'
        ? champion.equipPetGear
        : champion.petType || 'none'
      : 'none';
    const petParts = !isChampionSpecialCatActive
      ? buildPetMesh(champPetType, champion?.propColors?.pet)
      : null;
    if (petParts) {
      charParts.rootGroup.add(petParts.petGroup);
      if (petParts.leashMesh) charParts.rootGroup.add(petParts.leashMesh);
    }

    let specialCatRig: PhatzePedestalCatHandle | null = null;
    if (isChampionSpecialCatActive && champion) {
      specialCatRig = buildPhatzePedestalCatMesh();
      specialCatRig.group.position.set(1.38, 0.02, 0.72);
      rig.actorRoot.add(specialCatRig.group);
    }

    rig.actorRoot.add(charParts.rootGroup);
    rig.charParts = charParts;
    rig.petParts = petParts;
    rig.specialCatRig = specialCatRig;
    rig.petType = champPetType;
    rig.hasMount = hasMount;
  }, [isOpen, isLoadingPlayers, qualityMode, championSignature, champion, isChampionSpecialCatActive]);

  if (!isOpen) return null;

  const canSubmit = !signingIn && signInUsername.trim().length > 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-[1120px] grid grid-cols-1 lg:grid-cols-12 gap-5 items-center my-auto">
        {/* LEFT HALF: 3D #1 Champion Showcase */}
        <div className="lg:col-span-5 flex flex-col items-center text-center">
          <h1 className="font-[family-name:var(--font-kanit)] text-2xl sm:text-4xl font-extrabold tracking-wide rpg-gold-title mb-1">
            ศึกชิงบัลลังก์เอวเอส 3D
          </h1>

          <div className="relative w-full h-[180px] sm:h-[280px] lg:h-[340px] flex items-center justify-center">
            {isLoadingPlayers ? (
              <div className="flex flex-col items-center justify-center gap-2 text-amber-200/85">
                <div className="w-14 h-14 rounded-full border-4 border-amber-400/30 border-t-amber-300 animate-spin" />
                <div className="text-xs font-extrabold">กำลังอัญเชิญแชมป์อันดับ 1...</div>
              </div>
            ) : webglUnavailable ? (
              <div className="flex flex-col items-center justify-center gap-2">
                <div
                  className="w-28 h-28 sm:w-36 sm:h-36 rounded-full border-4 border-amber-300 shadow-[0_0_28px_rgba(250,204,21,0.45)] flex items-center justify-center text-5xl sm:text-6xl"
                  style={{ backgroundColor: `${champion?.colorHex || '#FACC15'}33` }}
                >
                  {champion?.emoji || '🐰'}
                </div>
                <div className="text-[11px] font-bold text-amber-200/80">
                  👑 บัลลังก์แชมป์ประจำฤดูกาล
                </div>
              </div>
            ) : (
              <div
                ref={champContainerRef}
                className="w-full h-full flex items-center justify-center"
              />
            )}
          </div>

          <div className="rpg-stone-frame rounded-2xl px-5 py-2.5 -mt-3 max-w-xs w-full relative">
            <LoginStoneCorners />
            <div className="text-[11px] font-bold text-amber-200">
              👑 แชมป์อันดับ 1 ปัจจุบัน
            </div>
            <div className="font-[family-name:var(--font-kanit)] text-lg sm:text-xl font-extrabold text-amber-300 truncate mt-0.5">
              {isLoadingPlayers
                ? 'กำลังโหลด...'
                : champion
                  ? `${champion.emoji} ${champion.name}`
                  : '🐰 สโนว์-ไวท์สายกิน'}
            </div>
            {!isLoadingPlayers && champion && champion.role !== 'spectator' && (
              <div className="text-[11px] font-bold text-emerald-300">
                ความคืบหน้า {champion.progressPct ?? 0}%
              </div>
            )}
          </div>
        </div>

        {/* RIGHT HALF: Carved Stone & Gold Login Gate */}
        <div className="lg:col-span-7 flex flex-col items-center">
          <div className="w-full rpg-stone-frame rounded-2xl p-4 sm:p-5 space-y-3 relative">
            <LoginStoneCorners />
            <div className="rpg-ribbon-header rounded-xl py-2 px-4 text-center">
              <div className="font-[family-name:var(--font-kanit)] font-extrabold text-sm sm:text-base text-amber-200">
                🚪 ประตูเข้าสู่อารีน่า (Login Gate)
              </div>
              <div className="text-[11px] font-bold text-amber-100/85">
                ศึกชิงบัลลังก์เอวเอส 3D • ชายหาดมหาสนุก
              </div>
            </div>

            {/* Mode & Create Bar */}
            <div className="grid grid-cols-2 gap-2">
              <div className="py-2 px-3 rounded-xl text-xs sm:text-sm font-extrabold border-2 text-center rpg-btn-gold select-none">
                🚪 เข้าสู่สนาม (ผู้เล่นเก่า)
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={onOpenCreate}
                className="py-2 px-3 rounded-xl text-xs sm:text-sm font-extrabold border-2 cursor-pointer transition bg-emerald-800/85 text-emerald-100 border-emerald-500 hover:brightness-110 disabled:opacity-50"
              >
                ➕ สร้างตัวละครใหม่
              </button>
            </div>

            {/* Existing Players 2-Column RPG Grid (fixed min height avoids layout jumps) */}
            <div className="min-h-[140px]">
              {isLoadingPlayers && players.length === 0 ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[0, 1, 2, 3].map((sk) => (
                      <div
                        key={sk}
                        className="h-[58px] rounded-xl border border-amber-700/35 bg-slate-900/65 animate-pulse flex items-center gap-2.5 px-2.5"
                      >
                        <div className="w-10 h-10 rounded-xl bg-slate-800/90 shrink-0" />
                        <div className="flex-1 space-y-1.5">
                          <div className="h-3 w-24 rounded bg-slate-800/90" />
                          <div className="h-2.5 w-32 rounded bg-slate-800/70" />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="text-center text-[11px] font-bold text-amber-200/75">
                    ⏳ กำลังโหลดรายชื่อผู้กล้า...
                  </div>
                </div>
              ) : playersLoadError && players.length === 0 ? (
                <div className="rounded-xl border border-rose-500/45 bg-slate-950/70 py-6 px-4 text-center space-y-2.5">
                  <div className="text-xs font-bold text-rose-200">
                    ⚠️ โหลดรายชื่อผู้กล้าไม่สำเร็จ กรุณาลองใหม่อีกครั้ง
                  </div>
                  {onRetryLoadPlayers && (
                    <button
                      type="button"
                      onClick={onRetryLoadPlayers}
                      className="px-4 py-1.5 rounded-xl text-xs font-extrabold border-2 border-amber-400 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 cursor-pointer transition"
                    >
                      🔄 โหลดรายชื่อใหม่
                    </button>
                  )}
                </div>
              ) : players.length === 0 ? (
                <div className="rounded-xl border border-amber-700/40 bg-slate-950/60 py-8 px-4 text-center text-xs font-bold text-amber-200/85">
                  ยังไม่มีผู้กล้าในสนาม — กดปุ่ม &ldquo;➕ สร้างตัวละครใหม่&rdquo; เพื่อเริ่มคนแรกได้เลย!
                </div>
              ) : filteredPlayers.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[215px] overflow-y-auto pr-1">
                  {filteredPlayers.map((pl) => {
                    const isSel =
                      signInUsername.trim().toLowerCase() === pl.name.trim().toLowerCase();
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        disabled={signingIn}
                        onClick={() => {
                          setSignInUsername(pl.name);
                          setFilterQuery('');
                          setSignInError('');
                        }}
                        className={`p-2 rounded-xl text-left transition cursor-pointer flex items-center gap-2.5 disabled:opacity-60 ${
                          isSel ? 'rpg-card-item-active' : 'rpg-card-item'
                        }`}
                      >
                        <div
                          className="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center text-xl border-2 shadow-inner"
                          style={{
                            backgroundColor: `${pl.colorHex || '#F8FAFC'}33`,
                            borderColor: pl.colorHex || '#FACC15',
                          }}
                        >
                          {pl.emoji}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-extrabold text-amber-100 truncate">
                            {pl.name}
                          </div>
                          <div className="text-[10px] font-bold text-amber-300/90 truncate">
                            {`👟 ความคืบหน้า ${pl.progressPct ?? 0}%`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-amber-700/40 bg-slate-950/60 py-6 px-4 text-center text-xs font-bold text-amber-200/80">
                  ไม่พบชื่อผู้กล้าที่ตรงกับ &ldquo;{filterQuery.trim()}&rdquo; — กดปุ่มด้านล่างเพื่อสร้างตัวละครชื่อนี้ได้เลย!
                </div>
              )}
            </div>

            <form onSubmit={onSubmitSignIn} className="space-y-2.5 pt-1 border-t border-amber-700/40">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 flex items-center">
                  <input
                    type="text"
                    required
                    disabled={signingIn}
                    value={signInUsername}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSignInUsername(val);
                      setFilterQuery(val);
                      if (signInError) setSignInError('');
                    }}
                    placeholder="พิมพ์ชื่อผู้กล้าเพื่อค้นหา หรือคลิกเลือกด้านบน..."
                    className="w-full bg-stone-950/90 text-amber-100 border-2 border-amber-500 rounded-xl pl-3 pr-8 py-2 font-bold text-sm placeholder:text-slate-400 disabled:opacity-60"
                  />
                  {signInUsername && !signingIn && (
                    <button
                      type="button"
                      onClick={() => {
                        setSignInUsername('');
                        setFilterQuery('');
                        if (signInError) setSignInError('');
                      }}
                      title="ล้างข้อความ"
                      className="absolute right-2.5 text-slate-400 hover:text-amber-200 text-xs font-extrabold cursor-pointer px-1"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="rpg-btn-gold px-5 py-2.5 rounded-xl font-[family-name:var(--font-kanit)] font-extrabold text-sm cursor-pointer shrink-0 disabled:opacity-55 disabled:cursor-not-allowed"
                >
                  {signingIn ? '⏳ กำลังเข้าสู่สนาม...' : '🚪 เปิดประตูเข้าสู่อารีน่า'}
                </button>
              </div>

              {signInError && (
                <div className="bg-rose-700/90 text-white border-2 border-amber-300 rounded-xl p-2 text-xs font-bold text-center">
                  {signInError}
                </div>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
