'use client';

import React, { useEffect } from 'react';
import { globalInputManager, type InputManager } from '@/engine/core/input_manager';

export interface GameCanvasProps {
  canvasContainerRef: React.RefObject<HTMLDivElement | null>;
  css3dContainerRef?: React.RefObject<HTMLDivElement | null>;
  labelsContainerRef: React.RefObject<HTMLDivElement | null>;
  inputManager?: InputManager;
  shouldIgnoreKeyboard?: () => boolean;
  className?: string;
  css3dClassName?: string;
  labelsClassName?: string;
}

/**
 * Single WebGL `<canvas>`, Optional CSS3DRenderer Stage Layer & Projected DOM Label Layer (`game_canvas.tsx`).
 * Centralizes hardware input listener attachment on mount and deterministic cleanup
 * (detaching listeners, clearing InputManager state, and removing projected DOM tags) on unmount.
 */
export function GameCanvas({
  canvasContainerRef,
  css3dContainerRef,
  labelsContainerRef,
  inputManager = globalInputManager,
  shouldIgnoreKeyboard,
  className = 'fixed inset-0 w-full h-full z-[1] touch-none cursor-grab active:cursor-grabbing',
  css3dClassName = 'fixed inset-0 w-full h-full z-[5] pointer-events-none overflow-hidden',
  labelsClassName = 'fixed inset-0 pointer-events-none z-10 overflow-hidden',
}: GameCanvasProps) {
  useEffect(() => {
    inputManager.setIgnoreKeyboardPredicate(shouldIgnoreKeyboard);
  }, [inputManager, shouldIgnoreKeyboard]);

  useEffect(() => {
    const canvasHost = canvasContainerRef.current;
    const css3dHost = css3dContainerRef?.current ?? null;
    const labelsHost = labelsContainerRef.current;
    inputManager.attachWindowListeners();

    return () => {
      inputManager.detachWindowListeners();
      if (labelsHost) {
        labelsHost.innerHTML = '';
      }
      if (css3dHost) {
        css3dHost.innerHTML = '';
      }
      if (canvasHost) {
        canvasHost.innerHTML = '';
      }
    };
  }, [canvasContainerRef, css3dContainerRef, labelsContainerRef, inputManager]);

  return (
    <>
      <div ref={canvasContainerRef} className={className} />
      {css3dContainerRef && <div ref={css3dContainerRef} className={css3dClassName} />}
      <div ref={labelsContainerRef} className={labelsClassName} />
    </>
  );
}
