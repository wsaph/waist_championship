export const CONTRACT_BOARD_SLUG = 'weight_loss_contract_2569';
export const CONTRACT_MIN_STAKE = 10;
export const CONTRACT_MAX_STAKE = 500;

export type BetSide = 'success' | 'fail';
export type VoteChoice = 'pass' | 'fail';

export interface BetInput {
  userId: number;
  side: BetSide;
  amount: number;
}

export interface BetPayoutResult {
  userId: number;
  side: BetSide;
  stake: number;
  proRataShare: number;
  payout: number;
  usedMinGuarantee: boolean;
}

/**
 * Betting payout calculation:
 * - Winning side gets: own stake + pro-rata share of losing pool
 * - Guaranteed minimum for winners: 2x their own stake
 * - Losing side gets: 0
 */
export function computeBetPayouts(
  bets: BetInput[],
  winningSide: BetSide
): BetPayoutResult[] {
  const totalWinningPool = bets
    .filter((b) => b.side === winningSide && b.amount > 0)
    .reduce((sum, b) => sum + b.amount, 0);
  const totalLosingPool = bets
    .filter((b) => b.side !== winningSide && b.amount > 0)
    .reduce((sum, b) => sum + b.amount, 0);

  return bets.map((b) => {
    const stake = Math.max(0, Math.floor(b.amount));
    if (b.side !== winningSide || stake <= 0) {
      return {
        userId: b.userId,
        side: b.side,
        stake,
        proRataShare: 0,
        payout: 0,
        usedMinGuarantee: false,
      };
    }

    const proRataShare =
      totalWinningPool > 0
        ? Math.floor((stake / totalWinningPool) * totalLosingPool)
        : 0;
    const naturalPayout = stake + proRataShare;
    const minGuarantee = stake * 2;
    const payout = Math.max(naturalPayout, minGuarantee);

    return {
      userId: b.userId,
      side: b.side,
      stake,
      proRataShare,
      payout,
      usedMinGuarantee: naturalPayout < minGuarantee,
    };
  });
}

export function formatCountdownTh(ms: number): string {
  if (ms <= 0) return 'ปิดรับเดิมพันแล้ว';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days} วัน ${hours} ชม.`;
  if (hours > 0) return `${hours} ชม. ${mins} นาที`;
  return `${Math.max(1, mins)} นาที`;
}

export type ContractBoardStatus = 'active' | 'voting' | 'completed' | 'failed';

export interface ContractBetView {
  id: number;
  userId: number;
  userName: string;
  userEmoji: string;
  side: BetSide;
  amount: number;
  payoutAmount: number | null;
}

export interface ContractVoteView {
  id: number;
  voterId: number;
  voterName: string;
  voterEmoji: string;
  vote: VoteChoice;
  comment: string;
}

export interface ContractBoardView {
  slug: string;
  title: string;
  performerName: string;
  performerUserId: number | null;
  performerEmoji: string;
  description: string;
  imageUrl: string;
  startDate: string;
  endDate: string;
  status: ContractBoardStatus;
  bettingEndsAt: string | null;
  isBettingOpen: boolean;
  isOpenEndedBetting: boolean;
  bettingMsRemaining: number | null;
  proofText: string;
  submittedAt: string | null;
  resolvedAt: string | null;
  resolvedBy: number | null;
  resolutionNote: string;
  /** True only after the contract is resolved (`completed` or `failed`) — roster stays secret before then. */
  isRosterRevealed: boolean;
  /** Distinct number of bettors (anonymous count while active/voting). */
  bettorCount: number;
  /** Full public bettor roster — empty until `isRosterRevealed === true`. */
  bets: ContractBetView[];
  /** Viewer's own bets only (private while active/voting). */
  myBets: ContractBetView[];
  successBetPool: number;
  failBetPool: number;
  totalBetPool: number;
  votes: ContractVoteView[];
  passVoteCount: number;
  failVoteCount: number;
}

export function isContractPerformerName(
  userName: string | null | undefined,
  performerName: string | null | undefined
): boolean {
  const a = String(userName ?? '').trim().toLowerCase();
  const b = String(performerName ?? '').trim().toLowerCase();
  return Boolean(a && b && a === b);
}

export function getContractNoticeDailySeenKey(
  userId: number,
  dayKey: string,
  slug: string = CONTRACT_BOARD_SLUG
): string {
  return `waist_contract_notice_seen_${slug}_${userId}_${dayKey}`;
}

export function getContractNoticeMuteKey(
  userId: number,
  slug: string = CONTRACT_BOARD_SLUG
): string {
  return `waist_contract_notice_muted_${slug}_${userId}`;
}

/**
 * Determines whether the Special Contract Board should auto-open as the player's
 * daily post-login Event Notice (once per Bangkok 07:00 day per user, only while
 * betting or voting is active, and respecting the user's opt-out mute flag).
 */
export function shouldAutoShowContractBoardNotice(params: {
  status: ContractBoardStatus;
  isBettingOpen: boolean;
  seenToday: boolean;
  mutedForever: boolean;
}): boolean {
  if (params.mutedForever || params.seenToday) return false;
  if (params.status === 'voting') return true;
  if (params.status === 'active' && params.isBettingOpen) return true;
  return false;
}

/**
 * Special Contract Board betting window:
 * - While status is `'active'` and `bettingEndsAt` is null: ALWAYS OPEN (`isOpenEndedBetting = true`)
 * - While status is `'active'` and `bettingEndsAt` is set: open until `bettingEndsAt`
 * - Once status transitions to `'voting'`, `'completed'`, or `'failed'`: closed
 */
export function computeContractBettingWindowState(
  status: ContractBoardStatus,
  bettingEndsAt: string | null,
  nowMs: number = Date.now()
): {
  isBettingOpen: boolean;
  isOpenEndedBetting: boolean;
  bettingMsRemaining: number | null;
} {
  if (status !== 'active') {
    return {
      isBettingOpen: false,
      isOpenEndedBetting: false,
      bettingMsRemaining: 0,
    };
  }
  if (!bettingEndsAt || !bettingEndsAt.trim()) {
    return {
      isBettingOpen: true,
      isOpenEndedBetting: true,
      bettingMsRemaining: null,
    };
  }
  const endMs = Date.parse(bettingEndsAt);
  if (!Number.isFinite(endMs) || endMs <= nowMs) {
    return {
      isBettingOpen: false,
      isOpenEndedBetting: false,
      bettingMsRemaining: 0,
    };
  }
  return {
    isBettingOpen: true,
    isOpenEndedBetting: false,
    bettingMsRemaining: endMs - nowMs,
  };
}

/**
 * Validates stake increment for a single `(user, side)` on the special contract board.
 * Allows betting on BOTH sides (e.g., if a player changes their mind), with 10–500 coins per side.
 */
export function validateContractStakeIncrement(
  existingSideAmount: number,
  addAmount: number
): { ok: true; nextTotal: number } | { ok: false; error: string } {
  const add = Math.floor(addAmount);
  if (!Number.isFinite(add) || add <= 0) {
    return { ok: false, error: 'กรุณาระบุจำนวนเหรียญ Gacha ที่มากกว่า 0' };
  }
  const existing = Math.max(0, Math.floor(existingSideAmount));
  const nextTotal = existing + add;
  if (existing === 0 && add < CONTRACT_MIN_STAKE) {
    return {
      ok: false,
      error: `ลงขั้นต่ำ ${CONTRACT_MIN_STAKE} 💰 ต่อเควส`,
    };
  }
  if (nextTotal > CONTRACT_MAX_STAKE) {
    const remaining = Math.max(0, CONTRACT_MAX_STAKE - existing);
    return {
      ok: false,
      error: `จำกัดสูงสุด ${CONTRACT_MAX_STAKE} 💰 ต่อคน/เควส (ลงเพิ่มได้อีก ${remaining} 💰)`,
    };
  }
  return { ok: true, nextTotal };
}

/**
 * Simulates the payout for a player adding `addAmount` onto `side`, supporting two-sided bets
 * using the exact Quest Board `computeBetPayouts` rule (pro-rata losing pool + 2x min guarantee).
 */
export function simulateContractBetPayout(
  existingBets: ReadonlyArray<BetInput>,
  userId: number,
  side: BetSide,
  addAmount: number
): BetPayoutResult | null {
  const add = Math.floor(addAmount);
  if (!Number.isFinite(add) || add <= 0) return null;

  let merged = false;
  const simulated: BetInput[] = existingBets.map((b) => {
    if (b.userId === userId && b.side === side) {
      merged = true;
      return { ...b, amount: b.amount + add };
    }
    return { ...b };
  });
  if (!merged) {
    simulated.push({ userId, side, amount: add });
  }

  const results = computeBetPayouts(simulated, side);
  return results.find((r) => r.userId === userId && r.side === side) ?? null;
}

/**
 * Simulates payout using ONLY aggregate pool totals + viewer's own existing stake on `side`,
 * so payout preview stays 100% accurate even while other players' individual bets are hidden.
 */
export function simulateContractBetPayoutFromPools(params: {
  successBetPool: number;
  failBetPool: number;
  myExistingSideAmount: number;
  side: BetSide;
  addAmount: number;
  userId?: number;
}): BetPayoutResult | null {
  const add = Math.floor(params.addAmount);
  if (!Number.isFinite(add) || add <= 0) return null;
  const existing = Math.max(0, Math.floor(params.myExistingSideAmount));
  const nextStake = existing + add;
  const nextWinningPool =
    Math.max(0, Math.floor(params.side === 'success' ? params.successBetPool : params.failBetPool)) +
    add;
  const losingPool = Math.max(
    0,
    Math.floor(params.side === 'success' ? params.failBetPool : params.successBetPool)
  );
  const proRataShare =
    nextWinningPool > 0 ? Math.floor((nextStake / nextWinningPool) * losingPool) : 0;
  const naturalPayout = nextStake + proRataShare;
  const minGuarantee = nextStake * 2;
  const payout = Math.max(naturalPayout, minGuarantee);
  return {
    userId: params.userId ?? 0,
    side: params.side,
    stake: nextStake,
    proRataShare,
    payout,
    usedMinGuarantee: naturalPayout < minGuarantee,
  };
}

/**
 * Computes seesaw beam tilt angle in degrees based on net balance of both betting sides:
 * - Left = `success` (negative deg tilts left side DOWN when `success > fail`)
 * - Right = `fail` (positive deg tilts right side DOWN when `fail > success`)
 * - Balanced or empty = `0` deg
 */
export function computeSeesawTiltDeg(
  successBetPool: number,
  failBetPool: number,
  maxTiltDeg = 16
): { tiltDeg: number; netDiff: number; heavierSide: 'success' | 'fail' | 'even' } {
  const s = Math.max(0, Math.floor(successBetPool));
  const f = Math.max(0, Math.floor(failBetPool));
  const total = s + f;
  const netDiff = s - f;
  if (total <= 0 || netDiff === 0) {
    return { tiltDeg: 0, netDiff: 0, heavierSide: 'even' };
  }
  const ratio = (f - s) / total; // -1 (all success -> left down) .. +1 (all fail -> right down)
  const tiltDeg = Number((ratio * maxTiltDeg).toFixed(2));
  return {
    tiltDeg,
    netDiff,
    heavierSide: netDiff > 0 ? 'success' : 'fail',
  };
}
