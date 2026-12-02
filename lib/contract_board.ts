import {
  QUEST_MAX_STAKE,
  QUEST_MIN_STAKE,
  computeBetPayouts,
  validateStakeIncrement,
  type BetInput,
  type BetPayoutResult,
  type BetSide,
  type VoteChoice,
} from '@/lib/quest_board';

export const CONTRACT_BOARD_SLUG = 'weight_loss_contract_2569';
export const CONTRACT_MIN_STAKE = QUEST_MIN_STAKE;
export const CONTRACT_MAX_STAKE = QUEST_MAX_STAKE;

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
  bets: ContractBetView[];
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
  return validateStakeIncrement(existingSideAmount, addAmount);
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

export { computeBetPayouts, type BetInput, type BetPayoutResult, type BetSide, type VoteChoice };
