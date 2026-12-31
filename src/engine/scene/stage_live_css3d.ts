/**
 * Pure TypeScript Three.js CSS3DRenderer Controller for the Stage-Side
 * Floating YouTube Live Countdown Screen ("จอ 3D ข้างเวที + Hybrid PiP").
 *
 * - Strictly ZERO React imports / ZERO React Hooks (architecture_boundaries.test.mjs).
 * - Strictly `pointer-events: none` on the 3D CSS3D layer & iframe so camera orbit,
 *   zoom, and tap-to-walk on the WebGL canvas NEVER get intercepted.
 * - Lazy-mounts the YouTube iframe ONLY when `enabled3d && videoId` (zero duplicate streams
 *   when the user switches to 2D PiP / Theater / Minimized mode).
 * - Performs back-face & distance culling so the video hides cleanly behind the 3D LED frame.
 */
import * as THREE from 'three';
import {
  CSS3DObject,
  CSS3DRenderer,
} from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import {
  CLOUD_GROUND_Y,
  CLOUD_LIVE_SCREEN_POS,
} from '@/festivals/new-year/catalog';

export interface StageLiveCss3dConfig {
  videoId: string;
  title?: string;
  enabled3d: boolean;
  muted: boolean;
}

export interface StageLiveCss3dDebugState {
  videoId: string;
  enabled3d: boolean;
  muted: boolean;
  isFrontVisible: boolean;
  hasActiveIframe: boolean;
  screenWorldPos: { x: number; y: number; z: number };
}

export interface StageLiveCss3dController {
  syncConfig: (cfg: StageLiveCss3dConfig) => void;
  resize: (width: number, height: number) => void;
  update: (camera: THREE.Camera, elapsed: number) => void;
  getDebugState: () => StageLiveCss3dDebugState;
  dispose: () => void;
}

export interface CreateStageLiveCss3dOptions {
  container: HTMLElement | null;
  initialWidth: number;
  initialHeight: number;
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

export function createStageLiveCss3dController(
  options: CreateStageLiveCss3dOptions
): StageLiveCss3dController {
  const {
    container,
    screenPos = {
      x: CLOUD_LIVE_SCREEN_POS.x,
      y: CLOUD_GROUND_Y + 4.2,
      z: CLOUD_LIVE_SCREEN_POS.z,
    },
    screenRotY = -0.38,
    worldWidth = 6.7,
    worldHeight = 3.78,
    maxVisibleDistance = 90,
  } = options;

  let curWidth = Math.max(1, options.initialWidth || 1280);
  let curHeight = Math.max(1, options.initialHeight || 720);

  // Offset slightly in front of `liveScreenFace` (local z = +0.195 vs +0.18) along front normal
  const normalX = Math.sin(screenRotY);
  const normalZ = Math.cos(screenRotY);
  const frontOffset = 0.2;
  const anchorBaseX = screenPos.x + normalX * frontOffset;
  const anchorBaseY = screenPos.y;
  const anchorBaseZ = screenPos.z + normalZ * frontOffset;

  let currentVideoId = '';
  let currentTitle = 'LIVE COUNTDOWN 2027';
  let currentEnabled3d = false;
  let currentMuted = true;
  let lastFrontVisible = false;
  let currentWorldY = anchorBaseY;

  let cssScene: THREE.Scene | null = null;
  let cssRenderer: CSS3DRenderer | null = null;
  let cssObj: CSS3DObject | null = null;
  let wrapperEl: HTMLDivElement | null = null;
  let iframeEl: HTMLIFrameElement | null = null;
  let mountedVideoId = '';
  let disposed = false;

  const canUseDom =
    typeof document !== 'undefined' && typeof window !== 'undefined' && Boolean(container);

  const sendYtCommand = (func: string, args: unknown[] = []) => {
    const win = iframeEl?.contentWindow;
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

  const unmountIframeOnly = () => {
    if (iframeEl && iframeEl.parentElement) {
      iframeEl.parentElement.removeChild(iframeEl);
    }
    iframeEl = null;
    mountedVideoId = '';
    if (cssObj) {
      cssObj.visible = false;
    }
    if (cssRenderer) {
      cssRenderer.domElement.style.display = 'none';
    }
  };

  const ensureCss3dMounted = (videoId: string, title: string, startMuted: boolean) => {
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

    if (!wrapperEl) {
      wrapperEl = document.createElement('div');
      wrapperEl.style.width = `${DOM_PIXEL_WIDTH}px`;
      wrapperEl.style.height = `${DOM_PIXEL_HEIGHT}px`;
      wrapperEl.style.background = '#000';
      wrapperEl.style.borderRadius = '8px';
      wrapperEl.style.overflow = 'hidden';
      wrapperEl.style.pointerEvents = 'none';
      wrapperEl.style.backfaceVisibility = 'hidden';
      wrapperEl.style.webkitBackfaceVisibility = 'hidden';

      cssObj = new CSS3DObject(wrapperEl);
      cssObj.position.set(anchorBaseX, anchorBaseY, anchorBaseZ);
      cssObj.rotation.set(0, screenRotY, 0);
      cssObj.scale.set(
        worldWidth / DOM_PIXEL_WIDTH,
        worldHeight / DOM_PIXEL_HEIGHT,
        1
      );
      cssScene.add(cssObj);
    }

    if (mountedVideoId !== videoId || !iframeEl) {
      if (iframeEl && iframeEl.parentElement) {
        iframeEl.parentElement.removeChild(iframeEl);
      }
      const nextIframe = document.createElement('iframe');
      nextIframe.src = `https://www.youtube.com/embed/${encodeURIComponent(
        videoId
      )}?autoplay=1&mute=${startMuted ? 1 : 0}&playsinline=1&rel=0&modestbranding=1&controls=0&enablejsapi=1`;
      nextIframe.title = title;
      nextIframe.allow =
        'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      nextIframe.style.width = '100%';
      nextIframe.style.height = '100%';
      nextIframe.style.border = '0';
      nextIframe.style.pointerEvents = 'none';
      wrapperEl.appendChild(nextIframe);
      iframeEl = nextIframe;
      mountedVideoId = videoId;
    }
  };

  const syncConfig = (cfg: StageLiveCss3dConfig) => {
    if (disposed) return;
    const cleanId = cfg.videoId.trim();
    const cleanTitle = cfg.title?.trim() || 'LIVE COUNTDOWN 2027';
    const prevMuted = currentMuted;
    const prevEnabled = currentEnabled3d;
    const prevId = currentVideoId;

    currentVideoId = cleanId;
    currentTitle = cleanTitle;
    currentEnabled3d = Boolean(cfg.enabled3d && cleanId);
    currentMuted = Boolean(cfg.muted);

    if (!currentEnabled3d) {
      unmountIframeOnly();
      lastFrontVisible = false;
      return;
    }

    const wasAlreadyMountedSameVideo =
      prevEnabled && prevId === currentVideoId && Boolean(iframeEl);

    ensureCss3dMounted(currentVideoId, currentTitle, currentMuted);

    if (wasAlreadyMountedSameVideo && prevMuted !== currentMuted) {
      if (!currentMuted) {
        sendYtCommand('unMute');
        sendYtCommand('setVolume', [100]);
        sendYtCommand('playVideo');
      } else {
        sendYtCommand('mute');
      }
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
    // Stay 100% locked to the 3D LED screen bobbing wave in cloudPlatform3d.ts
    currentWorldY = anchorBaseY + Math.sin(elapsed * 1.85) * 0.16;

    if (!currentEnabled3d || !currentVideoId) {
      lastFrontVisible = false;
      if (cssRenderer && cssRenderer.domElement.style.display !== 'none') {
        cssRenderer.domElement.style.display = 'none';
      }
      return;
    }

    const vis = computeStageLiveScreenVisibility({
      cameraPos: camera.position,
      screenPos: { x: anchorBaseX, y: currentWorldY, z: anchorBaseZ },
      screenRotY,
      maxVisibleDistance,
    });
    lastFrontVisible = vis.isFrontVisible;

    if (!cssRenderer || !cssScene || !cssObj) return;

    if (!vis.isFrontVisible) {
      cssObj.visible = false;
      if (cssRenderer.domElement.style.display !== 'none') {
        cssRenderer.domElement.style.display = 'none';
      }
      return;
    }

    cssObj.visible = true;
    cssObj.position.set(anchorBaseX, currentWorldY, anchorBaseZ);
    if (cssRenderer.domElement.style.display === 'none') {
      cssRenderer.domElement.style.display = '';
    }
    cssRenderer.render(cssScene, camera);
  };

  const getDebugState = (): StageLiveCss3dDebugState => ({
    videoId: currentVideoId,
    enabled3d: currentEnabled3d,
    muted: currentMuted,
    isFrontVisible: lastFrontVisible,
    hasActiveIframe: Boolean(iframeEl),
    screenWorldPos: { x: anchorBaseX, y: currentWorldY, z: anchorBaseZ },
  });

  const dispose = () => {
    disposed = true;
    unmountIframeOnly();
    if (cssRenderer && cssRenderer.domElement.parentElement) {
      cssRenderer.domElement.parentElement.removeChild(cssRenderer.domElement);
    }
    cssRenderer = null;
    cssScene = null;
    cssObj = null;
    wrapperEl = null;
    lastFrontVisible = false;
  };

  return {
    syncConfig,
    resize,
    update,
    getDebugState,
    dispose,
  };
}
