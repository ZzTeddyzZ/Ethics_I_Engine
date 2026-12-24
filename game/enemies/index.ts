/** Four configurations of the same framework. None has code of its own. */
import { vec3, type EnemyDefinition, type EnemySpawn, type WeaponDefinition } from '../../engine';

const prod = (damage: number, rate: number): WeaponDefinition => ({
  id: `prod-${damage}`,
  name: 'Shock prod',
  primary: {
    fire: { behaviour: 'melee', damage, range: 2, arc: 90 } as WeaponDefinition['primary']['fire'],
    trigger: 'single',
    rate,
    windup: 0.35,
    effects: {
      impactColor: '#ff5b5b',
      sounds: { fire: { wave: 'sawtooth', frequency: 160, endFrequency: 320, seconds: 0.25, volume: 0.25 } },
    },
  },
});

/** Slow enough to dodge. */
const bolt: WeaponDefinition = {
  id: 'bolt',
  name: 'Bolt caster',
  primary: {
    fire: { behaviour: 'projectile', speed: 17, gravity: 0, radius: 0.12, lifetime: 3, damage: 9 } as WeaponDefinition['primary']['fire'],
    trigger: 'single',
    rate: 50,
    effects: {
      color: '#ff5bd1',
      impactColor: '#ff8fe0',
      sounds: { fire: { wave: 'square', frequency: 520, endFrequency: 140, seconds: 0.2, volume: 0.25 } },
    },
  },
};

export const guard: EnemyDefinition = {
  id: 'guard',
  name: 'Guard',
  health: 100,
  movement: { maxSpeed: 2.6 },
  perception: { range: 22, fov: 100, reaction: 0.4, memory: 4 },
  attack: { weapon: bolt, range: 14, aimError: 2.5 },
  searchTime: 5,
  appearance: { body: 'enemyBody', visor: 'enemyVisor', dissolve: 'enemyDissolve' },
};

export const hunter: EnemyDefinition = {
  id: 'hunter',
  name: 'Hunter',
  health: 150,
  movement: { maxSpeed: 4.6 },
  perception: { range: 18, fov: 120, reaction: 0.25, memory: 6 },
  attack: { weapon: prod(14, 60), range: 1.8 },
  searchTime: 6,
  appearance: { body: 'enemyMelee', visor: 'enemyVisor', dissolve: 'enemyDissolve' },
};

export const sentry: EnemyDefinition = {
  id: 'sentry',
  name: 'Sentry',
  health: 80,
  movement: { maxSpeed: 0 },
  perception: { range: 35, fov: 60, reaction: 0.8, memory: 3 },
  attack: { weapon: bolt, range: 32, aimError: 1.5 },
  holdsPosition: true,
  searchTime: 4,
  appearance: { body: 'enemyBody', visor: 'enemyVisor', dissolve: 'enemyDissolve' },
};

export const scout: EnemyDefinition = {
  id: 'scout',
  name: 'Scout',
  health: 60,
  movement: { maxSpeed: 5.5 },
  perception: { range: 14, fov: 170, reaction: 0.2, memory: 3 },
  attack: { weapon: prod(7, 90), range: 1.6 },
  searchTime: 3,
  appearance: { body: 'enemyScout', visor: 'enemyVisor', dissolve: 'enemyDissolve' },
};

const at = (x: number, z: number) => vec3(x, 0, z);

export const AI_LAB_SPAWNS: readonly EnemySpawn[] = [
  { enemy: guard, position: at(-8, 114), patrol: [at(-8, 112), at(6, 112), at(6, 142), at(-8, 142)] },
  { enemy: hunter, position: at(-20, 130), yaw: 180, patrol: [at(-20, 130), at(-20, 114), at(-20, 122), at(-20, 138)] },
  { enemy: scout, position: at(14, 140), yaw: 90, patrol: [at(26, 140), at(26, 116), at(14, 116), at(14, 140)] },
  { enemy: sentry, position: vec3(0, 1.5, 148), yaw: 180 },
];
