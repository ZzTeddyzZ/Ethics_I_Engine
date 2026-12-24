import { createServer } from 'vite';
const server = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
const load = (f) => server.ssrLoadModule(f);
const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine.js'); const { Scene } = await import('@babylonjs/core/scene.js');
const E = await load('/engine/physics/index.ts'); const P = await load('/engine/player/index.ts'); const C = await load('/engine/core/index.ts');
const { EntityManager } = await load('/engine/entities/index.ts'); const { WorldSystem } = await load('/engine/world/index.ts'); const { DamageSystem } = await load('/engine/combat/DamageSystem.ts');
const { facility } = await load('/game/levels/facility.ts'); const { PhysicsLabSystem } = await load('/game/systems/PhysicsLab.ts');
const scene = new Scene(new NullEngine()); const collision = new E.BrushCollisionWorld(); const entities = new EntityManager(); const world = new WorldSystem(collision, entities);
const physics = new E.PhysicsService({ renderer: { scene }, world, collision, entities }); await physics.initialize({ logger: new C.Logger('t', 'error', () => {}) });
const platforms = new E.MovingPlatforms(() => physics); const controller = new P.FirstPersonController(collision, {}, E.CollisionLayer.All & ~E.CollisionLayer.Player);
const player = entities.create('player', ['player']); const command = { ...P.IDLE_COMMAND, forward: 1 };
const interaction = new P.PlayerPhysicsInteraction({ controller, playerEntity: () => player.id, command: () => command, collision, entities, physics: () => physics.world }); interaction.initialize();
const lab = new PhysicsLabSystem({ platforms, world, entities, collision, damage: new DamageSystem(entities), physics }); lab.initialize(); world.loadLevel(facility); controller.teleport({ x: 44, y: 0, z: 181 });
const T = 1 / 120; const cost = { controller: 0, physics: 0, interaction: 0, platforms: 0 }; const time = (k, f) => { const t = performance.now(); f(); cost[k] += performance.now() - t; };
const N = 2400; for (let i = 0; i < N + 1200; i++) { if (i === 1200) for (const k in cost) cost[k] = 0; command.yaw = i / 90; time('controller', () => controller.tick(command, T)); time('physics', () => physics.fixedUpdate(T)); time('interaction', () => interaction.fixedUpdate(T)); time('platforms', () => { platforms.fixedUpdate(T); lab.fixedUpdate(); }); }
console.log('PER TICK us', JSON.stringify(Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, Math.round(v * 1000 / N)]))), 'colliders', collision.size, JSON.stringify(physics.world.stats()).slice(0, 90));
await server.close(); process.exit(0);
