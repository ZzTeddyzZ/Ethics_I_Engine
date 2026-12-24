import { resolveConfig } from '../core/config';
import { EngineError } from '../core/errors';

/** Tunable movement parameters. Units are metres, seconds and degrees. */
export interface MovementConfig {
  /** Horizontal speed the player accelerates toward on foot. */
  maxSpeed: number;
  /** Ground acceleration, as a multiple of target speed per second. */
  groundAcceleration: number;
  /** Fraction of speed lost to friction per second at speed. */
  friction: number;
  /** Below this speed friction acts as if moving this fast, giving a crisp stop. */
  stopSpeed: number;
  /** Air acceleration, as a multiple of target speed per second. */
  airAcceleration: number;
  gravity: number;
  terminalSpeed: number;
  /** Peak height of a jump from level ground. */
  jumpHeight: number;
  /** Grace period for jumping after leaving a ledge. */
  coyoteTime: number;
  /** How long a jump pressed in mid-air is remembered. */
  jumpBufferTime: number;
  /** Holding jump keeps jumping. */
  autoJump: boolean;
  /** Tallest ledge climbed without jumping. */
  stepHeight: number;
  /** Steepest walkable slope. */
  maxSlope: number;
  /** Width of the square collision hull. */
  hullWidth: number;
  hullHeight: number;
  eyeHeight: number;

  /** Target speed while sprinting. */
  sprintSpeed: number;
  /** Rate, in m/s², at which the speed target rises (sprinting, standing up). */
  sprintAcceleration: number;
  /** Rate, in m/s², at which the speed target falls. */
  sprintDeceleration: number;

  crouchSpeed: number;
  crouchHeight: number;
  crouchEyeHeight: number;

  slideEnabled: boolean;
  /** Only a sprinting player may start a slide. */
  slideRequiresSprint: boolean;
  /** Slowest horizontal speed from which a slide can start. */
  slideMinSpeed: number;
  /** Speed added when a slide starts, never raising it above slideBoostLimit. */
  slideBoost: number;
  slideBoostLimit: number;
  /** Speed lost per second on level ground, in m/s². */
  slideDeceleration: number;
  /** How strongly slopes speed up or slow down a slide. 1 is physical. */
  slideSlopeGravity: number;
  /** How fast a slide can be turned, in radians per second. */
  slideSteering: number;
  /** A slide ends below this speed. */
  slideEndSpeed: number;
  /** Longest slide, not counting time spent gaining speed downhill. */
  slideMaxDuration: number;
  slideCooldown: number;

  /** Speed limit along the requested direction in the air. 0 uses the ground target. */
  airWishSpeed: number;
  /** Rate at which airborne velocity turns toward the input, in radians per second. */
  airControl: number;
  /** Fraction of horizontal speed lost per second in the air. */
  airFriction: number;
  /**
   * Whether air strafing may raise speed above the ground target, as in Quake.
   * Turn off for conventional movement. Momentum is kept either way.
   */
  airSpeedGain: boolean;

  /** Share of a moving surface's horizontal velocity kept on leaving it. 0 keeps none. */
  platformMomentum: number;
  /** The same for vertical velocity, such as jumping from a rising lift. */
  platformLift: number;
}

export const DEFAULT_MOVEMENT: Readonly<MovementConfig> = {
  maxSpeed: 7,
  groundAcceleration: 11,
  friction: 7,
  stopSpeed: 2.5,
  airAcceleration: 2,
  gravity: 20,
  terminalSpeed: 50,
  jumpHeight: 1.1,
  coyoteTime: 0.08,
  jumpBufferTime: 0.1,
  autoJump: false,
  stepHeight: 0.45,
  maxSlope: 46,
  hullWidth: 0.8,
  hullHeight: 1.8,
  eyeHeight: 1.65,

  sprintSpeed: 10,
  sprintAcceleration: 10,
  sprintDeceleration: 14,

  crouchSpeed: 3.5,
  crouchHeight: 1.1,
  crouchEyeHeight: 0.95,

  slideEnabled: true,
  slideRequiresSprint: true,
  slideMinSpeed: 8.5,
  slideBoost: 2,
  slideBoostLimit: 13,
  slideDeceleration: 6,
  slideSlopeGravity: 1,
  slideSteering: 1.2,
  slideEndSpeed: 4,
  slideMaxDuration: 1.4,
  slideCooldown: 0.35,

  airWishSpeed: 0,
  airControl: 0,
  airFriction: 0,
  airSpeedGain: true,

  platformMomentum: 1,
  platformLift: 1,
};

export function resolveMovement(overrides: Partial<MovementConfig> = {}): MovementConfig {
  const config = resolveConfig('movement', DEFAULT_MOVEMENT, overrides, {
    maxSpeed: [0, 100],
    groundAcceleration: [0, 200],
    friction: [0, 100],
    stopSpeed: [0, 100],
    airAcceleration: [0, 200],
    gravity: [0.01, 200],
    terminalSpeed: [1, 500],
    jumpHeight: [0, 100],
    coyoteTime: [0, 2],
    jumpBufferTime: [0, 2],
    stepHeight: [0, 2],
    maxSlope: [0, 89],
    hullWidth: [0.1, 10],
    hullHeight: [0.2, 10],
    eyeHeight: [0.1, 10],
    sprintSpeed: [0, 100],
    sprintAcceleration: [0.1, 1000],
    sprintDeceleration: [0.1, 1000],
    crouchSpeed: [0, 100],
    crouchHeight: [0.2, 10],
    crouchEyeHeight: [0.1, 10],
    slideMinSpeed: [0, 100],
    slideBoost: [0, 50],
    slideBoostLimit: [0, 200],
    slideDeceleration: [0, 200],
    slideSlopeGravity: [0, 5],
    slideSteering: [0, 20],
    slideEndSpeed: [0, 100],
    slideMaxDuration: [0, 30],
    slideCooldown: [0, 10],
    airWishSpeed: [0, 100],
    airControl: [0, 50],
    airFriction: [0, 20],
    platformMomentum: [0, 2],
    platformLift: [0, 2],
  });
  if (config.crouchHeight > config.hullHeight) {
    throw new EngineError('invalid-config', 'movement.crouchHeight must not exceed hullHeight');
  }
  return config;
}
