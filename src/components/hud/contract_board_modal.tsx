'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { sessionFetch } from '@/lib/client_session';
import {
  CONTRACT_BOARD_SLUG,
  CONTRACT_MAX_STAKE,
  CONTRACT_MIN_STAKE,
  computeSeesawTiltDeg,
  formatCountdownTh,
  isContractPerformerName,
  simulateContractBetPayoutFromPools,
  type BetSide,
  type ContractBoardView,
} from '@/lib/contract_board';
import { CoinText, GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';

export interface ContractBoardModalUser {
  id: number;
  name: string;
  emoji: string;
  points: number;
}

export interface ContractBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: ContractBoardModalUser | null;
  initialBoard?: ContractBoardView | null;
  isDailyNotice?: boolean;
  isMutedForever?: boolean;
  onToggleMuteForever?: (muted: boolean) => void;
  syncVersion?: number;
  onPointsUpdated?: (nextPoints: number) => void;
  onBroadcastSync?: () => void;
  onShowToast?: (icon: string, title: string, desc?: string) => void;
}

const ZOOM_STEPS = [1, 1.4, 1.85, 2.35] as const;
const QUICK_STAKE_PRESETS = [10, 50, 100, 250, 500] as const;

export function ContractBoardModal({
  isOpen,
  onClose,
  currentUser,
  initialBoard = null,
  isDailyNotice = false,
  isMutedForever = false,
  onToggleMuteForever,
  syncVersion = 0,
  onPointsUpdated,
  onBroadcastSync,
  onShowToast,
}: ContractBoardModalProps) {
  const [zoomIndex, setZoomIndex] = useState<number>(0);
  const [mobileTab, setMobileTab] = useState<'contract' | 'bet'>('contract');
  const [board, setBoard] = useState<ContractBoardView | null>(initialBoard);
  const [loading, setLoading] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [betSide, setBetSide] = useState<BetSide>('success');
  const [betAmt, setBetAmt] = useState<string>('50');
  const [proofText, setProofText] = useState<string>('');
  const [voteComment, setVoteComment] = useState<string>('');

  useEffect(() => {
    if (initialBoard) {
      setBoard(initialBoard);
    }
  }, [initialBoard]);

  const fetchBoard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ slug: CONTRACT_BOARD_SLUG });
      if (currentUser && currentUser.id > 0) {
        qs.set('viewerId', String(currentUser.id));
      }
      const res = await sessionFetch(`/api/contract-board?${qs.toString()}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.board) {
          setBoard(data.board as ContractBoardView);
        }
      }
    } catch {
      // ignore transient network error
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (!isOpen) {
      setZoomIndex(0);
      setErrorMsg('');
      return;
    }
    void fetchBoard();
  }, [isOpen, syncVersion, fetchBoard]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        if (e.key === '+' || e.key === '=') {
          setZoomIndex((idx) => Math.min(ZOOM_STEPS.length - 1, idx + 1));
        } else if (e.key === '-') {
          setZoomIndex((idx) => Math.max(0, idx - 1));
        } else if (e.key === '0') {
          setZoomIndex(0);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const isMePerformer = Boolean(
    currentUser && board && isContractPerformerName(currentUser.name, board.performerName)
  );
  const effectiveBetSide: BetSide = isMePerformer ? 'success' : betSide;

  const mySuccessBet = useMemo(
    () =>
      currentUser && board
        ? (board.myBets ?? board.bets).find(
            (b) => b.userId === currentUser.id && b.side === 'success'
          ) ?? null
        : null,
    [board, currentUser]
  );
  const myFailBet = useMemo(
    () =>
      currentUser && board
        ? (board.myBets ?? board.bets).find(
            (b) => b.userId === currentUser.id && b.side === 'fail'
          ) ?? null
        : null,
    [board, currentUser]
  );
  const myExistingOnSelectedSide = effectiveBetSide === 'success' ? mySuccessBet : myFailBet;
  const remainingOnSelectedSide = Math.max(
    0,
    CONTRACT_MAX_STAKE - (myExistingOnSelectedSide?.amount ?? 0)
  );

  const previewStake = Math.floor(Number(betAmt) || 0);
  const simResult = useMemo(() => {
    if (!board || !currentUser || previewStake <= 0) return null;
    return simulateContractBetPayoutFromPools({
      successBetPool: board.successBetPool,
      failBetPool: board.failBetPool,
      myExistingSideAmount: myExistingOnSelectedSide?.amount ?? 0,
      side: effectiveBetSide,
      addAmount: previewStake,
      userId: currentUser.id,
    });
  }, [board, currentUser, myExistingOnSelectedSide, effectiveBetSide, previewStake]);

  const myVote = useMemo(
    () =>
      currentUser && board
        ? board.votes.find((v) => v.voterId === currentUser.id) ?? null
        : null,
    [board, currentUser]
  );

  const runAction = async (payload: Record<string, unknown>) => {
    if (!currentUser) {
      setErrorMsg('กรุณาเข้าสู่ระบบก่อนวางเดิมพันหรือทำรายการ');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await sessionFetch('/api/contract-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: board?.slug || CONTRACT_BOARD_SLUG,
          userId: currentUser.id,
          ...payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'ทำรายการไม่สำเร็จ');
        return;
      }
      if (data.board) {
        setBoard(data.board as ContractBoardView);
      }
      if (typeof data.userPoints === 'number') {
        onPointsUpdated?.(data.userPoints);
      }
      onBroadcastSync?.();
      if (data.message) {
        onShowToast?.('📋', 'อัปเดตบอร์ดสัญญา!', String(data.message));
      }
      if (payload.action === 'submit_proof') {
        setProofText('');
      }
      if (payload.action === 'vote') {
        setVoteComment('');
      }
    } catch {
      setErrorMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  const zoom = ZOOM_STEPS[zoomIndex] ?? 1;
  const isZoomed = zoom > 1;
  const successPool = board?.successBetPool ?? 0;
  const failPool = board?.failBetPool ?? 0;
  const totalPool = board?.totalBetPool ?? 0;
  const { tiltDeg, netDiff, heavierSide } = computeSeesawTiltDeg(successPool, failPool, 15);
  const leftCoinStacks =
    successPool <= 0 ? 0 : Math.min(5, Math.max(1, Math.ceil((successPool / Math.max(1, totalPool)) * 5)));
  const rightCoinStacks =
    failPool <= 0 ? 0 : Math.min(5, Math.max(1, Math.ceil((failPool / Math.max(1, totalPool)) * 5)));
  const totalVotes = (board?.passVoteCount ?? 0) + (board?.failVoteCount ?? 0);
  const canFriendResolvePass = Boolean(
    board &&
      currentUser &&
      !isMePerformer &&
      board.status === 'voting' &&
      totalVotes >= 1 &&
      board.passVoteCount > board.failVoteCount
  );
  const canFriendResolveFail = Boolean(
    board &&
      currentUser &&
      !isMePerformer &&
      board.status === 'voting' &&
      totalVotes >= 1 &&
      board.failVoteCount >= board.passVoteCount
  );

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="บอร์ดประกาศ สัญญาตกลงให้รางวัลในการลดน้ำหนัก"
    >
      <div
        className="relative w-full max-w-6xl max-h-[94vh] flex flex-col rounded-2xl border-3 border-amber-300 bg-[#1e1b18] shadow-[0_24px_70px_rgba(0,0,0,0.75)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Wooden Bulletin Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 sm:px-5 py-2.5 sm:py-3 bg-gradient-to-r from-[#5c3317] via-[#7c4821] to-[#5c3317] border-b-2 border-amber-300/60 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg sm:text-xl shrink-0">📋</span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {isDailyNotice && (
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-300 text-amber-950 text-[10px] font-black border border-amber-800">
                    📢 ประกาศประจำวัน
                  </span>
                )}
                <h2 className="font-[family-name:var(--font-kanit)] font-extrabold text-sm sm:text-base text-amber-100 truncate">
                  บอร์ดสัญญาพิเศษ • {board?.title || 'สัญญาตกลงให้รางวัลในการลดน้ำหนัก'}
                </h2>
              </div>
              <p className="text-[10.5px] sm:text-xs text-amber-200/85 truncate">
                ⚔️ ผู้รับเควส: <strong className="text-yellow-300">{board?.performerName || 'trevorleader'}</strong>
                {' • '}
                {board?.isBettingOpen
                  ? board.isOpenEndedBetting
                    ? '🎲 เปิดรับเดิมพันตลอดเวลา (แทงได้ทั้ง 2 ฝั่งเผื่อเปลี่ยนใจ!)'
                    : `🎲 เปิดรับเดิมพัน (เหลือ ${formatCountdownTh(board.bettingMsRemaining ?? 0)})`
                  : board?.status === 'voting'
                    ? '🗳️ กำลังโหวตตัดสินผล'
                    : board?.status === 'completed'
                      ? '🏆 เควสสำเร็จแล้ว!'
                      : board?.status === 'failed'
                        ? '❌ เควสไม่ผ่าน'
                        : 'กำลังโหลด...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setZoomIndex((idx) => Math.max(0, idx - 1))}
              disabled={zoomIndex === 0}
              className="hidden sm:flex w-8 h-8 rounded-lg bg-slate-900/75 hover:bg-slate-800 disabled:opacity-40 text-amber-100 border border-amber-300/40 items-center justify-center cursor-pointer"
              title="ซูมออก (-)"
              aria-label="ซูมออก"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoomIndex(0)}
              className="hidden sm:flex px-2 h-8 rounded-lg bg-slate-900/75 hover:bg-slate-800 text-amber-100 border border-amber-300/40 text-xs font-extrabold tabular-nums items-center gap-1 cursor-pointer"
              title="รีเซ็ตขนาด (0)"
            >
              {Math.round(zoom * 100)}%
              {isZoomed && <RotateCcw className="w-3 h-3 opacity-80" />}
            </button>
            <button
              type="button"
              onClick={() => setZoomIndex((idx) => Math.min(ZOOM_STEPS.length - 1, idx + 1))}
              disabled={zoomIndex === ZOOM_STEPS.length - 1}
              className="hidden sm:flex w-8 h-8 rounded-lg bg-slate-900/75 hover:bg-slate-800 disabled:opacity-40 text-amber-100 border border-amber-300/40 items-center justify-center cursor-pointer"
              title="ซูมเข้า (+)"
              aria-label="ซูมเข้า"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-rose-600 hover:bg-rose-500 text-white border border-white/60 flex items-center justify-center cursor-pointer ml-1"
              title="ปิด (Esc)"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Tab Switcher (Document vs Betting) */}
        <div className="flex lg:hidden bg-[#3d2311] border-b border-amber-300/30 p-1.5 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileTab('contract')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-[family-name:var(--font-kanit)] font-extrabold cursor-pointer transition ${
              mobileTab === 'contract'
                ? 'bg-amber-300 text-amber-950 shadow'
                : 'bg-slate-900/60 text-amber-100/80'
            }`}
          >
            📄 เอกสารสัญญา
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('bet')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-[family-name:var(--font-kanit)] font-extrabold cursor-pointer transition ${
              mobileTab === 'bet'
                ? 'bg-amber-300 text-amber-950 shadow'
                : 'bg-slate-900/60 text-amber-100/80'
            }`}
          >
            🎲 เดิมพัน ({(board?.totalBetPool ?? 0).toLocaleString()} <GoldCoinIcon size={13} />)
          </button>
        </div>

        {/* Main 2-Column Content (Document Left + Special Betting Right) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] overflow-hidden">
          {/* LEFT: Scrollable & Zoomable Official Contract Document */}
          <div
            className={`${
              mobileTab === 'contract' ? 'flex' : 'hidden lg:flex'
            } flex-col min-h-0 overflow-hidden bg-[#3b2210] border-b lg:border-b-0 lg:border-r border-amber-400/30`}
          >
            {/* Mobile Zoom Strip */}
            <div className="flex sm:hidden items-center justify-between px-3 py-1.5 bg-[#2d1a0c] border-b border-amber-300/20 text-[11px] text-amber-100/85 shrink-0">
              <span>แตะที่เอกสารเพื่อซูมขยายอ่าน</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoomIndex((idx) => Math.max(0, idx - 1))}
                  disabled={zoomIndex === 0}
                  className="px-2 py-0.5 rounded bg-slate-900/80 border border-amber-300/30 disabled:opacity-40 font-bold"
                >
                  −
                </button>
                <span className="tabular-nums font-extrabold px-1">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoomIndex((idx) => Math.min(ZOOM_STEPS.length - 1, idx + 1))}
                  disabled={zoomIndex === ZOOM_STEPS.length - 1}
                  className="px-2 py-0.5 rounded bg-slate-900/80 border border-amber-300/30 disabled:opacity-40 font-bold"
                >
                  +
                </button>
              </div>
            </div>

            <div
              className="flex-1 overflow-auto p-3 sm:p-4 flex justify-center items-start"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(255, 224, 160, 0.08) 1px, transparent 1px)',
                backgroundSize: '14px 14px',
              }}
            >
              <div
                className="relative transition-all duration-200 ease-out"
                style={{
                  width: isZoomed ? `${Math.round(zoom * 100)}%` : 'auto',
                  maxWidth: isZoomed ? 'none' : '100%',
                }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 left-6 w-4 h-4 rounded-full bg-rose-500 border-2 border-rose-200 shadow-md z-10"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-2 right-6 w-4 h-4 rounded-full bg-rose-500 border-2 border-rose-200 shadow-md z-10"
                />
                <img
                  src={board?.imageUrl || '/images/weight_loss_contract.jpg'}
                  alt="สัญญาตกลงให้รางวัลในการลดน้ำหนัก"
                  onClick={() => setZoomIndex((idx) => (idx === 0 ? 2 : 0))}
                  className={`block rounded-md border-4 border-[#f8f3e6] shadow-[0_12px_36px_rgba(0,0,0,0.65)] select-none ${
                    isZoomed
                      ? 'w-full h-auto cursor-zoom-out'
                      : 'max-h-[75vh] w-auto max-w-full cursor-zoom-in'
                  }`}
                  draggable={false}
                />
              </div>
            </div>
          </div>

          {/* RIGHT: Special Contract Quest Betting & Voting Panel */}
          <div
            className={`${
              mobileTab === 'bet' ? 'flex' : 'hidden lg:flex'
            } flex-col min-h-0 overflow-y-auto bg-[#f5e7c8] text-[#42250e] p-3.5 sm:p-4 space-y-3.5`}
          >
            {/* Performer & Status Banner */}
            <div className="rounded-xl bg-[#ebd5aa] border-2 border-[#bf945b] p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#5c3317] text-amber-100 text-xs font-[family-name:var(--font-kanit)] font-extrabold">
                  ⚔️ ผู้ทำเควส: {board?.performerEmoji || '⚔️'} {board?.performerName || 'trevorleader'}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                    board?.status === 'completed'
                      ? 'bg-emerald-200 text-emerald-900 border-emerald-600'
                      : board?.status === 'failed'
                        ? 'bg-rose-200 text-rose-900 border-rose-600'
                        : board?.status === 'voting'
                          ? 'bg-amber-200 text-amber-950 border-amber-600'
                          : 'bg-emerald-100 text-emerald-900 border-emerald-500'
                  }`}
                >
                  {board?.status === 'completed'
                    ? '🏆 สำเร็จแล้ว!'
                    : board?.status === 'failed'
                      ? '❌ ไม่ผ่าน'
                      : board?.status === 'voting'
                        ? '🗳️ เปิดโหวตตัดสินผล'
                        : board?.isOpenEndedBetting
                          ? '🎲 เดิมพันได้ตลอดเวลา'
                          : board?.isBettingOpen
                            ? `⏳ เหลือ ${formatCountdownTh(board.bettingMsRemaining ?? 0)}`
                            : '🔒 ปิดรับเดิมพันแล้ว'}
                </span>
              </div>
              <p className="text-[11.5px] font-semibold text-[#5a3515] leading-relaxed">
                {board?.description ||
                  'ลดน้ำหนักให้ได้อย่างน้อย 10 กก. ภายใน 1 ปี (27 พ.ย. 2569 – 26 พ.ย. 2570) และรักษาน้ำหนักไว้อย่างน้อย 2 เดือนหากทำได้ก่อนกำหนด'}
              </p>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-100 border-2 border-rose-500 text-rose-900 px-3 py-2 text-xs font-extrabold">
                ⚠️ <CoinText text={errorMsg} size={14} />
              </div>
            )}

            {/* Betting Pool Box */}
            <div className="rounded-xl bg-[#fbf2dd] border-2 border-[#c69d63] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-[family-name:var(--font-kanit)] font-extrabold text-sm text-[#5b320e]">
                  🎲 กองกลางเดิมพันเควสพิเศษ
                </h3>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-amber-950 font-black text-xs border border-amber-700">
                  <span>รวม {(board?.totalBetPool ?? 0).toLocaleString()}</span>
                  <GoldCoinIcon size={14} />
                </span>
              </div>

              {/* Net-Balance Seesaw (คานกระดกหักล้างน้ำหนัก 2 ฝั่ง) */}
              <div className="rounded-xl bg-gradient-to-b from-[#fffaf0] to-[#f2dfb7] border border-[#cfa86d] px-3 pt-2.5 pb-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-extrabold">
                  <span className="inline-flex items-center gap-1 text-emerald-800">
                    <span>✅ ทำสำเร็จ: {successPool.toLocaleString()}</span>
                    <GoldCoinIcon size={13} />
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${
                      heavierSide === 'success'
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                        : heavierSide === 'fail'
                          ? 'bg-rose-100 text-rose-900 border-rose-400'
                          : 'bg-amber-100 text-amber-900 border-amber-400'
                    }`}
                  >
                    {heavierSide === 'even' ? (
                      '⚖️ สมดุลเป๊ะ!'
                    ) : (
                      <>
                        <span>
                          {heavierSide === 'success' ? '✅' : '❌'} นำ +{Math.abs(netDiff).toLocaleString()}
                        </span>
                        <GoldCoinIcon size={12} />
                      </>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 text-rose-800">
                    <span>❌ ไม่สำเร็จ: {failPool.toLocaleString()}</span>
                    <GoldCoinIcon size={13} />
                  </span>
                </div>

                <svg
                  viewBox="0 0 360 144"
                  className="w-full max-w-[360px] mx-auto block overflow-visible"
                  role="img"
                  aria-label={`คานกระดกเดิมพัน ทำสำเร็จ ${successPool} เหรียญ เทียบกับ ไม่สำเร็จ ${failPool} เหรียญ`}
                >
                  <defs>
                    <linearGradient id="cbSeesawCoinFace" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#fef9c3" />
                      <stop offset="55%" stopColor="#facc15" />
                      <stop offset="100%" stopColor="#d97706" />
                    </linearGradient>
                    <linearGradient id="cbSeesawCoinEdge" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#b45309" />
                      <stop offset="45%" stopColor="#f59e0b" />
                      <stop offset="100%" stopColor="#92400e" />
                    </linearGradient>
                  </defs>

                  {/* Soft shadow & ground line */}
                  <ellipse cx="180" cy="134" rx="130" ry="5" fill="#c7a56e" opacity="0.35" />
                  <line x1="28" y1="134" x2="332" y2="134" stroke="#b38c52" strokeWidth="2" strokeLinecap="round" />

                  {/* Rotating Seesaw Beam + 3D Milled Gold Coin Stacks */}
                  <g
                    style={{
                      transform: `rotate(${tiltDeg}deg)`,
                      transformOrigin: '180px 100px',
                      transition: 'transform 650ms cubic-bezier(0.34, 1.56, 0.64, 1)',
                    }}
                  >
                    {/* Wooden Seesaw Plank */}
                    <rect
                      x="30"
                      y="94"
                      width="300"
                      height="12"
                      rx="6"
                      fill="#9a5b25"
                      stroke="#5c3317"
                      strokeWidth="2"
                    />
                    <rect x="38" y="96.5" width="284" height="3" rx="1.5" fill="#c47f3e" opacity="0.7" />
                    {/* Left & Right Seat Trays */}
                    <rect x="38" y="88" width="70" height="7" rx="3.5" fill="#10b981" stroke="#065f46" strokeWidth="1.6" />
                    <rect x="252" y="88" width="70" height="7" rx="3.5" fill="#f43f5e" stroke="#9f1239" strokeWidth="1.6" />

                    {/* Left Weight: Success 3D Gold Coin Stack */}
                    {leftCoinStacks > 0 ? (
                      <g>
                        {Array.from({ length: leftCoinStacks }).map((_, idx) => {
                          const isTop = idx === leftCoinStacks - 1;
                          return (
                            <g key={`l-coin-${idx}`} transform={`translate(73, ${80 - idx * 8.5})`}>
                              <path
                                d="M-22,0 L-22,5.5 A22,5.8 0 0,0 22,5.5 L22,0 Z"
                                fill="url(#cbSeesawCoinEdge)"
                                stroke="#78350f"
                                strokeWidth="1.25"
                              />
                              <line x1="-11" y1="4.5" x2="-11" y2="9" stroke="#78350f" strokeWidth="1" opacity="0.6" />
                              <line x1="0" y1="5.3" x2="0" y2="9.8" stroke="#78350f" strokeWidth="1" opacity="0.6" />
                              <line x1="11" y1="4.5" x2="11" y2="9" stroke="#78350f" strokeWidth="1" opacity="0.6" />
                              <ellipse cx="0" cy="0" rx="22" ry="5.8" fill="url(#cbSeesawCoinFace)" stroke="#78350f" strokeWidth="1.25" />
                              {isTop && (
                                <>
                                  <ellipse cx="0" cy="0" rx="15" ry="3.5" fill="none" stroke="#b45309" strokeWidth="1" opacity="0.75" />
                                  <ellipse cx="-6.5" cy="-1.4" rx="5" ry="1.2" fill="#ffffff" opacity="0.65" />
                                </>
                              )}
                            </g>
                          );
                        })}
                        <g transform={`translate(73, ${71 - leftCoinStacks * 8.5})`}>
                          <rect x="-40" y="-12" width="80" height="20" rx="10" fill="#059669" stroke="#ecfdf5" strokeWidth="1.6" />
                          {/* Mini Design-1 Star Gold Coin inside badge */}
                          <g transform="translate(-28, -2)">
                            <circle cx="0" cy="0" r="6" fill="url(#cbSeesawCoinFace)" stroke="#78350f" strokeWidth="1.2" />
                            <path d="M0,-3.2 L1,-1 L3.2,0 L1,1 L0,3.2 L-1,1 L-3.2,0 L-1,-1 Z" fill="#fffbeb" />
                          </g>
                          <text x="6" y="1.5" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
                            {successPool.toLocaleString()}
                          </text>
                        </g>
                      </g>
                    ) : (
                      <g transform="translate(73, 76)">
                        <circle cx="-14" cy="-3" r="5.5" fill="url(#cbSeesawCoinFace)" stroke="#78350f" strokeWidth="1.1" opacity="0.65" />
                        <text x="6" y="1" textAnchor="middle" fill="#047857" fontSize="10.5" fontWeight="800" opacity="0.8">
                          0
                        </text>
                      </g>
                    )}

                    {/* Right Weight: Fail 3D Gold Coin Stack */}
                    {rightCoinStacks > 0 ? (
                      <g>
                        {Array.from({ length: rightCoinStacks }).map((_, idx) => {
                          const isTop = idx === rightCoinStacks - 1;
                          return (
                            <g key={`r-coin-${idx}`} transform={`translate(287, ${80 - idx * 8.5})`}>
                              <path
                                d="M-22,0 L-22,5.5 A22,5.8 0 0,0 22,5.5 L22,0 Z"
                                fill="url(#cbSeesawCoinEdge)"
                                stroke="#78350f"
                                strokeWidth="1.25"
                              />
                              <line x1="-11" y1="4.5" x2="-11" y2="9" stroke="#78350f" strokeWidth="1" opacity="0.6" />
                              <line x1="0" y1="5.3" x2="0" y2="9.8" stroke="#78350f" strokeWidth="1" opacity="0.6" />
                              <line x1="11" y1="4.5" x2="11" y2="9" stroke="#78350f" strokeWidth="1" opacity="0.6" />
                              <ellipse cx="0" cy="0" rx="22" ry="5.8" fill="url(#cbSeesawCoinFace)" stroke="#78350f" strokeWidth="1.25" />
                              {isTop && (
                                <>
                                  <ellipse cx="0" cy="0" rx="15" ry="3.5" fill="none" stroke="#b45309" strokeWidth="1" opacity="0.75" />
                                  <ellipse cx="-6.5" cy="-1.4" rx="5" ry="1.2" fill="#ffffff" opacity="0.65" />
                                </>
                              )}
                            </g>
                          );
                        })}
                        <g transform={`translate(287, ${71 - rightCoinStacks * 8.5})`}>
                          <rect x="-40" y="-12" width="80" height="20" rx="10" fill="#e11d48" stroke="#fff1f2" strokeWidth="1.6" />
                          {/* Mini Design-1 Star Gold Coin inside badge */}
                          <g transform="translate(-28, -2)">
                            <circle cx="0" cy="0" r="6" fill="url(#cbSeesawCoinFace)" stroke="#78350f" strokeWidth="1.2" />
                            <path d="M0,-3.2 L1,-1 L3.2,0 L1,1 L0,3.2 L-1,1 L-3.2,0 L-1,-1 Z" fill="#fffbeb" />
                          </g>
                          <text x="6" y="1.5" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="800">
                            {failPool.toLocaleString()}
                          </text>
                        </g>
                      </g>
                    ) : (
                      <g transform="translate(287, 76)">
                        <circle cx="-14" cy="-3" r="5.5" fill="url(#cbSeesawCoinFace)" stroke="#78350f" strokeWidth="1.1" opacity="0.65" />
                        <text x="6" y="1" textAnchor="middle" fill="#be123c" fontSize="10.5" fontWeight="800" opacity="0.8">
                          0
                        </text>
                      </g>
                    )}
                  </g>

                  {/* Center Triangular Fulcrum Pivot */}
                  <polygon
                    points="180,98 158,134 202,134"
                    fill="#7c4821"
                    stroke="#45230b"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <circle cx="180" cy="100" r="6.5" fill="#fbbf24" stroke="#78350f" strokeWidth="2" />
                  <circle cx="180" cy="100" r="2.2" fill="#78350f" />
                </svg>

                <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px] font-bold text-[#744b23]">
                  <span>👥 ผู้ร่วมทายทั้งหมด: {board?.bettorCount ?? 0} คน</span>
                  <span>
                    {board?.isRosterRevealed
                      ? '🎉 ตัดสินผลแล้ว — เฉลยรายชื่อด้านล่าง!'
                      : '🕵️ ซ่อนชื่อคนแทงเป็นความลับ (เฉลยตอนตัดสินผล)'}
                  </span>
                </div>
              </div>

              <div className="rounded-lg bg-[#fff8ea] border border-[#d6b682] px-2.5 py-2 text-[11px] font-semibold text-[#68411b] space-y-0.5">
                <div>
                  • กติกาเหมือนเควส: <strong>ทายถูกได้ทุนคืน + ส่วนแบ่งฝั่งแพ้ (Pro-rata)</strong> การันตีขั้นต่ำ{' '}
                  <strong className="text-emerald-700">2 เท่า (2×)</strong>
                </div>
                <div>
                  • กติกาพิเศษ: <strong>แทงได้ทั้ง 2 ฝั่งเผื่อเปลี่ยนใจ!</strong> ({CONTRACT_MIN_STAKE}–{CONTRACT_MAX_STAKE} <GoldCoinIcon size={13} />/ฝั่ง) เดิมพันได้ตลอดเวลา
                </div>
              </div>

              {/* Current User's Wallet & Existing Stakes */}
              {currentUser ? (
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11.5px] font-extrabold bg-[#efe0bf] border border-[#c69d63] rounded-lg px-2.5 py-1.5">
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    <span>{currentUser.emoji} {currentUser.name} • คงเหลือ</span>
                    <strong className="inline-flex items-center gap-1 text-amber-900">
                      {currentUser.points.toLocaleString()} <GoldCoinIcon size={14} />
                    </strong>
                  </span>
                  {(mySuccessBet || myFailBet) && (
                    <span className="inline-flex items-center gap-1.5">
                      ลงแล้ว:
                      {mySuccessBet && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-400">
                          ✅ {mySuccessBet.amount} <GoldCoinIcon size={12} />
                        </span>
                      )}
                      {myFailBet && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 border border-rose-400">
                          ❌ {myFailBet.amount} <GoldCoinIcon size={12} />
                        </span>
                      )}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-xs font-bold text-amber-900 bg-amber-100 border border-amber-400 rounded-lg px-3 py-2">
                  🔒 กรุณาเข้าสู่ระบบเพื่อร่วมลงเดิมพันในบอร์ดสัญญานี้
                </div>
              )}

              {/* Bet Controls */}
              {board?.isBettingOpen && currentUser && (
                <div className="space-y-2.5 pt-1">
                  {isMePerformer && (
                    <div className="text-[11px] font-extrabold text-amber-950 bg-amber-200/80 border border-amber-500 rounded-lg px-2.5 py-1.5">
                      ⚔️ คุณคือผู้ทำเควส ({board.performerName}) — สามารถลงเดิมพันฝั่ง &quot;ทำสำเร็จ ✅&quot; ได้!
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBetSide('success')}
                      className={`py-2 px-2 rounded-xl border-2 text-xs font-extrabold cursor-pointer transition inline-flex items-center justify-center gap-1 ${
                        effectiveBetSide === 'success'
                          ? 'bg-emerald-600 text-white border-emerald-900 shadow'
                          : 'bg-[#efe0c0] text-emerald-900 border-[#c29b64] hover:bg-[#e5d2aa]'
                      }`}
                    >
                      <span>✅ ทำสำเร็จแน่นอน!</span>
                      {mySuccessBet && (
                        <span className="inline-flex items-center gap-0.5">
                          ({mySuccessBet.amount}
                          <GoldCoinIcon size={12} />)
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isMePerformer}
                      onClick={() => setBetSide('fail')}
                      className={`py-2 px-2 rounded-xl border-2 text-xs font-extrabold cursor-pointer transition disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 ${
                        effectiveBetSide === 'fail'
                          ? 'bg-rose-600 text-white border-rose-900 shadow'
                          : 'bg-[#efe0c0] text-rose-900 border-[#c29b64] hover:bg-[#e5d2aa]'
                      }`}
                    >
                      <span>❌ น่าจะไม่รอด!</span>
                      {myFailBet && (
                        <span className="inline-flex items-center gap-0.5">
                          ({myFailBet.amount}
                          <GoldCoinIcon size={12} />)
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Quick Stake Preset Chips */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_STAKE_PRESETS.map((preset) => {
                      const disabledPreset = preset > remainingOnSelectedSide;
                      return (
                        <button
                          key={preset}
                          type="button"
                          disabled={disabledPreset}
                          onClick={() => setBetAmt(String(preset))}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer disabled:opacity-35 transition ${
                            Number(betAmt) === preset
                              ? 'bg-amber-400 text-amber-950 border-amber-800'
                              : 'bg-white/85 text-[#5a3515] border-[#c29b64] hover:bg-amber-100'
                          }`}
                        >
                          <span>{preset}</span>
                          <GoldCoinIcon size={13} />
                        </button>
                      );
                    })}
                    <span className="ml-auto inline-flex items-center gap-1 text-[10.5px] font-bold text-[#7a522a]">
                      <span>ลงฝั่งนี้ได้อีก {remainingOnSelectedSide}</span>
                      <GoldCoinIcon size={12} />
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, remainingOnSelectedSide)}
                      value={betAmt}
                      onChange={(e) => setBetAmt(e.target.value)}
                      className="w-24 rounded-lg bg-white border-2 border-[#b78f5c] px-2.5 py-1.5 text-xs font-extrabold text-slate-900"
                    />
                    <button
                      type="button"
                      disabled={busy || remainingOnSelectedSide <= 0 || previewStake <= 0}
                      onClick={() =>
                        void runAction({
                          action: 'bet',
                          side: effectiveBetSide,
                          amount: previewStake,
                        })
                      }
                      className="flex-1 py-2 px-3 rounded-lg bg-gradient-to-b from-[#ffdf6b] via-[#f5a623] to-[#d97706] hover:brightness-105 text-[#3d1b06] border-2 border-[#6e3a10] shadow-[0_2px_0_#5c2d0c] text-xs font-[family-name:var(--font-kanit)] font-extrabold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1"
                    >
                      {busy ? (
                        '⏳ กำลังบันทึก...'
                      ) : (
                        <>
                          <span>
                            🎲 วางเดิมพัน{effectiveBetSide === 'success' ? 'สำเร็จ ✅' : 'ไม่สำเร็จ ❌'} {previewStake}
                          </span>
                          <GoldCoinIcon size={14} />
                        </>
                      )}
                    </button>
                  </div>

                  {simResult &&
                    (myExistingOnSelectedSide || previewStake >= CONTRACT_MIN_STAKE) &&
                    previewStake <= remainingOnSelectedSide && (
                      <p className="text-[11px] font-bold text-emerald-800">
                        💡 ถ้าฝั่ง{effectiveBetSide === 'success' ? 'ทำสำเร็จ' : 'ไม่สำเร็จ'}ชนะ จะได้รับรวม{' '}
                        <strong className="inline-flex items-center gap-0.5">
                          {simResult.payout.toLocaleString()} <GoldCoinIcon size={13} />
                        </strong>{' '}
                        {simResult.usedMinGuarantee ? '(การันตีขั้นต่ำ 2 เท่า!)' : '(รวมส่วนแบ่งฝั่งแพ้)'}
                      </p>
                    )}
                </div>
              )}

              {/* Bet Roster: Secret until Resolved, Full Reveal on Completed/Failed */}
              {loading && !board ? (
                <p className="text-xs font-bold text-[#7c5630]">กำลังโหลดข้อมูลเดิมพัน...</p>
              ) : board?.isRosterRevealed ? (
                board.bets.length > 0 ? (
                  <div className="space-y-1.5 pt-1 border-t border-[#d8bd8e]">
                    <div className="text-[11px] font-extrabold text-amber-900">
                      🎉 เฉลยรายชื่อผู้แทงทั้งหมด ({board.bets.length} บิล จาก {board.bettorCount} คน):
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                      {board.bets.map((b) => (
                        <span
                          key={b.id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                            b.side === 'success'
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                              : 'bg-rose-50 border-rose-400 text-rose-900'
                          }`}
                        >
                          <span>
                            {b.userEmoji} {b.userName} ({b.side === 'success' ? '✅' : '❌'} {b.amount}
                          </span>
                          <GoldCoinIcon size={12} />
                          <span>)</span>
                          {b.payoutAmount !== null && (
                            <strong
                              className={`inline-flex items-center gap-0.5 ${
                                b.payoutAmount > 0 ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              <span>→ {b.payoutAmount > 0 ? `+${b.payoutAmount}` : '0'}</span>
                              <GoldCoinIcon size={12} />
                            </strong>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] italic text-[#8a6642]">
                    ไม่มีรายการวางเดิมพันในสัญญานี้
                  </p>
                )
              ) : (
                <div className="rounded-lg bg-[#efe0bf]/85 border border-dashed border-[#b98f55] px-3 py-2 text-[11px] font-bold text-[#68411b] flex items-center justify-between gap-2">
                  <span>
                    🕵️ รายชื่อผู้แทงถูกเก็บเป็นความลับ ({board?.bettorCount ?? 0} คนร่วมทาย) — เฉลยพร้อมกันตอนตัดสินผล!
                  </span>
                </div>
              )}
            </div>

            {/* Proof Submission, Friend Voting & Resolution Panel */}
            {board && (
              <div className="rounded-xl bg-[#fbf2dd] border-2 border-[#c69d63] p-3.5 space-y-2.5">
                <h3 className="font-[family-name:var(--font-kanit)] font-extrabold text-sm text-[#5b320e]">
                  ⚖️ ส่งหลักฐาน & โหวตตัดสินผล ({board.performerName})
                </h3>

                {/* Performer Controls */}
                {(board.status === 'active' || board.status === 'voting') && isMePerformer && (
                  <div className="space-y-2 bg-[#fff8ea] border border-[#d2b07d] rounded-xl p-2.5">
                    <label className="block text-[11.5px] font-extrabold text-[#5a3210]">
                      📎 ส่งหลักฐานความสำเร็จ (เมื่อส่งแล้วจะปิดรับเดิมพันและเปิดให้เพื่อนโหวต):
                    </label>
                    <textarea
                      rows={2}
                      value={proofText}
                      onChange={(e) => setProofText(e.target.value)}
                      placeholder="เช่น ลดครบ 10 กก. และรักษาน้ำหนักครบ 2 เดือนแล้ว ชั่งต่อหน้าพยานเรียบร้อย!"
                      className="w-full rounded-lg bg-white border-2 border-[#b78f5c] px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy || proofText.trim().length < 3}
                        onClick={() =>
                          void runAction({ action: 'submit_proof', proofText: proofText.trim() })
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        ✅ ส่งหลักฐานขอรับผลโหวต
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              'ยืนยันประกาศ "ไม่ผ่าน / ยอมแพ้"? ระบบจะปิดบอร์ดสัญญาและจ่ายผลเดิมพันทันที'
                            )
                          ) {
                            void runAction({
                              action: 'resolve',
                              outcome: 'failed',
                              note: `${board.performerName} ประกาศยอมแพ้`,
                            });
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        🏳️ ยอมแพ้ (ไม่ผ่าน)
                      </button>
                    </div>
                  </div>
                )}

                {board.proofText && (
                  <div className="rounded-lg bg-[#fff8ea] border border-[#cfa86d] px-3 py-2 text-xs font-bold text-[#4e2d10]">
                    📎 หลักฐานจาก {board.performerName}:{' '}
                    <span className="font-semibold">{board.proofText}</span>
                  </div>
                )}

                {/* Voting Section when status === 'voting' */}
                {board.status === 'voting' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-extrabold">
                      <span className="text-emerald-700">✅ โหวตผ่าน: {board.passVoteCount}</span>
                      <span className="text-rose-700">❌ โหวตไม่ผ่าน: {board.failVoteCount}</span>
                    </div>

                    {currentUser && !isMePerformer && (
                      <div className="space-y-2 bg-[#fff8ea] border border-[#d2b07d] rounded-xl p-2.5">
                        <input
                          type="text"
                          maxLength={200}
                          value={voteComment}
                          onChange={(e) => setVoteComment(e.target.value)}
                          placeholder="💬 ความเห็นพยาน (ไม่บังคับ)..."
                          className="w-full rounded-lg bg-white border border-[#b78f5c] px-2.5 py-1 text-xs font-semibold text-slate-900"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction({ action: 'vote', vote: 'pass', comment: voteComment })
                            }
                            className={`py-1.5 rounded-lg border-2 text-xs font-extrabold cursor-pointer ${
                              myVote?.vote === 'pass'
                                ? 'bg-emerald-600 text-white border-emerald-900'
                                : 'bg-emerald-100 text-emerald-900 border-emerald-400'
                            }`}
                          >
                            ✅ โหวตผ่าน
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction({ action: 'vote', vote: 'fail', comment: voteComment })
                            }
                            className={`py-1.5 rounded-lg border-2 text-xs font-extrabold cursor-pointer ${
                              myVote?.vote === 'fail'
                                ? 'bg-rose-600 text-white border-rose-900'
                                : 'bg-rose-100 text-rose-900 border-rose-400'
                            }`}
                          >
                            ❌ โหวตไม่ผ่าน
                          </button>
                        </div>

                        {(canFriendResolvePass || canFriendResolveFail) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              const nextOutcome = canFriendResolvePass ? 'completed' : 'failed';
                              if (
                                window.confirm(
                                  `ยืนยันปิดผลตามเสียงโหวตข้างมาก (${nextOutcome === 'completed' ? 'ผ่าน ✅' : 'ไม่ผ่าน ❌'}) และจ่ายเหรียญรางวัลเดิมพันทันที?`
                                )
                              ) {
                                void runAction({
                                  action: 'resolve',
                                  outcome: nextOutcome,
                                  note: `ปิดผลตามโหวตพยาน (${board.passVoteCount} ผ่าน / ${board.failVoteCount} ไม่ผ่าน)`,
                                });
                              }
                            }}
                            className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-amber-950 border-2 border-amber-900 text-xs font-extrabold cursor-pointer"
                          >
                            🏁 ปิดผลและจ่ายรางวัลตามเสียงโหวต ({canFriendResolvePass ? 'ผ่าน ✅' : 'ไม่ผ่าน ❌'})
                          </button>
                        )}
                      </div>
                    )}

                    {board.votes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {board.votes.map((v) => (
                          <span
                            key={v.id}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                              v.vote === 'pass'
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                                : 'bg-rose-50 border-rose-400 text-rose-900'
                            }`}
                          >
                            {v.voterEmoji} {v.voterName}: {v.vote === 'pass' ? '✅' : '❌'}
                            {v.comment ? ` “${v.comment}”` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {board.status === 'active' && !isMePerformer && (
                  <p className="text-[11px] font-semibold text-[#774f28]">
                    รอ <strong>{board.performerName}</strong> ส่งหลักฐานเมื่อทำภารกิจครบเงื่อนไข เพื่อเปิดให้เพื่อนในสนามโหวตตัดสินผลและจ่ายรางวัลเดิมพัน
                  </p>
                )}

                {(board.status === 'completed' || board.status === 'failed') && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs font-extrabold border-2 ${
                      board.status === 'completed'
                        ? 'bg-emerald-100 border-emerald-500 text-emerald-900'
                        : 'bg-rose-100 border-rose-500 text-rose-900'
                    }`}
                  >
                    {board.status === 'completed'
                      ? '🏆 สรุปผล: ทำสำเร็จ! จ่ายรางวัลเดิมพันฝั่ง "ทำสำเร็จ ✅" ครบทุกคนแล้ว'
                      : '❌ สรุปผล: ไม่ผ่าน! จ่ายรางวัลเดิมพันฝั่ง "ไม่สำเร็จ ❌" ครบทุกคนแล้ว'}
                    {board.resolutionNote ? ` (${board.resolutionNote})` : ''}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Daily Post-Login Event Notice Footer */}
        {isDailyNotice && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-5 py-2.5 bg-[#2a190d] border-t-2 border-amber-300/45 shrink-0">
            {onToggleMuteForever ? (
              <label className="inline-flex items-center gap-2 text-[11px] sm:text-xs font-semibold text-amber-100/85 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isMutedForever}
                  onChange={(e) => onToggleMuteForever(e.target.checked)}
                  className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
                />
                <span>ไม่ต้องเด้งอัตโนมัติอีก (ไปดูเองที่หลังกระดานเควส)</span>
              </label>
            ) : (
              <span className="text-[11px] text-amber-200/75">
                💡 เปิดดูกี่ครั้งก็ได้ที่ด้านหลังกระดานเควสบนเกาะ
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="ml-auto px-4 sm:px-5 py-2 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-300 to-emerald-300 hover:brightness-105 text-slate-950 border-2 border-white font-[family-name:var(--font-kanit)] font-extrabold text-xs sm:text-sm shadow-[0_3px_0_#000] cursor-pointer whitespace-nowrap"
            >
              เข้าสู่สนามเลย →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
