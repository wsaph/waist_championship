/**
 * Pure TypeScript 60 FPS 3D-to-2D Tag Projection, 3-Tier Distance LOD,
 * Viewport Clamping & Cross-Category Anti-Overlap Manager.
 *
 * ZERO React imports / ZERO React state — mutates cached DOM CSS variables & classes only on change.
 */
import * as THREE from 'three';

export type IslandTagCategory =
  | 'me'
  | 'player'
  | 'sports_live'
  | 'sports'
  | 'landmark'
  | 'top7'
  | 'house'
  | 'vacant_house'
  | 'marker';

export interface IslandTagFrameConfig {
  camera: THREE.Camera;
  viewportWidth: number;
  viewportHeight: number;
  headerBottom: number;
  cameraMode: 'overview' | 'follow' | 'closeup';
  walkerPos: THREE.Vector3 | null;
  /** True when third-person follow camera is at a low street-level pitch (< 26°). */
  isStreetLevel?: boolean;
}

export interface IslandTagSubmitInput {
  el: HTMLElement;
  worldX: number;
  worldY: number;
  worldZ: number;
  category: IslandTagCategory;
  /** Full (expanded) pill width estimate in CSS px. */
  fullWidth?: number;
  /** Compact pill width estimate in CSS px. */
  compactWidth?: number;
  /** Pill height estimate in CSS px (used for top-edge header clamping & anti-overlap). */
  height?: number;
  /** Optional custom world distance below which full mode activates around walker. */
  nearWalkerRadius?: number;
  /** Force full (non-compact) regardless of distance (e.g. active guard prank or current player). */
  forceExpanded?: boolean;
  /** Never density-cull this tag even on crowded narrow mobile viewports. */
  neverCull?: boolean;
}

interface PendingTagItem {
  el: HTMLElement;
  x: number;
  y: number;
  origY: number;
  ndcZ: number;
  camDist: number;
  w: number;
  h: number;
  priority: number;
  compact: boolean;
  opacity: number;
  maxLiftPx: number;
  minY: number;
  neverCull: boolean;
  zIndexBase: number;
  culled: boolean;
}

interface CachedDomTagState {
  x: string;
  y: string;
  opacity: string;
  zIndex: string;
  compact: boolean;
  culled: boolean;
}

const CATEGORY_PRIORITY: Record<IslandTagCategory, number> = {
  me: 0,
  player: 1,
  sports_live: 1,
  sports: 2,
  landmark: 2,
  top7: 3,
  house: 3,
  vacant_house: 4,
  marker: 4,
};

const CATEGORY_Z_BASE: Record<IslandTagCategory, number> = {
  me: 180,
  sports_live: 145,
  player: 110,
  sports: 96,
  landmark: 94,
  top7: 88,
  house: 84,
  vacant_house: 76,
  marker: 74,
};

export interface IslandTagLayoutManager {
  beginFrame: (config: IslandTagFrameConfig) => void;
  submit: (input: IslandTagSubmitInput) => void;
  hideTag: (el: HTMLElement) => void;
  resolveAndApply: () => void;
}

function toggleClassSafe(el: HTMLElement, className: string, force: boolean): void {
  if (el.classList && typeof el.classList.toggle === 'function') {
    el.classList.toggle(className, force);
  }
}

function getStreetLevelCullDistance(category: IslandTagCategory, isMobile: boolean): number {
  switch (category) {
    case 'vacant_house':
    case 'marker':
      return isMobile ? 28 : 32;
    case 'house':
    case 'top7':
      return isMobile ? 34 : 42;
    case 'player':
      return isMobile ? 36 : 44;
    case 'landmark':
    case 'sports':
      return isMobile ? 50 : 60;
    case 'me':
    case 'sports_live':
    default:
      return Infinity;
  }
}

export function createIslandTagLayoutManager(): IslandTagLayoutManager {
  const projVec = new THREE.Vector3();
  const pending: PendingTagItem[] = [];
  const domCache = new WeakMap<HTMLElement, CachedDomTagState>();
  let prevActiveEls = new Set<HTMLElement>();
  let curFrameEls = new Set<HTMLElement>();

  let curCamera: THREE.Camera | null = null;
  let curCamX = 0;
  let curCamY = 0;
  let curCamZ = 0;
  let curVw = 1280;
  let curVh = 720;
  let curHeaderBottom = 64;
  let curCameraMode: 'overview' | 'follow' | 'closeup' = 'overview';
  let curWalkerPos: THREE.Vector3 | null = null;
  let curIsStreetLevel = false;

  const getCache = (el: HTMLElement): CachedDomTagState => {
    let st = domCache.get(el);
    if (!st) {
      st = { x: '', y: '', opacity: '', zIndex: '', compact: false, culled: false };
      domCache.set(el, st);
    }
    return st;
  };

  const applyHidden = (el: HTMLElement) => {
    const st = getCache(el);
    if (st.opacity !== '0') {
      el.style.opacity = '0';
      st.opacity = '0';
    }
    if (!st.culled) {
      toggleClassSafe(el, 'tag-culled', true);
      el.style.pointerEvents = 'none';
      st.culled = true;
    }
  };

  const beginFrame = (config: IslandTagFrameConfig) => {
    pending.length = 0;
    curCamera = config.camera;
    curCamX = config.camera.position.x;
    curCamY = config.camera.position.y;
    curCamZ = config.camera.position.z;
    curVw = Math.max(1, config.viewportWidth);
    curVh = Math.max(1, config.viewportHeight);
    curHeaderBottom = Math.max(44, config.headerBottom);
    curCameraMode = config.cameraMode;
    curWalkerPos = config.walkerPos;
    curIsStreetLevel = Boolean(config.isStreetLevel);
  };

  const submit = (input: IslandTagSubmitInput) => {
    if (!curCamera) return;
    const {
      el,
      worldX,
      worldY,
      worldZ,
      category,
      fullWidth = 172,
      compactWidth = 104,
      height = 30,
      nearWalkerRadius = 13.5,
      forceExpanded = false,
      neverCull = category === 'me' || category === 'sports_live',
    } = input;

    projVec.set(worldX, worldY, worldZ);
    projVec.project(curCamera);

    // Behind camera or clipped far past frustum
    if (projVec.z >= 1 || projVec.z < -1) {
      const staleIdx = pending.findIndex((item) => item.el === el);
      if (staleIdx >= 0) pending.splice(staleIdx, 1);
      applyHidden(el);
      return;
    }

    const rawX = (projVec.x * 0.5 + 0.5) * curVw;
    const rawY = (-projVec.y * 0.5 + 0.5) * curVh;

    // Cull genuinely off-screen tags so they don't pile onto screen borders
    if (rawX < -56 || rawX > curVw + 56 || rawY < -44 || rawY > curVh + 56) {
      const staleIdx = pending.findIndex((item) => item.el === el);
      if (staleIdx >= 0) pending.splice(staleIdx, 1);
      applyHidden(el);
      return;
    }

    const camDist = Math.hypot(curCamX - worldX, curCamY - worldY, curCamZ - worldZ);
    const walkerDist = curWalkerPos
      ? Math.hypot(curWalkerPos.x - worldX, curWalkerPos.z - worldZ)
      : Infinity;

    const isMobile = curVw < 768;
    const isNearWalker = walkerDist <= nearWalkerRadius;
    const streetLevelActive = curCameraMode === 'follow' && curIsStreetLevel;

    // Street-level horizon culling: hide far tags behind distant buildings so the skyline stays clean
    let streetFadeMult = 1;
    if (streetLevelActive && !neverCull && !forceExpanded && category !== 'me' && !isNearWalker) {
      const maxStreetDist = getStreetLevelCullDistance(category, isMobile);
      if (camDist > maxStreetDist) {
        applyHidden(el);
        return;
      }
      const fadeBand = 10;
      if (Number.isFinite(maxStreetDist) && camDist > maxStreetDist - fadeBand) {
        const t = Math.max(0, Math.min(1, (maxStreetDist - camDist) / fadeBand));
        streetFadeMult = 0.2 + t * 0.8;
      }
    }

    // 3-Tier Distance LOD:
    // - Tier 1 (Near): Walker is close OR camera is close -> Full expanded badge, opacity 1.0
    // - Tier 2 (Mid): Medium distance -> Full badge for close/medium in follow mode, compact in wide overview
    // - Tier 3 (Far / Overview): `.tag-compact` ON (icon + short title only), gentle distance fade
    let compact = false;
    let opacity = 1;

    if (forceExpanded || category === 'me') {
      compact = false;
      opacity = 1;
    } else if (isNearWalker) {
      compact = false;
      opacity = 1;
    } else if (curCameraMode === 'overview') {
      // In overview mode on the 164×112 Ring-Road Island, default camera is around (0, 44, 66) (~72-115u).
      // Zoomed-in (<= 32-40u) shows full status; mid/far shows crisp compact badges with gentle fade.
      const nearThresh = isMobile ? 32 : 40;
      const midThresh = isMobile ? 58 : 74;
      if (camDist <= nearThresh) {
        compact = false;
        opacity = 1;
      } else if (camDist <= midThresh) {
        compact = category !== 'sports_live';
        opacity = category === 'sports_live' ? 1 : 0.9;
      } else {
        compact = true;
        const fadeFactor = Math.max(0, Math.min(1, (camDist - midThresh) / 60));
        opacity = category === 'vacant_house' || category === 'marker'
          ? Math.max(0.54, 0.84 - fadeFactor * 0.28)
          : Math.max(0.66, 0.9 - fadeFactor * 0.22);
      }
    } else {
      // Follow / Close-up 3rd-person camera
      const nearThresh = streetLevelActive ? (isMobile ? 20 : 26) : isMobile ? 24 : 32;
      const farThresh = streetLevelActive ? (isMobile ? 32 : 40) : isMobile ? 40 : 52;
      if (camDist <= nearThresh) {
        compact = false;
        opacity = 1;
      } else if (camDist <= farThresh) {
        compact = category === 'vacant_house' || category === 'marker' || (isMobile && category === 'house');
        opacity = 0.94;
      } else {
        compact = true;
        const fadeFactor = Math.max(0, Math.min(1, (camDist - farThresh) / 52));
        opacity = Math.max(0.58, 0.88 - fadeFactor * 0.28);
      }
      opacity *= streetFadeMult;
    }

    const estW = Math.min(isMobile ? 140 : 200, compact ? compactWidth : fullWidth);
    const estH = compact ? Math.min(height, 26) : height;

    // Viewport Clamping:
    // - Never let tags float underneath the Header (minY = headerBottom + 12 + tagHeight since translate(-50%, -100%))
    // - Keep left/right padding >= 48px
    const padX = Math.max(48, Math.min(isMobile ? 74 : 104, estW * 0.5 + 8));
    const clampedX = Math.max(padX, Math.min(curVw - padX, rawX));
    const minY = curHeaderBottom + 12 + estH;
    const maxY = curVh - 14;
    const clampedY = Math.max(minY, Math.min(maxY, rawY));

    const nextItem: PendingTagItem = {
      el,
      x: clampedX,
      y: clampedY,
      origY: clampedY,
      ndcZ: projVec.z,
      camDist,
      w: estW,
      h: estH,
      priority: CATEGORY_PRIORITY[category],
      compact,
      opacity,
      maxLiftPx: category === 'me' ? 0 : category === 'player' ? 24 : 34,
      minY,
      neverCull,
      zIndexBase: CATEGORY_Z_BASE[category],
      culled: false,
    };
    const existingIdx = pending.findIndex((item) => item.el === el);
    if (existingIdx >= 0) {
      pending[existingIdx] = nextItem;
    } else {
      pending.push(nextItem);
    }
  };

  const resolveAndApply = () => {
    curFrameEls.clear();
    for (let i = 0; i < pending.length; i++) {
      curFrameEls.add(pending[i].el);
    }
    // Auto-hide any tag that was visible last frame but omitted this frame
    // (e.g. normal-island Fortune Booth / Houses / Sports Zones when switching into a Festival world!)
    for (const prevEl of prevActiveEls) {
      if (!curFrameEls.has(prevEl)) {
        applyHidden(prevEl);
      }
    }
    const swap = prevActiveEls;
    prevActiveEls = curFrameEls;
    curFrameEls = swap;

    if (pending.length === 0) return;

    // Closer & higher-priority tags claim screen space first
    pending.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.camDist - b.camDist;
    });

    const isMobile = curVw < 768;
    const isTablet = curVw >= 768 && curVw < 1280;
    const streetLevelActive = curCameraMode === 'follow' && curIsStreetLevel;
    // Cap simultaneous secondary labels so street-level skyline & narrow mobile screens stay clean
    const maxSecondaryCount = streetLevelActive
      ? isMobile
        ? 8
        : isTablet
          ? 14
          : 22
      : isMobile
        ? 14
        : isTablet
          ? 24
          : 44;
    let placedSecondary = 0;

    const placed: PendingTagItem[] = [];

    for (let i = 0; i < pending.length; i++) {
      const cur = pending[i];

      if (!cur.neverCull && cur.priority >= 3 && placedSecondary >= maxSecondaryCount) {
        cur.culled = true;
        applyHidden(cur.el);
        continue;
      }

      if (cur.maxLiftPx > 0) {
        let overlapCount = 0;
        let stillOverlapping = false;

        for (let pass = 0; pass < 2; pass++) {
          stillOverlapping = false;
          for (let j = 0; j < placed.length; j++) {
            const other = placed[j];
            const minDx = (cur.w + other.w) * 0.45;
            const minDy = (cur.h + other.h) * 0.56;
            if (Math.abs(cur.x - other.x) < minDx && Math.abs(cur.y - other.y) < minDy) {
              overlapCount++;
              const candidateY = Math.max(cur.minY, other.y - minDy - 3);
              if (cur.origY - candidateY <= cur.maxLiftPx && candidateY < cur.y) {
                cur.y = candidateY;
              } else {
                stillOverlapping = true;
              }
            }
          }
          if (!stillOverlapping) break;
        }

        // If densely stacked on mobile/tablet or along the street-level horizon, hide lower-priority tags cleanly
        const shouldCullOverlap =
          !cur.neverCull &&
          stillOverlapping &&
          ((isMobile && cur.priority >= 2) ||
            (isTablet && cur.priority >= 3) ||
            (streetLevelActive && cur.priority >= 3) ||
            (cur.priority >= 4 && overlapCount >= 1));

        if (shouldCullOverlap) {
          cur.culled = true;
          applyHidden(cur.el);
          continue;
        }
      }

      placed.push(cur);
      if (cur.priority >= 3) placedSecondary++;

      const st = getCache(cur.el);
      const nextX = `${cur.x.toFixed(1)}px`;
      const nextY = `${cur.y.toFixed(1)}px`;
      const nextOpacity = cur.opacity.toFixed(2);
      const nextZ = String(
        cur.priority === 0
          ? 180
          : Math.max(1, Math.round(cur.zIndexBase - Math.min(40, cur.camDist * 0.4)))
      );

      if (st.x !== nextX) {
        cur.el.style.setProperty('--tag-x', nextX);
        st.x = nextX;
      }
      if (st.y !== nextY) {
        cur.el.style.setProperty('--tag-y', nextY);
        st.y = nextY;
      }
      if (st.compact !== cur.compact) {
        toggleClassSafe(cur.el, 'tag-compact', cur.compact);
        toggleClassSafe(cur.el, 'player-tag-compact', cur.compact);
        st.compact = cur.compact;
      }
      if (st.culled) {
        toggleClassSafe(cur.el, 'tag-culled', false);
        cur.el.style.pointerEvents = '';
        st.culled = false;
      }
      if (st.opacity !== nextOpacity) {
        cur.el.style.opacity = nextOpacity;
        st.opacity = nextOpacity;
      }
      if (st.zIndex !== nextZ) {
        cur.el.style.zIndex = nextZ;
        st.zIndex = nextZ;
      }
    }
  };

  return {
    beginFrame,
    submit,
    hideTag: applyHidden,
    resolveAndApply,
  };
}
