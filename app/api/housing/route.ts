import { NextResponse } from 'next/server';
import { turso } from '@/lib/turso_client';
import { assertActiveUserSession } from '@/lib/session_guard';
import {
  buyFurnitureItem,
  buyHouse,
  buyOrApplyTheme,
  getOwnerHouseDetail,
  getPublicHouseInterior,
  listPublicIslandHouses,
  saveHousePlacements,
  updateHouseStyle,
  upgradeHouse,
} from '@/lib/housing_db';
import type { HousePlacementRecord } from '@/lib/housing_catalog';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawOwnerId = searchParams.get('ownerId');

    // Public island village exteriors
    if (!rawOwnerId) {
      const houses = await listPublicIslandHouses(turso);
      return NextResponse.json({ houses });
    }

    const ownerId = Number(rawOwnerId);
    const rawRequesterId = searchParams.get('requesterId');
    const requesterId =
      rawRequesterId !== null && rawRequesterId.trim() !== '' ? Number(rawRequesterId) : 0;

    if (!Number.isInteger(ownerId) || ownerId <= 0) {
      return NextResponse.json({ error: 'รหัสเจ้าของบ้านไม่ถูกต้อง' }, { status: 400 });
    }

    const isOwnerRequest =
      Number.isInteger(requesterId) && requesterId > 0 && requesterId === ownerId;

    if (isOwnerRequest) {
      const kickResp = await assertActiveUserSession(req, ownerId);
      if (kickResp) return kickResp;

      const detail = await getOwnerHouseDetail(turso, ownerId);
      if (!detail) {
        const uRes = await turso.execute({
          sql: `SELECT points FROM users WHERE id = ? LIMIT 1`,
          args: [ownerId],
        });
        const points = uRes.rows.length > 0 ? Number(uRes.rows[0].points ?? 0) : 0;
        return NextResponse.json({ house: null, points, isOwner: true });
      }

      return NextResponse.json({ ...detail, isOwner: true });
    }

    // Read-only visitor tour for any owned house (does not expose owner's private points or unplaced inventory)
    const interior = await getPublicHouseInterior(turso, ownerId);
    if (!interior) {
      return NextResponse.json(
        { error: 'ไม่พบบ้านหลังนี้ หรือยังไม่มีเจ้าของครับ' },
        { status: 404 }
      );
    }

    return NextResponse.json({ ...interior, isOwner: false });
  } catch (error) {
    console.error('GET /api/housing error:', error);
    return NextResponse.json({ error: 'โหลดข้อมูลบ้านไม่สำเร็จ' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const userId = Number(body?.userId);
    const action = typeof body?.action === 'string' ? body.action : '';

    if (!Number.isInteger(userId) || userId <= 0 || !action) {
      return NextResponse.json({ error: 'ข้อมูลไม่ครบถ้วน กรุณาเข้าสู่ระบบก่อน' }, { status: 400 });
    }

    // Strict owner-only active session enforcement
    const kickResp = await assertActiveUserSession(req, userId);
    if (kickResp) return kickResp;

    let result:
      | { ok: true; detail: Awaited<ReturnType<typeof getOwnerHouseDetail>> }
      | { ok: false; error: string; status: number };

    switch (action) {
      case 'buy_house': {
        const rawPlot = body?.plotIndex;
        const requestedPlotIndex =
          rawPlot !== undefined && rawPlot !== null && rawPlot !== ''
            ? Number(rawPlot)
            : undefined;
        result = await buyHouse(turso, userId, requestedPlotIndex);
        break;
      }
      case 'upgrade_house':
        result = await upgradeHouse(turso, userId);
        break;
      case 'buy_furniture':
        result = await buyFurnitureItem(turso, userId, String(body?.itemId || ''));
        break;
      case 'buy_theme':
        result = await buyOrApplyTheme(turso, userId, String(body?.themeId || ''));
        break;
      case 'update_style':
        result = await updateHouseStyle(turso, userId, {
          roofColor: body?.roofColor,
          wallColor: body?.wallColor,
          interiorTheme: body?.interiorTheme,
          houseName: body?.houseName,
        });
        break;
      case 'save_placements': {
        const placements: HousePlacementRecord[] = Array.isArray(body?.placements)
          ? body.placements
          : [];
        result = await saveHousePlacements(turso, userId, placements);
        break;
      }
      default:
        return NextResponse.json({ error: 'ไม่รองรับคำสั่งนี้' }, { status: 400 });
    }

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const houses = await listPublicIslandHouses(turso);
    return NextResponse.json({
      success: true,
      ...result.detail,
      houses,
    });
  } catch (error) {
    console.error('POST /api/housing error:', error);
    return NextResponse.json({ error: 'ทำรายการระบบบ้านไม่สำเร็จ' }, { status: 500 });
  }
}
