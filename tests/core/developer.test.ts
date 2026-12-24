import { describe, expect, it } from 'vitest';
import { CommandRegistry, FrameStats } from '../../engine/developer';
import { EntityManager, Transform, defineComponent } from '../../engine/entities';
import { vec3 } from '../../engine/core';

describe('CommandRegistry', () => {
  it('parses arguments and reports failures without throwing', () => {
    const commands = new CommandRegistry();
    commands.register({
      name: 'sum',
      description: 'Add numbers',
      usage: '<a> <b>',
      run: ([a, b]) => {
        if (b === undefined) throw new Error('expected two numbers');
        return String(Number(a) + Number(b));
      },
    });
    expect(commands.execute('  sum 2   3 ')).toEqual({ ok: true, output: '5' });
    expect(commands.execute('sum 2')).toEqual({ ok: false, output: 'sum: expected two numbers' });
    expect(commands.execute('missing').ok).toBe(false);
    expect(commands.execute('help').output).toContain('sum <a> <b>: Add numbers');
  });
});

describe('FrameStats', () => {
  it('summarizes a rolling window', () => {
    const stats = new FrameStats(100);
    for (let i = 0; i < 50; i++) stats.record(1000);
    for (let i = 0; i < 99; i++) stats.record(10);
    stats.record(60);
    const summary = stats.summary();
    expect(summary.samples).toBe(100);
    expect(summary.meanMs).toBeCloseTo(10.5);
    expect(summary.p99Ms).toBe(10);
    expect(summary.worstMs).toBe(60);
  });

  it('is safe when empty', () => {
    expect(new FrameStats().summary()).toMatchObject({ fps: 0, samples: 0 });
  });
});

describe('EntityManager', () => {
  it('stores typed components and finds entities by component or tag', () => {
    const Health = defineComponent<{ points: number }>('health');
    const entities = new EntityManager();
    const crate = entities.create('crate', ['prop']).set(Transform, { position: vec3(), yaw: 0 });
    const guard = entities.create('guard').set(Transform, { position: vec3(), yaw: 0 }).set(Health, { points: 50 });

    expect(entities.withComponents(Transform)).toEqual([crate, guard]);
    expect(entities.withComponents(Transform, Health)).toEqual([guard]);
    expect(entities.withTag('prop')).toEqual([crate]);
    expect(guard.get(Health)?.points).toBe(50);
    expect(guard.componentNames).toEqual(['transform', 'health']);
  });

  it('announces destruction while components can still be read', () => {
    const entities = new EntityManager();
    const entity = entities.create('crate').set(Transform, { position: vec3(1, 2, 3), yaw: 0 });
    let seen: number | undefined;
    entities.onDestroying.subscribe((leaving) => {
      seen = leaving.get(Transform)?.position.x;
    });
    expect(entities.destroy(entity.id)).toBe(true);
    expect(entities.destroy(entity.id)).toBe(false);
    expect(seen).toBe(1);
  });
});
