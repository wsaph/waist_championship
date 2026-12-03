'use client';

import React, { useEffect, useState } from 'react';
import { LockedArenaShowcaseModal } from '@/src/components/lobby/locked_arena_showcase_modal';
import { isViewerLockedOutOfActiveMatch } from '@/engine/entities/sports_zones_entity';
import type { GameModalHostProps } from '../types';
import { PartyBoardModal } from './PartyBoardModal';

export function PartyBoardModalHost({
  isOpen,
  session,
  onClose,
  players,
  currentUserId,
  externalLobbyInfo,
  onLobbyBroadcast,
  onRewardEarned,
}: GameModalHostProps) {
  const [isParticipatingLocally, setIsParticipatingLocally] = useState<boolean>(false);
  const [localClientId, setLocalClientId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsParticipatingLocally(false);
    }
  }, [isOpen]);

  const isLocked = isViewerLockedOutOfActiveMatch({
    lobby: externalLobbyInfo,
    viewerClientId: localClientId,
    viewerUserId: currentUserId,
    isCurrentlyPlayingLocally: isParticipatingLocally,
  });

  if (isLocked && externalLobbyInfo) {
    return (
      <LockedArenaShowcaseModal
        gameTitleTh="🎲 ศึกบอร์ดปาร์ตี้ทอยเต๋า (2–4 คน)"
        lobby={externalLobbyInfo}
        onClose={onClose}
      />
    );
  }

  return (
    <PartyBoardModal
      isOpen={isOpen}
      onClose={onClose}
      players={players}
      currentUserId={currentUserId}
      initialRoomCode={session.roomCode || '4444'}
      initialIsHost={session.isHost}
      onParticipationChange={(participating, clientId) => {
        setIsParticipatingLocally(participating);
        setLocalClientId(clientId);
      }}
      onLobbyBroadcast={(info) =>
        onLobbyBroadcast({
          roomCode: info.roomCode,
          hostUserId: info.hostUserId,
          hostName: info.hostName,
          hostEmoji: info.hostEmoji,
          count: info.count,
          max: info.max,
          status: info.status,
          roster: info.roster,
        })
      }
      onRewardEarned={(earned, newPoints) => onRewardEarned(earned, newPoints)}
    />
  );
}
