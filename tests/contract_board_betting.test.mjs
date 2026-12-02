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
  CONTRACT_MAX_STAKE,
  CONTRACT_MIN_STAKE,
  computeBetPayouts,
  computeContractBettingWindowState,
  computeSeesawTiltDeg,
  formatCountdownTh,
  getContractNoticeDailySeenKey,
  getContractNoticeMuteKey,
  isContractPerformerName,
  shouldAutoShowContractBoardNotice,
  simulateContractBetPayout,
  simulateContractBetPayoutFromPools,
  validateContractStakeIncrement,
} = await import('@/lib/contract_board');
const { GET, POST } = await import('@/app/api/contract-board/route');

function makeGetReq(query = '', sessionToken = '') {
  const headers = {};
  if (sessionToken) headers['x-session-token'] = sessionToken;
  return new Request(`http://localhost/api/contract-board${query}`, {
    method: 'GET',
    headers,
  });
}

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

  // Pool-only simulation matches full roster simulation (needed while roster is secret)
  const simFromPools = simulateContractBetPayoutFromPools({
    successBetPool: 100,
    failBetPool: 400,
    myExistingSideAmount: 100,
    side: 'success',
    addAmount: 100,
    userId: 1,
  });
  assert.deepEqual(simFromPools, sim);

  // Pool-only 2x minimum guarantee when losing pool is empty
  const simMinGuarantee = simulateContractBetPayoutFromPools({
    successBetPool: 100,
    failBetPool: 0,
    myExistingSideAmount: 0,
    side: 'success',
    addAmount: 50,
    userId: 3,
  });
  assert.ok(simMinGuarantee);
  assert.equal(simMinGuarantee.stake, 50);
  assert.equal(simMinGuarantee.payout, 100);
  assert.equal(simMinGuarantee.usedMinGuarantee, true);

  // Seesaw tilt calculation: negative tilts left (success) down, positive tilts right (fail) down
  assert.deepEqual(computeSeesawTiltDeg(0, 0), {
    tiltDeg: 0,
    netDiff: 0,
    heavierSide: 'even',
  });
  assert.deepEqual(computeSeesawTiltDeg(250, 250), {
    tiltDeg: 0,
    netDiff: 0,
    heavierSide: 'even',
  });
  const leftHeavy = computeSeesawTiltDeg(300, 100, 16);
  assert.equal(leftHeavy.heavierSide, 'success');
  assert.equal(leftHeavy.netDiff, 200);
  assert.equal(leftHeavy.tiltDeg, -8);
  const rightHeavy = computeSeesawTiltDeg(200, 600, 16);
  assert.equal(rightHeavy.heavierSide, 'fail');
  assert.equal(rightHeavy.netDiff, -400);
  assert.equal(rightHeavy.tiltDeg, 8);

  // Daily post-login notice gating & per-user/per-day storage keys
  assert.equal(
    getContractNoticeDailySeenKey(7, '2026-12-02'),
    `waist_contract_notice_seen_${CONTRACT_BOARD_SLUG}_7_2026-12-02`
  );
  assert.equal(
    getContractNoticeMuteKey(7),
    `waist_contract_notice_muted_${CONTRACT_BOARD_SLUG}_7`
  );
  assert.equal(
    shouldAutoShowContractBoardNotice({
      status: 'active',
      isBettingOpen: true,
      seenToday: false,
      mutedForever: false,
    }),
    true
  );
  assert.equal(
    shouldAutoShowContractBoardNotice({
      status: 'voting',
      isBettingOpen: false,
      seenToday: false,
      mutedForever: false,
    }),
    true
  );
  assert.equal(
    shouldAutoShowContractBoardNotice({
      status: 'active',
      isBettingOpen: true,
      seenToday: true,
      mutedForever: false,
    }),
    false
  );
  assert.equal(
    shouldAutoShowContractBoardNotice({
      status: 'active',
      isBettingOpen: true,
      seenToday: false,
      mutedForever: true,
    }),
    false
  );
  assert.equal(
    shouldAutoShowContractBoardNotice({
      status: 'completed',
      isBettingOpen: false,
      seenToday: false,
      mutedForever: false,
    }),
    false
  );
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

  // 1. GET returns seeded special contract board with open-ended betting and secret roster
  const getRes = await GET(makeGetReq(`?slug=${CONTRACT_BOARD_SLUG}`));
  assert.equal(getRes.status, 200);
  const getData = await getRes.json();
  assert.equal(getData.board.slug, CONTRACT_BOARD_SLUG);
  assert.equal(getData.board.performerName, 'trevorleader');
  assert.equal(getData.board.performerUserId, trevorId);
  assert.equal(getData.board.isBettingOpen, true);
  assert.equal(getData.board.isOpenEndedBetting, true);
  assert.equal(getData.board.isRosterRevealed, false);
  assert.equal(getData.board.bettorCount, 0);
  assert.deepEqual(getData.board.bets, []);
  assert.deepEqual(getData.board.myBets, []);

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
  assert.equal(a2Data.board.isRosterRevealed, false);
  assert.equal(a2Data.board.bettorCount, 1);
  assert.equal(a2Data.board.bets.length, 0);
  assert.equal(a2Data.board.myBets.length, 2);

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
  assert.equal(tsData.board.isRosterRevealed, false);
  assert.equal(tsData.board.bettorCount, 2);
  assert.equal(tsData.board.bets.length, 0);
  assert.equal(tsData.board.myBets.length, 1);
  assert.equal(tsData.board.myBets[0].userId, trevorId);

  // 5. Bob bets 400 on 'fail' -> total successPool = 200 (Alice 100, Trevor 100), failPool = 600 (Alice 200, Bob 400)
  const bobFail = await POST(
    makePostReq({ action: 'bet', userId: bobId, side: 'fail', amount: 400 }, 'tok-bob')
  );
  assert.equal(bobFail.status, 200);
  const bfData = await bobFail.json();
  assert.equal(bfData.board.bettorCount, 3);
  assert.equal(bfData.board.bets.length, 0);
  assert.equal(bfData.board.myBets.length, 1);
  assert.equal(bfData.board.myBets[0].userId, bobId);

  // 5b. Privacy guard: unauthenticated or mismatched-token GET cannot snoop Alice's bets,
  // while aggregate pools + bettorCount remain public for the seesaw graphic.
  const anonGetRes = await GET(makeGetReq(`?slug=${CONTRACT_BOARD_SLUG}&viewerId=${aliceId}`));
  assert.equal(anonGetRes.status, 200);
  const anonGetData = await anonGetRes.json();
  assert.equal(anonGetData.board.isRosterRevealed, false);
  assert.equal(anonGetData.board.successBetPool, 200);
  assert.equal(anonGetData.board.failBetPool, 600);
  assert.equal(anonGetData.board.bettorCount, 3);
  assert.deepEqual(anonGetData.board.bets, []);
  assert.deepEqual(anonGetData.board.myBets, []);

  const spoofGetRes = await GET(makeGetReq(`?slug=${CONTRACT_BOARD_SLUG}&viewerId=${aliceId}`, 'tok-bob'));
  assert.equal(spoofGetRes.status, 200);
  const spoofGetData = await spoofGetRes.json();
  assert.deepEqual(spoofGetData.board.bets, []);
  assert.deepEqual(spoofGetData.board.myBets, []);

  const aliceAuthGetRes = await GET(makeGetReq(`?slug=${CONTRACT_BOARD_SLUG}&viewerId=${aliceId}`, 'tok-alice'));
  assert.equal(aliceAuthGetRes.status, 200);
  const aliceAuthGetData = await aliceAuthGetRes.json();
  assert.equal(aliceAuthGetData.board.isRosterRevealed, false);
  assert.deepEqual(aliceAuthGetData.board.bets, []);
  assert.equal(aliceAuthGetData.board.myBets.length, 2);
  assert.ok(aliceAuthGetData.board.myBets.every((b) => b.userId === aliceId));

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
  assert.equal(tpData.board.isRosterRevealed, false);
  assert.deepEqual(tpData.board.bets, []);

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

  // 8. Friends vote pass -> Alice finalizes as 'completed' and roster is REVEALED to everyone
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
  assert.equal(resData.board.isRosterRevealed, true);
  assert.equal(resData.board.bets.length, 4);

  const revealedGetRes = await GET(makeGetReq(`?slug=${CONTRACT_BOARD_SLUG}`));
  assert.equal(revealedGetRes.status, 200);
  const revealedGetData = await revealedGetRes.json();
  assert.equal(revealedGetData.board.isRosterRevealed, true);
  assert.equal(revealedGetData.board.bets.length, 4);
  const byUserSide = new Map(revealedGetData.board.bets.map((b) => [`${b.userId}:${b.side}`, b]));
  assert.equal(byUserSide.get(`${aliceId}:success`)?.payoutAmount, 400);
  assert.equal(byUserSide.get(`${aliceId}:fail`)?.payoutAmount, 0);
  assert.equal(byUserSide.get(`${trevorId}:success`)?.payoutAmount, 400);
  assert.equal(byUserSide.get(`${bobId}:fail`)?.payoutAmount, 0);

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

test('Shared contract betting helpers: computeBetPayouts, validateContractStakeIncrement, and formatCountdownTh', () => {
  // Pro-rata share beats 2x guarantee
  const bigPool = computeBetPayouts(
    [
      { userId: 1, side: 'success', amount: 100 },
      { userId: 2, side: 'success', amount: 300 },
      { userId: 3, side: 'fail', amount: 1000 },
    ],
    'success'
  );
  assert.equal(bigPool[0].payout, 350);
  assert.equal(bigPool[0].usedMinGuarantee, false);
  assert.equal(bigPool[1].payout, 1050);
  assert.equal(bigPool[1].usedMinGuarantee, false);
  assert.equal(bigPool[2].payout, 0);

  // Small/empty losing pool -> 2x guarantee applies
  const noLosers = computeBetPayouts([{ userId: 1, side: 'success', amount: 150 }], 'success');
  assert.equal(noLosers[0].payout, 300);
  assert.equal(noLosers[0].usedMinGuarantee, true);

  // Min 10 / max 500 stake bounds per user per side
  assert.equal(validateContractStakeIncrement(0, CONTRACT_MIN_STAKE - 1).ok, false);
  assert.equal(validateContractStakeIncrement(0, CONTRACT_MIN_STAKE).ok, true);
  assert.equal(validateContractStakeIncrement(0, CONTRACT_MAX_STAKE).ok, true);
  assert.equal(validateContractStakeIncrement(0, CONTRACT_MAX_STAKE + 1).ok, false);
  assert.equal(validateContractStakeIncrement(450, 50).ok, true);
  assert.equal(validateContractStakeIncrement(450, 51).ok, false);
  assert.equal(validateContractStakeIncrement(0, -10).ok, false);

  // Countdown formatting
  assert.equal(formatCountdownTh(0), 'ปิดรับเดิมพันแล้ว');
  assert.match(formatCountdownTh(2 * 86_400_000 + 3 * 3_600_000), /2 วัน 3 ชม\./);
  assert.match(formatCountdownTh(4 * 3_600_000 + 15 * 60_000), /4 ชม\. 15 นาที/);
});
