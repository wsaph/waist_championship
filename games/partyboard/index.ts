import dynamic from 'next/dynamic';
import type { GameModalHostProps, GameModule } from '../types';
import { createPartyBoardIslandZone } from './islandZone3d';

const DynamicPartyBoardModalHost = dynamic<GameModalHostProps>(
  () => import('./ModalHost').then((m) => m.PartyBoardModalHost),
  { ssr: false }
);

export const partyBoardGameModule: GameModule = {
  definition: {
    id: 'partyboard',
    nameTh: 'ศึกบอร์ดปาร์ตี้ทอยเต๋า (2–4 คน)',
    shortNameTh: 'บอร์ดปาร์ตี้',
    emoji: '🎲',
    defaultRoomCode: '4444',
    realtimeEvent: 'partyboard_lobby',
    busyStatusLabel: '🎲 กำลังดวลบอร์ดปาร์ตี้ทอยเต๋า...',
    singleSessionLock: true,
    proximitySource: 'own_zone',
    bannerBorderClass: 'border-amber-400',
    proximityBtnClass:
      'bg-gradient-to-r from-amber-400 via-yellow-300 to-rose-400 text-slate-950 border-2 border-white animate-bounce',
    proximityIdleText: 'เข้าซุ้มบอร์ดปาร์ตี้',
    proximitySubText: '(ทอยเต๋าลงช่อง 30 เป๊ะ ๆ 2–4 คน!)',
    rewardWinTitleTh: 'แชมป์บอร์ดปาร์ตี้ทอยเต๋า!',
  },
  createIslandZone: createPartyBoardIslandZone,
  ModalComponent: DynamicPartyBoardModalHost,
};

export * from '@/engine/physics/partyboard_rules';
export * from './islandZone3d';
