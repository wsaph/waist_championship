import { NextResponse } from 'next/server';
import { assertActiveUserSession } from '@/lib/session_guard';
import {
  activateOnsenBathBomb,
  claimCapybaraYuzuFeed,
  claimDailyOnsenSoak,
  claimOnsenEggReward,
  getOnsenPublicStatus,
} from '@/lib/onsen_db';
import type { OnsenBathBombId } from '@/lib/onsen_catalog';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawUid = Number(searchParams.get('userId') || 0);
    const uid = Number.isFinite(rawUid) && rawUid > 0 ? Math.floor(rawUid) : null;
    const status = await getOnsenPublicStatus(uid);
    return NextResponse.json({ success: true, ...status });
  } catch (error) {
    console.error('GET /api/onsen error:', error);
    return NextResponse.json(
      { error: 'โหลดข้อมูลบ่อออนเซ็นไม่สำเร็จ' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = String(body.action ?? '').trim();
    const rawUid = Number(body.userId ?? 0);
    const uid = Number.isFinite(rawUid) && rawUid > 0 ? Math.floor(rawUid) : null;
    const hokkaidoTempC =
      typeof body.hokkaidoTempC === 'number' && Number.isFinite(body.hokkaidoTempC)
        ? body.hokkaidoTempC
        : null;

    if (uid) {
      const kickResp = await assertActiveUserSession(req, uid);
      if (kickResp) return kickResp;
    }

    if (action === 'claim_soak') {
      if (!uid) {
        return NextResponse.json(
          { error: 'กรุณาเข้าสู่ระบบตัวละครก่อนกดรับรางวัลเช็กอินออนเซ็น' },
          { status: 400 }
        );
      }
      const res = await claimDailyOnsenSoak(uid, hokkaidoTempC);
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'bath_bomb') {
      if (!uid) {
        return NextResponse.json(
          { error: 'กรุณาเข้าสู่ระบบก่อนโยนบาธบอมบ์ลงบ่อออนเซ็น' },
          { status: 400 }
        );
      }
      const formulaId = String(body.formulaId ?? '').trim() as OnsenBathBombId;
      try {
        const res = await activateOnsenBathBomb(uid, formulaId);
        return NextResponse.json({ success: true, ...res });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'INSUFFICIENT_COINS') {
          return NextResponse.json(
            { error: 'เหรียญไม่พอสำหรับบาธบอมบ์สูตรนี้ครับ 🪙' },
            { status: 400 }
          );
        }
        if (msg === 'INVALID_FORMULA') {
          return NextResponse.json(
            { error: 'ไม่พบสูตรบาธบอมบ์ที่เลือก' },
            { status: 400 }
          );
        }
        throw err;
      }
    }

    if (action === 'claim_egg') {
      const tempC = Number(body.tempC ?? 68);
      const res = await claimOnsenEggReward(uid, tempC, hokkaidoTempC);
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'feed_yuzu') {
      const res = await claimCapybaraYuzuFeed(uid);
      return NextResponse.json({ success: true, ...res });
    }

    return NextResponse.json({ error: 'ไม่รองรับคำสั่งออนเซ็นนี้' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/onsen error:', error);
    return NextResponse.json(
      { error: 'ดำเนินการที่บ่อออนเซ็นไม่สำเร็จ กรุณาลองใหม่' },
      { status: 500 }
    );
  }
}
