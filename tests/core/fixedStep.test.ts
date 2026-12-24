import { describe, expect, it } from 'vitest';
import { FixedStep } from '../../engine/core';

describe('FixedStep', () => {
  it.each([24, 30, 59.94, 60, 144, 240, 500])(
    'runs the same number of ticks per second at %d fps',
    (fps) => {
      const fixed = new FixedStep({ tickRate: 120 });
      let ticks = 0;
      for (let frame = 0; frame < fps * 10; frame++) ticks += fixed.advance(1 / fps).steps;
      expect(Math.abs(ticks - 1200)).toBeLessThanOrEqual(1);
    },
  );

  it('reports the unsimulated remainder as an interpolation factor', () => {
    const fixed = new FixedStep({ tickRate: 100 });
    const plan = fixed.advance(0.025);
    expect(plan.steps).toBe(2);
    expect(plan.alpha).toBeCloseTo(0.5);
  });

  it('bounds the work done after a stall and reports what was dropped', () => {
    const fixed = new FixedStep({ tickRate: 100, maxFrameDelta: 0.1 });
    const plan = fixed.advance(5);
    expect(plan.steps).toBe(10);
    expect(plan.dropped).toBeCloseTo(4.9);
    expect(fixed.advance(0).steps).toBe(0);
  });

  it('ignores a clock that runs backwards', () => {
    expect(new FixedStep().advance(-1)).toMatchObject({ steps: 0, dropped: 0 });
  });

  it('rejects unusable configuration', () => {
    expect(() => new FixedStep({ tickRate: 0 })).toThrow(/tickRate/);
    expect(() => new FixedStep({ tickrate: 60 } as never)).toThrow(/unknown option/);
  });
});
