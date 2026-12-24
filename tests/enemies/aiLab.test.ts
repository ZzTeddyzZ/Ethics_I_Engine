import { describe, expect, it } from 'vitest';
import {
  Armory,
  BrushCollisionWorld,
  DamageSystem,
  EnemySystem,
  EntityManager,
  ProjectileSystem,
  WorldSystem,
} from '../../engine';
import { AI_LAB_SPAWNS } from '../../game/enemies';
import { facility } from '../../game/levels/facility';
import { AI_NAV_BOUNDS } from '../../game/levels/facility/aiHall';
import { TICK } from './helpers';

function load() {
  const collision = new BrushCollisionWorld();
  const entities = new EntityManager();
  new WorldSystem(collision, entities).loadLevel(facility);
  const damage = new DamageSystem(entities);
  const armory = new Armory(collision, entities, damage, new ProjectileSystem(collision, damage));
  const enemies = new EnemySystem({ entities, collision, damage, armory });
  enemies.buildNavigation(AI_NAV_BOUNDS);
  return { collision, enemies };
}

describe('AI laboratory', () => {
  it('has a path between every pair of patrol points', () => {
    const { enemies } = load();
    const points = AI_LAB_SPAWNS.flatMap((spawn) => spawn.patrol ?? []);
    for (const from of points) {
      for (const to of points) {
        expect(enemies.navigation!.findPath(from, to), JSON.stringify([from, to])).not.toBeNull();
      }
    }
  });

  it('keeps every patroller completing its route without getting stuck', () => {
    const { collision, enemies } = load();
    const agents = AI_LAB_SPAWNS.map((spawn) => enemies.spawn(spawn));
    const visited = agents.map(() => new Set<number>());
    for (let i = 0; i < 90 / TICK; i++) {
      enemies.fixedUpdate(TICK);
      agents.forEach((agent, a) => visited[a].add(agent.patrolIndex));
    }
    agents.forEach((agent, a) => {
      const { position, halfExtents } = agent.body.motion;
      expect(visited[a].size, agent.definition.name).toBe(agent.patrol.length || 1);
      const middle = { x: position.x, y: position.y + halfExtents.y, z: position.z };
      expect(collision.computePushOut(middle, halfExtents, { mask: 3 })).toBeNull();
      expect(position.z).toBeGreaterThan(100);
    });
    // The sentry stays on its deck.
    expect(agents[3].body.motion.position.y).toBeCloseTo(1.5, 1);
  });
});
