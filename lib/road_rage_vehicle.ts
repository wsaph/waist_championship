/**
 * Special Event Configuration, Vehicle Garage Catalog, Spicy Thai Road-Rage
 * Dialogue Banks, and State Helpers for the Special Road-Rage Vehicle
 * ("เฮียซิ่งหัวร้อน" — Chauffeur Special Mount).
 *
 * Pure TypeScript (safe for server, client, 3D engine, and Node tests).
 */

export const ROAD_RAGE_REALTIME_EVENT = 'road_rage_vehicle_puppet';
export const ROAD_RAGE_SPEECH_ACK_EVENT = 'road_rage_speech_ack';
export const ROAD_RAGE_COUNTER_EVENT = 'road_rage_counter';

export const ROAD_RAGE_PINNED_SPEECH_MS = 24 * 60 * 60 * 1000;
export const ROAD_RAGE_DEFAULT_DRIVER_NAME = 'เฮียซิ่งหัวร้อน';
export const ROAD_RAGE_PASS_COOLDOWN_MS = 14_000;
export const ROAD_RAGE_GUARD_RIVAL_COOLDOWN_MS = 22_000;
export const ROAD_RAGE_CAT_RIVAL_COOLDOWN_MS = 18_000;
export const ROAD_RAGE_COUNTER_HUD_TTL_MS = 8_000;

export type RoadRageVehicleModelId =
  | 'pickup_smoke'
  | 'tuktuk_turbo'
  | 'saleng_turbo'
  | 'bus_8'
  | 'supercar_red';

export type RoadRageTargetMode = 'auto' | 'rank1' | 'user' | 'roam';
export type RoadRageDriveStyle = 'patrol' | 'tailgate' | 'park_ambush';
export type RoadRageScheduleOverride = 'force_on' | 'force_off';
export type RoadRageCounterKind = 'swear_back' | 'mock' | 'call_guard';

export type RoadRageForcedAction =
  | ''
  | 'lean_rage'
  | 'smoke_blast'
  | 'donut_drift'
  | 'horn_highbeam'
  | 'tailgate_chase'
  | 'nitro_vanish'
  | 'return'
  | 'high_beam_flash'
  | 'black_smoke_screen'
  | 'hijack_cam';

export type RoadRagePrankOverlayAction =
  | 'high_beam_flash'
  | 'black_smoke_screen'
  | 'hijack_cam';

export interface RoadRageVehicleCatalogItem {
  id: RoadRageVehicleModelId;
  emoji: string;
  label: string;
  shortLabel: string;
  tagline: string;
  topSpeedUnits: number;
  cruiseSpeedUnits: number;
  accentHex: string;
}

export const ROAD_RAGE_VEHICLE_CATALOG: readonly RoadRageVehicleCatalogItem[] = [
  {
    id: 'pickup_smoke',
    emoji: '🛻',
    label: 'กระบะคอกควันดำ',
    shortLabel: 'กระบะคอก',
    tagline: 'ท่อผ่าควันดำท่วมเกาะ คอกเหล็กซิ่งเต็มลำ',
    topSpeedUnits: 12.2,
    cruiseSpeedUnits: 6.4,
    accentHex: '#f97316',
  },
  {
    id: 'tuktuk_turbo',
    emoji: '🛺',
    label: 'ตุ๊กตุ๊กเทอร์โบ',
    shortLabel: 'ตุ๊กตุ๊กซิ่ง',
    tagline: 'ไฟนีออนจัดเต็ม ท่อลั่น ปาดหน้าทุกโค้ง',
    topSpeedUnits: 11.8,
    cruiseSpeedUnits: 6.2,
    accentHex: '#38bdf8',
  },
  {
    id: 'saleng_turbo',
    emoji: '🛵',
    label: 'ซาเล้งเทอร์โบ',
    shortLabel: 'ซาเล้งซิ่ง',
    tagline: 'พ่วงข้างบรรทุกถังแก๊ส+ลังของ แรงเกินตัว',
    topSpeedUnits: 11.0,
    cruiseSpeedUnits: 5.8,
    accentHex: '#22c55e',
  },
  {
    id: 'bus_8',
    emoji: '🚌',
    label: 'รถเมล์สาย 8',
    shortLabel: 'สาย 8',
    tagline: 'แฮปปี้แลนด์-สะพานพุทธ ไม่เบรก ไม่ชะลอ',
    topSpeedUnits: 12.6,
    cruiseSpeedUnits: 6.8,
    accentHex: '#ec4899',
  },
  {
    id: 'supercar_red',
    emoji: '🏎️',
    label: 'ซูเปอร์คาร์แดงเพลิง',
    shortLabel: 'ซูเปอร์คาร์',
    tagline: 'เปิดประทุนสปอยเลอร์ยักษ์ อวดรวยหัวร้อน',
    topSpeedUnits: 13.8,
    cruiseSpeedUnits: 7.4,
    accentHex: '#ef4444',
  },
] as const;

export const ROAD_RAGE_VEHICLE_MODEL_IDS: readonly RoadRageVehicleModelId[] =
  ROAD_RAGE_VEHICLE_CATALOG.map((item) => item.id);

export const ROAD_RAGE_FORCED_ACTION_LIST: readonly Exclude<RoadRageForcedAction, ''>[] = [
  'lean_rage',
  'smoke_blast',
  'donut_drift',
  'horn_highbeam',
  'tailgate_chase',
  'nitro_vanish',
  'return',
  'high_beam_flash',
  'black_smoke_screen',
  'hijack_cam',
];

export function isValidRoadRageVehicleModel(value: string): value is RoadRageVehicleModelId {
  return (ROAD_RAGE_VEHICLE_MODEL_IDS as readonly string[]).includes(value);
}

export function getRoadRageVehicleMeta(id: RoadRageVehicleModelId): RoadRageVehicleCatalogItem {
  return (
    ROAD_RAGE_VEHICLE_CATALOG.find((item) => item.id === id) ?? ROAD_RAGE_VEHICLE_CATALOG[0]
  );
}

export function isValidRoadRageForcedAction(
  value: string
): value is Exclude<RoadRageForcedAction, ''> {
  return (ROAD_RAGE_FORCED_ACTION_LIST as readonly string[]).includes(value);
}

export function isRoadRagePrankOverlayAction(
  value: RoadRageForcedAction
): value is RoadRagePrankOverlayAction {
  return (
    value === 'high_beam_flash' ||
    value === 'black_smoke_screen' ||
    value === 'hijack_cam'
  );
}

export function getRoadRageForcedActionDurationMs(action: RoadRageForcedAction): number {
  switch (action) {
    case 'donut_drift':
    case 'tailgate_chase':
      return 9_500;
    case 'smoke_blast':
    case 'horn_highbeam':
      return 6_500;
    case 'lean_rage':
      return 6_000;
    case 'nitro_vanish':
      return 16_000;
    case 'high_beam_flash':
      return 5_000;
    case 'black_smoke_screen':
      return 7_000;
    case 'hijack_cam':
      return 4_500;
    default:
      return 7_000;
  }
}

export interface RoadRageVehiclePuppetState {
  speechId: number;
  speechText: string;
  speechExpiresAt: number;
  speakAloud: boolean;
  forcedAction: RoadRageForcedAction;
  forcedActionUntil: number;
  vehicleModel: RoadRageVehicleModelId;
  driverName: string;
  targetMode: RoadRageTargetMode;
  targetUserId: number | null;
  driveStyle: RoadRageDriveStyle;
  scheduleOverride: RoadRageScheduleOverride;
  updatedAt: number;
}

export const DEFAULT_ROAD_RAGE_VEHICLE_STATE: RoadRageVehiclePuppetState = {
  speechId: 0,
  speechText: '',
  speechExpiresAt: 0,
  speakAloud: false,
  forcedAction: '',
  forcedActionUntil: 0,
  vehicleModel: 'pickup_smoke',
  driverName: ROAD_RAGE_DEFAULT_DRIVER_NAME,
  targetMode: 'auto',
  targetUserId: null,
  driveStyle: 'patrol',
  scheduleOverride: 'force_on',
  updatedAt: 0,
};

export interface RoadRageCounterEventPayload {
  actorId: number;
  actorName: string;
  kind: RoadRageCounterKind;
  line: string;
  sentAt: number;
}

// ---------------------------------------------------------------------------
// Spicy Thai Road-Rage Dialogue Banks (Friend-Group Comedic Road Rage)
// ---------------------------------------------------------------------------

export const ROAD_RAGE_PASS_LINES: readonly string[] = [
  'เฮ้ย {name}!! เดินเกะกะหาพ่อมึงเหรอ หลบไป๊ไอ้สัส!! 🤬💢',
  'ไอ้{name}!! ตาถั่วเหรอวะ รถกูคันเบ้อเริ่มยังเดินขวางอีก ไอ้ควาย!! 📯🔥',
  'หลบสิวะ {name}!! เกาะนี้แม่มึงสร้างเหรอ เดินกินเลนชิบหาย!! 🤬💨',
  'เฮ้ย {name}!! มองหน้าหาเรื่องเหรอวะ ลงมาตบกันป่ะล่ะไอ้เวร!! 💢👊',
  'เดินช้าเป็นเต่าคลานเลยนะมึง {name}!! กูรีบไปส่งแก๊สโว้ย หลบไป๊!! 🚚🔥',
  'ไอ้เหี้ย {name}!! โผล่มาตัดหน้ารถกูทำซากอะไรวะ เกือบได้กินควันดำแล้วมึง!! 💨🤬',
  '{name}!! หน้าตากวนตีนชิบหาย ระวังกูเบิ้ลท่ออัดหน้าให้นะโว้ย!! 🗯️🔥',
  'ยืนบื้ออะไรตรงนี้วะ {name}!! เกะกะลูกตาฉิบหาย หลบไปข้างทางไป๊!! 📯💢',
  'เฮ้ยไอ้{name}!! เอ็งเดินส่ายเป็นงูแบบนี้ ซื้อขาจากไหนมาวะสัส!! 🤬😂',
  'มองรถกูทำไม {name}!! อิจฉาเหรอไอ้เหี้ย เดี๋ยวสาดไฟสูงใส่หน้าแม่มเลย!! 🔦💢',
  'ถอยไป๊ {name}!! พุงยื่นออกมานอกเลนแล้วนะมึง เดี๋ยวกูเฉี่ยวขาด!! 🤬💨',
  'ไอ้{name}!! เดินแบบนี้ชาติหน้าเอวก็ไม่เอสหรอกสัส เกะกะถนนกู!! 🔥🗯️',
];

export const ROAD_RAGE_CLICKED_LINES: readonly string[] = [
  'จิ้มรถกูหาพ่อมึงเหรอ {name}!! รถกูแพงกว่าชีวิตมึงอีกไอ้สัส!! 🤬💢',
  'เอามือสกปรกออกไปจากรถกูเดี๋ยวนี้ {name}!! เดี๋ยวกูพ่นควันดำใส่หน้าแม่ม!! 💨🔥',
  'เห้ย {name}!! กดจิ้มหาเรื่องเหรอวะ ลงมาคุยกันตัวๆ เลยมาไอ้เวร!! 👊💢',
  'จิ้มอีกทีกูเหยียบมิดไมล์ชนปลิวแน่ไอ้เหี้ย {name}!! บีบแตรใส่หูแตกแม่ม!! 📯🤬',
  'อยากลองดีกับเฮียเหรอ {name}!! เจอควันดำเบอร์ 9 อัดปอดหน่อยเป็นไงวะ!! 🖤💨',
];

export const ROAD_RAGE_CAT_RIVAL_LINES: readonly string[] = [
  'เฮ้ยไอ้แมวสามสีอ้วน!! เดินตัดหน้ารถกูทำซากอะไรวะ เดี๋ยวจับทำลูกชิ้น!! 🐱💢🤬',
  'ไอ้แมวเวร!! ตัวอ้วนกลมขวางถนนชิบหาย หลบไป๊ รถกูจะซิ่ง!! 📯🐾',
  'มองหน้ากูทำไมไอ้แมวอ้วน!! หันตูดใส่รถกูเดี๋ยวกูเบิ้ลท่อไล่ขนร่วงแม่ม!! 🔥💨',
];

export const ROAD_RAGE_GUARD_RIVAL_LINES: readonly string[] = [
  'เฮ้ยพี่ยาม!! ยืนถือส้อมเก๊กหล่อหาพ่อมึงเหรอ หลบไป๊รถจะรีบ!! 🍴🤬',
  'พี่ยาม!! ไม่ต้องมาเป่านกหวีดใส่กูนะโว้ย กูไม่จ่ายค่าปรับหรอกสัส!! 📯🔥',
  'ลู่วิ่งก็ส่วนลู่วิ่ง ถนนก็ของกูเว้ยพี่ยาม แน่จริงวิ่งให้ทันดิ๊ไอ้แก่!! 💨😈',
];

export const ROAD_RAGE_PASSENGER_COMPLAIN_LINES: readonly string[] = [
  'นั่งเฉยๆ สิวะ {name}!! สั่งเลี้ยวนู่นเลี้ยวนี่ กูเป็นคนขับนะโว้ย!! 🤬🚗',
  'จับแน่นๆ นะมึง {name}!! เดี๋ยวกูพาดริฟต์หัวทิ่มเลยไอ้สัส!! 🏎️💨',
  'เฮ้ย {name}!! มัวแต่แช่น้ำ/อู้ทำซากอะไร ขึ้นมาบนรถได้แล้วโว้ย!! 📯💢',
  'จะไปไหนก็รีบๆ บอกสิวะ {name}!! น้ำมันแพงนะมึง กูหัวร้อนแล้ว!! 🔥🗯️',
];

export const ROAD_RAGE_ACTION_LINES: Record<Exclude<RoadRageForcedAction, ''>, readonly string[]> = {
  lean_rage: [
    'เฮ้ย!! ใครมันกวนตีนบนเกาะนี้ โผล่หัวมาเจอกูหน่อยดิ๊ไอ้สัส!! 🪟🤬',
    'มองหน้าหาเรื่องเหรอวะทุกคน!! แน่จริงเข้ามาใกล้ๆ รถกูดิ๊!! 💢👊',
  ],
  smoke_blast: [
    'แดกควันดำกูเข้าไปให้เต็มปอดเลยไอ้พวกเวร!! แปร๊นๆๆๆ!! 💨🖤🔥',
    'ท่อผ่าสเต็ปนรก ควันดำท่วมเกาะไปเลยโว้ยยย!! 💨🤬',
  ],
  donut_drift: [
    'หลบให้หมดไอ้สัส!! เฮียจะดริฟต์โชว์ควันท่วมเกาะ!! เอี๊ยดดด!! 🏎️💨🔥',
    'ดริฟต์วนแม่มตรงนี้แหละ ใครขวางชนปลิวให้หมด!! 🌀🤬',
  ],
  horn_highbeam: [
    'ปิ๊นนนน!! ปิ๊น-ปิ๊น-ปิ๊น!! สาดไฟสูงแสบตาให้หมดเกาะเลยไอ้เหี้ย!! 📯🔦',
    'แตรสามช่าจัดเต็ม!! หนวกหูก็เรื่องของมึงโว้ยยย!! 📯🔥',
  ],
  tailgate_chase: [
    'อย่าหนีสิวะไอ้สัส!! กูจี้ตูดมึงไม่ปล่อยแน่ หลบชิดซ้ายเดี๋ยวนี้!! 🚨🤬',
    'ขับจี้ตูดแม่มเลย!! เดินช้าดีนักใช่ไหมมึง!! 🔦📯',
  ],
  nitro_vanish: [
    'เปิดไนตรัสซิ่งหนีตำรวจก่อนโว้ยยย!! เดี๋ยวกูกลับมาด่าใหม่!! 🚀💨',
  ],
  return: [
    'เฮียกลับมาแล้วไอ้พวกเวร!! เตรียมหูชาได้เลย!! 🚗🔥',
  ],
  high_beam_flash: [
    'เอาไฟสูงซีนอน 100,000 ลูเมนไปแดกให้ตาบอดเลยมึง!! 🔦🤬',
  ],
  black_smoke_screen: [
    'รับควันดำเต็มหน้าจอไปเลยไอ้สัส ปัดให้ทันนะมึง!! 🖤💨',
  ],
  hijack_cam: [
    'หันกล้องมามองหน้าเฮียตอนด่าก่อนไอ้เวร อย่าหันหนี!! 📸🤬',
  ],
};

export const ROAD_RAGE_VANISH_NOTE_TEXT = 'ไปเติมน้ำมันแป๊บ เดี๋ยวกูกลับมาด่าใหม่! — เฮียซิ่ง 💨';

export const ROAD_RAGE_QUICK_INSULT_PRESETS: readonly string[] = [
  'เฮ้ย!! เดินเกะกะหาพ่อมึงเหรอ หลบไป๊ไอ้สัส!! 🤬',
  'มองหน้าหาเรื่องเหรอวะ ลงมาคุยกันดิ๊!! 👊💢',
  'แดกควันดำกูเข้าไปให้เต็มปอดเลยไอ้เวร!! 💨🖤',
  'เดินช้าแบบนี้ชาติหน้าเอวก็ไม่เอสหรอกโว้ย!! 🔥📯',
  'หลบไป๊!! สาย 8 ไม่เคยเบรกให้ใครทั้งนั้น!! 🚌💨',
];

export const ROAD_RAGE_COUNTER_LINES: Record<RoadRageCounterKind, readonly string[]> = {
  swear_back: [
    'ขับรถเหี้ยอะไรของมึงวะไอ้ลุง!! ไปซื้อใบขับขี่เซเว่นมาเหรอ!! 🤬🖕',
    'ปากดีชิบหายไอ้เฮีย!! แน่จริงจอดรถลงมาตบกันดิ๊ไอ้สัส!! 👊💢',
    'ควันดำเหม็นชิบหาย!! รถกระป๋องยังมีหน้ามาอวดอีกไอ้ควาย!! 🔥🤬',
    'บีบแตรหาพ่อมึงเหรอ!! เดี๋ยวกูถีบรถคว่ำแม่มเลย!! 💢🗯️',
  ],
  mock: [
    'แบร่!! รถแรงแต่คนขับหัวล้าน ว้ายยย!! 🤪😜',
    'อุ๊ย กลัวจังเลยยย เหยียบให้ได้เกิน 20 ก่อนนะเฮีย 555!! 🤡🚗',
    'ด่าไปเหอะ ฟังไม่รู้เรื่องงง วู้ววว!! 😜💨',
  ],
  call_guard: [
    'พี่ยามครับ!! รถซิ่งคันนี้มันด่าผมแถมควันดำท่วมเกาะ จับมันเลย!! 🚨👮',
    'พี่ยามโว้ยย!! ไอ้เฮียซิ่งมันหาเรื่องชาวบ้าน ถือส้อมมาไล่มันที!! 🚨🍴',
  ],
};

export const ROAD_RAGE_COUNTER_RETORT_LINES: Record<RoadRageCounterKind, readonly string[]> = {
  swear_back: [
    'อ๋อ กล้าด่ากูคืนเหรอ {name}!! มึงรออยู่ตรงนั้นเลย กูถอยหลังไปเบิ้ลอัดหน้าแน่!! 🤬🔥',
    'ปากเก่งนักนะไอ้{name}!! เดี๋ยวกูลงไปลากมึงมาดมท่อไอเสีย!! 💢💨',
  ],
  mock: [
    'กวนตีนกูเหรอไอ้{name}!! เดี๋ยวกูสาดไฟสูงใส่หน้ามึงให้ตาแตกเลยสัส!! 🔦🤬',
    'หัวเราะไปเถอะมึง {name}!! เดี๋ยวกูดริฟต์ควันคลุ้งใส่หัวแม่ม!! 🏎️💢',
  ],
  call_guard: [
    'ไอ้ขี้ฟ้อง {name}!! เรียกพี่ยามมาทำซากอะไรวะ ไอ้ลูกแหง่!! 🚨🤬',
    'พี่ยามก็พี่ยามเหอะ กูไม่กลัวโว้ย!! เจอกันในซอยแน่ไอ้{name}!! 💨💢',
  ],
};

export function pickRandomRoadRageLine(
  lines: readonly string[],
  vars?: Record<string, string>
): string {
  if (!lines.length) return '';
  let picked = lines[Math.floor(Math.random() * lines.length)] || lines[0];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      picked = picked.replaceAll(`{${k}}`, v);
    }
  }
  return picked;
}

export function computeRoadRageChatDurationSec(text: string): number {
  const len = String(text ?? '').trim().length;
  if (len <= 20) return 3.5;
  if (len <= 55) return 4.5;
  return 5.5;
}

export function isRoadRageSpeechPinned(
  state: Pick<RoadRageVehiclePuppetState, 'speechText' | 'speechExpiresAt'>,
  nowMs: number = Date.now()
): boolean {
  return (
    Boolean(state.speechText) &&
    state.speechExpiresAt - nowMs > 60 * 60 * 1000
  );
}

export function isRoadRageVehicleActive(
  state?: Pick<RoadRageVehiclePuppetState, 'scheduleOverride'> | null
): boolean {
  return (state?.scheduleOverride ?? 'force_on') !== 'force_off';
}

export function sanitizeRoadRageVehicleState(raw: unknown): RoadRageVehiclePuppetState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ROAD_RAGE_VEHICLE_STATE };
  }
  const r = raw as Record<string, unknown>;
  const rawAction = typeof r.forcedAction === 'string' ? r.forcedAction.trim() : '';
  const forcedAction: RoadRageForcedAction = isValidRoadRageForcedAction(rawAction)
    ? rawAction
    : '';
  const rawModel = typeof r.vehicleModel === 'string' ? r.vehicleModel.trim() : '';
  const vehicleModel: RoadRageVehicleModelId = isValidRoadRageVehicleModel(rawModel)
    ? rawModel
    : 'pickup_smoke';
  const rawDriverName = typeof r.driverName === 'string' ? r.driverName.trim().slice(0, 32) : '';
  const driverName = rawDriverName || ROAD_RAGE_DEFAULT_DRIVER_NAME;
  const rawTargetMode = typeof r.targetMode === 'string' ? r.targetMode : 'auto';
  const targetMode: RoadRageTargetMode =
    rawTargetMode === 'rank1' || rawTargetMode === 'user' || rawTargetMode === 'roam'
      ? rawTargetMode
      : 'auto';
  const rawDriveStyle = typeof r.driveStyle === 'string' ? r.driveStyle : 'patrol';
  const driveStyle: RoadRageDriveStyle =
    rawDriveStyle === 'tailgate' || rawDriveStyle === 'park_ambush'
      ? rawDriveStyle
      : 'patrol';
  const rawSchedule = typeof r.scheduleOverride === 'string' ? r.scheduleOverride : 'force_on';
  const scheduleOverride: RoadRageScheduleOverride =
    rawSchedule === 'force_off' ? 'force_off' : 'force_on';
  const rawUid = Number(r.targetUserId);
  const targetUserId = Number.isFinite(rawUid) && rawUid > 0 ? Math.floor(rawUid) : null;

  return {
    speechId: Number.isFinite(Number(r.speechId)) ? Math.max(0, Math.floor(Number(r.speechId))) : 0,
    speechText: typeof r.speechText === 'string' ? r.speechText.trim().slice(0, 140) : '',
    speechExpiresAt: Number.isFinite(Number(r.speechExpiresAt))
      ? Math.max(0, Math.floor(Number(r.speechExpiresAt)))
      : 0,
    speakAloud: Boolean(r.speakAloud),
    forcedAction,
    forcedActionUntil: Number.isFinite(Number(r.forcedActionUntil))
      ? Math.max(0, Math.floor(Number(r.forcedActionUntil)))
      : 0,
    vehicleModel,
    driverName,
    targetMode,
    targetUserId,
    driveStyle,
    scheduleOverride,
    updatedAt: Number.isFinite(Number(r.updatedAt)) ? Math.max(0, Math.floor(Number(r.updatedAt))) : 0,
  };
}

export interface RoadRageTargetCandidate {
  id: number;
  name: string;
}

/**
 * Resolves which player rides as the passenger on the Special Road-Rage Vehicle.
 * - Independent of the Calico Cat owner.
 * - In `'roam'` mode returns `null` (vehicle roams solo without carrying a passenger).
 * - In `'auto'` mode prefers the top-ranked player who is NOT `excludeCatOwnerId`
 *   (when >1 player exists) so both special entities shine on separate players by default.
 */
export function resolveRoadRageTargetOwner<T extends RoadRageTargetCandidate>(
  participants: readonly T[],
  rankedPlayers: readonly T[] = participants,
  state?: Pick<RoadRageVehiclePuppetState, 'targetMode' | 'targetUserId' | 'scheduleOverride'> | null,
  excludeCatOwnerId?: number | null
): T | null {
  if (state?.scheduleOverride === 'force_off') return null;
  if (!participants.length) return null;

  const mode = state?.targetMode ?? 'auto';
  if (mode === 'roam') return null;

  if (mode === 'user' && state?.targetUserId) {
    const picked = participants.find((p) => p.id === state.targetUserId);
    if (picked) return picked;
  }

  const ordered = rankedPlayers.length > 0 ? rankedPlayers : participants;
  if (mode === 'rank1') {
    return ordered[0] ?? participants[0] ?? null;
  }

  // 'auto': avoid colliding with the Calico Cat owner when other players exist
  if (excludeCatOwnerId !== null && excludeCatOwnerId !== undefined) {
    const nonCat = ordered.find((p) => p.id !== excludeCatOwnerId);
    if (nonCat) return nonCat;
  }
  return ordered[0] ?? participants[0] ?? null;
}
