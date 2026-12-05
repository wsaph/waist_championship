import type * as THREE from 'three';

export type DeviceTier = 'desktop' | 'tablet' | 'mobile';
export type QualityMode = 'auto' | 'high' | 'medium' | 'lite';
export type ResolvedQualityTier = 'high' | 'medium' | 'lite';

export interface QualityConfig {
  tier: ResolvedQualityTier;
  device: DeviceTier;
  maxPixelRatio: number;
  antialias: boolean;
  shadowMapSize: number;
  shadowType: THREE.ShadowMapType;
  enableBloom: boolean;
  enableOutline: boolean;
  bloomResolutionScale: number;
  oceanSegments: number;
  oceanFrameSkip: number;
  rainCount: number;
  starCount: number;
}

export type CameraMode = 'follow' | 'closeup' | 'overview';
export type CameraStylePreset =
  | 'street_walk'
  | 'standard'
  | 'over_shoulder'
  | 'wide_center'
  | 'default'
  | 'dragon_nest'
  | 'dekaron';

export interface JoystickSafeZone {
  xMinRatio: number;
  xMaxRatio: number;
  yMinRatio: number;
  yMaxRatio: number;
}

export interface CameraPresetConfig {
  id: CameraStylePreset;
  label: string;
  followFov: number;
  shoulderOffsetX: number;
  defaultDistance: number;
  targetOffsetY: number;
  defaultPitchDeg?: number;
}

export type GenderType = 'male' | 'female';
export type GoalType =
  | 'none'
  | 'weight_loss'
  | 'waist_loss'
  | 'muscle_gain'
  | 'weight_gain'
  | 'reps_accumulate'
  | 'distance_accumulate';

export type ShopCategory =
  | 'hat'
  | 'face'
  | 'armor'
  | 'weapon'
  | 'wings'
  | 'aura'
  | 'pet'
  | 'mount'
  | 'marker'
  | 'theme';

export type PropColorMap = Partial<Record<ShopCategory, string>>;

export type MiniGameId =
  | 'volleyball'
  | 'soccer'
  | 'sumo'
  | 'taekwondo'
  | 'casino'
  | 'shabu'
  | 'partyboard';

export type GameActionId =
  | 'jump'
  | 'pass'
  | 'shoot'
  | 'sprint'
  | 'tackle'
  | 'interact'
  | 'emote';

export type VirtualGamepadLayoutMode = 'island' | 'soccer' | 'hidden';

export interface PlayerProfile {
  id: number;
  name: string;
  emoji: string;
  colorHex: string;
  accessory?: string;
  bandColor?: string;
  role?: 'competitor' | 'spectator';
  workoutType?: string;
  petType?: string;
  statusText?: string;
  startWeight?: number;
  currentWeight?: number;
  goalWeight?: number;
  bodyWeight?: number;
  heightCm?: number;
  gender?: GenderType;
  bmiBellyScale?: number;
  goalType?: GoalType;
  startVal?: number;
  currentVal?: number;
  targetVal?: number;
  stepCount?: number;
  stepTarget?: number;
  stepProgressPct?: number;
  todaySyncedSteps?: number;
  sideGoalProgressPct?: number;
  progressPct?: number;
  diffLabel?: string;
  isInFoodStall?: boolean;
  points?: number;
  checkedInToday?: boolean;
  beachCoinsToday?: number;
  species?: string;
  breed?: string;
  themeId?: string;
  equipHat?: string;
  equipFace?: string;
  equipArmor?: string;
  equipWeapon?: string;
  equipWings?: string;
  equipAura?: string;
  equipPetGear?: string;
  equipMount?: string;
  equipMarker?: string;
  isRoaming?: boolean;
  propColors?: PropColorMap;
  unlockedItems?: string[];
  taunt: string;
  cheerCount?: number;
  temptCount?: number;
  lostKg?: number;
  pctLost?: number;
  progressRatio?: number;
  bellyScale?: number;
  muscleScale?: number;
}

export interface FeedItem {
  id: string | number;
  type?: 'weight' | 'cheer' | 'tempt';
  user: string;
  emoji: string;
  weight?: number;
  diff?: number;
  roast: string;
  excuse?: string;
  targetName?: string;
  targetEmoji?: string;
  giftItem?: string;
  time: string;
}

export interface ActiveSeasonSummary {
  id: number;
  name: string;
  endDate: string;
  stepTarget: number;
  monthKey?: string;
}

export interface IslandProximityState {
  nearGuard: boolean;
  nearCafe: boolean;
  nearFoodStall: boolean;
  nearQuestBoard: boolean;
  nearFortune: boolean;
  nearOcean: boolean;
  nearbyPlayer: PlayerProfile | null;
  nearGameZones: Partial<Record<MiniGameId, boolean>>;
}

export interface MatchScoreHudState {
  activeGameId: MiniGameId | null;
  phase: 'idle' | 'lobby' | 'playing' | 'finished';
  scoreLeft: number;
  scoreRight: number;
  clockSec: number;
  statusBanner: string;
}
