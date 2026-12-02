import { NextResponse } from 'next/server';
import { turso } from '@/lib/turso_client';
import {
  assertActiveUserSession,
  evaluateSessionMatch,
  extractRequestSessionToken,
} from '@/lib/session_guard';
import {
  CONTRACT_BOARD_SLUG,
  computeBetPayouts,
  computeContractBettingWindowState,
  isContractPerformerName,
  validateContractStakeIncrement,
  type BetSide,
  type ContractBoardStatus,
  type VoteChoice,
} from '@/lib/contract_board';
import { fetchContractBoard } from '@/lib/contract_board_db';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const slug = (url.searchParams.get('slug') || CONTRACT_BOARD_SLUG).trim() || CONTRACT_BOARD_SLUG;
    const rawViewerId = Number(url.searchParams.get('viewerId') ?? 0);
    let verifiedViewerId: number | null = null;
    if (Number.isFinite(rawViewerId) && rawViewerId > 0) {
      const candidateId = Math.floor(rawViewerId);
      const tokenRes = await turso.execute({
        sql: `SELECT active_session_token FROM users WHERE id = ? LIMIT 1`,
        args: [candidateId],
      });
      if (tokenRes.rows.length > 0) {
        const dbToken = String(tokenRes.rows[0].active_session_token ?? '');
        const reqToken = extractRequestSessionToken(req);
        const match = evaluateSessionMatch(dbToken, reqToken);
        if (match === 'valid' || match === 'needs_migration') {
          verifiedViewerId = candidateId;
        }
      }
    }
    const board = await fetchContractBoard(slug, verifiedViewerId);
    if (!board) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลบอร์ดสัญญานี้' }, { status: 404 });
    }
    return NextResponse.json({ board });
  } catch (err) {
    console.error('GET /api/contract-board error:', err);
    return NextResponse.json({ error: 'โหลดข้อมูลบอร์ดสัญญาไม่สำเร็จ' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = String(body.action ?? '').trim();
    const userId = Number(body.userId);
    const slug = String(body.slug ?? CONTRACT_BOARD_SLUG).trim() || CONTRACT_BOARD_SLUG;

    if (!Number.isFinite(userId) || userId <= 0) {
      return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' }, { status: 400 });
    }

    const kickResp = await assertActiveUserSession(req, userId);
    if (kickResp) return kickResp;

    const [boardRes, userRes] = await Promise.all([
      turso.execute({ sql: `SELECT * FROM contract_boards WHERE slug = ?`, args: [slug] }),
      turso.execute({ sql: `SELECT id, name, points FROM users WHERE id = ?`, args: [userId] }),
    ]);

    if (boardRes.rows.length === 0) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลบอร์ดสัญญานี้' }, { status: 404 });
    }
    if (userRes.rows.length === 0) {
      return NextResponse.json({ error: 'ไม่พบข้อมูลผู้เล่น' }, { status: 404 });
    }

    const row = boardRes.rows[0];
    const status = String(row.status || 'active') as ContractBoardStatus;
    const performerName = String(row.performer_name || 'trevorleader');
    const userName = String(userRes.rows[0].name ?? '');
    const isPerformer = isContractPerformerName(userName, performerName);
    const nowIso = new Date().toISOString();

    // -----------------------------------------------------------------------
    // 1. BET: Open-ended betting (allow betting BOTH sides if changing mind!)
    // -----------------------------------------------------------------------
    if (action === 'bet') {
      const bettingEndsAt = row.betting_ends_at ? String(row.betting_ends_at) : null;
      const winState = computeContractBettingWindowState(status, bettingEndsAt);
      if (!winState.isBettingOpen) {
        return NextResponse.json(
          { error: 'บอร์ดสัญญานี้ปิดรับเดิมพันแล้ว' },
          { status: 400 }
        );
      }

      const side: BetSide = body.side === 'fail' ? 'fail' : 'success';
      const addAmount = Math.floor(Number(body.amount ?? 0));

      if (isPerformer && side === 'fail') {
        return NextResponse.json(
          { error: `ผู้ทำเควส (${performerName}) สามารถวางเดิมพันได้เฉพาะฝั่ง "ทำสำเร็จ ✅" เท่านั้น!` },
          { status: 400 }
        );
      }

      const existingBetRes = await turso.execute({
        sql: `SELECT amount FROM contract_board_bets WHERE board_slug = ? AND user_id = ? AND side = ?`,
        args: [slug, userId, side],
      });
      const existingAmt = existingBetRes.rows.length > 0 ? Number(existingBetRes.rows[0].amount ?? 0) : 0;

      const check = validateContractStakeIncrement(existingAmt, addAmount);
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }

      const deductRes = await turso.execute({
        sql: `UPDATE users SET points = points - ? WHERE id = ? AND points >= ?`,
        args: [addAmount, userId, addAmount],
      });
      if ((deductRes.rowsAffected ?? 0) === 0) {
        return NextResponse.json(
          { error: `เหรียญ Gacha ไม่พอสำหรับวางเดิมพัน (ต้องการ ${addAmount} 💰)` },
          { status: 400 }
        );
      }

      await turso.execute({
        sql: `
          INSERT INTO contract_board_bets (board_slug, user_id, side, amount)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(board_slug, user_id, side) DO UPDATE SET
            amount = amount + excluded.amount,
            updated_at = CURRENT_TIMESTAMP
        `,
        args: [slug, userId, side, addAmount],
      });

      const [updatedUser, board] = await Promise.all([
        turso.execute({ sql: `SELECT points FROM users WHERE id = ?`, args: [userId] }),
        fetchContractBoard(slug, userId),
      ]);

      return NextResponse.json({
        message: `วางเดิมพันฝั่ง "${side === 'success' ? 'ทำสำเร็จ ✅' : 'ไม่สำเร็จ ❌'}" จำนวน ${addAmount} 💰 สำเร็จ!`,
        userPoints: Number(updatedUser.rows[0]?.points ?? 0),
        board,
      });
    }

    // -----------------------------------------------------------------------
    // 2. SUBMIT_PROOF: Performer (trevorleader) submits proof -> opens voting
    // -----------------------------------------------------------------------
    if (action === 'submit_proof') {
      if (status !== 'active' && status !== 'voting') {
        return NextResponse.json({ error: 'เควสสัญญานี้ปิดผลไปแล้ว' }, { status: 400 });
      }
      if (!isPerformer) {
        return NextResponse.json(
          { error: `เฉพาะผู้ทำเควส (${performerName}) เท่านั้นที่ส่งหลักฐานได้` },
          { status: 403 }
        );
      }
      const proofText = String(body.proofText ?? '').trim();
      if (proofText.length < 3) {
        return NextResponse.json({ error: 'กรุณากรอกสรุปหลักฐานหรือผลลัพธ์ที่ทำได้' }, { status: 400 });
      }

      await turso.execute({
        sql: `
          UPDATE contract_boards
          SET proof_text = ?,
              status = 'voting',
              submitted_at = COALESCE(submitted_at, ?)
          WHERE slug = ? AND status IN ('active', 'voting')
        `,
        args: [proofText.slice(0, 400), nowIso, slug],
      });

      const board = await fetchContractBoard(slug, userId);
      return NextResponse.json({
        message: 'ส่งหลักฐานเรียบร้อย! ปิดรับเดิมพันและเปิดให้เพื่อนในสนามโหวตตัดสินผลแล้ว ✅',
        board,
      });
    }

    // -----------------------------------------------------------------------
    // 3. VOTE: Non-performer arena friends vote pass / fail
    // -----------------------------------------------------------------------
    if (action === 'vote') {
      if (status !== 'voting') {
        return NextResponse.json({ error: 'เควสสัญญานี้ยังไม่ได้อยู่ในช่วงโหวตตัดสินผล' }, { status: 400 });
      }
      if (isPerformer) {
        return NextResponse.json({ error: 'ผู้ทำเควสไม่สามารถโหวตตัดสินตัวเองได้' }, { status: 403 });
      }

      const vote: VoteChoice = body.vote === 'fail' ? 'fail' : 'pass';
      const comment = String(body.comment ?? '').trim().slice(0, 200);

      await turso.execute({
        sql: `
          INSERT INTO contract_board_votes (board_slug, voter_id, vote, comment)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(board_slug, voter_id) DO UPDATE SET
            vote = excluded.vote,
            comment = excluded.comment
        `,
        args: [slug, userId, vote, comment],
      });

      const board = await fetchContractBoard(slug, userId);
      return NextResponse.json({
        message: `บันทึกโหวต "${vote === 'pass' ? 'ผ่าน ✅' : 'ไม่ผ่าน ❌'}" เรียบร้อย!`,
        board,
      });
    }

    // -----------------------------------------------------------------------
    // 4. RESOLVE: Finalize contract outcome & settle Gacha bet payouts atomically
    // -----------------------------------------------------------------------
    if (action === 'resolve') {
      if (status !== 'active' && status !== 'voting') {
        return NextResponse.json({ error: 'เควสสัญญานี้ถูกตัดสินและจ่ายรางวัลไปแล้ว' }, { status: 409 });
      }

      const outcome: 'completed' | 'failed' = body.outcome === 'completed' ? 'completed' : 'failed';
      const note = String(body.note ?? '').trim().slice(0, 240);

      const votesRes = await turso.execute({
        sql: `SELECT vote FROM contract_board_votes WHERE board_slug = ?`,
        args: [slug],
      });
      const passVotes = votesRes.rows.filter((r) => String(r.vote) === 'pass').length;
      const failVotes = votesRes.rows.filter((r) => String(r.vote) === 'fail').length;
      const totalVotes = passVotes + failVotes;

      let authorized = false;
      if (isPerformer && outcome === 'failed') {
        authorized = true;
      } else if (!isPerformer && status === 'voting' && totalVotes >= 1) {
        if (outcome === 'completed' && passVotes > failVotes) authorized = true;
        if (outcome === 'failed' && failVotes >= passVotes) authorized = true;
      }

      if (!authorized) {
        return NextResponse.json(
          {
            error: isPerformer
              ? 'ผู้ทำเควสไม่สามารถกดยืนยันผ่านเองได้ ต้องให้เพื่อนในสนามโหวตผ่านก่อน'
              : 'ต้องมีผลโหวตเสียงข้างมากจากเพื่อนในสนาม (ในช่วงโหวต) ก่อนปิดผลเควสสัญญา',
          },
          { status: 403 }
        );
      }

      // Atomic transition guard to prevent double-payout
      const lockRes = await turso.execute({
        sql: `
          UPDATE contract_boards
          SET status = ?,
              resolved_at = ?,
              resolved_by = ?,
              resolution_note = ?
          WHERE slug = ? AND status IN ('active', 'voting')
        `,
        args: [outcome, nowIso, userId, note, slug],
      });
      if ((lockRes.rowsAffected ?? 0) === 0) {
        return NextResponse.json({ error: 'เควสสัญญานี้ถูกปิดผลไปแล้ว' }, { status: 409 });
      }

      const succeeded = outcome === 'completed';
      const betsRes = await turso.execute({
        sql: `SELECT id, user_id, side, amount FROM contract_board_bets WHERE board_slug = ?`,
        args: [slug],
      });

      const betInputs = betsRes.rows.map((b) => ({
        userId: Number(b.user_id),
        side: (String(b.side) === 'fail' ? 'fail' : 'success') as BetSide,
        amount: Number(b.amount ?? 0),
      }));
      const betResults = computeBetPayouts(betInputs, succeeded ? 'success' : 'fail');

      const userCredits = new Map<number, number>();
      const settlementBatch: Array<{ sql: string; args: Array<number | string> }> = [];

      for (let i = 0; i < betsRes.rows.length; i++) {
        const bId = Number(betsRes.rows[i].id);
        const res = betResults[i];
        settlementBatch.push({
          sql: `UPDATE contract_board_bets SET payout_amount = ? WHERE id = ?`,
          args: [res.payout, bId],
        });
        if (res.payout > 0) {
          userCredits.set(res.userId, (userCredits.get(res.userId) ?? 0) + res.payout);
        }
      }

      for (const [uid, credit] of userCredits.entries()) {
        settlementBatch.push({
          sql: `UPDATE users SET points = points + ? WHERE id = ?`,
          args: [credit, uid],
        });
      }

      if (settlementBatch.length > 0) {
        await turso.batch(settlementBatch, 'write');
      }

      const [updatedUser, board] = await Promise.all([
        turso.execute({ sql: `SELECT points FROM users WHERE id = ?`, args: [userId] }),
        fetchContractBoard(slug, userId),
      ]);

      return NextResponse.json({
        message: succeeded
          ? `เควสสัญญาสำเร็จ! จ่ายผลเดิมพันฝั่ง "ทำสำเร็จ ✅" เรียบร้อยแล้ว! 🎉`
          : `สรุปผลเควสสัญญา: ไม่ผ่าน — จ่ายผลเดิมพันฝั่ง "ไม่สำเร็จ ❌" เรียบร้อยแล้ว`,
        userPoints: Number(updatedUser.rows[0]?.points ?? 0),
        payoutSummary: {
          outcome,
          totalUsersPaid: userCredits.size,
        },
        board,
      });
    }

    return NextResponse.json({ error: `ไม่รู้จักคำสั่ง action: ${action}` }, { status: 400 });
  } catch (err) {
    console.error('POST /api/contract-board error:', err);
    return NextResponse.json({ error: 'ดำเนินการไม่สำเร็จ กรุณาลองใหม่' }, { status: 500 });
  }
}
