import type {
  FestivalAdminControlState,
  FestivalDefinition,
  FestivalSchedule,
  FestivalWorldOverrideMode,
} from '../types';

export const NEW_YEAR_FESTIVAL_ID = 'new_year';
export const NEW_YEAR_API_BASE = '/api/festivals/new_year';

export const NY_CONCERT_BGM_TRACK_ID = 'ny_concert_pre';
export const NY_MIDNIGHT_BGM_TRACK_ID = 'ny_midnight_celebration';
// Pre-midnight chill/party default track (can be overridden live anytime from `/cat` DJ slot 1!)
export const NY_DEFAULT_CONCERT_YT_ID = '3Uo0JAUWijM';
// Midnight 00:00+ New Year Dance Party mix (`รวมเพลงฮิตเพลงปีใหม่ ฟังสบาย สายปาร์ตี้`, overrideable from `/cat` DJ slot 2!)
export const NY_DEFAULT_MIDNIGHT_YT_ID = 'WYqY4xiDvUY';

export const NY_ADMIN_CONTROL_EVENT = 'ny_admin_control';
export const NY_WISH_ADDED_EVENT = 'ny_wish_added';
export const NY_FIREWORK_LAUNCH_EVENT = 'ny_firework_launch';
export const NY_FIRECRACKER_EVENT = 'ny_firecracker';
export const NY_SEAT_STATE_EVENT = 'ny_seat_state';
export const NY_SWING_BOOST_EVENT = 'ny_swing_boost';
export const NY_PROP_STATE_EVENT = 'ny_prop_state';
export const NY_CHEERS_EVENT = 'ny_cheers';
export const NY_SUPERSTITION_EVENT = 'ny_superstition';

export const NY_ALL_REALTIME_EVENTS: readonly string[] = [
  NY_ADMIN_CONTROL_EVENT,
  NY_WISH_ADDED_EVENT,
  NY_FIREWORK_LAUNCH_EVENT,
  NY_FIRECRACKER_EVENT,
  NY_SEAT_STATE_EVENT,
  NY_SWING_BOOST_EVENT,
  NY_PROP_STATE_EVENT,
  NY_CHEERS_EVENT,
  NY_SUPERSTITION_EVENT,
];

// Thailand Time (+07:00) New Year's Eve 2026 -> New Year's Day 2027 (พ.ศ. 2570)
export const NY_LIVE_START_ISO = '2026-12-31T18:00:00+07:00';
export const NY_MIDNIGHT_ISO = '2027-01-01T00:00:00+07:00';
export const NY_FIREWORKS_END_ISO = '2027-01-01T00:30:00+07:00';
export const NY_LIVE_END_ISO = '2027-01-01T07:00:00+07:00';

export const NY_LIVE_START_MS = Date.parse(NY_LIVE_START_ISO);
export const NY_MIDNIGHT_MS = Date.parse(NY_MIDNIGHT_ISO);
export const NY_FIREWORKS_END_MS = Date.parse(NY_FIREWORKS_END_ISO);
export const NY_LIVE_END_MS = Date.parse(NY_LIVE_END_ISO);

export const NY_FIREWORKS_DURATION_SEC = 30 * 60; // 1800s (00:00 - 00:30)
export const NY_ACT1_END_SEC = 5 * 60; // 00:00 - 00:05 Grand Opening
export const NY_ACT2_END_SEC = 25 * 60; // 00:05 - 00:25 Variety + Animals + Wishes
export const NY_WISH_MAX_LENGTH = 24;

export const NEW_YEAR_SCHEDULE: FestivalSchedule = {
  liveStartMs: NY_LIVE_START_MS,
  liveEndMs: NY_LIVE_END_MS,
};

export const NEW_YEAR_DEFINITION: FestivalDefinition = {
  id: NEW_YEAR_FESTIVAL_ID,
  priority: 20,
  hideHudToggle: true,
  nameTh: 'งานเคาท์ดาวน์ปีใหม่บนลานก้อนเมฆ 2027',
  nameEn: 'New Year 2027 Cloud Platform Countdown',
  emoji: '🎆',
  apiBasePath: NEW_YEAR_API_BASE,
  realtimeEvents: [...NY_ALL_REALTIME_EVENTS],
  schedule: NEW_YEAR_SCHEDULE,
  weatherOverride: {
    skyHex: 0x05091a,
    lightHex: 0xfef3c7,
    hemiIntensity: 0.72,
    dirIntensity: 0.56,
    isRaining: false,
    isSnowing: false,
    isBlizzard: false,
    isDiamondDust: false,
    fogDensity: 0.0022,
    showNightSky: true,
    oceanColorHex: 0x040818,
    oceanEmissiveHex: 0x0b1636,
    cloudColorHex: 0xf8fafc,
  },
  bgm: {
    trackId: NY_CONCERT_BGM_TRACK_ID,
    youtubeVideoId: NY_DEFAULT_CONCERT_YT_ID,
    volume: 58,
    buttonLabel: '🎵 เพลงเวทีคอนเสิร์ต',
    buttonTitle: 'เปิด/ปิดเสียงเพลงเวทีคอนเสิร์ตปีใหม่',
    mobileOnLabel: '🎵 ปิดเพลงคอนเสิร์ต',
    mobileOffLabel: '🎵 เปิดเพลงคอนเสิร์ต',
    autoPlayOnLiveInteraction: true,
  },
  hud: {
    liveActiveIcon: '🎆',
    liveActiveLabel: 'ลานก้อนเมฆปีใหม่',
    liveInactiveIcon: '☁️',
    liveInactiveLabel: 'ลานก้อนเมฆปีใหม่',
    liveToggleTitle: 'โหมดเคาท์ดาวน์ปีใหม่',
    encoreActiveIcon: '🎆',
    encoreActiveLabel: 'ควันหลงปีใหม่',
    encoreInactiveIcon: '🎆',
    encoreInactiveLabel: 'ควันหลงปีใหม่',
    encoreToggleTitle: 'ควันหลงปีใหม่',
    mobileActiveIcon: '🎆',
    mobileActiveLabel: 'ลานก้อนเมฆปีใหม่',
    mobileLiveInactiveIcon: '🎆',
    mobileLiveInactiveLabel: 'ลานก้อนเมฆปีใหม่',
    mobileEncoreInactiveIcon: '🎆',
    mobileEncoreInactiveLabel: 'ควันหลงปีใหม่',
    busyModalLabel: '🎆 กำลังเขียนคำอวยพรปีใหม่',
  },
};

export type NewYearShowOverrideMode = 'auto' | 'countdown_10s' | 'fireworks_now';

export interface NewYearControlState extends FestivalAdminControlState {
  worldOverride: FestivalWorldOverrideMode;
  showOverride: NewYearShowOverrideMode;
  showOverrideAnchorMs: number;
  islandYoutubeId: string;
  concertYoutubeId: string;
  midnightYoutubeId: string;
  liveYoutubeId: string;
  liveYoutubeTitle: string;
  updatedAt: number;
}

export const DEFAULT_NEW_YEAR_CONTROL_STATE: NewYearControlState = {
  worldOverride: 'auto',
  showOverride: 'auto',
  showOverrideAnchorMs: 0,
  islandYoutubeId: '',
  concertYoutubeId: '',
  midnightYoutubeId: '',
  liveYoutubeId: '',
  liveYoutubeTitle: '',
  updatedAt: 0,
};

export type NewYearShowPhase =
  | 'pre_party'
  | 'countdown_10s'
  | 'act1_opening'
  | 'act2_variety'
  | 'act3_finale'
  | 'post_show';

export interface NewYearShowState {
  phase: NewYearShowPhase;
  msToMidnight: number;
  countdownSec: number;
  showElapsedSec: number;
  isFireworksActive: boolean;
  isVirtualTest: boolean;
}

export function computeNewYearShowState(
  serverNowMs: number,
  control?: Pick<NewYearControlState, 'showOverride' | 'showOverrideAnchorMs'> | null
): NewYearShowState {
  let effectiveMsToMidnight = NY_MIDNIGHT_MS - serverNowMs;
  let isVirtualTest = false;

  if (control?.showOverride === 'countdown_10s' && control.showOverrideAnchorMs > 0) {
    // Virtual midnight occurs exactly 10.5s after anchor so players see full 10..1 countdown
    const virtualMidnightMs = control.showOverrideAnchorMs + 10_500;
    effectiveMsToMidnight = virtualMidnightMs - serverNowMs;
    isVirtualTest = true;
  } else if (control?.showOverride === 'fireworks_now' && control.showOverrideAnchorMs > 0) {
    effectiveMsToMidnight = -(serverNowMs - control.showOverrideAnchorMs);
    isVirtualTest = true;
  }

  if (effectiveMsToMidnight > 10_000) {
    return {
      phase: 'pre_party',
      msToMidnight: effectiveMsToMidnight,
      countdownSec: Math.ceil(effectiveMsToMidnight / 1000),
      showElapsedSec: 0,
      isFireworksActive: false,
      isVirtualTest,
    };
  }

  if (effectiveMsToMidnight > 0) {
    return {
      phase: 'countdown_10s',
      msToMidnight: effectiveMsToMidnight,
      countdownSec: Math.max(1, Math.min(10, Math.ceil(effectiveMsToMidnight / 1000))),
      showElapsedSec: 0,
      isFireworksActive: false,
      isVirtualTest,
    };
  }

  const showElapsedSec = Math.max(0, -effectiveMsToMidnight / 1000);
  if (showElapsedSec < NY_ACT1_END_SEC) {
    return {
      phase: 'act1_opening',
      msToMidnight: 0,
      countdownSec: 0,
      showElapsedSec,
      isFireworksActive: true,
      isVirtualTest,
    };
  }
  if (showElapsedSec < NY_ACT2_END_SEC) {
    return {
      phase: 'act2_variety',
      msToMidnight: 0,
      countdownSec: 0,
      showElapsedSec,
      isFireworksActive: true,
      isVirtualTest,
    };
  }
  if (showElapsedSec < NY_FIREWORKS_DURATION_SEC) {
    return {
      phase: 'act3_finale',
      msToMidnight: 0,
      countdownSec: 0,
      showElapsedSec,
      isFireworksActive: true,
      isVirtualTest,
    };
  }

  return {
    phase: 'post_show',
    msToMidnight: 0,
    countdownSec: 0,
    showElapsedSec,
    isFireworksActive: false,
    isVirtualTest,
  };
}

export type FireworkStyleId =
  | 'chrysanthemum'
  | 'willow'
  | 'ring'
  | 'palm'
  | 'crackling'
  | 'heart_star';

export interface FireworkStyleMeta {
  id: FireworkStyleId;
  name: string;
  emoji: string;
  defaultColor: string;
}

export const FIREWORK_STYLES: readonly FireworkStyleMeta[] = [
  { id: 'chrysanthemum', name: 'เบญจมาศประกายดาว', emoji: '🎇', defaultColor: '#F472B6' },
  { id: 'willow', name: 'หลิวทองห้อยระย้า', emoji: '✨', defaultColor: '#FBBF24' },
  { id: 'ring', name: 'วงแหวนดาวเสาร์', emoji: '🪐', defaultColor: '#38BDF8' },
  { id: 'palm', name: 'ต้นปาล์มสีทอง', emoji: '🌴', defaultColor: '#FB923C' },
  { id: 'crackling', name: 'แตกซ้อนหลายสี', emoji: '💥', defaultColor: '#A78BFA' },
  { id: 'heart_star', name: 'หัวใจ & ดาวคู่', emoji: '💖', defaultColor: '#FB7185' },
];

export type FireworkAnimalId =
  | 'calico_cat'
  | 'moo_deng'
  | 'capybara'
  | 'corgi'
  | 'orange_cat'
  | 'bunny'
  | 'dragon';

export interface FireworkAnimalMeta {
  id: FireworkAnimalId;
  name: string;
  emoji: string;
  primaryHex: string;
  accentHex: string;
}

export const FIREWORK_ANIMALS: readonly FireworkAnimalMeta[] = [
  { id: 'calico_cat', name: 'แมวสามสี', emoji: '🐱', primaryHex: '#FFF7ED', accentHex: '#F97316' },
  { id: 'moo_deng', name: 'หมูเด้ง', emoji: '🦛', primaryHex: '#F9A8D4', accentHex: '#FDA4AF' },
  { id: 'capybara', name: 'คาปิบาร่า', emoji: '🍊', primaryHex: '#D97706', accentHex: '#FACC15' },
  { id: 'corgi', name: 'คอร์กี้', emoji: '🐶', primaryHex: '#FDBA74', accentHex: '#FFFFFF' },
  { id: 'orange_cat', name: 'แมวส้ม', emoji: '🐈', primaryHex: '#FB923C', accentHex: '#FEF08A' },
  { id: 'bunny', name: 'กระต่ายโมจิ', emoji: '🐰', primaryHex: '#FBCFE8', accentHex: '#FFFFFF' },
  { id: 'dragon', name: 'มังกรทอง', emoji: '🐉', primaryHex: '#FACC15', accentHex: '#EF4444' },
];

export const PRESET_SKY_WISHES: readonly string[] = [
  'HAPPY NEW YEAR 2027!',
  'สวัสดีปีใหม่ 2570 🎆',
  'รวย ๆ เฮง ๆ ปัง ๆ 💰',
  'เอวเอสจงเจริญ!! ✨',
  'ผอมรับปีใหม่ 2027 💪',
  'สมหวังทุกคำอธิษฐาน 💖',
  'กินชาบูไม่ลงพุง 🍲',
  'สุขภาพแข็งแรงทั้งปี 🌟',
];

export interface NewYearWishItem {
  id: number | string;
  userId: number | null;
  userName: string;
  userEmoji: string;
  wishText: string;
  fireworkStyle: FireworkStyleId;
  colorHex: string;
  createdAt: number;
}

export type FirecrackerTypeId =
  | 'spinner'
  | 'pop_snap'
  | 'fountain'
  | 'string_cracker'
  | 'sparkler';

export interface FirecrackerMeta {
  id: FirecrackerTypeId;
  name: string;
  emoji: string;
  desc: string;
  cooldownMs: number;
}

export const FIRECRACKER_TYPES: readonly FirecrackerMeta[] = [
  {
    id: 'spinner',
    name: 'ประทัดลูกข่าง',
    emoji: '🌀',
    desc: 'หมุนติ้วพ่นประกายไฟหลากสีวิ่งวนบนก้อนเมฆ',
    cooldownMs: 2200,
  },
  {
    id: 'pop_snap',
    name: 'ประทัดกระเทียม',
    emoji: '🧄',
    desc: 'ปาแตกดังเป๊าะ! ทำเพื่อนใกล้ ๆ สะดุ้งขำ ๆ',
    cooldownMs: 1500,
  },
  {
    id: 'fountain',
    name: 'ประทัดพลุน้ำพุ',
    emoji: '🌋',
    desc: 'ตั้งพื้นพุ่งประกายไฟทองสูงขึ้นฟ้า',
    cooldownMs: 3000,
  },
  {
    id: 'string_cracker',
    name: 'ประทัดสายแดง',
    emoji: '🧨',
    desc: 'แตกปัง ๆ ๆ รัว ๆ พร้อมกระดาษแดงปลิว',
    cooldownMs: 2800,
  },
  {
    id: 'sparkler',
    name: 'ไฟเย็นถือเดิน',
    emoji: '🎇',
    desc: 'ถือไฟเย็นประกายวิ้ง ๆ เดินเล่นทั่วลาน',
    cooldownMs: 2000,
  },
];

export type SuperstitionId = 'grapes_12' | 'count_money' | 'siam_see' | 'lucky_aura';

export type AuraColorId =
  | 'pink_heart'
  | 'gold_wealth'
  | 'lucky_red'
  | 'lucky_gold'
  | 'lucky_green'
  | 'lucky_purple';

export interface SuperstitionMeta {
  id: SuperstitionId;
  name: string;
  emoji: string;
  desc: string;
  auraId: AuraColorId;
}

export const SUPERSTITION_ACTIVITIES: readonly SuperstitionMeta[] = [
  {
    id: 'grapes_12',
    name: 'กินองุ่น 12 เม็ดใต้โต๊ะ',
    emoji: '🍇',
    desc: 'มุดใต้โต๊ะกดกินองุ่นครบ 12 เม็ด ขอพรความรักรับออร่าหัวใจ!',
    auraId: 'pink_heart',
  },
  {
    id: 'count_money',
    name: 'นับเงินรับทรัพย์',
    emoji: '💵',
    desc: 'ถือพัดแบงก์กดปัดนับเงินรัว ๆ รับออร่าทองสายเปย์!',
    auraId: 'gold_wealth',
  },
  {
    id: 'siam_see',
    name: 'เสี่ยงเซียมซีปี 2027',
    emoji: '🔮',
    desc: 'เขย่ากระบอกรับคำทำนายสายเอวเอส ความรัก การเงิน!',
    auraId: 'lucky_purple',
  },
  {
    id: 'lucky_aura',
    name: 'รับออร่าสีมงคลข้ามปี',
    emoji: '✨',
    desc: 'เลือกสีมงคลรับปีใหม่ให้ตัวละครเรืองแสงทั้งคืน!',
    auraId: 'lucky_gold',
  },
];

export const LUCKY_AURA_OPTIONS: readonly {
  id: AuraColorId;
  label: string;
  emoji: string;
  hex: number;
  cssHex: string;
  meaning: string;
}[] = [
  { id: 'pink_heart', label: 'ชมพูความรัก', emoji: '💖', hex: 0xf472b6, cssHex: '#F472B6', meaning: 'ความรักหวานฉ่ำจากองุ่น 12 เม็ด!' },
  { id: 'gold_wealth', label: 'ทองสายเปย์', emoji: '💰', hex: 0xfacc15, cssHex: '#FACC15', meaning: 'เงินไหลมาเทมา นับแบงก์ไม่หวาดไม่ไหว!' },
  { id: 'lucky_red', label: 'แดงเฮงปัง', emoji: '❤️', hex: 0xef4444, cssHex: '#EF4444', meaning: 'เสน่ห์แรง ดวงความรักพุ่ง!' },
  { id: 'lucky_gold', label: 'เหลืองทองมั่งคั่ง', emoji: '🌟', hex: 0xf59e0b, cssHex: '#F59E0B', meaning: 'โบนัสเข้า เงินเก็บล้นกระเป๋า!' },
  { id: 'lucky_green', label: 'เขียวเอวเอส', emoji: '💚', hex: 0x22c55e, cssHex: '#22C55E', meaning: 'น้ำหนักลงฮวบ กินชาบูก็ยังเอวเอส!' },
  { id: 'lucky_purple', label: 'ม่วงรุ่งเรือง', emoji: '💜', hex: 0xa855f7, cssHex: '#A855F7', meaning: 'งานปัง เลื่อนขั้น ดวงพุ่งทะลุเมฆ!' },
];

export const NY_SIAM_SEE_FORTUNES: readonly {
  number: number;
  grade: string;
  text: string;
}[] = [
  { number: 1, grade: 'ใบที่ 1 • ดีเยี่ยมมาก!!', text: 'ปี 2027 เอวเอสเข้าใกล้แค่เอื้อม เงินทองไหลมาเทมา แถมมีคนเลี้ยงชาบูฟรี!' },
  { number: 7, grade: 'ใบที่ 7 • เฮงรับต้นปี', text: 'ระวังเดินสะดุดความรวย! ก้าวเดินทุกวันจะนำโชคก้อนโตมาให้ในไตรมาสแรก' },
  { number: 9, grade: 'ใบที่ 9 • ดวงความรักพุ่ง', text: 'กินองุ่นใต้โต๊ะปีนี้มีลุ้น! จะมีคนน่ารักชวนไปวิ่งออกกำลังกายด้วยกัน' },
  { number: 14, grade: 'ใบที่ 14 • สายเปย์ใจบุญ', text: 'การงานก้าวกระโดด โบนัสจัดเต็ม แต่อย่าเผลอสั่งชานมไข่มุกดึกเกินไปนะ!' },
  { number: 19, grade: 'ใบที่ 19 • พุงยุบแบบงง ๆ', text: 'ปีนี้ระบบเผาผลาญทำงานดีเป็นพิเศษ! แค่เดินเล่นบนลานก้อนเมฆก็เบิร์นแล้ว' },
  { number: 24, grade: 'ใบที่ 24 • ดาวเด่นประจำเกาะ', text: 'ออร่าเปล่งประกายสุดในแก๊ง! แต่ระวังแมวสามสีแอบมาโปรยเหรียญใส่นะ 🐱' },
  { number: 27, grade: 'ใบที่ 27 • เลขมงคล 2027!', text: 'มหาเฮงแห่งปี 2027! สมหวังทั้งหุ่นดี ทั้งเงินเก็บ และทริปเที่ยวในฝัน' },
];

export type CloudDrinkId = 'beer' | 'champagne' | 'aurora_cocktail' | 'boba_cocoa';

export interface CloudDrinkMeta {
  id: CloudDrinkId;
  name: string;
  emoji: string;
  desc: string;
  alcoholStrength: number; // 0 = non-alcoholic (clears tipsy!)
  cupColorHex: number;
  liquidHex: number;
}

export const CLOUD_DRINKS: readonly CloudDrinkMeta[] = [
  {
    id: 'beer',
    name: 'เบียร์สดฟองฟู่',
    emoji: '🍺',
    desc: 'แก้วเบียร์เย็นเจี๊ยบฟองนุ่ม ชนแก้วชมพลุฟินสุด ๆ',
    alcoholStrength: 1,
    cupColorHex: 0xfef3c7,
    liquidHex: 0xf59e0b,
  },
  {
    id: 'champagne',
    name: 'แชมเปญปีใหม่',
    emoji: '🥂',
    desc: 'แชมเปญฟองละเอียดฉลองเที่ยงคืน 00:00!',
    alcoholStrength: 1,
    cupColorHex: 0xe0f2fe,
    liquidHex: 0xfde68a,
  },
  {
    id: 'aurora_cocktail',
    name: 'ค็อกเทลออโรร่า',
    emoji: '🍹',
    desc: 'ค็อกเทลเรืองแสงสีฟ้า-ชมพูสุดหรูบนก้อนเมฆ',
    alcoholStrength: 1,
    cupColorHex: 0xf0f9ff,
    liquidHex: 0x38bdf8,
  },
  {
    id: 'boba_cocoa',
    name: 'ชานม / โกโก้ร้อน',
    emoji: '🧋',
    desc: 'อุ่นละมุนสายไม่ดื่ม (ช่วยสร่างเมาด้วยนะ!)',
    alcoholStrength: 0,
    cupColorHex: 0xfde68a,
    liquidHex: 0x92400e,
  },
];

export interface CloudSeatDef {
  seatId: string;
  group: 'swing' | 'picnic_0' | 'picnic_1' | 'picnic_2' | 'grape_table';
  label: string;
  x: number;
  y: number;
  z: number;
  /** Remember: characters face +X at rotY=0, so Math.PI/2 faces North (-Z) toward Stage & Fireworks! */
  facingY: number;
  seatIndex: number;
  lounge?: boolean;
}

// Cloud Platform Layout Constants (centered at 0, 0; walkable elevation y = 0.2)
export const CLOUD_PLATFORM_RADIUS = 34;
export const CLOUD_GROUND_Y = 0.2;
export const CLOUD_SPAWN_POINT = { x: 0, y: CLOUD_GROUND_Y, z: 10.5 };
export const CLOUD_STAGE_POS = { x: 0, z: -17.5 };
export const CLOUD_LIVE_SCREEN_POS = { x: 12.2, z: -14.8 };
export const CLOUD_DANCE_PLAZA_POS = { x: 0, z: -7.5 };
export const CLOUD_SWING_POS = { x: 0, z: 19.2 };
export const CLOUD_BAR_POS = { x: -18.5, z: -7.5 };
export const CLOUD_SUPERSTITION_POS = { x: 18.0, z: -6.5 };
export const CLOUD_GRAPE_TABLE_POS = { x: 15.8, z: -3.2 };
export const CLOUD_FIRECRACKER_POS = { x: 17.0, z: 5.5 };
export const CLOUD_WISH_BOX_POS = { x: -11.5, z: -2.0 };

export const CLOUD_PICNIC_MATS: readonly {
  id: 'picnic_0' | 'picnic_1' | 'picnic_2';
  label: string;
  x: number;
  z: number;
  colorHex: number;
  stripeHex: number;
}[] = [
  { id: 'picnic_0', label: 'เสื่อปิกนิกชมพลุฝั่งซ้าย', x: -13.2, z: 13.8, colorHex: 0xf472b6, stripeHex: 0xfef3c7 },
  { id: 'picnic_1', label: 'เสื่อปิกนิกชมพลุฝั่งขวา', x: 13.2, z: 13.8, colorHex: 0x38bdf8, stripeHex: 0xfef3c7 },
  { id: 'picnic_2', label: 'เสื่อปิกนิกข้างบาร์เมฆ', x: -17.0, z: 3.0, colorHex: 0xa78bfa, stripeHex: 0xfde68a },
];

function buildCloudSeats(): CloudSeatDef[] {
  const seats: CloudSeatDef[] = [];

  // 1. Long 6-Seat Cloud Swing facing North (-Z, rotY = PI/2) toward Concert Stage & Fireworks
  const swingOffsets = [-3.75, -2.25, -0.75, 0.75, 2.25, 3.75];
  swingOffsets.forEach((dx, idx) => {
    seats.push({
      seatId: `swing_${idx}`,
      group: 'swing',
      label: `ชิงช้าก้อนเมฆ ที่นั่ง ${idx + 1}/6`,
      x: CLOUD_SWING_POS.x + dx,
      y: CLOUD_GROUND_Y + 0.62,
      z: CLOUD_SWING_POS.z,
      facingY: Math.PI / 2,
      seatIndex: idx,
    });
  });

  // 2. 3 Picnic Mats (5 seats each, cozy semicircle facing North toward Fireworks!)
  const matLocalSpots: readonly [dx: number, dz: number, rotDelta: number, lounge: boolean][] = [
    [-1.65, 1.0, -0.22, false],
    [-0.55, 1.35, -0.08, true],
    [0.65, 1.35, 0.08, true],
    [1.7, 0.95, 0.22, false],
    [0.0, -0.85, 0.0, false],
  ];
  CLOUD_PICNIC_MATS.forEach((mat) => {
    matLocalSpots.forEach(([dx, dz, rotDelta, lounge], idx) => {
      seats.push({
        seatId: `${mat.id}_${idx}`,
        group: mat.id,
        label: `${mat.label} (${idx + 1}/5)`,
        x: mat.x + dx,
        y: CLOUD_GROUND_Y + 0.08,
        z: mat.z + dz,
        facingY: Math.PI / 2 + rotDelta,
        seatIndex: idx,
        lounge,
      });
    });
  });

  // 3. 4 Under-Table Seats for the 12-Grape New Year Superstition!
  const tableOffsets: readonly [dx: number, dz: number, facingY: number][] = [
    [-0.75, 0.55, Math.PI / 2],
    [0.75, 0.55, Math.PI / 2],
    [-0.75, -0.55, -Math.PI / 2],
    [0.75, -0.55, -Math.PI / 2],
  ];
  tableOffsets.forEach(([dx, dz, facingY], idx) => {
    seats.push({
      seatId: `grape_table_${idx}`,
      group: 'grape_table',
      label: `ใต้โต๊ะกินองุ่น (${idx + 1}/4)`,
      x: CLOUD_GRAPE_TABLE_POS.x + dx,
      y: CLOUD_GROUND_Y + 0.04,
      z: CLOUD_GRAPE_TABLE_POS.z + dz,
      facingY,
      seatIndex: idx,
    });
  });

  return seats;
}

export const CLOUD_SEATS: readonly CloudSeatDef[] = buildCloudSeats();

export function getCloudSeatById(seatId: string | null | undefined): CloudSeatDef | undefined {
  if (!seatId) return undefined;
  return CLOUD_SEATS.find((s) => s.seatId === seatId);
}

export function pickAvailableCloudSeat(
  group: CloudSeatDef['group'],
  occupiedSeatIds: ReadonlySet<string>
): CloudSeatDef | null {
  const candidates = CLOUD_SEATS.filter((s) => s.group === group);
  return candidates.find((s) => !occupiedSeatIds.has(s.seatId)) ?? null;
}

export function isValidFireworkStyle(id: unknown): id is FireworkStyleId {
  return typeof id === 'string' && FIREWORK_STYLES.some((s) => s.id === id);
}

export function isValidFirecrackerType(id: unknown): id is FirecrackerTypeId {
  return typeof id === 'string' && FIRECRACKER_TYPES.some((f) => f.id === id);
}

export function isValidCloudDrinkId(id: unknown): id is CloudDrinkId {
  return typeof id === 'string' && CLOUD_DRINKS.some((d) => d.id === id);
}

export function isValidAuraColorId(id: unknown): id is AuraColorId {
  return typeof id === 'string' && LUCKY_AURA_OPTIONS.some((a) => a.id === id);
}

/**
 * Extracts a clean 11-char YouTube Video ID from a full YouTube URL, short link, or raw ID.
 */
export function parseYoutubeVideoId(raw: unknown): string {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(str)) return str;
  const patterns = [
    /[?&]v=([A-Za-z0-9_-]{11})/,
    /youtu\.be\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/live\/([A-Za-z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = str.match(re);
    if (m && m[1]) return m[1];
  }
  return '';
}

export function sanitizeNewYearWishText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, NY_WISH_MAX_LENGTH);
}

export function sanitizeNewYearWishPayload(body: Record<string, unknown>) {
  const rawUid = Number(body.userId ?? 0);
  const uid = Number.isFinite(rawUid) && rawUid > 0 ? Math.trunc(rawUid) : null;
  const userName = String(body.userName ?? 'ผู้ร่วมเคาท์ดาวน์')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 32) || 'ผู้ร่วมเคาท์ดาวน์';
  const userEmoji = String(body.userEmoji ?? '🎆').trim().slice(0, 8) || '🎆';
  const wishText = sanitizeNewYearWishText(body.wishText ?? body.caption ?? '');
  const fireworkStyle: FireworkStyleId = isValidFireworkStyle(body.fireworkStyle)
    ? body.fireworkStyle
    : 'chrysanthemum';
  const rawColor = String(body.colorHex ?? '#FBBF24').trim();
  const colorHex = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : '#FBBF24';

  return {
    uid,
    userName,
    userEmoji,
    wishText,
    fireworkStyle,
    colorHex,
  };
}

export function sanitizeNewYearControlState(raw: unknown): NewYearControlState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_NEW_YEAR_CONTROL_STATE };
  }
  const obj = raw as Record<string, unknown>;
  const rawWorld = String(obj.worldOverride ?? 'auto');
  const worldOverride: FestivalWorldOverrideMode =
    rawWorld === 'force_on' || rawWorld === 'force_off' ? rawWorld : 'auto';

  const rawShow = String(obj.showOverride ?? 'auto');
  const showOverride: NewYearShowOverrideMode =
    rawShow === 'countdown_10s' || rawShow === 'fireworks_now' ? rawShow : 'auto';

  const anchor = Number(obj.showOverrideAnchorMs ?? 0);
  const showOverrideAnchorMs =
    Number.isFinite(anchor) && anchor > 0 ? Math.floor(anchor) : 0;

  const islandYoutubeId = parseYoutubeVideoId(obj.islandYoutubeId);
  const concertYoutubeId = parseYoutubeVideoId(obj.concertYoutubeId);
  const midnightYoutubeId = parseYoutubeVideoId(obj.midnightYoutubeId);
  const liveYoutubeId = parseYoutubeVideoId(obj.liveYoutubeId);
  const liveYoutubeTitle = String(obj.liveYoutubeTitle ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 60);
  const updatedAtRaw = Number(obj.updatedAt ?? 0);
  const updatedAt =
    Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? Math.floor(updatedAtRaw) : 0;

  return {
    worldOverride,
    showOverride,
    showOverrideAnchorMs,
    islandYoutubeId,
    concertYoutubeId,
    midnightYoutubeId,
    liveYoutubeId,
    liveYoutubeTitle,
    updatedAt,
  };
}

export function mapRowToNewYearWish(r: Record<string, unknown>): NewYearWishItem {
  return {
    id: Number(r.id ?? 0),
    userId: r.user_id !== null && r.user_id !== undefined ? Number(r.user_id) : null,
    userName: String(r.user_name || 'ผู้ร่วมเคาท์ดาวน์'),
    userEmoji: String(r.user_emoji || '🎆'),
    wishText: sanitizeNewYearWishText(r.wish_text || ''),
    fireworkStyle: isValidFireworkStyle(r.firework_style) ? r.firework_style : 'chrysanthemum',
    colorHex: String(r.color_hex || '#FBBF24'),
    createdAt: Number(r.created_at || Date.now()),
  };
}
