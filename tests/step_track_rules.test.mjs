import test from 'node:test';
import assert from 'node:assert/strict';

const { selectTopActiveStepChasers } = await import('../src/engine/physics/step_track_rules.ts');

test('Top 7 Active Chasers rule excludes >=100% finishers and promotes next ranks onto the 7-lane track', () => {
  const ranked = [
    { id: 101, progressPct: 112, stepCount: 336000, stepTarget: 300000 },
    { id: 102, progressPct: 100, stepCount: 300000, stepTarget: 300000 },
    { id: 103, progressPct: 88, stepCount: 264000, stepTarget: 300000 },
    { id: 104, progressPct: 75, stepCount: 225000, stepTarget: 300000 },
    { id: 105, progressPct: 72, stepCount: 216000, stepTarget: 300000 },
    { id: 106, progressPct: 64, stepCount: 192000, stepTarget: 300000 },
    { id: 107, progressPct: 58, stepCount: 174000, stepTarget: 300000 },
    { id: 108, progressPct: 51, stepCount: 153000, stepTarget: 300000 },
    { id: 109, progressPct: 44, stepCount: 132000, stepTarget: 300000 },
    { id: 110, progressPct: 39, stepCount: 117000, stepTarget: 300000 },
  ];

  const { activeChasers, finishers } = selectTopActiveStepChasers(ranked);
  assert.deepEqual(
    finishers.map((f) => f.id),
    [101, 102]
  );
  assert.deepEqual(
    activeChasers.map((c) => c.id),
    [103, 104, 105, 106, 107, 108, 109]
  );
});
