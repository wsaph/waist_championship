import type { GameActionId } from '@/types/game_types';

export interface MoveAxes {
  x: number;
  z: number;
}

export interface ActionButtonListener {
  (action: GameActionId, pressed: boolean, freshPress: boolean): void;
}

function isEditableElementFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  const tag = active.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(active.isContentEditable)
  );
}

/**
 * Centralized hardware & virtual input aggregator (Keyboard + Mouse + Virtual Gamepad).
 * Pure TypeScript — zero React `useState` so 60 FPS reads cause zero component re-renders.
 */
export class InputManager {
  private readonly keysPressed = new Set<string>();
  private readonly virtualActionsHeld = new Set<GameActionId>();
  private readonly freshActions = new Set<GameActionId>();
  private readonly actionListeners = new Set<ActionButtonListener>();

  private virtualMoveX = 0;
  private virtualMoveZ = 0;
  private attached = false;
  private shouldIgnoreKeyboard?: () => boolean;

  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundWindowBlur: () => void;

  constructor(opts?: { shouldIgnoreKeyboard?: () => boolean }) {
    this.shouldIgnoreKeyboard = opts?.shouldIgnoreKeyboard;
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundWindowBlur = this.clearAll.bind(this);
  }

  public attachWindowListeners(): void {
    if (this.attached || typeof window === 'undefined') return;
    this.attached = true;
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundWindowBlur);
  }

  public detachWindowListeners(): void {
    if (!this.attached || typeof window === 'undefined') return;
    this.attached = false;
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundWindowBlur);
    this.clearAll();
  }

  public setIgnoreKeyboardPredicate(fn?: () => boolean): void {
    this.shouldIgnoreKeyboard = fn;
  }

  public isKeyPressed(codeOrKey: string): boolean {
    return this.keysPressed.has(codeOrKey) || this.keysPressed.has(codeOrKey.toLowerCase());
  }

  /**
   * Direct imperative feed from `virtual_gamepad.tsx` analog thumb stick (-1..+1).
   */
  public setVirtualJoystick(moveX: number, moveZ: number): void {
    this.virtualMoveX = Math.max(-1, Math.min(1, Number.isFinite(moveX) ? moveX : 0));
    this.virtualMoveZ = Math.max(-1, Math.min(1, Number.isFinite(moveZ) ? moveZ : 0));
  }

  public getVirtualJoystick(): MoveAxes {
    return { x: this.virtualMoveX, z: this.virtualMoveZ };
  }

  /**
   * Combined normalized movement vector from Keyboard (`WASD` / Arrow keys) + Virtual Gamepad.
   * `x` = right (+1) / left (-1), `z` = forward (+1) / backward (-1) in screen/camera convention,
   * while `rawStickZ` preserves top-down screen Y (-1 up, +1 down) for 2D/3D pitch modes.
   */
  public getCombinedMoveAxes(): { right: number; forward: number; rawStickZ: number } {
    const kbRight =
      (this.isKeyPressed('KeyD') || this.isKeyPressed('ArrowRight') || this.isKeyPressed('d') ? 1 : 0) -
      (this.isKeyPressed('KeyA') || this.isKeyPressed('ArrowLeft') || this.isKeyPressed('a') ? 1 : 0);
    const kbForward =
      (this.isKeyPressed('KeyW') || this.isKeyPressed('ArrowUp') || this.isKeyPressed('w') ? 1 : 0) -
      (this.isKeyPressed('KeyS') || this.isKeyPressed('ArrowDown') || this.isKeyPressed('s') ? 1 : 0);

    // On screen, dragging joystick UP gives virtualMoveZ < 0 -> forward > 0
    const stickRight = this.virtualMoveX;
    const stickForward = -this.virtualMoveZ;

    let right = Math.abs(stickRight) > 0.05 ? stickRight : kbRight;
    let forward = Math.abs(stickForward) > 0.05 ? stickForward : kbForward;

    const mag = Math.hypot(right, forward);
    if (mag > 1) {
      right /= mag;
      forward /= mag;
    }

    return {
      right,
      forward,
      rawStickZ: Math.abs(this.virtualMoveZ) > 0.05 ? this.virtualMoveZ : -kbForward,
    };
  }

  /**
   * Direct imperative feed from `virtual_gamepad.tsx` action buttons.
   */
  public setActionButton(action: GameActionId, pressed: boolean): void {
    const wasHeld = this.virtualActionsHeld.has(action);
    const isFresh = pressed && !wasHeld;
    if (pressed) {
      this.virtualActionsHeld.add(action);
      if (isFresh) {
        this.freshActions.add(action);
      }
    } else {
      this.virtualActionsHeld.delete(action);
    }
    this.actionListeners.forEach((listener) => {
      listener(action, pressed, isFresh);
    });
  }

  public isActionHeld(action: GameActionId): boolean {
    if (this.virtualActionsHeld.has(action)) return true;
    if (action === 'sprint') {
      return this.isKeyPressed('ShiftLeft') || this.isKeyPressed('ShiftRight');
    }
    if (action === 'jump' || action === 'interact') {
      return this.isKeyPressed('Space');
    }
    return false;
  }

  public consumeFreshAction(action: GameActionId): boolean {
    if (!this.freshActions.has(action)) return false;
    this.freshActions.delete(action);
    return true;
  }

  public onAction(listener: ActionButtonListener): () => void {
    this.actionListeners.add(listener);
    return () => {
      this.actionListeners.delete(listener);
    };
  }

  public clearAll(): void {
    this.keysPressed.clear();
    this.virtualActionsHeld.clear();
    this.freshActions.clear();
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
  }

  public dispose(): void {
    this.detachWindowListeners();
    this.actionListeners.clear();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (isEditableElementFocused() || this.shouldIgnoreKeyboard?.()) return;
    if (e.code) this.keysPressed.add(e.code);
    if (e.key) this.keysPressed.add(e.key.toLowerCase());

    if (e.code === 'Space' && !e.repeat) {
      this.freshActions.add('jump');
      this.freshActions.add('interact');
      this.actionListeners.forEach((fn) => fn('interact', true, true));
    }
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
      this.freshActions.add('sprint');
      this.actionListeners.forEach((fn) => fn('sprint', true, true));
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (e.code) this.keysPressed.delete(e.code);
    if (e.key) this.keysPressed.delete(e.key.toLowerCase());

    if (e.code === 'Space') {
      this.actionListeners.forEach((fn) => fn('interact', false, false));
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.actionListeners.forEach((fn) => fn('sprint', false, false));
    }
  }
}

export const globalInputManager = new InputManager();
