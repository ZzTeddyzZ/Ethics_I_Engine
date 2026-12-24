import type { Vec3 } from '../core/math';
import type { CollisionWorld, KinematicBody, GroundContact } from '../physics';
import type { MovementConfig } from './MovementConfig';

/**
 * Everything the player intends to do during one tick.
 *
 * Commands contain no devices, so the same controller can be driven by input,
 * recorded demos, bots or tests.
 */
export interface MoveCommand {
  /** -1 to 1, relative to the view. */
  forward: number;
  right: number;
  /** -1 to 1. Used by modes with vertical control. */
  up: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  yaw: number;
  pitch: number;
  sprintHeld?: boolean;
  crouchHeld?: boolean;
  crouchPressed?: boolean;
}

export const IDLE_COMMAND: Readonly<MoveCommand> = {
  forward: 0,
  right: 0,
  up: 0,
  jumpPressed: false,
  jumpHeld: false,
  yaw: 0,
  pitch: 0,
  sprintHeld: false,
  crouchHeld: false,
  crouchPressed: false,
};

export interface PlayerMotion extends KinematicBody {
  /** Null while airborne. */
  ground: GroundContact | null;
  /** Seconds since last touching the ground. */
  airTime: number;
  coyoteRemaining: number;
  jumpBufferRemaining: number;
  /** The hull is at crouch height. */
  crouched: boolean;
  /** Sprinting when last on the ground. */
  sprinting: boolean;
  /** Current ground speed target minus maxSpeed; ramps between gaits. */
  gaitOffset: number;
  /** Seconds spent sliding, or null when not sliding. */
  slideTime: number | null;
  slideCooldownRemaining: number;
  /** Touched down on the previous tick. */
  justLanded: boolean;
}

/** What happened during a tick, for audio, animation and camera effects. */
export interface MoveEvents {
  jumped: boolean;
  /** Downward speed at touchdown, or null if the player did not land. */
  landedSpeed: number | null;
  /** Height changed at once by a ledge: positive stepping up, negative stepping down. */
  stepped: number;
  slideStarted: boolean;
}

export interface MovementContext {
  readonly motion: PlayerMotion;
  readonly command: Readonly<MoveCommand>;
  /** Parameters after modifiers have been applied for this tick. */
  readonly config: Readonly<MovementConfig>;
  readonly world: CollisionWorld;
  readonly dt: number;
  readonly events: MoveEvents;
  /** Collision layers that block this body. */
  readonly mask: number;
}

/**
 * A complete style of movement, such as walking, swimming or climbing.
 * Exactly one mode is active at a time.
 */
export interface MovementMode {
  readonly id: string;
  /** False for modes that pass through geometry. Defaults to true. */
  readonly collides?: boolean;
  enter?(motion: PlayerMotion): void;
  exit?(motion: PlayerMotion): void;
  tick(context: MovementContext): void;
}

/**
 * Adjusts parameters before the active mode runs: sprinting, status effects,
 * surface friction. `config` is a scratch copy that is safe to mutate.
 */
export type MovementModifier = (
  config: MovementConfig,
  motion: Readonly<PlayerMotion>,
  command: Readonly<MoveCommand>,
) => void;

/** World-space horizontal direction requested by the command, length 0 to 1. */
export function wishDirection(command: Readonly<MoveCommand>): Vec3 {
  const sin = Math.sin(command.yaw);
  const cos = Math.cos(command.yaw);
  const x = sin * command.forward + cos * command.right;
  const z = cos * command.forward - sin * command.right;
  const length = Math.hypot(x, z);
  const limit = length > 1 ? 1 / length : 1;
  return { x: x * limit, y: 0, z: z * limit };
}
