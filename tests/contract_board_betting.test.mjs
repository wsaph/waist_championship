process.env.TURSO_DATABASE_URL = ':memory:';
delete process.env.TURSO_AUTH_TOKEN;

import './_ts_alias_loader.mjs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') {
      return nextResolve('next/server.js', context);
    }
    return nextResolve(specifier, context);
  },
});

const { turso } = await import('@/lib/turso_client');
const {
  CONTRACT_BOARD_SLUG,
  computeContractBettingWindowState,
  isContractPerformerName,
  simulateContractBetPayout,
} = await import('@/lib/contract_board');
const { GET, POST } = await import('@/app/api/contract-board/route');

function makePostReq(body, sessionToken = '') {
  const headers = { 'Content-Type': 'application/json' };
  if (sessionToken) headers['x-session-token'] = sessionToken;
  return new Request('http://localhost/api/contract-board', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

test('Pure contract board helpers handle open-ended betting, case-insensitive performer, and two-sided payout simulation', () => {
  assert.equal(isContractPerformerName('TrevorLeader', 'trevorleader'), true);
  assert.equal(isContractPerformerName('alice', 'trevorleader'), false);

  const openEnded = computeContractBettingWindowState('active', null);
  assert.equal(openEnded.isBettingOpen, true);
  assert.equal(openEnded.isOpenEndedBetting, true);
  assert.equal(openEnded.bettingMsRemaining, null);

  const votingClosed = computeContractBettingWindowState('voting', null);
  assert.equal(votingClosed.isBettingOpen, false);

  // Two-sided bettor + pro-rata losing pool & 2x minimum guarantee
  const sim = simulateContractBetPayout(
    [
      { userId: 1, side: 'success', amount: 100 },
      { userId: 1, side: 'fail', amount: 100 },
      { userId: 2, side: 'fail', amount: 300 },
    ],
    1,
    'success',
    100
  );
  // Winning pool = 200 (all user 1), losing pool = 400 -> 200 + 400 = 600 (> 2x=400)
  assert.ok(sim);
  assert.equal(sim.stake, 200);
  assert.equal(sim.payout, 600);
  assert.equal(sim.usedMinGuarantee, false);
});

test('End-to-end /api/contract-board: open-ended betting, two-sided hedging, performer rules, voting, and atomic settlement', async () => {
  // Seed users: trevorleader (performer), Alice (bets both sides!), Bob (bets fail)
  await turso.execute({
    sql: `INSERT INTO users (name, avatar_emoji, points, active_session_token) VALUES (?, '⚔️', 1000, 'tok-trevor')`,
    args: ['trevorleader'],
  });
  await turso.execute({
    sql: `INSERT INTO users (name, avatar_emoji, points, active_session_token) VALUES (?, '🐰', 1000, 'tok-alice')`,
    args: ['Alice'],
  });
  await turso.execute({
    sql: `INSERT INTO users (name, avatar_emoji, points, active_session_token) VALUES (?, '🐻', 1000, 'tok-bob')`,
    args: ['Bob'],
  });

  const usersRes = await turso.execute(`SELECT id, name FROM users ORDER BY id ASC`);
  const byName = new Map(usersRes.rows.map((r) => [String(r.name), Number(r.id)]));
  const trevorId = byName.get('trevorleader');
  const aliceId = byName.get('Alice');
  const bobId = byName.get('Bob');

  // 1. GET returns seeded special contract board with open-ended betting
  const getRes = await GET(new Request(`http://localhost/api/contract-board?slug=${CONTRACT_BOARD_SLUG}`));
  assert.equal(getRes.status, 200);
  const getData = await getRes.json();
  assert.equal(getData.board.slug, CONTRACT_BOARD_SLUG);
  assert.equal(getData.board.performerName, 'trevorleader');
  assert.equal(getData.board.performerUserId, trevorId);
  assert.equal(getData.board.isBettingOpen, true);
  assert.equal(getData.board.isOpenEndedBetting, true);

  // 2. Session Guard rejects stale token
  const kickRes = await POST(
    makePostReq({ action: 'bet', userId: aliceId, side: 'success', amount: 50 }, 'wrong-token')
  );
  assert.equal(kickRes.status, 401);

  // 3. Alice bets 100 on 'success', then changes mind and ALSO bets 200 on 'fail' (two-sided allowed!)
  const aliceBet1 = await POST(
    makePostReq({ action: 'bet', userId: aliceId, side: 'success', amount: 100 }, 'tok-alice')
  );
  assert.equal(aliceBet1.status, 200);
  const a1Data = await aliceBet1.json();
  assert.equal(a1Data.userPoints, 900);

  const aliceBet2 = await POST(
    makePostReq({ action: 'bet', userId: aliceId, side: 'fail', amount: 200 }, 'tok-alice')
  );
  assert.equal(aliceBet2.status, 200);
  const a2Data = await aliceBet2.json();
  assert.equal(a2Data.userPoints, 700);
  assert.equal(a2Data.board.successBetPool, 100);
  assert.equal(a2Data.board.failBetPool, 200);
  assert.equal(a2Data.board.bets.length, 2);

  // 4. trevorleader CANNOT bet 'fail', CAN bet 'success'
  const trevorFail = await POST(
    makePostReq({ action: 'bet', userId: trevorId, side: 'fail', amount: 50 }, 'tok-trevor')
  );
  assert.equal(trevorFail.status, 400);

  const trevorSuccess = await POST(
    makePostReq({ action: 'bet', userId: trevorId, side: 'success', amount: 100 }, 'tok-trevor')
  );
  assert.equal(trevorSuccess.status, 200);
  const tsData = await trevorSuccess.json();
  assert.equal(tsData.userPoints, 900);

  // 5. Bob bets 400 on 'fail' -> total successPool = 200 (Alice 100, Trevor 100), failPool = 600 (Alice 200, Bob 400)
  const bobFail = await POST(
    makePostReq({ action: 'bet', userId: bobId, side: 'fail', amount: 400 }, 'tok-bob')
  );
  assert.equal(bobFail.status, 200);

  // 6. Non-performer cannot submit proof; trevorleader submits proof -> status moves to 'voting' & betting closes
  const aliceProof = await POST(
    makePostReq({ action: 'submit_proof', userId: aliceId, proofText: 'ปลอมหลักฐาน' }, 'tok-alice')
  );
  assert.equal(aliceProof.status, 403);

  const trevorProof = await POST(
    makePostReq(
      { action: 'submit_proof', userId: trevorId, proofText: 'ลดครบ 10 กก. และรักษาน้ำหนักครบ 2 เดือนแล้ว!' },
      'tok-trevor'
    )
  );
  assert.equal(trevorProof.status, 200);
  const tpData = await trevorProof.json();
  assert.equal(tpData.board.status, 'voting');
  assert.equal(tpData.board.isBettingOpen, false);

  // Betting is closed during voting
  const lateBet = await POST(
    makePostReq({ action: 'bet', userId: bobId, side: 'success', amount: 50 }, 'tok-bob')
  );
  assert.equal(lateBet.status, 400);

  // 7. trevorleader cannot vote or self-confirm pass
  const trevorVote = await POST(
    makePostReq({ action: 'vote', userId: trevorId, vote: 'pass' }, 'tok-trevor')
  );
  assert.equal(trevorVote.status, 403);

  const trevorSelfResolve = await POST(
    makePostReq({ action: 'resolve', userId: trevorId, outcome: 'completed' }, 'tok-trevor')
  );
  assert.equal(trevorSelfResolve.status, 403);

  // 8. Friends vote pass -> Alice finalizes as 'completed'
  const aliceVote = await POST(
    makePostReq({ action: 'vote', userId: aliceId, vote: 'pass', comment: 'ชั่งต่อหน้าพยานแล้ว!' }, 'tok-alice')
  );
  assert.equal(aliceVote.status, 200);

  const resolveRes = await POST(
    makePostReq({ action: 'resolve', userId: aliceId, outcome: 'completed', note: 'ผ่านฉลุย!' }, 'tok-alice')
  );
  assert.equal(resolveRes.status, 200);
  const resData = await resolveRes.json();
  assert.equal(resData.board.status, 'completed');

  // Verify exact Quest payouts:
  // Winning pool (success) = 200 (Alice 100, Trevor 100); Losing pool (fail) = 600 (Alice 200, Bob 400)
  // Alice success bet: 100 + floor(100/200 * 600) = 100 + 300 = 400 (her fail bet of 200 gets 0)
  // Trevor success bet: 100 + floor(100/200 * 600) = 100 + 300 = 400
  // Bob fail bet: 0
  const finalUsers = await turso.execute(`SELECT id, points FROM users`);
  const pts = new Map(finalUsers.rows.map((r) => [Number(r.id), Number(r.points)]));
  assert.equal(pts.get(aliceId), 700 + 400); // 1100
  assert.equal(pts.get(trevorId), 900 + 400); // 1300
  assert.equal(pts.get(bobId), 600); // 600

  // 9. Double-resolve is blocked atomically with 409
  const doubleResolve = await POST(
    makePostReq({ action: 'resolve', userId: aliceId, outcome: 'completed' }, 'tok-alice')
  );
  assert.equal(doubleResolve.status, 409);
});
