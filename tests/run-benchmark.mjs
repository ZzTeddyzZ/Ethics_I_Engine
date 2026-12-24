/**
 * CPU cost of the simulation: `npm run bench`.
 *
 * Prints measurements for this machine. It asserts nothing, because absolute
 * timings depend on hardware. Rendering must be measured in a browser.
 */
import os from 'node:os';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});
const load = (file) => server.ssrLoadModule(file);
const { boxShape, transformShape, vec3 } = await load('/engine/core/index.ts');
const { BrushCollisionWorld } = await load('/engine/physics/index.ts');
const { FirstPersonController, IDLE_COMMAND } = await load('/engine/player/index.ts');
const { WorldSystem } = await load('/engine/world/index.ts');
const { EntityManager } = await load('/engine/entities/index.ts');
const { laboratory } = await load('/game/levels/laboratory.ts');

/** Median microseconds per call over several rounds, after warming up. */
function measure(calls, body) {
  for (let i = 0; i < calls; i++) body(i);
  const rounds = Array.from({ length: 9 }, () => {
    const start = performance.now();
    for (let i = 0; i < calls; i++) body(i);
    return ((performance.now() - start) * 1000) / calls;
  }).sort((a, b) => a - b);
  return rounds[4];
}
const report = (label, microseconds) => console.log(`${label.padEnd(46)} ${microseconds.toFixed(2).padStart(9)} us`);

console.log(`Node ${process.version}, ${os.cpus()[0]?.model ?? 'unknown CPU'}, ${os.platform()}\n`);

const collision = new BrushCollisionWorld();
const world = new WorldSystem(collision, new EntityManager());
report('load laboratory (without rendering)', measure(20, () => world.loadLevel(laboratory)));

const controller = new FirstPersonController(collision);
controller.teleport(vec3(0, 0, -25));
report(
  `player tick, laboratory (${collision.size} colliders)`,
  measure(20000, (i) =>
    controller.tick(
      { ...IDLE_COMMAND, forward: 1, yaw: i / 400, jumpPressed: i % 300 === 0 },
      1 / 120,
    ),
  ),
);

for (const count of [100, 1000, 5000]) {
  const crowded = new BrushCollisionWorld();
  const side = Math.ceil(Math.sqrt(count));
  for (let i = 0; i < count; i++) {
    crowded.add(transformShape(boxShape(vec3(1, 2, 1)), vec3((i % side) * 3, 0, Math.floor(i / side) * 3)));
  }
  const half = vec3(0.4, 0.9, 0.4);
  report(
    `box trace, ${count} colliders`,
    measure(5000, (i) => {
      const x = 1.5 + (i % side) * 3;
      crowded.traceBox(vec3(x, 1, 0), vec3(x + 0.06, 1, 0.06), half);
    }),
  );
}

const { facility } = await load('/game/levels/facility.ts');
const { AI_NAV_BOUNDS } = await load('/game/levels/facility/aiHall.ts');
const { AI_LAB_SPAWNS } = await load('/game/enemies/index.ts');
const { DamageSystem } = await load('/engine/combat/DamageSystem.ts');
const { Armory, ProjectileSystem } = await load('/engine/weapons/index.ts');
const { EnemySystem } = await load('/engine/enemies/EnemySystem.ts');

const hall = new BrushCollisionWorld();
const entities = new EntityManager();
new WorldSystem(hall, entities).loadLevel(facility);
const walker = new FirstPersonController(hall);
walker.teleport(vec3(0, 0, -25));
report(
  `player tick, facility (${hall.size} colliders)`,
  measure(20000, (i) => walker.tick({ ...IDLE_COMMAND, forward: 1, yaw: i / 400, sprintHeld: true }, 1 / 120)),
);

const damage = new DamageSystem(entities);
const projectiles = new ProjectileSystem(hall, damage);
const enemies = new EnemySystem({ entities, collision: hall, damage, armory: new Armory(hall, entities, damage, projectiles) });
report('build AI laboratory navigation grid', measure(1, () => enemies.buildNavigation(AI_NAV_BOUNDS)));
report('path across the AI laboratory', measure(20, () => enemies.navigation.findPath(vec3(-20, 0, 114), vec3(20, 0, 146))));
for (const spawn of AI_LAB_SPAWNS) enemies.spawn(spawn);
report(`enemy tick, ${enemies.agents.length} enemies patrolling`, measure(2000, () => enemies.fixedUpdate(1 / 120)));
await server.close();
