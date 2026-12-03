/** Lightweight WebAudio SFX for Party Dice Board (zero external audio files). */

let sharedCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playBeep(
  freq: number,
  duration: number,
  type: OscillatorType,
  gainVal: number,
  delaySec = 0,
  endFreq?: number
): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainVal, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0005, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playDiceRollSfx(): void {
  [280, 340, 260, 410, 320, 480].forEach((f, idx) => {
    playBeep(f, 0.055, 'triangle', 0.07, idx * 0.055);
  });
}

export function playLadderClimbSfx(): void {
  [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, idx) => {
    playBeep(f, 0.14, 'sine', 0.09, idx * 0.065);
  });
}

export function playSlideDownSfx(): void {
  playBeep(680, 0.42, 'sawtooth', 0.06, 0, 175);
}

export function playGoodItemSfx(): void {
  playBeep(659.25, 0.12, 'triangle', 0.08, 0);
  playBeep(880, 0.18, 'triangle', 0.09, 0.09);
}

export function playTrapBonkSfx(): void {
  playBeep(220, 0.18, 'square', 0.07, 0, 110);
  playBeep(150, 0.22, 'sawtooth', 0.06, 0.12, 85);
}

export function playSwapWhooshSfx(): void {
  playBeep(320, 0.16, 'sine', 0.08, 0, 880);
  playBeep(880, 0.18, 'sine', 0.08, 0.14, 380);
}

export function playVictoryFanfareSfx(): void {
  [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, idx) => {
    playBeep(f, idx === 5 ? 0.55 : 0.14, 'triangle', 0.1, idx * 0.1);
  });
}
