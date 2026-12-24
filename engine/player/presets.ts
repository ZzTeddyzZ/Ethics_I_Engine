import type { MovementConfig } from './MovementConfig';

/**
 * Starting points for different styles of game. They are ordinary partial
 * configurations: spread one and override what you need.
 */
export const MOVEMENT_PRESETS = {
  /** The engine defaults. */
  standard: {},
  /** Heavier and more deliberate. */
  tactical: {
    maxSpeed: 4.5,
    sprintSpeed: 7,
    crouchSpeed: 2.2,
    sprintAcceleration: 6,
    jumpHeight: 0.8,
    airAcceleration: 0.8,
    airFriction: 0.3,
    airSpeedGain: false,
    slideMinSpeed: 6,
    slideBoost: 0.5,
    slideDeceleration: 8,
  },
  /**
   * Fast, with strong air strafing and steering, in the spirit of arena
   * shooters. Holding jump keeps hopping and preserves momentum.
   */
  arena: {
    maxSpeed: 9,
    sprintSpeed: 9,
    friction: 6,
    airAcceleration: 12,
    airWishSpeed: 1.2,
    airControl: 2.5,
    jumpHeight: 1.2,
    autoJump: true,
    slideRequiresSprint: false,
    slideMinSpeed: 7,
    slideBoost: 2.5,
    slideBoostLimit: 16,
  },
} satisfies Record<string, Partial<MovementConfig>>;

export type MovementPresetName = keyof typeof MOVEMENT_PRESETS;
