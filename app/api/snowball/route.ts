import { NextResponse } from 'next/server';
import { assertActiveUserSession } from '@/lib/session_guard';
import {
  listSnowballLeaderboard,
  recordSnowballMatchStat,
} from '@/games/snowball/server';
import type { SnowballRoleId } from '@/engine/physics/snowball_physics';

export async function GET() {
  try {
    const leaderboard = await listSnowballLeaderboard();
    return NextResponse.json(
      { leaderboard },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET /api/snowball error:', error);
    return NextResponse.json({ leaderboard: [] }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const uid = Number(body?.userId);
    if (!Number.isFinite(uid) || uid <= 0) {
      return NextResponse.json({ error: 'userId ไม่ถูกต้อง' }, { status: 400 });
    }

    const kickResp = await assertActiveUserSession(req, uid);
    if (kickResp) return kickResp;

    const entry = await recordSnowballMatchStat({
      userId: uid,
      userName: typeof body?.userName === 'string' ? body.userName : undefined,
      userEmoji: typeof body?.userEmoji === 'string' ? body.userEmoji : undefined,
      won: Boolean(body?.won),
      kos: Number(body?.kos ?? 0),
      revives: Number(body?.revives ?? 0),
      catches: Number(body?.catches ?? 0),
      isMvp: Boolean(body?.isMvp),
      role: (typeof body?.role === 'string' ? body.role : 'tank') as SnowballRoleId,
    });

    return NextResponse.json({ success: true, entry });
  } catch (error) {
    console.error('POST /api/snowball error:', error);
    return NextResponse.json({ error: 'บันทึกสถิติศึกปาหิมะไม่สำเร็จ' }, { status: 500 });
  }
}
