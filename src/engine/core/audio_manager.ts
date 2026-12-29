export type BgmTrack = 'arena' | 'christmas_is_you' | 'winter_sonata' | (string & {});

export const CHRISTMAS_IS_YOU_BGM_TRACK_ID = 'christmas_is_you' as const;
/** Verified embeddable YouTube Instrumental: All I Want For Christmas Is You (Piano Cover — Francesco Parrino) */
export const CHRISTMAS_IS_YOU_YT_ID = '0GJRdRBfGyA';

export const WINTER_SONATA_BGM_TRACK_ID = 'winter_sonata' as const;
/** Verified embeddable YouTube Instrumental: Winter Sonata OST — From the Beginning Until Now */
export const WINTER_SONATA_YT_ID = 'v6qtCmCNbbM';

export const DEFAULT_ISLAND_BGM_TRACK: BgmTrack = CHRISTMAS_IS_YOU_BGM_TRACK_ID;

export interface SynthBgmHelpers {
  audioCtx: AudioContext;
  playTone: (freq: number, duration: number, type: OscillatorType, gainVal: number) => void;
}

export interface FestivalBgmTrackSpec {
  trackId: string;
  youtubeVideoId?: string;
  volume?: number;
  stepIntervalMs: number;
  onSynthStep: (stepIndex: number, helpers: SynthBgmHelpers) => void;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  loadVideoById?: (videoId: string, startSeconds?: number) => void;
  cueVideoById?: (videoId: string, startSeconds?: number) => void;
  unMute: () => void;
  setVolume: (volume: number) => void;
  getPlayerState?: () => number;
}

interface YTGlobal {
  Player: new (
    elementId: string | HTMLElement,
    options: {
      width?: string | number;
      height?: string | number;
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (ev: { target: YTPlayerInstance }) => void;
        onStateChange?: (ev: { data: number; target: YTPlayerInstance }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const festivalTracks = new Map<string, FestivalBgmTrackSpec>();

let audioCtx: AudioContext | null = null;
let bgmTimer: number | null = null;
let step = 0;
let currentTrack: BgmTrack = 'arena';
let wantPlaying = false;

let ytPlayer: YTPlayerInstance | null = null;
let ytLoadedVideoId: string | null = null;
let ytTargetVideoId: string | null = null;
let ytReady = false;
let ytInitStarted = false;
let ytFailed = false;

const ARENA_MELODY = [
  698.46, 880.0, 1046.5, 0, 1174.66, 1046.5, 880.0, 783.99,
  698.46, 0, 587.33, 698.46, 880.0, 0, 783.99, 0,
  880.0, 1046.5, 1318.51, 0, 1174.66, 1046.5, 880.0, 698.46,
  783.99, 880.0, 698.46, 0, 587.33, 659.25, 698.46, 0,
];

const ARENA_SHIMMER = [
  1396.91, 0, 0, 1760.0, 0, 0, 1567.98, 0,
  1174.66, 0, 0, 1396.91, 0, 0, 1567.98, 0,
];

const ARENA_BASS = [
  174.61, 261.63, 146.83, 220.0, 196.0, 293.66, 130.81, 196.0,
  174.61, 261.63, 220.0, 329.63, 196.0, 261.63, 174.61, 174.61,
];

// Cheerful original holiday celesta/bell progression (offline fallback when YouTube IFrame is unavailable)
const CHRISTMAS_BELL_LEAD = [
  783.99, 987.77, 1174.66, 0, 1318.51, 1174.66, 987.77, 880.0,
  783.99, 0, 659.25, 783.99, 987.77, 0, 880.0, 0,
  1046.5, 1174.66, 1318.51, 0, 1174.66, 987.77, 880.0, 783.99,
  880.0, 987.77, 1174.66, 0, 987.77, 880.0, 783.99, 0,
];
const CHRISTMAS_CHORD_ARP = [
  392.0, 493.88, 587.33, 493.88, 329.63, 392.0, 493.88, 392.0,
  261.63, 329.63, 392.0, 329.63, 293.66, 369.99, 440.0, 369.99,
];

const CHRISTMAS_IS_YOU_TRACK_SPEC: FestivalBgmTrackSpec = {
  trackId: CHRISTMAS_IS_YOU_BGM_TRACK_ID,
  youtubeVideoId: CHRISTMAS_IS_YOU_YT_ID,
  volume: 48,
  stepIntervalMs: 240,
  onSynthStep: (stepIndex, { playTone: tone }) => {
    const lead = CHRISTMAS_BELL_LEAD[stepIndex % CHRISTMAS_BELL_LEAD.length];
    const arp = CHRISTMAS_CHORD_ARP[stepIndex % CHRISTMAS_CHORD_ARP.length];
    if (lead > 0) {
      tone(lead, 0.48, 'sine', 0.036);
      tone(lead * 2, 0.26, 'triangle', 0.01);
    }
    if (arp > 0) {
      tone(arp, 0.36, 'triangle', 0.022);
    }
  },
};

// Gentle original Hokkaido winter piano/celesta progression (offline fallback when YouTube IFrame is unavailable)
const WINTER_PIANO_LEAD = [
  587.33, 0, 659.25, 698.46, 880.0, 0, 783.99, 698.46,
  659.25, 0, 523.25, 587.33, 659.25, 0, 0, 0,
  466.16, 0, 587.33, 698.46, 783.99, 0, 698.46, 659.25,
  587.33, 0, 523.25, 587.33, 659.25, 0, 587.33, 0,
];
const WINTER_PIANO_ARP = [
  293.66, 349.23, 440.0, 349.23, 261.63, 329.63, 392.0, 329.63,
  233.08, 293.66, 349.23, 293.66, 220.0, 261.63, 329.63, 293.66,
];

const WINTER_SONATA_TRACK_SPEC: FestivalBgmTrackSpec = {
  trackId: WINTER_SONATA_BGM_TRACK_ID,
  youtubeVideoId: WINTER_SONATA_YT_ID,
  volume: 48,
  stepIntervalMs: 340,
  onSynthStep: (stepIndex, { playTone: tone }) => {
    const lead = WINTER_PIANO_LEAD[stepIndex % WINTER_PIANO_LEAD.length];
    const arp = WINTER_PIANO_ARP[stepIndex % WINTER_PIANO_ARP.length];
    if (lead > 0) {
      tone(lead, 0.72, 'sine', 0.036);
      tone(lead * 2, 0.38, 'triangle', 0.008);
    }
    if (arp > 0) {
      tone(arp, 0.56, 'triangle', 0.02);
    }
  },
};

const builtInYoutubeTracks = new Map<string, FestivalBgmTrackSpec>([
  [CHRISTMAS_IS_YOU_BGM_TRACK_ID, CHRISTMAS_IS_YOU_TRACK_SPEC],
  [WINTER_SONATA_BGM_TRACK_ID, WINTER_SONATA_TRACK_SPEC],
]);

function resolveTrackSpec(trackId: string): FestivalBgmTrackSpec | undefined {
  return festivalTracks.get(trackId) ?? builtInYoutubeTracks.get(trackId);
}

export function registerFestivalBgmTrack(spec: FestivalBgmTrackSpec): void {
  festivalTracks.set(spec.trackId, spec);
}

export function updateFestivalBgmYoutubeId(
  trackId: string,
  youtubeVideoId: string | undefined
): void {
  const existing = resolveTrackSpec(trackId);
  if (!existing) return;
  const normalized = (youtubeVideoId ?? '').trim() || undefined;
  if (existing.youtubeVideoId === normalized) return;
  festivalTracks.set(trackId, {
    ...existing,
    youtubeVideoId: normalized,
  });
  // Allow retrying YouTube playback when DJ switches away from a previously blocked video ID
  if (ytPlayer && ytReady && normalized) {
    ytFailed = false;
  }
  if (wantPlaying && currentTrack === trackId) {
    startBgm(trackId);
  }
}

export function getRegisteredFestivalBgmTrack(trackId: string): FestivalBgmTrackSpec | undefined {
  return resolveTrackSpec(trackId);
}

function stopSynthTimer() {
  if (bgmTimer !== null) {
    clearInterval(bgmTimer);
    bgmTimer = null;
  }
}

function ensureAudioCtx(): boolean {
  if (typeof window === 'undefined') return false;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return false;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return true;
}

function playTone(freq: number, duration: number, type: OscillatorType, gainVal: number) {
  if (!audioCtx || freq <= 0) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function startArenaSynth() {
  if (!ensureAudioCtx() || bgmTimer !== null) return;
  bgmTimer = window.setInterval(() => {
    const mel = ARENA_MELODY[step % ARENA_MELODY.length];
    const shimmer = ARENA_SHIMMER[step % ARENA_SHIMMER.length];
    const bass = ARENA_BASS[Math.floor(step / 2) % ARENA_BASS.length];
    if (mel > 0) playTone(mel, 0.24, 'sine', 0.042);
    if (shimmer > 0) playTone(shimmer, 0.18, 'triangle', 0.018);
    if (step % 2 === 0 && bass > 0) playTone(bass, 0.28, 'triangle', 0.032);
    step++;
  }, 215);
}

function startFestivalSynthFallback(spec: FestivalBgmTrackSpec) {
  if (!ensureAudioCtx() || !audioCtx || bgmTimer !== null) return;
  bgmTimer = window.setInterval(() => {
    if (!audioCtx) return;
    spec.onSynthStep(step, { audioCtx, playTone });
    step++;
  }, spec.stepIntervalMs);
}

function resolveDefaultYoutubeVideoId(trackId?: string): string | null {
  if (trackId) {
    const spec = resolveTrackSpec(trackId);
    if (spec?.youtubeVideoId) return spec.youtubeVideoId;
  }
  for (const spec of festivalTracks.values()) {
    if (spec.youtubeVideoId) return spec.youtubeVideoId;
  }
  for (const spec of builtInYoutubeTracks.values()) {
    if (spec.youtubeVideoId) return spec.youtubeVideoId;
  }
  return null;
}

function ensureYoutubePlayerBootstrapped(videoId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || ytFailed) return;
  ytTargetVideoId = videoId;
  if (ytInitStarted) return;
  ytInitStarted = true;

  let hostEl = document.getElementById('waist-yt-bgm-host');
  if (!hostEl) {
    const wrapper = document.createElement('div');
    wrapper.style.position = 'fixed';
    wrapper.style.left = '-9999px';
    wrapper.style.bottom = '0px';
    wrapper.style.width = '200px';
    wrapper.style.height = '113px';
    wrapper.style.opacity = '0.01';
    wrapper.style.pointerEvents = 'none';
    wrapper.style.zIndex = '-1';
    wrapper.setAttribute('aria-hidden', 'true');

    hostEl = document.createElement('div');
    hostEl.id = 'waist-yt-bgm-host';
    wrapper.appendChild(hostEl);
    document.body.appendChild(wrapper);
  }

  const createPlayer = () => {
    const initialVideoId = ytTargetVideoId || videoId;
    if (!window.YT?.Player || ytPlayer) return;
    try {
      ytLoadedVideoId = initialVideoId;
      ytPlayer = new window.YT.Player('waist-yt-bgm-host', {
        width: 200,
        height: 113,
        videoId: initialVideoId,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            ytReady = true;
            try {
              const activeSpec = resolveTrackSpec(currentTrack);
              ev.target.unMute();
              ev.target.setVolume(activeSpec?.volume ?? 55);
              if (wantPlaying && activeSpec?.youtubeVideoId) {
                stopSynthTimer();
                if (
                  ytLoadedVideoId !== activeSpec.youtubeVideoId &&
                  typeof ev.target.loadVideoById === 'function'
                ) {
                  ytLoadedVideoId = activeSpec.youtubeVideoId;
                  ev.target.loadVideoById(activeSpec.youtubeVideoId, 0);
                } else {
                  ev.target.playVideo();
                }
              }
            } catch {
              // ignore
            }
          },
          onStateChange: (ev) => {
            const activeSpec = resolveTrackSpec(currentTrack);
            if (ev.data === 0 && wantPlaying && activeSpec?.youtubeVideoId) {
              try {
                if (
                  ytLoadedVideoId !== activeSpec.youtubeVideoId &&
                  typeof ev.target.loadVideoById === 'function'
                ) {
                  ytLoadedVideoId = activeSpec.youtubeVideoId;
                  ev.target.loadVideoById(activeSpec.youtubeVideoId, 0);
                } else {
                  ev.target.seekTo(0, true);
                  ev.target.playVideo();
                }
              } catch {
                // ignore
              }
            }
          },
          onError: () => {
            ytFailed = true;
            const activeSpec = resolveTrackSpec(currentTrack);
            if (wantPlaying && activeSpec) {
              startFestivalSynthFallback(activeSpec);
            }
          },
        },
      });
    } catch {
      ytFailed = true;
      const activeSpec = resolveTrackSpec(currentTrack);
      if (wantPlaying && activeSpec) {
        startFestivalSynthFallback(activeSpec);
      }
    }
  };

  if (window.YT?.Player) {
    createPlayer();
    return;
  }

  const prevCallback = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => {
    if (typeof prevCallback === 'function') prevCallback();
    createPlayer();
  };

  if (!document.getElementById('waist-yt-iframe-api')) {
    const tag = document.createElement('script');
    tag.id = 'waist-yt-iframe-api';
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => {
      ytFailed = true;
      const activeSpec = resolveTrackSpec(currentTrack);
      if (wantPlaying && activeSpec) {
        startFestivalSynthFallback(activeSpec);
      }
    };
    document.head.appendChild(tag);
  }
}

export function preloadBgm(trackId?: string) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const videoId = resolveDefaultYoutubeVideoId(trackId);
  if (!videoId || ytFailed) return;

  if (ytPlayer && ytReady) {
    if (!wantPlaying && ytLoadedVideoId !== videoId && typeof ytPlayer.cueVideoById === 'function') {
      try {
        ytPlayer.cueVideoById(videoId, 0);
        ytLoadedVideoId = videoId;
      } catch {
        // ignore cue error
      }
    }
    return;
  }

  ensureYoutubePlayerBootstrapped(videoId);
}

export function isBgmPlaying(): boolean {
  return wantPlaying;
}

export function getCurrentBgmTrack(): BgmTrack {
  return currentTrack;
}

export function startBgm(track?: BgmTrack) {
  if (typeof window === 'undefined') return;
  if (track) currentTrack = track;
  wantPlaying = true;

  const festSpec = resolveTrackSpec(currentTrack);
  if (festSpec) {
    stopSynthTimer();
    if (!festSpec.youtubeVideoId || ytFailed) {
      startFestivalSynthFallback(festSpec);
      return;
    }
    ensureYoutubePlayerBootstrapped(festSpec.youtubeVideoId);
    if (ytPlayer && ytReady) {
      try {
        ytPlayer.unMute();
        ytPlayer.setVolume(festSpec.volume ?? 55);
        if (
          ytLoadedVideoId !== festSpec.youtubeVideoId &&
          typeof ytPlayer.loadVideoById === 'function'
        ) {
          ytLoadedVideoId = festSpec.youtubeVideoId;
          ytPlayer.loadVideoById(festSpec.youtubeVideoId, 0);
        } else {
          ytPlayer.playVideo();
        }
      } catch {
        startFestivalSynthFallback(festSpec);
      }
    }
    return;
  }

  if (ytPlayer && ytReady) {
    try {
      ytPlayer.pauseVideo();
    } catch {
      // ignore
    }
  }
  stopSynthTimer();
  startArenaSynth();
}

export function stopBgm() {
  wantPlaying = false;
  stopSynthTimer();
  if (ytPlayer && ytReady) {
    try {
      ytPlayer.pauseVideo();
    } catch {
      // ignore
    }
  }
}

function getSfxAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Shared singleton WebAudio context for mini-game SFX.
 * Prevents per-hit `new AudioContext()` allocation stalls & mobile 6-context cap dropouts.
 */
export function getSharedSfxAudioContext(): AudioContext | null {
  return getSfxAudioContext();
}

/** Playful water splash SFX when splashing friends or tossing yuzu into the Onsen */
export function playOnsenSplashSfx(): void {
  try {
    const ctx = getSfxAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Soft filtered noise burst for water spray
    const len = Math.floor(ctx.sampleRate * 0.28);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.095));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.25);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    // Cute water plop sine glide
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.11);
    oscGain.gain.setValueAtTime(0.09, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  } catch {
    // ignore WebAudio autoplay blocks
  }
}

/** Cozy rising bubbles SFX when stepping into the hot spring or dropping a Bath Bomb */
export function playOnsenBubbleSfx(): void {
  try {
    const ctx = getSfxAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [330, 440, 587.33, 783.99];
    freqs.forEach((f, idx) => {
      const start = now + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.82, start);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18, start + 0.1);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  } catch {
    // ignore
  }
}

/** Warm Japanese wind-chime / bell chord for daily Onsen check-in or Perfect Onsen Tamago */
export function playOnsenBellSfx(): void {
  try {
    const ctx = getSfxAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 880, 1174.66, 1318.51];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.58);
    });
  } catch {
    // ignore
  }
}

export function __resetBgmStateForTests(): void {
  stopSynthTimer();
  audioCtx = null;
  step = 0;
  currentTrack = 'arena';
  wantPlaying = false;
  ytPlayer = null;
  ytLoadedVideoId = null;
  ytTargetVideoId = null;
  ytReady = false;
  ytInitStarted = false;
  ytFailed = false;
}
