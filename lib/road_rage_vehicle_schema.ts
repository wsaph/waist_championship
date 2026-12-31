import type { Client } from '@libsql/client';
import {
  DEFAULT_ROAD_RAGE_VEHICLE_STATE,
  ROAD_RAGE_DEFAULT_DRIVER_NAME,
  sanitizeRoadRageVehicleState,
  type RoadRageVehiclePuppetState,
} from '@/lib/road_rage_vehicle';

export const ROAD_RAGE_VEHICLE_STATE_TABLE_DDL = `
  CREATE TABLE IF NOT EXISTS road_rage_vehicle_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    speech_id INTEGER NOT NULL DEFAULT 0,
    speech_text TEXT NOT NULL DEFAULT '',
    speech_expires_at INTEGER NOT NULL DEFAULT 0,
    speak_aloud INTEGER NOT NULL DEFAULT 0,
    forced_action TEXT NOT NULL DEFAULT '',
    forced_action_until INTEGER NOT NULL DEFAULT 0,
    vehicle_model TEXT NOT NULL DEFAULT 'pickup_smoke',
    driver_name TEXT NOT NULL DEFAULT '${ROAD_RAGE_DEFAULT_DRIVER_NAME}',
    target_mode TEXT NOT NULL DEFAULT 'auto',
    target_user_id INTEGER DEFAULT NULL,
    drive_style TEXT NOT NULL DEFAULT 'patrol',
    schedule_override TEXT NOT NULL DEFAULT 'force_on',
    updated_at INTEGER NOT NULL DEFAULT 0
  )
`;

const ensuredClients = new WeakSet<Client>();

export async function ensureRoadRageVehicleSchema(client: Client): Promise<void> {
  if (ensuredClients.has(client)) return;
  await client.batch(
    [
      ROAD_RAGE_VEHICLE_STATE_TABLE_DDL,
      `INSERT OR IGNORE INTO road_rage_vehicle_state (id) VALUES (1)`,
    ],
    'write'
  );
  ensuredClients.add(client);
}

export async function readRoadRageVehicleState(
  client: Client
): Promise<RoadRageVehiclePuppetState> {
  await ensureRoadRageVehicleSchema(client);
  const res = await client.execute(
    `SELECT * FROM road_rage_vehicle_state WHERE id = 1 LIMIT 1`
  );
  if (res.rows.length === 0) {
    return { ...DEFAULT_ROAD_RAGE_VEHICLE_STATE };
  }
  const r = res.rows[0];
  return sanitizeRoadRageVehicleState({
    speechId: r.speech_id,
    speechText: r.speech_text,
    speechExpiresAt: r.speech_expires_at,
    speakAloud: Number(r.speak_aloud ?? 0) === 1,
    forcedAction: r.forced_action,
    forcedActionUntil: r.forced_action_until,
    vehicleModel: r.vehicle_model,
    driverName: r.driver_name,
    targetMode: r.target_mode,
    targetUserId: r.target_user_id,
    driveStyle: r.drive_style,
    scheduleOverride: r.schedule_override,
    updatedAt: r.updated_at,
  });
}

export async function writeRoadRageVehicleState(
  client: Client,
  nextState: RoadRageVehiclePuppetState
): Promise<RoadRageVehiclePuppetState> {
  await ensureRoadRageVehicleSchema(client);
  const clean = sanitizeRoadRageVehicleState(nextState);
  await client.execute({
    sql: `
      INSERT INTO road_rage_vehicle_state (
        id, speech_id, speech_text, speech_expires_at, speak_aloud,
        forced_action, forced_action_until, vehicle_model, driver_name,
        target_mode, target_user_id, drive_style, schedule_override, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        speech_id = excluded.speech_id,
        speech_text = excluded.speech_text,
        speech_expires_at = excluded.speech_expires_at,
        speak_aloud = excluded.speak_aloud,
        forced_action = excluded.forced_action,
        forced_action_until = excluded.forced_action_until,
        vehicle_model = excluded.vehicle_model,
        driver_name = excluded.driver_name,
        target_mode = excluded.target_mode,
        target_user_id = excluded.target_user_id,
        drive_style = excluded.drive_style,
        schedule_override = excluded.schedule_override,
        updated_at = excluded.updated_at
    `,
    args: [
      clean.speechId,
      clean.speechText,
      clean.speechExpiresAt,
      clean.speakAloud ? 1 : 0,
      clean.forcedAction,
      clean.forcedActionUntil,
      clean.vehicleModel,
      clean.driverName,
      clean.targetMode,
      clean.targetUserId,
      clean.driveStyle,
      clean.scheduleOverride,
      clean.updatedAt,
    ],
  });
  return clean;
}
