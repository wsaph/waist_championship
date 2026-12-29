import dynamic from 'next/dynamic';
import type { FestivalModule } from '../types';
import { NEW_YEAR_DEFINITION, type NewYearWishItem } from './catalog';
import { registerNewYearBgm } from './bgm';
import { createNewYearCloudNightSky } from './sky3d';
import { createNewYearSceneController } from './sceneController';
import {
  newYearClientAdapter,
  type NewYearWishLaunchInput,
} from './clientAdapter';
import NewYearHudOverlay from './NewYearHudOverlay';

const DynamicNewYearWishModal = dynamic(() => import('./NewYearWishModal'), {
  ssr: false,
});

const DynamicNewYearAdminConsole = dynamic(() => import('./NewYearAdminConsole'), {
  ssr: false,
});

export const newYearFestivalModule: FestivalModule<
  NewYearWishItem,
  NewYearWishLaunchInput
> = {
  definition: NEW_YEAR_DEFINITION,
  registerBgm: registerNewYearBgm,
  clientAdapter: newYearClientAdapter,
  createSkyController: createNewYearCloudNightSky,
  createSceneController: createNewYearSceneController,
  ModalComponent: DynamicNewYearWishModal,
  OverlayComponent: NewYearHudOverlay,
  AdminConsoleComponent: DynamicNewYearAdminConsole,
};

export * from './catalog';
