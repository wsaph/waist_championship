import { NextResponse } from 'next/server';
import { TYCOON_FEATURE_ENABLED } from '@/lib/tycoon_config';
import {
  TycoonActionError,
  buyOrUpgradeCurrentTile,
  claimStepDiceForUser,
  executeSkyPortalWarp,
  getTycoonWorldSnapshot,
  payIslandBail,
  performTycoonDiceRoll,
  resolveMiniGameArenaDuel,
  useTycoonHeldCard,
} from '@/lib/tycoon_db';
import type { TycoonCardId } from '@/engine/physics/tycoon_rules';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!TYCOON_FEATURE_ENABLED) {
    return NextResponse.json({ error: 'ฟีเจอร์เกมเศรษฐีปิดปรับปรุงชั่วคราว' }, { status: 404 });
  }
  try {
    const snapshot = await getTycoonWorldSnapshot();
    return NextResponse.json({ success: true, ...snapshot });
  } catch (err) {
    console.error('GET /api/tycoon error:', err);
    return NextResponse.json({ error: 'โหลดข้อมูลกระดานเกมเศรษฐีไม่สำเร็จ' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!TYCOON_FEATURE_ENABLED) {
    return NextResponse.json({ error: 'ฟีเจอร์เกมเศรษฐีปิดปรับปรุงชั่วคราว' }, { status: 404 });
  }
  try {
    const body = await req.json();
    const action = String(body.action || '').trim();
    const userId = Number(body.userId || 0);

    if (!userId || userId <= 0) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบตัวละครก่อนเล่นเกมเศรษฐี' }, { status: 401 });
    }

    if (action === 'claim_step_dice') {
      const res = await claimStepDiceForUser(userId);
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'roll_dice' || action === 'test_roll') {
      const res = await performTycoonDiceRoll({
        userId,
        chargePower: typeof body.chargePower === 'number' ? body.chargePower : 0.5,
        isTestRoll: action === 'test_roll',
        adminPin: typeof body.adminPin === 'string' ? body.adminPin : undefined,
        forcedTotal: typeof body.forcedTotal === 'number' ? body.forcedTotal : undefined,
      });
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'buy_or_upgrade') {
      const res = await buyOrUpgradeCurrentTile(userId);
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'pay_bail') {
      const res = await payIslandBail(userId);
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'sky_warp') {
      const targetTileIndex = Number(body.targetTileIndex ?? -1);
      const res = await executeSkyPortalWarp(userId, targetTileIndex);
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'play_minigame') {
      const sport = body.sportKind === 'volleyball' ? 'volleyball' : 'penalty';
      const res = await resolveMiniGameArenaDuel(userId, sport);
      return NextResponse.json({ success: true, ...res });
    }

    if (action === 'use_card') {
      const cardId = String(body.cardId || '') as TycoonCardId;
      const targetTileIndex =
        typeof body.targetTileIndex === 'number' ? body.targetTileIndex : undefined;
      const res = await useTycoonHeldCard({ userId, cardId, targetTileIndex });
      return NextResponse.json({ success: true, ...res });
    }

    return NextResponse.json({ error: 'ไม่รู้จักคำสั่ง action นี้' }, { status: 400 });
  } catch (err) {
    if (err instanceof TycoonActionError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/tycoon error:', err);
    return NextResponse.json({ error: 'ดำเนินการบนกระดานไม่สำเร็จ' }, { status: 500 });
  }
}
