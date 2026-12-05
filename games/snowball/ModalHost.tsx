'use client';

import React, { useEffect, useState } from 'react';
import { LockedArenaShowcaseModal } from '@/src/components/lobby/locked_arena_showcase_modal';
import { isViewerLockedOutOfActiveMatch } from '@/engine/entities/sports_zones_entity';
import type { GameModalHostProps } from '../types';
import { SnowballArenaModal } from './SnowballArenaModal';

export function SnowballModalHost({
  isOpen,
  session,
  onClose,
  players,
  currentUserId,
  qualityMode,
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
        gameTitleTh="❄️ ศึกปาหิมะ RPG (3v3)"
        lobby={externalLobbyInfo}
        onClose={onClose}
      />
    );
  }

  return (
    <SnowballArenaModal
      isOpen={isOpen}
      onClose={onClose}
      players={players}
      currentUserId={currentUserId}
      qualityMode={qualityMode}
      initialRoomCode={session.roomCode || '5555'}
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
          scoreLeft: info.scoreLeft,
          scoreRight: info.scoreRight,
          roster: info.roster,
        })
      }
      onRewardEarned={(earned, newPoints) => onRewardEarned(earned, newPoints)}
    />
  );
}
