/**
 * Behaviour of the physics laboratory: the joint mechanisms, the destructible
 * setup for props, test-object spawning and chamber resets. Everything here is
 * built from engine APIs; nothing in the engine knows about this laboratory.
 */
import {
  Health,
  Destructible,
  DamageSystem,
  Transform,
  Visual,
  PhysicsBodyRef,
  applyExplosion,
  flattenShape,
  gridFragments,
  linkTrigger,
  prismSpec,
  quatFromYaw,
  sphereShape,
  transformShape,
  vec3,
  type ConvexShape,
  type DestructibleDefinition,
  type ConstraintSpec,
  type Entity,
  type EntityManager,
  type LevelProp,
  type MovingPlatforms,
  type PlatformHandle,
  type PlatformOptions,
  type ShapeSpec,
  type System,
  type Vec3,
  type WorldSystem,
  type CollisionWorld,
  type PhysicsService,
} from '../../engine';

/** Shared settings for destructibles, as data. */
export const WOOD_CRATE: DestructibleDefinition = {
  stages: [
    { atHealth: 1, material: 'crate' },
    { atHealth: 0.5, material: 'crateCracked' },
  ],
  fragments: gridFragments(vec3(0.5, 0.5, 0.5), vec3(2, 2, 2), 'crateWood'),
  physicsMaterial: 'wood',
  fragmentMass: 1.5,
  fragmentLifetime: 8,
  burstSpeed: 2.5,
  fragmentMaterial: 'crateWood',
  dissolve: { material: 'crateDissolve', seconds: 1.6 },
};

export const CONCRETE_BLOCK: DestructibleDefinition = {
  stages: [
    { atHealth: 1, material: 'concrete' },
    { atHealth: 0.66, material: 'concreteCracked' },
    { atHealth: 0.33, material: 'concreteBroken' },
  ],
  fragments: gridFragments(vec3(1, 1, 1), vec3(2, 2, 2), 'concrete'),
  physicsMaterial: 'concrete',
  fragmentMass: 25,
  fragmentLifetime: 12,
  burstSpeed: 3.5,
  fragmentMaterial: 'concrete',
  dissolve: { material: 'concreteDissolve', seconds: 1.6 },
};

export const GLASS_PANEL: DestructibleDefinition = {
  stages: [{ atHealth: 1, material: 'glass' }],
  fragments: gridFragments(vec3(0.6, 0.6, 0.04), vec3(3, 3, 1), 'glass'),
  physicsMaterial: 'glass',
  fragmentMass: 0.3,
  fragmentLifetime: 6,
  burstSpeed: 1.5,
  fragmentMaterial: 'glass',
};

export type TestKind = 'crate' | 'barrel' | 'sphere' | 'boulder';

const TEST_OBJECTS: Record<TestKind, LevelProp> = {
  crate: { kind: 'box', name: 'test crate', material: 'crateWood', position: vec3(), size: vec3(1, 1, 1), physics: { motion: 'dynamic', mass: 12, material: 'wood' } },
  barrel: { kind: 'prism', name: 'test barrel', material: 'steelBarrel', position: vec3(), sides: 10, height: 1.05, radius: 0.36, physics: { motion: 'dynamic', mass: 25, material: 'metal' } },
  sphere: { kind: 'sphere', name: 'test ball', material: 'rubberBall', position: vec3(), radius: 0.4, physics: { motion: 'dynamic', mass: 2, material: 'rubber' } },
  boulder: { kind: 'sphere', name: 'test boulder', material: 'concreteBall', position: vec3(), radius: 0.8, physics: { motion: 'dynamic', mass: 200, material: 'concrete' } },
};

export const CHAMBERS = ['rigid', 'friction', 'constraints', 'forces', 'destruction', 'course', 'boxes', 'platforms'] as const;
export type Chamber = (typeof CHAMBERS)[number];

interface ChamberState {
  bodies: number[];
  joints: number[];
  platforms: PlatformHandle[];
  unlinks: (() => void)[];
}

export interface PhysicsLabDependencies {
  platforms: MovingPlatforms;
  world: WorldSystem;
  entities: EntityManager;
  collision: CollisionWorld;
  damage: DamageSystem;
  physics: PhysicsService;
}

export class PhysicsLabSystem implements System {
  readonly id = 'physics-lab';
  readonly requires = ['physics', 'world'];
  private readonly chamberProps = new Map<string, LevelProp[]>();
  private readonly state = new Map<Chamber, ChamberState>();
  private readonly unsubscribe: (() => void)[] = [];
  /** Entities destroyed by an explosive prop's death, deferred to the next tick. */
  private readonly pendingExplosions: { point: Vec3; entityId: number }[] = [];

  constructor(private readonly deps: PhysicsLabDependencies) {}

  initialize(): void {
    const { world, damage } = this.deps;
    this.unsubscribe.push(
      world.onPropSpawned.subscribe(({ entity }) => this.decorate(entity)),
      world.onLevelLoaded.subscribe((level) => {
        this.chamberProps.clear();
        for (const prop of level.definition.props ?? []) {
          for (const tag of prop.tags ?? []) {
            if (!tag.startsWith('chamber:')) continue;
            const list = this.chamberProps.get(tag.slice(8)) ?? [];
            list.push(prop);
            this.chamberProps.set(tag.slice(8), list);
          }
        }
        for (const chamber of CHAMBERS) this.build(chamber);
      }),
      damage.onDeath.subscribe(({ targetId, point }) => {
        const entity = this.deps.entities.get(targetId);
        if (entity?.tags.has('explosive')) this.pendingExplosions.push({ point: point ?? this.positionOf(entity), entityId: targetId });
      }),
    );
  }

  fixedUpdate(): void {
    for (const explosion of this.pendingExplosions.splice(0)) {
      const entity = this.deps.entities.get(explosion.entityId);
      if (!entity) continue;
      this.deps.entities.destroy(entity.id);
      this.explode(explosion.point, 4, 80, 60, 'explosive');
    }
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
    for (const chamber of [...this.state.keys()]) this.clearState(chamber);
  }

  /** Spawns a free test object at a point. Its base rests where the point is. */
  spawnTest(kind: TestKind, at: Vec3): Entity {
    const prop = { ...TEST_OBJECTS[kind], position: vec3(at.x, at.y, at.z), tags: ['test-object'] } as LevelProp;
    return this.deps.world.spawnProp(prop, { dynamic: true });
  }

  clearTests(): number {
    const tests = this.deps.entities.withTag('test-object');
    for (const entity of tests) this.deps.entities.destroy(entity.id);
    return tests.length;
  }

  /** Resets one chamber, or every chamber, to its authored state. */
  reset(chamber?: Chamber): void {
    for (const name of chamber ? [chamber] : CHAMBERS) {
      for (const entity of this.deps.entities.withTag(`chamber:${name}`)) this.deps.entities.destroy(entity.id);
      this.clearState(name);
      for (const prop of this.chamberProps.get(name) ?? []) this.deps.world.spawnProp(prop);
      this.build(name);
    }
  }

  /** An explosion at a point. Used by the developer tools and by explosive props. */
  explode(point: Vec3, radius = 4, impulse = 60, damage = 80, type = 'explosive'): number {
    const physics = this.deps.physics;
    return applyExplosion(
      { damage: this.deps.damage, collision: this.deps.collision, entities: this.deps.entities, physics: () => physics.world },
      { center: point, radius, damage, impulse, damageType: type },
    ).pushed.length;
  }

  /** Physical objects in the laboratory, with their motion. */
  describe(): string {
    const stats = this.deps.physics.world.stats();
    return `dynamic ${stats.dynamic} (awake ${stats.awakeDynamic}), kinematic ${stats.kinematic}, static ${stats.static}, joints ${stats.constraints}`;
  }

  /** Gives destructible props their components when they spawn. */
  private decorate(entity: Entity): void {
    const tags = entity.tags;
    if (tags.has('destructible-wood')) this.make(entity, 60, WOOD_CRATE);
    else if (tags.has('destructible-concrete')) this.make(entity, 300, CONCRETE_BLOCK);
    else if (tags.has('destructible-glass')) this.make(entity, 15, GLASS_PANEL);
    else if (tags.has('explosive')) entity.set(Health, { current: 40, max: 40 });
  }

  private make(entity: Entity, points: number, definition: DestructibleDefinition): void {
    entity.set(Health, { current: points, max: points }).set(Destructible, { definition, stage: 0 });
  }

  private positionOf(entity: Entity): Vec3 {
    const bodyId = this.deps.physics.world.bodyOfEntity(entity.id);
    return bodyId !== undefined ? this.deps.physics.world.poseOf(bodyId).position : entity.get(Transform)?.position ?? vec3();
  }

  private stateOf(chamber: Chamber): ChamberState {
    let state = this.state.get(chamber);
    if (!state) {
      state = { bodies: [], joints: [], platforms: [], unlinks: [] };
      this.state.set(chamber, state);
    }
    return state;
  }

  private clearState(chamber: Chamber): void {
    const state = this.state.get(chamber);
    if (!state) return;
    for (const unlink of state.unlinks.splice(0)) unlink();
    for (const platform of state.platforms.splice(0)) this.deps.platforms.detach(platform);
    for (const body of state.bodies.splice(0)) if (this.deps.physics.world.has(body)) this.deps.physics.world.destroyBody(body);
    this.state.delete(chamber);
  }

  private build(chamber: Chamber): void {
    switch (chamber) {
      case 'constraints':
        this.buildConstraints();
        break;
      case 'forces':
        this.buildForces();
        break;
      case 'course':
        this.buildCourse();
        break;
      case 'platforms':
        this.buildPlatforms();
        break;
      default:
        break;
    }
  }

  /** A dynamic or kinematic body with a visual, owned by the chamber. */
  private mechanism(chamber: Chamber, name: string, shape: ShapeSpec, position: Vec3, options: { motion?: 'dynamic' | 'kinematic'; mass?: number; material?: string; visual?: string; rotation?: ReturnType<typeof quatFromYaw> } = {}) {
    const world = this.deps.physics.world;
    const entity = this.deps.entities.create(name, [`chamber:${chamber}`]);
    const rotation = options.rotation ?? quatFromYaw(0);
    const bodyId = world.createBody({
      name,
      motion: options.motion ?? 'dynamic',
      pose: { position, rotation },
      shapes: [shape],
      material: options.material ?? 'metal',
      mass: options.mass,
      entityId: entity.id,
      scope: `mechanism:${chamber}`,
    });
    const local: ConvexShape = shape.kind === 'sphere'
      ? transformShape(sphereShape(shape.radius), vec3(0, -shape.radius, 0))
      : flattenShape(shape)[0].local;
    entity
      .set(Transform, { position: { ...position }, yaw: 0, rotation })
      .set(Visual, { shape: local, material: options.visual ?? 'steelBarrel', dynamic: true })
      .set(PhysicsBodyRef, { bodyId });
    this.stateOf(chamber).bodies.push(bodyId);
    return { entity, bodyId };
  }

  private platform(chamber: Chamber, bodyId: number, options: PlatformOptions): PlatformHandle {
    const handle = this.deps.platforms.attach(bodyId, options);
    this.stateOf(chamber).platforms.push(handle);
    return handle;
  }

  /** Turntables of different speeds and directions, and shuttles of different speeds. */
  private buildPlatforms(): void {
    const chamber: Chamber = 'platforms';
    const disc = prismSpec({ sides: 24, radius: 2.5, height: 0.3 });
    const turntable = (name: string, x: number, options: PlatformOptions): PlatformHandle => {
      const { bodyId } = this.mechanism(chamber, name, disc, vec3(x, 0.15, 205), { motion: 'kinematic', visual: 'turntable' });
      return this.platform(chamber, bodyId, options);
    };
    turntable('turntable 0.6 rad/s', 47, { spin: 0.6 });
    turntable('turntable -1.2 rad/s', 55, { spin: -1.2 });
    turntable('turntable 2.5 rad/s', 63, { spin: 2.5 });

    const switched = turntable('switched turntable', 72, { spin: 1.5, ramp: 1.5, startsActive: false });
    const pad = this.deps.physics.world.createBody({
      name: 'turntable pad', motion: 'static', pose: { position: vec3(72, 0.5, 205), rotation: quatFromYaw(0) },
      shapes: [{ kind: 'box', halfExtents: vec3(2.2, 0.4, 2.2) }], trigger: true, scope: `mechanism:${chamber}`,
    });
    this.stateOf(chamber).bodies.push(pad);
    this.stateOf(chamber).unlinks.push(linkTrigger(this.deps.physics, pad, switched, { deactivateOnExit: true }));

    for (const [speed, z] of [[1.5, 213], [3, 218], [5, 223]]) {
      const shuttle = this.mechanism(chamber, `shuttle ${speed} m/s`, { kind: 'box', halfExtents: vec3(1.5, 0.15, 1.5) }, vec3(47, 0.15, z), { motion: 'kinematic', visual: 'hazard' });
      this.platform(chamber, shuttle.bodyId, { path: [vec3(47, 0.15, z), vec3(80, 0.15, z)], speed, dwell: 1.5 });
    }
  }

  private anchor(chamber: Chamber, position: Vec3): number {
    const id = this.deps.physics.world.anchor(position, `${chamber} anchor`);
    this.stateOf(chamber).bodies.push(id);
    return id;
  }

  private joint(chamber: Chamber, spec: ConstraintSpec): void {
    this.stateOf(chamber).joints.push(this.deps.physics.world.addConstraint(spec));
  }

  private buildConstraints(): void {
    const chamber: Chamber = 'constraints';
    // Two hinged doors, each swinging about its left edge.
    for (const z of [174, 182]) {
      const hinge = this.anchor(chamber, vec3(12.5, 1.3, z));
      const panel = this.mechanism(chamber, `door ${z}`, { kind: 'box', halfExtents: { x: 1.2, y: 1.3, z: 0.08 } }, vec3(13.7, 1.3, z), { mass: 15, material: 'metal', visual: 'doorMetal' });
      this.joint(chamber, { kind: 'hinge', bodyA: hinge, bodyB: panel.bodyId, pivotA: vec3(), pivotB: vec3(-1.2, 0, 0), axisA: vec3(0, 1, 0), axisB: vec3(0, 1, 0) });
    }
    // A pendulum: a bob on a three-metre distance constraint.
    const pendulumAnchor = this.anchor(chamber, vec3(20, 5.5, 166));
    const bob = this.mechanism(chamber, 'pendulum bob', { kind: 'sphere', radius: 0.5 }, vec3(20, 2.5, 166), { mass: 3, material: 'metal', visual: 'concreteBall' });
    this.joint(chamber, { kind: 'distance', bodyA: pendulumAnchor, bodyB: bob.bodyId, maxDistance: 3 });
    // A suspended crate on a two-metre rope.
    const ropeAnchor = this.anchor(chamber, vec3(28, 5.5, 166));
    const hanging = this.mechanism(chamber, 'suspended crate', { kind: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }, vec3(28, 3.5, 166), { mass: 10, material: 'wood', visual: 'crateWood' });
    this.joint(chamber, { kind: 'distance', bodyA: ropeAnchor, bodyB: hanging.bodyId, maxDistance: 2 });
    // A block that can only slide along a rail.
    const railAnchor = this.anchor(chamber, vec3(34, 1.6, 176));
    const slider = this.mechanism(chamber, 'rail block', { kind: 'box', halfExtents: { x: 0.6, y: 0.3, z: 0.4 } }, vec3(34, 1.6, 176), { mass: 4, material: 'metal', visual: 'doorMetal' });
    this.joint(chamber, { kind: 'slider', bodyA: railAnchor, bodyB: slider.bodyId, pivotA: vec3(), pivotB: vec3(), axisA: vec3(1, 0, 0), axisB: vec3(1, 0, 0) });
    // Two crates locked together, forming a rigid assembly.
    const left = this.mechanism(chamber, 'assembly left', { kind: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }, vec3(16, 1.0, 184), { mass: 6, material: 'wood', visual: 'crateWood' });
    const right = this.mechanism(chamber, 'assembly right', { kind: 'box', halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }, vec3(17, 1.0, 184), { mass: 6, material: 'wood', visual: 'crateWood' });
    this.joint(chamber, { kind: 'fixed', bodyA: left.bodyId, bodyB: right.bodyId, pivotA: vec3(0.5, 0, 0), pivotB: vec3(-0.5, 0, 0) });
    // A turntable, driven by the engine's platform system like every other platform.
    const rotor = this.mechanism(chamber, 'rotor', prismSpec({ sides: 24, radius: 1.5, height: 0.3 }), vec3(30, 0.15, 186), { motion: 'kinematic', material: 'metal', visual: 'physicsCurb' });
    this.platform(chamber, rotor.bodyId, { spin: 0.6 });
  }

  private buildForces(): void {
    const chamber: Chamber = 'forces';
    // A bar on a hinge, to be turned by torques and angular impulses.
    const pivot = this.anchor(chamber, vec3(-30, 2.2, 216));
    const bar = this.mechanism(chamber, 'torque bar', { kind: 'box', halfExtents: { x: 2, y: 0.1, z: 0.1 } }, vec3(-28, 2.2, 216), { mass: 8, material: 'metal', visual: 'steelBarrel' });
    this.joint(chamber, { kind: 'hinge', bodyA: pivot, bodyB: bar.bodyId, pivotA: vec3(), pivotB: vec3(-2, 0, 0), axisA: vec3(0, 0, 1), axisB: vec3(0, 0, 1) });
  }

  private buildCourse(): void {
    const chamber: Chamber = 'course';
    const world = this.deps.physics.world;
    // An elevator that rises when someone steps onto its trigger.
    const lift = this.mechanism(chamber, 'elevator', { kind: 'box', halfExtents: { x: 1.5, y: 0.15, z: 1.5 } }, vec3(26, 0.15, 210), { motion: 'kinematic', material: 'metal', visual: 'hazard' });
    const handle = this.platform(chamber, lift.bodyId, { path: [vec3(26, 0.15, 210), vec3(26, 4.5, 210)], speed: 1.2, dwell: 2.5, mode: 'pingpong', startsActive: false });
    const trigger = world.createBody({ name: 'elevator trigger', motion: 'static', pose: { position: vec3(26, 0.1, 216.5), rotation: quatFromYaw(0) }, shapes: [{ kind: 'box', halfExtents: { x: 1, y: 0.15, z: 0.75 } }], trigger: true, mirror: false, scope: `mechanism:${chamber}` });
    this.stateOf(chamber).bodies.push(trigger);
    this.stateOf(chamber).unlinks.push(linkTrigger(this.deps.physics, trigger, handle));
    // A bridge that slides from side to side at a constant speed.
    const bridge = this.mechanism(chamber, 'sliding bridge', { kind: 'box', halfExtents: { x: 1.2, y: 0.12, z: 1.5 } }, vec3(14, 1.2, 206), { motion: 'kinematic', material: 'metal', visual: 'physicsStructure' });
    this.platform(chamber, bridge.bodyId, { path: [vec3(14, 1.2, 206), vec3(38, 1.2, 206)], speed: 1.2 });
  }
}
