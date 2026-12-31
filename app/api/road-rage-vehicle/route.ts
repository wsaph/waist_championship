import { NextResponse } from 'next/server';
import { turso } from '@/lib/turso_client';
import {
  ROAD_RAGE_DEFAULT_DRIVER_NAME,
  ROAD_RAGE_PINNED_SPEECH_MS,
  computeRoadRageChatDurationSec,
  getRoadRageForcedActionDurationMs,
  isValidRoadRageForcedAction,
  isValidRoadRageVehicleModel,
  sanitizeRoadRageVehicleState,
  type RoadRageDriveStyle,
  type RoadRageForcedAction,
  type RoadRageScheduleOverride,
  type RoadRageTargetMode,
  type RoadRageVehicleModelId,
} from '@/lib/road_rage_vehicle';
import {
  readRoadRageVehicleState,
  writeRoadRageVehicleState,
} from '@/lib/road_rage_vehicle_schema';

export async function GET() {
  try {
    const state = await readRoadRageVehicleState(turso);
    return NextResponse.json(
      { ok: true, state, serverNowMs: Date.now() },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('GET /api/road-rage-vehicle error:', error);
    return NextResponse.json(
      { ok: false, error: 'โหลดสถานะรถซิ่งหัวร้อนไม่สำเร็จ' },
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

    const current = await readRoadRageVehicleState(turso);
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
          durationMs = ROAD_RAGE_PINNED_SPEECH_MS;
        } else {
          const hasExplicitDuration =
            body.durationSec !== undefined &&
            body.durationSec !== null &&
            body.durationSec !== '';
          const requestedSec = hasExplicitDuration
            ? Number(body.durationSec)
            : computeRoadRageChatDurationSec(trimmed);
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

    let nextForcedAction: RoadRageForcedAction = current.forcedAction;
    let nextForcedActionUntil = current.forcedActionUntil;
    if (typeof body.forcedAction === 'string') {
      const act = body.forcedAction.trim();
      if (isValidRoadRageForcedAction(act)) {
        nextForcedAction = act;
        nextForcedActionUntil = now + getRoadRageForcedActionDurationMs(act);
      } else if (act === '') {
        nextForcedAction = '';
        nextForcedActionUntil = 0;
      }
    }

    let nextVehicleModel: RoadRageVehicleModelId = current.vehicleModel;
    if (typeof body.vehicleModel === 'string') {
      const modelId = body.vehicleModel.trim();
      if (isValidRoadRageVehicleModel(modelId)) {
        nextVehicleModel = modelId;
      }
    }

    let nextDriverName = current.driverName;
    if (typeof body.driverName === 'string') {
      const trimmedName = body.driverName.trim().slice(0, 32);
      nextDriverName = trimmedName || ROAD_RAGE_DEFAULT_DRIVER_NAME;
    }

    let nextTargetMode: RoadRageTargetMode = current.targetMode;
    let nextTargetUserId: number | null = current.targetUserId;
    if (typeof body.targetMode === 'string') {
      if (
        body.targetMode === 'auto' ||
        body.targetMode === 'rank1' ||
        body.targetMode === 'user' ||
        body.targetMode === 'roam'
      ) {
        nextTargetMode = body.targetMode;
      }
    }
    if ('targetUserId' in body) {
      const uid = Number(body.targetUserId);
      nextTargetUserId = Number.isFinite(uid) && uid > 0 ? Math.floor(uid) : null;
    }

    let nextDriveStyle: RoadRageDriveStyle = current.driveStyle;
    if (typeof body.driveStyle === 'string') {
      if (
        body.driveStyle === 'patrol' ||
        body.driveStyle === 'tailgate' ||
        body.driveStyle === 'park_ambush'
      ) {
        nextDriveStyle = body.driveStyle;
      }
    }

    let nextScheduleOverride: RoadRageScheduleOverride = current.scheduleOverride;
    if (typeof body.scheduleOverride === 'string') {
      if (body.scheduleOverride === 'force_on' || body.scheduleOverride === 'force_off') {
        nextScheduleOverride = body.scheduleOverride;
      }
    }

    const saved = await writeRoadRageVehicleState(
      turso,
      sanitizeRoadRageVehicleState({
        speechId: nextSpeechId,
        speechText: nextSpeechText,
        speechExpiresAt: nextSpeechExpiresAt,
        speakAloud: nextSpeakAloud,
        forcedAction: nextForcedAction,
        forcedActionUntil: nextForcedActionUntil,
        vehicleModel: nextVehicleModel,
        driverName: nextDriverName,
        targetMode: nextTargetMode,
        targetUserId: nextTargetUserId,
        driveStyle: nextDriveStyle,
        scheduleOverride: nextScheduleOverride,
        updatedAt: now,
      })
    );

    return NextResponse.json(
      { ok: true, state: saved, serverNowMs: now },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error) {
    console.error('POST /api/road-rage-vehicle error:', error);
    return NextResponse.json(
      { ok: false, error: 'บันทึกคำสั่งรถซิ่งหัวร้อนไม่สำเร็จ' },
      { status: 500, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}
