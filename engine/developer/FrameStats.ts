export interface FrameSummary {
  /** Frames per second implied by the mean interval. */
  readonly fps: number;
  readonly meanMs: number;
  /** 99% of frames were at least this fast. */
  readonly p99Ms: number;
  readonly worstMs: number;
  readonly samples: number;
}

/** Rolling window of frame intervals. */
export class FrameStats {
  private readonly intervals: number[] = [];

  constructor(private readonly capacity = 240) {}

  record(intervalMs: number): void {
    if (!(intervalMs > 0)) return;
    this.intervals.push(intervalMs);
    if (this.intervals.length > this.capacity) this.intervals.shift();
  }

  /** Oldest first. */
  get recent(): readonly number[] {
    return this.intervals;
  }

  summary(): FrameSummary {
    const samples = this.intervals.length;
    if (samples === 0) return { fps: 0, meanMs: 0, p99Ms: 0, worstMs: 0, samples };
    const sorted = [...this.intervals].sort((a, b) => a - b);
    const meanMs = sorted.reduce((sum, value) => sum + value, 0) / samples;
    return {
      fps: 1000 / meanMs,
      meanMs,
      p99Ms: sorted[Math.max(0, Math.ceil(samples * 0.99) - 1)],
      worstMs: sorted[samples - 1],
      samples,
    };
  }

  clear(): void {
    this.intervals.length = 0;
  }
}
