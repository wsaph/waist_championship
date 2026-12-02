import { NextResponse } from 'next/server';
import { turso } from '@/lib/turso_client';
import { assertActiveUserSession } from '@/lib/session_guard';
import {
  DEFAULT_GACHA_BANNER_ID,
  GACHA_SPIN_COST,
  GACHA_MULTI_COUNT,
  GACHA_MULTI_COST,
  FREE_DEFAULT_ITEMS,
  isValidGachaBannerId,
  executeGachaRolls,
  resolveEquipColumnForCategory,
  type GachaBannerId,
} from '@/lib/rpg_catalog';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { userId, count, bannerId } = body;
    if (!userId) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบหรือเลือกตัวละครก่อนสุ่มGacha' }, { status: 400 });
    }

    let resolvedBannerId: GachaBannerId = DEFAULT_GACHA_BANNER_ID;
    if (bannerId !== undefined && bannerId !== null && bannerId !== '') {
      if (!isValidGachaBannerId(bannerId)) {
        return NextResponse.json({ error: 'ไม่พบตู้Gachaที่เลือก กรุณาลองใหม่' }, { status: 400 });
      }
      resolvedBannerId = bannerId;
    }

    const kickResp = await assertActiveUserSession(req, Number(userId));
    if (kickResp) return kickResp;

    const userRes = await turso.execute({
      sql: `SELECT * FROM users WHERE id = ?`,
      args: [Number(userId)],
    });
    if (userRes.rows.length === 0) {
      return NextResponse.json({ error: 'ไม่พบผู้เล่นนี้' }, { status: 404 });
    }
    const user = userRes.rows[0];
    const currentPoints = Number(user.points ?? 0);

    const ownedRes = await turso.execute({
      sql: `SELECT item_id FROM user_items WHERE user_id = ?`,
      args: [Number(userId)],
    });
    const ownedSet = new Set<string>([
      ...Array.from(FREE_DEFAULT_ITEMS),
      ...ownedRes.rows.map((r) => String(r.item_id)),
    ]);

    const actualCount = Number(count) === GACHA_MULTI_COUNT ? GACHA_MULTI_COUNT : 1;
    const totalCost = actualCount === GACHA_MULTI_COUNT ? GACHA_MULTI_COST : GACHA_SPIN_COST;

    if (currentPoints < totalCost) {
      return NextResponse.json(
        { error: `แต้มไม่พอสุ่มGacha ×${actualCount}! ใช้ ${totalCost.toLocaleString()} 🪙 (คุณมี ${currentPoints.toLocaleString()} 🪙)` },
        { status: 400 }
      );
    }

    // สุ่มแยกตามตู้ที่เลือก (Legendary 5% / Epic 25% / Rare 70%) — ออกซ้ำได้พร้อมคืนแต้มทันที!
    // ถ้าสุ่ม ×8 การันตีอย่างน้อย 1 ชิ้นระดับ Epic ขึ้นไป (สัดส่วน Epic:Legendary คงเดิม 5:1)
    const execution = executeGachaRolls({
      bannerId: resolvedBannerId,
      count: actualCount,
      ownedIds: ownedSet,
    });
    const {
      banner,
      results,
      newItemIds,
      totalRefund,
      bestNew,
      bestItem,
      unlockedItems,
      remainingUnowned,
      remainingUnownedInBanner,
    } = execution;

    const nextPoints = currentPoints - totalCost + totalRefund;
    await turso.execute({
      sql: `UPDATE users SET points = ? WHERE id = ?`,
      args: [nextPoints, Number(userId)],
    });

    for (const itemId of newItemIds) {
      await turso.execute({
        sql: `INSERT OR IGNORE INTO user_items (user_id, item_id) VALUES (?, ?)`,
        args: [Number(userId), itemId],
      });
    }

    const wonItems = results.map((r) => r.item);

    // สวมใส่ชิ้นใหม่ที่แรร์ที่สุดให้อัตโนมัติ (ถ้าออกซ้ำทั้งหมดจะไม่ไปเปลี่ยนชุดที่ใส่อยู่)
    if (bestNew) {
      const col = resolveEquipColumnForCategory(bestNew.category);
      await turso.execute({
        sql: `UPDATE users SET ${col} = ? WHERE id = ?`,
        args: [bestNew.id, Number(userId)],
      });
    }

    return NextResponse.json({
      success: true,
      bannerId: banner.id,
      bannerName: banner.name,
      wonItem: bestItem,
      wonItems,
      results,
      totalRefund,
      points: nextPoints,
      spentPoints: totalCost,
      unlockedItems,
      remainingUnowned,
      remainingUnownedInBanner,
    });
  } catch (error) {
    console.error('POST /api/gacha error:', error);
    return NextResponse.json({ error: 'หมุนGachaไม่สำเร็จ กรุณาลองใหม่' }, { status: 500 });
  }
}
