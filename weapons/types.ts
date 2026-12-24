import type { SoundDefinition } from '../audio';
import type { HexColor } from '../world';

/** Data for one kind of attack. `behaviour` names the code that performs it. */
export interface FireSpec {
  readonly behaviour: string;
}

/** Instant ray attack. */
export interface HitscanSpec extends FireSpec {
  readonly behaviour: 'hitscan';
  damage: number;
  range: number;
  /** Rays per shot, each with its own spread. */
  pellets?: number;
  damageType?: string;
  /** Impulse, in N·s, given to a physics body that is hit. */
  impulse?: number;
  /** Damage falls linearly between these distances to `minimum` (0 to 1). */
  falloff?: { start: number; end: number; minimum: number };
}

export interface ProjectileSpec extends FireSpec {
  readonly behaviour: 'projectile';
  speed: number;
  /** Downward acceleration in m/s². 0 flies straight. */
  gravity: number;
  radius: number;
  /** Seconds before it detonates or vanishes. */
  lifetime: number;
  /** Damage to whatever it strikes directly. */
  damage: number;
  damageType?: string;
  splash?: { radius: number; damage: number; damageType?: string; hurtsOwner?: boolean; impulse?: number; upwardBias?: number };
  /** Surfaces it may rebound from before detonating. */
  bounces?: number;
  /** Speed kept after a bounce, 0 to 1. */
  restitution?: number;
}

/** Close-range attack against the nearest target in front. */
export interface MeleeSpec extends FireSpec {
  readonly behaviour: 'melee';
  damage: number;
  range: number;
  impulse?: number;
  /** Full width of the cone in front of the attacker, in degrees. */
  arc: number;
  damageType?: string;
}

export interface SpreadDefinition {
  /** Half angle of the cone, in degrees. */
  degrees: number;
  /** Added by each shot, up to `max`, recovering at `recovery` degrees per second. */
  perShot?: number;
  max?: number;
  recovery?: number;
  /** Added while moving. */
  moving?: number;
  /** Multiplier while crouched. */
  crouched?: number;
}

export interface RecoilDefinition {
  /** Upward kick in degrees. */
  pitch: number;
  /** Sideways kick in degrees, randomly left or right. */
  yaw: number;
  /** How quickly the view returns, per second. */
  recovery: number;
}

export interface WeaponEffects {
  color?: HexColor;
  impactColor?: HexColor;
  sounds?: {
    fire?: SoundDefinition;
    impact?: SoundDefinition;
    reload?: SoundDefinition;
    empty?: SoundDefinition;
  };
}

export interface FireMode {
  fire: FireSpec;
  trigger: 'single' | 'automatic';
  /** Attacks per minute. */
  rate: number;
  /** Rounds used per attack, when the weapon has ammunition. Default 1. */
  ammoPerShot?: number;
  spread?: SpreadDefinition;
  recoil?: RecoilDefinition;
  /** Delay between the trigger and the attack. */
  windup?: number;
  effects?: WeaponEffects;
}

export interface WeaponDefinition {
  id: string;
  name: string;
  primary: FireMode;
  alternate?: FireMode;
  /** Omit for weapons that need none. */
  ammo?: { magazine: number; reserve: number; reloadSeconds: number };
  /** Delay after switching to this weapon. */
  drawSeconds?: number;
}
