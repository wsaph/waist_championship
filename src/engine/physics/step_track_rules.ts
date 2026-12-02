export interface StepTrackCandidate {
  id: number;
  progressPct?: number;
  stepCount?: number;
  stepTarget?: number;
}

/**
 * Selects ONLY the Top `maxLanes` (default 7) competitors who are still actively chasing the finish line (< 100%),
 * while separating players who have already reached >= 100% into `finishers` so the next ranks (#8, #9, ...) promote onto the track!
 */
export function selectTopActiveStepChasers<T extends StepTrackCandidate>(
  rankedCompetitors: readonly T[],
  maxLanes = 7
): {
  activeChasers: T[];
  finishers: T[];
} {
  const activeChasers: T[] = [];
  const finishers: T[] = [];

  for (const c of rankedCompetitors) {
    const pct = Number(c.progressPct ?? 0);
    const hitTargetBySteps =
      typeof c.stepTarget === 'number' &&
      c.stepTarget > 0 &&
      typeof c.stepCount === 'number' &&
      c.stepCount >= c.stepTarget;

    if (pct >= 100 || hitTargetBySteps) {
      finishers.push(c);
    } else if (activeChasers.length < Math.max(1, maxLanes)) {
      activeChasers.push(c);
    }
  }

  return { activeChasers, finishers };
}
