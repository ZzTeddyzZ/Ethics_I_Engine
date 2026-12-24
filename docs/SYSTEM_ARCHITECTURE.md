# System architecture

How the current 0.2.0 engine is assembled. For subsystem status and current limitations, see the [Technical Specification](../TECHNICAL_SPECIFICATION.md).

## The central idea

A running game is an `EngineRuntime` holding an ordered list of `System` objects. The runtime knows nothing about first-person games. It initializes systems, calls their frame/tick hooks in order, handles lifecycle transitions, and disposes them in reverse order.

Systems receive collaborators through constructor arguments. There is no global service locator or global event bus. A `Signal` belongs to the object that emits it.

## Standard first-person composition

`createFirstPersonEngine` constructs the ordinary parts and registers them in this order:

1. `InputSystem`
2. `WorldSystem`
3. `PlayerSystem`
4. `AudioSystem`
5. World-bounds rule
6. `RenderSystem`
7. `PhysicsService` (unless `physics: false`)
8. `PlayerPhysicsInteraction` (when physics is enabled)
9. `MovingPlatforms` (when physics is enabled)
10. `PhysicsDebugSystem` (when physics is enabled)
11. Additional game systems supplied through the `systems` callback
12. `LevelRenderer`
13. `HudSystem`
14. `DeveloperSystem` (unless `developer: false`)

The order is explicit. A system can declare required predecessors through `requires`; the runtime rejects missing or incorrectly ordered dependencies.

## Combat composition

`createCombatFramework(parts, options)` constructs a reusable group of gameplay systems: damage, movers, weapons, enemies, projectiles, feedback, visual effects and, when physics exists, weapon-physics and destruction bridges. The function returns the parts and an ordered `systems` array; the game adds that array through `createFirstPersonEngine`'s `systems` callback.

The facility application adds target respawning, player/enemy lab rules, AI diagnostics, Physics Laboratory and Rendering Laboratory systems after the engine's core and physics systems.

## One frame and one simulation clock

```text
Browser animation frame
  beginFrame    Immediate input/view work
  fixedUpdate   0..n fixed simulation ticks (default 1/120 s)
  update        Presentation, interpolation, shader animation and HUD refresh
  render        Babylon.js submits the scene
```

The runtime bounds catch-up work after long frames. Havok is not allowed to step independently from Babylon's render loop; `PhysicsService` advances it on the fixed simulation tick (with configured substeps). This prevents two competing simulation clocks.

A fixed tick does not imply deterministic physics. The current Havok configuration makes no deterministic lockstep claim.

## How the player and rigid-body physics coexist

The player uses `FirstPersonController` and the engine-owned `CollisionWorld`/kinematic mover. Dynamic world objects use `PhysicsWorld` through `PhysicsService` and the Havok adapter.

They interact through explicit bridges:

- `PlayerPhysicsInteraction` handles selected player-versus-dynamic-object interactions.
- `SupportTracker` obtains the motion of a supporting collider and carries the player by the platform transform delta.
- `MovingPlatforms` drives kinematic rigid bodies.
- `WeaponPhysicsBridge` connects projectile/weapon impacts to physical bodies.
- Explosion/destruction helpers apply damage and physical impulses.

Do not merge these systems into a single generic controller. Their responsibilities and update order are intentional.

## Rendering boundary

`RenderSystem` owns the Babylon.js WebGL engine and scene. Rendering services include materials, textures, lights, shadows, environment reflections, post-processing, shader management, debug drawing and diagnostics.

Babylon imports are limited to `engine/rendering/` and `engine/physics/backend/babylon/`. The latter is an adapter around Babylon Physics V2/Havok; gameplay and physics-world code use engine-owned types and interfaces.

The current renderer is WebGL 2 only. WebGPU is not an implemented renderer in this archive. Built-in shaders provide WebGL 2 source only.

## Components and communication

| Mechanism | Use it for | Example |
| --- | --- | --- |
| Constructor argument | A system dependency | `PlayerSystem` receives input, collision and entities |
| Method call | Asking a collaborator | `collision.raycast(...)` or `physics.world.applyImpulse(...)` |
| `Signal` | Announcing a fact | `world.onLevelLoaded`, `damage.onDeath` |
| Component data | Shared entity state | `Health`, `Team`, `Transform`, `PhysicsBodyRef` |
| Function argument | Per-frame / per-tick value | Renderer reads `() => CameraPose` |

## Game/engine boundary

- `engine/` contains reusable systems and public interfaces.
- `game/` contains the facility, weapon loadout, lab definitions, targets, rules and test controls.
- `examples/` contains independent example games.
- `src/` contains the React application shell only.

The architecture test checks the import boundary, including that Babylon imports stay inside the renderer and the isolated Havok adapter.

## Adding a game system

```ts
class FootstepCounter implements System {
  readonly id = 'footsteps';
  readonly requires = ['player'];
  private distance = 0;

  constructor(private readonly player: PlayerSystem) {}

  fixedUpdate(dt: number): void {
    const { velocity, ground } = this.player.controller.motion;
    if (ground) this.distance += Math.hypot(velocity.x, velocity.z) * dt;
  }
}

const engine = await createFirstPersonEngine({
  container,
  level,
  systems: ({ player }) => [new FootstepCounter(player)],
});
```

For a larger game, use `createCombatFramework` and add its returned `systems` in the same callback. Keep game rules and game content outside `engine/`.

## Headless composition

`createFirstPersonEngine` is optional. A headless simulation can construct `EngineRuntime` with only the systems it needs and a `ManualFrameDriver`. Most collision, movement, combat and AI logic can be tested without constructing a Babylon scene; Havok/rendering integration tests require their respective runtime environment.
