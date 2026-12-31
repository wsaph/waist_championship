'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ArenaRealtimeSync,
  ISLAND_MOVE_BROADCAST_INTERVAL_MS,
  IslandEntityInterpolator,
  decodeCompactIslandMove,
  encodeCompactIslandMove,
  shouldSendIslandMoveBroadcast,
} from '@/network/realtime_sync';
import { PEER_LEAVE_REALTIME_EVENT } from '@/network/online_presence';
import type { IslandHelloReplyPacket } from '@/types/network_types';
import confetti from 'canvas-confetti';
import { Trophy, Scale, UserPlus, Menu, LogOut } from 'lucide-react';
import { GameLoop } from '@/engine/core/game_loop';
import { globalInputManager } from '@/engine/core/input_manager';
import { gameUiStore } from '@/store/game_ui_store';
import { GameCanvas } from '@/src/components/canvas/game_canvas';
import { VirtualGamepad } from '@/src/components/hud/virtual_gamepad';
import { CameraToggleHud } from '@/src/components/hud/camera_toggle_hud';
import { IslandMinimapHud } from '@/src/components/hud/island_minimap_hud';
import {
  ToastStack,
  inferToastKind,
  type ToastEntry,
} from '@/src/components/hud/toast_stack';
import { GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';
import { useTouchDevice } from '@/src/hooks/use_touch_device';
import {
  CompetitorProgressHud,
  IslandScoreboardDrawer,
} from '@/src/components/hud/scoreboard_hud';
import { MonthlyHistoryModal } from '@/src/components/hud/monthly_history_modal';
import {
  IslandProximityHud,
  buildIslandContextActions,
  type NearbyVillageTarget,
} from '@/src/components/hud/island_proximity_hud';
import {
  OnsenEggModal,
  OnsenSoakHud,
  type OnsenEggClaimOutcome,
} from '@/src/components/hud/onsen_hud';
import {
  createIslandOnsenController,
  type IslandOnsenController,
  type SoakingCharacterRippleInput,
} from '@/engine/entities/onsen_entity';
import {
  ALL_ONSEN_REALTIME_EVENTS,
  ONSEN_DAILY_SOAK_REQUIRED_SEC,
  ONSEN_EGG_DAILY_LIMIT,
  ONSEN_LOWER_WATER_Y,
  ONSEN_UPPER_WATER_Y,
  ONSEN_YUZU_DAILY_LIMIT,
  clampOnsenWadePosition,
  computeOnsenSubmergedRootY,
  getActiveBathBombState,
  pickAvailableOnsenSeat,
  pickNextOnsenSeat,
  resolveBathBombDef,
  resolveOnsenClickTarget,
  resolveOnsenExitWorld,
  resolveOnsenSeatById,
  resolveOnsenSeatWorld,
  stepOnsenClickWalk,
  type OnsenBathBombId,
  type OnsenBathBombState,
  type OnsenPoolTier,
  type OnsenUserDailyStatus,
} from '@/lib/onsen_catalog';
import {
  getActiveIslandMarketMeta,
  updateChristmasMarketAnimation,
} from '@/engine/entities/sapporo_christmas_market_mesh';
import {
  buildCharacterMesh,
  animateCharacterMotion,
  syncCharacterMountPose,
  setCharacterExpression,
  resolveRpgAnimPatterns,
  buildPetMesh,
  animatePetMotion,
  buildFireOrbProjectileMesh,
  buildFireEmberPileMesh,
  buildFoodPileMesh,
  buildDeliveryRider,
  buildCustomGuardCharacter,
  buildFantasyArenaDecor,
  buildTrackMarkerMesh,
  animateTrackMarkerMesh,
  type TrackMarkerParts,
} from '@/engine/entities/character_entity';
import { resolvePowerBoostMeta } from '@/lib/power_boost';
import {
  getDailySpectatorActivity,
  isEatPath,
  getBangkok7AmDayKey,
  FIT_ACTIVITIES,
  EAT_ACTIVITIES,
  type SpectatorActivity,
} from '@/lib/spectator_activities';
import {
  GUARD_PRANKS,
  pickRandomGuardPranks,
  type GuardPrank,
} from '@/lib/guard_pranks';
import { createGuardPrankFxRig } from '@/engine/entities/guard_prank_fx_entity';
import {
  COIN_SABOTAGE_HEADLINE,
  DEFAULT_SPECIAL_CAT_PUPPET_STATE,
  PHATZE_CAT_COIN_CLAIMED_EVENT,
  PHATZE_CAT_COIN_DROP_EVENT,
  PHATZE_CAT_REALTIME_EVENT,
  PHATZE_CAT_SPEECH_ACK_EVENT,
  SPECIAL_CAT_COIN_COOLDOWN_MS,
  isOwnerPrankAction,
  isPhatzeSpecialCatWindowActive,
  resolvePhatzeSpecialCatOwner,
  rollNextSpecialCatWalkCoinIntervalMs,
  sanitizeSpecialCatPuppetState,
  type CoinSabotageActivity,
  type SpecialCatDroppedCoin,
  type SpecialCatPuppetState,
} from '@/lib/special_phatze_cat';
import {
  clampOutsideTrackRect,
  createPhatzeChaoticCatController,
  createSpecialCatCoinsController,
  type PhatzeChaoticCatController,
  type SpecialCatCoinsController,
} from '@/engine/entities/phatze_chaotic_cat_entity';
import { PhatzeCatSabotageModal } from '@/src/components/hud/phatze_cat_sabotage_modal';
import {
  PhatzeCatPrankOverlay,
  type ActiveOwnerPrankState,
} from '@/src/components/hud/phatze_cat_prank_overlay';
import {
  DEFAULT_ROAD_RAGE_VEHICLE_STATE,
  ROAD_RAGE_COUNTER_EVENT,
  ROAD_RAGE_COUNTER_HUD_TTL_MS,
  ROAD_RAGE_COUNTER_LINES,
  ROAD_RAGE_REALTIME_EVENT,
  ROAD_RAGE_SPEECH_ACK_EVENT,
  isRoadRagePrankOverlayAction,
  isRoadRageVehicleActive,
  pickRandomRoadRageLine,
  resolveRoadRageTargetOwner,
  sanitizeRoadRageVehicleState,
  type RoadRageCounterEventPayload,
  type RoadRageCounterKind,
  type RoadRageVehiclePuppetState,
} from '@/lib/road_rage_vehicle';
import {
  createRoadRageVehicleController,
  playGuardWhistleSfx,
  type RoadRageVehicleController,
} from '@/engine/entities/road_rage_vehicle_entity';
import {
  RoadRagePrankOverlay,
  type ActiveRoadRagePrankState,
} from '@/src/components/hud/road_rage_prank_overlay';
import {
  RoadRageCounterHud,
  type RoadRageCounterPromptState,
} from '@/src/components/hud/road_rage_counter_hud';
import {
  DEFAULT_ISLAND_BGM_TRACK,
  getCurrentBgmTrack,
  isBgmPlaying,
  playOnsenBellSfx,
  playOnsenBubbleSfx,
  playOnsenSplashSfx,
  preloadBgm,
  startBgm,
  stopBgm,
  type BgmTrack,
} from '@/engine/core/audio_manager';
import {
  createStageLiveCss3dController,
  type StageLiveCss3dConfig,
  type StageLiveCss3dController,
  type StageLiveStreamMode,
} from '@/engine/scene/stage_live_css3d';
import {
  YoutubeLivePip,
  type YoutubeLiveDisplayMode,
} from '@/src/components/hud/youtube_live_pip';
import {
  SHOP_ITEMS,
  FREE_DEFAULT_ITEMS,
  DEFAULT_GACHA_BANNER_ID,
  getGachaBannerConfig,
  computeGoalProgress,
  getGoalTypeMeta,
  resolveBreedOption,
  type GachaBannerId,
  type GachaPaymentMethod,
  type GenderType,
  type GoalType,
  type ShopCategory,
  type ShopItem,
  type PropColorMap,
} from '@/lib/rpg_catalog';
import {
  configureIslandShadowCamera,
  COOL_RIM_LIGHT_COLOR,
  COOL_RIM_LIGHT_INTENSITY,
  COOL_RIM_LIGHT_POSITION,
  disposeObject3D,
  getQualityConfig,
  IslandLightingController,
  loadQualityMode,
  QUALITY_MODE_OPTIONS,
  resolveIslandLightingTarget,
  saveQualityMode,
  type QualityMode,
} from '@/engine/scene/scene_manager';
import {
  FISHING_RARITY_META,
  type FishingCatch,
  type FishingRarity,
} from '@/lib/fishing_catalog';
import { GuardDanceLoader } from '@/components/GuardDanceLoader';
import {
  STORAGE_ACTIVE_INSTANCE_KEY,
  STORAGE_SESSION_TOKEN_KEY,
  buildSessionHeaders,
  claimBrowserSession,
  clearTabSession,
  getActiveTabSessionToken,
  getTabInstanceId,
  restoreTabSessionFromStorage,
  sessionFetch,
  setSessionKickListener,
  updateTabSessionToken,
} from '@/lib/client_session';
import {
  isPoseSignificantlyDifferent,
  sanitizePlayerPoseInput,
  serializePlayerPoseKey,
  type PlayerSavedPose,
} from '@/lib/player_pose';
import { isWithinBangkokLunchPollWindow } from '@/lib/weights_perf_helpers';

const WardrobeShopModal = dynamic(
  () => import('@/src/components/lobby/character_wardrobe_modal').then((m) => m.WardrobeShopModal),
  { ssr: false }
);
const LoginGateModal = dynamic(
  () => import('@/src/components/lobby/login_gate_modal').then((m) => m.LoginGateModal),
  { ssr: false }
);
const PetCafeModal = dynamic(
  () => import('@/components/PetCafeModal').then((m) => m.PetCafeModal),
  { ssr: false }
);
const ContractBoardModal = dynamic(
  () => import('@/src/components/hud/contract_board_modal').then((m) => m.ContractBoardModal),
  { ssr: false }
);
const FortuneTellerModal = dynamic(
  () => import('@/components/FortuneTellerModal').then((m) => m.FortuneTellerModal),
  { ssr: false }
);
import { createFortuneBoothController } from '@/engine/entities/fortune_booth_entity';
import {
  computeHeaderSafeTopY,
  shouldShowFullPlayerTag,
} from '@/engine/scene/floating_tag_utils';
import {
  CAMERA_STYLE_PRESETS,
  CameraController,
  type CameraMode,
  type CameraStylePreset,
} from '@/engine/scene/camera_controller';
import { buildDistantMountainRing } from '@/engine/entities/horizon_mountains_entity';
import type {
  MinimapFrameData,
  MinimapHouseMarker,
  MinimapLandmarkMarker,
  MinimapWorldBounds,
} from '@/engine/scene/minimap_renderer';
import { selectTopActiveStepChasers } from '@/engine/physics/step_track_rules';
const HouseInteriorModal = dynamic(
  () => import('@/src/components/housing/house_interior_modal').then((m) => m.HouseInteriorModal),
  { ssr: false }
);
import {
  buildDefaultIslandObstacles,
  buildSportsZoneStructureObstacles,
  clampPointToRoundedBounds,
  computeIslandTownSpawnPositions,
  evaluateIslandShoreAndPierFishing,
  projectWalkTargetOutsideObstacles,
  resolveIslandBridgeSteerTarget,
  resolveWalkStep,
  SNOWBALL_ISLET_WALK_EXTENSIONS,
  type IslandObstacle,
  type WalkBounds,
} from '@/engine/physics/island_collision';
import {
  applyGhibliRendererSettings,
  buildPastelSkyDome,
  createRoundedBoxGeometry,
} from '@/engine/scene/procedural_art';
import { createIslandTagLayoutManager } from '@/engine/scene/tag_layout_manager';
import {
  applySceneOutlineSafetyPass,
  collectWarmEmissiveMaterials,
  CONTACT_SHADOW_DEFAULT_Y,
  convertGroupToStylizedToon,
  createGlowingWindowTexture,
  createHandPaintedSnowGroundTexture,
  createOrganicRoundedIslandGeometry,
  createPaintedWoodTexture,
  createSnowRoofOverhang,
  createSoftContactShadowMesh,
  createStylizedToonMaterial,
  ISLAND_SEA_LEVEL_Y,
  ISLAND_SNOW_GROUND_HEX,
  ROOF_SNOW_WHITE_HEX,
  setMaterialOutline,
} from '@/engine/scene/toon_art_system';
import {
  buildIslandFishingPiersMesh,
  buildIslandPathwaysMesh,
  buildTownStreetDressingMesh,
  buildWinterFountainPlazaMesh,
  ISLAND_PIER_WALK_SPECS,
  type WinterFountainPlazaRig,
} from '@/engine/entities/village_house_mesh';
import {
  computeDynamicNorthEdgeMetrics,
  computeNorthVillageSlotLayouts,
  createIslandVillageController,
  VILLAGE_COL_SPACING_X,
  VILLAGE_ROW_BASE_Z,
  VILLAGE_ROW_START_X,
} from '@/engine/entities/housing_entity';
import {
  computeVillageTotalPlotCount,
  getVacantPlotMeta,
  type PublicIslandHouse,
} from '@/lib/housing_catalog';
import {
  CONTRACT_BOARD_SLUG,
  getContractNoticeDailySeenKey,
  getContractNoticeMuteKey,
  shouldAutoShowContractBoardNotice,
  type ContractBoardView,
} from '@/lib/contract_board';
import {
  fetchHokkaidoHybridWeather,
  getBangkokDayPhase,
  getHokkaidoTimeLabelJst,
  type HokkaidoWeatherSnapshot,
} from '@/lib/hokkaido_weather';
import {
  ALL_FESTIVAL_REALTIME_EVENTS,
  FestivalHeaderBadge,
  FestivalMobileMenuItem,
  FestivalModalHost,
  FestivalOverlayHost,
  FestivalShoreActions,
  createIslandNightSkyController,
  resolveIslandWeatherTargets,
  useActiveFestival,
  type FestivalAvatarRef,
  type FestivalSceneController,
  type FestivalSkyController,
} from '@/festivals';
import {
  ALL_GAME_REALTIME_EVENTS,
  GameFloatingBanners,
  GameModalHost,
  GameProximityActions,
  SNOWBALL_DEFAULT_POS,
  SNOWBALL_MINIMAP_EXTENSIONS,
  createIslandGameZonesController,
  useIslandGames,
} from '@/games';

interface Player {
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
  points?: number;
  gachaTickets?: number;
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
  savedPose?: PlayerSavedPose;
}

interface FeedItem {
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

const STYLES = [
  { bodyColor: 0x38BDF8, bandColor: 0xFFE600, accessory: 'headband' },
  { bodyColor: 0xA3E635, bandColor: 0xFF4D8D, accessory: 'ears' },
  { bodyColor: 0xFACC15, bandColor: 0x18181B, accessory: 'shades' },
  { bodyColor: 0xF472B6, bandColor: 0xFFFFFF, accessory: 'cat' },
  { bodyColor: 0xFB923C, bandColor: 0xEF4444, accessory: 'chubby' },
  { bodyColor: 0xC084FC, bandColor: 0xFFE600, accessory: 'ears' },
];

const AVATARS = ['🦊', '🐰', '🐸', '🐱', '🐷', '🐼', '🐶', '🦁', '🐨', '🦄'];

const BODY_COLORS = ['#38BDF8', '#A3E635', '#FACC15', '#F472B6', '#FB923C', '#C084FC', '#EF4444', '#2DD4BF'];
const BAND_COLORS = ['#FFE600', '#FF4D8D', '#18181B', '#FFFFFF', '#38BDF8', '#A3E635', '#EF4444'];
const ACCESSORY_OPTIONS = [
  { id: 'headband', label: '🥋 ผ้าคาดหัว' },
  { id: 'ears', label: '🐰 หูกระต่าย' },
  { id: 'cat', label: '🐱 หูแมว' },
  { id: 'shades', label: '😎 แว่นกันแดด' },
  { id: 'cap', label: '🧢 หมวกแก๊ป' },
  { id: 'none', label: '✨ ไม่ใส่' },
];

const WORKOUT_OPTIONS = [
  { id: 'dumbbell', label: '🏋️ ยกดัมเบล', group: 'fit' },
  { id: 'squat', label: '🦵 สควอท', group: 'fit' },
  { id: 'pullup', label: '🤸‍♂️ ดึงข้อบาร์', group: 'fit' },
  { id: 'pushup', label: '💪 วิดพื้น', group: 'fit' },
  { id: 'situp', label: '🧘‍♂️ ซิทอัพ', group: 'fit' },
  { id: 'cheer', label: '📣 เชียร์สุดใจ', group: 'fit' },
  { id: 'picnic_shabu', label: '🍲 ปิกนิกชาบู', group: 'eat' },
  { id: 'eat_pizza', label: '🍕 กินพิซซ่า', group: 'eat' },
  { id: 'boba_tea', label: '🧋 ยืนกินชานม', group: 'eat' },
  { id: 'food_roll', label: '😴 นอนกลิ้ง', group: 'eat' },
];

const PET_OPTIONS = [
  { id: 'none', label: '✨ ไม่มี' },
  { id: 'dog', label: '🐶 น้องหมา' },
  { id: 'cat', label: '🐱 น้องแมว' },
  { id: 'rabbit', label: '🐰 กระต่าย' },
  { id: 'pig', label: '🐷 น้องหมู' },
];

const FOOD_THOUGHTS = [
  '💭 🥓 ชาบู~',
  '💭 🧋 ชานมไข่มุก',
  '💭 🍕 พิซซ่า',
  '💭 🍗 ไก่ทอด',
  '💭 🍰 เค้กหวานๆ',
  '💭 🍜 หมูกระทะ',
];

const FIERCE_THOUGHTS = [
  '😤 ไม่กินเว้ย!',
  '🔥 จะถึงเส้นชัยแล้ว!',
  '💪 ฮึดสู้โว้ย!',
  '⚡ อย่ามาล่อ!',
  '🏆 เอวเอสอยู่แค่เอื้อม!',
];

const TRACK_START_X = -13;
const TRACK_END_X = 13;

function resolvePlayerPetType(
  pl: { equipPetGear?: string; petType?: string } | null | undefined
): string {
  if (!pl) return 'none';
  if (pl.equipPetGear && pl.equipPetGear !== 'pet_none' && pl.equipPetGear !== 'none') {
    return pl.equipPetGear;
  }
  if (pl.petType && pl.petType !== 'none' && pl.petType !== 'pet_none') {
    return pl.petType;
  }
  return 'none';
}

export default function Arena3DPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [playersLoadedOnce, setPlayersLoadedOnce] = useState<boolean>(false);
  const [playersLoadState, setPlayersLoadState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const playersLoadedSuccessfullyRef = useRef<boolean>(false);
  const [initialArenaReady, setInitialArenaReady] = useState<boolean>(false);
  const [roastFeed, setRoastFeed] = useState<FeedItem[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(true);
  const [isMusicOn, setIsMusicOn] = useState(false);
  const [shakeScreen, setShakeScreen] = useState(false);

  const [isLogOpen, setIsLogOpen] = useState(false);
  const [logTab, setLogTab] = useState<'steps' | 'side_goal'>('steps');
  const [stepInput, setStepInput] = useState('');
  const [stepInputMode, setStepInputMode] = useState<'daily_sync' | 'add' | 'set'>('daily_sync');
  const [stepSyncSource, setStepSyncSource] = useState<'web_daily_sync' | 'ocr_screenshot'>('web_daily_sync');
  const [syncKey, setSyncKey] = useState('');
  const [showSyncKey, setShowSyncKey] = useState(false);
  const [loadingSyncStatus, setLoadingSyncStatus] = useState(false);
  const [rotatingSyncKey, setRotatingSyncKey] = useState(false);
  const [confirmRotateKey, setConfirmRotateKey] = useState(false);
  const [copiedSyncField, setCopiedSyncField] = useState<
    'key' | 'url' | 'quick_url' | 'android_url' | null
  >(null);
  const [todaySyncedSteps, setTodaySyncedSteps] = useState(0);
  const [stepEntryView, setStepEntryView] = useState<'manual' | 'ios_auto'>('manual');
  const [autoSyncOsTab, setAutoSyncOsTab] = useState<'ios' | 'android'>('android');
  const [showAdvancedStepMode, setShowAdvancedStepMode] = useState(false);
  const [showKeySecurityBox, setShowKeySecurityBox] = useState(false);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState('');
  const [ocrResult, setOcrResult] = useState<{
    steps: number;
    appName: string;
    dateHint: string;
  } | null>(null);
  const healthFileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeSeason, setActiveSeason] = useState<{
    id: number;
    name: string;
    endDate: string;
    stepTarget: number;
    monthKey?: string;
  } | null>(null);
  const [isStepAdminOpen, setIsStepAdminOpen] = useState(false);
  const [isMonthlyHistoryOpen, setIsMonthlyHistoryOpen] = useState(false);
  const [adminPinInput, setAdminPinInput] = useState('');
  const [adminStepTargetInput, setAdminStepTargetInput] = useState('300000');
  const [adminStepError, setAdminStepError] = useState('');
  const [savingAdminStep, setSavingAdminStep] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<number>(1);
  const [pinInput, setPinInput] = useState('');
  const [newWeightInput, setNewWeightInput] = useState('');
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [isJoinOpen, setIsJoinOpen] = useState(false);
  const [joinMode, setJoinMode] = useState<'create' | 'edit'>('create');
  const [wardrobeInitialTab, setWardrobeInitialTab] = useState<ShopCategory | 'gacha'>('armor');
  const [editingPlayerId, setEditingPlayerId] = useState<number | null>(null);
  const [joinRole, setJoinRole] = useState<'competitor' | 'spectator'>('competitor');
  const [joinWorkout, setJoinWorkout] = useState<'fit' | 'eat'>('fit');
  const [joinPet, setJoinPet] = useState('none');
  const [joinName, setJoinName] = useState('');
  const [joinEmoji, setJoinEmoji] = useState('🐰');
  const [joinColor, setJoinColor] = useState('#F8FAFC');
  const [joinAccessory, setJoinAccessory] = useState('headband');
  const [joinBandColor, setJoinBandColor] = useState('#FFE600');
  const [joinSpecies, setJoinSpecies] = useState('bunny');
  const [joinThemeId, setJoinThemeId] = useState('none');
  const [joinEquipHat, setJoinEquipHat] = useState('none');
  const [joinEquipFace, setJoinEquipFace] = useState('face_none');
  const [joinEquipArmor, setJoinEquipArmor] = useState('armor_none');
  const [joinEquipWeapon, setJoinEquipWeapon] = useState('weapon_none');
  const [joinEquipWings, setJoinEquipWings] = useState('wings_none');
  const [joinEquipAura, setJoinEquipAura] = useState('aura_none');
  const [joinEquipPetGear, setJoinEquipPetGear] = useState('pet_none');
  const [joinEquipMount, setJoinEquipMount] = useState('mount_none');
  const [joinEquipMarker, setJoinEquipMarker] = useState('marker_wood');
  const [togglingRoam, setTogglingRoam] = useState(false);
  const [joinPropColors, setJoinPropColors] = useState<PropColorMap>({});
  const [joinGoalType, setJoinGoalType] = useState<GoalType>('weight_loss');
  const [joinPin, setJoinPin] = useState('');
  const [joinStatus, setJoinStatus] = useState('');
  const [quickStatusInput, setQuickStatusInput] = useState('');
  const [joinStart, setJoinStart] = useState('');
  const [joinGoal, setJoinGoal] = useState('');
  const [joinBodyWeight, setJoinBodyWeight] = useState('');
  const [joinHeightCm, setJoinHeightCm] = useState('');
  const [joinGender, setJoinGender] = useState<GenderType>('female');
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false);

  const [boardSenderId, setBoardSenderId] = useState<string>('');
  const [boardTargetId, setBoardTargetId] = useState<number>(0);
  const [boardKind, setBoardKind] = useState<'cheer' | 'tempt'>('cheer');
  const [boardMessage, setBoardMessage] = useState('');
  const [sendingBoard, setSendingBoard] = useState(false);
  const [actionTargetPlayer, setActionTargetPlayer] = useState<Player | null>(null);
  const actionTargetPlayerIdRef = useRef<number | null>(null);
  actionTargetPlayerIdRef.current = actionTargetPlayer?.id ?? null;
  const clickedPlayerIdRef = useRef<number | null>(null);
  const [giftTargetPlayer, setGiftTargetPlayer] = useState<Player | null>(null);
  const [giftRecipientUnlocked, setGiftRecipientUnlocked] = useState<string[]>([]);
  const [giftCategory, setGiftCategory] = useState<ShopCategory>('mount');
  const [giftMessage, setGiftMessage] = useState('');
  const [sendingGiftId, setSendingGiftId] = useState<string | null>(null);
  const [giftError, setGiftError] = useState('');

  // ดึง unlockedItems ของเพื่อนแบบ on-demand เฉพาะตอนเปิด Modal ส่งของขวัญ
  useEffect(() => {
    const recipientId = giftTargetPlayer?.id;
    if (!recipientId || recipientId <= 0) {
      setGiftRecipientUnlocked([]);
      return;
    }
    let cancelled = false;
    setGiftRecipientUnlocked([]);
    fetch(`/api/shop?userId=${recipientId}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.unlockedItems)) {
          setGiftRecipientUnlocked(data.unlockedItems);
        }
      })
      .catch(() => {
        // fallback: server POST /api/shop still validates duplicate ownership
      });
    return () => {
      cancelled = true;
    };
  }, [giftTargetPlayer?.id]);

  const [walkingSpectatorId, setWalkingSpectatorId] = useState<number | null>(null);
  const [isNearGuard, setIsNearGuard] = useState(false);
  const [isNearCafe, setIsNearCafe] = useState(false);
  const [isNearFoodStall, setIsNearFoodStall] = useState(false);
  const [isNearQuestBoard, setIsNearQuestBoard] = useState(false);
  const [isNearFortune, setIsNearFortune] = useState(false);
  const [isNearOnsen, setIsNearOnsen] = useState(false);
  const [myOnsenSeatId, setMyOnsenSeatId] = useState<string | null>(null);
  const [onsenSoakerVersion, setOnsenSoakerVersion] = useState(0);
  const [onsenSoakElapsedSec, setOnsenSoakElapsedSec] = useState(0);
  const [onsenDailyStatus, setOnsenDailyStatus] = useState<OnsenUserDailyStatus>({
    dayKey: '',
    soakClaimed: false,
    eggRewardCount: 0,
    eggDailyLimit: ONSEN_EGG_DAILY_LIMIT,
    yuzuRewardCount: 0,
    yuzuDailyLimit: ONSEN_YUZU_DAILY_LIMIT,
  });
  const [activeBathBomb, setActiveBathBomb] = useState<OnsenBathBombState>({
    formulaId: 'default',
    actorUserId: null,
    actorName: '',
    actorEmoji: '♨️',
    expiresAtMs: 0,
  });
  const [isOnsenEggOpen, setIsOnsenEggOpen] = useState(false);
  const [claimingOnsenSoak, setClaimingOnsenSoak] = useState(false);
  const [buyingBathBombId, setBuyingBathBombId] = useState<OnsenBathBombId | null>(null);
  const [onsenSplashCooldown, setOnsenSplashCooldown] = useState(false);
  const [onsenYuzuCooldown, setOnsenYuzuCooldown] = useState(false);
  const [isPetCafeOpen, setIsPetCafeOpen] = useState(false);
  const [isContractBoardOpen, setIsContractBoardOpen] = useState(false);
  const [isContractBoardDailyNotice, setIsContractBoardDailyNotice] = useState(false);
  const [prefetchedContractBoard, setPrefetchedContractBoard] = useState<ContractBoardView | null>(null);
  const [isContractNoticeMuted, setIsContractNoticeMuted] = useState(false);
  const [contractBoardSyncVersion, setContractBoardSyncVersion] = useState(0);
  const contractNoticeCheckedRef = useRef<string>('');
  const [isFortuneOpen, setIsFortuneOpen] = useState(false);
  const [specialCatState, setSpecialCatState] = useState<SpecialCatPuppetState>(
    DEFAULT_SPECIAL_CAT_PUPPET_STATE
  );
  const specialCatStateRef = useRef<SpecialCatPuppetState>(DEFAULT_SPECIAL_CAT_PUPPET_STATE);
  specialCatStateRef.current = specialCatState;
  const [specialCatPreview, setSpecialCatPreview] = useState(false);
  const specialCatPreviewRef = useRef(false);
  specialCatPreviewRef.current = specialCatPreview;
  const [specialCatClockTick, setSpecialCatClockTick] = useState<number>(() => Date.now());
  const phatzeCatCtrlRef = useRef<PhatzeChaoticCatController | null>(null);
  const specialCatCoinsCtrlRef = useRef<SpecialCatCoinsController | null>(null);
  const specialCatCoinsDataRef = useRef<SpecialCatDroppedCoin[]>([]);
  const lastSpecialCoinDropAtRef = useRef<number>(0);
  const lastCatGuardPrankSyncAtRef = useRef<number>(0);
  const droppingSpecialCoinRef = useRef<boolean>(false);
  const specialCatActiveOwnerIdRef = useRef<number | null>(null);
  const [sabotageModalActivity, setSabotageModalActivity] =
    useState<CoinSabotageActivity | null>(null);
  const pendingSabotageActionRef = useRef<(() => void) | null>(null);
  const sabotageGraceUntilRef = useRef<Partial<Record<CoinSabotageActivity, number>>>({});
  const [activeOwnerPrank, setActiveOwnerPrank] = useState<ActiveOwnerPrankState | null>(null);
  const activeOwnerPrankRef = useRef<ActiveOwnerPrankState | null>(null);
  activeOwnerPrankRef.current = activeOwnerPrank;
  const lastHandledPrankUntilRef = useRef<number>(0);
  const lastAckedSpeechIdRef = useRef<number>(0);
  // Special Road-Rage Vehicle ("เฮียซิ่งหัวร้อน" — Chauffeur Special Mount)
  const [roadRageState, setRoadRageState] = useState<RoadRageVehiclePuppetState>(
    DEFAULT_ROAD_RAGE_VEHICLE_STATE
  );
  const roadRageStateRef = useRef<RoadRageVehiclePuppetState>(DEFAULT_ROAD_RAGE_VEHICLE_STATE);
  const roadRageCtrlRef = useRef<RoadRageVehicleController | null>(null);
  const roadRageActiveOwnerIdRef = useRef<number | null>(null);
  const [activeRoadRagePrank, setActiveRoadRagePrank] = useState<ActiveRoadRagePrankState | null>(
    null
  );
  const activeRoadRagePrankRef = useRef<ActiveRoadRagePrankState | null>(null);
  activeRoadRagePrankRef.current = activeRoadRagePrank;
  const lastHandledVehiclePrankUntilRef = useRef<number>(0);
  const lastAckedVehicleSpeechIdRef = useRef<number>(0);
  const [roadRageCounterPrompt, setRoadRageCounterPrompt] =
    useState<RoadRageCounterPromptState | null>(null);
  const roadRageGuardChaseUntilRef = useRef<number>(0);
  const roadRageLocalSteerRef = useRef<{ dx: number; dz: number; sprinting?: boolean } | null>(
    null
  );
  const wasRoadRageCarMovingRef = useRef<boolean>(false);
  const prevRoadRageRiderIdRef = useRef<number | null>(null);
  const hijackCamSavedRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);
  const [isNearOcean, setIsNearOcean] = useState(false);
  const islandBoundsRef = useRef<{ centerX: number; centerZ: number; w: number; d: number }>({
    centerX: 9.0,
    centerZ: 0,
    w: 112,
    d: 76,
  });
  const [fishingPhase, setFishingPhase] = useState<'idle' | 'waiting' | 'bite' | 'reeling'>('idle');
  const [fishingResult, setFishingResult] = useState<{
    caught: FishingCatch;
    coinsEarned: number;
    dailyRewardCount: number;
    dailyRewardLimit: number;
    quotaReached?: boolean;
    guestMode?: boolean;
  } | null>(null);
  const [legendaryFlash, setLegendaryFlash] = useState(false);
  const [radialMenu, setRadialMenu] = useState<{ x: number; y: number; options: SpectatorActivity[] } | null>(null);
  const [guardPrankMenu, setGuardPrankMenu] = useState<{ x: number; y: number; options: GuardPrank[] } | null>(null);
  const [prankingGuard, setPrankingGuard] = useState(false);
  const [pairedActivities, setPairedActivities] = useState<Record<number, { animType: string; label: string }>>({});

  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [signInUsername, setSignInUsername] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const signingInRef = useRef(false);
  const [signInError, setSignInError] = useState('');

  const walkingSpectatorIdRef = useRef<number | null>(null);
  const isNearGuardRef = useRef<boolean>(false);
  const isNearCafeRef = useRef<boolean>(false);
  const isNearFoodStallRef = useRef<boolean>(false);
  const isNearQuestBoardRef = useRef<boolean>(false);
  const isNearFortuneRef = useRef<boolean>(false);
  const isNearOnsenRef = useRef<boolean>(false);
  const myOnsenSeatIdRef = useRef<string | null>(null);
  const onsenSoakersRef = useRef<
    Map<
      number,
      {
        seatId: string;
        tier: OnsenPoolTier;
        x: number;
        z: number;
        facingY: number;
        enteredAt: number;
        splashedUntil?: number;
      }
    >
  >(new Map());
  const onsenCtrlRef = useRef<IslandOnsenController | null>(null);
  const onsenMetaRef = useRef<{ center: { x: number; z: number }; rotY: number; isRingRoad: boolean }>({
    center: { x: -33.0, z: -37.5 },
    rotY: 0.1,
    isRingRoad: true,
  });
  const activeBathBombRef = useRef<OnsenBathBombState>({
    formulaId: 'default',
    actorUserId: null,
    actorName: '',
    actorEmoji: '♨️',
    expiresAtMs: 0,
  });
  const onsenCapCursorRef = useRef<number>(0);
  const onsenSoakReadyChimedRef = useRef<boolean>(false);
  const [islandHouses, setIslandHouses] = useState<PublicIslandHouse[]>([]);
  const [isHouseModalOpen, setIsHouseModalOpen] = useState<boolean>(false);
  const [viewingHouseOwnerId, setViewingHouseOwnerId] = useState<number | null>(null);
  const [selectedHousePlotIndex, setSelectedHousePlotIndex] = useState<number | null>(null);
  const [nearbyHouse, setNearbyHouse] = useState<NearbyVillageTarget | null>(null);
  const nearbyHouseKeyRef = useRef<string>('');
  const minimapSceneRef = useRef<{
    bounds: MinimapWorldBounds;
    walkBounds: WalkBounds;
    trackRect: { minX: number; maxX: number; minZ: number; maxZ: number };
    landmarks: MinimapLandmarkMarker[];
    houses: MinimapHouseMarker[];
    getObstacles: () => IslandObstacle[];
    sampleGroundY: (wx: number, wz: number) => number;
  } | null>(null);
  const isNearOceanRef = useRef<boolean>(false);
  const oceanDirRef = useRef<{ dx: number; dz: number }>({ dx: 0, dz: 1 });
  const fishingPhaseRef = useRef<'idle' | 'waiting' | 'bite' | 'reeling'>('idle');
  const fishingFxRef = useRef<{
    rarity: FishingRarity;
    caughtId?: string;
    startedAt: number;
    durationMs: number;
    bobberX: number;
    bobberZ: number;
  } | null>(null);
  const fishingBobberPosRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const fishingNibbleUntilRef = useRef<number>(0);
  const fishingTimersRef = useRef<{
    nibbleTimer?: ReturnType<typeof setTimeout>;
    biteTimer?: ReturnType<typeof setTimeout>;
    missTimer?: ReturnType<typeof setTimeout>;
  }>({});
  const guardPrankFxRef = useRef<{
    prank: GuardPrank;
    actorName: string;
    startedAt: number;
    durationMs: number;
  } | null>(null);
  const guardRageRef = useRef<number>(0);
  const guardLastRageThrowRef = useRef<number>(0);
  const isEditingQuickStatusRef = useRef<boolean>(false);
  const keysPressedRef = useRef<Record<string, boolean>>({});
  const walkTargetRef = useRef<THREE.Vector3 | null>(null);

  const pendingDeliveryRef = useRef<{
    targetId: number;
    kind: 'cheer' | 'tempt';
    label: string;
    startTime: number;
    addedToPile?: boolean;
  } | null>(null);

  const [bkkWeather, setBkkWeather] = useState<HokkaidoWeatherSnapshot | null>(null);
  const bkkWeatherRef = useRef<HokkaidoWeatherSnapshot | null>(null);

  const [toastQueue, setToastQueue] = useState<ToastEntry[]>([]);
  const toastSeqRef = useRef<number>(1);
  const toastTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>[]>>(new Map());

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const css3dRef = useRef<HTMLDivElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const stageLiveCss3dCtrlRef = useRef<StageLiveCss3dController | null>(null);
  const [liveDisplayMode, setLiveDisplayMode] = useState<YoutubeLiveDisplayMode>('stage3d');
  const [liveMuted, setLiveMuted] = useState<boolean>(true);
  const [activeLiveSlot, setActiveLiveSlot] = useState<number>(0);
  const [liveStreamModeOverride, setLiveStreamModeOverride] =
    useState<StageLiveStreamMode | null>(null);
  const liveResumeBgmTrackRef = useRef<BgmTrack | null>(null);
  const lastLiveScreensSigRef = useRef<string>('');
  const lastLiveTapNonceRef = useRef<number>(0);
  const headerRef = useRef<HTMLElement | null>(null);
  const headerRowRef = useRef<HTMLDivElement | null>(null);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const statusSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraCtrlRef = useRef<CameraController | null>(null);
  const defaultIslandCamMode: CameraMode = 'follow';
  const defaultIslandCamPreset: CameraStylePreset = 'street_walk';
  const cameraModeRef = useRef<CameraMode>(defaultIslandCamMode);
  const cameraPresetRef = useRef<CameraStylePreset>(defaultIslandCamPreset);
  const [cameraModeUi, setCameraModeUi] = useState<CameraMode>(defaultIslandCamMode);
  const cameraTargetPosRef = useRef<THREE.Vector3 | null>(null);
  const cameraLookAtRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 1.2, 0));
  const charMeshesRef = useRef<any[]>([]);
  const charMeshMapRef = useRef<Map<number, any>>(new Map());
  const leaderIdRef = useRef<number | null>(null);
  const loserIdRef = useRef<number | null>(null);
  const savedSpectatorPosRef = useRef<
    Record<
      number,
      {
        x: number;
        y: number;
        z: number;
        rotY: number;
        onsenSeatId?: string | null;
        onsenTier?: OnsenPoolTier | null;
      }
    >
  >({});
  const spectatorPosDirtyRef = useRef<boolean>(false);
  const spectatorPosSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentUserIdRef = useRef<number | null>(null);
  const lastDbSyncedPoseRef = useRef<PlayerSavedPose | null>(null);
  const restoredDbPoseForUidRef = useRef<number | null>(null);
  const dbSavedPosUserIdsRef = useRef<Set<number>>(new Set());
  const lastAppliedRemoteDbPoseKeyRef = useRef<Record<number, string>>({});
  const remoteLiveEventAtRef = useRef<Record<number, number>>({});
  const savedCameraPosRef = useRef<THREE.Vector3 | null>(null);
  const arenaSyncRef = useRef<ArenaRealtimeSync | null>(null);
  const isAnyGameOpenRef = useRef<boolean>(false);
  const islandHousesRef = useRef<PublicIslandHouse[]>(islandHouses);
  islandHousesRef.current = islandHouses;
  const pairedActivitiesRef = useRef<Record<number, { animType: string; label: string }>>(pairedActivities);
  pairedActivitiesRef.current = pairedActivities;
  const playersRef = useRef<Player[]>([]);
  const fetchArenaDataRef = useRef<(opts?: { force?: boolean; viewerId?: number | null }) => Promise<void>>(
    async () => { }
  );
  const lastDataSignatureRef = useRef<string>('');
  const weightsEtagRef = useRef<{ viewerId: number; etag: string } | null>(null);
  const lastArenaFetchAtRef = useRef<number>(0);
  const clientInstanceIdRef = useRef<string>(getTabInstanceId());
  const lastSessionKickAtRef = useRef<number>(0);
  const pendingSessionKickRef = useRef<{ userId: number; sessionToken: string } | null>(null);
  const handleForceSessionKickRef = useRef<
    (reason: string, opts?: { preserveLocalStorage?: boolean }) => void
  >(() => { });
  const islandInterpolatorRef = useRef<IslandEntityInterpolator>(
    new IslandEntityInterpolator(ISLAND_MOVE_BROADCAST_INTERVAL_MS)
  );
  const lastMoveDirRef = useRef<{ dx: number; dz: number }>({ dx: 0, dz: 0 });
  const remoteFishingStateRef = useRef<
    Record<number, { phase: 'idle' | 'waiting' | 'bite' | 'reeling'; dx: number; dz: number; updatedAt: number }>
  >({});
  const remoteBusyStatusRef = useRef<Record<number, { label: string; updatedAt: number }>>({});
  const myBusyLabelRef = useRef<string>('');
  const lastRubBroadcastRef = useRef<Record<number, number>>({});
  const lastMoveBroadcastAtRef = useRef<number>(0);
  const lastLocalEjectAtRef = useRef<number>(0);
  const wasWalkingRef = useRef<boolean>(false);
  const persistPlayerPoseToDb = useCallback(
    (
      uid: number,
      rawPose: PlayerSavedPose,
      opts?: { keepalive?: boolean; force?: boolean }
    ): boolean => {
      if (!uid || uid <= 0 || currentUserIdRef.current !== uid) return false;
      if (!getActiveTabSessionToken()) return false;
      const cleanPose = sanitizePlayerPoseInput(rawPose);
      if (!cleanPose) return false;
      if (!opts?.force && !isPoseSignificantlyDifferent(lastDbSyncedPoseRef.current, cleanPose)) {
        return false;
      }
      lastDbSyncedPoseRef.current = cleanPose;
      const bodyStr = JSON.stringify({
        userId: uid,
        isSelf: true,
        positionOnly: true,
        x: cleanPose.x,
        z: cleanPose.z,
        rotY: cleanPose.rotY,
        onsenSeatId: cleanPose.onsenSeatId,
        onsenTier: cleanPose.onsenTier,
      });
      if (opts?.keepalive) {
        try {
          void fetch('/api/users', {
            method: 'PATCH',
            keepalive: true,
            headers: buildSessionHeaders({ 'Content-Type': 'application/json' }),
            body: bodyStr,
          }).catch(() => {
            // ignore unload network abort
          });
        } catch {
          // ignore
        }
        return true;
      }
      void sessionFetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
      }).catch(() => {
        // non-fatal; next stop or pagehide will retry
      });
      return true;
    },
    []
  );

  const persistLastSeenPresenceToDb = useCallback(
    (uid: number | null | undefined, opts?: { keepalive?: boolean }) => {
      if (!uid || uid <= 0 || currentUserIdRef.current !== uid) return;
      if (!getActiveTabSessionToken()) return;
      const bodyStr = JSON.stringify({
        userId: uid,
        isSelf: true,
        presenceOnly: true,
      });
      if (opts?.keepalive) {
        try {
          void fetch('/api/users', {
            method: 'PATCH',
            keepalive: true,
            headers: buildSessionHeaders({ 'Content-Type': 'application/json' }),
            body: bodyStr,
          }).catch(() => {
            // ignore unload network abort
          });
        } catch {
          // ignore
        }
        return;
      }
      void sessionFetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
      }).catch(() => {
        // non-fatal
      });
    },
    []
  );

  const buildActivePlayerCurrentPose = useCallback((uid: number): PlayerSavedPose | null => {
    const soak = onsenSoakersRef.current.get(uid);
    if (soak) {
      return sanitizePlayerPoseInput({
        x: soak.x,
        z: soak.z,
        rotY: soak.facingY,
        onsenSeatId: soak.seatId,
        onsenTier: soak.tier,
      });
    }
    const mesh = charMeshMapRef.current.get(uid);
    if (mesh?.rootGroup?.position) {
      return sanitizePlayerPoseInput({
        x: mesh.rootGroup.position.x,
        z: mesh.rootGroup.position.z,
        rotY: mesh.rootGroup.rotation?.y ?? 0,
        onsenSeatId: null,
        onsenTier: null,
      });
    }
    const cached = savedSpectatorPosRef.current[uid];
    if (cached) {
      return sanitizePlayerPoseInput({
        x: cached.x,
        z: cached.z,
        rotY: cached.rotY,
        onsenSeatId: cached.onsenSeatId ?? null,
        onsenTier: cached.onsenTier ?? null,
      });
    }
    return null;
  }, []);

  const flushSavedSpectatorPositions = useCallback(
    (
      force = false,
      opts?: { keepalive?: boolean; syncDb?: boolean; forceDb?: boolean }
    ): boolean => {
      if (spectatorPosSaveTimerRef.current) {
        clearTimeout(spectatorPosSaveTimerRef.current);
        spectatorPosSaveTimerRef.current = null;
      }
      if (!force && !spectatorPosDirtyRef.current) return false;
      spectatorPosDirtyRef.current = false;
      const activeId = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
      if (activeId === null || activeId <= 0) return false;
      const livePose = buildActivePlayerCurrentPose(activeId);
      if (!livePose) return false;

      const prevY = savedSpectatorPosRef.current[activeId]?.y ?? 0.2;
      savedSpectatorPosRef.current[activeId] = {
        x: livePose.x,
        y: prevY,
        z: livePose.z,
        rotY: livePose.rotY,
        onsenSeatId: livePose.onsenSeatId,
        onsenTier: livePose.onsenTier,
      };
      try {
        localStorage.setItem(
          'waist_spectator_positions_v3',
          JSON.stringify({ [activeId]: savedSpectatorPosRef.current[activeId] })
        );
      } catch {
        // ignore storage quota errors
      }
      if (opts?.syncDb !== false) {
        return persistPlayerPoseToDb(activeId, livePose, {
          keepalive: opts?.keepalive,
          force: opts?.forceDb,
        });
      }
      return false;
    },
    [buildActivePlayerCurrentPose, persistPlayerPoseToDb]
  );

  const applyRestoredPoseForUser = useCallback(
    (
      uid: number,
      pose: PlayerSavedPose,
      opts: { isSelf: boolean; broadcastLive?: boolean }
    ): boolean => {
      const cleanPose = sanitizePlayerPoseInput(pose);
      if (!cleanPose) return false;

      const meta = onsenMetaRef.current;
      let onsenChanged = false;
      const resolvedSeat = cleanPose.onsenSeatId
        ? resolveOnsenSeatById(cleanPose.onsenSeatId)
        : null;

      dbSavedPosUserIdsRef.current.add(uid);

      if (resolvedSeat) {
        const clamped = clampOnsenWadePosition({
          worldX: cleanPose.x,
          worldZ: cleanPose.z,
          tier: cleanPose.onsenTier ?? resolvedSeat.tier,
          onsenCenter: meta.center,
          onsenRotY: meta.rotY,
          isRingRoad: meta.isRingRoad,
        });
        const prevSoak = onsenSoakersRef.current.get(uid);
        if (!prevSoak || prevSoak.seatId !== resolvedSeat.id || prevSoak.tier !== clamped.tier) {
          onsenChanged = true;
        }
        onsenSoakersRef.current.set(uid, {
          seatId: resolvedSeat.id,
          tier: clamped.tier,
          x: clamped.x,
          z: clamped.z,
          facingY: cleanPose.rotY,
          enteredAt: prevSoak?.enteredAt ?? Date.now(),
          splashedUntil: 0,
        });
        savedSpectatorPosRef.current[uid] = {
          x: clamped.x,
          y: clamped.waterSurfaceY,
          z: clamped.z,
          rotY: cleanPose.rotY,
          onsenSeatId: resolvedSeat.id,
          onsenTier: clamped.tier,
        };
        if (opts.isSelf) {
          lastDbSyncedPoseRef.current = {
            x: clamped.x,
            z: clamped.z,
            rotY: cleanPose.rotY,
            onsenSeatId: resolvedSeat.id,
            onsenTier: clamped.tier,
          };
          if (myOnsenSeatIdRef.current !== resolvedSeat.id) {
            myOnsenSeatIdRef.current = resolvedSeat.id;
            setMyOnsenSeatId(resolvedSeat.id);
          }
          if (!prevSoak) {
            setOnsenSoakElapsedSec(0);
            onsenSoakReadyChimedRef.current = false;
          }
          try {
            localStorage.setItem(
              'waist_spectator_positions_v3',
              JSON.stringify({ [uid]: savedSpectatorPosRef.current[uid] })
            );
          } catch {
            // ignore
          }
          if (opts.broadcastLive && arenaSyncRef.current?.isSubscribed()) {
            const me = playersRef.current.find((pl) => pl.id === uid);
            arenaSyncRef.current.broadcast('onsen_soak', {
              userId: uid,
              seatId: resolvedSeat.id,
              tier: clamped.tier,
              x: Number(clamped.x.toFixed(2)),
              z: Number(clamped.z.toFixed(2)),
              facingY: Number(cleanPose.rotY.toFixed(2)),
              userName: me?.name || 'ผู้กล้า',
              userEmoji: me?.emoji || '♨️',
            });
            arenaSyncRef.current.broadcast('move', {
              d: encodeCompactIslandMove({
                userId: uid,
                x: clamped.x,
                z: clamped.z,
                vx: 0,
                vz: 0,
                rotY: cleanPose.rotY,
                isWalking: false,
              }),
            });
          }
        }
        return onsenChanged;
      }

      // Dry island pose
      if (onsenSoakersRef.current.delete(uid)) {
        onsenChanged = true;
      }
      if (opts.isSelf && myOnsenSeatIdRef.current !== null) {
        myOnsenSeatIdRef.current = null;
        setMyOnsenSeatId(null);
      }

      let safeX = cleanPose.x;
      let safeZ = cleanPose.z;
      let safeY = 0.2;
      const snap = minimapSceneRef.current;
      if (snap) {
        const safe = projectWalkTargetOutsideObstacles(
          safeX,
          safeZ,
          0.62,
          snap.walkBounds,
          snap.getObstacles()
        );
        safeX = safe.x;
        safeZ = safe.z;
        safeY = snap.sampleGroundY(safe.x, safe.z);
      }

      savedSpectatorPosRef.current[uid] = {
        x: safeX,
        y: safeY,
        z: safeZ,
        rotY: cleanPose.rotY,
        onsenSeatId: null,
        onsenTier: null,
      };
      const mesh = charMeshMapRef.current.get(uid);
      if (mesh?.rootGroup) {
        mesh.rootGroup.position.set(safeX, safeY, safeZ);
        mesh.targetPos?.set(safeX, safeY, safeZ);
        mesh.rootGroup.rotation.y = cleanPose.rotY;
      }
      if (opts.isSelf) {
        lastDbSyncedPoseRef.current = {
          x: safeX,
          z: safeZ,
          rotY: cleanPose.rotY,
          onsenSeatId: null,
          onsenTier: null,
        };
        try {
          localStorage.setItem(
            'waist_spectator_positions_v3',
            JSON.stringify({ [uid]: savedSpectatorPosRef.current[uid] })
          );
        } catch {
          // ignore
        }
        if (opts.broadcastLive && arenaSyncRef.current?.isSubscribed()) {
          arenaSyncRef.current.broadcast('move', {
            d: encodeCompactIslandMove({
              userId: uid,
              x: safeX,
              z: safeZ,
              vx: 0,
              vz: 0,
              rotY: cleanPose.rotY,
              isWalking: false,
            }),
          });
        }
      }
      return onsenChanged;
    },
    []
  );
  const pauseArenaRenderRef = useRef<boolean>(false);
  const arenaContextLostRef = useRef<boolean>(false);
  const [arenaWebglRecoveryKey, setArenaWebglRecoveryKey] = useState<number>(0);
  const claimingCoinRef = useRef<boolean>(false);
  const claimBeachCoinRef = useRef<(slotId: number, spawnToken: string) => Promise<void>>(async () => { });
  const lunchCoinsRef = useRef<Array<{ slotId: number; spawnToken: string; x: number; z: number }>>([]);
  const claimedTokensRef = useRef<Set<string>>(new Set());
  const [isLunchRush, setIsLunchRush] = useState<boolean>(false);
  const autoCheckinTriedRef = useRef<Set<number>>(new Set());
  const [qualityMode, setQualityMode] = useState<QualityMode>('auto');
  const [hokkaidoTimeJst, setHokkaidoTimeJst] = useState<string>('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const { isTouchDevice } = useTouchDevice();
  const [virtualGamepadOverride, setVirtualGamepadOverride] = useState<boolean | null>(null);
  const showTouchGamepad = virtualGamepadOverride !== null ? virtualGamepadOverride : isTouchDevice;
  const realtimeSubscribedRef = useRef<boolean>(false);

  useEffect(() => {
    setQualityMode(loadQualityMode());
    try {
      const savedPad = localStorage.getItem('waist_virtual_gamepad_override');
      if (savedPad === 'on') setVirtualGamepadOverride(true);
      else if (savedPad === 'off') setVirtualGamepadOverride(false);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleToggleVirtualGamepad = useCallback(() => {
    setVirtualGamepadOverride((prev) => {
      const currentEffective = prev !== null ? prev : isTouchDevice;
      const next = !currentEffective;
      try {
        localStorage.setItem('waist_virtual_gamepad_override', next ? 'on' : 'off');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [isTouchDevice]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncHeaderVar = () => {
      const rowH = headerRowRef.current?.getBoundingClientRect().height;
      const fallbackH = window.innerWidth >= 768 ? 56 : 48;
      const resolvedH = rowH && rowH > 20 ? Math.round(rowH) : fallbackH;
      document.documentElement.style.setProperty('--header-h', `${resolvedH}px`);
    };
    syncHeaderVar();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && headerRowRef.current) {
      ro = new ResizeObserver(syncHeaderVar);
      ro.observe(headerRowRef.current);
    }
    window.addEventListener('resize', syncHeaderVar);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncHeaderVar);
    };
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setIsMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileMenuOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileMenuOpen]);

  const handleChangeQualityMode = useCallback((next: QualityMode) => {
    setQualityMode(next);
    saveQualityMode(next);
  }, []);

  const [isFeedbackOpen, setIsFeedbackOpen] = useState<boolean>(false);
  const [feedbackTab, setFeedbackTab] = useState<'submit' | 'board'>('submit');
  const [feedbackCategory, setFeedbackCategory] = useState<'bug' | 'idea' | 'cosmetic'>('bug');
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [feedbackError, setFeedbackError] = useState<string>('');
  const [submittingFeedback, setSubmittingFeedback] = useState<boolean>(false);
  const [loadingFeedback, setLoadingFeedback] = useState<boolean>(false);
  const [feedbackItems, setFeedbackItems] = useState<
    Array<{
      id: number;
      userId: number | null;
      userName: string;
      userEmoji: string;
      category: string;
      message: string;
      deviceInfo: string;
      status: 'open' | 'resolved';
      createdAt: string;
    }>
  >([]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const IDLE_CHECK_MS = 60_000;
    const ACTIVE_POLL_MS = 3_800;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      timer = setTimeout(syncLunchCoins, delayMs);
    };

    const syncLunchCoins = async () => {
      if (cancelled) return;
      const inWindow = isWithinBangkokLunchPollWindow();
      if (!inWindow) {
        lunchCoinsRef.current = [];
        setIsLunchRush((prev) => (prev ? false : prev));
        scheduleNext(IDLE_CHECK_MS);
        return;
      }

      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        try {
          const res = await fetch('/api/rewards', { cache: 'no-store' });
          if (res.ok && !cancelled) {
            const d = await res.json();
            setIsLunchRush(Boolean(d.isLunchRush));
            lunchCoinsRef.current = Array.isArray(d.coins) ? d.coins : [];
          }
        } catch {
          // ignore transient poll error
        }
      }

      scheduleNext(ACTIVE_POLL_MS);
    };

    // เช็คเวลาไทย (Asia/Bangkok) ก่อน: นอกช่วง จ.–ศ. 11:58–13:02 น. ห้ามยิง /api/rewards และรอเช็คเวลาทุก 60 วิ
    if (isWithinBangkokLunchPollWindow()) {
      scheduleNext(ACTIVE_POLL_MS);
    } else {
      lunchCoinsRef.current = [];
      setIsLunchRush(false);
      scheduleNext(IDLE_CHECK_MS);
    }

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  // Announce presence immediately when signing in or switching between Walking and Overview mode
  useEffect(() => {
    const sync = arenaSyncRef.current;
    if (!sync) return;
    const myWalkId = walkingSpectatorId;
    const myUserId = currentUserId && currentUserId > 0 ? currentUserId : null;
    if (myWalkId === null && myUserId === null) return;

    const worldTag: 'cloud' | 'island' =
      activeFestivalSceneCtrlRef.current?.replacesIslandWorld ? 'cloud' : 'island';
    const myMesh = myWalkId !== null ? charMeshMapRef.current.get(myWalkId) : null;
    const reply: IslandHelloReplyPacket =
      myWalkId !== null && myMesh
        ? {
            w: worldTag,
            m: encodeCompactIslandMove({
              userId: myWalkId,
              x: myMesh.rootGroup.position.x,
              z: myMesh.rootGroup.position.z,
              vx: 0,
              vz: 0,
              rotY: myMesh.rootGroup.rotation.y,
              isWalking: false,
            }),
            a: [String(myMesh.workoutType || 'cheer'), String(myMesh.activityLabel || '')],
          }
        : {
            u: myUserId ?? myWalkId ?? undefined,
            w: worldTag,
          };
    if (myBusyLabelRef.current && myUserId) {
      reply.b = myBusyLabelRef.current;
    }
    if (myOnsenSeatIdRef.current) {
      reply.o = myOnsenSeatIdRef.current;
    }
    const myFest = activeFestivalSceneCtrlRef.current?.getHelloReplyPayload?.();
    if (myFest) {
      reply.fest = myFest;
    }
    sync.broadcast('hello_reply', reply as Record<string, unknown>);
  }, [currentUserId, walkingSpectatorId]);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  useEffect(() => {
    const timersMap = toastTimersRef.current;
    return () => {
      timersMap.forEach((list) => list.forEach((id) => clearTimeout(id)));
      timersMap.clear();
    };
  }, []);

  const showToast = useCallback((emoji: string, title: string, text: string) => {
    const id = toastSeqRef.current++;
    const nextEntry: ToastEntry = {
      id,
      emoji,
      title,
      text,
      kind: inferToastKind(emoji, title),
      exiting: false,
    };

    setToastQueue((prev) => {
      const trimmed = prev.filter((t) => !t.exiting);
      const nextList = [...trimmed.slice(-1), nextEntry];
      return nextList;
    });

    const fadeTimer = setTimeout(() => {
      setToastQueue((prev) =>
        prev.map((item) => (item.id === id ? { ...item, exiting: true } : item))
      );
    }, 3650);

    const removeTimer = setTimeout(() => {
      setToastQueue((prev) => prev.filter((item) => item.id !== id));
      toastTimersRef.current.delete(id);
    }, 4000);

    toastTimersRef.current.set(id, [fadeTimer, removeTimer]);
  }, []);

  const fetchArenaData = useCallback(
    async (opts?: { force?: boolean; viewerId?: number | null }) => {
      if (!playersLoadedSuccessfullyRef.current) {
        setPlayersLoadState('loading');
      }
      lastArenaFetchAtRef.current = Date.now();
      try {
        const activeViewerId =
          opts?.viewerId !== undefined
            ? Number(opts.viewerId || 0)
            : Number(currentUserIdRef.current || 0);
        const query = activeViewerId > 0 ? `?viewerId=${activeViewerId}` : '';
        const requestHeaders: Record<string, string> = {};
        if (
          playersLoadedSuccessfullyRef.current &&
          !opts?.force &&
          weightsEtagRef.current &&
          weightsEtagRef.current.viewerId === activeViewerId
        ) {
          requestHeaders['If-None-Match'] = weightsEtagRef.current.etag;
        }
        const res = await sessionFetch(`/api/weights${query}`, {
          cache: 'no-store',
          headers: requestHeaders,
        });
        if (res.status === 304) {
          const nextEtag = res.headers.get('etag');
          if (nextEtag) {
            weightsEtagRef.current = { viewerId: activeViewerId, etag: nextEtag };
          }
          return;
        }
        const text = await res.text();
        const data = text ? JSON.parse(text) : {};
        if (!res.ok) {
          console.error('Failed to fetch /api/weights:', data?.error || res.statusText);
          if (!playersLoadedSuccessfullyRef.current) {
            setPlayersLoadState('error');
          }
          return;
        }

        if (typeof data.migratedSessionToken === 'string' && data.migratedSessionToken) {
          updateTabSessionToken(data.migratedSessionToken);
        }
        let wasSessionKicked = false;
        if (activeViewerId > 0 && data.viewerSessionValid === false) {
          wasSessionKicked = true;
          weightsEtagRef.current = null;
          handleForceSessionKickRef.current(
            'มีการเข้าสู่ระบบตัวละครนี้จากเครื่องหรือแท็บอื่น เครื่องเดิมจึงถูกออกจากระบบอัตโนมัติ'
          );
        } else {
          const nextEtag = res.headers.get('etag');
          if (nextEtag) {
            weightsEtagRef.current = { viewerId: activeViewerId, etag: nextEtag };
          }
        }

        if (!Array.isArray(data.participants)) {
          if (!playersLoadedSuccessfullyRef.current) {
            setPlayersLoadState('error');
          }
          return;
        }

        playersLoadedSuccessfullyRef.current = true;
        setPlayersLoadState('loaded');

        const nextParticipants: Player[] = data.participants;
        if (data.lunchRush) {
          setIsLunchRush(Boolean(data.lunchRush.isLunchRush));
          lunchCoinsRef.current = Array.isArray(data.lunchRush.coins) ? data.lunchRush.coins : [];
        }

        // Apply DB-saved character positions & Onsen soaking states:
        // - For self: DB is Single Source of Truth once per login session (overrides stale per-origin localStorage)
        // - For offline friends: show their real last DB-saved spot / Onsen state without fighting live Realtime peers
        {
          const activeSelfUid = wasSessionKicked ? 0 : activeViewerId;
          const nowEpochMs = Date.now();
          let anyOnsenSoakerChanged = false;

          for (let i = 0; i < nextParticipants.length; i++) {
            const p = nextParticipants[i];
            if (!p.savedPose) continue;
            const isSelfPlayer = activeSelfUid > 0 && p.id === activeSelfUid;
            if (isSelfPlayer) {
              if (restoredDbPoseForUidRef.current !== p.id) {
                restoredDbPoseForUidRef.current = p.id;
                const changed = applyRestoredPoseForUser(p.id, p.savedPose, {
                  isSelf: true,
                  broadcastLive: charMeshMapRef.current.has(p.id),
                });
                if (changed) anyOnsenSoakerChanged = true;
              }
            } else {
              const lastLiveAt = remoteLiveEventAtRef.current[p.id] ?? 0;
              if (nowEpochMs - lastLiveAt < 60_000) continue;
              const poseKey = serializePlayerPoseKey(p.savedPose);
              if (
                lastAppliedRemoteDbPoseKeyRef.current[p.id] === poseKey &&
                dbSavedPosUserIdsRef.current.has(p.id)
              ) {
                continue;
              }
              lastAppliedRemoteDbPoseKeyRef.current[p.id] = poseKey;
              const changed = applyRestoredPoseForUser(p.id, p.savedPose, {
                isSelf: false,
                broadcastLive: false,
              });
              if (changed) anyOnsenSoakerChanged = true;
            }
          }

          if (anyOnsenSoakerChanged) {
            setOnsenSoakerVersion((v) => v + 1);
          }
        }

        // ซิงก์ข้อความ Speech Bubble บนหัวแบบสดๆ ใน DOM ทันที แม้ยังไม่ต้องสร้างฉาก 3D ใหม่
        nextParticipants.forEach((p) => {
          const meshEntry = charMeshMapRef.current.get(p.id);
          const bubbleEl = (meshEntry?.speechBubbleEl ??
            meshEntry?.tagEl?.querySelector('[data-speech-bubble]')) as HTMLElement | null;
          if (bubbleEl && p.id !== walkingSpectatorIdRef.current) {
            const trimmed = (p.statusText || '').trim();
            if (meshEntry && meshEntry.lastStatusText === trimmed) return;
            if (meshEntry) meshEntry.lastStatusText = trimmed;
            if (trimmed) {
              bubbleEl.textContent = `💬 ${trimmed}`;
              bubbleEl.classList.remove('hidden');
            } else {
              bubbleEl.textContent = '';
              bubbleEl.classList.add('hidden');
            }
          }
        });

        // สร้างลายเซ็นข้อมูล (Data Signature) เพื่อตรวจว่ามีอะไรเปลี่ยนจริงหรือไม่ ป้องกันการกระพริบตอน Polling
        const fullSig = JSON.stringify({
          viewerId: wasSessionKicked ? 0 : activeViewerId,
          participants: nextParticipants.map((p) => [
            p.id,
            p.name,
            p.emoji,
            p.colorHex,
            p.bandColor,
            p.accessory,
            p.role,
            p.isRoaming,
            p.workoutType,
            p.petType,
            p.statusText,
            p.goalType,
            p.startVal,
            p.currentVal,
            p.targetVal,
            p.stepCount,
            p.stepTarget,
            p.stepProgressPct,
            p.todaySyncedSteps,
            p.sideGoalProgressPct,
            p.progressPct,
            p.bmiBellyScale,
            p.heightCm,
            p.gender,
            p.points,
            p.gachaTickets,
            p.checkedInToday,
            p.beachCoinsToday,
            p.species,
            p.breed,
            p.themeId,
            p.equipHat,
            p.equipFace,
            p.equipArmor,
            p.equipWeapon,
            p.equipWings,
            p.equipAura,
            p.equipPetGear,
            p.equipMount,
            p.equipMarker,
            JSON.stringify(p.propColors || {}),
            p.cheerCount,
            p.temptCount,
            p.taunt,
            (p.unlockedItems || []).length,
          ]),
        });

        if (!opts?.force && !wasSessionKicked && fullSig === lastDataSignatureRef.current) {
          return;
        }
        lastDataSignatureRef.current = fullSig;

        if (data.participants) {
          try {
            const savedPosStr = localStorage.getItem('waist_spectator_positions_v3');
            if (savedPosStr) {
              const parsedPos = JSON.parse(savedPosStr);
              // Merge โดยไม่ทับพิกัดสดของผู้เล่นอื่นที่เพิ่งเดินผ่าน Realtime
              savedSpectatorPosRef.current = {
                ...parsedPos,
                ...savedSpectatorPosRef.current,
              };
            }
            const savedPairStr = localStorage.getItem(`waist_paired_activities_${getBangkok7AmDayKey()}`);
            if (savedPairStr) {
              setPairedActivities((prev) => ({ ...JSON.parse(savedPairStr), ...prev }));
            }
          } catch {
            // ignore invalid storage
          }

          setPlayers(nextParticipants);

          const myActiveUid = currentUserIdRef.current;
          if (myActiveUid && myActiveUid > 0) {
            const me = nextParticipants.find((p) => p.id === myActiveUid);
            if (!me) {
              clearTabSession();
              currentUserIdRef.current = null;
              setCurrentUserId(null);
              setWalkingSpectatorId(null);
            } else if (walkingSpectatorIdRef.current !== me.id) {
              setWalkingSpectatorId(me.id);
            }
          }
          const comps = nextParticipants.filter((p) => p.role !== 'spectator');
          if (comps.length > 0) {
            setSelectedPlayerId((prev) => (comps.some((p) => p.id === prev) ? prev : comps[0].id));
            setBoardTargetId((prev) => (comps.some((p) => p.id === prev) ? prev : comps[0].id));
          }
        }
        if (data.activeSeason) {
          setActiveSeason({
            id: Number(data.activeSeason.id),
            name: String(data.activeSeason.name || ''),
            endDate: String(data.activeSeason.endDate || ''),
            stepTarget: Math.max(1000, Number(data.activeSeason.stepTarget || 300000)),
            monthKey: String(data.activeSeason.monthKey || ''),
          });
        }
        if (data.feed && Array.isArray(data.feed) && data.feed.length > 0) {
          setRoastFeed(data.feed);
        }
      } catch (e) {
        console.error(e);
        if (!playersLoadedSuccessfullyRef.current) {
          setPlayersLoadState('error');
        }
      } finally {
        setPlayersLoadedOnce(true);
      }
    },
    [applyRestoredPoseForUser]
  );

  // Safety fallback: never stay stuck on loading screen if network is extremely slow
  useEffect(() => {
    const t = setTimeout(() => {
      setPlayersLoadedOnce(true);
      setInitialArenaReady(true);
    }, 5500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    fetchArenaDataRef.current = fetchArenaData;
  }, [fetchArenaData]);

  const broadcastRealtimeEvent = useCallback((event: string, payload: Record<string, any>) => {
    arenaSyncRef.current?.broadcast(event, payload);
  }, []);

  const festival = useActiveFestival({
    currentUserId,
    walkingSpectatorId,
    isMusicOn,
    setIsMusicOn,
    getPlayerIdentity: () => {
      const activeId = walkingSpectatorIdRef.current ?? currentUserId;
      const me = playersRef.current.find((pl) => pl.id === activeId);
      return {
        id: me?.id ?? currentUserId,
        name: me?.name || 'นักเดินทางริมหาด',
        emoji: me?.emoji || '🪷',
        colorHex: me?.colorHex || '#F472B6',
        bandColor: me?.bandColor || '#FFE600',
        species: me?.species || 'bunny',
      };
    },
    prepareShoreLaunchOrigin: () => {
      const activeId = walkingSpectatorIdRef.current ?? currentUserId;
      const walkerMesh =
        activeId !== null ? charMeshMapRef.current.get(activeId) ?? null : null;
      const od = oceanDirRef.current;
      const ib = islandBoundsRef.current;
      let startX: number | null = null;
      let startZ: number | null = null;
      if (walkerMesh) {
        walkerMesh.rootGroup.rotation.y = Math.atan2(-od.dz, od.dx);
        startX = Number((walkerMesh.rootGroup.position.x + od.dx * 2.85).toFixed(2));
        startZ = Number((walkerMesh.rootGroup.position.z + od.dz * 2.85).toFixed(2));
      }
      return {
        startX,
        startZ,
        islandCenterX: ib.centerX,
        islandW: ib.w,
        islandD: ib.d,
      };
    },
    focusWorldCamera: ({ lookAtX, lookAtY, lookAtZ, posX, posY, posZ }) => {
      cameraLookAtRef.current.set(lookAtX, lookAtY, lookAtZ);
      cameraTargetPosRef.current = new THREE.Vector3(posX, posY, posZ);
    },
    showToast,
    broadcastRealtimeEvent,
  });

  const handleFestivalRealtimeRef = useRef(festival.handleRealtimeEvent);
  handleFestivalRealtimeRef.current = festival.handleRealtimeEvent;

  const activeFestivalSceneCtrlRef = useRef<FestivalSceneController | null>(null);
  const festivalSkyGazeRef = useRef<boolean>(false);
  festivalSkyGazeRef.current = festival.isSkyGaze;

  // Hybrid 8-Screen 2-Row (4×2) Curved Left-Arc 3D CSS3DRenderer + Floating Corner PiP Live Countdown (YT + FB)
  const liveScreens = festival.globalLiveScreens;
  const hasAnyLiveScreen = liveScreens.length > 0;
  const effectiveActiveLiveSlot = liveScreens.some((s) => s.slot === activeLiveSlot)
    ? activeLiveSlot
    : (liveScreens[0]?.slot ?? 0);
  const liveHasBothRows =
    liveScreens.some((s) => s.slot < 4) && liveScreens.some((s) => s.slot >= 4);
  const defaultLiveStreamMode: StageLiveStreamMode =
    qualityMode === 'lite'
      ? 'single'
      : qualityMode === 'medium' && liveScreens.length > 4
        ? 'active_row'
        : 'all';
  const liveStreamMode: StageLiveStreamMode = liveStreamModeOverride ?? defaultLiveStreamMode;
  const liveScreensSig = liveScreens
    .map((s) => `${s.slot}:${s.provider ?? 'youtube'}:${s.videoId}`)
    .join('|');

  const canUseStage3dLive = Boolean(
    festival.definition?.id === 'new_year' &&
      festival.isWorldActive &&
      festival.phase !== 'ended'
  );
  const effectiveLiveMode: YoutubeLiveDisplayMode =
    liveDisplayMode === 'stage3d' && !canUseStage3dLive ? 'pip' : liveDisplayMode;
  const liveCss3dConfigRef = useRef<StageLiveCss3dConfig>({
    screens: [],
    activeSlot: 0,
    enabled3d: false,
    muted: true,
    streamMode: 'all',
  });
  liveCss3dConfigRef.current = {
    screens: liveScreens,
    activeSlot: effectiveActiveLiveSlot,
    enabled3d: Boolean(hasAnyLiveScreen && canUseStage3dLive && effectiveLiveMode === 'stage3d'),
    muted: liveMuted,
    streamMode: liveStreamMode,
  };

  const handleCycleLiveStreamMode = useCallback(() => {
    setLiveStreamModeOverride((prev) => {
      const cur = prev ?? defaultLiveStreamMode;
      if (liveHasBothRows) {
        return cur === 'all' ? 'active_row' : cur === 'active_row' ? 'single' : 'all';
      }
      return cur === 'all' ? 'single' : 'all';
    });
  }, [defaultLiveStreamMode, liveHasBothRows]);

  const restoreBgmAfterLive = useCallback(() => {
    const saved = liveResumeBgmTrackRef.current;
    if (saved) {
      liveResumeBgmTrackRef.current = null;
      startBgm(saved);
    }
  }, []);

  const handleToggleLiveMute = useCallback(() => {
    setLiveMuted((prev) => {
      const nextMuted = !prev;
      if (!nextMuted) {
        if (isBgmPlaying()) {
          liveResumeBgmTrackRef.current = getCurrentBgmTrack();
          stopBgm();
        }
      } else {
        restoreBgmAfterLive();
      }
      return nextMuted;
    });
  }, [restoreBgmAfterLive]);

  const handleLiveModeChange = useCallback(
    (nextMode: YoutubeLiveDisplayMode) => {
      if (nextMode === 'minimized') {
        setLiveMuted(true);
        restoreBgmAfterLive();
      }
      setLiveDisplayMode(nextMode);
    },
    [restoreBgmAfterLive]
  );

  // Sync live screen list changes (start / stop broadcast) & auto-fallback active slot
  useEffect(() => {
    const prevSig = lastLiveScreensSigRef.current;
    if (liveScreensSig === prevSig) return;
    lastLiveScreensSigRef.current = liveScreensSig;

    if (hasAnyLiveScreen && !prevSig) {
      // Fresh broadcast started -> show 3D screens (or PiP on Normal Island), start muted
      setLiveDisplayMode('stage3d');
      setLiveMuted(true);
      setActiveLiveSlot(liveScreens[0].slot);
      restoreBgmAfterLive();
    } else if (!hasAnyLiveScreen && prevSig) {
      // All screens stopped -> mute & restore BGM cleanly
      setLiveMuted(true);
      restoreBgmAfterLive();
    } else if (hasAnyLiveScreen && !liveScreens.some((s) => s.slot === activeLiveSlot)) {
      // Current selected slot was closed -> fall back to first remaining active slot
      setActiveLiveSlot(liveScreens[0].slot);
    }
  }, [liveScreensSig, hasAnyLiveScreen, liveScreens, activeLiveSlot, restoreBgmAfterLive]);

  // Keep 3D golden rim highlight synced with player's active live slot
  useEffect(() => {
    if (!canUseStage3dLive) return;
    festival.sendSceneCommand('set_active_live_slot', { slot: effectiveActiveLiveSlot });
  }, [canUseStage3dLive, effectiveActiveLiveSlot, festival.sendSceneCommand]);

  // Clicking one of the 4 3D screens:
  // - New slot -> switch active channel (golden frame + audio target)
  // - Same already-selected slot -> pop into Corner PiP / Theater / back to 3D!
  const liveScreenTapNonce = Number(
    (festival.sceneUiState as { liveScreenTapNonce?: number })?.liveScreenTapNonce ?? 0
  );
  const lastTappedLiveSlot = Number(
    (festival.sceneUiState as { lastTappedLiveSlot?: number })?.lastTappedLiveSlot ?? 0
  );
  const liveScreenTapAction = String(
    (festival.sceneUiState as { liveScreenTapAction?: string })?.liveScreenTapAction ??
      'select_or_toggle'
  );
  useEffect(() => {
    if (liveScreenTapNonce > lastLiveTapNonceRef.current) {
      lastLiveTapNonceRef.current = liveScreenTapNonce;
      if (!hasAnyLiveScreen) return;
      const tappedIsActive = liveScreens.some((s) => s.slot === lastTappedLiveSlot);
      if (liveScreenTapAction === 'force_pip') {
        if (tappedIsActive) {
          setActiveLiveSlot(lastTappedLiveSlot);
        }
        setLiveDisplayMode((prev) => (prev === 'pip' ? 'theater' : 'pip'));
        return;
      }
      if (tappedIsActive && lastTappedLiveSlot !== effectiveActiveLiveSlot) {
        setActiveLiveSlot(lastTappedLiveSlot);
        setLiveDisplayMode((prev) => (prev === 'minimized' ? 'stage3d' : prev));
      } else {
        setLiveDisplayMode((prev) =>
          prev === 'stage3d'
            ? 'pip'
            : prev === 'pip'
              ? 'theater'
              : prev === 'minimized'
                ? 'stage3d'
                : 'stage3d'
        );
      }
    }
  }, [
    liveScreenTapNonce,
    lastTappedLiveSlot,
    liveScreenTapAction,
    hasAnyLiveScreen,
    liveScreens,
    effectiveActiveLiveSlot,
  ]);

  // Push multi-screen config into the pure TS CSS3DRenderer stage controller
  useEffect(() => {
    stageLiveCss3dCtrlRef.current?.syncConfig({
      screens: liveScreens,
      activeSlot: effectiveActiveLiveSlot,
      enabled3d: Boolean(
        hasAnyLiveScreen && canUseStage3dLive && effectiveLiveMode === 'stage3d'
      ),
      muted: liveMuted,
      streamMode: liveStreamMode,
    });
  }, [
    liveScreens,
    effectiveActiveLiveSlot,
    hasAnyLiveScreen,
    canUseStage3dLive,
    effectiveLiveMode,
    liveMuted,
    liveStreamMode,
  ]);

  useEffect(() => {
    return () => {
      restoreBgmAfterLive();
    };
  }, [restoreBgmAfterLive]);

  const rawGames = useIslandGames({
    currentUserId,
    broadcastRealtimeEvent,
  });

  // Read `?preview_phatze_cat=1` once on client mount & tick clock every 15s for automatic 07:00 window transition
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('preview_phatze_cat') === '1' || qs.get('preview_phatze_cat') === 'true') {
        setSpecialCatPreview(true);
      }
    }
    const timer = setInterval(() => {
      setSpecialCatClockTick(Date.now());
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  const applyIncomingSpecialCatState = useCallback(
    (rawState: unknown) => {
      const clean = sanitizeSpecialCatPuppetState(rawState);
      const now = Date.now();
      specialCatStateRef.current = clean;
      setSpecialCatState(clean);
      phatzeCatCtrlRef.current?.applyPuppetCommand(clean, now);

      const ownerId = specialCatActiveOwnerIdRef.current;
      const viewerId = currentUserIdRef.current;
      const viewerIsOwner = Boolean(viewerId && ownerId && viewerId === ownerId);

      // Broadcast lightweight read-receipt ACK back to /cat-puppet so the typer knows the cat spoke on the island
      if (
        phatzeCatCtrlRef.current &&
        ownerId !== null &&
        clean.speechId > lastAckedSpeechIdRef.current &&
        clean.speechText &&
        clean.speechExpiresAt > now
      ) {
        lastAckedSpeechIdRef.current = clean.speechId;
        broadcastRealtimeEvent(PHATZE_CAT_SPEECH_ACK_EVENT, {
          speechId: clean.speechId,
          viewerIsOwner,
          ackAt: now,
        });
      }

      // Trigger owner-only disruption prank effects (skip while inside a mini-game)
      if (!viewerIsOwner) return;
      if (clean.forcedAction === 'return' || clean.forcedAction === 'vanish') {
        activeOwnerPrankRef.current = null;
        setActiveOwnerPrank(null);
        return;
      }
      if (
        !isAnyGameOpenRef.current &&
        isOwnerPrankAction(clean.forcedAction) &&
        clean.forcedActionUntil > now &&
        clean.forcedActionUntil !== lastHandledPrankUntilRef.current
      ) {
        lastHandledPrankUntilRef.current = clean.forcedActionUntil;
        const nextPrank: ActiveOwnerPrankState = {
          action: clean.forcedAction,
          untilMs: clean.forcedActionUntil,
          nonce: clean.forcedActionUntil,
        };
        activeOwnerPrankRef.current = nextPrank;
        setActiveOwnerPrank(nextPrank);
        if (clean.forcedAction === 'paw_screen') {
          setShakeScreen(true);
          setTimeout(() => setShakeScreen(false), 320);
        }
      }
    },
    [broadcastRealtimeEvent]
  );
  const applyIncomingSpecialCatStateRef = useRef(applyIncomingSpecialCatState);
  applyIncomingSpecialCatStateRef.current = applyIncomingSpecialCatState;

  const applyIncomingRoadRageState = useCallback(
    (rawState: unknown) => {
      const clean = sanitizeRoadRageVehicleState(rawState);
      const now = Date.now();
      roadRageStateRef.current = clean;
      setRoadRageState(clean);
      roadRageCtrlRef.current?.applyPuppetCommand(clean, now);

      const resolvedNextOwner = isRoadRageVehicleActive(clean)
        ? resolveRoadRageTargetOwner(
            playersRef.current,
            rankedPlayersRef.current,
            clean,
            specialCatActiveOwnerIdRef.current
          )
        : null;
      const ownerId = resolvedNextOwner ? resolvedNextOwner.id : null;
      roadRageActiveOwnerIdRef.current = ownerId;
      const viewerId = currentUserIdRef.current;
      const viewerIsOwner = Boolean(viewerId && ownerId && viewerId === ownerId);

      if (
        roadRageCtrlRef.current &&
        isRoadRageVehicleActive(clean) &&
        clean.speechId > lastAckedVehicleSpeechIdRef.current &&
        clean.speechText &&
        clean.speechExpiresAt > now
      ) {
        lastAckedVehicleSpeechIdRef.current = clean.speechId;
        broadcastRealtimeEvent(ROAD_RAGE_SPEECH_ACK_EVENT, {
          speechId: clean.speechId,
          viewerIsOwner,
          ackAt: now,
        });
      }

      // Target-side screen pranks (high_beam_flash, black_smoke_screen, hijack_cam)
      // Trigger for the vehicle's passenger (or any viewer if in solo 'roam' mode and nearby)
      const isRoamGlobalTarget = clean.targetMode === 'roam' && Boolean(viewerId);
      if (!viewerIsOwner && !isRoamGlobalTarget) return;
      if (clean.forcedAction === 'return' || clean.forcedAction === 'nitro_vanish') {
        activeRoadRagePrankRef.current = null;
        setActiveRoadRagePrank(null);
        return;
      }
      if (
        !isAnyGameOpenRef.current &&
        isRoadRagePrankOverlayAction(clean.forcedAction) &&
        clean.forcedActionUntil > now &&
        clean.forcedActionUntil !== lastHandledVehiclePrankUntilRef.current
      ) {
        lastHandledVehiclePrankUntilRef.current = clean.forcedActionUntil;
        const nextPrank: ActiveRoadRagePrankState = {
          action: clean.forcedAction,
          driverName: clean.driverName,
          untilMs: clean.forcedActionUntil,
          nonce: clean.forcedActionUntil,
        };
        activeRoadRagePrankRef.current = nextPrank;
        setActiveRoadRagePrank(nextPrank);
        if (
          clean.forcedAction === 'high_beam_flash' ||
          clean.forcedAction === 'black_smoke_screen'
        ) {
          setShakeScreen(true);
          setTimeout(() => setShakeScreen(false), 360);
        }
      }
    },
    [broadcastRealtimeEvent]
  );
  const applyIncomingRoadRageStateRef = useRef(applyIncomingRoadRageState);
  applyIncomingRoadRageStateRef.current = applyIncomingRoadRageState;

  const showTempPlayerCounterBubble = useCallback((actorId: number, line: string) => {
    const actorMesh = charMeshMapRef.current.get(actorId);
    const bubbleEl = actorMesh?.speechBubbleEl ?? null;
    if (!bubbleEl) return;
    const prevSaved = actorMesh?.lastStatusText ?? '';
    bubbleEl.style.maxWidth = '250px';
    bubbleEl.style.whiteSpace = 'normal';
    bubbleEl.style.wordBreak = 'break-word';
    bubbleEl.style.overflow = 'visible';
    bubbleEl.style.textOverflow = 'clip';
    bubbleEl.style.textAlign = 'center';
    bubbleEl.textContent = `🤬 ${line}`;
    bubbleEl.classList.remove('hidden');
    setTimeout(() => {
      const latestMesh = charMeshMapRef.current.get(actorId);
      const latestEl = latestMesh?.speechBubbleEl ?? null;
      if (!latestEl) return;
      if (latestEl.textContent === `🤬 ${line}`) {
        latestEl.style.maxWidth = '';
        latestEl.style.whiteSpace = '';
        latestEl.style.wordBreak = '';
        latestEl.style.overflow = '';
        latestEl.style.textOverflow = '';
        latestEl.style.textAlign = '';
        if (prevSaved) {
          latestEl.textContent = `💬 ${prevSaved}`;
          latestEl.classList.remove('hidden');
        } else {
          latestEl.textContent = '';
          latestEl.classList.add('hidden');
        }
      }
    }, 4500);
  }, []);

  const handleRoadRageCounterSelect = useCallback(
    (kind: RoadRageCounterKind) => {
      setRoadRageCounterPrompt(null);
      const myUid = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
      const myPlayer = myUid ? playersRef.current.find((p) => p.id === myUid) : null;
      const actorId = myPlayer?.id ?? 0;
      const actorName = myPlayer?.name ?? 'ชาวเกาะ';
      const line = pickRandomRoadRageLine(ROAD_RAGE_COUNTER_LINES[kind]);
      const now = Date.now();

      if (actorId > 0) {
        showTempPlayerCounterBubble(actorId, line);
      }

      const actorMesh = actorId > 0 ? charMeshMapRef.current.get(actorId) : null;
      roadRageCtrlRef.current?.triggerCounterReaction({
        actorName,
        kind,
        actorPos: actorMesh
          ? { x: actorMesh.rootGroup.position.x, z: actorMesh.rootGroup.position.z }
          : null,
        nowWallMs: now,
      });

      if (kind === 'call_guard') {
        roadRageGuardChaseUntilRef.current = now + 7_500;
        guardRageRef.current = Math.min(10, guardRageRef.current + 2.4);
        playGuardWhistleSfx();
        showToast(
          '🚨',
          'พี่ยามเป่านกหวีดไล่รถซิ่งแล้ว!',
          `${actorName} ฟ้องพี่ยาม! พี่ยามกำลังถือส้อมวิ่งกวดเฮียซิ่ง!`
        );
      }

      const payload: RoadRageCounterEventPayload = {
        actorId,
        actorName,
        kind,
        line,
        sentAt: now,
      };
      broadcastRealtimeEvent(
        ROAD_RAGE_COUNTER_EVENT,
        payload as unknown as Record<string, unknown>
      );
    },
    [broadcastRealtimeEvent, showTempPlayerCounterBubble, showToast]
  );

  // Initial fetch + lightweight fallback poll for `/api/special-cat` & `/api/road-rage-vehicle`
  useEffect(() => {
    let cancelled = false;
    const pullSpecialCatState = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const [res, coinsRes, vehicleRes] = await Promise.all([
          fetch('/api/special-cat', { cache: 'no-store' }),
          fetch('/api/special-cat/coins', { cache: 'no-store' }),
          fetch('/api/road-rage-vehicle', { cache: 'no-store' }),
        ]);
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (!cancelled && data?.state) {
            applyIncomingSpecialCatStateRef.current(data.state);
          }
        }
        if (coinsRes.ok && !cancelled) {
          const cData = await coinsRes.json();
          if (!cancelled && Array.isArray(cData?.coins)) {
            specialCatCoinsDataRef.current = cData.coins;
            specialCatCoinsCtrlRef.current?.syncCoins(cData.coins);
          }
        }
        if (vehicleRes.ok && !cancelled) {
          const vData = await vehicleRes.json();
          if (!cancelled && vData?.state) {
            applyIncomingRoadRageStateRef.current(vData.state);
          }
        }
      } catch {
        // Silent fallback
      }
    };
    void pullSpecialCatState();
    const pollTimer = setInterval(() => {
      void pullSpecialCatState();
    }, 8_000);
    return () => {
      cancelled = true;
      clearInterval(pollTimer);
    };
  }, []);

  const trySabotageCoinActivity = useCallback(
    (
      activity: CoinSabotageActivity,
      onProceed: () => void,
      coinWorldPos?: { x: number; z: number } | null
    ): boolean => {
      const uid = currentUserIdRef.current;
      const ownerId = specialCatActiveOwnerIdRef.current;
      if (!uid || !ownerId || uid !== ownerId) return false;
      const mode = specialCatStateRef.current.sabotageMode;
      if (mode === 'off') return false;

      const now = Date.now();
      const graceUntil = sabotageGraceUntilRef.current[activity] ?? 0;
      if (mode === 'playful' && now < graceUntil) {
        return false;
      }

      phatzeCatCtrlRef.current?.triggerCoinSabotageVisual(coinWorldPos ?? null, now);
      pendingSabotageActionRef.current = onProceed;
      setSabotageModalActivity(activity);
      return true;
    },
    []
  );
  const trySabotageCoinActivityRef = useRef(trySabotageCoinActivity);
  trySabotageCoinActivityRef.current = trySabotageCoinActivity;

  const openFortuneWithSabotageCheck = useCallback(() => {
    if (trySabotageCoinActivityRef.current('fortune', () => setIsFortuneOpen(true))) {
      return;
    }
    setIsFortuneOpen(true);
  }, []);
  const openFortuneWithSabotageCheckRef = useRef(openFortuneWithSabotageCheck);
  openFortuneWithSabotageCheckRef.current = openFortuneWithSabotageCheck;

  const games = React.useMemo(
    () => ({
      ...rawGames,
      openGame: (opts: Parameters<typeof rawGames.openGame>[0]) => {
        if (trySabotageCoinActivityRef.current('minigame', () => rawGames.openGame(opts))) {
          return;
        }
        rawGames.openGame(opts);
      },
    }),
    [rawGames]
  );

  const claimSpecialCatCoinRef = useRef<(coin: SpecialCatDroppedCoin) => void>(() => {});
  claimSpecialCatCoinRef.current = (coin: SpecialCatDroppedCoin) => {
    const uid = currentUserIdRef.current;
    if (!uid || uid <= 0) {
      showToast('💰', 'เข้าสู่ระบบเพื่อเก็บเหรียญ!', 'ล็อกอินก่อนแล้วค่อยเก็บเหรียญทองบนเกาะนะ!');
      return;
    }
    void (async () => {
      try {
        const res = await sessionFetch('/api/special-cat/coins', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'claim', userId: uid, token: coin.token }),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          specialCatCoinsCtrlRef.current?.removeCoin(coin.token);
          specialCatCoinsDataRef.current = specialCatCoinsDataRef.current.filter(
            (c) => c.token !== coin.token
          );
          if (data?.alreadyTaken) {
            showToast('⚡', 'ช้าไปเสี้ยววินาที!!', data.error || 'มีคนเก็บเหรียญนี้ตัดหน้าไปแล้ว!');
          }
          return;
        }
        specialCatCoinsCtrlRef.current?.removeCoin(coin.token);
        specialCatCoinsDataRef.current = specialCatCoinsDataRef.current.filter(
          (c) => c.token !== coin.token
        );
        confetti({ particleCount: 26, spread: 48, origin: { y: 0.6 } });
        showToast(
          '💰',
          `เก็บเหรียญทองสำเร็จ! (+${data.earned} 💰)`,
          `มือไวสุดในสนาม! สะสมรวมเป็น ${data.points} 💰 แล้ว!`
        );
        setPlayers((prev) =>
          prev.map((pl) => (pl.id === uid ? { ...pl, points: data.points } : pl))
        );
        broadcastRealtimeEvent(PHATZE_CAT_COIN_CLAIMED_EVENT, {
          token: coin.token,
          winnerId: uid,
        });
      } catch {
        // Silent network fallback
      }
    })();
  };

  const triggerStealthSpecialCatCoinDropRef = useRef<
    (
      trackRect: { minX: number; maxX: number; minZ: number; maxZ: number },
      walkBounds: { minX: number; maxX: number; minZ: number; maxZ: number }
    ) => void
  >(() => {});
  triggerStealthSpecialCatCoinDropRef.current = (trackRect, walkBounds) => {
    const uid = currentUserIdRef.current;
    const ownerId = specialCatActiveOwnerIdRef.current;
    if (!uid || !ownerId || uid !== ownerId) return;
    if (!specialCatStateRef.current.coinScatterEnabled) return;
    const catCtrl = phatzeCatCtrlRef.current;
    if (!catCtrl) return;
    const dbg = catCtrl.getDebugState();
    if (!dbg.active || !dbg.isVisible || dbg.isVanished) return;

    const now = Date.now();
    if (droppingSpecialCoinRef.current) return;
    if (now - lastSpecialCoinDropAtRef.current < SPECIAL_CAT_COIN_COOLDOWN_MS) return;
    lastSpecialCoinDropAtRef.current = now;
    droppingSpecialCoinRef.current = true;

    const fromX = dbg.position.x;
    const fromZ = dbg.position.z;
    const angle = Math.random() * Math.PI * 2;
    const dist = 3.6 + Math.random() * 2.6;
    const rawX = Math.max(
      walkBounds.minX + 1.2,
      Math.min(walkBounds.maxX - 1.2, fromX + Math.cos(angle) * dist)
    );
    const rawZ = Math.max(
      walkBounds.minZ + 1.2,
      Math.min(walkBounds.maxZ - 1.2, fromZ + Math.sin(angle) * dist)
    );
    const safe = clampOutsideTrackRect(rawX, rawZ, trackRect, 1.75);
    const landX = Math.max(walkBounds.minX + 1.2, Math.min(walkBounds.maxX - 1.2, safe.x));
    const landZ = Math.max(walkBounds.minZ + 1.2, Math.min(walkBounds.maxZ - 1.2, safe.z));

    void (async () => {
      try {
        const res = await sessionFetch('/api/special-cat/coins', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'drop',
            userId: uid,
            fromX,
            fromZ,
            x: landX,
            z: landZ,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data?.ok || !data?.coin) return;

        const dropped: SpecialCatDroppedCoin = data.coin;
        // Silently update owner's points & toss 3D coin — zero giveaway alert!
        if (typeof data.ownerPoints === 'number') {
          setPlayers((prev) =>
            prev.map((pl) => (pl.id === uid ? { ...pl, points: data.ownerPoints } : pl))
          );
        }
        specialCatCoinsDataRef.current = [
          dropped,
          ...specialCatCoinsDataRef.current.filter((c) => c.token !== dropped.token),
        ];
        specialCatCoinsCtrlRef.current?.addCoin(dropped);
        phatzeCatCtrlRef.current?.triggerStealthCoinFlingVisual();
        broadcastRealtimeEvent(PHATZE_CAT_COIN_DROP_EVENT, { coin: dropped });
      } catch {
        // Silent fail
      } finally {
        droppingSpecialCoinRef.current = false;
      }
    })();
  };

  const triggerFreeCatGuardPrankRef = useRef<() => void>(() => {});
  triggerFreeCatGuardPrankRef.current = () => {
    if (guardPrankFxRef.current) return;
    const now = Date.now();
    if (now - lastCatGuardPrankSyncAtRef.current < 15_000) return;
    if (!GUARD_PRANKS.length) return;

    const uid = currentUserIdRef.current;
    const ownerId = specialCatActiveOwnerIdRef.current;
    const isOwnerClient = Boolean(uid && ownerId && uid === ownerId);
    const isOwnerOnlineRemotely = Boolean(
      ownerId && !isOwnerClient && now - (remoteLiveEventAtRef.current[ownerId] ?? 0) < 60_000
    );
    if (isOwnerOnlineRemotely) return;

    const prank = GUARD_PRANKS[Math.floor(Math.random() * GUARD_PRANKS.length)];
    if (!prank) return;

    const actorName = '🌸🐱 แมวสามสีพิเศษ';
    lastCatGuardPrankSyncAtRef.current = now;
    guardRageRef.current = Math.min(10, guardRageRef.current + 1.8);
    guardPrankFxRef.current = {
      prank,
      actorName,
      startedAt: performance.now(),
      durationMs: 3600,
    };

    if (!isAnyGameOpenRef.current) {
      confetti({
        particleCount: 38,
        spread: 68,
        origin: { y: 0.62 },
        colors: ['#f472b6', '#facc15', '#fb923c', '#ffffff'],
      });
      showToast(
        prank.icon,
        '🌸🐱 แมวสามสีแอบแกล้งพี่ยาม! (ฟรี 0 💰)',
        `${prank.label} • พี่ยามร้อง: "${prank.guardSpeech}"`
      );
    }

    if (isOwnerClient) {
      broadcastRealtimeEvent('guard_prank', {
        prankId: prank.id,
        actorId: 0,
        actorName,
        actorGender: 'male',
        isFreeCatPrank: true,
      });
    }
  };

  isAnyGameOpenRef.current = games.isAnyGameOpen;
  useEffect(() => {
    if (games.isAnyGameOpen) {
      arenaSyncRef.current?.wakeRemote();
    }
  }, [games.isAnyGameOpen]);
  const handleGameRealtimeRef = useRef(games.handleRealtimeEvent);
  handleGameRealtimeRef.current = games.handleRealtimeEvent;
  const getLiveGameLobbyRef = useRef(games.getLiveLobby);
  getLiveGameLobbyRef.current = games.getLiveLobby;
  const isNearGameZoneRef = useRef(games.isNearZone);
  isNearGameZoneRef.current = games.isNearZone;
  const setGameZoneProximityRef = useRef(games.setZoneProximity);
  setGameZoneProximityRef.current = games.setZoneProximity;
  const openGameRef = useRef(games.openGame);
  openGameRef.current = games.openGame;

  useEffect(() => {
    const shouldPause = Boolean(
      isJoinOpen ||
      games.isAnyGameOpen ||
      isPetCafeOpen ||
      isContractBoardOpen ||
      isFortuneOpen ||
      isHouseModalOpen ||
      festival.isModalOpen ||
      Boolean(sabotageModalActivity) ||
      (authChecked && currentUserId === null)
    );
    const wasPaused = pauseArenaRenderRef.current;
    pauseArenaRenderRef.current = shouldPause;
    // ล้างปุ่มเดินค้างทันทีเมื่อเปิด/ปิดมินิเกม เพื่อไม่ให้ตัวละครบนเกาะเดินไหลเองตอนกดกลับห้อง!
    keysPressedRef.current = {};
    globalInputManager.clearAll();
    walkTargetRef.current = null;
    if (wasPaused && !shouldPause && typeof window !== 'undefined') {
      if (arenaContextLostRef.current) {
        arenaContextLostRef.current = false;
        setArenaWebglRecoveryKey((k) => k + 1);
      } else {
        requestAnimationFrame(() => {
          window.dispatchEvent(new Event('resize'));
        });
      }
    }
  }, [
    isJoinOpen,
    games.isAnyGameOpen,
    isPetCafeOpen,
    isContractBoardOpen,
    isFortuneOpen,
    isHouseModalOpen,
    festival.isModalOpen,
    sabotageModalActivity,
    authChecked,
    currentUserId,
  ]);

  const fetchIslandHouses = useCallback(async () => {
    try {
      const res = await fetch('/api/housing', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.houses)) {
        setIslandHouses(data.houses as PublicIslandHouse[]);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void fetchIslandHouses();
  }, [fetchIslandHouses]);

  const islandHousesSignature = useMemo(
    () =>
      JSON.stringify(
        islandHouses.map((h) => [h.userId, h.tier, h.roofColor, h.wallColor, h.houseName, h.plotIndex])
      ),
    [islandHouses]
  );

  const villageRowCount = useMemo(() => {
    const occupiedIndices: number[] = [];
    for (const h of islandHouses) {
      const idx = Number(h.plotIndex);
      if (Number.isInteger(idx) && idx >= 0) {
        occupiedIndices.push(idx);
      }
    }
    const totalSlots = computeVillageTotalPlotCount(occupiedIndices);
    return Math.max(1, Math.ceil(totalSlots / 5));
  }, [islandHouses]);

  // ซิงก์สถานะว่าผู้เล่นกำลังทำกิจกรรมหน้าต่างไหนอยู่ ให้เพื่อนเห็นป้ายบนหัวแบบเรียลไทม์!
  useEffect(() => {
    const label = games.activeBusyLabel
      ? games.activeBusyLabel
      : isPetCafeOpen
        ? '☕ อยู่ในคาเฟ่สัตว์เลี้ยง...'
        : isFortuneOpen
          ? '🔮 กำลังดูดวงกับแม่หมอ...'
          : isContractBoardOpen
            ? '📋 กำลังอ่านบอร์ดประกาศ...'
            : festival.busyModalLabel
              ? festival.busyModalLabel
              : isJoinOpen
                ? '👗 กำลังแต่งตัว...'
                : '';
    myBusyLabelRef.current = label;
    if (currentUserId && currentUserId > 0) {
      broadcastRealtimeEvent('busy_status', { userId: currentUserId, label });
    }
  }, [
    games.activeBusyLabel,
    isPetCafeOpen,
    isFortuneOpen,
    isContractBoardOpen,
    festival.busyModalLabel,
    isJoinOpen,
    currentUserId,
    broadcastRealtimeEvent,
  ]);

  const broadcastArenaSync = useCallback(
    (
      reason:
        | 'user_created'
        | 'user_updated'
        | 'weight_logged'
        | 'shop_updated'
        | 'roam_toggled'
        | 'gift_sent'
        | 'champion_checkin',
      meta?: {
        actorId?: number | null;
        actorName?: string;
        actorEmoji?: string;
        detail?: string;
      }
    ) => {
      broadcastRealtimeEvent('arena_sync', {
        reason,
        actorId: meta?.actorId ?? currentUserId,
        actorName: meta?.actorName ?? '',
        actorEmoji: meta?.actorEmoji ?? '✨',
        detail: meta?.detail ?? '',
        ts: Date.now(),
      });
    },
    [broadcastRealtimeEvent, currentUserId]
  );

  useEffect(() => {
    if (window.innerWidth < 768) {
      setIsDrawerOpen(false);
    }
    try {
      const savedPosStr = localStorage.getItem('waist_spectator_positions_v3');
      if (savedPosStr) {
        savedSpectatorPosRef.current = JSON.parse(savedPosStr);
      }
      const savedPairStr = localStorage.getItem(`waist_paired_activities_${getBangkok7AmDayKey()}`);
      if (savedPairStr) {
        setPairedActivities(JSON.parse(savedPairStr));
      }
    } catch {
      // ignore invalid storage
    }
    const restored = restoreTabSessionFromStorage();
    if (restored.userId && restored.userId > 0) {
      currentUserIdRef.current = restored.userId;
      setCurrentUserId(restored.userId);
      setBoardSenderId(String(restored.userId));
    }
    setAuthChecked(true);
    fetchArenaData({ force: true, viewerId: restored.userId ?? 0 });
  }, [fetchArenaData]);

  const playFishingSfx = useCallback((kind: 'cast' | 'nibble' | 'bite' | 'miss' | 'catch') => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const nowT = ctx.currentTime;
      const playTone = (freq: number, endFreq: number, startOffset: number, dur: number, vol = 0.14) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = kind === 'bite' || kind === 'catch' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, nowT + startOffset);
        osc.frequency.exponentialRampToValueAtTime(endFreq, nowT + startOffset + dur);
        gain.gain.setValueAtTime(vol, nowT + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, nowT + startOffset + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(nowT + startOffset);
        osc.stop(nowT + startOffset + dur + 0.02);
      };

      if (kind === 'cast') {
        playTone(440, 170, 0, 0.16, 0.11);
      } else if (kind === 'nibble') {
        playTone(540, 420, 0, 0.08, 0.07);
      } else if (kind === 'bite') {
        // Harvest Moon BTN crisp alert chime!
        playTone(980, 1180, 0, 0.09, 0.18);
        playTone(1320, 1560, 0.09, 0.14, 0.2);
      } else if (kind === 'miss') {
        playTone(320, 150, 0, 0.22, 0.12);
      } else if (kind === 'catch') {
        playTone(523, 523, 0, 0.09, 0.14);
        playTone(659, 659, 0.09, 0.09, 0.14);
        playTone(784, 1046, 0.18, 0.18, 0.16);
      }
      setTimeout(() => {
        ctx.close().catch(() => { });
      }, 600);
    } catch {
      // ignore autoplay/audio restrictions
    }
  }, []);

  const cancelFishing = useCallback(() => {
    if (fishingTimersRef.current.nibbleTimer) {
      clearTimeout(fishingTimersRef.current.nibbleTimer);
      fishingTimersRef.current.nibbleTimer = undefined;
    }
    if (fishingTimersRef.current.biteTimer) {
      clearTimeout(fishingTimersRef.current.biteTimer);
      fishingTimersRef.current.biteTimer = undefined;
    }
    if (fishingTimersRef.current.missTimer) {
      clearTimeout(fishingTimersRef.current.missTimer);
      fishingTimersRef.current.missTimer = undefined;
    }
    fishingNibbleUntilRef.current = 0;
    const wasFishing = fishingPhaseRef.current !== 'idle';
    fishingPhaseRef.current = 'idle';
    setFishingPhase('idle');
    if (wasFishing && walkingSpectatorIdRef.current !== null) {
      broadcastRealtimeEvent('fishing', {
        userId: walkingSpectatorIdRef.current,
        phase: 'idle',
        dx: oceanDirRef.current.dx,
        dz: oceanDirRef.current.dz,
      });
    }
  }, [broadcastRealtimeEvent]);

  const handleForceSessionKick = useCallback(
    (reason: string, opts?: { preserveLocalStorage?: boolean }) => {
      const prevUid = currentUserIdRef.current;
      if (prevUid === null || prevUid <= 0) return;
      const nowMs = Date.now();
      if (nowMs - lastSessionKickAtRef.current < 400) return;
      lastSessionKickAtRef.current = nowMs;

      myBusyLabelRef.current = '';
      broadcastRealtimeEvent('busy_status', { userId: prevUid, label: '' });

      cancelFishing();
      games.closeAllGames();
      setIsPetCafeOpen(false);
      setIsContractBoardOpen(false);
      setIsContractBoardDailyNotice(false);
      contractNoticeCheckedRef.current = '';
      setIsFortuneOpen(false);
      setIsHouseModalOpen(false);
      setViewingHouseOwnerId(null);
      setSelectedHousePlotIndex(null);
      festival.closeModal();
      setIsJoinOpen(false);
      setIsLogOpen(false);
      setIsFeedbackOpen(false);
      setActionTargetPlayer(null);
      setGiftTargetPlayer(null);
      setRadialMenu(null);
      setGuardPrankMenu(null);

      clearTabSession({ preserveLocalStorage: opts?.preserveLocalStorage });
      restoredDbPoseForUidRef.current = null;
      lastDbSyncedPoseRef.current = null;
      myOnsenSeatIdRef.current = null;
      setMyOnsenSeatId(null);
      setOnsenSoakElapsedSec(0);
      onsenSoakReadyChimedRef.current = false;
      currentUserIdRef.current = null;
      walkingSpectatorIdRef.current = null;
      setCurrentUserId(null);
      setWalkingSpectatorId(null);
      setBoardSenderId('');
      setSignInUsername('');
      setSignInError(reason);

      setPlayers((prev) =>
        prev.map((pl) => ({
          ...pl,
          startWeight: undefined,
          currentWeight: undefined,
          goalWeight: undefined,
          bodyWeight: undefined,
          heightCm: undefined,
          gender: undefined,
          startVal: undefined,
          currentVal: undefined,
          targetVal: undefined,
          diffLabel: undefined,
        }))
      );

      showToast('🚪', 'ออกจากระบบอัตโนมัติ', reason);
    },
    [broadcastRealtimeEvent, cancelFishing, festival.closeModal, showToast]
  );

  useEffect(() => {
    handleForceSessionKickRef.current = handleForceSessionKick;
    setSessionKickListener((reason) => {
      handleForceSessionKick(reason);
    });
    return () => {
      setSessionKickListener(null);
    };
  }, [handleForceSessionKick]);

  const startFishingCore = useCallback(() => {
    cancelFishing();
    setFishingResult(null);
    walkTargetRef.current = null;
    fishingPhaseRef.current = 'waiting';
    setFishingPhase('waiting');
    playFishingSfx('cast');
    if (walkingSpectatorIdRef.current !== null) {
      broadcastRealtimeEvent('fishing', {
        userId: walkingSpectatorIdRef.current,
        phase: 'waiting',
        dx: oceanDirRef.current.dx,
        dz: oceanDirRef.current.dz,
      });
    }

    // สไตล์ Harvest Moon: Back to Nature แท้ๆ — ถ้าสั่นแล้วไม่กดดึง เบ็ดจะยังแช่อยู่ในน้ำและรอปลามากินรอบใหม่ไปเรื่อยๆ!
    const scheduleNextBite = () => {
      if (fishingPhaseRef.current !== 'waiting') return;

      const hasNibble = Math.random() < 0.65;
      const nibbleDelay = 1100 + Math.floor(Math.random() * 1000);
      const biteDelay = hasNibble
        ? nibbleDelay + 1150 + Math.floor(Math.random() * 1300)
        : 1800 + Math.floor(Math.random() * 2000);

      if (hasNibble) {
        fishingTimersRef.current.nibbleTimer = setTimeout(() => {
          if (fishingPhaseRef.current !== 'waiting') return;
          fishingNibbleUntilRef.current = performance.now() + 340;
          playFishingSfx('nibble');
        }, nibbleDelay);
      }

      // สุ่มช่วงเวลาให้กดดึง (มีรอบนรก 0.35–0.45 วิ, รอบโหด, รอบกลาง, รอบชิล)
      // โดยผลปลาที่ตกได้ยังคงสุ่มอิสระฝั่ง Server (สั่นแวบเดียวก็อาจได้รองเท้าแตะหรือปลาธรรมดาได้!)
      const rollSpeed = Math.random();
      const biteWindowMs =
        rollSpeed < 0.15
          ? 350 + Math.floor(Math.random() * 100) // โหมดนรก: 350–450ms!
          : rollSpeed < 0.35
            ? 460 + Math.floor(Math.random() * 140) // โหมดโหด: 460–600ms
            : rollSpeed < 0.75
              ? 620 + Math.floor(Math.random() * 260) // โหมดกลาง: 620–880ms
              : 900 + Math.floor(Math.random() * 250); // โหมดชิล: 900–1150ms

      fishingTimersRef.current.biteTimer = setTimeout(() => {
        if (fishingPhaseRef.current !== 'waiting') return;
        fishingNibbleUntilRef.current = 0;
        fishingPhaseRef.current = 'bite';
        setFishingPhase('bite');
        playFishingSfx('bite');
        if (walkingSpectatorIdRef.current !== null) {
          broadcastRealtimeEvent('fishing', {
            userId: walkingSpectatorIdRef.current,
            phase: 'bite',
            dx: oceanDirRef.current.dx,
            dz: oceanDirRef.current.dz,
          });
        }
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate([90, 35, 90]);
          } catch {
            // ignore
          }
        }
        fishingTimersRef.current.missTimer = setTimeout(() => {
          if (fishingPhaseRef.current !== 'bite') return;
          // ไม่กดดึง → หยุดสั่น กลับไปแช่เบ็ดรอปลามากินรอบถัดไปเรื่อยๆ (ไม่ตัดจบเหมือน BTN!)
          fishingPhaseRef.current = 'waiting';
          setFishingPhase('waiting');
          if (walkingSpectatorIdRef.current !== null) {
            broadcastRealtimeEvent('fishing', {
              userId: walkingSpectatorIdRef.current,
              phase: 'waiting',
              dx: oceanDirRef.current.dx,
              dz: oceanDirRef.current.dz,
            });
          }
          scheduleNextBite();
        }, biteWindowMs);
      }, biteDelay);
    };

    scheduleNextBite();
  }, [cancelFishing, playFishingSfx, broadcastRealtimeEvent]);

  const startFishing = useCallback(() => {
    if (trySabotageCoinActivityRef.current('fishing', () => startFishingCore())) {
      return;
    }
    startFishingCore();
  }, [startFishingCore]);

  const reelInFish = useCallback(async () => {
    if (
      fishingPhaseRef.current === 'bite' &&
      trySabotageCoinActivityRef.current('fishing', () => {
        startFishingCore();
      })
    ) {
      cancelFishing();
      return;
    }
    // กดดึงเร็วเกินไปก่อนขึ้น ! (สไตล์ Harvest Moon BTN)
    if (fishingPhaseRef.current === 'waiting') {
      cancelFishing();
      playFishingSfx('miss');
      showToast('💨', 'รีบดึงเร็วไปนิด!', 'รอให้ตัวละครสั่นและขึ้น ! บนหัวก่อนค่อยกดดึงนะ 🎣');
      return;
    }
    if (fishingPhaseRef.current !== 'bite') return;
    if (fishingTimersRef.current.missTimer) {
      clearTimeout(fishingTimersRef.current.missTimer);
      fishingTimersRef.current.missTimer = undefined;
    }
    fishingPhaseRef.current = 'reeling';
    setFishingPhase('reeling');
    playFishingSfx('catch');
    if (walkingSpectatorIdRef.current !== null) {
      broadcastRealtimeEvent('fishing', {
        userId: walkingSpectatorIdRef.current,
        phase: 'reeling',
        dx: oceanDirRef.current.dx,
        dz: oceanDirRef.current.dz,
      });
    }

    try {
      const res = await sessionFetch('/api/fishing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUserId }),
      });
      const data = await res.json();
      if (!res.ok || !data?.caught) {
        showToast('🚫', 'ดึงเบ็ดไม่สำเร็จ', data?.error || 'ลองเหวี่ยงเบ็ดใหม่อีกครั้งนะ');
        fishingPhaseRef.current = 'idle';
        setFishingPhase('idle');
        return;
      }

      const caught: FishingCatch = data.caught;
      const meta = FISHING_RARITY_META[caught.rarity];

      if (typeof data.points === 'number' && currentUserId && currentUserId > 0) {
        setPlayers((prev) =>
          prev.map((pl) => (pl.id === currentUserId ? { ...pl, points: data.points } : pl))
        );
      }

      // Trigger 3D water splash / rarity light pillar / Guard Sea Pop FX at bobber position (and broadcast to friends!)
      const bPos = fishingBobberPosRef.current;
      const fxDurationMs =
        caught.rarity === 'legendary' || caught.rarity === 'guard_troll'
          ? 3400
          : caught.rarity === 'rare'
            ? 2500
            : caught.rarity === 'uncommon'
              ? 1700
              : 1200;
      fishingFxRef.current = {
        rarity: caught.rarity,
        caughtId: caught.id,
        startedAt: performance.now(),
        durationMs: fxDurationMs,
        bobberX: bPos.x,
        bobberZ: bPos.z,
      };
      broadcastRealtimeEvent('fishing_fx', {
        rarity: caught.rarity,
        caughtId: caught.id,
        durationMs: fxDurationMs,
        bobberX: Number(bPos.x.toFixed(2)),
        bobberZ: Number(bPos.z.toFixed(2)),
      });

      // Tier-specific celebration effects
      if (caught.rarity === 'guard_troll') {
        // แกล้งแฟลชทองให้ดีใจเก้อ แล้วค่อยสั่นจอเมื่อพี่ยามโผล่!!
        setLegendaryFlash(true);
        setTimeout(() => {
          setLegendaryFlash(false);
          setShakeScreen(true);
          setTimeout(() => setShakeScreen(false), 450);
        }, 420);
        confetti({
          particleCount: 55,
          spread: 70,
          origin: { y: 0.62 },
          colors: meta.confettiColors,
        });
      } else if (caught.rarity === 'uncommon') {
        confetti({
          particleCount: 40,
          spread: 58,
          origin: { y: 0.68 },
          colors: meta.confettiColors,
        });
      } else if (caught.rarity === 'rare') {
        confetti({
          particleCount: 85,
          spread: 78,
          origin: { y: 0.6 },
          colors: meta.confettiColors,
        });
      } else if (caught.rarity === 'legendary') {
        setLegendaryFlash(true);
        setTimeout(() => setLegendaryFlash(false), 650);
        confetti({
          particleCount: 120,
          spread: 95,
          origin: { y: 0.55 },
          colors: meta.confettiColors,
        });
        setTimeout(() => {
          confetti({
            particleCount: 95,
            spread: 110,
            origin: { y: 0.48 },
            colors: meta.confettiColors,
          });
        }, 380);

        const me = playersRef.current.find((pl) => pl.id === currentUserId);
        if (me) {
          broadcastRealtimeEvent('arena_sync', {
            reason: 'legendary_fish',
            actorId: me.id,
            actorName: me.name,
            actorEmoji: me.emoji,
            detail: `ตกได้ ${caught.icon} ${caught.name} ระดับ LEGENDARY ริมทะเล! 🎣✨`,
          });
        }
      }

      setFishingResult({
        caught,
        coinsEarned: Number(data.coinsEarned ?? 0),
        dailyRewardCount: Number(data.dailyRewardCount ?? 0),
        dailyRewardLimit: Number(data.dailyRewardLimit ?? 5),
        quotaReached: Boolean(data.quotaReached),
        guestMode: Boolean(data.guestMode),
      });
    } catch {
      showToast('🚫', 'เชื่อมต่อไม่ได้', 'ดึงเบ็ดไม่สำเร็จ ลองใหม่อีกครั้งนะ');
    } finally {
      fishingPhaseRef.current = 'idle';
      setFishingPhase('idle');
      if (walkingSpectatorIdRef.current !== null) {
        broadcastRealtimeEvent('fishing', {
          userId: walkingSpectatorIdRef.current,
          phase: 'idle',
          dx: oceanDirRef.current.dx,
          dz: oceanDirRef.current.dz,
        });
      }
    }
  }, [currentUserId, showToast, broadcastRealtimeEvent, cancelFishing, playFishingSfx]);

  // กด Spacebar เพื่อดึงเบ็ดได้ทันทีแบบจอย PS1 (Harvest Moon BTN)
  useEffect(() => {
    if (fishingPhase !== 'waiting' && fishingPhase !== 'bite') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      reelInFish();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fishingPhase, reelInFish]);

  const fetchOnsenStatus = useCallback(async (uid?: number | null) => {
    try {
      const q = uid && uid > 0 ? `?userId=${uid}` : '';
      const res = await fetch(`/api/onsen${q}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.bathBomb) {
        const cleanBomb = getActiveBathBombState(data.bathBomb);
        activeBathBombRef.current = cleanBomb;
        setActiveBathBomb(cleanBomb);
        onsenCtrlRef.current?.setFormula(cleanBomb.formulaId);
      }
      if (data?.daily) {
        setOnsenDailyStatus(data.daily);
      }
    } catch {
      // ignore transient fetch errors
    }
  }, []);

  useEffect(() => {
    void fetchOnsenStatus(currentUserId);
  }, [currentUserId, fetchOnsenStatus]);

  // Auto-revert expired Bath Bomb formula back to natural Hokkaido turquoise water
  useEffect(() => {
    if (activeBathBomb.formulaId === 'default' || activeBathBomb.expiresAtMs <= 0) return;
    const remaining = activeBathBomb.expiresAtMs - Date.now();
    if (remaining <= 0) {
      const resetBomb = getActiveBathBombState(null);
      activeBathBombRef.current = resetBomb;
      setActiveBathBomb(resetBomb);
      onsenCtrlRef.current?.setFormula('default');
      return;
    }
    const timer = setTimeout(() => {
      const resetBomb = getActiveBathBombState(null);
      activeBathBombRef.current = resetBomb;
      setActiveBathBomb(resetBomb);
      onsenCtrlRef.current?.setFormula('default');
    }, Math.min(remaining + 250, 20 * 60 * 1000));
    return () => clearTimeout(timer);
  }, [activeBathBomb]);

  const enterOnsen = useCallback(
    (preferredTier: OnsenPoolTier = 'lower') => {
      const uid = walkingSpectatorIdRef.current;
      if (uid === null) return;
      cancelFishing();
      walkTargetRef.current = null;

      const occupied: string[] = [];
      onsenSoakersRef.current.forEach((v, k) => {
        if (k !== uid) occupied.push(v.seatId);
      });
      const meta = onsenMetaRef.current;
      const seat = pickAvailableOnsenSeat(occupied, preferredTier, meta.isRingRoad);
      const seatWorld = resolveOnsenSeatWorld(seat, meta.center, meta.rotY, meta.isRingRoad);
      const clampedStart = clampOnsenWadePosition({
        worldX: seatWorld.x,
        worldZ: seatWorld.z,
        tier: seatWorld.tier,
        onsenCenter: meta.center,
        onsenRotY: meta.rotY,
        isRingRoad: meta.isRingRoad,
      });

      const prevEntry = onsenSoakersRef.current.get(uid);
      onsenSoakersRef.current.set(uid, {
        seatId: seat.id,
        tier: seatWorld.tier,
        x: clampedStart.x,
        z: clampedStart.z,
        facingY: seatWorld.facingY,
        enteredAt: prevEntry?.enteredAt ?? Date.now(),
        splashedUntil: 0,
      });
      myOnsenSeatIdRef.current = seat.id;
      setMyOnsenSeatId(seat.id);
      if (!prevEntry) {
        setOnsenSoakElapsedSec(0);
        onsenSoakReadyChimedRef.current = false;
      }
      // Immediately trigger Tier-2 single-character mesh swap into Option 1 Onsen look (0-frame delay!)
      sceneIncrementalSyncRef.current?.syncPlayers(
        playersRef.current,
        rankedPlayersRef.current,
        pairedActivitiesRef.current,
        currentUserIdRef.current
      );
      setOnsenSoakerVersion((v) => v + 1);
      playOnsenBubbleSfx();

      onsenCtrlRef.current?.triggerSplash(
        { x: clampedStart.x, y: clampedStart.waterSurfaceY, z: clampedStart.z },
        null
      );

      // Smooth scenic framing showing the bather, capybaras & steaming enlarged 2-tier Onsen
      cameraLookAtRef.current.set(meta.center.x, 1.5, meta.center.z + 0.8);
      cameraTargetPosRef.current = new THREE.Vector3(
        meta.center.x + 1.4,
        10.2,
        meta.center.z + 18.8
      );

      const me = playersRef.current.find((pl) => pl.id === uid);
      const enteredPose: PlayerSavedPose = {
        x: clampedStart.x,
        z: clampedStart.z,
        rotY: seatWorld.facingY,
        onsenSeatId: seat.id,
        onsenTier: seatWorld.tier,
      };
      savedSpectatorPosRef.current[uid] = {
        x: clampedStart.x,
        y: clampedStart.waterSurfaceY,
        z: clampedStart.z,
        rotY: seatWorld.facingY,
        onsenSeatId: seat.id,
        onsenTier: seatWorld.tier,
      };
      try {
        localStorage.setItem(
          'waist_spectator_positions_v3',
          JSON.stringify({ [uid]: savedSpectatorPosRef.current[uid] })
        );
      } catch {
        // ignore
      }
      persistPlayerPoseToDb(uid, enteredPose, { force: true });
      arenaSyncRef.current?.broadcast('onsen_soak', {
        userId: uid,
        seatId: seat.id,
        tier: seatWorld.tier,
        x: Number(clampedStart.x.toFixed(2)),
        z: Number(clampedStart.z.toFixed(2)),
        facingY: Number(seatWorld.facingY.toFixed(2)),
        userName: me?.name || 'ผู้กล้า',
        userEmoji: me?.emoji || '♨️',
      });
      arenaSyncRef.current?.broadcast('move', {
        d: encodeCompactIslandMove({
          userId: uid,
          x: clampedStart.x,
          z: clampedStart.z,
          vx: 0,
          vz: 0,
          rotY: seatWorld.facingY,
          isWalking: false,
        }),
      });
      void fetchOnsenStatus(currentUserIdRef.current);
    },
    [cancelFishing, fetchOnsenStatus, persistPlayerPoseToDb]
  );

  const enterOnsenRef = useRef(enterOnsen);
  enterOnsenRef.current = enterOnsen;

  const exitOnsen = useCallback(
    (opts?: { persistToDb?: boolean; broadcast?: boolean; keepVisualSoaker?: boolean }) => {
      const shouldPersist = opts?.persistToDb !== false;
      const shouldBroadcast = opts?.broadcast !== false;
      const keepVisualSoaker = opts?.keepVisualSoaker === true;
      const uid = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
      const hadSeat = myOnsenSeatIdRef.current !== null;
      myOnsenSeatIdRef.current = null;
      setMyOnsenSeatId(null);
      setOnsenSoakElapsedSec(0);
      onsenSoakReadyChimedRef.current = false;

      if (uid !== null && !keepVisualSoaker) {
        const existed = onsenSoakersRef.current.delete(uid);
        if (existed || hadSeat) {
          // Immediately restore original player outfit & props on exit
          sceneIncrementalSyncRef.current?.syncPlayers(
            playersRef.current,
            rankedPlayersRef.current,
            pairedActivitiesRef.current,
            currentUserIdRef.current
          );
          setOnsenSoakerVersion((v) => v + 1);
          const meta = onsenMetaRef.current;
          const exitPt = resolveOnsenExitWorld(meta.center, meta.isRingRoad);
          const myMesh = charMeshMapRef.current.get(uid);
          if (myMesh) {
            myMesh.rootGroup.position.set(exitPt.x, 0.2, exitPt.z);
            myMesh.targetPos.set(exitPt.x, 0.2, exitPt.z);
            myMesh.rootGroup.rotation.y = exitPt.facingY;
          }
          savedSpectatorPosRef.current[uid] = {
            x: exitPt.x,
            y: 0.2,
            z: exitPt.z,
            rotY: exitPt.facingY,
            onsenSeatId: null,
            onsenTier: null,
          };
          if (shouldPersist) {
            try {
              localStorage.setItem(
                'waist_spectator_positions_v3',
                JSON.stringify({ [uid]: savedSpectatorPosRef.current[uid] })
              );
            } catch {
              // ignore
            }
            persistPlayerPoseToDb(
              uid,
              {
                x: exitPt.x,
                z: exitPt.z,
                rotY: exitPt.facingY,
                onsenSeatId: null,
                onsenTier: null,
              },
              { force: true }
            );
          }
          if (hadSeat && shouldBroadcast) {
            playOnsenSplashSfx();
            arenaSyncRef.current?.broadcast('onsen_soak', {
              userId: uid,
              seatId: null,
            });
            arenaSyncRef.current?.broadcast('move', {
              d: encodeCompactIslandMove({
                userId: uid,
                x: exitPt.x,
                z: exitPt.z,
                vx: 0,
                vz: 0,
                rotY: exitPt.facingY,
                isWalking: false,
              }),
            });
          }
        }
      }
    },
    [persistPlayerPoseToDb]
  );

  const handleOnsenSwitchTier = useCallback((targetTier: OnsenPoolTier) => {
    const uid = walkingSpectatorIdRef.current;
    if (uid === null) return;
    walkTargetRef.current = null;
    const currentSeat = myOnsenSeatIdRef.current;
    const occupied = Array.from(onsenSoakersRef.current.values()).map((v) => v.seatId);
    const meta = onsenMetaRef.current;
    const nextSeat = pickNextOnsenSeat(currentSeat, occupied, targetTier, meta.isRingRoad);
    const seatWorld = resolveOnsenSeatWorld(nextSeat, meta.center, meta.rotY, meta.isRingRoad);
    const clampedPos = clampOnsenWadePosition({
      worldX: seatWorld.x,
      worldZ: seatWorld.z,
      tier: seatWorld.tier,
      onsenCenter: meta.center,
      onsenRotY: meta.rotY,
      isRingRoad: meta.isRingRoad,
    });
    const prevEntry = onsenSoakersRef.current.get(uid);
    onsenSoakersRef.current.set(uid, {
      seatId: nextSeat.id,
      tier: seatWorld.tier,
      x: clampedPos.x,
      z: clampedPos.z,
      facingY: seatWorld.facingY,
      enteredAt: prevEntry?.enteredAt ?? Date.now(),
      splashedUntil: 0,
    });
    myOnsenSeatIdRef.current = nextSeat.id;
    setMyOnsenSeatId(nextSeat.id);
    playOnsenSplashSfx();

    onsenCtrlRef.current?.triggerSplash(
      { x: clampedPos.x, y: clampedPos.waterSurfaceY, z: clampedPos.z },
      null
    );
    savedSpectatorPosRef.current[uid] = {
      x: clampedPos.x,
      y: clampedPos.waterSurfaceY,
      z: clampedPos.z,
      rotY: seatWorld.facingY,
      onsenSeatId: nextSeat.id,
      onsenTier: seatWorld.tier,
    };
    try {
      localStorage.setItem(
        'waist_spectator_positions_v3',
        JSON.stringify({ [uid]: savedSpectatorPosRef.current[uid] })
      );
    } catch {
      // ignore
    }
    persistPlayerPoseToDb(
      uid,
      {
        x: clampedPos.x,
        z: clampedPos.z,
        rotY: seatWorld.facingY,
        onsenSeatId: nextSeat.id,
        onsenTier: seatWorld.tier,
      },
      { force: true }
    );
    const me = playersRef.current.find((pl) => pl.id === uid);
    arenaSyncRef.current?.broadcast('onsen_soak', {
      userId: uid,
      seatId: nextSeat.id,
      tier: seatWorld.tier,
      x: Number(clampedPos.x.toFixed(2)),
      z: Number(clampedPos.z.toFixed(2)),
      facingY: Number(seatWorld.facingY.toFixed(2)),
      userName: me?.name || 'ผู้กล้า',
      userEmoji: me?.emoji || '♨️',
    });
    arenaSyncRef.current?.broadcast('move', {
      d: encodeCompactIslandMove({
        userId: uid,
        x: clampedPos.x,
        z: clampedPos.z,
        vx: 0,
        vz: 0,
        rotY: seatWorld.facingY,
        isWalking: false,
      }),
    });
  }, [persistPlayerPoseToDb]);

  const handleOnsenSwitchTierRef = useRef(handleOnsenSwitchTier);
  handleOnsenSwitchTierRef.current = handleOnsenSwitchTier;

  const handleOnsenSplash = useCallback(() => {
    const uid = walkingSpectatorIdRef.current;
    const myEntry = uid !== null ? onsenSoakersRef.current.get(uid) : null;
    if (uid === null || !myEntry || onsenSplashCooldown) return;
    setOnsenSplashCooldown(true);
    setTimeout(() => setOnsenSplashCooldown(false), 1100);

    const myWaterY = myEntry.tier === 'upper' ? ONSEN_UPPER_WATER_Y : ONSEN_LOWER_WATER_Y;
    const fromPos = { x: myEntry.x, y: myWaterY, z: myEntry.z };

    // Pick another soaking player as splash target using their live wading position!
    let targetUid: number | null = null;
    let targetPos: { x: number; y: number; z: number } | null = null;
    let bestDist = Infinity;
    onsenSoakersRef.current.forEach((entry, otherId) => {
      if (otherId === uid) return;
      const d = Math.hypot(entry.x - myEntry.x, entry.z - myEntry.z);
      if (d < bestDist) {
        bestDist = d;
        targetUid = otherId;
        targetPos = {
          x: entry.x,
          y: entry.tier === 'upper' ? ONSEN_UPPER_WATER_Y : ONSEN_LOWER_WATER_Y,
          z: entry.z,
        };
      }
    });

    onsenCtrlRef.current?.triggerSplash(fromPos, targetPos);
    playOnsenSplashSfx();

    if (targetUid !== null) {
      const targetEntry = onsenSoakersRef.current.get(targetUid);
      if (targetEntry) {
        targetEntry.splashedUntil = performance.now() + 950;
      }
      const targetPlayer = playersRef.current.find((pl) => pl.id === targetUid);
      showToast(
        '💧',
        `สาดน้ำใส่ ${targetPlayer?.name || 'เพื่อนในบ่อ'}!`,
        'ซ่าาา! สดชื่นตื่นเต็มตากลางบ่อออนเซ็น!'
      );
    }

    const me = playersRef.current.find((pl) => pl.id === uid);
    arenaSyncRef.current?.broadcast('onsen_splash', {
      fromUserId: uid,
      fromName: me?.name || 'เพื่อนในบ่อ',
      targetUserId: targetUid,
      x: Number(fromPos.x.toFixed(2)),
      y: Number(fromPos.y.toFixed(2)),
      z: Number(fromPos.z.toFixed(2)),
      targetX: targetPos ? Number((targetPos as { x: number; y: number; z: number }).x.toFixed(2)) : null,
      targetY: targetPos ? Number((targetPos as { x: number; y: number; z: number }).y.toFixed(2)) : null,
      targetZ: targetPos ? Number((targetPos as { x: number; y: number; z: number }).z.toFixed(2)) : null,
    });
  }, [onsenSplashCooldown, showToast]);

  const handleOnsenFeedYuzu = useCallback(async () => {
    const uid = walkingSpectatorIdRef.current;
    const myEntry = uid !== null ? onsenSoakersRef.current.get(uid) : null;
    if (uid === null || !myEntry || onsenYuzuCooldown) return;
    setOnsenYuzuCooldown(true);
    setTimeout(() => setOnsenYuzuCooldown(false), 1800);

    const myWaterY = myEntry.tier === 'upper' ? ONSEN_UPPER_WATER_Y : ONSEN_LOWER_WATER_Y;
    const capyIndex = onsenCapCursorRef.current % 3;
    onsenCapCursorRef.current += 1;

    onsenCtrlRef.current?.triggerYuzuToss(
      { x: myEntry.x, y: myWaterY, z: myEntry.z },
      capyIndex
    );
    playOnsenSplashSfx();

    const me = playersRef.current.find((pl) => pl.id === uid);
    try {
      const res = await sessionFetch('/api/onsen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'feed_yuzu',
          userId: currentUserIdRef.current,
        }),
      });
      const data = await res.json();
      const quote =
        typeof data?.quote === 'string' && data.quote
          ? data.quote
          : '🍊 งั่มๆ ส้มยูซุหวานฉ่ำ คาปิบาร่าฟินสุดๆ!';
      if (typeof data?.yuzuRewardCount === 'number') {
        setOnsenDailyStatus((prev) => ({
          ...prev,
          yuzuRewardCount: data.yuzuRewardCount,
          yuzuDailyLimit: data.yuzuDailyLimit ?? prev.yuzuDailyLimit,
        }));
      }
      if (data?.coinsEarned > 0) {
        playOnsenBellSfx();
        showToast(
          '🍊',
          `คาปิบาร่าดีใจ! +${data.coinsEarned} 🪙 (${data.yuzuRewardCount}/${data.yuzuDailyLimit})`,
          quote
        );
        void fetchArenaData({ force: true });
      } else {
        showToast('🍊', 'โยนส้มยูซุให้น้องคาปิบาร่า!', quote);
      }
      arenaSyncRef.current?.broadcast('onsen_yuzu', {
        userId: uid,
        userName: me?.name || 'ผู้กล้า',
        capyIndex,
        quote,
      });
    } catch {
      showToast('🍊', 'โยนส้มยูซุให้น้องคาปิบาร่า!', 'น้องคาปิบาร่าเด้งดึ๋งรับส้มไปเทินหัวแล้ว!');
    }
  }, [onsenYuzuCooldown, showToast, fetchArenaData]);

  const handleOnsenClaimDailySoak = useCallback(async () => {
    const uid = currentUserIdRef.current;
    if (!uid || uid <= 0 || claimingOnsenSoak || onsenDailyStatus.soakClaimed) return;
    setClaimingOnsenSoak(true);
    try {
      const hTemp = bkkWeatherRef.current?.temp ?? null;
      const res = await sessionFetch('/api/onsen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'claim_soak',
          userId: uid,
          hokkaidoTempC: hTemp,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('⚠️', 'รับรางวัลเช็กอินไม่สำเร็จ', data?.error || 'กรุณาลองใหม่');
        return;
      }
      setOnsenDailyStatus((prev) => ({ ...prev, soakClaimed: true }));
      if (!data.alreadyClaimed) {
        playOnsenBellSfx();
        confetti({ particleCount: 55, spread: 68, origin: { y: 0.72 } });
        const detoxTxt =
          data.detoxRemoved > 0
            ? ` + ดีท็อกซ์คลายแต้มอิ่มมารผจญ -${data.detoxRemoved} แต้ม!`
            : '';
        const freezeTxt = data.freezeBonus > 0 ? ` (รวมโบนัสอากาศติดลบ +${data.freezeBonus} 🪙)` : '';
        showToast(
          '♨️',
          `เช็กอินออนเซ็นสำเร็จ! +${data.coinsEarned} 🪙`,
          `ตัวอุ่นผ่อนคลายพร้อมลุยต่อ${freezeTxt}${detoxTxt}`
        );
        await fetchArenaData({ force: true });
      }
    } catch {
      showToast('⚠️', 'เชื่อมต่อไม่สำเร็จ', 'กรุณาลองกดรับใหม่อีกครั้ง');
    } finally {
      setClaimingOnsenSoak(false);
    }
  }, [claimingOnsenSoak, onsenDailyStatus.soakClaimed, showToast, fetchArenaData]);

  const handleOnsenBuyBathBomb = useCallback(
    async (formulaId: OnsenBathBombId) => {
      const uid = currentUserIdRef.current;
      if (!uid || uid <= 0 || buyingBathBombId) return;
      setBuyingBathBombId(formulaId);
      try {
        const res = await sessionFetch('/api/onsen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'bath_bomb',
            userId: uid,
            formulaId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast('⚠️', 'โยนบาธบอมบ์ไม่สำเร็จ', data?.error || 'กรุณาลองใหม่');
          return;
        }
        const bomb: OnsenBathBombState = data.bathBomb;
        const def = resolveBathBombDef(bomb.formulaId);
        activeBathBombRef.current = bomb;
        setActiveBathBomb(bomb);
        onsenCtrlRef.current?.triggerBathBombBurst(bomb.formulaId);
        playOnsenBubbleSfx();
        confetti({ particleCount: 45, spread: 75, origin: { y: 0.65 } });
        showToast(
          def.icon,
          `เปลี่ยนบ่อออนเซ็นเป็น ${def.nameTh}!`,
          `${bomb.actorEmoji} ${bomb.actorName} โยนบาธบอมบ์ (-${data.cost} 🪙) ทุกคนบนเกาะเห็นเหมือนกัน 15 นาที!`
        );
        arenaSyncRef.current?.broadcast('onsen_bath_bomb', {
          formulaId: bomb.formulaId,
          actorUserId: bomb.actorUserId,
          actorName: bomb.actorName,
          actorEmoji: bomb.actorEmoji,
          expiresAtMs: bomb.expiresAtMs,
        });
        await fetchArenaData({ force: true });
      } catch {
        showToast('⚠️', 'เชื่อมต่อไม่สำเร็จ', 'กรุณาลองใหม่');
      } finally {
        setBuyingBathBombId(null);
      }
    },
    [buyingBathBombId, showToast, fetchArenaData]
  );

  const handleOnsenSubmitEgg = useCallback(
    async (tempC: number): Promise<OnsenEggClaimOutcome | null> => {
      try {
        const hTemp = bkkWeatherRef.current?.temp ?? null;
        const res = await sessionFetch('/api/onsen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'claim_egg',
            userId: currentUserIdRef.current,
            tempC,
            hokkaidoTempC: hTemp,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.result) return null;
        if (typeof data.eggRewardCount === 'number') {
          setOnsenDailyStatus((prev) => ({
            ...prev,
            eggRewardCount: data.eggRewardCount,
            eggDailyLimit: data.eggDailyLimit ?? prev.eggDailyLimit,
          }));
        }
        if (data.result.grade === 'perfect') {
          playOnsenBellSfx();
          confetti({ particleCount: 42, spread: 64, origin: { y: 0.65 } });
        } else {
          playOnsenSplashSfx();
        }
        if (data.coinsEarned > 0) {
          void fetchArenaData({ force: true });
        }
        return {
          result: data.result,
          coinsEarned: data.coinsEarned ?? 0,
          points: data.points ?? null,
          eggRewardCount: data.eggRewardCount ?? 0,
          eggDailyLimit: data.eggDailyLimit ?? ONSEN_EGG_DAILY_LIMIT,
          quotaReached: Boolean(data.quotaReached),
          guestMode: Boolean(data.guestMode),
        };
      } catch {
        return null;
      }
    },
    [fetchArenaData]
  );

  // Live 20-second daily soak countdown while soaking in the Onsen
  useEffect(() => {
    if (!myOnsenSeatId || onsenDailyStatus.soakClaimed) return;
    const uid = walkingSpectatorIdRef.current;
    const iv = setInterval(() => {
      const entry = uid !== null ? onsenSoakersRef.current.get(uid) : null;
      if (!entry) return;
      const elapsedSec = Math.max(0, (Date.now() - entry.enteredAt) / 1000);
      setOnsenSoakElapsedSec(elapsedSec);
      if (
        elapsedSec >= ONSEN_DAILY_SOAK_REQUIRED_SEC &&
        !onsenSoakReadyChimedRef.current &&
        currentUserIdRef.current &&
        currentUserIdRef.current > 0
      ) {
        onsenSoakReadyChimedRef.current = true;
        playOnsenBellSfx();
      }
    }, 250);
    return () => clearInterval(iv);
  }, [myOnsenSeatId, onsenDailyStatus.soakClaimed]);

  // Auto-exit Onsen cleanly if player opens a competitive game or enters a house
  useEffect(() => {
    if (myOnsenSeatId && (games.isAnyGameOpen || isHouseModalOpen)) {
      exitOnsen();
    }
  }, [myOnsenSeatId, games.isAnyGameOpen, isHouseModalOpen, exitOnsen]);

  useEffect(() => {
    walkingSpectatorIdRef.current = walkingSpectatorId;
    if (walkingSpectatorId === null) {
      walkTargetRef.current = null;
      isNearOceanRef.current = false;
      setIsNearOcean(false);
      isNearFoodStallRef.current = false;
      setIsNearFoodStall(false);
      isNearCafeRef.current = false;
      setIsNearCafe(false);
      games.resetAllProximities();
      isNearQuestBoardRef.current = false;
      setIsNearQuestBoard(false);
      isNearFortuneRef.current = false;
      setIsNearFortune(false);
      isNearOnsenRef.current = false;
      setIsNearOnsen(false);
      setIsOnsenEggOpen(false);
      if (myOnsenSeatIdRef.current !== null) {
        exitOnsen({ persistToDb: false, broadcast: false, keepVisualSoaker: true });
      }
      setFishingResult(null);
      cancelFishing();
    }
  }, [walkingSpectatorId, cancelFishing, exitOnsen]);

  useEffect(() => {
    const handleIncomingRealtimeEvent = (event: string, payload: any) => {
      if (!payload) return;
      if (payload._senderInstance && payload._senderInstance === clientInstanceIdRef.current) {
        return;
      }

      if (event === 'session_kick') {
        const kickedUid = Number(payload.userId || 0);
        const incomingToken = typeof payload.sessionToken === 'string' ? payload.sessionToken.trim() : '';
        const myToken = getActiveTabSessionToken();
        if (
          kickedUid > 0 &&
          kickedUid === currentUserIdRef.current &&
          incomingToken &&
          incomingToken !== myToken
        ) {
          handleForceSessionKickRef.current(
            'มีการเข้าสู่ระบบตัวละครนี้จากเครื่องอื่น เครื่องเดิมจึงถูกออกจากระบบอัตโนมัติ'
          );
        }
        return;
      }
      if (event === 'tab_takeover') {
        const incomingInst = typeof payload.instanceId === 'string' ? payload.instanceId : '';
        if (
          currentUserIdRef.current &&
          currentUserIdRef.current > 0 &&
          incomingInst &&
          incomingInst !== clientInstanceIdRef.current
        ) {
          handleForceSessionKickRef.current(
            'ตัวละครนี้ถูกเปิดใช้งานในแท็บใหม่ แท็บเดิมจึงถูกตัดการเชื่อมต่ออัตโนมัติ',
            { preserveLocalStorage: true }
          );
        }
        return;
      }

      if (event === 'move') {
        const movePkt = decodeCompactIslandMove(payload);
        if (!movePkt) return;
        if (movePkt.userId === walkingSpectatorIdRef.current) return;
        remoteLiveEventAtRef.current[movePkt.userId] = Date.now();
        // Auto-clear stale remote soak state if a remote bather walked away outside the enlarged Onsen
        if (onsenSoakersRef.current.has(movePkt.userId)) {
          const meta = onsenMetaRef.current;
          if (Math.hypot(movePkt.x - meta.center.x, movePkt.z - meta.center.z) > 12.6) {
            onsenSoakersRef.current.delete(movePkt.userId);
            setOnsenSoakerVersion((v) => v + 1);
          }
        }
        const prevSavedY = savedSpectatorPosRef.current[movePkt.userId]?.y ?? 0.2;
        const resolvedY = typeof movePkt.y === 'number' ? movePkt.y : prevSavedY;
        islandInterpolatorRef.current.recordMove(
          { ...movePkt, y: resolvedY },
          performance.now()
        );
        savedSpectatorPosRef.current[movePkt.userId] = {
          x: movePkt.x,
          y: resolvedY,
          z: movePkt.z,
          rotY: movePkt.rotY ?? 0,
        };
      } else if (event === 'hello_reply') {
        const reply = payload as IslandHelloReplyPacket;
        let replyUid: number | null = null;
        if (reply.m) {
          const movePkt = decodeCompactIslandMove(reply.m);
          if (movePkt) {
            replyUid = movePkt.userId;
            if (movePkt.userId !== walkingSpectatorIdRef.current) {
              remoteLiveEventAtRef.current[movePkt.userId] = Date.now();
              const prevSavedY = savedSpectatorPosRef.current[movePkt.userId]?.y ?? 0.2;
              const resolvedY = typeof movePkt.y === 'number' ? movePkt.y : prevSavedY;
              islandInterpolatorRef.current.recordMove(
                { ...movePkt, y: resolvedY },
                performance.now()
              );
              savedSpectatorPosRef.current[movePkt.userId] = {
                x: movePkt.x,
                y: resolvedY,
                z: movePkt.z,
                rotY: movePkt.rotY ?? 0,
              };
            }
          }
        } else if (typeof reply.u === 'number' && reply.u > 0) {
          replyUid = reply.u;
        }
        if (replyUid && replyUid !== walkingSpectatorIdRef.current && replyUid !== currentUserIdRef.current) {
          if (Array.isArray(reply.a) && typeof reply.a[0] === 'string' && typeof reply.a[1] === 'string') {
            const animType = reply.a[0];
            const label = reply.a[1];
            const targetUid = replyUid;
            setPairedActivities((prev) => {
              const existing = prev[targetUid];
              if (existing && existing.animType === animType && existing.label === label) {
                return prev;
              }
              const next = { ...prev, [targetUid]: { animType, label } };
              try {
                localStorage.setItem(
                  `waist_paired_activities_${getBangkok7AmDayKey()}`,
                  JSON.stringify(next)
                );
              } catch {
                // ignore
              }
              return next;
            });
          }
          if (
            Array.isArray(reply.f) &&
            (reply.f[0] === 'waiting' || reply.f[0] === 'bite' || reply.f[0] === 'reeling')
          ) {
            remoteFishingStateRef.current[replyUid] = {
              phase: reply.f[0],
              dx: Number(reply.f[1] ?? 0),
              dz: Number(reply.f[2] ?? 1),
              updatedAt: performance.now(),
            };
          }
          if (typeof reply.b === 'string' && reply.b.trim()) {
            remoteBusyStatusRef.current[replyUid] = {
              label: reply.b.trim(),
              updatedAt: performance.now(),
            };
          }
          if (typeof reply.o === 'string' && resolveOnsenSeatById(reply.o)) {
            const existingSoak = onsenSoakersRef.current.get(replyUid);
            const meta = onsenMetaRef.current;
            const sw = resolveOnsenSeatWorld(reply.o, meta.center, meta.rotY, meta.isRingRoad);
            const savedRemote = savedSpectatorPosRef.current[replyUid];
            const clampedInit = clampOnsenWadePosition({
              worldX: savedRemote ? savedRemote.x : sw.x,
              worldZ: savedRemote ? savedRemote.z : sw.z,
              tier: sw.tier,
              onsenCenter: meta.center,
              onsenRotY: meta.rotY,
              isRingRoad: meta.isRingRoad,
            });
            if (!existingSoak || existingSoak.seatId !== reply.o) {
              onsenSoakersRef.current.set(replyUid, {
                seatId: reply.o,
                tier: sw.tier,
                x: clampedInit.x,
                z: clampedInit.z,
                facingY: savedRemote?.rotY ?? sw.facingY,
                enteredAt: existingSoak?.enteredAt ?? Date.now(),
                splashedUntil: 0,
              });
              setOnsenSoakerVersion((v) => v + 1);
            }
          }
          if (reply.fest && typeof reply.fest === 'object') {
            activeFestivalSceneCtrlRef.current?.applyHelloReplyPayload?.(replyUid, reply.fest);
          }
        }
      } else if (event === 'guard_eject') {
        if (typeof payload.userId !== 'number') return;
        if (payload.userId !== walkingSpectatorIdRef.current) {
          remoteLiveEventAtRef.current[payload.userId] = Date.now();
        }
        const ejX = Number(payload.x);
        const ejY = Number(payload.y ?? 0.2);
        const ejZ = Number(payload.z);
        const ejRot = Number(payload.rotY ?? 0);
        savedSpectatorPosRef.current[payload.userId] = { x: ejX, y: ejY, z: ejZ, rotY: ejRot };
        islandInterpolatorRef.current.recordMove(
          {
            userId: payload.userId,
            x: ejX,
            y: ejY,
            z: ejZ,
            vx: 0,
            vz: 0,
            rotY: ejRot,
            isWalking: false,
          },
          performance.now()
        );
        const targetMesh = charMeshMapRef.current.get(payload.userId);
        if (targetMesh) {
          targetMesh.rootGroup.position.set(ejX, ejY, ejZ);
          targetMesh.targetPos.set(ejX, ejY, ejZ);
          targetMesh.rootGroup.rotation.y = ejRot;
        }
        if (payload.userId === walkingSpectatorIdRef.current) {
          walkTargetRef.current = null;
          spectatorPosDirtyRef.current = true;
          flushSavedSpectatorPositions();
          const nowT = performance.now();
          if (nowT - lastLocalEjectAtRef.current > 900) {
            lastLocalEjectAtRef.current = nowT;
            setShakeScreen(true);
            setTimeout(() => setShakeScreen(false), 450);
            if (payload.mode === 'food') {
              showToast(
                '🍖',
                'โดนพี่ยามปาอาหารอัดกระเด็น!',
                'แห่เข้าสนามพร้อมกันหลายคน พี่ยามเลยสาดหมูกรอบในจานไล่ซะเลย!'
              );
            } else {
              showToast('👮', 'โดนพี่ยามไล่ออกจากสนาม!', 'กรุณาข้ามลู่วิ่งตรงทางม้าลายเท่านั้นนะ!');
            }
          }
        }
      } else if (event === 'guard_prank') {
        const prank = GUARD_PRANKS.find((p) => p.id === payload.prankId);
        if (prank) {
          const isFreeCatPrank = Boolean(payload.isFreeCatPrank);
          const actorName = String(payload.actorName || (isFreeCatPrank ? '🌸🐱 แมวสามสีพิเศษ' : 'ผู้กล้า'));
          const actorGender = payload.actorGender === 'female' ? 'female' : 'male';
          if (isFreeCatPrank) {
            lastCatGuardPrankSyncAtRef.current = Date.now();
            guardRageRef.current = Math.min(10, guardRageRef.current + 1.8);
          } else if (actorGender === 'female') {
            guardRageRef.current = Math.max(0, guardRageRef.current - 2.6);
          } else {
            guardRageRef.current = Math.min(10, guardRageRef.current + 2.8);
          }
          guardPrankFxRef.current = {
            prank,
            actorName,
            startedAt: performance.now(),
            durationMs: 3600,
          };
          showToast(
            prank.icon,
            isFreeCatPrank ? `${actorName} แอบแกล้งพี่ยาม! (ฟรี 0 💰)` : `${actorName} แกล้งพี่ยาม!`,
            `${prank.label} — "${prank.guardSpeech}"`
          );
        }
      } else if (event === 'status') {
        if (typeof payload.userId !== 'number') return;
        const text = String(payload.statusText || '').trim();
        const targetMesh = charMeshMapRef.current.get(payload.userId);
        const bubbleEl = (targetMesh?.speechBubbleEl ??
          targetMesh?.tagEl?.querySelector('[data-speech-bubble]')) as HTMLElement | null;
        if (bubbleEl) {
          if (targetMesh) targetMesh.lastStatusText = text;
          if (text) {
            bubbleEl.textContent = `💬 ${text}`;
            bubbleEl.classList.remove('hidden');
          } else {
            bubbleEl.textContent = '';
            bubbleEl.classList.add('hidden');
          }
        }
      } else if (event === 'activity') {
        const incoming: Record<number, { animType: string; label: string }> = {};
        if (payload.updates && typeof payload.updates === 'object') {
          Object.entries(payload.updates).forEach(([k, v]: [string, any]) => {
            const uid = Number(k);
            if (!Number.isNaN(uid) && v && typeof v.animType === 'string' && typeof v.label === 'string') {
              incoming[uid] = { animType: v.animType, label: v.label };
            }
          });
        } else if (typeof payload.userId === 'number' && typeof payload.animType === 'string') {
          incoming[payload.userId] = { animType: payload.animType, label: payload.label };
        }
        if (Object.keys(incoming).length === 0) return;
        setPairedActivities((prev) => {
          const next = { ...prev, ...incoming };
          try {
            localStorage.setItem(`waist_paired_activities_${getBangkok7AmDayKey()}`, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      } else if (event === 'arena_sync') {
        // ซิงก์ทันทีเมื่อมีผู้เล่นสร้างตัวละครใหม่ เปลี่ยนบทบาท แต่งตัว หรืออัปเดตน้ำหนัก
        fetchArenaDataRef.current({ force: true });

        if (payload.actorName) {
          if (payload.reason === 'user_created') {
            showToast(
              payload.actorEmoji || '🆕',
              'ผู้เล่นใหม่เข้าสู่สนาม!',
              `${payload.actorEmoji || ''} ${payload.actorName} ${payload.detail || 'เข้าร่วมอารีน่าแล้ว!'}`
            );
          } else if (payload.reason === 'user_updated' && payload.detail) {
            showToast(
              payload.actorEmoji || '✨',
              'อัปเดตตัวละครสด!',
              `${payload.actorEmoji || ''} ${payload.actorName} ${payload.detail}`
            );
          } else if (payload.reason === 'roam_toggled' && payload.detail) {
            showToast(
              payload.actorEmoji || '🚩',
              'อัปเดตสนามสด!',
              `${payload.actorEmoji || ''} ${payload.actorName} ${payload.detail}`
            );
          } else if (payload.reason === 'legendary_fish' && payload.detail) {
            confetti({
              particleCount: 95,
              spread: 85,
              origin: { y: 0.55 },
              colors: ['#facc15', '#fb923c', '#fef08a', '#ffffff'],
            });
            showToast(
              payload.actorEmoji || '👑',
              'LEGENDARY ริมทะเล!!',
              `${payload.actorEmoji || ''} ${payload.actorName} ${payload.detail}`
            );
          } else if (payload.reason === 'gift_sent' && payload.detail) {
            confetti({ particleCount: 75, spread: 75, origin: { y: 0.6 } });
            showToast(
              '🎁',
              'มีของขวัญส่งถึงกลางสนาม!!',
              `${payload.actorEmoji || ''} ${payload.actorName} ${payload.detail}`
            );
          } else if (
            payload.reason === 'champion_checkin' &&
            Number(payload.actorId) !== currentUserIdRef.current
          ) {
            confetti({
              particleCount: 65,
              spread: 75,
              origin: { y: 0.35 },
              colors: ['#facc15', '#fb923c', '#fef08a', '#ffffff'],
            });
            showToast(
              '👑',
              'โบนัสเจ้าบัลลังก์ประจำเช้านี้!',
              `${payload.actorEmoji || '👑'} ${payload.actorName} ${payload.detail ||
              'ครองอันดับ 1 ตอน 07:00 น. รับโบนัสล็อกอิน + ใบสุ่มกาชา 1 🎫! (พรุ่งนี้รีบเดินแซงชิงมงนะ! 🔥)'
              }`
            );
          } else if (payload.reason === 'weight_logged') {
            showToast(
              '⚡',
              'อัปเดตผลภารกิจสด!',
              `${payload.actorEmoji || ''} ${payload.actorName} ส่งผลภารกิจใหม่ในสนามแล้ว!`
            );
          }
        }
      } else if (event === 'coin_claimed') {
        if (payload.spawnToken) {
          claimedTokensRef.current.add(String(payload.spawnToken));
          lunchCoinsRef.current = lunchCoinsRef.current.filter(
            (c) => c.spawnToken !== payload.spawnToken
          );
        }
        if (payload.winnerName && Number(payload.winnerId) !== currentUserIdRef.current) {
          showToast(
            '💰',
            `${payload.winnerEmoji || '⚡'} ${payload.winnerName} ไวจัด!`,
            'แย่งชิงเหรียญทองพักเที่ยงไปได้ +1 💰! รออีก 15 วินาทีเหรียญลูกใหม่จะสุ่มโผล่นะ!'
          );
          fetchArenaDataRef.current({ force: true });
        }
      } else if (handleGameRealtimeRef.current(event, payload)) {
        // Handled by modular games controller (`@/games`)
      } else if (event === 'fishing') {
        if (typeof payload.userId !== 'number') return;
        if (payload.userId === walkingSpectatorIdRef.current) return;
        const ph = payload.phase;
        if (ph === 'waiting' || ph === 'bite' || ph === 'reeling') {
          remoteFishingStateRef.current[payload.userId] = {
            phase: ph,
            dx: Number(payload.dx ?? 0),
            dz: Number(payload.dz ?? 1),
            updatedAt: performance.now(),
          };
        } else {
          delete remoteFishingStateRef.current[payload.userId];
        }
      } else if (event === 'fishing_fx') {
        if (payload.rarity && typeof payload.bobberX === 'number' && typeof payload.bobberZ === 'number') {
          fishingFxRef.current = {
            rarity: payload.rarity as FishingRarity,
            caughtId: payload.caughtId ? String(payload.caughtId) : undefined,
            startedAt: performance.now(),
            durationMs: Math.min(4000, Math.max(800, Number(payload.durationMs || 1800))),
            bobberX: payload.bobberX,
            bobberZ: payload.bobberZ,
          };
        }
      } else if (event === 'belly_rub') {
        const targetId = Number(payload.targetUserId);
        if (!targetId) return;
        const targetMesh = charMeshMapRef.current.get(targetId);
        if (targetMesh) {
          targetMesh.rubbedUntil = performance.now() + 950;
        }
        if (targetId === currentUserIdRef.current && Number(payload.actorId) !== currentUserIdRef.current) {
          const actorLabel = payload.actorName
            ? `${payload.actorEmoji || '🤚'} ${payload.actorName}`
            : 'เพื่อนในสนาม';
          showToast('🤚', `${actorLabel} แอบมาลูบพุงคุณ!`, 'จั๊กจี้เลยทีเดียว~ 😄');
        }
      } else if (event === 'busy_status') {
        const uid = Number(payload.userId);
        if (!uid) return;
        const lbl = typeof payload.label === 'string' ? payload.label.trim() : '';
        if (lbl) {
          remoteBusyStatusRef.current[uid] = { label: lbl, updatedAt: performance.now() };
        } else {
          delete remoteBusyStatusRef.current[uid];
        }
      } else if (event === 'interaction') {
        // แสดงแอนิเมชันยิงลูกไฟเติมพลัง / ไรเดอร์ส่งของกิน 3D ให้ผู้เล่นทุกคนเห็นแบบ Realtime!
        const inter = payload;
        if (typeof inter.targetUserId === 'number') {
          setRoastFeed((prev) => [
            {
              id: `i-${inter.id || Date.now()}`,
              type: inter.kind,
              user: inter.senderName || 'เพื่อนในสนาม',
              emoji: inter.senderEmoji || '📣',
              targetName: inter.targetName || '',
              targetEmoji: inter.targetEmoji || '',
              giftItem: inter.giftItem || '',
              roast: inter.message || '',
              time: new Date().toISOString(),
            },
            ...prev,
          ]);
          pendingDeliveryRef.current = {
            targetId: inter.targetUserId,
            kind: inter.kind === 'tempt' ? 'tempt' : 'cheer',
            label: `${inter.kind === 'cheer' ? '🔥' : '😈'} ${inter.giftItem || ''}`,
            startTime: performance.now(),
          };
          const nextNet = typeof inter.netPower === 'number' ? inter.netPower : null;
          const recvCoinTxt =
            inter.targetUserId === currentUserIdRef.current && inter.receiverBonusEarned > 0
              ? ` (คุณได้รับแต้มกำลังใจ +${inter.receiverBonusEarned} 💰 ด้วย!)`
              : '';
          if (inter.kind === 'cheer') {
            if (nextNet === 6) {
              showToast('⚡', `${inter.targetName} แปลงร่าง SUPER SAIYAN!!`, `${inter.senderName} เติมไฟทะลุขีดจำกัด (+6)!${recvCoinTxt}`);
            } else if (nextNet === 3) {
              showToast('🔥', `${inter.targetName} ติดโหมดไฟบูสต์!!`, `${inter.senderName} เติมเชื้อเพลิง ${inter.giftItem}!${recvCoinTxt}`);
            } else {
              showToast(
                '🔥',
                `เติมไฟให้ ${inter.targetName}! (+1)`,
                `${inter.senderName} ส่ง ${inter.giftItem}${recvCoinTxt}`
              );
            }
          } else {
            if (nextNet === -6) {
              showToast('🩷', `${inter.targetName} กลายร่างเป็นจอมมารบู!!`, `โดน ${inter.senderName} ขุนของกินทะลุพิกัด (-6)!`);
            } else if (nextNet === -3) {
              showToast('💤', `${inter.targetName} ขยายร่างเป็นคาบิก้อน!!`, `โดน ${inter.senderName} ส่ง ${inter.giftItem} จนพุงกาง (-3)!`);
            } else {
              showToast(
                '😈',
                `มารผจญบุกขุน ${inter.targetName}! (-1)`,
                `${inter.senderName} ส่ง ${inter.giftItem} ไปล่อถึงที่!`
              );
            }
          }
          // ซิงก์เกจพลัง +/- จากเซิร์ฟเวอร์ทันทีที่ลูกไฟ/ไรเดอร์ส่งถึงเป้าหมาย
          setTimeout(() => {
            fetchArenaDataRef.current({ force: true });
          }, 1150);
        }
      } else if (event === 'onsen_soak') {
        const uid = Number(payload.userId || 0);
        if (!uid || uid === walkingSpectatorIdRef.current) return;
        remoteLiveEventAtRef.current[uid] = Date.now();
        const seatId = typeof payload.seatId === 'string' ? payload.seatId : null;
        if (seatId && resolveOnsenSeatById(seatId)) {
          const prev = onsenSoakersRef.current.get(uid);
          const meta = onsenMetaRef.current;
          const sw = resolveOnsenSeatWorld(seatId, meta.center, meta.rotY, meta.isRingRoad);
          const tier: OnsenPoolTier =
            payload.tier === 'upper' || payload.tier === 'lower' ? payload.tier : sw.tier;
          const clamped = clampOnsenWadePosition({
            worldX: typeof payload.x === 'number' ? payload.x : sw.x,
            worldZ: typeof payload.z === 'number' ? payload.z : sw.z,
            tier,
            onsenCenter: meta.center,
            onsenRotY: meta.rotY,
            isRingRoad: meta.isRingRoad,
          });
          onsenSoakersRef.current.set(uid, {
            seatId,
            tier,
            x: clamped.x,
            z: clamped.z,
            facingY: typeof payload.facingY === 'number' ? payload.facingY : sw.facingY,
            enteredAt: prev?.enteredAt ?? Date.now(),
            splashedUntil: 0,
          });
          setOnsenSoakerVersion((v) => v + 1);
          onsenCtrlRef.current?.triggerSplash(
            { x: clamped.x, y: clamped.waterSurfaceY, z: clamped.z },
            null
          );
          if (!prev && payload.userName && myOnsenSeatIdRef.current) {
            showToast(
              '♨️',
              `${payload.userEmoji || '♨️'} ${payload.userName} ลงมาแช่ออนเซ็นด้วย!`,
              'เดินเล่นในบ่อหรือกดปุ่ม 💧 สาดน้ำทักทายเพื่อนได้เลย!'
            );
          }
        } else if (onsenSoakersRef.current.delete(uid)) {
          setOnsenSoakerVersion((v) => v + 1);
        }
      } else if (event === 'onsen_splash') {
        const fromPos = {
          x: Number(payload.x ?? onsenMetaRef.current.center.x),
          y: Number(payload.y ?? 0.36),
          z: Number(payload.z ?? onsenMetaRef.current.center.z),
        };
        const targetPos =
          typeof payload.targetX === 'number' && typeof payload.targetZ === 'number'
            ? {
                x: Number(payload.targetX),
                y: Number(payload.targetY ?? 0.36),
                z: Number(payload.targetZ),
              }
            : null;
        onsenCtrlRef.current?.triggerSplash(fromPos, targetPos);
        const targetUid = typeof payload.targetUserId === 'number' ? payload.targetUserId : null;
        if (targetUid !== null) {
          const entry = onsenSoakersRef.current.get(targetUid);
          if (entry) entry.splashedUntil = performance.now() + 950;
          if (targetUid === walkingSpectatorIdRef.current) {
            playOnsenSplashSfx();
            showToast(
              '💧',
              `${payload.fromName || 'เพื่อนในบ่อ'} สาดน้ำออนเซ็นใส่คุณ!`,
              'ซ่าาา! กดปุ่ม 💧 สาดน้ำเอาคืนได้เลย!'
            );
          }
        }
      } else if (event === 'onsen_yuzu') {
        const uid = Number(payload.userId || 0);
        const capyIndex = Number(payload.capyIndex ?? 0);
        const entry = uid ? onsenSoakersRef.current.get(uid) : null;
        const meta = onsenMetaRef.current;
        const fromPos = entry
          ? {
              x: entry.x,
              y: entry.tier === 'upper' ? ONSEN_UPPER_WATER_Y : ONSEN_LOWER_WATER_Y,
              z: entry.z,
            }
          : { x: meta.center.x, y: 0.36, z: meta.center.z + 4.0 };
        onsenCtrlRef.current?.triggerYuzuToss(fromPos, capyIndex);
      } else if (event === 'onsen_bath_bomb') {
        const bomb: OnsenBathBombState = getActiveBathBombState({
          formulaId: resolveBathBombDef(payload.formulaId).id,
          actorUserId: typeof payload.actorUserId === 'number' ? payload.actorUserId : null,
          actorName: String(payload.actorName ?? 'เพื่อนบนเกาะ'),
          actorEmoji: String(payload.actorEmoji ?? '♨️'),
          expiresAtMs: Number(payload.expiresAtMs ?? 0),
        });
        activeBathBombRef.current = bomb;
        setActiveBathBomb(bomb);
        onsenCtrlRef.current?.triggerBathBombBurst(bomb.formulaId);
        if (bomb.formulaId !== 'default') {
          const def = resolveBathBombDef(bomb.formulaId);
          playOnsenBubbleSfx();
          showToast(
            def.icon,
            `💣 บ่อออนเซ็นเปลี่ยนเป็น ${def.nameTh}!`,
            `${bomb.actorEmoji} ${bomb.actorName} โยนบาธบอมบ์ลงบ่อแล้ว รีบไปแช่กัน!`
          );
        }
      } else if (event === 'contract_board_sync') {
        setContractBoardSyncVersion((v) => v + 1);
      } else if (event === PHATZE_CAT_REALTIME_EVENT) {
        if (payload && typeof payload === 'object' && payload.state) {
          applyIncomingSpecialCatStateRef.current(payload.state);
        }
      } else if (event === ROAD_RAGE_REALTIME_EVENT) {
        if (payload && typeof payload === 'object' && payload.state) {
          applyIncomingRoadRageStateRef.current(payload.state);
        }
      } else if (event === ROAD_RAGE_COUNTER_EVENT) {
        const cp = payload as unknown as Partial<RoadRageCounterEventPayload>;
        const actorId = Number(cp?.actorId ?? 0);
        const actorName = String(cp?.actorName ?? 'ชาวเกาะ');
        const kind = (cp?.kind ?? 'swear_back') as RoadRageCounterKind;
        const line = String(cp?.line ?? '').trim();
        if (actorId > 0 && line) {
          showTempPlayerCounterBubble(actorId, line);
        }
        const actorMesh = actorId > 0 ? charMeshMapRef.current.get(actorId) : null;
        roadRageCtrlRef.current?.triggerCounterReaction({
          actorName,
          kind,
          actorPos: actorMesh
            ? { x: actorMesh.rootGroup.position.x, z: actorMesh.rootGroup.position.z }
            : null,
        });
        if (kind === 'call_guard') {
          roadRageGuardChaseUntilRef.current = Date.now() + 7_500;
          guardRageRef.current = Math.min(10, guardRageRef.current + 2.4);
          playGuardWhistleSfx();
          if (!isAnyGameOpenRef.current) {
            showToast(
              '🚨',
              `${actorName} ฟ้องพี่ยามจับรถซิ่ง!`,
              'พี่ยามเป่านกหวีดคว้าส้อมวิ่งไล่เฮียซิ่งแล้ว!'
            );
          }
        }
      } else if (event === PHATZE_CAT_COIN_DROP_EVENT) {
        const dropped = payload?.coin as SpecialCatDroppedCoin | undefined;
        if (dropped && typeof dropped.token === 'string') {
          const catDbg = phatzeCatCtrlRef.current?.getDebugState();
          const visualCoin: SpecialCatDroppedCoin =
            catDbg && catDbg.active
              ? { ...dropped, fromX: catDbg.position.x, fromZ: catDbg.position.z }
              : dropped;
          specialCatCoinsDataRef.current = [
            visualCoin,
            ...specialCatCoinsDataRef.current.filter((c) => c.token !== visualCoin.token),
          ];
          specialCatCoinsCtrlRef.current?.addCoin(visualCoin);
          phatzeCatCtrlRef.current?.triggerStealthCoinFlingVisual();
          if (typeof payload?.ownerPoints === 'number') {
            const nextPts = payload.ownerPoints;
            setPlayers((prev) =>
              prev.map((pl) => (pl.id === dropped.ownerUserId ? { ...pl, points: nextPts } : pl))
            );
          }
        }
      } else if (event === PHATZE_CAT_COIN_CLAIMED_EVENT) {
        const tok = String(payload?.token ?? '');
        if (tok) {
          specialCatCoinsDataRef.current = specialCatCoinsDataRef.current.filter(
            (c) => c.token !== tok
          );
          specialCatCoinsCtrlRef.current?.removeCoin(tok);
        }
      } else if (event === PEER_LEAVE_REALTIME_EVENT) {
        const leavingUid = Number(payload.userId || 0);
        if (leavingUid > 0 && leavingUid !== currentUserIdRef.current) {
          delete remoteBusyStatusRef.current[leavingUid];
          delete remoteFishingStateRef.current[leavingUid];
        }
      } else if (ALL_FESTIVAL_REALTIME_EVENTS.includes(event)) {
        handleFestivalRealtimeRef.current(event, payload);
      }
    };

    const buildMyHelloReplyPacket = (): IslandHelloReplyPacket | null => {
      const myWalkId = walkingSpectatorIdRef.current;
      const myUserId =
        currentUserIdRef.current && currentUserIdRef.current > 0
          ? currentUserIdRef.current
          : null;
      const myMesh = myWalkId !== null ? charMeshMapRef.current.get(myWalkId) : null;
      const worldTag: 'cloud' | 'island' =
        activeFestivalSceneCtrlRef.current?.replacesIslandWorld ? 'cloud' : 'island';

      if (myWalkId !== null && myMesh) {
        const reply: IslandHelloReplyPacket = {
          w: worldTag,
          m: encodeCompactIslandMove({
            userId: myWalkId,
            x: myMesh.rootGroup.position.x,
            z: myMesh.rootGroup.position.z,
            vx: 0,
            vz: 0,
            rotY: myMesh.rootGroup.rotation.y,
            isWalking: false,
          }),
          a: [String(myMesh.workoutType || 'cheer'), String(myMesh.activityLabel || '')],
        };
        const fPhase = fishingPhaseRef.current;
        if (fPhase === 'waiting' || fPhase === 'bite' || fPhase === 'reeling') {
          reply.f = [
            fPhase,
            Number(oceanDirRef.current.dx.toFixed(2)),
            Number(oceanDirRef.current.dz.toFixed(2)),
          ];
        }
        if (myBusyLabelRef.current && myUserId) {
          reply.b = myBusyLabelRef.current;
        }
        if (myOnsenSeatIdRef.current) {
          reply.o = myOnsenSeatIdRef.current;
        }
        const myFestReply = activeFestivalSceneCtrlRef.current?.getHelloReplyPayload?.();
        if (myFestReply) {
          reply.fest = myFestReply;
        }
        return reply;
      }

      if (myUserId !== null) {
        const reply: IslandHelloReplyPacket = {
          u: myUserId,
          w: worldTag,
        };
        if (myBusyLabelRef.current) {
          reply.b = myBusyLabelRef.current;
        }
        if (myOnsenSeatIdRef.current) {
          reply.o = myOnsenSeatIdRef.current;
        }
        const myFestReply = activeFestivalSceneCtrlRef.current?.getHelloReplyPayload?.();
        if (myFestReply) {
          reply.fest = myFestReply;
        }
        return reply;
      }

      return null;
    };

    // 1. Dual-layer ArenaRealtimeSync: BroadcastChannel('waist-arena-local-sync') + Singleton Supabase WebSocket ('waist-arena-live')
    //    พร้อมระบบ Jittered Single-Packet hello_reply (50–350ms) และ Idle Auto-Sleep (3 นาที — ไม่ตัดสายระหว่างแข่งมินิเกม)
    const IDLE_REALTIME_SLEEP_MS = 3 * 60 * 1000;
    let idleSleepTimer: ReturnType<typeof setTimeout> | null = null;
    let effectDestroyed = false;
    let peerLeaveEmittedForUid: number | null = null;

    const arenaSync = new ArenaRealtimeSync({
      channelName: 'waist-arena-live',
      localChannelName: 'waist-arena-local-sync',
      clientInstanceId: clientInstanceIdRef.current,
      events: [
        'move',
        'hello_reply',
        PEER_LEAVE_REALTIME_EVENT,
        'guard_eject',
        'guard_prank',
        'status',
        'activity',
        'arena_sync',
        'coin_claimed',
        'interaction',
        'fishing',
        'fishing_fx',
        'belly_rub',
        'busy_status',
        'session_kick',
        'contract_board_sync',
        PHATZE_CAT_REALTIME_EVENT,
        PHATZE_CAT_COIN_DROP_EVENT,
        PHATZE_CAT_COIN_CLAIMED_EVENT,
        ROAD_RAGE_REALTIME_EVENT,
        ROAD_RAGE_COUNTER_EVENT,
        ...ALL_ONSEN_REALTIME_EVENTS,
        ...ALL_FESTIVAL_REALTIME_EVENTS,
        ...ALL_GAME_REALTIME_EVENTS,
      ],
      onEvent: handleIncomingRealtimeEvent,
      shouldAllowSleep: () => !isAnyGameOpenRef.current,
      helloReplyJitter: true,
      onSubscriptionChange: (subscribed) => {
        realtimeSubscribedRef.current = subscribed;
      },
      onSubscribed: (sendRemoteOnly) => {
        if (pendingSessionKickRef.current) {
          const pending = pendingSessionKickRef.current;
          pendingSessionKickRef.current = null;
          sendRemoteOnly('session_kick', {
            userId: pending.userId,
            sessionToken: pending.sessionToken,
          });
        }
        // Announce our own starting pose or signed-in spectator presence immediately
        const announce = buildMyHelloReplyPacket();
        if (announce) {
          sendRemoteOnly('hello_reply', announce as Record<string, unknown>);
        }
      },
      onHelloRequest: (sendDirect) => {
        const reply = buildMyHelloReplyPacket();
        if (!reply) return;
        sendDirect('hello_reply', reply as Record<string, unknown>);
      },
    });
    arenaSyncRef.current = arenaSync;
    arenaSync.connect();

    if (currentUserIdRef.current && currentUserIdRef.current > 0) {
      arenaSync.sendLocalOnly('tab_takeover', {
        userId: currentUserIdRef.current,
        instanceId: clientInstanceIdRef.current,
      });
    }

    // ดักจับการเปิดแท็บใหม่ซ้อนในเบราว์เซอร์เดียวกันผ่าน localStorage event
    const onStorageChange = (ev: StorageEvent) => {
      const myUid = currentUserIdRef.current;
      if (!myUid || myUid <= 0) return;
      if (ev.key === STORAGE_ACTIVE_INSTANCE_KEY) {
        if (ev.newValue && ev.newValue !== clientInstanceIdRef.current) {
          handleForceSessionKickRef.current(
            'ตัวละครนี้ถูกเปิดใช้งานในแท็บใหม่ แท็บเดิมจึงถูกตัดการเชื่อมต่ออัตโนมัติ',
            { preserveLocalStorage: true }
          );
        } else if (ev.newValue === null) {
          handleForceSessionKickRef.current(
            'ออกจากระบบจากอีกแท็บหนึ่งแล้ว',
            { preserveLocalStorage: true }
          );
        }
      } else if (ev.key === STORAGE_SESSION_TOKEN_KEY) {
        const myToken = getActiveTabSessionToken();
        if (ev.newValue && myToken && ev.newValue !== myToken) {
          handleForceSessionKickRef.current(
            'มีการเข้าสู่ระบบใหม่ในแท็บอื่น แท็บเดิมจึงถูกตัดการเชื่อมต่ออัตโนมัติ',
            { preserveLocalStorage: true }
          );
        }
      }
    };
    window.addEventListener('storage', onStorageChange);

    // 2. Smart Background Diff-Polling + Tab Focus Sync (ยืดรอบเป็น 25 วิเมื่อ Realtime ทำงานอยู่ และพักขณะเล่นมินิเกมเพื่อไม่ให้กระตุก)
    let pollTick = 0;
    const pollInterval = setInterval(() => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        !isAnyGameOpenRef.current
      ) {
        pollTick++;
        if (realtimeSubscribedRef.current && pollTick % 5 !== 0) {
          return;
        }
        fetchArenaDataRef.current();
      }
    }, 5000);

    const FOCUS_FETCH_COOLDOWN_MS = 4000;
    const onVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastArenaFetchAtRef.current < FOCUS_FETCH_COOLDOWN_MS) {
          return;
        }
        lastArenaFetchAtRef.current = now;
        fetchArenaDataRef.current();
      } else if (document.visibilityState === 'hidden') {
        flushSavedSpectatorPositions(true, { keepalive: true, syncDb: true });
      }
    };
    const emitPeerLeaveOnce = () => {
      const leavingUid =
        walkingSpectatorIdRef.current ??
        (currentUserIdRef.current && currentUserIdRef.current > 0
          ? currentUserIdRef.current
          : null);
      if (leavingUid && leavingUid > 0 && peerLeaveEmittedForUid !== leavingUid) {
        peerLeaveEmittedForUid = leavingUid;
        arenaSync.broadcast(PEER_LEAVE_REALTIME_EVENT, { userId: leavingUid });
      }
    };
    const onPageHide = () => {
      const syncedPose = flushSavedSpectatorPositions(true, { keepalive: true, syncDb: true });
      if (!syncedPose) {
        persistLastSeenPresenceToDb(currentUserIdRef.current, { keepalive: true });
      }
      emitPeerLeaveOnce();
    };
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    // 3. Idle Hidden-Tab Auto-Sleep (พักสายอัตโนมัติหลังพับจอทิ้งไว้ 3 นาที เฉพาะตอนไม่ได้เปิดมินิเกม)
    const syncRealtimeIdleSleep = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        if (!idleSleepTimer) {
          idleSleepTimer = setTimeout(() => {
            idleSleepTimer = null;
            if (!effectDestroyed && document.visibilityState === 'hidden') {
              arenaSync.sleepRemote();
            }
          }, IDLE_REALTIME_SLEEP_MS);
        }
      } else {
        if (idleSleepTimer) {
          clearTimeout(idleSleepTimer);
          idleSleepTimer = null;
        }
        if (arenaSync.isRemoteSleeping()) {
          arenaSync.wakeRemote();
        }
      }
    };
    window.addEventListener('focus', syncRealtimeIdleSleep);
    document.addEventListener('visibilitychange', syncRealtimeIdleSleep);

    return () => {
      effectDestroyed = true;
      realtimeSubscribedRef.current = false;
      if (idleSleepTimer) {
        clearTimeout(idleSleepTimer);
        idleSleepTimer = null;
      }
      clearInterval(pollInterval);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('focus', syncRealtimeIdleSleep);
      window.removeEventListener('storage', onStorageChange);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', syncRealtimeIdleSleep);
      flushSavedSpectatorPositions();
      emitPeerLeaveOnce();
      arenaSync.dispose();
      if (arenaSyncRef.current === arenaSync) {
        arenaSyncRef.current = null;
      }
    };
  }, [showToast, flushSavedSpectatorPositions, persistLastSeenPresenceToDb]);

  useEffect(() => {
    let cancelled = false;
    const syncHokkaidoWeather = async () => {
      const nextWeather = await fetchHokkaidoHybridWeather();
      if (!nextWeather || cancelled) return;
      bkkWeatherRef.current = nextWeather;
      setBkkWeather(nextWeather);
    };

    // Re-evaluate Hokkaido JST clock & Thai dayPhase every minute so dawn/day/dusk/night transitions stay punctual
    const syncThaiClockPhase = () => {
      setHokkaidoTimeJst(getHokkaidoTimeLabelJst());
      const cur = bkkWeatherRef.current;
      if (!cur) return;
      const nextPhase = getBangkokDayPhase();
      if (nextPhase !== cur.dayPhase) {
        const updated: HokkaidoWeatherSnapshot = {
          ...cur,
          dayPhase: nextPhase,
          isDay: nextPhase !== 'night',
        };
        bkkWeatherRef.current = updated;
        setBkkWeather(updated);
      }
    };

    syncThaiClockPhase();
    void syncHokkaidoWeather();
    const weatherTimer = setInterval(syncHokkaidoWeather, 10 * 60 * 1000);
    const clockTimer = setInterval(syncThaiClockPhase, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(weatherTimer);
      clearInterval(clockTimer);
    };
  }, []);

  useEffect(() => {
    preloadBgm(DEFAULT_ISLAND_BGM_TRACK);
    return () => {
      stopBgm();
    };
  }, []);

  const toggleMusic = useCallback(() => {
    setIsMusicOn((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('waist_bgm_muted', next ? '0' : '1');
      } catch {
        // ignore storage error
      }
      if (next) startBgm(festival.activeBgmTrackRef.current ?? DEFAULT_ISLAND_BGM_TRACK);
      else stopBgm();
      return next;
    });
  }, [festival.activeBgmTrackRef]);

  const competitors = React.useMemo(
    () => players.filter((p) => p.role !== 'spectator'),
    [players]
  );

  const rankedPlayers = React.useMemo(() => {
    const seasonStepTarget = activeSeason?.stepTarget || 300000;
    return competitors
      .map((p) => {
        const gType = p.goalType || 'weight_loss';
        const sVal = p.startVal ?? p.startWeight;
        const cVal = p.currentVal ?? p.currentWeight;
        const tVal = p.targetVal ?? p.goalWeight;
        const hasOwnVals =
          typeof sVal === 'number' && typeof cVal === 'number' && typeof tVal === 'number';
        const { pct: sidePct, diffLabel } = hasOwnVals
          ? computeGoalProgress(gType, sVal, cVal, tVal)
          : {
            pct: p.sideGoalProgressPct ?? 0,
            diffLabel: p.diffLabel ?? '',
          };

        const stepCount = Math.max(0, Number(p.stepCount ?? 0));
        const stepTarget = Math.max(1000, Number(p.stepTarget ?? seasonStepTarget));
        const stepPct =
          typeof p.stepProgressPct === 'number'
            ? p.stepProgressPct
            : Math.round((stepCount / stepTarget) * 1000) / 10;

        // ลู่วิ่ง 3D และอันดับอิงจาก Step Challenge (เป้าหลัก) ส่วนรูปร่าง 3D ยังอิงจาก BMI & ภารกิจรอง
        const progressRatio = Math.max(0, Math.min(1, stepPct / 100));
        const sideRatio = Math.max(0, Math.min(1, sidePct / 100));
        const negRatio = sidePct < 0 ? Math.min(1, Math.abs(sidePct) / 45) : 0;

        let bellyScale = 1.0;
        let muscleScale = 1.0;
        const hasBmiScale = typeof p.bmiBellyScale === 'number';
        if (gType === 'muscle_gain') {
          bellyScale = hasBmiScale
            ? Math.max(0.88, Math.min(1.45, p.bmiBellyScale! * 0.94))
            : 1.04;
          muscleScale = Math.max(0.92, 1.05 + sideRatio * 0.65 - negRatio * 0.12);
        } else if (hasBmiScale) {
          bellyScale = Math.max(
            0.75,
            Math.min(1.55, p.bmiBellyScale!)
          );
          if (gType === 'reps_accumulate' || gType === 'distance_accumulate') {
            muscleScale = 1.1 + sideRatio * 0.25;
          }
        } else if (gType === 'weight_loss') {
          bellyScale = Math.max(0.78, Math.min(1.55, 1.25 - sideRatio * 0.42 + negRatio * 0.25));
        } else if (gType === 'weight_gain') {
          bellyScale = Math.max(0.76, Math.min(1.45, 0.86 + sideRatio * 0.45 - negRatio * 0.08));
        } else {
          bellyScale = 0.94;
          muscleScale = 1.1 + sideRatio * 0.25;
        }

        return {
          ...p,
          goalType: gType,
          stepCount,
          stepTarget,
          stepProgressPct: stepPct,
          sideGoalProgressPct: sidePct,
          progressPct: stepPct,
          diffLabel,
          lostKg: hasOwnVals ? Number((sVal - cVal).toFixed(1)) : undefined,
          pctLost: sidePct,
          progressRatio,
          bellyScale,
          muscleScale,
        };
      })
      .sort(
        (a, b) =>
          (b.stepProgressPct ?? 0) - (a.stepProgressPct ?? 0) ||
          (b.stepCount ?? 0) - (a.stepCount ?? 0) ||
          (b.sideGoalProgressPct ?? 0) - (a.sideGoalProgressPct ?? 0)
      );
  }, [competitors, activeSeason]);

  const top7ChaserIdSet = React.useMemo(
    () => new Set(selectTopActiveStepChasers(rankedPlayers, 7).activeChasers.map((c) => c.id)),
    [rankedPlayers]
  );

  const petWalkingUserIds = React.useMemo(() => {
    const ids = new Set<number>();
    players.forEach((pl) => {
      if (pl.isRoaming && top7ChaserIdSet.has(pl.id) && resolvePlayerPetType(pl) !== 'none') {
        ids.add(pl.id);
      }
    });
    return ids;
  }, [players, top7ChaserIdSet]);

  const currentUserProfile = players.find((pl) => pl.id === currentUserId) ?? null;
  const canTogglePetWalk = Boolean(
    currentUserProfile &&
    top7ChaserIdSet.has(currentUserProfile.id) &&
    resolvePlayerPetType(currentUserProfile) !== 'none'
  );
  const isCurrentUserWalkingPet = Boolean(canTogglePetWalk && currentUserProfile?.isRoaming);

  const specialCatActiveOwnerId = React.useMemo(() => {
    const windowActive = isPhatzeSpecialCatWindowActive(specialCatClockTick, {
      previewOverride: specialCatPreview,
      scheduleOverride: specialCatState.scheduleOverride,
    });
    if (!windowActive) return null;
    const owner = resolvePhatzeSpecialCatOwner(players, rankedPlayers, specialCatState);
    return owner ? owner.id : null;
  }, [players, rankedPlayers, specialCatState, specialCatPreview, specialCatClockTick]);
  specialCatActiveOwnerIdRef.current = specialCatActiveOwnerId;

  const roadRageActiveOwnerId = React.useMemo(() => {
    if (!isRoadRageVehicleActive(roadRageState)) return null;
    const owner = resolveRoadRageTargetOwner(
      players,
      rankedPlayers,
      roadRageState,
      specialCatActiveOwnerId
    );
    return owner ? owner.id : null;
  }, [players, rankedPlayers, roadRageState, specialCatActiveOwnerId]);
  roadRageActiveOwnerIdRef.current = roadRageActiveOwnerId;

  // ลายเซ็นเฉพาะฟิลด์ที่ส่งผลต่อโมเดลและตำแหน่ง 3D ในสนาม เพื่อไม่ให้ฉาก 3D ถูกรีเซ็ตหากเปลี่ยนแค่แต้มหรือข้อความพูดคุย
  const sceneSignature = React.useMemo(() => {
    return JSON.stringify(
      players.map((p) => [
        p.id,
        p.name,
        p.emoji,
        p.colorHex,
        p.bandColor,
        p.accessory,
        p.role,
        p.isRoaming,
        p.workoutType,
        p.petType,
        p.goalType,
        p.startVal,
        p.currentVal,
        p.targetVal,
        p.stepCount,
        p.stepTarget,
        p.stepProgressPct,
        p.sideGoalProgressPct,
        p.progressPct,
        p.bmiBellyScale,
        p.species,
        p.breed,
        p.themeId,
        p.equipHat,
        p.equipFace,
        p.equipArmor,
        p.equipWeapon,
        p.equipWings,
        p.equipAura,
        p.equipPetGear,
        p.equipMount,
        p.equipMarker,
        JSON.stringify(p.propColors || {}),
        p.cheerCount,
        p.temptCount,
      ])
    );
  }, [players]);

  const rankedPlayersRef = useRef(rankedPlayers);
  rankedPlayersRef.current = rankedPlayers;

  const sceneIncrementalSyncRef = useRef<{
    syncPlayers: (
      nextPlayers: Player[],
      nextRanked: typeof rankedPlayers,
      nextPaired: Record<number, { animType: string; label: string }>,
      nextCurrentUserId: number | null
    ) => void;
    syncHouses: (nextHouses: PublicIslandHouse[]) => void;
  } | null>(null);

  const autoFocusedUserIdRef = useRef<number | null>(null);

  const resolveCameraTargetMesh = useCallback((preferredPlayerId?: number | null): THREE.Object3D | null => {
    const meshes = charMeshesRef.current || [];
    if (meshes.length === 0) return null;
    const candidateIds = [
      preferredPlayerId,
      walkingSpectatorIdRef.current,
      currentUserIdRef.current,
      leaderIdRef.current,
    ];
    for (const cid of candidateIds) {
      if (cid && cid > 0) {
        const found = charMeshMapRef.current.get(cid);
        if (found?.rootGroup) {
          return found.rootGroup as THREE.Object3D;
        }
      }
    }
    return (meshes[0]?.rootGroup as THREE.Object3D | undefined) ?? null;
  }, []);

  const focusOnCharacter = useCallback(
    (playerId: number) => {
      const charObj = charMeshMapRef.current.get(playerId);
      if (!charObj) return;
      if (cameraModeRef.current === 'follow' || cameraModeRef.current === 'closeup') {
        cameraCtrlRef.current?.setMode(cameraModeRef.current, charObj.rootGroup);
        return;
      }
      const pos = charObj.rootGroup.position;
      cameraLookAtRef.current.set(pos.x, 1.6, pos.z);
      cameraTargetPosRef.current = new THREE.Vector3(pos.x, 5.4, pos.z + 7.8);
    },
    []
  );

  // Auto-focus camera onto the signed-in player's 3D character once on entry / character switch
  useEffect(() => {
    if (!currentUserId || currentUserId <= 0) {
      autoFocusedUserIdRef.current = null;
      return;
    }
    if (!initialArenaReady) return;
    if (autoFocusedUserIdRef.current === currentUserId) return;
    if (charMeshMapRef.current.has(currentUserId)) {
      autoFocusedUserIdRef.current = currentUserId;
      focusOnCharacter(currentUserId);
    }
  }, [initialArenaReady, currentUserId, players, focusOnCharacter]);

  const openRadialActivityMenu = useCallback((cx: number, cy: number) => {
    const pool = [...FIT_ACTIVITIES, ...EAT_ACTIVITIES];
    const seen = new Set<string>();
    const shuffled = pool
      .slice()
      .sort(() => Math.random() - 0.5)
      .filter((item) => {
        if (seen.has(item.animType)) return false;
        seen.add(item.animType);
        return true;
      })
      .slice(0, 6);
    const headerHeight = headerRef.current
      ? Math.max(48, Math.round(headerRef.current.getBoundingClientRect().bottom))
      : 64;
    const halfSize = 130; // RadialMenu 260px / 2
    const minX = halfSize + 16;
    const maxX = window.innerWidth - halfSize - 16;
    const minY = headerHeight + halfSize + 16;
    const maxY = window.innerHeight - halfSize - 16;
    const x = minX <= maxX ? Math.max(minX, Math.min(maxX, cx)) : window.innerWidth / 2;
    const y =
      minY <= maxY ? Math.max(minY, Math.min(maxY, cy)) : (headerHeight + window.innerHeight) / 2;
    setRadialMenu({ x, y, options: shuffled });
  }, []);

  const openGuardPrankMenu = useCallback((cx: number, cy: number) => {
    const headerHeight = headerRef.current
      ? Math.max(48, Math.round(headerRef.current.getBoundingClientRect().bottom))
      : 64;
    const halfSize = 143; // GuardPrankMenu 285px / 2
    const minX = halfSize + 16;
    const maxX = window.innerWidth - halfSize - 16;
    const minY = headerHeight + halfSize + 16;
    const maxY = window.innerHeight - halfSize - 16;
    const x = minX <= maxX ? Math.max(minX, Math.min(maxX, cx)) : window.innerWidth / 2;
    const y =
      minY <= maxY ? Math.max(minY, Math.min(maxY, cy)) : (headerHeight + window.innerHeight) / 2;
    setGuardPrankMenu({ x, y, options: pickRandomGuardPranks(6) });
  }, []);

  const handleTriggerGuardPrank = useCallback(
    async (prank: GuardPrank) => {
      const uid = currentUserId;
      if (!uid || uid <= 0) {
        showToast('🔒', 'กรุณาเข้าสู่ระบบก่อน', 'เข้าสู่ระบบเพื่อใช้แต้มแกล้งพี่ยาม!');
        return;
      }
      if (prankingGuard) return;
      setPrankingGuard(true);
      try {
        const res = await sessionFetch('/api/guard-prank', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: uid, prankId: prank.id }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast('💰', 'แกล้งพี่ยามไม่สำเร็จ', data.error || 'แต้มไม่พอหรือเกิดข้อผิดพลาด');
          return;
        }
        const me = playersRef.current.find((p) => p.id === uid);
        const actorName = me?.name || 'ผู้กล้า';
        const actorGender = data.actorGender === 'female' || me?.gender === 'female' ? 'female' : 'male';
        if (actorGender === 'female') {
          guardRageRef.current = Math.max(0, guardRageRef.current - 2.6);
        } else {
          guardRageRef.current = Math.min(10, guardRageRef.current + 2.8);
        }
        if (typeof data.points === 'number') {
          setPlayers((prev) => prev.map((p) => (p.id === uid ? { ...p, points: data.points } : p)));
        }
        setGuardPrankMenu(null);
        guardPrankFxRef.current = {
          prank,
          actorName,
          startedAt: performance.now(),
          durationMs: 3600,
        };
        setShakeScreen(true);
        setTimeout(() => setShakeScreen(false), 450);
        cameraCtrlRef.current?.triggerActionZoom(1.1, 450);
        confetti({
          particleCount: 70,
          spread: 85,
          origin: { y: 0.6 },
          colors: ['#facc15', '#ef4444', '#f472b6', '#38bdf8'],
        });
        showToast(
          prank.icon,
          `แกล้งพี่ยามสำเร็จ! (-${prank.cost} 💰)`,
          `${prank.label} • พี่ยามร้อง: "${prank.guardSpeech}"`
        );
        broadcastRealtimeEvent('guard_prank', {
          prankId: prank.id,
          actorId: uid,
          actorName,
          actorGender,
        });
      } catch {
        showToast('❌', 'เชื่อมต่อไม่สำเร็จ', 'ลองใหม่อีกครั้งนะ');
      } finally {
        setPrankingGuard(false);
      }
    },
    [currentUserId, prankingGuard, showToast, broadcastRealtimeEvent]
  );

  const applySpectatorActivity = useCallback(
    (act: SpectatorActivity) => {
      if (!currentUserId) return;
      setPairedActivities((prev) => {
        const next = {
          ...prev,
          [currentUserId]: { animType: act.animType, label: act.label },
        };
        try {
          localStorage.setItem(`waist_paired_activities_${getBangkok7AmDayKey()}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setRadialMenu(null);
      broadcastRealtimeEvent('activity', {
        userId: currentUserId,
        animType: act.animType,
        label: act.label,
      });
      showToast('🕺', 'เปลี่ยนท่าทางแล้ว!', act.label);
    },
    [currentUserId, broadcastRealtimeEvent, showToast]
  );

  const openCreateModal = useCallback(() => {
    setJoinMode('create');
    setWardrobeInitialTab('armor');
    setEditingPlayerId(null);
    setJoinRole('competitor');
    setJoinWorkout('fit');
    setJoinPet('none');
    setJoinName('');
    setJoinEmoji('🐰');
    setJoinColor('#F8FAFC');
    setJoinAccessory('headband');
    setJoinBandColor('#FFE600');
    setJoinSpecies('bunny');
    setJoinThemeId('none');
    setJoinEquipHat('hat_red_bow');
    setJoinEquipFace('face_none');
    setJoinEquipArmor('armor_snow_dress');
    setJoinEquipWeapon('weapon_none');
    setJoinEquipWings('wings_none');
    setJoinEquipAura('aura_none');
    setJoinEquipPetGear('pet_none');
    setJoinEquipMount('mount_none');
    setJoinEquipMarker('marker_wood');
    setJoinPropColors({});
    setJoinGoalType('weight_loss');
    setJoinPin('');
    setJoinStatus('');
    setJoinStart('');
    setJoinGoal('');
    setJoinBodyWeight('');
    setJoinHeightCm('');
    setJoinGender('female');
    setJoinError('');
    setIsJoinOpen(true);
  }, []);

  const openWardrobeModal = useCallback(
    (p: Player, tab: ShopCategory | 'gacha' = 'armor') => {
      if (
        tab === 'gacha' &&
        trySabotageCoinActivityRef.current('gacha', () => openWardrobeModal(p, tab))
      ) {
        return;
      }
      setJoinMode('edit');
      setWardrobeInitialTab(tab);
      setEditingPlayerId(p.id);
      setJoinRole('competitor');
      setJoinWorkout(isEatPath(p.workoutType) ? 'eat' : 'fit');
      setJoinPet(p.petType || 'none');
      setJoinGoalType((p.goalType as GoalType) || 'weight_loss');
      const sVal = p.startVal ?? p.startWeight ?? 0;
      const tVal = p.targetVal ?? p.goalWeight ?? 0;
      const isCumulativeGoal = p.goalType === 'reps_accumulate' || p.goalType === 'distance_accumulate';
      const bwVal = p.bodyWeight ?? (!isCumulativeGoal ? (p.currentVal ?? p.currentWeight ?? sVal) : 0);
      const hVal = p.heightCm ?? 0;
      setJoinStart(p.id === currentUserId && sVal > 0 ? String(sVal) : '');
      setJoinGoal(p.id === currentUserId && tVal > 0 ? String(tVal) : '');
      setJoinBodyWeight(p.id === currentUserId && bwVal > 0 ? String(bwVal) : '');
      setJoinHeightCm(p.id === currentUserId && hVal > 0 ? String(hVal) : '');
      setJoinGender(p.id === currentUserId && p.gender === 'male' ? 'male' : 'female');
      setJoinName(p.name);
      setJoinEmoji(p.emoji);
      setJoinColor(p.colorHex || '#F8FAFC');
      setJoinAccessory(p.accessory || 'headband');
      setJoinBandColor(p.bandColor || '#FFE600');
      setJoinSpecies(p.breed || p.species || 'bunny');
      setJoinThemeId(p.themeId || 'none');
      setJoinEquipHat(p.equipHat || 'none');
      setJoinEquipFace(p.equipFace || 'face_none');
      setJoinEquipArmor(p.equipArmor || 'armor_none');
      setJoinEquipWeapon(p.equipWeapon || 'weapon_none');
      setJoinEquipWings(p.equipWings || 'wings_none');
      setJoinEquipAura(p.equipAura || 'aura_none');
      setJoinEquipPetGear(p.equipPetGear || 'pet_none');
      setJoinEquipMount(p.equipMount || 'mount_none');
      setJoinEquipMarker(p.equipMarker || 'marker_wood');
      setJoinPropColors(p.propColors || {});
      setJoinPin('');
      setJoinStatus(p.statusText || '');
      setJoinError('');
      setIsJoinOpen(true);
    },
    [currentUserId]
  );

  const openEditModal = useCallback(
    (p: Player) => {
      clickedPlayerIdRef.current = p.id;
      focusOnCharacter(p.id);
      if (p.role !== 'spectator') {
        setBoardTargetId(p.id);
        setBoardMessage('');
        setActionTargetPlayer(p);
        return;
      }
      if (p.id !== currentUserId) {
        return;
      }
      openWardrobeModal(p);
    },
    [focusOnCharacter, currentUserId, openWardrobeModal]
  );

  const getOverviewFocusCenterX = () => {
    return islandBoundsRef.current.centerX;
  };

  const getOverviewCameraPos = (centerXOverride?: number) => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : 720;
    const cx = centerXOverride !== undefined ? centerXOverride : getOverviewFocusCenterX();
    // Centered Hokkaido Winter Ring-Road Island (164×112):
    // Default overview starts at azimuth = 0 (due South -> due North) at (0, 46, 68) looking at (0, 1.5, 0), with free 360° OrbitControls rotation.
    const aspect = vw / vh;
    const aspectScale = aspect < 1.55 ? Math.min(1.65, 1.55 / Math.max(0.55, aspect)) : 1.0;
    const totalPlots = computeVillageTotalPlotCount(islandHouses.map((h) => h.plotIndex));
    const rowPull = totalPlots > 5 ? 9 : 0;
    return new THREE.Vector3(
      cx,
      (46 + rowPull) * aspectScale,
      (68 + rowPull * 1.15) * aspectScale
    );
  };

  const handleSwitchCameraMode = useCallback(
    (nextMode: CameraMode, preferredPlayerId?: number | null) => {
      cameraModeRef.current = nextMode;
      setCameraModeUi(nextMode);
      gameUiStore.setCameraState({ cameraMode: nextMode });
      cameraTargetPosRef.current = null;
      const ctrl = cameraCtrlRef.current;
      const orbit = controlsRef.current;
      if (nextMode === 'overview') {
        clickedPlayerIdRef.current = null;
        const focusX = getOverviewFocusCenterX();
        const overviewPos = getOverviewCameraPos(focusX);
        const overviewTarget = new THREE.Vector3(focusX, 1.5, 0);
        cameraLookAtRef.current.copy(overviewTarget);
        if (orbit) {
          orbit.enabled = true;
          orbit.target.copy(overviewTarget);
        }
        if (ctrl) {
          ctrl.setOverviewPose(overviewPos, overviewTarget, 45);
          ctrl.setMode('overview');
        } else {
          cameraTargetPosRef.current = overviewPos;
        }
        return;
      }

      if (orbit) {
        ctrl?.syncFromExternalCamera(orbit.target);
        orbit.enabled = false;
      }
      const targetMesh = resolveCameraTargetMesh(preferredPlayerId);
      ctrl?.setMode(nextMode, targetMesh);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [players.length, resolveCameraTargetMesh]
  );

  const setCameraView = (mode: 'overview' | 'leader' | 'loser') => {
    if (mode === 'overview') {
      handleSwitchCameraMode('overview');
    } else if (mode === 'leader' && leaderIdRef.current !== null) {
      focusOnCharacter(leaderIdRef.current);
    } else if (mode === 'loser' && loserIdRef.current !== null) {
      focusOnCharacter(loserIdRef.current);
    }
  };

  const readMinimapFrameData = useCallback((): MinimapFrameData | null => {
    const snap = minimapSceneRef.current;
    if (!snap) return null;
    const activeUid = walkingSpectatorIdRef.current ?? currentUserIdRef.current ?? 0;
    const meshes = charMeshesRef.current || [];
    const nowPerf = performance.now();
    const playerDots = meshes.map((m) => {
      const uid = Number(m.id);
      const px = Number(m.rootGroup?.position?.x ?? 0);
      const pz = Number(m.rootGroup?.position?.z ?? 0);
      const isMe = activeUid > 0 && uid === activeUid;
      const remoteSample = !isMe ? islandInterpolatorRef.current.getSample(uid) : undefined;
      const busyInfo = !isMe ? remoteBusyStatusRef.current[uid] : undefined;
      const sampleAgeMs = remoteSample ? nowPerf - remoteSample.updatedAt : Infinity;
      const busyAgeMs = busyInfo ? nowPerf - busyInfo.updatedAt : Infinity;
      const isOnline = isMe || sampleAgeMs < 90_000 || busyAgeMs < 45_000;
      const isWalking = isMe
        ? Boolean(wasWalkingRef.current || walkTargetRef.current)
        : Boolean(
            remoteSample &&
              sampleAgeMs < 4_500 &&
              (remoteSample.isWalking || Math.hypot(px - remoteSample.x, pz - remoteSample.z) > 0.15)
          );
      return {
        id: uid,
        x: px,
        z: pz,
        rotY: Number(m.rootGroup?.rotation?.y ?? 0),
        colorHex: String(m.player?.colorHex || '#38bdf8'),
        isMe,
        isOnline,
        isWalking,
        name: String(m.player?.name || ''),
        emoji: String(m.player?.emoji || ''),
      };
    });

    const liveLandmarks = snap.landmarks.map((lm) => {
      if (lm.kind !== 'sport') return lm;
      const lobby = getLiveGameLobbyRef.current(
        lm.id as 'volleyball' | 'soccer' | 'sumo' | 'taekwondo' | 'partyboard' | 'snowball'
      );
      return {
        ...lm,
        isLive: Boolean(lobby && (lobby.count > 0 || lobby.status === 'started')),
      };
    });

    const housesWithOwner = snap.houses.map((h) => ({
      ...h,
      isMine: h.isOwned && currentUserIdRef.current !== null && h.userId === currentUserIdRef.current,
    }));

    const camCtrl = cameraCtrlRef.current;
    const cameraYawRad =
      camCtrl && camCtrl.getMode() === 'follow' ? camCtrl.getAngles().yaw : null;

    return {
      bounds: snap.bounds,
      trackRect: snap.trackRect,
      cameraYawRad,
      players: playerDots,
      houses: housesWithOwner,
      landmarks: liveLandmarks,
      walkTarget: walkTargetRef.current
        ? { x: walkTargetRef.current.x, z: walkTargetRef.current.z }
        : null,
      elapsedSec: performance.now() * 0.001,
    };
  }, []);

  const handleMinimapNavigateWorld = useCallback((wx: number, wz: number) => {
    const snap = minimapSceneRef.current;
    if (!snap) return;
    const safe = projectWalkTargetOutsideObstacles(
      wx,
      wz,
      0.62,
      snap.walkBounds,
      snap.getObstacles()
    );
    const groundY = snap.sampleGroundY(safe.x, safe.z);
    if (walkingSpectatorIdRef.current !== null) {
      walkTargetRef.current = new THREE.Vector3(safe.x, groundY, safe.z);
      return;
    }
    // Fallback for guests/overview not actively walking: glide overview camera to that area
    cameraLookAtRef.current.set(safe.x, groundY + 1.5, safe.z);
    if (cameraModeRef.current === 'overview') {
      cameraTargetPosRef.current = new THREE.Vector3(safe.x, 18, safe.z + 24);
    }
  }, []);

  useEffect(() => {
    if (!playersLoadedOnce) return;
    if (!canvasRef.current || !labelsRef.current) return;

    const readyTimer = setTimeout(() => {
      setInitialArenaReady(true);
    }, 800);

    const container = canvasRef.current;
    const labelsContainer = labelsRef.current;
    container.innerHTML = '';
    labelsContainer.innerHTML = '';

    const initialPlayers = playersRef.current;
    const initialRanked = rankedPlayersRef.current;
    const initialHouses = islandHousesRef.current;

    leaderIdRef.current = initialRanked[0]?.id ?? null;
    loserIdRef.current = initialRanked.length > 1 ? initialRanked[initialRanked.length - 1].id : null;

    const initWeather = resolveIslandWeatherTargets(
      bkkWeatherRef.current,
      festival.activeWeatherOverrideRef.current
    );
    const initLightingTarget = resolveIslandLightingTarget({
      weather: bkkWeatherRef.current,
      overrideMode: 'auto',
      festivalOverride: festival.activeWeatherOverrideRef.current,
    });
    const scene = new THREE.Scene();
    const skyColor = new THREE.Color(initLightingTarget.fogColor);
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(initLightingTarget.fogColor, initLightingTarget.fogDensity);

    const roamingList = initialPlayers;
    const laneCount = 7;
    const trackStartX = -24.0;
    const trackEndX = 24.0;
    const trackCenterX = (trackStartX + trackEndX) / 2;
    const halfLen = (trackEndX - trackStartX) / 2;
    const sideTrackZ = 0;
    const trackWidth = 17.0;
    const arenaClearWidth = trackWidth;
    const foodZoneCenter = { x: -58.5, z: -1.0 };
    const onsenCenter = { x: -33.0, z: -37.5 };
    const lighthousePos = new THREE.Vector3(-65.5, 0, -39.5);
    // โซนลานกีฬา 2×2 ฝั่งตะวันออก (วอลเลย์บอล / ฟุตบอล / ซูโม่ / เทควันโด / ประติมากรรมน้ำแข็งศูนย์กลาง)
    const sportsPlazaX = 50.0;
    const sportsCourtyardX = 58.5;
    const sportsPlazaBackX = 67.5;
    const specPerSide = Math.max(1, Math.ceil(roamingList.length / 2));
    const specRows = Math.max(1, Math.ceil(specPerSide / 14));
    const islandCenterX = 0;
    const islandW = 164;
    // Hokkaido Winter Ring-Road Island (164×112 ศูนย์กลาง (0,0), ขยายขอบเหนือ -Z อัตโนมัติทีละ +16 เมื่อหมู่บ้านมีมากกว่า 1 แถว)
    const villagePreviewSlots = computeNorthVillageSlotLayouts({
      houses: initialHouses,
      onsenCenter,
      sportsPlazaX,
      trackStartX,
    });
    const baseSouthHalfD = 56;
    const northMetrics = computeDynamicNorthEdgeMetrics(villagePreviewSlots, baseSouthHalfD);
    const islandD = northMetrics.northHalfD + baseSouthHalfD;
    const islandCenterZ = (baseSouthHalfD - northMetrics.northHalfD) / 2;
    const islandCornerRadius = 24;
    const walkInset = 2.6;
    const outerIslandBounds: WalkBounds = {
      minX: islandCenterX - islandW / 2,
      maxX: islandCenterX + islandW / 2,
      minZ: islandCenterZ - islandD / 2,
      maxZ: islandCenterZ + islandD / 2,
      cornerRadius: islandCornerRadius,
    };
    const islandWalkBounds: WalkBounds = {
      minX: outerIslandBounds.minX + walkInset,
      maxX: outerIslandBounds.maxX - walkInset,
      minZ: outerIslandBounds.minZ + walkInset,
      maxZ: outerIslandBounds.maxZ - walkInset,
      cornerRadius: Math.max(0, islandCornerRadius - walkInset),
      extensions: [...ISLAND_PIER_WALK_SPECS, ...SNOWBALL_ISLET_WALK_EXTENSIONS],
    };
    const islandSeaLevelY = ISLAND_SEA_LEVEL_Y;
    // Smooth ground height sampler so players can walk up the broad 11-step wooden snow stairs onto the NW Lighthouse Cape Hill (Y=+3.2)
    const sampleIslandGroundY = (wx: number, wz: number): number => {
      if (!lighthousePos) return 0.2;
      const dx = wx - lighthousePos.x;
      const dz = wz - lighthousePos.z;
      // SE wooden stairs vector matching stairDirAngle = atan2(12.2, 10.0) -> (0.7732, 0.6341)
      const alongStair = dx * 0.7732 + dz * 0.6341;
      const perpStair = Math.abs(-dx * 0.6341 + dz * 0.7732);
      if (perpStair <= 2.2 && alongStair >= 5.4 && alongStair <= 13.8) {
        const t = Math.max(0, Math.min(1, (alongStair - 5.6) / 7.8));
        return 0.2 + (1 - t) * 3.15;
      }
      const distSq = dx * dx + dz * dz;
      if (distSq <= 10.2 * 10.2) {
        const dist = Math.sqrt(distSq);
        if (dist <= 6.0) return 3.35;
        return 0.2 + ((10.2 - dist) / 4.2) * 3.15;
      }
      return 0.2;
    };
    islandBoundsRef.current = {
      centerX: islandCenterX,
      centerZ: islandCenterZ,
      w: islandW,
      d: islandD,
    };

    // Adaptive quality profile (Desktop = High unchanged, iPad = Medium, Mobile = Lite)
    const qCfg = getQualityConfig(qualityMode);

    // Soft radial snowflake / frost breath sprite texture
    const snowFlakeCanvas = document.createElement('canvas');
    snowFlakeCanvas.width = 64;
    snowFlakeCanvas.height = 64;
    const sfCtx = snowFlakeCanvas.getContext('2d');
    if (sfCtx) {
      const sg = sfCtx.createRadialGradient(32, 32, 3, 32, 32, 30);
      sg.addColorStop(0, 'rgba(255, 255, 255, 1)');
      sg.addColorStop(0.45, 'rgba(224, 242, 254, 0.85)');
      sg.addColorStop(1, 'rgba(186, 230, 253, 0)');
      sfCtx.fillStyle = sg;
      sfCtx.fillRect(0, 0, 64, 64);
    }
    const snowFlakeTex = new THREE.CanvasTexture(snowFlakeCanvas);
    snowFlakeTex.colorSpace = THREE.SRGBColorSpace;

    // 3D Hokkaido Falling Snowflakes / Blizzard Particles (synced live with Sapporo weather)
    const snowCount = Math.round(qCfg.rainCount * 1.25);
    const snowPositions = new Float32Array(snowCount * 3);
    const snowSeeds = new Float32Array(snowCount);
    const snowSpanX = islandW + 28;
    const snowSpanZ = islandD + 28;
    for (let i = 0; i < snowCount; i++) {
      snowPositions[i * 3] = islandCenterX + (Math.random() - 0.5) * snowSpanX;
      snowPositions[i * 3 + 1] = Math.random() * 28;
      snowPositions[i * 3 + 2] = (Math.random() - 0.5) * snowSpanZ;
      snowSeeds[i] = Math.random() * Math.PI * 2;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      map: snowFlakeTex,
      color: 0xffffff,
      size: 0.46,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const snowPoints = new THREE.Points(snowGeo, snowMat);
    snowPoints.visible = initWeather.isSnowing;
    scene.add(snowPoints);

    // 3D Hokkaido Diamond Dust (ละอองเพชรน้ำแข็งระยิบระยับเมื่อฟ้าใสและอุณหภูมิ <= 0°C)
    const dustCount = qCfg.tier === 'lite' ? 70 : qCfg.tier === 'medium' ? 120 : 190;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = islandCenterX + (Math.random() - 0.5) * (islandW + 8);
      dustPositions[i * 3 + 1] = 0.6 + Math.random() * 9.5;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * (islandD + 8);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      map: snowFlakeTex,
      color: 0xfef08a,
      size: 0.3,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const diamondDustPoints = new THREE.Points(dustGeo, dustMat);
    diamondDustPoints.visible = initWeather.isDiamondDust;
    scene.add(diamondDustPoints);

    // Pooled Character Frost Breath Puffs (ไอหายใจสีขาวเมื่อฮอกไกโดหนาว <= 4°C)
    const breathPoolSize = qCfg.tier === 'lite' ? 10 : qCfg.tier === 'medium' ? 18 : 28;
    interface FrostBreathPuff {
      sprite: THREE.Sprite;
      mat: THREE.SpriteMaterial;
      active: boolean;
      bornAt: number;
      duration: number;
      vx: number;
      vz: number;
    }
    const frostBreathPool: FrostBreathPuff[] = [];
    for (let bi = 0; bi < breathPoolSize; bi++) {
      const bMat = new THREE.SpriteMaterial({
        map: snowFlakeTex,
        color: 0xf0f9ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const bSprite = new THREE.Sprite(bMat);
      bSprite.visible = false;
      scene.add(bSprite);
      frostBreathPool.push({
        sprite: bSprite,
        mat: bMat,
        active: false,
        bornAt: 0,
        duration: 0.85,
        vx: 0,
        vz: 0,
      });
    }
    const lastCharBreathAt: Record<number, number> = {};
    let breathCursor = 0;

    // 3D Rain particles (for rare above-freezing Hokkaido rain)
    const rainCount = qCfg.rainCount;
    const rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPositions[i * 3] = islandCenterX + (Math.random() - 0.5) * (islandW + 16);
      rainPositions[i * 3 + 1] = Math.random() * 28;
      rainPositions[i * 3 + 2] = (Math.random() - 0.5) * (islandD + 16);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0x93c5fd,
      size: 0.22,
      transparent: true,
      opacity: 0.78,
    });
    const rainPoints = new THREE.Points(rainGeo, rainMat);
    rainPoints.visible = initWeather.isRaining;
    scene.add(rainPoints);

    // Dynamic Shader Gradient Sky Dome (smooth 1.5s lerp across day / golden / cozy_night)
    const pastelSkyDome = buildPastelSkyDome(
      460,
      initLightingTarget.skyTopColor,
      initLightingTarget.skyHorizonColor,
      initLightingTarget.fogColor
    );
    pastelSkyDome.position.set(islandCenterX, 0, islandCenterZ);
    pastelSkyDome.visible = !initLightingTarget.isFestivalOverride;
    scene.add(pastelSkyDome);

    // 2-Draw-Call Distant Hokkaido Snow Mountain Ring surrounding the winter ocean horizon
    const horizonMountains = buildDistantMountainRing({
      islandCenterX,
      islandCenterZ,
      islandW,
      islandD,
      baseY: islandSeaLevelY - 0.6,
    });
    scene.add(horizonMountains.group);

    // Night & Seasonal Festival Sky Controller (pluggable via @/festivals, dynamically swappable)
    let activeNightSkyFestivalId: string | null = festival.moduleRef.current?.definition.id ?? null;
    let nightSkyController: FestivalSkyController = createIslandNightSkyController(
      festival.moduleRef.current,
      {
        scene,
        islandCenterX,
        islandW,
        islandD,
        qualityTier: qCfg.tier,
        starCount: qCfg.starCount,
        initialVisible: initLightingTarget.showNightSky,
      }
    );

    const camera = new THREE.PerspectiveCamera(
      45,
      window.innerWidth / window.innerHeight,
      0.1,
      720
    );
    const overviewCenterX = islandCenterX;
    const overviewTargetY = 1.5;
    if (savedCameraPosRef.current) {
      camera.position.copy(savedCameraPosRef.current);
    } else {
      camera.position.copy(getOverviewCameraPos(overviewCenterX));
      cameraLookAtRef.current.set(overviewCenterX, overviewTargetY, 0);
      camera.lookAt(overviewCenterX, overviewTargetY, 0);
    }
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: qCfg.antialias, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    applyGhibliRendererSettings(renderer, qCfg.maxPixelRatio);
    container.appendChild(renderer.domElement);

    let isContextLost = false;
    let contextRecoveryTimer: ReturnType<typeof setTimeout> | null = null;
    arenaContextLostRef.current = false;

    const handleWebglContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      arenaContextLostRef.current = true;
      if (contextRecoveryTimer) clearTimeout(contextRecoveryTimer);
      contextRecoveryTimer = setTimeout(() => {
        if (!isContextLost || pauseArenaRenderRef.current) return;
        arenaContextLostRef.current = false;
        setArenaWebglRecoveryKey((k) => k + 1);
      }, 650);
    };

    const handleWebglContextRestored = () => {
      isContextLost = false;
      arenaContextLostRef.current = false;
      if (contextRecoveryTimer) {
        clearTimeout(contextRecoveryTimer);
        contextRecoveryTimer = null;
      }
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.render(scene, camera);
    };

    renderer.domElement.addEventListener('webglcontextlost', handleWebglContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', handleWebglContextRestored, false);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minDistance = 4.5;
    controls.maxDistance = 280;
    controls.target.copy(cameraLookAtRef.current);
    controls.enabled = cameraModeRef.current === 'overview';
    controls.update();
    controlsRef.current = controls;

    const cameraController = new CameraController(camera, renderer.domElement, {
      initialMode: cameraModeRef.current,
      initialPreset: cameraPresetRef.current,
      overviewFov: 45,
      overviewPosition: getOverviewCameraPos(overviewCenterX),
      overviewLookAt: new THREE.Vector3(overviewCenterX, overviewTargetY, 0),
      minDistance: 2.8,
      maxDistance: 22.0,
      autoAlignYaw: true,
      autoAlignSpeed: 1.85,
      autoAlignPauseSec: 2.0,
      onModeChange: (nextMode) => {
        cameraModeRef.current = nextMode;
        setCameraModeUi(nextMode);
        gameUiStore.setCameraState({ cameraMode: nextMode });
        controls.enabled = nextMode === 'overview';
      },
      onPointerLockChange: (locked) => {
        gameUiStore.setCameraState({ pointerLocked: locked });
      },
    });
    cameraCtrlRef.current = cameraController;
    gameUiStore.setCameraState({
      cameraMode: cameraModeRef.current,
      cameraPreset: cameraPresetRef.current,
    });

    controls.addEventListener('start', () => {
      cameraTargetPosRef.current = null;
      cameraController.clearCustomOverviewGoal();
    });

    // 3-Point Stylized Ni no Kuni Winter Lighting & 164×112 PCFSoft Shadow Rig (controlled via IslandLightingController)
    const hemiLight = new THREE.HemisphereLight(
      initLightingTarget.hemiSkyColor,
      initLightingTarget.hemiGroundColor,
      initLightingTarget.hemiIntensity
    );
    hemiLight.position.set(islandCenterX, 34, islandCenterZ);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(
      initLightingTarget.keyColor,
      initLightingTarget.keyIntensity
    );
    dirLight.position.set(
      islandCenterX + initLightingTarget.keyPosition[0],
      initLightingTarget.keyPosition[1],
      islandCenterZ + initLightingTarget.keyPosition[2]
    );
    dirLight.target.position.set(islandCenterX, 0, islandCenterZ);
    configureIslandShadowCamera(dirLight, qCfg);
    scene.add(dirLight, dirLight.target);

    // Cool Rim DirectionalLight (#9ec5f0, intensity 0.40) at (65, 28, -50), castShadow = false
    const rimLight = new THREE.DirectionalLight(COOL_RIM_LIGHT_COLOR, COOL_RIM_LIGHT_INTENSITY);
    rimLight.position.set(
      islandCenterX + COOL_RIM_LIGHT_POSITION[0],
      COOL_RIM_LIGHT_POSITION[1],
      islandCenterZ + COOL_RIM_LIGHT_POSITION[2]
    );
    rimLight.target.position.set(islandCenterX, 0, islandCenterZ);
    rimLight.castShadow = false;
    scene.add(rimLight, rimLight.target);

    const lightingController = new IslandLightingController({
      scene,
      hemiLight,
      dirLight,
      rimLight,
      skyDome: pastelSkyDome,
      skyColor,
      islandCenterX,
      islandCenterZ,
      initialTarget: initLightingTarget,
    });

    // Hand-Painted Pale-Blue Winter Snow Ground (#e8f2fa) so pure-white (#ffffff) roof snow pops softly on its own
    const snowGroundTex = createHandPaintedSnowGroundTexture();

    const islandGeo = createOrganicRoundedIslandGeometry(islandW, islandD, islandCornerRadius, 0.78, 3.8);
    const island = new THREE.Mesh(
      islandGeo,
      createStylizedToonMaterial({
        color: snowGroundTex ? 0xffffff : ISLAND_SNOW_GROUND_HEX,
        map: snowGroundTex,
        outline: false,
      })
    );
    island.position.set(islandCenterX, 0, islandCenterZ);
    island.receiveShadow = true;
    scene.add(island);

    // Central Boulevard 7-Lane Step-Progress Track (ลู่วิ่งก้าวเดินกลางลานกิจกรรม — ทรงแคปซูลโค้งมน!)
    const trackCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(trackStartX, 0.14, sideTrackZ),
      new THREE.Vector3(trackCenterX, 0.14, sideTrackZ),
      new THREE.Vector3(trackEndX, 0.14, sideTrackZ),
    ]);

    const trackCapsuleHalfX = halfLen + 3.0;
    const trackCapsuleHalfZ = trackWidth / 2;
    const trackCapsuleR = Math.min(5.4, trackCapsuleHalfZ - 0.5);
    // Rounded-capsule stadium track surface with planar UVs preserving all 7 lanes & center snowflake rune
    const trackGeo = (() => {
      const hw = trackCapsuleHalfX;
      const hd = trackCapsuleHalfZ;
      const r = trackCapsuleR;
      const capShape = new THREE.Shape();
      capShape.moveTo(-hw + r, -hd);
      capShape.lineTo(hw - r, -hd);
      capShape.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
      capShape.lineTo(hw, hd - r);
      capShape.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
      capShape.lineTo(-hw + r, hd);
      capShape.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
      capShape.lineTo(-hw, -hd + r);
      capShape.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);
      capShape.closePath();

      const capGeo = new THREE.ShapeGeometry(capShape, 18);
      capGeo.rotateX(-Math.PI / 2);
      capGeo.translate(trackCenterX, 0.14, sideTrackZ);
      const posAttr = capGeo.getAttribute('position') as THREE.BufferAttribute;
      const uvAttr = capGeo.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        const u = THREE.MathUtils.clamp((vx - trackStartX) / Math.max(1, trackEndX - trackStartX), 0.005, 0.995);
        const v = THREE.MathUtils.clamp((vz - sideTrackZ + hd) / trackWidth, 0, 1);
        uvAttr.setXY(i, u, v);
      }
      uvAttr.needsUpdate = true;
      capGeo.computeVertexNormals();
      return capGeo;
    })();

    // Bright Azure Snow Racing Track (#4d82bd alternating #6296cf, soft white #f4f9ff lanes, no outline)
    const trackCanvas = document.createElement('canvas');
    trackCanvas.width = 1024;
    trackCanvas.height = 1024;
    const tCtx = trackCanvas.getContext('2d');
    if (tCtx) {
      tCtx.fillStyle = '#4d82bd';
      tCtx.fillRect(0, 0, 1024, 1024);
      const lanePx = 1024 / laneCount;
      // Alternating bright winter azure lane stripes
      tCtx.fillStyle = '#6296cf';
      for (let l = 0; l < laneCount; l += 2) {
        tCtx.fillRect(0, l * lanePx, 1024, lanePx);
      }
      // Crisp soft-white snow lane dividers (#f4f9ff)
      tCtx.fillStyle = '#f4f9ff';
      for (let l = 1; l < laneCount; l++) {
        tCtx.fillRect(0, l * lanePx - 3, 1024, 6);
      }
      // Delicate Hokkaido Snowflake Magic Rune Circle in the center of the arena
      tCtx.save();
      tCtx.translate(512, 512);
      tCtx.scale(Math.min(1, trackWidth / (halfLen * 2)), 1);
      tCtx.strokeStyle = 'rgba(244, 249, 255, 0.78)';
      tCtx.lineWidth = 10;
      tCtx.beginPath();
      tCtx.arc(0, 0, 220, 0, Math.PI * 2);
      tCtx.stroke();
      tCtx.lineWidth = 5;
      tCtx.beginPath();
      tCtx.arc(0, 0, 174, 0, Math.PI * 2);
      tCtx.stroke();
      for (let r = 0; r < 12; r++) {
        const a = (r / 12) * Math.PI * 2;
        tCtx.beginPath();
        tCtx.moveTo(Math.cos(a) * 168, Math.sin(a) * 168);
        tCtx.lineTo(Math.cos(a) * 224, Math.sin(a) * 224);
        tCtx.stroke();
      }
      tCtx.restore();
    }
    const trackTex = new THREE.CanvasTexture(trackCanvas);
    trackTex.colorSpace = THREE.SRGBColorSpace;

    const trackMesh = new THREE.Mesh(
      trackGeo,
      createStylizedToonMaterial({
        color: 0xffffff,
        map: trackTex,
        outline: false,
        side: THREE.DoubleSide,
      })
    );
    trackMesh.receiveShadow = true;
    scene.add(trackMesh);

    // Fluffy White Snowbank Curbs (กองหิมะนูนขนาบขอบลู่วิ่ง — ปิดเส้นขอบเพื่อให้ลู่ดูละมุน)
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff });
    setMaterialOutline(lineMat, false);
    const curbMat = createStylizedToonMaterial({
      color: 0xf3f8fd,
      emissive: 0xdff1ff,
      emissiveIntensity: 0.08,
      outline: false,
    });
    // Closed rounded-capsule snowbank curb wrapping cleanly around the stadium track ends
    {
      const hw = trackCapsuleHalfX;
      const hd = trackCapsuleHalfZ;
      const r = trackCapsuleR;
      const ix = hw - r;
      const iz = hd - r;
      const curbPts: THREE.Vector3[] = [];
      const pushCurbEdge = (x0: number, z0: number, x1: number, z1: number, steps: number) => {
        for (let i = 0; i < steps; i++) {
          const t = i / steps;
          curbPts.push(new THREE.Vector3(trackCenterX + x0 + (x1 - x0) * t, 0.2, sideTrackZ + z0 + (z1 - z0) * t));
        }
      };
      const pushCurbArc = (cx: number, cz: number, a0: number, a1: number, steps: number) => {
        for (let i = 0; i < steps; i++) {
          const a = a0 + (a1 - a0) * (i / steps);
          curbPts.push(new THREE.Vector3(trackCenterX + cx + Math.cos(a) * r, 0.2, sideTrackZ + cz + Math.sin(a) * r));
        }
      };
      pushCurbEdge(-ix, -hd, ix, -hd, 16);
      pushCurbArc(ix, -iz, -Math.PI / 2, 0, 10);
      pushCurbEdge(hw, -iz, hw, iz, 4);
      pushCurbArc(ix, iz, 0, Math.PI / 2, 10);
      pushCurbEdge(ix, hd, -ix, hd, 16);
      pushCurbArc(-ix, iz, Math.PI / 2, Math.PI, 10);
      pushCurbEdge(-hw, iz, -hw, -iz, 4);
      pushCurbArc(-ix, -iz, Math.PI, Math.PI * 1.5, 10);
      const curbLoopCurve = new THREE.CatmullRomCurve3(curbPts, true);
      const curbLoopTube = new THREE.Mesh(new THREE.TubeGeometry(curbLoopCurve, 140, 0.24, 8, true), curbMat);
      curbLoopTube.name = 'hokkaido-track-curb-tube';
      scene.add(curbLoopTube);
    }

    const startPt = trackCurve.getPointAt(0.01);
    const startTan = trackCurve.getTangentAt(0.01);
    const startAngle = Math.atan2(-startTan.z, startTan.x);
    const startLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.05, trackWidth - 1.0),
      lineMat
    );
    startLine.position.set(startPt.x, 0.19, startPt.z);
    startLine.rotation.y = startAngle;
    scene.add(startLine);

    const endPt = trackCurve.getPointAt(0.98);
    const endTan = trackCurve.getTangentAt(0.98);
    const endAngle = Math.atan2(-endTan.z, endTan.x);
    const finishGroup = new THREE.Group();
    finishGroup.position.set(endPt.x, 0, endPt.z);
    finishGroup.rotation.y = endAngle;

    const sqSize = 0.6;
    const rows = Math.floor((trackWidth - 0.4) / sqSize);
    const blackMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff });
    setMaterialOutline(blackMat, false);
    setMaterialOutline(whiteMat, false);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 3; c++) {
        const sq = new THREE.Mesh(
          new THREE.BoxGeometry(sqSize, 0.06, sqSize),
          (r + c) % 2 === 0 ? blackMat : whiteMat
        );
        sq.position.set(-0.6 + c * sqSize, 0.2, -(rows * sqSize) / 2 + r * sqSize + sqSize / 2);
        finishGroup.add(sq);
      }
    }
    scene.add(finishGroup);

    const {
      decorGroup,
      balloons,
      floatingIslands,
      oceanMesh,
      foamRings,
      palmCrowns,
      otaruLamps,
      onsenSteamPuffs,
      onsenRig,
      decorObstacles,
      christmasMarketAnim,
    } = buildFantasyArenaDecor(
      halfLen,
      trackWidth,
      new THREE.Vector3(trackEndX, 0.14, sideTrackZ),
      new THREE.Vector3(1, 0, 0),
      {
        islandCenterX,
        islandCenterZ,
        islandW,
        islandD,
        islandCornerRadius,
        ringRoadLayout: true,
        lighthousePos: { x: lighthousePos.x, z: lighthousePos.z },
        northPineZ: northMetrics.northPineZ,
        northGazeboZ: northMetrics.northGazeboZ,
        specRows,
        oceanSegments: qCfg.oceanSegments,
        trackStartX,
        trackEndX,
        foodZoneCenter,
        onsenCenter,
        sportsCourtyardX,
      }
    );
    scene.add(decorGroup);

    const onsenController = createIslandOnsenController({ scene, onsenRig });
    onsenCtrlRef.current = onsenController;
    onsenMetaRef.current = {
      center: { x: onsenCenter.x, z: onsenCenter.z },
      rotY: onsenRig.rotY,
      isRingRoad: onsenRig.isRingRoad,
    };
    const liveBombOnInit = getActiveBathBombState(activeBathBombRef.current);
    onsenController.setFormula(liveBombOnInit.formulaId);

    // Clean Landmark Tags for West Food Market (seasonal theme-aware), North Onsen, and NW Lighthouse Cape
    const activeMarketMeta = getActiveIslandMarketMeta();
    const foodMarketTagEl = document.createElement('div');
    foodMarketTagEl.className = 'player-tag cursor-pointer';
    foodMarketTagEl.onclick = () => {
      if (walkingSpectatorIdRef.current !== null) {
        walkTargetRef.current = new THREE.Vector3(
          foodZoneCenter.x + activeMarketMeta.focusWalkOffset.x,
          0.2,
          foodZoneCenter.z + activeMarketMeta.focusWalkOffset.z
        );
      }
      cameraLookAtRef.current.set(
        foodZoneCenter.x + activeMarketMeta.focusLookAtOffset.x,
        activeMarketMeta.focusLookAtOffset.y,
        foodZoneCenter.z + activeMarketMeta.focusLookAtOffset.z
      );
      cameraTargetPosRef.current = new THREE.Vector3(
        foodZoneCenter.x + activeMarketMeta.focusCameraOffset.x,
        activeMarketMeta.focusCameraOffset.y,
        foodZoneCenter.z + activeMarketMeta.focusCameraOffset.z
      );
    };
    foodMarketTagEl.innerHTML = `
      <div class="player-tag-pill">
        ${activeMarketMeta.tagEmoji} ${activeMarketMeta.tagTitleTh}<span class="tag-detail"> • ${activeMarketMeta.tagDetailTh}</span>
      </div>
    `;
    labelsContainer.appendChild(foodMarketTagEl);

    const onsenTagEl = document.createElement('div');
    onsenTagEl.className = 'player-tag cursor-pointer';
    onsenTagEl.onclick = () => {
      if (walkingSpectatorIdRef.current !== null) {
        if (isNearOnsenRef.current && !myOnsenSeatIdRef.current) {
          enterOnsenRef.current('lower');
          return;
        }
        walkTargetRef.current = new THREE.Vector3(onsenCenter.x, 0.2, onsenCenter.z + 12.6);
      } else {
        showToast('♨️', 'บ่อออนเซ็นฮอกไกโด 2 ชั้น', 'เข้าสู่ระบบตัวละครก่อนเพื่อกดลงแช่ออนเซ็นได้เลย!');
      }
      cameraLookAtRef.current.set(onsenCenter.x, 2.4, onsenCenter.z);
      cameraTargetPosRef.current = new THREE.Vector3(onsenCenter.x, 14.5, onsenCenter.z + 22.0);
    };
    onsenTagEl.innerHTML = `
      <div class="player-tag-pill">
        ♨️ ออนเซ็น<span class="tag-detail"> • กดลงแช่ 2 ชั้น & ต้มไข่</span>
      </div>
    `;
    labelsContainer.appendChild(onsenTagEl);

    const lighthouseTagEl = document.createElement('div');
    lighthouseTagEl.className = 'player-tag cursor-pointer';
    lighthouseTagEl.onclick = () => {
      if (walkingSpectatorIdRef.current !== null) {
        walkTargetRef.current = new THREE.Vector3(lighthousePos.x + 11.2, 0.2, lighthousePos.z + 9.2);
      }
      cameraLookAtRef.current.set(lighthousePos.x, 6.5, lighthousePos.z);
      cameraTargetPosRef.current = new THREE.Vector3(lighthousePos.x, 18.0, lighthousePos.z + 24.0);
    };
    lighthouseTagEl.innerHTML = `
      <div class="player-tag-pill">
        🚨 ประภาคาร<span class="tag-detail"> • จุดชมวิวแหลมเหนือ</span>
      </div>
    `;
    labelsContainer.appendChild(lighthouseTagEl);

    const stepTrackBannerTagEl = document.createElement('div');
    stepTrackBannerTagEl.className = 'player-tag pointer-events-none';
    stepTrackBannerTagEl.innerHTML = `
      <div class="player-tag-pill player-tag-pill--mini">
        🐾 ลู่วิ่ง Top 7<span class="tag-detail"> • สัตว์เลี้ยงไล่ล่าเส้นชัย</span>
      </div>
    `;
    labelsContainer.appendChild(stepTrackBannerTagEl);

    // 3D Golden Finishers 100% Hall-of-Fame Podium right past the Finish Arch!
    const finishersPodiumPos = new THREE.Vector3(30.0, 0.12, sideTrackZ);
    const finishersPodiumGroup = new THREE.Group();
    finishersPodiumGroup.position.copy(finishersPodiumPos);
    finishersPodiumGroup.scale.set(1.4, 1.38, 1.26);
    finishersPodiumGroup.add(
      createSoftContactShadowMesh(2.25, 2.55, {
        y: (CONTACT_SHADOW_DEFAULT_Y - finishersPodiumPos.y) / 1.38,
        opacity: 0.32,
      })
    );
    const podiumMarbleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const podiumGoldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.3,
      metalness: 0.72,
      roughness: 0.2,
    });
    const podStep1 = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.24, 3.8), podiumMarbleMat);
    podStep1.position.y = 0.12;
    podStep1.receiveShadow = true;
    const podStep2 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.38, 2.6), podiumGoldMat);
    podStep2.position.y = 0.38;
    podStep2.castShadow = true;
    const podCupStem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 0.52, 12), podiumGoldMat);
    podCupStem.position.y = 0.82;
    const podCupBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.24, 0.72, 16), podiumGoldMat);
    podCupBowl.position.y = 1.38;
    finishersPodiumGroup.add(podStep1, podStep2, podCupStem, podCupBowl);
    convertGroupToStylizedToon(finishersPodiumGroup, { outline: true });
    scene.add(finishersPodiumGroup);

    const escHtmlTop = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const finishersPodiumTagEl = document.createElement('div');
    finishersPodiumTagEl.className = 'player-tag cursor-pointer';
    finishersPodiumTagEl.onclick = () => {
      cameraLookAtRef.current.set(finishersPodiumPos.x, 1.4, finishersPodiumPos.z);
      cameraTargetPosRef.current = new THREE.Vector3(
        finishersPodiumPos.x + 1.5,
        4.2,
        finishersPodiumPos.z + 6.4
      );
    };
    finishersPodiumTagEl.innerHTML = `
      <div class="player-tag-pill">
        🏆 แท่นแชมป์<span class="tag-detail"> • ผู้พิชิต 100%</span>
      </div>
    `;
    labelsContainer.appendChild(finishersPodiumTagEl);

    // Zebra crossing (ทางม้าลาย) at center of S-curve (t = 0.5)
    const crosswalkPt = trackCurve.getPointAt(0.5);
    const crosswalkTan = trackCurve.getTangentAt(0.5);
    const crosswalkNorm = new THREE.Vector3(-crosswalkTan.z, 0, crosswalkTan.x).normalize();
    const crosswalkAngle = Math.atan2(-crosswalkTan.z, crosswalkTan.x);
    const crosswalkGroup = new THREE.Group();
    crosswalkGroup.position.set(crosswalkPt.x, 0.2, crosswalkPt.z);
    crosswalkGroup.rotation.y = crosswalkAngle;
    const crosswalkStripeW = 3.4;
    const stripeCount = Math.floor((trackWidth - 0.6) / 0.85);
    for (let s = 0; s < stripeCount; s++) {
      const zOff = (s - (stripeCount - 1) / 2) * 0.85;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(crosswalkStripeW, 0.04, 0.45), whiteMat);
      stripe.position.set(0, 0, zOff);
      crosswalkGroup.add(stripe);
    }
    [-trackWidth / 2 - 0.35, trackWidth / 2 + 0.35].forEach((zSign) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 1.8, 8),
        new THREE.MeshStandardMaterial({ color: 0x18181B })
      );
      post.position.set(0, 0.9, zSign);
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.5, 0.5),
        new THREE.MeshStandardMaterial({ color: 0xFFE600 })
      );
      signBoard.position.set(0, 1.8, zSign);
      crosswalkGroup.add(post, signBoard);
    });
    convertGroupToStylizedToon(crosswalkGroup, { outline: true });
    scene.add(crosswalkGroup);

    // Track samples for spectator trespassing detection (เฉพาะช่วงลู่วิ่งระหว่างจุดเริ่มต้นถึงเส้นชัยเท่านั้น)
    const trackSamples = trackCurve.getSpacedPoints(80);
    const getNearestTrackInfo = (pos: THREE.Vector3) => {
      let minDist = Infinity;
      let nearestIdx = 0;
      for (let i = 0; i < trackSamples.length; i++) {
        const dx = pos.x - trackSamples[i].x;
        const dz = pos.z - trackSamples[i].z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDist) {
          minDist = dSq;
          nearestIdx = i;
        }
      }
      const dist = Math.sqrt(minDist);
      const t = nearestIdx / (trackSamples.length - 1);
      // ก่อนจุดสตาร์ท (ซุ้มอาหาร/หลังเส้นเริ่ม) และหลังเส้นชัย ให้เดินเล่นได้อิสระ พี่ยามไม่ไล่!
      const afterStartLine = (pos.x - startPt.x) * startTan.x + (pos.z - startPt.z) * startTan.z > 0.2;
      const beforeFinishLine = (pos.x - endPt.x) * endTan.x + (pos.z - endPt.z) * endTan.z < -0.6;
      const onTrack = afterStartLine && beforeFinishLine && dist < trackWidth / 2 - 0.15;
      const dxC = pos.x - crosswalkPt.x;
      const dzC = pos.z - crosswalkPt.z;
      const alongCrosswalk = Math.abs(dxC * crosswalkTan.x + dzC * crosswalkTan.z);
      const onCrosswalk = alongCrosswalk < 2.1;
      return { onTrack, onCrosswalk, t, pt: trackSamples[nearestIdx] };
    };

    // 3D Real-Person Full-Body Arena Guard (พี่ยามคุมลู่สายกิน) หันเฉียง 3/4 มองทางม้าลายและกล้องหลักพร้อมกัน!
    const guardPostPos = crosswalkPt
      .clone()
      .addScaledVector(crosswalkNorm, trackWidth / 2 + 2.5);
    guardPostPos.y = 0.2;
    const guardIdleRotY = -Math.PI * 0.34;
    const guardParts = buildCustomGuardCharacter('/images/guard_face_tex.jpg');
    guardParts.rootGroup.position.copy(guardPostPos);
    guardParts.rootGroup.rotation.y = guardIdleRotY;
    scene.add(guardParts.rootGroup);
    const guardPrankRig = createGuardPrankFxRig(scene);

    const guardTagEl = document.createElement('div');
    guardTagEl.className = 'player-tag cursor-pointer';
    guardTagEl.onclick = () => {
      const gp = guardParts.rootGroup.position;
      cameraLookAtRef.current.set(gp.x, 1.95, gp.z);
      cameraTargetPosRef.current = new THREE.Vector3(gp.x + 1.2, 3.4, gp.z + 5.2);
    };
    guardTagEl.innerHTML = `
      <div data-guard-badge class="player-tag-pill">
        🍴 พี่ยาม<span class="tag-detail"> • คุมลู่วิ่ง</span>
      </div>
    `;
    labelsContainer.appendChild(guardTagEl);
    const guardBadgeEl = guardTagEl.querySelector('[data-guard-badge]') as HTMLElement | null;
    let currentGuardBadgeKey = 'idle';
    let lastGuardWarnAt = 0;

    // 3D Pet Café Building (Hero Scale 9.8×8.2, rotY: +0.78 หันเฉียง 3/4 SE เข้าลานน้ำพุและกล้องหลักสมมาตรกับฝั่ง SE (-46.5, +30.5))
    const cafeRotY = 0.78;
    const cafePos = new THREE.Vector3(-46.5, 0.0, 30.5);
    const petCafeGroup = new THREE.Group();
    petCafeGroup.position.copy(cafePos);
    petCafeGroup.rotation.y = cafeRotY;
    petCafeGroup.scale.set(1.44, 1.42, 1.42);
    petCafeGroup.add(
      createSoftContactShadowMesh(4.25, 3.65, {
        y: (CONTACT_SHADOW_DEFAULT_Y - cafePos.y) / 1.42,
        opacity: 0.34,
      })
    );

    const roofSnowMat = new THREE.MeshStandardMaterial({
      color: ROOF_SNOW_WHITE_HEX,
      emissive: 0xf4faff,
      emissiveIntensity: 0.11,
      roughness: 0.72,
    });

    {
      // Character-Proportional Hand-Painted Toon Pet Café (6.8×5.8 deck, doorway 2.28w×3.25h)
      const cafeWoodTex = createPaintedWoodTexture();
      const cafeWinTex = createGlowingWindowTexture();
      const deckMat = createStylizedToonMaterial({
        color: cafeWoodTex ? 0xffffff : 0xb97c4c,
        map: cafeWoodTex,
        outline: false,
      });
      const wallMat = createStylizedToonMaterial({ color: 0xfff8eb, outline: true });
      const oakMat = createStylizedToonMaterial({
        color: cafeWoodTex ? 0xd9a773 : 0x8a512a,
        map: cafeWoodTex,
        outline: true,
      });
      const darkOakMat = createStylizedToonMaterial({ color: 0x5c361d, outline: true });
      const stoneStepMat = createStylizedToonMaterial({ color: 0xd3dbe6, outline: true });
      const pinkStripeMat = createStylizedToonMaterial({ color: 0xf472b6, outline: true });
      const creamStripeMat = createStylizedToonMaterial({ color: 0xfffdf9, outline: true });
      const glowWinMat = createStylizedToonMaterial({
        color: cafeWinTex ? 0xfff6d8 : 0xffe49c,
        map: cafeWinTex,
        emissive: 0xffbe55,
        emissiveIntensity: 0.9,
        outline: false,
        warmEmissiveRole: 'window',
      });
      const pawSignMat = createStylizedToonMaterial({
        color: 0xfbcfe8,
        emissive: 0xf472b6,
        emissiveIntensity: 0.35,
        outline: true,
      });

      const cafeDeck = new THREE.Mesh(createRoundedBoxGeometry(6.8, 0.28, 5.8, 3, 0.08), deckMat);
      cafeDeck.position.y = 0.14;
      cafeDeck.receiveShadow = true;
      petCafeGroup.add(cafeDeck);

      const cafeBody = new THREE.Mesh(createRoundedBoxGeometry(5.8, 3.85, 4.35, 3, 0.14), wallMat);
      cafeBody.position.set(0, 2.2, -0.35);
      cafeBody.castShadow = true;
      cafeBody.receiveShadow = true;
      petCafeGroup.add(cafeBody);

      // Corner timber pilasters for cozy Hokkaido lodge charm
      [-2.82, 2.82].forEach((px) => {
        [-2.42, 1.72].forEach((pz) => {
          const beam = new THREE.Mesh(createRoundedBoxGeometry(0.24, 3.85, 0.24, 2, 0.05), darkOakMat);
          beam.position.set(px, 2.2, pz);
          beam.castShadow = true;
          petCafeGroup.add(beam);
        });
      });

      // Organic Snow-Overhanging Gable Roof (Ni no Kuni winter lodge silhouette)
      const cafeRoofGroup = createSnowRoofOverhang(6.55, 5.15, 0.92, {
        roofColorHex: '#9d432c',
        includeIcicles: true,
        seed: 712,
      });
      cafeRoofGroup.position.set(0, 4.12, -0.35);
      petCafeGroup.add(cafeRoofGroup);

      // Character-Proportional Entry Doorway (2.28w × 3.25h frame) + Stone Welcome Step
      const doorFrame = new THREE.Mesh(createRoundedBoxGeometry(2.28, 3.25, 0.22, 2, 0.06), darkOakMat);
      doorFrame.position.set(-1.35, 1.9, 1.84);
      const doorLeaf = new THREE.Mesh(createRoundedBoxGeometry(1.98, 3.04, 0.16, 2, 0.05), oakMat);
      doorLeaf.position.set(-1.35, 1.84, 1.89);
      const doorGlass = new THREE.Mesh(createRoundedBoxGeometry(1.18, 1.24, 0.08, 2, 0.03), glowWinMat);
      doorGlass.position.set(-1.35, 2.42, 1.96);
      const doorKnob = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 8, 8),
        createStylizedToonMaterial({ color: 0xfacc15, outline: false })
      );
      doorKnob.position.set(-0.56, 1.62, 2.02);
      const doorStep = new THREE.Mesh(createRoundedBoxGeometry(2.6, 0.22, 0.85, 2, 0.07), stoneStepMat);
      doorStep.position.set(-1.35, 0.14, 2.45);
      petCafeGroup.add(doorFrame, doorLeaf, doorGlass, doorKnob, doorStep);

      // Large Warm Picture Window with timber frame & snowy planter box
      const winFrame = new THREE.Mesh(createRoundedBoxGeometry(2.15, 1.82, 0.18, 2, 0.05), darkOakMat);
      winFrame.position.set(1.42, 2.28, 1.84);
      const winPane = new THREE.Mesh(createRoundedBoxGeometry(1.88, 1.56, 0.12, 2, 0.03), glowWinMat);
      winPane.position.set(1.42, 2.28, 1.9);
      const winSill = new THREE.Mesh(createRoundedBoxGeometry(2.3, 0.22, 0.42, 2, 0.05), oakMat);
      winSill.position.set(1.42, 1.32, 2.0);
      petCafeGroup.add(winFrame, winPane, winSill);

      // Cute Pink-and-Cream Striped Awning over front façade
      for (let i = 0; i < 8; i++) {
        const stripe = new THREE.Mesh(
          createRoundedBoxGeometry(0.72, 0.15, 1.25, 2, 0.04),
          i % 2 === 0 ? pinkStripeMat : creamStripeMat
        );
        stripe.position.set(-2.52 + i * 0.72, 3.68, 2.26);
        stripe.rotation.x = 0.26;
        stripe.castShadow = true;
        petCafeGroup.add(stripe);
      }

      // Giant Glowing Paw Emblem on Front Gable
      const pawSign = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.22, 16), pawSignMat);
      pawSign.rotation.x = Math.PI / 2;
      pawSign.position.set(0, 4.92, 2.02);
      petCafeGroup.add(pawSign);
    }
    scene.add(petCafeGroup);

    const cafeTagEl = document.createElement('div');
    cafeTagEl.className = 'player-tag cursor-pointer';
    cafeTagEl.onclick = () => {
      cameraLookAtRef.current.set(cafePos.x, 3.0, cafePos.z);
      cameraTargetPosRef.current = new THREE.Vector3(cafePos.x + 11.5, 9.2, cafePos.z + 9.5);
      if (isNearCafeRef.current) {
        setIsPetCafeOpen(true);
      }
    };
    cafeTagEl.innerHTML = `
      <div class="player-tag-pill">
        ☕ Pet Café<span class="tag-detail"> • คาเฟ่สัตว์เลี้ยง</span>
      </div>
    `;
    labelsContainer.appendChild(cafeTagEl);

    // 3D Fortune Teller Pavilion (Hero Scale r = 4.9 บนปีกซ้ายจัตุรัสครึ่งวงกลมฝั่งใต้ (-32.5, +32.0) rotY: +0.48 หันเฉียง 3/4 SSE รับลานน้ำพุและกล้องหลัก, scale 1.85)
    const fortuneRotY = 0.48;
    const fortunePos = new THREE.Vector3(-32.5, 0.0, 32.0);
    const fortuneBoothController = createFortuneBoothController({
      scene,
      labelsContainer,
      position: fortunePos,
      rotationY: fortuneRotY,
      scale: 1.85,
      onSelectBooth: () => {
        cameraLookAtRef.current.set(fortunePos.x, 2.8, fortunePos.z);
        cameraTargetPosRef.current = new THREE.Vector3(fortunePos.x + 10.5, 9.2, fortunePos.z + 9.5);
        openFortuneWithSabotageCheckRef.current();
      },
    });

    const specialCatTrackRect = {
      minX: trackStartX,
      maxX: trackEndX,
      minZ: sideTrackZ - trackWidth * 0.5,
      maxZ: sideTrackZ + trackWidth * 0.5,
    };
    const phatzeCatController = createPhatzeChaoticCatController({
      scene,
      labelsContainer,
      walkBounds: islandWalkBounds,
      trackRect: specialCatTrackRect,
    });
    phatzeCatCtrlRef.current = phatzeCatController;
    phatzeCatController.applyPuppetCommand(specialCatStateRef.current);

    const roadRageVehicleController = createRoadRageVehicleController({
      scene,
      labelsContainer,
    });
    roadRageCtrlRef.current = roadRageVehicleController;
    roadRageVehicleController.applyPuppetCommand(roadRageStateRef.current);

    const stageLiveCss3dController = createStageLiveCss3dController({
      container: css3dRef.current,
      initialWidth: window.innerWidth,
      initialHeight: window.innerHeight,
    });
    stageLiveCss3dCtrlRef.current = stageLiveCss3dController;
    stageLiveCss3dController.syncConfig(liveCss3dConfigRef.current);

    const specialCatCoinsController = createSpecialCatCoinsController(scene, sampleIslandGroundY);
    specialCatCoinsCtrlRef.current = specialCatCoinsController;
    specialCatCoinsController.syncCoins(specialCatCoinsDataRef.current);
    let wasAxisWalkingForCatCoin = false;
    let nextAxisWalkCatCoinAtMs = 0;

    const handleSpecialCatKeyGuard = (ev: KeyboardEvent) => {
      const keyLower = (ev.key || '').toLowerCase();
      const isPrintScreen = keyLower === 'printscreen';
      const isSnipCombo = (ev.ctrlKey || ev.metaKey) && ev.shiftKey && (keyLower === 's' || keyLower === '3' || keyLower === '4');
      if (isPrintScreen || isSnipCombo) {
        phatzeCatController.notifyScreenshotAttempt();
      }
    };
    window.addEventListener('keydown', handleSpecialCatKeyGuard);
    window.addEventListener('keyup', handleSpecialCatKeyGuard);

    // Enlarged Hokkaido 2×2 Grand Sports Park Complex on the East Plaza (`@/games`)
    const gameZonesController = createIslandGameZonesController({
      scene,
      labelsContainer,
      qualityTier: qCfg.tier,
      islandCenterX,
      islandW,
      islandD,
      sportsPlazaX,
      sportsPlazaBackX,
      zoneOverrides: {
        volleyball: {
          x: 50.0,
          z: -15.5,
          proximityRadius: 8.5,
          scaleX: 15.4 / 13.6,
          scaleY: 1.24,
          scaleZ: 10.0 / 8.6,
        },
        soccer: {
          x: 67.5,
          z: -15.5,
          proximityRadius: 8.5,
          scaleX: 16.0 / 14.1,
          scaleY: 1.24,
          scaleZ: 10.4 / 9.1,
        },
        sumo: {
          x: 50.0,
          z: 15.5,
          rotY: -0.52,
          proximityRadius: 7.5,
          scaleX: 1.64,
          scaleY: 1.48,
          scaleZ: 1.64,
        },
        taekwondo: {
          x: 67.5,
          z: 15.5,
          rotY: -0.35,
          proximityRadius: 7.5,
          scaleX: 1.84,
          scaleY: 1.56,
          scaleZ: 1.86,
        },
        partyboard: {
          x: 58.5,
          z: 26.5,
          rotY: -0.42,
          proximityRadius: 6.8,
        },
        snowball: {
          x: SNOWBALL_DEFAULT_POS.x,
          z: SNOWBALL_DEFAULT_POS.z,
          proximityRadius: 11.5,
        },
      },
      getPlayers: () => playersRef.current,
      getLiveLobby: (gameId) => getLiveGameLobbyRef.current(gameId),
      getWalkingSpectatorId: () => walkingSpectatorIdRef.current,
      isNearZone: (gameId) => isNearGameZoneRef.current(gameId),
      focusCamera: (lookAt, camPos) => {
        cameraLookAtRef.current.copy(lookAt);
        cameraTargetPosRef.current = new THREE.Vector3(lookAt.x, camPos.y, camPos.z);
      },
      walkSpectatorTo: (target) => {
        walkTargetRef.current = target;
      },
      openGame: (opts) => openGameRef.current(opts),
    });

    // 3D Ragnarok Mobile Style Hero Wooden Quest Board (Hero Scale 6.4×2.8 บนปีกซ้ายจัตุรัสครึ่งวงกลมฝั่งใต้ (-19.0, +28.5) rotY: +0.24)
    const questBoardRotY = 0.24;
    const questBoardPos = new THREE.Vector3(-19.0, 0.0, 28.5);
    const questBoardGroup = new THREE.Group();
    questBoardGroup.position.copy(questBoardPos);
    questBoardGroup.rotation.y = questBoardRotY;
    questBoardGroup.scale.set(1.88, 1.82, 2.08);
    questBoardGroup.add(
      createSoftContactShadowMesh(2.15, 1.05, {
        y: (CONTACT_SHADOW_DEFAULT_Y - questBoardPos.y) / 1.82,
        opacity: 0.32,
      })
    );

    const roWoodDarkMat = new THREE.MeshStandardMaterial({ color: 0x5c3317, roughness: 0.82 });
    const roWoodMidMat = new THREE.MeshStandardMaterial({ color: 0x7c4821, roughness: 0.78 });
    const roWoodRoofMat = new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.72 });
    const roCorkMat = new THREE.MeshStandardMaterial({ color: 0x4a2912, roughness: 0.92 });

    // Stone base plinth
    const boardPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.16, 1.3),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 })
    );
    boardPlinth.position.y = 0.08;
    boardPlinth.receiveShadow = true;
    questBoardGroup.add(boardPlinth);

    // Curved/angled sturdy wooden side posts (RO Mobile silhouette)
    [-1.32, 1.32].forEach((px) => {
      const lowerPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.35, 8), roWoodDarkMat);
      lowerPost.position.set(px, 0.72, 0.1);
      lowerPost.rotation.x = -0.14;
      lowerPost.castShadow = true;
      const upperPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.45, 8), roWoodDarkMat);
      upperPost.position.set(px, 1.98, 0.02);
      upperPost.rotation.x = 0.1;
      upperPost.castShadow = true;
      questBoardGroup.add(lowerPost, upperPost);
    });

    // Main wooden bulletin frame & recessed corkboard
    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(2.68, 1.72, 0.22), roWoodMidMat);
    boardFrame.position.set(0, 1.78, 0);
    boardFrame.castShadow = true;
    boardFrame.receiveShadow = true;
    const boardBack = new THREE.Mesh(new THREE.BoxGeometry(2.34, 1.42, 0.25), roCorkMat);
    boardBack.position.set(0, 1.78, 0.01);
    questBoardGroup.add(boardFrame, boardBack);

    // Sloped shingled wooden roof + carved crest + Hokkaido snow blanket on top
    const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 1.15), roWoodRoofMat);
    roofLeft.position.set(-0.76, 2.86, 0.06);
    roofLeft.rotation.z = 0.28;
    roofLeft.castShadow = true;
    const roofLeftSnow = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.11, 1.2), roofSnowMat);
    roofLeftSnow.position.set(-0.78, 2.97, 0.06);
    roofLeftSnow.rotation.z = 0.28;
    const roofRight = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 1.15), roWoodRoofMat);
    roofRight.position.set(0.76, 2.86, 0.06);
    roofRight.rotation.z = -0.28;
    roofRight.castShadow = true;
    const roofRightSnow = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.11, 1.2), roofSnowMat);
    roofRightSnow.position.set(0.78, 2.97, 0.06);
    roofRightSnow.rotation.z = -0.28;
    const roofCrest = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 0.26), roWoodMidMat);
    roofCrest.position.set(0, 3.22, 0.06);
    roofCrest.castShadow = true;
    questBoardGroup.add(roofLeft, roofLeftSnow, roofRight, roofRightSnow, roofCrest);

    // Pinned parchment quest notices (cream, gold, mint green) with red/gold pushpins
    const pinnedNotices = [
      { x: -0.78, y: 2.02, w: 0.48, h: 0.6, rot: 0.08, color: 0xf7e7c4, pin: 0xef4444 },
      { x: -0.22, y: 2.06, w: 0.44, h: 0.56, rot: -0.06, color: 0x6ee7b7, pin: 0xfacc15 },
      { x: 0.34, y: 1.98, w: 0.5, h: 0.62, rot: 0.05, color: 0xfef08a, pin: 0xef4444 },
      { x: 0.84, y: 1.88, w: 0.46, h: 0.55, rot: -0.1, color: 0xf3dfb6, pin: 0xf97316 },
      { x: -0.52, y: 1.42, w: 0.52, h: 0.46, rot: -0.05, color: 0xfde68a, pin: 0xef4444 },
      { x: 0.16, y: 1.38, w: 0.5, h: 0.44, rot: 0.09, color: 0xf7e7c4, pin: 0xef4444 },
    ];
    pinnedNotices.forEach((n) => {
      const paper = new THREE.Mesh(
        new THREE.BoxGeometry(n.w, n.h, 0.03),
        new THREE.MeshStandardMaterial({ color: n.color, roughness: 0.7 })
      );
      paper.position.set(n.x, n.y, 0.155);
      paper.rotation.z = n.rot;
      const pin = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 8, 8),
        new THREE.MeshStandardMaterial({ color: n.pin, roughness: 0.35 })
      );
      pin.position.set(n.x, n.y + n.h * 0.38, 0.185);
      questBoardGroup.add(paper, pin);
    });

    questBoardGroup.traverse((obj) => {
      obj.userData.isQuestBoard = true;
    });
    convertGroupToStylizedToon(questBoardGroup, { outline: true });

    // Back-side (-Z, track-facing) Official Weight-Loss Reward Contract Poster (mounted AFTER toon conversion to keep text crisp!)
    const contractPosterGroup = new THREE.Group();
    const contractScaleX = 1.88;
    const contractScaleY = 1.82;
    const posterLocalH = 1.24;
    const posterLocalW = (posterLocalH * contractScaleY * (756 / 1024)) / contractScaleX;

    const contractBackingMat = new THREE.MeshStandardMaterial({
      color: 0xf4e3b8,
      roughness: 0.72,
    });
    setMaterialOutline(contractBackingMat, false);
    const contractBacking = new THREE.Mesh(
      new THREE.BoxGeometry(posterLocalW + 0.08, posterLocalH + 0.08, 0.018),
      contractBackingMat
    );
    contractBacking.position.set(0, 1.78, -0.123);
    contractPosterGroup.add(contractBacking);

    const contractTex = new THREE.TextureLoader().load('/images/weight_loss_contract.jpg');
    contractTex.colorSpace = THREE.SRGBColorSpace;
    contractTex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const contractMat = new THREE.MeshStandardMaterial({
      map: contractTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: contractTex,
      emissiveIntensity: 0.24,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.FrontSide,
    });
    setMaterialOutline(contractMat, false);
    const contractPosterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(posterLocalW, posterLocalH),
      contractMat
    );
    contractPosterMesh.position.set(0, 1.78, -0.136);
    contractPosterMesh.rotation.y = Math.PI;
    contractPosterGroup.add(contractPosterMesh);

    const contractPinMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 });
    setMaterialOutline(contractPinMat, false);
    [-1, 1].forEach((sideSign) => {
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), contractPinMat);
      pin.position.set(sideSign * posterLocalW * 0.41, 1.78 + posterLocalH * 0.44, -0.148);
      contractPosterGroup.add(pin);
    });

    // Subtle decorative side sticky notes flanking the official contract on the back corkboard
    const backSideNotes = [
      { x: -0.82, y: 1.96, w: 0.36, h: 0.42, rot: -0.07, color: 0xfef08a, pin: 0xf97316 },
      { x: 0.82, y: 1.56, w: 0.36, h: 0.4, rot: 0.08, color: 0xbae6fd, pin: 0xef4444 },
    ];
    backSideNotes.forEach((n) => {
      const noteMat = new THREE.MeshStandardMaterial({ color: n.color, roughness: 0.75 });
      setMaterialOutline(noteMat, false);
      const note = new THREE.Mesh(new THREE.BoxGeometry(n.w, n.h, 0.02), noteMat);
      note.position.set(n.x, n.y, -0.128);
      note.rotation.z = n.rot;
      const notePinMat = new THREE.MeshStandardMaterial({ color: n.pin, roughness: 0.35 });
      setMaterialOutline(notePinMat, false);
      const notePin = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), notePinMat);
      notePin.position.set(n.x, n.y + n.h * 0.36, -0.144);
      contractPosterGroup.add(note, notePin);
    });

    contractPosterGroup.traverse((obj) => {
      obj.userData.isQuestBoard = true;
      obj.userData.isContractPoster = true;
    });
    questBoardGroup.add(contractPosterGroup);
    scene.add(questBoardGroup);

    // Pluggable 3D Seasonal Festival World Controller (dynamically mounted/swapped on schedule or admin override)
    let festivalSceneController: FestivalSceneController | null = null;
    let activeSceneFestivalId: string | null = null;
    let prevWorldReplaced = false;
    let localFestivalBubbleTimer: ReturnType<typeof setTimeout> | null = null;
    const festivalAvatarsMap = new Map<number, FestivalAvatarRef>();

    const mountFestivalController = (mod: typeof festival.moduleRef.current) => {
      if (festivalSceneController) {
        festivalSceneController.dispose();
        festivalSceneController = null;
      }
      activeFestivalSceneCtrlRef.current = null;
      activeSceneFestivalId = mod?.definition.id ?? null;
      if (!mod) {
        festival.bindSceneCommandHandler(null);
        festival.bindSceneRealtimeHandler(null);
        return;
      }
      festivalSceneController = mod.createSceneController({
        scene,
        labelsContainer,
        qualityTier: qCfg.tier,
        islandCenterX,
        islandW,
        islandD,
        showToast,
        onFocusItem: festival.focusItem,
        setSkyGazeMode: (enabled) => festival.setIsSkyGaze(enabled),
        broadcastRealtimeEvent,
        onUiStateChange: festival.setSceneUiState,
        onPlayerTeleport: (tx, ty, tz, tRotY) => {
          const uid = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
          const m = uid !== null ? charMeshMapRef.current.get(uid) : null;
          if (!m) return;
          m.rootGroup.position.set(tx, ty, tz);
          m.targetPos.set(tx, ty, tz);
          if (typeof tRotY === 'number') m.rootGroup.rotation.y = tRotY;
          walkTargetRef.current = null;
        },
        onLocalSpeechBubble: (text, durationMs = 3600) => {
          const uid = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
          if (uid === null) return;
          const m = charMeshMapRef.current.get(uid);
          const bubbleEl = m?.speechBubbleEl ?? null;
          if (bubbleEl) {
            bubbleEl.textContent = `💬 ${text}`;
            bubbleEl.classList.remove('hidden');
          }
          broadcastRealtimeEvent('status', { userId: uid, statusText: text });
          if (localFestivalBubbleTimer) clearTimeout(localFestivalBubbleTimer);
          localFestivalBubbleTimer = setTimeout(() => {
            if (bubbleEl && bubbleEl.textContent === `💬 ${text}`) {
              bubbleEl.textContent = '';
              bubbleEl.classList.add('hidden');
            }
          }, durationMs);
        },
      });
      activeFestivalSceneCtrlRef.current = festivalSceneController;
      festival.bindSceneCommandHandler((cmd, payload) => {
        festivalSceneController?.handleCommand?.(cmd, payload);
      });
      festival.bindSceneRealtimeHandler((ev, payload) => {
        festivalSceneController?.handleRealtimeEvent?.(ev, payload);
      });
    };

    mountFestivalController(festival.moduleRef.current);

    const questBoardTagEl = document.createElement('div');
    questBoardTagEl.className = 'player-tag pointer-events-none';
    questBoardTagEl.innerHTML = `
      <div class="player-tag-pill">
        📋 บอร์ดสัญญา<span class="tag-detail"> • เควสพิเศษ</span>
      </div>
    `;
    labelsContainer.appendChild(questBoardTagEl);

    // 3D Fishing Rig (คันเบ็ด + สายเบ็ด + ทุ่นลอยน้ำ + วงคลื่น + เสาแสงตามระดับความแรร์!)
    const fishingRigGroup = new THREE.Group();
    fishingRigGroup.visible = false;

    const rodPivot = new THREE.Group();
    const rodShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.055, 2.9, 8),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 })
    );
    rodShaft.rotation.z = -Math.PI / 3.2;
    rodShaft.position.set(1.15, 0.85, 0);
    rodPivot.add(rodShaft);
    const rodGrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.45, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
    );
    rodGrip.rotation.z = -Math.PI / 3.2;
    rodGrip.position.set(0.12, 0.14, 0);
    rodPivot.add(rodGrip);
    fishingRigGroup.add(rodPivot);

    const fishingLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -1, 0),
    ]);
    const fishingLineMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 });
    const fishingLineMesh = new THREE.Line(fishingLineGeo, fishingLineMat);
    fishingRigGroup.add(fishingLineMesh);

    const bobberGroup = new THREE.Group();
    const bobberTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 })
    );
    const bobberBottom = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
    );
    bobberGroup.add(bobberTop, bobberBottom);
    fishingRigGroup.add(bobberGroup);

    const splashRingMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });
    const splashRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.42, 24), splashRingMat);
    splashRingMesh.rotation.x = -Math.PI / 2;
    splashRingMesh.visible = false;
    fishingRigGroup.add(splashRingMesh);

    // Lazy 3D Fishing Rigs for Remote Players so everyone sees friends fishing in real time!
    interface RemoteFishingRig {
      group: THREE.Group;
      rodPivot: THREE.Group;
      bobberGroup: THREE.Group;
      lineGeo: THREE.BufferGeometry;
      splashRing: THREE.Mesh;
      splashMat: THREE.MeshBasicMaterial;
      biteSprite: THREE.Sprite;
    }
    const remoteFishingRigs = new Map<number, RemoteFishingRig>();
    const getOrCreateRemoteFishingRig = (uid: number): RemoteFishingRig => {
      const existing = remoteFishingRigs.get(uid);
      if (existing) return existing;
      const group = new THREE.Group();
      const rPivot = new THREE.Group();
      const rShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.055, 2.9, 8),
        new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 })
      );
      rShaft.rotation.z = -Math.PI / 3.2;
      rShaft.position.set(1.15, 0.85, 0);
      const rGrip = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, 0.45, 8),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
      );
      rGrip.rotation.z = -Math.PI / 3.2;
      rGrip.position.set(0.12, 0.14, 0);
      rPivot.add(rShaft, rGrip);
      group.add(rPivot);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -1, 0),
      ]);
      const lineMesh = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 })
      );
      group.add(lineMesh);

      const bGroup = new THREE.Group();
      const bTop = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 })
      );
      const bBot = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })
      );
      bGroup.add(bTop, bBot);
      group.add(bGroup);

      const sMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      });
      const sRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.42, 20), sMat);
      sRing.rotation.x = -Math.PI / 2;
      sRing.visible = false;
      group.add(sRing);

      const bSprite = new THREE.Sprite(biteAlertSprite.material);
      bSprite.scale.set(1.1, 1.1, 1);
      bSprite.visible = false;
      group.add(bSprite);

      group.visible = false;
      scene.add(group);
      const rig: RemoteFishingRig = {
        group,
        rodPivot: rPivot,
        bobberGroup: bGroup,
        lineGeo,
        splashRing: sRing,
        splashMat: sMat,
        biteSprite: bSprite,
      };
      remoteFishingRigs.set(uid, rig);
      return rig;
    };

    // Harvest Moon BTN Iconic "!" Exclamation Mark Sprite above character head
    const biteAlertCanvas = document.createElement('canvas');
    biteAlertCanvas.width = 128;
    biteAlertCanvas.height = 128;
    const baCtx = biteAlertCanvas.getContext('2d');
    if (baCtx) {
      baCtx.fillStyle = '#ffffff';
      baCtx.beginPath();
      baCtx.arc(64, 64, 54, 0, Math.PI * 2);
      baCtx.fill();
      baCtx.lineWidth = 8;
      baCtx.strokeStyle = '#dc2626';
      baCtx.stroke();
      baCtx.fillStyle = '#dc2626';
      baCtx.font = '900 84px sans-serif';
      baCtx.textAlign = 'center';
      baCtx.textBaseline = 'middle';
      baCtx.fillText('!', 64, 68);
    }
    const biteAlertTex = new THREE.CanvasTexture(biteAlertCanvas);
    const biteAlertSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: biteAlertTex, transparent: true, depthTest: false })
    );
    biteAlertSprite.scale.set(1.15, 1.15, 1);
    biteAlertSprite.visible = false;
    fishingRigGroup.add(biteAlertSprite);

    // 3D Catch Celebration FX (วงคลื่น + เสาแสง Rare/Legendary แยกจากคันเบ็ดเพื่อให้โชว์ต่อหลังดึงเบ็ดได้)
    const fishingFxGroup = new THREE.Group();
    fishingFxGroup.visible = false;
    const catchBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const catchBeamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 16, 20, 1, true), catchBeamMat);
    catchBeamMesh.position.y = 8;
    fishingFxGroup.add(catchBeamMesh);

    const catchRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const catchRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.82, 28), catchRingMat);
    catchRingMesh.rotation.x = -Math.PI / 2;
    catchRingMesh.position.y = 0.08;
    fishingFxGroup.add(catchRingMesh);

    const catchRing2Mat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const catchRing2Mesh = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.05, 28), catchRing2Mat);
    catchRing2Mesh.rotation.x = -Math.PI / 2;
    catchRing2Mesh.position.y = 0.14;
    fishingFxGroup.add(catchRing2Mesh);

    // พี่ยาม 3D พุ่งขึ้นมาจากทะเลตอนแอบตกปลาเกินโควต้า!
    const seaGuardPopParts = buildCustomGuardCharacter('/images/guard_face_tex.jpg');
    seaGuardPopParts.rootGroup.visible = false;
    fishingFxGroup.add(seaGuardPopParts.rootGroup);

    scene.add(fishingRigGroup);
    scene.add(fishingFxGroup);
    let lastFoodVolleyAt = 0;
    const remoteEjectSentAt: Record<number, number> = {};

    // 3D Flying Food Projectiles Pool (หมูกรอบ / น่องไก่ทอด / ลูกชิ้นปิ้ง ที่พี่ยามปาไล่เมื่อคนบุกสนามหลายคน!)
    interface GuardFoodProjectile {
      mesh: THREE.Group;
      active: boolean;
      startPos: THREE.Vector3;
      targetUserId: number;
      launchedAt: number;
      durationMs: number;
    }
    const guardProjectiles: GuardFoodProjectile[] = [];
    const porkMeatMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.55 });
    const porkFatMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
    const porkCrustMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
    const boneWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

    for (let pi = 0; pi < 10; pi++) {
      const pGroup = new THREE.Group();
      if (pi % 3 === 0) {
        // หมูกรอบ 3 ชั้นชิ้นยักษ์
        const meat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.24), porkMeatMat);
        const fat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.24), porkFatMat);
        fat.position.y = 0.11;
        const crust = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.26), porkCrustMat);
        crust.position.y = 0.18;
        pGroup.add(meat, fat, crust);
      } else if (pi % 3 === 1) {
        // น่องไก่ทอดสีทอง
        const drum = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), porkCrustMat);
        drum.scale.set(1.35, 0.95, 0.95);
        const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 8), boneWhiteMat);
        bone.rotation.z = Math.PI / 2;
        bone.position.x = -0.24;
        pGroup.add(drum, bone);
      } else {
        // ลูกชิ้นปิ้งเสียบไม้
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 6), porkFatMat);
        stick.rotation.z = Math.PI / 2;
        [-0.14, 0, 0.14].forEach((bx) => {
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), porkMeatMat);
          ball.position.x = bx;
          pGroup.add(ball);
        });
        pGroup.add(stick);
      }
      pGroup.scale.setScalar(1.45);
      pGroup.visible = false;
      scene.add(pGroup);
      guardProjectiles.push({
        mesh: pGroup,
        active: false,
        startPos: new THREE.Vector3(),
        targetUserId: -1,
        launchedAt: 0,
        durationMs: 420,
      });
    }

    const clouds: THREE.Group[] = [];
    const cloudMat = createStylizedToonMaterial({
      color: 0xffffff,
      emissive: 0xeaf6ff,
      emissiveIntensity: 0.18,
      outline: false,
    });
    const cloudBoundX = halfLen + 26;
    for (let i = 0; i < 8; i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.9 + Math.random() * 0.6, 12, 12), cloudMat);
        puff.position.set((j - 1) * 1.0, Math.random() * 0.3, 0);
        cloud.add(puff);
      }
      cloud.position.set(
        -cloudBoundX + (i / 7) * cloudBoundX * 2,
        12 + (i % 3) * 2.2,
        -(islandD / 2 + 6) - (i % 2) * 6
      );
      scene.add(cloud);
      clouds.push(cloud);
    }

    const crownMesh = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xFACC15,
      metalness: 0.7,
      roughness: 0.2,
      emissive: 0xCA8A04,
      emissiveIntensity: 0.25,
    });
    crownMesh.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.22, 16), goldMat));
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 8), goldMat);
      spike.position.set(Math.cos(angle) * 0.26, 0.22, Math.sin(angle) * 0.26);
      crownMesh.add(spike);
    }
    if (leaderIdRef.current === null) crownMesh.visible = false;
    scene.add(crownMesh);

    const flameParticles: { mesh: THREE.Mesh; offset: number; speed: number }[] = [];
    const fireGeo = new THREE.SphereGeometry(0.18, 8, 8);
    for (let i = 0; i < 14; i++) {
      const fireMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xFF4D8D : 0xFACC15,
        transparent: true,
        opacity: 0.85,
      });
      const pMesh = new THREE.Mesh(fireGeo, fireMat);
      if (loserIdRef.current === null) pMesh.visible = false;
      scene.add(pMesh);
      flameParticles.push({ mesh: pMesh, offset: Math.random() * Math.PI * 2, speed: 1.5 + Math.random() * 1.5 });
    }

    const meshes: any[] = [];
    const meshMap = new Map<number, any>();
    charMeshMapRef.current = meshMap;
    const trackMarkers: Array<{
      id: number;
      parts: TrackMarkerParts;
      tagEl: HTMLElement;
      pos: THREE.Vector3;
    }> = [];
    const stepChaserTokens: Array<{
      id: number;
      group: THREE.Group;
      petParts: ReturnType<typeof buildPetMesh>;
      markerParts: TrackMarkerParts | null;
      ringMat: THREE.MeshBasicMaterial;
      tagEl: HTMLElement;
      pos: THREE.Vector3;
    }> = [];

    // ลู่วิ่งก้าวเดิน 7 เลนกลางเกาะ (เฉพาะ Top 7 ที่ยังไม่ถึงเส้นชัย < 100% จัดเรียงเลนสไตล์โอลิมปิกให้ #1 อยู่เลนกลาง!):
    // - หากผู้เล่นมีสัตว์เลี้ยงและไม่ได้กด "พาสัตว์เลี้ยงเดินเล่น" -> ส่งน้องสัตว์เลี้ยง 3D ออกมาวิ่งในลู่แทน!
    // - หากกด "พาสัตว์เลี้ยงเดินเล่น" หรือยังไม่มีสัตว์เลี้ยง -> ปักป้ายประจำตัว 3D ไว้ในลู่แทน!
    const TOP7_LANE_ORDER = [3, 2, 4, 1, 5, 0, 6];
    let lastTrackTokensSig = '';

    const rebuildStepChaserTokens = (
      nextRanked: typeof rankedPlayers,
      applyOutlinePass: boolean
    ) => {
      const { activeChasers: nextChasers } = selectTopActiveStepChasers(nextRanked, laneCount);
      const petRacingIds = new Set<number>();
      const petWalkingTop7Ids = new Set<number>();
      const sigRows = nextChasers.map((chaser, slotIdx) => {
        const trueRankIdx = nextRanked.findIndex((r) => r.id === chaser.id);
        const resolvedPetType = resolvePlayerPetType(chaser);
        const isSpecialCatRefusingTrack = chaser.id === specialCatActiveOwnerIdRef.current;
        const isPetOutForWalk = Boolean(chaser.isRoaming) && resolvedPetType !== 'none';
        if (resolvedPetType !== 'none' && !isPetOutForWalk && !isSpecialCatRefusingTrack) {
          petRacingIds.add(chaser.id);
        } else if (isPetOutForWalk) {
          petWalkingTop7Ids.add(chaser.id);
        }
        return [
          slotIdx,
          chaser.id,
          chaser.name,
          trueRankIdx,
          Math.round((chaser.progressRatio ?? 0) * 1000),
          Math.round(chaser.progressPct ?? 0),
          chaser.bandColor || chaser.colorHex || '',
          resolvedPetType,
          isPetOutForWalk ? 1 : 0,
          isSpecialCatRefusingTrack ? 1 : 0,
          chaser.equipMarker || 'marker_wood',
          chaser.propColors?.pet || '',
        ];
      });
      const nextSig = JSON.stringify(sigRows);
      if (nextSig === lastTrackTokensSig) {
        return { petRacingUserIds: petRacingIds, petWalkingTop7UserIds: petWalkingTop7Ids };
      }
      lastTrackTokensSig = nextSig;

      for (const oldTk of stepChaserTokens) {
        if (oldTk.petParts) oldTk.petParts.petGroup.userData.disposed = true;
        if (oldTk.markerParts) oldTk.markerParts.group.userData.disposed = true;
        scene.remove(oldTk.group);
        disposeObject3D(oldTk.group);
        oldTk.tagEl.remove();
      }
      stepChaserTokens.length = 0;

      nextChasers.forEach((chaser, slotIdx) => {
        const trueRankIdx = nextRanked.findIndex((r) => r.id === chaser.id);
        const t = Math.max(0.05, Math.min(0.94, 0.05 + (chaser.progressRatio ?? 0) * 0.89));
        const pt = trackCurve.getPointAt(t);
        const tan = trackCurve.getTangentAt(t);
        const normal = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
        const laneSlot = TOP7_LANE_ORDER[slotIdx] ?? slotIdx % laneCount;
        const laneCenterRatio = (laneSlot + 0.5) / laneCount - 0.5;
        const laneSpread = laneCenterRatio * (trackWidth - 1.35);
        const tokenPos = pt.clone().addScaledVector(normal, laneSpread);
        tokenPos.y = 0.2;
        const laneFacing = Math.atan2(-tan.z, tan.x);

        const tokenColor = new THREE.Color(chaser.bandColor || chaser.colorHex || '#facc15');
        const tokenGroup = new THREE.Group();
        tokenGroup.position.copy(tokenPos);

        const ringMat = new THREE.MeshBasicMaterial({
          color: tokenColor,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
        });
        const laneRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.66, 28), ringMat);
        laneRing.rotation.x = -Math.PI / 2;
        laneRing.position.y = 0.03;
        tokenGroup.add(laneRing);

        const resolvedPetType = resolvePlayerPetType(chaser);
        const isSpecialCatRefusingTrack = chaser.id === specialCatActiveOwnerIdRef.current;
        const isPetOutForWalk = Boolean(chaser.isRoaming) && resolvedPetType !== 'none';
        const runnerPetParts =
          resolvedPetType !== 'none' && !isPetOutForWalk && !isSpecialCatRefusingTrack
            ? buildPetMesh(resolvedPetType, chaser.propColors?.pet)
            : null;
        let runnerMarkerParts: TrackMarkerParts | null = null;

        if (runnerPetParts) {
          runnerPetParts.petGroup.scale.setScalar(1.42);
          runnerPetParts.petGroup.rotation.y = laneFacing;
          tokenGroup.add(runnerPetParts.petGroup);
        } else {
          runnerMarkerParts = buildTrackMarkerMesh(
            chaser.equipMarker || 'marker_wood',
            chaser.bandColor || chaser.colorHex || '#FFE600'
          );
          runnerMarkerParts.group.scale.setScalar(1.02);
          runnerMarkerParts.group.rotation.y = -Math.PI * 0.4;
          tokenGroup.add(runnerMarkerParts.group);
        }
        if (applyOutlinePass) {
          applySceneOutlineSafetyPass(tokenGroup);
        }
        scene.add(tokenGroup);

        const rankBadge = trueRankIdx === 0 ? '👑#1' : `#${trueRankIdx + 1}`;
        const repIcon = isSpecialCatRefusingTrack
          ? '🐱🚫'
          : runnerPetParts
            ? '🐾'
            : isPetOutForWalk
              ? '🚩'
              : '🪧';
        const pctVal = Math.round(chaser.progressPct ?? 0);
        const tokenTagEl = document.createElement('div');
        tokenTagEl.className = 'player-tag cursor-pointer flex flex-col items-center';
        const chaserId = chaser.id;
        tokenTagEl.onclick = () => {
          const latestP = meshMap.get(chaserId)?.player ?? chaser;
          openEditModal(latestP);
        };
        tokenTagEl.innerHTML = `
          <div class="player-tag-pill player-tag-pill--mini">
            <span class="player-tag-rank">${repIcon} ${rankBadge}</span>
            <span class="font-[family-name:var(--font-kanit)]">${escHtmlTop(chaser.name)}${isSpecialCatRefusingTrack ? ' (แมวโดดร่ม!)' : ''}</span>
            <span class="tag-detail player-tag-pct">${pctVal}%</span>
          </div>
        `;
        labelsContainer.appendChild(tokenTagEl);

        stepChaserTokens.push({
          id: chaser.id,
          group: tokenGroup,
          petParts: runnerPetParts,
          markerParts: runnerMarkerParts,
          ringMat,
          tagEl: tokenTagEl,
          pos: tokenPos,
        });
      });

      return { petRacingUserIds: petRacingIds, petWalkingTop7UserIds: petWalkingTop7Ids };
    };

    const escapeTagHtml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const computePlayerModelKey = (
      p: Player,
      activePropType: string,
      netPower: number,
      isPetRacingOnTrack: boolean,
      isSoakingInOnsen: boolean
    ) => {
      const powerTier =
        netPower >= 6 ? 2 : netPower >= 3 ? 1 : netPower <= -6 ? -2 : netPower <= -3 ? -1 : 0;
      return JSON.stringify([
        p.role || 'competitor',
        p.species || 'bunny',
        p.breed || '',
        p.colorHex || '',
        p.bandColor || '',
        p.equipHat || 'none',
        p.equipFace || 'face_none',
        p.equipArmor || 'armor_none',
        p.equipWeapon || 'weapon_none',
        p.equipWings || 'wings_none',
        p.equipAura || 'aura_none',
        p.equipMount || 'mount_none',
        p.equipPetGear || '',
        p.petType || 'none',
        Boolean(p.isRoaming),
        p.propColors || null,
        activePropType,
        powerTier,
        isPetRacingOnTrack,
        isSoakingInOnsen,
        p.id === specialCatActiveOwnerIdRef.current,
        p.id === roadRageActiveOwnerIdRef.current,
      ]);
    };

    const buildPlayerMeshEntry = (params: {
      p: Player;
      idx: number;
      specSlot: number;
      totalRoamers: number;
      rankedInfo: (typeof rankedPlayers)[number] | undefined;
      rankIndex: number;
      rankedCount: number;
      dailyAct: { animType: string; label: string } | undefined;
      petRacingUserIds: Set<number>;
      petWalkingTop7UserIds: Set<number>;
      townSpawnMap: ReturnType<typeof computeIslandTownSpawnPositions> | null;
      activeCurrentUserId: number | null;
      preservePose?: { pos: THREE.Vector3; rotY: number };
      applyOutlinePass?: boolean;
    }) => {
      const {
        p,
        idx,
        specSlot,
        totalRoamers,
        rankedInfo,
        rankIndex,
        rankedCount,
        dailyAct,
        petRacingUserIds,
        petWalkingTop7UserIds,
        townSpawnMap,
        activeCurrentUserId,
        preservePose,
        applyOutlinePass = false,
      } = params;
      const isLegacySpectator = p.role === 'spectator';
      const isBeachWalker = true;
      const isWalkingPetFromTrack = petWalkingTop7UserIds.has(p.id);
      const isTop7 = !isLegacySpectator && rankIndex >= 0 && rankIndex < 7;
      const isMiniRank = !isLegacySpectator && !isTop7;
      const rankScale = isMiniRank ? 0.88 : 1.0;
      const style = STYLES[idx % STYLES.length];

      let targetPos: THREE.Vector3;
      let facingY: number;
      if (preservePose) {
        targetPos = preservePose.pos.clone();
        facingY = preservePose.rotY;
      } else {
        const townSpot = townSpawnMap?.get(p.id);
        const ptX = townSpot ? townSpot.x : -8.0;
        const targetZ = townSpot ? townSpot.z : 19.5;
        facingY = townSpot ? townSpot.facingY : 1.57;
        targetPos = new THREE.Vector3(ptX, sampleIslandGroundY(ptX, targetZ), targetZ);

        // Restore DB-saved positions for all participants (so offline friends appear at their real last spot)
        // plus active player's local cache or live Realtime peers; fall back to Hokkaido Living Town otherwise.
        const liveRemoteMoved = Boolean(islandInterpolatorRef.current.getSample(p.id));
        const hasDbSavedPose = Boolean(p.savedPose) || dbSavedPosUserIdsRef.current.has(p.id);
        const allowSavedRestore =
          hasDbSavedPose ||
          (activeCurrentUserId !== null && p.id === activeCurrentUserId) ||
          liveRemoteMoved;
        const activeSoakOnBuild = onsenSoakersRef.current.get(p.id);
        const savedPos = allowSavedRestore ? savedSpectatorPosRef.current[p.id] : undefined;
        if (activeSoakOnBuild) {
          targetPos.set(
            activeSoakOnBuild.x,
            activeSoakOnBuild.tier === 'upper' ? ONSEN_UPPER_WATER_Y : ONSEN_LOWER_WATER_Y,
            activeSoakOnBuild.z
          );
          facingY = activeSoakOnBuild.facingY;
        } else if (savedPos) {
          let safeZ = savedPos.z;
          if (
            savedPos.x > trackStartX - 1.0 &&
            savedPos.x < trackEndX + 1.0 &&
            Math.abs(safeZ - sideTrackZ) < trackWidth / 2 + 0.8
          ) {
            safeZ =
              safeZ >= sideTrackZ
                ? sideTrackZ + trackWidth / 2 + 2.4
                : sideTrackZ - trackWidth / 2 - 2.4;
          }
          const clampedSaved = clampPointToRoundedBounds(savedPos.x, safeZ, islandWalkBounds);
          targetPos.set(clampedSaved.x, sampleIslandGroundY(clampedSaved.x, clampedSaved.z), clampedSaved.z);
          facingY = savedPos.rotY;
        }
      }

      const activePropType = dailyAct ? dailyAct.animType : '';
      const initialBellyScale = rankedInfo?.bellyScale ?? p.bmiBellyScale ?? 1;
      const initialMuscleScale = rankedInfo?.muscleScale ?? 1;
      const powerMeta = !isLegacySpectator
        ? resolvePowerBoostMeta(p.cheerCount ?? 0, p.temptCount ?? 0)
        : null;
      const netPower = powerMeta ? powerMeta.netPower : 0;
      const isSoakingInOnsen = onsenSoakersRef.current.has(p.id);
      const isRoadRageRider = p.id === roadRageActiveOwnerIdRef.current;
      const charParts = buildCharacterMesh({
        colorHex: p.colorHex || style.bodyColor,
        accessory: 'none',
        bandColor: p.bandColor || style.bandColor,
        bellyScale: initialBellyScale,
        muscleScale: initialMuscleScale,
        showDumbbells: false,
        spectatorProp: activePropType,
        species: p.breed || p.species || 'bunny',
        equipHat: p.equipHat || 'none',
        equipFace: p.equipFace || 'face_none',
        equipArmor: p.equipArmor || 'armor_none',
        equipWeapon: p.equipWeapon || 'weapon_none',
        equipWings: p.equipWings || 'wings_none',
        equipAura: p.equipAura || 'aura_none',
        equipMount: isRoadRageRider ? 'mount_none' : p.equipMount || 'mount_none',
        propColors: p.propColors,
        animMode: 'spectator',
        animSeed: idx,
        netPower,
        onsenSoakMode: isSoakingInOnsen,
      });
      const { rootGroup, bounceGroup, bodyMesh, legL, legR, armL, armR, normalEyes, happyFace, angryFace } = charParts;
      rootGroup.position.copy(targetPos);
      rootGroup.rotation.y = facingY;
      if (rankScale !== 1.0) {
        rootGroup.scale.setScalar(rankScale);
      }
      rootGroup.userData.playerId = p.id;
      rootGroup.userData.riderGroup = charParts.riderGroup;

      const petType = !isLegacySpectator ? resolvePlayerPetType(p) : 'none';
      const isPetRacingOnTrack = petRacingUserIds.has(p.id);
      const isSpecialCatOwner = p.id === specialCatActiveOwnerIdRef.current;
      const petParts =
        !isSoakingInOnsen && !isPetRacingOnTrack && !isSpecialCatOwner && petType !== 'none'
          ? buildPetMesh(petType, p.propColors?.pet)
          : null;
      if (petParts) {
        rootGroup.add(petParts.petGroup);
        if (petParts.leashMesh) rootGroup.add(petParts.leashMesh);
      }
      if (applyOutlinePass) {
        applySceneOutlineSafetyPass(rootGroup);
      }

      scene.add(rootGroup);

      const tagEl = document.createElement('div');
      tagEl.className = 'player-tag player-tag-compact cursor-pointer flex flex-col items-center';
      const playerId = p.id;
      tagEl.onclick = () => {
        clickedPlayerIdRef.current = playerId;
        const latestP = meshMap.get(playerId)?.player ?? p;
        if (latestP.role !== 'spectator') {
          openEditModal(latestP);
        } else {
          focusOnCharacter(playerId);
        }
      };

      const trimmedStatus = (p.statusText || '').trim();
      const speechHtml = `<div data-busy-badge class="hidden player-tag-busy"></div><div data-speech-bubble class="player-tag-speech ${trimmedStatus ? '' : 'hidden'}">${trimmedStatus ? `💬 ${escapeTagHtml(trimmedStatus)}` : ''}</div>`;

      const rankLabel =
        rankIndex === 0 ? '👑 #1' : rankIndex === rankedCount - 1 && rankedCount > 1 ? '💀' : `#${rankIndex + 1}`;
      const pctVal = Math.round(rankedInfo?.progressPct ?? 0);
      const isMe = p.id === activeCurrentUserId;
      const activityText = isWalkingPetFromTrack
        ? '• 🐾'
        : dailyAct?.label
          ? `• ${dailyAct.label}`
          : '';
      tagEl.innerHTML = `
        ${speechHtml}
        <div class="player-tag-pill ${isMe ? 'player-tag-pill--me' : ''}">
          ${!isLegacySpectator ? `<span class="player-tag-detail player-tag-rank">${rankLabel}</span>` : ''}
          <span data-tag-emoji class="player-tag-detail">${p.emoji}</span>
          <span class="player-tag-name font-[family-name:var(--font-kanit)]">${escapeTagHtml(p.name)}</span>
          ${!isLegacySpectator ? `<span class="player-tag-detail player-tag-pct">(${pctVal}%)</span>` : ''}
          <span class="player-tag-detail player-tag-activity ${activityText ? '' : 'hidden'}">${escapeTagHtml(activityText)}</span>
        </div>
      `;
      labelsContainer.appendChild(tagEl);

      return {
        id: p.id,
        player: p,
        modelKey: computePlayerModelKey(p, activePropType, netPower, isPetRacingOnTrack, isSoakingInOnsen),
        rankScale,
        isSpectator: isBeachWalker,
        cheerCount: p.cheerCount ?? 0,
        temptCount: p.temptCount ?? 0,
        isCloseToFinish: !isLegacySpectator && (rankedInfo?.progressRatio ?? 0) >= 0.6,
        workoutType: dailyAct ? dailyAct.animType : 'cheer',
        petType,
        petParts,
        charParts,
        rootGroup,
        bounceGroup,
        bodyMesh,
        legL,
        legR,
        armL,
        armR,
        normalEyes,
        happyFace,
        angryFace,
        tagEl,
        busyBadgeEl: tagEl.querySelector('[data-busy-badge]') as HTMLElement | null,
        speechBubbleEl: tagEl.querySelector('[data-speech-bubble]') as HTMLElement | null,
        pillEl: tagEl.querySelector('.player-tag-pill') as HTMLElement | null,
        rankEl: tagEl.querySelector('.player-tag-rank') as HTMLElement | null,
        emojiEl: tagEl.querySelector('[data-tag-emoji]') as HTMLElement | null,
        nameEl: tagEl.querySelector('.player-tag-name') as HTMLElement | null,
        pctEl: tagEl.querySelector('.player-tag-pct') as HTMLElement | null,
        activityEl: tagEl.querySelector('.player-tag-activity') as HTMLElement | null,
        lastBusyLabel: '',
        lastStatusText: trimmedStatus,
        activityLabel: dailyAct?.label || '🏖️ เดินเล่นริมหาด',
        targetPos,
        currentBellyScale: initialBellyScale,
        targetBellyScale: initialBellyScale,
        rubbedUntil: 0,
        lastBubbleAt: 0,
      };
    };

    const initialPaired = pairedActivitiesRef.current;
    const initialCurrentUserId = currentUserIdRef.current;
    const initialTokens = rebuildStepChaserTokens(initialRanked, false);

    // Distribute characters naturally across all 7 Hokkaido Living Town districts
    const houseOwnerIdSet = new Set(initialHouses.map((h) => h.userId));
    const initialTownSpawnMap = computeIslandTownSpawnPositions({
      players: initialPlayers.map((pl, idxR) => {
        const act =
          initialPaired[pl.id] ||
          getDailySpectatorActivity(pl.id, pl.workoutType, Math.max(1, initialPlayers.length), idxR);
        return {
          id: pl.id,
          activityType: act?.animType,
          isFoodActivity: isEatPath(pl.workoutType),
          ownsHouse: houseOwnerIdSet.has(pl.id),
        };
      }),
      currentUserId: initialCurrentUserId,
      bounds: islandWalkBounds,
    });

    let specIdx = 0;
    initialPlayers.forEach((p, idx) => {
      const isLegacySpectator = p.role === 'spectator';
      const rankedInfo = !isLegacySpectator ? initialRanked.find((r) => r.id === p.id) : undefined;
      const rankIndex = !isLegacySpectator ? initialRanked.findIndex((r) => r.id === p.id) : -1;
      const dailyAct =
        initialPaired[p.id] ||
        getDailySpectatorActivity(
          p.id,
          p.workoutType,
          Math.max(1, initialPlayers.length),
          idx
        );
      const entry = buildPlayerMeshEntry({
        p,
        idx,
        specSlot: specIdx++,
        totalRoamers: initialPlayers.length,
        rankedInfo,
        rankIndex,
        rankedCount: initialRanked.length,
        dailyAct,
        petRacingUserIds: initialTokens.petRacingUserIds,
        petWalkingTop7UserIds: initialTokens.petWalkingTop7UserIds,
        townSpawnMap: initialTownSpawnMap,
        activeCurrentUserId: initialCurrentUserId,
        applyOutlinePass: false,
      });
      meshes.push(entry);
      meshMap.set(p.id, entry);
    });

    charMeshesRef.current = meshes;

    // Immediately focus camera on the signed-in player once their 3D character mesh spawns
    const curUid = currentUserIdRef.current;
    if (curUid && curUid > 0 && autoFocusedUserIdRef.current !== curUid) {
      const meMesh = meshMap.get(curUid);
      if (meMesh) {
        autoFocusedUserIdRef.current = curUid;
      }
    }

    const plumbobMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({
        color: 0x22C55E,
        emissive: 0x4ADE80,
        emissiveIntensity: 0.45,
        roughness: 0.2,
        metalness: 0.1,
      })
    );
    plumbobMesh.scale.set(0.85, 1.55, 0.85);
    plumbobMesh.visible = false;
    scene.add(plumbobMesh);

    const flowerThrowGroup = buildFireOrbProjectileMesh();
    flowerThrowGroup.visible = false;
    flowerThrowGroup.scale.setScalar(1.35);
    scene.add(flowerThrowGroup);

    const deliveryRiderGroup = buildDeliveryRider();
    deliveryRiderGroup.visible = false;
    scene.add(deliveryRiderGroup);

    // =========================================================================
    // 💰 ศึกแย่งเหรียญทองพักเที่ยง 3D (โผล่เฉพาะ จันทร์–ศุกร์ 12:00–13:00 น. เหรียญละ +1 💰 แย่งกันทั้งห้อง!)
    // =========================================================================
    const goldCoinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.48,
      metalness: 0.78,
      roughness: 0.18,
    });
    const goldRimMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.35,
      metalness: 0.85,
      roughness: 0.15,
    });
    const coinGlowRingMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });

    const beachCoins: Array<{
      index: number;
      group: THREE.Group;
      spinner: THREE.Group;
      activeToken: string;
    }> = [];

    for (let ci = 0; ci < 3; ci++) {
      const cGroup = new THREE.Group();
      cGroup.userData.beachCoinIndex = ci;
      cGroup.visible = false;
      const spinner = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.12, 24), goldCoinMat);
      disc.rotation.x = Math.PI / 2;
      disc.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.055, 10, 24), goldRimMat);
      const starFront = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), goldRimMat);
      starFront.scale.set(1, 1, 0.45);
      starFront.position.z = 0.06;
      const starBack = starFront.clone();
      starBack.position.z = -0.06;
      spinner.add(disc, rim, starFront, starBack);

      const groundGlow = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.68, 24), coinGlowRingMat);
      groundGlow.rotation.x = -Math.PI / 2;
      groundGlow.position.y = -0.56;

      cGroup.add(spinner, groundGlow);
      cGroup.traverse((ch) => {
        ch.userData.beachCoinIndex = ci;
      });
      scene.add(cGroup);
      beachCoins.push({ index: ci, group: cGroup, spinner, activeToken: '' });
    }

    const collectBeachCoinObj = (coinObj: (typeof beachCoins)[number]) => {
      if (!coinObj.group.visible || !coinObj.activeToken) return;
      const tok = coinObj.activeToken;
      const doClaim = () => {
        if (!coinObj.group.visible || coinObj.activeToken !== tok) return;
        claimedTokensRef.current.add(tok);
        coinObj.group.visible = false;
        void claimBeachCoinRef.current(coinObj.index, tok);
      };
      if (
        trySabotageCoinActivityRef.current('lunch_coin', doClaim, {
          x: coinObj.group.position.x,
          z: coinObj.group.position.z,
        })
      ) {
        return;
      }
      doClaim();
    };

    const tempProjVec = new THREE.Vector3();
    const tagLayout = createIslandTagLayoutManager();
    let cachedVw = window.innerWidth;
    let cachedVh = window.innerHeight;
    let cachedHeaderBottom = 56;

    const refreshLayoutMetrics = () => {
      cachedVw = window.innerWidth;
      cachedVh = window.innerHeight;
      if (headerRef.current) {
        const rect = headerRef.current.getBoundingClientRect();
        cachedHeaderBottom = rect.bottom > 0 ? rect.bottom : rect.height || 56;
      } else {
        cachedHeaderBottom = 56;
      }
    };
    requestAnimationFrame(refreshLayoutMetrics);
    const headerResizeObserver =
      typeof ResizeObserver !== 'undefined' && headerRef.current
        ? new ResizeObserver(refreshLayoutMetrics)
        : null;
    if (headerResizeObserver && headerRef.current) {
      headerResizeObserver.observe(headerRef.current);
    }

    // 3D Grand Winter Fountain Plaza (r = 6.2 กลางจัตุรัสครึ่งวงกลมฝั่งใต้แกน X = 0 (0.0, +37.5) รับทางม้าลายและจุด Spawn)
    const fountainPos = new THREE.Vector3(0.0, 0.0, 37.5);
    const winterFountainRig: WinterFountainPlazaRig = buildWinterFountainPlazaMesh();
    winterFountainRig.group.position.copy(fountainPos);
    winterFountainRig.group.rotation.y = 0;
    scene.add(winterFountainRig.group);

    const fountainTagEl = document.createElement('div');
    fountainTagEl.className = 'player-tag cursor-pointer';
    fountainTagEl.onclick = () => {
      if (walkingSpectatorIdRef.current !== null) {
        walkTargetRef.current = new THREE.Vector3(fountainPos.x, 0.2, fountainPos.z - 7.8);
      }
      cameraLookAtRef.current.set(fountainPos.x, 2.5, fountainPos.z);
      cameraTargetPosRef.current = new THREE.Vector3(fountainPos.x, 10.5, fountainPos.z + 15.5);
    };
    fountainTagEl.innerHTML = `
      <div class="player-tag-pill">
        ⛲ ลานน้ำพุ<span class="tag-detail"> • หิมะฮอกไกโด</span>
      </div>
    `;
    labelsContainer.appendChild(fountainTagEl);

    // Visual Pathways + 4 Unified Paved Town Plazas + South Ocean Terrace + West/NE Wooden Fishing Piers + Street Dressing
    const streetDressingObstacles: ReturnType<typeof buildDefaultIslandObstacles> = [];
    const villageEndX = VILLAGE_ROW_START_X + VILLAGE_COL_SPACING_X * 4;
    const pathwaysGroupRef = buildIslandPathwaysMesh({
      trackStartX,
      trackEndX,
      trackWidth,
      foodZoneCenter,
      onsenCenter,
      villageStartX: VILLAGE_ROW_START_X,
      villageEndX,
      villageRowZ: VILLAGE_ROW_BASE_Z,
      cafePos,
      fortunePos,
      questBoardPos,
      fountainPos,
      sportsPlazaX,
      sportsCourtyardX,
      lighthousePos: { x: lighthousePos.x, z: lighthousePos.z },
    });
    scene.add(pathwaysGroupRef);

    const fishingPiersRig = buildIslandFishingPiersMesh(islandSeaLevelY);
    const fishingPiersGroup = fishingPiersRig.group;
    scene.add(fishingPiersGroup);
    fishingPiersRig.lamps.forEach((l) => {
      otaruLamps.push(l);
    });

    const streetDressing = buildTownStreetDressingMesh();
    scene.add(streetDressing.group);
    streetDressing.lamps.forEach((l) => {
      otaruLamps.push(l);
    });
    streetDressingObstacles.push(...streetDressing.obstacles);

    // 3D North Village Row + 4 Scenic Luxury Villas (เดินไปที่บ้านหลังใดก็ได้เพื่อกดซื้อ/เข้าบ้าน/เยี่ยมชมได้โดยตรง!)
    const buildVillageController = (housesList: PublicIslandHouse[]) =>
      createIslandVillageController({
        scene,
        labelsContainer,
        houses: housesList,
        onsenCenter,
        sportsPlazaX,
        trackStartX,
        includeSouthLuxury: true,
        onSelectHouse: (house, doorPos) => {
          if (walkingSpectatorIdRef.current !== null) {
            walkTargetRef.current = doorPos.clone();
          }
          cameraLookAtRef.current.set(doorPos.x, 3.2, doorPos.z - 3.6);
          cameraTargetPosRef.current = new THREE.Vector3(doorPos.x, 11.5, doorPos.z + 15.0);
          setSelectedHousePlotIndex(null);
          setViewingHouseOwnerId(house.userId);
          setIsHouseModalOpen(true);
        },
        onSelectVacantPlot: (plotIndex, vacantKind, doorPos) => {
          if (walkingSpectatorIdRef.current !== null) {
            walkTargetRef.current = doorPos.clone();
          }
          cameraLookAtRef.current.set(doorPos.x, 2.4, doorPos.z - 3.4);
          cameraTargetPosRef.current = new THREE.Vector3(doorPos.x, 10.5, doorPos.z + 14.0);
          const plotMeta = getVacantPlotMeta(plotIndex);
          const uid = currentUserIdRef.current;
          const alreadyOwns = Boolean(uid && islandHousesRef.current.some((h) => h.userId === uid));
          if (alreadyOwns) {
            showToast(
              plotMeta.icon,
              plotMeta.kind === 'south_luxury'
                ? `${plotMeta.label} ว่างอยู่`
                : `แปลง #${plotMeta.plotNumber} ว่างอยู่`,
              'คุณมีบ้านของตัวเองอยู่แล้ว เดินไปที่บ้านของคุณเพื่อเข้าแต่งห้องหรืออัปเกรดได้เลย!'
            );
          } else {
            setViewingHouseOwnerId(null);
            setSelectedHousePlotIndex(plotIndex);
            setIsHouseModalOpen(true);
            showToast(
              plotMeta.icon,
              vacantKind === 'south_luxury'
                ? `${plotMeta.label} (${plotMeta.price.toLocaleString()} 🪙)`
                : vacantKind === 'ready_built'
                  ? `เลือกบ้านพร้อมอยู่ แปลง #${plotMeta.plotNumber}`
                  : `เลือกที่ดินว่าง แปลง #${plotMeta.plotNumber}`,
              'ตรวจสอบรายละเอียดและกดซื้อบ้านหลังนี้ได้เลย!'
            );
          }
        },
      });

    let villageController = buildVillageController(initialHouses);

    // 2D Solid Obstacle Colliders สำหรับเดินชนและไถลเลียบตึกบนเกาะทุกหลัง (Hero Scale Ring-Road)
    const buildObstaclesWithVillage = (vc: ReturnType<typeof createIslandVillageController>) =>
      buildDefaultIslandObstacles({
        cafePos,
        cafeRotY,
        cafeHalfW: 4.95,
        cafeHalfD: 4.15,
        fortunePos,
        fortuneRotY,
        fortuneRadius: 4.9,
        onsenCenter,
        onsenRadius: 11.4,
        foodZoneCenter,
        foodZoneRotY: 0.12,
        foodHalfW: 4.5,
        foodHalfD: 8.2,
        foodBackOffset: 5.2,
        questBoardPos,
        questBoardRotY,
        questHalfW: 3.2,
        questHalfD: 1.45,
        finishersPodiumPos,
        podiumHalfW: 2.1,
        podiumHalfD: 2.4,
        sportsCourtyardX,
        iceMonumentRadius: 5.0,
        fountainPos,
        fountainRadius: 6.0,
        lighthousePos: { x: lighthousePos.x, z: lighthousePos.z },
        lighthouseRadius: 4.2,
        extraObstacles: [
          ...vc.getObstacles(),
          ...decorObstacles,
          ...streetDressingObstacles,
          ...buildSportsZoneStructureObstacles({
            sumo: { x: 50.0, z: 15.5, rotY: -0.52, scaleX: 1.64, scaleZ: 1.64 },
            taekwondo: { x: 67.5, z: 15.5, rotY: -0.35, scaleX: 1.84, scaleZ: 1.86 },
            partyboard: { x: 58.5, z: 26.5, radius: 2.9 },
            snowball: { x: SNOWBALL_DEFAULT_POS.x, z: SNOWBALL_DEFAULT_POS.z },
          }),
        ],
      });

    const islandObstacles = buildObstaclesWithVillage(villageController);

    // Ensure no previously saved or spawned spectator starts embedded inside a relocated building or outside rounded shore
    // (Skip characters currently soaking inside the Onsen so their in-water coordinates stay intact!)
    meshes.forEach((m) => {
      if (!m.isSpectator || onsenSoakersRef.current.has(m.id)) return;
      const safe = projectWalkTargetOutsideObstacles(
        m.rootGroup.position.x,
        m.rootGroup.position.z,
        0.62,
        islandWalkBounds,
        islandObstacles
      );
      m.rootGroup.position.set(safe.x, sampleIslandGroundY(safe.x, safe.z), safe.z);
      m.targetPos.copy(m.rootGroup.position);
    });

    // Once our 3D mesh is placed, announce our exact starting pose to online peers if realtime is already connected
    const readyUid = walkingSpectatorIdRef.current;
    const readyMesh = readyUid !== null ? meshMap.get(readyUid) : null;
    if (readyUid !== null && readyMesh && realtimeSubscribedRef.current) {
      arenaSyncRef.current?.sendRemoteOnly('hello_reply', {
        m: encodeCompactIslandMove({
          userId: readyUid,
          x: readyMesh.rootGroup.position.x,
          z: readyMesh.rootGroup.position.z,
          vx: 0,
          vz: 0,
          rotY: readyMesh.rootGroup.rotation.y,
          isWalking: false,
        }),
        a: [String(readyMesh.workoutType || 'cheer'), String(readyMesh.activityLabel || '')],
        ...(myOnsenSeatIdRef.current ? { o: myOnsenSeatIdRef.current } : {}),
      });
    }

    const buildCameraColliders = (vc: ReturnType<typeof createIslandVillageController>) => [
      island,
      petCafeGroup,
      decorGroup,
      questBoardGroup,
      fortuneBoothController.group,
      finishersPodiumGroup,
      ...(winterFountainRig ? [winterFountainRig.group] : []),
      ...(fishingPiersGroup ? [fishingPiersGroup] : []),
      vc.group,
    ];

    const isFestivalWorldReplacedNow = () =>
      Boolean(
        festivalSceneController?.replacesIslandWorld &&
          festival.isWorldActiveRef.current &&
          festival.phaseRef.current !== 'ended'
      );

    const getActiveWalkBounds = () =>
      isFestivalWorldReplacedNow() && festivalSceneController?.getWalkBounds
        ? festivalSceneController.getWalkBounds()
        : islandWalkBounds;

    const getActiveObstacles = () =>
      isFestivalWorldReplacedNow() && festivalSceneController?.getObstacles
        ? festivalSceneController.getObstacles()
        : islandObstacles;

    const sampleActiveGroundY = (wx: number, wz: number) =>
      isFestivalWorldReplacedNow() && festivalSceneController?.sampleGroundY
        ? festivalSceneController.sampleGroundY(wx, wz)
        : sampleIslandGroundY(wx, wz);

    const syncDynamicFestivalWorld = () => {
      const wantedMod = festival.moduleRef.current;
      const wantedId = wantedMod?.definition.id ?? null;

      if (wantedId !== activeSceneFestivalId) {
        mountFestivalController(wantedMod);
      }

      if (wantedId !== activeNightSkyFestivalId) {
        activeNightSkyFestivalId = wantedId;
        scene.remove(nightSkyController.group);
        disposeObject3D(nightSkyController.group);
        nightSkyController = createIslandNightSkyController(wantedMod, {
          scene,
          islandCenterX,
          islandW,
          islandD,
          qualityTier: qCfg.tier,
          starCount: qCfg.starCount,
          initialVisible: true,
        });
      }

      const replaced = isFestivalWorldReplacedNow();
      if (replaced !== prevWorldReplaced) {
        prevWorldReplaced = replaced;
        const showNormal = !replaced;
        const curbObj = scene.getObjectByName('hokkaido-track-curb-tube');
        const normalRoots: Array<THREE.Object3D | null | undefined> = [
          island,
          trackMesh,
          curbObj,
          startLine,
          finishGroup,
          crosswalkGroup,
          decorGroup,
          petCafeGroup,
          fortuneBoothController.group,
          ...gameZonesController.zones.map((z) => z.group),
          questBoardGroup,
          villageController.group,
          onsenRig?.group,
          winterFountainRig?.group,
          fishingPiersGroup,
          pathwaysGroupRef,
          horizonMountains.group,
          finishersPodiumGroup,
          guardParts.rootGroup,
        ];
        for (const r of normalRoots) {
          if (r) r.visible = showNormal;
        }
        stepChaserTokens.forEach((tk) => {
          tk.group.visible = showNormal;
        });

        if (replaced && festivalSceneController) {
          // Clear any active normal-island activities/proximity prompts so nothing overlaps the Cloud Platform!
          if (myOnsenSeatIdRef.current) {
            myOnsenSeatIdRef.current = null;
            setMyOnsenSeatId(null);
          }
          if (fishingPhaseRef.current !== 'idle') {
            cancelFishing();
          }
          setNearbyHouse(null);
          nearbyHouseKeyRef.current = '';
          setGuardPrankMenu(null);
          setRadialMenu(null);
          isNearGuardRef.current = false;
          setIsNearGuard(false);
          isNearCafeRef.current = false;
          setIsNearCafe(false);
          isNearFoodStallRef.current = false;
          setIsNearFoodStall(false);
          isNearQuestBoardRef.current = false;
          setIsNearQuestBoard(false);
          isNearFortuneRef.current = false;
          setIsNearFortune(false);
          isNearOnsenRef.current = false;
          setIsNearOnsen(false);
          isNearOceanRef.current = false;
          setIsNearOcean(false);
          for (const gz of gameZonesController.zones) {
            setGameZoneProximityRef.current(gz.gameId, false);
          }

          cameraController.setColliders(festivalSceneController.getCameraColliders?.() ?? []);
          const sp = festivalSceneController.getSpawnPoint?.();
          const activeUid = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
          const myMesh = activeUid !== null ? meshMap.get(activeUid) : null;
          if (sp && myMesh) {
            myMesh.rootGroup.position.set(sp.x, sp.y, sp.z);
            myMesh.targetPos.set(sp.x, sp.y, sp.z);
            myMesh.rootGroup.rotation.y = Math.PI / 2;
            walkTargetRef.current = null;
          }
          // Reposition all idle peers onto the Cloud Platform so everyone is visible on the clouds!
          if (sp) {
            const b = getActiveWalkBounds();
            meshes.forEach((m, i) => {
              const p = m.rootGroup.position;
              if (p.x < b.minX || p.x > b.maxX || p.z < b.minZ || p.z > b.maxZ) {
                const ang = (i / Math.max(1, meshes.length)) * Math.PI * 2;
                const rad = 5.5 + (i % 3) * 2.6;
                const nx = sp.x + Math.cos(ang) * rad;
                const nz = Math.min(b.maxZ - 2, sp.z - 4 + Math.sin(ang) * rad);
                m.rootGroup.position.set(nx, sp.y, nz);
                m.targetPos.set(nx, sp.y, nz);
              }
            });
          }
        } else {
          cameraController.setSkyGazeMode(false);
          cameraController.setColliders(buildCameraColliders(villageController));
          walkTargetRef.current = null;
        }
      }
    };

    cameraController.setColliders(buildCameraColliders(villageController));
    const initialCamTarget = resolveCameraTargetMesh();
    if (initialCamTarget) {
      cameraController.setTarget(initialCamTarget, {
        alignBehind: cameraModeRef.current === 'follow',
        immediate: true,
      });
      if (!savedCameraPosRef.current && cameraModeRef.current === 'follow') {
        const presetCfg = CAMERA_STYLE_PRESETS[cameraPresetRef.current];
        const tp = new THREE.Vector3();
        initialCamTarget.getWorldPosition(tp);
        const ang = cameraController.getAngles();
        const dist = cameraController.getDistance();
        const rightX = Math.cos(ang.yaw);
        const rightZ = -Math.sin(ang.yaw);
        const pivotX = tp.x + rightX * presetCfg.shoulderOffsetX;
        const pivotY = tp.y + presetCfg.targetOffsetY;
        const pivotZ = tp.z + rightZ * presetCfg.shoulderOffsetX;
        camera.fov = presetCfg.followFov;
        camera.updateProjectionMatrix();
        camera.position.set(
          pivotX + Math.cos(ang.pitch) * Math.sin(ang.yaw) * dist,
          pivotY + Math.sin(ang.pitch) * dist,
          pivotZ + Math.cos(ang.pitch) * Math.cos(ang.yaw) * dist
        );
        camera.lookAt(pivotX, pivotY, pivotZ);
        cameraController.syncFromExternalCamera(new THREE.Vector3(pivotX, pivotY, pivotZ));
      }
    }

    // Guarantee sky domes, transparent clouds/smoke/shadows/ripples, and ground decals never draw OutlineEffect hulls
    applySceneOutlineSafetyPass(scene);

    const mapVillageSlotsToMinimap = (
      vc: ReturnType<typeof createIslandVillageController>
    ): MinimapHouseMarker[] =>
      vc.slots.map((slot) => ({
        userId: slot.house?.userId ?? 0,
        plotIndex: slot.plotIndex,
        x: slot.position.x,
        z: slot.position.z,
        isOwned: slot.status === 'owned' && Boolean(slot.house),
        isMine: Boolean(
          slot.house &&
          currentUserIdRef.current !== null &&
          slot.house.userId === currentUserIdRef.current
        ),
        tier: slot.house?.tier ?? 1,
        ownerName: slot.house?.ownerName,
      }));

    const minimapLandmarks: MinimapLandmarkMarker[] = [
      {
        id: 'food_market',
        x: foodZoneCenter.x + activeMarketMeta.proximityCenterOffset.x,
        z: foodZoneCenter.z + activeMarketMeta.proximityCenterOffset.z,
        color: activeMarketMeta.minimapColorHex,
        icon: activeMarketMeta.minimapIcon,
        label: activeMarketMeta.minimapLabelTh,
        kind: 'landmark',
      },
      {
        id: 'onsen',
        x: onsenCenter.x,
        z: onsenCenter.z,
        color: '#38bdf8',
        icon: '♨️',
        label: 'ออนเซ็น',
        kind: 'landmark',
      },
      {
        id: 'lighthouse',
        x: lighthousePos.x,
        z: lighthousePos.z,
        color: '#a78bfa',
        icon: '🗼',
        label: 'ประภาคาร',
        kind: 'landmark',
      },
      {
        id: 'cafe',
        x: cafePos.x,
        z: cafePos.z,
        color: '#f472b6',
        icon: '🐾',
        label: 'คาเฟ่',
        kind: 'landmark',
      },
      {
        id: 'fortune',
        x: fortunePos.x,
        z: fortunePos.z,
        color: '#c084fc',
        icon: '🔮',
        label: 'แม่หมอ',
        kind: 'landmark',
      },
      {
        id: 'quest_board',
        x: questBoardPos.x,
        z: questBoardPos.z,
        color: '#f59e0b',
        icon: '📋',
        label: 'บอร์ดสัญญา',
        kind: 'landmark',
      },
      {
        id: 'volleyball',
        x: 50.0,
        z: -15.5,
        color: '#22c55e',
        icon: '🏐',
        label: 'วอลเลย์บอล',
        kind: 'sport',
      },
      {
        id: 'soccer',
        x: 67.5,
        z: -15.5,
        color: '#10b981',
        icon: '⚽',
        label: 'ฟุตบอล',
        kind: 'sport',
      },
      {
        id: 'sumo',
        x: 50.0,
        z: 15.5,
        color: '#ef4444',
        icon: '🏯',
        label: 'ซูโม่',
        kind: 'sport',
      },
      {
        id: 'taekwondo',
        x: 67.5,
        z: 15.5,
        color: '#3b82f6',
        icon: '🥋',
        label: 'เทควันโด',
        kind: 'sport',
      },
      {
        id: 'partyboard',
        x: 58.5,
        z: 26.5,
        color: '#f59e0b',
        icon: '🎲',
        label: 'บอร์ดปาร์ตี้',
        kind: 'sport',
      },
      {
        id: 'snowball',
        x: SNOWBALL_DEFAULT_POS.x,
        z: SNOWBALL_DEFAULT_POS.z,
        color: '#38bdf8',
        icon: '❄️',
        label: 'ปาหิมะ RPG',
        kind: 'sport',
      },
    ];

    minimapSceneRef.current = {
      bounds: {
        minX: outerIslandBounds.minX,
        maxX: outerIslandBounds.maxX,
        minZ: outerIslandBounds.minZ,
        maxZ: outerIslandBounds.maxZ,
        cornerRadius: islandCornerRadius,
        extensions: SNOWBALL_MINIMAP_EXTENSIONS,
      },
      walkBounds: islandWalkBounds,
      trackRect: {
        minX: trackStartX,
        maxX: trackEndX,
        minZ: sideTrackZ - trackWidth * 0.5,
        maxZ: sideTrackZ + trackWidth * 0.5,
      },
      landmarks: minimapLandmarks,
      houses: mapVillageSlotsToMinimap(villageController),
      getObstacles: () => islandObstacles,
      sampleGroundY: sampleIslandGroundY,
    };

    const horizonMountainMaterials = horizonMountains
      ? { inner: horizonMountains.innerMaterial, outer: horizonMountains.outerMaterial }
      : null;

    // Collect non-cached warm window/lantern materials once on mount (Pet Café, Sapporo Market string lights)
    // Cached materials (village houses, porch lanterns, streetlamps, lighthouse) are synced automatically via registry.
    const extraWarmMaterials = collectWarmEmissiveMaterials(scene).filter(
      (entry) => !entry.material.userData?.isCachedSharedResource
    );
    lightingController.update(0, 0, {
      oceanMesh,
      cloudMat,
      mountainMaterials: horizonMountainMaterials,
      fogDensityMultiplier: cameraController.isStreetLevelView() ? 1.22 : 1.0,
      otaruLamps,
      extraWarmMaterials,
    });

    // Incremental Sync Handlers (Tier 1 in-place DOM/scalar updates, Tier 2 single-character rebuild, & in-place North Village refresh)
    let lastSyncedHousesSig = JSON.stringify(
      initialHouses.map((h) => [h.userId, h.tier, h.roofColor, h.wallColor, h.houseName, h.plotIndex])
    );
    let lastSyncedPlayersSig = JSON.stringify({
      uid: initialCurrentUserId,
      paired: initialPaired,
      specialCatOwnerId: specialCatActiveOwnerIdRef.current,
      roadRageOwnerId: roadRageActiveOwnerIdRef.current,
      soakers: Array.from(onsenSoakersRef.current.keys()).sort((a, b) => a - b),
      players: initialPlayers.map((p) => [
        p.id,
        p.name,
        p.emoji,
        p.role,
        p.colorHex,
        p.bandColor,
        p.species,
        p.breed,
        p.equipHat,
        p.equipFace,
        p.equipArmor,
        p.equipWeapon,
        p.equipWings,
        p.equipAura,
        p.equipMount,
        p.equipPetGear,
        p.equipMarker,
        p.petType,
        p.isRoaming,
        p.workoutType,
        p.propColors || null,
        p.stepCount,
        p.stepProgressPct,
        p.progressPct,
        p.bmiBellyScale,
        p.cheerCount,
        p.temptCount,
        p.statusText || '',
      ]),
    });

    sceneIncrementalSyncRef.current = {
      syncPlayers: (nextPlayers, nextRanked, nextPaired, nextCurrentUserId) => {
        const nextPlayersSig = JSON.stringify({
          uid: nextCurrentUserId,
          paired: nextPaired,
          specialCatOwnerId: specialCatActiveOwnerIdRef.current,
          roadRageOwnerId: roadRageActiveOwnerIdRef.current,
          soakers: Array.from(onsenSoakersRef.current.keys()).sort((a, b) => a - b),
          players: nextPlayers.map((p) => [
            p.id,
            p.name,
            p.emoji,
            p.role,
            p.colorHex,
            p.bandColor,
            p.species,
            p.breed,
            p.equipHat,
            p.equipFace,
            p.equipArmor,
            p.equipWeapon,
            p.equipWings,
            p.equipAura,
            p.equipMount,
            p.equipPetGear,
            p.equipMarker,
            p.petType,
            p.isRoaming,
            p.workoutType,
            p.propColors || null,
            p.stepCount,
            p.stepProgressPct,
            p.progressPct,
            p.bmiBellyScale,
            p.cheerCount,
            p.temptCount,
            p.statusText || '',
          ]),
        });
        if (nextPlayersSig === lastSyncedPlayersSig) return;
        lastSyncedPlayersSig = nextPlayersSig;

        leaderIdRef.current = nextRanked[0]?.id ?? null;
        loserIdRef.current = nextRanked.length > 1 ? nextRanked[nextRanked.length - 1].id : null;
        crownMesh.visible = leaderIdRef.current !== null;
        const showFlames = loserIdRef.current !== null && nextPlayers.length > 1;
        for (let fi = 0; fi < flameParticles.length; fi++) {
          flameParticles[fi].mesh.visible = showFlames;
        }

        const { petRacingUserIds: nextPetRacingIds, petWalkingTop7UserIds: nextPetWalkingIds } =
          rebuildStepChaserTokens(nextRanked, true);

        const nextIdSet = new Set(nextPlayers.map((p) => p.id));
        for (let i = meshes.length - 1; i >= 0; i--) {
          const oldM = meshes[i];
          if (!nextIdSet.has(oldM.id)) {
            oldM.rootGroup.userData.disposed = true;
            if (oldM.petParts) oldM.petParts.petGroup.userData.disposed = true;
            scene.remove(oldM.rootGroup);
            disposeObject3D(oldM.rootGroup);
            oldM.tagEl.remove();
            meshMap.delete(oldM.id);
            meshes.splice(i, 1);
          }
        }

        const hasNewPlayers = nextPlayers.some((p) => !meshMap.has(p.id));
        const nextHouseOwnerIdSet = new Set(islandHousesRef.current.map((h) => h.userId));
        const nextTownSpawnMap = hasNewPlayers
          ? computeIslandTownSpawnPositions({
                players: nextPlayers.map((pl, idxR) => {
                  const act =
                    nextPaired[pl.id] ||
                    getDailySpectatorActivity(pl.id, pl.workoutType, Math.max(1, nextPlayers.length), idxR);
                  return {
                    id: pl.id,
                    activityType: act?.animType,
                    isFoodActivity: isEatPath(pl.workoutType),
                    ownsHouse: nextHouseOwnerIdSet.has(pl.id),
                  };
                }),
                currentUserId: nextCurrentUserId,
                bounds: islandWalkBounds,
              })
            : null;

        nextPlayers.forEach((p, idx) => {
          const isLegacySpectator = p.role === 'spectator';
          const rankedInfo = !isLegacySpectator ? nextRanked.find((r) => r.id === p.id) : undefined;
          const rankIndex = !isLegacySpectator ? nextRanked.findIndex((r) => r.id === p.id) : -1;
          const isTop7 = !isLegacySpectator && rankIndex >= 0 && rankIndex < 7;
          const isMiniRank = !isLegacySpectator && !isTop7;
          const rankScale = isMiniRank ? 0.88 : 1.0;
          const dailyAct =
            nextPaired[p.id] ||
            getDailySpectatorActivity(p.id, p.workoutType, Math.max(1, nextPlayers.length), idx);
          const activePropType = dailyAct ? dailyAct.animType : '';
          const powerMeta = !isLegacySpectator
            ? resolvePowerBoostMeta(p.cheerCount ?? 0, p.temptCount ?? 0)
            : null;
          const netPower = powerMeta ? powerMeta.netPower : 0;
          const isPetRacingOnTrack = nextPetRacingIds.has(p.id);
          const isWalkingPetFromTrack = nextPetWalkingIds.has(p.id);
          const isSoakingInOnsen = onsenSoakersRef.current.has(p.id);
          const nextModelKey = computePlayerModelKey(
            p,
            activePropType,
            netPower,
            isPetRacingOnTrack,
            isSoakingInOnsen
          );

          const existing = meshMap.get(p.id);
          if (!existing) {
            const newEntry = buildPlayerMeshEntry({
              p,
              idx,
              specSlot: specIdx++,
              totalRoamers: nextPlayers.length,
              rankedInfo,
              rankIndex,
              rankedCount: nextRanked.length,
              dailyAct,
              petRacingUserIds: nextPetRacingIds,
              petWalkingTop7UserIds: nextPetWalkingIds,
              townSpawnMap: nextTownSpawnMap,
              activeCurrentUserId: nextCurrentUserId,
              applyOutlinePass: true,
            });
            if (!isSoakingInOnsen) {
              const safe = projectWalkTargetOutsideObstacles(
                newEntry.rootGroup.position.x,
                newEntry.rootGroup.position.z,
                0.62,
                islandWalkBounds,
                islandObstacles
              );
              newEntry.rootGroup.position.set(safe.x, sampleIslandGroundY(safe.x, safe.z), safe.z);
              newEntry.targetPos.copy(newEntry.rootGroup.position);
            }
            meshes.push(newEntry);
            meshMap.set(p.id, newEntry);
            return;
          }

          if (existing.modelKey !== nextModelKey) {
            // Tier 2: Single-character mesh rebuild preserving world position, facing, and camera target
            const prevPos = existing.rootGroup.position.clone();
            const prevRotY = existing.rootGroup.rotation.y;
            const wasCamTarget = cameraController.getTarget() === existing.rootGroup;
            const prevRubbedUntil = existing.rubbedUntil;
            const prevLastBubbleAt = existing.lastBubbleAt;

            existing.rootGroup.userData.disposed = true;
            if (existing.petParts) existing.petParts.petGroup.userData.disposed = true;
            scene.remove(existing.rootGroup);
            disposeObject3D(existing.rootGroup);
            existing.tagEl.remove();

            const rebuilt = buildPlayerMeshEntry({
              p,
              idx,
              specSlot: idx,
              totalRoamers: nextPlayers.length,
              rankedInfo,
              rankIndex,
              rankedCount: nextRanked.length,
              dailyAct,
              petRacingUserIds: nextPetRacingIds,
              petWalkingTop7UserIds: nextPetWalkingIds,
              townSpawnMap: null,
              activeCurrentUserId: nextCurrentUserId,
              preservePose: { pos: prevPos, rotY: prevRotY },
              applyOutlinePass: true,
            });
            rebuilt.rubbedUntil = prevRubbedUntil;
            rebuilt.lastBubbleAt = prevLastBubbleAt;

            const oldIdx = meshes.indexOf(existing);
            if (oldIdx >= 0) meshes[oldIdx] = rebuilt;
            else meshes.push(rebuilt);
            meshMap.set(p.id, rebuilt);

            if (wasCamTarget) {
              cameraController.setTarget(rebuilt.rootGroup, { immediate: true });
            }
            return;
          }

          // Tier 1: In-place scalar + cached DOM updates (0 mesh teardown!)
          existing.player = p;
          existing.rankScale = rankScale;
          if (Math.abs(existing.rootGroup.scale.x - rankScale) > 1e-4) {
            existing.rootGroup.scale.setScalar(rankScale);
          }
          existing.cheerCount = p.cheerCount ?? 0;
          existing.temptCount = p.temptCount ?? 0;
          existing.isCloseToFinish = !isLegacySpectator && (rankedInfo?.progressRatio ?? 0) >= 0.6;
          existing.workoutType = dailyAct ? dailyAct.animType : 'cheer';
          existing.activityLabel = dailyAct?.label || '🏖️ เดินเล่นริมหาด';
          existing.targetBellyScale = rankedInfo?.bellyScale ?? p.bmiBellyScale ?? 1;

          if (existing.pillEl) {
            existing.pillEl.classList.toggle('player-tag-pill--me', p.id === nextCurrentUserId);
          }
          const rankLabel =
            rankIndex === 0
              ? '👑 #1'
              : rankIndex === nextRanked.length - 1 && nextRanked.length > 1
                ? '💀'
                : `#${rankIndex + 1}`;
          if (existing.rankEl && existing.rankEl.textContent !== rankLabel) {
            existing.rankEl.textContent = rankLabel;
          }
          if (existing.emojiEl && existing.emojiEl.textContent !== p.emoji) {
            existing.emojiEl.textContent = p.emoji;
          }
          if (existing.nameEl && existing.nameEl.textContent !== p.name) {
            existing.nameEl.textContent = p.name;
          }
          const pctText = `(${Math.round(rankedInfo?.progressPct ?? 0)}%)`;
          if (existing.pctEl && existing.pctEl.textContent !== pctText) {
            existing.pctEl.textContent = pctText;
          }
          if (existing.activityEl) {
            const actTxt = isWalkingPetFromTrack
              ? '• 🐾'
              : dailyAct?.label
                ? `• ${dailyAct.label}`
                : '';
            if (existing.activityEl.textContent !== actTxt) {
              existing.activityEl.textContent = actTxt;
            }
            existing.activityEl.classList.toggle('hidden', !actTxt);
          }
          if (existing.speechBubbleEl && p.id !== walkingSpectatorIdRef.current) {
            const trimmed = (p.statusText || '').trim();
            if (existing.lastStatusText !== trimmed) {
              existing.lastStatusText = trimmed;
              if (trimmed) {
                existing.speechBubbleEl.textContent = `💬 ${trimmed}`;
                existing.speechBubbleEl.classList.remove('hidden');
              } else {
                existing.speechBubbleEl.textContent = '';
                existing.speechBubbleEl.classList.add('hidden');
              }
            }
          }
        });

        charMeshesRef.current = meshes;
      },
      syncHouses: (nextHouses) => {
        const nextSig = JSON.stringify(
          nextHouses.map((h) => [h.userId, h.tier, h.roofColor, h.wallColor, h.houseName, h.plotIndex])
        );
        if (nextSig === lastSyncedHousesSig) return;
        lastSyncedHousesSig = nextSig;

        villageController.dispose();
        villageController = buildVillageController(nextHouses);
        applySceneOutlineSafetyPass(villageController.group);

        const nextObstacles = buildObstaclesWithVillage(villageController);
        islandObstacles.length = 0;
        islandObstacles.push(...nextObstacles);

        if (isFestivalWorldReplacedNow()) {
          villageController.group.visible = false;
        } else {
          cameraController.setColliders(buildCameraColliders(villageController));
        }
        if (minimapSceneRef.current) {
          minimapSceneRef.current.houses = mapVillageSlotsToMinimap(villageController);
        }
      },
    };

    const scratchCamForward = new THREE.Vector3();
    const scratchCamRight = new THREE.Vector3();
    const scratchMoveVec = new THREE.Vector3();
    const scratchFollowTarget = new THREE.Vector3();

    const islandLoop = new GameLoop({
      maxDeltaSec: 0.05,
      shouldPause: (fc) =>
        (typeof document !== 'undefined' && document.hidden) ||
        (pauseArenaRenderRef.current && fc > 30),
      onFrame: (delta, elapsed, _loopNowPerfMs, frameCounter) => {

        syncDynamicFestivalWorld();
        const isFestivalWorldReplaced = isFestivalWorldReplacedNow();
        cameraController.setSkyGazeMode(isFestivalWorldReplaced && festivalSkyGazeRef.current);

        const walkerMesh =
          walkingSpectatorIdRef.current !== null
            ? meshMap.get(walkingSpectatorIdRef.current) ?? null
            : null;
        beachCoins.forEach((bc, bci) => {
          if (isFestivalWorldReplaced) {
            bc.group.visible = false;
            return;
          }
          const serverCoin = lunchCoinsRef.current.find(
            (sc) => sc.slotId === bc.index && !claimedTokensRef.current.has(sc.spawnToken)
          );
          if (!serverCoin) {
            bc.group.visible = false;
            bc.activeToken = '';
            return;
          }
          bc.activeToken = serverCoin.spawnToken;
          bc.group.position.set(serverCoin.x, 0.78, serverCoin.z);
          bc.group.visible = true;
          bc.spinner.rotation.y = elapsed * 2.8 + bci * 1.8;
          bc.spinner.position.y = Math.sin(elapsed * 3.4 + bci * 1.4) * 0.14;
          if (walkerMesh) {
            const dx = walkerMesh.rootGroup.position.x - bc.group.position.x;
            const dz = walkerMesh.rootGroup.position.z - bc.group.position.z;
            if (dx * dx + dz * dz < 3.2) {
              collectBeachCoinObj(bc);
            }
          }
        });

        clouds.forEach((c) => {
          c.position.x += 0.015;
          if (c.position.x > cloudBoundX) c.position.x = -cloudBoundX;
        });
        balloons.forEach((b, bi) => {
          b.position.y += Math.sin(elapsed * 1.4 + bi * 1.7) * 0.012;
          b.rotation.y = Math.sin(elapsed * 0.5 + bi) * 0.15;
        });
        floatingIslands.forEach((isl, ii) => {
          isl.position.y = islandSeaLevelY + 0.07 + Math.sin(elapsed * 1.6 + ii * 2.1) * 0.08;
          isl.rotation.z = Math.sin(elapsed * 1.25 + ii * 1.5) * 0.045;
        });
        palmCrowns.forEach((crown, pi) => {
          crown.rotation.z = Math.sin(elapsed * 1.5 + pi * 0.85) * 0.05;
          crown.rotation.x = Math.cos(elapsed * 1.2 + pi * 1.1) * 0.038;
        });
        foamRings.forEach((foam, fi) => {
          const wave = Math.sin(elapsed * 2.1 - fi * 1.4);
          const sc = 1 + wave * 0.016;
          foam.scale.set(sc, sc, sc);
          const fMat = foam.material as THREE.MeshBasicMaterial;
          fMat.opacity = (fi === 0 ? 0.66 : 0.38) + wave * 0.14;
        });
        if (oceanMesh && frameCounter % qCfg.oceanFrameSkip === 0) {
          const oPos = oceanMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          for (let oi = 0; oi < oPos.count; oi++) {
            const ox = oPos.getX(oi);
            const oy = oPos.getY(oi);
            const inIsland =
              Math.abs(ox - islandCenterX) < islandW / 2 + 2.5 &&
              Math.abs(-oy - islandCenterZ) < islandD / 2 + 2.5;
            const amp = inIsland ? 0.04 : 0.16;
            const wh =
              (Math.sin(ox * 0.18 + elapsed * 1.9) + Math.cos(oy * 0.21 + elapsed * 1.5)) *
              0.5 *
              amp;
            oPos.setZ(oi, wh);
          }
          oPos.needsUpdate = true;
        }

        const bkkW = bkkWeatherRef.current;
        const activeFestivalWeather = festival.activeWeatherOverrideRef.current;
        const {
          isRaining,
          isSnowing,
          isBlizzard,
          isDiamondDust,
        } = resolveIslandWeatherTargets(bkkW, activeFestivalWeather);

        // Stylized Ni no Kuni Winter Lighting Presets (day / golden / cozy_night + Hokkaido API Weather Modifier + 1.5s Smooth Lerp)
        const nextLightingTarget = resolveIslandLightingTarget({
          weather: bkkW,
          overrideMode: 'auto',
          festivalOverride: activeFestivalWeather,
        });
        lightingController.setTarget(nextLightingTarget);
        lightingController.update(delta, elapsed, {
          oceanMesh,
          cloudMat,
          mountainMaterials: horizonMountainMaterials,
          fogDensityMultiplier: cameraController.isStreetLevelView() ? 1.22 : 1.0,
          otaruLamps,
          extraWarmMaterials,
        });

        // Night sky stars & moon (enabled in cozy_night and seasonal night festivals over the stylized gradient sky dome)
        nightSkyController.setVisible(nextLightingTarget.showNightSky);
        if (nextLightingTarget.showNightSky) {
          nightSkyController.update(elapsed, nextLightingTarget.isFestivalOverride);
        }
        if (christmasMarketAnim) {
          updateChristmasMarketAnimation(
            christmasMarketAnim,
            elapsed,
            nextLightingTarget.showNightSky || nextLightingTarget.id === 'golden'
          );
        }

        // Live Hokkaido Snowfall & Blizzard particle physics
        snowPoints.visible = !isFestivalWorldReplaced && isSnowing;
        if (isSnowing) {
          const fallSpeed = isBlizzard ? 0.31 : 0.095;
          const windPush = isBlizzard
            ? Math.max(0.18, ((bkkW?.windKmh ?? 30) / 100) * 0.65)
            : Math.max(0.015, ((bkkW?.windKmh ?? 8) / 100) * 0.14);
          snowMat.size = isBlizzard ? 0.54 : 0.44;
          const sAttr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
          const halfSpanX = snowSpanX / 2;
          const halfSpanZ = snowSpanZ / 2;
          for (let i = 0; i < snowCount; i++) {
            const seed = snowSeeds[i];
            let sx = sAttr.getX(i) + windPush + Math.sin(elapsed * 1.6 + seed) * 0.026;
            let sy = sAttr.getY(i) - fallSpeed;
            let sz = sAttr.getZ(i) + (isBlizzard ? windPush * 0.35 : Math.cos(elapsed * 1.3 + seed) * 0.018);
            if (sy < 0) sy = 26;
            if (sx > islandCenterX + halfSpanX) sx -= snowSpanX;
            if (sx < islandCenterX - halfSpanX) sx += snowSpanX;
            if (sz > halfSpanZ) sz -= snowSpanZ;
            if (sz < -halfSpanZ) sz += snowSpanZ;
            sAttr.setXYZ(i, sx, sy, sz);
          }
          sAttr.needsUpdate = true;
        }

        // Crisp Sub-zero Clear Sky Diamond Dust Shimmer
        diamondDustPoints.visible = isDiamondDust;
        if (isDiamondDust) {
          dustMat.opacity = 0.55 + Math.sin(elapsed * 3.4) * 0.25;
          const dAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < dustCount; i++) {
            let dy = dAttr.getY(i) - 0.014;
            if (dy < 0.4) dy = 9.8;
            dAttr.setY(i, dy);
          }
          dAttr.needsUpdate = true;
        }

        rainPoints.visible = !isFestivalWorldReplaced && isRaining;
        if (rainPoints.visible) {
          const dropSpeed = bkkW?.condition === 'storm' ? 0.65 : 0.42;
          const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < rainCount; i++) {
            let py = posAttr.getY(i) - dropSpeed;
            if (py < 0) py = 24;
            posAttr.setY(i, py);
          }
          posAttr.needsUpdate = true;
        }

        // Outdoor Rotenburo Onsen Rising Steam (hidden cleanly when a festival replaces the island world)
        const steamColdMult =
          bkkW && bkkW.temp <= 0 ? 1.42 : bkkW && bkkW.temp <= 8 ? 1.15 : 0.85;
        const onsenFormulaSteamBoost = onsenController.getSteamBoost();
        for (let si = 0; si < onsenSteamPuffs.length; si++) {
          const sp = onsenSteamPuffs[si];
          sp.sprite.visible = !isFestivalWorldReplaced;
          if (isFestivalWorldReplaced) continue;
          const mult = sp.isOnsenPoolSteam ? steamColdMult * onsenFormulaSteamBoost : steamColdMult;
          const cycle = (elapsed * sp.speed + sp.phase) % 1;
          const fade = cycle < 0.25 ? cycle / 0.25 : 1 - (cycle - 0.25) / 0.75;
          sp.sprite.position.set(
            sp.baseX + Math.sin(elapsed * 1.2 + sp.phase * 4) * 0.35,
            sp.baseY + cycle * (2.6 * mult),
            sp.baseZ + Math.cos(elapsed * 1.1 + sp.phase * 3) * 0.28
          );
          const sScale = sp.radius * (0.75 + cycle * 0.95) * mult;
          sp.sprite.scale.set(sScale, sScale, 1);
          sp.sprite.material.opacity = Math.min(0.62, fade * 0.38 * mult);
        }

        // Update active Character Frost Breath Puffs
        for (let bi = 0; bi < frostBreathPool.length; bi++) {
          const bp = frostBreathPool[bi];
          if (!bp.active) continue;
          const age = elapsed - bp.bornAt;
          if (age >= bp.duration) {
            bp.active = false;
            bp.sprite.visible = false;
            continue;
          }
          const t = age / bp.duration;
          bp.sprite.position.x += bp.vx;
          bp.sprite.position.y += 0.012;
          bp.sprite.position.z += bp.vz;
          const sc = 0.26 + t * 0.52;
          bp.sprite.scale.set(sc, sc, 1);
          bp.mat.opacity = (1 - t) * 0.48;
        }

        const now = performance.now();
        const activeWalkerId = walkingSpectatorIdRef.current;
        let foundCurrentUserMesh = false;
        const activeCamMode = cameraController.getMode();
        const isOverviewMode = activeCamMode === 'overview';
        const minTagY = computeHeaderSafeTopY(cachedHeaderBottom);
        const activeWalkerForTags =
          activeWalkerId !== null
            ? meshMap.get(activeWalkerId) ?? null
            : null;
        tagLayout.beginFrame({
          camera,
          viewportWidth: cachedVw,
          viewportHeight: cachedVh,
          headerBottom: cachedHeaderBottom,
          cameraMode: activeCamMode,
          walkerPos: activeWalkerForTags ? activeWalkerForTags.rootGroup.position : null,
          isStreetLevel: cameraController.isStreetLevelView(),
        });

        const liveCurrentUserId = currentUserIdRef.current;
        const soakingRipplesFrame: SoakingCharacterRippleInput[] = [];

        meshes.forEach((c, idx) => {
          const hScale = c.charParts?.formHeightScale ?? 1;
          const soakEntry = isFestivalWorldReplaced ? undefined : onsenSoakersRef.current.get(c.id);
          if (c.charParts) {
            c.glbGroup = c.charParts.glbGroup;
            c.mixer = c.charParts.mixer;
            c.rpgBones = c.charParts.rpgBones;
            c.isChibiAnimalGlb = c.charParts.isChibiAnimalGlb;
            if (!soakEntry) {
              c.charParts.mixer?.update(delta * (c.charParts.animSpeedMult ?? 1));
            }
          }
          c.petParts?.mixer?.update(delta);
          if (soakEntry) {
            let isWading = false;
            let wadeDx = 0;
            let wadeDz = 0;

            if (activeWalkerId === c.id) {
              const { right: inputRight, forward: inputForward } =
                globalInputManager.getCombinedMoveAxes();
              const isSprintHeld = globalInputManager.isActionHeld('sprint');

              const wadeSpeed = isSprintHeld ? 0.135 : 0.095;
              const prevTier = soakEntry.tier;
              let wadeWaterY =
                soakEntry.tier === 'upper' ? ONSEN_UPPER_WATER_Y : ONSEN_LOWER_WATER_Y;

              if (Math.abs(inputRight) > 0.04 || Math.abs(inputForward) > 0.04) {
                walkTargetRef.current = null;
                camera.getWorldDirection(scratchCamForward);
                scratchCamForward.y = 0;
                if (scratchCamForward.lengthSq() > 0.0001) scratchCamForward.normalize();
                else scratchCamForward.set(0, 0, -1);
                scratchCamRight.set(-scratchCamForward.z, 0, scratchCamForward.x).normalize();
                scratchMoveVec
                  .set(0, 0, 0)
                  .addScaledVector(scratchCamRight, inputRight)
                  .addScaledVector(scratchCamForward, inputForward);
                const moveLen = scratchMoveVec.length();
                if (moveLen > 1) scratchMoveVec.divideScalar(moveLen);
                wadeDx = scratchMoveVec.x;
                wadeDz = scratchMoveVec.z;
                const clamped = clampOnsenWadePosition({
                  worldX: soakEntry.x + wadeDx * wadeSpeed,
                  worldZ: soakEntry.z + wadeDz * wadeSpeed,
                  tier: soakEntry.tier,
                  onsenCenter,
                  onsenRotY: onsenRig.rotY,
                  isRingRoad: onsenRig.isRingRoad,
                });
                soakEntry.x = clamped.x;
                soakEntry.z = clamped.z;
                soakEntry.tier = clamped.tier;
                soakEntry.facingY = Math.atan2(-wadeDz, wadeDx);
                wadeWaterY = clamped.waterSurfaceY;
                isWading = true;
              } else if (walkTargetRef.current) {
                const stepRes = stepOnsenClickWalk({
                  curX: soakEntry.x,
                  curZ: soakEntry.z,
                  curTier: soakEntry.tier,
                  targetX: walkTargetRef.current.x,
                  targetZ: walkTargetRef.current.z,
                  stepSpeed: wadeSpeed,
                  prevDirX: Math.cos(soakEntry.facingY),
                  prevDirZ: -Math.sin(soakEntry.facingY),
                  onsenCenter,
                  onsenRotY: onsenRig.rotY,
                  isRingRoad: onsenRig.isRingRoad,
                });
                if (stepRes.arrived || stepRes.blocked) {
                  if (stepRes.movedDist > 0.002) {
                    soakEntry.x = stepRes.x;
                    soakEntry.z = stepRes.z;
                    soakEntry.tier = stepRes.tier;
                    wadeWaterY = stepRes.waterSurfaceY;
                  }
                  walkTargetRef.current = null;
                  isWading = false;
                } else {
                  soakEntry.x = stepRes.x;
                  soakEntry.z = stepRes.z;
                  soakEntry.tier = stepRes.tier;
                  soakEntry.facingY = Math.atan2(-stepRes.dz, stepRes.dx);
                  wadeDx = stepRes.dx;
                  wadeDz = stepRes.dz;
                  wadeWaterY = stepRes.waterSurfaceY;
                  isWading = true;
                }
              }

              if (isWading) {
                if (soakEntry.tier !== prevTier) {
                  const nextSeatId = soakEntry.tier === 'upper' ? 'upper_e' : 'lower_s';
                  soakEntry.seatId = nextSeatId;
                  myOnsenSeatIdRef.current = nextSeatId;
                  setMyOnsenSeatId(nextSeatId);
                  playOnsenSplashSfx();
                  onsenController.triggerSplash(
                    { x: soakEntry.x, y: wadeWaterY, z: soakEntry.z },
                    null
                  );
                  const meP = playersRef.current.find((pl) => pl.id === c.id);
                  arenaSyncRef.current?.broadcast('onsen_soak', {
                    userId: c.id,
                    seatId: nextSeatId,
                    tier: soakEntry.tier,
                    x: Number(soakEntry.x.toFixed(2)),
                    z: Number(soakEntry.z.toFixed(2)),
                    facingY: Number(soakEntry.facingY.toFixed(2)),
                    userName: meP?.name || 'ผู้กล้า',
                    userEmoji: meP?.emoji || '♨️',
                  });
                  persistPlayerPoseToDb(
                    c.id,
                    {
                      x: soakEntry.x,
                      z: soakEntry.z,
                      rotY: soakEntry.facingY,
                      onsenSeatId: nextSeatId,
                      onsenTier: soakEntry.tier,
                    },
                    { force: true }
                  );
                }
                savedSpectatorPosRef.current[c.id] = {
                  x: soakEntry.x,
                  y: wadeWaterY,
                  z: soakEntry.z,
                  rotY: soakEntry.facingY,
                  onsenSeatId: soakEntry.seatId,
                  onsenTier: soakEntry.tier,
                };
                spectatorPosDirtyRef.current = true;
                if (spectatorPosSaveTimerRef.current) {
                  clearTimeout(spectatorPosSaveTimerRef.current);
                  spectatorPosSaveTimerRef.current = null;
                }
                if (activeCamMode === 'follow') {
                  cameraController.notifyTargetMoving(wadeDx, wadeDz, delta);
                }
              } else if (
                wasWalkingRef.current &&
                spectatorPosDirtyRef.current &&
                !spectatorPosSaveTimerRef.current
              ) {
                spectatorPosSaveTimerRef.current = setTimeout(() => {
                  flushSavedSpectatorPositions();
                }, 2500);
              }

              if (
                arenaSyncRef.current &&
                shouldSendIslandMoveBroadcast({
                  nowMs: now,
                  lastSentAtMs: lastMoveBroadcastAtRef.current,
                  isWalking: isWading,
                  wasWalking: wasWalkingRef.current,
                  dx: wadeDx,
                  dz: wadeDz,
                  lastDx: lastMoveDirRef.current.dx,
                  lastDz: lastMoveDirRef.current.dz,
                })
              ) {
                lastMoveBroadcastAtRef.current = now;
                lastMoveDirRef.current.dx = isWading ? wadeDx : 0;
                lastMoveDirRef.current.dz = isWading ? wadeDz : 0;
                arenaSyncRef.current.broadcast('move', {
                  d: encodeCompactIslandMove({
                    userId: c.id,
                    x: soakEntry.x,
                    z: soakEntry.z,
                    vx: isWading ? wadeDx * (wadeSpeed * 60) : 0,
                    vz: isWading ? wadeDz * (wadeSpeed * 60) : 0,
                    rotY: soakEntry.facingY,
                    isWalking: isWading,
                  }),
                });
              }
              wasWalkingRef.current = isWading;
              fishingRigGroup.visible = false;
              biteAlertSprite.visible = false;
              if (!isNearOnsenRef.current) {
                isNearOnsenRef.current = true;
                setIsNearOnsen(true);
              }
            } else {
              // Remote soaking player: smoothly follow incoming realtime wading pose clamped inside their pool tier
              const remoteSoakPose = islandInterpolatorRef.current.samplePose(
                c.id,
                soakEntry.x,
                0.2,
                soakEntry.z,
                soakEntry.facingY,
                now,
                delta
              );
              if (remoteSoakPose) {
                const clampedRemote = clampOnsenWadePosition({
                  worldX: remoteSoakPose.x,
                  worldZ: remoteSoakPose.z,
                  tier: soakEntry.tier,
                  onsenCenter,
                  onsenRotY: onsenRig.rotY,
                  isRingRoad: onsenRig.isRingRoad,
                });
                const stepD = Math.hypot(clampedRemote.x - soakEntry.x, clampedRemote.z - soakEntry.z);
                soakEntry.x = clampedRemote.x;
                soakEntry.z = clampedRemote.z;
                soakEntry.tier = clampedRemote.tier;
                soakEntry.facingY = remoteSoakPose.rotY;
                isWading = remoteSoakPose.isWalking || stepD > 0.015;
              }
            }

            // Sample live pool surface Y + smooth stair elevation for seamless 2-tier climbing!
            const surfaceEval = clampOnsenWadePosition({
              worldX: soakEntry.x,
              worldZ: soakEntry.z,
              tier: soakEntry.tier,
              onsenCenter,
              onsenRotY: onsenRig.rotY,
              isRingRoad: onsenRig.isRingRoad,
            });
            const waterSurfaceY = surfaceEval.waterSurfaceY;
            const rScSoak = c.rankScale ?? 1;
            const submergedY =
              computeOnsenSubmergedRootY(waterSurfaceY, {
                rankScale: rScSoak,
                formHeightScale: hScale,
                isChibiAnimalGlb: c.isChibiAnimalGlb,
              }) + surfaceEval.stairLift;
            const isSplashed = now < (soakEntry.splashedUntil ?? 0);
            const bob = isWading
              ? Math.sin(elapsed * 6.8 + idx) * 0.048
              : Math.sin(elapsed * 1.85 + idx * 1.1) * 0.028;
            const splashHop = isSplashed ? Math.abs(Math.sin(elapsed * 22)) * 0.14 : 0;
            c.rootGroup.position.set(soakEntry.x, submergedY + bob + splashHop, soakEntry.z);
            c.targetPos.copy(c.rootGroup.position);
            c.rootGroup.rotation.y =
              soakEntry.facingY + (isSplashed ? Math.sin(elapsed * 28) * 0.18 : 0);
            c.bounceGroup.position.set(0, 0, 0);
            c.bounceGroup.rotation.set(
              0,
              0,
              isWading
                ? Math.sin(elapsed * 7.2 + idx) * 0.065
                : Math.sin(elapsed * 1.3 + idx) * 0.025
            );
            if (c.charParts?.groundPropGroup) {
              c.charParts.groundPropGroup.visible = false;
            }
            setCharacterExpression(c, isSplashed ? 'angry' : isWading ? 'normal' : 'happy');
            if (c.rpgBones) {
              if (c.rpgBones.armLeftBone) {
                c.rpgBones.armLeftBone.rotation.set(
                  isWading ? 0.35 + Math.sin(elapsed * 7.5 + idx) * 0.45 : 0.18,
                  isWading ? 0.35 + Math.cos(elapsed * 7.5 + idx) * 0.32 : 0.25,
                  -0.38 + Math.sin(elapsed * (isWading ? 7.5 : 1.6) + idx) * (isWading ? 0.16 : 0.05)
                );
              }
              if (c.rpgBones.armRightBone) {
                c.rpgBones.armRightBone.rotation.set(
                  isWading ? 0.35 - Math.sin(elapsed * 7.5 + idx) * 0.45 : 0.18,
                  isWading ? -0.35 + Math.cos(elapsed * 7.5 + idx) * 0.32 : -0.25,
                  0.38 - Math.sin(elapsed * (isWading ? 7.5 : 1.6) + idx) * (isWading ? 0.16 : 0.05)
                );
              }
              if (c.rpgBones.headBone) {
                c.rpgBones.headBone.rotation.set(
                  -0.05 + Math.sin(elapsed * (isWading ? 4.2 : 1.2) + idx) * 0.04,
                  Math.sin(elapsed * 0.7 + idx) * (isWading ? 0.07 : 0.14),
                  Math.sin(elapsed * (isWading ? 6.5 : 1.1) + idx) * 0.05
                );
              }
            }
            if (!surfaceEval.onStairs) {
              soakingRipplesFrame.push({
                x: soakEntry.x,
                z: soakEntry.z,
                waterSurfaceY,
                phaseOffset: (idx * 0.31) % 1,
              });
            }
          }
          if (c.id === liveCurrentUserId) {
            foundCurrentUserMesh = true;
            const rSc = c.rankScale ?? 1;
            const plumbobMountLift = (c.charParts?.riderGroup?.position.y ?? 0) * hScale * rSc;
            plumbobMesh.visible = true;
            plumbobMesh.position.set(
              c.rootGroup.position.x,
              c.rootGroup.position.y + plumbobMountLift + 3.55 * hScale * rSc + Math.sin(elapsed * 3.5) * 0.14,
              c.rootGroup.position.z
            );
            plumbobMesh.rotation.y = elapsed * 2.4;
          }
          if (!soakEntry && activeWalkerId === c.id) {
            const rawAxes = globalInputManager.getCombinedMoveAxes();
            let inputRight = rawAxes.right;
            let inputForward = rawAxes.forward;
            const isSprintHeld = globalInputManager.isActionHeld('sprint');
            let dx = 0;
            let dz = 0;
            let isWalking = false;

            const ownerPrankNow = activeOwnerPrankRef.current;
            const isOwnerPrankLive =
              Boolean(ownerPrankNow) &&
              Date.now() < (ownerPrankNow?.untilMs ?? 0) &&
              c.id === specialCatActiveOwnerIdRef.current &&
              !isAnyGameOpenRef.current;
            const isLeashPulling = isOwnerPrankLive && ownerPrankNow?.action === 'leash_pull';
            const isTripReversed = isOwnerPrankLive && ownerPrankNow?.action === 'trip_walk';

            if (isTripReversed) {
              inputRight = -inputRight;
              inputForward = -inputForward;
            }

            const hasAxisMove = Math.abs(inputRight) > 0.04 || Math.abs(inputForward) > 0.04;
            if (!hasAxisMove) {
              wasAxisWalkingForCatCoin = false;
            }
            if (isLeashPulling) {
              walkTargetRef.current = null;
              const catWorldPos = phatzeCatController.getWorldPosition();
              const toCatX = catWorldPos.x - c.rootGroup.position.x;
              const toCatZ = catWorldPos.z - c.rootGroup.position.z;
              const distToCat = Math.hypot(toCatX, toCatZ);
              if (distToCat > 1.75) {
                dx = toCatX / distToCat;
                dz = toCatZ / distToCat;
                isWalking = true;
              }
            } else if (hasAxisMove) {
              const nowAxisMs = Date.now();
              if (!wasAxisWalkingForCatCoin) {
                wasAxisWalkingForCatCoin = true;
                triggerStealthSpecialCatCoinDropRef.current(specialCatTrackRect, getActiveWalkBounds());
                nextAxisWalkCatCoinAtMs = nowAxisMs + rollNextSpecialCatWalkCoinIntervalMs();
              } else if (nowAxisMs >= nextAxisWalkCatCoinAtMs) {
                triggerStealthSpecialCatCoinDropRef.current(specialCatTrackRect, getActiveWalkBounds());
                nextAxisWalkCatCoinAtMs = nowAxisMs + rollNextSpecialCatWalkCoinIntervalMs();
              }
              walkTargetRef.current = null;
              camera.getWorldDirection(scratchCamForward);
              scratchCamForward.y = 0;
              if (scratchCamForward.lengthSq() > 0.0001) scratchCamForward.normalize();
              else scratchCamForward.set(0, 0, -1);
              scratchCamRight.set(-scratchCamForward.z, 0, scratchCamForward.x).normalize();
              scratchMoveVec
                .set(0, 0, 0)
                .addScaledVector(scratchCamRight, inputRight)
                .addScaledVector(scratchCamForward, inputForward);
              const moveLen = scratchMoveVec.length();
              if (moveLen > 1) scratchMoveVec.divideScalar(moveLen);
              dx = scratchMoveVec.x;
              dz = scratchMoveVec.z;
              isWalking = true;
            } else if (walkTargetRef.current) {
              wasAxisWalkingForCatCoin = false;
              const arriveThreshold = roadRageVehicleController.isControllingPassenger(c.id)
                ? 0.95
                : 0.25;
              const finalDist = Math.hypot(
                walkTargetRef.current.x - c.rootGroup.position.x,
                walkTargetRef.current.z - c.rootGroup.position.z
              );
              if (finalDist > arriveThreshold) {
                const steer = isFestivalWorldReplaced
                  ? walkTargetRef.current
                  : resolveIslandBridgeSteerTarget(
                      c.rootGroup.position.x,
                      c.rootGroup.position.z,
                      walkTargetRef.current.x,
                      walkTargetRef.current.z
                    );
                const toTargetX = steer.x - c.rootGroup.position.x;
                const toTargetZ = steer.z - c.rootGroup.position.z;
                const dist = Math.hypot(toTargetX, toTargetZ);
                if (dist > 0.05) {
                  dx = (toTargetX / dist) * (isTripReversed ? -1 : 1);
                  dz = (toTargetZ / dist) * (isTripReversed ? -1 : 1);
                  isWalking = true;
                }
              } else {
                walkTargetRef.current = null;
              }
            }

            const isFestivalSeatLocked = Boolean(
              festivalSceneController?.isPlayerMovementLocked?.(c.id)
            );
            const isCarriedByRoadRage = roadRageVehicleController.isControllingPassenger(c.id);
            if (isCarriedByRoadRage && !isFestivalSeatLocked) {
              roadRageLocalSteerRef.current = isWalking
                ? { dx, dz, sprinting: isSprintHeld }
                : null;
              isWalking = false;
            } else if (c.id === roadRageActiveOwnerIdRef.current) {
              roadRageLocalSteerRef.current = null;
            }
            if (isFestivalSeatLocked) {
              isWalking = false;
              walkTargetRef.current = null;
            }

            if (isWalking) {
              const speed = isLeashPulling ? 0.2 : isSprintHeld ? 0.23 : 0.16;
              const walkStep = resolveWalkStep({
                fromX: c.rootGroup.position.x,
                fromZ: c.rootGroup.position.z,
                deltaX: dx * speed,
                deltaZ: dz * speed,
                actorRadius: 0.62,
                bounds: getActiveWalkBounds(),
                obstacles: getActiveObstacles(),
              });
              c.rootGroup.position.x = walkStep.x;
              c.rootGroup.position.y = sampleActiveGroundY(walkStep.x, walkStep.z);
              c.rootGroup.position.z = walkStep.z;
              c.targetPos.copy(c.rootGroup.position);
              c.rootGroup.rotation.y = Math.atan2(-dz, dx);
              if (activeCamMode === 'follow') {
                cameraController.notifyTargetMoving(dx, dz, delta);
              }
              savedSpectatorPosRef.current[c.id] = {
                x: c.rootGroup.position.x,
                y: c.rootGroup.position.y,
                z: c.rootGroup.position.z,
                rotY: c.rootGroup.rotation.y,
              };
              spectatorPosDirtyRef.current = true;
              if (spectatorPosSaveTimerRef.current) {
                clearTimeout(spectatorPosSaveTimerRef.current);
                spectatorPosSaveTimerRef.current = null;
              }
              if (c.charParts?.groundPropGroup) {
                c.charParts.groundPropGroup.visible = false;
              }
              if (c.charParts?.playClip && c.charParts.mixer) {
                c.charParts.playClip(resolveRpgAnimPatterns('run'));
                c.bounceGroup.position.set(0, 0, 0);
                c.bounceGroup.rotation.set(0, 0, 0);
              } else {
                c.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.2;
                c.bounceGroup.rotation.z = Math.sin(elapsed * 10) * 0.06;
                c.legL.rotation.z = Math.sin(elapsed * 10) * 0.65;
                c.legR.rotation.z = -Math.sin(elapsed * 10) * 0.65;
                c.armL.position.x = Math.sin(elapsed * 10) * 0.25;
                c.armR.position.x = -Math.sin(elapsed * 10) * 0.25;
              }
              syncCharacterMountPose(c, elapsed, idx, true, false);
            } else {
              if (wasWalkingRef.current && spectatorPosDirtyRef.current && !spectatorPosSaveTimerRef.current) {
                spectatorPosSaveTimerRef.current = setTimeout(() => {
                  flushSavedSpectatorPositions();
                }, 2500);
              }
              const suppressFestivalIdle = Boolean(
                isFestivalSeatLocked || festivalSceneController?.shouldSuppressIdleActivity?.(c.id)
              );
              if (suppressFestivalIdle) {
                if (c.charParts?.groundPropGroup) {
                  c.charParts.groundPropGroup.visible = false;
                }
                if (!isFestivalSeatLocked) {
                  c.bounceGroup.position.set(0, Math.sin(elapsed * 2.6 + idx) * 0.03, 0);
                  c.bounceGroup.rotation.set(0, 0, 0);
                  if (!c.isChibiAnimalGlb && c.rpgBones) {
                    c.rpgBones.torsoBone?.rotation.set(0, 0, 0);
                    c.rpgBones.headBone?.rotation.set(0, Math.sin(elapsed * 0.9 + idx) * 0.08, 0);
                    c.rpgBones.legLeftBone?.rotation.set(0, 0, 0);
                    c.rpgBones.legRightBone?.rotation.set(0, 0, 0);
                    c.rpgBones.armLeftBone?.rotation.set(0.08, 0, 0.14);
                  }
                }
              } else {
                if (c.charParts?.groundPropGroup) {
                  c.charParts.groundPropGroup.visible = true;
                }
                if (c.charParts?.playClip && c.charParts.mixer) {
                  c.charParts.playClip(resolveRpgAnimPatterns('spectator', c.workoutType));
                }
                animateCharacterMotion(c, elapsed, idx, c.currentBellyScale);
              }
            }

            if (
              arenaSyncRef.current &&
              shouldSendIslandMoveBroadcast({
                nowMs: now,
                lastSentAtMs: lastMoveBroadcastAtRef.current,
                isWalking,
                wasWalking: wasWalkingRef.current,
                dx,
                dz,
                lastDx: lastMoveDirRef.current.dx,
                lastDz: lastMoveDirRef.current.dz,
              })
            ) {
              lastMoveBroadcastAtRef.current = now;
              lastMoveDirRef.current.dx = isWalking ? dx : 0;
              lastMoveDirRef.current.dz = isWalking ? dz : 0;
              const moveSpeed = isSprintHeld ? 0.23 : 0.16;
              const compactMove = encodeCompactIslandMove({
                userId: c.id,
                x: c.rootGroup.position.x,
                z: c.rootGroup.position.z,
                vx: isWalking ? dx * (moveSpeed * 60) : 0,
                vz: isWalking ? dz * (moveSpeed * 60) : 0,
                rotY: c.rootGroup.rotation.y,
                isWalking,
              });
              arenaSyncRef.current.broadcast('move', { d: compactMove });
            }
            wasWalkingRef.current = isWalking;

            if (isWalking && !cameraTargetPosRef.current) {
              scratchFollowTarget.set(c.rootGroup.position.x, 1.4, c.rootGroup.position.z);
              controls.target.lerp(scratchFollowTarget, 0.08);
            }

            const distToGuard = c.rootGroup.position.distanceTo(guardParts.rootGroup.position);
            const nearGuardNow = !isFestivalWorldReplaced && distToGuard < 5.2;
            if (nearGuardNow !== isNearGuardRef.current) {
              isNearGuardRef.current = nearGuardNow;
              setIsNearGuard(nearGuardNow);
              if (!nearGuardNow) setGuardPrankMenu(null);
            }

            const distToCafe = Math.hypot(
              c.rootGroup.position.x - cafePos.x,
              c.rootGroup.position.z - cafePos.z
            );
            const nearCafeNow = !isFestivalWorldReplaced && distToCafe < 8.2;
            if (nearCafeNow !== isNearCafeRef.current) {
              isNearCafeRef.current = nearCafeNow;
              setIsNearCafe(nearCafeNow);
            }

            const distToFoodStall = Math.hypot(
              c.rootGroup.position.x - (foodZoneCenter.x + activeMarketMeta.proximityCenterOffset.x),
              c.rootGroup.position.z - (foodZoneCenter.z + activeMarketMeta.proximityCenterOffset.z)
            );
            const nearFoodStallNow =
              !isFestivalWorldReplaced && distToFoodStall < activeMarketMeta.proximityRadiusRingRoad;
            if (nearFoodStallNow !== isNearFoodStallRef.current) {
              isNearFoodStallRef.current = nearFoodStallNow;
              setIsNearFoodStall(nearFoodStallNow);
            }

            const distToBoard = Math.hypot(
              c.rootGroup.position.x - questBoardPos.x,
              c.rootGroup.position.z - questBoardPos.z
            );
            const nearBoardNow = !isFestivalWorldReplaced && distToBoard < 6.8;
            if (nearBoardNow !== isNearQuestBoardRef.current) {
              isNearQuestBoardRef.current = nearBoardNow;
              setIsNearQuestBoard(nearBoardNow);
            }

            const distToFortune = Math.hypot(
              c.rootGroup.position.x - fortunePos.x,
              c.rootGroup.position.z - fortunePos.z
            );
            const nearFortuneNow = !isFestivalWorldReplaced && distToFortune < 7.8;
            if (nearFortuneNow !== isNearFortuneRef.current) {
              isNearFortuneRef.current = nearFortuneNow;
              setIsNearFortune(nearFortuneNow);
            }

            const distToOnsen = Math.hypot(
              c.rootGroup.position.x - onsenCenter.x,
              c.rootGroup.position.z - onsenCenter.z
            );
            const nearOnsenNow = !isFestivalWorldReplaced && distToOnsen < 15.0;
            if (nearOnsenNow !== isNearOnsenRef.current) {
              isNearOnsenRef.current = nearOnsenNow;
              setIsNearOnsen(nearOnsenNow);
            }

            // ตรวจระยะใกล้ขอบทะเลโค้งรอบเกาะ (<= 3.8 หน่วยจากขอบเกาะโค้งและสะพานปลา) เพื่อเปิดกิจกรรมตกปลา 🎣
            const shoreHit = evaluateIslandShoreAndPierFishing(
              c.rootGroup.position.x,
              c.rootGroup.position.z,
              outerIslandBounds,
              ISLAND_PIER_WALK_SPECS,
              3.8
            );
            const nearOceanNow = !isFestivalWorldReplaced && shoreHit.nearOcean;
            if (nearOceanNow) {
              oceanDirRef.current = { dx: shoreHit.normalX, dz: shoreHit.normalZ };
            }
            if (nearOceanNow !== isNearOceanRef.current) {
              isNearOceanRef.current = nearOceanNow;
              setIsNearOcean(nearOceanNow);
              if (!nearOceanNow && fishingPhaseRef.current !== 'idle') {
                cancelFishing();
              }
            }

            if (isWalking && fishingPhaseRef.current !== 'idle') {
              cancelFishing();
            }

            // อัปเดตคันเบ็ด 3D + ทุ่นลอยน้ำเมื่อกำลังตกปลา
            const fPhase = fishingPhaseRef.current;
            if (fPhase !== 'idle' && nearOceanNow) {
              const od = oceanDirRef.current;
              const targetFacing = Math.atan2(-od.dz, od.dx);
              c.rootGroup.rotation.y = targetFacing;

              fishingRigGroup.visible = true;
              const px = c.rootGroup.position.x;
              const py = c.rootGroup.position.y;
              const pz = c.rootGroup.position.z;

              const isNibbling = fPhase === 'waiting' && now < fishingNibbleUntilRef.current;

              rodPivot.position.set(px + od.dx * 0.45, py + 1.05, pz + od.dz * 0.45);
              const rodTilt =
                fPhase === 'bite'
                  ? Math.sin(elapsed * 42) * 0.22
                  : fPhase === 'reeling'
                    ? 0.52
                    : isNibbling
                      ? Math.sin(elapsed * 24) * 0.07
                      : Math.sin(elapsed * 2.2) * 0.025;
              rodPivot.rotation.set(0, targetFacing, rodTilt);

              // สไตล์ Harvest Moon BTN: ตัวละครสั่นแรง + เครื่องหมาย ! เด้งบนหัวตอนปลากินเบ็ด!
              if (fPhase === 'bite') {
                c.bounceGroup.position.x = Math.sin(elapsed * 55) * 0.09;
                c.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 32)) * 0.14;
                biteAlertSprite.visible = true;
                biteAlertSprite.position.set(px, py + 3.15 + Math.abs(Math.sin(elapsed * 16)) * 0.25, pz);
                const popScale = 1.05 + Math.sin(elapsed * 22) * 0.14;
                biteAlertSprite.scale.set(popScale, popScale, 1);
              } else {
                c.bounceGroup.position.x = 0;
                biteAlertSprite.visible = false;
              }

              const tipX = px + od.dx * 2.75;
              const tipY = py + 2.45 + rodTilt * 1.1;
              const tipZ = pz + od.dz * 2.75;

              const bobX = px + od.dx * 5.6;
              const bobZ = pz + od.dz * 5.6;
              const bobY =
                fPhase === 'bite'
                  ? islandSeaLevelY - 0.2 + Math.sin(elapsed * 36) * 0.18
                  : isNibbling
                    ? islandSeaLevelY - 0.04 + Math.sin(elapsed * 22) * 0.06
                    : islandSeaLevelY + 0.08 + Math.sin(elapsed * 3.5) * 0.06;

              bobberGroup.position.set(bobX, bobY, bobZ);
              fishingBobberPosRef.current = { x: bobX, z: bobZ };

              const lineAttr = fishingLineGeo.attributes.position as THREE.BufferAttribute;
              lineAttr.setXYZ(0, tipX, tipY, tipZ);
              lineAttr.setXYZ(1, bobX, bobY + 0.14, bobZ);
              lineAttr.needsUpdate = true;

              if (fPhase === 'bite') {
                splashRingMesh.visible = true;
                const pulse = (elapsed * 3.6) % 1;
                splashRingMesh.position.set(bobX, islandSeaLevelY + 0.06, bobZ);
                splashRingMesh.scale.setScalar(1 + pulse * 3.6);
                splashRingMat.opacity = (1 - pulse) * 0.9;
              } else if (isNibbling) {
                splashRingMesh.visible = true;
                const pulse = (elapsed * 2.4) % 1;
                splashRingMesh.position.set(bobX, islandSeaLevelY + 0.06, bobZ);
                splashRingMesh.scale.setScalar(0.8 + pulse * 1.6);
                splashRingMat.opacity = (1 - pulse) * 0.55;
              } else {
                splashRingMesh.visible = false;
              }
            } else {
              fishingRigGroup.visible = false;
              biteAlertSprite.visible = false;
            }
          } else if (!soakEntry) {
            const remoteFish = remoteFishingStateRef.current[c.id];
            const isRemoteFishing =
              !isFestivalWorldReplaced &&
              Boolean(remoteFish) &&
              remoteFish.phase !== 'idle' &&
              now - remoteFish.updatedAt < 45000;
            if (isRemoteFishing && remoteFish) {
              const rig = getOrCreateRemoteFishingRig(c.id);
              const targetFacing = Math.atan2(-remoteFish.dz, remoteFish.dx);
              c.rootGroup.rotation.y = targetFacing;
              rig.group.visible = true;

              const px = c.rootGroup.position.x;
              const py = c.rootGroup.position.y;
              const pz = c.rootGroup.position.z;
              const rTilt =
                remoteFish.phase === 'bite'
                  ? Math.sin(elapsed * 42) * 0.22
                  : remoteFish.phase === 'reeling'
                    ? 0.52
                    : Math.sin(elapsed * 2.2) * 0.025;
              rig.rodPivot.position.set(px + remoteFish.dx * 0.45, py + 1.05, pz + remoteFish.dz * 0.45);
              rig.rodPivot.rotation.set(0, targetFacing, rTilt);

              const tipX = px + remoteFish.dx * 2.75;
              const tipY = py + 2.45 + rTilt * 1.1;
              const tipZ = pz + remoteFish.dz * 2.75;
              const bobX = px + remoteFish.dx * 5.6;
              const bobZ = pz + remoteFish.dz * 5.6;
              const bobY =
                remoteFish.phase === 'bite'
                  ? islandSeaLevelY - 0.2 + Math.sin(elapsed * 36) * 0.18
                  : islandSeaLevelY + 0.08 + Math.sin(elapsed * 3.5) * 0.06;
              rig.bobberGroup.position.set(bobX, bobY, bobZ);

              const lAttr = rig.lineGeo.attributes.position as THREE.BufferAttribute;
              lAttr.setXYZ(0, tipX, tipY, tipZ);
              lAttr.setXYZ(1, bobX, bobY + 0.14, bobZ);
              lAttr.needsUpdate = true;

              if (remoteFish.phase === 'bite') {
                rig.splashRing.visible = true;
                const pulse = (elapsed * 3.6) % 1;
                rig.splashRing.position.set(bobX, islandSeaLevelY + 0.06, bobZ);
                rig.splashRing.scale.setScalar(1 + pulse * 3.6);
                rig.splashMat.opacity = (1 - pulse) * 0.9;
                c.bounceGroup.position.x = Math.sin(elapsed * 55) * 0.08;
                rig.biteSprite.visible = true;
                rig.biteSprite.position.set(px, py + 3.15 + Math.abs(Math.sin(elapsed * 16)) * 0.25, pz);
                const popSc = 1.05 + Math.sin(elapsed * 22) * 0.14;
                rig.biteSprite.scale.set(popSc, popSc, 1);
              } else {
                rig.splashRing.visible = false;
                rig.biteSprite.visible = false;
                c.bounceGroup.position.x = 0;
              }
            } else {
              const existingRig = remoteFishingRigs.get(c.id);
              if (existingRig) {
                existingRig.group.visible = false;
                existingRig.biteSprite.visible = false;
              }
            }

            // Update Busy Status Badge above remote player's head (cached DOM ref + pure-JS dirty check)
            if (c.busyBadgeEl) {
              const bInfo = remoteBusyStatusRef.current[c.id];
              const nextBusy = bInfo && now - bInfo.updatedAt < 180000 ? bInfo.label : '';
              if (c.lastBusyLabel !== nextBusy) {
                c.lastBusyLabel = nextBusy;
                if (nextBusy) {
                  c.busyBadgeEl.textContent = nextBusy;
                  c.busyBadgeEl.classList.remove('hidden');
                } else {
                  c.busyBadgeEl.classList.add('hidden');
                }
              }
            }

            const isRemoteFestivalSeated = Boolean(
              festivalSceneController?.isPlayerMovementLocked?.(c.id)
            );
            const remotePose =
              !isRemoteFestivalSeated && c.isSpectator
                ? islandInterpolatorRef.current.samplePose(
                    c.id,
                    c.rootGroup.position.x,
                    c.rootGroup.position.y,
                    c.rootGroup.position.z,
                    c.rootGroup.rotation.y,
                    now,
                    delta
                  )
                : null;
            if (isRemoteFestivalSeated) {
              // Seated pose & coordinates are driven directly by festivalSceneController
              if (c.charParts?.groundPropGroup) {
                c.charParts.groundPropGroup.visible = false;
              }
            } else if (remotePose) {
              const groundY = sampleActiveGroundY(remotePose.x, remotePose.z);
              c.targetPos.set(remotePose.x, groundY, remotePose.z);
              c.rootGroup.position.set(remotePose.x, groundY, remotePose.z);
              c.rootGroup.rotation.y = remotePose.rotY;
            } else {
              c.rootGroup.position.lerp(c.targetPos, 1 - Math.exp(-6 * Math.min(0.05, delta)));
            }
            c.currentBellyScale += (c.targetBellyScale - c.currentBellyScale) * 0.08;
            const isRubbed = now < c.rubbedUntil;
            const jiggle = isRubbed ? Math.sin(elapsed * 22) * 0.05 : 0;
            const nextScale = c.currentBellyScale + jiggle;
            setCharacterExpression(c, isRubbed ? (c.isCloseToFinish ? 'angry' : 'happy') : 'normal');
            const remoteSample = remotePose ? islandInterpolatorRef.current.getSample(c.id) : undefined;
            const isRemoteWalking =
              !isRemoteFestivalSeated &&
              Boolean(remotePose) &&
              (remotePose!.isWalking ||
                (Boolean(remoteSample) &&
                  Math.hypot(
                    c.rootGroup.position.x - remoteSample!.x,
                    c.rootGroup.position.z - remoteSample!.z
                  ) > 0.12));
            if (isRemoteFestivalSeated) {
              // Keep seated pose clean without running standing/lying idle animations
            } else if (isRemoteWalking) {
              if (c.charParts?.groundPropGroup) {
                c.charParts.groundPropGroup.visible = false;
              }
              if (c.charParts?.playClip && c.charParts.mixer) {
                c.charParts.playClip(resolveRpgAnimPatterns('run'));
                c.bounceGroup.position.set(0, 0, 0);
                c.bounceGroup.rotation.set(0, 0, 0);
              } else {
                c.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.2;
                c.bounceGroup.rotation.z = Math.sin(elapsed * 10) * 0.06;
                c.legL.rotation.z = Math.sin(elapsed * 10) * 0.65;
                c.legR.rotation.z = -Math.sin(elapsed * 10) * 0.65;
                c.armL.position.x = Math.sin(elapsed * 10) * 0.25;
                c.armR.position.x = -Math.sin(elapsed * 10) * 0.25;
              }
              syncCharacterMountPose(c, elapsed, idx, true, false);
            } else if (festivalSceneController?.shouldSuppressIdleActivity?.(c.id)) {
              if (c.charParts?.groundPropGroup) {
                c.charParts.groundPropGroup.visible = false;
              }
              c.bounceGroup.position.set(0, Math.sin(elapsed * 2.6 + idx) * 0.03, 0);
              c.bounceGroup.rotation.set(0, 0, 0);
              if (!c.isChibiAnimalGlb && c.rpgBones) {
                c.rpgBones.torsoBone?.rotation.set(0, 0, 0);
                c.rpgBones.headBone?.rotation.set(0, Math.sin(elapsed * 0.9 + idx) * 0.08, 0);
                c.rpgBones.legLeftBone?.rotation.set(0, 0, 0);
                c.rpgBones.legRightBone?.rotation.set(0, 0, 0);
                c.rpgBones.armLeftBone?.rotation.set(0.08, 0, 0.14);
              }
            } else {
              if (c.charParts?.groundPropGroup) {
                c.charParts.groundPropGroup.visible = true;
              }
              if (c.charParts?.playClip && c.charParts.mixer) {
                c.charParts.playClip(
                  c.isSpectator
                    ? resolveRpgAnimPatterns('spectator', c.workoutType)
                    : resolveRpgAnimPatterns('run'),
                  idx * 0.37
                );
              }
              animateCharacterMotion(c, elapsed, idx, nextScale);
            }
          }
          if (c.petParts) {
            animatePetMotion(c.petParts, c, c.petType, c.isCloseToFinish, elapsed, idx);
          }

          const rScale = c.rankScale ?? 1;
          const riderLift = (c.charParts?.riderGroup?.position.y ?? 0) * hScale * rScale;

          // Emit rhythmic white Frost Breath Puff when live Hokkaido temperature is <= 4°C (skip while warm in Onsen!)
          if (!soakEntry && !activeFestivalWeather && bkkW && bkkW.temp <= 4) {
            const lastB = lastCharBreathAt[c.id] ?? -10 + (idx % 7) * 0.27;
            if (elapsed - lastB >= 1.85) {
              lastCharBreathAt[c.id] = elapsed;
              const slot = frostBreathPool[breathCursor % frostBreathPool.length];
              breathCursor++;
              const facing = c.rootGroup.rotation.y;
              const fwdX = Math.cos(facing);
              const fwdZ = -Math.sin(facing);
              slot.active = true;
              slot.bornAt = elapsed;
              slot.duration = 0.85;
              slot.vx = fwdX * 0.012;
              slot.vz = fwdZ * 0.012;
              slot.sprite.position.set(
                c.rootGroup.position.x + fwdX * 0.46 * rScale,
                c.rootGroup.position.y + riderLift + 1.58 * hScale * rScale,
                c.rootGroup.position.z + fwdZ * 0.46 * rScale
              );
              slot.sprite.scale.set(0.24, 0.24, 1);
              slot.mat.opacity = 0.46;
              slot.sprite.visible = true;
            }
          }

          if (c.id === leaderIdRef.current) {
            crownMesh.position.set(
              c.rootGroup.position.x + 0.05,
              c.rootGroup.position.y + riderLift + c.bounceGroup.position.y * rScale + 2.85 * hScale * rScale + Math.sin(elapsed * 4) * 0.08,
              c.rootGroup.position.z
            );
            crownMesh.rotation.y = elapsed * 2.2;
          }

          if (c.id === loserIdRef.current && meshes.length > 1) {
            flameParticles.forEach((fp, fIdx) => {
              const t = (elapsed * fp.speed + fp.offset) % 1;
              fp.mesh.position.set(
                c.rootGroup.position.x - 0.7 - t * 1.4,
                c.rootGroup.position.y + 0.6 + t * 1.1,
                c.rootGroup.position.z + Math.sin(elapsed * 8 + fIdx) * 0.28
              );
              const s = (1 - t) * 1.1;
              fp.mesh.scale.set(s, s, s);
            });
          }

          const isClicked =
            clickedPlayerIdRef.current === c.id || actionTargetPlayerIdRef.current === c.id;
          const isMe = c.id === currentUserIdRef.current;
          const camDist = camera.position.distanceTo(c.rootGroup.position);
          const showFullTag = shouldShowFullPlayerTag({
            isOverviewMode,
            cameraDistance: camDist,
            isClicked,
            isCurrentUser: isMe,
          });
          if (!festivalSceneController?.isPlayerMovementLocked?.(c.id)) {
            tagLayout.submit({
              el: c.tagEl,
              worldX: c.rootGroup.position.x,
              worldY: c.rootGroup.position.y + riderLift + 3.15 * hScale * rScale,
              worldZ: c.rootGroup.position.z,
              category: isMe || isClicked ? 'me' : 'player',
              fullWidth: 162,
              compactWidth: 92,
              height: showFullTag ? 38 : 24,
              nearWalkerRadius: 12,
              forceExpanded: showFullTag,
              neverCull: isMe || isClicked,
            });
          }
        });

        if (!foundCurrentUserMesh) plumbobMesh.visible = false;
        if (!isFestivalWorldReplaced) {
          onsenController.update(delta, elapsed, soakingRipplesFrame);
        }

        const delivery = pendingDeliveryRef.current;
        if (delivery) {
          const dt = (now - delivery.startTime) / 1000;
          const targetChar = meshMap.get(delivery.targetId);
          if (dt < 2.4 && targetChar) {
            if (delivery.kind === 'cheer') {
              deliveryRiderGroup.visible = false;
              const tNorm = Math.min(1, dt / 1.1);
              const endPos = targetChar.rootGroup.localToWorld(new THREE.Vector3(-0.35, 0.25, -0.95));
              const startPos = endPos.clone().add(new THREE.Vector3(0, 1.2, -7.5));
              flowerThrowGroup.visible = true;
              flowerThrowGroup.position.lerpVectors(startPos, endPos, tNorm);
              flowerThrowGroup.position.y += Math.sin(tNorm * Math.PI) * 3.0;
              flowerThrowGroup.rotation.y = elapsed * 6;
            } else {
              flowerThrowGroup.visible = false;
              deliveryRiderGroup.visible = true;
              const dropPos = targetChar.rootGroup.localToWorld(new THREE.Vector3(-0.35, 0.0, 1.15));
              const edgePos = dropPos.clone().add(new THREE.Vector3(-9, 0, 5.5));
              if (dt < 1.1) {
                const tIn = dt / 1.1;
                deliveryRiderGroup.position.lerpVectors(edgePos, dropPos, tIn);
                deliveryRiderGroup.rotation.y = Math.atan2(-(dropPos.z - edgePos.z), dropPos.x - edgePos.x);
              } else {
                const tOut = Math.min(1, (dt - 1.1) / 1.1);
                const exitPos = dropPos.clone().add(new THREE.Vector3(10, 0, 5.5));
                deliveryRiderGroup.position.lerpVectors(dropPos, exitPos, tOut);
                deliveryRiderGroup.rotation.y = Math.atan2(-(exitPos.z - dropPos.z), exitPos.x - dropPos.x);
              }
            }
            if (dt >= 1.1 && !delivery.addedToPile) {
              delivery.addedToPile = true;
              if (delivery.kind === 'cheer') {
                const fi = Math.min(11, targetChar.cheerCount ?? 0);
                targetChar.cheerCount = (targetChar.cheerCount ?? 0) + 1;
                if (fi < 12) {
                  const fl = buildFireEmberPileMesh(fi);
                  fl.scale.setScalar(1.3);
                  const ring = Math.floor(fi / 4);
                  const angle = (fi % 4) * 0.65 - 0.95;
                  fl.position.set(
                    -0.35 + Math.cos(angle) * (0.62 + ring * 0.36),
                    0,
                    -1.0 - Math.sin(angle) * 0.32 - ring * 0.28
                  );
                  targetChar.rootGroup.add(fl);
                }
              } else {
                const di = Math.min(19, targetChar.temptCount ?? 0);
                targetChar.temptCount = (targetChar.temptCount ?? 0) + 1;
                if (di < 20) {
                  const fd = buildFoodPileMesh(di);
                  fd.scale.setScalar(1.45);
                  const layer = Math.floor(di / 4);
                  const slot = di % 4;
                  fd.position.set(
                    -0.35 + (slot - 1.5) * 0.36,
                    layer * 0.2,
                    0.95 + (slot % 2) * 0.32
                  );
                  targetChar.rootGroup.add(fd);
                }
              }
            }
          } else {
            flowerThrowGroup.visible = false;
            deliveryRiderGroup.visible = false;
            pendingDeliveryRef.current = null;
          }
        } else {
          flowerThrowGroup.visible = false;
          deliveryRiderGroup.visible = false;
        }

        // Shared Synchronized Arena Guard AI (ทุกคนเห็นพร้อมกันทั้งหมด: คนเดียววิ่งไล่ • หลายคนปาอาหารในจานใส่!)
        const ejectSpectatorOffTrack = (
          targetMesh: any,
          tInfo: ReturnType<typeof getNearestTrackInfo>,
          mode: 'fork' | 'food'
        ) => {
          const tan = trackCurve.getTangentAt(tInfo.t);
          const normal = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
          const sideSign =
            (targetMesh.rootGroup.position.x - tInfo.pt.x) * normal.x +
              (targetMesh.rootGroup.position.z - tInfo.pt.z) * normal.z >=
              0
              ? 1
              : -1;
          const ejected = tInfo.pt.clone().addScaledVector(normal, sideSign * (trackWidth / 2 + 2.5));
          const ejX = Number(ejected.x.toFixed(2));
          const ejZ = Number(ejected.z.toFixed(2));
          const ejRot = Number(targetMesh.rootGroup.rotation.y.toFixed(2));

          targetMesh.rootGroup.position.set(ejX, 0.2, ejZ);
          targetMesh.targetPos.set(ejX, 0.2, ejZ);
          savedSpectatorPosRef.current[targetMesh.id] = { x: ejX, y: 0.2, z: ejZ, rotY: ejRot };
          islandInterpolatorRef.current.recordMove(
            {
              userId: targetMesh.id,
              x: ejX,
              y: 0.2,
              z: ejZ,
              rotY: ejRot,
              isWalking: false,
            },
            now
          );

          if (targetMesh.id === activeWalkerId) {
            walkTargetRef.current = null;
            if (now - lastLocalEjectAtRef.current > 900) {
              lastLocalEjectAtRef.current = now;
              setShakeScreen(true);
              setTimeout(() => setShakeScreen(false), 450);
              if (mode === 'food') {
                showToast(
                  '🍖',
                  'โดนพี่ยามปาอาหารอัดกระเด็น!',
                  'แห่เข้าสนามพร้อมกันหลายคน พี่ยามเลยสาดหมูกรอบในจานไล่ซะเลย!'
                );
              } else {
                showToast('👮', 'โดนพี่ยามไล่ออกจากสนาม!', 'กรุณาข้ามลู่วิ่งตรงทางม้าลายเท่านั้นนะ!');
              }
            }
            broadcastRealtimeEvent('guard_eject', {
              userId: targetMesh.id,
              x: ejX,
              y: 0.2,
              z: ejZ,
              rotY: ejRot,
              mode,
            });
            broadcastRealtimeEvent('move', {
              d: encodeCompactIslandMove({
                userId: targetMesh.id,
                x: ejX,
                z: ejZ,
                vx: 0,
                vz: 0,
                rotY: ejRot,
                isWalking: false,
              }),
            });
          } else if (now - (remoteEjectSentAt[targetMesh.id] || 0) > 900) {
            remoteEjectSentAt[targetMesh.id] = now;
            broadcastRealtimeEvent('guard_eject', {
              userId: targetMesh.id,
              x: ejX,
              y: 0.2,
              z: ejZ,
              rotY: ejRot,
              mode,
            });
          }
        };

        const trespassers = isFestivalWorldReplaced
          ? []
          : meshes
              .filter((m) => m.isSpectator)
              .map((m) => ({ mesh: m, info: getNearestTrackInfo(m.rootGroup.position) }))
              .filter((item) => item.info.onTrack && !item.info.onCrosswalk)
              .sort((a, b) => a.mesh.id - b.mesh.id);

        const gPos = guardParts.rootGroup.position;
        if (walkingSpectatorIdRef.current === null) {
          fishingRigGroup.visible = false;
        }

        // เอฟเฟกต์ 3D ฉลองตกปลาตามระดับความแรร์ (Common / Uncommon / Rare / Legendary)
        const activeFishFx = isFestivalWorldReplaced ? null : fishingFxRef.current;
        if (isFestivalWorldReplaced) {
          fishingFxGroup.visible = false;
        }
        if (activeFishFx) {
          const fxAge = now - activeFishFx.startedAt;
          const p = Math.min(1, fxAge / activeFishFx.durationMs);
          if (p >= 1) {
            fishingFxRef.current = null;
            fishingFxGroup.visible = false;
          } else {
            fishingFxGroup.visible = true;
            fishingFxGroup.position.set(activeFishFx.bobberX, islandSeaLevelY + 0.07, activeFishFx.bobberZ);
            const rarity = activeFishFx.rarity;
            const beamHex = FISHING_RARITY_META[rarity].beamHex;

            // วงคลื่นน้ำกระจาย (มีทุกระดับ แต่ใหญ่และสีต่างกัน)
            catchRingMesh.visible = true;
            catchRingMat.color.setHex(rarity === 'common' ? 0xe0f2fe : beamHex);
            const ringScale =
              rarity === 'legendary'
                ? 1 + p * 7.5
                : rarity === 'rare'
                  ? 1 + p * 5.2
                  : rarity === 'uncommon'
                    ? 1 + p * 3.6
                    : 1 + p * 2.2;
            catchRingMesh.scale.setScalar(ringScale);
            catchRingMat.opacity = (1 - p) * 0.9;

            // เสาแสงพุ่งขึ้นฟ้าสำหรับ Rare, Legendary และ Fake-out แสงทองของพี่ยาม!
            if (rarity === 'rare' || rarity === 'legendary' || rarity === 'guard_troll') {
              catchBeamMesh.visible = true;
              // guard_troll แกล้งเป็นเสาแสงสีทองหลอกๆ ช่วงแรก แล้วสลับเป็นสีแดง-ทองตอนพี่ยามโผล่!
              const effectiveBeamHex =
                rarity === 'guard_troll'
                  ? p < 0.22
                    ? 0xfacc15
                    : Math.floor(elapsed * 12) % 2 === 0
                      ? 0xef4444
                      : 0xfacc15
                  : beamHex;
              catchBeamMat.color.setHex(effectiveBeamHex);
              const widthBoost = rarity === 'legendary' || rarity === 'guard_troll' ? 1.55 : 0.95;
              const fade = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
              catchBeamMesh.scale.set(
                widthBoost * (0.85 + Math.sin(elapsed * 14) * 0.12),
                rarity === 'legendary' || rarity === 'guard_troll' ? 1.35 : 0.9,
                widthBoost * (0.85 + Math.sin(elapsed * 14) * 0.12)
              );
              catchBeamMat.opacity = Math.max(0, fade * (rarity === 'legendary' ? 0.65 : 0.48));
              catchBeamMesh.rotation.y = elapsed * 2.4;
            } else {
              catchBeamMesh.visible = false;
            }

            // พี่ยาม 3D พุ่งขึ้นมาจากทะเลเกาะเบ็ดขึ้นมา!
            const isGuardPop =
              rarity === 'guard_troll' &&
              (activeFishFx.caughtId === 'guard_hooked' || activeFishFx.caughtId === 'guard_diver');
            if (isGuardPop && p >= 0.16) {
              seaGuardPopParts.rootGroup.visible = true;
              const popP = (p - 0.16) / 0.84;
              const riseY =
                popP < 0.2
                  ? -1.8 + (popP / 0.2) * 3.2
                  : popP < 0.82
                    ? 1.4 + Math.sin(elapsed * 10) * 0.16
                    : 1.4 - ((popP - 0.82) / 0.18) * 3.4;
              seaGuardPopParts.rootGroup.position.set(0, riseY, 0);
              seaGuardPopParts.rootGroup.rotation.y = elapsed * 2.8;
              seaGuardPopParts.armL.rotation.z = 1.1 + Math.sin(elapsed * 22) * 0.6;
              seaGuardPopParts.armR.rotation.z = -1.1 - Math.sin(elapsed * 22) * 0.6;
              seaGuardPopParts.legL.rotation.z = Math.sin(elapsed * 18) * 0.5;
              seaGuardPopParts.legR.rotation.z = -Math.sin(elapsed * 18) * 0.5;
              setCharacterExpression(seaGuardPopParts, 'angry');
            } else {
              seaGuardPopParts.rootGroup.visible = false;
            }

            // วงแหวนทองชั้นที่ 2 เฉพาะ Legendary และ guard_troll
            if (rarity === 'legendary' || rarity === 'guard_troll') {
              catchRing2Mesh.visible = true;
              const p2 = (p * 2.2) % 1;
              catchRing2Mesh.scale.setScalar(1 + p2 * 6.5);
              catchRing2Mat.opacity = (1 - p2) * 0.85;
            } else {
              catchRing2Mesh.visible = false;
            }
          }
        } else {
          fishingFxGroup.visible = false;
          seaGuardPopParts.rootGroup.visible = false;
        }

        const activePrank = guardPrankFxRef.current;

        if (activePrank && now - activePrank.startedAt < activePrank.durationMs) {
          const pNorm = (now - activePrank.startedAt) / activePrank.durationMs;
          const rx = activePrank.prank.reaction;
          setCharacterExpression(guardParts, rx === 'dance' ? 'normal' : 'angry');
          const nextKey = `prank-${activePrank.prank.id}-${activePrank.startedAt}`;
          if (guardBadgeEl && currentGuardBadgeKey !== nextKey) {
            currentGuardBadgeKey = nextKey;
            guardBadgeEl.className = 'player-tag-pill player-tag-pill--alert animate-bounce';
            guardBadgeEl.textContent = `${activePrank.prank.icon} ${activePrank.prank.guardSpeech}`;
          }

          // แสดงพรอพ 3D + ท่าทางเฉพาะของแต่ละวิธีแกล้งทั้ง 12 แบบ!
          guardPrankRig.update(activePrank.prank.id, pNorm, elapsed, gPos, guardPostPos, guardParts);
        } else {
          guardPrankRig.hideAll();
          if (activePrank) {
            guardPrankFxRef.current = null;
            guardParts.rootGroup.scale.set(1, 1, 1);
            guardParts.rootGroup.rotation.x = 0;
            guardParts.rootGroup.rotation.z = 0;
            gPos.y = guardPostPos.y;
          }
          if (trespassers.length >= 2) {
            // โหมดหลายคน: พี่ยามหยุดวิ่งไล่ แล้วหันไปหยิบอาหารในจานปาใส่รัวๆ จนกระเด็นออกจากสนามทุกคน!
            setCharacterExpression(guardParts, 'angry');
            const nextKey = `barrage-${trespassers.length}`;
            if (guardBadgeEl && currentGuardBadgeKey !== nextKey) {
              currentGuardBadgeKey = nextKey;
              guardBadgeEl.className = 'player-tag-pill player-tag-pill--alert';
              guardBadgeEl.textContent = `🍖 พี่ยามปาอาหาร (${trespassers.length})`;
            }

            if (
              activeWalkerId !== null &&
              trespassers.some((t) => t.mesh.id === activeWalkerId) &&
              now - lastGuardWarnAt > 2500
            ) {
              lastGuardWarnAt = now;
              showToast('🍖', 'พี่ยามหยิบของกินขึ้นปาแล้ว!', 'ลงสนามพร้อมกันหลายคนระวังหมูกรอบบินอัดหน้านะ!');
            }

            // หันหน้าเล็งไปทางจุดกึ่งกลางของกลุ่มผู้บุกรุก พร้อมท่าควักของกินจากจานขว้างรัวๆ
            let avgX = 0;
            let avgZ = 0;
            trespassers.forEach((tr) => {
              avgX += tr.mesh.rootGroup.position.x;
              avgZ += tr.mesh.rootGroup.position.z;
            });
            avgX /= trespassers.length;
            avgZ /= trespassers.length;

            guardParts.rootGroup.rotation.y = Math.atan2(-(avgZ - gPos.z), avgX - gPos.x);
            guardParts.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 16)) * 0.16;
            guardParts.legL.rotation.z = Math.sin(elapsed * 16) * 0.22;
            guardParts.legR.rotation.z = -Math.sin(elapsed * 16) * 0.22;
            guardParts.armL.rotation.z = 0.38 + Math.sin(elapsed * 10) * 0.12;
            guardParts.armR.rotation.z = 0.65 + Math.sin(elapsed * 22) * 0.85;

            // ปล่อยกระสุนอาหารจากจานในมือพุ่งโค้งเข้าใส่ผู้บุกรุกทุกคนเป็นชุดๆ
            if (now - lastFoodVolleyAt > 290) {
              lastFoodVolleyAt = now;
              trespassers.forEach((tr) => {
                const alreadyFlying = guardProjectiles.some(
                  (p) => p.active && p.targetUserId === tr.mesh.id
                );
                if (alreadyFlying) return;
                const slotProj = guardProjectiles.find((p) => !p.active);
                if (!slotProj) return;
                slotProj.active = true;
                slotProj.targetUserId = tr.mesh.id;
                slotProj.startPos.set(gPos.x, gPos.y + 1.95, gPos.z);
                slotProj.launchedAt = now;
                const dist = Math.hypot(
                  tr.mesh.rootGroup.position.x - gPos.x,
                  tr.mesh.rootGroup.position.z - gPos.z
                );
                slotProj.durationMs = Math.max(280, Math.min(560, dist * 34));
                slotProj.mesh.position.copy(slotProj.startPos);
                slotProj.mesh.visible = true;
              });
            }
          } else if (trespassers.length === 1) {
            // โหมดคนเดียว: ทุกคนในห้องเห็นพี่ยามวิ่งหน้าตั้งถือส้อมเงินไล่กวดผู้บุกรุก!
            const single = trespassers[0];
            setCharacterExpression(guardParts, 'angry');
            const nextKey = `chase-${single.mesh.id}`;
            if (guardBadgeEl && currentGuardBadgeKey !== nextKey) {
              currentGuardBadgeKey = nextKey;
              guardBadgeEl.className = 'player-tag-pill player-tag-pill--alert';
              guardBadgeEl.textContent = `🚨 ไล่ ${single.mesh.player.name}!`;
            }

            if (single.mesh.id === activeWalkerId && now - lastGuardWarnAt > 2500) {
              lastGuardWarnAt = now;
              showToast('🚨', 'พี่ยามเป่านกหวีด!', 'ห้ามเดินลงลู่วิ่ง! ให้ไปข้ามตรงทางม้าลายกลางสนาม!');
            }

            const toWalkerX = single.mesh.rootGroup.position.x - gPos.x;
            const toWalkerZ = single.mesh.rootGroup.position.z - gPos.z;
            const distToWalker = Math.hypot(toWalkerX, toWalkerZ);

            if (distToWalker > 1.72) {
              const gSpeed = 0.25;
              gPos.x += (toWalkerX / distToWalker) * gSpeed;
              gPos.z += (toWalkerZ / distToWalker) * gSpeed;
              guardParts.rootGroup.rotation.y = Math.atan2(-toWalkerZ, toWalkerX);
              guardParts.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 14)) * 0.24;
              guardParts.legL.rotation.z = Math.sin(elapsed * 14) * 0.72;
              guardParts.legR.rotation.z = -Math.sin(elapsed * 14) * 0.72;
              guardParts.armR.rotation.z = 0.52 + Math.sin(elapsed * 18) * 0.55;
              guardParts.armL.rotation.z = -Math.sin(elapsed * 14) * 0.22;
            } else {
              ejectSpectatorOffTrack(single.mesh, single.info, 'fork');
            }
          } else if (
            Date.now() < roadRageGuardChaseUntilRef.current &&
            isRoadRageVehicleActive(roadRageStateRef.current)
          ) {
            // 🚗🚨 พี่ยามวิ่งถือส้อมไล่รถซิ่งหัวร้อนหลังมีชาวเกาะกดฟ้อง หรือโดนเฮียซิ่งบีบแตรกวน!
            setCharacterExpression(guardParts, 'angry');
            const nextKey = 'chase-road-rage';
            if (guardBadgeEl && currentGuardBadgeKey !== nextKey) {
              currentGuardBadgeKey = nextKey;
              guardBadgeEl.className = 'player-tag-pill player-tag-pill--alert';
              guardBadgeEl.textContent = '🚨 ไล่รถซิ่งหัวร้อน!';
            }
            const vehPos = roadRageVehicleController.getWorldPosition();
            const toVehX = vehPos.x - gPos.x;
            const toVehZ = vehPos.z - gPos.z;
            const distToVeh = Math.hypot(toVehX, toVehZ);
            if (distToVeh > 2.6) {
              const gSpeed = 0.24;
              gPos.x += (toVehX / distToVeh) * gSpeed;
              gPos.z += (toVehZ / distToVeh) * gSpeed;
              guardParts.rootGroup.rotation.y = Math.atan2(-toVehZ, toVehX);
              guardParts.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 15)) * 0.25;
              guardParts.legL.rotation.z = Math.sin(elapsed * 15) * 0.72;
              guardParts.legR.rotation.z = -Math.sin(elapsed * 15) * 0.72;
              guardParts.armR.rotation.z = 0.62 + Math.sin(elapsed * 19) * 0.55;
              guardParts.armL.rotation.z = -Math.sin(elapsed * 15) * 0.24;
            } else {
              guardParts.rootGroup.rotation.y = Math.atan2(-toVehZ, toVehX);
              guardParts.armR.rotation.z = 0.8 + Math.sin(elapsed * 20) * 0.45;
            }
          } else {
            // ค่อยๆ สงบลงตามเวลา แต่ถ้าเกรี้ยวกราดหนัก (>= 5) จะพาลขว้างอาหารใส่คนรอบข้างแม้ไม่ได้ข้ามสนาม!
            guardRageRef.current = Math.max(0, guardRageRef.current - 0.0012);
            const isFurious = guardRageRef.current >= 5;

            setCharacterExpression(guardParts, isFurious ? 'angry' : 'normal');
            const nextIdleKey = isFurious ? 'furious' : 'idle';
            if (guardBadgeEl && currentGuardBadgeKey !== nextIdleKey) {
              currentGuardBadgeKey = nextIdleKey;
              if (isFurious) {
                guardBadgeEl.className = 'player-tag-pill player-tag-pill--alert';
                guardBadgeEl.textContent = '🤬 พี่ยามเกรี้ยวกราด!';
              } else {
                guardBadgeEl.className = 'player-tag-pill';
                guardBadgeEl.innerHTML = '🍴 พี่ยาม<span class="tag-detail"> • คุมลู่วิ่ง</span>';
              }
            }

            if (isFurious) {
              const throwInterval = guardRageRef.current >= 8 ? 15000 : 16000;
              if (now - guardLastRageThrowRef.current > throwInterval) {
                const nearbyTargets = meshes.filter(
                  (m) => m.rootGroup.position.distanceTo(gPos) < 18
                );
                if (nearbyTargets.length > 0) {
                  const victim = nearbyTargets[Math.floor(Math.random() * nearbyTargets.length)];
                  const slotProj = guardProjectiles.find((p) => !p.active);
                  if (slotProj) {
                    guardLastRageThrowRef.current = now;
                    slotProj.active = true;
                    slotProj.targetUserId = victim.id;
                    slotProj.launchedAt = now;
                    slotProj.durationMs = 780;
                    slotProj.startPos.set(gPos.x, gPos.y + 1.55, gPos.z);
                    slotProj.mesh.position.copy(slotProj.startPos);
                    slotProj.mesh.visible = true;
                    guardParts.rootGroup.rotation.y = Math.atan2(
                      -(victim.rootGroup.position.z - gPos.z),
                      victim.rootGroup.position.x - gPos.x
                    );
                  }
                }
              }
            }

            const backX = guardPostPos.x - gPos.x;
            const backZ = guardPostPos.z - gPos.z;
            const backDist = Math.hypot(backX, backZ);
            if (backDist > 0.2) {
              gPos.x += (backX / backDist) * 0.12;
              gPos.z += (backZ / backDist) * 0.12;
              guardParts.rootGroup.rotation.y = Math.atan2(-backZ, backX);
              guardParts.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 8)) * 0.15;
              guardParts.legL.rotation.z = Math.sin(elapsed * 8) * 0.5;
              guardParts.legR.rotation.z = -Math.sin(elapsed * 8) * 0.5;
              guardParts.armR.rotation.z = 0;
              guardParts.armL.rotation.z = 0;
            } else {
              guardParts.bounceGroup.position.y = Math.abs(Math.sin(elapsed * 2.2)) * 0.03;
              guardParts.legL.rotation.z = 0;
              guardParts.legR.rotation.z = 0;
              guardParts.armR.rotation.z = Math.max(0, Math.sin(elapsed * 1.8)) * 0.26;
              guardParts.armL.rotation.z = 0;
              guardParts.rootGroup.rotation.y = guardIdleRotY + Math.sin(elapsed * 0.9) * 0.12;
            }
          }
        }

        // อัปเดตวิถีโค้งของอาหารที่พี่ยามปาออกไปทุกเฟรม (ทุกคนในสนามเห็นอาหารลอยไปชนเป้าหมายพร้อมกัน!)
        guardProjectiles.forEach((proj) => {
          if (!proj.active) return;
          const targetMesh = meshMap.get(proj.targetUserId);
          if (!targetMesh) {
            proj.active = false;
            proj.mesh.visible = false;
            return;
          }
          const p = Math.min(1, (now - proj.launchedAt) / proj.durationMs);
          const tx = targetMesh.rootGroup.position.x;
          const ty = targetMesh.rootGroup.position.y + 1.35;
          const tz = targetMesh.rootGroup.position.z;
          const arcH = Math.sin(p * Math.PI) * 2.25;

          proj.mesh.position.set(
            proj.startPos.x + (tx - proj.startPos.x) * p,
            proj.startPos.y + (ty - proj.startPos.y) * p + arcH,
            proj.startPos.z + (tz - proj.startPos.z) * p
          );
          proj.mesh.rotation.x += 0.32;
          proj.mesh.rotation.y += 0.24;
          proj.mesh.rotation.z += 0.28;

          if (p >= 1) {
            proj.active = false;
            proj.mesh.visible = false;
            const hitInfo = getNearestTrackInfo(targetMesh.rootGroup.position);
            if (hitInfo.onTrack && !hitInfo.onCrosswalk) {
              ejectSpectatorOffTrack(targetMesh, hitInfo, 'food');
            } else if (targetMesh.id === activeWalkerId) {
              setShakeScreen(true);
              setTimeout(() => setShakeScreen(false), 380);
              showToast(
                '🍖',
                'โดนพี่ยามพาลขว้างหมูกรอบใส่!',
                'พี่ยามกำลังเกรี้ยวกราดจัด ใครเดินผ่านแถวนี้โดนลูกหลงหมด!'
              );
            }
          }
        });

        trackMarkers.forEach((tm, tmIdx) => {
          animateTrackMarkerMesh(tm.parts, elapsed, tmIdx);
          tagLayout.submit({
            el: tm.tagEl,
            worldX: tm.pos.x,
            worldY: tm.pos.y + 2.65,
            worldZ: tm.pos.z,
            category: 'marker',
            fullWidth: 138,
            compactWidth: 92,
            height: 24,
            nearWalkerRadius: 11,
          });
        });

        if (isFestivalWorldReplaced) {
          stepChaserTokens.forEach((tk) => {
            tk.group.visible = false;
            tagLayout.hideTag(tk.tagEl);
          });
          tagLayout.hideTag(finishersPodiumTagEl);
          tagLayout.hideTag(guardTagEl);
          tagLayout.hideTag(cafeTagEl);
          if (foodMarketTagEl) tagLayout.hideTag(foodMarketTagEl);
          if (onsenTagEl) tagLayout.hideTag(onsenTagEl);
          if (lighthouseTagEl) tagLayout.hideTag(lighthouseTagEl);
          if (fountainTagEl) tagLayout.hideTag(fountainTagEl);
          tagLayout.hideTag(stepTrackBannerTagEl);
          tagLayout.hideTag(questBoardTagEl);
        } else {
        stepChaserTokens.forEach((tk, tkIdx) => {
          tk.ringMat.opacity = 0.6 + Math.sin(elapsed * 3.8 + tkIdx) * 0.24;
          if (tk.petParts) {
            tk.petParts.mixer?.update(delta * 1.25);
            tk.petParts.petGroup.position.y = Math.abs(Math.sin(elapsed * 9.2 + tkIdx * 1.3)) * 0.17;
            tk.petParts.petGroup.rotation.z = Math.sin(elapsed * 9.2 + tkIdx * 1.3) * 0.06;
            if (tk.petParts.tailMesh) {
              tk.petParts.tailMesh.rotation.x = Math.sin(elapsed * 14 + tkIdx) * 0.45;
            }
            tk.petParts.animateFx?.(elapsed, tkIdx);
          } else if (tk.markerParts) {
            animateTrackMarkerMesh(tk.markerParts, elapsed, tkIdx + 20);
          }
          const tagHeight = tk.petParts ? 2.15 : 2.85;
          tagLayout.submit({
            el: tk.tagEl,
            worldX: tk.pos.x,
            worldY: tk.pos.y + tagHeight,
            worldZ: tk.pos.z,
            category: 'top7',
            fullWidth: 148,
            compactWidth: 96,
            height: 24,
            nearWalkerRadius: 12,
          });
        });

        tagLayout.submit({
          el: finishersPodiumTagEl,
          worldX: finishersPodiumPos.x,
          worldY: finishersPodiumPos.y + 3.6,
          worldZ: finishersPodiumPos.z,
          category: 'landmark',
          fullWidth: 162,
          compactWidth: 98,
          height: 26,
          nearWalkerRadius: 11,
        });

        tagLayout.submit({
          el: guardTagEl,
          worldX: guardParts.rootGroup.position.x,
          worldY: guardParts.rootGroup.position.y + 3.45,
          worldZ: guardParts.rootGroup.position.z,
          category: 'landmark',
          fullWidth: 168,
          compactWidth: 88,
          height: 26,
          nearWalkerRadius: 11,
          forceExpanded: Boolean(activePrank || trespassers.length > 0 || guardRageRef.current >= 5),
        });

        tagLayout.submit({
          el: cafeTagEl,
          worldX: cafePos.x,
          worldY: cafePos.y + 9.4,
          worldZ: cafePos.z,
          category: 'landmark',
          fullWidth: 168,
          compactWidth: 100,
          height: 26,
          nearWalkerRadius: 14,
        });

        if (foodMarketTagEl) {
          tagLayout.submit({
            el: foodMarketTagEl,
            worldX: foodZoneCenter.x + activeMarketMeta.tagWorldOffset.x,
            worldY: activeMarketMeta.tagWorldOffset.y,
            worldZ: foodZoneCenter.z + activeMarketMeta.tagWorldOffset.z,
            category: 'landmark',
            fullWidth: 212,
            compactWidth: 128,
            height: 26,
            nearWalkerRadius: 20,
          });
        }
        if (onsenTagEl) {
          tagLayout.submit({
            el: onsenTagEl,
            worldX: onsenCenter.x,
            worldY: 6.6,
            worldZ: onsenCenter.z,
            category: 'landmark',
            fullWidth: 168,
            compactWidth: 96,
            height: 26,
            nearWalkerRadius: 16,
          });
        }
        if (lighthousePos && lighthouseTagEl) {
          tagLayout.submit({
            el: lighthouseTagEl,
            worldX: lighthousePos.x,
            worldY: 22.6,
            worldZ: lighthousePos.z,
            category: 'landmark',
            fullWidth: 174,
            compactWidth: 98,
            height: 26,
            nearWalkerRadius: 18,
          });
        }

        fortuneBoothController.update({
          elapsed,
          camera,
          viewportWidth: cachedVw,
          viewportHeight: cachedVh,
          minVisibleY: minTagY,
          tagLayout,
        });

        winterFountainRig.animate(elapsed);
        if (fountainPos && fountainTagEl) {
          tagLayout.submit({
            el: fountainTagEl,
            worldX: fountainPos.x,
            worldY: fountainPos.y + 7.2,
            worldZ: fountainPos.z,
            category: 'landmark',
            fullWidth: 160,
            compactWidth: 96,
            height: 26,
            nearWalkerRadius: 14,
          });
        }

        const activeVillageWalker =
          walkingSpectatorIdRef.current !== null
            ? meshMap.get(walkingSpectatorIdRef.current)?.rootGroup.position ?? null
            : null;
        const nearHouseHit = villageController.update(
          elapsed,
          camera,
          cachedVw,
          cachedVh,
          activeVillageWalker,
          currentUserIdRef.current,
          minTagY,
          tagLayout
        );
        const nextNearHouseKey = nearHouseHit
          ? nearHouseHit.kind === 'owned'
            ? `owned:${nearHouseHit.plotIndex}:${nearHouseHit.house.userId}:${nearHouseHit.isOwner ? 1 : 0}`
            : `vacant:${nearHouseHit.plotIndex}:${nearHouseHit.vacantKind}`
          : '';
        if (nextNearHouseKey !== nearbyHouseKeyRef.current) {
          nearbyHouseKeyRef.current = nextNearHouseKey;
          setNearbyHouse(
            nearHouseHit
              ? nearHouseHit.kind === 'owned'
                ? {
                  kind: 'owned',
                  plotIndex: nearHouseHit.plotIndex,
                  house: nearHouseHit.house,
                  isOwner: nearHouseHit.isOwner,
                }
                : {
                  kind: 'vacant',
                  plotIndex: nearHouseHit.plotIndex,
                  vacantKind: nearHouseHit.vacantKind,
                }
              : null
          );
        }

        tagLayout.submit({
          el: stepTrackBannerTagEl,
          worldX: trackCenterX,
          worldY: 1.35,
          worldZ: sideTrackZ - trackWidth / 2 - 0.65,
          category: 'top7',
          fullWidth: 164,
          compactWidth: 98,
          height: 24,
          nearWalkerRadius: 12,
        });

        const gameZoneWalkerId = walkingSpectatorIdRef.current;
        const rawGameZoneWalker = gameZoneWalkerId !== null ? meshMap.get(gameZoneWalkerId) : null;
        const gameZoneWalkerMesh = rawGameZoneWalker?.isSpectator ? rawGameZoneWalker : null;
        gameZonesController.updateAll(
          {
            elapsed,
            delta,
            camera,
            viewportWidth: cachedVw,
            viewportHeight: cachedVh,
            minVisibleY: minTagY,
            tagLayout,
          },
          gameZoneWalkerMesh ? gameZoneWalkerMesh.rootGroup.position : null,
          setGameZoneProximityRef.current
        );

        tagLayout.submit({
          el: questBoardTagEl,
          worldX: questBoardPos.x,
          worldY: questBoardPos.y + 7.1,
          worldZ: questBoardPos.z,
          category: 'landmark',
          fullWidth: 164,
          compactWidth: 88,
          height: 26,
          nearWalkerRadius: 14,
        });
        }

        // Update Phat's 24-Hour Special Chaotic Chonky Calico Cat (2.5D animated cutout + 60 FPS AI)
        {
          const activeCatOwnerId = specialCatActiveOwnerIdRef.current;
          const ownerMesh = activeCatOwnerId !== null ? meshMap.get(activeCatOwnerId) ?? null : null;
          const catPeers: Array<{ id: number; name: string; position: THREE.Vector3 }> = [];
          if (ownerMesh) {
            for (let mi = 0; mi < meshes.length; mi++) {
              const other = meshes[mi];
              if (other.id !== ownerMesh.id) {
                catPeers.push({
                  id: other.id,
                  name: other.player.name,
                  position: other.rootGroup.position,
                });
              }
            }
          }
          const ownerPos = ownerMesh ? ownerMesh.rootGroup.position : null;
          const ownerTrackInfo = ownerPos ? getNearestTrackInfo(ownerPos) : null;
          phatzeCatController.update({
            delta,
            elapsed,
            nowWallMs: Date.now(),
            active: Boolean(ownerMesh),
            ownerPos,
            ownerIsSoakingOnsen: Boolean(
              !isFestivalWorldReplaced && ownerMesh && onsenSoakersRef.current.has(ownerMesh.id)
            ),
            ownerIsOnTrack: isFestivalWorldReplaced ? false : Boolean(ownerTrackInfo?.onTrack),
            peers: catPeers,
            guardPos: isFestivalWorldReplaced ? null : guardParts.rootGroup.position,
            lunchCoins: isFestivalWorldReplaced ? [] : lunchCoinsRef.current,
            sabotageEnabled: specialCatStateRef.current.sabotageMode !== 'off',
            camera,
            cameraMode: cameraController.getMode(),
            tagLayout,
            sampleGroundY: sampleActiveGroundY,
            walkBoundsOverride: isFestivalWorldReplaced ? getActiveWalkBounds() : null,
            ignoreTrackRect: isFestivalWorldReplaced,
            onGuardProvokeHit: () => {
              triggerFreeCatGuardPrankRef.current();
            },
          });
          specialCatCoinsController.update(
            elapsed,
            Date.now(),
            walkerMesh ? walkerMesh.rootGroup.position : null,
            (coin) => claimSpecialCatCoinRef.current(coin)
          );
        }

        // Update Special Road-Rage Vehicle ("เฮียซิ่งหัวร้อน" — Chauffeur Special Mount)
        {
          const nowWallMs = Date.now();
          const vehicleLive = isRoadRageVehicleActive(roadRageStateRef.current);
          const vOwnerId = roadRageActiveOwnerIdRef.current;
          const vOwnerMesh = vOwnerId !== null ? meshMap.get(vOwnerId) ?? null : null;
          const vehiclePeers: Array<{ id: number; name: string; position: THREE.Vector3 }> = [];
          for (let mi = 0; mi < meshes.length; mi++) {
            const other = meshes[mi];
            if (other.id !== vOwnerId) {
              vehiclePeers.push({
                id: other.id,
                name: other.player.name,
                position: other.rootGroup.position,
              });
            }
          }
          const isLocalVehicleOwner = Boolean(
            vOwnerId !== null &&
              (walkingSpectatorIdRef.current === vOwnerId || currentUserIdRef.current === vOwnerId)
          );
          const isRemoteVehicleOwnerOnline = Boolean(
            vOwnerId !== null &&
              !isLocalVehicleOwner &&
              nowWallMs - (remoteLiveEventAtRef.current[vOwnerId] ?? 0) < 60_000
          );
          const ownerSeatBlocked = Boolean(
            vOwnerMesh &&
              ((!isFestivalWorldReplaced && onsenSoakersRef.current.has(vOwnerMesh.id)) ||
                festivalSceneController?.isPlayerMovementLocked?.(vOwnerMesh.id))
          );
          const catDbg = phatzeCatController.getDebugState();

          roadRageVehicleController.update({
            delta,
            elapsed,
            nowWallMs,
            active: vehicleLive,
            ownerUserId: vOwnerMesh ? vOwnerMesh.id : null,
            ownerName: vOwnerMesh ? vOwnerMesh.player.name : null,
            ownerPos: vOwnerMesh ? vOwnerMesh.rootGroup.position : null,
            ownerRotY: vOwnerMesh ? vOwnerMesh.rootGroup.rotation.y : 0,
            isLocalOwnerClient: isLocalVehicleOwner,
            isRemoteOwnerOnline: isRemoteVehicleOwnerOnline,
            ownerSeatBlocked,
            localSteerDir: isLocalVehicleOwner ? roadRageLocalSteerRef.current : null,
            peers: vehiclePeers,
            calicoCatPos: catDbg.active && catDbg.isVisible ? phatzeCatController.getWorldPosition() : null,
            guardPos: isFestivalWorldReplaced ? null : guardParts.rootGroup.position,
            walkBounds: getActiveWalkBounds(),
            obstacles: getActiveObstacles(),
            camera,
            tagLayout,
            sampleGroundY: sampleActiveGroundY,
            onVictimProvoked: (ev) => {
              const localViewerId = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
              if (localViewerId !== null && ev.victimId === localViewerId && !isAnyGameOpenRef.current) {
                setRoadRageCounterPrompt({
                  driverName: ev.driverName,
                  insultLine: ev.line,
                  expiresAtMs: nowWallMs + ROAD_RAGE_COUNTER_HUD_TTL_MS,
                  nonce: nowWallMs,
                });
              }
            },
            onGuardProvoked: () => {
              roadRageGuardChaseUntilRef.current = nowWallMs + 6_500;
              guardRageRef.current = Math.min(10, guardRageRef.current + 1.5);
              playGuardWhistleSfx();
            },
          });

          // Seat the Target Player cleanly inside the open passenger spot with ZERO 1-frame lag!
          const activeRiderId =
            vOwnerMesh && roadRageVehicleController.isControllingPassenger(vOwnerMesh.id)
              ? vOwnerMesh.id
              : null;

          // Dismount cleanup: immediately drop previous rider's Y back to ground so they NEVER
          // float in mid-air when switching target, disabling vehicle, roaming solo, or vanishing!
          const prevRiderId = prevRoadRageRiderIdRef.current;
          if (prevRiderId !== null && prevRiderId !== activeRiderId) {
            const prevMesh = meshMap.get(prevRiderId);
            if (prevMesh && !onsenSoakersRef.current.has(prevRiderId)) {
              const groundY = sampleActiveGroundY(
                prevMesh.rootGroup.position.x,
                prevMesh.rootGroup.position.z
              );
              prevMesh.rootGroup.position.y = groundY;
              prevMesh.targetPos.y = groundY;
            }
          }
          prevRoadRageRiderIdRef.current = activeRiderId;

          if (vOwnerMesh && activeRiderId === vOwnerMesh.id) {
            const seatPose = roadRageVehicleController.getPassengerSeatWorldPose();
            if (seatPose) {
              const prevX = vOwnerMesh.rootGroup.position.x;
              const prevZ = vOwnerMesh.rootGroup.position.z;
              vOwnerMesh.rootGroup.position.set(seatPose.x, seatPose.y, seatPose.z);
              vOwnerMesh.targetPos.set(seatPose.x, seatPose.y, seatPose.z);
              vOwnerMesh.rootGroup.rotation.y = seatPose.rotY;
              vOwnerMesh.bounceGroup.position.set(0, 0, 0);
              vOwnerMesh.bounceGroup.rotation.set(0, 0, 0);
              if (vOwnerMesh.charParts?.groundPropGroup) {
                vOwnerMesh.charParts.groundPropGroup.visible = false;
              }

              const moveStepDx = seatPose.x - prevX;
              const moveStepDz = seatPose.z - prevZ;
              const movedDist = Math.hypot(moveStepDx, moveStepDz);
              const isCarMoving = movedDist > 0.015;

              const hSc = vOwnerMesh.charParts?.formHeightScale ?? 1;
              const rSc = vOwnerMesh.rankScale ?? 1;
              const rLift = (vOwnerMesh.charParts?.riderGroup?.position.y ?? 0) * hSc * rSc;
              if (vOwnerMesh.id === liveCurrentUserId) {
                plumbobMesh.position.set(
                  seatPose.x,
                  seatPose.y + rLift + 3.55 * hSc * rSc + Math.sin(elapsed * 3.5) * 0.14,
                  seatPose.z
                );
              }
              if (vOwnerMesh.id === leaderIdRef.current) {
                crownMesh.position.set(
                  seatPose.x + 0.05,
                  seatPose.y + rLift + 2.85 * hSc * rSc + Math.sin(elapsed * 4) * 0.08,
                  seatPose.z
                );
              }
              if (vOwnerMesh.id === loserIdRef.current && meshes.length > 1) {
                flameParticles.forEach((fp, fIdx) => {
                  const t = (elapsed * fp.speed + fp.offset) % 1;
                  fp.mesh.position.set(
                    seatPose.x - 0.7 - t * 1.4,
                    seatPose.y + 0.6 + t * 1.1,
                    seatPose.z + Math.sin(elapsed * 8 + fIdx) * 0.28
                  );
                });
              }
              if (vOwnerMesh.tagEl) {
                const isMeRider = vOwnerMesh.id === liveCurrentUserId;
                const hasRiderSpeech = Boolean(
                  vOwnerMesh.speechBubbleEl &&
                    !vOwnerMesh.speechBubbleEl.classList.contains('hidden')
                );
                tagLayout.submit({
                  el: vOwnerMesh.tagEl,
                  worldX: seatPose.x,
                  worldY: seatPose.y + rLift + 2.65 * hSc * rSc,
                  worldZ: seatPose.z,
                  category: 'player',
                  fullWidth: hasRiderSpeech ? 170 : 122,
                  compactWidth: 96,
                  height: hasRiderSpeech ? 44 : 26,
                  nearWalkerRadius: 18,
                  forceExpanded: isMeRider || hasRiderSpeech,
                  neverCull: isMeRider,
                });
              }

              // Broadcast live passenger position when THIS client is the vehicle's passenger!
              if (isLocalVehicleOwner) {
                if (isCarMoving && activeCamMode === 'follow') {
                  cameraController.notifyTargetMoving(
                    moveStepDx / movedDist,
                    moveStepDz / movedDist,
                    delta
                  );
                }
                savedSpectatorPosRef.current[vOwnerMesh.id] = {
                  x: seatPose.x,
                  y: seatPose.y,
                  z: seatPose.z,
                  rotY: seatPose.rotY,
                };
                if (isCarMoving) {
                  spectatorPosDirtyRef.current = true;
                  if (spectatorPosSaveTimerRef.current) {
                    clearTimeout(spectatorPosSaveTimerRef.current);
                    spectatorPosSaveTimerRef.current = null;
                  }
                } else if (
                  wasRoadRageCarMovingRef.current &&
                  spectatorPosDirtyRef.current &&
                  !spectatorPosSaveTimerRef.current
                ) {
                  spectatorPosSaveTimerRef.current = setTimeout(() => {
                    flushSavedSpectatorPositions();
                  }, 2500);
                }
                if (arenaSyncRef.current) {
                  if (isCarMoving && now - lastMoveBroadcastAtRef.current >= 120) {
                    lastMoveBroadcastAtRef.current = now;
                    const compactMove = encodeCompactIslandMove({
                      userId: vOwnerMesh.id,
                      x: seatPose.x,
                      z: seatPose.z,
                      vx: moveStepDx / Math.max(delta, 0.016),
                      vz: moveStepDz / Math.max(delta, 0.016),
                      rotY: seatPose.rotY,
                      isWalking: true,
                    });
                    broadcastRealtimeEvent('move', { d: compactMove });
                  } else if (!isCarMoving && wasRoadRageCarMovingRef.current) {
                    lastMoveBroadcastAtRef.current = now;
                    const compactStop = encodeCompactIslandMove({
                      userId: vOwnerMesh.id,
                      x: seatPose.x,
                      z: seatPose.z,
                      vx: 0,
                      vz: 0,
                      rotY: seatPose.rotY,
                      isWalking: false,
                    });
                    broadcastRealtimeEvent('move', { d: compactStop });
                  }
                }
                wasRoadRageCarMovingRef.current = isCarMoving;
              }
            }
          }
        }

        if (festivalSceneController) {
          festivalAvatarsMap.clear();
          for (let mi = 0; mi < meshes.length; mi++) {
            const m = meshes[mi];
            festivalAvatarsMap.set(m.id, {
              id: m.id,
              name: m.player.name,
              emoji: m.player.emoji,
              rootGroup: m.rootGroup,
              targetPos: m.targetPos,
              bounceGroup: m.bounceGroup,
              armR: m.armR,
              groundPropGroup: m.charParts?.groundPropGroup ?? null,
              isChibiAnimalGlb: m.isChibiAnimalGlb,
              rpgBones: m.rpgBones,
            });
          }
          const localUid = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
          const localAv = localUid !== null ? meshMap.get(localUid) : null;
          festivalSceneController.update({
            elapsed,
            delta,
            nowPerfMs: now,
            nowWallMs: Date.now(),
            serverNowMs: festival.getServerNowMs(),
            isVisible: festival.isWorldActiveRef.current && festival.phaseRef.current !== 'ended',
            viewerUserId: currentUserIdRef.current,
            localUserId: localUid,
            localPlayerPos: localAv
              ? {
                  x: localAv.rootGroup.position.x,
                  y: localAv.rootGroup.position.y,
                  z: localAv.rootGroup.position.z,
                }
              : null,
            avatars: festivalAvatarsMap,
            adminControl: festival.adminControlRef.current,
            isSkyGaze: festivalSkyGazeRef.current,
            items: festival.itemsRef.current,
            itemsSig: festival.itemsSigRef.current,
            focusedItemId: festival.focusedItemIdRef.current,
            focusedUntilPerfMs: festival.focusedUntilPerfMsRef.current,
            camera,
            viewportWidth: cachedVw,
            viewportHeight: cachedVh,
            minVisibleY: minTagY,
          });

          // Re-sync Plumbob, Crown, Loser Flames & Player Name Tags for seated festival avatars
          // (e.g., 6-seat swinging Cloud Swing) so attachments have ZERO 1-frame lag!
          for (let mi = 0; mi < meshes.length; mi++) {
            const c = meshes[mi];
            if (!festivalSceneController.isPlayerMovementLocked?.(c.id)) continue;
            const hSc = c.charParts?.formHeightScale ?? 1;
            const rSc = c.rankScale ?? 1;
            const rLift = (c.charParts?.riderGroup?.position.y ?? 0) * hSc * rSc;
            if (c.id === liveCurrentUserId) {
              plumbobMesh.position.set(
                c.rootGroup.position.x,
                c.rootGroup.position.y + rLift + 3.55 * hSc * rSc + Math.sin(elapsed * 3.5) * 0.14,
                c.rootGroup.position.z
              );
            }
            if (c.id === leaderIdRef.current) {
              crownMesh.position.set(
                c.rootGroup.position.x + 0.05,
                c.rootGroup.position.y + rLift + 2.85 * hSc * rSc + Math.sin(elapsed * 4) * 0.08,
                c.rootGroup.position.z
              );
            }
            if (c.id === loserIdRef.current && meshes.length > 1) {
              flameParticles.forEach((fp, fIdx) => {
                const t = (elapsed * fp.speed + fp.offset) % 1;
                fp.mesh.position.set(
                  c.rootGroup.position.x - 0.7 - t * 1.4,
                  c.rootGroup.position.y + 0.6 + t * 1.1,
                  c.rootGroup.position.z + Math.sin(elapsed * 8 + fIdx) * 0.28
                );
              });
            }
            const isClicked =
              clickedPlayerIdRef.current === c.id || actionTargetPlayerIdRef.current === c.id;
            const isMe = c.id === currentUserIdRef.current;
            const camDist = camera.position.distanceTo(c.rootGroup.position);
            const showFullTag = shouldShowFullPlayerTag({
              isOverviewMode,
              cameraDistance: camDist,
              isClicked,
              isCurrentUser: isMe,
            });
            tagLayout.submit({
              el: c.tagEl,
              worldX: c.rootGroup.position.x,
              worldY: c.rootGroup.position.y + rLift + 3.15 * hSc * rSc,
              worldZ: c.rootGroup.position.z,
              category: isMe || isClicked ? 'me' : 'player',
              fullWidth: 162,
              compactWidth: 92,
              height: showFullTag ? 38 : 24,
              nearWalkerRadius: 12,
              forceExpanded: showFullTag,
              neverCull: isMe || isClicked,
            });
          }
        }

        // Apply 3-Tier Distance LOD, Viewport Clamping, and Full Cross-Category 2D Anti-Overlap!
        tagLayout.resolveAndApply();

        const activeCamPrank = activeOwnerPrankRef.current;
        const isHijackCamLive =
          Boolean(activeCamPrank) &&
          activeCamPrank?.action === 'hijack_cam' &&
          Date.now() < (activeCamPrank?.untilMs ?? 0) &&
          currentUserIdRef.current !== null &&
          currentUserIdRef.current === specialCatActiveOwnerIdRef.current &&
          !isAnyGameOpenRef.current;

        const activeVehicleCamPrank = activeRoadRagePrankRef.current;
        const isVehicleHijackCamLive =
          !isHijackCamLive &&
          Boolean(activeVehicleCamPrank) &&
          activeVehicleCamPrank?.action === 'hijack_cam' &&
          Date.now() < (activeVehicleCamPrank?.untilMs ?? 0) &&
          !isAnyGameOpenRef.current;

        if (isHijackCamLive || isVehicleHijackCamLive) {
          if (!hijackCamSavedRef.current) {
            hijackCamSavedRef.current = {
              pos: camera.position.clone(),
              target: controls.target.clone(),
            };
          }
          const focusPosNow = isVehicleHijackCamLive
            ? roadRageVehicleController.getWorldPosition()
            : phatzeCatController.getWorldPosition();
          const alpha = 1 - Math.exp(-7.5 * delta);
          const camOffsetY = isVehicleHijackCamLive ? 3.1 : 2.35;
          const camOffsetZ = isVehicleHijackCamLive ? 6.2 : 4.9;
          const lookY = isVehicleHijackCamLive ? 1.55 : 0.85;
          camera.position.x += (focusPosNow.x - camera.position.x) * alpha;
          camera.position.y += (focusPosNow.y + camOffsetY - camera.position.y) * alpha;
          camera.position.z += (focusPosNow.z + camOffsetZ - camera.position.z) * alpha;
          camera.lookAt(focusPosNow.x, focusPosNow.y + lookY, focusPosNow.z);
        } else {
          if (hijackCamSavedRef.current) {
            if (cameraController.getMode() === 'overview') {
              camera.position.copy(hijackCamSavedRef.current.pos);
              controls.target.copy(hijackCamSavedRef.current.target);
            }
            hijackCamSavedRef.current = null;
          }
          if (cameraController.getMode() === 'overview') {
            if (cameraController.hasActiveOverviewGoal()) {
              cameraController.update(delta);
              controls.target.set(overviewCenterX, overviewTargetY, 0);
            } else {
              if (cameraTargetPosRef.current) {
                camera.position.lerp(cameraTargetPosRef.current, 0.06);
                controls.target.lerp(cameraLookAtRef.current, 0.08);
                if (camera.position.distanceTo(cameraTargetPosRef.current) < 0.15) {
                  cameraTargetPosRef.current = null;
                }
              }
              controls.update();
              cameraController.syncFromExternalCamera(controls.target);
              cameraController.update(delta);
            }
          } else {
            // Third-Person Follow or Close-up mode: keep target synced to active walker if walking
            if (walkingSpectatorIdRef.current !== null) {
              const wMesh = meshMap.get(walkingSpectatorIdRef.current);
              const wTarget = (wMesh?.rootGroup as THREE.Object3D | undefined) ?? null;
              if (wTarget && cameraController.getTarget() !== wTarget) {
                cameraController.setTarget(wTarget);
              }
            } else if (!cameraController.getTarget()) {
              const fallbackTarget = resolveCameraTargetMesh();
              if (fallbackTarget) {
                cameraController.setTarget(fallbackTarget, { immediate: true });
              }
            }
            cameraController.update(delta);
          }
        }

        if (!isContextLost) {
          renderer.render(scene, camera);
          stageLiveCss3dController.update(camera, elapsed);
        }
      },
    });
    islandLoop.start();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let isRubbingTouch = false;

    const spawnThoughtBubble = (charObj: any) => {
      const worldPos = new THREE.Vector3(
        charObj.rootGroup.position.x,
        charObj.rootGroup.position.y + 3.0,
        charObj.rootGroup.position.z
      );
      worldPos.project(camera);
      if (worldPos.z >= 1) return;
      const sx = (worldPos.x * 0.5 + 0.5) * window.innerWidth + (Math.random() * 44 - 22);
      const sy = (-worldPos.y * 0.5 + 0.5) * window.innerHeight;
      const list = charObj.isCloseToFinish ? FIERCE_THOUGHTS : FOOD_THOUGHTS;
      const text = list[Math.floor(Math.random() * list.length)];
      const el = document.createElement('div');
      el.className = `thought-bubble border-2 border-black rounded-full px-2.5 py-1 text-xs font-extrabold shadow-[2px_2px_0px_#18181B] whitespace-nowrap ${charObj.isCloseToFinish ? 'bg-[#FF4D8D] text-white' : 'bg-[#FFFDF7] text-black'
        }`;
      el.style.left = `${sx}px`;
      el.style.top = `${sy}px`;
      el.textContent = text;
      labelsContainer.appendChild(el);
      setTimeout(() => el.remove(), 1400);
    };

    const bellySphereCenter = new THREE.Vector3();
    let lastBellyHoverCheckAt = 0;

    const getPointerHitBelly = (e: PointerEvent) => {
      pointer.x = (e.clientX / cachedVw) * 2 - 1;
      pointer.y = -(e.clientY / cachedVh) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      // คัดกรองเฉพาะตัวละครที่อยู่ใกล้เส้นสายตาเมาส์ก่อน ไม่ต้องยิง Raycast ทะลุโมเดล GLB ทั้งสนามทุกครั้งที่ขยับเมาส์!
      const candidates: THREE.Object3D[] = [];
      for (let mi = 0; mi < meshes.length; mi++) {
        const m = meshes[mi];
        if (m.isSpectator || !m.bodyMesh) continue;
        bellySphereCenter.set(
          m.rootGroup.position.x,
          m.rootGroup.position.y + 1.35,
          m.rootGroup.position.z
        );
        if (raycaster.ray.distanceSqToPoint(bellySphereCenter) <= 3.6) {
          candidates.push(m.bodyMesh);
        }
      }
      if (candidates.length === 0) return null;
      const hits = raycaster.intersectObjects(candidates, true);
      if (hits.length === 0) return null;
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && obj.userData.playerId === undefined) {
        obj = obj.parent;
      }
      if (obj?.userData.playerId === undefined) return null;
      const found = meshMap.get(obj.userData.playerId) || null;
      return found && !found.isSpectator ? found : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      if (e.pointerType === 'touch') {
        const hitChar = getPointerHitBelly(e);
        if (hitChar) {
          isRubbingTouch = true;
          controls.enabled = false;
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const canRubMouse = e.pointerType === 'mouse' && e.buttons === 0;
      if (!canRubMouse && !isRubbingTouch) return;
      const now = performance.now();
      if (!isRubbingTouch && now - lastBellyHoverCheckAt < 55) return;
      lastBellyHoverCheckAt = now;
      const hitChar = getPointerHitBelly(e);
      if (!hitChar) return;
      hitChar.rubbedUntil = now + 750;
      if (now - hitChar.lastBubbleAt > 340) {
        hitChar.lastBubbleAt = now;
        spawnThoughtBubble(hitChar);
      }
      const lastRubSent = lastRubBroadcastRef.current[hitChar.id] || 0;
      if (now - lastRubSent > 1400) {
        lastRubBroadcastRef.current[hitChar.id] = now;
        const meActor = playersRef.current.find((pl) => pl.id === currentUserIdRef.current);
        broadcastRealtimeEvent('belly_rub', {
          targetUserId: hitChar.id,
          actorId: currentUserIdRef.current,
          actorName: meActor?.name || '',
          actorEmoji: meActor?.emoji || '🤚',
        });
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isRubbingTouch) {
        isRubbingTouch = false;
        controls.enabled = cameraController.getMode() === 'overview';
      }
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const replacedNow = isFestivalWorldReplacedNow();

      if (phatzeCatController.handleClick(raycaster)) {
        return;
      }

      {
        const clickUid = walkingSpectatorIdRef.current ?? currentUserIdRef.current;
        const clickPlayer = clickUid ? playersRef.current.find((pl) => pl.id === clickUid) : null;
        if (
          roadRageVehicleController.handleClick(
            raycaster,
            clickPlayer ? { id: clickPlayer.id, name: clickPlayer.name } : null
          )
        ) {
          if (!isAnyGameOpenRef.current) {
            const dbg = roadRageVehicleController.getDebugState();
            const nowClick = Date.now();
            setRoadRageCounterPrompt({
              driverName: dbg.driverName,
              insultLine: dbg.bubbleText || 'จิ้มรถกูหาพ่อมึงเหรอ!! 🤬',
              expiresAtMs: nowClick + ROAD_RAGE_COUNTER_HUD_TTL_MS,
              nonce: nowClick,
            });
          }
          return;
        }
      }

      if (
        specialCatCoinsController.checkPointerTap(raycaster, (coin) =>
          claimSpecialCatCoinRef.current(coin)
        )
      ) {
        return;
      }

      // Check active Festival World interactive objects BEFORE normal-island objects
      // (and completely skip hidden normal-island raycasts when the island world is replaced!)
      if (festivalSceneController?.onPointerTap?.(raycaster)) {
        return;
      }

      if (!replacedNow) {
        // คลิกเก็บเหรียญทองนำโชค 3D บนชายหาด! (+10 💰)
        const visibleCoins = beachCoins.filter((bc) => bc.group.visible).map((bc) => bc.group);
        if (visibleCoins.length > 0) {
          const coinHits = raycaster.intersectObjects(visibleCoins, true);
          if (coinHits.length > 0) {
            const cIdx = coinHits[0].object.userData.beachCoinIndex;
            const targetCoin = beachCoins.find((bc) => bc.index === cIdx);
            if (targetCoin) {
              collectBeachCoinObj(targetCoin);
              return;
            }
          }
        }

        if (fortuneBoothController.onPointerTap(raycaster)) {
          return;
        }

        {
          const contractHits = raycaster.intersectObject(questBoardGroup, true);
          if (contractHits.length > 0) {
            if (walkingSpectatorIdRef.current !== null) {
              walkTargetRef.current = new THREE.Vector3(questBoardPos.x, 0.2, questBoardPos.z - 3.6);
            }
            setIsContractBoardDailyNotice(false);
            setIsContractBoardOpen(true);
            return;
          }
        }

        if (villageController.onPointerTap(raycaster)) {
          return;
        }

        // Clicking directly on the 3D 2-Tier Onsen pool:
        // - Ignore invisible bath-bomb garnishes and prefer water hits over surface ripples
        // - While already soaking: click anywhere in the water to wade smoothly around obstacles
        // - While outside: enters immediately when near, or walks right up to the pool rim!
        {
          const isObjVisibleInTree = (obj: THREE.Object3D | null): boolean => {
            let cur: THREE.Object3D | null = obj;
            while (cur) {
              if (!cur.visible) return false;
              cur = cur.parent;
            }
            return true;
          };
          const rawOnsenHits = raycaster.intersectObject(onsenRig.group, true);
          const visibleOnsenHits = rawOnsenHits.filter((h) => isObjVisibleInTree(h.object));
          if (visibleOnsenHits.length > 0) {
            const bestHit =
              visibleOnsenHits.find(
                (h) => h.object === onsenRig.upperPoolMesh || h.object === onsenRig.waterMesh
              ) ?? visibleOnsenHits[0];
            const hitObj = bestHit.object;
            const hitPt = bestHit.point;
            const hitIsUpperPoolMesh = Boolean(
              onsenRig.upperPoolMesh && hitObj === onsenRig.upperPoolMesh
            );
            const myUid = walkingSpectatorIdRef.current;
            if (myOnsenSeatIdRef.current && myUid !== null) {
              const curEntry = onsenSoakersRef.current.get(myUid);
              if (curEntry) {
                const resolvedClick = resolveOnsenClickTarget({
                  hitX: hitPt.x,
                  hitY: hitPt.y,
                  hitZ: hitPt.z,
                  hitIsUpperPoolMesh,
                  currentTier: curEntry.tier,
                  onsenCenter,
                  onsenRotY: onsenRig.rotY,
                  isRingRoad: onsenRig.isRingRoad,
                });
                if (resolvedClick.shouldSwitchTier && onsenRig.isRingRoad) {
                  handleOnsenSwitchTierRef.current(resolvedClick.tier);
                }
                walkTargetRef.current = new THREE.Vector3(
                  resolvedClick.x,
                  resolvedClick.waterSurfaceY,
                  resolvedClick.z
                );
                onsenController.triggerClickRipple({
                  x: resolvedClick.x,
                  y: resolvedClick.waterSurfaceY,
                  z: resolvedClick.z,
                });
              }
              return;
            }
            const previewClick = resolveOnsenClickTarget({
              hitX: hitPt.x,
              hitY: hitPt.y,
              hitZ: hitPt.z,
              hitIsUpperPoolMesh,
              currentTier: 'lower',
              onsenCenter,
              onsenRotY: onsenRig.rotY,
              isRingRoad: onsenRig.isRingRoad,
            });
            if (myUid !== null) {
              if (isNearOnsenRef.current) {
                enterOnsenRef.current(previewClick.tier);
              } else {
                walkTargetRef.current = new THREE.Vector3(onsenCenter.x, 0.2, onsenCenter.z + 12.6);
                showToast('♨️', 'กำลังเดินไปที่บ่อออนเซ็น', 'เดินถึงหน้าบ่อแล้วกดปุ่ม ♨️ ลงแช่ออนเซ็น หรือคลิกบ่ออีกรอบได้เลย!');
              }
            } else {
              cameraLookAtRef.current.set(onsenCenter.x, 2.4, onsenCenter.z);
              cameraTargetPosRef.current = new THREE.Vector3(onsenCenter.x, 14.5, onsenCenter.z + 22.0);
              showToast('♨️', 'บ่อออนเซ็นฮอกไกโด 2 ชั้น', 'เข้าสู่ระบบตัวละครก่อนเพื่อลงแช่ออนเซ็นนะครับ!');
            }
            return;
          }
          // Prevent clicking dry ground outside the Onsen from walking out while soaking
          if (myOnsenSeatIdRef.current) {
            return;
          }
        }
      }

      // Clicking a 3D character mesh expands their full floating tag in Overview mode
      {
        const clickCandidates: THREE.Object3D[] = [];
        for (let mi = 0; mi < meshes.length; mi++) {
          const m = meshes[mi];
          bellySphereCenter.set(
            m.rootGroup.position.x,
            m.rootGroup.position.y + 1.35,
            m.rootGroup.position.z
          );
          if (raycaster.ray.distanceSqToPoint(bellySphereCenter) <= 4.2) {
            clickCandidates.push(m.rootGroup);
          }
        }
        if (clickCandidates.length > 0) {
          const charHits = raycaster.intersectObjects(clickCandidates, true);
          if (charHits.length > 0) {
            let hitObj: THREE.Object3D | null = charHits[0].object;
            while (hitObj && hitObj.userData.playerId === undefined) {
              hitObj = hitObj.parent;
            }
            if (hitObj?.userData.playerId !== undefined) {
              const hitId = Number(hitObj.userData.playerId);
              clickedPlayerIdRef.current = hitId;
              if (walkingSpectatorIdRef.current === null) {
                focusOnCharacter(hitId);
              }
              return;
            }
          }
        }
      }
      clickedPlayerIdRef.current = null;

      if (walkingSpectatorIdRef.current !== null) {
        if (festivalSceneController?.isPlayerMovementLocked?.(walkingSpectatorIdRef.current)) {
          return;
        }
        const snowballZone = gameZonesController.getZone('snowball');
        const walkableGroundTargets: THREE.Object3D[] =
          replacedNow && festivalSceneController?.getWalkableTargets
            ? festivalSceneController.getWalkableTargets()
            : [
                island,
                ...(fishingPiersGroup ? [fishingPiersGroup] : []),
                ...(pathwaysGroupRef ? [pathwaysGroupRef] : []),
                ...(snowballZone ? [snowballZone.group] : []),
              ];
        const rawGroundHits = raycaster.intersectObjects(walkableGroundTargets, true);
        const isNonWalkableHit = (obj: THREE.Object3D | null): boolean => {
          let cur: THREE.Object3D | null = obj;
          while (cur) {
            if (cur.userData?.nonWalkable) return true;
            cur = cur.parent;
          }
          return false;
        };
        const groundHit = rawGroundHits.find((h) => !isNonWalkableHit(h.object));
        if (groundHit) {
          const pHit = groundHit.point;
          const activeBoundsNow = getActiveWalkBounds();
          const safeDest = projectWalkTargetOutsideObstacles(
            pHit.x,
            pHit.z,
            0.62,
            activeBoundsNow,
            getActiveObstacles()
          );
          walkTargetRef.current = new THREE.Vector3(
            safeDest.x,
            sampleActiveGroundY(safeDest.x, safeDest.z),
            safeDest.z
          );
          triggerStealthSpecialCatCoinDropRef.current(specialCatTrackRect, activeBoundsNow);
        }
      }
    };

    const onPointerCancel = () => {
      isRubbingTouch = false;
      controls.enabled = cameraController.getMode() === 'overview';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    const handleResize = () => {
      refreshLayoutMetrics();
      if (isContextLost || renderer.getContext()?.isContextLost?.()) {
        isContextLost = true;
        arenaContextLostRef.current = false;
        setArenaWebglRecoveryKey((k) => k + 1);
        return;
      }
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      stageLiveCss3dController.resize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      headerResizeObserver?.disconnect();
      savedCameraPosRef.current = camera.position.clone();
      cameraLookAtRef.current.copy(controls.target);
      trackMarkers.forEach((tm) => {
        tm.parts.group.userData.disposed = true;
      });
      sceneIncrementalSyncRef.current = null;
      charMeshMapRef.current = new Map();
      const activeWalkerPersistId = walkingSpectatorIdRef.current;
      meshes.forEach((m) => {
        m.rootGroup.userData.disposed = true;
        if (m.petParts) m.petParts.petGroup.userData.disposed = true;
        if (m.isSpectator && activeWalkerPersistId !== null && m.id === activeWalkerPersistId) {
          const activeSoak = onsenSoakersRef.current.get(m.id);
          if (activeSoak) {
            savedSpectatorPosRef.current[m.id] = {
              x: activeSoak.x,
              y: activeSoak.tier === 'upper' ? ONSEN_UPPER_WATER_Y : ONSEN_LOWER_WATER_Y,
              z: activeSoak.z,
              rotY: activeSoak.facingY,
              onsenSeatId: activeSoak.seatId,
              onsenTier: activeSoak.tier,
            };
          } else {
            savedSpectatorPosRef.current[m.id] = {
              x: m.rootGroup.position.x,
              y: m.rootGroup.position.y,
              z: m.rootGroup.position.z,
              rotY: m.rootGroup.rotation.y,
              onsenSeatId: null,
              onsenTier: null,
            };
          }
          spectatorPosDirtyRef.current = true;
        }
      });
      flushSavedSpectatorPositions(true, { keepalive: true, syncDb: true });
      islandLoop.dispose();
      onsenController.dispose();
      onsenCtrlRef.current = null;
      fortuneBoothController.dispose();
      phatzeCatController.dispose();
      phatzeCatCtrlRef.current = null;
      roadRageVehicleController.dispose();
      roadRageCtrlRef.current = null;
      stageLiveCss3dController.dispose();
      stageLiveCss3dCtrlRef.current = null;
      specialCatCoinsController.dispose();
      specialCatCoinsCtrlRef.current = null;
      window.removeEventListener('keydown', handleSpecialCatKeyGuard);
      window.removeEventListener('keyup', handleSpecialCatKeyGuard);
      fountainTagEl?.remove();
      foodMarketTagEl?.remove();
      onsenTagEl?.remove();
      lighthouseTagEl?.remove();
      stepTrackBannerTagEl.remove();
      finishersPodiumTagEl.remove();
      stepChaserTokens.forEach((tk) => {
        if (tk.petParts) tk.petParts.petGroup.userData.disposed = true;
        if (tk.markerParts) tk.markerParts.group.userData.disposed = true;
        tk.tagEl.remove();
      });
      villageController.dispose();
      gameZonesController.disposeAll();
      if (localFestivalBubbleTimer) {
        clearTimeout(localFestivalBubbleTimer);
        localFestivalBubbleTimer = null;
      }
      festival.bindSceneCommandHandler(null);
      festival.bindSceneRealtimeHandler(null);
      activeFestivalSceneCtrlRef.current = null;
      festivalSceneController?.dispose();
      if (contextRecoveryTimer) {
        clearTimeout(contextRecoveryTimer);
        contextRecoveryTimer = null;
      }
      renderer.domElement.removeEventListener('webglcontextlost', handleWebglContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleWebglContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('resize', handleResize);
      cameraController.dispose();
      cameraCtrlRef.current = null;
      minimapSceneRef.current = null;
      controls.dispose();
      disposeObject3D(scene);
      clearTimeout(readyTimer);
      renderer.dispose();
      if (!isContextLost) {
        try {
          renderer.forceContextLoss();
        } catch {
          // ignore if context was already released
        }
      }
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playersLoadedOnce, qualityMode, festival.definition?.id, villageRowCount, arenaWebglRecoveryKey]);

  // Incremental Player & Top-7 Track Token Sync (updates DOM/scalars in-place or rebuilds only changed character)
  useEffect(() => {
    if (!playersLoadedOnce) return;
    sceneIncrementalSyncRef.current?.syncPlayers(
      playersRef.current,
      rankedPlayersRef.current,
      pairedActivitiesRef.current,
      currentUserId
    );
  }, [
    playersLoadedOnce,
    sceneSignature,
    rankedPlayers,
    pairedActivities,
    currentUserId,
    onsenSoakerVersion,
    specialCatActiveOwnerId,
    roadRageActiveOwnerId,
  ]);

  // Incremental North Village House Sync (updates village meshes & obstacles without tearing down main THREE.Scene)
  useEffect(() => {
    if (!playersLoadedOnce) return;
    sceneIncrementalSyncRef.current?.syncHouses(islandHousesRef.current);
  }, [playersLoadedOnce, islandHousesSignature]);

  const loadFeedbackItems = useCallback(async () => {
    setLoadingFeedback(true);
    try {
      const res = await fetch('/api/feedback', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setFeedbackItems(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingFeedback(false);
    }
  }, []);

  const openFeedbackModal = useCallback(() => {
    setFeedbackError('');
    setIsFeedbackOpen(true);
    void loadFeedbackItems();
  }, [loadFeedbackItems]);

  const getDeviceSummary = () => {
    if (typeof window === 'undefined') return '';
    const ua = navigator.userAgent || '';
    const isIpad = /iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    const isMobile = /iPhone|Android.*Mobile|Mobile/i.test(ua);
    const kind = isIpad ? 'iPad/Tablet' : isMobile ? 'Mobile' : 'Desktop';
    return `${kind} (${window.innerWidth}×${window.innerHeight})`;
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError('');
    if (feedbackMessage.trim().length < 3) {
      setFeedbackError('กรุณาพิมพ์รายละเอียดอย่างน้อย 3 ตัวอักษรครับ');
      return;
    }
    setSubmittingFeedback(true);
    try {
      const me = playersRef.current.find((pl) => pl.id === currentUserId);
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: me ? me.id : null,
          userName: me ? me.name : 'ผู้เล่นนิรนาม',
          userEmoji: me ? me.emoji : '💬',
          category: feedbackCategory,
          message: feedbackMessage.trim(),
          deviceInfo: getDeviceSummary(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedbackError(data.error || 'ส่งไม่สำเร็จ');
      } else {
        setFeedbackMessage('');
        await loadFeedbackItems();
        if (data.bonusEarned > 0) {
          confetti({ particleCount: 55, spread: 60, origin: { y: 0.6 } });
          showToast(
            '💬',
            `ขอบคุณที่แจ้ง Beta Feedback! (+${data.bonusEarned} 💰)`,
            `รับโบนัส +${data.bonusEarned} Gacha เข้ากระเป๋าเรียบร้อย!`
          );
          await fetchArenaData({ force: true });
        } else {
          showToast('💬', 'ส่ง Beta Feedback สำเร็จ!', 'ขอบคุณที่ช่วยพัฒนาเกมให้ดียิ่งขึ้นครับ!');
        }
        setFeedbackTab('board');
      }
    } catch {
      setFeedbackError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleToggleFeedbackStatus = async (id: number, currentStatus: 'open' | 'resolved') => {
    const nextStatus = currentStatus === 'resolved' ? 'open' : 'resolved';
    try {
      const res = await fetch('/api/feedback', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      if (res.ok) {
        setFeedbackItems((prev) =>
          prev.map((it) => (it.id === id ? { ...it, status: nextStatus } : it))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleDeleteFeedback = async (id: number) => {
    try {
      const res = await fetch('/api/feedback', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'delete' }),
      });
      if (res.ok) {
        setFeedbackItems((prev) => prev.filter((it) => it.id !== id));
      }
    } catch {
      // ignore
    }
  };

  const handleSendGiftItem = async (item: ShopItem) => {
    if (!currentUserId || currentUserId <= 0 || !giftTargetPlayer || sendingGiftId) return;
    setGiftError('');
    setSendingGiftId(item.id);
    try {
      const res = await sessionFetch('/api/shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUserId,
          recipientId: giftTargetPlayer.id,
          itemId: item.id,
          giftMessage: giftMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGiftError(data.error || 'ส่งของขวัญไม่สำเร็จ');
      } else {
        confetti({ particleCount: 90, spread: 80, origin: { y: 0.58 } });
        const msgSuffix = data.giftMessage ? ` ("${data.giftMessage}")` : '';
        showToast(
          '🎁',
          `ส่งของขวัญให้ ${data.recipientName} สำเร็จ!`,
          `ส่ง ${item.icon} ${item.name} เข้าตู้เสื้อผ้าเพื่อนเรียบร้อยแล้ว!${msgSuffix}`
        );
        setGiftMessage('');
        setGiftTargetPlayer(null);
        await fetchArenaData({ force: true });
        broadcastArenaSync('gift_sent', {
          actorId: currentUserId,
          actorName: data.senderName || '',
          actorEmoji: data.senderEmoji || '🎁',
          detail: `ส่งของขวัญ ${item.icon} ${item.name} ให้ ${data.recipientEmoji || ''} ${data.recipientName}!${msgSuffix}`,
        });
      }
    } catch {
      setGiftError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      setSendingGiftId(null);
    }
  };

  // Auto-claim daily login bonus (floor(stepsAt7Am / 1000) GP) once per day when entering the arena
  useEffect(() => {
    if (!initialArenaReady || !currentUserId || currentUserId <= 0) return;
    const me = players.find((p) => p.id === currentUserId);
    if (!me || me.checkedInToday) return;
    if (autoCheckinTriedRef.current.has(me.id)) return;
    autoCheckinTriedRef.current.add(me.id);

    let cancelled = false;
    (async () => {
      try {
        const res = await sessionFetch('/api/rewards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: me.id, type: 'daily_checkin' }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        const earned = Math.max(0, Number(data.earned ?? 0));
        const gachaTicketsEarned = Math.max(0, Number(data.gachaTicketsEarned ?? 0));
        const stepsAt7Am = Math.max(
          0,
          Number(data.stepsAt7Am ?? data.championStepsAt7Am ?? 0)
        );
        const stepsTxt = `ยอดก้าวตัดรอบ 07:00 น. ${stepsAt7Am.toLocaleString()} ก้าว • `;
        const nextPointsTxt = Number(data.points ?? me.points ?? 0).toLocaleString();
        const nextTicketsTxt = Math.max(
          0,
          Number(data.gachaTickets ?? me.gachaTickets ?? 0)
        ).toLocaleString();
        if (data.isMorningChampion && (earned > 0 || gachaTicketsEarned > 0)) {
          const champColors = ['#facc15', '#fb923c', '#fef08a', '#ffffff'];
          confetti({
            particleCount: 110,
            spread: 85,
            origin: { y: 0.28 },
            colors: champColors,
          });
          setTimeout(() => {
            confetti({
              particleCount: 80,
              spread: 105,
              origin: { y: 0.35 },
              colors: champColors,
            });
          }, 340);
          const isTie = Number(data.coChampionCount || 1) > 1;
          const rewardSummary = [
            earned > 0 ? `+${earned.toLocaleString()} 💰` : '',
            gachaTicketsEarned > 0 ? `+${gachaTicketsEarned} 🎫 ใบสุ่มกาชา` : '',
          ]
            .filter(Boolean)
            .join(' & ');
          showToast(
            '👑',
            isTie
              ? `โบนัสแชมป์ร่วมอันดับ 1 เช้านี้ ${rewardSummary}!`
              : `โบนัสครองบัลลังก์อันดับ 1 เช้านี้ ${rewardSummary}!`,
            `${stepsTxt}สะสม ${nextPointsTxt} 💰 • ใบสุ่ม ${nextTicketsTxt} 🎫 (ตัดยอด 07:00 น. อันดับ 1 รับ +1 🎫!)`
          );
          broadcastArenaSync('champion_checkin', {
            actorId: me.id,
            actorName: me.name,
            actorEmoji: me.emoji || '👑',
            detail: isTie
              ? `ครองแชมป์ร่วมอันดับ 1 ตอน 07:00 น. (${stepsAt7Am.toLocaleString()} ก้าว) รับโบนัส ${rewardSummary}! (พรุ่งนี้รีบเดินแซงชิงใบสุ่มนะ! 🔥)`
              : `ครองอันดับ 1 ตอน 07:00 น. (${stepsAt7Am.toLocaleString()} ก้าว) รับโบนัส ${rewardSummary}! (พรุ่งนี้รีบเดินแซงชิงใบสุ่มนะ! 🔥)`,
          });
        } else if (earned > 0) {
          confetti({ particleCount: 75, spread: 70, origin: { y: 0.28 } });
          showToast(
            '🎁',
            `รับโบนัสล็อกอินรายวัน +${earned.toLocaleString()} 💰!`,
            `${stepsTxt}สะสมเป็น ${nextPointsTxt} 💰 แล้ว! (1,000 ก้าว = 1 💰 รีเซ็ต 07:00 น.)`
          );
        } else {
          showToast(
            '👟',
            'เช็คอินรายวันแล้ว (วันนี้ได้ +0 💰)',
            `${stepsTxt}สะสมครบทุก 1,000 ก้าวรับ 1 💰 รีบเดินเก็บก้าวรับแต้มพรุ่งนี้ 07:00 น. นะ!`
          );
        }
        if (
          me.id === specialCatActiveOwnerIdRef.current &&
          specialCatStateRef.current.sabotageMode !== 'off' &&
          (earned > 0 || gachaTicketsEarned > 0)
        ) {
          phatzeCatCtrlRef.current?.triggerCoinSabotageVisual(null);
          setTimeout(() => {
            showToast(
              '🐱💢',
              COIN_SABOTAGE_HEADLINE,
              'แมวสามสีพิเศษเห็นคุณรับเหรียญเช้าแล้วทำหน้ามุ่ย! แบ่งมาซื้อปลาทูด้วยนะทาส!'
            );
          }, 950);
        }
        await fetchArenaData({ force: true });
      } catch {
        // Silent fail for automatic login bonus
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialArenaReady, currentUserId, players]);

  // Show the Special Contract Quest Board once per day (Bangkok 07:00 cycle) right after login
  useEffect(() => {
    if (!initialArenaReady || !authChecked || !currentUserId || currentUserId <= 0) return;
    const dayKey = getBangkok7AmDayKey();
    const checkKey = `${currentUserId}:${dayKey}`;
    const seenKey = getContractNoticeDailySeenKey(currentUserId, dayKey);
    const muteKey = getContractNoticeMuteKey(currentUserId);

    let seenToday = false;
    let mutedForever = false;
    try {
      seenToday = localStorage.getItem(seenKey) === '1';
      mutedForever = localStorage.getItem(muteKey) === '1';
    } catch {
      // ignore storage errors
    }
    setIsContractNoticeMuted(mutedForever);

    if (contractNoticeCheckedRef.current === checkKey || seenToday || mutedForever) {
      return;
    }
    if (
      isJoinOpen ||
      games.isAnyGameOpen ||
      isPetCafeOpen ||
      isContractBoardOpen ||
      isFortuneOpen ||
      isHouseModalOpen ||
      festival.isModalOpen
    ) {
      return;
    }

    contractNoticeCheckedRef.current = checkKey;
    let cancelled = false;
    (async () => {
      try {
        const res = await sessionFetch(
          `/api/contract-board?slug=${encodeURIComponent(CONTRACT_BOARD_SLUG)}&viewerId=${currentUserId}`,
          { cache: 'no-store' }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const board = data?.board as ContractBoardView | undefined;
        if (!board || cancelled || currentUserIdRef.current !== currentUserId) return;
        if (
          shouldAutoShowContractBoardNotice({
            status: board.status,
            isBettingOpen: board.isBettingOpen,
            seenToday,
            mutedForever,
          })
        ) {
          try {
            localStorage.setItem(seenKey, '1');
          } catch {
            // ignore storage errors
          }
          setPrefetchedContractBoard(board);
          setIsContractBoardDailyNotice(true);
          setIsContractBoardOpen(true);
        }
      } catch {
        // Silent fail so normal gameplay is never blocked
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    initialArenaReady,
    authChecked,
    currentUserId,
    isJoinOpen,
    games.isAnyGameOpen,
    isPetCafeOpen,
    isContractBoardOpen,
    isFortuneOpen,
    isHouseModalOpen,
    festival.isModalOpen,
  ]);

  claimBeachCoinRef.current = async (slotId: number, spawnToken: string) => {
    const uid = currentUserIdRef.current;
    if (!uid || uid <= 0) {
      claimedTokensRef.current.delete(spawnToken);
      showToast('💰', 'เข้าสู่ระบบเพื่อแย่งเหรียญ!', 'ล็อกอินหรือสร้างตัวละครก่อน แล้วมาร่วมศึกชิงเหรียญพักเที่ยงได้เลย!');
      return;
    }
    if (claimingCoinRef.current) return;
    claimingCoinRef.current = true;
    try {
      const res = await sessionFetch('/api/rewards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: uid, type: 'beach_coin', slotId, spawnToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('⚡', 'ช้าไปเสี้ยววินาที!!', data.error || 'เพื่อนแย่งเก็บเหรียญนี้ตัดหน้าไปแล้ว!');
      } else {
        lunchCoinsRef.current = lunchCoinsRef.current.filter((c) => c.spawnToken !== spawnToken);
        confetti({ particleCount: 35, spread: 50, origin: { y: 0.6 } });
        showToast(
          '💰',
          `ชิงเหรียญพักเที่ยงสำเร็จ! (+${data.earned} 💰)`,
          `มือไวสุดในสนาม! สะสมรวมเป็น ${data.points} 💰 แล้ว!`
        );
        broadcastRealtimeEvent('coin_claimed', {
          slotId,
          spawnToken,
          winnerId: uid,
          winnerName: data.winnerName || '',
          winnerEmoji: data.winnerEmoji || '⚡',
        });
        await fetchArenaDataRef.current({ force: true });
      }
    } catch {
      claimedTokensRef.current.delete(spawnToken);
    } finally {
      claimingCoinRef.current = false;
    }
  };

  const handleAdminStepTargetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSeason) return;
    setAdminStepError('');
    setSavingAdminStep(true);
    try {
      const targetNum = Math.round(Number(adminStepTargetInput));
      if (Number.isNaN(targetNum) || targetNum < 1000) {
        setAdminStepError('กรุณากรอกเป้าก้าวเดินอย่างน้อย 1,000 ก้าว');
        return;
      }
      const res = await fetch('/api/seasons', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminPin: adminPinInput,
          seasonId: activeSeason.id,
          stepTarget: targetNum,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAdminStepError(data.error || 'อัปเดตเป้าก้าวเดินไม่สำเร็จ');
      } else {
        setIsStepAdminOpen(false);
        setAdminPinInput('');
        showToast(
          '👟',
          'อัปเดตเป้าก้าวเดินซีซั่นแล้ว!',
          `ตั้งเป้า Step Challenge ใหม่เป็น ${targetNum.toLocaleString()} ก้าวเรียบร้อย`
        );
        await fetchArenaData({ force: true });
      }
    } catch {
      setAdminStepError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      setSavingAdminStep(false);
    }
  };

  useEffect(() => {
    setSyncKey('');
    setShowSyncKey(false);
    setTodaySyncedSteps(0);
  }, [currentUserId]);

  useEffect(() => {
    if (!isLogOpen) {
      setOcrResult(null);
      setOcrPreviewUrl('');
      setConfirmRotateKey(false);
      setCopiedSyncField(null);
      setShowSyncKey(false);
      setShowKeySecurityBox(false);
      setShowAdvancedStepMode(false);
      return;
    }
    const targetUid = currentUserId;
    if (!targetUid || targetUid <= 0) return;

    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      if (/iPhone|iPad|iPod/i.test(ua)) {
        setAutoSyncOsTab('ios');
      } else if (/Android/i.test(ua)) {
        setAutoSyncOsTab('android');
      }
    }

    let cancelled = false;
    setLoadingSyncStatus(true);
    const qSeason = activeSeason?.id ? `&seasonId=${activeSeason.id}` : '';
    fetch(`/api/health-sync?userId=${targetUid}&viewerId=${targetUid}${qSeason}`, {
      cache: 'no-store',
    })
      .then(async (r) => {
        if (!r.ok) return null;
        return r.json();
      })
      .then((d) => {
        if (cancelled || !d) return;
        if (typeof d.syncKey === 'string') {
          setSyncKey(d.syncKey);
          try {
            localStorage.setItem('waist_quick_sync_key', d.syncKey);
          } catch {
            // ignore
          }
        }
        if (typeof d.todaySyncedSteps === 'number') setTodaySyncedSteps(d.todaySyncedSteps);
      })
      .catch(() => {
        // ignore transient error
      })
      .finally(() => {
        if (!cancelled) setLoadingSyncStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLogOpen, currentUserId, activeSeason?.id]);

  const handleCopySyncText = async (
    text: string,
    field: 'key' | 'url' | 'quick_url' | 'android_url'
  ) => {
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedSyncField(field);
      setTimeout(() => {
        setCopiedSyncField((cur) => (cur === field ? null : cur));
      }, 2400);
      showToast(
        '📋',
        field === 'quick_url'
          ? 'คัดลอกลิงก์หน้ากรอกก้าวด่วนแล้ว!'
          : field === 'android_url'
            ? 'คัดลอก URL ซิงก์ก้าว Android แล้ว!'
            : field === 'url'
              ? 'คัดลอก URL พร้อมคีย์แล้ว!'
              : 'คัดลอก Sync Key แล้ว!',
        field === 'quick_url'
          ? 'นำไปเปิดบนมือถือแล้วกด "เพิ่มลงในหน้าจอหลัก" เพื่อเข้ากรอกก้าวได้ใน 0.2 วินาที!'
          : field === 'android_url'
            ? 'นำไปวางในช่อง URL ของแอป MacroDroid หรือ HTTP Shortcuts บน Android ได้เลย'
            : field === 'url'
              ? 'นำไปวางในช่อง URL ของแอปคำสั่งลัด (Shortcuts) บน iPhone ได้เลย'
              : 'เก็บรหัสนี้ไว้เป็นส่วนตัวสำหรับซิงก์ก้าวเดินของคุณ'
      );
    } catch {
      setModalError('คัดลอกอัตโนมัติไม่สำเร็จ กรุณากดดูรหัสแล้วคัดลอกด้วยตัวเอง');
    }
  };

  const handleDownloadAndroidHttpShortcut = (originUrl: string, keyStr: string, playerName: string) => {
    if (!keyStr) return;
    const varId = 'a1b2c3d4-0001-4000-8000-000000000001';
    const shortcutId = 'a1b2c3d4-0002-4000-8000-000000000002';
    const catId = 'a1b2c3d4-0003-4000-8000-000000000003';
    const postUrl = `${originUrl}/api/health-sync?key=${encodeURIComponent(keyStr)}&source=android_shortcut`;
    const payload = {
      version: 72,
      categories: [
        {
          id: catId,
          name: 'ศึกชิงบัลลังก์เอวเอส 3D',
          shortcuts: [
            {
              id: shortcutId,
              name: `ส่งก้าวเดิน (${playerName || 'เอวเอส'})`,
              description: 'กดปุ่มเดียว พิมพ์ยอดก้าววันนี้ ส่งเข้าเกมทันทีไม่ต้องรอโหลด 3D',
              iconName: 'flat_color_running',
              method: 'POST',
              url: postUrl,
              bodyContent: `{"steps": "{{${varId}}}","source":"android_shortcut"}`,
              contentType: 'application/json',
              requestBodyType: 'custom_text',
              responseHandling: {
                uiType: 'toast',
                successOutput: 'message',
                failureOutput: 'detailed',
              },
            },
          ],
        },
      ],
      variables: [
        {
          id: varId,
          key: 'steps',
          type: 'number',
          title: 'พิมพ์ยอดก้าวเดินของวันนี้ 👟',
          message: 'ดูตัวเลขก้าวจาก Samsung Health / Google Fit แล้วพิมพ์เลย',
          flags: 0,
        },
      ],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = 'waist-android-step-shortcut.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(dlUrl);
    showToast(
      '📥',
      'ดาวน์โหลดไฟล์ทางลัด Android แล้ว!',
      'เปิดแอป HTTP Shortcuts → เมนู Import/Export → Import From File แล้ววางปุ่มบนหน้าจอหลักได้เลย!'
    );
  };

  const handleRotateSyncKey = async () => {
    const activeUid = currentUserId || selectedPlayerId;
    if (!activeUid) return;
    if (!confirmRotateKey) {
      setConfirmRotateKey(true);
      setTimeout(() => setConfirmRotateKey(false), 4500);
      return;
    }
    setRotatingSyncKey(true);
    setModalError('');
    try {
      const res = await fetch('/api/health-sync', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: activeUid, isSelf: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'สุ่มเปลี่ยนรหัสไม่สำเร็จ');
      } else {
        const nextK = String(data.syncKey || '');
        setSyncKey(nextK);
        if (nextK) {
          try {
            localStorage.setItem('waist_quick_sync_key', nextK);
          } catch {
            // ignore
          }
        }
        setShowSyncKey(true);
        setConfirmRotateKey(false);
        showToast(
          '🔄',
          'สุ่มรหัส Sync Key ใหม่เรียบร้อย!',
          'อย่าลืมอัปเดตลิงก์ด่วน หรือ URL ในแอป Shortcuts / Android ของคุณด้วยนะครับ'
        );
      }
    } catch {
      setModalError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      setRotatingSyncKey(false);
    }
  };

  const compressImageForOcr = async (
    file: File
  ): Promise<{ dataUrl: string; mimeType: string } | null> => {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode_failed'));
        el.src = objectUrl;
      });
      const maxDim = 1440;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (!width || !height) return null;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      return { dataUrl, mimeType: 'image/jpeg' };
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleHealthScreenshotChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const activeUid = currentUserId || selectedPlayerId;
    setModalError('');
    setOcrScanning(true);
    setOcrResult(null);

    try {
      const compressed = await compressImageForOcr(file);
      let res: Response;
      if (compressed) {
        setOcrPreviewUrl(compressed.dataUrl);
        res = await fetch('/api/health-sync/ocr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: compressed.dataUrl,
            mimeType: compressed.mimeType,
            fileName: file.name,
            userId: activeUid,
            seasonId: activeSeason?.id,
          }),
        });
      } else {
        if (file.size > 4.2 * 1024 * 1024) {
          setModalError(
            'ไฟล์รูปภาพมีขนาดใหญ่เกินไปและเบราว์เซอร์ย่อรูปไม่ได้ กรุณาแคปหน้าจอเป็นไฟล์ JPG/PNG ขนาดไม่เกิน 4MB'
          );
          return;
        }
        const fd = new FormData();
        fd.append('file', file);
        if (activeUid) fd.append('userId', String(activeUid));
        if (activeSeason?.id) fd.append('seasonId', String(activeSeason.id));
        res = await fetch('/api/health-sync/ocr', {
          method: 'POST',
          body: fd,
        });
      }

      const rawText = await res.text();
      let data: Record<string, unknown> | null = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        if (res.status === 413) {
          setModalError('ขนาดไฟล์รูปภาพใหญ่เกินเพดานเซิร์ฟเวอร์ กรุณาเลือกภาพแคปหน้าจอที่เล็กลง');
          return;
        }
        if (res.status === 504) {
          setModalError('ระบบ AI ใช้เวลาประมวลผลนานเกินกำหนด กรุณากดลองใหม่อีกครั้งหรือพิมพ์ก้าวเอง');
          return;
        }
        setModalError('อ่านผลลัพธ์จากระบบ AI ไม่สำเร็จ กรุณาลองใหม่อีกครั้งหรือพิมพ์ตัวเลขก้าวเอง');
        return;
      }
      if (!res.ok || !data?.success) {
        setModalError(
          (typeof data?.error === 'string' && data.error) ||
          'อ่านตัวเลขก้าวจากรูปไม่สำเร็จ กรุณาลองรูปอื่นหรือพิมพ์ตัวเลขเอง'
        );
        return;
      }

      const detectedSteps = Number(data.steps || 0);
      if (typeof data.todaySyncedSteps === 'number') {
        setTodaySyncedSteps(data.todaySyncedSteps);
      }
      setStepInputMode('daily_sync');
      setStepSyncSource('ocr_screenshot');
      setStepInput(String(detectedSteps));
      setOcrResult({
        steps: detectedSteps,
        appName: String(data.appName || ''),
        dateHint: String(data.dateHint || ''),
      });
    } catch {
      setModalError('เชื่อมต่อระบบ AI อ่านรูปภาพไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setOcrScanning(false);
    }
  };

  const handleWeightSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    const activeUserId = currentUserId || selectedPlayerId;
    const isStepSubmission = logTab === 'steps';
    const trimmedStepStr = stepInput.trim();
    if (isStepSubmission && (!trimmedStepStr || !/^\d+$/.test(trimmedStepStr))) {
      setModalError('กรุณากรอกจำนวนก้าวเดินเป็นตัวเลขจำนวนเต็ม');
      return;
    }

    setSubmitting(true);
    try {
      const payload = isStepSubmission
        ? {
          userId: activeUserId,
          isSelf: true,
          logType: 'steps',
          steps: trimmedStepStr,
          stepMode: stepInputMode,
          syncSource:
            stepInputMode === 'daily_sync'
              ? stepSyncSource
              : stepInputMode === 'set'
                ? 'manual_set'
                : 'manual_add',
          excuseTag: '',
        }
        : {
          userId: activeUserId,
          isSelf: true,
          logType: 'side_goal',
          weight: parseFloat(newWeightInput),
          value: parseFloat(newWeightInput),
          excuseTag: '',
        };

      const res = await sessionFetch('/api/weights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || 'เกิดข้อผิดพลาด');
      } else {
        if (typeof data.todaySyncedSteps === 'number') {
          setTodaySyncedSteps(data.todaySyncedSteps);
        }

        if (data.alreadySynced) {
          showToast(
            '✅',
            'ยอดก้าววันนี้ซิงก์ครบแล้ว!',
            data.roast || 'ยังไม่มีก้าวเดินเพิ่มขึ้นจากรอบที่ซิงก์ก่อนหน้าในวันนี้'
          );
          setIsLogOpen(false);
          setStepInput('');
          setPinInput('');
          await fetchArenaData({ force: true });
          return;
        }

        if (data.earnedPoints > 0 || (isStepSubmission ? data.diff > 0 : data.diff < 0)) {
          confetti({ particleCount: 85, spread: 72, origin: { y: 0.6 } });
        }

        if (data.earnedPoints > 0) {
          showToast(
            '💰',
            `${isStepSubmission ? 'บันทึกก้าวเดินสำเร็จ!' : 'อัปเดตภารกิจรองสำเร็จ!'} รับ +${data.earnedPoints} 💰`,
            data.dailyLogBonus > 0
              ? `โบนัสส่งผลครั้งแรกของวัน +${data.dailyLogBonus} 💰! (มีทั้งหมด ${data.points} 💰)`
              : data.roast || 'พุ่งเข้าใกล้เส้นชัยไปอีกขั้น!'
          );
        } else {
          showToast(
            isStepSubmission ? '👟' : '⚖️',
            isStepSubmission ? 'อัปเดตก้าวเดินแล้ว!' : 'อัปเดตภารกิจรองแล้ว!',
            data.roast || 'บันทึกค่าล่าสุดเรียบร้อย!'
          );
        }

        setIsLogOpen(false);
        setStepInput('');
        setPinInput('');
        await fetchArenaData({ force: true });
        const actor = playersRef.current.find((pl) => pl.id === activeUserId);
        broadcastArenaSync('weight_logged', {
          actorId: activeUserId,
          actorName: actor?.name || '',
          actorEmoji: actor?.emoji || '⚡',
        });
        setTimeout(() => focusOnCharacter(activeUserId), 300);
      }
    } catch {
      setModalError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlockOrEquipItem = async (itemId: string) => {
    const targetUid = editingPlayerId || currentUserId;
    if (!targetUid) return;
    const res = await sessionFetch('/api/shop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: targetUid, itemId }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'ทำรายการร้านค้าไม่สำเร็จ');
    }
    await fetchArenaData({ force: true });
    broadcastArenaSync('shop_updated', { actorId: targetUid });
  };

  const handleSpinGacha = async (
    count: 1 | 8 = 1,
    bannerId: GachaBannerId = DEFAULT_GACHA_BANNER_ID,
    paymentMethod: GachaPaymentMethod = 'points'
  ) => {
    const targetUid = editingPlayerId || currentUserId;
    if (!targetUid) {
      throw new Error('กรุณาเข้าสู่ระบบก่อนหมุนGacha');
    }
    if (
      targetUid === specialCatActiveOwnerIdRef.current &&
      trySabotageCoinActivityRef.current('gacha', () => {
        showToast('🐱', 'แอบหลบแมวอ้วนสำเร็จ!', 'กดสุ่มกาชาได้แล้ว (ก่อนน้องหันมาเห็นนะ! 🏃💨)');
      })
    ) {
      throw new Error(COIN_SABOTAGE_HEADLINE);
    }
    const res = await sessionFetch('/api/gacha', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: targetUid,
        count,
        bannerId,
        paymentMethod,
        useTicket: paymentMethod === 'ticket',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'หมุนGachaไม่สำเร็จ');
    }
    const results: Array<{ item: ShopItem; isDuplicate: boolean; refundPoints: number }> =
      Array.isArray(data.results)
        ? data.results
        : data.wonItem
          ? [{ item: data.wonItem, isDuplicate: false, refundPoints: 0 }]
          : [];
    const bannerMeta = getGachaBannerConfig(bannerId);
    const ticketTag = paymentMethod === 'ticket' ? ' (ใช้ใบสุ่ม 🎫)' : '';
    await fetchArenaData({ force: true });
    broadcastArenaSync('shop_updated', {
      actorId: targetUid,
      detail:
        results.length > 1
          ? `${bannerMeta.icon} อัญเชิญ${bannerMeta.name} ×${results.length}${ticketTag} ได้ ${data.wonItem?.icon || ''} ${data.wonItem?.name || ''} และอีก ${results.length - 1} ชิ้น!`
          : `${bannerMeta.icon} สุ่ม${bannerMeta.name}${ticketTag} ได้ ${data.wonItem?.icon || ''} ${data.wonItem?.name || ''}!`,
    });
    return results;
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signingInRef.current) return;
    const cleanUsername = signInUsername.trim();
    if (!cleanUsername) {
      setSignInError('กรุณากรอกหรือเลือกชื่อผู้กล้าก่อนเข้าสู่สนาม');
      return;
    }
    signingInRef.current = true;
    setSignInError('');
    setSigningIn(true);
    try {
      const res = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUsername }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSignInError(data.error || 'เข้าสู่ระบบไม่สำเร็จ');
      } else if (data.exists && data.user) {
        const claimed = claimBrowserSession(data.user.id, data.sessionToken);
        currentUserIdRef.current = data.user.id;

        if (realtimeSubscribedRef.current && arenaSyncRef.current?.isSubscribed()) {
          broadcastRealtimeEvent('session_kick', {
            userId: data.user.id,
            sessionToken: claimed.sessionToken,
          });
        } else {
          pendingSessionKickRef.current = {
            userId: data.user.id,
            sessionToken: claimed.sessionToken,
          };
        }
        arenaSyncRef.current?.sendLocalOnly('tab_takeover', {
          userId: data.user.id,
          instanceId: claimed.instanceId,
        });

        // โหลดข้อมูลล่าสุดของผู้เล่นก่อนปิดหน้า Login เพื่อให้ข้อมูลส่วนตัวและตำแหน่งตัวละครพร้อมทันที
        restoredDbPoseForUidRef.current = null;
        lastDbSyncedPoseRef.current = null;
        await fetchArenaData({ force: true, viewerId: data.user.id });

        // กรณีถูกดีดออกระหว่างรอโหลด ให้หยุดและไม่เข้าสู่ระบบซ้อน
        if (currentUserIdRef.current !== data.user.id) {
          return;
        }

        // Fallback: หาก sign-in คืน savedPose มาและยังไม่ได้ restore ให้กู้พิกัด/สถานะออนเซ็นทันที
        if (data.user.savedPose && restoredDbPoseForUidRef.current !== data.user.id) {
          restoredDbPoseForUidRef.current = data.user.id;
          const changed = applyRestoredPoseForUser(data.user.id, data.user.savedPose, {
            isSelf: true,
            broadcastLive: true,
          });
          if (changed) {
            setOnsenSoakerVersion((v) => v + 1);
          }
        }

        setCurrentUserId(data.user.id);
        setBoardSenderId(String(data.user.id));
        setWalkingSpectatorId(data.user.id);
        setSelectedPlayerId(data.user.id);
        setSignInUsername('');
        setSignInError('');

        showToast(
          '👋',
          'เข้าสู่ระบบสำเร็จ!',
          `ยินดีต้อนรับ ${data.user.emoji} ${data.user.name} — เดินเล่นรอบเกาะได้เลย!`
        );
        setTimeout(() => {
          handleSwitchCameraMode('follow', data.user.id);
        }, 250);
      } else {
        openCreateModal();
        setJoinName(data.username || cleanUsername);
      }
    } catch {
      setSignInError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      signingInRef.current = false;
      setSigningIn(false);
    }
  };

  const handleSignOut = () => {
    const leavingUid =
      walkingSpectatorIdRef.current ??
      (currentUserIdRef.current && currentUserIdRef.current > 0 ? currentUserIdRef.current : null);
    if (leavingUid && leavingUid > 0) {
      broadcastRealtimeEvent(PEER_LEAVE_REALTIME_EVENT, { userId: leavingUid });
    }
    // บันทึกพิกัดล่าสุด (รวมถึงตำแหน่ง/สถานะแช่ออนเซ็นถ้ากำลังแช่อยู่) และเวลาออนไลน์ล่าสุดลง DB ก่อนล้างเซสชัน!
    const syncedPose = flushSavedSpectatorPositions(true, {
      keepalive: true,
      syncDb: true,
      forceDb: true,
    });
    if (!syncedPose) {
      persistLastSeenPresenceToDb(currentUserIdRef.current, { keepalive: true });
    }
    clearTabSession();
    restoredDbPoseForUidRef.current = null;
    lastDbSyncedPoseRef.current = null;
    myOnsenSeatIdRef.current = null;
    setMyOnsenSeatId(null);
    setOnsenSoakElapsedSec(0);
    onsenSoakReadyChimedRef.current = false;
    currentUserIdRef.current = null;
    walkingSpectatorIdRef.current = null;
    contractNoticeCheckedRef.current = '';
    setIsContractBoardOpen(false);
    setIsContractBoardDailyNotice(false);
    setCurrentUserId(null);
    setWalkingSpectatorId(null);
    setSignInUsername('');
    setSignInError('');
    setPlayers((prev) =>
      prev.map((pl) => ({
        ...pl,
        startWeight: undefined,
        currentWeight: undefined,
        goalWeight: undefined,
        bodyWeight: undefined,
        heightCm: undefined,
        gender: undefined,
        startVal: undefined,
        currentVal: undefined,
        targetVal: undefined,
        diffLabel: undefined,
      }))
    );
    void fetchArenaData({ force: true, viewerId: 0 });
  };

  const handleToggleRoam = async () => {
    if (!currentUserId || currentUserId <= 0 || togglingRoam) return;
    const me = playersRef.current.find((pl) => pl.id === currentUserId);
    if (!me) return;
    if (me.id === specialCatActiveOwnerIdRef.current) {
      showToast(
        '🐱💢',
        'แมวสามสีปฏิเสธไม่ยอมเข้าลู่!',
        'น้องล้มตัวนอนตะแคงพุงปลิ้นอยู่นอกลู่วิ่ง ไม่ยอมลงไปวิ่งแทนให้หรอก! 🛋️😜'
      );
      phatzeCatCtrlRef.current?.applyPuppetCommand({
        ...specialCatStateRef.current,
        forcedAction: 'refuse',
        forcedActionUntil: Date.now() + 7000,
      });
      return;
    }
    if (!top7ChaserIdSet.has(me.id) || resolvePlayerPetType(me) === 'none') {
      showToast(
        '🐾',
        'สัตว์เลี้ยงเดินตามอยู่แล้ว!',
        resolvePlayerPetType(me) === 'none'
          ? 'ยังไม่มีสัตว์เลี้ยง เลือกสวมใส่หรือซื้อได้ในหน้าต่างแต่งตัว/ร้านค้า'
          : 'สัตว์เลี้ยงของคุณเดินเล่นอยู่ข้างตัวตลอดเวลาแล้ว!'
      );
      return;
    }
    const nextPetWalk = !Boolean(me.isRoaming);
    setTogglingRoam(true);

    setPlayers((prev) =>
      prev.map((pl) => (pl.id === me.id ? { ...pl, isRoaming: nextPetWalk } : pl))
    );

    try {
      const res = await sessionFetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: me.id,
          isSelf: true,
          roamOnly: true,
          isRoaming: nextPetWalk,
        }),
      });
      if (!res.ok) {
        throw new Error('toggle failed');
      }
      await fetchArenaData({ force: true });
      broadcastArenaSync('roam_toggled', {
        actorId: me.id,
        actorName: me.name,
        actorEmoji: me.emoji,
        detail: nextPetWalk
          ? 'ปักป้ายไว้ในลู่ แล้วพาสัตว์เลี้ยงออกมาเดินเล่น!'
          : 'เก็บป้ายในลู่ แล้วส่งสัตว์เลี้ยงกลับลงวิ่งแข่ง!',
      });
      showToast(
        nextPetWalk ? '🐾' : '🏁',
        nextPetWalk ? 'พาสัตว์เลี้ยงเดินเล่นแล้ว!' : 'ส่งสัตว์เลี้ยงกลับเข้าลู่แล้ว!',
        nextPetWalk
          ? 'ปักป้ายประจำตัวไว้ในลู่วิ่งแทนแล้ว พาน้องเดินเที่ยวรอบเกาะได้เลย! (อัปเกรดป้ายสวยๆ ได้ในร้านค้า)'
          : 'เก็บป้ายออกแล้ว น้องสัตว์เลี้ยงกลับลงลู่วิ่งแข่งต่อเรียบร้อย!'
      );
    } catch {
      await fetchArenaData({ force: true });
      showToast('❌', 'สลับโหมดสัตว์เลี้ยงไม่สำเร็จ', 'กรุณาลองใหม่อีกครั้ง');
    } finally {
      setTogglingRoam(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError('');
    setJoining(true);

    try {
      const isEdit = joinMode === 'edit' && editingPlayerId !== null;
      const isSelf = isEdit && editingPlayerId === currentUserId;
      const isCumulativeGoal =
        joinGoalType === 'reps_accumulate' || joinGoalType === 'distance_accumulate';
      const effectiveStartStr = joinStart || (!isCumulativeGoal ? joinBodyWeight : '');
      const effectiveBodyWeightStr = joinBodyWeight || (!isCumulativeGoal ? joinStart : '');
      const payloadCommon = {
        name: joinName,
        avatarEmoji: joinEmoji,
        colorHex: joinColor,
        accessory: joinAccessory,
        bandColor: joinBandColor,
        role: 'competitor',
        workoutType: joinWorkout,
        petType: joinPet,
        statusText: joinStatus,
        species: resolveBreedOption(joinSpecies).category,
        breed: joinSpecies,
        themeId: joinThemeId,
        equipHat: joinEquipHat,
        equipFace: joinEquipFace,
        equipArmor: joinEquipArmor,
        equipWeapon: joinEquipWeapon,
        equipWings: joinEquipWings,
        equipAura: joinEquipAura,
        equipPetGear: joinEquipPetGear,
        equipMount: joinEquipMount,
        equipMarker: joinEquipMarker,
        propColors: joinPropColors,
        goalType: joinGoalType,
        bodyWeight: effectiveBodyWeightStr ? parseFloat(effectiveBodyWeightStr) : 0,
        heightCm: joinHeightCm ? parseFloat(joinHeightCm) : 0,
        gender: joinGender,
        startVal: effectiveStartStr ? parseFloat(effectiveStartStr) : 0,
        targetVal: joinGoal ? parseFloat(joinGoal) : 0,
        startWeight: effectiveStartStr ? parseFloat(effectiveStartStr) : 0,
        goalWeight: joinGoal ? parseFloat(joinGoal) : 0,
      };
      const res = await sessionFetch('/api/users', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isEdit
            ? {
              ...payloadCommon,
              userId: editingPlayerId,
              isSelf,
              pinCode: joinPin,
            }
            : {
              ...payloadCommon,
              pinCode: joinPin || '1234',
            }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setJoinError(data.error || (isEdit ? 'อัปเดตไม่สำเร็จ' : 'สมัครไม่สำเร็จ'));
      } else {
        const activeId = !isEdit && data.id ? Number(data.id) : editingPlayerId;
        if (!isEdit && data.id) {
          const newUid = Number(data.id);
          const claimed = claimBrowserSession(newUid, data.sessionToken);
          restoredDbPoseForUidRef.current = null;
          lastDbSyncedPoseRef.current = null;
          currentUserIdRef.current = newUid;
          setCurrentUserId(newUid);
          setWalkingSpectatorId(newUid);
          setBoardSenderId(String(newUid));
          setSelectedPlayerId(newUid);
          arenaSyncRef.current?.sendLocalOnly('tab_takeover', {
            userId: newUid,
            instanceId: claimed.instanceId,
          });
        }
        confetti({ particleCount: isEdit ? 45 : 70, spread: 60, origin: { y: 0.6 } });
        showToast(
          isEdit ? '✨' : '🏁',
          isEdit ? 'อัปเดตโปรไฟล์เรียบร้อย!' : 'ลงทะเบียนสำเร็จ!',
          isEdit
            ? `บันทึกข้อมูลของ ${joinEmoji} ${joinName} เรียบร้อยแล้ว!`
            : joinRole === 'spectator'
              ? `ยินดีต้อนรับผู้ชม ${joinEmoji} ${joinName} สู่ขอบสนาม!`
              : `ยินดีต้อนรับ ${joinEmoji} ${joinName} เข้าสู่สนาม 3D!`
        );
        const submittedName = joinName;
        const submittedEmoji = joinEmoji;
        const submittedRole = joinRole;
        const prevPlayer = isEdit ? playersRef.current.find((pl) => pl.id === editingPlayerId) : null;
        const roleSwitched = Boolean(prevPlayer && prevPlayer.role !== submittedRole);

        setIsJoinOpen(false);
        setJoinName('');
        setJoinPin('');
        setJoinStart('');
        setJoinGoal('');
        setJoinBodyWeight('');
        setJoinHeightCm('');
        await fetchArenaData({ force: true });

        broadcastArenaSync(isEdit ? 'user_updated' : 'user_created', {
          actorId: activeId,
          actorName: submittedName,
          actorEmoji: submittedEmoji,
          detail: !isEdit
            ? submittedRole === 'spectator'
              ? 'เข้าร่วมเป็นผู้ชมขอบสนามแล้ว!'
              : 'ลงสนามเป็นผู้เข้าแข่งขันคนใหม่!'
            : roleSwitched
              ? submittedRole === 'spectator'
                ? 'สลับบทบาทเป็นผู้ชมขอบสนาม!'
                : 'เปลี่ยนบทบาทลงลู่เป็นผู้เข้าแข่งขัน!'
              : 'อัปเดตชุดและตัวละครใหม่แล้ว!',
        });
      }
    } catch {
      setJoinError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      setJoining(false);
    }
  };

  const handleBoardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boardTargetId) return;
    const effectiveSenderId =
      currentUserId && currentUserId > 0
        ? currentUserId
        : boardSenderId
          ? Number(boardSenderId)
          : null;
    if (effectiveSenderId && effectiveSenderId === boardTargetId) {
      showToast('🚫', 'ส่งให้ตัวเองไม่ได้นะ!', 'เลือกคลิกตัวละครเพื่อนคนอื่นเพื่อเติมไฟหรือแกล้งเพื่อน 🔥');
      return;
    }
    setSendingBoard(true);
    try {
      const res = await fetch('/api/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderId: effectiveSenderId,
          targetUserId: boardTargetId,
          kind: boardKind,
          message: boardMessage,
        }),
      });
      const data = await res.json();
      if (res.ok && data.interaction) {
        const inter = data.interaction;
        const bonusTxt =
          inter.senderBonusEarned > 0 ? ` (รับโบนัส +${inter.senderBonusEarned} 💰!)` : '';
        setBoardMessage('');
        setRoastFeed((prev) => [
          {
            id: `i-${inter.id}`,
            type: inter.kind,
            user: inter.senderName,
            emoji: inter.senderEmoji,
            targetName: inter.targetName,
            targetEmoji: inter.targetEmoji,
            giftItem: inter.giftItem,
            roast: inter.message || '',
            time: new Date().toISOString(),
          },
          ...prev,
        ]);
        pendingDeliveryRef.current = {
          targetId: inter.targetUserId,
          kind: inter.kind,
          label: `${inter.kind === 'cheer' ? '🔥' : '😈'} ${inter.giftItem}`,
          startTime: performance.now(),
        };
        broadcastRealtimeEvent('interaction', inter);
        const nextNet = typeof inter.netPower === 'number' ? inter.netPower : null;
        if (inter.kind === 'cheer') {
          confetti({
            particleCount: nextNet && nextNet >= 6 ? 100 : 50,
            spread: nextNet && nextNet >= 6 ? 80 : 55,
            origin: { y: 0.65 },
          });
          if (nextNet === 6) {
            showToast('⚡', `${inter.targetName} แปลงร่าง SUPER SAIYAN!!`, `พลังไฟทะลุ +6!${bonusTxt}`);
          } else if (nextNet === 3) {
            showToast('🔥', `${inter.targetName} ติดโหมดไฟบูสต์!!`, `เติมไฟครบ +3!${bonusTxt}`);
          } else {
            showToast(
              '🔥',
              `เติมไฟเชียร์ให้ ${inter.targetName}! (+1)`,
              `ส่ง ${inter.giftItem}${bonusTxt}`
            );
          }
        } else {
          if (nextNet === -6) {
            showToast('🩷', `${inter.targetName} กลายร่างเป็นจอมมารบู!!`, `โดนขุนของกินครบ -6!${bonusTxt}`);
          } else if (nextNet === -3) {
            showToast('💤', `${inter.targetName} ขยายร่างเป็นคาบิก้อน!!`, `โดนส่ง ${inter.giftItem} จนพุงป่อง (-3)!${bonusTxt}`);
          } else {
            showToast(
              '😈',
              `ส่งของกินแกล้ง ${inter.targetName}! (-1)`,
              `ล่อด้วย ${inter.giftItem}${bonusTxt}`
            );
          }
        }
        // ซิงก์สถานะร่างแปลง 3D ทันทีเมื่อลูกไฟ/ไรเดอร์พุ่งถึงตัวละคร
        setTimeout(() => {
          fetchArenaDataRef.current({ force: true });
        }, 1150);
        setActionTargetPlayer(null);
        focusOnCharacter(inter.targetUserId);
      } else if (data?.error) {
        showToast('🚫', 'ส่งไม่สำเร็จ', data.error);
      }
    } catch {
      showToast('❌', 'ส่งไม่สำเร็จ', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
    } finally {
      setSendingBoard(false);
    }
  };

  const currentUserStatusText =
    currentUserId !== null
      ? players.find((p) => p.id === currentUserId)?.statusText || ''
      : '';

  useEffect(() => {
    if (currentUserId === null) {
      setQuickStatusInput('');
      return;
    }
    if (isEditingQuickStatusRef.current || statusSaveTimerRef.current) return;
    setQuickStatusInput(currentUserStatusText);
  }, [currentUserId, currentUserStatusText]);

  const handleQuickStatusChange = (val: string) => {
    setQuickStatusInput(val);
    const trimmed = val.trim();
    const myMesh = currentUserId ? charMeshMapRef.current.get(currentUserId) : undefined;
    const bubbleEl = (myMesh?.speechBubbleEl ??
      myMesh?.tagEl?.querySelector('[data-speech-bubble]')) as HTMLElement | null;
    if (bubbleEl) {
      if (myMesh) myMesh.lastStatusText = trimmed;
      if (trimmed) {
        bubbleEl.textContent = `💬 ${trimmed}`;
        bubbleEl.classList.remove('hidden');
      } else {
        bubbleEl.textContent = '';
        bubbleEl.classList.add('hidden');
      }
    }
    if (!currentUserId) return;
    const targetUserId = currentUserId;
    setPlayers((prev) =>
      prev.map((p) => (p.id === targetUserId ? { ...p, statusText: trimmed } : p))
    );
    broadcastRealtimeEvent('status', { userId: targetUserId, statusText: trimmed });
    if (statusSaveTimerRef.current) clearTimeout(statusSaveTimerRef.current);
    statusSaveTimerRef.current = setTimeout(async () => {
      try {
        await sessionFetch('/api/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: targetUserId,
            isSelf: true,
            statusText: trimmed,
          }),
        });
      } catch {
        // ignore background save failure
      } finally {
        statusSaveTimerRef.current = null;
      }
    }, 400);
  };

  const selectedPlayerObj = players.find((p) => p.id === selectedPlayerId);

  const openCurrentUserStepsLog = (targetUser: Player) => {
    setIsMobileMenuOpen(false);
    const gMeta = getGoalTypeMeta(targetUser.goalType);
    setSelectedPlayerId(targetUser.id);
    const curVal = targetUser.currentVal ?? targetUser.currentWeight;
    setNewWeightInput(
      gMeta.isCumulative || curVal === undefined ? '' : String(curVal)
    );
    setStepInput('');
    setStepInputMode('daily_sync');
    setStepSyncSource('web_daily_sync');
    setTodaySyncedSteps(targetUser.todaySyncedSteps ?? 0);
    setLogTab('steps');
    setModalError('');
    setIsLogOpen(true);
  };

  return (
    <div className={`w-full h-dvh overflow-hidden relative ${shakeScreen ? 'shake-active' : ''}`}>
      <GameCanvas
        canvasContainerRef={canvasRef}
        css3dContainerRef={css3dRef}
        labelsContainerRef={labelsRef}
        shouldIgnoreKeyboard={() => pauseArenaRenderRef.current || isEditingQuickStatusRef.current}
      />

      {/* Top Safe-Zone HUD Flow Container (under locked single-row Header, zero hardcoded top-[58px]/[62px]) */}
      <div
        className="fixed inset-x-0 pointer-events-none z-30 px-2 md:px-3 pt-2 flex flex-col sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(0,1fr)] items-start gap-1.5 md:gap-2"
        style={{ top: 'calc(var(--header-h, 48px) + env(safe-area-inset-top, 0px))' }}
      >
        {/* Left Column: Camera Controls (+ Mobile Top-Right Minimap Pill on < sm) */}
        <div className="w-full sm:w-auto flex items-start justify-between sm:justify-start pointer-events-none min-w-0 gap-1.5">
          <CameraToggleHud
            visible={!isJoinOpen && !games.isAnyGameOpen}
            cameraMode={cameraModeUi}
            onSelectMode={(mode) => handleSwitchCameraMode(mode)}
          />
          <div className="sm:hidden flex items-start justify-end pointer-events-none">
            <IslandMinimapHud
              visible={!isJoinOpen && !games.isAnyGameOpen && !isHouseModalOpen}
              isDrawerOpen={isDrawerOpen}
              readFrameData={readMinimapFrameData}
              onNavigateWorld={handleMinimapNavigateWorld}
            />
          </div>
        </div>

        {/* Center Column: TopHudStack (GameFloatingBanners + ToastStack) */}
        <div className="w-full sm:w-[min(92vw,420px)] max-w-[min(92vw,420px)] mx-auto flex flex-col items-center gap-1.5 pointer-events-none">
          <GameFloatingBanners
            games={games}
            isJoinOpen={isJoinOpen}
            currentPlayerName={players.find((pl) => pl.id === currentUserId)?.name ?? null}
          />
          <ToastStack items={toastQueue} />
        </div>

        {/* Right Column (sm+): Interactive Island Minimap (auto-shifts left when Leaderboard Drawer opens on xl+) */}
        <div className="hidden sm:flex items-start justify-end pointer-events-none min-w-0">
          <IslandMinimapHud
            visible={!isJoinOpen && !games.isAnyGameOpen && !isHouseModalOpen}
            isDrawerOpen={isDrawerOpen}
            readFrameData={readMinimapFrameData}
            onNavigateWorld={handleMinimapNavigateWorld}
          />
        </div>
      </div>

      {/* Locked Single-Row Header across Mobile (<768), iPad (768–1023), and Desktop (lg+/xl+) */}
      <header
        ref={headerRef}
        className="fixed top-0 inset-x-0 pt-safe z-30 pointer-events-none px-2 md:px-3"
      >
        <div
          ref={headerRowRef}
          className="h-12 md:h-14 shrink-0 flex flex-nowrap items-center justify-between gap-1.5 md:gap-2"
        >
          {/* Left: Game Brand + Festival / Live Hokkaido Weather */}
          <div className="rpg-banner rounded-xl md:rounded-2xl px-2 md:px-3 py-1 md:py-1.5 pointer-events-auto flex items-center gap-1.5 md:gap-2 min-w-0 shrink">
            <div className="w-7 h-7 md:w-8 md:h-8 bg-amber-400 border-2 border-amber-100 rounded-lg md:rounded-xl flex items-center justify-center text-sm md:text-base shadow-[0_2px_0_#422006] shrink-0">
              ⚔️
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1 md:gap-1.5 flex-nowrap">
                <h1 className="font-[family-name:var(--font-kanit)] font-extrabold text-xs sm:text-sm lg:text-base text-amber-300 leading-none drop-shadow truncate">
                  ศึกชิงบัลลังก์เอวเอส 3D
                </h1>
                <span className="hidden xl:inline bg-emerald-500 text-black text-[9px] font-extrabold px-1.5 py-0.5 rounded shrink-0">
                  MMO ARENA
                </span>
                <FestivalHeaderBadge festival={festival} />
                {!festival.isWorldActive && (
                  <div
                    className="border text-[9.5px] md:text-[10px] font-extrabold px-1.5 md:px-2 py-0.5 rounded-md flex items-center gap-0.5 md:gap-1 shrink-0 bg-sky-950/80 border-sky-300/70 text-sky-100 shadow-[0_0_8px_rgba(125,211,252,0.3)]"
                    title={
                      bkkWeather
                        ? `สภาพอากาศซัปโปโร ฮอกไกโด${hokkaidoTimeJst ? ` (${hokkaidoTimeJst} JST)` : ''}: ${bkkWeather.label} ${bkkWeather.temp}°C • ลม ${bkkWeather.windKmh ?? 0} km/h`
                        : `บรรยากาศฮอกไกโดตามเวลาจริง${hokkaidoTimeJst ? ` (${hokkaidoTimeJst} JST)` : ''}`
                    }
                  >
                    <span>{bkkWeather ? bkkWeather.emoji : '❄️'}</span>
                    <span className="hidden lg:inline text-sky-300">ฮอกไกโด</span>
                    {bkkWeather && <span>{bkkWeather.temp}°C</span>}
                  </div>
                )}
              </div>
              <p className="hidden xl:block text-[10px] font-semibold text-amber-100/80 leading-tight mt-0.5 truncate">
                สะสมก้าวเดินรับเหรียญรายวัน (1,000 ก้าว = 1 <GoldCoinIcon size={12} />) • อันดับ 1 ตอน 07:00 น. รับใบสุ่มกาชา +1 🎫!
              </p>
            </div>
          </div>

          {/* Right: Responsive Single-Row Controls + Unified ☰ Popover */}
          <div
            ref={headerMenuRef}
            className="flex flex-nowrap items-center gap-1 md:gap-1.5 pointer-events-auto shrink-0 relative"
          >
            {isLunchRush && (
              <div
                className="hidden xl:flex bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-400 text-stone-950 border-2 border-white rounded-xl px-2.5 py-1.5 text-xs font-extrabold items-center gap-1 shadow-[0_2px_0_#000] animate-pulse shrink-0"
                title="เปิดเฉพาะวันจันทร์–ศุกร์ เวลา 12:00–13:00 น. คลิกหรือเดินชนเหรียญทองบนหาดทราย แย่งกันรับเหรียญละ +1!"
              >
                <GoldCoinIcon size={15} />
                <span>แย่งเหรียญเที่ยง LIVE!</span>
              </div>
            )}

            {!currentUserProfile ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="hidden md:flex neo-btn rpg-btn-gold font-[family-name:var(--font-kanit)] font-extrabold text-xs lg:text-sm px-3 py-1.5 rounded-xl items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4 stroke-[2.5]" />
                <span>+ สร้างผู้กล้า</span>
              </button>
            ) : (
              <>
                {/* Main Action 1: +ส่งก้าว (All screens when competitor) */}
                {currentUserProfile.role !== 'spectator' && (
                  <button
                    type="button"
                    onClick={() => openCurrentUserStepsLog(currentUserProfile)}
                    className="neo-btn rpg-btn-green font-[family-name:var(--font-kanit)] font-extrabold text-xs lg:text-sm px-2.5 md:px-3 py-1.5 rounded-xl flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    aria-label="ส่งก้าวเดิน"
                    title="บันทึกก้าวเดิน Step Challenge"
                  >
                    <span className="md:hidden leading-none">👟</span>
                    <Scale className="hidden md:block w-3.5 h-3.5 lg:w-4 lg:h-4 stroke-[2.5]" />
                    <span className="hidden md:inline">+ ส่งก้าว</span>
                  </button>
                )}

                {/* Desktop-only (lg+): Gacha Button (in ☰ menu on Mobile & iPad) */}
                <button
                  type="button"
                  onClick={() => openWardrobeModal(currentUserProfile, 'gacha')}
                  className="hidden lg:flex neo-btn bg-gradient-to-r from-fuchsia-600 via-amber-400 to-cyan-400 text-black border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-xs lg:text-sm px-2.5 xl:px-3 py-1.5 rounded-xl items-center gap-1 cursor-pointer shadow-[0_3px_0_#000] whitespace-nowrap shrink-0"
                  title="เปิดตู้สุ่มGachaลุ้นชุด สัตว์ขี่ และออร่าลิมิเต็ด! (อันดับ 1 ตอน 07:00 น. รับใบสุ่ม +1 🎫)"
                >
                  <span>🎰</span>
                  <span>Gacha</span>
                  {(currentUserProfile.gachaTickets ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] bg-slate-950/85 text-amber-300 px-1.5 py-0.5 rounded-full border border-amber-300 font-extrabold">
                      🎫 {currentUserProfile.gachaTickets}
                    </span>
                  )}
                </button>

                {/* Main Action 2: 👤 ชื่อ + GP (iPad md+ & Desktop) */}
                <button
                  type="button"
                  onClick={() => openWardrobeModal(currentUserProfile, 'armor')}
                  className="hidden md:flex neo-btn rpg-btn-blue font-[family-name:var(--font-kanit)] font-extrabold text-xs lg:text-sm px-2.5 lg:px-3 py-1.5 rounded-xl items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 max-w-[180px] lg:max-w-[220px]"
                  title="เปิดหน้าต่างแต่งตัว 3D & ร้านค้า Gacha"
                >
                  <span className="truncate">
                    {currentUserProfile.emoji} {currentUserProfile.name}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] bg-black/50 text-amber-300 px-1.5 py-0.5 rounded border border-amber-400 shrink-0">
                    <GoldCoinIcon size={13} />
                    <span>{currentUserProfile.points ?? 100}</span>
                  </span>
                </button>
              </>
            )}

            {/* Desktop Full Utility Bar (lg+) */}
            <div className="hidden lg:flex rpg-panel rounded-xl p-1 items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsDrawerOpen((v) => !v);
                }}
                className={`px-2 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${isDrawerOpen
                  ? 'bg-amber-400/25 text-amber-200'
                  : 'text-amber-100 hover:bg-amber-400 hover:text-black'
                  }`}
                title="เปิด/ปิดกระดานอันดับ"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden xl:inline">อันดับ</span>
              </button>
              {currentUserId && currentUserId > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsContractBoardDailyNotice(false);
                    setIsContractBoardOpen(true);
                  }}
                  className="px-2 py-1 rounded-lg text-xs font-extrabold text-amber-200 hover:bg-amber-400 hover:text-black transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
                  title="เปิดดูบอร์ดเควสพิเศษ (สัญญาลดน้ำหนัก 10 กก. & เดิมพัน)"
                >
                  <span>📋</span>
                  <span className="hidden xl:inline">เควสพิเศษ</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  openFeedbackModal();
                }}
                className="px-2 py-1 rounded-lg text-xs font-extrabold text-cyan-200 hover:bg-cyan-400 hover:text-black transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
                title="แจ้งบั๊ก / เสนอไอเดียปรับปรุงเกม (Beta Feedback)"
              >
                <span>💬</span>
                <span className="hidden xl:inline">Feedback</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const idx = QUALITY_MODE_OPTIONS.findIndex((o) => o.id === qualityMode);
                  const next = QUALITY_MODE_OPTIONS[(idx + 1) % QUALITY_MODE_OPTIONS.length];
                  handleChangeQualityMode(next.id);
                  showToast('⚡', `โหมดกราฟิก: ${next.label}`, 'ปรับความละเอียดและเอฟเฟกต์ 3D เรียบร้อยแล้ว');
                }}
                className="px-2 py-1 rounded-lg text-xs font-extrabold text-amber-200 hover:bg-amber-400 hover:text-black transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
                title={`สลับโหมดกราฟิก 3D (ปัจจุบัน: ${QUALITY_MODE_OPTIONS.find((o) => o.id === qualityMode)?.label || 'อัตโนมัติ'})`}
              >
                <span>⚡</span>
                <span className="text-[10px]">
                  {QUALITY_MODE_OPTIONS.find((o) => o.id === qualityMode)?.short || 'Auto'}
                </span>
              </button>
              <button
                type="button"
                onClick={toggleMusic}
                className={`px-2 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${isMusicOn
                  ? 'bg-amber-400 text-black'
                  : 'text-amber-100 hover:bg-amber-400 hover:text-black'
                  }`}
                title={
                  festival.isWorldActive && festival.definition
                    ? festival.definition.bgm.buttonTitle
                    : 'เปิด/ปิดเพลง All I Want for Christmas Is You (เปียโนบรรเลง)'
                }
              >
                <span>{isMusicOn ? '🔊' : '🔇'}</span>
                <span className="hidden xl:inline">
                  {festival.isWorldActive && festival.definition
                    ? festival.definition.bgm.buttonLabel
                    : '🎄 Christmas'}
                </span>
              </button>
              {players.some((pl) => pl.id === currentUserId) && (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-2 py-1 rounded-lg text-xs font-extrabold text-amber-200 hover:bg-rose-500 hover:text-white transition cursor-pointer flex items-center justify-center"
                  title="ออกจากตัวละคร / สลับบัญชี"
                  aria-label="ออกจากตัวละคร / สลับบัญชี"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen((v) => !v)}
                className={`px-2 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center justify-center ${isMobileMenuOpen
                  ? 'bg-amber-400 text-black'
                  : 'text-amber-100 hover:bg-amber-400/20 hover:text-amber-200'
                  }`}
                aria-label="ตั้งค่าเพิ่มเติมและจอยสัมผัส"
                title="เมนูเพิ่มเติม & สวิตช์จอยสัมผัส"
              >
                <Menu className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Mobile (<768) & iPad Portrait/Tablet (768–1023): Compact [📋] [🏆] [☰] */}
            <div className="flex lg:hidden items-center gap-1 shrink-0">
              {currentUserId && currentUserId > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsContractBoardDailyNotice(false);
                    setIsContractBoardOpen(true);
                  }}
                  className={`rpg-panel rounded-xl px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap ${isContractBoardOpen ? 'ring-2 ring-amber-300 text-amber-300' : 'text-amber-100'
                    }`}
                  aria-label="เปิดดูบอร์ดเควสพิเศษ"
                  title="เปิดดูบอร์ดเควสพิเศษ (สัญญา & เดิมพัน)"
                >
                  <span>📋</span>
                  <span className="hidden md:inline">เควสพิเศษ</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsDrawerOpen((v) => !v);
                }}
                className={`rpg-panel rounded-xl px-2.5 py-1.5 text-xs font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap ${isDrawerOpen ? 'ring-2 ring-amber-300 text-amber-300' : 'text-amber-100'
                  }`}
                aria-label="เปิด/ปิดกระดานอันดับ"
                title="เปิด/ปิดกระดานอันดับ"
              >
                <Trophy className="w-4 h-4 text-amber-400" />
                <span className="hidden md:inline">อันดับ</span>
              </button>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen((v) => !v)}
                aria-expanded={isMobileMenuOpen}
                className={`rpg-panel rounded-xl px-2.5 py-1.5 text-xs font-extrabold flex items-center cursor-pointer ${isMobileMenuOpen ? 'ring-2 ring-amber-300 text-amber-300' : 'text-amber-100'
                  }`}
                aria-label="เมนูเพิ่มเติม"
                title="เมนูเพิ่มเติม"
              >
                <Menu className="w-4 h-4" />
              </button>
            </div>

            {/* Unified ☰ Dropdown Popover (Secondary Controls on Mobile/iPad + Touch Gamepad Toggle on ALL Devices) */}
            {isMobileMenuOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] w-60 max-h-[calc(100dvh-var(--header-h,56px)-24px)] overflow-y-auto rpg-panel rounded-2xl p-2.5 space-y-1.5 shadow-2xl z-40">
                {currentUserProfile && (
                  <div className="grid grid-cols-2 gap-1.5 pb-1.5 border-b border-amber-500/30 lg:hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        openWardrobeModal(currentUserProfile, 'gacha');
                      }}
                      className="py-2 px-2 rounded-xl bg-gradient-to-r from-fuchsia-600 via-amber-400 to-cyan-400 text-black border border-white text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>🎰</span>
                      <span>Gacha</span>
                      {(currentUserProfile.gachaTickets ?? 0) > 0 && (
                        <span className="text-[10px] bg-slate-950/85 text-amber-300 px-1.5 py-0.2 rounded-full border border-amber-300">
                          🎫{currentUserProfile.gachaTickets}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        openWardrobeModal(currentUserProfile, 'armor');
                      }}
                      className="py-2 px-2 rounded-xl rpg-btn-blue text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>👕</span>
                      <span>แต่งตัว</span>
                    </button>
                  </div>
                )}

                {/* Touch Virtual Gamepad Switch (Works on Mobile, iPad, iPad Pro 12.9", & PC!) */}
                <button
                  type="button"
                  onClick={() => {
                    const nextOn = !showTouchGamepad;
                    handleToggleVirtualGamepad();
                    showToast(
                      '🕹️',
                      nextOn ? 'เปิดจอยสัมผัสแล้ว' : 'ปิดจอยสัมผัสแล้ว',
                      nextOn
                        ? 'แสดงจอยอนาล็อกและปุ่มโต้ตอบบนหน้าจอเมื่อเดินเล่น'
                        : 'ซ่อนจอยสัมผัส (ใช้คีย์บอร์ด WASD หรือแตะพื้นเพื่อเดินได้)'
                    );
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-900/90 border border-amber-400/40 text-amber-100 text-xs font-extrabold flex items-center justify-between gap-2 cursor-pointer hover:border-amber-300 transition"
                >
                  <span className="flex items-center gap-1.5">
                    <span>🕹️</span>
                    <span>จอยสัมผัส</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${showTouchGamepad
                      ? 'bg-emerald-400 text-slate-950 border-white'
                      : 'bg-slate-800 text-slate-300 border-slate-600'
                      }`}
                  >
                    {showTouchGamepad ? 'เปิด' : 'ปิด'}
                  </span>
                </button>

                {canTogglePetWalk && (
                  <button
                    type="button"
                    disabled={togglingRoam}
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      void handleToggleRoam();
                    }}
                    className={`w-full py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer border disabled:opacity-55 ${isCurrentUserWalkingPet
                      ? 'bg-emerald-500 text-black border-white'
                      : 'bg-amber-300 text-black border-white'
                      }`}
                  >
                    <span>{isCurrentUserWalkingPet ? '🏁' : '🐾'}</span>
                    <span>
                      {isCurrentUserWalkingPet ? 'ส่งสัตว์เลี้ยงกลับลู่' : 'พาสัตว์เลี้ยงเดินเล่น'}
                    </span>
                  </button>
                )}

                {currentUserId && currentUserId > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setViewingHouseOwnerId(null);
                      setSelectedHousePlotIndex(null);
                      setIsHouseModalOpen(true);
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-700/85 hover:bg-emerald-600 text-white border border-emerald-300 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>🏡</span>
                    <span className="inline-flex items-center gap-1">
                      {islandHouses.some((h) => h.userId === currentUserId) ? (
                        'เข้าบ้านส่วนตัว 3D'
                      ) : (
                        <>
                          <span>ซื้อบ้าน 3D (1,500</span>
                          <GoldCoinIcon size={13} />
                          <span>)</span>
                        </>
                      )}
                    </span>
                  </button>
                )}

                <div className="lg:hidden space-y-1.5">
                  <div className="text-[10px] font-extrabold text-amber-300/90 px-1.5 pb-1 border-b border-amber-500/30">
                    ⚡ โหมดกราฟิก 3D
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {QUALITY_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          handleChangeQualityMode(opt.id);
                          showToast('⚡', `โหมดกราฟิก: ${opt.label}`, 'ปรับความละเอียดและเอฟเฟกต์ 3D เรียบร้อย');
                        }}
                        className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold border cursor-pointer transition ${qualityMode === opt.id
                          ? 'bg-amber-400 text-black border-white'
                          : 'bg-slate-900/90 text-amber-100 border-slate-700'
                          }`}
                      >
                        {opt.short}
                      </button>
                    ))}
                  </div>
                </div>

                <a
                  href="/steps"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="w-full text-left px-2.5 py-2 rounded-xl bg-emerald-950/90 border border-emerald-400/50 text-emerald-200 text-xs font-extrabold flex items-center gap-2 cursor-pointer"
                >
                  <span>⚡</span>
                  <span>หน้ากรอกก้าวด่วน (ไร้ 3D)</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    openFeedbackModal();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-xl bg-slate-900/80 text-cyan-200 text-xs font-extrabold flex items-center gap-2 cursor-pointer lg:hidden"
                >
                  <span>💬</span>
                  <span>แจ้งบั๊ก / Feedback</span>
                </button>

                <FestivalMobileMenuItem
                  festival={festival}
                  onAfterToggle={() => setIsMobileMenuOpen(false)}
                />

                <button
                  type="button"
                  onClick={() => {
                    toggleMusic();
                    setIsMobileMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-xl bg-slate-900/80 text-amber-100 text-xs font-extrabold flex items-center gap-2 cursor-pointer lg:hidden"
                >
                  <span>{isMusicOn ? '🔊' : '🔇'}</span>
                  <span>
                    {isMusicOn
                      ? festival.isWorldActive && festival.definition
                        ? festival.definition.bgm.mobileOnLabel
                        : 'ปิดเพลง Christmas (บรรเลง)'
                      : festival.isWorldActive && festival.definition
                        ? festival.definition.bgm.mobileOffLabel
                        : 'เปิดเพลง Christmas (บรรเลง)'}
                  </span>
                </button>

                {players.some((pl) => pl.id === currentUserId) && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      handleSignOut();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-xl bg-rose-950/80 text-rose-200 text-xs font-extrabold flex items-center gap-2 cursor-pointer lg:hidden"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>ออกจากตัวละคร / สลับบัญชี</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <IslandScoreboardDrawer
        isOpen={isDrawerOpen}
        rankedPlayers={rankedPlayers}
        petWalkingUserIds={petWalkingUserIds}
        activeSeason={activeSeason}
        onOpenStepAdmin={() => {
          setAdminStepTargetInput(String(activeSeason?.stepTarget || 300000));
          setAdminPinInput('');
          setAdminStepError('');
          setIsStepAdminOpen(true);
        }}
        onOpenMonthlyHistory={() => setIsMonthlyHistoryOpen(true)}
        onFocusPlayer={focusOnCharacter}
        onCloseMobileDrawer={() => setIsDrawerOpen(false)}
      />

      {walkingSpectatorId === null && (
        <div className="fixed bottom-3 left-3 z-20 pointer-events-none hidden xl:block">
          <div className="rpg-panel rounded-xl px-3 py-1.5 text-[11px] font-bold text-amber-200 flex items-center gap-1.5">
            <span>🖱️ ลากหมุน</span>
            <span>•</span>
            <span>🔍 ซูม</span>
            <span>•</span>
            <span>👆 คลิกผู้กล้า</span>
            <span>•</span>
            <span>🤚 ลูบพุง!</span>
          </div>
        </div>
      )}

      <CompetitorProgressHud
        me={rankedPlayers.find((pl) => pl.id === currentUserId)}
        defaultStepTarget={activeSeason?.stepTarget ?? 300000}
        monthKey={activeSeason?.monthKey}
        isWalkingFree={walkingSpectatorId !== null}
        hideForTouchGamepad={showTouchGamepad}
        onInspectPlayer={(pl) => setActionTargetPlayer(pl as Player)}
      />

      <MonthlyHistoryModal
        isOpen={isMonthlyHistoryOpen}
        onClose={() => setIsMonthlyHistoryOpen(false)}
      />

      {isFeedbackOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="rpg-panel rounded-2xl max-w-lg w-full max-h-[88dvh] flex flex-col p-5 relative">
            <button
              onClick={() => setIsFeedbackOpen(false)}
              className="absolute top-3.5 right-3.5 w-8 h-8 bg-rose-600 text-white rounded-lg flex items-center justify-center font-bold cursor-pointer"
            >
              ✕
            </button>

            <div className="flex items-center gap-2.5 mb-3 pr-8">
              <span className="text-3xl">💬</span>
              <div>
                <h3 className="font-[family-name:var(--font-kanit)] text-xl font-extrabold text-amber-300 leading-tight">
                  Beta Feedback &amp; เสนอไอเดีย
                </h3>
                <p className="text-xs text-amber-100/80 font-medium">
                  พบบั๊ก กระตุก หรืออยากได้สัตว์ขี่/ฟีเจอร์อะไรใหม่ แจ้งไว้ตรงนี้ได้เลย!
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => setFeedbackTab('submit')}
                className={`py-2 rounded-xl text-xs font-extrabold border-2 cursor-pointer transition ${feedbackTab === 'submit'
                  ? 'bg-amber-400 text-black border-white'
                  : 'bg-slate-900/80 text-amber-100 border-slate-700'
                  }`}
              >
                ✍️ ส่งเรื่อง (+5 <GoldCoinIcon size={13} />/วัน)
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedbackTab('board');
                  void loadFeedbackItems();
                }}
                className={`py-2 rounded-xl text-xs font-extrabold border-2 cursor-pointer transition ${feedbackTab === 'board'
                  ? 'bg-cyan-400 text-black border-white'
                  : 'bg-slate-900/80 text-amber-100 border-slate-700'
                  }`}
              >
                📋 กระดานติดตาม ({feedbackItems.length})
              </button>
            </div>

            {feedbackTab === 'submit' ? (
              <form onSubmit={handleFeedbackSubmit} className="space-y-3 overflow-y-auto pr-1">
                <div>
                  <label className="block text-xs font-bold text-amber-200 mb-1.5">
                    เลือกหมวดหมู่
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'bug', label: '🐛 แจ้งบั๊ก/กระตุก' },
                        { id: 'idea', label: '💡 เสนอไอเดีย' },
                        { id: 'cosmetic', label: '🎨 พรอพ/สัตว์ขี่' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setFeedbackCategory(cat.id)}
                        className={`py-2 px-2 rounded-xl border-2 text-[11px] font-extrabold cursor-pointer transition ${feedbackCategory === cat.id
                          ? 'bg-amber-400 text-black border-white'
                          : 'bg-slate-900 text-amber-100 border-slate-700'
                          }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-amber-200 mb-1">
                    รายละเอียดปัญหา หรือ ข้อเสนอแนะ
                  </label>
                  <textarea
                    rows={4}
                    maxLength={500}
                    required
                    value={feedbackMessage}
                    onChange={(e) => setFeedbackMessage(e.target.value)}
                    placeholder="เช่น เปิดใน iPad แล้วตรงป้ายชื่อซ้อนกัน, อยากได้สัตว์ขี่แพนด้า หรือ อยากให้มีระบบ..."
                    className="w-full bg-slate-900 text-amber-100 placeholder:text-slate-500 border-2 border-amber-400/80 rounded-xl p-3 text-xs font-medium resize-none"
                  />
                  <div className="flex items-center justify-between text-[10px] text-amber-100/65 mt-1">
                    <span>📱 แนบข้อมูลอุปกรณ์ให้อัตโนมัติ: {getDeviceSummary()}</span>
                    <span>{feedbackMessage.length}/500</span>
                  </div>
                </div>

                <div className="bg-emerald-950/70 border border-emerald-400/60 rounded-xl px-3 py-2 text-[11px] font-bold text-emerald-200">
                  🎁 ผู้เล่นที่ล็อกอินจะได้รับโบนัส <span className="text-amber-300">+5 <GoldCoinIcon size={13} /> Gacha</span> ทันทีเมื่อส่งฟีดแบ็ก (สูงสุดวันละ 1 ครั้ง)
                </div>

                {feedbackError && (
                  <div className="bg-rose-600 text-white border-2 border-amber-300 rounded-xl p-2 text-xs font-bold text-center">
                    {feedbackError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingFeedback}
                  className="w-full rpg-btn-green font-[family-name:var(--font-kanit)] font-extrabold text-sm py-2.5 rounded-xl cursor-pointer"
                >
                  {submittingFeedback ? 'กำลังส่ง...' : '🚀 ส่ง Beta Feedback'}
                </button>
              </form>
            ) : (
              <div className="overflow-y-auto space-y-2 pr-1 flex-1 min-h-[220px]">
                {loadingFeedback ? (
                  <p className="text-xs text-center py-8 text-amber-100/70 font-bold">
                    กำลังโหลดรายการ...
                  </p>
                ) : feedbackItems.length === 0 ? (
                  <p className="text-xs text-center py-8 text-amber-100/70 font-bold">
                    ยังไม่มีรายการแจ้งปัญหา กดแท็บ &quot;ส่งเรื่อง&quot; เพื่อเป็นคนแรกได้เลย!
                  </p>
                ) : (
                  feedbackItems.map((it) => {
                    const catBadge =
                      it.category === 'idea'
                        ? { text: '💡 ไอเดีย', cls: 'bg-sky-600/90 text-white border-sky-300' }
                        : it.category === 'cosmetic'
                          ? { text: '🎨 พรอพ/สัตว์ขี่', cls: 'bg-fuchsia-600/90 text-white border-fuchsia-300' }
                          : { text: '🐛 บั๊ก/กระตุก', cls: 'bg-rose-600/90 text-white border-rose-300' };
                    return (
                      <div
                        key={it.id}
                        className={`rounded-xl p-3 border-2 space-y-1.5 ${it.status === 'resolved'
                          ? 'bg-emerald-950/45 border-emerald-500/60'
                          : 'bg-slate-900/85 border-slate-700'
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
                            <span>{it.userEmoji}</span>
                            <span>{it.userName}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full border ${catBadge.cls}`}>
                              {catBadge.text}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggleFeedbackStatus(it.id, it.status)}
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border cursor-pointer ${it.status === 'resolved'
                                ? 'bg-emerald-500 text-black border-white'
                                : 'bg-amber-500/20 text-amber-200 border-amber-400/70 hover:bg-amber-400 hover:text-black'
                                }`}
                              title="คลิกเพื่อสลับสถานะ รอตรวจสอบ / แก้ไขแล้ว"
                            >
                              {it.status === 'resolved' ? '✅ แก้ไขแล้ว' : '⏳ รอตรวจสอบ'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteFeedback(it.id)}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-rose-900/70 hover:bg-rose-600 text-rose-200 cursor-pointer"
                              title="ลบรายการนี้"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-amber-50/95 whitespace-pre-wrap leading-relaxed">
                          {it.message}
                        </p>
                        <div className="flex items-center justify-between text-[10px] text-amber-100/55">
                          <span>{it.deviceInfo || 'Unknown device'}</span>
                          <span>#{it.id}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {isLogOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="rpg-panel rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 relative">
            <button
              onClick={() => setIsLogOpen(false)}
              className="absolute top-3.5 right-3.5 w-8 h-8 bg-rose-600 text-white rounded-lg flex items-center justify-center font-bold cursor-pointer"
            >
              ✕
            </button>

            {(() => {
              const gMeta = getGoalTypeMeta(selectedPlayerObj?.goalType);
              const mySteps = selectedPlayerObj?.stepCount ?? 0;
              const myStepTarget =
                selectedPlayerObj?.stepTarget ?? activeSeason?.stepTarget ?? 300000;
              const myStepPct =
                selectedPlayerObj?.stepProgressPct ??
                Math.round((mySteps / Math.max(1, myStepTarget)) * 1000) / 10;
              const mySidePct = selectedPlayerObj?.sideGoalProgressPct ?? 0;

              return (
                <>
                  <div className="flex items-center gap-2.5 mb-3">
                    <span className="text-3xl">{logTab === 'steps' ? '👟' : gMeta.icon}</span>
                    <div>
                      <h3 className="font-[family-name:var(--font-kanit)] text-xl font-extrabold text-amber-300">
                        {logTab === 'steps'
                          ? 'บันทึกก้าวเดิน Step Challenge'
                          : 'บันทึกผลภารกิจรอง (Side Quest)'}
                      </h3>
                      <p className="text-[11px] text-amber-100/80 font-medium">
                        {logTab === 'steps' ? (
                          <>
                            บันทึกก้าวเดินครั้งแรกของวันรับ +10 <GoldCoinIcon size={12} /> • รีเซ็ตยอดก้าวอัตโนมัติทุกวันที่ 1 (00:00 น.) • โบนัสล็อกอิน 07:00 น. (1,000 ก้าว = 1 <GoldCoinIcon size={12} />)
                          </>
                        ) : (
                          <>
                            บันทึกผลครั้งแรกของวันรับโบนัส +10 <GoldCoinIcon size={12} /> (แชร์ร่วมกับก้าวเดิน)
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleWeightSubmit} className="space-y-3.5">
                    {selectedPlayerObj && (
                      <div className="rpg-panel-wood rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                        <span className="font-extrabold text-sm text-amber-200 truncate">
                          {selectedPlayerObj.emoji} {selectedPlayerObj.name}
                        </span>
                        {logTab === 'steps' ? (
                          <span className="text-xs font-bold text-emerald-300 shrink-0">
                            {mySteps.toLocaleString()} / {myStepTarget.toLocaleString()} ก้าว ({myStepPct}%)
                          </span>
                        ) : selectedPlayerObj.id === currentUserId &&
                          (selectedPlayerObj.currentVal ?? selectedPlayerObj.currentWeight) !== undefined ? (
                          <span className="text-xs font-bold text-amber-100 shrink-0">
                            ปัจจุบัน {selectedPlayerObj.currentVal ?? selectedPlayerObj.currentWeight} / เป้า{' '}
                            {selectedPlayerObj.targetVal ?? selectedPlayerObj.goalWeight} {gMeta.unit} ({mySidePct}%)
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-amber-100 shrink-0">
                            ความคืบหน้า {mySidePct}%
                          </span>
                        )}
                      </div>
                    )}

                    {logTab === 'steps' ? (
                      (() => {
                        const effectiveSyncedToday = todaySyncedSteps;
                        const parsedTypedSteps =
                          stepInput.trim() !== '' && !Number.isNaN(Number(stepInput))
                            ? Math.round(Number(stepInput))
                            : null;
                        const liveDelta =
                          stepInputMode === 'daily_sync' && parsedTypedSteps !== null
                            ? Math.max(0, parsedTypedSteps - effectiveSyncedToday)
                            : null;
                        const originUrl =
                          typeof window !== 'undefined' ? window.location.origin : '';
                        const shortcutEndpointUrl = syncKey
                          ? `${originUrl}/api/health-sync?key=${syncKey}`
                          : `${originUrl}/api/health-sync`;
                        const quickStepPageUrl = syncKey
                          ? `${originUrl}/steps?key=${syncKey}`
                          : `${originUrl}/steps`;
                        const androidMacroDroidUrl = syncKey
                          ? `${originUrl}/api/health-sync?key=${syncKey}&source=android_shortcut&steps=[step_count]`
                          : `${originUrl}/api/health-sync?source=android_shortcut&steps=[step_count]`;
                        const maskedKey =
                          syncKey.length > 10
                            ? `${syncKey.slice(0, 6)}••••••••••••${syncKey.slice(-4)}`
                            : 'กำลังสร้างรหัส...';

                        return (
                          <div className="space-y-3">
                            {/* การ์ดทางลัดเปิดไวไร้ 3D สำหรับมือถือ/Android */}
                            <div className="bg-gradient-to-r from-emerald-950/90 via-slate-900 to-teal-950/90 border border-emerald-400/60 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div className="min-w-0 text-left">
                                <div className="text-[11.5px] font-extrabold text-emerald-300 flex items-center gap-1">
                                  <span>⚡</span>
                                  <span>หน้ากรอกก้าวด่วน (ไร้ 3D โหลดไว &lt;0.2 วิ)</span>
                                </div>
                                <p className="text-[10.5px] text-amber-100/75 leading-snug">
                                  ปักหมุดไว้หน้าจอมือถือ กดปุ๊บพิมพ์ก้าว/แนบรูปได้เลย ไม่ต้องรอโหลดเกาะ 3D!
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={!syncKey && loadingSyncStatus}
                                  onClick={() => handleCopySyncText(quickStepPageUrl, 'quick_url')}
                                  className="flex-1 sm:flex-initial bg-emerald-400 hover:bg-emerald-300 text-slate-950 border border-black shadow-[0_2px_0_#000] rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                                >
                                  {copiedSyncField === 'quick_url' ? '✅ คัดลอกแล้ว!' : '📋 คัดลอกลิงก์ด่วน'}
                                </button>
                                <a
                                  href={quickStepPageUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="bg-slate-800 hover:bg-slate-700 text-amber-200 border border-amber-400/50 rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold"
                                >
                                  ↗ เปิด
                                </a>
                              </div>
                            </div>

                            {/* แถบสลับโหมดชัดเจน: บันทึกเอง vs ทางลัด/ซิงก์อัตโนมัติ (iOS & Android) */}
                            <div className="grid grid-cols-2 gap-1.5 bg-slate-950/90 p-1 rounded-xl border border-slate-700">
                              <button
                                type="button"
                                onClick={() => {
                                  setStepEntryView('manual');
                                  setModalError('');
                                }}
                                className={`rounded-lg py-2 px-2 text-xs font-extrabold transition cursor-pointer ${stepEntryView === 'manual'
                                  ? 'bg-emerald-400 text-slate-950 shadow-[0_2px_0_#000]'
                                  : 'text-amber-100/75 hover:text-white'
                                  }`}
                              >
                                ✍️ กรอกเอง / แนบรูป
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setStepEntryView('ios_auto');
                                  setModalError('');
                                }}
                                className={`rounded-lg py-2 px-2 text-xs font-extrabold transition cursor-pointer ${stepEntryView === 'ios_auto'
                                  ? 'bg-sky-400 text-slate-950 shadow-[0_2px_0_#000]'
                                  : 'text-sky-200/80 hover:text-white'
                                  }`}
                              >
                                ⚡ ซิงก์อัตโนมัติ (iOS/Android)
                              </button>
                            </div>

                            {/* สรุปยอดก้าวที่ซิงก์แล้วของวันนี้ */}
                            <div className="flex items-center justify-between bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-1.5 text-[11px]">
                              <span className="text-amber-100/80 font-bold">ยอดก้าวที่บันทึกแล้ววันนี้</span>
                              <span className="font-extrabold text-emerald-300">
                                {effectiveSyncedToday.toLocaleString()} ก้าว
                              </span>
                            </div>

                            {stepEntryView === 'manual' ? (
                              /* ==================== TAB 1: MANUAL / SCREENSHOT ==================== */
                              <div className="space-y-3">
                                <input
                                  ref={healthFileInputRef}
                                  type="file"
                                  accept="image/*"
                                  onChange={handleHealthScreenshotChange}
                                  className="hidden"
                                />

                                {/* ทางเลือก A: แนบรูปแคปหน้าจอ */}
                                <div className="bg-slate-950/80 border border-emerald-500/45 rounded-xl p-3 space-y-2">
                                  <div className="text-xs font-extrabold text-emerald-300">
                                    วิธีที่ 1: แคปหน้าจอแอปสุขภาพมาแนบ (ง่ายสุด ไม่ต้องพิมพ์เอง)
                                  </div>
                                  <button
                                    type="button"
                                    disabled={ocrScanning || submitting}
                                    onClick={() => healthFileInputRef.current?.click()}
                                    className="w-full bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 text-slate-950 border-2 border-black shadow-[0_3px_0_#000] active:translate-y-0.5 rounded-xl py-2.5 px-3 flex items-center justify-center gap-2 font-[family-name:var(--font-kanit)] font-extrabold text-xs sm:text-sm cursor-pointer disabled:opacity-60"
                                  >
                                    <span className="text-base">{ocrScanning ? '🤖' : '📸'}</span>
                                    <span>
                                      {ocrScanning
                                        ? 'AI กำลังอ่านยอดก้าวจากรูป...'
                                        : 'เลือกรูปแคปหน้าจอแอปสุขภาพ'}
                                    </span>
                                  </button>
                                  <p className="text-[10.5px] text-amber-100/65 text-center">
                                    รองรับทุกแอปทั้ง Android และ iPhone (Samsung Health, Google Fit, Apple Health, Garmin ฯลฯ)
                                  </p>

                                  {ocrResult && (
                                    <div className="bg-emerald-950/70 border border-emerald-400/70 rounded-xl p-2.5 flex items-center gap-2.5">
                                      {ocrPreviewUrl && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                          src={ocrPreviewUrl}
                                          alt="Health screenshot preview"
                                          className="w-11 h-14 object-cover rounded-lg border border-emerald-300/60 shrink-0"
                                        />
                                      )}
                                      <div className="min-w-0 flex-1 text-left">
                                        <div className="text-xs font-extrabold text-emerald-300 truncate">
                                          ✅ อ่านได้ {ocrResult.steps.toLocaleString()} ก้าว
                                          {ocrResult.appName ? ` (${ocrResult.appName})` : ''}
                                        </div>
                                        <div className="text-[11px] font-bold text-amber-200 leading-snug">
                                          {ocrResult.steps > effectiveSyncedToday
                                            ? `จะบวกเพิ่มให้ +${(
                                              ocrResult.steps - effectiveSyncedToday
                                            ).toLocaleString()} ก้าว กดปุ่มบันทึกด้านล่างได้เลย!`
                                            : `ยอดวันนี้บันทึกครบ ${effectiveSyncedToday.toLocaleString()} ก้าวแล้ว`}
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {/* ทางเลือก B: พิมพ์ตัวเลขเอง */}
                                <div className="bg-slate-950/80 border border-slate-700 rounded-xl p-3 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <label className="text-xs font-extrabold text-amber-200">
                                      {stepInputMode === 'daily_sync'
                                        ? 'วิธีที่ 2: พิมพ์ยอดก้าวของวันนี้'
                                        : stepInputMode === 'add'
                                          ? 'พิมพ์จำนวนก้าวที่ต้องการบวกเพิ่ม (+ก้าว)'
                                          : 'พิมพ์ยอดก้าวสะสมรวมทั้งซีซั่น'}
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => setShowAdvancedStepMode((v) => !v)}
                                      className="text-[10.5px] font-bold text-sky-300 hover:underline cursor-pointer shrink-0"
                                    >
                                      {showAdvancedStepMode ? 'ซ่อนตัวเลือก' : '⚙️ เปลี่ยนวิธีคิดเลข'}
                                    </button>
                                  </div>

                                  {showAdvancedStepMode && (
                                    <div className="grid grid-cols-3 gap-1.5 pb-1">
                                      <button
                                        type="button"
                                        onClick={() => setStepInputMode('daily_sync')}
                                        className={`rounded-lg py-1.5 px-1 text-[10.5px] font-extrabold border cursor-pointer transition ${stepInputMode === 'daily_sync'
                                          ? 'bg-amber-300 text-black border-white'
                                          : 'bg-slate-900 text-amber-100/75 border-slate-700'
                                          }`}
                                      >
                                        ยอดวันนี้ (แนะนำ)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setStepInputMode('add')}
                                        className={`rounded-lg py-1.5 px-1 text-[10.5px] font-extrabold border cursor-pointer transition ${stepInputMode === 'add'
                                          ? 'bg-emerald-400 text-black border-white'
                                          : 'bg-slate-900 text-amber-100/75 border-slate-700'
                                          }`}
                                      >
                                        + บวกเพิ่มเอง
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setStepInputMode('set')}
                                        className={`rounded-lg py-1.5 px-1 text-[10.5px] font-extrabold border cursor-pointer transition ${stepInputMode === 'set'
                                          ? 'bg-sky-400 text-black border-white'
                                          : 'bg-slate-900 text-amber-100/75 border-slate-700'
                                          }`}
                                      >
                                        แก้ยอดรวมซีซั่น
                                      </button>
                                    </div>
                                  )}

                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    required
                                    value={stepInput}
                                    onChange={(e) => {
                                      const thaiDigits = '๐๑๒๓๔๕๖๗๘๙';
                                      let val = e.target.value;
                                      for (let i = 0; i < 10; i++) {
                                        val = val.replaceAll(thaiDigits[i], String(i));
                                      }
                                      val = val.replace(/[^0-9]/g, '');
                                      setStepInput(val);
                                      setStepSyncSource(
                                        ocrResult && val !== '' && Number(val) === ocrResult.steps
                                          ? 'ocr_screenshot'
                                          : 'web_daily_sync'
                                      );
                                    }}
                                    placeholder={
                                      stepInputMode === 'daily_sync'
                                        ? 'ดูเลขก้าววันนี้จากแอปสุขภาพแล้วพิมพ์เลย เช่น 8500'
                                        : stepInputMode === 'add'
                                          ? 'เช่น 3500'
                                          : 'เช่น 45000'
                                    }
                                    className="w-full bg-slate-900 text-emerald-300 placeholder:text-slate-500 border-2 border-emerald-400 rounded-xl px-3 py-2 font-[family-name:var(--font-kanit)] font-extrabold text-center text-base sm:text-lg"
                                  />

                                  {stepInputMode === 'daily_sync' && (
                                    <p className="text-[10.5px] text-amber-100/70 text-center">
                                      {parsedTypedSteps !== null ? (
                                        liveDelta && liveDelta > 0 ? (
                                          <span className="text-emerald-300 font-bold">
                                            ✨ ระบบจะบวกเพิ่มให้เฉพาะส่วนต่าง +{liveDelta.toLocaleString()} ก้าว (ไม่เบิ้ลของเดิม)
                                          </span>
                                        ) : (
                                          <span className="text-amber-200 font-bold">
                                            ℹ️ ยอดนี้ไม่เกินที่บันทึกไว้แล้ววันนี้ ({effectiveSyncedToday.toLocaleString()} ก้าว)
                                          </span>
                                        )
                                      ) : (
                                        'กรอกซ้ำวันละหลายรอบได้สบาย ระบบคำนวณเฉพาะก้าวที่เดินเพิ่มให้เอง'
                                      )}
                                    </p>
                                  )}
                                </div>
                              </div>
                            ) : (
                              /* ==================== TAB 2: AUTO SYNC FOR iOS & ANDROID ==================== */
                              <div className="bg-slate-950/90 border-2 border-sky-500/50 rounded-xl p-3.5 space-y-3 text-left">
                                {/* ตัวสลับระบบปฏิบัติการ Android vs iPhone */}
                                <div className="grid grid-cols-2 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-700">
                                  <button
                                    type="button"
                                    onClick={() => setAutoSyncOsTab('android')}
                                    className={`rounded-lg py-1.5 px-2 text-xs font-extrabold cursor-pointer transition ${autoSyncOsTab === 'android'
                                      ? 'bg-emerald-400 text-slate-950 shadow-[0_2px_0_#000]'
                                      : 'text-emerald-200/80 hover:text-white'
                                      }`}
                                  >
                                    🤖 Android
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAutoSyncOsTab('ios')}
                                    className={`rounded-lg py-1.5 px-2 text-xs font-extrabold cursor-pointer transition ${autoSyncOsTab === 'ios'
                                      ? 'bg-sky-400 text-slate-950 shadow-[0_2px_0_#000]'
                                      : 'text-sky-200/80 hover:text-white'
                                      }`}
                                  >
                                    🍎 iPhone (iOS)
                                  </button>
                                </div>

                                {autoSyncOsTab === 'android' ? (
                                  <div className="space-y-2.5">
                                    <div>
                                      <div className="text-xs font-extrabold text-emerald-300">
                                        🤖 3 ทางเลือกส่งก้าวไวบน Android (ไม่ต้องรอโหลด 3D)
                                      </div>
                                      <p className="text-[11px] text-amber-100/75 mt-0.5">
                                        เลือกวิธีที่ถนัดที่สุดได้เลย ตั้งค่าครั้งเดียวใช้ได้ตลอดทั้งซีซั่น!
                                      </p>
                                    </div>

                                    {/* ทางเลือก 1: ปักหมุดหน้าเว็บ /steps ไร้ 3D */}
                                    <div className="bg-slate-900 border border-emerald-400/40 rounded-xl p-2.5 space-y-1.5">
                                      <div className="text-[11px] font-extrabold text-emerald-300">
                                        1) ง่ายสุด (ไม่ต้องลงแอปเพิ่ม): ปักหมุดหน้าด่วนไว้บนจอมือถือ
                                      </div>
                                      <p className="text-[10.5px] text-amber-50/85 leading-snug">
                                        กดปุ่มเปิดหน้าด่วนด้านบนใน Chrome → แตะเมนู <b>⋮</b> → เลือก{' '}
                                        <b>“เพิ่มลงในหน้าจอหลัก”</b> จะได้ไอคอนกดเข้ากรอกก้าว/แนบรูปใน 0.2 วินาที!
                                      </p>
                                    </div>

                                    {/* ทางเลือก 2: HTTP Shortcuts Widget */}
                                    <div className="bg-slate-900 border border-amber-400/40 rounded-xl p-2.5 space-y-2">
                                      <div className="text-[11px] font-extrabold text-amber-300">
                                        2) ปุ่มลัดเด้งกรอกตัวเลขบนจอโฮม (ไม่ต้องเปิดเบราว์เซอร์เลย!)
                                      </div>
                                      <p className="text-[10.5px] text-amber-50/85 leading-snug">
                                        โหลดแอปฟรี <b>HTTP Shortcuts</b> จาก Play Store (ไม่มีโฆษณา) → กดดาวน์โหลดไฟล์ตั้งค่าด้านล่างไป <b>Import From File</b> แล้ววางปุ่มไว้หน้าจอหลักได้เลย!
                                      </p>
                                      <button
                                        type="button"
                                        disabled={!syncKey || loadingSyncStatus}
                                        onClick={() =>
                                          handleDownloadAndroidHttpShortcut(
                                            originUrl,
                                            syncKey,
                                            selectedPlayerObj?.name || ''
                                          )
                                        }
                                        className="w-full bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-black shadow-[0_2px_0_#000] rounded-xl py-2 px-3 text-xs font-extrabold cursor-pointer disabled:opacity-50 transition"
                                      >
                                        {loadingSyncStatus
                                          ? 'กำลังเตรียมไฟล์ตั้งค่า...'
                                          : '📥 ดาวน์โหลดไฟล์ตั้งค่า HTTP Shortcuts (.json)'}
                                      </button>
                                    </div>

                                    {/* ทางเลือก 3: MacroDroid อัตโนมัติรายวัน */}
                                    <div className="bg-slate-900 border border-sky-400/35 rounded-xl p-2.5 space-y-1.5">
                                      <div className="text-[11px] font-extrabold text-sky-300">
                                        3) ส่งก้าวเองอัตโนมัติทุกวันด้วยแอป MacroDroid
                                      </div>
                                      <div className="text-[10.5px] text-amber-50/85 leading-snug space-y-1">
                                        <div>
                                          • ตั้ง <b>Trigger</b> = วัน/เวลา (เช่น ทุกวัน 21:30 น.)
                                        </div>
                                        <div>
                                          • ตั้ง <b>Action</b> = <b>HTTP Request</b> → เลือก Method <b>POST</b> แล้ววาง URL ด้านล่าง (เปลี่ยน <code className="bg-slate-800 px-1 rounded text-emerald-300">[step_count]</code> เป็นตัวแปรก้าวเดินในเครื่อง)
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={!syncKey || loadingSyncStatus}
                                        onClick={() =>
                                          handleCopySyncText(androidMacroDroidUrl, 'android_url')
                                        }
                                        className="w-full bg-sky-400 hover:bg-sky-300 text-slate-950 border-2 border-black shadow-[0_2px_0_#000] rounded-xl py-1.5 px-3 text-[11px] font-extrabold cursor-pointer disabled:opacity-50 transition"
                                      >
                                        {copiedSyncField === 'android_url'
                                          ? '✅ คัดลอก URL สำหรับ Android แล้ว!'
                                          : '🔗 คัดลอก URL ซิงก์ก้าวสำหรับ MacroDroid'}
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="space-y-3">
                                    <div>
                                      <div className="text-xs font-extrabold text-sky-300">
                                        🍎 ตั้งค่าครั้งเดียว ให้ iPhone ส่งก้าวเข้าเกมเองอัตโนมัติ
                                      </div>
                                      <p className="text-[11px] text-amber-100/75 mt-0.5">
                                        ใช้แอป <b>คำสั่งลัด (Shortcuts)</b> ที่มีติดเครื่อง iPhone ทุกเครื่อง ไม่ต้องโหลดแอปเพิ่ม
                                      </p>
                                    </div>

                                    {/* ขั้นที่ 1: ปุ่มเดียวจบ */}
                                    <div className="bg-slate-900 border border-sky-400/35 rounded-xl p-2.5 space-y-1.5">
                                      <div className="text-[11px] font-extrabold text-amber-300">
                                        ขั้นที่ 1: คัดลอกลิงก์ส่วนตัวของคุณ
                                      </div>
                                      <button
                                        type="button"
                                        disabled={!syncKey || loadingSyncStatus}
                                        onClick={() => handleCopySyncText(shortcutEndpointUrl, 'url')}
                                        className="w-full bg-sky-400 hover:bg-sky-300 text-slate-950 border-2 border-black shadow-[0_2px_0_#000] rounded-xl py-2 px-3 text-xs font-extrabold cursor-pointer disabled:opacity-50 transition"
                                      >
                                        {loadingSyncStatus
                                          ? 'กำลังเตรียมลิงก์ของคุณ...'
                                          : copiedSyncField === 'url'
                                            ? '✅ คัดลอกลิงก์เรียบร้อย! ไปทำขั้นที่ 2 ต่อเลย'
                                            : '🔗 กดคัดลอกลิงก์ซิงก์ก้าวส่วนตัว'}
                                      </button>
                                    </div>

                                    {/* ขั้นที่ 2: วิธีตั้งในแอป Shortcuts แบบอ่านง่าย */}
                                    <div className="bg-slate-900 border border-slate-700 rounded-xl p-2.5 space-y-2">
                                      <div className="text-[11px] font-extrabold text-amber-300">
                                        ขั้นที่ 2: เปิดแอป “คำสั่งลัด (Shortcuts)” กด + สร้างตามนี้
                                      </div>
                                      <div className="space-y-1.5 text-[11px] text-amber-50/90 leading-snug">
                                        <div className="bg-black/40 rounded-lg px-2.5 py-1.5">
                                          <span className="font-black text-sky-300">1. ดึงก้าววันนี้:</span> เพิ่มคำสั่ง{' '}
                                          <b>ค้นหาตัวอย่างข้อมูลสุขภาพ</b> → เลือก <b>จำนวนก้าว</b> และวันที่เริ่ม{' '}
                                          <b>คือวันนี้</b>
                                        </div>
                                        <div className="bg-black/40 rounded-lg px-2.5 py-1.5">
                                          <span className="font-black text-sky-300">2. รวมยอดก้าว:</span> เพิ่มคำสั่ง{' '}
                                          <b>คำนวณสถิติ</b> → เปลี่ยนเป็น <b>ผลรวม (Sum)</b>
                                        </div>
                                        <div className="bg-black/40 rounded-lg px-2.5 py-1.5 space-y-0.5">
                                          <div>
                                            <span className="font-black text-sky-300">3. ส่งเข้าเว็บ:</span> เพิ่มคำสั่ง{' '}
                                            <b>รับเนื้อหาของ URL</b>
                                          </div>
                                          <div className="pl-3 text-[10.5px] text-sky-200/90">
                                            • ช่อง URL = <b>วางลิงก์ที่คัดลอกจากขั้นที่ 1</b>
                                            <br />• กดลูกศรขยาย เลือกวิธีการเป็น <b>POST</b>
                                            <br />• กดเพิ่มข้อมูลแบบ <b>ข้อความ (Text)</b> ช่องซ้ายพิมพ์{' '}
                                            <code className="bg-slate-800 px-1 rounded text-emerald-300">steps</code>{' '}
                                            ช่องขวาเลือก <b>ผลรวม (Sum)</b>
                                          </div>
                                        </div>
                                      </div>
                                    </div>

                                    {/* ขั้นที่ 3: ตั้งเวลา/เปิดแอปให้รันเอง */}
                                    <div className="bg-emerald-950/50 border border-emerald-400/40 rounded-xl p-2.5 text-[11px] text-emerald-100 leading-snug">
                                      <span className="font-extrabold text-emerald-300">
                                        💡 ขั้นที่ 3 (ให้ส่งก้าวเองทุกวันไม่ต้องกด):
                                      </span>{' '}
                                      เข้าแถบ <b>การทำงานอัตโนมัติ (Automation)</b> ด้านล่างแอปคำสั่งลัด → เลือก{' '}
                                      <b>แอป (App)</b> → เลือกแอปที่เปิดทุกวัน เช่น <b>LINE</b> → ติ๊ก{' '}
                                      <b>ทำงานทันที</b> แล้วเลือกคำสั่งลัดที่สร้างไว้ เท่านี้ก้าวจะอัปเดตเข้าเกมเองทุกวัน!
                                    </div>
                                  </div>
                                )}

                                {/* ซ่อนส่วนจัดการรหัสความปลอดภัยไว้ด้านล่าง ไม่ให้รกตา */}
                                <div className="pt-1 border-t border-slate-800">
                                  <button
                                    type="button"
                                    onClick={() => setShowKeySecurityBox((v) => !v)}
                                    className="text-[10.5px] font-bold text-slate-400 hover:text-amber-200 cursor-pointer"
                                  >
                                    {showKeySecurityBox
                                      ? '▲ ซ่อนการตั้งค่ารหัสความปลอดภัย'
                                      : '🔐 ดูรหัสคีย์ หรือสุ่มเปลี่ยนรหัสใหม่ (กรณีลิงก์หลุด)'}
                                  </button>

                                  {showKeySecurityBox && (
                                    <div className="mt-2 bg-black/50 border border-slate-700 rounded-xl p-2.5 space-y-2">
                                      <div className="font-mono text-[10.5px] text-emerald-300 break-all">
                                        {showSyncKey ? syncKey || '...' : maskedKey}
                                      </div>
                                      <div className="grid grid-cols-3 gap-1.5">
                                        <button
                                          type="button"
                                          disabled={!syncKey}
                                          onClick={() => setShowSyncKey((v) => !v)}
                                          className="bg-slate-800 hover:bg-slate-700 text-amber-100 border border-slate-600 rounded-lg py-1 text-[10px] font-bold cursor-pointer"
                                        >
                                          {showSyncKey ? 'ซ่อนรหัส' : 'ดูรหัส'}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={!syncKey}
                                          onClick={() => handleCopySyncText(syncKey, 'key')}
                                          className="bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40 rounded-lg py-1 text-[10px] font-bold cursor-pointer"
                                        >
                                          {copiedSyncField === 'key' ? 'คัดลอกแล้ว' : 'คัดลอกคีย์'}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={!syncKey || rotatingSyncKey}
                                          onClick={handleRotateSyncKey}
                                          className={`rounded-lg py-1 text-[10px] font-bold border cursor-pointer ${confirmRotateKey
                                            ? 'bg-rose-600 text-white border-amber-300'
                                            : 'bg-slate-800 hover:bg-slate-700 text-rose-300 border-rose-500/40'
                                            }`}
                                        >
                                          {rotatingSyncKey
                                            ? 'กำลังสุ่ม...'
                                            : confirmRotateKey
                                              ? 'ยืนยันสุ่มใหม่'
                                              : 'สุ่มรหัสใหม่'}
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <div>
                        <label className="block text-xs font-bold text-amber-200 mb-1">
                          {gMeta.isCumulative
                            ? `จำนวนที่ทำเพิ่มในครั้งนี้ (+${gMeta.unit})`
                            : `ค่าล่าสุดวันนี้ (${gMeta.unit})`}
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          required
                          value={newWeightInput}
                          onChange={(e) => setNewWeightInput(e.target.value)}
                          placeholder={gMeta.isCumulative ? `เช่น +50 ${gMeta.unit}` : 'เช่น 62.5'}
                          className="w-full bg-slate-900 text-amber-300 placeholder:text-slate-500 border-2 border-amber-400 rounded-xl px-3 py-2 font-[family-name:var(--font-kanit)] font-extrabold text-center text-lg"
                        />
                      </div>
                    )}

                    {modalError && (
                      <div className="bg-rose-600 text-white border-2 border-amber-300 rounded-xl p-2 text-xs font-bold text-center">
                        {modalError}
                      </div>
                    )}

                    {!(logTab === 'steps' && stepEntryView === 'ios_auto') && (
                      <button
                        type="submit"
                        disabled={submitting || ocrScanning}
                        className="w-full rpg-btn-green font-[family-name:var(--font-kanit)] font-extrabold text-base py-3 rounded-xl cursor-pointer mt-1 disabled:opacity-60"
                      >
                        {submitting
                          ? 'กำลังอัปเดต...'
                          : ocrScanning
                            ? 'กำลังอ่านรูปด้วย AI...'
                            : logTab === 'steps'
                              ? stepInputMode === 'daily_sync' &&
                                stepInput.trim() !== '' &&
                                !Number.isNaN(Number(stepInput)) &&
                                Math.round(Number(stepInput)) > todaySyncedSteps
                                ? `👟 บันทึกก้าววันนี้ (+${(
                                  Math.round(Number(stepInput)) - todaySyncedSteps
                                ).toLocaleString()} ก้าว)`
                                : '👟 บันทึกก้าวเดิน!'
                              : '🚀 ส่งผลภารกิจรอง & รับโบนัส!'}
                      </button>
                    )}
                  </form>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {isStepAdminOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="rpg-panel rounded-2xl max-w-sm w-full p-5 relative">
            <button
              onClick={() => setIsStepAdminOpen(false)}
              className="absolute top-3.5 right-3.5 w-8 h-8 bg-rose-600 text-white rounded-lg flex items-center justify-center font-bold cursor-pointer"
            >
              ✕
            </button>
            <div className="mb-3">
              <h3 className="font-[family-name:var(--font-kanit)] text-lg font-extrabold text-amber-300">
                ⚙️ ตั้งเป้าก้าวเดินรายเดือน (Admin)
              </h3>
              <p className="text-[11px] text-amber-100/80">
                {activeSeason?.name || 'Active Season'} • รีเซ็ตยอดก้าวอัตโนมัติทุกวันที่ 1 เวลา 00:00 น. และยกเป้านี้ไปใช้ต่อในเดือนถัดไป
              </p>
            </div>
            <form onSubmit={handleAdminStepTargetSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-amber-200 mb-1">
                  เป้าหมายก้าวเดินประจำซีซั่น (ก้าว)
                </label>
                <input
                  type="number"
                  min="1000"
                  max="10000000"
                  step="1000"
                  required
                  value={adminStepTargetInput}
                  onChange={(e) => setAdminStepTargetInput(e.target.value)}
                  placeholder="เช่น 300000"
                  className="w-full bg-slate-900 text-emerald-300 border-2 border-emerald-400 rounded-xl px-3 py-2 font-[family-name:var(--font-kanit)] font-extrabold text-center text-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-amber-200 mb-1">
                  รหัส Admin PIN
                </label>
                <input
                  type="password"
                  required
                  value={adminPinInput}
                  onChange={(e) => setAdminPinInput(e.target.value)}
                  placeholder="กรอก Admin PIN"
                  className="w-full bg-slate-900 text-amber-200 border-2 border-amber-500 rounded-xl px-3 py-2 text-sm font-bold text-center"
                />
              </div>
              {adminStepError && (
                <div className="bg-rose-600 text-white border-2 border-amber-300 rounded-xl p-2 text-xs font-bold text-center">
                  {adminStepError}
                </div>
              )}
              <button
                type="submit"
                disabled={savingAdminStep}
                className="w-full rpg-btn-gold font-[family-name:var(--font-kanit)] font-extrabold text-sm py-2.5 rounded-xl cursor-pointer"
              >
                {savingAdminStep ? 'กำลังบันทึก...' : '💾 บันทึกเป้าก้าวเดินซีซั่น'}
              </button>
            </form>
          </div>
        </div>
      )}

      <WardrobeShopModal
        isOpen={isJoinOpen}
        onClose={() => setIsJoinOpen(false)}
        mode={joinMode}
        qualityMode={qualityMode}
        editingPlayerId={editingPlayerId}
        currentUserId={currentUserId}
        userPoints={
          players.find((pl) => pl.id === (editingPlayerId || currentUserId))?.points ?? 100
        }
        userGachaTickets={
          players.find((pl) => pl.id === (editingPlayerId || currentUserId))?.gachaTickets ?? 0
        }
        unlockedItems={
          players.find((pl) => pl.id === (editingPlayerId || currentUserId))?.unlockedItems ?? []
        }
        onUnlockOrEquipItem={handleUnlockOrEquipItem}
        onSpinGacha={handleSpinGacha}
        initialRightTab={wardrobeInitialTab}
        joinRole={joinRole}
        setJoinRole={setJoinRole}
        joinName={joinName}
        setJoinName={setJoinName}
        joinEmoji={joinEmoji}
        setJoinEmoji={setJoinEmoji}
        joinColor={joinColor}
        setJoinColor={setJoinColor}
        joinBandColor={joinBandColor}
        setJoinBandColor={setJoinBandColor}
        joinSpecies={joinSpecies}
        setJoinSpecies={setJoinSpecies}
        joinThemeId={joinThemeId}
        setJoinThemeId={setJoinThemeId}
        joinEquipHat={joinEquipHat}
        setJoinEquipHat={setJoinEquipHat}
        joinEquipFace={joinEquipFace}
        setJoinEquipFace={setJoinEquipFace}
        joinEquipArmor={joinEquipArmor}
        setJoinEquipArmor={setJoinEquipArmor}
        joinEquipWeapon={joinEquipWeapon}
        setJoinEquipWeapon={setJoinEquipWeapon}
        joinEquipWings={joinEquipWings}
        setJoinEquipWings={setJoinEquipWings}
        joinEquipAura={joinEquipAura}
        setJoinEquipAura={setJoinEquipAura}
        joinEquipPetGear={joinEquipPetGear}
        setJoinEquipPetGear={setJoinEquipPetGear}
        joinEquipMount={joinEquipMount}
        setJoinEquipMount={setJoinEquipMount}
        joinEquipMarker={joinEquipMarker}
        setJoinEquipMarker={setJoinEquipMarker}
        joinPropColors={joinPropColors}
        setJoinPropColors={setJoinPropColors}
        joinGoalType={joinGoalType}
        setJoinGoalType={setJoinGoalType}
        joinStart={joinStart}
        setJoinStart={setJoinStart}
        joinGoal={joinGoal}
        setJoinGoal={setJoinGoal}
        joinBodyWeight={joinBodyWeight}
        setJoinBodyWeight={setJoinBodyWeight}
        joinHeightCm={joinHeightCm}
        setJoinHeightCm={setJoinHeightCm}
        joinGender={joinGender}
        setJoinGender={setJoinGender}
        joinWorkout={joinWorkout}
        setJoinWorkout={setJoinWorkout}
        joinStatus={joinStatus}
        setJoinStatus={setJoinStatus}
        joinPin={joinPin}
        setJoinPin={setJoinPin}
        joinError={joinError}
        joining={joining}
        onSubmit={handleJoinSubmit}
      />

      {actionTargetPlayer && (() => {
        const liveTarget =
          rankedPlayers.find((pl) => pl.id === actionTargetPlayer.id) ||
          players.find((pl) => pl.id === actionTargetPlayer.id) ||
          actionTargetPlayer;
        const pBoost = resolvePowerBoostMeta(
          liveTarget.cheerCount ?? 0,
          liveTarget.temptCount ?? 0
        );
        const fillPct = Math.abs(pBoost.gaugeRatio) * 50;
        const thumbLeftPct = 50 + pBoost.gaugeRatio * 50;
        const netLabel =
          pBoost.netPower > 0 ? `+${pBoost.netPower}` : String(pBoost.netPower);

        return (
          <div
            onClick={() => setActionTargetPlayer(null)}
            className="fixed inset-0 bg-black/65 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="rpg-panel rounded-2xl max-w-sm w-full p-5 relative"
            >
              <button
                onClick={() => setActionTargetPlayer(null)}
                className="absolute top-3 right-3 w-8 h-8 bg-rose-600 text-white rounded-lg flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>

              <div className="flex items-center gap-3 mb-3">
                <div
                  className="w-12 h-12 rounded-2xl border-2 border-amber-400 flex items-center justify-center text-2xl shrink-0"
                  style={{ backgroundColor: liveTarget.colorHex }}
                >
                  {liveTarget.emoji}
                </div>
                <div className="min-w-0">
                  <h3 className="font-[family-name:var(--font-kanit)] text-lg font-extrabold text-amber-300 truncate">
                    {liveTarget.name}
                  </h3>
                  <p className="text-xs text-emerald-300 font-bold">
                    👟 {(liveTarget.stepCount ?? 0).toLocaleString()} / {(liveTarget.stepTarget ?? activeSeason?.stepTarget ?? 300000).toLocaleString()} ก้าว ({liveTarget.stepProgressPct ?? liveTarget.progressPct ?? 0}%)
                  </p>
                </div>
              </div>

              {/* บาร์สมดุลพลัง +/- รายวัน: มารผจญ (คาบิก้อน/จอมมารบู) vs เติมไฟ (ไฟบูสต์/Super Saiyan) */}
              <div className="bg-slate-950/90 border-2 border-amber-500/60 rounded-xl p-3 mb-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-extrabold ${pBoost.badgeBgClass}`}
                  >
                    {pBoost.title}
                  </span>
                  <span
                    className={`font-[family-name:var(--font-kanit)] font-extrabold text-sm ${pBoost.netPower > 0
                      ? 'text-amber-300'
                      : pBoost.netPower < 0
                        ? 'text-pink-400'
                        : 'text-slate-300'
                      }`}
                  >
                    เกจรวม: {netLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="text-pink-300">😈 มารผจญ (-{pBoost.temptCount})</span>
                  <span className="text-slate-400">ชักเย่อ +/-</span>
                  <span className="text-amber-300">🔥 เติมไฟ (+{pBoost.cheerCount})</span>
                </div>

                {/* Bi-directional Tug-of-War Gauge (-10 .. 0 .. +10) */}
                <div className="relative w-full h-4 bg-slate-900 border-2 border-black rounded-full overflow-visible shadow-inner">
                  {/* Left Negative Fill (Food Coma / Giant Kabigon) */}
                  {pBoost.netPower < 0 && (
                    <div
                      className="absolute top-0 bottom-0 rounded-l-full bg-gradient-to-l from-sky-400 via-cyan-500 to-teal-300 transition-all duration-300"
                      style={{
                        right: '50%',
                        width: `${fillPct}%`,
                      }}
                    />
                  )}
                  {/* Right Positive Fill (Fire Boost / Super Saiyan) */}
                  {pBoost.netPower > 0 && (
                    <div
                      className="absolute top-0 bottom-0 rounded-r-full bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-200 transition-all duration-300"
                      style={{
                        left: '50%',
                        width: `${fillPct}%`,
                      }}
                    />
                  )}

                  {/* Milestone Ticks: -5 (25%), 0 (50%), +5 (75%) */}
                  <div className="absolute top-0 bottom-0 left-1/4 w-[1.5px] bg-white/30" />
                  <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-white/85 z-10" />
                  <div className="absolute top-0 bottom-0 left-3/4 w-[1.5px] bg-white/30" />

                  {/* Thumb Indicator */}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white border-2 border-black shadow z-20 transition-all duration-300"
                    style={{ left: `${thumbLeftPct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[9px] font-extrabold text-amber-100/80 pt-0.5">
                  <span className="text-cyan-300">💤-10 คาบิก้อน</span>
                  <span className="text-sky-300">😴-5 จุกแน่น</span>
                  <span className="text-slate-300">0</span>
                  <span className="text-orange-300">🔥+5 บูสต์</span>
                  <span className="text-yellow-300">⚡+10 ไซย่า</span>
                </div>

                <div className="text-[10px] font-semibold text-amber-100/85 bg-black/40 rounded-lg px-2 py-1 leading-snug">
                  💡 {pBoost.nextHint}
                </div>
                <div className="text-[9px] font-bold text-amber-200/65 text-center">
                  ⏰ เกจพลัง +/- รีเซ็ตกลับเป็น 0 ใหม่ทุกวันเวลา 07:00 น. เช้า
                </div>
              </div>

              {liveTarget.id === currentUserId ? (
                <div className="rounded-xl border-2 border-black bg-amber-100/90 px-3 py-2 text-[11px] font-bold text-stone-800 text-center leading-snug">
                  💡 ไม่สามารถเติมไฟหรือแกล้งตัวเองได้ — คลิกที่ป้ายชื่อบนหัวเพื่อนในสนามเพื่อส่งไฟเชียร์ (+1) หรือแกล้งเพื่อน (-1) และรับโบนัสเหรียญ!
                </div>
              ) : (
                <div className="space-y-3">
                  {currentUserId && currentUserId > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionTargetPlayer(null);
                        setGiftError('');
                        setGiftMessage('');
                        setGiftCategory('mount');
                        setGiftTargetPlayer(liveTarget);
                      }}
                      className="w-full neo-btn bg-gradient-to-r from-fuchsia-500 via-pink-500 to-amber-400 text-white border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-xs py-2 rounded-xl cursor-pointer shadow-[0_3px_0_#000] hover:brightness-110"
                    >
                      🎁 ส่งพรอพ/สัตว์ขี่เป็นของขวัญให้ {liveTarget.name}!
                    </button>
                  )}
                  <form onSubmit={handleBoardSubmit} className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setBoardKind('cheer')}
                        className={`border-2 border-black rounded-xl py-2 text-xs font-extrabold cursor-pointer transition ${boardKind === 'cheer'
                          ? 'bg-gradient-to-r from-[#A3E635] to-[#FACC15] text-black shadow-[2px_2px_0px_#000]'
                          : 'bg-zinc-100 text-zinc-600'
                          }`}
                      >
                        🔥 เติมไฟบูสต์ (+1)
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoardKind('tempt')}
                        className={`border-2 border-black rounded-xl py-2 text-xs font-extrabold cursor-pointer transition ${boardKind === 'tempt'
                          ? 'bg-[#FF4D8D] text-white shadow-[2px_2px_0px_#000]'
                          : 'bg-zinc-100 text-zinc-600'
                          }`}
                      >
                        😈 มารผจญ/ขุนพุง (-1)
                      </button>
                    </div>

                    {/* กติกาโบนัสส่งไฟเชียร์ & ส่งของกินแกล้งเพื่อน */}
                    <div
                      className={`rounded-xl border-2 border-black px-3 py-2 text-[11px] font-bold leading-snug ${boardKind === 'cheer'
                        ? 'bg-amber-100 text-stone-900'
                        : 'bg-rose-100 text-rose-950'
                        }`}
                    >
                      {boardKind === 'cheer' ? (
                        <div>🔥 <strong>ส่งไฟเชียร์เพื่อน:</strong> คนส่งได้ <strong>+2 <GoldCoinIcon size={13} /></strong> (สูงสุด 5 ครั้ง/วัน) &amp; <strong>คนได้รับไฟได้ +2 <GoldCoinIcon size={13} /></strong> ทันที!</div>
                      ) : (
                        <div>😈 <strong>ส่งของกินแกล้งเพื่อน:</strong> คนส่งรับทันที <strong>+2 <GoldCoinIcon size={13} /></strong> (สูงสุด 5 ครั้ง/วัน) พร้อมลดเกจพลังเพื่อน (-1)</div>
                      )}
                    </div>

                    <input
                      type="text"
                      maxLength={120}
                      placeholder="พิมพ์ข้อความถึงเพื่อน (ไม่ใส่ก็ได้)"
                      value={boardMessage}
                      onChange={(e) => setBoardMessage(e.target.value)}
                      className="w-full bg-[#FFFDF7] border-2 border-black rounded-xl px-3 py-2 text-xs font-semibold text-black placeholder:text-zinc-500"
                    />

                    <button
                      type="submit"
                      disabled={sendingBoard}
                      className={`w-full neo-btn font-[family-name:var(--font-kanit)] font-extrabold text-sm py-2.5 rounded-xl cursor-pointer ${boardKind === 'cheer'
                        ? 'bg-[#FFE600] hover:bg-[#fef08a] text-black'
                        : 'bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-400 hover:to-rose-400 text-white'
                        }`}
                    >
                      {sendingBoard
                        ? 'กำลังส่ง...'
                        : boardKind === 'cheer'
                          ? '🔥 ยิงลูกไฟเติมพลังให้เพื่อน! (+1)'
                          : '🍔 ส่งไรเดอร์เอาของกินไปขุน! (-1)'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 🎁 GIFT PROP TO FRIEND MODAL */}
      {giftTargetPlayer && (() => {
        const senderObj = players.find((pl) => pl.id === currentUserId);
        const liveRecipient =
          players.find((pl) => pl.id === giftTargetPlayer.id) || giftTargetPlayer;
        const recipientOwned = new Set<string>([
          ...Array.from(FREE_DEFAULT_ITEMS),
          ...(liveRecipient.unlockedItems || []),
          ...giftRecipientUnlocked,
        ]);
        const giftableItems = SHOP_ITEMS.filter(
          (it) =>
            it.category === giftCategory &&
            !it.isGachaOnly &&
            it.cost > 0 &&
            !FREE_DEFAULT_ITEMS.has(it.id)
        );
        const senderPoints = senderObj?.points ?? 0;

        return (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="rpg-panel rounded-2xl max-w-lg w-full max-h-[88dvh] flex flex-col p-5 relative">
              <button
                onClick={() => setGiftTargetPlayer(null)}
                className="absolute top-3.5 right-3.5 w-8 h-8 bg-rose-600 text-white rounded-lg flex items-center justify-center font-bold cursor-pointer"
              >
                ✕
              </button>

              <div className="flex items-center gap-3 mb-3 pr-8">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-fuchsia-500 to-amber-400 border-2 border-white flex items-center justify-center text-2xl shrink-0 shadow">
                  🎁
                </div>
                <div className="min-w-0">
                  <h3 className="font-[family-name:var(--font-kanit)] text-lg font-extrabold text-amber-300 truncate">
                    ส่งของขวัญให้ {liveRecipient.emoji} {liveRecipient.name}
                  </h3>
                  <p className="text-[11px] text-amber-100/85 font-bold">
                    <GoldCoinIcon size={13} /> Gacha ของคุณ: <span className="text-amber-300">{senderPoints.toLocaleString()} GP</span> • ของจะเข้าตู้เพื่อนทันที!
                  </p>
                </div>
              </div>

              <input
                type="text"
                maxLength={100}
                value={giftMessage}
                onChange={(e) => setGiftMessage(e.target.value)}
                placeholder="💌 เขียนการ์ดอวยพรแนบของขวัญ (ไม่ใส่ก็ได้ เช่น เอาไปขี่หมูเด้งเลยเพื่อน!)"
                className="w-full bg-slate-900 text-amber-100 placeholder:text-slate-500 border-2 border-amber-400/70 rounded-xl px-3 py-2 text-xs font-semibold mb-2.5 shrink-0"
              />

              {/* Category strip */}
              <div className="flex gap-1 overflow-x-auto pb-1.5 mb-2 shrink-0">
                {(
                  [
                    { id: 'mount' as ShopCategory, label: '🐎 สัตว์ขี่' },
                    { id: 'armor' as ShopCategory, label: '👕 ชุด' },
                    { id: 'hat' as ShopCategory, label: '🎩 หมวก' },
                    { id: 'face' as ShopCategory, label: '🕶️ แว่น' },
                    { id: 'weapon' as ShopCategory, label: '⚔️ ของถือ' },
                    { id: 'wings' as ShopCategory, label: '🎒 เป้/ปีก' },
                    { id: 'aura' as ShopCategory, label: '✨ ออร่า' },
                    { id: 'pet' as ShopCategory, label: '🐾 สัตว์เลี้ยง' },
                    { id: 'marker' as ShopCategory, label: '📍 ป้ายลู่' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setGiftCategory(cat.id);
                      setGiftError('');
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border-2 whitespace-nowrap cursor-pointer transition shrink-0 ${giftCategory === cat.id
                      ? 'rpg-btn-gold'
                      : 'bg-slate-900/90 text-amber-100 border-slate-700 hover:border-amber-400'
                      }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {giftError && (
                <div className="bg-rose-600 text-white border-2 border-amber-300 rounded-xl p-2 text-xs font-bold text-center mb-2 shrink-0">
                  {giftError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 overflow-y-auto pr-1 flex-1 min-h-[200px] content-start">
                {giftableItems.map((item) => {
                  const friendHas = recipientOwned.has(item.id);
                  const canAfford = senderPoints >= item.cost;
                  const busy = sendingGiftId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl p-2.5 border-2 flex flex-col justify-between gap-2 ${friendHas
                        ? 'bg-slate-900/50 border-slate-700 opacity-65'
                        : 'bg-slate-900/90 border-amber-500/50 hover:border-amber-300'
                        }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-9 h-9 rounded-xl bg-slate-950 border border-amber-500/40 flex items-center justify-center text-xl shrink-0">
                          {item.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-amber-100 truncate">
                            {item.name}
                          </div>
                          <div className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300">
                            <GoldCoinIcon size={12} />
                            <span>{item.cost} GP</span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={friendHas || !canAfford || Boolean(sendingGiftId)}
                        onClick={() => handleSendGiftItem(item)}
                        className={`w-full py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition inline-flex items-center justify-center gap-1 ${friendHas
                          ? 'bg-slate-800 text-slate-400 border-slate-600 cursor-not-allowed'
                          : !canAfford
                            ? 'bg-slate-800 text-rose-300 border-rose-500/50 cursor-not-allowed'
                            : 'bg-gradient-to-r from-fuchsia-500 to-amber-400 text-black border-white hover:brightness-110'
                          }`}
                      >
                        {busy ? (
                          'กำลังส่ง...'
                        ) : friendHas ? (
                          '✓ เพื่อนมีแล้ว'
                        ) : !canAfford ? (
                          `GP ไม่พอ (${item.cost})`
                        ) : (
                          <>
                            <span>🎁 ส่งให้เพื่อน ({item.cost}</span>
                            <GoldCoinIcon size={12} />
                            <span>)</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      <LoginGateModal
        isOpen={Boolean(authChecked && currentUserId === null && !isJoinOpen)}
        qualityMode={qualityMode}
        isLoadingPlayers={playersLoadState === 'loading'}
        playersLoadError={playersLoadState === 'error'}
        onRetryLoadPlayers={() => void fetchArenaData({ force: true, viewerId: 0 })}
        players={players}
        champion={rankedPlayers[0] ?? competitors[0] ?? null}
        isChampionSpecialCatActive={Boolean(
          specialCatActiveOwnerId &&
            (rankedPlayers[0]?.id ?? competitors[0]?.id ?? null) === specialCatActiveOwnerId
        )}
        signInUsername={signInUsername}
        setSignInUsername={setSignInUsername}
        signInError={signInError}
        setSignInError={setSignInError}
        signingIn={signingIn}
        onSubmitSignIn={handleSignInSubmit}
        onOpenCreate={() => openCreateModal()}
      />

      {/* Mobile (< md) Thumb-Friendly Bottom Action Bar */}
      {walkingSpectatorId === null && !isJoinOpen && (() => {
        const currentUser = players.find((pl) => pl.id === currentUserId);
        return (
          <div className="flex md:hidden fixed bottom-2 inset-x-2 pb-safe z-30 flex-col items-center gap-1.5 pointer-events-none">
            <div className="flex flex-wrap items-center justify-center gap-1.5 pointer-events-auto">
              {isLunchRush && (
                <div className="bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-400 text-stone-950 border-2 border-white rounded-full px-3 py-1 text-[11px] font-extrabold flex items-center gap-1 shadow animate-pulse">
                  <GoldCoinIcon size={14} />
                  <span>แย่งเหรียญเที่ยง LIVE!</span>
                </div>
              )}
            </div>

            {!currentUser ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="pointer-events-auto neo-btn rpg-btn-gold font-[family-name:var(--font-kanit)] font-extrabold text-sm px-5 py-2.5 rounded-2xl flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4 stroke-[2.5]" />
                <span>+ สร้างผู้กล้า / เข้าร่วม</span>
              </button>
            ) : (
              <div className="pointer-events-auto w-full max-w-md rpg-panel rounded-2xl p-1.5 grid grid-cols-3 gap-1.5 shadow-2xl">
                {currentUser.role !== 'spectator' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const gMeta = getGoalTypeMeta(currentUser.goalType);
                      setSelectedPlayerId(currentUser.id);
                      const curVal = currentUser.currentVal ?? currentUser.currentWeight;
                      setNewWeightInput(
                        gMeta.isCumulative || curVal === undefined ? '' : String(curVal)
                      );
                      setStepInput('');
                      setStepInputMode('daily_sync');
                      setStepSyncSource('web_daily_sync');
                      setTodaySyncedSteps(currentUser.todaySyncedSteps ?? 0);
                      setLogTab('steps');
                      setModalError('');
                      setIsLogOpen(true);
                    }}
                    className="rpg-btn-green rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                  >
                    <span className="text-base leading-none">👟</span>
                    <span className="text-[10.5px] font-extrabold leading-none">ส่งก้าว/ภารกิจ</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen((v) => !v)}
                    className="rpg-btn-green rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                  >
                    <span className="text-base leading-none">🏆</span>
                    <span className="text-[10.5px] font-extrabold leading-none">กระดานอันดับ</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openWardrobeModal(currentUser, 'gacha')}
                  className="relative bg-gradient-to-r from-fuchsia-600 via-amber-400 to-cyan-400 text-black border-2 border-white rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer shadow"
                >
                  {(currentUser.gachaTickets ?? 0) > 0 && (
                    <span className="absolute -top-1.5 -right-1 px-1.5 py-0.2 rounded-full bg-slate-950 text-amber-300 border border-amber-300 text-[9px] font-extrabold shadow">
                      🎫{currentUser.gachaTickets}
                    </span>
                  )}
                  <span className="text-base leading-none">🎰</span>
                  <span className="text-[10.5px] font-extrabold leading-none">Gacha</span>
                </button>

                <button
                  type="button"
                  onClick={() => openWardrobeModal(currentUser, 'armor')}
                  className="rpg-btn-blue rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer min-w-0"
                >
                  <span className="inline-flex items-center gap-1 text-[10px] bg-black/50 text-amber-300 px-1.5 py-0.2 rounded border border-amber-400 font-extrabold">
                    <GoldCoinIcon size={12} />
                    <span>{currentUser.points ?? 100}</span>
                  </span>
                  <span className="text-[10.5px] font-extrabold leading-none truncate max-w-full">
                    แต่งตัว/ร้านค้า
                  </span>
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {(() => {
        const currentUserOwnsHouse = Boolean(
          currentUserId && islandHouses.some((h) => h.userId === currentUserId)
        );
        const contextActions =
          walkingSpectatorId !== null
            ? buildIslandContextActions({
              isNearGuard,
              isNearFoodStall,
              isNearCafe,
              isNearFortune,
              isNearQuestBoard,
              isNearOnsen,
              isSoakingInOnsen: Boolean(myOnsenSeatId),
              isNearOcean,
              nearbyHouse,
              currentUserOwnsHouse,
              fishingPhase,
              games,
              festival,
              onOpenGuardPrankMenu: () =>
                openGuardPrankMenu(window.innerWidth / 2, window.innerHeight / 2),
              onOpenPetCafe: () => setIsPetCafeOpen(true),
              onOpenFortune: openFortuneWithSabotageCheck,
              onOpenContractBoard: () => {
                setIsContractBoardDailyNotice(false);
                setIsContractBoardOpen(true);
              },
              onEnterOnsen: () => enterOnsen('lower'),
              onOpenOnsenEgg: () => setIsOnsenEggOpen(true),
              onEnterOwnHouse: () => {
                setViewingHouseOwnerId(null);
                setSelectedHousePlotIndex(null);
                setIsHouseModalOpen(true);
              },
              onVisitFriendHouse: (house) => {
                setSelectedHousePlotIndex(null);
                setViewingHouseOwnerId(house.userId);
                setIsHouseModalOpen(true);
              },
              onBuyVacantPlot: (plotIndex) => {
                setViewingHouseOwnerId(null);
                setSelectedHousePlotIndex(plotIndex);
                setIsHouseModalOpen(true);
              },
              onStartFishing: startFishing,
              onReelInFish: reelInFish,
              onCancelFishing: cancelFishing,
            })
            : [];

        const primaryContextAction = contextActions[0] ?? null;
        const secondaryContextActions = contextActions.slice(1);
        const isSoakingOnsenActive = Boolean(myOnsenSeatId);
        const isIslandGamepadVisible =
          showTouchGamepad &&
          walkingSpectatorId !== null &&
          !isOnsenEggOpen &&
          !games.isAnyGameOpen &&
          !isJoinOpen &&
          !isHouseModalOpen &&
          !isPetCafeOpen &&
          !isContractBoardOpen &&
          !isFortuneOpen &&
          !festival.isModalOpen;

        return (
          <>
            <VirtualGamepad
              visible={isIslandGamepadVisible}
              mode="island"
              joystickOnly={isSoakingOnsenActive}
              containerClassName={
                isSoakingOnsenActive ? 'bottom-[168px] lg:bottom-5' : 'bottom-3 sm:bottom-5'
              }
              showPortraitHint={false}
              primaryAction={primaryContextAction}
              secondaryActions={secondaryContextActions}
              onEmotePress={() =>
                openRadialActivityMenu(window.innerWidth / 2, window.innerHeight / 2)
              }
              onInteractPress={() => {
                if (primaryContextAction) {
                  primaryContextAction.onClick();
                }
              }}
            />

            <IslandProximityHud
              walkingSpectatorId={walkingSpectatorId}
              currentUserId={currentUserId}
              players={players}
              isNearGuard={isNearGuard}
              isNearFoodStall={isNearFoodStall}
              isNearCafe={isNearCafe}
              isNearFortune={isNearFortune}
              isNearQuestBoard={isNearQuestBoard}
              isNearOnsen={isNearOnsen}
              isSoakingInOnsen={Boolean(myOnsenSeatId)}
              isNearOcean={isNearOcean}
              nearbyHouse={nearbyHouse}
              currentUserOwnsHouse={currentUserOwnsHouse}
              fishingPhase={fishingPhase}
              fishingResult={fishingResult}
              quickStatusInput={quickStatusInput}
              togglingRoam={togglingRoam}
              canTogglePetWalk={canTogglePetWalk}
              isWalkingPet={isCurrentUserWalkingPet}
              useTouchGamepadLayout={isIslandGamepadVisible}
              games={games}
              festival={festival}
              onOpenGuardPrankMenu={() =>
                openGuardPrankMenu(window.innerWidth / 2, window.innerHeight / 2)
              }
              onOpenPetCafe={() => setIsPetCafeOpen(true)}
              onOpenFortune={openFortuneWithSabotageCheck}
              onOpenContractBoard={() => {
                setIsContractBoardDailyNotice(false);
                setIsContractBoardOpen(true);
              }}
              onEnterOnsen={() => enterOnsen('lower')}
              onOpenOnsenEgg={() => setIsOnsenEggOpen(true)}
              onEnterOwnHouse={() => {
                setViewingHouseOwnerId(null);
                setSelectedHousePlotIndex(null);
                setIsHouseModalOpen(true);
              }}
              onVisitFriendHouse={(house) => {
                setSelectedHousePlotIndex(null);
                setViewingHouseOwnerId(house.userId);
                setIsHouseModalOpen(true);
              }}
              onBuyVacantPlot={(plotIndex) => {
                setViewingHouseOwnerId(null);
                setSelectedHousePlotIndex(plotIndex);
                setIsHouseModalOpen(true);
              }}
              onStartFishing={startFishing}
              onReelInFish={reelInFish}
              onCancelFishing={cancelFishing}
              onClearFishingResult={() => setFishingResult(null)}
              onQuickStatusFocusChange={(focused) => {
                isEditingQuickStatusRef.current = focused;
              }}
              onQuickStatusChange={handleQuickStatusChange}
              onOpenRadialMenu={() =>
                openRadialActivityMenu(window.innerWidth / 2, window.innerHeight / 2)
              }
              onToggleRoam={handleToggleRoam}
            />
            <OnsenSoakHud
              myTier={
                myOnsenSeatId
                  ? (resolveOnsenSeatById(myOnsenSeatId)?.tier ?? 'lower')
                  : null
              }
              isRingRoad={onsenMetaRef.current.isRingRoad}
              batherCount={onsenSoakersRef.current.size}
              soakElapsedSec={onsenSoakElapsedSec}
              dailyStatus={onsenDailyStatus}
              activeBathBomb={activeBathBomb}
              currentUserPoints={
                currentUserId
                  ? (players.find((pl) => pl.id === currentUserId)?.points ?? null)
                  : null
              }
              isLoggedIn={Boolean(currentUserId && currentUserId > 0)}
              hokkaidoTempC={bkkWeather?.temp ?? null}
              claimingSoak={claimingOnsenSoak}
              buyingBathBombId={buyingBathBombId}
              splashCooldown={onsenSplashCooldown}
              yuzuCooldown={onsenYuzuCooldown}
              onExitOnsen={() => exitOnsen()}
              onSwitchTier={handleOnsenSwitchTier}
              onSplash={handleOnsenSplash}
              onFeedYuzu={handleOnsenFeedYuzu}
              onClaimDailySoak={handleOnsenClaimDailySoak}
              onBuyBathBomb={handleOnsenBuyBathBomb}
              onOpenEggGame={() => setIsOnsenEggOpen(true)}
            />

            <OnsenEggModal
              isOpen={isOnsenEggOpen}
              dailyStatus={onsenDailyStatus}
              hokkaidoTempC={bkkWeather?.temp ?? null}
              isLoggedIn={Boolean(currentUserId && currentUserId > 0)}
              onClose={() => setIsOnsenEggOpen(false)}
              onSubmitBoil={handleOnsenSubmitEgg}
            />
          </>
        );
      })()}

      {/* 3D House Interior (Owner Editor & Public Visitor Tour) + Real-Estate Shop Modal */}
      <HouseInteriorModal
        isOpen={isHouseModalOpen}
        onClose={() => {
          setIsHouseModalOpen(false);
          setSelectedHousePlotIndex(null);
          setViewingHouseOwnerId(null);
        }}
        owner={players.find((pl) => pl.id === currentUserId) ?? null}
        houseOwner={
          viewingHouseOwnerId !== null
            ? (players.find((pl) => pl.id === viewingHouseOwnerId) ?? null)
            : null
        }
        targetOwnerId={viewingHouseOwnerId}
        targetPlotIndex={selectedHousePlotIndex}
        qualityMode={qualityMode}
        onHousesUpdated={(nextHouses, nextPoints) => {
          setIslandHouses(nextHouses);
          setSelectedHousePlotIndex(null);
          if (typeof nextPoints === 'number' && currentUserId && currentUserId > 0) {
            setPlayers((prev) =>
              prev.map((pl) => (pl.id === currentUserId ? { ...pl, points: nextPoints } : pl))
            );
          }
        }}
        onToast={(icon, title, desc) => showToast(icon, title, desc || '')}
      />

      {radialMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setRadialMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setRadialMenu(null);
          }}
        >
          <div
            className="absolute"
            style={{ left: radialMenu.x, top: radialMenu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative -translate-x-1/2 -translate-y-1/2 scale-90 sm:scale-100 w-[260px] h-[260px] rounded-full bg-black/25 backdrop-blur-xs border-2 border-dashed border-black/40 flex items-center justify-center">
              <button
                type="button"
                onClick={() => openRadialActivityMenu(radialMenu.x, radialMenu.y)}
                className="w-16 h-16 rounded-full bg-[#FFE600] text-black border-3 border-black shadow-[3px_3px_0px_#18181B] font-extrabold text-xs flex flex-col items-center justify-center cursor-pointer hover:scale-105 transition z-10"
              >
                <span className="text-lg leading-none">🎲</span>
                <span className="text-[10px]">สุ่มใหม่</span>
              </button>
              {radialMenu.options.map((act, i) => {
                const angle = (i / radialMenu.options.length) * Math.PI * 2 - Math.PI / 2;
                const radius = 92;
                const bx = Math.cos(angle) * radius;
                const by = Math.sin(angle) * radius;
                const icon = act.label.split(' ')[0];
                const shortText = act.label.split(' ').slice(1).join(' ');
                return (
                  <button
                    key={`${act.animType}-${i}`}
                    type="button"
                    onClick={() => applySpectatorActivity(act)}
                    style={{ transform: `translate(${bx}px, ${by}px)` }}
                    className="absolute w-20 h-20 rounded-full bg-white hover:bg-[#A3E635] border-3 border-black shadow-[3px_3px_0px_#18181B] flex flex-col items-center justify-center p-1 cursor-pointer transition hover:scale-110"
                  >
                    <span className="text-xl leading-none">{icon}</span>
                    <span className="text-[9px] font-extrabold text-black leading-tight text-center line-clamp-2 mt-0.5">
                      {shortText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {guardPrankMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setGuardPrankMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setGuardPrankMenu(null);
          }}
        >
          <div
            className="absolute"
            style={{ left: guardPrankMenu.x, top: guardPrankMenu.y }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative -translate-x-1/2 -translate-y-1/2 scale-90 sm:scale-100 w-[285px] h-[285px] rounded-full bg-rose-950/55 backdrop-blur-xs border-2 border-dashed border-amber-300/80 flex items-center justify-center shadow-[0_0_40px_rgba(244,63,94,0.45)]">
              <button
                type="button"
                onClick={() => openGuardPrankMenu(guardPrankMenu.x, guardPrankMenu.y)}
                className="w-18 h-18 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-black border-3 border-black shadow-[3px_3px_0px_#18181B] font-extrabold text-xs flex flex-col items-center justify-center cursor-pointer hover:scale-105 transition z-10"
                title="สุ่มวิธีแกล้งพี่ยามใหม่"
              >
                <span className="text-lg leading-none">🎲</span>
                <span className="text-[10px]">สุ่มใหม่</span>
              </button>
              {guardPrankMenu.options.map((prank, i) => {
                const angle = (i / guardPrankMenu.options.length) * Math.PI * 2 - Math.PI / 2;
                const radius = 102;
                const bx = Math.cos(angle) * radius;
                const by = Math.sin(angle) * radius;
                return (
                  <button
                    key={`${prank.id}-${i}`}
                    type="button"
                    disabled={prankingGuard}
                    onClick={() => handleTriggerGuardPrank(prank)}
                    style={{ transform: `translate(${bx}px, ${by}px)` }}
                    className="absolute w-[88px] h-[88px] rounded-full bg-slate-950 hover:bg-rose-600 text-amber-100 hover:text-white border-3 border-amber-300 shadow-[3px_3px_0px_#000] flex flex-col items-center justify-center p-1 cursor-pointer transition hover:scale-110 disabled:opacity-50"
                  >
                    <span className="text-xl leading-none">{prank.icon}</span>
                    <span className="text-[9px] font-extrabold leading-tight text-center line-clamp-2 mt-0.5">
                      {prank.label}
                    </span>
                    <span className="mt-0.5 inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-amber-400 text-black text-[8.5px] font-black">
                      <span>{prank.cost}</span>
                      <GoldCoinIcon size={10} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {legendaryFlash && (
        <div className="fixed inset-0 z-50 pointer-events-none bg-gradient-to-b from-amber-300/45 via-yellow-200/25 to-transparent animate-pulse" />
      )}

      <GameModalHost
        games={games}
        players={players}
        currentUserId={currentUserId}
        qualityMode={qualityMode}
        onShowRewardToast={showToast}
        onRefreshArenaData={() => void fetchArenaData({ force: true })}
      />

      {isPetCafeOpen && (
        <PetCafeModal
          isOpen={isPetCafeOpen}
          onClose={() => setIsPetCafeOpen(false)}
          qualityMode={qualityMode}
          playerName={players.find((pl) => pl.id === currentUserId)?.name || 'ผู้กล้า'}
        />
      )}

      {isFortuneOpen && (
        <FortuneTellerModal
          isOpen={isFortuneOpen}
          onClose={() => setIsFortuneOpen(false)}
          playerName={players.find((pl) => pl.id === currentUserId)?.name || 'ผู้กล้า'}
        />
      )}

      <FestivalModalHost
        festival={festival}
        player={(() => {
          const activeId = walkingSpectatorId ?? currentUserId;
          const me = players.find((pl) => pl.id === activeId);
          return {
            id: me?.id ?? currentUserId,
            name: me?.name || 'นักเดินทางริมหาด',
            emoji: me?.emoji || '🪷',
            colorHex: me?.colorHex || '#F472B6',
            bandColor: me?.bandColor || '#FFE600',
            species: me?.species || 'bunny',
          };
        })()}
        isMusicOn={isMusicOn}
        onToggleMusic={toggleMusic}
      />

      <FestivalOverlayHost
        festival={festival}
        player={(() => {
          const activeId = walkingSpectatorId ?? currentUserId;
          const me = players.find((pl) => pl.id === activeId);
          return {
            id: me?.id ?? currentUserId,
            name: me?.name || 'นักเดินทางริมหาด',
            emoji: me?.emoji || '🎆',
            colorHex: me?.colorHex || '#F472B6',
            bandColor: me?.bandColor || '#FFE600',
            species: me?.species || 'bunny',
          };
        })()}
        currentUserId={currentUserId}
        isWalking={walkingSpectatorId !== null}
        isMusicOn={isMusicOn}
        onToggleMusic={toggleMusic}
        showToast={showToast}
        broadcastRealtimeEvent={broadcastRealtimeEvent}
      />

      {isContractBoardOpen && (
        <ContractBoardModal
          isOpen={isContractBoardOpen}
          onClose={() => {
            setIsContractBoardOpen(false);
            setIsContractBoardDailyNotice(false);
          }}
          initialBoard={prefetchedContractBoard}
          isDailyNotice={isContractBoardDailyNotice}
          isMutedForever={isContractNoticeMuted}
          onToggleMuteForever={(muted) => {
            setIsContractNoticeMuted(muted);
            if (currentUserId && currentUserId > 0) {
              const muteKey = getContractNoticeMuteKey(currentUserId);
              try {
                if (muted) localStorage.setItem(muteKey, '1');
                else localStorage.removeItem(muteKey);
              } catch {
                // ignore storage errors
              }
            }
          }}
          currentUser={(() => {
            const u = players.find((pl) => pl.id === currentUserId);
            if (!u) return null;
            return {
              id: u.id,
              name: u.name,
              emoji: u.emoji,
              points: u.points ?? 0,
            };
          })()}
          syncVersion={contractBoardSyncVersion}
          onPointsUpdated={(nextPoints) => {
            if (currentUserId && currentUserId > 0) {
              setPlayers((prev) =>
                prev.map((pl) => (pl.id === currentUserId ? { ...pl, points: nextPoints } : pl))
              );
            }
            void fetchArenaData({ force: true });
          }}
          onBroadcastSync={() => {
            broadcastRealtimeEvent('contract_board_sync', { ts: Date.now() });
          }}
          onShowToast={(icon, title, desc) => showToast(icon, title, desc || '')}
        />
      )}

      <PhatzeCatSabotageModal
        activity={sabotageModalActivity}
        sabotageMode={specialCatState.sabotageMode}
        onDismiss={() => {
          pendingSabotageActionRef.current = null;
          setSabotageModalActivity(null);
        }}
        onAllowEscape={(act) => {
          sabotageGraceUntilRef.current[act] = Date.now() + 25_000;
          const pending = pendingSabotageActionRef.current;
          pendingSabotageActionRef.current = null;
          setSabotageModalActivity(null);
          if (pending) pending();
        }}
      />

      <PhatzeCatPrankOverlay
        prank={activeOwnerPrank}
        onDismiss={() => {
          activeOwnerPrankRef.current = null;
          setActiveOwnerPrank(null);
        }}
      />

      <RoadRagePrankOverlay
        prank={activeRoadRagePrank}
        onDismiss={() => {
          activeRoadRagePrankRef.current = null;
          setActiveRoadRagePrank(null);
        }}
      />

      <RoadRageCounterHud
        prompt={roadRageCounterPrompt}
        onSelectCounter={handleRoadRageCounterSelect}
        onDismiss={() => setRoadRageCounterPrompt(null)}
      />

      <YoutubeLivePip
        screens={liveScreens}
        activeSlot={effectiveActiveLiveSlot}
        onSelectSlot={(slot) => setActiveLiveSlot(slot)}
        canUseStage3d={canUseStage3dLive}
        mode={effectiveLiveMode}
        muted={liveMuted}
        streamMode={liveStreamMode}
        onCycleStreamMode={handleCycleLiveStreamMode}
        onModeChange={handleLiveModeChange}
        onToggleMute={handleToggleLiveMute}
      />

      <GuardDanceLoader visible={!initialArenaReady} />

    </div>
  );
}
