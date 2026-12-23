import { NextResponse } from 'next/server';
import { turso } from '@/lib/turso_client';
import { assertActiveUserSession } from '@/lib/session_guard';
import {
  SPECIAL_CAT_COIN_MAX_ACTIVE,
  isPhatzeSpecialCatWindowActive,
  resolvePhatzeSpecialCatOwner,
} from '@/lib/special_phatze_cat';
import {
  claimSpecialCatCoinAtomic,
  dropSpecialCatCoinAtomic,
  listActiveSpecialCatCoins,
  readSpecialCatState,
} from '@/lib/special_phatze_cat_schema';

function clampCoord(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-90, Math.min(90, n));
}

export async function GET() {
  try {
    const now = Date.now();
    const coins = await listActiveSpecialCatCoins(turso, now);
    return NextResponse.json(
      { ok: true, coins, serverNowMs: now },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET /api/special-cat/coins error:', error);
    return NextResponse.json(
      { ok: false, coins: [] },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'ข้อมูลไม่ถูกต้อง' }, { status: 400 });
    }

    const action = String(body.action ?? '').trim();
    const now = Date.now();

    if (action === 'puppet_drop') {
      const catState = await readSpecialCatState(turso);
      if (!isPhatzeSpecialCatWindowActive(now, { scheduleOverride: catState.scheduleOverride })) {
        return NextResponse.json(
          { ok: false, error: 'แมวกำลังพักอยู่ กรุณาเปิดแมวก่อน' },
          { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      const usersRes = await turso.execute(
        `SELECT id, name, last_pos_x, last_pos_z FROM users`
      );
      const allPlayers = usersRes.rows.map((r) => ({
        id: Number(r.id),
        name: String(r.name ?? ''),
        role: 'competitor',
        lastPosX: r.last_pos_x !== null && r.last_pos_x !== undefined ? Number(r.last_pos_x) : null,
        lastPosZ: r.last_pos_z !== null && r.last_pos_z !== undefined ? Number(r.last_pos_z) : null,
      }));
      const owner = resolvePhatzeSpecialCatOwner(allPlayers, allPlayers, catState);
      if (!owner) {
        return NextResponse.json(
          { ok: false, error: 'ยังไม่พบเจ้าของเป้าหมายบนเกาะ' },
          { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      const baseFromX =
        owner.lastPosX !== null && Number.isFinite(owner.lastPosX) ? clampCoord(owner.lastPosX, 0) : 0;
      const baseFromZ =
        owner.lastPosZ !== null && Number.isFinite(owner.lastPosZ) ? clampCoord(owner.lastPosZ, 12) : 12;
      const angle = Math.random() * Math.PI * 2;
      const dist = 3.2 + Math.random() * 2.8;
      let landX = Math.max(-42, Math.min(42, baseFromX + Math.cos(angle) * dist));
      let landZ = Math.max(-28, Math.min(28, baseFromZ + Math.sin(angle) * dist));
      // Keep landed coin safely outside the red running track (-24..24, -6..6)
      if (landX >= -25.8 && landX <= 25.8 && landZ >= -7.8 && landZ <= 7.8) {
        landZ = landZ >= 0 ? 8.8 : -8.8;
      }

      const res = await dropSpecialCatCoinAtomic(turso, {
        ownerUserId: owner.id,
        ownerName: owner.name || 'Phat',
        fromX: baseFromX,
        fromZ: baseFromZ,
        x: landX,
        z: landZ,
        nowMs: now,
        skipCooldown: true,
      });

      if (!res.ok) {
        const errMsg =
          res.reason === 'out_of_coins'
            ? 'เหรียญเจ้าของหมดแล้ว (0 💰)'
            : res.reason === 'max_active'
              ? `มีเหรียญค้างบนพื้นครบ ${SPECIAL_CAT_COIN_MAX_ACTIVE} เหรียญแล้ว รอคนเก็บก่อน!`
              : 'ยังโปรยไม่ได้ในขณะนี้';
        return NextResponse.json(
          { ok: false, reason: res.reason, error: errMsg },
          { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          coin: res.coin,
          ownerPoints: res.ownerPoints,
          activeCount: res.activeCount,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const uid = Number(body.userId);
    if (!Number.isFinite(uid) || uid <= 0) {
      return NextResponse.json({ ok: false, error: 'กรุณาเข้าสู่ระบบก่อน' }, { status: 400 });
    }

    const kickResp = await assertActiveUserSession(req, uid);
    if (kickResp) return kickResp;

    if (action === 'drop') {
      const catState = await readSpecialCatState(turso);
      if (
        !catState.coinScatterEnabled ||
        !isPhatzeSpecialCatWindowActive(now, { scheduleOverride: catState.scheduleOverride })
      ) {
        return NextResponse.json({ ok: false, disabled: true }, { status: 200 });
      }

      // Verify caller is the active special cat owner
      const usersRes = await turso.execute(`SELECT id, name FROM users`);
      const allPlayers = usersRes.rows.map((r) => ({
        id: Number(r.id),
        name: String(r.name ?? ''),
        role: 'competitor',
      }));
      const owner = resolvePhatzeSpecialCatOwner(allPlayers, allPlayers, catState);
      if (!owner || owner.id !== uid) {
        return NextResponse.json({ ok: false, notOwner: true }, { status: 200 });
      }

      const fromX = clampCoord(body.fromX, 0);
      const fromZ = clampCoord(body.fromZ, 0);
      const x = clampCoord(body.x, fromX + 3.5);
      const z = clampCoord(body.z, fromZ + 2.0);

      const res = await dropSpecialCatCoinAtomic(turso, {
        ownerUserId: uid,
        ownerName: owner.name || 'Phat',
        fromX,
        fromZ,
        x,
        z,
        nowMs: now,
      });

      if (!res.ok) {
        return NextResponse.json(
          { ok: false, reason: res.reason },
          { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      return NextResponse.json(
        { ok: true, coin: res.coin, ownerPoints: res.ownerPoints },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (action === 'claim') {
      const token = String(body.token ?? '').trim();
      if (!token) {
        return NextResponse.json({ ok: false, error: 'ไม่พบรหัสเหรียญ' }, { status: 400 });
      }
      const res = await claimSpecialCatCoinAtomic(turso, {
        token,
        claimerUserId: uid,
        nowMs: now,
      });
      if (!res.ok) {
        return NextResponse.json(
          {
            ok: false,
            alreadyTaken: true,
            error: '⚡ ช้าไปเสี้ยววิ! มีคนเก็บเหรียญนี้ตัดหน้าไปแล้ว!',
          },
          { status: 409, headers: { 'Cache-Control': 'no-store, max-age=0' } }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          token: res.token,
          earned: res.earned,
          points: res.points,
          winnerName: res.winnerName,
          winnerEmoji: res.winnerEmoji,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ ok: false, error: 'คำสั่งไม่ถูกต้อง' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/special-cat/coins error:', error);
    return NextResponse.json(
      { ok: false, error: 'ดำเนินการเหรียญไม่สำเร็จ' },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}
