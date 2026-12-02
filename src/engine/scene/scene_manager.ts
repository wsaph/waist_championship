import * as THREE from 'three';
import type {
  DeviceTier,
  QualityConfig,
  QualityMode,
  ResolvedQualityTier,
} from '@/types/game_types';
import type { SkyDomeUniforms } from './procedural_art';
import {
  getRegisteredWarmEmissiveMaterials,
  type WarmEmissiveRole,
} from './toon_art_system';

export type { DeviceTier, QualityConfig, QualityMode, ResolvedQualityTier };

const QUALITY_STORAGE_KEY = 'waist_quality_mode';
const LIGHTING_OVERRIDE_STORAGE_KEY = 'waist_lighting_override';
export const MAX_RENDERER_PIXEL_RATIO = 2;
export const STYLIZED_TONE_MAPPING_EXPOSURE = 1.03;
export const LIGHTING_TRANSITION_DURATION_SEC = 1.5;

export type LightingPresetId = 'day' | 'golden' | 'cozy_night';
export type LightingOverrideMode = 'auto' | LightingPresetId;

export interface StylizedLightingPreset {
  id: LightingPresetId;
  keyColor: string;
  keyIntensity: number;
  keyPosition: readonly [number, number, number];
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  rimPosition: readonly [number, number, number];
  skyTopColor: string;
  skyHorizonColor: string;
  fogColor: string;
  fogDensity: number;
  emissiveColor: string;
  emissiveIntensity: number;
  lanternGlowOpacity: number;
  oceanColor: string;
  oceanEmissive: string;
  cloudColor: string;
  mountainColor: string;
  mountainEmissive: string;
  showNightSky: boolean;
}

export interface IslandShadowRigConfig {
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
  bias: number;
  normalBias: number;
}

export const ISLAND_SHADOW_RIG_DEFAULTS: Readonly<IslandShadowRigConfig> = {
  left: -108,
  right: 108,
  top: 96,
  bottom: -84,
  near: 10,
  far: 270,
  bias: -0.0004,
  normalBias: 0.05,
};

export const COOL_RIM_LIGHT_COLOR = '#9ec5f0';
export const COOL_RIM_LIGHT_INTENSITY = 0.4;
export const COOL_RIM_LIGHT_POSITION: readonly [number, number, number] = [65, 28, -50];

/**
 * 3 Stylized Ni no Kuni Winter Lighting Presets designed so snow stays crisp and luminous
 * across bright daylight, low-angle golden hour, and cozy cobalt-indigo night (never pitch black).
 */
export const STYLIZED_LIGHTING_PRESETS: Readonly<Record<LightingPresetId, StylizedLightingPreset>> = {
  day: {
    id: 'day',
    keyColor: '#fff3db',
    keyIntensity: 1.45,
    keyPosition: [-55, 68, 42],
    hemiSkyColor: '#ffffff',
    hemiGroundColor: '#8dbbe8',
    hemiIntensity: 1.15,
    rimColor: COOL_RIM_LIGHT_COLOR,
    rimIntensity: COOL_RIM_LIGHT_INTENSITY,
    rimPosition: COOL_RIM_LIGHT_POSITION,
    skyTopColor: '#a9dcff',
    skyHorizonColor: '#eaf6ff',
    fogColor: '#dff1ff',
    fogDensity: 0.003,
    emissiveColor: '#ffbe55',
    emissiveIntensity: 0.45,
    lanternGlowOpacity: 0.06,
    oceanColor: '#ffffff',
    oceanEmissive: '#359fd6',
    cloudColor: '#ffffff',
    mountainColor: '#f5fbff',
    mountainEmissive: '#2c547d',
    showNightSky: false,
  },
  golden: {
    id: 'golden',
    keyColor: '#ffbe76',
    keyIntensity: 1.7,
    keyPosition: [-78, 34, 46],
    hemiSkyColor: '#ffd9b3',
    hemiGroundColor: '#6d83b8',
    hemiIntensity: 0.9,
    rimColor: COOL_RIM_LIGHT_COLOR,
    rimIntensity: COOL_RIM_LIGHT_INTENSITY,
    rimPosition: COOL_RIM_LIGHT_POSITION,
    skyTopColor: '#5b8ec9',
    skyHorizonColor: '#ffd7a8',
    fogColor: '#f0d8c8',
    fogDensity: 0.0032,
    emissiveColor: '#ffaa44',
    emissiveIntensity: 1.25,
    lanternGlowOpacity: 0.48,
    oceanColor: '#ffe8d1',
    oceanEmissive: '#4a7ea8',
    cloudColor: '#ffe4c4',
    mountainColor: '#ffe0cc',
    mountainEmissive: '#6a4457',
    showNightSky: false,
  },
  cozy_night: {
    id: 'cozy_night',
    keyColor: '#9dc8ff',
    keyIntensity: 0.95,
    keyPosition: [-60, 52, 40],
    hemiSkyColor: '#5c7ec2',
    hemiGroundColor: '#334570',
    hemiIntensity: 0.85,
    rimColor: COOL_RIM_LIGHT_COLOR,
    rimIntensity: COOL_RIM_LIGHT_INTENSITY,
    rimPosition: COOL_RIM_LIGHT_POSITION,
    skyTopColor: '#1c3163',
    skyHorizonColor: '#3a558c',
    fogColor: '#284073',
    fogDensity: 0.0036,
    emissiveColor: '#ff9a3c',
    emissiveIntensity: 1.65,
    lanternGlowOpacity: 0.84,
    oceanColor: '#8cb4e6',
    oceanEmissive: '#1c3a6e',
    cloudColor: '#6482b8',
    mountainColor: '#7693c4',
    mountainEmissive: '#182b52',
    showNightSky: true,
  },
};

export const LIGHTING_OVERRIDE_OPTIONS: ReadonlyArray<{
  id: LightingOverrideMode;
  label: string;
  short: string;
  emoji: string;
}> = [
  { id: 'auto', label: 'Auto (ตามฮอกไกโด)', short: 'Auto', emoji: '🌐' },
  { id: 'day', label: '☀️ กลางวัน', short: 'กลางวัน', emoji: '☀️' },
  { id: 'golden', label: '🌇 บ่ายแก่ๆ', short: 'บ่ายแก่ๆ', emoji: '🌇' },
  { id: 'cozy_night', label: '🌙 กลางคืนอบอุ่น', short: 'กลางคืน', emoji: '🌙' },
];

export function loadLightingOverride(): LightingOverrideMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = localStorage.getItem(LIGHTING_OVERRIDE_STORAGE_KEY);
    if (raw === 'auto' || raw === 'day' || raw === 'golden' || raw === 'cozy_night') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function saveLightingOverride(mode: LightingOverrideMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LIGHTING_OVERRIDE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

/**
 * Resolves the Stylized Lighting Preset from Japan Standard Time (Hokkaido, UTC+9):
 * - 08:00–14:30 JST -> `day`
 * - 05:30–08:00 & 14:30–17:00 JST -> `golden`
 * - 17:00–05:30 JST -> `cozy_night`
 */
export function resolveHokkaidoLightingPresetFromTime(nowMs: number = Date.now()): LightingPresetId {
  const jstNow = new Date(nowMs + 9 * 60 * 60 * 1000);
  const hour = jstNow.getUTCHours() + jstNow.getUTCMinutes() / 60;
  if (hour >= 8 && hour < 14.5) return 'day';
  if ((hour >= 5.5 && hour < 8) || (hour >= 14.5 && hour < 17)) return 'golden';
  return 'cozy_night';
}

export interface WeatherModifierInput {
  condition?: string;
  snowfallCm?: number;
}

export interface FestivalLightingOverrideInput {
  skyHex: number;
  lightHex: number;
  hemiIntensity: number;
  dirIntensity: number;
  fogDensity?: number;
  showNightSky: boolean;
  oceanColorHex?: number;
  oceanEmissiveHex?: number;
  cloudColorHex?: number;
}

export interface ResolvedIslandLightingTarget extends StylizedLightingPreset {
  weatherModifierApplied: boolean;
  isFestivalOverride: boolean;
  signature: string;
}

/**
 * Returns true when live Hokkaido API weather is overcast/cloudy or snowing/heavy snow/stormy
 * so the stylized weather modifier (-20% Key Light, +0.0008 FogExp2) applies without graying snow.
 */
export function shouldApplyWeatherLightingModifier(
  weather: WeatherModifierInput | null | undefined
): boolean {
  if (!weather) return false;
  return (
    weather.condition === 'cloudy' ||
    weather.condition === 'snow' ||
    weather.condition === 'blizzard' ||
    weather.condition === 'rain' ||
    weather.condition === 'storm' ||
    (typeof weather.snowfallCm === 'number' && weather.snowfallCm >= 0.05)
  );
}

/**
 * Resolves the complete target lighting, sky, fog, ocean/cloud, and warm-lamp configuration
 * from Hokkaido JST clock + optional 4-mode user override + Open-Meteo weather modifier +
 * optional active seasonal festival override (e.g., Loy Krathong).
 */
export function resolveIslandLightingTarget(params: {
  weather?: WeatherModifierInput | null;
  overrideMode?: LightingOverrideMode;
  festivalOverride?: FestivalLightingOverrideInput | null;
  nowMs?: number;
}): ResolvedIslandLightingTarget {
  const { weather, overrideMode = 'auto', festivalOverride = null, nowMs = Date.now() } = params;

  if (festivalOverride) {
    const skyHexStr = `#${festivalOverride.skyHex.toString(16).padStart(6, '0')}`;
    const lightHexStr = `#${festivalOverride.lightHex.toString(16).padStart(6, '0')}`;
    const oceanHexStr = `#${(
      festivalOverride.oceanColorHex ?? (festivalOverride.showNightSky ? 0x06244a : 0x0369a1)
    )
      .toString(16)
      .padStart(6, '0')}`;
    const oceanEmissiveStr = `#${(
      festivalOverride.oceanEmissiveHex ?? (festivalOverride.showNightSky ? 0x0a3a66 : 0x075985)
    )
      .toString(16)
      .padStart(6, '0')}`;
    const cloudHexStr = `#${(
      festivalOverride.cloudColorHex ?? (festivalOverride.showNightSky ? 0x475569 : 0xf8fafc)
    )
      .toString(16)
      .padStart(6, '0')}`;
    const fogDensity = festivalOverride.fogDensity ?? 0.0034;

    return {
      id: festivalOverride.showNightSky ? 'cozy_night' : 'day',
      keyColor: lightHexStr,
      keyIntensity: festivalOverride.dirIntensity,
      keyPosition: [-60, 52, 40],
      hemiSkyColor: festivalOverride.showNightSky ? '#5c7ec2' : '#ffffff',
      hemiGroundColor: festivalOverride.showNightSky ? '#334570' : '#8dbbe8',
      hemiIntensity: festivalOverride.hemiIntensity,
      rimColor: COOL_RIM_LIGHT_COLOR,
      rimIntensity: 0.2,
      rimPosition: COOL_RIM_LIGHT_POSITION,
      skyTopColor: skyHexStr,
      skyHorizonColor: skyHexStr,
      fogColor: skyHexStr,
      fogDensity,
      emissiveColor: '#ff9a3c',
      emissiveIntensity: festivalOverride.showNightSky ? 1.65 : 0.65,
      lanternGlowOpacity: festivalOverride.showNightSky ? 0.84 : 0.14,
      oceanColor: oceanHexStr,
      oceanEmissive: oceanEmissiveStr,
      cloudColor: cloudHexStr,
      mountainColor: festivalOverride.showNightSky ? '#647aa8' : '#e8f4ff',
      mountainEmissive: festivalOverride.showNightSky ? '#122244' : '#2c547d',
      showNightSky: festivalOverride.showNightSky,
      weatherModifierApplied: false,
      isFestivalOverride: true,
      signature: `festival:${skyHexStr}:${lightHexStr}:${festivalOverride.hemiIntensity}:${festivalOverride.dirIntensity}:${fogDensity}`,
    };
  }

  const presetId: LightingPresetId =
    overrideMode === 'auto' ? resolveHokkaidoLightingPresetFromTime(nowMs) : overrideMode;
  const base = STYLIZED_LIGHTING_PRESETS[presetId];
  const weatherMod = shouldApplyWeatherLightingModifier(weather);

  const keyIntensity = weatherMod ? Number((base.keyIntensity * 0.8).toFixed(4)) : base.keyIntensity;
  const fogDensity = weatherMod ? Number((base.fogDensity + 0.0008).toFixed(5)) : base.fogDensity;

  return {
    ...base,
    keyIntensity,
    fogDensity,
    weatherModifierApplied: weatherMod,
    isFestivalOverride: false,
    signature: `preset:${presetId}:wm:${weatherMod ? 1 : 0}`,
  };
}

/**
 * Configures the directional key light shadow frustum & biases for the 164 × 112 Hokkaido island
 * (`left: -98, right: 98, top: 78, bottom: -78, near: 10, far: 260`, `bias: -0.0004`, `normalBias: 0.05`,
 * `mapSize`: 2048 high / 1024 medium & lite).
 */
export function configureIslandShadowCamera(
  dirLight: THREE.DirectionalLight,
  quality: Pick<QualityConfig, 'shadowMapSize'>,
  rig: Partial<IslandShadowRigConfig> = {}
): void {
  const cfg = { ...ISLAND_SHADOW_RIG_DEFAULTS, ...rig };
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = quality.shadowMapSize;
  dirLight.shadow.mapSize.height = quality.shadowMapSize;
  dirLight.shadow.camera.left = cfg.left;
  dirLight.shadow.camera.right = cfg.right;
  dirLight.shadow.camera.top = cfg.top;
  dirLight.shadow.camera.bottom = cfg.bottom;
  dirLight.shadow.camera.near = cfg.near;
  dirLight.shadow.camera.far = cfg.far;
  dirLight.shadow.bias = cfg.bias;
  dirLight.shadow.normalBias = cfg.normalBias;
  dirLight.shadow.camera.updateProjectionMatrix();
}

export interface IslandLampHandle {
  glowSprite: THREE.Sprite;
  bulbMat: THREE.MeshStandardMaterial | THREE.MeshToonMaterial;
  isSnowCandle?: boolean;
}

export interface IslandLightingUpdateExtras {
  oceanMesh?: THREE.Mesh | null;
  cloudMat?: THREE.Material | null;
  mountainMaterials?: {
    inner: THREE.MeshLambertMaterial;
    outer: THREE.MeshLambertMaterial;
  } | null;
  /** Smoothly multiplies FogExp2 density (e.g. 1.22 in street-level walk vs 1.0 in overview). */
  fogDensityMultiplier?: number;
  otaruLamps?: readonly IslandLampHandle[];
  extraWarmMaterials?: ReadonlyArray<{
    material: THREE.MeshToonMaterial | THREE.MeshStandardMaterial;
    role: WarmEmissiveRole;
  }>;
}

interface LightingSnapshot {
  keyColor: THREE.Color;
  keyIntensity: number;
  keyPos: THREE.Vector3;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  skyTopColor: THREE.Color;
  skyHorizonColor: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  emissiveColor: THREE.Color;
  emissiveIntensity: number;
  lanternGlowOpacity: number;
  oceanColor: THREE.Color;
  oceanEmissive: THREE.Color;
  cloudColor: THREE.Color;
  mountainColor: THREE.Color;
  mountainEmissive: THREE.Color;
}

function snapshotFromTarget(t: ResolvedIslandLightingTarget): LightingSnapshot {
  return {
    keyColor: new THREE.Color(t.keyColor),
    keyIntensity: t.keyIntensity,
    keyPos: new THREE.Vector3(t.keyPosition[0], t.keyPosition[1], t.keyPosition[2]),
    hemiSkyColor: new THREE.Color(t.hemiSkyColor),
    hemiGroundColor: new THREE.Color(t.hemiGroundColor),
    hemiIntensity: t.hemiIntensity,
    rimColor: new THREE.Color(t.rimColor),
    rimIntensity: t.rimIntensity,
    skyTopColor: new THREE.Color(t.skyTopColor),
    skyHorizonColor: new THREE.Color(t.skyHorizonColor),
    fogColor: new THREE.Color(t.fogColor),
    fogDensity: t.fogDensity,
    emissiveColor: new THREE.Color(t.emissiveColor),
    emissiveIntensity: t.emissiveIntensity,
    lanternGlowOpacity: t.lanternGlowOpacity,
    oceanColor: new THREE.Color(t.oceanColor),
    oceanEmissive: new THREE.Color(t.oceanEmissive),
    cloudColor: new THREE.Color(t.cloudColor),
    mountainColor: new THREE.Color(t.mountainColor),
    mountainEmissive: new THREE.Color(t.mountainEmissive),
  };
}

function copySnapshot(dst: LightingSnapshot, src: LightingSnapshot): void {
  dst.keyColor.copy(src.keyColor);
  dst.keyIntensity = src.keyIntensity;
  dst.keyPos.copy(src.keyPos);
  dst.hemiSkyColor.copy(src.hemiSkyColor);
  dst.hemiGroundColor.copy(src.hemiGroundColor);
  dst.hemiIntensity = src.hemiIntensity;
  dst.rimColor.copy(src.rimColor);
  dst.rimIntensity = src.rimIntensity;
  dst.skyTopColor.copy(src.skyTopColor);
  dst.skyHorizonColor.copy(src.skyHorizonColor);
  dst.fogColor.copy(src.fogColor);
  dst.fogDensity = src.fogDensity;
  dst.emissiveColor.copy(src.emissiveColor);
  dst.emissiveIntensity = src.emissiveIntensity;
  dst.lanternGlowOpacity = src.lanternGlowOpacity;
  dst.oceanColor.copy(src.oceanColor);
  dst.oceanEmissive.copy(src.oceanEmissive);
  dst.cloudColor.copy(src.cloudColor);
  dst.mountainColor.copy(src.mountainColor);
  dst.mountainEmissive.copy(src.mountainEmissive);
}

/**
 * Pure TypeScript 60 FPS Stylized Lighting & Atmosphere Controller.
 * Smoothly interpolates (1.5s cubic smoothstep) Key/Hemi/Rim lights, Key Light position,
 * dynamic shader Sky Dome gradient, FogExp2, ocean/cloud tints, and warm window/lantern emissives
 * with zero per-frame allocations and zero extra PointLights.
 */
export class IslandLightingController {
  private readonly scene: THREE.Scene;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly skyDome: THREE.Mesh | null;
  private readonly skyColor: THREE.Color;
  private readonly islandCenterX: number;
  private readonly islandCenterZ: number;
  private readonly transitionDurationSec: number;

  private activeSignature = '';
  private currentTarget: ResolvedIslandLightingTarget;
  private fromSnap: LightingSnapshot;
  private toSnap: LightingSnapshot;
  private curSnap: LightingSnapshot;
  private transitionElapsed = 0;
  private currentFogMult = 1;

  constructor(opts: {
    scene: THREE.Scene;
    hemiLight: THREE.HemisphereLight;
    dirLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    skyDome?: THREE.Mesh | null;
    skyColor?: THREE.Color;
    islandCenterX?: number;
    islandCenterZ?: number;
    initialTarget?: ResolvedIslandLightingTarget;
    transitionDurationSec?: number;
  }) {
    this.scene = opts.scene;
    this.hemiLight = opts.hemiLight;
    this.dirLight = opts.dirLight;
    this.rimLight = opts.rimLight;
    this.skyDome = opts.skyDome ?? null;
    this.skyColor = opts.skyColor ?? new THREE.Color('#dff1ff');
    this.islandCenterX = opts.islandCenterX ?? 0;
    this.islandCenterZ = opts.islandCenterZ ?? 0;
    this.transitionDurationSec = opts.transitionDurationSec ?? LIGHTING_TRANSITION_DURATION_SEC;

    const init = opts.initialTarget ?? resolveIslandLightingTarget({ overrideMode: 'day' });
    this.currentTarget = init;
    this.activeSignature = init.signature;
    this.fromSnap = snapshotFromTarget(init);
    this.toSnap = snapshotFromTarget(init);
    this.curSnap = snapshotFromTarget(init);
    this.transitionElapsed = this.transitionDurationSec;
    this.applyCurrentSnapshot(0);
  }

  public getCurrentTarget(): ResolvedIslandLightingTarget {
    return this.currentTarget;
  }

  public getTransitionProgress(): number {
    if (this.transitionDurationSec <= 0) return 1;
    return Math.max(0, Math.min(1, this.transitionElapsed / this.transitionDurationSec));
  }

  public setTarget(
    nextTarget: ResolvedIslandLightingTarget,
    opts?: { immediate?: boolean }
  ): void {
    const immediate = Boolean(opts?.immediate);
    if (!immediate && nextTarget.signature === this.activeSignature) {
      return;
    }
    this.currentTarget = nextTarget;
    this.activeSignature = nextTarget.signature;

    if (immediate) {
      const snap = snapshotFromTarget(nextTarget);
      copySnapshot(this.fromSnap, snap);
      copySnapshot(this.toSnap, snap);
      copySnapshot(this.curSnap, snap);
      this.transitionElapsed = this.transitionDurationSec;
      this.applyCurrentSnapshot(0);
      return;
    }

    copySnapshot(this.fromSnap, this.curSnap);
    copySnapshot(this.toSnap, snapshotFromTarget(nextTarget));
    this.transitionElapsed = 0;
  }

  public update(
    dtSec: number,
    animElapsedSec: number,
    extras?: IslandLightingUpdateExtras
  ): void {
    const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? Math.min(dtSec, 0.25) : 0;
    if (this.transitionElapsed < this.transitionDurationSec) {
      this.transitionElapsed = Math.min(this.transitionDurationSec, this.transitionElapsed + safeDt);
      const u =
        this.transitionDurationSec > 0
          ? this.transitionElapsed / this.transitionDurationSec
          : 1;
      const t = u * u * (3 - 2 * u);

      this.curSnap.keyColor.copy(this.fromSnap.keyColor).lerp(this.toSnap.keyColor, t);
      this.curSnap.keyIntensity = THREE.MathUtils.lerp(
        this.fromSnap.keyIntensity,
        this.toSnap.keyIntensity,
        t
      );
      this.curSnap.keyPos.copy(this.fromSnap.keyPos).lerp(this.toSnap.keyPos, t);

      this.curSnap.hemiSkyColor
        .copy(this.fromSnap.hemiSkyColor)
        .lerp(this.toSnap.hemiSkyColor, t);
      this.curSnap.hemiGroundColor
        .copy(this.fromSnap.hemiGroundColor)
        .lerp(this.toSnap.hemiGroundColor, t);
      this.curSnap.hemiIntensity = THREE.MathUtils.lerp(
        this.fromSnap.hemiIntensity,
        this.toSnap.hemiIntensity,
        t
      );

      this.curSnap.rimColor.copy(this.fromSnap.rimColor).lerp(this.toSnap.rimColor, t);
      this.curSnap.rimIntensity = THREE.MathUtils.lerp(
        this.fromSnap.rimIntensity,
        this.toSnap.rimIntensity,
        t
      );

      this.curSnap.skyTopColor.copy(this.fromSnap.skyTopColor).lerp(this.toSnap.skyTopColor, t);
      this.curSnap.skyHorizonColor
        .copy(this.fromSnap.skyHorizonColor)
        .lerp(this.toSnap.skyHorizonColor, t);
      this.curSnap.fogColor.copy(this.fromSnap.fogColor).lerp(this.toSnap.fogColor, t);
      this.curSnap.fogDensity = THREE.MathUtils.lerp(
        this.fromSnap.fogDensity,
        this.toSnap.fogDensity,
        t
      );

      this.curSnap.emissiveColor
        .copy(this.fromSnap.emissiveColor)
        .lerp(this.toSnap.emissiveColor, t);
      this.curSnap.emissiveIntensity = THREE.MathUtils.lerp(
        this.fromSnap.emissiveIntensity,
        this.toSnap.emissiveIntensity,
        t
      );
      this.curSnap.lanternGlowOpacity = THREE.MathUtils.lerp(
        this.fromSnap.lanternGlowOpacity,
        this.toSnap.lanternGlowOpacity,
        t
      );

      this.curSnap.oceanColor.copy(this.fromSnap.oceanColor).lerp(this.toSnap.oceanColor, t);
      this.curSnap.oceanEmissive
        .copy(this.fromSnap.oceanEmissive)
        .lerp(this.toSnap.oceanEmissive, t);
      this.curSnap.cloudColor.copy(this.fromSnap.cloudColor).lerp(this.toSnap.cloudColor, t);
      this.curSnap.mountainColor
        .copy(this.fromSnap.mountainColor)
        .lerp(this.toSnap.mountainColor, t);
      this.curSnap.mountainEmissive
        .copy(this.fromSnap.mountainEmissive)
        .lerp(this.toSnap.mountainEmissive, t);
    }

    const desiredFogMult =
      typeof extras?.fogDensityMultiplier === 'number' && Number.isFinite(extras.fogDensityMultiplier)
        ? Math.max(0.5, Math.min(2.5, extras.fogDensityMultiplier))
        : 1;
    if (safeDt > 0) {
      const fogAlpha = 1 - Math.exp(-5.0 * safeDt);
      this.currentFogMult = THREE.MathUtils.lerp(this.currentFogMult, desiredFogMult, fogAlpha);
    } else {
      this.currentFogMult = desiredFogMult;
    }

    this.applyCurrentSnapshot(animElapsedSec, extras);
  }

  private applyCurrentSnapshot(
    animElapsedSec: number,
    extras?: IslandLightingUpdateExtras
  ): void {
    const s = this.curSnap;

    this.dirLight.color.copy(s.keyColor);
    this.dirLight.intensity = s.keyIntensity;
    this.dirLight.position.set(
      this.islandCenterX + s.keyPos.x,
      s.keyPos.y,
      this.islandCenterZ + s.keyPos.z
    );

    this.hemiLight.color.copy(s.hemiSkyColor);
    this.hemiLight.groundColor.copy(s.hemiGroundColor);
    this.hemiLight.intensity = s.hemiIntensity;

    this.rimLight.color.copy(s.rimColor);
    this.rimLight.intensity = s.rimIntensity;

    this.skyColor.copy(s.fogColor);
    this.scene.background = this.skyColor;

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(s.fogColor);
      this.scene.fog.density = s.fogDensity * this.currentFogMult;
    }

    if (this.skyDome) {
      this.skyDome.visible = !this.currentTarget.isFestivalOverride;
      const uniforms = this.skyDome.userData?.skyUniforms as SkyDomeUniforms | undefined;
      if (uniforms) {
        uniforms.uTopColor.value.copy(s.skyTopColor);
        uniforms.uHorizonColor.value.copy(s.skyHorizonColor);
        uniforms.uBottomColor.value.copy(s.fogColor);
      }
    }

    if (extras?.oceanMesh) {
      const oMat = extras.oceanMesh.material as THREE.MeshToonMaterial | THREE.MeshStandardMaterial;
      if (oMat?.color) oMat.color.copy(s.oceanColor);
      if (oMat?.emissive) oMat.emissive.copy(s.oceanEmissive);
    }

    if (extras?.cloudMat) {
      const cMat = extras.cloudMat as THREE.MeshToonMaterial | THREE.MeshStandardMaterial;
      if (cMat?.color) cMat.color.copy(s.cloudColor);
    }

    if (extras?.mountainMaterials) {
      extras.mountainMaterials.inner.color.copy(s.mountainColor);
      extras.mountainMaterials.inner.emissive.copy(s.mountainEmissive);
      extras.mountainMaterials.outer.color.copy(s.mountainColor).lerp(s.fogColor, 0.35);
      extras.mountainMaterials.outer.emissive.copy(s.mountainEmissive);
    }

    // Sync all globally cached warm window/lantern materials + scene-local warm materials (0 PointLights)
    const registered = getRegisteredWarmEmissiveMaterials();
    for (let i = 0; i < registered.length; i++) {
      const mat = registered[i].material;
      mat.emissive.copy(s.emissiveColor);
      mat.emissiveIntensity = s.emissiveIntensity;
    }
    if (extras?.extraWarmMaterials) {
      for (let i = 0; i < extras.extraWarmMaterials.length; i++) {
        const mat = extras.extraWarmMaterials[i].material;
        mat.emissive.copy(s.emissiveColor);
        mat.emissiveIntensity = s.emissiveIntensity;
      }
    }

    // Sync Otaru gas lamps, snow-candle domes & 17 town streetlamp Glow Sprites (AdditiveBlending, depthWrite: false)
    if (extras?.otaruLamps) {
      const glowScale = s.lanternGlowOpacity;
      const showSprite = glowScale > 0.03;
      const flickerAmp = glowScale > 0.2 ? 0.06 : 0.01;
      for (let li = 0; li < extras.otaruLamps.length; li++) {
        const lamp = extras.otaruLamps[li];
        const flicker = lamp.isSnowCandle
          ? Math.sin(animElapsedSec * 7.2 + li * 1.9) * (flickerAmp * 2.1)
          : Math.sin(animElapsedSec * 2.3 + li * 1.13) * flickerAmp;

        lamp.glowSprite.visible = showSprite;
        lamp.glowSprite.material.opacity = Math.max(
          0,
          Math.min(0.95, glowScale * (lamp.isSnowCandle ? 1.08 : 1.0) + flicker)
        );
        lamp.glowSprite.material.color.copy(s.emissiveColor);

        if (!lamp.bulbMat.userData?.isCachedSharedResource) {
          lamp.bulbMat.emissive.copy(s.emissiveColor);
          lamp.bulbMat.emissiveIntensity = Math.max(0.2, s.emissiveIntensity + flicker * 0.6);
        }
      }
    }
  }
}

export function detectDeviceTier(): DeviceTier {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'desktop';
  }
  const ua = navigator.userAgent || '';
  const w = Math.min(window.innerWidth || 1280, window.screen?.width || 1280);
  const maxTouch = navigator.maxTouchPoints || 0;

  const isIpad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1);
  const isAndroidTablet = /Android/i.test(ua) && !/Mobile/i.test(ua);
  if (isIpad || isAndroidTablet) return 'tablet';

  const isMobileUa = /iPhone|iPod|Android.*Mobile|Windows Phone|Mobile/i.test(ua);
  if (isMobileUa || (maxTouch > 0 && w < 768)) return 'mobile';

  if (maxTouch > 0 && w < 1024) return 'tablet';
  return 'desktop';
}

export function loadQualityMode(): QualityMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'auto' || raw === 'high' || raw === 'medium' || raw === 'lite') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function saveQualityMode(mode: QualityMode): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function resolveQualityTier(mode: QualityMode, device?: DeviceTier): ResolvedQualityTier {
  if (mode === 'high' || mode === 'medium' || mode === 'lite') {
    return mode;
  }
  const d = device ?? detectDeviceTier();
  if (d === 'mobile') return 'lite';
  if (d === 'tablet') return 'medium';
  return 'high';
}

export function getQualityConfig(mode: QualityMode = 'auto'): QualityConfig {
  const device = detectDeviceTier();
  const tier = resolveQualityTier(mode, device);

  if (tier === 'lite') {
    return {
      tier: 'lite',
      device,
      maxPixelRatio: 1.25,
      antialias: false,
      shadowMapSize: 1024,
      shadowType: THREE.PCFSoftShadowMap,
      enableBloom: false,
      enableOutline: false,
      bloomResolutionScale: 0,
      oceanSegments: 20,
      oceanFrameSkip: 4,
      rainCount: 160,
      starCount: 80,
    };
  }

  if (tier === 'medium') {
    return {
      tier: 'medium',
      device,
      maxPixelRatio: 1.5,
      antialias: true,
      shadowMapSize: 1024,
      shadowType: THREE.PCFSoftShadowMap,
      enableBloom: true,
      enableOutline: false,
      bloomResolutionScale: 0.5,
      oceanSegments: 32,
      oceanFrameSkip: 3,
      rainCount: 280,
      starCount: 120,
    };
  }

  return {
    tier: 'high',
    device,
    maxPixelRatio: MAX_RENDERER_PIXEL_RATIO,
    antialias: true,
    shadowMapSize: 2048,
    shadowType: THREE.PCFSoftShadowMap,
    enableBloom: true,
    enableOutline: false,
    bloomResolutionScale: 1,
    oceanSegments: 58,
    oceanFrameSkip: 2,
    rainCount: 520,
    starCount: 200,
  };
}

export const QUALITY_MODE_OPTIONS: Array<{ id: QualityMode; label: string; short: string }> = [
  { id: 'auto', label: 'อัตโนมัติ (ตามเครื่อง)', short: 'Auto' },
  { id: 'high', label: 'สวยสุด (Desktop)', short: 'High' },
  { id: 'medium', label: 'สมดุล (iPad)', short: 'Med' },
  { id: 'lite', label: 'Low ประหยัดแบต (60 FPS)', short: 'Low' },
];

function disposeMaterial(mat: THREE.Material): void {
  if (mat.userData?.isSharedGltfResource || mat.userData?.isCachedSharedResource) return;
  const record = mat as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const val = record[key];
    if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
      const tex = val as THREE.Texture;
      if (
        !tex.userData?.isSharedGltfResource &&
        !tex.userData?.isCachedSharedTexture &&
        !tex.userData?.isCachedSharedResource
      ) {
        tex.dispose();
      }
    }
  }
  mat.dispose();
}

/**
 * Safely dispose geometries, materials, and non-shared textures inside a Three.js scene/group.
 * Shared resources loaded via asset_loader or cached in toon_art_system (`isSharedGltfResource`,
 * `isCachedSharedTexture`, `isCachedSharedResource`) are preserved cleanly across scene rebuilds.
 */
export function disposeObject3D(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };

    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      if (
        !mesh.userData?.isSharedGltfResource &&
        !mesh.geometry.userData?.isSharedGltfResource &&
        !mesh.geometry.userData?.isCachedSharedResource
      ) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
    }

    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m || disposedMats.has(m)) continue;
        if (m.userData?.isCachedSharedResource) continue;
        if (mesh.userData?.isSharedGltfResource && m.userData?.isSharedGltfResource !== false) {
          continue;
        }
        disposedMats.add(m);
        disposeMaterial(m);
      }
    }
  });
}

export function clampDevicePixelRatio(
  rawDevicePixelRatio: number,
  qualityMaxRatio = MAX_RENDERER_PIXEL_RATIO
): number {
  const safeRaw = Number.isFinite(rawDevicePixelRatio) && rawDevicePixelRatio > 0 ? rawDevicePixelRatio : 1;
  return Math.min(safeRaw, MAX_RENDERER_PIXEL_RATIO, qualityMaxRatio);
}

export interface SceneManagerOptions {
  container: HTMLElement | null;
  qualityMode?: QualityMode;
  enableOutline?: boolean;
  fov?: number;
  near?: number;
  far?: number;
  skyHex?: number;
  fogDensity?: number;
  hemiIntensity?: number;
  dirLightHex?: number;
  dirIntensity?: number;
  shadowBoundsRadius?: number;
  onResize?: (width: number, height: number) => void;
}

/**
 * Pure TypeScript Three.js Scene + WebGLRenderer + Lighting + Resize lifecycle manager.
 * Uses direct `renderer.render` (no OutlineEffect) with 3-point Bright Winter Daylight + Rim light.
 * Guarantees `devicePixelRatio <= 2` and deterministic GPU resource cleanup on `dispose()`.
 */
export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer | null;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly dirLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly quality: QualityConfig;
  public readonly skyColor: THREE.Color;
  public readonly fog: THREE.FogExp2;

  private readonly container: HTMLElement | null;
  private readonly onResizeCallback?: (width: number, height: number) => void;
  private readonly boundHandleResize: () => void;

  constructor(options: SceneManagerOptions) {
    this.container = options.container;
    this.onResizeCallback = options.onResize;
    this.quality = getQualityConfig(options.qualityMode ?? 'auto');

    const initSky = options.skyHex ?? 0xdff1ff;
    this.skyColor = new THREE.Color(initSky);
    this.scene = new THREE.Scene();
    this.scene.background = this.skyColor;
    this.fog = new THREE.FogExp2(initSky, options.fogDensity ?? STYLIZED_LIGHTING_PRESETS.day.fogDensity);
    this.scene.fog = this.fog;

    const width =
      this.container?.clientWidth ||
      (typeof window !== 'undefined' ? window.innerWidth : 1280);
    const height =
      this.container?.clientHeight ||
      (typeof window !== 'undefined' ? window.innerHeight : 720);

    this.camera = new THREE.PerspectiveCamera(
      options.fov ?? 45,
      width / Math.max(1, height),
      options.near ?? 0.1,
      options.far ?? 400
    );

    if (this.container && typeof window !== 'undefined') {
      const renderer = new THREE.WebGLRenderer({
        antialias: this.quality.antialias,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(
        clampDevicePixelRatio(window.devicePixelRatio || 1, this.quality.maxPixelRatio)
      );
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = STYLIZED_TONE_MAPPING_EXPOSURE;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.container.appendChild(renderer.domElement);
      this.renderer = renderer;
    } else {
      this.renderer = null;
    }

    const dayPreset = STYLIZED_LIGHTING_PRESETS.day;
    this.hemiLight = new THREE.HemisphereLight(
      dayPreset.hemiSkyColor,
      dayPreset.hemiGroundColor,
      options.hemiIntensity ?? dayPreset.hemiIntensity
    );
    this.hemiLight.position.set(0, 34, 0);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(
      options.dirLightHex ?? dayPreset.keyColor,
      options.dirIntensity ?? dayPreset.keyIntensity
    );
    this.dirLight.position.set(
      dayPreset.keyPosition[0],
      dayPreset.keyPosition[1],
      dayPreset.keyPosition[2]
    );
    configureIslandShadowCamera(
      this.dirLight,
      this.quality,
      options.shadowBoundsRadius !== undefined
        ? {
            left: -Math.max(32, options.shadowBoundsRadius),
            right: Math.max(32, options.shadowBoundsRadius),
            top: Math.max(32, options.shadowBoundsRadius),
            bottom: -Math.max(32, options.shadowBoundsRadius),
          }
        : undefined
    );
    this.scene.add(this.dirLight);

    // Cool Rim DirectionalLight (#9ec5f0, intensity 0.40) at (65, 28, -50), castShadow = false
    this.rimLight = new THREE.DirectionalLight(COOL_RIM_LIGHT_COLOR, COOL_RIM_LIGHT_INTENSITY);
    this.rimLight.position.set(
      COOL_RIM_LIGHT_POSITION[0],
      COOL_RIM_LIGHT_POSITION[1],
      COOL_RIM_LIGHT_POSITION[2]
    );
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);

    this.boundHandleResize = this.handleResize.bind(this);
    if (typeof window !== 'undefined' && this.renderer) {
      window.addEventListener('resize', this.boundHandleResize);
    }
  }

  public render(): void {
    this.renderer?.render(this.scene, this.camera);
  }

  public handleResize(): void {
    if (typeof window === 'undefined') return;
    const w = this.container?.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container?.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.renderer) {
      this.renderer.setPixelRatio(
        clampDevicePixelRatio(window.devicePixelRatio || 1, this.quality.maxPixelRatio)
      );
      this.renderer.setSize(w, h);
    }
    this.onResizeCallback?.(w, h);
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.boundHandleResize);
    }
    disposeObject3D(this.scene);
    this.scene.clear();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}
