/** HUD, developer probes and commands for the facility. */
import {
  CollisionLayer,
  Health,
  MOVEMENT_PRESETS,
  DEFAULT_MOVEMENT,
  createHealthHud,
  createHitMarker,
  createTargetReadout,
  createWeaponHud,
  describeSenses,
  directionFromAngles,
  type AIDebugSystem,
  type Agent,
  type CombatFramework,
  type FirstPersonEngine,
  type MovementPresetName,
} from '../engine';
import type { LabRules } from './systems/LabRules';
import { CHAMBERS, type PhysicsLabSystem, type TestKind, type Chamber } from './systems/PhysicsLab';
import type { RenderingLab } from './systems/RenderingLab';
import { STATIONS, type StationId } from './levels/facility/renderingLab';
import type { TargetSystem } from './systems/TargetSystem';

export interface Laboratories {
  rendering: RenderingLab;
  physicsLab?: PhysicsLabSystem;
  combat: CombatFramework;
  targets: TargetSystem;
  rules: LabRules;
  aiDebug: AIDebugSystem;
}

export function addLaboratoryHud(engine: FirstPersonEngine, { combat }: Laboratories): void {
  const { hud, player, collision, entities } = engine;
  const marker = createHitMarker();
  const vitals = createHealthHud(() => player.entity.get(Health));
  combat.feedback.onPlayerHit.subscribe(({ killed }) => marker.show(killed));
  combat.feedback.onPlayerHurt.subscribe(() => vitals.flash());

  hud.add('weapon', createWeaponHud(combat.weapons.controller));
  hud.add('hit-marker', marker);
  hud.add('vitals', vitals);
  hud.add(
    'target-readout',
    createTargetReadout(() => {
      const { origin, yaw, pitch } = player.aim();
      const hit = collision.raycast(origin, directionFromAngles(yaw, pitch), 150, {
        ignore: new Set([player.colliderId]),
      });
      const entity = hit.collider?.entityId === undefined ? undefined : entities.get(hit.collider.entityId);
      const health = entity?.get(Health);
      if (!entity || !health) return null;
      return `${entity.name}: ${Math.ceil(health.current)} / ${health.max} HP, ${hit.distance.toFixed(1)} m`;
    }),
  );
}

/** The enemy under the crosshair, or else the nearest one. */
function focusedAgent(engine: FirstPersonEngine, { combat }: Laboratories): Agent | undefined {
  const { player, collision } = engine;
  const { origin, yaw, pitch } = player.aim();
  const hit = collision.raycast(origin, directionFromAngles(yaw, pitch), 100, {
    mask: CollisionLayer.All & ~CollisionLayer.Player,
  });
  const { agents } = combat.enemies;
  const distance = ({ body }: Agent) => Math.hypot(body.motion.position.x - origin.x, body.motion.position.z - origin.z);
  return (
    agents.find((agent) => agent.entity.id === hit.collider?.entityId) ??
    [...agents].sort((a, b) => distance(a) - distance(b))[0]
  );
}

export function addLaboratoryDeveloperTools(engine: FirstPersonEngine, labs: Laboratories): void {
  const { developer } = engine;
  if (!developer) return;
  const { combat, rules, targets, aiDebug } = labs;

  developer.addProbe('combat', {
    page: 'combat',
    read: () => [
      ['targets, enemies', `${targets.standing}, ${combat.enemies.agents.length}${combat.enemies.sensing ? '' : ' (notarget)'}`],
      ['shots, effects', `${combat.projectiles.projectiles.length}, ${combat.effects.activeCount}`],
    ],
  });
  developer.addProbe('ai', {
    page: 'combat',
    read: () => {
      const agent = focusedAgent(engine, labs);
      if (!agent) return [];
      return [
        ['enemy', `${agent.definition.name}: ${agent.machine.current}`],
        ['senses', describeSenses(agent)],
        ['path', `${agent.path.length} waypoints`],
      ];
    },
  });

  const { commands } = developer;
  commands.register({ name: 'ai', description: 'Show enemy senses, states and paths', run: () => `AI debug ${aiDebug.toggle() ? 'on' : 'off'}` });
  commands.register({ name: 'nav', description: 'Show the navigation grid', run: () => `navigation grid ${aiDebug.toggleNavigation() ? 'on' : 'off'}` });
  commands.register({
    name: 'god',
    description: 'Take no damage',
    run: () => `invulnerable: ${(rules.invulnerable = !rules.invulnerable)}`,
  });
  commands.register({
    name: 'notarget',
    description: 'Enemies notice nothing',
    run: () => `enemy senses: ${(combat.enemies.sensing = !combat.enemies.sensing)}`,
  });
  commands.register({
    name: 'reset',
    description: 'Restore targets, enemies and ammunition',
    run: () => {
      targets.reset();
      rules.resetEnemies();
      combat.weapons.controller.refill();
    },
  });
  commands.register({
    name: 'movement',
    description: 'Switch movement style',
    usage: Object.keys(MOVEMENT_PRESETS).join('|'),
    run: ([name]) => {
      applyMovementPreset(engine, name as MovementPresetName);
      return `movement: ${name}`;
    },
  });
}

export function applyMovementPreset(engine: FirstPersonEngine, name: MovementPresetName): void {
  if (!(name in MOVEMENT_PRESETS)) throw new Error(`unknown movement style "${name}"`);
  engine.player.controller.configure({ ...DEFAULT_MOVEMENT, ...MOVEMENT_PRESETS[name] });
}

const speedOf = ({ x, y, z }: { x: number; y: number; z: number }): number => Math.hypot(x, y, z);

/** Physics tools: spawning, resets, explosions and the physics overlay. */
export function addPhysicsTools(engine: FirstPersonEngine, labs: Laboratories): void {
  const { physicsLab } = labs;
  const { developer, player, physics, physicsDebug, collision } = engine;
  if (!physicsLab || !physics || !developer) return;
  const aimPoint = (distance = 40) => {
    const { origin, yaw, pitch } = player.aim();
    const hit = collision.raycast(origin, directionFromAngles(yaw, pitch), distance, { ignore: new Set([player.colliderId]) });
    if (hit.collider) return { x: hit.position.x, y: hit.position.y + 0.05, z: hit.position.z };
    const ahead = directionFromAngles(yaw);
    return { x: origin.x + ahead.x * 4, y: 2, z: origin.z + ahead.z * 4 };
  };
  /** Surface speed under the player, and whether an overlap is being resolved. */
  const playerContact = (): string => {
    const status = engine.playerPhysics?.status;
    if (!status) return 'no interaction';
    const held = status.pinnedFor > 0 ? `, pinned ${status.pinnedFor.toFixed(1)} s` : '';
    return `pushing ${status.pushing}, freed ${status.recoveries}${held}`;
  };
  developer.addProbe('physics', {
    page: 'physics',
    read: () => {
      const stats = physics.world.stats();
      const ev = stats.events;
      return [
        ['dynamic', `${stats.dynamic}, ${stats.awakeDynamic} awake`],
        ['kinematic, static', `${stats.kinematic}, ${stats.static}`],
        ['joints, forces', `${stats.constraints}, ${stats.activeForces}`],
        ['step', `${stats.lastStepMs.toFixed(2)} ms, ${physics.substeps} substep(s)`],
        ['contacts', `start ${ev['contact-start']}, end ${ev['contact-end']}`],
        ['triggers', `enter ${ev['trigger-enter']}, exit ${ev['trigger-exit']}`],
        ['surface speed', `${speedOf(player.controller.surfaceVelocity).toFixed(2)} m/s`],
        ['player', playerContact()],
      ];
    },
  });
  developer.commands.register({
    name: 'physics',
    description: 'Physics: spawn <crate|barrel|sphere|boulder>, clear, reset [chamber], debug, stats',
    usage: '<command>',
    run: ([sub, arg]) => {
      switch (sub) {
        case 'spawn': {
          const kinds: TestKind[] = ['crate', 'barrel', 'sphere', 'boulder'];
          if (!kinds.includes(arg as TestKind)) throw new Error(`spawn needs one of ${kinds.join(', ')}`);
          physicsLab.spawnTest(arg as TestKind, aimPoint());
          return `spawned ${arg}`;
        }
        case 'clear':
          return `removed ${physicsLab.clearTests()} test objects`;
        case 'reset': {
          if (arg && !CHAMBERS.includes(arg as Chamber)) throw new Error(`reset needs one of ${CHAMBERS.join(', ')}`);
          physicsLab.reset(arg ? (arg as Chamber) : undefined);
          return `reset ${arg ?? 'all chambers'}`;
        }
        case 'debug':
          return `physics debug ${physicsDebug?.toggle() ? 'on' : 'off'}`;
        case 'stats':
          return physicsLab.describe();
        default:
          throw new Error('expected spawn, clear, reset, debug or stats');
      }
    },
  });
  developer.commands.register({
    name: 'explode',
    description: 'Explosion at the aim point',
    usage: '[radius] [impulse]',
    run: ([radius, impulse]) => {
      const pushed = physicsLab.explode(aimPoint(), Number(radius) || 4, Number(impulse) || 60, 80);
      return `explosion pushed ${pushed} bodies`;
    },
  });
}

/** The same controls as the pause menu's Laboratory tab, as commands. */
export function addRenderingLabTools({ developer }: FirstPersonEngine, { rendering }: Laboratories): void {
  developer?.commands.register({
    name: 'lab',
    description: 'Rendering laboratory: list controls, set one, visit a chamber, or swap compared settings',
    usage: '[group | group.control value | visit <chamber> | swap]',
    run: ([first, ...rest]) => {
      if (first === 'visit') {
        if (!(rest[0] in STATIONS)) throw new Error(`chambers are ${Object.keys(STATIONS).join(', ')}`);
        rendering.visit(rest[0] as StationId);
        return `viewing ${rest[0]}`;
      }
      if (first === 'swap') {
        rendering.swap();
        return 'swapped';
      }
      if (first?.includes('.')) return rendering.assign(first, rest.join(' '));
      return rendering.groups
        .filter(({ id }) => !first || id === first)
        .map((group) => `${group.id}: ${group.controls().map(({ id }) => id).join(', ')}${first && group.readout ? `\n${group.readout()}` : ''}`)
        .join('\n');
    },
  });
}
