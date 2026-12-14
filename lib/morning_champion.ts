export const DAILY_CHECKIN_STEPS_PER_POINT = 1000;
export const MORNING_CHAMPION_GACHA_TICKETS = 1;

export interface SeasonStepSnapshotInput {
  userId: number;
  currentStepCount: number;
  stepsAddedSinceCutoff: number;
}

export interface MorningChampionsResult {
  maxStepsAt7Am: number;
  championUserIds: number[];
}

export interface DailyCheckinRewardResult {
  earned: number;
  gachaTicketsEarned: number;
  stepsAt7Am: number;
  isMorningChampion: boolean;
  championStepsAt7Am: number;
  coChampionCount: number;
}

/**
 * Reconstructs a participant's cumulative season step count at the 07:00 Bangkok
 * (00:00 UTC) daily reset boundary by subtracting net steps logged at or after the cutoff.
 */
export function computeStepsAt7Am(
  currentStepCount: number,
  stepsAddedSinceCutoff: number
): number {
  const cur = Number.isFinite(currentStepCount) ? Math.round(currentStepCount) : 0;
  const added = Number.isFinite(stepsAddedSinceCutoff)
    ? Math.round(stepsAddedSinceCutoff)
    : 0;
  return Math.max(0, cur - added);
}

/**
 * Converts cumulative steps at the 07:00 Bangkok cutoff into daily login points:
 * `Math.floor(stepsAt7Am / 1000)` with no minimum floor and no daily cap.
 */
export function computeDailyCheckinPointsFromSteps(stepsAt7Am: number): number {
  const safeSteps = Number.isFinite(stepsAt7Am) ? Math.max(0, Math.floor(stepsAt7Am)) : 0;
  return Math.floor(safeSteps / DAILY_CHECKIN_STEPS_PER_POINT);
}

/**
 * Reconstructs each participant's exact cumulative season step count at the 07:00 Bangkok
 * (00:00 UTC) daily reset boundary by subtracting net steps logged at or after the cutoff,
 * and returns all co-champions tied for the highest step count (> 0).
 */
export function computeMorningChampionsAt7Am(
  entries: readonly SeasonStepSnapshotInput[]
): MorningChampionsResult {
  const computed: Array<{ userId: number; stepsAt7Am: number }> = [];
  let maxStepsAt7Am = 0;

  for (const raw of entries) {
    const uid = Number(raw.userId);
    if (!Number.isFinite(uid) || uid <= 0) continue;
    const stepsAt7Am = computeStepsAt7Am(raw.currentStepCount, raw.stepsAddedSinceCutoff);
    computed.push({ userId: uid, stepsAt7Am });
    if (stepsAt7Am > maxStepsAt7Am) {
      maxStepsAt7Am = stepsAt7Am;
    }
  }

  if (maxStepsAt7Am <= 0) {
    return { maxStepsAt7Am: 0, championUserIds: [] };
  }

  const seen = new Set<number>();
  const championUserIds: number[] = [];
  for (const item of computed) {
    if (item.stepsAt7Am === maxStepsAt7Am && !seen.has(item.userId)) {
      seen.add(item.userId);
      championUserIds.push(item.userId);
    }
  }

  return { maxStepsAt7Am, championUserIds };
}

export function resolveDailyCheckinReward(
  userId: number,
  entries: readonly SeasonStepSnapshotInput[]
): DailyCheckinRewardResult {
  const targetUid = Number(userId);
  let userStepsAt7Am = 0;

  for (const raw of entries) {
    const uid = Number(raw.userId);
    if (!Number.isFinite(uid) || uid !== targetUid) continue;
    userStepsAt7Am = computeStepsAt7Am(raw.currentStepCount, raw.stepsAddedSinceCutoff);
    break;
  }

  const { maxStepsAt7Am, championUserIds } = computeMorningChampionsAt7Am(entries);
  const isMorningChampion = championUserIds.includes(targetUid);
  const earned = computeDailyCheckinPointsFromSteps(userStepsAt7Am);
  const gachaTicketsEarned = isMorningChampion ? MORNING_CHAMPION_GACHA_TICKETS : 0;

  return {
    earned,
    gachaTicketsEarned,
    stepsAt7Am: userStepsAt7Am,
    isMorningChampion,
    championStepsAt7Am: isMorningChampion ? maxStepsAt7Am : 0,
    coChampionCount: isMorningChampion ? championUserIds.length : 0,
  };
}
