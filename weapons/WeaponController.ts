import { EngineError } from '../core/errors';
import {
  add,
  clamp,
  cross,
  degToRad,
  directionFromAngles,
  normalize,
  rightFromYaw,
  scale,
  type ReadonlyVec3,
  type Vec3,
} from '../core/math';
import { Signal } from '../core/Signal';
import type { ColliderId } from '../physics';
import type { Armory } from './Armory';
import type { FireMode, WeaponDefinition } from './types';

export interface Triggers {
  primaryHeld?: boolean;
  primaryPressed?: boolean;
  alternateHeld?: boolean;
  alternatePressed?: boolean;
  reload?: boolean;
}

export interface Aim {
  readonly origin: ReadonlyVec3;
  readonly yaw: number;
  readonly pitch: number;
  /** Horizontal speed of the wielder, for movement spread. */
  readonly speed?: number;
  readonly crouched?: boolean;
}

export interface Wielder {
  readonly entityId?: number;
  /** Colliders the wielder's own attacks pass through. */
  colliders(): readonly ColliderId[];
}

export interface AmmoState {
  magazine: number;
  reserve: number;
}

interface Slot {
  readonly weapon: WeaponDefinition;
  readonly ammo: AmmoState | null;
}

/** A press slightly before the weapon is ready still fires. */
const PRESS_BUFFER = 0.15;
const DEFAULT_DRAW = 0.25;

/** Small repeatable generator, so that spread is the same in tests and replays. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The state of one wielder's weapons: selection, timing, ammunition and spread.
 * Players and enemies use the same class.
 */
export class WeaponController {
  /** Emitted when an attack starts. */
  readonly onFired = new Signal<FireMode>();
  readonly onReloadStarted = new Signal<WeaponDefinition>();
  readonly onEmpty = new Signal<WeaponDefinition>();
  readonly onSwitched = new Signal<WeaponDefinition>();

  private readonly slots: Slot[];
  private index = 0;
  private previous = 0;
  private cooldown = 0;
  private drawing = 0;
  private reloadLeft = 0;
  private bloom = 0;
  private pending: { mode: FireMode; left: number } | null = null;
  private buffered = { primary: 0, alternate: 0 };
  private readonly random: () => number;

  constructor(
    private readonly armory: Armory,
    weapons: readonly WeaponDefinition[],
    private readonly wielder: Wielder,
    seed = 1,
  ) {
    if (weapons.length === 0) {
      throw new EngineError('invalid-config', 'A wielder needs at least one weapon');
    }
    for (const weapon of weapons) validate(weapon, armory);
    this.slots = weapons.map((weapon) => ({
      weapon,
      ammo: weapon.ammo
        ? { magazine: weapon.ammo.magazine, reserve: weapon.ammo.reserve }
        : null,
    }));
    this.random = seeded(seed);
  }

  get weapons(): readonly WeaponDefinition[] {
    return this.slots.map((slot) => slot.weapon);
  }

  get current(): WeaponDefinition {
    return this.slots[this.index].weapon;
  }

  get ammo(): Readonly<AmmoState> | null {
    return this.slots[this.index].ammo;
  }

  /** Fraction of the reload completed, or null when not reloading. */
  get reloadProgress(): number | null {
    const total = this.current.ammo?.reloadSeconds ?? 0;
    return this.reloadLeft > 0 ? 1 - this.reloadLeft / total : null;
  }

  /** Extra spread from recent shots, in degrees. */
  get spreadBloom(): number {
    return this.bloom;
  }

  select(weapon: number | string): boolean {
    const index =
      typeof weapon === 'number' ? weapon : this.slots.findIndex((s) => s.weapon.id === weapon);
    if (index === this.index || !this.slots[index]) return false;
    this.previous = this.index;
    this.index = index;
    this.interrupt();
    this.drawing = this.current.drawSeconds ?? DEFAULT_DRAW;
    this.onSwitched.emit(this.current);
    return true;
  }

  cycle(step: number): boolean {
    const count = this.slots.length;
    return this.select((((this.index + step) % count) + count) % count);
  }

  selectPrevious(): boolean {
    return this.select(this.previous);
  }

  reload(): boolean {
    const { weapon, ammo } = this.slots[this.index];
    if (!weapon.ammo || !ammo || this.reloadLeft > 0 || this.pending) return false;
    if (ammo.magazine >= weapon.ammo.magazine || ammo.reserve <= 0) return false;
    this.reloadLeft = weapon.ammo.reloadSeconds;
    this.onReloadStarted.emit(weapon);
    return true;
  }

  /** Restores every weapon to its starting ammunition. */
  refill(): void {
    for (const { weapon, ammo } of this.slots) {
      if (!weapon.ammo || !ammo) continue;
      ammo.magazine = weapon.ammo.magazine;
      ammo.reserve = weapon.ammo.reserve;
    }
    this.reloadLeft = 0;
  }

  tick(triggers: Triggers, aim: Aim, dt: number): void {
    this.advance(aim, dt);
    if (triggers.reload) this.reload();
    const fired =
      this.trigger('primary', !!triggers.primaryHeld, !!triggers.primaryPressed, aim, dt) ||
      this.trigger('alternate', !!triggers.alternateHeld, !!triggers.alternatePressed, aim, dt);
    // Idle time is not banked: only a continuing burst carries the remainder over.
    if (!fired) this.cooldown = Math.max(0, this.cooldown);
  }

  private advance(aim: Aim, dt: number): void {
    this.cooldown -= dt;
    this.drawing = Math.max(0, this.drawing - dt);
    const recovery = this.current.primary.spread?.recovery ?? 8;
    this.bloom = Math.max(0, this.bloom - recovery * dt);

    if (this.pending && (this.pending.left -= dt) <= 1e-9) {
      const { mode } = this.pending;
      this.pending = null;
      this.attack(mode, aim);
    }
    if (this.reloadLeft > 0 && (this.reloadLeft -= dt) <= 1e-9) this.finishReload();
  }

  private trigger(
    which: 'primary' | 'alternate',
    held: boolean,
    pressed: boolean,
    aim: Aim,
    dt: number,
  ): boolean {
    const mode = this.current[which];
    if (!mode) return false;
    if (pressed) this.buffered[which] = PRESS_BUFFER;
    // A tap counts even for automatic weapons, which may never see it held.
    const wants = (mode.trigger === 'automatic' && held) || this.buffered[which] > 0;
    this.buffered[which] = Math.max(0, this.buffered[which] - dt);
    if (!wants || this.cooldown > 1e-9 || this.drawing > 0 || this.pending || this.reloadLeft > 0) {
      return false;
    }

    const ammo = this.slots[this.index].ammo;
    const cost = mode.ammoPerShot ?? 1;
    if (ammo && ammo.magazine < cost) {
      if (pressed) {
        this.onEmpty.emit(this.current);
        this.reload();
      }
      this.buffered[which] = 0;
      return false;
    }
    if (ammo) ammo.magazine -= cost;
    this.cooldown += 60 / mode.rate;
    this.buffered[which] = 0;
    this.onFired.emit(mode);
    if (mode.windup) this.pending = { mode, left: mode.windup };
    else this.attack(mode, aim);
    return true;
  }

  private attack(mode: FireMode, aim: Aim): void {
    const spread = mode.spread;
    let degrees = 0;
    if (spread) {
      const moving = (spread.moving ?? 0) * clamp((aim.speed ?? 0) / 7, 0, 1);
      degrees = (spread.degrees + this.bloom + moving) * (aim.crouched ? (spread.crouched ?? 1) : 1);
      this.bloom = Math.min(spread.max ?? Infinity, this.bloom + (spread.perShot ?? 0));
    }
    const direction = directionFromAngles(aim.yaw, aim.pitch);
    this.armory.attack({
      origin: aim.origin,
      direction,
      scatter: () => this.scatter(direction, aim.yaw, degToRad(degrees)),
      ownerId: this.wielder.entityId,
      ignore: new Set(this.wielder.colliders()),
      weapon: this.current,
      mode,
    });
  }

  /** A random direction within a cone, evenly spread over its cross-section. */
  private scatter(direction: ReadonlyVec3, yaw: number, angle: number): Vec3 {
    if (angle <= 0) return { ...direction };
    const radius = Math.tan(angle) * Math.sqrt(this.random());
    const theta = this.random() * Math.PI * 2;
    const right = rightFromYaw(yaw);
    const up = cross(direction, right);
    const offset = add(scale(right, Math.cos(theta) * radius), scale(up, Math.sin(theta) * radius));
    return normalize(add(direction, offset));
  }

  private finishReload(): void {
    const { weapon, ammo } = this.slots[this.index];
    this.reloadLeft = 0;
    if (!weapon.ammo || !ammo) return;
    const loaded = Math.min(weapon.ammo.magazine - ammo.magazine, ammo.reserve);
    ammo.magazine += loaded;
    ammo.reserve -= loaded;
  }

  /** Cancels a reload or a wind-up, as switching weapons does. */
  private interrupt(): void {
    this.reloadLeft = 0;
    this.pending = null;
    this.bloom = 0;
    this.buffered = { primary: 0, alternate: 0 };
  }
}

function validate(weapon: WeaponDefinition, armory: Armory): void {
  for (const mode of [weapon.primary, weapon.alternate]) {
    if (!mode) continue;
    if (!(mode.rate > 0)) {
      throw new EngineError('invalid-config', `Weapon "${weapon.id}": rate must be positive`);
    }
    if (!armory.has(mode.fire.behaviour)) {
      throw new EngineError(
        'invalid-config',
        `Weapon "${weapon.id}": unknown behaviour "${mode.fire.behaviour}"`,
      );
    }
  }
  if (weapon.ammo && !(weapon.ammo.magazine > 0 && weapon.ammo.reloadSeconds > 0)) {
    throw new EngineError('invalid-config', `Weapon "${weapon.id}": magazine and reload must be positive`);
  }
}
