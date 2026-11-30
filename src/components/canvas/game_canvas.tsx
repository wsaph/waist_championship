'use client';

import React, { useEffect } from 'react';
import { globalInputManager, type InputManager } from '@/engine/core/input_manager';

export interface GameCanvasProps {
  canvasContainerRef: React.RefObject<HTMLDivElement | null>;
  labelsContainerRef: React.RefObject<HTMLDivElement | null>;
  inputManager?: InputManager;
  shouldIgnoreKeyboard?: () => boolean;
  className?: string;
  labelsClassName?: string;
}

/**
 * Single WebGL `<canvas>` & Projected DOM Label Layer wrapper (`game_canvas.tsx`).
 * Centralizes hardware input listener attachment on mount and deterministic cleanup
 * (detaching listeners, clearing InputManager state, and removing projected DOM tags) on unmount.
 */
export function GameCanvas({
  canvasContainerRef,
  labelsContainerRef,
  inputManager = globalInputManager,
  shouldIgnoreKeyboard,
  className = 'fixed inset-0 w-full h-full z-[1] touch-none cursor-grab active:cursor-grabbing',
  labelsClassName = 'fixed inset-0 pointer-events-none z-10 overflow-hidden',
}: GameCanvasProps) {
  useEffect(() => {
    inputManager.setIgnoreKeyboardPredicate(shouldIgnoreKeyboard);
  }, [inputManager, shouldIgnoreKeyboard]);

  useEffect(() => {
    const canvasHost = canvasContainerRef.current;
    const labelsHost = labelsContainerRef.current;
    inputManager.attachWindowListeners();

    return () => {
      inputManager.detachWindowListeners();
      if (labelsHost) {
        labelsHost.innerHTML = '';
      }
      if (canvasHost) {
        canvasHost.innerHTML = '';
      }
    };
  }, [canvasContainerRef, labelsContainerRef, inputManager]);

  return (
    <>
      <div ref={canvasContainerRef} className={className} />
      <div ref={labelsContainerRef} className={labelsClassName} />
    </>
  );
}
