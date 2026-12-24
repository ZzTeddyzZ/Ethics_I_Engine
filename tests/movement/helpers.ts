import { boxShape, transformShape, vec3, type ConvexShape, type ReadonlyVec3 } from '../../engine/core';
import { BrushCollisionWorld } from '../../engine/physics';
import {
  FirstPersonController,
  IDLE_COMMAND,
  type MoveCommand,
  type MoveEvents,
  type MovementConfig,
} from '../../engine/player';

export const TICK = 1 / 120;

export const box = (position: ReadonlyVec3, size: ReadonlyVec3): ConvexShape =>
  transformShape(boxShape(size), position);

/** A controller resting on a large floor, plus any extra shapes. */
export function onFloor(shapes: ConvexShape[] = [], config: Partial<MovementConfig> = {}) {
  const world = new BrushCollisionWorld();
  world.add(box(vec3(0, -1, 0), vec3(200, 1, 200)), { name: 'floor' });
  for (const shape of shapes) world.add(shape);
  const controller = new FirstPersonController(world, config);
  controller.teleport(vec3());
  run(controller, 0.1);
  return { world, controller };
}

/** Holds a command for a duration and returns the events of every tick. */
export function run(
  controller: FirstPersonController,
  seconds: number,
  command: Partial<MoveCommand> = {},
  tick = TICK,
): MoveEvents[] {
  return Array.from({ length: Math.round(seconds / tick) }, () =>
    controller.tick({ ...IDLE_COMMAND, ...command }, tick),
  );
}

export const jump = (controller: FirstPersonController, extra: Partial<MoveCommand> = {}): MoveEvents =>
  controller.tick({ ...IDLE_COMMAND, jumpPressed: true, jumpHeld: true, ...extra }, TICK);
