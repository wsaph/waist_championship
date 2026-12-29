import {
  getSharedSfxAudioContext,
  registerFestivalBgmTrack,
  type SynthBgmHelpers,
} from '@/engine/core/audio_manager';
import {
  NY_CONCERT_BGM_TRACK_ID,
  NY_DEFAULT_CONCERT_YT_ID,
  NY_DEFAULT_MIDNIGHT_YT_ID,
  NY_MIDNIGHT_BGM_TRACK_ID,
} from './catalog';

// Upbeat festive party synth notes (C Major / G Major New Year Eve Pop groove)
const C4 = 261.63;
const D4 = 293.66;
const E4 = 329.63;
const F4 = 349.23;
const G4 = 392.0;
const A4 = 440.0;
const B4 = 493.88;
const C5 = 523.25;
const D5 = 587.33;
const E5 = 659.25;
const F5 = 698.46;
const G5 = 783.99;
const A5 = 880.0;

// Energetic 128 BPM Thai New Year Dance Party synth fallback (four-on-the-floor kick + bounce bass + bright lead)
const CONCERT_LEAD = [
  E5, G5, A5, G5, E5, 0, D5, E5,
  G5, G5, A5, G5, E5, D5, C5, 0,
  F5, A5, G5, E5, D5, E5, G5, A5,
  G5, E5, D5, C5, D5, E5, G5, 0,
];
const CONCERT_BASS = [C4 / 2, A4 / 4, F4 / 2, G4 / 2];

// High-energy midnight EDM celebration arpeggio fallback
const MIDNIGHT_LEAD = [
  C5, E5, G5, A5, G5, E5, G5, A5,
  E5, G5, A5, G5, E5, D5, C5, D5,
  F5, A5, G5, E5, F5, A5, G5, E5,
  G5, A5, G5, E5, D5, E5, C5, 0,
];
const MIDNIGHT_BASS = [C4 / 2, F4 / 2, G4 / 2, A4 / 4];

function playDanceKick(audioCtx: AudioContext) {
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(145, now);
  osc.frequency.exponentialRampToValueAtTime(46, now + 0.11);
  gain.gain.setValueAtTime(0.11, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.14);
}

function onConcertSynthStep(stepIndex: number, { audioCtx, playTone }: SynthBgmHelpers) {
  const idx = stepIndex % CONCERT_LEAD.length;
  const lead = CONCERT_LEAD[idx];
  const bar = Math.floor(idx / 8);
  const beat = idx % 8;
  // Four-on-the-floor dance kick + offbeat clap/hat + bouncy bass!
  if (beat % 2 === 0) {
    playDanceKick(audioCtx);
  } else {
    playTone(CONCERT_BASS[bar % CONCERT_BASS.length] * 2, 0.14, 'sawtooth', 0.022);
    playTone(B4 * 3, 0.035, 'square', 0.007);
  }
  if (lead > 0) {
    playTone(lead, 0.17, 'triangle', 0.044);
    playTone(lead * 2, 0.09, 'sine', 0.012);
  }
}

function onMidnightSynthStep(stepIndex: number, { audioCtx, playTone }: SynthBgmHelpers) {
  const idx = stepIndex % MIDNIGHT_LEAD.length;
  const lead = MIDNIGHT_LEAD[idx];
  const bar = Math.floor(idx / 8);
  const beat = idx % 8;
  if (beat % 2 === 0) {
    playDanceKick(audioCtx);
  } else {
    playTone(MIDNIGHT_BASS[bar % MIDNIGHT_BASS.length] * 2, 0.14, 'sawtooth', 0.024);
  }
  if (lead > 0) {
    playTone(lead, 0.19, 'triangle', 0.048);
    playTone(lead * 1.5, 0.11, 'sine', 0.015);
  }
}

export function registerNewYearBgm(): void {
  registerFestivalBgmTrack({
    trackId: NY_CONCERT_BGM_TRACK_ID,
    youtubeVideoId: NY_DEFAULT_CONCERT_YT_ID,
    volume: 60,
    stepIntervalMs: 117, // ~128 BPM 16th/8th dance pulse
    onSynthStep: onConcertSynthStep,
  });
  registerFestivalBgmTrack({
    trackId: NY_MIDNIGHT_BGM_TRACK_ID,
    youtubeVideoId: NY_DEFAULT_MIDNIGHT_YT_ID,
    volume: 65,
    stepIntervalMs: 115,
    onSynthStep: onMidnightSynthStep,
  });
}

function withSfxCtx(fn: (ctx: AudioContext, now: number) => void): void {
  const ctx = getSharedSfxAudioContext();
  if (!ctx) return;
  try {
    fn(ctx, ctx.currentTime);
  } catch {
    // ignore WebAudio autoplay lock
  }
}

export function playCountdownBeepSfx(isMidnightZero = false): void {
  withSfxCtx((ctx, now) => {
    if (isMidnightZero) {
      // Triumphant 4-note midnight chord fanfare
      [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hz, now + i * 0.06);
        gain.gain.setValueAtTime(0.001, now + i * 0.06);
        gain.gain.linearRampToValueAtTime(0.11, now + i * 0.06 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.06 + 0.9);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.95);
      });
      return;
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  });
}

export function playFireworkLaunchSfx(volume = 0.04): void {
  withSfxCtx((ctx, now) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(1650 + Math.random() * 350, now + 0.42);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.44);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  });
}

export function playFireworkBoomSfx(intensity = 1): void {
  withSfxCtx((ctx, now) => {
    const dur = 0.48;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(580, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + dur);

    const gain = ctx.createGain();
    const peak = Math.min(0.16, 0.08 * intensity);
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  });
}

export function playFirecrackerSfx(
  kind: 'spinner' | 'pop_snap' | 'fountain' | 'string_cracker' | 'sparkler'
): void {
  withSfxCtx((ctx, now) => {
    if (kind === 'pop_snap') {
      // Sharp crisp garlic-popper SNAP!
      const len = Math.floor(ctx.sampleRate * 0.09);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.5);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1200, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      src.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      src.start(now);
      return;
    }

    if (kind === 'spinner') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.linearRampToValueAtTime(920, now + 0.65);
      osc.frequency.linearRampToValueAtTime(520, now + 1.3);
      g.gain.setValueAtTime(0.032, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 1.35);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.4);
      return;
    }

    if (kind === 'string_cracker') {
      // Rapid 7-pop firecracker string!
      for (let p = 0; p < 7; p++) {
        const t = now + p * 0.085 + Math.random() * 0.025;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(220 + Math.random() * 180, t);
        osc.frequency.exponentialRampToValueAtTime(60, t + 0.055);
        g.gain.setValueAtTime(0.085, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.065);
      }
      return;
    }

    // fountain or sparkler sizzle
    const dur = kind === 'fountain' ? 0.6 : 0.32;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(kind === 'fountain' ? 2400 : 4200, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
  });
}

export function playCheersClinkSfx(): void {
  withSfxCtx((ctx, now) => {
    [2217, 2960].forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + i * 0.015);
      g.gain.setValueAtTime(0.085, now + i * 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.42);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.015);
      osc.stop(now + 0.45);
    });
  });
}

export function playSuperstitionChimeSfx(step = 0): void {
  withSfxCtx((ctx, now) => {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const hz = scale[Math.abs(step) % scale.length];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz, now);
    g.gain.setValueAtTime(0.065, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  });
}
