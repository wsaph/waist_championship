import * as THREE from 'three';

/**
 * Camera-to-character distance (world units) below which player floating tags
 * expand to show full rank, progress %, activity, and status bubble.
 * Calibrated for the 164×112 Hokkaido Winter Ring-Road Island & (0, 44, 66) overview camera.
 */
export const OVERVIEW_PLAYER_DETAIL_DISTANCE = 34;

/**
 * Camera distance (world units) beyond which Top 7 track chaser tokens and
 * track reservation markers automatically hide to prevent visual clutter.
 */
export const TRACK_TOKEN_HIDE_DISTANCE = 42;

/**
 * Extra vertical clearance below the fixed top header to keep floating tags
 * clear of the top-left camera toggle buttons.
 */
export const HEADER_CAMERA_CLEARANCE_PX = 56;

export interface ProjectFloatingTagOptions {
  tagEl: HTMLElement;
  worldX: number;
  worldY: number;
  worldZ: number;
  camera: THREE.Camera;
  viewportWidth: number;
  viewportHeight: number;
  /** Minimum screen Y (px) below which tags are hidden to avoid overlapping top HUD. */
  minVisibleY?: number;
  /** Optional maximum 3D camera distance (world units); hides tag when exceeded. */
  maxDistance?: number;
  /** Optional scalar multiplied by `(1 - ndcZ)` to compute depth-sorted zIndex. */
  zIndexScale?: number;
  /** Explicit zIndex override when visible. */
  zIndexOverride?: number;
  /** Optional custom opacity string when visible (defaults to `'1'`). */
  visibleOpacity?: string;
  /** Reusable Vector3 to avoid per-frame allocations inside 60 FPS loops. */
  tempVec?: THREE.Vector3;
}

/**
 * Computes the top safe Y cutoff (in viewport px) below the header + camera HUD.
 */
export function computeHeaderSafeTopY(headerBottomOrHeightPx: number): number {
  const safeBase = Number.isFinite(headerBottomOrHeightPx)
    ? Math.max(0, headerBottomOrHeightPx)
    : 0;
  return safeBase + HEADER_CAMERA_CLEARANCE_PX;
}

/**
 * Resolves whether a player's floating tag should show full metadata
 * (rank, %, activity, speech bubble) or compact short-name-only mode.
 */
export function shouldShowFullPlayerTag(params: {
  isOverviewMode: boolean;
  cameraDistance: number;
  isClicked: boolean;
  isCurrentUser?: boolean;
}): boolean {
  if (params.isClicked) return true;
  if (params.cameraDistance < OVERVIEW_PLAYER_DETAIL_DISTANCE) return true;
  if (!params.isOverviewMode && params.isCurrentUser) return true;
  return false;
}

/**
 * Resolves whether track tokens (`stepChaserTokens`) and track markers should be visible.
 */
export function shouldShowTrackTokenTag(cameraDistance: number): boolean {
  return cameraDistance <= TRACK_TOKEN_HIDE_DISTANCE;
}

/**
 * Temporarily hides a floating tag and disables pointer events so it cannot
 * block clicks on underlying HUD controls.
 */
export function hideFloatingTag(tagEl: HTMLElement): void {
  if (tagEl.style.opacity !== '0') {
    tagEl.style.opacity = '0';
  }
  if (tagEl.style.pointerEvents !== 'none') {
    tagEl.style.pointerEvents = 'none';
  }
}

/**
 * Positions and reveals a floating tag using CSS custom properties.
 * Restores pointer events to stylesheet defaults (`''`) so `.pointer-events-none`
 * tags remain non-interactive while clickable tags regain interactivity.
 */
export function showFloatingTag(
  tagEl: HTMLElement,
  x: number,
  y: number,
  options?: { opacity?: string; zIndex?: number }
): void {
  tagEl.style.setProperty('--tag-x', `${x.toFixed(1)}px`);
  tagEl.style.setProperty('--tag-y', `${y.toFixed(1)}px`);
  const nextOpacity = options?.opacity ?? '1';
  if (tagEl.style.opacity !== nextOpacity) {
    tagEl.style.opacity = nextOpacity;
  }
  if (tagEl.style.pointerEvents !== '') {
    tagEl.style.pointerEvents = '';
  }
  if (options?.zIndex !== undefined) {
    const zStr = String(options.zIndex);
    if (tagEl.style.zIndex !== zStr) {
      tagEl.style.zIndex = zStr;
    }
  }
}

/**
 * Projects a 3D world coordinate to screen space, applies optional distance culling
 * and top-HUD safe clearance clipping (`y < minVisibleY`), and updates the tag element.
 * Returns `true` when visible, `false` when hidden.
 */
export function projectAndPositionFloatingTag(opts: ProjectFloatingTagOptions): boolean {
  const {
    tagEl,
    worldX,
    worldY,
    worldZ,
    camera,
    viewportWidth,
    viewportHeight,
    minVisibleY = 0,
    maxDistance,
    zIndexScale,
    zIndexOverride,
    visibleOpacity = '1',
  } = opts;

  if (maxDistance !== undefined) {
    const dx = camera.position.x - worldX;
    const dy = camera.position.y - worldY;
    const dz = camera.position.z - worldZ;
    if (dx * dx + dy * dy + dz * dz > maxDistance * maxDistance) {
      hideFloatingTag(tagEl);
      return false;
    }
  }

  const vec = opts.tempVec ?? new THREE.Vector3();
  vec.set(worldX, worldY, worldZ);
  vec.project(camera);

  if (vec.z >= 1 || vec.z < -1) {
    hideFloatingTag(tagEl);
    return false;
  }

  const x = (vec.x * 0.5 + 0.5) * viewportWidth;
  const y = (-vec.y * 0.5 + 0.5) * viewportHeight;

  if (
    y < minVisibleY ||
    y > viewportHeight + 48 ||
    x < -140 ||
    x > viewportWidth + 140
  ) {
    hideFloatingTag(tagEl);
    return false;
  }

  const zIndex =
    zIndexOverride !== undefined
      ? zIndexOverride
      : zIndexScale !== undefined
        ? Math.max(1, Math.round((1 - vec.z) * zIndexScale))
        : undefined;

  showFloatingTag(tagEl, x, y, { opacity: visibleOpacity, zIndex });
  return true;
}
