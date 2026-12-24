import { describe, expect, it } from 'vitest';
import {
  BrushCollisionWorld,
  EngineRuntime,
  EntityManager,
  InputBindings,
  InputSystem,
  ManualFrameDriver,
  PlayerSystem,
  Signal,
  WorldSystem,
  DEFAULT_FIRST_PERSON_BINDINGS,
  type CaptureMode,
  type InputSink,
  type InputSource,
} from '../../engine';
import { laboratory } from '../../game/levels/laboratory';

class ScriptedSource implements InputSource {
  captureMode: CaptureMode = 'locked';
  readonly onCaptureChanged = new Signal<CaptureMode>();
  sink!: InputSink;
  connect(sink: InputSink): void {
    this.sink = sink;
  }
  disconnect(): void {}
  async requestCapture(): Promise<CaptureMode> {
    return this.captureMode;
  }
  releaseCapture(): void {}
}

/** Plays the same two seconds through the real runtime at a given frame time. */
async function play(frameMs: (frame: number) => number) {
  const source = new ScriptedSource();
  const input = new InputSystem(source, new InputBindings(DEFAULT_FIRST_PERSON_BINDINGS));
  const collision = new BrushCollisionWorld();
  const entities = new EntityManager();
  const world = new WorldSystem(collision, entities);
  const player = new PlayerSystem({ input, collision, entities });
  const driver = new ManualFrameDriver();
  const runtime = new EngineRuntime({ systems: [input, world, player], frameDriver: driver });

  await runtime.initialize();
  world.loadLevel(laboratory);
  player.teleport(world.spawn().position, 0);
  runtime.start();
  input.setEnabled(true);
  driver.step(0);
  source.sink.codeDown('KeyW');

  const eyeHeights: number[] = [];
  let peak = 0;
  let elapsed = 0;
  let jumped = false;
  for (let frame = 0; elapsed < 2000; frame++) {
    const step = Math.min(frameMs(frame), 2000 - elapsed);
    if (!jumped && elapsed >= 1000) {
      source.sink.codeDown('Space');
      jumped = true;
    }
    elapsed += step;
    driver.step(step);
    eyeHeights.push(player.view.position.y);
    peak = Math.max(peak, player.position.y);
  }
  const result = { ...player.position };
  runtime.dispose();
  return { position: result, peak, eyeHeights };
}

describe('frame rate independence', () => {
  it('covers the same ground at 20, 60, 144 and irregular frame rates', async () => {
    const reference = await play(() => 1000 / 120);
    const patterns = [
      () => 50,
      () => 1000 / 60,
      () => 1000 / 144,
      (frame: number) => [4, 31, 9, 70, 16][frame % 5],
    ];
    for (const pattern of patterns) {
      const { position, peak } = await play(pattern);
      // One tick at full speed is 0.06 m; rounding may shift a run by one tick.
      expect(Math.abs(position.z - reference.position.z)).toBeLessThan(0.07);
      expect(Math.abs(position.x - reference.position.x)).toBeLessThan(1e-6);
      expect(Math.abs(peak - reference.peak)).toBeLessThan(0.05);
    }
  });

  it('moves the camera smoothly between ticks', async () => {
    const { eyeHeights } = await play(() => 1000 / 500);
    const largest = Math.max(...eyeHeights.slice(1).map((y, i) => Math.abs(y - eyeHeights[i])));
    // Jump speed is 6.6 m/s, so 2 ms of motion is about 0.013 m.
    expect(largest).toBeLessThan(0.02);
  });
});
