/**
 * Pure TypeScript Three.js CSS3DRenderer Multi-Screen Pool Controller for the
 * 8-Screen 2-Row (4×2) Panoramic Curved Left-Arc Live Countdown Video Wall
 * ("ผนังจอโค้ง 8 จอ 2 แถว · YouTube Live + Facebook Live + Hybrid PiP").
 *
 * - Strictly ZERO React imports / ZERO React Hooks (architecture_boundaries.test.mjs).
 * - Strictly `pointer-events: none` on the 3D CSS3D layer & iframes so camera orbit,
 *   zoom, and tap-to-walk on the WebGL canvas NEVER get intercepted.
 * - Single-channel audio guarantee: at most ONE slot (`activeSlot`) may ever be unmuted
 *   while all other live screens remain muted.
 * - 3-tier stream budget (`streamMode`):
 *   - `'all'`        : Mounts live iframes for all active slots (up to 8 screens).
 *   - `'active_row'` : Mounts live iframes for the 4-screen row containing `activeSlot` (Row 0 or Row 1).
 *   - `'single'`     : Mounts live iframe ONLY for `activeSlot` (default on `lite`/mobile).
 * - Unified YouTube + Facebook Live embed support (YouTube uses zero-reload `postMessage` mute;
 *   Facebook updates `plugins/video.php` `mute=0/1` cleanly per slot).
 * - Per-screen back-face & distance culling every frame.
 */
import * as THREE from 'three';
import {
  CSS3DObject,
  CSS3DRenderer,
} from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import {
  CLOUD_LIVE_SCREEN_SLOTS,
  LIVE_SCREEN_FRONT_OFFSET,
  LIVE_SCREEN_WORLD_H,
  LIVE_SCREEN_WORLD_W,
  buildLiveEmbedUrl,
  computeLiveScreenBobY,
  detectLiveStreamProvider,
  type LiveStreamProvider,
} from '@/festivals/new-year/catalog';

export type StageLiveStreamMode = 'all' | 'active_row' | 'single';

export interface StageLiveScreenInput {
  slot: number;
  provider?: LiveStreamProvider;
  videoId: string;
  title?: string;
}

export interface StageLiveCss3dConfig {
  /** Multi-screen list (slots 0..7 matching 4×2 CLOUD_LIVE_SCREEN_SLOTS). */
  screens?: ReadonlyArray<StageLiveScreenInput>;
  /** Selected channel slot (0..7) — ONLY this slot may unmute. */
  activeSlot?: number;
  /** Legacy single-screen fallback (maps to slot 0 when `screens` is omitted). */
  videoId?: string;
  title?: string;
  enabled3d: boolean;
  muted: boolean;
  /** 3-tier stream concurrency budget: 'all' (up to 8), 'active_row' (4 in active row), or 'single' (1). */
  streamMode?: StageLiveStreamMode;
  /** Legacy alias for `streamMode: 'single'` when `streamMode` is omitted. */
  singleStreamEcoMode?: boolean;
}

export interface StageLiveSlotDebugState {
  slot: number;
  row: number;
  col: number;
  provider: LiveStreamProvider;
  videoId: string;
  isWantedIframe: boolean;
  isMuted: boolean;
  isFrontVisible: boolean;
  hasActiveIframe: boolean;
  screenWorldPos: { x: number; y: number; z: number };
}

export interface StageLiveCss3dDebugState {
  videoId: string;
  provider: LiveStreamProvider;
  activeSlot: number;
  activeRow: number;
  enabled3d: boolean;
  muted: boolean;
  streamMode: StageLiveStreamMode;
  singleStreamEcoMode: boolean;
  activeScreenCount: number;
  isFrontVisible: boolean;
  hasActiveIframe: boolean;
  screenWorldPos: { x: number; y: number; z: number };
  slots: StageLiveSlotDebugState[];
}

export interface StageLiveCss3dController {
  syncConfig: (cfg: StageLiveCss3dConfig) => void;
  resize: (width: number, height: number) => void;
  update: (camera: THREE.Camera, elapsed: number) => void;
  getDebugState: () => StageLiveCss3dDebugState;
  dispose: () => void;
}

export interface StageLiveSlotPlacement {
  slot: number;
  row?: number;
  col?: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface CreateStageLiveCss3dOptions {
  container: HTMLElement | null;
  initialWidth: number;
  initialHeight: number;
  /** Custom slot placements (defaults to CLOUD_LIVE_SCREEN_SLOTS 8 curved-arc 4×2 slots). */
  slotPlacements?: ReadonlyArray<StageLiveSlotPlacement>;
  /** Legacy single-slot override (overrides slot 0 position when provided). */
  screenPos?: { x: number; y: number; z: number };
  screenRotY?: number;
  worldWidth?: number;
  worldHeight?: number;
  maxVisibleDistance?: number;
}

const DOM_PIXEL_WIDTH = 640;
const DOM_PIXEL_HEIGHT = 360;

/**
 * Pure geometric visibility check (front-face dot product + distance ceiling).
 * Exported & usable in headless Node tests without DOM.
 */
export function computeStageLiveScreenVisibility(params: {
  cameraPos: { x: number; y: number; z: number };
  screenPos: { x: number; y: number; z: number };
  screenRotY: number;
  maxVisibleDistance: number;
}): { isFrontVisible: boolean; dist: number; facingDot: number } {
  const { cameraPos, screenPos, screenRotY, maxVisibleDistance } = params;
  const dx = cameraPos.x - screenPos.x;
  const dy = cameraPos.y - screenPos.y;
  const dz = cameraPos.z - screenPos.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.001 || dist > maxVisibleDistance) {
    return { isFrontVisible: false, dist, facingDot: -1 };
  }
  // Local +Z front normal rotated around Y by screenRotY: (sin(rotY), 0, cos(rotY))
  const nx = Math.sin(screenRotY);
  const nz = Math.cos(screenRotY);
  const facingDot = (dx * nx + dz * nz) / dist;
  return {
    isFrontVisible: facingDot > 0.04,
    dist,
    facingDot,
  };
}

interface InternalSlotPoolEntry {
  slot: number;
  row: number;
  col: number;
  anchorBaseX: number;
  anchorBaseY: number;
  anchorBaseZ: number;
  rotY: number;
  currentWorldY: number;
  targetProvider: LiveStreamProvider;
  targetVideoId: string;
  targetTitle: string;
  isWantedIframe: boolean;
  isMuted: boolean;
  lastFrontVisible: boolean;
  cssObj: CSS3DObject | null;
  wrapperEl: HTMLDivElement | null;
  iframeEl: HTMLIFrameElement | null;
  mountedProvider: LiveStreamProvider;
  mountedVideoId: string;
  mountedMutedState: boolean;
}

export function createStageLiveCss3dController(
  options: CreateStageLiveCss3dOptions
): StageLiveCss3dController {
  const {
    container,
    worldWidth = LIVE_SCREEN_WORLD_W,
    worldHeight = LIVE_SCREEN_WORLD_H,
    maxVisibleDistance = 95,
  } = options;

  let curWidth = Math.max(1, options.initialWidth || 1280);
  let curHeight = Math.max(1, options.initialHeight || 720);

  const basePlacements: StageLiveSlotPlacement[] = options.slotPlacements
    ? options.slotPlacements.map((p) => ({ ...p }))
    : CLOUD_LIVE_SCREEN_SLOTS.map((s) => ({
        slot: s.slot,
        row: s.row,
        col: s.col,
        x: s.x,
        y: s.y,
        z: s.z,
        rotY: s.rotY,
      }));

  if (options.screenPos && basePlacements.length > 0) {
    basePlacements[0] = {
      ...basePlacements[0],
      x: options.screenPos.x,
      y: options.screenPos.y,
      z: options.screenPos.z,
      rotY:
        typeof options.screenRotY === 'number'
          ? options.screenRotY
          : basePlacements[0].rotY,
    };
  }

  const slotEntries: InternalSlotPoolEntry[] = basePlacements.map((p) => {
    const nx = Math.sin(p.rotY);
    const nz = Math.cos(p.rotY);
    return {
      slot: p.slot,
      row: typeof p.row === 'number' ? p.row : Math.floor(p.slot / 4),
      col: typeof p.col === 'number' ? p.col : p.slot % 4,
      anchorBaseX: p.x + nx * LIVE_SCREEN_FRONT_OFFSET,
      anchorBaseY: p.y,
      anchorBaseZ: p.z + nz * LIVE_SCREEN_FRONT_OFFSET,
      rotY: p.rotY,
      currentWorldY: p.y,
      targetProvider: 'youtube',
      targetVideoId: '',
      targetTitle: '',
      isWantedIframe: false,
      isMuted: true,
      lastFrontVisible: false,
      cssObj: null,
      wrapperEl: null,
      iframeEl: null,
      mountedProvider: 'youtube',
      mountedVideoId: '',
      mountedMutedState: true,
    };
  });

  let currentActiveSlot = 0;
  let currentActiveRow = 0;
  let currentEnabled3d = false;
  let currentMuted = true;
  let currentStreamMode: StageLiveStreamMode = 'all';
  let activeScreenCount = 0;

  let cssScene: THREE.Scene | null = null;
  let cssRenderer: CSS3DRenderer | null = null;
  let disposed = false;

  const canUseDom =
    typeof document !== 'undefined' && typeof window !== 'undefined' && Boolean(container);

  const sendYtCommand = (
    iframe: HTMLIFrameElement | null,
    func: string,
    args: unknown[] = []
  ) => {
    const win = iframe?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func,
          args,
        }),
        '*'
      );
    } catch {
      // Ignore pre-load postMessage errors
    }
  };

  const unmountSlotIframe = (entry: InternalSlotPoolEntry) => {
    if (entry.iframeEl && entry.iframeEl.parentElement) {
      entry.iframeEl.parentElement.removeChild(entry.iframeEl);
    }
    entry.iframeEl = null;
    entry.mountedVideoId = '';
    entry.mountedProvider = 'youtube';
    entry.mountedMutedState = true;
    if (entry.cssObj) {
      entry.cssObj.visible = false;
    }
  };

  const unmountAllIframes = () => {
    for (const entry of slotEntries) {
      unmountSlotIframe(entry);
      entry.lastFrontVisible = false;
    }
    if (cssRenderer) {
      cssRenderer.domElement.style.display = 'none';
    }
  };

  const ensureRendererAndSlotCssObj = (entry: InternalSlotPoolEntry) => {
    if (!canUseDom || !container || disposed) return;

    if (!cssScene) {
      cssScene = new THREE.Scene();
    }
    if (!cssRenderer) {
      cssRenderer = new CSS3DRenderer();
      cssRenderer.setSize(curWidth, curHeight);
      cssRenderer.domElement.style.position = 'absolute';
      cssRenderer.domElement.style.top = '0';
      cssRenderer.domElement.style.left = '0';
      cssRenderer.domElement.style.width = '100%';
      cssRenderer.domElement.style.height = '100%';
      cssRenderer.domElement.style.pointerEvents = 'none';
      cssRenderer.domElement.style.overflow = 'hidden';
      container.appendChild(cssRenderer.domElement);
    }

    if (!entry.wrapperEl) {
      const wrapper = document.createElement('div');
      wrapper.style.width = `${DOM_PIXEL_WIDTH}px`;
      wrapper.style.height = `${DOM_PIXEL_HEIGHT}px`;
      wrapper.style.background = '#000';
      wrapper.style.borderRadius = '8px';
      wrapper.style.overflow = 'hidden';
      wrapper.style.pointerEvents = 'none';
      wrapper.style.backfaceVisibility = 'hidden';
      wrapper.style.webkitBackfaceVisibility = 'hidden';

      const cssObj = new CSS3DObject(wrapper);
      cssObj.position.set(entry.anchorBaseX, entry.currentWorldY, entry.anchorBaseZ);
      cssObj.rotation.set(0, entry.rotY, 0);
      cssObj.scale.set(
        worldWidth / DOM_PIXEL_WIDTH,
        worldHeight / DOM_PIXEL_HEIGHT,
        1
      );
      cssObj.visible = false;
      cssScene.add(cssObj);

      entry.wrapperEl = wrapper;
      entry.cssObj = cssObj;
    }
  };

  const syncSlotIframe = (entry: InternalSlotPoolEntry) => {
    if (!entry.isWantedIframe || !entry.targetVideoId) {
      unmountSlotIframe(entry);
      return;
    }

    if (!canUseDom || !container || disposed) return;
    ensureRendererAndSlotCssObj(entry);
    if (!entry.wrapperEl) return;

    const sameMountedStream =
      Boolean(entry.iframeEl) &&
      entry.mountedVideoId === entry.targetVideoId &&
      entry.mountedProvider === entry.targetProvider;

    const nextEmbedUrl = buildLiveEmbedUrl({
      provider: entry.targetProvider,
      videoId: entry.targetVideoId,
      muted: entry.isMuted,
      controls: false,
    });

    if (!sameMountedStream) {
      if (entry.iframeEl && entry.iframeEl.parentElement) {
        entry.iframeEl.parentElement.removeChild(entry.iframeEl);
      }
      const nextIframe = document.createElement('iframe');
      nextIframe.src = nextEmbedUrl;
      nextIframe.title = entry.targetTitle || `LIVE COUNTDOWN จอ ${entry.slot + 1}`;
      nextIframe.allow =
        'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      nextIframe.style.width = '100%';
      nextIframe.style.height = '100%';
      nextIframe.style.border = '0';
      nextIframe.style.pointerEvents = 'none';
      entry.wrapperEl.appendChild(nextIframe);
      entry.iframeEl = nextIframe;
      entry.mountedProvider = entry.targetProvider;
      entry.mountedVideoId = entry.targetVideoId;
      entry.mountedMutedState = entry.isMuted;
    } else if (entry.mountedMutedState !== entry.isMuted) {
      if (entry.targetProvider === 'youtube') {
        if (!entry.isMuted) {
          sendYtCommand(entry.iframeEl, 'unMute');
          sendYtCommand(entry.iframeEl, 'setVolume', [100]);
          sendYtCommand(entry.iframeEl, 'playVideo');
        } else {
          sendYtCommand(entry.iframeEl, 'mute');
        }
      } else if (entry.iframeEl) {
        // Meta plugins/video.php has no cross-origin postMessage mute API; reload iframe with updated mute param
        entry.iframeEl.src = nextEmbedUrl;
      }
      entry.mountedMutedState = entry.isMuted;
    }
  };

  const syncConfig = (cfg: StageLiveCss3dConfig) => {
    if (disposed) return;

    const wantedBySlot = new Map<
      number,
      { provider: LiveStreamProvider; videoId: string; title: string }
    >();
    if (Array.isArray(cfg.screens)) {
      for (const s of cfg.screens) {
        const cleanId = String(s?.videoId ?? '').trim();
        if (!cleanId) continue;
        const slotIdx = Number(s.slot);
        if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx >= slotEntries.length) {
          continue;
        }
        wantedBySlot.set(slotIdx, {
          provider: detectLiveStreamProvider(cleanId, s.provider),
          videoId: cleanId,
          title: String(s.title ?? '').trim() || `LIVE COUNTDOWN จอ ${slotIdx + 1}`,
        });
      }
    } else {
      const legacyId = String(cfg.videoId ?? '').trim();
      if (legacyId) {
        wantedBySlot.set(0, {
          provider: detectLiveStreamProvider(legacyId),
          videoId: legacyId,
          title: String(cfg.title ?? '').trim() || 'LIVE COUNTDOWN 2027',
        });
      }
    }

    activeScreenCount = wantedBySlot.size;
    currentMuted = Boolean(cfg.muted);
    currentStreamMode =
      cfg.streamMode === 'all' ||
      cfg.streamMode === 'active_row' ||
      cfg.streamMode === 'single'
        ? cfg.streamMode
        : cfg.singleStreamEcoMode
          ? 'single'
          : 'all';
    currentEnabled3d = Boolean(cfg.enabled3d && activeScreenCount > 0);

    const requestedActive =
      typeof cfg.activeSlot === 'number' && Number.isInteger(cfg.activeSlot)
        ? cfg.activeSlot
        : 0;
    currentActiveSlot = wantedBySlot.has(requestedActive)
      ? requestedActive
      : (wantedBySlot.keys().next().value ?? 0);
    const activePoolEntry = slotEntries.find((e) => e.slot === currentActiveSlot);
    currentActiveRow = activePoolEntry ? activePoolEntry.row : Math.floor(currentActiveSlot / 4);

    if (!currentEnabled3d) {
      for (const entry of slotEntries) {
        const w = wantedBySlot.get(entry.slot);
        entry.targetProvider = w?.provider ?? 'youtube';
        entry.targetVideoId = w?.videoId ?? '';
        entry.targetTitle = w?.title ?? '';
        entry.isWantedIframe = false;
        entry.isMuted = true;
      }
      unmountAllIframes();
      return;
    }

    for (const entry of slotEntries) {
      const w = wantedBySlot.get(entry.slot);
      entry.targetProvider = w?.provider ?? 'youtube';
      entry.targetVideoId = w?.videoId ?? '';
      entry.targetTitle = w?.title ?? '';

      let shouldMount = false;
      if (w) {
        if (currentStreamMode === 'all') {
          shouldMount = true;
        } else if (currentStreamMode === 'active_row') {
          shouldMount = entry.row === currentActiveRow;
        } else {
          shouldMount = entry.slot === currentActiveSlot;
        }
      }
      entry.isWantedIframe = shouldMount;
      // Strict single-channel audio: ONLY activeSlot may be unmuted!
      entry.isMuted = !shouldMount || currentMuted || entry.slot !== currentActiveSlot;
      syncSlotIframe(entry);
    }
  };

  const resize = (width: number, height: number) => {
    curWidth = Math.max(1, width);
    curHeight = Math.max(1, height);
    if (cssRenderer) {
      cssRenderer.setSize(curWidth, curHeight);
    }
  };

  const update = (camera: THREE.Camera, elapsed: number) => {
    if (disposed) return;

    let anyFrontVisible = false;
    for (const entry of slotEntries) {
      // Lock 100% to the 3D LED screen bobbing wave in cloudPlatform3d.ts
      entry.currentWorldY = computeLiveScreenBobY(entry.anchorBaseY, entry.slot, elapsed);

      if (!currentEnabled3d || !entry.isWantedIframe || !entry.targetVideoId) {
        entry.lastFrontVisible = false;
        if (entry.cssObj) entry.cssObj.visible = false;
        continue;
      }

      const vis = computeStageLiveScreenVisibility({
        cameraPos: camera.position,
        screenPos: {
          x: entry.anchorBaseX,
          y: entry.currentWorldY,
          z: entry.anchorBaseZ,
        },
        screenRotY: entry.rotY,
        maxVisibleDistance,
      });
      entry.lastFrontVisible = vis.isFrontVisible;

      if (entry.cssObj) {
        entry.cssObj.visible = vis.isFrontVisible;
        if (vis.isFrontVisible) {
          entry.cssObj.position.set(
            entry.anchorBaseX,
            entry.currentWorldY,
            entry.anchorBaseZ
          );
        }
      }

      if (vis.isFrontVisible) {
        anyFrontVisible = true;
      }
    }

    if (!cssRenderer || !cssScene) return;

    if (!anyFrontVisible || !currentEnabled3d) {
      if (cssRenderer.domElement.style.display !== 'none') {
        cssRenderer.domElement.style.display = 'none';
      }
      return;
    }

    if (cssRenderer.domElement.style.display === 'none') {
      cssRenderer.domElement.style.display = '';
    }
    cssRenderer.render(cssScene, camera);
  };

  const getDebugState = (): StageLiveCss3dDebugState => {
    const activeEntry =
      slotEntries.find((e) => e.slot === currentActiveSlot) ?? slotEntries[0];
    return {
      videoId: activeEntry?.targetVideoId ?? '',
      provider: activeEntry?.targetProvider ?? 'youtube',
      activeSlot: currentActiveSlot,
      activeRow: currentActiveRow,
      enabled3d: currentEnabled3d,
      muted: currentMuted,
      streamMode: currentStreamMode,
      singleStreamEcoMode: currentStreamMode === 'single',
      activeScreenCount,
      isFrontVisible: activeEntry?.lastFrontVisible ?? false,
      hasActiveIframe: slotEntries.some((e) => Boolean(e.iframeEl)),
      screenWorldPos: activeEntry
        ? {
            x: activeEntry.anchorBaseX,
            y: activeEntry.currentWorldY,
            z: activeEntry.anchorBaseZ,
          }
        : { x: 0, y: 0, z: 0 },
      slots: slotEntries.map((e) => ({
        slot: e.slot,
        row: e.row,
        col: e.col,
        provider: e.targetProvider,
        videoId: e.targetVideoId,
        isWantedIframe: e.isWantedIframe,
        isMuted: e.isMuted,
        isFrontVisible: e.lastFrontVisible,
        hasActiveIframe: Boolean(e.iframeEl),
        screenWorldPos: {
          x: e.anchorBaseX,
          y: e.currentWorldY,
          z: e.anchorBaseZ,
        },
      })),
    };
  };

  const dispose = () => {
    disposed = true;
    unmountAllIframes();
    for (const entry of slotEntries) {
      entry.cssObj = null;
      entry.wrapperEl = null;
    }
    if (cssRenderer && cssRenderer.domElement.parentElement) {
      cssRenderer.domElement.parentElement.removeChild(cssRenderer.domElement);
    }
    cssRenderer = null;
    cssScene = null;
  };

  return {
    syncConfig,
    resize,
    update,
    getDebugState,
    dispose,
  };
}
