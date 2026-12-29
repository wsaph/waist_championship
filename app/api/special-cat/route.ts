import { NextResponse } from 'next/server';
import { turso } from '@/lib/turso_client';
import {
  SPECIAL_CAT_PINNED_SPEECH_MS,
  computeSpecialCatChatDurationSec,
  getSpecialCatForcedActionDurationMs,
  isValidSpecialCatForcedAction,
  sanitizeSpecialCatPuppetState,
  type SpecialCatForcedAction,
  type SpecialCatSabotageMode,
  type SpecialCatScheduleOverride,
  type SpecialCatTargetMode,
} from '@/lib/special_phatze_cat';
import { readSpecialCatState, writeSpecialCatState } from '@/lib/special_phatze_cat_schema';

export async function GET() {
  try {
    const state = await readSpecialCatState(turso);
    return NextResponse.json(
      { ok: true, state, serverNowMs: Date.now() },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET /api/special-cat error:', error);
    return NextResponse.json(
      { ok: false, error: 'โหลดสถานะแมวพิเศษไม่สำเร็จ' },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, { status: 400 });
    }

    const current = await readSpecialCatState(turso);
    const now = Date.now();

    let nextSpeechId = current.speechId;
    let nextSpeechText = current.speechText;
    let nextSpeechExpiresAt = current.speechExpiresAt;
    let nextSpeakAloud = current.speakAloud;

    if (typeof body.speechText === 'string') {
      const trimmed = body.speechText.trim().slice(0, 140);
      if (trimmed.length > 0) {
        const isPinned = Boolean(body.pinSpeech);
        let durationMs: number;
        if (isPinned) {
          durationMs = SPECIAL_CAT_PINNED_SPEECH_MS;
        } else {
          const hasExplicitDuration =
            body.durationSec !== undefined && body.durationSec !== null && body.durationSec !== '';
          const requestedSec = hasExplicitDuration
            ? Number(body.durationSec)
            : computeSpecialCatChatDurationSec(trimmed);
          const durationSec = Math.max(
            2,
            Math.min(30, Math.round(Number.isFinite(requestedSec) ? requestedSec : 4))
          );
          durationMs = durationSec * 1000;
        }
        nextSpeechId = Math.max(current.speechId + 1, now);
        nextSpeechText = trimmed;
        nextSpeechExpiresAt = now + durationMs;
        nextSpeakAloud = Boolean(body.speakAloud);
      } else if (body.clearSpeech) {
        nextSpeechText = '';
        nextSpeechExpiresAt = 0;
      }
    } else if (body.clearSpeech) {
      nextSpeechText = '';
      nextSpeechExpiresAt = 0;
    }

    let nextForcedAction: SpecialCatForcedAction = current.forcedAction;
    let nextForcedActionUntil = current.forcedActionUntil;
    if (typeof body.forcedAction === 'string') {
      const act = body.forcedAction.trim();
      if (isValidSpecialCatForcedAction(act)) {
        nextForcedAction = act;
        nextForcedActionUntil = now + getSpecialCatForcedActionDurationMs(act);
      } else if (act === '') {
        nextForcedAction = '';
        nextForcedActionUntil = 0;
      }
    }

    let nextTargetMode: SpecialCatTargetMode = current.targetMode;
    let nextTargetUserId: number | null = current.targetUserId;
    if (typeof body.targetMode === 'string') {
      if (
        body.targetMode === 'auto' ||
        body.targetMode === 'rank1' ||
        body.targetMode === 'user'
      ) {
        nextTargetMode = body.targetMode;
      }
    }
    if ('targetUserId' in body) {
      const uid = Number(body.targetUserId);
      nextTargetUserId = Number.isFinite(uid) && uid > 0 ? Math.floor(uid) : null;
    }

    let nextScheduleOverride: SpecialCatScheduleOverride = current.scheduleOverride;
    if (typeof body.scheduleOverride === 'string') {
      if (
        body.scheduleOverride === 'schedule' ||
        body.scheduleOverride === 'force_on' ||
        body.scheduleOverride === 'force_off'
      ) {
        nextScheduleOverride = body.scheduleOverride;
      }
    }

    let nextSabotageMode: SpecialCatSabotageMode = current.sabotageMode;
    if (typeof body.sabotageMode === 'string') {
      if (
        body.sabotageMode === 'playful' ||
        body.sabotageMode === 'strict' ||
        body.sabotageMode === 'off'
      ) {
        nextSabotageMode = body.sabotageMode;
      }
    }

    let nextCoinScatterEnabled = current.coinScatterEnabled;
    if (typeof body.coinScatterEnabled === 'boolean') {
      nextCoinScatterEnabled = body.coinScatterEnabled;
    }

    const saved = await writeSpecialCatState(
      turso,
      sanitizeSpecialCatPuppetState({
        speechId: nextSpeechId,
        speechText: nextSpeechText,
        speechExpiresAt: nextSpeechExpiresAt,
        speakAloud: nextSpeakAloud,
        forcedAction: nextForcedAction,
        forcedActionUntil: nextForcedActionUntil,
        targetMode: nextTargetMode,
        targetUserId: nextTargetUserId,
        scheduleOverride: nextScheduleOverride,
        sabotageMode: nextSabotageMode,
        coinScatterEnabled: nextCoinScatterEnabled,
        updatedAt: now,
      })
    );

    return NextResponse.json(
      { ok: true, state: saved, serverNowMs: now },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('POST /api/special-cat error:', error);
    return NextResponse.json(
      { ok: false, error: 'บันทึกคำสั่งแมวพิเศษไม่สำเร็จ' },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}
