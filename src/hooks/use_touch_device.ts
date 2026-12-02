'use client';

import { useEffect, useState } from 'react';

export interface TouchDeviceCapabilities {
  /** True when the device reports a coarse primary pointer or touch points (e.g., Mobile, iPad, iPad Pro 12.9"). */
  isTouchDevice: boolean;
  /** True when the primary input mechanism is coarse (finger touch), used to hide PC-only Pointer Lock. */
  isCoarsePointer: boolean;
}

/**
 * SSR-safe hook detecting real touch & coarse-pointer capabilities across phones,
 * iPads (including 12.9" iPad Pro landscape >= 1280px), and desktop browsers.
 */
export function useTouchDevice(): TouchDeviceCapabilities {
  const [caps, setCaps] = useState<TouchDeviceCapabilities>({
    isTouchDevice: false,
    isCoarsePointer: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const coarseMql = window.matchMedia?.('(pointer: coarse)') ?? null;
    const anyCoarseMql = window.matchMedia?.('(any-pointer: coarse)') ?? null;

    const evaluate = () => {
      const primaryCoarse = Boolean(coarseMql?.matches);
      const anyCoarse = Boolean(anyCoarseMql?.matches);
      const maxTouch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
      const hasTouch = primaryCoarse || anyCoarse || maxTouch > 0;
      setCaps((prev) =>
        prev.isTouchDevice === hasTouch && prev.isCoarsePointer === primaryCoarse
          ? prev
          : { isTouchDevice: hasTouch, isCoarsePointer: primaryCoarse }
      );
    };

    evaluate();
    coarseMql?.addEventListener?.('change', evaluate);
    anyCoarseMql?.addEventListener?.('change', evaluate);
    return () => {
      coarseMql?.removeEventListener?.('change', evaluate);
      anyCoarseMql?.removeEventListener?.('change', evaluate);
    };
  }, []);

  return caps;
}
