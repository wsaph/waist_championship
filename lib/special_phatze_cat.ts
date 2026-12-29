/**
 * Special Event Configuration & Helpers for Phat's Chaotic Chonky Calico Cat.
 *
 * Active immediately (starting 2026-12-22 17:00 Bangkok, UTC+7) until stopped
 * manually (via code or Force OFF in `/cat-puppet`).
 *
 * Pure TypeScript (safe for server, client, and pure engine tests).
 */

export const PHATZE_SPECIAL_CAT_START_ISO = '2026-12-22T17:00:00+07:00';
export const PHATZE_SPECIAL_CAT_END_ISO = '2099-12-31T23:59:59+07:00';
export const PHATZE_SPECIAL_CAT_START_MS = Date.parse(PHATZE_SPECIAL_CAT_START_ISO);
export const PHATZE_SPECIAL_CAT_END_MS = Date.parse(PHATZE_SPECIAL_CAT_END_ISO);

export const PHATZE_SPECIAL_CAT_DURATION_MS =
  PHATZE_SPECIAL_CAT_END_MS - PHATZE_SPECIAL_CAT_START_MS;

export const PHATZE_CAT_REALTIME_EVENT = 'phatze_cat_puppet';
export const PHATZE_CAT_SPEECH_ACK_EVENT = 'phatze_cat_speech_ack';
export const PHATZE_CAT_COIN_DROP_EVENT = 'phatze_cat_coin_drop';
export const PHATZE_CAT_COIN_CLAIMED_EVENT = 'phatze_cat_coin_claimed';

export const SPECIAL_CAT_COIN_AMOUNT = 1;
export const SPECIAL_CAT_COIN_COOLDOWN_MS = 4500;
export const SPECIAL_CAT_COIN_WALK_MIN_INTERVAL_MS = 8000;
export const SPECIAL_CAT_COIN_WALK_MAX_INTERVAL_MS = 14000;
export const SPECIAL_CAT_COIN_MAX_ACTIVE = 100;
export const SPECIAL_CAT_COIN_TTL_MS = 10 * 60 * 1000;
export const SPECIAL_CAT_GUARD_PRANK_COOLDOWN_MS = 24_000;

export const DEFAULT_PHATZE_CAT_PUPPET_KEY = 'meow24';

export interface SpecialCatDroppedCoin {
  token: string;
  ownerUserId: number;
  ownerName: string;
  amount: number;
  fromX: number;
  fromZ: number;
  x: number;
  z: number;
  createdAt: number;
  expiresAt: number;
}

export type SpecialCatTargetMode = 'auto' | 'rank1' | 'user';
export type SpecialCatScheduleOverride = 'schedule' | 'force_on' | 'force_off';
export type SpecialCatSabotageMode = 'playful' | 'strict' | 'off';
export type SpecialCatForcedAction =
  | ''
  | 'butt'
  | 'provoke'
  | 'refuse'
  | 'vanish'
  | 'sabotage'
  | 'return'
  | 'clone'
  | 'giant'
  | 'paw_screen'
  | 'leash_pull'
  | 'trip_walk'
  | 'hijack_cam'
  | 'firework_rocket';

export type SpecialCatOwnerPrankAction =
  | 'paw_screen'
  | 'leash_pull'
  | 'trip_walk'
  | 'hijack_cam';

export const SPECIAL_CAT_FORCED_ACTION_LIST: readonly Exclude<SpecialCatForcedAction, ''>[] = [
  'butt',
  'provoke',
  'refuse',
  'vanish',
  'sabotage',
  'return',
  'clone',
  'giant',
  'paw_screen',
  'leash_pull',
  'trip_walk',
  'hijack_cam',
  'firework_rocket',
];

export function isValidSpecialCatForcedAction(
  value: string
): value is Exclude<SpecialCatForcedAction, ''> {
  return (SPECIAL_CAT_FORCED_ACTION_LIST as readonly string[]).includes(value);
}

export function isOwnerPrankAction(
  value: SpecialCatForcedAction
): value is SpecialCatOwnerPrankAction {
  return (
    value === 'paw_screen' ||
    value === 'leash_pull' ||
    value === 'trip_walk' ||
    value === 'hijack_cam'
  );
}

export function getSpecialCatForcedActionDurationMs(action: SpecialCatForcedAction): number {
  switch (action) {
    case 'clone':
    case 'giant':
      return 12_000;
    case 'paw_screen':
      return 7_000;
    case 'trip_walk':
      return 6_000;
    case 'leash_pull':
    case 'hijack_cam':
      return 4_500;
    case 'firework_rocket':
      return 9_000;
    default:
      return 9_000;
  }
}

export interface SpecialCatPuppetState {
  speechId: number;
  speechText: string;
  speechExpiresAt: number;
  speakAloud: boolean;
  forcedAction: SpecialCatForcedAction;
  forcedActionUntil: number;
  targetMode: SpecialCatTargetMode;
  targetUserId: number | null;
  scheduleOverride: SpecialCatScheduleOverride;
  sabotageMode: SpecialCatSabotageMode;
  coinScatterEnabled: boolean;
  updatedAt: number;
}

export const DEFAULT_SPECIAL_CAT_PUPPET_STATE: SpecialCatPuppetState = {
  speechId: 0,
  speechText: '',
  speechExpiresAt: 0,
  speakAloud: false,
  forcedAction: '',
  forcedActionUntil: 0,
  targetMode: 'auto',
  targetUserId: null,
  scheduleOverride: 'force_on',
  sabotageMode: 'playful',
  coinScatterEnabled: true,
  updatedAt: 0,
};

export type CoinSabotageActivity =
  | 'fishing'
  | 'lunch_coin'
  | 'minigame'
  | 'gacha'
  | 'fortune'
  | 'daily_checkin';

export const COIN_SABOTAGE_HEADLINE = 'จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!!';

export const COIN_SABOTAGE_ACTIVITY_COPY: Record<
  CoinSabotageActivity,
  {
    title: string;
    detail: string;
    pleaButton: string;
    buttTaunt: string;
    escapeButton: string;
  }
> = {
  fishing: {
    title: '🎣 ไม่ให้ตกปลาหาเหรียญโว้ย!!',
    detail: 'จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!! ปลาในทะเลก็ของเรานะทาส!',
    pleaButton: 'ขอตกปลาแป๊บเดียวเถอะนะ 🙏',
    buttTaunt: 'ไม่ให้โว้ย! ตบปลาคืนทะเลให้หมดเลย แบร่! 🍑🐟',
    escapeButton: 'แอบย่องหนีแมวอ้วนไปตกปลา 🏃💨',
  },
  lunch_coin: {
    title: '🪙 แมวอ้วนนอนทับเหรียญพักเที่ยง!!',
    detail: 'จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!! ไม่ให้เก็บโว้ย เหรียญนี้เรานอนจองแล้ว!',
    pleaButton: 'ลุกก่อนเถอะ ขอเก็บเหรียญหน่อย 😭',
    buttTaunt: 'ไม่ลุกโว้ย! พุงหนักลุกไม่ขึ้น หันก้นให้ดูแทนละกัน 🍑😜',
    escapeButton: 'แอบจกเหรียญใต้พุงแมวอ้วน 🏃💨',
  },
  minigame: {
    title: '🎮 ห้ามแอบไปเล่นมินิเกมปั๊มเหรียญ!!',
    detail: 'จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!! อยู่เล่นกับเรานี่ไม่ต้องไปไหน!',
    pleaButton: 'ขอเล่นเกมตานึงนะนะ 🙏',
    buttTaunt: 'ไม่ให้เล่นโว้ย! มีแมวสามสีแล้วยังจะไปเล่นกับใครอีก 🍑💢',
    escapeButton: 'แอบหนีแมวอ้วนเข้าสนามแข่ง 🏃💨',
  },
  gacha: {
    title: '🎰 จะเปิดตู้กาชาทำไมอีก!!',
    detail: 'จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!! จะไปสุ่มหาตัวอื่นเหรอ เดี๋ยวตบเลย! 🐾💢',
    pleaButton: 'แวะดูเฉยๆ ไม่ได้นอกใจนะ 🥺',
    buttTaunt: 'ไม่เชื่อโว้ย! หันตูดงอนใส่เลย แบร่! 🍑😤',
    escapeButton: 'แอบเปิดร้าน/ตู้กาชาเบาๆ 🏃💨',
  },
  fortune: {
    title: '🔮 ไม่ต้องไปดูดวงหาเหรียญเพิ่ม!!',
    detail: 'จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!! แค่นี้ก็ดวงดีสุดในเกาะแล้วทาส!',
    pleaButton: 'ขอเสี่ยงเซียมซีใบเดียวเอง 🙏',
    buttTaunt: 'ไม่ให้ดูโว้ย! ดวงวันนี้คือต้องเลี้ยงปลาทูเราอย่างเดียว 🍑🐱',
    escapeButton: 'แอบเข้าซุ้มหมอดูตอนแมวเผลอ 🏃💨',
  },
  daily_checkin: {
    title: '🌅 รับเหรียญเช้าอีกแล้วเหรอ?!',
    detail: 'เฮ้ย! จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!! แบ่งมาซื้อปลาทูด้วยนะทาส! 🐱💢💰',
    pleaButton: 'รับทราบค่ะท่านแมว 🙏',
    buttTaunt: 'ดีมาก! หันตูดให้เป็นรางวัล 🍑😜',
    escapeButton: 'ปิดหน้าต่าง',
  },
};

export type SpecialCatProvokeStyle =
  | 'rear_up'
  | 'taunt_bounce'
  | 'snob_butt'
  | 'orbit_circle';

export interface SpecialCatProvokeScenario {
  id: string;
  style: SpecialCatProvokeStyle;
  line: string;
}

export const PHATZE_PEER_PROVOKE_SCENARIOS: readonly SpecialCatProvokeScenario[] = [
  // 1-5: สายท้าตี / ขู่ฟ่อ (ยืน 2 ขา + เส้นเลือดปูด)
  { id: 'belly_challenge', style: 'rear_up', line: 'มองพุงหาเรื่องเหรอ?! แบร่! เข้ามาดิ๊ 😜🥊' },
  { id: 'pink_paw_slap', style: 'rear_up', line: 'เข้ามาดิ๊ กลัวที่ไหน! โดนอุ้งเท้าชมพูแน่ 🐾💢' },
  { id: 'belly_slap_duel', style: 'rear_up', line: 'มองหน้าแบบนี้ อยากโดนตบพุงเหรอ?! 🥊🐱' },
  { id: 'arm_wrestle', style: 'rear_up', line: 'แน่จริงมางัดข้อกับแมวสามสีดิ๊ ขาสั้นก็ชนะได้! 💪🐾' },
  { id: 'chonky_charge', style: 'rear_up', line: 'จ้องนานไปแล้วนะ! เดี๋ยวพุ่งเอาพุงกระแทกเลยนิ! 💥🐱' },

  // 6-10: สายยั่วของกิน / ล่มแผนลดเอว (กระโดดเด้งๆ ยั่วกวนๆ)
  { id: 'shabu_tempt', style: 'taunt_bounce', line: 'เอวแค่นี้ยังจะเดินอีกเหรอ ไปกินชาบูไป๊! 🍲' },
  { id: 'boba_tempt', style: 'taunt_bounce', line: 'เดินเหนื่อยแล้วมั้ง แวะสั่งชานมไข่มุกหวานร้อยเถอะ! 🧋😜' },
  { id: 'mookata_tempt', style: 'taunt_bounce', line: 'คืนนี้หมูกระทะไหมล่ะ? น้ำจิ้มเด็ดรออยู่นะทาส! 🥓🔥' },
  { id: 'fried_chicken_tempt', style: 'taunt_bounce', line: 'ลดเอวทำไมให้เหนื่อย กินไก่ทอดชีสยืดดีกว่าเยอะ! 🍗🧀' },
  { id: 'mango_rice_tempt', style: 'taunt_bounce', line: 'ข้าวเหนียวมะม่วงราดกะทิฉ่ำๆ กำลังเรียกหาอยู่นะ! 🥭🍚' },

  // 11-15: สายเชิดหยิ่ง / ดารา (หันก้นส่ายตูดใส่เพื่อน)
  { id: 'celebrity_lane', style: 'snob_butt', line: 'หลบทางหน่อยซิ ยืนเกะกะทางเดินดาราสามสี! 🍑✨' },
  { id: 'rare_flex', style: 'snob_butt', line: 'สัตว์เลี้ยงธรรมดาอย่ามาเทียบ ของแรร์ต้องหันก้นให้ดู! 🍑👑' },
  { id: 'mackerel_tribute', style: 'snob_butt', line: 'ไม่มีปลาทูมาถวาย ก็เชิญคุยกับตูดเราไปก่อนนะ! 🐟🍑' },
  { id: 'jealous_chonky', style: 'snob_butt', line: 'อิจฉาความอ้วนกลมระดับตำนานอ่ะดิ๊ แบร่! 🍑😜' },
  { id: 'no_autograph', style: 'snob_butt', line: 'วันนี้ไม่รับแจกลายเซ็นจ้า ชมแต่พวงหางไปละกัน! 🌸🍑' },

  // 16-20: สายป่วนประชิด (วิ่งวนรอบตัวเพื่อน 1-2 รอบแล้วเบรกหันตูดใส่)
  { id: 'orbit_block', style: 'orbit_circle', line: 'วิ่งวนดักหน้าเลย! ดูซิจะเดินหนีแมวอ้วนพ้นไหม 🌀🐱' },
  { id: 'slower_than_cat', style: 'orbit_circle', line: 'เดินช้ากว่าแมวขาสั้นอีกนะเนี่ย วนรอบให้ดูเลยเอ้า! 💨😜' },
  { id: 'ruin_step_count', style: 'orbit_circle', line: 'แกล้งนับก้าวให้ผิด! หนึ่ง สอง ห้า แปด เอาใหม่เลย! 🔢🐾' },
  { id: 'island_boss_cut', style: 'orbit_circle', line: 'ปาดหน้าหนึ่งที! เกาะนี้แมวสามสีเป็นเจ้าถิ่นนะรู้ยัง 🏁🐱' },
  { id: 'orbit_butt_finish', style: 'orbit_circle', line: 'วนรอบเสร็จแถมส่ายตูดปิดท้ายให้ 1 ที แบร่!! 🌀🍑' },
] as const;

export const PHATZE_CAT_LINES = {
  swagger: [
    'เดินช้าๆ หน่อยทาส ขาสั้นตามไม่ทัน!! 😤',
    'พุงกลมๆ แบบนี้แหละ ของแรร์ระดับตำนาน 😜',
    'มองพุงทำไม อยากเกาอ่ะดิ๊ ไม่ให้เกาหรอก!',
    'นี่สัตว์เลี้ยงพิเศษของแชมป์นะ กราบซะทาส 🌸🐱',
    'อันดับ 1 แล้วไง ยังไงก็ต้องเดินตามหลังเราอยู่ดี!',
  ],
  catchup: [
    'รอด้วยโว้ยทาส!! ขาสั้นวิ่งไม่ทัน!! 😤💦',
    'เดินเร็วไปไหน พุงมันหนักนะรู้มั้ย!! 🐱💢',
    'หนีไม่พ้นหรอกทาส วาร์ปมาดักหน้าเลย! 💨😜',
  ],
  provoke: PHATZE_PEER_PROVOKE_SCENARIOS.map((s) => s.line),
  guardPrank: [
    'พี่ยาม หลบไปดิ๊ ยืนเกะกะทางเดินดารา! 🥊🐱',
    'แกล้งพี่ยามฟรีไม่ต้องเสียเหรียญ แบร่!! 😜💥',
    'พี่ยามเผลอแล้ว! แมวสามสีจัดให้ชุดใหญ่! 🐾🔥',
    'ดาราสามสีจะผ่าน พี่ยามรับของฝากไปเลย! 🌸💣',
  ],
  trackRefuse: [
    'ไม่เข้าลู่ว้อย เหนื่อย! นอนอืดดูทาสวิ่งละกัน 🛋️',
    'เข้าลู่ให้โง่เหรอ พุงใหญ่ขนาดนี้วิ่งไม่ไหวหรอก 😜',
    'ทาสวิ่งไปคนเดียวดิ เราขอนอนตะแคงตากลมข้างลู่!',
    'ลู่วิ่งสีแดงมันร้อนตีน นอนดูเฉยๆ ดีกว่า 🐱🛋️',
  ],
  vanish: [
    'เบื่อละ บายนะทาส ไปหาปลาทูกินดีกว่า 💨',
    'อยู่ด้วยแล้วเหนื่อย หายตัวไปเที่ยวแป๊บ! 💨😜',
    'บายจ้าาา ปล่อยทาสเดินเหงาคนเดียวเลย! 🐾💨',
  ],
  returnBack: [
    'กลับมาละ คิดถึงพุงเราอ่ะดิ๊ 😏🐱',
    'อิ่มปลาทูละ กลับมาป่วนต่อดีกว่า 😜🌸',
    'ตกใจอ่ะดิ๊ นึกว่าหนีไปแล้วล่ะสิ! 🐱✨',
  ],
  antiPhotoButt: [
    'ซูมแคปทำไม?! อยากดูตูดอ้วนๆ อ่ะดิ๊ แบร่! 🍑😜',
    'ไม่ให้ถ่ายรูปโว้ย!! หันก้นให้เลย 😤🚫📸',
    'วนกล้องไปเหอะ ยังไงก็เห็นแต่ตูดกับหาง! 🐱🍑',
    'ห้ามแอบถ่ายดาราโดยไม่ได้รับอนุญาต!! 📸🚫',
    'แคปไปเลยจ้า ได้แต่รูปตูดแมวสามสี 🍑🌸',
  ],
  coinSabotage: [
    'จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!! 🐱💢💰',
    'ไม่ให้เก็บเหรียญโว้ย! จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!!',
    'หยุดหาเหรียญเดี๋ยวนี้! มีแมวสามสีอยู่นี่แล้วยังไม่พออีกเหรอ?! 🐾💢',
  ],
  onsenEdge: [
    'ไม่ลงน้ำโว้ย ขนฟูเปียกหมด นอนเฝ้าขอบบ่อละกัน 🐱💦',
    'แช่ไปคนเดียวดิทาส น้ำร้อนเดี๋ยวพุงหด! 😜♨️',
  ],
  clicked: [
    'มาจิ้มพุงทำไม!! หาเรื่องเหรอ?! 🥊😜',
    'อย่ามาจับนะ เดี๋ยวหันก้นใส่เลย! 🍑💢',
    'จิ้มอยู่นั่นแหละ มีปลาทูให้กินป่าว?! 🐟🐱',
  ],
  clone: [
    'คาถาแยกเงาพันร่าง!! รุมทาสเลยพวกเรา!! 💨🐱',
    'ตัวเดียวยังป่วนไม่พอ เอาไป 4 ตัวเลยทาส!! 😜🐾',
    'ซ้ายก็แมว ขวาก็แมว หนีไม่พ้นหรอก!! 👥🐱',
  ],
  giant: [
    'ร่างไคจูแมวสามสี!! พุงยักษ์ถล่มเกาะ!! 🦖🐱',
    'ตัวใหญ่กว่าทาสแล้วนะ ยอมกราบซะดีๆ!! 😜💥',
    'โหมดแมวยักษ์!! ระวังโดนพุงทับนะทาส!! 🌸🦖',
  ],
  pawScreen: [
    'ห้ามมองจออื่น!! มองอุ้งเท้าชมพูก่อน 🐾😜',
    'ตบหน้าจอเบาๆ สนใจเราหน่อยสิทาส!! 🐾🌸',
  ],
  leashPull: [
    'จะหนีไปไหน!! กลับมาเกาพุงก่อน!! 🧲🐱',
    'คล้องสายจูงลากกลับเลย อย่าคิดหนีนะทาส!! 🎀🐾',
  ],
  tripWalk: [
    'พันแข้งพันขา!! จะรีบเดินไปไหนล่ะทาส 🌀😜',
    'ซ้ายเป็นขวา ขวาเป็นซ้าย เดินงงเลยล่ะสิ!! 🐱🌀',
  ],
  hijackCam: [
    'มองเราสิทาส จะไปมองอย่างอื่นทำไม!! 📸🐱',
    'ซูมหน้าดาราสามสีเดี๋ยวนี้!! 🌸📸',
  ],
} as const;

export const PHATZE_PUPPET_QUICK_PRESETS: readonly {
  label: string;
  text: string;
  action?: SpecialCatForcedAction;
}[] = [
  {
    label: '💰 ห้ามเก็บเหรียญ!',
    text: 'จะเอาเหรียญไปทำอะไรอีก แมวสามสีอยู่นี่แล้ว!! 🐱💢💰',
    action: 'sabotage',
  },
  {
    label: '👀 แอบกินชานม',
    text: 'Phat แอบกินชานมอีกแล้วใช่ไหม เรารู้นะ!! 👀🧋',
    action: 'provoke',
  },
  {
    label: '🍑 หยุดซูมตูด!',
    text: 'Phat หยุดซูมตูดเราเดี๋ยวนี้! หวงนะ!! 🍑🚫📸',
    action: 'butt',
  },
  {
    label: '🎙️ แมวพูดได้!',
    text: 'ตกใจล่ะสิ Phat... ใช่แล้ว เราเป็นแมวพูดได้เองแหละ 🐱🎙️',
    action: 'provoke',
  },
  {
    label: '🛋️ ไม่เข้าลู่!',
    text: 'อันดับ 1 แล้วไง ไม่เข้าลู่ให้หรอก ขอนอนอืดอยู่ตรงนี้แหละ แบร่! 🛋️😜',
    action: 'refuse',
  },
  {
    label: '🏃 ไล่ไปเดิน!',
    text: 'Phat เลิกจ้องจอแล้วไปเดินเพิ่มอีก 5,000 ก้าวเดี๋ยวนี้ทาส! 🏃💨',
    action: 'provoke',
  },
  {
    label: '💨 หายตัวแกล้ง!',
    text: 'เบื่อ Phat ละ หนีไปหาของกินดีกว่า บายยย! 💨🐱',
    action: 'vanish',
  },
];

export function pickRandomLine(lines: readonly string[], seed?: number): string {
  if (!lines.length) return '';
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return lines[Math.abs(Math.floor(seed)) % lines.length];
  }
  return lines[Math.floor(Math.random() * lines.length)];
}

export function pickRandomProvokeScenario(
  rng: () => number = Math.random,
  excludeId?: string
): SpecialCatProvokeScenario {
  const pool =
    excludeId && PHATZE_PEER_PROVOKE_SCENARIOS.length > 1
      ? PHATZE_PEER_PROVOKE_SCENARIOS.filter((s) => s.id !== excludeId)
      : PHATZE_PEER_PROVOKE_SCENARIOS;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  return pool[idx] ?? PHATZE_PEER_PROVOKE_SCENARIOS[0];
}

export function rollNextSpecialCatWalkCoinIntervalMs(rng: () => number = Math.random): number {
  const span = SPECIAL_CAT_COIN_WALK_MAX_INTERVAL_MS - SPECIAL_CAT_COIN_WALK_MIN_INTERVAL_MS;
  const clamped = Math.max(0, Math.min(1, rng()));
  return Math.round(SPECIAL_CAT_COIN_WALK_MIN_INTERVAL_MS + clamped * span);
}

/**
 * Computes a snappy, chat-like bubble duration (3–5 seconds) based on message length
 * so live back-and-forth conversations feel natural without lingering on screen.
 */
export function computeSpecialCatChatDurationSec(text: string): number {
  const len = String(text ?? '').trim().length;
  if (len <= 20) return 3;
  if (len <= 55) return 4;
  return 5;
}

/** Pinned speech stays on the cat until replaced by a new chat or cleared via `clearSpeech`. */
export const SPECIAL_CAT_PINNED_SPEECH_MS = 24 * 60 * 60 * 1000;
export const SPECIAL_CAT_PINNED_THRESHOLD_MS = 60 * 60 * 1000;

export function isSpecialCatSpeechPinned(
  speechExpiresAt: number,
  nowMs: number = Date.now()
): boolean {
  return speechExpiresAt > nowMs + SPECIAL_CAT_PINNED_THRESHOLD_MS;
}

export function normalizePlayerNameForMatch(name?: string | null): string {
  return String(name ?? '')
    .trim()
    .toLowerCase();
}

export function isPhatzeSpecialCatWindowActive(
  nowMs: number = Date.now(),
  options?: {
    previewOverride?: boolean;
    scheduleOverride?: SpecialCatScheduleOverride;
  }
): boolean {
  if (options?.previewOverride) return true;
  if (options?.scheduleOverride === 'force_on') return true;
  if (options?.scheduleOverride === 'force_off') return false;
  return nowMs >= PHATZE_SPECIAL_CAT_START_MS && nowMs < PHATZE_SPECIAL_CAT_END_MS;
}

export function getPhatzeSpecialCatRemainingMs(nowMs: number = Date.now()): number {
  if (nowMs < PHATZE_SPECIAL_CAT_START_MS) {
    return PHATZE_SPECIAL_CAT_DURATION_MS;
  }
  if (nowMs >= PHATZE_SPECIAL_CAT_END_MS) {
    return 0;
  }
  return PHATZE_SPECIAL_CAT_END_MS - nowMs;
}

export interface SpecialCatPlayerLike {
  id: number;
  name?: string | null;
  role?: string | null;
}

export function isExactPhatName(name?: string | null): boolean {
  const norm = normalizePlayerNameForMatch(name);
  return norm === 'phat' || norm === 'phatze';
}

export function isFuzzyPhatName(name?: string | null): boolean {
  const norm = normalizePlayerNameForMatch(name);
  if (!norm) return false;
  return norm === 'phat' || norm === 'phatze' || norm.startsWith('phat');
}

/**
 * Resolves which player owns the 24-hour special chaotic chonky calico cat.
 * Priority:
 *  1. Explicit `targetMode === 'user'` with `targetUserId` (configured from /cat-puppet)
 *  2. Explicit `targetMode === 'rank1'` -> current Rank #1 player
 *  3. Default `targetMode === 'auto'`:
 *     - Exact match `Phat` or `phatze` (case-insensitive)
 *     - Fuzzy match starting with `phat` (e.g. `Phat🤍`)
 */
export function resolvePhatzeSpecialCatOwner<T extends SpecialCatPlayerLike>(
  players: readonly T[],
  rankedPlayers?: readonly T[],
  puppetState?: Pick<SpecialCatPuppetState, 'targetMode' | 'targetUserId'> | null
): T | null {
  if (!players || players.length === 0) return null;

  const mode = puppetState?.targetMode ?? 'auto';
  const overrideId = puppetState?.targetUserId ?? null;

  if (mode === 'user' && overrideId !== null && overrideId > 0) {
    const byId = players.find((p) => p.id === overrideId);
    if (byId) return byId;
  }

  if (mode === 'rank1') {
    const firstRanked = (rankedPlayers && rankedPlayers.length > 0 ? rankedPlayers : players).find(
      (p) => p.role !== 'spectator'
    );
    if (firstRanked) return firstRanked;
  }

  // Exact match 'phat' first, then 'phatze'
  const exactPhat = players.find((p) => normalizePlayerNameForMatch(p.name) === 'phat');
  if (exactPhat) return exactPhat;
  const exactPhatze = players.find((p) => normalizePlayerNameForMatch(p.name) === 'phatze');
  if (exactPhatze) return exactPhatze;

  // Fuzzy startsWith('phat')
  const fuzzy = players.find((p) => isFuzzyPhatName(p.name));
  if (fuzzy) return fuzzy;

  return null;
}

export function isPhatzeSpecialCatActiveForPlayer(
  player: SpecialCatPlayerLike | null | undefined,
  players: readonly SpecialCatPlayerLike[],
  options?: {
    nowMs?: number;
    previewOverride?: boolean;
    rankedPlayers?: readonly SpecialCatPlayerLike[];
    puppetState?: SpecialCatPuppetState | null;
  }
): boolean {
  if (!player) return false;
  const nowMs = options?.nowMs ?? Date.now();
  const active = isPhatzeSpecialCatWindowActive(nowMs, {
    previewOverride: options?.previewOverride,
    scheduleOverride: options?.puppetState?.scheduleOverride,
  });
  if (!active) return false;

  const owner = resolvePhatzeSpecialCatOwner(players, options?.rankedPlayers, options?.puppetState);
  return Boolean(owner && owner.id === player.id);
}

export function sanitizeSpecialCatPuppetState(raw: unknown): SpecialCatPuppetState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SPECIAL_CAT_PUPPET_STATE };
  }
  const obj = raw as Record<string, unknown>;
  const rawAction = String(obj.forcedAction ?? '');
  const forcedAction: SpecialCatForcedAction = isValidSpecialCatForcedAction(rawAction)
    ? rawAction
    : '';

  const rawTargetMode = String(obj.targetMode ?? 'auto');
  const targetMode: SpecialCatTargetMode =
    rawTargetMode === 'rank1' || rawTargetMode === 'user' ? rawTargetMode : 'auto';

  const rawSchedule = String(obj.scheduleOverride ?? 'force_on');
  const scheduleOverride: SpecialCatScheduleOverride =
    rawSchedule === 'schedule' || rawSchedule === 'force_off' ? rawSchedule : 'force_on';

  const rawSabotage = String(obj.sabotageMode ?? 'playful');
  const sabotageMode: SpecialCatSabotageMode =
    rawSabotage === 'strict' || rawSabotage === 'off' ? rawSabotage : 'playful';

  const rawTargetUid = obj.targetUserId;
  const parsedTargetUid =
    rawTargetUid !== null && rawTargetUid !== undefined && rawTargetUid !== ''
      ? Number(rawTargetUid)
      : null;

  return {
    speechId: Math.max(0, Math.floor(Number(obj.speechId ?? 0) || 0)),
    speechText: String(obj.speechText ?? '').trim().slice(0, 140),
    speechExpiresAt: Math.max(0, Math.floor(Number(obj.speechExpiresAt ?? 0) || 0)),
    speakAloud: Boolean(obj.speakAloud),
    forcedAction,
    forcedActionUntil: Math.max(0, Math.floor(Number(obj.forcedActionUntil ?? 0) || 0)),
    targetMode,
    targetUserId:
      parsedTargetUid !== null && Number.isFinite(parsedTargetUid) && parsedTargetUid > 0
        ? Math.floor(parsedTargetUid)
        : null,
    scheduleOverride,
    sabotageMode,
    coinScatterEnabled:
      obj.coinScatterEnabled === undefined ? true : Boolean(obj.coinScatterEnabled),
    updatedAt: Math.max(0, Math.floor(Number(obj.updatedAt ?? 0) || 0)),
  };
}

export function getExpectedPuppetKey(): string {
  if (typeof process !== 'undefined' && process.env?.PHATZE_CAT_PUPPET_KEY) {
    const envKey = process.env.PHATZE_CAT_PUPPET_KEY.trim();
    if (envKey) return envKey;
  }
  return DEFAULT_PHATZE_CAT_PUPPET_KEY;
}
