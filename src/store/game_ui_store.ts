import { useSyncExternalStore } from 'react';
import type {
  CameraMode,
  CameraStylePreset,
  IslandProximityState,
  MatchScoreHudState,
  MiniGameId,
  VirtualGamepadLayoutMode,
} from '@/types/game_types';
import type { GameLobbyBroadcastInfo } from '@/types/network_types';

/**
 * UI-Only State Snapshot bridging the 60 FPS Game Engine (`src/engine/`) with React HUD (`src/components/`).
 *
 * STRICT RULE: Never store per-frame 3D coordinates (`x`, `y`, `z`, `rotY`, `vx`, `vz`) here!
 * Only store discrete UI events/states (camera mode, scores, timers, coins, proximity flags, room list)
 * so React never re-renders at 60 FPS.
 */
export interface GameUiSnapshot {
  cameraMode: CameraMode;
  cameraPreset: CameraStylePreset;
  pointerLocked: boolean;
  isWalkingFree: boolean;
  walkingPlayerId: number | null;
  virtualGamepadMode: VirtualGamepadLayoutMode;
  coinsBalance: number;
  proximity: IslandProximityState;
  matchHud: MatchScoreHudState;
  activeLobbies: Partial<Record<MiniGameId, GameLobbyBroadcastInfo>>;
}

const DEFAULT_PROXIMITY: IslandProximityState = {
  nearGuard: false,
  nearCafe: false,
  nearFoodStall: false,
  nearQuestBoard: false,
  nearFortune: false,
  nearOcean: false,
  nearbyPlayer: null,
  nearGameZones: {},
};

const DEFAULT_MATCH_HUD: MatchScoreHudState = {
  activeGameId: null,
  phase: 'idle',
  scoreLeft: 0,
  scoreRight: 0,
  clockSec: 0,
  statusBanner: '',
};

export function createInitialGameUiSnapshot(): GameUiSnapshot {
  return {
    cameraMode: 'overview',
    cameraPreset: 'over_shoulder',
    pointerLocked: false,
    isWalkingFree: false,
    walkingPlayerId: null,
    virtualGamepadMode: 'hidden',
    coinsBalance: 0,
    proximity: { ...DEFAULT_PROXIMITY, nearGameZones: {} },
    matchHud: { ...DEFAULT_MATCH_HUD },
    activeLobbies: {},
  };
}

function shallowProximityEqual(a: IslandProximityState, b: IslandProximityState): boolean {
  if (
    a.nearGuard !== b.nearGuard ||
    a.nearCafe !== b.nearCafe ||
    a.nearFoodStall !== b.nearFoodStall ||
    a.nearQuestBoard !== b.nearQuestBoard ||
    a.nearFortune !== b.nearFortune ||
    a.nearOcean !== b.nearOcean ||
    (a.nearbyPlayer?.id ?? null) !== (b.nearbyPlayer?.id ?? null)
  ) {
    return false;
  }
  const keysA = Object.keys(a.nearGameZones) as MiniGameId[];
  const keysB = Object.keys(b.nearGameZones) as MiniGameId[];
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (Boolean(a.nearGameZones[k]) !== Boolean(b.nearGameZones[k])) return false;
  }
  return true;
}

type StoreListener = () => void;

export class GameUiStore {
  private state: GameUiSnapshot = createInitialGameUiSnapshot();
  private readonly listeners = new Set<StoreListener>();

  getState = (): GameUiSnapshot => this.state;

  subscribe = (listener: StoreListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  setState(patch: Partial<GameUiSnapshot>): void {
    let changed = false;
    const next: GameUiSnapshot = { ...this.state };

    for (const key of Object.keys(patch) as (keyof GameUiSnapshot)[]) {
      const nextVal = patch[key];
      if (nextVal !== undefined && !Object.is(this.state[key], nextVal)) {
        (next as unknown as Record<string, unknown>)[key] = nextVal;
        changed = true;
      }
    }

    if (!changed) return;
    this.state = next;
    this.emit();
  }

  setCameraState(patch: {
    cameraMode?: CameraMode;
    cameraPreset?: CameraStylePreset;
    pointerLocked?: boolean;
  }): void {
    this.setState(patch);
  }

  setWalkingPlayer(walkingPlayerId: number | null): void {
    const isWalkingFree = walkingPlayerId !== null;
    this.setState({
      walkingPlayerId,
      isWalkingFree,
      virtualGamepadMode: isWalkingFree ? 'island' : 'hidden',
    });
  }

  /**
   * Updates island proximity flags ONLY when boolean thresholds cross,
   * preventing per-frame React re-renders inside the 60 FPS game loop.
   */
  setProximityIfChanged(nextProx: Partial<IslandProximityState>): void {
    const merged: IslandProximityState = {
      ...this.state.proximity,
      ...nextProx,
      nearGameZones: nextProx.nearGameZones
        ? { ...this.state.proximity.nearGameZones, ...nextProx.nearGameZones }
        : this.state.proximity.nearGameZones,
    };
    if (shallowProximityEqual(this.state.proximity, merged)) return;
    this.state = { ...this.state, proximity: merged };
    this.emit();
  }

  setMatchHud(patch: Partial<MatchScoreHudState>): void {
    const merged: MatchScoreHudState = { ...this.state.matchHud, ...patch };
    if (
      merged.activeGameId === this.state.matchHud.activeGameId &&
      merged.phase === this.state.matchHud.phase &&
      merged.scoreLeft === this.state.matchHud.scoreLeft &&
      merged.scoreRight === this.state.matchHud.scoreRight &&
      merged.clockSec === this.state.matchHud.clockSec &&
      merged.statusBanner === this.state.matchHud.statusBanner
    ) {
      return;
    }
    this.state = { ...this.state, matchHud: merged };
    this.emit();
  }

  setActiveLobbies(activeLobbies: Partial<Record<MiniGameId, GameLobbyBroadcastInfo>>): void {
    this.state = { ...this.state, activeLobbies };
    this.emit();
  }

  reset(): void {
    this.state = createInitialGameUiSnapshot();
    this.emit();
  }
}

export const gameUiStore = new GameUiStore();

export function useGameUiStore<TSlice>(selector: (state: GameUiSnapshot) => TSlice): TSlice {
  return useSyncExternalStore(
    gameUiStore.subscribe,
    () => selector(gameUiStore.getState()),
    () => selector(gameUiStore.getState())
  );
}
