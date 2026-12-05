'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ALL_SNOWBALL_SLOTS,
  BLUE_SNOWBALL_SLOTS,
  EMPTY_SNOWBALL_INPUT,
  RED_SNOWBALL_SLOTS,
  SNOWBALL_ROLES,
  SNOWBALL_ROLE_LIST,
  canSelectSnowballRole,
  createSnowballMatchState,
  getSnowballSlotTeam,
  stepSnowballMatch,
  type SnowballControlInput,
  type SnowballMatchState,
  type SnowballRoleId,
  type SnowballSlotConfig,
  type SnowballSlotId,
} from '@/engine/physics/snowball_physics';
import {
  computeSnowballBotInput,
  createBotMemoryMap,
  pickBalancedBotRole,
  type SnowballBotMemory,
} from '@/engine/physics/snowball_ai';
import {
  createSnowball3DArenaScene,
  resolveSnowballSlotAppearances,
  type Snowball3DSceneController,
} from '@/engine/scene/snowball_3d_renderer';
import type { QualityMode } from '@/engine/scene/scene_manager';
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
import type { SnowballLeaderboardEntry } from './server';
import {
  playFortBreakSfx,
  playKoFreezeSfx,
  playPerfectCatchSfx,
  playReviveChimeSfx,
  playRoundWinSfx,
  playSkillCastSfx,
  playSnowHitSfx,
  playSnowThrowSfx,
  playSuddenDeathAlarmSfx,
} from './sfx';

interface SnowballRoomMember extends BaseRoomMember {
  userId: number;
  name: string;
  emoji: string;
  colorHex: string;
  slotId: SnowballSlotId;
  role: SnowballRoleId;
  inMatch?: boolean;
}

export interface SnowballLobbyBroadcast {
  roomCode: string;
  hostUserId: number;
  hostName: string;
  hostEmoji: string;
  count: number;
  max: number;
  status: 'waiting' | 'started' | 'closed';
  scoreLeft?: number;
  scoreRight?: number;
  roster?: GameRosterSlot[];
}

interface SnowballArenaModalProps {
  isOpen: boolean;
  onClose: () => void;
  players: GamePlayerSummary[];
  currentUserId: number | null;
  qualityMode?: QualityMode;
  initialRoomCode?: string;
  initialIsHost?: boolean;
  onParticipationChange?: (participating: boolean, clientId: string) => void;
  onLobbyBroadcast?: (info: SnowballLobbyBroadcast) => void;
  onRewardEarned?: (earned: number, newPoints?: number) => void;
}

type ModalScreen = 'lobby' | 'playing' | 'result';
type PlayMode = 'solo' | 'online';

const FIXED_SNOWBALL_ROOM_CODE = '5555';
const BOT_NAMES_BLUE = ['บอทไททัน', 'บอทสโนว์', 'บอทโกโก้'];
const BOT_NAMES_RED = ['บอทฟรอสต์', 'บอทวิซาร์ด', 'บอทนินจา'];

function makeClientId(): string {
  return `sb_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export function SnowballArenaModal({
  isOpen,
  onClose,
  players,
  currentUserId,
  qualityMode = 'auto',
  initialRoomCode = '5555',
  initialIsHost = false,
  onParticipationChange,
  onLobbyBroadcast,
  onRewardEarned,
}: SnowballArenaModalProps) {
  const clientIdRef = useRef<string>(makeClientId());
  const mePlayer = useMemo(
    () => players.find((p) => p.id === currentUserId) ?? null,
    [players, currentUserId]
  );
  const mePlayerRef = useRef<GamePlayerSummary | null>(mePlayer);
  mePlayerRef.current = mePlayer;

  const [screen, setScreen] = useState<ModalScreen>('lobby');
  const screenRef = useRef<ModalScreen>('lobby');
  screenRef.current = screen;

  const [playMode, setPlayMode] = useState<PlayMode>(initialIsHost ? 'online' : 'solo');
  const playModeRef = useRef<PlayMode>(playMode);
  playModeRef.current = playMode;

  const [lobbyTab, setLobbyTab] = useState<'room' | 'leaderboard'>('room');
  const roomCode = FIXED_SNOWBALL_ROOM_CODE;
  const [mySlotId, setMySlotId] = useState<SnowballSlotId>('B1');
  const mySlotIdRef = useRef<SnowballSlotId>('B1');
  mySlotIdRef.current = mySlotId;

  const [myRole, setMyRole] = useState<SnowballRoleId>('sniper');
  const myRoleRef = useRef<SnowballRoleId>('sniper');
  myRoleRef.current = myRole;

  const [muted, setMuted] = useState<boolean>(false);
  const mutedRef = useRef<boolean>(false);
  mutedRef.current = muted;

  const [showVirtualPad, setShowVirtualPad] = useState<boolean>(() => !detectIsDesktopDevice());

  const [members, setMembers] = useState<SnowballRoomMember[]>([]);
  const membersRef = useRef<SnowballRoomMember[]>([]);
  membersRef.current = members;

  const [hostClientId, setHostClientId] = useState<string | null>(null);
  const hostClientIdRef = useRef<string | null>(null);
  hostClientIdRef.current = hostClientId;

  const [connected, setConnected] = useState<boolean>(false);
  const [pingMetrics, setPingMetrics] = useState<RoomNetworkMetrics>({
    rttMs: null,
    jitterMs: 0,
    quality: 'unknown',
  });

  const [leaderboard, setLeaderboard] = useState<SnowballLeaderboardEntry[]>([]);
  const [loadingLb, setLoadingLb] = useState<boolean>(false);

  // Discrete HUD snapshot (updated ~10 Hz, never per-frame React spam!)
  const [hudSnap, setHudSnap] = useState<{
    phase: SnowballMatchState['phase'];
    roundNumber: number;
    roundsWonBlue: number;
    roundsWonRed: number;
    roundTimerSec: number;
    blueAlive: number;
    redAlive: number;
    myHp: number;
    myMaxHp: number;
    myAmmo: number;
    myIsKo: boolean;
    myDashCd: number;
    mySkillCd: number;
    myHasGiant: boolean;
    myRole: SnowballRoleId;
  } | null>(null);

  const [finalMatchState, setFinalMatchState] = useState<SnowballMatchState | null>(null);
  const [rewardInfo, setRewardInfo] = useState<{ earned: number; capReached?: boolean } | null>(null);

  // Engine & Networking refs
  const arenaContainerRef = useRef<HTMLDivElement | null>(null);
  const hudOverlayRef = useRef<HTMLDivElement | null>(null);
  const sceneCtrlRef = useRef<Snowball3DSceneController | null>(null);
  const matchStateRef = useRef<SnowballMatchState | null>(null);
  const playersRef = useRef<GamePlayerSummary[]>(players);
  playersRef.current = players;
  const botMemRef = useRef<Record<SnowballSlotId, SnowballBotMemory>>(createBotMemoryMap());
  const roomCtrlRef = useRef<BaseRoomController<SnowballRoomMember> | null>(null);

  // Local + Remote control inputs
  const localInputRef = useRef<SnowballControlInput>({ ...EMPTY_SNOWBALL_INPUT });
  const remoteInputsRef = useRef<Partial<Record<SnowballSlotId, SnowballControlInput>>>({});
  const keysHeldRef = useRef<Set<string>>(new Set());
  const joyVecRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Touch Aim-Drag state for the Charge-Throw button
  const throwPointerIdRef = useRef<number | null>(null);
  const throwOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const lastPlayedFxSeqRef = useRef<number>(0);
  const resultRecordedRef = useRef<boolean>(false);

  const isHost =
    playMode === 'solo' ||
    !hostClientId ||
    hostClientId === clientIdRef.current;
  const isHostRef = useRef<boolean>(isHost);
  isHostRef.current = isHost;

  const onLobbyBroadcastRef = useRef(onLobbyBroadcast);
  onLobbyBroadcastRef.current = onLobbyBroadcast;
  const onParticipationChangeRef = useRef(onParticipationChange);
  onParticipationChangeRef.current = onParticipationChange;
  const onRewardEarnedRef = useRef(onRewardEarned);
  onRewardEarnedRef.current = onRewardEarned;

  // Build effective 6-slot lobby roster (humans + balanced bots)
  const effectiveLobbyRoster = useMemo<SnowballSlotConfig[]>(() => {
    const meName = mePlayer?.name || 'ผู้เล่น';
    const meEmoji = mePlayer?.emoji || '❄️';
    const meColor = mePlayer?.colorHex || '#38bdf8';

    const humanBySlot = new Map<SnowballSlotId, SnowballSlotConfig>();
    if (playMode === 'solo') {
      humanBySlot.set(mySlotId, {
        slotId: mySlotId,
        userId: currentUserId ?? 0,
        name: meName,
        emoji: meEmoji,
        colorHex: meColor,
        role: myRole,
        isBot: false,
      });
    } else {
      const list = members.length > 0 ? members : [
        {
          clientId: clientIdRef.current,
          userId: currentUserId ?? 0,
          name: meName,
          emoji: meEmoji,
          colorHex: meColor,
          slotId: mySlotId,
          role: myRole,
          joinedAt: Date.now(),
        },
      ];
      for (const m of list) {
        if (!humanBySlot.has(m.slotId)) {
          humanBySlot.set(m.slotId, {
            slotId: m.slotId,
            userId: m.userId,
            name: m.name,
            emoji: m.emoji,
            colorHex: m.colorHex,
            role: m.role,
            isBot: false,
          });
        }
      }
    }

    const usedHumanIds = new Set<number>();
    humanBySlot.forEach((h) => {
      if (h.userId > 0) usedHumanIds.add(h.userId);
    });
    const botFriends = players.filter((p) => !usedHumanIds.has(p.id));
    let botFriendCursor = 0;

    const result: SnowballSlotConfig[] = [];
    for (const team of ['blue', 'red'] as const) {
      const teamSlots = team === 'blue' ? BLUE_SNOWBALL_SLOTS : RED_SNOWBALL_SLOTS;
      const chosenRoles: SnowballRoleId[] = [];
      for (const sid of teamSlots) {
        const h = humanBySlot.get(sid);
        if (h) chosenRoles.push(h.role);
      }
      teamSlots.forEach((sid, idx) => {
        const human = humanBySlot.get(sid);
        if (human) {
          result.push(human);
        } else {
          const botRole = pickBalancedBotRole(chosenRoles, idx);
          chosenRoles.push(botRole);
          const spec = SNOWBALL_ROLES[botRole];
          const friend = botFriends[botFriendCursor++];
          result.push({
            slotId: sid,
            userId: friend?.id ?? 0,
            name: friend ? friend.name : team === 'blue' ? BOT_NAMES_BLUE[idx] : BOT_NAMES_RED[idx],
            emoji: friend?.emoji || spec.icon,
            colorHex: friend?.colorHex || (team === 'blue' ? '#38bdf8' : '#fb7185'),
            role: botRole,
            isBot: true,
          });
        }
      });
    }
    return result;
  }, [playMode, mySlotId, myRole, members, mePlayer, currentUserId, players]);

  const fetchLeaderboard = useCallback(async () => {
    setLoadingLb(true);
    try {
      const res = await fetch('/api/snowball', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.leaderboard)) {
          setLeaderboard(data.leaderboard);
        }
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingLb(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && lobbyTab === 'leaderboard') {
      fetchLeaderboard();
    }
  }, [isOpen, lobbyTab, fetchLeaderboard]);

  // Emit low-frequency island live-lobby broadcasts (Online rooms only; Solo bot practice never locks the arena!)
  const emitIslandLobby = useCallback(
    (status: 'waiting' | 'started' | 'closed', stateOverride?: SnowballMatchState | null) => {
      if (!onLobbyBroadcastRef.current) return;
      if (playModeRef.current === 'solo' && status !== 'closed') return;
      const st = stateOverride ?? matchStateRef.current;
      const rosterSlots: GameRosterSlot[] = effectiveLobbyRoster.map((r) => ({
        slotId: r.slotId,
        clientId: !r.isBot && r.slotId === mySlotIdRef.current ? clientIdRef.current : undefined,
        playerId: r.userId,
        name: r.name,
        emoji: r.emoji,
        team: getSnowballSlotTeam(r.slotId) === 'blue' ? 'left' : 'right',
        isBot: r.isBot,
      }));
      const humanCount =
        playModeRef.current === 'solo' ? 1 : Math.max(1, membersRef.current.length);

      onLobbyBroadcastRef.current({
        roomCode,
        hostUserId: currentUserId ?? 0,
        hostName: mePlayer?.name || 'ผู้เล่น',
        hostEmoji: mePlayer?.emoji || '❄️',
        count: humanCount,
        max: 6,
        status,
        scoreLeft: st ? st.roundsWonBlue : 0,
        scoreRight: st ? st.roundsWonRed : 0,
        roster: rosterSlots,
      });
    },
    [effectiveLobbyRoster, roomCode, currentUserId, mePlayer]
  );

  const emitIslandLobbyRef = useRef(emitIslandLobby);
  emitIslandLobbyRef.current = emitIslandLobby;

  // Notify modal host of local participation for single-session lock check
  useEffect(() => {
    if (!isOpen) {
      onParticipationChangeRef.current?.(false, clientIdRef.current);
      return;
    }
    onParticipationChangeRef.current?.(screen === 'playing', clientIdRef.current);
  }, [isOpen, screen]);

  // Play SFX for discrete physics FX events
  const playEventsSfx = useCallback((state: SnowballMatchState) => {
    if (mutedRef.current || state.events.length === 0) return;
    if (state.events[state.events.length - 1].seq < lastPlayedFxSeqRef.current) {
      lastPlayedFxSeqRef.current = 0;
    }
    for (const ev of state.events) {
      if (ev.seq <= lastPlayedFxSeqRef.current) continue;
      lastPlayedFxSeqRef.current = ev.seq;
      switch (ev.kind) {
        case 'throw':
          playSnowThrowSfx(false);
          break;
        case 'charge_throw':
          playSnowThrowSfx(true);
          break;
        case 'hit':
          playSnowHitSfx(Boolean(ev.value && ev.value >= 2));
          break;
        case 'fort_hit':
          playSnowHitSfx(false);
          break;
        case 'fort_break':
          playFortBreakSfx();
          break;
        case 'catch':
        case 'reflect':
          playPerfectCatchSfx();
          break;
        case 'ko':
          playKoFreezeSfx();
          break;
        case 'revive':
        case 'heal':
          playReviveChimeSfx();
          break;
        case 'skill':
          playSkillCastSfx();
          break;
        case 'round_win':
          playRoundWinSfx();
          break;
        case 'sudden_death':
          playSuddenDeathAlarmSfx();
          break;
        default:
          break;
      }
    }
  }, []);

  const playEventsSfxRef = useRef(playEventsSfx);
  playEventsSfxRef.current = playEventsSfx;

  // Record leaderboard stats + claim gold coin reward ONCE on match completion
  const handleMatchCompleted = useCallback(
    async (finalState: SnowballMatchState) => {
      if (resultRecordedRef.current) return;
      resultRecordedRef.current = true;
      setFinalMatchState(finalState);
      setScreen('result');

      const meActor = finalState.players.find((p) => p.slotId === mySlotIdRef.current);
      const iWon = Boolean(meActor && finalState.winnerTeam === meActor.team);
      if (iWon) {
        try {
          confetti({ particleCount: 90, spread: 72, origin: { y: 0.62 } });
        } catch {
          // ignore confetti errors
        }
      }

      if (isHostRef.current) {
        emitIslandLobby('closed', finalState);
      }

      if (currentUserId && currentUserId > 0 && meActor) {
        const gpScore = iWon ? 10 : 3;
        try {
          const [statRes, rewRes] = await Promise.all([
            sessionFetch('/api/snowball', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: currentUserId,
                userName: mePlayer?.name,
                userEmoji: mePlayer?.emoji,
                won: iWon,
                kos: meActor.kos,
                revives: meActor.revives,
                catches: meActor.catches,
                isMvp: finalState.mvpSlotId === meActor.slotId,
                role: meActor.role,
              }),
            }),
            sessionFetch('/api/rewards', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: currentUserId,
                type: 'snowball_finish',
                score: gpScore,
              }),
            }),
          ]);
          void statRes;
          if (rewRes.ok) {
            const rd = await rewRes.json();
            const earned = Number(rd.earned ?? 0);
            setRewardInfo({ earned, capReached: Boolean(rd.capReached) });
            if (earned > 0) {
              onRewardEarnedRef.current?.(earned, typeof rd.points === 'number' ? rd.points : undefined);
            }
          }
        } catch {
          // ignore network errors during result recording
        }
      }
    },
    [currentUserId, mePlayer, emitIslandLobby]
  );

  const handleMatchCompletedRef = useRef(handleMatchCompleted);
  handleMatchCompletedRef.current = handleMatchCompleted;

  // Connect BaseRoomController when Online mode is active
  useEffect(() => {
    if (!isOpen || playMode !== 'online') {
      if (roomCtrlRef.current) {
        roomCtrlRef.current.destroy();
        roomCtrlRef.current = null;
      }
      setConnected((prev) => (prev ? false : prev));
      setMembers((prev) => (prev.length === 0 ? prev : []));
      setHostClientId((prev) => (prev === null ? prev : null));
      return;
    }

    const meSnapshot = mePlayerRef.current;
    const meMember: SnowballRoomMember = {
      clientId: clientIdRef.current,
      userId: currentUserId ?? 0,
      name: meSnapshot?.name || 'ผู้เล่น',
      emoji: meSnapshot?.emoji || '❄️',
      colorHex: meSnapshot?.colorHex || '#38bdf8',
      slotId: mySlotIdRef.current,
      role: myRoleRef.current,
      joinedAt: Date.now(),
      isCreator: initialIsHost,
      isDesktop: detectIsDesktopDevice(),
      inMatch: screenRef.current === 'playing',
    };

    const ctrl = new BaseRoomController<SnowballRoomMember>({
      roomCode,
      topic: `snowball-room-${roomCode}`,
      localChannelName: `snowball_local_${roomCode}`,
      localBusMode: 'dual',
      me: meMember,
      events: ['sb_lobby_update', 'sb_start', 'sb_state', 'sb_input'],
      isMatchActive: () => screenRef.current === 'playing',
      getRoomStatus: () => (screenRef.current === 'playing' ? 'playing' : 'waiting'),
      onMembersChange: (list, hostId) => {
        setMembers(list);
        setHostClientId(hostId);
      },
      onConnectionStatus: (conn) => setConnected(conn),
      onPingUpdate: (m) => setPingMetrics(m),
      onEvent: (event, payload) => {
        if (event === 'sb_lobby_update') {
          const cid = String(payload.clientId || '');
          const slot = payload.slotId as SnowballSlotId;
          const role = payload.role as SnowballRoleId;
          if (!cid || !ALL_SNOWBALL_SLOTS.includes(slot)) return;
          setMembers((prev) =>
            prev.map((m) => (m.clientId === cid ? { ...m, slotId: slot, role } : m))
          );
        } else if (event === 'sb_start') {
          const initialState = payload.state as SnowballMatchState | undefined;
          if (initialState && screenRef.current !== 'playing') {
            matchStateRef.current = initialState;
            sceneCtrlRef.current?.resetFx();
            lastPlayedFxSeqRef.current = 0;
            resultRecordedRef.current = false;
            setRewardInfo(null);
            setFinalMatchState(null);
            setScreen('playing');
          }
        } else if (event === 'sb_input') {
          const slot = payload.slotId as SnowballSlotId;
          const inp = payload.input as SnowballControlInput | undefined;
          if (slot && inp && slot !== mySlotIdRef.current) {
            remoteInputsRef.current[slot] = inp;
          }
        } else if (event === 'sb_state') {
          if (isHostRef.current) return;
          const nextState = payload.state as SnowballMatchState | undefined;
          if (nextState) {
            matchStateRef.current = nextState;
            playEventsSfxRef.current(nextState);
            if (nextState.phase === 'match_over') {
              void handleMatchCompletedRef.current(nextState);
            }
          }
        }
      },
    });

    roomCtrlRef.current = ctrl;
    ctrl.connect();

    return () => {
      ctrl.destroy();
      roomCtrlRef.current = null;
    };
  }, [isOpen, playMode, roomCode, currentUserId, initialIsHost]);

  // Keep island live lobby heartbeat alive while waiting or playing (Host only)
  useEffect(() => {
    if (!isOpen || !isHost) return;
    if (screen === 'result') return;
    const status = screen === 'playing' ? 'started' : playMode === 'online' ? 'waiting' : null;
    if (!status) return;
    emitIslandLobbyRef.current(status);
    const iv = setInterval(() => {
      emitIslandLobbyRef.current(status);
    }, 4500);
    return () => clearInterval(iv);
  }, [isOpen, isHost, screen, playMode]);

  // Clear lobby banner cleanly on modal close if we were hosting
  const handleCloseModal = useCallback(() => {
    if (isHostRef.current) {
      emitIslandLobby('closed');
    }
    setScreen('lobby');
    onClose();
  }, [emitIslandLobby, onClose]);

  const handleSelectRole = useCallback((roleId: SnowballRoleId) => {
    setMyRole(roleId);
    if (playModeRef.current === 'online' && roomCtrlRef.current) {
      void roomCtrlRef.current.updateMyPresence({ role: roleId, slotId: mySlotIdRef.current });
      roomCtrlRef.current.broadcast('sb_lobby_update', {
        clientId: clientIdRef.current,
        slotId: mySlotIdRef.current,
        role: roleId,
      });
    }
  }, []);

  const handleSelectSlot = useCallback((targetSlot: SnowballSlotId) => {
    // Prevent jumping onto another human's slot in Online mode
    if (
      playModeRef.current === 'online' &&
      membersRef.current.some(
        (m) => m.slotId === targetSlot && m.clientId !== clientIdRef.current
      )
    ) {
      return;
    }
    const nextRole = myRoleRef.current;
    setMySlotId(targetSlot);
    if (playModeRef.current === 'online' && roomCtrlRef.current) {
      void roomCtrlRef.current.updateMyPresence({ slotId: targetSlot, role: nextRole });
      roomCtrlRef.current.broadcast('sb_lobby_update', {
        clientId: clientIdRef.current,
        slotId: targetSlot,
        role: nextRole,
      });
    }
  }, []);

  const handleStartMatch = useCallback(() => {
    const state = createSnowballMatchState(effectiveLobbyRoster);
    matchStateRef.current = state;
    botMemRef.current = createBotMemoryMap();
    remoteInputsRef.current = {};
    localInputRef.current = { ...EMPTY_SNOWBALL_INPUT };
    lastPlayedFxSeqRef.current = 0;
    resultRecordedRef.current = false;
    sceneCtrlRef.current?.resetFx();
    setRewardInfo(null);
    setFinalMatchState(null);
    setScreen('playing');

    if (playModeRef.current === 'online' && roomCtrlRef.current) {
      void roomCtrlRef.current.updateMyPresence({ inMatch: true });
      roomCtrlRef.current.broadcast('sb_start', { state });
    }
    emitIslandLobby('started', state);
  }, [effectiveLobbyRoster, emitIslandLobby]);

  // Keyboard bindings while playing
  useEffect(() => {
    if (!isOpen || screen !== 'playing') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }
      keysHeldRef.current.add(code);

      if ((code === 'KeyJ' || code === 'Enter') && !e.repeat) {
        localInputRef.current.throwCharging = true;
      }
      if ((code === 'Space' || code === 'KeyK') && !e.repeat) {
        localInputRef.current.dashSeq += 1;
      }
      if ((code === 'KeyE' || code === 'KeyQ' || code === 'KeyL') && !e.repeat) {
        localInputRef.current.skillSeq += 1;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      keysHeldRef.current.delete(code);
      if (code === 'KeyJ' || code === 'Enter') {
        if (localInputRef.current.throwCharging) {
          localInputRef.current.throwCharging = false;
          localInputRef.current.throwSeq += 1;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      keysHeldRef.current.clear();
    };
  }, [isOpen, screen]);

  // Main 60 FPS Game Loop (Simulation on Host + Real 3D Island Character 2.5D Oblique Arena)
  useEffect(() => {
    if (!isOpen || screen !== 'playing') return;
    const containerEl = arenaContainerRef.current;
    const hudEl = hudOverlayRef.current;
    const initState = matchStateRef.current;
    if (!containerEl || !hudEl || !initState) return;

    const appearances = resolveSnowballSlotAppearances(
      initState.players.map((p) => ({
        slotId: p.slotId,
        userId: p.userId,
        name: p.name,
        emoji: p.emoji,
        colorHex: p.colorHex,
        role: p.role,
        isBot: p.isBot,
      })),
      playersRef.current
    );

    const sceneCtrl = createSnowball3DArenaScene({
      container: containerEl,
      hudOverlay: hudEl,
      localSlotId: mySlotIdRef.current,
      appearances,
      initialState: initState,
      qualityMode,
    });
    sceneCtrlRef.current = sceneCtrl;

    let rafId = 0;
    let lastTimeMs = performance.now();
    let elapsedSec = 0;
    let lastNetSendMs = 0;
    let lastHudSig = '';

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      if (typeof document !== 'undefined' && document.hidden) {
        lastTimeMs = nowMs;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      elapsedSec += dt;

      const state = matchStateRef.current;
      if (!state) return;

      // Read combined keyboard + virtual joystick movement
      const keys = keysHeldRef.current;
      let mx = joyVecRef.current.x;
      let my = joyVecRef.current.y;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
      const mag = Math.hypot(mx, my);
      if (mag > 1) {
        mx /= mag;
        my /= mag;
      }
      localInputRef.current.moveX = mx;
      localInputRef.current.moveY = my;

      if (isHostRef.current) {
        const inputs: Partial<Record<SnowballSlotId, SnowballControlInput>> = {};
        for (const p of state.players) {
          if (p.slotId === mySlotIdRef.current) {
            inputs[p.slotId] = localInputRef.current;
          } else if (p.isBot) {
            inputs[p.slotId] = computeSnowballBotInput(
              state,
              p,
              botMemRef.current[p.slotId],
              dt
            );
          } else {
            inputs[p.slotId] = remoteInputsRef.current[p.slotId] ?? EMPTY_SNOWBALL_INPUT;
          }
        }
        stepSnowballMatch(state, inputs, dt);
        playEventsSfxRef.current(state);

        // Broadcast 20 Hz state snapshots in Online mode
        if (
          playModeRef.current === 'online' &&
          roomCtrlRef.current &&
          nowMs - lastNetSendMs >= 50
        ) {
          lastNetSendMs = nowMs;
          roomCtrlRef.current.broadcast('sb_state', { state });
        }

        if (state.phase === 'match_over') {
          if (playModeRef.current === 'online' && roomCtrlRef.current) {
            roomCtrlRef.current.broadcast('sb_state', { state });
          }
          void handleMatchCompletedRef.current(state);
          return;
        }
      } else if (
        playModeRef.current === 'online' &&
        roomCtrlRef.current &&
        nowMs - lastNetSendMs >= 33
      ) {
        lastNetSendMs = nowMs;
        roomCtrlRef.current.broadcast('sb_input', {
          slotId: mySlotIdRef.current,
          input: { ...localInputRef.current },
        });
      }

      // Render 2.5D Oblique 3D Arena with Real Island Characters
      sceneCtrl.renderFrame({
        state,
        localInput: localInputRef.current,
        elapsedSec,
        dt,
      });

      // Zero-Waste Discrete HUD Sync (re-renders React ONLY when a displayed number/state actually changes!)
      const me = state.players.find((p) => p.slotId === mySlotIdRef.current);
      const clockSec = Math.ceil(state.roundTimerSec);
      const blueAlive = state.players.filter((p) => p.team === 'blue' && !p.isKo).length;
      const redAlive = state.players.filter((p) => p.team === 'red' && !p.isKo).length;
      const myHp = me?.hp ?? 0;
      const myMaxHp = me?.maxHp ?? 3;
      const myAmmo = me?.ammo ?? 0;
      const myIsKo = Boolean(me?.isKo);
      const dashBucket = Math.ceil((me?.dashCooldown ?? 0) * 5);
      const skillBucket = Math.ceil((me?.skillCooldown ?? 0) * 5);
      const myHasGiant = Boolean(me?.hasGiantSnowball);
      const myRoleNow = me?.role ?? myRoleRef.current;

      const nextHudSig = `${state.phase}|${state.roundNumber}|${state.roundsWonBlue}|${state.roundsWonRed}|${clockSec}|${blueAlive}|${redAlive}|${myHp}|${myAmmo}|${myIsKo ? 1 : 0}|${dashBucket}|${skillBucket}|${myHasGiant ? 1 : 0}`;
      if (nextHudSig !== lastHudSig) {
        lastHudSig = nextHudSig;
        setHudSnap({
          phase: state.phase,
          roundNumber: state.roundNumber,
          roundsWonBlue: state.roundsWonBlue,
          roundsWonRed: state.roundsWonRed,
          roundTimerSec: state.roundTimerSec,
          blueAlive,
          redAlive,
          myHp,
          myMaxHp,
          myAmmo,
          myIsKo,
          myDashCd: dashBucket / 5,
          mySkillCd: skillBucket / 5,
          myHasGiant,
          myRole: myRoleNow,
        });
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      sceneCtrl.dispose();
      sceneCtrlRef.current = null;
    };
  }, [isOpen, screen, qualityMode]);

  // 3D Ground-Plane Raycast Hybrid Aim (Desktop Mouse)
  const updateCanvasMouseAim = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const pt = sceneCtrlRef.current?.clientToArena(e.clientX, e.clientY);
    if (!pt) return;
    localInputRef.current.hasManualAim = true;
    localInputRef.current.aimX = pt.x;
    localInputRef.current.aimY = pt.y;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    updateCanvasMouseAim(e);
    if (e.button === 2) {
      e.preventDefault();
      localInputRef.current.dashSeq += 1;
    } else if (e.button === 0) {
      localInputRef.current.throwCharging = true;
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (e.button === 0 && localInputRef.current.throwCharging) {
      localInputRef.current.throwCharging = false;
      localInputRef.current.throwSeq += 1;
    }
  };

  // Virtual Joystick handlers (Mobile + Mouse-drag friendly)
  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerIdRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOriginRef.current = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
    joyVecRef.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    const maxR = 34;
    const dx = e.clientX - joyOriginRef.current.x;
    const dy = e.clientY - joyOriginRef.current.y;
    const d = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, d);
    const ang = Math.atan2(dy, dx);
    const kx = d > 1 ? Math.cos(ang) * clamped : 0;
    const ky = d > 1 ? Math.sin(ang) * clamped : 0;
    joyVecRef.current = { x: kx / maxR, y: ky / maxR };
    setJoyKnob({ x: kx, y: ky });
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    joyPointerIdRef.current = null;
    joyVecRef.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
  };

  // Mobile / Button Hybrid-Aim Throw (Tap = Auto-Aim, Hold+Drag > 12px = 360° Precision Aim!)
  const handleThrowBtnDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    throwPointerIdRef.current = e.pointerId;
    throwOriginRef.current = { x: e.clientX, y: e.clientY };
    localInputRef.current.hasManualAim = false;
    localInputRef.current.throwCharging = true;
  };

  const handleThrowBtnMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (throwPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - throwOriginRef.current.x;
    const dy = e.clientY - throwOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= 12) {
      const me = matchStateRef.current?.players.find((p) => p.slotId === mySlotIdRef.current);
      if (me) {
        const ang = Math.atan2(dy, dx);
        localInputRef.current.hasManualAim = true;
        localInputRef.current.aimX = me.x + Math.cos(ang) * 320;
        localInputRef.current.aimY = me.y + Math.sin(ang) * 320;
      }
    }
  };

  const handleThrowBtnUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (throwPointerIdRef.current !== e.pointerId) return;
    throwPointerIdRef.current = null;
    if (localInputRef.current.throwCharging) {
      localInputRef.current.throwCharging = false;
      localInputRef.current.throwSeq += 1;
    }
  };

  if (!isOpen) return null;

  const myRoleSpec = SNOWBALL_ROLES[hudSnap?.myRole ?? myRole];
  const rosterForCheck = effectiveLobbyRoster.map((r) => ({ slotId: r.slotId, role: r.role }));

  // FULL-SCREEN HOKKAIDO OCEAN SNOW ISLET VIEWPORT WHEN PLAYING (Zero backdrop-blur, matching Soccer 3v3!)
  if (screen === 'playing') {
    return (
      <div
        key="snowball-playing-stage"
        className="fixed inset-0 z-50 bg-[#166494] select-none overflow-hidden text-slate-100"
        style={{ touchAction: 'none' }}
      >
        {/* 100% Full-Viewport 3D Ocean Snow Fort Islet + Raycast Pointer Surface */}
        <div
          onPointerMove={updateCanvasMouseAim}
          onPointerDown={handleCanvasPointerDown}
          onPointerUp={handleCanvasPointerUp}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 w-full h-full cursor-crosshair touch-none"
        >
          <div ref={arenaContainerRef} className="fixed inset-0 w-full h-full" />
        </div>

        {/* GPU-Composited Character HUD & Combat Popups Layer */}
        <div
          ref={hudOverlayRef}
          className="fixed inset-0 pointer-events-none z-10 overflow-hidden"
        />

        {/* Floating Top Broadcast Scoreboard HUD */}
        <div className="fixed top-2 sm:top-3 inset-x-2 sm:inset-x-4 pt-safe z-20 flex items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (isHostRef.current) emitIslandLobbyRef.current('closed');
                setScreen('lobby');
              }}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-950/85 hover:bg-amber-400 hover:text-slate-950 border border-amber-300/60 text-xs font-extrabold text-amber-100 cursor-pointer shadow"
            >
              ← ห้องรอ
            </button>
            <button
              type="button"
              onClick={handleCloseModal}
              className="px-2.5 py-1.5 rounded-xl bg-slate-950/85 hover:bg-rose-600 border border-rose-400/50 text-xs font-extrabold text-rose-200 hover:text-white cursor-pointer shadow"
            >
              🏝️ <span className="hidden sm:inline">เกาะหลัก</span>
            </button>
          </div>

          {/* Broadcast Score Bug */}
          <div className="pointer-events-auto bg-slate-950/90 border-2 border-sky-400 rounded-2xl px-3 sm:px-5 py-1.5 flex items-center gap-2 sm:gap-4 shadow-2xl">
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-sky-300">
              <span>🔵</span>
              <span className="hidden sm:inline">ทีมฟ้า</span>
              <span className="text-[10px] text-slate-400 hidden md:inline">
                ({hudSnap?.blueAlive ?? 3}/3)
              </span>
            </div>

            <div className="flex items-center gap-1.5 font-[family-name:var(--font-kanit)] text-lg sm:text-2xl font-black">
              <span className="px-2.5 py-0.5 rounded-lg bg-sky-500 text-slate-950 min-w-[30px] text-center">
                {hudSnap?.roundsWonBlue ?? 0}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-lg font-mono text-xs sm:text-sm border ${
                  hudSnap?.phase === 'sudden_death'
                    ? 'bg-rose-600 text-white border-white animate-pulse'
                    : 'bg-slate-900 text-amber-300 border-amber-400/50'
                }`}
              >
                ยก {hudSnap?.roundNumber ?? 1}/3 •{' '}
                {hudSnap?.phase === 'sudden_death'
                  ? '⚡ SD'
                  : formatTimer(hudSnap?.roundTimerSec ?? 60)}
              </span>
              <span className="px-2.5 py-0.5 rounded-lg bg-rose-500 text-white min-w-[30px] text-center">
                {hudSnap?.roundsWonRed ?? 0}
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-rose-300">
              <span className="text-[10px] text-slate-400 hidden md:inline">
                ({hudSnap?.redAlive ?? 3}/3)
              </span>
              <span className="hidden sm:inline">ทีมแดง</span>
              <span>🔴</span>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            {playMode === 'online' && (
              <RoomPingBadge
                rttMs={pingMetrics.rttMs}
                jitterMs={pingMetrics.jitterMs}
                hidden={!connected}
              />
            )}
            <button
              type="button"
              onClick={() => setShowVirtualPad((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer shadow ${
                showVirtualPad
                  ? 'bg-amber-400 text-slate-950 border-white'
                  : 'bg-slate-950/85 text-slate-200 border-slate-600'
              }`}
              title="เปิด/ปิดจอยจำลองบนจอ"
            >
              🎮
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-950/85 border border-slate-600 text-xs font-extrabold cursor-pointer shadow"
            >
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>

        {/* Desktop Controls Hint Pill */}
        {!showVirtualPad && (
          <div className="hidden lg:flex fixed bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
            <div className="bg-slate-950/85 border border-sky-400/50 rounded-full px-4 py-1.5 text-[11px] font-extrabold text-sky-100 flex items-center gap-3 shadow-xl">
              <span>🕹️ WASD เดิน</span>
              <span className="text-slate-500">|</span>
              <span>🎯 เมาส์เล็ง + คลิกซ้ายค้างชาร์จปา</span>
              <span className="text-slate-500">|</span>
              <span>💨 Space/คลิกขวา หลบ &amp; Perfect Catch</span>
              <span className="text-slate-500">|</span>
              <span>✨ E สกิลอาชีพ</span>
            </div>
          </div>
        )}

        {/* Floating Bottom Controls & Role Status */}
        <div className="fixed bottom-3 inset-x-3 pb-safe z-20 flex items-end justify-between gap-2 pointer-events-none">
          {/* Bottom-Left: Virtual Joystick (when toggled/mobile) + Compact Role Status Pill */}
          <div className="pointer-events-auto flex items-end gap-2.5">
            {showVirtualPad && (
              <div
                onPointerDown={handleJoyDown}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyUp}
                onPointerCancel={handleJoyUp}
                className="relative w-20 h-20 rounded-full bg-slate-950/75 border-2 border-sky-400/70 flex items-center justify-center touch-none cursor-grab shadow-xl"
              >
                <div
                  className="w-8 h-8 rounded-full bg-sky-400 border-2 border-white shadow pointer-events-none"
                  style={{ transform: `translate3d(${joyKnob.x}px, ${joyKnob.y}px, 0)` }}
                />
              </div>
            )}
            <div className="bg-slate-950/85 border border-slate-700/80 rounded-xl px-3 py-1.5 text-[11px] leading-tight shadow-xl">
              <div className="font-extrabold" style={{ color: myRoleSpec.accentHex }}>
                {myRoleSpec.icon} {myRoleSpec.nameTh}
              </div>
              <div className="text-rose-300 mt-0.5">
                {hudSnap?.myIsKo
                  ? '🧊 KO (รอ Medic ชุบ)'
                  : '❤️'.repeat(hudSnap?.myHp ?? myRoleSpec.maxHp)}
              </div>
              <div className="text-sky-200 mt-0.5">
                หิมะ: {'❄️'.repeat(hudSnap?.myAmmo ?? 3)}
                {hudSnap?.myHasGiant && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-black">
                    ☃️ บอลยักษ์!
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Bottom-Right: 3 Floating Action Buttons (Touch Hybrid-Aim + Desktop Cooldown HUD) */}
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onPointerDown={handleThrowBtnDown}
              onPointerMove={handleThrowBtnMove}
              onPointerUp={handleThrowBtnUp}
              onPointerCancel={handleThrowBtnUp}
              className="h-14 sm:h-15 px-3.5 sm:px-4 rounded-2xl bg-sky-600/95 active:bg-sky-500 border-2 border-sky-200 text-white font-extrabold text-xs sm:text-sm shadow-xl touch-none cursor-pointer flex flex-col items-center justify-center"
            >
              <span>{hudSnap?.myHasGiant ? '☃️ ปาบอลยักษ์' : '❄️ ชาร์จปา'}</span>
              <span className="text-[10px] text-sky-100 font-semibold">
                {showVirtualPad ? 'แตะ=Auto • ลาก=เล็ง' : 'คลิกซ้ายค้าง'}
              </span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                localInputRef.current.dashSeq += 1;
              }}
              disabled={(hudSnap?.myDashCd ?? 0) > 0.05}
              className={`h-14 sm:h-15 px-3 sm:px-4 rounded-2xl border-2 font-extrabold text-xs sm:text-sm shadow-xl touch-none flex flex-col items-center justify-center ${
                (hudSnap?.myDashCd ?? 0) > 0.05
                  ? 'bg-slate-900/90 border-slate-600 text-slate-400'
                  : 'bg-teal-600/95 active:bg-teal-500 border-teal-200 text-white cursor-pointer'
              }`}
            >
              <span>💨 หลบ / Catch</span>
              <span className="text-[10px] font-mono">
                {(hudSnap?.myDashCd ?? 0) > 0.05
                  ? `${hudSnap!.myDashCd.toFixed(1)}s`
                  : 'Space / RMB'}
              </span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                localInputRef.current.skillSeq += 1;
              }}
              disabled={(hudSnap?.mySkillCd ?? 0) > 0.05}
              className={`h-14 sm:h-15 px-3 sm:px-4 rounded-2xl border-2 font-extrabold text-xs sm:text-sm shadow-xl touch-none flex flex-col items-center justify-center ${
                (hudSnap?.mySkillCd ?? 0) > 0.05
                  ? 'bg-slate-900/90 border-slate-600 text-slate-400'
                  : 'bg-purple-600/95 active:bg-purple-500 border-purple-200 text-white cursor-pointer'
              }`}
            >
              <span>
                {myRoleSpec.icon} {myRoleSpec.skillNameTh}
              </span>
              <span className="text-[10px] font-mono">
                {(hudSnap?.mySkillCd ?? 0) > 0.05
                  ? `${hudSnap!.mySkillCd.toFixed(1)}s`
                  : 'ปุ่ม E • พร้อม!'}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      key={`snowball-modal-${screen}`}
      className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-1.5 sm:p-3 select-none"
    >
      <div className="w-full max-w-5xl max-h-[96vh] bg-slate-900 border-2 border-sky-400/70 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-gradient-to-r from-sky-950 via-slate-900 to-rose-950 border-b border-sky-500/35 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xl">❄️</span>
            <div className="min-w-0">
              <h2 className="font-[family-name:var(--font-kanit)] text-sm sm:text-base font-extrabold text-sky-200 truncate">
                ศึกปาหิมะ RPG (3v3 Dodgeball)
              </h2>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Best of 3 ยก • 5 อาชีพ RPG ล็อกก่อนแข่ง • เกาะป้อมหิมะฝั่งตะวันออก
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {playMode === 'online' && (
              <RoomPingBadge
                rttMs={pingMetrics.rttMs}
                jitterMs={pingMetrics.jitterMs}
                hidden={!connected}
              />
            )}
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold cursor-pointer"
              title={muted ? 'เปิดเสียง' : 'ปิดเสียง'}
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              onClick={handleCloseModal}
              className="px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
            >
              ✕ ออก
            </button>
          </div>
        </div>

        {/* SCREEN 1: LOBBY & ROLE SELECTION */}
        {screen === 'lobby' && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3.5">
            {/* Sub-Tabs & Play Mode */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl bg-slate-800 p-1 border border-slate-700 gap-1">
                <button
                  type="button"
                  onClick={() => setLobbyTab('room')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                    lobbyTab === 'room'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  ⚔️ จัดทีม &amp; เลือกอาชีพ
                </button>
                <button
                  type="button"
                  onClick={() => setLobbyTab('leaderboard')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                    lobbyTab === 'leaderboard'
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  🏆 อันดับศึกปาหิมะ
                </button>
              </div>

              {lobbyTab === 'room' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlayMode('solo')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border cursor-pointer ${
                      playMode === 'solo'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    🤖 โซโล่ 3v3 กับบอท
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayMode('online')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border cursor-pointer ${
                      playMode === 'online'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    🌐 ออนไลน์ 1–6 คน
                  </button>
                </div>
              )}
            </div>

            {lobbyTab === 'room' ? (
              <>
                {/* Single Shared Island Online Room Status (Zero extra Supabase room channels) */}
                {playMode === 'online' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-800/80 border border-sky-500/35 rounded-xl px-3 py-2 text-xs">
                    <span className="font-bold text-sky-300">
                      🌐 ห้องลานปาหิมะออนไลน์ (ห้องกลางเกาะ 1 ห้อง)
                    </span>
                    <span className="text-slate-300">
                      ผู้เล่นในห้อง <strong>{Math.max(1, members.length)}/6</strong> • ช่องว่างเติมบอทอัตโนมัติ
                    </span>
                  </div>
                )}

                {/* Team Blue vs Team Red 3v3 Roster */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(['blue', 'red'] as const).map((team) => {
                    const teamSlots = effectiveLobbyRoster.filter(
                      (r) => getSnowballSlotTeam(r.slotId) === team
                    );
                    const isBlue = team === 'blue';
                    return (
                      <div
                        key={team}
                        className={`rounded-xl border p-2.5 space-y-1.5 ${
                          isBlue
                            ? 'bg-sky-950/35 border-sky-500/45'
                            : 'bg-rose-950/35 border-rose-500/45'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-extrabold px-1">
                          <span className={isBlue ? 'text-sky-300' : 'text-rose-300'}>
                            {isBlue ? '🔵 ทีมฟ้า (ฝั่งซ้าย)' : '🔴 ทีมแดง (ฝั่งขวา)'}
                          </span>
                          <span className="text-[11px] text-slate-400">คลิกช่องว่างเพื่อย้ายฝั่ง</span>
                        </div>
                        {teamSlots.map((slot) => {
                          const spec = SNOWBALL_ROLES[slot.role];
                          const isMe = !slot.isBot && slot.slotId === mySlotId;
                          return (
                            <button
                              key={slot.slotId}
                              type="button"
                              onClick={() => handleSelectSlot(slot.slotId)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                                isMe
                                  ? 'bg-amber-400/20 border-amber-400 shadow'
                                  : slot.isBot
                                    ? 'bg-slate-900/65 border-slate-700/80 hover:border-slate-500'
                                    : 'bg-slate-800/85 border-slate-600'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-base">{slot.emoji}</span>
                                <div className="min-w-0">
                                  <div className="text-xs font-extrabold truncate">
                                    {slot.name}{' '}
                                    {isMe && (
                                      <span className="text-[10px] text-amber-300">(คุณ)</span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {slot.isBot ? 'บอท AI' : 'ผู้เล่นจริง'}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-xs font-bold" style={{ color: spec.accentHex }}>
                                  {spec.icon} {spec.shortNameTh}
                                </div>
                                <div className="text-[10px] text-rose-300">
                                  {'❤️'.repeat(spec.maxHp)}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {/* 5 RPG Role Picker (Locked in Lobby) */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className="font-extrabold text-amber-300">
                      🎭 เลือกอาชีพ RPG ของคุณ (ล็อกอาชีพตลอด 3 ยก!)
                    </span>
                    <span className="text-[11px] text-slate-400">
                      เลือกอิสระไม่จำกัดจำนวน ซ้ำอาชีพเดียวกันในทีมได้ทุกสาย!
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    {SNOWBALL_ROLE_LIST.map((roleId) => {
                      const spec = SNOWBALL_ROLES[roleId];
                      const selected = myRole === roleId;
                      const allowed = canSelectSnowballRole(rosterForCheck, mySlotId, roleId);
                      return (
                        <button
                          key={roleId}
                          type="button"
                          disabled={!allowed}
                          onClick={() => handleSelectRole(roleId)}
                          className={`rounded-xl border p-2.5 text-left transition flex flex-col justify-between gap-1.5 ${
                            selected
                              ? 'bg-sky-900/55 border-amber-400 ring-2 ring-amber-400/50 cursor-pointer'
                              : allowed
                                ? 'bg-slate-800/80 border-slate-700 hover:border-sky-400 cursor-pointer'
                                : 'bg-slate-900/60 border-slate-800 opacity-45 cursor-not-allowed'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-sm font-extrabold" style={{ color: spec.accentHex }}>
                                {spec.icon} {spec.shortNameTh}
                              </span>
                              <span className="text-[11px] font-bold text-rose-300">
                                HP {spec.maxHp}
                              </span>
                            </div>
                            <div className="text-[11px] font-bold text-slate-200 mt-0.5">
                              {spec.nameTh}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                              <strong className="text-slate-300">ติดตัว:</strong> {spec.passiveTh}
                            </p>
                          </div>
                          <div className="pt-1.5 border-t border-slate-700/70 text-[11px] leading-snug">
                            <span className="font-bold text-amber-300">
                              ✨ {spec.skillNameTh} ({spec.skillCooldownSec}s):
                            </span>{' '}
                            <span className="text-slate-300">{spec.skillDescTh}</span>
                            {!allowed && (
                              <div className="text-rose-400 font-bold mt-1">เต็มแล้ว (1/ทีม)</div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Rules Summary & Start CTA */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                  <div className="text-[11px] text-slate-300 space-y-0.5">
                    <div>
                      🎮 <strong>PC:</strong> WASD เดิน • ชี้เมาส์เล็ง + คลิกซ้ายค้างชาร์จปา • คลิกขวา/Space หลบหรือ <strong>Perfect Catch</strong> • E สกิล
                    </div>
                    <div>
                      📱 <strong>มือถือ:</strong> จอยซ้ายเดิน • กดปุ่มปาเฉยๆ=Auto-Aim หรือกดค้างลากเล็ง 360° • ไอเทมตกกลางเส้นทุก 15 วิ
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={handleStartMatch}
                    className={`w-full sm:w-auto px-6 py-3 rounded-xl font-[family-name:var(--font-kanit)] text-base font-black shadow-lg shrink-0 ${
                      isHost
                        ? 'bg-gradient-to-r from-sky-400 via-cyan-300 to-amber-300 text-slate-950 hover:brightness-110 cursor-pointer'
                        : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {isHost ? '❄️ เริ่มศึกปาหิมะ 3v3!' : '⏳ รอหัวห้องกดเริ่ม...'}
                  </button>
                </div>
              </>
            ) : (
              /* Leaderboard Tab */
              <div className="bg-slate-950/60 border border-slate-700 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-amber-300">🏆 ทำเนียบนักปาหิมะเกาะฮอกไกโด</h3>
                  <button
                    type="button"
                    onClick={fetchLeaderboard}
                    className="text-xs px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold cursor-pointer"
                  >
                    🔄 รีเฟรช
                  </button>
                </div>
                {loadingLb ? (
                  <p className="text-xs text-slate-400 py-6 text-center">กำลังโหลดอันดับ...</p>
                ) : leaderboard.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    ยังไม่มีสถิติ — ลงแข่งเป็นคนแรกของเกาะเลย! ❄️
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-1.5 px-2">#</th>
                          <th className="py-1.5 px-2">ผู้เล่น</th>
                          <th className="py-1.5 px-2">สายโปรด</th>
                          <th className="py-1.5 px-2 text-right">ชนะ</th>
                          <th className="py-1.5 px-2 text-right">KO</th>
                          <th className="py-1.5 px-2 text-right">ชุบเพื่อน</th>
                          <th className="py-1.5 px-2 text-right">Catch</th>
                          <th className="py-1.5 px-2 text-right">MVP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leaderboard.map((entry, idx) => {
                          const rSpec = SNOWBALL_ROLES[entry.favoriteRole] ?? SNOWBALL_ROLES.tank;
                          return (
                            <tr key={entry.userId} className="border-b border-slate-800/60">
                              <td className="py-1.5 px-2 font-black text-amber-300">{idx + 1}</td>
                              <td className="py-1.5 px-2 font-bold">
                                {entry.userEmoji} {entry.userName}
                              </td>
                              <td className="py-1.5 px-2" style={{ color: rSpec.accentHex }}>
                                {rSpec.icon} {rSpec.shortNameTh}
                              </td>
                              <td className="py-1.5 px-2 text-right font-extrabold text-emerald-300">
                                {entry.wins}/{entry.gamesPlayed}
                              </td>
                              <td className="py-1.5 px-2 text-right font-bold">{entry.totalKos}</td>
                              <td className="py-1.5 px-2 text-right text-emerald-300">
                                {entry.totalRevives}
                              </td>
                              <td className="py-1.5 px-2 text-right text-amber-300">
                                {entry.totalCatches}
                              </td>
                              <td className="py-1.5 px-2 text-right text-yellow-300 font-bold">
                                {entry.mvpCount}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SCREEN 3: MATCH RESULT & MVP */}
        {screen === 'result' && finalMatchState && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            <div
              className={`rounded-2xl p-4 text-center border-2 ${
                finalMatchState.winnerTeam === 'blue'
                  ? 'bg-sky-950/60 border-sky-400'
                  : 'bg-rose-950/60 border-rose-400'
              }`}
            >
              <div className="text-3xl">
                {finalMatchState.winnerTeam === 'blue' ? '🔵🏆❄️' : '🔴🏆❄️'}
              </div>
              <h3 className="font-[family-name:var(--font-kanit)] text-2xl font-black mt-1 text-white">
                {finalMatchState.winnerTeam === 'blue'
                  ? 'ทีมฟ้าคว้าชัยศึกปาหิมะ!'
                  : 'ทีมแดงคว้าชัยศึกปาหิมะ!'}
              </h3>
              <p className="text-sm font-bold text-amber-300 mt-0.5">
                สกอร์รวม {finalMatchState.roundsWonBlue} – {finalMatchState.roundsWonRed} ยก
              </p>

              {rewardInfo && (
                <div className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-400/20 border border-amber-400 text-amber-200 text-xs font-extrabold">
                  <GoldCoinIcon className="w-4 h-4" />
                  {rewardInfo.earned > 0
                    ? `ได้รับรางวัล +${rewardInfo.earned} GP!`
                    : 'รับโบนัสปาหิมะครบเพดานวันนี้แล้ว (25 GP/วัน)'}
                </div>
              )}
            </div>

            {/* MVP & Box Score Table */}
            <div className="bg-slate-950/70 border border-slate-700 rounded-xl p-3 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-1.5 px-2">ทีม / ผู้เล่น</th>
                    <th className="py-1.5 px-2">อาชีพ</th>
                    <th className="py-1.5 px-2 text-right">KO</th>
                    <th className="py-1.5 px-2 text-right">ดาเมจ</th>
                    <th className="py-1.5 px-2 text-right">ชุบเพื่อน</th>
                    <th className="py-1.5 px-2 text-right">Catch</th>
                  </tr>
                </thead>
                <tbody>
                  {finalMatchState.players.map((p) => {
                    const rSpec = SNOWBALL_ROLES[p.role];
                    const isMvp = finalMatchState.mvpSlotId === p.slotId;
                    return (
                      <tr
                        key={p.slotId}
                        className={`border-b border-slate-800/60 ${
                          isMvp ? 'bg-amber-400/10' : ''
                        }`}
                      >
                        <td className="py-1.5 px-2 font-bold">
                          <span className={p.team === 'blue' ? 'text-sky-300' : 'text-rose-300'}>
                            {p.team === 'blue' ? '🔵' : '🔴'}
                          </span>{' '}
                          {p.emoji} {p.name}{' '}
                          {isMvp && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black">
                              👑 MVP
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2" style={{ color: rSpec.accentHex }}>
                          {rSpec.icon} {rSpec.shortNameTh}
                        </td>
                        <td className="py-1.5 px-2 text-right font-extrabold text-white">
                          {p.kos}
                        </td>
                        <td className="py-1.5 px-2 text-right">{p.damageDealt}</td>
                        <td className="py-1.5 px-2 text-right text-emerald-300">{p.revives}</td>
                        <td className="py-1.5 px-2 text-right text-amber-300">{p.catches}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setScreen('lobby')}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-400 to-amber-300 text-slate-950 font-black text-sm shadow cursor-pointer"
              >
                🔄 แข่งใหม่อีกครั้ง
              </button>
              <button
                type="button"
                onClick={handleCloseModal}
                className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-sm cursor-pointer"
              >
                🏝️ กลับเกาะป้อมหิมะ
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
