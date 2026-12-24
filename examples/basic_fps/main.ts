/**
 * The smallest useful game: one level, changed movement, no UI framework.
 *
 * It imports nothing from game/ or src/, which demonstrates that the engine does
 * not depend on the laboratory. Run `npm run dev` and open /examples/basic_fps/.
 */
import {
  PlayerAction,
  createFirstPersonEngine,
  createNotice,
  vec3,
  type LevelDefinition,
} from '../../engine';

const level: LevelDefinition = {
  id: 'courtyard',
  name: 'Courtyard',
  killY: -10,
  environment: {
    skyZenith: '#31445e',
    skyHorizon: '#c9a98f',
    sun: { direction: vec3(-1, -0.6, 0.4), color: '#ffd9ad', intensity: 2 },
    ambient: { sky: '#aebfd6', ground: '#57504a', intensity: 0.8 },
  },
  materials: {
    ground: { color: '#6f6a63', accent: '#2b2825', pattern: 'grid' },
    stone: { color: '#a59a8b' },
  },
  spawns: [{ id: 'start', position: vec3(0, 0, -8) }],
  pieces: [
    { kind: 'box', name: 'ground', material: 'ground', position: vec3(0, -1, 0), size: vec3(24, 1, 24) },
    { kind: 'box', name: 'dais', material: 'stone', position: vec3(0, 0, 4), size: vec3(8, 1, 6) },
    { kind: 'stairs', name: 'dais steps', material: 'stone', position: vec3(0, 0, 0), size: vec3(3, 1, 2), steps: 4 },
    { kind: 'prism', name: 'pillar', material: 'stone', position: vec3(0, 1, 5), sides: 6, height: 3, radius: 0.6 },
  ],
};

const container = document.querySelector<HTMLElement>('#view')!;

const engine = await createFirstPersonEngine({
  container,
  level,
  movement: { maxSpeed: 5, jumpHeight: 2, gravity: 9.8 },
  developer: false,
});

// Movement is extended from outside the engine. This one doubles speed while
// moving straight ahead; a sprint key would use the same hook.
engine.player.controller.setModifier('forward-rush', (config, _motion, command) => {
  if (command.forward > 0 && command.right === 0) config.maxSpeed *= 2;
});

const prompt = createNotice('Click to play');
engine.hud.add('prompt', prompt);
engine.runtime.onStateChanged.subscribe((state) => {
  prompt.element.toggleAttribute('hidden', state === 'running');
});
container.addEventListener('click', () => {
  if (engine.runtime.state === 'paused') void engine.enterPlay();
});

console.info('Jump is bound to', engine.input.bindings.codesFor(PlayerAction.Jump));
