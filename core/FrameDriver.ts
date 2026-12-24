/** Source of frame callbacks. Timestamps are in milliseconds. */
export interface FrameDriver {
  start(onFrame: (timestamp: number) => void): void;
  stop(): void;
}

/** Drives the engine from the browser's display refresh. */
export class AnimationFrameDriver implements FrameDriver {
  private handle: number | null = null;

  start(onFrame: (timestamp: number) => void): void {
    this.stop();
    const loop = (timestamp: number): void => {
      // Schedule first so that a callback calling stop() cancels the next frame.
      this.handle = requestAnimationFrame(loop);
      onFrame(timestamp);
    };
    this.handle = requestAnimationFrame(loop);
  }

  stop(): void {
    if (this.handle !== null) cancelAnimationFrame(this.handle);
    this.handle = null;
  }
}

/** Driver advanced by hand, for tests and offline tools. */
export class ManualFrameDriver implements FrameDriver {
  private onFrame: ((timestamp: number) => void) | null = null;
  private now = 0;

  start(onFrame: (timestamp: number) => void): void {
    this.onFrame = onFrame;
  }

  stop(): void {
    this.onFrame = null;
  }

  get active(): boolean {
    return this.onFrame !== null;
  }

  /** Advances the clock and delivers one frame. */
  step(milliseconds: number): void {
    this.now += milliseconds;
    this.onFrame?.(this.now);
  }
}
