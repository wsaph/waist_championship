/**
 * 60 FPS 2.5D Illustrated Party Dice Board Canvas Renderer (`src/engine/**` — ZERO React imports).
 *
 * Renders the 30-tile Hokkaido Winter × Mario Party serpentine board, golden wooden ladders,
 * playful icy/shabu slides, parabolic hopping player pawns with shields & #1 crowns,
 * 3D-shaded tumbling dice, and celebration particles at <= 2x DPR with zero WebGL context overhead.
 */

import {
  PARTYBOARD_TILES,
  type PartyBoardGameState,
  type PartyBoardTileDef,
  type PartyBoardTileKind,
} from '@/engine/physics/partyboard_rules';

interface AnimatedPawnVisual {
  slotId: string;
  x: number;
  y: number;
  hopY: number;
  scaleX: number;
  scaleY: number;
  queue: Array<{ fromX: number; fromY: number; toX: number; toY: number; durationMs: number; style: 'hop' | 'glide' }>;
  activeSeg: {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    durationMs: number;
    elapsedMs: number;
    style: 'hop' | 'glide';
  } | null;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface DiceAnimState {
  dice: number[];
  elapsedMs: number;
  durationMs: number;
  active: boolean;
}

const TILE_PALETTE: Record<
  PartyBoardTileKind,
  { fillTop: string; fillSide: string; border: string; text: string }
> = {
  start: { fillTop: '#4ade80', fillSide: '#15803d', border: '#14532d', text: '#052e16' },
  normal: { fillTop: '#f8fafc', fillSide: '#cbd5e1', border: '#475569', text: '#1e293b' },
  coin: { fillTop: '#fde047', fillSide: '#ca8a04', border: '#713f12', text: '#422006' },
  ladder: { fillTop: '#86efac', fillSide: '#16a34a', border: '#14532d', text: '#052e16' },
  slide: { fillTop: '#fca5a5', fillSide: '#dc2626', border: '#7f1d1d', text: '#450a0a' },
  boost: { fillTop: '#67e8f9', fillSide: '#0284c7', border: '#0c4a6e', text: '#082f49' },
  trap: { fillTop: '#fdba74', fillSide: '#c2410c', border: '#7c2d12', text: '#431407' },
  item: { fillTop: '#d8b4fe', fillSide: '#9333ea', border: '#4c1d95', text: '#2e1065' },
  swap: { fillTop: '#f9a8d4', fillSide: '#db2777', border: '#831843', text: '#500724' },
  duel: { fillTop: '#fda4af', fillSide: '#e11d48', border: '#881337', text: '#4c0519' },
  finish: { fillTop: '#fef08a', fillSide: '#d97706', border: '#78350f', text: '#451a03' },
};

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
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

export class PartyBoardCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 640;
  private height = 420;
  private dpr = 1;
  private state: PartyBoardGameState | null = null;
  private lastRollSeq = 0;
  private pawns = new Map<string, AnimatedPawnVisual>();
  private particles: BurstParticle[] = [];
  private snowflakes: Array<{ x: number; y: number; r: number; spd: number; drift: number }> = [];
  private diceAnim: DiceAnimState = { dice: [6], elapsedMs: 0, durationMs: 650, active: false };
  private shakeMs = 0;
  private elapsedSec = 0;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('2D Canvas context unavailable for PartyBoardCanvasRenderer');
    }
    this.ctx = context;

    for (let i = 0; i < 32; i++) {
      this.snowflakes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1.3 + Math.random() * 2.1,
        spd: 0.025 + Math.random() * 0.045,
        drift: (Math.random() - 0.5) * 0.025,
      });
    }

    this.resize();
    this.startLoop();
  }

  public resize(): void {
    if (this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(280, Math.floor(rect.width || 640));
    const h = Math.max(220, Math.floor(rect.height || 420));
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    if (this.width !== w || this.height !== h || this.dpr !== dpr) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.resnapIdlePawns();
    }
  }

  private tileCenter(tileIndex: number): { x: number; y: number } {
    const def = PARTYBOARD_TILES[Math.max(0, Math.min(PARTYBOARD_TILES.length - 1, tileIndex))];
    return {
      x: def.nx * this.width,
      y: def.ny * this.height,
    };
  }

  private resnapIdlePawns(): void {
    if (!this.state) return;
    for (const p of this.state.players) {
      const vis = this.pawns.get(p.slotId);
      if (vis && !vis.activeSeg && vis.queue.length === 0) {
        const pt = this.tileCenter(p.tile);
        vis.x = pt.x;
        vis.y = pt.y;
      }
    }
  }

  public syncState(nextState: PartyBoardGameState): void {
    const prevState = this.state;
    this.state = nextState;

    // Ensure every player has a pawn visual
    for (const p of nextState.players) {
      if (!this.pawns.has(p.slotId)) {
        const pt = this.tileCenter(p.tile);
        this.pawns.set(p.slotId, {
          slotId: p.slotId,
          x: pt.x,
          y: pt.y,
          hopY: 0,
          scaleX: 1,
          scaleY: 1,
          queue: [],
          activeSeg: null,
        });
      }
    }

    // Trigger step-by-step animation if a new roll/event arrived
    const roll = nextState.lastRoll;
    if (roll && roll.seq !== this.lastRollSeq) {
      this.lastRollSeq = roll.seq;

      if (roll.dice.length > 0) {
        this.diceAnim = {
          dice: [...roll.dice],
          elapsedMs: 0,
          durationMs: 620,
          active: true,
        };
      }

      const actorVis = this.pawns.get(roll.actorSlotId);
      if (actorVis && roll.pathTiles.length > 0) {
        actorVis.queue.length = 0;
        actorVis.activeSeg = null;
        let prevX = actorVis.x;
        let prevY = actorVis.y;
        for (const tileIdx of roll.pathTiles) {
          const dest = this.tileCenter(tileIdx);
          actorVis.queue.push({
            fromX: prevX,
            fromY: prevY,
            toX: dest.x,
            toY: dest.y,
            durationMs: 175,
            style: 'hop',
          });
          prevX = dest.x;
          prevY = dest.y;
        }
        if (roll.specialJump) {
          const jumpDest = this.tileCenter(roll.specialJump.toTile);
          actorVis.queue.push({
            fromX: prevX,
            fromY: prevY,
            toX: jumpDest.x,
            toY: jumpDest.y,
            durationMs: 420,
            style: 'glide',
          });
        }
      }

      if (roll.specialJump?.otherSlotId && typeof roll.specialJump.otherToTile === 'number') {
        const otherVis = this.pawns.get(roll.specialJump.otherSlotId);
        if (otherVis) {
          const otherDest = this.tileCenter(roll.specialJump.otherToTile);
          otherVis.queue.length = 0;
          otherVis.activeSeg = null;
          otherVis.queue.push({
            fromX: otherVis.x,
            fromY: otherVis.y,
            toX: otherDest.x,
            toY: otherDest.y,
            durationMs: 440,
            style: 'glide',
          });
        }
      }

      if (roll.tone === 'bad' || roll.specialJump?.kind === 'swap' || roll.bouncedFromFinish) {
        this.shakeMs = 340;
      }

      const burstTarget =
        roll.specialJump?.toTile ??
        (roll.pathTiles.length > 0 ? roll.pathTiles[roll.pathTiles.length - 1] : null);
      if (burstTarget !== null) {
        const bp = this.tileCenter(burstTarget);
        const colors =
          roll.tone === 'epic'
            ? ['#fde047', '#f472b6', '#38bdf8', '#4ade80']
            : roll.tone === 'good'
              ? ['#fde047', '#86efac', '#67e8f9']
              : roll.tone === 'bad'
                ? ['#fb7185', '#fb923c', '#facc15']
                : ['#e2e8f0', '#93c5fd'];
        this.spawnBurst(bp.x, bp.y, roll.tone === 'epic' ? 28 : 16, colors);
      }
    } else if (!prevState) {
      this.resnapIdlePawns();
    }
  }

  private spawnBurst(x: number, y: number, count: number, colors: string[]): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 45 + Math.random() * 145;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        size: 3 + Math.random() * 4.5,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.48 + Math.random() * 0.42,
      });
    }
    if (this.particles.length > 140) {
      this.particles.splice(0, this.particles.length - 140);
    }
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.disposed) return;
      const dtMs = this.lastFrameMs > 0 ? Math.min(50, nowMs - this.lastFrameMs) : 16.67;
      this.lastFrameMs = nowMs;
      this.update(dtMs);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private update(dtMs: number): void {
    const dtSec = dtMs * 0.001;
    this.elapsedSec += dtSec;

    if (this.shakeMs > 0) {
      this.shakeMs = Math.max(0, this.shakeMs - dtMs);
    }

    if (this.diceAnim.active) {
      this.diceAnim.elapsedMs += dtMs;
      if (this.diceAnim.elapsedMs >= this.diceAnim.durationMs + 900) {
        this.diceAnim.active = false;
      }
    }

    for (const sf of this.snowflakes) {
      sf.y += sf.spd * dtSec;
      sf.x += sf.drift * dtSec;
      if (sf.y > 1.04) {
        sf.y = -0.04;
        sf.x = Math.random();
      }
      if (sf.x < -0.04) sf.x = 1.04;
      if (sf.x > 1.04) sf.x = -0.04;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dtSec;
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy += 260 * dtSec;
      pt.x += pt.vx * dtSec;
      pt.y += pt.vy * dtSec;
    }

    if (!this.state) return;

    for (const p of this.state.players) {
      const vis = this.pawns.get(p.slotId);
      if (!vis) continue;

      if (!vis.activeSeg && vis.queue.length > 0) {
        const next = vis.queue.shift()!;
        vis.activeSeg = { ...next, elapsedMs: 0 };
      }

      if (vis.activeSeg) {
        vis.activeSeg.elapsedMs += dtMs;
        const rawT = Math.min(1, vis.activeSeg.elapsedMs / Math.max(1, vis.activeSeg.durationMs));
        const easeT =
          vis.activeSeg.style === 'glide'
            ? rawT < 0.5
              ? 2 * rawT * rawT
              : 1 - Math.pow(-2 * rawT + 2, 2) / 2
            : rawT;
        vis.x = vis.activeSeg.fromX + (vis.activeSeg.toX - vis.activeSeg.fromX) * easeT;
        vis.y = vis.activeSeg.fromY + (vis.activeSeg.toY - vis.activeSeg.fromY) * easeT;
        const arcH = vis.activeSeg.style === 'hop' ? 22 : 14;
        vis.hopY = Math.sin(rawT * Math.PI) * arcH;
        vis.scaleX = 1 - Math.sin(rawT * Math.PI) * 0.1;
        vis.scaleY = 1 + Math.sin(rawT * Math.PI) * 0.14;
        if (rawT >= 1) {
          vis.x = vis.activeSeg.toX;
          vis.y = vis.activeSeg.toY;
          vis.hopY = 0;
          vis.scaleX = 1;
          vis.scaleY = 1;
          vis.activeSeg = null;
        }
      } else {
        const target = this.tileCenter(p.tile);
        vis.x += (target.x - vis.x) * Math.min(1, dtSec * 10);
        vis.y += (target.y - vis.y) * Math.min(1, dtSec * 10);
        vis.hopY = 0;
        vis.scaleX = 1;
        vis.scaleY = 1;
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    if (this.shakeMs > 0) {
      const amp = (this.shakeMs / 340) * 5.5;
      ctx.translate((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
    }

    // 1. Cozy Hokkaido Pastel Winter Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#0f2747');
    bgGrad.addColorStop(0.42, '#1d4575');
    bgGrad.addColorStop(1, '#12294a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle snow mountain silhouettes along top horizon
    ctx.fillStyle = 'rgba(186, 230, 253, 0.12)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.36);
    ctx.lineTo(w * 0.18, h * 0.12);
    ctx.lineTo(w * 0.36, h * 0.3);
    ctx.lineTo(w * 0.58, h * 0.08);
    ctx.lineTo(w * 0.78, h * 0.28);
    ctx.lineTo(w * 0.94, h * 0.14);
    ctx.lineTo(w, h * 0.25);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Gentle ambient snow
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    for (const sf of this.snowflakes) {
      ctx.beginPath();
      ctx.arc(sf.x * w, sf.y * h, sf.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Winding Board Track Connector Path
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = Math.max(12, Math.min(w, h) * 0.048);
    ctx.beginPath();
    PARTYBOARD_TILES.forEach((tile, idx) => {
      const pt = this.tileCenter(tile.index);
      if (idx === 0) ctx.moveTo(pt.x, pt.y + 4);
      else ctx.lineTo(pt.x, pt.y + 4);
    });
    ctx.stroke();

    ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.lineWidth = Math.max(6, Math.min(w, h) * 0.022);
    ctx.stroke();
    ctx.restore();

    // 3. Tiles (0..30)
    const tileW = Math.max(38, Math.min(72, w * 0.108));
    const tileH = Math.max(32, Math.min(54, h * 0.132));
    const activePlayer = this.state?.players[this.state.currentTurnIndex] ?? null;

    for (const tile of PARTYBOARD_TILES) {
      this.drawTile(tile, tileW, tileH, activePlayer?.tile === tile.index);
    }

    // 4. Ladders & Slides drawn gracefully OVER tiles so players instantly read shortcuts & hazards
    for (const tile of PARTYBOARD_TILES) {
      if (tile.kind === 'ladder' && typeof tile.targetTile === 'number') {
        this.drawLadder(tile.index, tile.targetTile);
      } else if (tile.kind === 'slide' && typeof tile.targetTile === 'number') {
        this.drawSlide(tile.index, tile.targetTile);
      }
    }

    // 5. Player Pawns (with multi-pawn offset when sharing a tile)
    if (this.state) {
      this.drawPawns(this.state, tileW, tileH);
    }

    // 6. Celebration Particles
    for (const pt of this.particles) {
      const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 7. Rolling 3D-shaded Dice Overlay
    if (this.diceAnim.active && this.diceAnim.dice.length > 0) {
      this.drawDiceOverlay();
    }

    ctx.restore();
  }

  private drawTile(
    tile: PartyBoardTileDef,
    tileW: number,
    tileH: number,
    isActiveTile: boolean
  ): void {
    const ctx = this.ctx;
    const { x, y } = this.tileCenter(tile.index);
    const left = x - tileW * 0.5;
    const top = y - tileH * 0.5;
    const pal = TILE_PALETTE[tile.kind];
    const depth = tile.kind === 'finish' ? 7 : 5;

    // Soft drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    drawRoundedRectPath(ctx, left + 2, top + depth + 2, tileW, tileH, 10);
    ctx.fill();

    // 2.5D Extruded Side Base
    ctx.fillStyle = pal.fillSide;
    drawRoundedRectPath(ctx, left, top + depth, tileW, tileH, 10);
    ctx.fill();

    // Top Surface
    ctx.fillStyle = pal.fillTop;
    drawRoundedRectPath(ctx, left, top, tileW, tileH, 10);
    ctx.fill();

    // Golden pulsing aura on Finish 30 or active player's current tile
    ctx.lineWidth = tile.kind === 'finish' || isActiveTile ? 2.6 : 1.8;
    ctx.strokeStyle =
      tile.kind === 'finish'
        ? '#facc15'
        : isActiveTile
          ? '#38bdf8'
          : pal.border;
    ctx.stroke();

    if (tile.kind === 'finish') {
      const pulse = 0.25 + Math.sin(this.elapsedSec * 4.2) * 0.14;
      ctx.save();
      ctx.strokeStyle = `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 6;
      drawRoundedRectPath(ctx, left - 2, top - 2, tileW + 4, tileH + 4, 12);
      ctx.stroke();
      ctx.restore();
    }

    // Tile Number Badge (top-left)
    ctx.fillStyle = pal.text;
    ctx.font = `900 ${Math.max(9, Math.round(tileH * 0.24))}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(String(tile.index), left + 5, top + 3);

    // Center Emoji Icon
    ctx.font = `${Math.max(14, Math.round(tileH * 0.44))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tile.emoji, x + 2, y + 3);
  }

  private drawLadder(fromIdx: number, toIdx: number): void {
    const ctx = this.ctx;
    const a = this.tileCenter(fromIdx);
    const b = this.tileCenter(toIdx);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 7.5;
    const ny = (dx / len) * 7.5;

    ctx.save();
    ctx.lineCap = 'round';
    // Glow
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.35)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // Two golden rails
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(a.x + nx, a.y + ny);
    ctx.lineTo(b.x + nx, b.y + ny);
    ctx.moveTo(a.x - nx, a.y - ny);
    ctx.lineTo(b.x - nx, b.y - ny);
    ctx.stroke();

    // Rungs
    const rungs = Math.max(4, Math.floor(len / 18));
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.4;
    for (let i = 1; i < rungs; i++) {
      const t = i / rungs;
      const rx = a.x + dx * t;
      const ry = a.y + dy * t;
      ctx.beginPath();
      ctx.moveTo(rx + nx * 0.95, ry + ny * 0.95);
      ctx.lineTo(rx - nx * 0.95, ry - ny * 0.95);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSlide(fromIdx: number, toIdx: number): void {
    const ctx = this.ctx;
    const a = this.tileCenter(fromIdx);
    const b = this.tileCenter(toIdx);
    const mx = (a.x + b.x) * 0.5 + (b.y - a.y) * 0.18;
    const my = (a.y + b.y) * 0.5 - (b.x - a.x) * 0.14;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(127, 29, 29, 0.65)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 5;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -this.elapsedSec * 24;
    ctx.stroke();
    ctx.setLineDash([]);

    // Small directional arrowhead near end
    const ang = Math.atan2(b.y - my, b.x - mx);
    ctx.fillStyle = '#fecdd3';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - Math.cos(ang - 0.5) * 10, b.y - Math.sin(ang - 0.5) * 10);
    ctx.lineTo(b.x - Math.cos(ang + 0.5) * 10, b.y - Math.sin(ang + 0.5) * 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawPawns(state: PartyBoardGameState, tileW: number, tileH: number): void {
    const ctx = this.ctx;
    const leaderTile = Math.max(...state.players.map((p) => p.tile));

    // Group stationary pawns sharing the same tile so they sit side-by-side cleanly
    const tileBuckets = new Map<number, string[]>();
    for (const p of state.players) {
      const arr = tileBuckets.get(p.tile) ?? [];
      arr.push(p.slotId);
      tileBuckets.set(p.tile, arr);
    }

    const baseR = Math.max(12, Math.min(18, Math.min(tileW, tileH) * 0.34));

    state.players.forEach((p, idx) => {
      const vis = this.pawns.get(p.slotId);
      if (!vis) return;
      const bucket = tileBuckets.get(p.tile) ?? [p.slotId];
      const slotInBucket = Math.max(0, bucket.indexOf(p.slotId));
      const count = bucket.length;

      let offX = 0;
      let offY = 0;
      if (!vis.activeSeg && count > 1) {
        const ang = (slotInBucket / count) * Math.PI * 2 - Math.PI / 4;
        offX = Math.cos(ang) * (tileW * 0.22);
        offY = Math.sin(ang) * (tileH * 0.18);
      }

      const isCurrentTurn = state.phase !== 'finished' && idx === state.currentTurnIndex;
      const idleBob = isCurrentTurn && !vis.activeSeg ? Math.abs(Math.sin(this.elapsedSec * 5)) * 5 : 0;
      const px = vis.x + offX;
      const py = vis.y + offY - vis.hopY - idleBob - 6;

      // Ground shadow
      ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
      ctx.beginPath();
      ctx.ellipse(
        vis.x + offX,
        vis.y + offY + 4,
        baseR * 0.85,
        baseR * 0.38,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      ctx.save();
      ctx.translate(px, py);
      ctx.scale(vis.scaleX, vis.scaleY);

      // Active-turn halo ring
      if (isCurrentTurn) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, baseR + 4 + Math.sin(this.elapsedSec * 7) * 1.6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Pawn token body
      ctx.fillStyle = p.colorHex || '#38bdf8';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Gloss highlight
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-baseR * 0.28, -baseR * 0.32, baseR * 0.34, baseR * 0.2, -0.5, 0, Math.PI * 2);
      ctx.fill();

      // Player Emoji
      ctx.font = `${Math.round(baseR * 1.12)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.emoji, 0, 1);

      // Shield bubble
      if (p.hasShield) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, baseR + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Leader Crown when > tile 0
      if (leaderTile > 0 && p.tile === leaderTile) {
        ctx.font = `${Math.round(baseR * 0.78)}px system-ui, sans-serif`;
        ctx.fillText('👑', 0, -baseR - 7);
      }

      ctx.restore();
    });
  }

  private drawDiceOverlay(): void {
    const ctx = this.ctx;
    const t = Math.min(1, this.diceAnim.elapsedMs / this.diceAnim.durationMs);
    const rolling = t < 1;
    const fadeOut =
      this.diceAnim.elapsedMs > this.diceAnim.durationMs + 500
        ? Math.max(0, 1 - (this.diceAnim.elapsedMs - this.diceAnim.durationMs - 500) / 400)
        : 1;

    ctx.save();
    ctx.globalAlpha = fadeOut;

    const count = this.diceAnim.dice.length;
    const dieSize = Math.max(44, Math.min(62, this.height * 0.145));
    const gap = 16;
    const totalW = count * dieSize + (count - 1) * gap;
    const startX = (this.width - totalW) * 0.5;
    const centerY = this.height * 0.5;

    this.diceAnim.dice.forEach((finalVal, idx) => {
      const cx = startX + idx * (dieSize + gap) + dieSize * 0.5;
      const bounce = rolling ? Math.abs(Math.sin(t * Math.PI * 3)) * 24 * (1 - t * 0.5) : 0;
      const rot = rolling ? (1 - t) * (idx === 0 ? 10 : -10) : 0;
      const shownVal = rolling ? ((Math.floor(this.diceAnim.elapsedMs / 65) + idx * 2) % 6) + 1 : finalVal;

      ctx.save();
      ctx.translate(cx, centerY - bounce);
      ctx.rotate(rot);

      // 3D Die shadow + face
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      drawRoundedRectPath(ctx, -dieSize / 2 + 3, -dieSize / 2 + 5, dieSize, dieSize, 12);
      ctx.fill();

      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      drawRoundedRectPath(ctx, -dieSize / 2, -dieSize / 2, dieSize, dieSize, 12);
      ctx.fill();
      ctx.stroke();

      // Pips
      const pipR = dieSize * 0.088;
      const off = dieSize * 0.24;
      const pipCoords: Record<number, Array<[number, number]>> = {
        1: [[0, 0]],
        2: [[-off, -off], [off, off]],
        3: [[-off, -off], [0, 0], [off, off]],
        4: [[-off, -off], [off, -off], [-off, off], [off, off]],
        5: [[-off, -off], [off, -off], [0, 0], [-off, off], [off, off]],
        6: [[-off, -off], [off, -off], [-off, 0], [off, 0], [-off, off], [off, off]],
      };
      ctx.fillStyle = shownVal === 1 || shownVal === 6 ? '#dc2626' : '#0f172a';
      for (const [px, py] of pipCoords[shownVal] || pipCoords[1]) {
        ctx.beginPath();
        ctx.arc(px, py, pipR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    ctx.restore();
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.pawns.clear();
    this.particles.length = 0;
  }
}
