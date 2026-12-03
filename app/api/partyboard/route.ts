import { NextResponse } from 'next/server';
import { assertActiveUserSession } from '@/lib/session_guard';
import {
  listPartyBoardLeaderboard,
  recordPartyBoardMatchStat,
} from '@/games/partyboard/server';

export async function GET() {
  try {
    const leaderboard = await listPartyBoardLeaderboard();
    return NextResponse.json(
      { leaderboard },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET /api/partyboard error:', error);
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

    const entry = await recordPartyBoardMatchStat({
      userId: uid,
      userName: typeof body?.userName === 'string' ? body.userName : undefined,
      userEmoji: typeof body?.userEmoji === 'string' ? body.userEmoji : undefined,
      won: Boolean(body?.won),
      turnsTaken: Number(body?.turnsTaken ?? 1),
      laddersClimbed: Number(body?.laddersClimbed ?? 0),
    });

    return NextResponse.json({ success: true, entry });
  } catch (error) {
    console.error('POST /api/partyboard error:', error);
    return NextResponse.json({ error: 'บันทึกสถิติไม่สำเร็จ' }, { status: 500 });
  }
}
