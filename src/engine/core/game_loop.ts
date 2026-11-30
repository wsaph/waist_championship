export interface GameLoopOptions {
  /**
   * Maximum allowed delta time per frame in seconds (prevents huge physics jumps
   * when returning from a backgrounded browser tab). Defaults to `0.05` (20 FPS floor).
   */
  maxDeltaSec?: number;
  /**
   * Optional predicate returning true when rendering/stepping should pause
   * (e.g. hidden tab or full-screen modal open).
   */
  shouldPause?: (frameCount: number) => boolean;
  onFrame: (deltaSec: number, elapsedSec: number, nowPerfMs: number, frameCount: number) => void;
}

/**
 * Pure TypeScript 60 FPS `requestAnimationFrame` loop controller.
 * Contains zero React state or hooks.
 */
export class GameLoop {
  private readonly maxDeltaSec: number;
  private readonly shouldPause?: (frameCount: number) => boolean;
  private readonly onFrame: (
    deltaSec: number,
    elapsedSec: number,
    nowPerfMs: number,
    frameCount: number
  ) => void;

  private rafId: number | null = null;
  private running = false;
  private lastPerfMs = 0;
  private elapsedSec = 0;
  private frameCount = 0;

  private readonly boundTick: (nowMs: number) => void;

  constructor(options: GameLoopOptions) {
    this.maxDeltaSec = options.maxDeltaSec ?? 0.05;
    this.shouldPause = options.shouldPause;
    this.onFrame = options.onFrame;
    this.boundTick = this.tick.bind(this);
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastPerfMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.boundTick);
    }
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getElapsedSeconds(): number {
    return this.elapsedSec;
  }

  public getFrameCount(): number {
    return this.frameCount;
  }

  /**
   * Allows deterministic manual stepping in headless Node unit tests.
   */
  public stepManual(deltaSec: number, nowPerfMs?: number): void {
    const safeDt = Math.max(0.0001, Math.min(this.maxDeltaSec, deltaSec));
    this.frameCount++;
    if (this.shouldPause?.(this.frameCount)) {
      return;
    }
    this.elapsedSec += safeDt;
    const now = nowPerfMs ?? this.elapsedSec * 1000;
    this.onFrame(safeDt, this.elapsedSec, now, this.frameCount);
  }

  public dispose(): void {
    this.stop();
  }

  private tick(nowPerfMs: number): void {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.boundTick);

    this.frameCount++;
    const rawDelta = Math.max(0, (nowPerfMs - this.lastPerfMs) / 1000);
    this.lastPerfMs = nowPerfMs;

    if (this.shouldPause?.(this.frameCount)) {
      return;
    }

    const clampedDelta = Math.min(this.maxDeltaSec, rawDelta > 0 ? rawDelta : 1 / 60);
    this.elapsedSec += clampedDelta;
    this.onFrame(clampedDelta, this.elapsedSec, nowPerfMs, this.frameCount);
  }
}
