import { turso } from '@/lib/turso_client';
import {
  CONTRACT_BOARD_SLUG,
  computeContractBettingWindowState,
  type BetSide,
  type ContractBetView,
  type ContractBoardStatus,
  type ContractBoardView,
  type ContractVoteView,
  type VoteChoice,
} from '@/lib/contract_board';

export async function fetchContractBoard(
  slug: string = CONTRACT_BOARD_SLUG,
  viewerUserId: number | null = null
): Promise<ContractBoardView | null> {
  const cleanSlug = (slug || CONTRACT_BOARD_SLUG).trim() || CONTRACT_BOARD_SLUG;

  const [boardRes, betsRes, votesRes] = await Promise.all([
    turso.execute({
      sql: `
        SELECT b.*,
               u.id AS performer_user_id,
               u.avatar_emoji AS performer_emoji
        FROM contract_boards b
        LEFT JOIN users u ON LOWER(u.name) = LOWER(b.performer_name)
        WHERE b.slug = ?
        LIMIT 1
      `,
      args: [cleanSlug],
    }),
    turso.execute({
      sql: `
        SELECT cb.id, cb.user_id, cb.side, cb.amount, cb.payout_amount,
               u.name AS user_name, u.avatar_emoji AS user_emoji
        FROM contract_board_bets cb
        JOIN users u ON u.id = cb.user_id
        WHERE cb.board_slug = ?
        ORDER BY cb.updated_at DESC, cb.id DESC
      `,
      args: [cleanSlug],
    }),
    turso.execute({
      sql: `
        SELECT cv.id, cv.voter_id, cv.vote, cv.comment,
               u.name AS voter_name, u.avatar_emoji AS voter_emoji
        FROM contract_board_votes cv
        JOIN users u ON u.id = cv.voter_id
        WHERE cv.board_slug = ?
        ORDER BY cv.id ASC
      `,
      args: [cleanSlug],
    }),
  ]);

  if (boardRes.rows.length === 0) return null;

  const row = boardRes.rows[0];
  const status = String(row.status || 'active') as ContractBoardStatus;
  const bettingEndsAt = row.betting_ends_at ? String(row.betting_ends_at) : null;
  const winState = computeContractBettingWindowState(status, bettingEndsAt);

  const bets: ContractBetView[] = betsRes.rows.map((r) => ({
    id: Number(r.id),
    userId: Number(r.user_id),
    userName: String(r.user_name ?? 'ผู้เล่น'),
    userEmoji: String(r.user_emoji ?? '🎲'),
    side: (String(r.side) === 'fail' ? 'fail' : 'success') as BetSide,
    amount: Number(r.amount ?? 0),
    payoutAmount:
      r.payout_amount === null || r.payout_amount === undefined
        ? null
        : Number(r.payout_amount),
  }));

  let successBetPool = 0;
  let failBetPool = 0;
  const uniqueBettorIds = new Set<number>();
  for (const b of bets) {
    if (b.side === 'success') successBetPool += b.amount;
    else failBetPool += b.amount;
    uniqueBettorIds.add(b.userId);
  }

  const isRosterRevealed = status === 'completed' || status === 'failed';
  const safeViewerId =
    typeof viewerUserId === 'number' && Number.isFinite(viewerUserId) && viewerUserId > 0
      ? Math.floor(viewerUserId)
      : null;
  const myBets = safeViewerId ? bets.filter((b) => b.userId === safeViewerId) : [];
  const publicBets = isRosterRevealed ? bets : [];

  const votes: ContractVoteView[] = votesRes.rows.map((r) => ({
    id: Number(r.id),
    voterId: Number(r.voter_id),
    voterName: String(r.voter_name ?? 'เพื่อน'),
    voterEmoji: String(r.voter_emoji ?? '🗳️'),
    vote: (String(r.vote) === 'fail' ? 'fail' : 'pass') as VoteChoice,
    comment: String(r.comment ?? ''),
  }));

  const passVoteCount = votes.filter((v) => v.vote === 'pass').length;
  const failVoteCount = votes.filter((v) => v.vote === 'fail').length;

  return {
    slug: String(row.slug),
    title: String(row.title ?? ''),
    performerName: String(row.performer_name ?? 'trevorleader'),
    performerUserId:
      row.performer_user_id === null || row.performer_user_id === undefined
        ? null
        : Number(row.performer_user_id),
    performerEmoji: String(row.performer_emoji ?? '⚔️'),
    description: String(row.description ?? ''),
    imageUrl: String(row.image_url ?? '/images/weight_loss_contract.jpg'),
    startDate: String(row.start_date ?? ''),
    endDate: String(row.end_date ?? ''),
    status,
    bettingEndsAt,
    isBettingOpen: winState.isBettingOpen,
    isOpenEndedBetting: winState.isOpenEndedBetting,
    bettingMsRemaining: winState.bettingMsRemaining,
    proofText: String(row.proof_text ?? ''),
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
    resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
    resolvedBy:
      row.resolved_by === null || row.resolved_by === undefined
        ? null
        : Number(row.resolved_by),
    resolutionNote: String(row.resolution_note ?? ''),
    isRosterRevealed,
    bettorCount: uniqueBettorIds.size,
    bets: publicBets,
    myBets,
    successBetPool,
    failBetPool,
    totalBetPool: successBetPool + failBetPool,
    votes,
    passVoteCount,
    failVoteCount,
  };
}
