/**
 * Repeatable player-versus-box experiments, run in the engine's real order:
 * the player moves, physics steps, then the interaction system reacts.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { boxShape, transformShape } from '../../engine/core/ConvexShape';
import { degToRad, lengthOf, sub, vec3, type Vec3 } from '../../engine/core/math';
import { quatFromYaw } from '../../engine/core/quaternion';
import { EntityManager } from '../../engine/entities';
import { BrushCollisionWorld } from '../../engine/physics/BrushCollisionWorld';
import { CollisionLayer } from '../../engine/physics/CollisionWorld';
import { PhysicsWorld } from '../../engine/physics/PhysicsWorld';
import { HavokBackend } from '../../engine/physics/backend/babylon/HavokBackend';
import { FirstPersonController } from '../../engine/player/FirstPersonController';
import { IDLE_COMMAND, type MoveCommand } from '../../engine/player/MovementMode';
import { PlayerPhysicsInteraction } from '../../engine/player/physicsInteraction';

export const TICK = 1 / 120;
export type Gait = 'walk' | 'sprint' | 'crouch';

export interface BoxSpec {
  size: readonly [x: number, y: number, z: number];
  mass: number;
  at: readonly [x: number, z: number];
  /** Degrees. */
  yaw?: number;
}

export interface Arrangement {
  name: string;
  boxes: readonly BoxSpec[];
  /** Ground extents of each wall: x0, x1, z0, z1. */
  walls?: readonly (readonly [number, number, number, number])[];
  /** Index of the box the player walks at. */
  target?: number;
}

export interface Approach {
  /** Degrees around the target. 0 approaches from -Z. */
  angle: number;
  /** Sideways offset of the walking line from the box centre, in metres. */
  offset: number;
  gait: Gait;
}

export interface RunResult {
  /** Could not get away in any of eight directions. */
  stuck: boolean;
  /** Could walk back the way it came. */
  retreats: boolean;
  longestOverlap: number;
  deepest: number;
  /** Ticks spent embedded, trying to move, with no velocity. */
  frozenTicks: number;
  fastestBox: number;
  /** Farthest sideways movement in one tick, which would show a teleport. */
  largestStep: number;
  /** Highest climb in one tick. Stepping onto a tipped box is allowed up to the step height. */
  largestRise: number;
  boxMoved: number;
}

const GAITS: Record<Gait, Partial<MoveCommand>> = {
  walk: {},
  sprint: { sprintHeld: true },
  crouch: { crouchHeld: true },
};

export class BoxLab {
  private bodies: number[] = [];
  private colliders: number[] = [];
  private targets: { id: number; start: Vec3 }[] = [];
  command: MoveCommand = { ...IDLE_COMMAND };
  substeps = 1;

  private constructor(
    private readonly engine: NullEngine,
    private readonly scene: Scene,
    private readonly backend: HavokBackend,
    readonly entities: EntityManager,
    readonly collision: BrushCollisionWorld,
    readonly physics: PhysicsWorld,
    readonly controller: FirstPersonController,
    readonly interaction: PlayerPhysicsInteraction,
  ) {}

  static async create(): Promise<BoxLab> {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const backend = await HavokBackend.create(scene, { gravity: { x: 0, y: -9.81, z: 0 } });
    const entities = new EntityManager();
    const collision = new BrushCollisionWorld();
    const physics = new PhysicsWorld(backend, collision, entities);
    const controller = new FirstPersonController(collision, {}, CollisionLayer.All & ~CollisionLayer.Player);
    const player = entities.create('player', ['player']);
    let lab: BoxLab | null = null;
    const interaction = new PlayerPhysicsInteraction({
      controller,
      playerEntity: () => player.id,
      command: () => lab!.command,
      collision,
      entities,
      physics: () => physics,
    });
    lab = new BoxLab(engine, scene, backend, entities, collision, physics, controller, interaction);
    interaction.initialize();
    lab.solid(vec3(0, -1, 0), vec3(80, 1, 80), true);
    return lab;
  }

  /** Static geometry in both worlds. `permanent` geometry survives `clear`. */
  solid(base: Vec3, size: Vec3, permanent = false): void {
    const collider = this.collision.add(transformShape(boxShape(size), base), { name: 'static' });
    const body = this.physics.createBody({
      motion: 'static',
      pose: { position: vec3(base.x, base.y + size.y / 2, base.z), rotation: quatFromYaw(0) },
      shapes: [{ kind: 'box', halfExtents: vec3(size.x / 2, size.y / 2, size.z / 2) }],
      mirror: false,
    });
    if (permanent) return;
    this.colliders.push(collider);
    this.bodies.push(body);
  }

  box({ size: [x, y, z], mass, at, yaw = 0 }: BoxSpec): number {
    const entity = this.entities.create('box');
    const position = vec3(at[0], y / 2, at[1]);
    const id = this.physics.createBody({
      motion: 'dynamic',
      pose: { position, rotation: quatFromYaw(degToRad(yaw)) },
      shapes: [{ kind: 'box', halfExtents: vec3(x / 2, y / 2, z / 2) }],
      material: 'wood',
      mass,
      entityId: entity.id,
    });
    this.bodies.push(id);
    return id;
  }

  build(arrangement: Arrangement): void {
    this.clear();
    for (const [x0, x1, z0, z1] of arrangement.walls ?? []) {
      this.solid(vec3((x0 + x1) / 2, 0, (z0 + z1) / 2), vec3(x1 - x0, 3, z1 - z0));
    }
    this.targets = arrangement.boxes.map((spec) => {
      const id = this.box(spec);
      return { id, start: this.physics.poseOf(id).position };
    });
  }

  clear(): void {
    for (const id of this.bodies.splice(0)) this.physics.destroyBody(id);
    for (const id of this.colliders.splice(0)) this.collision.remove(id);
    this.targets = [];
  }

  tick(): void {
    this.controller.tick(this.command, TICK);
    this.physics.step(TICK, this.substeps);
    this.interaction.fixedUpdate(TICK);
  }

  /** Depth of the hull's overlap with anything, as the next player tick will see it. */
  overlap(): number {
    const { position, halfExtents } = this.controller.motion;
    const push = this.collision.computePushOut(vec3(position.x, position.y + halfExtents.y, position.z), halfExtents, {
      mask: this.controller.mask,
    });
    return push ? lengthOf(push) : 0;
  }

  /** Runs one approach, or returns null when the starting place is not free. */
  run(arrangement: Arrangement, { angle, offset, gait }: Approach): RunResult | null {
    this.build(arrangement);
    const target = arrangement.boxes[arrangement.target ?? 0];
    const yaw = degToRad(angle);
    const forward = vec3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = vec3(Math.cos(yaw), 0, -Math.sin(yaw));
    const start = vec3(
      target.at[0] - forward.x * 2.4 + right.x * offset,
      0.01,
      target.at[1] - forward.z * 2.4 + right.z * offset,
    );
    const { controller } = this;
    controller.motion.position = start;
    if (this.overlap() > 0) return null;
    controller.teleport(start);

    const base: MoveCommand = { ...IDLE_COMMAND, ...GAITS[gait], yaw };
    const result: RunResult = {
      stuck: true, retreats: false, longestOverlap: 0, deepest: 0, frozenTicks: 0, fastestBox: 0, largestStep: 0, largestRise: 0, boxMoved: 0,
    };
    let streak = 0;
    const play = (seconds: number, command: Partial<MoveCommand>): number => {
      this.command = { ...base, ...command };
      const from = { ...controller.motion.position };
      for (let i = 0; i < Math.round(seconds / TICK); i++) {
        const before = { ...controller.motion.position };
        this.tick();
        const depth = this.overlap();
        streak = depth > 0 ? streak + 1 : 0;
        result.longestOverlap = Math.max(result.longestOverlap, streak * TICK);
        result.deepest = Math.max(result.deepest, depth);
        const step = sub(controller.motion.position, before);
        result.largestStep = Math.max(result.largestStep, Math.hypot(step.x, step.z));
        result.largestRise = Math.max(result.largestRise, step.y);
        const moving = Math.hypot(this.command.forward, this.command.right) > 0;
        const { velocity } = controller.motion;
        if (moving && depth > 0 && Math.hypot(velocity.x, velocity.z) < 1e-6) result.frozenTicks++;
        for (const box of this.targets) {
          result.fastestBox = Math.max(result.fastestBox, lengthOf(this.physics.velocityOf(box.id).linear));
        }
      }
      return Math.hypot(controller.motion.position.x - from.x, controller.motion.position.z - from.z);
    };

    // Boxes start asleep, as they are when a player reaches them.
    play(0.6, { yaw });
    play(1.4, { forward: 1 });
    play(0.5, { forward: 1, right: 1 });
    play(0.5, { forward: 1, right: -1 });
    // Getting away may mean pushing another box along, which is slower in a crouch.
    const enough = gait === 'crouch' ? 0.25 : 0.5;
    for (const turn of [180, 90, -90, 135, -135, 45, -45, 0]) {
      const travelled = play(0.4, { forward: 1, yaw: yaw + degToRad(turn) });
      if (travelled > enough) result.stuck = false;
      if (turn === 180) result.retreats = travelled > enough;
    }
    result.boxMoved = Math.max(...this.targets.map(({ id, start: at }) => lengthOf(sub(this.physics.poseOf(id).position, at))));
    return result;
  }

  dispose(): void {
    this.clear();
    this.physics.dispose();
    this.backend.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}

export const ARRANGEMENTS: readonly Arrangement[] = [
  { name: 'cube, 12 kg', boxes: [{ size: [1, 1, 1], mass: 12, at: [0, 0] }] },
  { name: 'long box, 25 kg', boxes: [{ size: [2, 1, 0.6], mass: 25, at: [0, 0] }] },
  { name: 'tall box, 60 kg', boxes: [{ size: [1.2, 1.5, 0.8], mass: 60, at: [0, 0], yaw: 20 }] },
  { name: 'small box, 4 kg', boxes: [{ size: [0.6, 0.6, 0.6], mass: 4, at: [0, 0], yaw: 45 }] },
  {
    name: 'against a wall',
    boxes: [{ size: [1, 1, 1], mass: 12, at: [0, 0] }],
    walls: [[-6, 6, 0.55, 1.05]],
  },
  {
    name: 'in a corner',
    boxes: [{ size: [1.4, 1, 0.8], mass: 18, at: [0, 0] }],
    walls: [[-6, 1.25, 0.45, 0.95], [0.75, 1.25, -6, 0.45]],
  },
  {
    name: 'adjacent row',
    boxes: [
      { size: [1, 1, 1], mass: 12, at: [0, 0] },
      { size: [1, 1, 1], mass: 12, at: [1.02, 0] },
      { size: [1, 1, 1], mass: 12, at: [0.5, 1.02] },
    ],
  },
  {
    name: 'narrow passage',
    boxes: [{ size: [0.9, 1, 0.9], mass: 12, at: [0, 0], yaw: 15 }],
    walls: [[-1.3, -0.8, -3, 5], [0.8, 1.3, -3, 5]],
  },
];

export interface Summary {
  runs: number;
  stuck: number;
  cannotRetreat: number;
  frozenRuns: number;
  longestOverlap: number;
  deepest: number;
  fastestBox: number;
  largestStep: number;
  largestRise: number;
}

export function sweep(
  lab: BoxLab,
  arrangement: Arrangement,
  angles: readonly number[],
  offsets: readonly number[],
  gaits: readonly Gait[],
): Summary {
  const summary: Summary = {
    runs: 0, stuck: 0, cannotRetreat: 0, frozenRuns: 0, longestOverlap: 0, deepest: 0, fastestBox: 0, largestStep: 0, largestRise: 0,
  };
  for (const gait of gaits) for (const angle of angles) for (const offset of offsets) {
    const result = lab.run(arrangement, { angle, offset, gait });
    if (!result) continue;
    summary.runs++;
    if (result.stuck) summary.stuck++;
    if (!result.retreats) summary.cannotRetreat++;
    if (result.frozenTicks > 12) summary.frozenRuns++;
    for (const key of ['longestOverlap', 'deepest', 'fastestBox', 'largestStep', 'largestRise'] as const) {
      summary[key] = Math.max(summary[key], result[key]);
    }
  }
  return summary;
}
