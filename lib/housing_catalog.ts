/**
 * Catalog and pure validation rules for the 3D Player Housing & Interior Decorator System.
 * Zero React or DB imports so it can be shared across Pure TS 3D Engine, API, UI, and tests.
 */

export type HouseTierLevel = 1 | 2 | 3;

export interface HouseTierDef {
  tier: HouseTierLevel;
  id: string;
  name: string;
  shortName: string;
  icon: string;
  cost: number;
  gridSize: number;
  maxPlacements: number;
  desc: string;
  defaultRoofColor: string;
  defaultWallColor: string;
}

export interface HouseThemeDef {
  id: string;
  name: string;
  icon: string;
  cost: number;
  isStarterFree?: boolean;
  floorColor: number;
  floorTileAlt: number;
  wallColor: number;
  trimColor: number;
  desc: string;
}

export type FurnitureCategory = 'seating' | 'table' | 'decor' | 'pet_fitness';

export interface HouseFurnitureDef {
  id: string;
  name: string;
  icon: string;
  category: FurnitureCategory;
  cost: number;
  footprintW: number;
  footprintD: number;
  /** True for floor rugs that the character can walk on top of */
  walkable?: boolean;
  isStarterFree?: boolean;
  primaryColor: number;
  accentColor: number;
  desc: string;
}

export interface PublicIslandHouse {
  userId: number;
  ownerName: string;
  ownerEmoji: string;
  tier: HouseTierLevel;
  roofColor: string;
  wallColor: string;
  interiorTheme: string;
  houseName: string;
  plotIndex: number;
}

export type VacantPlotKind = 'ready_built' | 'empty_lot' | 'south_luxury';

export type SouthLuxuryHouseStyle =
  | 'windmill_bakery'
  | 'japanese_ryokan'
  | 'nordic_tower'
  | 'alpine_conservatory';

export interface SouthLuxuryHouseDef {
  plotIndex: number;
  id: string;
  style: SouthLuxuryHouseStyle;
  icon: string;
  label: string;
  shortLabel: string;
  price: number;
  tier: HouseTierLevel;
  defaultRoofColor: string;
  defaultWallColor: string;
  defaultInteriorTheme: string;
  desc: string;
  x: number;
  z: number;
  rotY: number;
  halfW: number;
  halfD: number;
  doorPos: { x: number; z: number };
}

export const SOUTH_LUXURY_PLOT_BASE = 100;

export const SOUTH_LUXURY_HOUSES: readonly SouthLuxuryHouseDef[] = [
  {
    plotIndex: SOUTH_LUXURY_PLOT_BASE + 0,
    id: 'scenic_house_windmill_bakery',
    style: 'windmill_bakery',
    icon: '🥐',
    label: 'บ้านเบเกอรี่กังหันหิมะ',
    shortLabel: 'เบเกอรี่กังหัน',
    price: 12000,
    tier: 3,
    defaultRoofColor: '#9a3412',
    defaultWallColor: '#fef3c7',
    defaultInteriorTheme: 'theme_pastel_cafe',
    desc: 'วิลล่าเบเกอรี่สไตล์ยุโรปพร้อมกังหันไม้หมุนจริงริมลานน้ำพุ ห้องกว้างระดับ Lv.3 (12×12 ช่อง วางเฟอร์นิเจอร์ได้ 42 ชิ้น) แถมฟรีธีมคาเฟ่พาสเทลมินต์!',
    x: 23.0,
    z: 33.0,
    rotY: -0.92,
    halfW: 5.2,
    halfD: 4.4,
    doorPos: { x: 17.75, z: 37.0 },
  },
  {
    plotIndex: SOUTH_LUXURY_PLOT_BASE + 1,
    id: 'scenic_house_japanese_ryokan',
    style: 'japanese_ryokan',
    icon: '🏮',
    label: 'เรียวกังออนเซ็นญี่ปุ่น',
    shortLabel: 'เรียวกังญี่ปุ่น',
    price: 15000,
    tier: 3,
    defaultRoofColor: '#1e293b',
    defaultWallColor: '#fffbeb',
    defaultInteriorTheme: 'theme_sakura_tatami',
    desc: 'เรียวกังไม้ซีดาร์ญี่ปุ่นพร้อมโคมแดงแกว่งไกวและบานโชจิอุ่นๆ ริมอ่าวใต้ ห้องกว้างระดับ Lv.3 (12×12 ช่อง) แถมฟรีธีมทาทามิซากุระ!',
    x: 40.0,
    z: 34.5,
    rotY: -0.85,
    halfW: 5.3,
    halfD: 4.4,
    doorPos: { x: 35.04, z: 38.86 },
  },
  {
    plotIndex: SOUTH_LUXURY_PLOT_BASE + 2,
    id: 'scenic_house_nordic_tower',
    style: 'nordic_tower',
    icon: '🔭',
    label: 'บ้านหอคอยนักดูดาวนอร์ดิก',
    shortLabel: 'หอคอยนอร์ดิก',
    price: 18000,
    tier: 3,
    defaultRoofColor: '#1e3a8a',
    defaultWallColor: '#f8fafc',
    defaultInteriorTheme: 'theme_royal_marble',
    desc: 'คฤหาสน์หอคอยนอร์ดิกชมดาวหลังคาสเลตน้ำเงินโซนผาตะวันออกเฉียงเหนือ ห้องกว้างระดับ Lv.3 (12×12 ช่อง) แถมฟรีธีมหินอ่อนทองคำคฤหาสน์!',
    x: 65.0,
    z: -42.0,
    rotY: -0.58,
    halfW: 5.0,
    halfD: 4.4,
    doorPos: { x: 61.4, z: -36.5 },
  },
  {
    plotIndex: SOUTH_LUXURY_PLOT_BASE + 3,
    id: 'scenic_house_alpine_conservatory',
    style: 'alpine_conservatory',
    icon: '🌿',
    label: 'ชาเลต์เรือนกระจกฮอกไกโด',
    shortLabel: 'ชาเลต์เรือนกระจก',
    price: 22000,
    tier: 3,
    defaultRoofColor: '#3a6b52',
    defaultWallColor: '#fef3c7',
    defaultInteriorTheme: 'theme_nordic_wood',
    desc: 'ชาเลต์ฮอกไกโดพร้อมเรือนกระจกเรืองแสงหรูหราที่สุดริมผาตะวันออกเฉียงเหนือ ห้องกว้างระดับ Lv.3 (12×12 ช่อง วางเฟอร์นิเจอร์ได้ 42 ชิ้น!)',
    x: 71.0,
    z: -28.4,
    rotY: -0.82,
    halfW: 5.2,
    halfD: 4.4,
    doorPos: { x: 66.2, z: -23.9 },
  },
];

export function isSouthLuxuryPlotIndex(plotIndex: number): boolean {
  return (
    Number.isInteger(plotIndex) &&
    plotIndex >= SOUTH_LUXURY_PLOT_BASE &&
    plotIndex < SOUTH_LUXURY_PLOT_BASE + SOUTH_LUXURY_HOUSES.length
  );
}

export function getSouthLuxuryHouseByPlot(plotIndex: number): SouthLuxuryHouseDef | null {
  if (!isSouthLuxuryPlotIndex(plotIndex)) return null;
  return SOUTH_LUXURY_HOUSES[plotIndex - SOUTH_LUXURY_PLOT_BASE] ?? null;
}

export function getSouthLuxuryHouseById(id: string): SouthLuxuryHouseDef | null {
  return SOUTH_LUXURY_HOUSES.find((h) => h.id === id) ?? null;
}

export interface VacantPlotMeta {
  plotIndex: number;
  plotNumber: number;
  kind: VacantPlotKind;
  roofColor: string;
  wallColor: string;
  label: string;
  shortLabel: string;
  icon: string;
  price: number;
  tier: HouseTierLevel;
  desc?: string;
  southLuxuryId?: string;
}

export const STARTER_VILLAGE_PLOT_COUNT = 4;
export const MIN_VACANT_VILLAGE_PLOTS = 2;

const READY_BUILT_PLOT_PRESETS: ReadonlyArray<{ roofColor: string; wallColor: string }> = [
  { roofColor: '#9a3412', wallColor: '#fef3c7' },
  { roofColor: '#0f766e', wallColor: '#fffbeb' },
];

export function getVacantPlotMeta(plotIndex: number): VacantPlotMeta {
  const safeIdx = Math.max(0, Math.floor(plotIndex));
  const luxury = getSouthLuxuryHouseByPlot(safeIdx);
  if (luxury) {
    return {
      plotIndex: luxury.plotIndex,
      plotNumber: luxury.plotIndex - SOUTH_LUXURY_PLOT_BASE + 1,
      kind: 'south_luxury',
      roofColor: luxury.defaultRoofColor,
      wallColor: luxury.defaultWallColor,
      label: luxury.label,
      shortLabel: luxury.shortLabel,
      icon: luxury.icon,
      price: luxury.price,
      tier: luxury.tier,
      desc: luxury.desc,
      southLuxuryId: luxury.id,
    };
  }
  const starterCost = HOUSE_TIERS[0]?.cost ?? 1500;
  const preset = READY_BUILT_PLOT_PRESETS[safeIdx];
  if (preset) {
    return {
      plotIndex: safeIdx,
      plotNumber: safeIdx + 1,
      kind: 'ready_built',
      roofColor: preset.roofColor,
      wallColor: preset.wallColor,
      label: `บ้านพร้อมอยู่ แปลง #${safeIdx + 1}`,
      shortLabel: `บ้านแปลง #${safeIdx + 1}`,
      icon: '🏡',
      price: starterCost,
      tier: 1,
    };
  }
  return {
    plotIndex: safeIdx,
    plotNumber: safeIdx + 1,
    kind: 'empty_lot',
    roofColor: '#9a3412',
    wallColor: '#fef3c7',
    label: `ที่ดินว่าง แปลง #${safeIdx + 1}`,
    shortLabel: `ที่ดิน #${safeIdx + 1}`,
    icon: '🪵',
    price: starterCost,
    tier: 1,
  };
}

export function computeVillageTotalPlotCount(
  occupiedPlotIndices: readonly number[],
  minInitialPlots = STARTER_VILLAGE_PLOT_COUNT,
  minVacantPlots = MIN_VACANT_VILLAGE_PLOTS
): number {
  const validOccupied = new Set<number>();
  let maxOccupied = -1;
  for (const raw of occupiedPlotIndices) {
    // Only North Village standard plots (< SOUTH_LUXURY_PLOT_BASE) drive North row expansion
    if (Number.isInteger(raw) && raw >= 0 && raw < SOUTH_LUXURY_PLOT_BASE) {
      validOccupied.add(raw);
      if (raw > maxOccupied) maxOccupied = raw;
    }
  }
  let total = Math.max(minInitialPlots, maxOccupied + 1);
  while (total - validOccupied.size < minVacantPlots) {
    total += 1;
  }
  return total;
}

export interface HousePlacementRecord {
  id?: number;
  itemId: string;
  gridX: number;
  gridZ: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface HouseInventoryEntry {
  itemId: string;
  quantity: number;
}

export interface PublicHouseInteriorDetail {
  house: PublicIslandHouse;
  placements: HousePlacementRecord[];
}

export interface OwnerHouseDetail extends PublicHouseInteriorDetail {
  inventory: HouseInventoryEntry[];
  unlockedThemes: string[];
  points: number;
}

export const HOUSE_TIERS: readonly HouseTierDef[] = [
  {
    tier: 1,
    id: 'tier_1_cabin',
    name: 'กระท่อมไม้โอตารุ',
    shortName: 'กระท่อมไม้ Lv.1',
    icon: '🏡',
    cost: 1500,
    gridSize: 8,
    maxPlacements: 18,
    desc: 'กระท่อมไม้โอตารุหลังคาหิมะหนานุ่มพร้อมปล่องไฟอิฐ พื้นที่ห้อง 8×8 ช่อง และเฟอร์นิเจอร์เริ่มต้นฟรี 2 ชิ้น!',
    defaultRoofColor: '#9a3412',
    defaultWallColor: '#fef3c7',
  },
  {
    tier: 2,
    id: 'tier_2_chalet',
    name: 'บ้านพักตากอากาศ',
    shortName: 'บ้านพักตากอากาศ Lv.2',
    icon: '🏘️',
    cost: 4000,
    gridSize: 10,
    maxPlacements: 28,
    desc: 'บ้านพักตากอากาศฮอกไกโดพร้อมระเบียงไม้ มุขหน้าต่างยื่น และโคมไฟคู่ ขยายพื้นที่ห้องเป็น 10×10 ช่อง!',
    defaultRoofColor: '#1d4ed8',
    defaultWallColor: '#fffbeb',
  },
  {
    tier: 3,
    id: 'tier_3_manor',
    name: 'คฤหาสน์ออนเซ็น',
    shortName: 'คฤหาสน์ออนเซ็น Lv.3',
    icon: '🏰',
    cost: 10000,
    gridSize: 12,
    maxPlacements: 42,
    desc: 'คฤหาสน์ไม้รีสอร์ต 2 ชั้น หลังคาหิมะซ้อน 2 ชั้นพร้อมบ่อออนเซ็นส่วนตัวด้านข้าง ขยายพื้นที่ห้องเป็น 12×12 ช่อง!',
    defaultRoofColor: '#6d28d9',
    defaultWallColor: '#f8fafc',
  },
];

export const HOUSE_THEMES: readonly HouseThemeDef[] = [
  {
    id: 'theme_nordic_wood',
    name: 'ไม้อบอุ่นฮอกไกโด',
    icon: '🪵',
    cost: 0,
    isStarterFree: true,
    floorColor: 0xd6a77a,
    floorTileAlt: 0xc99667,
    wallColor: 0xfff8eb,
    trimColor: 0x78350f,
    desc: 'พื้นไม้สนสีน้ำผึ้งคู่ผนังครีมอบอุ่น (ฟรีเริ่มต้น)',
  },
  {
    id: 'theme_sakura_tatami',
    name: 'เรียวกังทาทามิซากุระ',
    icon: '🌸',
    cost: 220,
    floorColor: 0xcbd5a5,
    floorTileAlt: 0xbec992,
    wallColor: 0xfff1f2,
    trimColor: 0x9f1239,
    desc: 'เสื่อทาทามิญี่ปุ่นหอมกรุ่นคู่ผนังชมพูซากุระละมุน',
  },
  {
    id: 'theme_pastel_cafe',
    name: 'คาเฟ่พาสเทลมินต์',
    icon: '🧁',
    cost: 260,
    floorColor: 0xfef3c7,
    floorTileAlt: 0xfde68a,
    wallColor: 0xecfeff,
    trimColor: 0x0e7490,
    desc: 'ห้องคาเฟ่โทนมินต์-ครีมสว่างสดใสสายหวาน',
  },
  {
    id: 'theme_royal_marble',
    name: 'หินอ่อนทองคำคฤหาสน์',
    icon: '👑',
    cost: 380,
    floorColor: 0xf1f5f9,
    floorTileAlt: 0xe2e8f0,
    wallColor: 0x1e293b,
    trimColor: 0xfacc15,
    desc: 'พื้นหินอ่อนลายตารางคู่ผนังน้ำเงินเข้มขลิบทองหรูหรา',
  },
];

export const HOUSE_FURNITURE_CATALOG: readonly HouseFurnitureDef[] = [
  // Seating & Sleep (5)
  {
    id: 'furn_rug_cozy',
    name: 'พรมทอสีอบอุ่น',
    icon: '🧶',
    category: 'seating',
    cost: 0,
    footprintW: 2,
    footprintD: 2,
    walkable: true,
    isStarterFree: true,
    primaryColor: 0xf59e0b,
    accentColor: 0xfef3c7,
    desc: 'พรมนุ่มปูกลางห้องเดินเหยียบสบาย (ฟรีเริ่มต้น)',
  },
  {
    id: 'furn_bed_wooden',
    name: 'เตียงไม้สนผ้านวมนุ่ม',
    icon: '🛏️',
    category: 'seating',
    cost: 180,
    footprintW: 2,
    footprintD: 2,
    primaryColor: 0x92400e,
    accentColor: 0x38bdf8,
    desc: 'เตียงไม้ฮอกไกโดพร้อมผ้านวมสีฟ้าอุ่นน่านอน',
  },
  {
    id: 'furn_bed_royal',
    name: 'เตียงเจ้าหญิงม่านทอง',
    icon: '👑',
    category: 'seating',
    cost: 360,
    footprintW: 2,
    footprintD: 2,
    primaryColor: 0xfacc15,
    accentColor: 0xf472b6,
    desc: 'เตียงเสาสูงหุ้มผ้ากำมะหยี่ชมพูขลิบทองสุดหรู',
  },
  {
    id: 'furn_sofa_cream',
    name: 'โซฟาครีมหนานุ่ม',
    icon: '🛋️',
    category: 'seating',
    cost: 220,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0xfef3c7,
    accentColor: 0xf97316,
    desc: 'โซฟา 2 ที่นั่งพร้อมหมอนอิงสีส้มสดใส',
  },
  {
    id: 'furn_beanbag_pink',
    name: 'บีนแบ็กซากุระนุ่มนิ่ม',
    icon: '🩷',
    category: 'seating',
    cost: 120,
    footprintW: 1,
    footprintD: 1,
    primaryColor: 0xf472b6,
    accentColor: 0xfce7f3,
    desc: 'เบาะนั่งกลมสีชมพูเอนหลังชิล ๆ หลังวิ่ง',
  },

  // Tables & Storage (4)
  {
    id: 'furn_table_dining',
    name: 'โต๊ะอาหารไม้โอ๊ค',
    icon: '🍽️',
    category: 'table',
    cost: 160,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0x78350f,
    accentColor: 0xfef08a,
    desc: 'โต๊ะอาหารไม้เนื้อแข็งพร้อมชุดถ้วยชาอุ่น ๆ',
  },
  {
    id: 'furn_bookshelf',
    name: 'ตู้หนังสือแฟนตาซี',
    icon: '📚',
    category: 'table',
    cost: 200,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0x92400e,
    accentColor: 0x22c55e,
    desc: 'ชั้นหนังสือไม้สูงเรียงตำราฟิตเนสและนิยายหลากสี',
  },
  {
    id: 'furn_coffee_bar',
    name: 'เคาน์เตอร์บาร์กาแฟ',
    icon: '☕',
    category: 'table',
    cost: 280,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0x5c3317,
    accentColor: 0x38bdf8,
    desc: 'บาร์ชงเอสเปรสโซ่และมัทฉะหอมกรุ่นในบ้าน',
  },
  {
    id: 'furn_wardrobe_oak',
    name: 'ตู้เสื้อผ้าโอ๊คบานคู่',
    icon: '🚪',
    category: 'table',
    cost: 240,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0x854d0e,
    accentColor: 0xfacc15,
    desc: 'ตู้เสื้อผ้าบานคู่จับทองเหลืองสำหรับเก็บคอสตูม',
  },

  // Cozy Decor (5)
  {
    id: 'furn_plant_potted',
    name: 'ต้นมอนสเตอร่ากระถางดินเผา',
    icon: '🪴',
    category: 'decor',
    cost: 0,
    footprintW: 1,
    footprintD: 1,
    isStarterFree: true,
    primaryColor: 0x22c55e,
    accentColor: 0xc2410c,
    desc: 'ต้นไม้ฟอกอากาศเพิ่มความสดชื่นมุมห้อง (ฟรีเริ่มต้น)',
  },
  {
    id: 'furn_lamp_warm',
    name: 'โคมไฟตั้งพื้นแสงอุ่น',
    icon: '💡',
    category: 'decor',
    cost: 110,
    footprintW: 1,
    footprintD: 1,
    primaryColor: 0xfde047,
    accentColor: 0x78350f,
    desc: 'โคมไฟผ้าสีครีมส่องแสงวอร์มไวท์ละมุนตา',
  },
  {
    id: 'furn_fireplace',
    name: 'เตาผิงอิฐไฟลุกโชน',
    icon: '🔥',
    category: 'decor',
    cost: 380,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0xb91c1c,
    accentColor: 0xf97316,
    desc: 'เตาผิงอิฐฮอกไกโดจุดเปลวไฟอุ่นสบายคลายหนาว',
  },
  {
    id: 'furn_tv_console',
    name: 'ทีวีจอกว้าง & คอนโซลเกม',
    icon: '📺',
    category: 'decor',
    cost: 320,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0x1e293b,
    accentColor: 0x38bdf8,
    desc: 'โต๊ะวางทีวีจอแบนพร้อมเครื่องเกมสุดมันส์',
  },
  {
    id: 'furn_aquarium',
    name: 'ตู้ปลาปะการังเรืองแสง',
    icon: '🐠',
    category: 'decor',
    cost: 420,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0x0ea5e9,
    accentColor: 0xf97316,
    desc: 'ตู้ปลาทะเลใสพร้อมปลานีโม่ว่ายวนไปมา',
  },

  // Pet & Fitness Corner (4)
  {
    id: 'furn_pet_bed',
    name: 'เบาะนอนน้องสัตว์เลี้ยง',
    icon: '🐾',
    category: 'pet_fitness',
    cost: 150,
    footprintW: 1,
    footprintD: 1,
    primaryColor: 0xfb923c,
    accentColor: 0xfff7ed,
    desc: 'เบาะกลมนุ่มฟูสำหรับให้น้องสัตว์เลี้ยงนอนพัก',
  },
  {
    id: 'furn_cat_tower',
    name: 'คอนโดแมวสามชั้น',
    icon: '🐱',
    category: 'pet_fitness',
    cost: 260,
    footprintW: 1,
    footprintD: 1,
    primaryColor: 0xd6a77a,
    accentColor: 0xf472b6,
    desc: 'เสาลับเล็บและคอนโด 3 ชั้นถูกใจน้องแมวสุด ๆ',
  },
  {
    id: 'furn_dumbbell_rack',
    name: 'ชั้นวางดัมเบลล์โฮมยิม',
    icon: '🏋️',
    category: 'pet_fitness',
    cost: 190,
    footprintW: 2,
    footprintD: 1,
    primaryColor: 0x334155,
    accentColor: 0xef4444,
    desc: 'มุมยกเวทส่วนตัว ฟิตหุ่นต่อได้แม้อยู่ในบ้าน!',
  },
  {
    id: 'furn_trophy_case',
    name: 'ตู้โชว์ถ้วยแชมป์ทองคำ',
    icon: '🏆',
    category: 'pet_fitness',
    cost: 450,
    footprintW: 1,
    footprintD: 1,
    primaryColor: 0xfacc15,
    accentColor: 0x38bdf8,
    desc: 'ตู้กระจกตั้งถ้วยรางวัลแชมเปี้ยนเปล่งประกาย',
  },
];

export const STARTER_FREE_FURNITURE_IDS = HOUSE_FURNITURE_CATALOG.filter(
  (f) => f.isStarterFree
).map((f) => f.id);

export const STARTER_FREE_THEME_ID = 'theme_nordic_wood';

export function getHouseTierDef(tier: number): HouseTierDef {
  return HOUSE_TIERS.find((t) => t.tier === tier) ?? HOUSE_TIERS[0];
}

export function getNextHouseTierDef(currentTier: number): HouseTierDef | null {
  return HOUSE_TIERS.find((t) => t.tier === currentTier + 1) ?? null;
}

export function getHouseThemeDef(themeId: string): HouseThemeDef {
  return HOUSE_THEMES.find((t) => t.id === themeId) ?? HOUSE_THEMES[0];
}

export function getFurnitureDef(itemId: string): HouseFurnitureDef | undefined {
  return HOUSE_FURNITURE_CATALOG.find((f) => f.id === itemId);
}

export function getRotatedFootprint(
  def: Pick<HouseFurnitureDef, 'footprintW' | 'footprintD'>,
  rotation: number
): { w: number; d: number } {
  const norm = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
  return norm === 90 || norm === 270
    ? { w: def.footprintD, d: def.footprintW }
    : { w: def.footprintW, d: def.footprintD };
}

export function sanitizeHexColor(input: unknown, fallback: string): string {
  if (typeof input === 'string' && /^#[0-9A-Fa-f]{6}$/.test(input.trim())) {
    return input.trim();
  }
  return fallback;
}

export function validateHousePlacements(
  placements: readonly HousePlacementRecord[],
  tier: HouseTierLevel,
  ownedCounts: ReadonlyMap<string, number>
): { ok: true; normalized: HousePlacementRecord[] } | { ok: false; error: string } {
  const tierDef = getHouseTierDef(tier);
  if (placements.length > tierDef.maxPlacements) {
    return {
      ok: false,
      error: `บ้าน Lv.${tier} วางเฟอร์นิเจอร์ได้สูงสุด ${tierDef.maxPlacements} ชิ้นครับ`,
    };
  }

  const usedCounts = new Map<string, number>();
  const solidOccupied = new Set<string>();
  const normalized: HousePlacementRecord[] = [];

  for (const p of placements) {
    const def = getFurnitureDef(p.itemId);
    if (!def) {
      return { ok: false, error: `ไม่พบเฟอร์นิเจอร์รหัส ${p.itemId}` };
    }
    const owned = ownedCounts.get(p.itemId) ?? 0;
    const nextUsed = (usedCounts.get(p.itemId) ?? 0) + 1;
    if (nextUsed > owned) {
      return {
        ok: false,
        error: `คุณมี "${def.name}" เพียง ${owned} ชิ้น ไม่พอวาง ${nextUsed} ชิ้นครับ`,
      };
    }
    usedCounts.set(p.itemId, nextUsed);

    const rotNorm = (((Math.round(Number(p.rotation || 0) / 90) * 90) % 360) + 360) % 360 as
      | 0
      | 90
      | 180
      | 270;
    const gx = Math.floor(Number(p.gridX));
    const gz = Math.floor(Number(p.gridZ));
    const { w, d } = getRotatedFootprint(def, rotNorm);

    if (
      !Number.isFinite(gx) ||
      !Number.isFinite(gz) ||
      gx < 0 ||
      gz < 0 ||
      gx + w > tierDef.gridSize ||
      gz + d > tierDef.gridSize
    ) {
      return {
        ok: false,
        error: `"${def.name}" วางเกินขอบห้อง (${tierDef.gridSize}×${tierDef.gridSize})`,
      };
    }

    if (!def.walkable) {
      for (let ix = gx; ix < gx + w; ix++) {
        for (let iz = gz; iz < gz + d; iz++) {
          const cellKey = `${ix},${iz}`;
          if (solidOccupied.has(cellKey)) {
            return {
              ok: false,
              error: `ตำแหน่งวาง "${def.name}" ซ้อนทับกับเฟอร์นิเจอร์ชิ้นอื่นครับ`,
            };
          }
          solidOccupied.add(cellKey);
        }
      }
    }

    normalized.push({
      itemId: def.id,
      gridX: gx,
      gridZ: gz,
      rotation: rotNorm,
    });
  }

  return { ok: true, normalized };
}
