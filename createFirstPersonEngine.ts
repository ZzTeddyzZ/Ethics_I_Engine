import { EngineRuntime } from './core/EngineRuntime';
import type { FixedStepConfig } from './core/FixedStep';
import type { FrameDriver } from './core/FrameDriver';
import { Logger } from './core/Logger';
import { directionFromAngles, horizontalLength, vec3 } from './core/math';
import { AudioSystem } from './audio';
import { PhysicsService, type PhysicsOptions } from './physics/PhysicsService';
import { PlayerPhysicsInteraction } from './player/physicsInteraction';
import { MovingPlatforms } from './physics/platforms';
import { PhysicsDebugSystem } from './physics/debug';
import type { System } from './core/System';
import { DeveloperSystem, addRenderingTools, type DeveloperOptions } from './developer';
import { EntityManager, Visual } from './entities';
import {
  BrowserInputSource,
  InputBindings,
  InputSystem,
  type BindingMap,
  type CaptureMode,
  type InputSource,
  type LookConfig,
} from './input';
import { HudSystem, createCrosshair } from './interface';
import { BrushCollisionWorld, type CollisionWorld } from './physics';
import {
  NoclipMode,
  PlayerAction,
  PlayerSystem,
  WalkMode,
  canStand,
  type MovementConfig,
} from './player';
import { DebugDraw, LevelRenderer, RenderSystem, type RenderConfig } from './rendering';
import { WorldSystem, type LevelDefinition } from './world';

/** Developer shortcuts, as actions so that they can be rebound like any other. */
export const DeveloperAction = {
  Overlay: 'developer.overlay',
  OverlayPage: 'developer.overlayPage',
  Collision: 'developer.collision',
  Noclip: 'developer.noclip',
  Respawn: 'developer.respawn',
} as const;

export const DEFAULT_FIRST_PERSON_BINDINGS: BindingMap = {
  [PlayerAction.Forward]: ['KeyW', 'ArrowUp'],
  [PlayerAction.Back]: ['KeyS', 'ArrowDown'],
  [PlayerAction.Left]: ['KeyA', 'ArrowLeft'],
  [PlayerAction.Right]: ['KeyD', 'ArrowRight'],
  [PlayerAction.Jump]: ['Space'],
  [PlayerAction.Sprint]: ['ShiftLeft', 'ShiftRight'],
  // Control is avoided by default: Ctrl+W closes the browser tab.
  [PlayerAction.Crouch]: ['KeyC'],
  [PlayerAction.Descend]: [],
  [DeveloperAction.Overlay]: ['F3'],
  [DeveloperAction.OverlayPage]: ['F2'],
  [DeveloperAction.Collision]: ['F4'],
  [DeveloperAction.Noclip]: ['KeyV'],
  [DeveloperAction.Respawn]: ['Backspace'],
};

export interface FirstPersonOptions {
  /** Positioned element that receives the canvas and HUD. */
  container: HTMLElement;
  level: LevelDefinition;
  movement?: Partial<MovementConfig>;
  look?: Partial<LookConfig>;
  render?: Partial<RenderConfig>;
  timing?: Partial<FixedStepConfig>;
  bindings?: BindingMap;
  /** Physics configuration, or `false` to leave the physics world out entirely. */
  physics?: PhysicsOptions | false;
  /** Omit developer tools entirely with `false`. */
  developer?: DeveloperOptions | false;
  /** Replacements for engine-provided implementations. */
  inputSource?: InputSource;
  collision?: CollisionWorld;
  frameDriver?: FrameDriver;
  logger?: Logger;
  /** Additional systems, run after the player and before rendering. */
  systems?: (engine: FirstPersonParts) => readonly System[];
}

export interface FirstPersonParts {
  readonly input: InputSystem;
  readonly collision: CollisionWorld;
  readonly entities: EntityManager;
  readonly world: WorldSystem;
  readonly player: PlayerSystem;
  readonly renderer: RenderSystem;
  readonly hud: HudSystem;
  readonly audio: AudioSystem;
  /** Absent when physics is disabled. */
  readonly physics?: PhysicsService;
  readonly platforms?: MovingPlatforms;
  readonly physicsDebug?: PhysicsDebugSystem;
  /** How the player and physics bodies affect each other. */
  readonly playerPhysics?: PlayerPhysicsInteraction;
}

export interface FirstPersonEngine extends FirstPersonParts {
  readonly runtime: EngineRuntime;
  readonly developer: DeveloperSystem | null;
  /** Captures the pointer and starts simulating. Call from a click handler. */
  enterPlay(): Promise<CaptureMode>;
  /** Releases the pointer, which also pauses. */
  leavePlay(): void;
  respawn(spawnId?: string): void;
  dispose(): void;
}

/**
 * Assembles the standard systems for a first-person game.
 *
 * This is a convenience, not a requirement: every part is public, so a game with
 * different needs can construct its own EngineRuntime with its own system list.
 */
export async function createFirstPersonEngine(
  options: FirstPersonOptions,
): Promise<FirstPersonEngine> {
  const { container } = options;
  const source = options.inputSource ?? new BrowserInputSource(container);
  const bindings = new InputBindings(options.bindings ?? DEFAULT_FIRST_PERSON_BINDINGS);
  const input = new InputSystem(source, bindings, options.look);
  const collision = options.collision ?? new BrushCollisionWorld();
  const entities = new EntityManager();
  const world = new WorldSystem(collision, entities);
  const player = new PlayerSystem({ input, collision, entities }, options.movement);
  const renderer = new RenderSystem(container, () => player.view, options.render);
  const hud = new HudSystem(container);
  const audio = new AudioSystem(() => player.view);
  const physics = options.physics === false ? undefined : new PhysicsService({ renderer, world, collision, entities }, options.physics ?? {});
  const platforms = physics ? new MovingPlatforms(() => physics) : undefined;
  const physicsDebug = physics ? new PhysicsDebugSystem(() => physics, new DebugDraw(renderer)) : undefined;
  const playerPhysics = physics
    ? new PlayerPhysicsInteraction({
        controller: player.controller,
        playerEntity: () => player.entity.id,
        command: () => player.lastCommand,
        collision,
        entities,
        physics: () => physics.world,
        onSettled: () => player.sync(),
      })
    : undefined;
  const parts: FirstPersonParts = { input, collision, entities, world, player, renderer, hud, audio, physics, platforms, physicsDebug, playerPhysics };

  const respawn = (spawnId?: string): void => {
    const spawn = world.spawn(spawnId);
    player.teleport(spawn.position, spawn.yaw);
  };
  const boundsRule: System = {
    id: 'bounds',
    requires: ['player', 'world'],
    fixedUpdate: () => {
      if (world.isOutOfBounds(player.position)) respawn();
    },
  };

  const developer: DeveloperSystem | null =
    options.developer === false
      ? null
      : createDeveloper(parts, options.developer ?? {}, () => runtime, respawn);

  const runtime: EngineRuntime = new EngineRuntime({
    systems: [
      input,
      world,
      player,
      audio,
      boundsRule,
      renderer,
      // Physics follows the renderer, which it needs, and precedes everything that uses it.
      ...(physics && platforms
        ? [
            physics,
            ...(playerPhysics ? [playerPhysics] : []),
            platforms,
            ...(physicsDebug ? [physicsDebug] : []),
          ]
        : []),
      ...(options.systems?.(parts) ?? []),
      new LevelRenderer(world, renderer),
      hud,
      ...(developer ? [developer] : []),
    ],
    timing: options.timing,
    frameDriver: options.frameDriver,
    logger: options.logger,
  });

  const stopWatchingCapture = source.onCaptureChanged.subscribe((mode) => {
    if (mode !== 'none') return;
    // Losing the pointer for any reason, including Escape, pauses the game.
    input.setEnabled(false);
    runtime.pause();
  });
  runtime.onError.subscribe(() => source.releaseCapture());

  await runtime.initialize();
  try {
    hud.add('crosshair', createCrosshair());
    world.loadLevel(options.level);
    respawn();
  } catch (error) {
    runtime.dispose();
    throw error;
  }
  runtime.start({ paused: true });

  return {
    ...parts,
    runtime,
    developer,
    respawn,
    async enterPlay() {
      // Browsers allow sound only after a user gesture, which this is.
      audio.unlock();
      const mode = await source.requestCapture();
      if (mode !== 'none' && runtime.state === 'paused') {
        input.setEnabled(true);
        runtime.resume();
      }
      return mode;
    },
    leavePlay: () => source.releaseCapture(),
    dispose() {
      stopWatchingCapture();
      runtime.dispose();
    },
  };
}

function movementState(motion: PlayerSystem['controller']['motion']): string {
  if (motion.slideTime !== null) return `sliding ${motion.slideTime.toFixed(1)} s`;
  if (motion.crouched) return 'crouched';
  return motion.sprinting ? 'sprinting' : 'standing';
}

function createDeveloper(
  parts: FirstPersonParts,
  options: DeveloperOptions,
  runtime: () => EngineRuntime,
  respawn: (spawnId?: string) => void,
): DeveloperSystem {
  const { player, collision, entities, hud, input, renderer } = parts;
  const developer = new DeveloperSystem(
    {
      hud,
      input,
      collision,
      debugDraw: new DebugDraw(renderer),
      timing: () => runtime().timing,
    },
    {
      ...options,
      shortcuts: {
        [DeveloperAction.Overlay]: 'overlay',
        [DeveloperAction.OverlayPage]: 'overlay next',
        [DeveloperAction.Collision]: 'collision',
        [DeveloperAction.Noclip]: 'noclip',
        [DeveloperAction.Respawn]: 'respawn',
        ...options.shortcuts,
      },
    },
  );

  developer.addProbe('player', {
    page: 'player',
    read: () => {
      const { motion, modeId, config } = player.controller;
      const { x, y, z } = motion.position;
      const speed = horizontalLength(motion.velocity);
      const headroom = canStand(collision, motion, config, player.controller.mask) ? '' : ', no headroom';
      return [
        ['position', `${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`],
        ['speed / target', `${speed.toFixed(2)} / ${(config.maxSpeed + motion.gaitOffset).toFixed(1)} m/s`],
        ['vertical', `${motion.velocity.y.toFixed(2)} m/s`],
        ['mode', `${modeId}, ${motion.ground ? 'grounded' : 'airborne'}`],
        ['state', `${movementState(motion)}, ${(motion.halfExtents.y * 2).toFixed(1)} m${headroom}`],
        ['standing on', motion.ground?.collider.name ?? 'nothing'],
      ];
    },
  });
  developer.addProbe('aim', {
    page: 'player',
    read: () => {
      const { origin, yaw, pitch } = player.aim();
      const hit = collision.raycast(origin, directionFromAngles(yaw, pitch), 200, {
        ignore: new Set([player.colliderId]),
      });
      return [
        ['aiming at', hit.collider ? `${hit.collider.name}, ${hit.distance.toFixed(1)} m` : 'nothing'],
        ['colliders', `${collision.size}, ${entities.size} entities`],
      ];
    },
  });

  addRenderingTools(developer, renderer, () => {
    const { origin, yaw, pitch } = player.aim();
    const { collider } = collision.raycast(origin, directionFromAngles(yaw, pitch), 200, { ignore: new Set([player.colliderId]) });
    if (!collider) return null;
    const visual = collider.entityId === undefined ? undefined : entities.get(collider.entityId)?.get(Visual);
    return visual?.material ?? parts.world.level?.solids.find(({ name }) => name === collider.name)?.material ?? null;
  });

  developer.commands.register({
    name: 'noclip',
    description: 'Fly through geometry',
    run: () => {
      const { controller } = player;
      controller.setMode(controller.modeId === NoclipMode.id ? WalkMode.id : NoclipMode.id);
      return `movement mode: ${controller.modeId}`;
    },
  });
  developer.commands.register({
    name: 'respawn',
    description: 'Return to a spawn point',
    usage: '[spawn id]',
    run: ([spawnId]) => respawn(spawnId),
  });
  developer.commands.register({
    name: 'teleport',
    description: 'Move the player',
    usage: '<x> <y> <z>',
    run: (args) => {
      const [x, y, z] = args.map(Number);
      if (args.length !== 3 || ![x, y, z].every(Number.isFinite)) {
        throw new Error('expected three numbers');
      }
      player.teleport(vec3(x, y, z), player.angles.yaw, player.angles.pitch);
    },
  });
  return developer;
}
