import { describe, expect, it, vi } from 'vitest';
import {
  Health,
  NavGrid,
  StateMachine,
  Transform,
  look,
  vec3,
  type Agent,
  type EnemyDefinition,
} from '../../engine';
import { guard, hunter, sentry } from '../../game/enemies';
import { box, createArena } from './helpers';

const where = (agent: Agent) => agent.body.motion.position;
const flatDistance = (agent: Agent, x: number, z: number) => Math.hypot(where(agent).x - x, where(agent).z - z);
const patient: EnemyDefinition = { ...guard, movement: { maxSpeed: 4 }, searchTime: 1 };

describe('perception', () => {
  const config = { range: 20, fov: 90, reaction: 0, memory: 1 };
  const eye = vec3(0, 1.5, 0);

  it('checks distance, field of view and line of sight', () => {
    const { collision } = createArena([box(0, 8, 4, 0.5)], false);
    const see = (x: number, z: number) => look(collision, eye, 0, [vec3(x, 1.2, z)], config);
    expect(see(2, 6).result).toBe('visible');
    expect(see(0, 25).result).toBe('out of range');
    expect(see(8, 3).result).toBe('outside view');
    expect(see(0, -5).result).toBe('outside view');
    expect(see(0, 12)).toMatchObject({ result: 'blocked', blockedBy: 'obstacle 0' });
  });

  it('sees a target that is only partly covered', () => {
    const { collision } = createArena([box(0, 5, 4, 0.2, 1)], false);
    const points = [vec3(0, 0.4, 10), vec3(0, 1.6, 10)];
    expect(look(collision, eye, 0, points, config)).toMatchObject({ result: 'visible', point: points[1] });
  });
});

describe('navigation', () => {
  it('finds a way around a wall and never through it', () => {
    const { collision } = createArena([box(0, 0, 16, 1)]);
    const grid = NavGrid.build(collision, { min: vec3(-20, -0.5, -20), max: vec3(20, 2.4, 20) });
    const path = grid.findPath(vec3(0, 0, -5), vec3(0, 0, 5))!;
    expect(path.some(({ x }) => Math.abs(x) > 8.2)).toBe(true);
    // Sweeping an agent-sized box along every leg meets nothing.
    let from = vec3(0, 1, -5);
    for (const { x, z } of path) {
      const to = vec3(x, 1, z);
      expect(collision.traceBox(from, to, vec3(0.38, 0.6, 0.38)).fraction).toBe(1);
      from = to;
    }
    expect(grid.isLineWalkable(vec3(0, 0, -5), vec3(0, 0, 5))).toBe(false);
  });

  it('reports when there is no way', () => {
    const walls = [box(10, 7, 6, 1), box(10, 13, 6, 1), box(7, 10, 1, 7), box(13, 10, 1, 7)];
    const { enemies } = createArena(walls);
    expect(enemies.navigation!.findPath(vec3(0, 0, 0), vec3(10, 0, 10))).toBeNull();
  });
});

describe('state machine', () => {
  it('runs enter and exit hooks and reports changes', () => {
    const log: string[] = [];
    const machine = new StateMachine(
      [
        { id: 'a', tick: () => 'b', exit: () => void log.push('exit a') },
        { id: 'b', enter: () => void log.push('enter b'), tick: () => {} },
      ],
      'a',
      null,
      (from, to) => log.push(`${from}>${to}`),
    );
    machine.tick(1);
    machine.tick(1);
    expect(log).toEqual(['exit a', 'enter b', 'a>b']);
    expect(machine.time).toBe(1);
    expect(() => machine.change('z')).toThrow(/Unknown state/);
  });
});

describe('enemy behaviour', () => {
  it('stands idle at its post, or patrols its route in a loop', () => {
    const arena = createArena();
    const still = arena.enemies.spawn({ enemy: guard, position: vec3(10, 0, 10) });
    const walker = arena.enemies.spawn({ enemy: patient, position: vec3(-5, 0, 0), patrol: [vec3(-5, 0, 0), vec3(-5, 0, 8)] });
    const visits: number[] = [];
    arena.run(9, () => {
      const z = where(walker).z;
      if (z > 7 && visits.at(-1) !== 1) visits.push(1);
      if (z < 1 && visits.at(-1) !== 0) visits.push(0);
    });
    expect(still.machine.current).toBe('idle');
    expect(flatDistance(still, 10, 10)).toBeLessThan(0.1);
    expect(walker.machine.current).toBe('patrol');
    expect(visits.slice(0, 4)).toEqual([0, 1, 0, 1]);
  });

  it('notices the player only after its reaction time, then pursues and engages', () => {
    const arena = createArena();
    const agent = arena.enemies.spawn({ enemy: patient, position: vec3(0, 0, -15) });
    const detected = vi.fn();
    arena.enemies.onDetected.subscribe(detected);
    arena.player(vec3(0, 0, 5));
    arena.run(0.2);
    expect(agent.machine.current).toBe('idle');
    arena.run(0.5);
    expect(detected).toHaveBeenCalledOnce();
    expect(agent.machine.current).toBe('pursue');
    arena.run(2.5);
    expect(agent.machine.current).toBe('engage');
    expect(flatDistance(agent, 0, 5)).toBeLessThanOrEqual(14);
  });

  it('cannot see through walls', () => {
    const arena = createArena([box(0, 0, 14, 0.5)]);
    const agent = arena.enemies.spawn({ enemy: patient, position: vec3(0, 0, -6) });
    arena.player(vec3(0, 0, 6));
    arena.run(3);
    expect(agent.sighting?.result).toBe('blocked');
    expect(agent.machine.current).toBe('idle');
  });

  it('investigates where it lost the player, then returns to its post', () => {
    const arena = createArena([box(8, 0, 16, 0.5)]);
    const agent = arena.enemies.spawn({ enemy: patient, position: vec3(-4, 0, -16) });
    const player = arena.player(vec3(-3, 0, -4));
    const states = [agent.machine.current];
    const lost = vi.fn();
    arena.enemies.onStateChanged.subscribe(({ to }) => states.push(to));
    arena.enemies.onLost.subscribe(lost);
    arena.run(1);
    player.move(vec3(10, 0, 8));
    arena.run(14);
    expect(lost).toHaveBeenCalled();
    expect(states).toContain('investigate');
    expect(states.slice(-2)).toEqual(['return', 'idle']);
    expect(flatDistance(agent, -4, -16)).toBeLessThan(1);
  });

  it('walks around obstacles to reach a player it has seen', () => {
    // A low wall: it can be seen over but not walked through.
    const arena = createArena([box(0, 0, 14, 0.6, 1)]);
    const agent = arena.enemies.spawn({ enemy: { ...hunter, perception: { ...hunter.perception, range: 30 } }, position: vec3(0, 0, -6) });
    arena.player(vec3(0, 0, 6));
    let widest = 0;
    arena.run(8, () => (widest = Math.max(widest, Math.abs(where(agent).x))));
    expect(widest).toBeGreaterThan(7);
    expect(flatDistance(agent, 0, 6)).toBeLessThan(2.2);
  });

  it('hurts the player in melee and with projectiles', () => {
    for (const enemy of [hunter, patient]) {
      const arena = createArena();
      arena.enemies.spawn({ enemy, position: vec3(0, 0, -6) });
      const player = arena.player(vec3(0, 0, 3));
      arena.run(5);
      expect(player.hp(), enemy.id).toBeLessThan(1000);
    }
  });

  it('never chases when it holds its position', () => {
    const arena = createArena([box(9, 0, 14, 0.5)]);
    const agent = arena.enemies.spawn({ enemy: sentry, position: vec3(0, 0, -10) });
    const player = arena.player(vec3(0, 0, 10));
    arena.run(3);
    expect(agent.machine.current).toBe('engage');
    expect(player.hp()).toBeLessThan(1000);
    player.move(vec3(10, 0, 8));
    arena.run(1);
    expect(agent.machine.current).toBe('investigate');
    expect(flatDistance(agent, 0, -10)).toBeLessThan(0.1);
  });

  it('turns to investigate an attack from behind', () => {
    const arena = createArena();
    const agent = arena.enemies.spawn({ enemy: patient, position: vec3(0, 0, 0) });
    const player = arena.player(vec3(0, 0, -8));
    arena.run(0.5);
    expect(agent.machine.current).toBe('idle');
    arena.damage.apply(agent.entity.id, { amount: 10, type: 'bullet', sourceId: player.entity.id });
    arena.run(0.1);
    expect(agent.machine.current).toBe('investigate');
    arena.run(1.5);
    expect(['pursue', 'engage']).toContain(agent.machine.current);
  });

  it('takes weapon damage, dies once and is cleaned up', () => {
    const arena = createArena();
    const agent = arena.enemies.spawn({ enemy: patient, position: vec3(0, 0, 8) });
    const killed = vi.fn();
    arena.enemies.onKilled.subscribe(killed);
    const before = arena.collision.size;
    arena.damage.apply(agent.entity.id, { amount: 60, type: 'bullet' });
    expect(agent.entity.get(Health)!.current).toBe(40);
    arena.damage.apply(agent.entity.id, { amount: 60, type: 'bullet' });
    arena.damage.apply(agent.entity.id, { amount: 60, type: 'bullet' });
    expect(killed).toHaveBeenCalledOnce();
    expect(arena.collision.size).toBe(before - 1);
    arena.run(2);
    expect(arena.entities.get(agent.entity.id)).toBeUndefined();
    expect(arena.enemies.agents).toHaveLength(0);
  });

  it('does not let allies hurt each other', () => {
    const arena = createArena();
    const a = arena.enemies.spawn({ enemy: guard, position: vec3(0, 0, 0) });
    const b = arena.enemies.spawn({ enemy: guard, position: vec3(0, 0, 3) });
    expect(arena.damage.apply(b.entity.id, { amount: 10, type: 'bullet', sourceId: a.entity.id })).toBeNull();
  });

  it('can be told to stop sensing', () => {
    const arena = createArena();
    const agent = arena.enemies.spawn({ enemy: patient, position: vec3(0, 0, -5) });
    arena.player(vec3(0, 0, 5));
    arena.enemies.sensing = false;
    arena.run(2);
    expect(agent.machine.current).toBe('idle');
    expect(agent.entity.get(Transform)!.position.z).toBeCloseTo(-5, 1);
  });
});
