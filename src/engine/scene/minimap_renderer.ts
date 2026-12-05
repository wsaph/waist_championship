/**
 * Pure TypeScript 2D Canvas Minimap Projection & Renderer for the 3D Hokkaido Island.
 * Zero React imports — strictly adheres to `src/engine/**` architecture boundaries.
 */

export interface MinimapIslandExtension {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cornerRadius?: number;
  kind: 'bridge' | 'islet';
}

export interface MinimapWorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cornerRadius: number;
  /** Optional connected bridges & satellite islets (e.g. East Snow Fort Islet). */
  extensions?: readonly MinimapIslandExtension[];
}

export interface MinimapHouseMarker {
  userId: number;
  plotIndex: number;
  x: number;
  z: number;
  isOwned: boolean;
  isMine: boolean;
  tier: 1 | 2 | 3;
  ownerName?: string;
}

export interface MinimapLandmarkMarker {
  id: string;
  x: number;
  z: number;
  color: string;
  icon: string;
  label: string;
  kind: 'landmark' | 'sport';
  isLive?: boolean;
}

export interface MinimapPlayerDot {
  id: number;
  x: number;
  z: number;
  rotY: number;
  colorHex: string;
  isMe: boolean;
  isWalking?: boolean;
  isOnline?: boolean;
  name?: string;
  emoji?: string;
}

export interface MinimapFrameData {
  bounds: MinimapWorldBounds;
  trackRect: { minX: number; maxX: number; minZ: number; maxZ: number };
  cameraYawRad: number | null;
  players: readonly MinimapPlayerDot[];
  houses: readonly MinimapHouseMarker[];
  landmarks: readonly MinimapLandmarkMarker[];
  walkTarget: { x: number; z: number } | null;
  elapsedSec: number;
}

export interface MinimapRenderOptions {
  showLabels?: boolean;
  paddingPx?: number;
}

export interface MinimapTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  mapW: number;
  mapH: number;
  viewMinX: number;
  viewMaxX: number;
  viewMinZ: number;
  viewMaxZ: number;
}

function resolveMinimapViewExtent(bounds: MinimapWorldBounds): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  let minX = bounds.minX;
  let maxX = bounds.maxX;
  let minZ = bounds.minZ;
  let maxZ = bounds.maxZ;
  if (bounds.extensions && bounds.extensions.length > 0) {
    for (const ext of bounds.extensions) {
      if (ext.minX < minX) minX = ext.minX;
      if (ext.maxX > maxX) maxX = ext.maxX;
      if (ext.minZ < minZ) minZ = ext.minZ;
      if (ext.maxZ > maxZ) maxZ = ext.maxZ;
    }
  }
  return { minX, maxX, minZ, maxZ };
}

export function computeMinimapTransform(
  bounds: MinimapWorldBounds,
  width: number,
  height: number,
  paddingPx = 10
): MinimapTransform {
  const extent = resolveMinimapViewExtent(bounds);
  const worldW = Math.max(1, extent.maxX - extent.minX);
  const worldH = Math.max(1, extent.maxZ - extent.minZ);
  const availW = Math.max(16, width - paddingPx * 2);
  const availH = Math.max(16, height - paddingPx * 2);
  const scale = Math.min(availW / worldW, availH / worldH);
  const mapW = worldW * scale;
  const mapH = worldH * scale;
  const offsetX = (width - mapW) * 0.5;
  const offsetY = (height - mapH) * 0.5;
  return {
    scale,
    offsetX,
    offsetY,
    mapW,
    mapH,
    viewMinX: extent.minX,
    viewMaxX: extent.maxX,
    viewMinZ: extent.minZ,
    viewMaxZ: extent.maxZ,
  };
}

export function worldToMinimapPoint(
  wx: number,
  wz: number,
  bounds: MinimapWorldBounds,
  width: number,
  height: number,
  paddingPx = 10
): { x: number; y: number } {
  const tf = computeMinimapTransform(bounds, width, height, paddingPx);
  return {
    x: tf.offsetX + (wx - tf.viewMinX) * tf.scale,
    y: tf.offsetY + (wz - tf.viewMinZ) * tf.scale,
  };
}

export function minimapPointToWorld(
  px: number,
  py: number,
  bounds: MinimapWorldBounds,
  width: number,
  height: number,
  paddingPx = 10,
  walkInset = 2.6
): { x: number; z: number } {
  const tf = computeMinimapTransform(bounds, width, height, paddingPx);
  const rawX = tf.viewMinX + (px - tf.offsetX) / tf.scale;
  const rawZ = tf.viewMinZ + (py - tf.offsetY) / tf.scale;

  // If clicking on a connected bridge or satellite islet extension, clamp inside it cleanly
  if (bounds.extensions && bounds.extensions.length > 0) {
    for (const ext of bounds.extensions) {
      const pad = ext.kind === 'islet' ? 1.8 : 0.8;
      if (
        rawX >= ext.minX - 2.0 &&
        rawX <= ext.maxX + 2.0 &&
        rawZ >= ext.minZ - 2.0 &&
        rawZ <= ext.maxZ + 2.0
      ) {
        return {
          x: Math.max(ext.minX + pad, Math.min(ext.maxX - pad, rawX)),
          z: Math.max(ext.minZ + pad, Math.min(ext.maxZ - pad, rawZ)),
        };
      }
    }
  }

  const insetX = Math.min(walkInset, (bounds.maxX - bounds.minX) * 0.25);
  const insetZ = Math.min(walkInset, (bounds.maxZ - bounds.minZ) * 0.25);
  return {
    x: Math.max(bounds.minX + insetX, Math.min(bounds.maxX - insetX, rawX)),
    z: Math.max(bounds.minZ + insetZ, Math.min(bounds.maxZ - insetZ, rawZ)),
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function renderIslandMinimap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: MinimapFrameData,
  opts: MinimapRenderOptions = {}
): void {
  const showLabels = Boolean(opts.showLabels);
  const paddingPx = opts.paddingPx ?? (showLabels ? 20 : 10);
  const { bounds, trackRect, players, houses, landmarks, walkTarget, elapsedSec, cameraYawRad } =
    data;
  const tf = computeMinimapTransform(bounds, width, height, paddingPx);

  const toX = (wx: number) => tf.offsetX + (wx - tf.viewMinX) * tf.scale;
  const toY = (wz: number) => tf.offsetY + (wz - tf.viewMinZ) * tf.scale;

  ctx.clearRect(0, 0, width, height);

  // 1. Hokkaido Winter Ocean Backdrop
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, '#0f365c');
  oceanGrad.addColorStop(0.5, '#195c8c');
  oceanGrad.addColorStop(1, '#12466e');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Soft Seafoam Halo + Rounded Snow Island Silhouette (+ Connected Bridges & Satellite Islets)
  const mainX = toX(bounds.minX);
  const mainY = toY(bounds.minZ);
  const mainW = (bounds.maxX - bounds.minX) * tf.scale;
  const mainH = (bounds.maxZ - bounds.minZ) * tf.scale;
  const islandR = bounds.cornerRadius * tf.scale;
  drawRoundedRectPath(ctx, mainX - 3, mainY - 3, mainW + 6, mainH + 6, islandR + 3);
  ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
  ctx.fill();

  drawRoundedRectPath(ctx, mainX, mainY, mainW, mainH, islandR);
  const snowGrad = ctx.createLinearGradient(mainX, mainY, mainX, mainY + mainH);
  snowGrad.addColorStop(0, '#f0f9ff');
  snowGrad.addColorStop(0.6, '#e2eef8');
  snowGrad.addColorStop(1, '#d3e4f4');
  ctx.fillStyle = snowGrad;
  ctx.fill();
  ctx.lineWidth = showLabels ? 2 : 1.35;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
  ctx.stroke();

  if (bounds.extensions && bounds.extensions.length > 0) {
    // Draw wooden bridges first, then satellite snow islets on top
    for (const ext of bounds.extensions) {
      if (ext.kind !== 'bridge') continue;
      const ex = toX(ext.minX);
      const ey = toY(ext.minZ);
      const ew = Math.max(3, (ext.maxX - ext.minX) * tf.scale);
      const eh = Math.max(3, (ext.maxZ - ext.minZ) * tf.scale);
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = showLabels ? 1.2 : 0.85;
      ctx.fillRect(ex, ey, ew, eh);
      ctx.strokeRect(ex, ey, ew, eh);
    }
    for (const ext of bounds.extensions) {
      if (ext.kind !== 'islet') continue;
      const ex = toX(ext.minX);
      const ey = toY(ext.minZ);
      const ew = Math.max(6, (ext.maxX - ext.minX) * tf.scale);
      const eh = Math.max(6, (ext.maxZ - ext.minZ) * tf.scale);
      const er = (ext.cornerRadius ?? 6) * tf.scale;
      drawRoundedRectPath(ctx, ex - 2.5, ey - 2.5, ew + 5, eh + 5, er + 2.5);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
      ctx.fill();
      drawRoundedRectPath(ctx, ex, ey, ew, eh, er);
      ctx.fillStyle = '#f0f9ff';
      ctx.fill();
      ctx.lineWidth = showLabels ? 1.8 : 1.2;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.95)';
      ctx.stroke();
    }
  }

  // 3. Cobblestone Ring-Road Loop around central track
  const ringPadX = 14 * tf.scale;
  const ringPadZ = 12 * tf.scale;
  const trX = toX(trackRect.minX);
  const trY = toY(trackRect.minZ);
  const trW = Math.max(4, (trackRect.maxX - trackRect.minX) * tf.scale);
  const trH = Math.max(4, (trackRect.maxZ - trackRect.minZ) * tf.scale);

  drawRoundedRectPath(
    ctx,
    trX - ringPadX,
    trY - ringPadZ,
    trW + ringPadX * 2,
    trH + ringPadZ * 2,
    Math.max(4, 10 * tf.scale)
  );
  ctx.lineWidth = Math.max(2, 4.2 * tf.scale);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
  ctx.stroke();

  // 4. Central 7-Lane Running Track
  drawRoundedRectPath(ctx, trX, trY, trW, trH, Math.min(trH * 0.45, 5));
  ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(217, 119, 6, 0.62)';
  ctx.stroke();

  // 5. Village Houses (Owned vs Vacant Plots)
  const houseBox = showLabels ? 9.5 : 5.4;
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    const hx = toX(h.x);
    const hy = toY(h.z);
    const sz = h.isOwned ? houseBox + (h.tier - 1) * (showLabels ? 1.5 : 0.7) : houseBox * 0.85;
    if (h.isOwned) {
      ctx.fillStyle = h.isMine ? '#facc15' : '#fb923c';
      ctx.strokeStyle = h.isMine ? '#713f12' : '#431407';
      ctx.lineWidth = h.isMine ? 1.5 : 1;
      ctx.fillRect(hx - sz * 0.5, hy - sz * 0.5, sz, sz);
      ctx.strokeRect(hx - sz * 0.5, hy - sz * 0.5, sz, sz);
    } else {
      ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.65)';
      ctx.lineWidth = 0.85;
      ctx.strokeRect(hx - sz * 0.5, hy - sz * 0.5, sz, sz);
    }
  }

  // 6. Landmarks & East Sports Park Zones
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 5.2);
  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const lx = toX(lm.x);
    const ly = toY(lm.z);
    const r = showLabels ? (lm.kind === 'sport' ? 6.5 : 6) : lm.kind === 'sport' ? 3.8 : 3.4;

    if (lm.isLive) {
      ctx.beginPath();
      ctx.arc(lx, ly, r + 2.5 + pulse * 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(244, 63, 94, ${(0.85 - pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fillStyle = lm.color;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    if (showLabels) {
      ctx.font = '700 10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const txt = `${lm.icon} ${lm.label}`;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      const metrics = ctx.measureText(txt);
      const pillW = (metrics?.width || 44) + 8;
      drawRoundedRectPath(ctx, lx - pillW * 0.5, ly + r + 2, pillW, 14, 4);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(txt, lx, ly + r + 3.5);
    }
  }

  // 7. Active Tap-to-Walk Destination Ping
  if (walkTarget) {
    const wx = toX(walkTarget.x);
    const wy = toY(walkTarget.z);
    const ringR = 3.5 + ((elapsedSec * 1.4) % 1) * (showLabels ? 11 : 7);
    const ringAlpha = 1 - ((elapsedSec * 1.4) % 1);
    ctx.beginPath();
    ctx.arc(wx, wy, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(16, 185, 129, ${(ringAlpha * 0.95).toFixed(2)})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(wx, wy, showLabels ? 3.5 : 2.3, 0, Math.PI * 2);
    ctx.fillStyle = '#34d399';
    ctx.fill();
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 8. Other Players (draw offline/idle first, then online/walking friends prominently on top)
  let meDot: MinimapPlayerDot | null = null;
  const idleFriends: MinimapPlayerDot[] = [];
  const activeFriends: MinimapPlayerDot[] = [];
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.isMe) {
      meDot = p;
      continue;
    }
    if (p.isWalking || p.isOnline) {
      activeFriends.push(p);
    } else {
      idleFriends.push(p);
    }
  }

  const drawFriendNamePill = (
    px: number,
    py: number,
    label: string,
    isActive: boolean,
    compact: boolean
  ) => {
    const shortLabel = label.length > 9 ? `${label.slice(0, 8)}…` : label;
    ctx.font = compact ? '700 8.5px sans-serif' : '700 9.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const metrics = ctx.measureText(shortLabel);
    const pillW = Math.min(compact ? 64 : 84, (metrics?.width || 32) + 8);
    const pillH = compact ? 11.5 : 13;
    const clampedX = Math.max(pillW * 0.5 + 3, Math.min(width - pillW * 0.5 - 3, px));
    const pillTop = Math.max(2, py - (compact ? 7 : 10) - pillH);

    drawRoundedRectPath(ctx, clampedX - pillW * 0.5, pillTop, pillW, pillH, 4);
    ctx.fillStyle = isActive ? 'rgba(6, 78, 59, 0.9)' : 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = isActive ? 'rgba(52, 211, 153, 0.9)' : 'rgba(148, 163, 184, 0.45)';
    ctx.stroke();

    ctx.fillStyle = isActive ? '#ecfdf5' : '#e2e8f0';
    ctx.fillText(shortLabel, clampedX, pillTop + pillH - 1.5);
  };

  // Track placed label boxes to prevent messy pile-ups when players cluster
  const placedLabels: Array<{ x: number; y: number }> = [];
  const canPlaceLabel = (x: number, y: number, minDx: number, minDy: number) => {
    for (let i = 0; i < placedLabels.length; i++) {
      if (Math.abs(placedLabels[i].x - x) < minDx && Math.abs(placedLabels[i].y - y) < minDy) {
        return false;
      }
    }
    placedLabels.push({ x, y });
    return true;
  };

  // 8a. Idle / offline friends (subtle dots, emoji+label when expanded)
  for (let i = 0; i < idleFriends.length; i++) {
    const p = idleFriends[i];
    const px = toX(p.x);
    const py = toY(p.z);
    const dotR = showLabels ? 5.2 : 2.5;
    ctx.save();
    ctx.globalAlpha = showLabels ? 0.78 : 0.65;
    ctx.beginPath();
    ctx.arc(px, py, dotR, 0, Math.PI * 2);
    ctx.fillStyle = p.colorHex || '#38bdf8';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    if (showLabels && p.emoji) {
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.emoji, px, py + 0.5);
    }
    ctx.restore();

    if (showLabels && p.name && canPlaceLabel(px, py, 44, 15)) {
      drawFriendNamePill(px, py, p.name, false, false);
    }
  }

  // 8b. Online & actively walking friends (live green radar halo, direction pointer, avatar & name!)
  const walkRipplePhase = (elapsedSec * 1.5) % 1;
  let compactWalkingLabelsDrawn = 0;
  for (let i = 0; i < activeFriends.length; i++) {
    const p = activeFriends[i];
    const px = toX(p.x);
    const py = toY(p.z);
    const dotR = showLabels ? 7.0 : 3.5;

    // Animated expanding walking ripple OR steady online green halo
    if (p.isWalking) {
      const rippleR = dotR + 1.5 + walkRipplePhase * (showLabels ? 11 : 6.5);
      const rippleAlpha = Math.max(0.08, 0.92 * (1 - walkRipplePhase));
      ctx.beginPath();
      ctx.arc(px, py, rippleR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(16, 185, 129, ${rippleAlpha.toFixed(2)})`;
      ctx.lineWidth = showLabels ? 2 : 1.5;
      ctx.stroke();

      // Tiny heading pointer showing which direction the friend is walking
      const headingAngle = Math.atan2(-Math.sin(p.rotY), Math.cos(p.rotY));
      const tipDist = dotR + (showLabels ? 5.2 : 3.6);
      const wingDist = dotR + (showLabels ? 0.5 : 0.2);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(headingAngle);
      ctx.beginPath();
      ctx.moveTo(tipDist, 0);
      ctx.lineTo(wingDist, -2.5);
      ctx.lineTo(wingDist, 2.5);
      ctx.closePath();
      ctx.fillStyle = '#34d399';
      ctx.fill();
      ctx.strokeStyle = '#064e3b';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(px, py, dotR + (showLabels ? 2.4 : 1.6), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
      ctx.lineWidth = showLabels ? 1.8 : 1.3;
      ctx.stroke();
    }

    // Main bright friend badge
    ctx.beginPath();
    ctx.arc(px, py, dotR, 0, Math.PI * 2);
    ctx.fillStyle = p.colorHex || '#38bdf8';
    ctx.fill();
    ctx.lineWidth = showLabels ? 1.8 : 1.3;
    ctx.strokeStyle = '#ecfdf5';
    ctx.stroke();

    if (showLabels && p.emoji) {
      ctx.font = '10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.emoji, px, py + 0.5);
    }

    // Name pill: always on expanded map; also on compact minimap for actively walking friends (up to 4)
    if (showLabels) {
      const label = p.name ? (p.isWalking ? `🚶 ${p.name}` : p.name) : p.emoji || '';
      if (label && canPlaceLabel(px, py, 46, 15)) {
        drawFriendNamePill(px, py, label, true, false);
      }
    } else if (p.isWalking && compactWalkingLabelsDrawn < 4) {
      const compactLabel = `${p.emoji ? `${p.emoji} ` : ''}${p.name || ''}`.trim();
      if (compactLabel && canPlaceLabel(px, py, 42, 13)) {
        drawFriendNamePill(px, py, compactLabel, true, true);
        compactWalkingLabelsDrawn++;
      }
    }
  }

  // 9. Current Player Golden Arrow + Subtle Camera View Cone
  if (meDot) {
    const mx = toX(meDot.x);
    const my = toY(meDot.z);

    if (cameraYawRad !== null && Number.isFinite(cameraYawRad)) {
      // Camera looks along horizontal forward (-sin(yaw), -cos(yaw)) in world XZ -> screen (+X, +Y=Z)
      const lookAngle = Math.atan2(-Math.cos(cameraYawRad), -Math.sin(cameraYawRad));
      const coneSpan = 0.44; // ~50° wedge
      const coneLen = showLabels ? 28 : 18;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.arc(mx, my, coneLen, lookAngle - coneSpan, lookAngle + coneSpan);
      ctx.closePath();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.fill();
    }

    // Character forward in world XZ for rotation.y = rotY is (cos(rotY), -sin(rotY))
    const headingAngle = Math.atan2(-Math.sin(meDot.rotY), Math.cos(meDot.rotY));
    const arrowLen = showLabels ? 8.5 : 6.0;
    const arrowHalfW = showLabels ? 5.2 : 3.8;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(headingAngle);
    ctx.beginPath();
    ctx.moveTo(arrowLen, 0);
    ctx.lineTo(-arrowLen * 0.65, -arrowHalfW);
    ctx.lineTo(-arrowLen * 0.3, 0);
    ctx.lineTo(-arrowLen * 0.65, arrowHalfW);
    ctx.closePath();
    ctx.fillStyle = '#fde047';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#713f12';
    ctx.stroke();
    ctx.restore();
  }

  // 10. Subtle North Compass Indicator
  ctx.font = showLabels ? '800 11px sans-serif' : '800 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  const compW = showLabels ? 18 : 14;
  const compH = showLabels ? 15 : 12;
  drawRoundedRectPath(ctx, width * 0.5 - compW * 0.5, 3, compW, compH, 4);
  ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.fillText('N', width * 0.5, showLabels ? 5 : 4.5);
}
