'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  PARTYBOARD_BOT_PRESETS,
  PARTYBOARD_DEFAULT_MAX_ROUNDS,
  PARTYBOARD_DUEL_TIMEOUT_SEC,
  PARTYBOARD_FINISH_TILE,
  PARTYBOARD_ITEMS,
  PARTYBOARD_MAX_PLAYERS,
  PARTYBOARD_TURN_TIMEOUT_SEC,
  applyDiceRoll,
  applyDuelChoice,
  applyUsePartyItem,
  computePartyBoardRankings,
  createInitialPartyBoardState,
  decideBotTurnAction,
  pickBotDuelMove,
  resolveDuelOutcome,
  type PartyBoardDuelMove,
  type PartyBoardGameState,
  type PartyBoardRosterInput,
} from '@/engine/physics/partyboard_rules';
import { PartyBoardCanvasRenderer } from '@/engine/scene/partyboard_renderer';
import {
  BaseRoomController,
  type BaseRoomMember,
  type RoomNetworkMetrics,
} from '@/network/base_room_controller';
import { detectIsDesktopDevice } from '@/network/room_presence';
import { RoomPingBadge } from '@/src/components/hud/room_ping_badge';
import { GoldCoinIcon } from '@/src/components/ui/gold_coin_icon';
import { sessionFetch } from '@/lib/client_session';
import type { GamePlayerSummary, GameRosterSlot } from '../types';
import type { PartyBoardLeaderboardEntry } from './server';
import {
  playDiceRollSfx,
  playGoodItemSfx,
  playLadderClimbSfx,
  playSlideDownSfx,
  playSwapWhooshSfx,
  playTrapBonkSfx,
  playVictoryFanfareSfx,
} from './sfx';

interface PartyBoardRoomMember extends BaseRoomMember {
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  inMatch?: boolean;
}

export interface PartyBoardLobbyBroadcast {
  roomCode: string;
  hostUserId: number;
  hostName: string;
  hostEmoji: string;
  count: number;
  max: number;
  status: 'waiting' | 'started' | 'closed';
  roster?: GameRosterSlot[];
}

interface PartyBoardModalProps {
  isOpen: boolean;
  onClose: () => void;
  players: GamePlayerSummary[];
  currentUserId: number | null;
  initialRoomCode?: string;
  initialIsHost?: boolean;
  onParticipationChange?: (participating: boolean, clientId: string) => void;
  onLobbyBroadcast?: (info: PartyBoardLobbyBroadcast) => void;
  onRewardEarned?: (earned: number, newPoints?: number) => void;
}

type ModalScreen = 'lobby' | 'playing' | 'result';

function makeClientId(): string {
  return `pb_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

export function PartyBoardModal({
  isOpen,
  onClose,
  players,
  currentUserId,
  initialRoomCode = '4444',
  initialIsHost = false,
  onParticipationChange,
  onLobbyBroadcast,
  onRewardEarned,
}: PartyBoardModalProps) {
  const clientIdRef = useRef<string>(makeClientId());
  const mePlayer = useMemo(
    () => players.find((p) => p.id === currentUserId) ?? null,
    [players, currentUserId]
  );

  const [screen, setScreen] = useState<ModalScreen>('lobby');
  const screenRef = useRef<ModalScreen>('lobby');
  screenRef.current = screen;

  const [roomCode, setRoomCode] = useState<string>(initialRoomCode || '4444');
  const [roomInput, setRoomInput] = useState<string>(initialRoomCode || '4444');
  const [lobbyTab, setLobbyTab] = useState<'room' | 'leaderboard'>('room');
  const [botCount, setBotCount] = useState<1 | 2 | 3>(2);
  const [fillOnlineWithBots, setFillOnlineWithBots] = useState<boolean>(false);
  const [isSoloBotMode, setIsSoloBotMode] = useState<boolean>(false);
  const isSoloBotModeRef = useRef<boolean>(false);
  isSoloBotModeRef.current = isSoloBotMode;

  const [members, setMembers] = useState<PartyBoardRoomMember[]>([]);
  const [hostClientId, setHostClientId] = useState<string | null>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const [pingMetrics, setPingMetrics] = useState<RoomNetworkMetrics>({
    rttMs: null,
    jitterMs: 0,
    quality: 'unknown',
  });

  const [gameState, setGameState] = useState<PartyBoardGameState | null>(null);
  const gameStateRef = useRef<PartyBoardGameState | null>(null);
  gameStateRef.current = gameState;

  const [secondsLeft, setSecondsLeft] = useState<number>(PARTYBOARD_TURN_TIMEOUT_SEC);
  const [rewardInfo, setRewardInfo] = useState<{
    earned: number;
    capReached?: boolean;
    earnedToday?: number;
    dailyCap?: number;
  } | null>(null);
  const [leaderboard, setLeaderboard] = useState<PartyBoardLeaderboardEntry[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState<boolean>(false);

  const controllerRef = useRef<BaseRoomController<PartyBoardRoomMember> | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PartyBoardCanvasRenderer | null>(null);
  const lastSoundSeqRef = useRef<number>(0);
  const rewardClaimedSeqRef = useRef<string>('');
  const matchIdRef = useRef<string>('');

  const onParticipationChangeRef = useRef(onParticipationChange);
  onParticipationChangeRef.current = onParticipationChange;
  const onLobbyBroadcastRef = useRef(onLobbyBroadcast);
  onLobbyBroadcastRef.current = onLobbyBroadcast;
  const onRewardEarnedRef = useRef(onRewardEarned);
  onRewardEarnedRef.current = onRewardEarned;

  const amIHost = isSoloBotMode || hostClientId === clientIdRef.current || members.length <= 1;
  const amIHostRef = useRef<boolean>(amIHost);
  amIHostRef.current = amIHost;

  const fetchLeaderboard = useCallback(async () => {
    setLoadingLeaderboard(true);
    try {
      const res = await fetch('/api/partyboard', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.leaderboard)) {
          setLeaderboard(data.leaderboard);
        }
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setRoomCode(initialRoomCode || '4444');
      setRoomInput(initialRoomCode || '4444');
      void fetchLeaderboard();
    } else {
      setScreen('lobby');
      setGameState(null);
      setIsSoloBotMode(false);
      setRewardInfo(null);
      onParticipationChangeRef.current?.(false, clientIdRef.current);
    }
  }, [isOpen, initialRoomCode, fetchLeaderboard]);

  const broadcastAuthoritativeState = useCallback((next: PartyBoardGameState) => {
    setGameState(next);
    if (next.phase === 'finished') {
      setScreen('result');
    }
    if (!isSoloBotModeRef.current && controllerRef.current) {
      controllerRef.current.broadcast('pb_state', {
        matchId: matchIdRef.current,
        state: next,
      });
    }
  }, []);

  // Connect BaseRoomController when modal is open and in online lobby/match
  useEffect(() => {
    if (!isOpen) return;

    const myMember: PartyBoardRoomMember = {
      clientId: clientIdRef.current,
      userId: mePlayer?.id ?? currentUserId ?? 0,
      name: mePlayer?.name || 'นักทอยเต๋า',
      emoji: mePlayer?.emoji || '🎲',
      colorHex: mePlayer?.colorHex || '#38bdf8',
      joinedAt: Date.now(),
      isCreator: initialIsHost,
      isDesktop: detectIsDesktopDevice(),
      inMatch: false,
    };

    const ctrl = new BaseRoomController<PartyBoardRoomMember>({
      roomCode,
      topic: `waist-partyboard-${roomCode}`,
      localChannelName: `waist-partyboard-local-${roomCode}`,
      localBusMode: 'dual',
      me: myMember,
      events: ['pb_start', 'pb_state', 'pb_action', 'pb_return_lobby'],
      enablePresence: true,
      autoHandleHelloBye: true,
      isMatchActive: () => !isSoloBotModeRef.current && screenRef.current === 'playing',
      getRoomStatus: () =>
        !isSoloBotModeRef.current && screenRef.current === 'playing' ? 'playing' : 'waiting',
      onMembersChange: (nextMembers, nextHostId) => {
        setMembers(nextMembers.slice(0, PARTYBOARD_MAX_PLAYERS));
        setHostClientId(nextHostId);
      },
      onConnectionStatus: (isConn) => {
        setConnected(isConn);
      },
      onPingUpdate: (m) => {
        setPingMetrics(m);
      },
      onEvent: (event, payload) => {
        if (isSoloBotModeRef.current) return;

        if (event === 'pb_start') {
          const incomingState = payload.state as PartyBoardGameState | undefined;
          const incomingMatchId = String(payload.matchId || '');
          if (incomingState && incomingState.players?.length >= 2) {
            matchIdRef.current = incomingMatchId || `m_${Date.now()}`;
            rewardClaimedSeqRef.current = '';
            setRewardInfo(null);
            setGameState(incomingState);
            setScreen('playing');
            onParticipationChangeRef.current?.(true, clientIdRef.current);
          }
          return;
        }

        if (event === 'pb_state') {
          const incomingState = payload.state as PartyBoardGameState | undefined;
          if (!incomingState) return;
          if (payload.matchId && matchIdRef.current && payload.matchId !== matchIdRef.current) {
            return;
          }
          setGameState(incomingState);
          if (incomingState.phase === 'finished') {
            setScreen('result');
          } else if (screenRef.current === 'lobby') {
            setScreen('playing');
          }
          return;
        }

        if (event === 'pb_return_lobby') {
          setGameState(null);
          setScreen('lobby');
          setRewardInfo(null);
          onParticipationChangeRef.current?.(false, clientIdRef.current);
          return;
        }

        if (event === 'pb_action' && amIHostRef.current) {
          const cur = gameStateRef.current;
          if (!cur || cur.phase === 'finished') return;
          const action = String(payload.action || '');
          const slotId = String(payload.slotId || '');
          const actorIdx = cur.players.findIndex((p) => p.slotId === slotId);
          if (actorIdx < 0) return;

          if (action === 'use_item' && cur.phase === 'playing' && actorIdx === cur.currentTurnIndex) {
            const next = applyUsePartyItem(cur, actorIdx);
            if (next !== cur) broadcastAuthoritativeState(next);
          } else if (action === 'roll' && cur.phase === 'playing' && actorIdx === cur.currentTurnIndex) {
            const next = applyDiceRoll(cur, actorIdx);
            if (next !== cur) broadcastAuthoritativeState(next);
          } else if (action === 'duel_move' && cur.phase === 'duel') {
            const move = payload.move as PartyBoardDuelMove | undefined;
            if (move === 'rock' || move === 'paper' || move === 'scissors') {
              const next = applyDuelChoice(cur, slotId, move);
              if (next !== cur) broadcastAuthoritativeState(next);
            }
          }
        }
      },
    });

    controllerRef.current = ctrl;
    ctrl.connect();

    return () => {
      ctrl.destroy();
      controllerRef.current = null;
      if (!isSoloBotModeRef.current && amIHostRef.current) {
        onLobbyBroadcastRef.current?.({
          roomCode,
          hostUserId: myMember.userId,
          hostName: myMember.name,
          hostEmoji: myMember.emoji,
          count: 0,
          max: PARTYBOARD_MAX_PLAYERS,
          status: 'closed',
          roster: [],
        });
      }
    };
  }, [
    isOpen,
    roomCode,
    mePlayer?.id,
    mePlayer?.name,
    mePlayer?.emoji,
    mePlayer?.colorHex,
    currentUserId,
    initialIsHost,
    broadcastAuthoritativeState,
  ]);

  // Low-frequency island lobby broadcast (ONLY when in online room & NOT solo bot practice!)
  useEffect(() => {
    if (!isOpen || isSoloBotMode || !amIHost) return;

    const emit = () => {
      const hostMem =
        members.find((m) => m.clientId === clientIdRef.current) ?? {
          clientId: clientIdRef.current,
          userId: mePlayer?.id ?? currentUserId ?? 0,
          name: mePlayer?.name || 'นักทอยเต๋า',
          emoji: mePlayer?.emoji || '🎲',
        };

      const activePlayers = gameStateRef.current?.players;
      const roster: GameRosterSlot[] =
        screenRef.current === 'playing' && activePlayers
          ? activePlayers.map((p) => ({
              slotId: p.slotId,
              clientId: p.isBot ? undefined : p.slotId,
              playerId: p.userId,
              name: p.name,
              emoji: p.emoji,
              isBot: p.isBot,
            }))
          : members.map((m) => ({
              slotId: m.clientId,
              clientId: m.clientId,
              playerId: m.userId,
              name: m.name,
              emoji: m.emoji,
              isBot: false,
            }));

      onLobbyBroadcastRef.current?.({
        roomCode,
        hostUserId: hostMem.userId,
        hostName: hostMem.name,
        hostEmoji: hostMem.emoji,
        count: Math.max(1, roster.length),
        max: PARTYBOARD_MAX_PLAYERS,
        status: screenRef.current === 'playing' ? 'started' : 'waiting',
        roster,
      });
    };

    emit();
    const iv = window.setInterval(emit, 4500);
    return () => window.clearInterval(iv);
  }, [isOpen, isSoloBotMode, amIHost, members, roomCode, screen, mePlayer, currentUserId]);

  // Mount & sync 60 FPS 2.5D Canvas Renderer during 'playing'
  useEffect(() => {
    if (!isOpen || screen !== 'playing' || !canvasRef.current) return;
    const renderer = new PartyBoardCanvasRenderer(canvasRef.current);
    rendererRef.current = renderer;
    if (gameStateRef.current) {
      renderer.syncState(gameStateRef.current);
    }

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [isOpen, screen]);

  // Sync gameState into renderer + trigger crisp WebAudio SFX
  useEffect(() => {
    if (!gameState) return;
    rendererRef.current?.syncState(gameState);

    const roll = gameState.lastRoll;
    if (roll && roll.seq !== lastSoundSeqRef.current) {
      lastSoundSeqRef.current = roll.seq;
      if (gameState.phase === 'finished') {
        playVictoryFanfareSfx();
      } else if (roll.specialJump?.kind === 'ladder') {
        playLadderClimbSfx();
      } else if (roll.specialJump?.kind === 'slide') {
        playSlideDownSfx();
      } else if (roll.specialJump?.kind === 'trap' || roll.specialJump?.kind === 'banana') {
        playTrapBonkSfx();
      } else if (roll.specialJump?.kind === 'swap') {
        playSwapWhooshSfx();
      } else if (roll.dice.length > 0) {
        playDiceRollSfx();
      } else {
        playGoodItemSfx();
      }
    }
  }, [gameState]);

  // Host turn timer (15s), duel timer (6s), and bot AI automation
  useEffect(() => {
    if (!isOpen || screen !== 'playing' || !gameState || gameState.phase === 'finished') return;

    const timeoutSec =
      gameState.phase === 'duel' ? PARTYBOARD_DUEL_TIMEOUT_SEC : PARTYBOARD_TURN_TIMEOUT_SEC;
    const anchorMs =
      gameState.phase === 'duel' && gameState.duel
        ? gameState.duel.startedAt
        : gameState.turnStartedAt;

    const updateClock = () => {
      const elapsed = Math.floor((Date.now() - anchorMs) / 1000);
      setSecondsLeft(Math.max(0, timeoutSec - elapsed));
    };
    updateClock();
    const clockIv = window.setInterval(updateClock, 250);

    if (!amIHost) {
      return () => window.clearInterval(clockIv);
    }

    const timers: number[] = [];

    if (gameState.phase === 'duel' && gameState.duel && !gameState.duel.resolved) {
      const duel = gameState.duel;
      // Auto-pick for any bot participant after 700ms
      const botIds = [duel.challengerSlotId, duel.opponentSlotId].filter((sid) => {
        const pl = gameState.players.find((x) => x.slotId === sid);
        return Boolean(pl?.isBot && !duel.choices[sid]);
      });
      if (botIds.length > 0) {
        timers.push(
          window.setTimeout(() => {
            let cur = gameStateRef.current;
            if (!cur || cur.phase !== 'duel') return;
            for (const bId of botIds) {
              cur = applyDuelChoice(cur, bId, pickBotDuelMove());
            }
            if (cur !== gameStateRef.current) {
              broadcastAuthoritativeState(cur);
            }
          }, 700)
        );
      }

      // Hard timeout fallback so duel never stalls
      const remainMs = Math.max(250, PARTYBOARD_DUEL_TIMEOUT_SEC * 1000 - (Date.now() - anchorMs));
      timers.push(
        window.setTimeout(() => {
          const cur = gameStateRef.current;
          if (!cur || cur.phase !== 'duel') return;
          broadcastAuthoritativeState(resolveDuelOutcome(cur));
        }, remainMs)
      );
    } else if (gameState.phase === 'playing') {
      const active = gameState.players[gameState.currentTurnIndex];
      if (active?.isBot) {
        timers.push(
          window.setTimeout(() => {
            const cur = gameStateRef.current;
            if (!cur || cur.phase !== 'playing') return;
            const idx = cur.currentTurnIndex;
            if (!cur.players[idx]?.isBot) return;
            const decision = decideBotTurnAction(cur, idx);
            if (decision === 'use_item') {
              const afterItem = applyUsePartyItem(cur, idx);
              broadcastAuthoritativeState(afterItem);
            } else {
              broadcastAuthoritativeState(applyDiceRoll(cur, idx));
            }
          }, 900)
        );
      } else {
        const remainMs = Math.max(
          300,
          PARTYBOARD_TURN_TIMEOUT_SEC * 1000 - (Date.now() - anchorMs)
        );
        timers.push(
          window.setTimeout(() => {
            const cur = gameStateRef.current;
            if (!cur || cur.phase !== 'playing') return;
            if (cur.turnSeq !== gameState.turnSeq) return;
            broadcastAuthoritativeState(applyDiceRoll(cur, cur.currentTurnIndex));
          }, remainMs)
        );
      }
    }

    return () => {
      window.clearInterval(clockIv);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [isOpen, screen, gameState, amIHost, broadcastAuthoritativeState]);

  // Claim reward & record leaderboard stat ONCE when match finishes
  useEffect(() => {
    if (!isOpen || !gameState || gameState.phase !== 'finished') return;
    const matchKey = matchIdRef.current || `fin_${gameState.turnSeq}`;
    if (rewardClaimedSeqRef.current === matchKey) return;
    rewardClaimedSeqRef.current = matchKey;

    const rankings = computePartyBoardRankings(gameState);
    const mySlot = gameState.players.find(
      (p) => !p.isBot && (p.slotId === clientIdRef.current || (currentUserId && p.userId === currentUserId))
    );
    const won = Boolean(mySlot && rankings[0]?.slotId === mySlot.slotId);
    const humanCount = gameState.players.filter((p) => !p.isBot).length;
    const isOnline = !isSoloBotMode && humanCount >= 2;

    if (won) {
      confetti({
        particleCount: 95,
        spread: 80,
        origin: { y: 0.58 },
        colors: ['#FDE047', '#F472B6', '#38BDF8', '#4ADE80'],
      });
    }

    if (!currentUserId || currentUserId <= 0 || !mySlot) return;

    const submitMatchOutcome = async () => {
      try {
        await sessionFetch('/api/partyboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: currentUserId,
            userName: mySlot.name,
            userEmoji: mySlot.emoji,
            won,
            turnsTaken: Math.max(1, mySlot.turnsTaken),
            laddersClimbed: mySlot.laddersClimbed,
          }),
        });
      } catch {
        // ignore stat write failure
      }

      try {
        const res = await sessionFetch('/api/rewards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: currentUserId,
            type: 'partyboard_finish',
            score: won ? (isOnline ? 10 : 5) : isOnline ? 3 : 0,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const earned = Number(data?.earned ?? 0);
          setRewardInfo({
            earned,
            capReached: Boolean(data?.capReached),
            earnedToday: Number(data?.earnedToday ?? 0),
            dailyCap: Number(data?.dailyCap ?? 25),
          });
          if (earned > 0) {
            onRewardEarnedRef.current?.(earned, typeof data?.points === 'number' ? data.points : undefined);
          }
        }
      } catch {
        // ignore reward fetch error
      }

      void fetchLeaderboard();
    };

    void submitMatchOutcome();
  }, [isOpen, gameState, currentUserId, isSoloBotMode, fetchLeaderboard]);

  const handleStartSoloBots = () => {
    setIsSoloBotMode(true);
    isSoloBotModeRef.current = true;
    const roster: PartyBoardRosterInput[] = [
      {
        slotId: clientIdRef.current,
        userId: mePlayer?.id ?? currentUserId ?? 0,
        name: mePlayer?.name || 'คุณ',
        emoji: mePlayer?.emoji || '🐰',
        colorHex: mePlayer?.colorHex || '#38bdf8',
        isBot: false,
      },
      ...PARTYBOARD_BOT_PRESETS.slice(0, botCount).map((b, idx) => ({
        ...b,
        slotId: `bot_${idx + 1}`,
      })),
    ];
    matchIdRef.current = `solo_${Date.now()}`;
    rewardClaimedSeqRef.current = '';
    lastSoundSeqRef.current = 0;
    setRewardInfo(null);
    const init = createInitialPartyBoardState(roster, {
      maxRounds: PARTYBOARD_DEFAULT_MAX_ROUNDS,
    });
    setGameState(init);
    setScreen('playing');
  };

  const handleStartOnlineMatch = () => {
    if (!amIHost) return;
    const humanMembers = members.slice(0, PARTYBOARD_MAX_PLAYERS);
    const roster: PartyBoardRosterInput[] = humanMembers.map((m) => ({
      slotId: m.clientId,
      userId: m.userId,
      name: m.name,
      emoji: m.emoji,
      colorHex: m.colorHex,
      isBot: false,
    }));

    if (fillOnlineWithBots || roster.length < 2) {
      const targetCount = fillOnlineWithBots ? PARTYBOARD_MAX_PLAYERS : Math.max(2, roster.length);
      const needed = Math.max(0, targetCount - roster.length);
      for (let i = 0; i < needed; i++) {
        const preset = PARTYBOARD_BOT_PRESETS[i % PARTYBOARD_BOT_PRESETS.length];
        roster.push({ ...preset, slotId: `bot_${i + 1}` });
      }
    }

    setIsSoloBotMode(false);
    isSoloBotModeRef.current = false;
    const newMatchId = `onl_${roomCode}_${Date.now()}`;
    matchIdRef.current = newMatchId;
    rewardClaimedSeqRef.current = '';
    lastSoundSeqRef.current = 0;
    setRewardInfo(null);

    const init = createInitialPartyBoardState(roster, {
      maxRounds: PARTYBOARD_DEFAULT_MAX_ROUNDS,
    });
    setGameState(init);
    setScreen('playing');
    onParticipationChangeRef.current?.(true, clientIdRef.current);
    controllerRef.current?.broadcast('pb_start', {
      matchId: newMatchId,
      state: init,
    });
  };

  const handleReturnToLobby = () => {
    setGameState(null);
    setScreen('lobby');
    setRewardInfo(null);
    onParticipationChangeRef.current?.(false, clientIdRef.current);
    if (!isSoloBotMode && amIHost) {
      controllerRef.current?.broadcast('pb_return_lobby', { ts: Date.now() });
    }
    setIsSoloBotMode(false);
  };

  const myPlayerIndex = useMemo(() => {
    if (!gameState) return -1;
    return gameState.players.findIndex(
      (p) => !p.isBot && p.slotId === clientIdRef.current
    );
  }, [gameState]);

  const isMyTurn = Boolean(
    gameState &&
      gameState.phase === 'playing' &&
      myPlayerIndex >= 0 &&
      gameState.currentTurnIndex === myPlayerIndex
  );

  const myPlayerState =
    gameState && myPlayerIndex >= 0 ? gameState.players[myPlayerIndex] : null;

  const handleTriggerRoll = () => {
    if (!gameState || !isMyTurn || !myPlayerState) return;
    if (amIHost) {
      broadcastAuthoritativeState(applyDiceRoll(gameState, myPlayerIndex));
    } else {
      controllerRef.current?.broadcast('pb_action', {
        action: 'roll',
        slotId: myPlayerState.slotId,
      });
    }
  };

  const handleTriggerUseItem = () => {
    if (!gameState || !isMyTurn || !myPlayerState?.heldItem) return;
    if (amIHost) {
      broadcastAuthoritativeState(applyUsePartyItem(gameState, myPlayerIndex));
    } else {
      controllerRef.current?.broadcast('pb_action', {
        action: 'use_item',
        slotId: myPlayerState.slotId,
      });
    }
  };

  const handlePickDuelMove = (move: PartyBoardDuelMove) => {
    if (!gameState || gameState.phase !== 'duel' || !myPlayerState) return;
    if (amIHost) {
      broadcastAuthoritativeState(applyDuelChoice(gameState, myPlayerState.slotId, move));
    } else {
      controllerRef.current?.broadcast('pb_action', {
        action: 'duel_move',
        slotId: myPlayerState.slotId,
        move,
      });
    }
  };

  if (!isOpen) return null;

  const rankings = gameState ? computePartyBoardRankings(gameState) : [];
  const activePlayer =
    gameState && gameState.phase !== 'finished'
      ? gameState.players[gameState.currentTurnIndex] ?? null
      : null;

  const myDuelParticipant = Boolean(
    gameState?.phase === 'duel' &&
      gameState.duel &&
      myPlayerState &&
      (gameState.duel.challengerSlotId === myPlayerState.slotId ||
        gameState.duel.opponentSlotId === myPlayerState.slotId)
  );
  const myDuelAlreadyPicked = Boolean(
    myDuelParticipant && myPlayerState && gameState?.duel?.choices[myPlayerState.slotId]
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[94dvh] flex flex-col rounded-3xl bg-gradient-to-b from-slate-900 via-slate-950 to-indigo-950 border-3 border-amber-300 shadow-[0_14px_45px_rgba(0,0,0,0.75)] overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-4 py-2.5 bg-gradient-to-r from-amber-500/20 via-rose-500/15 to-sky-500/20 border-b border-amber-300/30 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xl sm:text-2xl">🎲</span>
            <div className="min-w-0">
              <h2 className="font-[family-name:var(--font-kanit)] font-black text-sm sm:text-lg text-amber-200 truncate">
                ศึกบอร์ดปาร์ตี้ทอยเต๋า
              </h2>
              <p className="text-[10.5px] sm:text-xs text-amber-100/75 truncate">
                ทอยลงช่อง {PARTYBOARD_FINISH_TILE} เป๊ะ ๆ ชนะ! (เกินเด้งถอยหลัง • 🪜 ลัด • 🐍 ลื่น • ✊ ดวล)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isSoloBotMode && (
              <RoomPingBadge
                rttMs={pingMetrics.rttMs}
                jitterMs={pingMetrics.jitterMs}
                hidden={!connected}
              />
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-800 hover:bg-rose-600 border border-slate-600 text-sm font-black cursor-pointer transition flex items-center justify-center"
              aria-label="ปิดหน้าต่าง"
            >
              ✕
            </button>
          </div>
        </div>

        {/* SCREEN 1: LOBBY */}
        {screen === 'lobby' && (
          <div key="pb-screen-lobby" className="p-4 sm:p-5 overflow-y-auto space-y-4">
            {/* Sub-tabs */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLobbyTab('room')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                  lobbyTab === 'room'
                    ? 'bg-amber-400 text-slate-950 border-white'
                    : 'bg-slate-900 text-amber-100 border-slate-700 hover:bg-slate-800'
                }`}
              >
                🎲 ห้องเล่นเกม
              </button>
              <button
                type="button"
                onClick={() => {
                  setLobbyTab('leaderboard');
                  void fetchLeaderboard();
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                  lobbyTab === 'leaderboard'
                    ? 'bg-amber-400 text-slate-950 border-white'
                    : 'bg-slate-900 text-amber-100 border-slate-700 hover:bg-slate-800'
                }`}
              >
                🏆 อันดับแชมป์
              </button>
            </div>

            {lobbyTab === 'room' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Online 2–4 Player Room Card */}
                <div className="rounded-2xl bg-slate-900/90 border-2 border-amber-400/50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-[family-name:var(--font-kanit)] font-black text-base text-amber-300">
                      🌐 ห้องออนไลน์ (2–4 คน)
                    </h3>
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                      ห้อง #{roomCode}
                    </span>
                  </div>

                  {/* Room code switcher */}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={8}
                      value={roomInput}
                      onChange={(e) => setRoomInput(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                      placeholder="รหัสห้อง เช่น 4444"
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-white outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = roomInput.trim() || '4444';
                        setRoomCode(clean);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-extrabold cursor-pointer"
                    >
                      สลับห้อง
                    </button>
                  </div>

                  {/* Member slots */}
                  <div className="space-y-1.5">
                    {Array.from({ length: PARTYBOARD_MAX_PLAYERS }).map((_, idx) => {
                      const mem = members[idx];
                      return (
                        <div
                          key={idx}
                          className={`rounded-xl px-3 py-2 border flex items-center justify-between text-xs ${
                            mem
                              ? 'bg-slate-800/90 border-amber-400/40'
                              : 'bg-slate-950/60 border-slate-800 text-slate-500'
                          }`}
                        >
                          {mem ? (
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-7 h-7 rounded-full flex items-center justify-center text-base border border-black shrink-0"
                                style={{ backgroundColor: mem.colorHex }}
                              >
                                {mem.emoji}
                              </span>
                              <span className="font-extrabold truncate">{mem.name}</span>
                              {mem.clientId === hostClientId && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black">
                                  HOST
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="font-bold">ว่าง — รอเพื่อนเข้าห้อง...</span>
                          )}
                          <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                        </div>
                      );
                    })}
                  </div>

                  <label className="flex items-center gap-2 text-xs text-amber-100/90 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={fillOnlineWithBots}
                      onChange={(e) => setFillOnlineWithBots(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>เติมบอทให้ครบ 4 คนตอนเริ่มเกม</span>
                  </label>

                  {amIHost ? (
                    <button
                      type="button"
                      onClick={handleStartOnlineMatch}
                      className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 text-slate-950 border-2 border-black shadow-[0_4px_0_#000] font-[family-name:var(--font-kanit)] font-black text-sm sm:text-base cursor-pointer active:translate-y-0.5 transition"
                    >
                      🎲 เริ่มเกมออนไลน์เลย! ({Math.max(1, members.length)} คน)
                    </button>
                  ) : (
                    <div className="w-full py-2.5 rounded-2xl bg-slate-800 border border-amber-300/30 text-center text-xs font-extrabold text-amber-200">
                      ⏳ รอหัวหน้าห้องกดเริ่มเกม...
                    </div>
                  )}
                </div>

                {/* Solo Bot Quick Play + Rules Card */}
                <div className="space-y-3">
                  <div className="rounded-2xl bg-gradient-to-br from-indigo-900/75 to-slate-900 border-2 border-sky-400/50 p-4 space-y-3">
                    <h3 className="font-[family-name:var(--font-kanit)] font-black text-base text-sky-300">
                      🤖 เล่นทันทีกับบอท (ไม่ล็อกห้องบนเกาะ)
                    </h3>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([1, 2, 3] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setBotCount(cnt)}
                          className={`py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                            botCount === cnt
                              ? 'bg-sky-400 text-slate-950 border-white'
                              : 'bg-slate-950/70 text-sky-100 border-slate-700 hover:bg-slate-800'
                          }`}
                        >
                          {cnt} บอท ({cnt + 1} คน)
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleStartSoloBots}
                      className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400 text-slate-950 border-2 border-black shadow-[0_4px_0_#000] font-[family-name:var(--font-kanit)] font-black text-sm sm:text-base cursor-pointer active:translate-y-0.5 transition"
                    >
                      🚀 ลุยเลยกับบอท!
                    </button>
                  </div>

                  {/* Quick Rules & Rewards Summary */}
                  <div className="rounded-2xl bg-slate-900/80 border border-slate-700 p-3.5 space-y-2 text-xs">
                    <div className="font-black text-amber-300">📜 กติกาง่าย ๆ จบไวใน 3–5 นาที</div>
                    <ul className="space-y-1 text-slate-200/90 leading-snug">
                      <li>• ทอยให้ลงช่อง <strong>30 🏆 เป๊ะ ๆ</strong> ชนะทันที (ถ้าเกินจะเด้งถอยหลังทีละช่อง!)</li>
                      <li>• <strong>🪜 บันได</strong> พุ่งลัดขึ้น • <strong>🐍 หมูกระทะ</strong> ลื่นถอย • <strong>🔀 สลับที่</strong> พลิกเกม</li>
                      <li>• <strong>✊ ดวลเป่ายิ้งฉุบ 6 วิ</strong> ชนะพุ่ง +3 ช่อง แพ้ถอย -2 ช่อง</li>
                      <li>• <strong>🎴 การ์ดไอเทม 4 แบบ:</strong> 🚀 เต๋าคู่, 🛡️ โล่กันลื่น, 🍌 เปลือกกล้วย, 🧲 แม่เหล็ก +3</li>
                      <li className="text-amber-300 font-bold pt-1 flex items-center gap-1 flex-wrap">
                        <span>รางวัลจบเกม:</span>
                        <span>ออนไลน์ชนะ +10 / เล่นจบ +3 • บอทชนะ +5</span>
                        <GoldCoinIcon size={13} />
                        <span>(สูงสุด 25/วัน)</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              /* Leaderboard Tab */
              <div className="rounded-2xl bg-slate-900/90 border border-amber-400/40 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-[family-name:var(--font-kanit)] font-black text-base text-amber-300">
                    🏆 ทำเนียบแชมป์บอร์ดปาร์ตี้ทอยเต๋า
                  </h3>
                  <button
                    type="button"
                    onClick={() => void fetchLeaderboard()}
                    className="text-xs font-bold text-sky-300 hover:underline cursor-pointer"
                  >
                    รีเฟรช
                  </button>
                </div>
                {loadingLeaderboard ? (
                  <div className="py-8 text-center text-xs text-slate-400">กำลังโหลดอันดับ...</div>
                ) : leaderboard.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    ยังไม่มีสถิติ — มาเปิดตี้เป็นแชมป์คนแรกของเกาะกันเลย! 🎲
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {leaderboard.map((row, idx) => (
                      <div
                        key={row.userId}
                        className="rounded-xl bg-slate-950/75 border border-slate-800 px-3 py-2 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-black text-amber-300 w-6">
                            {idx === 0 ? '👑' : `#${idx + 1}`}
                          </span>
                          <span className="text-base">{row.userEmoji}</span>
                          <span className="font-extrabold truncate">{row.userName}</span>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] font-bold shrink-0">
                          <span className="text-emerald-300">ชนะ {row.wins}</span>
                          <span className="text-slate-400">เล่น {row.gamesPlayed}</span>
                          {row.bestTurns !== null && (
                            <span className="text-amber-200">ไวสุด {row.bestTurns} เทิร์น</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SCREEN 2: PLAYING */}
        {screen === 'playing' && gameState && (
          <div key="pb-screen-playing" className="flex-1 min-h-0 flex flex-col p-2.5 sm:p-3 gap-2 overflow-hidden">
            {/* Players Strip + Round Counter */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
              <div className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-amber-400/50 text-center shrink-0">
                <div className="text-[9.5px] font-bold text-amber-300">รอบ</div>
                <div className="font-black text-xs text-white">
                  {gameState.round}/{gameState.maxRounds}
                </div>
              </div>
              {gameState.players.map((p, idx) => {
                const isTurn = idx === gameState.currentTurnIndex;
                const itemDef = p.heldItem ? PARTYBOARD_ITEMS[p.heldItem] : null;
                return (
                  <div
                    key={p.slotId}
                    className={`flex-1 min-w-[115px] rounded-xl px-2.5 py-1.5 border transition flex items-center justify-between gap-1.5 ${
                      isTurn
                        ? 'bg-amber-400/20 border-amber-300 ring-1 ring-amber-300/70'
                        : 'bg-slate-900/80 border-slate-700/80'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center text-sm border border-black shrink-0"
                        style={{ backgroundColor: p.colorHex }}
                      >
                        {p.emoji}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-extrabold truncate flex items-center gap-1">
                          <span className="truncate">{p.name}</span>
                          {p.hasShield && <span title="มีโล่กันลื่น">🛡️</span>}
                          {p.doubleDiceArmed && <span title="เต๋าคู่พร้อมทอย">🚀</span>}
                        </div>
                        <div className="text-[10px] text-amber-200/90 font-bold">
                          ช่อง {p.tile}/30 • ⭐{p.partyCoins}
                        </div>
                      </div>
                    </div>
                    {itemDef && (
                      <span
                        className="text-sm px-1.5 py-0.5 rounded-lg bg-slate-950/90 border border-purple-400/60 shrink-0"
                        title={`${itemDef.nameTh}: ${itemDef.shortDescTh}`}
                      >
                        {itemDef.emoji}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Live Event Headline Strip */}
            {gameState.lastRoll && (
              <div
                className={`rounded-xl px-3 py-1.5 text-center text-xs sm:text-sm font-extrabold border shrink-0 ${
                  gameState.lastRoll.tone === 'epic'
                    ? 'bg-amber-500/20 border-amber-300 text-amber-200'
                    : gameState.lastRoll.tone === 'good'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : gameState.lastRoll.tone === 'bad'
                        ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                        : 'bg-slate-900/85 border-slate-700 text-slate-100'
                }`}
              >
                {gameState.lastRoll.headlineTh}
              </div>
            )}

            {/* 2.5D Illustrated Canvas Stage + RPS Duel Overlay */}
            <div className="relative flex-1 min-h-[260px] sm:min-h-[340px] rounded-2xl overflow-hidden border-2 border-sky-300/40 bg-slate-950">
              <canvas ref={canvasRef} className="w-full h-full block" />

              {/* Compact Legend Pill */}
              <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-950/75 border border-slate-700 text-[10px] font-bold text-slate-200 pointer-events-none">
                🪜 ลัด • 🐍 ลื่น • ⚡ +2 • 💣 -2 • 🔀 สลับ • ✊ ดวล • 🎴 การ์ด
              </div>

              {/* Rock-Paper-Scissors Duel Overlay */}
              {gameState.phase === 'duel' && gameState.duel && (
                <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 z-20">
                  <div className="w-full max-w-md rounded-3xl bg-gradient-to-b from-rose-950 via-slate-900 to-indigo-950 border-3 border-amber-300 p-4 sm:p-5 text-center space-y-3 shadow-2xl">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black">
                      <span>✊✌️🖐️ ดวลเป่ายิ้งฉุบสายฟ้า!</span>
                      <span>({secondsLeft}s)</span>
                    </div>
                    {(() => {
                      const ch = gameState.players.find(
                        (p) => p.slotId === gameState.duel!.challengerSlotId
                      );
                      const op = gameState.players.find(
                        (p) => p.slotId === gameState.duel!.opponentSlotId
                      );
                      return (
                        <div className="flex items-center justify-center gap-4 text-sm font-black">
                          <span>
                            {ch?.emoji} {ch?.name}
                          </span>
                          <span className="text-amber-300 text-lg">VS</span>
                          <span>
                            {op?.emoji} {op?.name}
                          </span>
                        </div>
                      );
                    })()}
                    <p className="text-xs text-amber-100/85">
                      ผู้ชนะพุ่ง <strong>+3 ช่อง</strong> • ผู้แพ้ถอย <strong>-2 ช่อง</strong>!
                    </p>

                    {myDuelParticipant ? (
                      myDuelAlreadyPicked ? (
                        <div className="py-3 rounded-2xl bg-slate-900/90 border border-emerald-400/50 text-xs font-extrabold text-emerald-300">
                          ✅ เลือกแล้ว! กำลังรอคู่แข่งออกอาวุธ...
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2 pt-1">
                          {(
                            [
                              { move: 'rock', emoji: '✊', label: 'ค้อน' },
                              { move: 'scissors', emoji: '✌️', label: 'กรรไกร' },
                              { move: 'paper', emoji: '🖐️', label: 'กระดาษ' },
                            ] as const
                          ).map((btn) => (
                            <button
                              key={btn.move}
                              type="button"
                              onClick={() => handlePickDuelMove(btn.move)}
                              className="py-3 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 hover:brightness-110 text-slate-950 border-2 border-black shadow-[0_4px_0_#000] active:translate-y-0.5 flex flex-col items-center gap-1 cursor-pointer transition"
                            >
                              <span className="text-2xl leading-none">{btn.emoji}</span>
                              <span className="text-xs font-black">{btn.label}</span>
                            </button>
                          ))}
                        </div>
                      )
                    ) : (
                      <div className="py-3 rounded-2xl bg-slate-900/80 border border-slate-700 text-xs font-bold text-slate-300">
                        👀 กำลังรอลุ้นผลดวลเป่ายิ้งฉุบระหว่างเพื่อน...
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Turn Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 shrink-0">
              <div className="text-xs font-bold text-amber-100/90 flex items-center gap-2 min-w-0">
                {activePlayer && (
                  <>
                    <span className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700">
                      ⏳ {secondsLeft}s
                    </span>
                    <span className="truncate">
                      เทิร์นของ{' '}
                      <strong className="text-amber-300">
                        {activePlayer.emoji} {activePlayer.name}
                      </strong>
                      {activePlayer.tile >= 24 && (
                        <span className="ml-1.5 text-emerald-300">
                          (ต้องได้ {PARTYBOARD_FINISH_TILE - activePlayer.tile} เป๊ะ!)
                        </span>
                      )}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {isMyTurn && myPlayerState?.heldItem && (() => {
                  const def = PARTYBOARD_ITEMS[myPlayerState.heldItem];
                  return (
                    <button
                      type="button"
                      onClick={handleTriggerUseItem}
                      className="px-3 py-2 rounded-2xl bg-gradient-to-r from-fuchsia-500 to-purple-500 hover:brightness-110 text-white border-2 border-white shadow-[0_3px_0_#000] text-xs sm:text-sm font-black cursor-pointer active:translate-y-0.5 transition"
                      title={def.shortDescTh}
                    >
                      {def.emoji} ใช้{def.nameTh}
                    </button>
                  );
                })()}

                <button
                  type="button"
                  disabled={!isMyTurn}
                  onClick={handleTriggerRoll}
                  className={`px-5 py-2 rounded-2xl border-2 font-[family-name:var(--font-kanit)] font-black text-sm sm:text-base transition ${
                    isMyTurn
                      ? 'bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-400 text-slate-950 border-black shadow-[0_4px_0_#000] cursor-pointer active:translate-y-0.5 animate-pulse'
                      : 'bg-slate-800 text-slate-400 border-slate-700 cursor-not-allowed'
                  }`}
                >
                  {isMyTurn
                    ? myPlayerState?.doubleDiceArmed
                      ? '🚀 ทอยเต๋าคู่ (2 ลูก)!'
                      : '🎲 ทอยลูกเต๋า!'
                    : 'รอเทิร์น...'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SCREEN 3: RESULT */}
        {screen === 'result' && gameState && (
          <div key="pb-screen-result" className="p-5 overflow-y-auto space-y-4 text-center">
            <div className="space-y-1">
              <div className="text-4xl">🏆</div>
              <h3 className="font-[family-name:var(--font-kanit)] font-black text-xl sm:text-2xl text-amber-300">
                จบศึกบอร์ดปาร์ตี้ทอยเต๋า!
              </h3>
              <p className="text-xs sm:text-sm font-bold text-amber-100/90">
                {gameState.finishReasonTh}
              </p>
            </div>

            {rewardInfo && (
              <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-400/20 border-2 border-amber-300 text-amber-200 text-xs sm:text-sm font-black">
                <GoldCoinIcon size={16} />
                {rewardInfo.earned > 0 ? (
                  <span>ได้รับรางวัล +{rewardInfo.earned} เหรียญเข้ากระเป๋าแล้ว!</span>
                ) : rewardInfo.capReached ? (
                  <span>ครบโควต้าเหรียญบอร์ดปาร์ตี้วันนี้แล้ว ({rewardInfo.dailyCap}/วัน)</span>
                ) : (
                  <span>เล่นสนุกมาก! ไว้มาแก้มือใหม่นะ</span>
                )}
              </div>
            )}

            <div className="max-w-lg mx-auto space-y-2 text-left">
              {rankings.map((p, idx) => (
                <div
                  key={p.slotId}
                  className={`rounded-2xl px-4 py-2.5 border-2 flex items-center justify-between gap-2 ${
                    idx === 0
                      ? 'bg-gradient-to-r from-amber-500/25 via-yellow-500/15 to-slate-900 border-amber-300'
                      : 'bg-slate-900/90 border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-lg font-black w-7 text-center">
                      {idx === 0 ? '👑' : `#${idx + 1}`}
                    </span>
                    <span
                      className="w-8 h-8 rounded-full flex items-center justify-center text-base border border-black shrink-0"
                      style={{ backgroundColor: p.colorHex }}
                    >
                      {p.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="font-black text-sm truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-300 font-bold">
                        ช่อง {p.tile}/30 • 🪜 {p.laddersClimbed} • 🐍 {p.slidesHit} • ✊ ชนะดวล {p.duelsWon}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-black text-amber-300 shrink-0">
                    ⭐ {p.partyCoins}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {isSoloBotMode ? (
                <button
                  type="button"
                  onClick={handleStartSoloBots}
                  className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-sky-400 to-emerald-400 text-slate-950 border-2 border-black shadow-[0_4px_0_#000] font-[family-name:var(--font-kanit)] font-black text-sm cursor-pointer"
                >
                  🔄 เล่นกับบอทอีกตา!
                </button>
              ) : amIHost ? (
                <button
                  type="button"
                  onClick={handleReturnToLobby}
                  className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 border-2 border-black shadow-[0_4px_0_#000] font-[family-name:var(--font-kanit)] font-black text-sm cursor-pointer"
                >
                  🏠 พาทั้งตี้กลับห้องรอ
                </button>
              ) : null}

              <button
                type="button"
                onClick={handleReturnToLobby}
                className="px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                กลับหน้าห้องรอ
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-2xl bg-rose-700/80 hover:bg-rose-600 border border-rose-400/50 text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                ออกจากซุ้ม
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
