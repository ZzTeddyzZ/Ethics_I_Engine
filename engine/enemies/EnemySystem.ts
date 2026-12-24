import { Health, Team, entityCenter, health, type DamageEvent, type DamageSystem } from '../combat';
import { boxShape, transformShape } from '../core/ConvexShape';
import { add, clamp, clone, degToRad, vec3, type ReadonlyVec3 } from '../core/math';
import { Signal } from '../core/Signal';
import type { System } from '../core/System';
import { ColliderRef, Highlight, Hull, MaterialParameters, Transform, Visual, type Entity, type EntityManager } from '../entities';
import { CollisionLayer, type CollisionWorld } from '../physics';
import { FirstPersonController, IDLE_COMMAND, type MoveCommand } from '../player';
import { WeaponController, type Armory } from '../weapons';
import { bearingTo, distanceTo, type Agent } from './Agent';
import { enemyVisual } from './appearance';
import { NavGrid, type NavOptions } from './NavGrid';
import { look } from './perception';
import { StateMachine, type State } from './StateMachine';
import { standardStates } from './states';
import type { EnemySpawn } from './types';

export interface EnemyDependencies {
  entities: EntityManager;
  collision: CollisionWorld;
  damage: DamageSystem;
  armory: Armory;
}

export const HOSTILE_TEAM = 'hostile';

const HULL = vec3(0.4, 0.9, 0.4);
const EYE = 1.55;
const SENSE_INTERVAL = 0.1;
const TURN_RATE = 7;
const REPATH_INTERVAL = 0.6;
const STUCK_AFTER = 1;
const CORPSE_SECONDS = 1.2;

/**
 * Runs every enemy: senses, decisions, movement along paths and attacks.
 * Behaviour comes from definitions and states; this class is the plumbing.
 */
export class EnemySystem implements System {
  readonly id = 'enemies';
  readonly onStateChanged = new Signal<{ agent: Agent; from: string; to: string }>();
  /** An enemy noticed the player. */
  readonly onDetected = new Signal<Agent>();
  /** An enemy that knew about the player lost sight of them. */
  readonly onLost = new Signal<Agent>();
  readonly onKilled = new Signal<Agent>();
  /** While false, enemies notice nothing. For level design and debugging. */
  sensing = true;
  /** Creates the states each new enemy uses. Replace to change behaviour. */
  states: () => State<Agent>[] = standardStates;

  private readonly living = new Map<number, Agent>();
  private grid: NavGrid | null = null;
  private senseTimer = 0;
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly deps: EnemyDependencies) {
    this.unsubscribe = [
      deps.damage.onDamaged.subscribe((event) => this.handleDamage(event)),
      deps.entities.onDestroying.subscribe((entity) => this.forget(entity)),
    ];
  }

  get agents(): readonly Agent[] {
    return [...this.living.values()];
  }

  get navigation(): NavGrid | null {
    return this.grid;
  }

  /** Call after the level is loaded, and again if its geometry changes. */
  buildNavigation(options: NavOptions): NavGrid {
    this.grid = NavGrid.build(this.deps.collision, options);
    return this.grid;
  }

  spawn(spawn: EnemySpawn): Agent {
    const { entities, collision, armory } = this.deps;
    const definition = spawn.enemy;
    const yaw = degToRad(spawn.yaw ?? 0);
    const body = new FirstPersonController(
      collision,
      { ...definition.movement, hullWidth: HULL.x * 2, hullHeight: HULL.y * 2 },
      CollisionLayer.World | CollisionLayer.Prop,
    );
    body.teleport(spawn.position);

    const entity = entities.create(definition.name, ['enemy']);
    const localShape = boxShape(vec3(HULL.x * 2, HULL.y * 2, HULL.z * 2));
    const colliderId = collision.add(transformShape(localShape, body.motion.position), {
      name: definition.name,
      layer: CollisionLayer.Character,
      entityId: entity.id,
    });
    entity
      .set(Transform, { position: clone(body.motion.position), yaw })
      .set(Hull, { halfExtents: HULL })
      .set(Visual, enemyVisual(definition.appearance))
      .set(ColliderRef, { colliderId, localShape })
      .set(Health, health(definition.health))
      .set(Team, HOSTILE_TEAM);

    const agent: Agent = {
      entity,
      definition,
      home: { position: clone(body.motion.position), yaw },
      patrol: spawn.patrol ?? [],
      body,
      weapons: new WeaponController(
        armory,
        [definition.attack.weapon],
        { entityId: entity.id, colliders: () => [colliderId] },
        entity.id,
      ),
      colliderId,
      machine: null as never,
      yaw,
      sighting: null,
      aware: false,
      seenFor: 0,
      unseenFor: 0,
      lastKnown: null,
      alert: null,
      destination: null,
      facing: null,
      attacking: false,
      patrolIndex: 0,
      path: [],
      pathGoal: null,
      repathIn: 0,
      progressFrom: clone(body.motion.position),
      progressTimer: 0,
      deadFor: null,
    };
    agent.machine = new StateMachine(
      this.states(),
      agent.patrol.length ? 'patrol' : 'idle',
      agent,
      (from, to) => this.onStateChanged.emit({ agent, from, to }),
    );
    this.living.set(entity.id, agent);
    return agent;
  }

  clear(): void {
    for (const agent of this.agents) this.deps.entities.destroy(agent.entity.id);
  }

  fixedUpdate(dt: number): void {
    this.senseTimer += dt;
    const sense = this.senseTimer >= SENSE_INTERVAL;
    if (sense) this.senseTimer -= SENSE_INTERVAL;

    for (const agent of this.living.values()) {
      if (agent.deadFor !== null) {
        this.decay(agent, dt);
        continue;
      }
      if (sense) this.perceive(agent);
      agent.destination = null;
      agent.facing = null;
      agent.attacking = false;
      agent.machine.tick(dt);
      this.move(agent, dt);
      this.attack(agent, dt);
    }
  }

  dispose(): void {
    this.clear();
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
    this.onStateChanged.clear();
    this.onDetected.clear();
    this.onLost.clear();
    this.onKilled.clear();
  }

  private get target(): Entity | undefined {
    return this.deps.entities.withTag('player').find((entity) => this.deps.damage.isAlive(entity.id));
  }

  private perceive(agent: Agent): void {
    const target = this.sensing ? this.target : undefined;
    const wasVisible = agent.sighting?.result === 'visible';
    if (!target) {
      agent.sighting = null;
      agent.aware = false;
      agent.seenFor = 0;
      return;
    }
    const base = target.get(Transform)!.position;
    const height = (target.get(Hull)?.halfExtents.y ?? 0.9) * 2;
    const eye = add(agent.body.motion.position, vec3(0, EYE, 0));
    // Chest first, then head and knees, so partial cover only partly hides.
    const points = [0.65, 0.9, 0.3].map((f) => add(base, vec3(0, height * f, 0)));
    agent.sighting = look(this.deps.collision, eye, agent.yaw, points, agent.definition.perception);

    if (agent.sighting.result === 'visible') {
      agent.seenFor += SENSE_INTERVAL;
      agent.unseenFor = 0;
      if (!agent.aware && agent.seenFor >= agent.definition.perception.reaction - 1e-9) {
        agent.aware = true;
        this.onDetected.emit(agent);
      }
      if (agent.aware) agent.lastKnown = clone(base);
    } else {
      if (wasVisible && agent.aware) this.onLost.emit(agent);
      agent.seenFor = 0;
      agent.unseenFor += SENSE_INTERVAL;
      if (agent.unseenFor > agent.definition.perception.memory) agent.aware = false;
    }
  }

  private move(agent: Agent, dt: number): void {
    const { motion } = agent.body;
    const command: MoveCommand = { ...IDLE_COMMAND };
    let heading = agent.facing;

    const waypoint = agent.destination ? this.steer(agent, agent.destination, dt) : null;
    if (waypoint) heading = bearingTo(agent, waypoint);
    else agent.path = [];

    if (heading !== null) {
      const turn = Math.atan2(Math.sin(heading - agent.yaw), Math.cos(heading - agent.yaw));
      agent.yaw += clamp(turn, -TURN_RATE * dt, TURN_RATE * dt);
      if (waypoint && Math.abs(turn) < 1) command.forward = 1;
    }
    command.yaw = agent.yaw;
    this.keepApart(agent, command);

    const previous = { position: clone(motion.position), yaw: agent.entity.get(Transform)!.yaw };
    agent.body.tick(command, dt);
    this.place(agent, previous);
  }

  /** The next point to walk toward, replanning when the goal moves or progress stalls. */
  private steer(agent: Agent, goal: ReadonlyVec3, dt: number): ReadonlyVec3 | null {
    const position = agent.body.motion.position;
    agent.repathIn -= dt;
    agent.progressTimer += dt;
    let stuck = false;
    if (agent.progressTimer >= STUCK_AFTER) {
      stuck = Math.hypot(position.x - agent.progressFrom.x, position.z - agent.progressFrom.z) < 0.3;
      agent.progressFrom = clone(position);
      agent.progressTimer = 0;
    }

    const moved =
      !agent.pathGoal || Math.hypot(goal.x - agent.pathGoal.x, goal.z - agent.pathGoal.z) > 0.75;
    if (stuck || (moved && (agent.repathIn <= 0 || !agent.pathGoal)) || agent.path.length === 0) {
      // Without a grid, or with no route, walk straight and let collision slide.
      agent.path = this.grid?.findPath(position, goal) ?? [clone(goal)];
      agent.pathGoal = clone(goal);
      agent.repathIn = REPATH_INTERVAL;
    }
    while (agent.path.length > 1 && distanceTo(agent, agent.path[0]) < 0.35) agent.path.shift();
    const next = agent.path[0];
    return next && distanceTo(agent, next) > 0.15 ? next : null;
  }

  /** Stops short of the player and other enemies instead of walking into them. */
  private keepApart(agent: Agent, command: MoveCommand): void {
    const { x, z } = agent.body.motion.position;
    const others = [this.target, ...this.agents.filter((o) => o !== agent && o.deadFor === null).map((o) => o.entity)];
    for (const other of others) {
      const at = other?.get(Transform)?.position;
      if (!at || Math.abs(at.y - agent.body.motion.position.y) > 1.8) continue;
      const dx = at.x - x;
      const dz = at.z - z;
      const distance = Math.hypot(dx, dz);
      if (distance > 1.15 || distance < 1e-6) continue;
      const ahead = (Math.sin(command.yaw) * dx + Math.cos(command.yaw) * dz) / distance;
      if (command.forward > 0 && ahead > 0.5) command.forward = 0;
      if (distance < 0.95) {
        // Sidestep away from whoever is crowding.
        command.right = Math.cos(command.yaw) * dx - Math.sin(command.yaw) * dz > 0 ? -0.6 : 0.6;
      }
    }
  }

  private attack(agent: Agent, dt: number): void {
    const target = this.target;
    const eye = add(agent.body.motion.position, vec3(0, EYE, 0));
    let yaw = agent.yaw;
    let pitch = 0;
    if (agent.attacking && target) {
      const middle = entityCenter(target)!;
      const error = degToRad(agent.definition.attack.aimError ?? 0);
      // A slow wander reads as imperfect aim without random jitter.
      const wander = Math.sin(agent.machine.time * 5 + agent.entity.id) * error;
      yaw = Math.atan2(middle.x - eye.x, middle.z - eye.z) + wander;
      pitch = -Math.atan2(middle.y - eye.y, Math.hypot(middle.x - eye.x, middle.z - eye.z));
    }
    const facing = Math.abs(Math.atan2(Math.sin(yaw - agent.yaw), Math.cos(yaw - agent.yaw)));
    const fire = agent.attacking && !!target && facing < 0.6;
    agent.weapons.tick({ primaryHeld: fire, primaryPressed: fire }, { origin: eye, yaw, pitch }, dt);
  }

  private place(agent: Agent, previous: { position: ReadonlyVec3; yaw: number }): void {
    const { position } = agent.body.motion;
    agent.entity.set(Transform, { position: clone(position), yaw: agent.yaw, previous });
    const localShape = agent.entity.get(ColliderRef)!.localShape!;
    this.deps.collision.update(agent.colliderId, transformShape(localShape, position));
  }

  private handleDamage({ targetId, sourceId, killed }: DamageEvent): void {
    const agent = this.living.get(targetId);
    if (!agent) return;
    if (killed) {
      this.die(agent);
      return;
    }
    // Being hurt draws attention to wherever the attack came from.
    const source = sourceId === undefined ? undefined : this.deps.entities.get(sourceId);
    const from = source?.get(Transform)?.position;
    if (from && source!.tags.has('player') && this.sensing) agent.alert = clone(from);
  }

  private die(agent: Agent): void {
    agent.deadFor = 0;
    this.deps.collision.remove(agent.colliderId);
    const { dissolve } = agent.definition.appearance;
    const visual = agent.entity.get(Visual);
    if (dissolve && visual) {
      agent.entity.set(Visual, { ...visual, material: dissolve, parts: visual.parts?.map((part) => ({ ...part, material: dissolve })) });
    } else {
      agent.entity.set(Highlight, { color: '#1a1416', remaining: CORPSE_SECONDS });
    }
    this.onKilled.emit(agent);
  }

  /** The body dissolves or sinks away, then the entity is destroyed. */
  private decay(agent: Agent, dt: number): void {
    agent.deadFor = (agent.deadFor ?? 0) + dt;
    const { position, yaw } = agent.entity.get(Transform)!;
    const { dissolve } = agent.definition.appearance;
    if (dissolve) agent.entity.set(MaterialParameters, { progress: agent.deadFor / CORPSE_SECONDS });
    agent.entity.set(Transform, {
      position: vec3(position.x, position.y - (dissolve ? 0 : dt * 1.4), position.z),
      yaw,
      previous: { position, yaw },
    });
    if (agent.deadFor >= CORPSE_SECONDS) this.deps.entities.destroy(agent.entity.id);
  }

  private forget(entity: Entity): void {
    const agent = this.living.get(entity.id);
    if (!agent) return;
    this.deps.collision.remove(agent.colliderId);
    this.living.delete(entity.id);
  }
}
