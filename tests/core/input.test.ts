import { beforeEach, describe, expect, it } from 'vitest';
import { Signal, degToRad } from '../../engine/core';
import {
  InputBindings,
  InputSystem,
  labelForCode,
  type CaptureMode,
  type InputSink,
  type InputSource,
} from '../../engine/input';

class FakeSource implements InputSource {
  captureMode: CaptureMode = 'none';
  readonly onCaptureChanged = new Signal<CaptureMode>();
  sink!: InputSink;
  connect(sink: InputSink): void {
    this.sink = sink;
  }
  disconnect(): void {}
  async requestCapture(): Promise<CaptureMode> {
    return 'locked';
  }
  releaseCapture(): void {}
}

describe('InputSystem', () => {
  let source: FakeSource;
  let input: InputSystem;

  beforeEach(() => {
    source = new FakeSource();
    input = new InputSystem(
      source,
      new InputBindings({ jump: ['Space'], left: ['KeyA'], right: ['KeyD'], fire: ['Mouse0'] }),
      { sensitivity: 0.1 },
    );
    input.initialize();
    input.setEnabled(true);
  });

  it('keeps a tap that begins and ends between ticks', () => {
    source.sink.codeDown('Space');
    source.sink.codeUp('Space');
    input.fixedUpdate();
    expect(input.wasPressed('jump')).toBe(true);
    expect(input.isDown('jump')).toBe(false);
  });

  it('reports a press for exactly one tick and ignores key repeat', () => {
    source.sink.codeDown('Space');
    input.fixedUpdate();
    source.sink.codeDown('Space');
    input.fixedUpdate();
    expect(input.wasPressed('jump')).toBe(false);
    expect(input.isDown('jump')).toBe(true);
  });

  it('cancels opposing directions', () => {
    source.sink.codeDown('KeyA');
    expect(input.axis('left', 'right')).toBe(-1);
    source.sink.codeDown('KeyD');
    expect(input.axis('left', 'right')).toBe(0);
  });

  it('converts pointer counts to angles once', () => {
    source.sink.look(10, 5);
    expect(input.consumeLook().yaw).toBeCloseTo(degToRad(1));
    expect(input.consumeLook().yaw).toBe(0);
    input.configureLook({ invertY: true });
    source.sink.look(0, 10);
    expect(input.consumeLook().pitch).toBeCloseTo(degToRad(-1));
  });

  it('releases everything on focus loss and when disabled', () => {
    source.sink.codeDown('KeyA');
    source.sink.releaseAll();
    expect(input.isDown('left')).toBe(false);

    input.setEnabled(false);
    expect(source.sink.codeDown('KeyA')).toBe(false);
    source.sink.look(50, 50);
    expect(input.isDown('left')).toBe(false);
    expect(input.consumeLook().yaw).toBe(0);
  });

  it('captures a key for rebinding without triggering its action', async () => {
    input.setEnabled(false);
    const pending = input.captureNextCode();
    expect(source.sink.codeDown('Space')).toBe(true);
    await expect(pending).resolves.toBe('Space');

    const cancelled = input.captureNextCode();
    source.sink.codeDown('Escape');
    await expect(cancelled).resolves.toBeNull();
  });
});

describe('InputBindings', () => {
  it('moves a control instead of sharing it', () => {
    const bindings = new InputBindings({ jump: ['Space'], use: ['KeyE'] });
    expect(bindings.rebind('use', 'Space')).toEqual(['jump']);
    expect(bindings.codesFor('jump')).toEqual([]);
    expect(bindings.actionsFor('Space')).toEqual(['use']);
    bindings.reset();
    expect(bindings.codesFor('jump')).toEqual(['Space']);
  });

  it('round-trips through JSON and ignores damaged data', () => {
    const bindings = new InputBindings({ jump: ['Space'], use: ['KeyE'] });
    bindings.rebind('jump', 'KeyJ');
    const restored = new InputBindings({ jump: ['Space'], use: ['KeyE'] });
    restored.load(JSON.parse(JSON.stringify(bindings)));
    expect(restored.codesFor('jump')).toEqual(['KeyJ']);

    restored.load({ removedAction: ['KeyQ'], use: 'KeyZ', jump: [7, 'KeyP'] });
    expect(restored.actions).toEqual(['jump', 'use']);
    expect(restored.codesFor('use')).toEqual(['KeyE']);
    expect(restored.codesFor('jump')).toEqual(['KeyP']);
  });

  it('produces readable labels', () => {
    expect(['KeyW', 'Digit1', 'Space', 'ShiftLeft', 'F3'].map(labelForCode)).toEqual([
      'W', '1', 'Space', 'Left Shift', 'F3',
    ]);
  });
});
