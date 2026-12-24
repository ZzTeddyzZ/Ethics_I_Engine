import { describe, expect, it, vi } from 'vitest';
import { EngineError, EngineRuntime, Logger, ManualFrameDriver, type System } from '../../engine/core';

const quiet = new Logger('test', 'error', () => {});

function setup(systems: System[], tickRate = 100) {
  const driver = new ManualFrameDriver();
  const runtime = new EngineRuntime({
    systems,
    frameDriver: driver,
    timing: { tickRate },
    logger: quiet,
  });
  return { driver, runtime };
}

function recorder(id: string, log: string[], extra: Partial<System> = {}): System {
  return {
    id,
    initialize: () => void log.push(`${id}.initialize`),
    beginFrame: () => void log.push(`${id}.beginFrame`),
    fixedUpdate: () => void log.push(`${id}.fixedUpdate`),
    update: () => void log.push(`${id}.update`),
    render: () => void log.push(`${id}.render`),
    dispose: () => void log.push(`${id}.dispose`),
    ...extra,
  };
}

describe('EngineRuntime', () => {
  it('runs phases in order across all systems', async () => {
    const log: string[] = [];
    const { driver, runtime } = setup([recorder('a', log), recorder('b', log)]);
    await runtime.initialize();
    runtime.start();
    driver.step(0);
    log.length = 0;
    driver.step(20);
    expect(log).toEqual([
      'a.beginFrame', 'b.beginFrame',
      'a.fixedUpdate', 'b.fixedUpdate',
      'a.fixedUpdate', 'b.fixedUpdate',
      'a.update', 'b.update',
      'a.render', 'b.render',
    ]);
  });

  it('keeps rendering but stops simulating while paused', async () => {
    const log: string[] = [];
    const { driver, runtime } = setup([recorder('a', log)]);
    await runtime.initialize();
    runtime.start({ paused: true });
    driver.step(0);
    driver.step(50);
    expect(log).toContain('a.render');
    expect(log).not.toContain('a.fixedUpdate');

    runtime.resume();
    driver.step(20);
    expect(log.filter((entry) => entry === 'a.fixedUpdate')).toHaveLength(2);
  });

  it('disposes in reverse order, once', async () => {
    const log: string[] = [];
    const { driver, runtime } = setup([recorder('a', log), recorder('b', log)]);
    await runtime.initialize();
    runtime.start();
    log.length = 0;
    runtime.dispose();
    runtime.dispose();
    expect(log).toEqual(['b.dispose', 'a.dispose']);
    expect(driver.active).toBe(false);
  });

  it('cleans up started systems when one fails to initialize', async () => {
    const log: string[] = [];
    const broken = recorder('b', log, {
      initialize: () => {
        throw new Error('no device');
      },
    });
    const { runtime } = setup([recorder('a', log), broken, recorder('c', log)]);
    const onError = vi.fn();
    runtime.onError.subscribe(onError);

    await expect(runtime.initialize()).rejects.toMatchObject({ code: 'system-init-failed' });
    expect(runtime.state).toBe('failed');
    expect(onError).toHaveBeenCalledOnce();
    expect(log).toEqual(['a.initialize', 'b.dispose', 'a.dispose']);
  });

  it('releases a system that finishes initializing after disposal', async () => {
    const log: string[] = [];
    let finish = (): void => {};
    const slow = recorder('slow', log, {
      initialize: () =>
        new Promise<void>((resolve) => {
          finish = () => {
            log.push('slow.acquired');
            resolve();
          };
        }),
    });
    const { runtime } = setup([slow, recorder('later', log)]);
    const initializing = runtime.initialize();
    runtime.dispose();
    finish();
    await expect(initializing).rejects.toMatchObject({ code: 'disposed' });
    expect(log).toEqual(['slow.acquired', 'slow.dispose']);
  });

  it('stops and reports the responsible system when a frame throws', async () => {
    const faulty: System = {
      id: 'faulty',
      update: () => {
        throw new Error('boom');
      },
    };
    const { driver, runtime } = setup([faulty]);
    const errors: EngineError[] = [];
    runtime.onError.subscribe((error) => errors.push(error));
    await runtime.initialize();
    runtime.start();
    driver.step(16);
    expect(runtime.state).toBe('failed');
    expect(driver.active).toBe(false);
    expect(errors[0].message).toContain('"faulty"');
  });

  it('rejects invalid compositions and lifecycle calls', () => {
    expect(() => setup([{ id: 'a' }, { id: 'a' }])).toThrow(/Duplicate/);
    expect(() => setup([{ id: 'b', requires: ['a'] }, { id: 'a' }])).toThrow(/registered before/);
    expect(() => setup([]).runtime.start()).toThrow(/Cannot start/);
  });
});
