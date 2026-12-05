'use client';

/**
 * Lightweight procedural Web Audio SFX for Snowball RPG Dodgeball (3v3).
 * Zero external MP3 fetches; silently no-ops if AudioContext is unavailable or muted.
 */

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      sharedCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.14,
  delaySec = 0
): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // ignore Web Audio autoplay errors
  }
}

export function playSnowThrowSfx(charged = false): void {
  if (charged) {
    playTone(320, 680, 0.14, 'triangle', 0.16);
    playTone(540, 210, 0.12, 'sawtooth', 0.07, 0.04);
  } else {
    playTone(460, 220, 0.09, 'sine', 0.1);
  }
}

export function playSnowHitSfx(heavy = false): void {
  playTone(heavy ? 180 : 250, 75, heavy ? 0.18 : 0.12, 'triangle', heavy ? 0.2 : 0.13);
}

export function playFortBreakSfx(): void {
  playTone(210, 62, 0.22, 'sawtooth', 0.15);
  playTone(140, 50, 0.2, 'square', 0.08, 0.05);
}

export function playPerfectCatchSfx(): void {
  playTone(620, 980, 0.11, 'triangle', 0.16);
  playTone(980, 1420, 0.16, 'sine', 0.15, 0.06);
}

export function playKoFreezeSfx(): void {
  playTone(760, 240, 0.24, 'sawtooth', 0.14);
  playTone(520, 140, 0.28, 'triangle', 0.12, 0.08);
}

export function playReviveChimeSfx(): void {
  playTone(523.25, 587.33, 0.14, 'sine', 0.14, 0);
  playTone(659.25, 783.99, 0.16, 'sine', 0.15, 0.09);
  playTone(1046.5, 1174.66, 0.22, 'triangle', 0.16, 0.18);
}

export function playSkillCastSfx(): void {
  playTone(390, 820, 0.16, 'triangle', 0.13);
}

export function playRoundWinSfx(): void {
  playTone(523.25, 523.25, 0.12, 'triangle', 0.14, 0);
  playTone(659.25, 659.25, 0.12, 'triangle', 0.14, 0.11);
  playTone(783.99, 1046.5, 0.26, 'triangle', 0.16, 0.22);
}

export function playSuddenDeathAlarmSfx(): void {
  playTone(440, 330, 0.18, 'sawtooth', 0.14, 0);
  playTone(440, 330, 0.22, 'sawtooth', 0.14, 0.22);
}
