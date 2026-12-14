import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_CHECKIN_STEPS_PER_POINT,
  MORNING_CHAMPION_GACHA_TICKETS,
  computeDailyCheckinPointsFromSteps,
  computeMorningChampionsAt7Am,
  computeStepsAt7Am,
  resolveDailyCheckinReward,
} from '../lib/morning_champion.ts';

test('awards 0 GP when a player has 0 or < 1,000 steps at 07:00 AM (no minimum floor)', () => {
  assert.equal(DAILY_CHECKIN_STEPS_PER_POINT, 1000);
  assert.equal(MORNING_CHAMPION_GACHA_TICKETS, 1);
  const entries = [
    { userId: 1, currentStepCount: 0, stepsAddedSinceCutoff: 0 },
    { userId: 2, currentStepCount: 999, stepsAddedSinceCutoff: 0 },
  ];
  const champ = computeMorningChampionsAt7Am(entries);
  assert.equal(champ.maxStepsAt7Am, 999);
  assert.deepEqual(champ.championUserIds, [2]);

  const r1 = resolveDailyCheckinReward(1, entries);
  assert.equal(r1.earned, 0);
  assert.equal(r1.gachaTicketsEarned, 0);
  assert.equal(r1.stepsAt7Am, 0);
  assert.equal(r1.isMorningChampion, false);

  const r2 = resolveDailyCheckinReward(2, entries);
  assert.equal(r2.earned, 0);
  assert.equal(r2.gachaTicketsEarned, 1);
  assert.equal(r2.stepsAt7Am, 999);
  assert.equal(r2.isMorningChampion, true);

  // User without a season_entries row also gets 0 GP and 0 tickets safely
  const rMissing = resolveDailyCheckinReward(999, entries);
  assert.equal(rMissing.earned, 0);
  assert.equal(rMissing.gachaTicketsEarned, 0);
  assert.equal(rMissing.stepsAt7Am, 0);
  assert.equal(rMissing.isMorningChampion, false);

  // When everyone has 0 steps at 07:00 AM, nobody receives a champion gacha ticket
  const allZero = [
    { userId: 1, currentStepCount: 0, stepsAddedSinceCutoff: 0 },
    { userId: 2, currentStepCount: 500, stepsAddedSinceCutoff: 500 },
  ];
  assert.equal(resolveDailyCheckinReward(1, allZero).gachaTicketsEarned, 0);
  assert.equal(resolveDailyCheckinReward(2, allZero).gachaTicketsEarned, 0);
});

test('awards floor(stepsAt7Am / 1000) to every player with no daily cap and subtracts post-07:00 steps', () => {
  // At 07:00 AM:
  // User 1 had 50,999 steps -> floor(50999 / 1000) = 50 GP (leader at 07:00 AM)
  // User 2 had 48,500 steps at 07:00 AM, then synced +6,000 steps at 08:00 AM (now 54,500) -> 48 GP
  // User 3 had 300,000 steps? Put User 4 with 312,999 in separate assertion; here User 3 has 30,000 -> 30 GP
  const entries = [
    { userId: 1, currentStepCount: 50999, stepsAddedSinceCutoff: 0 },
    { userId: 2, currentStepCount: 54500, stepsAddedSinceCutoff: 6000 },
    { userId: 3, currentStepCount: 32000, stepsAddedSinceCutoff: 2000 },
  ];

  const r1 = resolveDailyCheckinReward(1, entries);
  assert.equal(r1.earned, 50);
  assert.equal(r1.gachaTicketsEarned, 1);
  assert.equal(r1.stepsAt7Am, 50999);
  assert.equal(r1.isMorningChampion, true);
  assert.equal(r1.championStepsAt7Am, 50999);
  assert.equal(r1.coChampionCount, 1);

  // User 2 overtook after 07:00 AM -> still uses 07:00 AM snapshot (48,500 -> 48 GP, 0 tickets)
  const r2 = resolveDailyCheckinReward(2, entries);
  assert.equal(r2.earned, 48);
  assert.equal(r2.gachaTicketsEarned, 0);
  assert.equal(r2.stepsAt7Am, 48500);
  assert.equal(r2.isMorningChampion, false);

  const r3 = resolveDailyCheckinReward(3, entries);
  assert.equal(r3.earned, 30);
  assert.equal(r3.gachaTicketsEarned, 0);
  assert.equal(r3.stepsAt7Am, 30000);
  assert.equal(r3.isMorningChampion, false);
});

test('supports uncapped high step totals and exact floor division boundaries', () => {
  assert.equal(computeDailyCheckinPointsFromSteps(-500), 0);
  assert.equal(computeDailyCheckinPointsFromSteps(0), 0);
  assert.equal(computeDailyCheckinPointsFromSteps(999), 0);
  assert.equal(computeDailyCheckinPointsFromSteps(1000), 1);
  assert.equal(computeDailyCheckinPointsFromSteps(1999), 1);
  assert.equal(computeDailyCheckinPointsFromSteps(300000), 300);
  assert.equal(computeDailyCheckinPointsFromSteps(350999), 350);

  const entries = [
    { userId: 1, currentStepCount: 312999, stepsAddedSinceCutoff: 0 },
  ];
  const r1 = resolveDailyCheckinReward(1, entries);
  assert.equal(r1.earned, 312);
  assert.equal(r1.stepsAt7Am, 312999);
  assert.equal(r1.isMorningChampion, true);
});

test('reconstructs 07:00 AM steps accurately even when a manual set correction reduced steps today', () => {
  // At 07:00 AM: User 1 had 60,000 steps. At 09:00 AM they corrected total steps down by -2,000 to 58,000.
  assert.equal(computeStepsAt7Am(58000, -2000), 60000);
  const entries = [
    { userId: 1, currentStepCount: 58000, stepsAddedSinceCutoff: -2000 },
    { userId: 2, currentStepCount: 59000, stepsAddedSinceCutoff: 0 },
  ];
  const r1 = resolveDailyCheckinReward(1, entries);
  assert.equal(r1.earned, 60);
  assert.equal(r1.stepsAt7Am, 60000);
  assert.equal(r1.isMorningChampion, true);
  assert.equal(r1.championStepsAt7Am, 60000);

  const r2 = resolveDailyCheckinReward(2, entries);
  assert.equal(r2.earned, 59);
  assert.equal(r2.stepsAt7Am, 59000);
  assert.equal(r2.isMorningChampion, false);
});

test('awards matching floor(steps/1000) to all co-champions tied for highest steps at 07:00 AM', () => {
  const entries = [
    { userId: 10, currentStepCount: 42500, stepsAddedSinceCutoff: 2000 }, // 40,500 at 7 AM -> 40 GP
    { userId: 20, currentStepCount: 40500, stepsAddedSinceCutoff: 0 }, // 40,500 at 7 AM -> 40 GP
    { userId: 30, currentStepCount: 39999, stepsAddedSinceCutoff: 0 }, // 39,999 at 7 AM -> 39 GP
  ];

  const r10 = resolveDailyCheckinReward(10, entries);
  const r20 = resolveDailyCheckinReward(20, entries);
  const r30 = resolveDailyCheckinReward(30, entries);

  assert.equal(r10.earned, 40);
  assert.equal(r10.gachaTicketsEarned, 1);
  assert.equal(r10.stepsAt7Am, 40500);
  assert.equal(r10.isMorningChampion, true);
  assert.equal(r10.coChampionCount, 2);

  assert.equal(r20.earned, 40);
  assert.equal(r20.gachaTicketsEarned, 1);
  assert.equal(r20.stepsAt7Am, 40500);
  assert.equal(r20.isMorningChampion, true);
  assert.equal(r20.coChampionCount, 2);

  assert.equal(r30.earned, 39);
  assert.equal(r30.gachaTicketsEarned, 0);
  assert.equal(r30.stepsAt7Am, 39999);
  assert.equal(r30.isMorningChampion, false);
});
