/**
 * Pure TypeScript 2D Canvas Minimap Projection & Renderer for the 3D Hokkaido Island.
 * Zero React imports — strictly adheres to `src/engine/**` architecture boundaries.
 */

export interface MinimapWorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cornerRadius: number;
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
}

export function computeMinimapTransform(
  bounds: MinimapWorldBounds,
  width: number,
  height: number,
  paddingPx = 10
): MinimapTransform {
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxZ - bounds.minZ);
  const availW = Math.max(16, width - paddingPx * 2);
  const availH = Math.max(16, height - paddingPx * 2);
  const scale = Math.min(availW / worldW, availH / worldH);
  const mapW = worldW * scale;
  const mapH = worldH * scale;
  const offsetX = (width - mapW) * 0.5;
  const offsetY = (height - mapH) * 0.5;
  return { scale, offsetX, offsetY, mapW, mapH };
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
    x: tf.offsetX + (wx - bounds.minX) * tf.scale,
    y: tf.offsetY + (wz - bounds.minZ) * tf.scale,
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
  const rawX = bounds.minX + (px - tf.offsetX) / tf.scale;
  const rawZ = bounds.minZ + (py - tf.offsetY) / tf.scale;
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

  const toX = (wx: number) => tf.offsetX + (wx - bounds.minX) * tf.scale;
  const toY = (wz: number) => tf.offsetY + (wz - bounds.minZ) * tf.scale;

  ctx.clearRect(0, 0, width, height);

  // 1. Hokkaido Winter Ocean Backdrop
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, '#0f365c');
  oceanGrad.addColorStop(0.5, '#195c8c');
  oceanGrad.addColorStop(1, '#12466e');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Soft Seafoam Halo + Rounded Snow Island Silhouette
  const islandR = bounds.cornerRadius * tf.scale;
  drawRoundedRectPath(ctx, tf.offsetX - 3, tf.offsetY - 3, tf.mapW + 6, tf.mapH + 6, islandR + 3);
  ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
  ctx.fill();

  drawRoundedRectPath(ctx, tf.offsetX, tf.offsetY, tf.mapW, tf.mapH, islandR);
  const snowGrad = ctx.createLinearGradient(tf.offsetX, tf.offsetY, tf.offsetX, tf.offsetY + tf.mapH);
  snowGrad.addColorStop(0, '#f0f9ff');
  snowGrad.addColorStop(0.6, '#e2eef8');
  snowGrad.addColorStop(1, '#d3e4f4');
  ctx.fillStyle = snowGrad;
  ctx.fill();
  ctx.lineWidth = showLabels ? 2 : 1.35;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
  ctx.stroke();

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

  // 8. Other Players
  let meDot: MinimapPlayerDot | null = null;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.isMe) {
      meDot = p;
      continue;
    }
    const px = toX(p.x);
    const py = toY(p.z);
    ctx.beginPath();
    ctx.arc(px, py, showLabels ? 4.2 : 2.7, 0, Math.PI * 2);
    ctx.fillStyle = p.colorHex || '#38bdf8';
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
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
