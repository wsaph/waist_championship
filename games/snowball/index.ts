import dynamic from 'next/dynamic';
import type { GameModalHostProps, GameModule } from '../types';
import { createSnowballIslandZone } from './islandZone3d';

const DynamicSnowballModalHost = dynamic<GameModalHostProps>(
  () => import('./ModalHost').then((m) => m.SnowballModalHost),
  { ssr: false }
);

export const snowballGameModule: GameModule = {
  definition: {
    id: 'snowball',
    nameTh: 'ศึกปาหิมะ RPG (3v3)',
    shortNameTh: 'ปาหิมะ RPG',
    emoji: '❄️',
    defaultRoomCode: '5555',
    realtimeEvent: 'snowball_lobby',
    busyStatusLabel: '❄️ กำลังดวลศึกปาหิมะ RPG 3v3...',
    singleSessionLock: true,
    proximitySource: 'own_zone',
    bannerBorderClass: 'border-sky-400',
    proximityBtnClass:
      'bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-400 text-slate-950 border-2 border-white animate-bounce',
    proximityIdleText: 'เข้าลานปาหิมะ RPG (3v3)',
    proximitySubText: '(5 อาชีพ RPG • Best of 3 • เติมบอทได้!)',
    rewardWinTitleTh: 'แชมป์ศึกปาหิมะ RPG!',
  },
  createIslandZone: createSnowballIslandZone,
  ModalComponent: DynamicSnowballModalHost,
};

export * from '@/engine/physics/snowball_physics';
export * from '@/engine/physics/snowball_ai';
export * from './islandZone3d';
