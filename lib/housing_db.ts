import type { Client } from '@libsql/client';
import {
  getFurnitureDef,
  getHouseThemeDef,
  getHouseTierDef,
  getNextHouseTierDef,
  getSouthLuxuryHouseByPlot,
  getVacantPlotMeta,
  HOUSE_THEMES,
  isSouthLuxuryPlotIndex,
  sanitizeHexColor,
  SOUTH_LUXURY_PLOT_BASE,
  STARTER_FREE_FURNITURE_IDS,
  STARTER_FREE_THEME_ID,
  validateHousePlacements,
  type HouseInventoryEntry,
  type HousePlacementRecord,
  type HouseTierLevel,
  type OwnerHouseDetail,
  type PublicHouseInteriorDetail,
  type PublicIslandHouse,
} from './housing_catalog';

function toTierLevel(raw: unknown): HouseTierLevel {
  const n = Number(raw);
  if (n >= 3) return 3;
  if (n === 2) return 2;
  return 1;
}

export async function listPublicIslandHouses(db: Client): Promise<PublicIslandHouse[]> {
  const res = await db.execute(`
    SELECT
      h.user_id,
      h.tier,
      h.roof_color,
      h.wall_color,
      h.interior_theme,
      h.house_name,
      h.plot_index,
      u.name AS owner_name,
      u.avatar_emoji AS owner_emoji
    FROM user_houses h
    JOIN users u ON u.id = h.user_id
    ORDER BY h.plot_index ASC
  `);

  return res.rows.map((r) => ({
    userId: Number(r.user_id),
    ownerName: String(r.owner_name || 'ผู้กล้า'),
    ownerEmoji: String(r.owner_emoji || '🏡'),
    tier: toTierLevel(r.tier),
    roofColor: String(r.roof_color || '#9a3412'),
    wallColor: String(r.wall_color || '#fef3c7'),
    interiorTheme: String(r.interior_theme || STARTER_FREE_THEME_ID),
    houseName: String(r.house_name || ''),
    plotIndex: Number(r.plot_index ?? 0),
  }));
}

function mapHouseRow(r: Record<string, unknown>): PublicIslandHouse {
  return {
    userId: Number(r.user_id),
    ownerName: String(r.owner_name || 'ผู้กล้า'),
    ownerEmoji: String(r.owner_emoji || '🏡'),
    tier: toTierLevel(r.tier),
    roofColor: String(r.roof_color || '#9a3412'),
    wallColor: String(r.wall_color || '#fef3c7'),
    interiorTheme: String(r.interior_theme || STARTER_FREE_THEME_ID),
    houseName: String(r.house_name || ''),
    plotIndex: Number(r.plot_index ?? 0),
  };
}

function mapPlacementRows(rows: ReadonlyArray<Record<string, unknown>>): HousePlacementRecord[] {
  return rows.map((p) => {
    const rawRot = Number(p.rotation ?? 0);
    const rotation = ((((Math.round(rawRot / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    return {
      id: Number(p.id),
      itemId: String(p.item_id),
      gridX: Number(p.grid_x ?? 0),
      gridZ: Number(p.grid_z ?? 0),
      rotation,
    };
  });
}

export async function getPublicHouseInterior(
  db: Client,
  ownerId: number
): Promise<PublicHouseInteriorDetail | null> {
  const houseRes = await db.execute({
    sql: `
      SELECT
        h.user_id,
        h.tier,
        h.roof_color,
        h.wall_color,
        h.interior_theme,
        h.house_name,
        h.plot_index,
        u.name AS owner_name,
        u.avatar_emoji AS owner_emoji
      FROM user_houses h
      JOIN users u ON u.id = h.user_id
      WHERE h.user_id = ?
      LIMIT 1
    `,
    args: [ownerId],
  });

  if (houseRes.rows.length === 0) return null;
  const house = mapHouseRow(houseRes.rows[0] as unknown as Record<string, unknown>);

  const placeRes = await db.execute({
    sql: `SELECT id, item_id, grid_x, grid_z, rotation FROM user_house_placements WHERE user_id = ? ORDER BY id ASC`,
    args: [ownerId],
  });
  const placements = mapPlacementRows(
    placeRes.rows as unknown as ReadonlyArray<Record<string, unknown>>
  );

  return {
    house,
    placements,
  };
}

export async function getOwnerHouseDetail(
  db: Client,
  userId: number
): Promise<OwnerHouseDetail | null> {
  const houseRes = await db.execute({
    sql: `
      SELECT
        h.user_id,
        h.tier,
        h.roof_color,
        h.wall_color,
        h.interior_theme,
        h.house_name,
        h.plot_index,
        u.name AS owner_name,
        u.avatar_emoji AS owner_emoji,
        u.points AS user_points
      FROM user_houses h
      JOIN users u ON u.id = h.user_id
      WHERE h.user_id = ?
      LIMIT 1
    `,
    args: [userId],
  });

  if (houseRes.rows.length === 0) return null;
  const r = houseRes.rows[0];
  const house = mapHouseRow(r as unknown as Record<string, unknown>);

  const invRes = await db.execute({
    sql: `SELECT item_id, quantity FROM user_house_inventory WHERE user_id = ? ORDER BY item_id ASC`,
    args: [userId],
  });

  const themeIdsSet = new Set<string>([STARTER_FREE_THEME_ID]);
  const inventory: HouseInventoryEntry[] = [];
  for (const row of invRes.rows) {
    const id = String(row.item_id);
    const qty = Math.max(0, Number(row.quantity ?? 0));
    if (HOUSE_THEMES.some((t) => t.id === id)) {
      if (qty > 0) themeIdsSet.add(id);
    } else if (qty > 0) {
      inventory.push({ itemId: id, quantity: qty });
    }
  }

  const placeRes = await db.execute({
    sql: `SELECT id, item_id, grid_x, grid_z, rotation FROM user_house_placements WHERE user_id = ? ORDER BY id ASC`,
    args: [userId],
  });
  const placements = mapPlacementRows(
    placeRes.rows as unknown as ReadonlyArray<Record<string, unknown>>
  );

  return {
    house,
    inventory,
    unlockedThemes: Array.from(themeIdsSet),
    placements,
    points: Number(r.user_points ?? 0),
  };
}

export async function buyHouse(
  db: Client,
  userId: number,
  requestedPlotIndex?: number
): Promise<{ ok: true; detail: OwnerHouseDetail } | { ok: false; error: string; status: number }> {
  const userRes = await db.execute({
    sql: `SELECT id, name, points FROM users WHERE id = ? LIMIT 1`,
    args: [userId],
  });
  if (userRes.rows.length === 0) {
    return { ok: false, error: 'ไม่พบข้อมูลผู้เล่นนี้', status: 404 };
  }

  const existing = await db.execute({
    sql: `SELECT user_id FROM user_houses WHERE user_id = ? LIMIT 1`,
    args: [userId],
  });
  if (existing.rows.length > 0) {
    return { ok: false, error: 'คุณมีบ้านอยู่แล้ว สามารถอัปเกรดบ้านได้เลยครับ!', status: 400 };
  }

  const occupiedRes = await db.execute(`SELECT plot_index FROM user_houses`);
  const occupiedSet = new Set<number>();
  let maxNorthPlot = -1;
  for (const row of occupiedRes.rows) {
    const idx = Number(row.plot_index ?? -1);
    if (Number.isInteger(idx) && idx >= 0) {
      occupiedSet.add(idx);
      if (idx < SOUTH_LUXURY_PLOT_BASE && idx > maxNorthPlot) {
        maxNorthPlot = idx;
      }
    }
  }

  let nextPlot = 0;
  if (requestedPlotIndex !== undefined && requestedPlotIndex !== null) {
    const cleanReq = Number(requestedPlotIndex);
    const isLuxuryReq = isSouthLuxuryPlotIndex(cleanReq);
    const maxNorthAllowed = Math.min(SOUTH_LUXURY_PLOT_BASE - 1, Math.max(24, maxNorthPlot + 8));
    if (!Number.isInteger(cleanReq) || cleanReq < 0 || (!isLuxuryReq && cleanReq > maxNorthAllowed)) {
      return { ok: false, error: 'หมายเลขแปลงบ้านไม่ถูกต้อง', status: 400 };
    }
    if (occupiedSet.has(cleanReq)) {
      const luxuryMeta = getSouthLuxuryHouseByPlot(cleanReq);
      return {
        ok: false,
        error: luxuryMeta
          ? `${luxuryMeta.label} มีเจ้าของแล้วครับ ลองเลือกบ้านหลังอื่นดูนะ!`
          : `แปลงบ้าน #${cleanReq + 1} มีเจ้าของแล้วครับ ลองเลือกแปลงว่างหลังอื่นดูนะ!`,
        status: 409,
      };
    }
    nextPlot = cleanReq;
  } else {
    while (occupiedSet.has(nextPlot) && nextPlot < SOUTH_LUXURY_PLOT_BASE) {
      nextPlot += 1;
    }
  }

  const luxuryHouse = getSouthLuxuryHouseByPlot(nextPlot);
  const tier1 = getHouseTierDef(1);
  const purchaseCost = luxuryHouse ? luxuryHouse.price : tier1.cost;
  const initialTier: HouseTierLevel = luxuryHouse ? luxuryHouse.tier : 1;

  const currentPoints = Number(userRes.rows[0].points ?? 0);
  if (currentPoints < purchaseCost) {
    return {
      ok: false,
      error: luxuryHouse
        ? `แต้มไม่พอซื้อ${luxuryHouse.label}! ต้องการ ${purchaseCost.toLocaleString()} 🪙 (คุณมี ${currentPoints.toLocaleString()} 🪙)`
        : `แต้มไม่พอซื้อบ้าน! ต้องการ ${purchaseCost.toLocaleString()} 🪙 (คุณมี ${currentPoints.toLocaleString()} 🪙)`,
      status: 400,
    };
  }

  const plotPreset = getVacantPlotMeta(nextPlot);
  const initialRoofColor =
    luxuryHouse
      ? luxuryHouse.defaultRoofColor
      : plotPreset.kind === 'ready_built'
        ? plotPreset.roofColor
        : tier1.defaultRoofColor;
  const initialWallColor =
    luxuryHouse
      ? luxuryHouse.defaultWallColor
      : plotPreset.kind === 'ready_built'
        ? plotPreset.wallColor
        : tier1.defaultWallColor;
  const initialInteriorTheme = luxuryHouse ? luxuryHouse.defaultInteriorTheme : STARTER_FREE_THEME_ID;

  const ownerName = String(userRes.rows[0].name || 'ผู้กล้า');
  const defaultHouseName = `บ้านของ${ownerName}`;

  await db.execute({
    sql: `UPDATE users SET points = ? WHERE id = ?`,
    args: [currentPoints - purchaseCost, userId],
  });

  await db.execute({
    sql: `
      INSERT INTO user_houses (user_id, tier, roof_color, wall_color, interior_theme, house_name, plot_index)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      userId,
      initialTier,
      initialRoofColor,
      initialWallColor,
      initialInteriorTheme,
      defaultHouseName,
      nextPlot,
    ],
  });

  // Grant starter free theme (+ luxury signature theme when buying a South Luxury House) + 2 starter free furniture items!
  await db.execute({
    sql: `INSERT OR IGNORE INTO user_house_inventory (user_id, item_id, quantity) VALUES (?, ?, 1)`,
    args: [userId, STARTER_FREE_THEME_ID],
  });
  if (initialInteriorTheme !== STARTER_FREE_THEME_ID) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO user_house_inventory (user_id, item_id, quantity) VALUES (?, ?, 1)`,
      args: [userId, initialInteriorTheme],
    });
  }
  for (const freeId of STARTER_FREE_FURNITURE_IDS) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO user_house_inventory (user_id, item_id, quantity) VALUES (?, ?, 1)`,
      args: [userId, freeId],
    });
  }
  await db.execute({
    sql: `INSERT INTO user_house_placements (user_id, item_id, grid_x, grid_z, rotation) VALUES (?, 'furn_rug_cozy', 2, 2, 0)`,
    args: [userId],
  });
  await db.execute({
    sql: `INSERT INTO user_house_placements (user_id, item_id, grid_x, grid_z, rotation) VALUES (?, 'furn_plant_potted', 0, 0, 0)`,
    args: [userId],
  });

  const detail = await getOwnerHouseDetail(db, userId);
  if (!detail) {
    return { ok: false, error: 'สร้างบ้านไม่สำเร็จ', status: 500 };
  }
  return { ok: true, detail };
}

export async function upgradeHouse(
  db: Client,
  userId: number
): Promise<{ ok: true; detail: OwnerHouseDetail } | { ok: false; error: string; status: number }> {
  const current = await getOwnerHouseDetail(db, userId);
  if (!current) {
    return { ok: false, error: 'ยังไม่มีบ้าน กรุณาซื้อบ้าน Lv.1 ก่อนครับ', status: 400 };
  }
  const nextTier = getNextHouseTierDef(current.house.tier);
  if (!nextTier) {
    return { ok: false, error: 'บ้านของคุณอัปเกรดถึงระดับสูงสุด (Lv.3) แล้วครับ!', status: 400 };
  }
  if (current.points < nextTier.cost) {
    return {
      ok: false,
      error: `แต้มไม่พออัปเกรดเป็น ${nextTier.name}! ต้องการ ${nextTier.cost.toLocaleString()} 🪙 (คุณมี ${current.points.toLocaleString()} 🪙)`,
      status: 400,
    };
  }

  await db.execute({
    sql: `UPDATE users SET points = ? WHERE id = ?`,
    args: [current.points - nextTier.cost, userId],
  });
  await db.execute({
    sql: `
      UPDATE user_houses
      SET tier = ?, roof_color = ?, wall_color = ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ?
    `,
    args: [nextTier.tier, nextTier.defaultRoofColor, nextTier.defaultWallColor, userId],
  });

  const detail = await getOwnerHouseDetail(db, userId);
  if (!detail) {
    return { ok: false, error: 'อัปเกรดบ้านไม่สำเร็จ', status: 500 };
  }
  return { ok: true, detail };
}

export async function buyFurnitureItem(
  db: Client,
  userId: number,
  itemId: string
): Promise<{ ok: true; detail: OwnerHouseDetail } | { ok: false; error: string; status: number }> {
  const current = await getOwnerHouseDetail(db, userId);
  if (!current) {
    return { ok: false, error: 'กรุณาซื้อบ้านก่อนซื้อเฟอร์นิเจอร์ครับ', status: 400 };
  }
  const def = getFurnitureDef(itemId);
  if (!def) {
    return { ok: false, error: 'ไม่พบเฟอร์นิเจอร์ชิ้นนี้ในร้าน', status: 404 };
  }
  if (current.points < def.cost) {
    return {
      ok: false,
      error: `แต้มไม่พอซื้อ "${def.name}"! ต้องการ ${def.cost.toLocaleString()} 🪙 (คุณมี ${current.points.toLocaleString()} 🪙)`,
      status: 400,
    };
  }

  if (def.cost > 0) {
    await db.execute({
      sql: `UPDATE users SET points = ? WHERE id = ?`,
      args: [current.points - def.cost, userId],
    });
  }

  await db.execute({
    sql: `
      INSERT INTO user_house_inventory (user_id, item_id, quantity)
      VALUES (?, ?, 1)
      ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = quantity + 1
    `,
    args: [userId, def.id],
  });

  const detail = await getOwnerHouseDetail(db, userId);
  if (!detail) return { ok: false, error: 'ซื้อเฟอร์นิเจอร์ไม่สำเร็จ', status: 500 };
  return { ok: true, detail };
}

export async function buyOrApplyTheme(
  db: Client,
  userId: number,
  themeId: string
): Promise<{ ok: true; detail: OwnerHouseDetail } | { ok: false; error: string; status: number }> {
  const current = await getOwnerHouseDetail(db, userId);
  if (!current) {
    return { ok: false, error: 'กรุณาซื้อบ้านก่อนเปลี่ยนธีมห้องครับ', status: 400 };
  }
  const theme = HOUSE_THEMES.find((t) => t.id === themeId);
  if (!theme) {
    return { ok: false, error: 'ไม่พบธีมตกแต่งนี้', status: 404 };
  }

  const alreadyUnlocked =
    theme.isStarterFree || current.unlockedThemes.includes(theme.id);
  if (!alreadyUnlocked) {
    if (current.points < theme.cost) {
      return {
        ok: false,
        error: `แต้มไม่พอซื้อธีม "${theme.name}"! ต้องการ ${theme.cost.toLocaleString()} 🪙 (คุณมี ${current.points.toLocaleString()} 🪙)`,
        status: 400,
      };
    }
    await db.execute({
      sql: `UPDATE users SET points = ? WHERE id = ?`,
      args: [current.points - theme.cost, userId],
    });
    await db.execute({
      sql: `INSERT OR IGNORE INTO user_house_inventory (user_id, item_id, quantity) VALUES (?, ?, 1)`,
      args: [userId, theme.id],
    });
  }

  await db.execute({
    sql: `UPDATE user_houses SET interior_theme = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    args: [theme.id, userId],
  });

  const detail = await getOwnerHouseDetail(db, userId);
  if (!detail) return { ok: false, error: 'เปลี่ยนธีมไม่สำเร็จ', status: 500 };
  return { ok: true, detail };
}

export async function updateHouseStyle(
  db: Client,
  userId: number,
  style: { roofColor?: string; wallColor?: string; interiorTheme?: string; houseName?: string }
): Promise<{ ok: true; detail: OwnerHouseDetail } | { ok: false; error: string; status: number }> {
  const current = await getOwnerHouseDetail(db, userId);
  if (!current) {
    return { ok: false, error: 'ไม่พบบ้านของคุณ', status: 404 };
  }

  const nextRoof = sanitizeHexColor(style.roofColor, current.house.roofColor);
  const nextWall = sanitizeHexColor(style.wallColor, current.house.wallColor);
  const nextName =
    typeof style.houseName === 'string' && style.houseName.trim().length > 0
      ? style.houseName.trim().slice(0, 32)
      : current.house.houseName;

  let nextTheme = current.house.interiorTheme;
  if (typeof style.interiorTheme === 'string') {
    const tDef = getHouseThemeDef(style.interiorTheme);
    if (tDef.isStarterFree || current.unlockedThemes.includes(tDef.id)) {
      nextTheme = tDef.id;
    }
  }

  await db.execute({
    sql: `
      UPDATE user_houses
      SET roof_color = ?, wall_color = ?, interior_theme = ?, house_name = ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ?
    `,
    args: [nextRoof, nextWall, nextTheme, nextName, userId],
  });

  const detail = await getOwnerHouseDetail(db, userId);
  if (!detail) return { ok: false, error: 'อัปเดตสีบ้านไม่สำเร็จ', status: 500 };
  return { ok: true, detail };
}

export async function saveHousePlacements(
  db: Client,
  userId: number,
  placements: HousePlacementRecord[]
): Promise<{ ok: true; detail: OwnerHouseDetail } | { ok: false; error: string; status: number }> {
  const current = await getOwnerHouseDetail(db, userId);
  if (!current) {
    return { ok: false, error: 'ไม่พบบ้านของคุณ', status: 404 };
  }

  const ownedMap = new Map<string, number>();
  for (const item of current.inventory) {
    ownedMap.set(item.itemId, item.quantity);
  }

  const validation = validateHousePlacements(placements, current.house.tier, ownedMap);
  if (!validation.ok) {
    return { ok: false, error: validation.error, status: 400 };
  }

  await db.execute({
    sql: `DELETE FROM user_house_placements WHERE user_id = ?`,
    args: [userId],
  });

  for (const p of validation.normalized) {
    await db.execute({
      sql: `
        INSERT INTO user_house_placements (user_id, item_id, grid_x, grid_z, rotation)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [userId, p.itemId, p.gridX, p.gridZ, p.rotation],
    });
  }

  await db.execute({
    sql: `UPDATE user_houses SET updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    args: [userId],
  });

  const detail = await getOwnerHouseDetail(db, userId);
  if (!detail) return { ok: false, error: 'บันทึกการจัดบ้านไม่สำเร็จ', status: 500 };
  return { ok: true, detail };
}
