/**
 * 60 FPS 2.5D Illustrated Snowball RPG Dodgeball Canvas Renderer (`src/engine/**` — ZERO React imports).
 *
 * Projects the 1100×540 logical Dodgeball plane onto a depth-shaded 2.5D trapezoid snow arena
 * with Y-sorted painter's order, chibi RPG class avatars, breakable snow forts, parabolic
 * snowball arcs, Perfect Catch counter comets, Hybrid Aim reticles, and particle bursts
 * at <= 2x DPR with zero extra WebGL context overhead.
 */

import {
  SNOWBALL_ARENA_H,
  SNOWBALL_ARENA_W,
  SNOWBALL_CENTER_X,
  SNOWBALL_MAX_AMMO,
  SNOWBALL_ROLES,
  getActiveTeamBounds,
  resolveSmartAim,
  type SnowballControlInput,
  type SnowballFort,
  type SnowballFxEvent,
  type SnowballMatchState,
  type SnowballPlayerActor,
  type SnowballPowerUp,
  type SnowballProjectile,
  type SnowballSlotId,
} from '@/engine/physics/snowball_physics';

export const SNOWBALL_CANVAS_W = 1100;
export const SNOWBALL_CANVAS_H = 620;

const COURT_TOP_Y = 146;
const COURT_BOT_Y = 558;
const COURT_SPAN_Y = COURT_BOT_Y - COURT_TOP_Y;
const COURT_TOP_HALF_W = 432;
const COURT_BOT_HALF_W = 516;
const COURT_CX = SNOWBALL_CANVAS_W * 0.5;

export interface Projected25D {
  sx: number;
  sy: number;
  scale: number;
}

export function projectArenaToScreen(arenaX: number, arenaY: number): Projected25D {
  const v = Math.max(0, Math.min(1, arenaY / SNOWBALL_ARENA_H));
  const sy = COURT_TOP_Y + v * COURT_SPAN_Y;
  const halfW = COURT_TOP_HALF_W + v * (COURT_BOT_HALF_W - COURT_TOP_HALF_W);
  const u = (arenaX - SNOWBALL_CENTER_X) / SNOWBALL_CENTER_X;
  const sx = COURT_CX + u * halfW;
  const scale = 0.84 + v * 0.24;
  return { sx, sy, scale };
}

export function screenToArenaPoint(sx: number, sy: number): { x: number; y: number } {
  const v = Math.max(0, Math.min(1, (sy - COURT_TOP_Y) / COURT_SPAN_Y));
  const halfW = COURT_TOP_HALF_W + v * (COURT_BOT_HALF_W - COURT_TOP_HALF_W);
  const u = Math.max(-1, Math.min(1, (sx - COURT_CX) / halfW));
  return {
    x: SNOWBALL_CENTER_X + u * SNOWBALL_CENTER_X,
    y: v * SNOWBALL_ARENA_H,
  };
}

interface SnowParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface AmbientFlake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  drift: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export interface SnowballRenderContext {
  state: SnowballMatchState;
  localSlotId: SnowballSlotId | null;
  localInput?: SnowballControlInput | null;
  elapsedSec: number;
  dt: number;
}

export class Snowball2DRenderer {
  private particles: SnowParticle[] = [];
  private popups: FloatingPopup[] = [];
  private flakes: AmbientFlake[] = [];
  private lastConsumedFxSeq = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private smoothedPositions = new Map<SnowballSlotId, { x: number; y: number }>();

  constructor() {
    for (let i = 0; i < 42; i++) {
      this.flakes.push({
        x: ((i * 73) % SNOWBALL_CANVAS_W),
        y: ((i * 139) % SNOWBALL_CANVAS_H),
        r: 1.4 + (i % 3) * 0.9,
        speedY: 22 + (i % 5) * 11,
        drift: ((i % 7) - 3) * 7,
      });
    }
  }

  public reset(): void {
    this.particles = [];
    this.popups = [];
    this.lastConsumedFxSeq = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.smoothedPositions.clear();
  }

  private ingestEvents(events: readonly SnowballFxEvent[]): void {
    if (events.length === 0) return;
    if (events[events.length - 1].seq < this.lastConsumedFxSeq) {
      this.lastConsumedFxSeq = 0;
    }

    for (const ev of events) {
      if (ev.seq <= this.lastConsumedFxSeq) continue;
      this.lastConsumedFxSeq = ev.seq;

      const p = projectArenaToScreen(ev.x, ev.y);
      if (ev.label) {
        let color = '#ffffff';
        if (ev.kind === 'catch' || ev.kind === 'reflect') color = '#fde047';
        else if (ev.kind === 'heal' || ev.kind === 'revive') color = '#6ee7b7';
        else if (ev.kind === 'ko' || ev.kind === 'hit') color = '#fda4af';
        else if (ev.kind === 'powerup') color = '#fde047';
        else if (ev.kind === 'sudden_death') color = '#f43f5e';
        this.popups.push({
          x: p.sx,
          y: p.sy - 36,
          vy: -44,
          text: ev.label,
          color,
          life: 1.05,
          maxLife: 1.05,
        });
      }

      if (ev.kind === 'hit' || ev.kind === 'fort_hit' || ev.kind === 'fort_break') {
        const count = ev.kind === 'fort_break' ? 18 : 10;
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + (i % 3) * 0.15;
          const spd = 65 + (i % 5) * 34;
          this.particles.push({
            x: p.sx,
            y: p.sy - 14,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 45,
            size: 3.5 + (i % 3) * 1.8,
            color: i % 2 === 0 ? '#ffffff' : '#bae6fd',
            life: 0.42,
            maxLife: 0.42,
            gravity: 280,
          });
        }
        if (ev.kind === 'fort_break' || (ev.value && ev.value >= 2)) {
          this.shakeTimer = Math.max(this.shakeTimer, 0.22);
          this.shakeIntensity = Math.max(this.shakeIntensity, 6);
        }
      } else if (ev.kind === 'ko') {
        this.shakeTimer = 0.28;
        this.shakeIntensity = 8;
        for (let i = 0; i < 20; i++) {
          const ang = (Math.PI * 2 * i) / 20;
          const spd = 80 + (i % 4) * 38;
          this.particles.push({
            x: p.sx,
            y: p.sy - 16,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 65,
            size: 4 + (i % 3) * 2,
            color: i % 2 === 0 ? '#7dd3fc' : '#e0f2fe',
            life: 0.58,
            maxLife: 0.58,
            gravity: 240,
          });
        }
      } else if (ev.kind === 'catch' || ev.kind === 'reflect') {
        this.shakeTimer = Math.max(this.shakeTimer, 0.18);
        this.shakeIntensity = Math.max(this.shakeIntensity, 5);
        for (let i = 0; i < 14; i++) {
          const ang = (Math.PI * 2 * i) / 14;
          this.particles.push({
            x: p.sx,
            y: p.sy - 18,
            vx: Math.cos(ang) * 135,
            vy: Math.sin(ang) * 105,
            size: 4,
            color: i % 2 === 0 ? '#fde047' : '#ffffff',
            life: 0.36,
            maxLife: 0.36,
            gravity: 80,
          });
        }
      } else if (ev.kind === 'revive' || ev.kind === 'heal') {
        for (let i = 0; i < 14; i++) {
          const ang = (Math.PI * 2 * i) / 14;
          this.particles.push({
            x: p.sx + Math.cos(ang) * 18,
            y: p.sy - 10,
            vx: Math.cos(ang) * 42,
            vy: -70 - (i % 4) * 24,
            size: 4.5,
            color: i % 2 === 0 ? '#34d399' : '#fef08a',
            life: 0.65,
            maxLife: 0.65,
            gravity: -20,
          });
        }
      } else if (ev.kind === 'aoe_frost') {
        for (let i = 0; i < 16; i++) {
          const ang = (Math.PI * 2 * i) / 16;
          this.particles.push({
            x: p.sx,
            y: p.sy,
            vx: Math.cos(ang) * 140,
            vy: Math.sin(ang) * 90,
            size: 4.5,
            color: i % 2 === 0 ? '#c084fc' : '#bae6fd',
            life: 0.45,
            maxLife: 0.45,
            gravity: 40,
          });
        }
      }
    }
  }

  private stepFx(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - safeDt);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= safeDt;
      pt.x += pt.vx * safeDt;
      pt.y += pt.vy * safeDt;
      pt.vy += pt.gravity * safeDt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= safeDt;
      pop.y += pop.vy * safeDt;
      pop.vy *= 0.94;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    for (const fl of this.flakes) {
      fl.y += fl.speedY * safeDt;
      fl.x += fl.drift * safeDt;
      if (fl.y > SNOWBALL_CANVAS_H + 6) {
        fl.y = -6;
        fl.x = (fl.x + SNOWBALL_CANVAS_W) % SNOWBALL_CANVAS_W;
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D, rc: SnowballRenderContext): void {
    const { state, localSlotId, localInput, elapsedSec, dt } = rc;
    this.ingestEvents(state.events);
    this.stepFx(dt);

    // Smooth remote positions for butter-smooth 60 FPS online rendering
    const lerpAlpha = Math.min(1, Math.max(0.18, dt * 18));
    for (const p of state.players) {
      const prev = this.smoothedPositions.get(p.slotId);
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 150) {
        this.smoothedPositions.set(p.slotId, { x: p.x, y: p.y });
      } else {
        prev.x += (p.x - prev.x) * lerpAlpha;
        prev.y += (p.y - prev.y) * lerpAlpha;
      }
    }

    ctx.save();

    // Screen shake offset
    if (this.shakeTimer > 0) {
      const mag = this.shakeIntensity * (this.shakeTimer / 0.28);
      const ox = Math.sin(elapsedSec * 92) * mag;
      const oy = Math.cos(elapsedSec * 77) * mag * 0.7;
      ctx.translate(ox, oy);
    }

    // 1. Hokkaido Winter Backdrop Sky & Snow-Capped Peaks
    this.drawWinterBackdrop(ctx, state.phase === 'sudden_death', elapsedSec);

    // 2. 2.5D Trapezoid Snow Arena Slab, Team Halves & Center Dodgeball Line
    this.drawArenaCourt(ctx, state, elapsedSec);

    // 3. Ground Zones (Medic Hot Cocoa Heal Pool & Mage Frost Blast Rings)
    this.drawGroundZones(ctx, state, elapsedSec);

    // 4. Local Player Hybrid Aim Reticle / Sightline
    if (localSlotId && (state.phase === 'playing' || state.phase === 'sudden_death')) {
      const me = state.players.find((p) => p.slotId === localSlotId);
      if (me && !me.isKo) {
        this.drawAimIndicator(ctx, state, me, localInput ?? null, elapsedSec);
      }
    }

    // 5. Y-Sorted 2.5D Entities (Forts, Power-Ups, Players, Projectiles)
    type RenderItem =
      | { sortY: number; kind: 'fort'; fort: SnowballFort }
      | { sortY: number; kind: 'powerup'; pu: SnowballPowerUp }
      | { sortY: number; kind: 'player'; player: SnowballPlayerActor; rx: number; ry: number }
      | { sortY: number; kind: 'projectile'; proj: SnowballProjectile };

    const items: RenderItem[] = [];
    for (const fort of state.forts) {
      if (fort.hp > 0) items.push({ sortY: fort.y, kind: 'fort', fort });
    }
    for (const pu of state.powerUps) {
      items.push({ sortY: pu.y, kind: 'powerup', pu });
    }
    for (const player of state.players) {
      const sm = this.smoothedPositions.get(player.slotId) ?? { x: player.x, y: player.y };
      items.push({ sortY: sm.y, kind: 'player', player, rx: sm.x, ry: sm.y });
    }
    for (const proj of state.projectiles) {
      items.push({ sortY: proj.y + 4, kind: 'projectile', proj });
    }

    items.sort((a, b) => a.sortY - b.sortY);
    for (const item of items) {
      if (item.kind === 'fort') {
        this.drawSnowFort(ctx, item.fort);
      } else if (item.kind === 'powerup') {
        this.drawPowerUp(ctx, item.pu, elapsedSec);
      } else if (item.kind === 'player') {
        this.drawPlayer(
          ctx,
          item.player,
          item.rx,
          item.ry,
          item.player.slotId === localSlotId,
          elapsedSec
        );
      } else {
        this.drawProjectile(ctx, item.proj, elapsedSec);
      }
    }

    // 6. Particles, Floating Combat Text & Snowfall
    this.drawParticlesAndPopups(ctx);
    this.drawAmbientSnow(ctx);

    // 7. Phase Overlays (Countdown / Round Over / Sudden Death Banner)
    this.drawPhaseOverlays(ctx, state, elapsedSec);

    ctx.restore();
  }

  private drawWinterBackdrop(
    ctx: CanvasRenderingContext2D,
    isSuddenDeath: boolean,
    elapsedSec: number
  ): void {
    const sky = ctx.createLinearGradient(0, 0, 0, SNOWBALL_CANVAS_H);
    if (isSuddenDeath) {
      sky.addColorStop(0, '#2a0c24');
      sky.addColorStop(0.5, '#4c1d45');
      sky.addColorStop(1, '#1e3a5f');
    } else {
      sky.addColorStop(0, '#0b223e');
      sky.addColorStop(0.55, '#1d4d7c');
      sky.addColorStop(1, '#3b7db2');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, SNOWBALL_CANVAS_W, SNOWBALL_CANVAS_H);

    // Distant Hokkaido mountains
    ctx.fillStyle = isSuddenDeath ? 'rgba(88, 28, 135, 0.45)' : 'rgba(28, 66, 108, 0.78)';
    ctx.beginPath();
    ctx.moveTo(0, 170);
    ctx.lineTo(130, 74);
    ctx.lineTo(270, 148);
    ctx.lineTo(445, 56);
    ctx.lineTo(620, 142);
    ctx.lineTo(790, 62);
    ctx.lineTo(955, 140);
    ctx.lineTo(1100, 82);
    ctx.lineTo(1100, 210);
    ctx.lineTo(0, 210);
    ctx.closePath();
    ctx.fill();

    // Snow caps
    ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
    const peaks: ReadonlyArray<[number, number]> = [
      [130, 74],
      [445, 56],
      [790, 62],
    ];
    for (const [px, py] of peaks) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + 34, py + 28);
      ctx.lineTo(px + 10, py + 24);
      ctx.lineTo(px - 8, py + 32);
      ctx.lineTo(px - 32, py + 26);
      ctx.closePath();
      ctx.fill();
    }

    // Stylized snow pines flanking the back fence
    const pineXs = [150, 215, 885, 950];
    for (let i = 0; i < pineXs.length; i++) {
      const px = pineXs[i];
      const sway = Math.sin(elapsedSec * 1.4 + i) * 2.5;
      ctx.fillStyle = '#1b4f56';
      ctx.beginPath();
      ctx.moveTo(px + sway, 92);
      ctx.lineTo(px - 24, 146);
      ctx.lineTo(px + 24, 146);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#256c70';
      ctx.beginPath();
      ctx.moveTo(px + sway, 78);
      ctx.lineTo(px - 18, 118);
      ctx.lineTo(px + 18, 118);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f0f9ff';
      ctx.beginPath();
      ctx.moveTo(px + sway, 78);
      ctx.lineTo(px - 9, 98);
      ctx.lineTo(px + 9, 98);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawArenaCourt(
    ctx: CanvasRenderingContext2D,
    state: SnowballMatchState,
    elapsedSec: number
  ): void {
    const tl = projectArenaToScreen(0, 0);
    const tr = projectArenaToScreen(SNOWBALL_ARENA_W, 0);
    const br = projectArenaToScreen(SNOWBALL_ARENA_W, SNOWBALL_ARENA_H);
    const bl = projectArenaToScreen(0, SNOWBALL_ARENA_H);

    // 3D front slab thickness
    const slabGrad = ctx.createLinearGradient(0, COURT_BOT_Y, 0, COURT_BOT_Y + 24);
    slabGrad.addColorStop(0, '#7cb4db');
    slabGrad.addColorStop(1, '#3b6d97');
    ctx.fillStyle = slabGrad;
    ctx.beginPath();
    ctx.moveTo(bl.sx, bl.sy);
    ctx.lineTo(br.sx, br.sy);
    ctx.lineTo(br.sx, br.sy + 24);
    ctx.lineTo(bl.sx, bl.sy + 24);
    ctx.closePath();
    ctx.fill();

    // Main snow surface
    const snowGrad = ctx.createLinearGradient(0, COURT_TOP_Y, 0, COURT_BOT_Y);
    snowGrad.addColorStop(0, '#f4fbff');
    snowGrad.addColorStop(0.6, '#d9eefc');
    snowGrad.addColorStop(1, '#b8dcf5');
    ctx.fillStyle = snowGrad;
    ctx.beginPath();
    ctx.moveTo(tl.sx, tl.sy);
    ctx.lineTo(tr.sx, tr.sy);
    ctx.lineTo(br.sx, br.sy);
    ctx.lineTo(bl.sx, bl.sy);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#60a5fa';
    ctx.stroke();

    // Blue half & Red half subtle tints
    const tc = projectArenaToScreen(SNOWBALL_CENTER_X, 0);
    const bc = projectArenaToScreen(SNOWBALL_CENTER_X, SNOWBALL_ARENA_H);

    ctx.fillStyle = 'rgba(14, 165, 233, 0.11)';
    ctx.beginPath();
    ctx.moveTo(tl.sx, tl.sy);
    ctx.lineTo(tc.sx, tc.sy);
    ctx.lineTo(bc.sx, bc.sy);
    ctx.lineTo(bl.sx, bl.sy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(244, 63, 94, 0.11)';
    ctx.beginPath();
    ctx.moveTo(tc.sx, tc.sy);
    ctx.lineTo(tr.sx, tr.sy);
    ctx.lineTo(br.sx, br.sy);
    ctx.lineTo(bc.sx, bc.sy);
    ctx.closePath();
    ctx.fill();

    // Sudden Death creeping frost storm borders
    if (state.phase === 'sudden_death') {
      const bBlue = getActiveTeamBounds('blue', state.suddenDeathElapsed);
      const bRed = getActiveTeamBounds('red', state.suddenDeathElapsed);
      const pulse = 0.25 + 0.12 * Math.sin(elapsedSec * 7);
      ctx.fillStyle = `rgba(244, 63, 94, ${pulse.toFixed(2)})`;

      const safeTL = projectArenaToScreen(bBlue.minX, bBlue.minY);
      const safeTR = projectArenaToScreen(bRed.maxX, bRed.minY);
      const safeBR = projectArenaToScreen(bRed.maxX, bRed.maxY);
      const safeBL = projectArenaToScreen(bBlue.minX, bBlue.maxY);

      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.moveTo(safeTL.sx, safeTL.sy);
      ctx.lineTo(safeTR.sx, safeTR.sy);
      ctx.lineTo(safeBR.sx, safeBR.sy);
      ctx.lineTo(safeBL.sx, safeBL.sy);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Back wooden alpine fence & snow rim
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tl.sx, tl.sy);
    ctx.lineTo(tr.sx, tr.sy);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tl.sx, tl.sy - 3);
    ctx.lineTo(tr.sx, tr.sy - 3);
    ctx.stroke();

    // Center Dodgeball No-Cross Line + Center Ring
    ctx.strokeStyle = state.phase === 'sudden_death' ? '#f43f5e' : '#f59e0b';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 9]);
    ctx.beginPath();
    ctx.moveTo(tc.sx, tc.sy + 4);
    ctx.lineTo(bc.sx, bc.sy - 4);
    ctx.stroke();
    ctx.setLineDash([]);

    const mid = projectArenaToScreen(SNOWBALL_CENTER_X, SNOWBALL_ARENA_H * 0.5);
    ctx.beginPath();
    ctx.ellipse(mid.sx, mid.sy, 42, 17, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  private drawGroundZones(
    ctx: CanvasRenderingContext2D,
    state: SnowballMatchState,
    elapsedSec: number
  ): void {
    for (const z of state.zones) {
      const p = projectArenaToScreen(z.x, z.y);
      const rx = z.radius * p.scale;
      const ry = z.radius * p.scale * 0.44;
      const alpha = Math.max(0.15, Math.min(1, z.timer / Math.max(0.1, z.maxDuration)));

      ctx.save();
      if (z.kind === 'cocoa_heal') {
        ctx.fillStyle = `rgba(52, 211, 153, ${(0.28 * alpha).toFixed(2)})`;
        ctx.strokeStyle = `rgba(16, 185, 129, ${(0.9 * alpha).toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Warm steam cup icon
        const bob = Math.sin(elapsedSec * 7) * 4;
        ctx.font = '700 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('☕', p.sx, p.sy - 8 + bob);
      } else {
        ctx.fillStyle = `rgba(192, 132, 252, ${(0.34 * alpha).toFixed(2)})`;
        ctx.strokeStyle = `rgba(147, 51, 234, ${(0.85 * alpha).toFixed(2)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(p.sx, p.sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawAimIndicator(
    ctx: CanvasRenderingContext2D,
    state: SnowballMatchState,
    me: SnowballPlayerActor,
    input: SnowballControlInput | null,
    elapsedSec: number
  ): void {
    const inp: SnowballControlInput = input ?? {
      moveX: 0,
      moveY: 0,
      hasManualAim: false,
      aimX: SNOWBALL_CENTER_X,
      aimY: SNOWBALL_ARENA_H * 0.5,
      throwCharging: false,
      throwSeq: 0,
      dashSeq: 0,
      skillSeq: 0,
    };

    const aim = resolveSmartAim(state, me, inp, 'offense');
    const from = projectArenaToScreen(me.x, me.y);
    const maxSight = me.role === 'sniper' ? 560 : 300;
    const rawDist = Math.hypot(aim.targetX - me.x, aim.targetY - me.y);
    const clampedDist = Math.min(maxSight, rawDist);
    const endArenaX = me.x + Math.cos(aim.angle) * clampedDist;
    const endArenaY = me.y + Math.sin(aim.angle) * clampedDist;
    const to = projectArenaToScreen(endArenaX, endArenaY);

    ctx.save();
    ctx.strokeStyle =
      me.role === 'sniper' || me.isCharging
        ? 'rgba(250, 204, 21, 0.82)'
        : 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = me.isCharging ? 3 : 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(from.sx, from.sy - 14 * from.scale);
    ctx.lineTo(to.sx, to.sy - 10 * to.scale);
    ctx.stroke();
    ctx.setLineDash([]);

    // Ground target reticle
    const targetP = projectArenaToScreen(aim.targetX, aim.targetY);
    const r = (inp.hasManualAim ? 16 : 19 + Math.sin(elapsedSec * 8) * 2) * targetP.scale;
    ctx.strokeStyle = inp.hasManualAim ? '#facc15' : '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(targetP.sx, targetP.sy, r, r * 0.52, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawSnowFort(ctx: CanvasRenderingContext2D, fort: SnowballFort): void {
    const p = projectArenaToScreen(fort.x, fort.y);
    const w = fort.halfW * 2.25 * p.scale;
    const h = fort.halfH * 1.15 * p.scale;
    const x = p.sx - w * 0.5;
    const y = p.sy - h * 0.72;

    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy + h * 0.28, w * 0.68, h * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fort body
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    if (fort.hitFlashTimer > 0) {
      grad.addColorStop(0, '#fef08a');
      grad.addColorStop(1, '#f59e0b');
    } else {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.55, '#bae6fd');
      grad.addColorStop(1, fort.team === 'blue' ? '#60a5fa' : '#fda4af');
    }
    drawRoundedRect(ctx, x, y, w, h, 8 * p.scale);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = fort.team === 'blue' ? '#0284c7' : '#e11d48';
    ctx.stroke();

    // Fluffy snow roof crest
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(p.sx, y + 3, w * 0.46, 6 * p.scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Damage cracks
    if (fort.hp <= 2) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.sx - 4, y + 10);
      ctx.lineTo(p.sx + 4, y + h * 0.48);
      ctx.lineTo(p.sx - 3, y + h * 0.78);
      ctx.stroke();
    }
    if (fort.hp <= 1) {
      ctx.beginPath();
      ctx.moveTo(p.sx + 7, y + 14);
      ctx.lineTo(p.sx - 2, y + h * 0.62);
      ctx.stroke();
    }

    // Mini fort HP bar
    const bw = 34 * p.scale;
    const bh = 5;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    drawRoundedRect(ctx, p.sx - bw * 0.5, y - 12, bw, bh, 2.5);
    ctx.fill();
    ctx.fillStyle = fort.hp === 1 ? '#f59e0b' : fort.team === 'blue' ? '#38bdf8' : '#fb7185';
    drawRoundedRect(ctx, p.sx - bw * 0.5, y - 12, (bw * fort.hp) / fort.maxHp, bh, 2.5);
    ctx.fill();
  }

  private drawPowerUp(
    ctx: CanvasRenderingContext2D,
    pu: SnowballPowerUp,
    elapsedSec: number
  ): void {
    const p = projectArenaToScreen(pu.x, pu.y);
    const bob = Math.sin(elapsedSec * 5.2 + pu.id) * 6;
    const r = 17 * p.scale;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy + 6, r * 0.9, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    const bg =
      pu.kind === 'giant_snowball'
        ? '#0284c7'
        : pu.kind === 'hot_cocoa'
          ? '#ea580c'
          : '#7c3aed';
    const icon =
      pu.kind === 'giant_snowball' ? '☃️' : pu.kind === 'hot_cocoa' ? '☕' : '⚡';

    // Glow halo
    ctx.fillStyle = 'rgba(254, 240, 138, 0.38)';
    ctx.beginPath();
    ctx.arc(p.sx, p.sy - 14 + bob, r + 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = bg;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy - 14 + bob, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = `700 ${Math.round(16 * p.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, p.sx, p.sy - 13 + bob);
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: SnowballPlayerActor,
    rx: number,
    ry: number,
    isLocal: boolean,
    elapsedSec: number
  ): void {
    const p = projectArenaToScreen(rx, ry);
    const sc = p.scale;
    const spec = SNOWBALL_ROLES[player.role];
    const teamColor = player.team === 'blue' ? '#0284c7' : '#e11d48';
    const teamDark = player.team === 'blue' ? '#0c4a6e' : '#881337';
    const isWalking = !player.isKo && Math.hypot(player.vx, player.vy) > 18;
    const bounce = isWalking ? Math.abs(Math.sin(elapsedSec * 14)) * 5 * sc : 0;

    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy + 5 * sc, 22 * sc, 8.5 * sc, 0, 0, Math.PI * 2);
    ctx.fill();

    // Local player golden ring + charge arc
    if (isLocal && !player.isKo) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(p.sx, p.sy + 4 * sc, 27 * sc, 11 * sc, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Speed boost / Slow / Catch rings
    if (player.catchFlashTimer > 0) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy - 18 * sc, 32 * sc, 0, Math.PI * 2);
      ctx.stroke();
    } else if (player.speedBoostTimer > 0) {
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.78)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(p.sx, p.sy + 4 * sc, 29 * sc, 12 * sc, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (player.slowTimer > 0 && !player.isKo) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.4)';
      ctx.beginPath();
      ctx.ellipse(p.sx, p.sy + 4 * sc, 25 * sc, 10 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dash trail
    if (player.dashTimer > 0) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = spec.accentHex;
      ctx.beginPath();
      ctx.arc(
        p.sx - player.dashDirX * 18 * sc,
        p.sy - 16 * sc - player.dashDirY * 8 * sc,
        15 * sc,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    // Chibi Character Body + Head
    const bodyY = p.sy - 14 * sc - bounce;
    const headY = bodyY - 17 * sc;
    const bodyR = (player.role === 'tank' ? 18.5 : 15.5) * sc;
    const headR = 12.5 * sc;

    ctx.save();
    if (player.invulnTimer > 0 && !player.isKo && Math.floor(elapsedSec * 22) % 2 === 0) {
      ctx.globalAlpha = 0.65;
    }

    // Body coat (Team color with player accent trim)
    ctx.fillStyle = player.hitFlashTimer > 0 ? '#ffffff' : teamColor;
    ctx.strokeStyle = teamDark;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.sx, bodyY, bodyR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Scarf ribbon
    ctx.fillStyle = player.colorHex || '#facc15';
    drawRoundedRect(ctx, p.sx - 13 * sc, bodyY - 9 * sc, 26 * sc, 6 * sc, 3 * sc);
    ctx.fill();

    // Head
    ctx.fillStyle = player.isKo ? '#cbd5e1' : '#fde68a';
    ctx.strokeStyle = teamDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.sx, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes oriented toward aim direction
    const lookX = Math.cos(player.aimAngle) * 3.5 * sc;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(p.sx + lookX - 3.2 * sc, headY - 1 * sc, 2 * sc, 0, Math.PI * 2);
    ctx.arc(p.sx + lookX + 3.2 * sc, headY - 1 * sc, 2 * sc, 0, Math.PI * 2);
    ctx.fill();

    // Distinct RPG Class Headgear!
    if (player.role === 'tank') {
      ctx.fillStyle = '#0369a1';
      drawRoundedRect(ctx, p.sx - 13 * sc, headY - 15 * sc, 26 * sc, 9 * sc, 4 * sc);
      ctx.fill();
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (player.role === 'sniper') {
      ctx.fillStyle = '#1e3a8a';
      drawRoundedRect(ctx, p.sx - 12 * sc, headY - 13 * sc, 24 * sc, 6 * sc, 3 * sc);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(p.sx + lookX + 4 * sc, headY - 2 * sc, 3.6 * sc, 0, Math.PI * 2);
      ctx.fill();
    } else if (player.role === 'mage') {
      ctx.fillStyle = '#7e22ce';
      ctx.strokeStyle = '#e9d5ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.sx, headY - 28 * sc);
      ctx.lineTo(p.sx - 14 * sc, headY - 9 * sc);
      ctx.lineTo(p.sx + 14 * sc, headY - 9 * sc);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (player.role === 'medic') {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 1.6;
      drawRoundedRect(ctx, p.sx - 11 * sc, headY - 17 * sc, 22 * sc, 10 * sc, 3 * sc);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#10b981';
      ctx.fillRect(p.sx - 1.5 * sc, headY - 15 * sc, 3 * sc, 6 * sc);
      ctx.fillRect(p.sx - 3.5 * sc, headY - 13.5 * sc, 7 * sc, 3 * sc);
    } else {
      // Striker headband
      ctx.fillStyle = '#be123c';
      drawRoundedRect(ctx, p.sx - 13 * sc, headY - 9 * sc, 26 * sc, 5 * sc, 2 * sc);
      ctx.fill();
    }

    // Player emoji emblem on chest
    ctx.font = `700 ${Math.round(11 * sc)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.emoji || spec.icon, p.sx, bodyY + 4 * sc);

    // Tank Active Reflective Ice Shield Arc
    if (player.shieldTimer > 0 && !player.isKo) {
      const shieldDir = player.team === 'blue' ? 1 : -1;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 6 * sc;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(
        p.sx + shieldDir * 8 * sc,
        bodyY - 4 * sc,
        28 * sc,
        shieldDir > 0 ? -0.95 : Math.PI - 0.95,
        shieldDir > 0 ? 0.95 : Math.PI + 0.95
      );
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * sc;
      ctx.stroke();
    }

    // Giant Snowball overhead indicator
    if (player.hasGiantSnowball && !player.isKo) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.sx, headY - 24 * sc, 11 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Frozen Ice Block encasing KO player!
    if (player.isKo) {
      drawRoundedRect(ctx, p.sx - 24 * sc, headY - 16 * sc, 48 * sc, 56 * sc, 9 * sc);
      ctx.fillStyle = 'rgba(186, 230, 253, 0.62)';
      ctx.fill();
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.sx - 16 * sc, headY - 8 * sc);
      ctx.lineTo(p.sx - 4 * sc, headY + 6 * sc);
      ctx.moveTo(p.sx + 6 * sc, headY + 12 * sc);
      ctx.lineTo(p.sx + 16 * sc, headY + 26 * sc);
      ctx.stroke();
    }
    ctx.restore();

    // Charge Meter + 3 Snowball Ammo Dots underneath local player
    if (!player.isKo && (isLocal || player.isCharging)) {
      if (player.isCharging) {
        const cw = 44 * sc;
        drawRoundedRect(ctx, p.sx - cw * 0.5, p.sy + 14 * sc, cw, 6, 3);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fill();
        drawRoundedRect(ctx, p.sx - cw * 0.5, p.sy + 14 * sc, cw * player.chargeRatio, 6, 3);
        ctx.fillStyle = player.chargeRatio >= 0.72 ? '#facc15' : '#38bdf8';
        ctx.fill();
      }
      if (isLocal) {
        const dotY = p.sy + (player.isCharging ? 27 : 18) * sc;
        for (let a = 0; a < SNOWBALL_MAX_AMMO; a++) {
          const dx = (a - 1) * 11 * sc;
          ctx.beginPath();
          ctx.arc(p.sx + dx, dotY, 4 * sc, 0, Math.PI * 2);
          ctx.fillStyle = a < player.ammo ? '#ffffff' : 'rgba(15, 23, 42, 0.55)';
          ctx.fill();
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = a < player.ammo ? '#0284c7' : '#94a3b8';
          ctx.stroke();
        }
      }
    }

    // Floating Name/Role Pill + Hearts above head
    const tagY = headY - (player.role === 'mage' ? 38 : 29) * sc;
    const shortName = player.name.length > 9 ? `${player.name.slice(0, 8)}…` : player.name;
    const pillText = player.isKo
      ? player.revivedThisRound
        ? '🧊 KO!'
        : '🧊 ชุบได้!'
      : `${spec.icon} ${shortName}`;

    ctx.font = '700 11px sans-serif';
    const textW = Math.max(58, (ctx.measureText(pillText)?.width || 64) + 14);
    drawRoundedRect(ctx, p.sx - textW * 0.5, tagY - 13, textW, 18, 9);
    ctx.fillStyle = isLocal ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.82)';
    ctx.fill();
    if (isLocal) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.fillStyle = player.isKo ? '#7dd3fc' : isLocal ? '#fde047' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, p.sx, tagY - 4);

    if (!player.isKo) {
      // Crisp HP hearts pips
      const pipR = 4.2;
      const gap = 10.5;
      const totalW = (player.maxHp - 1) * gap;
      for (let h = 0; h < player.maxHp; h++) {
        const hx = p.sx - totalW * 0.5 + h * gap;
        const hy = tagY - 21;
        ctx.beginPath();
        ctx.arc(hx, hy, pipR, 0, Math.PI * 2);
        ctx.fillStyle = h < player.hp ? '#ef4444' : 'rgba(30, 41, 59, 0.72)';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = h < player.hp ? '#fecaca' : '#64748b';
        ctx.stroke();
      }
    }
  }

  private drawProjectile(
    ctx: CanvasRenderingContext2D,
    proj: SnowballProjectile,
    elapsedSec: number
  ): void {
    const p = projectArenaToScreen(proj.x, proj.y);
    const sc = p.scale;
    const drawY = p.sy - proj.z * sc;
    const r = proj.radius * sc;

    // Ground ellipse shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
    ctx.beginPath();
    ctx.ellipse(p.sx, p.sy, Math.max(5, r * 0.85), Math.max(3, r * 0.35), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    if (proj.kind === 'piercing_icicle') {
      const ang = Math.atan2(proj.vy, proj.vx);
      ctx.translate(p.sx, drawY);
      ctx.rotate(ang);
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(22 * sc, 0);
      ctx.lineTo(-14 * sc, -8 * sc);
      ctx.lineTo(-8 * sc, 0);
      ctx.lineTo(-14 * sc, 8 * sc);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (proj.kind === 'cocoa_flask') {
      ctx.translate(p.sx, drawY);
      ctx.rotate(elapsedSec * 9);
      ctx.fillStyle = '#10b981';
      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 11 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('☕', 0, 1);
    } else {
      // Motion trail for fast / special snowballs
      if (proj.kind === 'charged' || proj.kind === 'counter' || proj.kind === 'giant_snowball') {
        ctx.strokeStyle =
          proj.kind === 'counter'
            ? 'rgba(250, 204, 21, 0.72)'
            : proj.kind === 'giant_snowball'
              ? 'rgba(56, 189, 248, 0.55)'
              : 'rgba(251, 191, 36, 0.6)';
        ctx.lineWidth = r * 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.sx, drawY);
        ctx.lineTo(p.sx - proj.vx * 0.045, drawY - proj.vy * 0.032);
        ctx.stroke();
      }

      ctx.fillStyle =
        proj.kind === 'blizzard_orb'
          ? '#e9d5ff'
          : proj.kind === 'counter'
            ? '#fef08a'
            : proj.kind === 'curve_snowball'
              ? '#ffe4e6'
              : '#ffffff';
      ctx.strokeStyle =
        proj.kind === 'counter' || proj.kind === 'charged'
          ? '#f59e0b'
          : proj.kind === 'blizzard_orb'
            ? '#9333ea'
            : proj.kind === 'curve_snowball'
              ? '#e11d48'
              : proj.team === 'blue'
                ? '#0284c7'
                : '#e11d48';
      ctx.lineWidth = proj.kind === 'charged' || proj.kind === 'counter' ? 3 : 2.2;
      ctx.beginPath();
      ctx.arc(p.sx, drawY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParticlesAndPopups(ctx: CanvasRenderingContext2D): void {
    for (const pt of this.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * a, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const pop of this.popups) {
      const a = Math.max(0, Math.min(1, (pop.life / pop.maxLife) * 1.4));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '900 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  private drawAmbientSnow(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (const fl of this.flakes) {
      ctx.beginPath();
      ctx.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawPhaseOverlays(
    ctx: CanvasRenderingContext2D,
    state: SnowballMatchState,
    elapsedSec: number
  ): void {
    if (state.phase === 'countdown') {
      const sec = Math.ceil(state.phaseTimerSec);
      const text = sec <= 0 ? 'ปาเลย! ❄️' : `ยกที่ ${state.roundNumber} — ${sec}`;
      ctx.save();
      drawRoundedRect(ctx, COURT_CX - 175, 240, 350, 86, 22);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.font = '900 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047';
      ctx.fillText(text, COURT_CX, 284);
      ctx.restore();
    } else if (state.phase === 'round_over') {
      const isBlue = state.lastRoundWinner === 'blue';
      ctx.save();
      drawRoundedRect(ctx, COURT_CX - 220, 232, 440, 102, 22);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fill();
      ctx.strokeStyle = isBlue ? '#38bdf8' : '#fb7185';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.font = '900 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isBlue ? '#7dd3fc' : '#fda4af';
      ctx.fillText(
        isBlue ? `🔵 ทีมฟ้าชนะยกที่ ${state.roundNumber}!` : `🔴 ทีมแดงชนะยกที่ ${state.roundNumber}!`,
        COURT_CX,
        266
      );
      ctx.font = '700 15px sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(state.lastRoundReasonTh || 'เตรียมขึ้นยกถัดไป...', COURT_CX, 304);
      ctx.restore();
    } else if (state.phase === 'sudden_death') {
      const pulse = 0.72 + 0.28 * Math.sin(elapsedSec * 9);
      ctx.save();
      ctx.globalAlpha = pulse;
      drawRoundedRect(ctx, COURT_CX - 180, 90, 360, 36, 18);
      ctx.fillStyle = 'rgba(159, 18, 57, 0.9)';
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '900 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fef08a';
      ctx.fillText('⚡ SUDDEN DEATH • สนามบีบแคบ + โดน 1 ทีออก!', COURT_CX, 108);
      ctx.restore();
    }
  }
}
