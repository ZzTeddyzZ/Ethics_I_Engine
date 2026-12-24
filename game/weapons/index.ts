/** The laboratory's weapons. Each is data; none needs code of its own. */
import type { HitscanSpec, MeleeSpec, ProjectileSpec, SoundDefinition, WeaponDefinition } from '../../engine';

const noise = (frequency: number, seconds: number, volume: number): SoundDefinition => ({
  wave: 'noise',
  frequency,
  endFrequency: frequency / 6,
  seconds,
  volume,
});
const tone = (wave: SoundDefinition['wave'], from: number, to: number, seconds: number, volume: number): SoundDefinition => ({
  wave,
  frequency: from,
  endFrequency: to,
  seconds,
  volume,
});

const click = tone('square', 900, 700, 0.04, 0.15);
const load = tone('triangle', 300, 700, 0.18, 0.25);

const bullet = (damage: number, range: number): HitscanSpec => ({
  behaviour: 'hitscan',
  damage,
  range,
  falloff: { start: 30, end: 90, minimum: 0.5 },
});

export const pistol: WeaponDefinition = {
  id: 'pistol',
  name: 'Pistol',
  ammo: { magazine: 12, reserve: 120, reloadSeconds: 1.2 },
  primary: {
    fire: bullet(25, 120),
    trigger: 'single',
    rate: 360,
    spread: { degrees: 0.4, perShot: 0.9, max: 4, recovery: 8, moving: 1.5, crouched: 0.6 },
    recoil: { pitch: 1.3, yaw: 0.4, recovery: 9 },
    effects: { color: '#ffe08a', sounds: { fire: noise(3500, 0.16, 0.5), impact: noise(900, 0.08, 0.2), reload: load, empty: click } },
  },
  // A slow, steady shot for distant targets.
  alternate: {
    fire: bullet(45, 150),
    trigger: 'single',
    rate: 90,
    spread: { degrees: 0.05 },
    recoil: { pitch: 3, yaw: 0.2, recovery: 6 },
    effects: { color: '#ffffff', sounds: { fire: noise(2400, 0.26, 0.65), impact: noise(900, 0.08, 0.2) } },
  },
};

const rocket: ProjectileSpec = {
  behaviour: 'projectile',
  speed: 28,
  gravity: 6,
  radius: 0.12,
  lifetime: 6,
  damage: 40,
  splash: { radius: 3.5, damage: 60 },
};

const grenade: ProjectileSpec = {
  behaviour: 'projectile',
  speed: 16,
  gravity: 18,
  radius: 0.14,
  lifetime: 2.2,
  damage: 20,
  bounces: 3,
  restitution: 0.55,
  splash: { radius: 4.5, damage: 90, hurtsOwner: true },
};

export const launcher: WeaponDefinition = {
  id: 'launcher',
  name: 'Launcher',
  ammo: { magazine: 4, reserve: 40, reloadSeconds: 1.8 },
  drawSeconds: 0.4,
  primary: {
    fire: rocket,
    trigger: 'automatic',
    rate: 75,
    recoil: { pitch: 2.5, yaw: 0.3, recovery: 7 },
    effects: { color: '#ff9d3c', impactColor: '#ff7a2a', sounds: { fire: noise(900, 0.3, 0.6), impact: noise(500, 0.6, 0.8), reload: load, empty: click } },
  },
  alternate: {
    fire: grenade,
    trigger: 'single',
    rate: 50,
    recoil: { pitch: 2, yaw: 0.3, recovery: 7 },
    effects: { color: '#9be36b', impactColor: '#c6f07a', sounds: { fire: tone('sine', 220, 90, 0.2, 0.6), impact: noise(420, 0.7, 0.9) } },
  },
};

const swing = (damage: number, range: number, arc: number): MeleeSpec => ({
  behaviour: 'melee',
  damage,
  range,
  arc,
});

export const baton: WeaponDefinition = {
  id: 'baton',
  name: 'Baton',
  drawSeconds: 0.15,
  primary: {
    fire: swing(35, 2.2, 80),
    trigger: 'automatic',
    rate: 130,
    windup: 0.08,
    effects: { impactColor: '#e8f1ff', sounds: { fire: noise(1200, 0.12, 0.2), impact: tone('triangle', 180, 60, 0.14, 0.7) } },
  },
  alternate: {
    fire: swing(80, 2.4, 60),
    trigger: 'single',
    rate: 50,
    windup: 0.35,
    recoil: { pitch: -2, yaw: 1, recovery: 6 },
    effects: { impactColor: '#ffffff', sounds: { fire: noise(700, 0.3, 0.25), impact: tone('triangle', 140, 40, 0.25, 0.9) } },
  },
};

export const LOADOUT: readonly WeaponDefinition[] = [pistol, launcher, baton];
