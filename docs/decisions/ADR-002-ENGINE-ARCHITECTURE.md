# ADR-002: Engine architecture

**Status:** Accepted; historical decision dated to 0.1.0, amended by ADR-004 for the 0.2.0 rigid-body backend.

## Context

The engine must serve many kinds of game without depending on any of them. Systems must be usable, configurable, replaceable and omittable, and the result must be understandable to someone new.

## Decisions

### 1. An explicit, ordered list of systems

The runtime runs systems in the order given. A system can declare what must come before it, and the runtime rejects a list that disagrees.

*Rejected:* sorting systems automatically by dependency. Order matters in a game loop, and a visible list is easier to reason about than a computed one.

### 2. Constructor injection

Systems receive collaborators as constructor arguments.

*Rejected:* a service locator. It hides dependencies and turns mistakes that the compiler could catch into runtime failures.

### 3. Signals owned by their emitter

*Rejected:* a global event bus. Its event list would become a file that every game had to edit, which breaks the separation between engine and game.

### 4. Fixed ticks at 120 Hz, with interpolation

The simulation advances in fixed 1/120-second ticks with render interpolation. This keeps movement integration and physics stepping from scaling directly with display frame rate. It does not, by itself, guarantee deterministic physics or identical input sampling across different frame schedules; the current Havok configuration makes no determinism claim.

*Rejected:* a variable time step for the core simulation, because movement and collision integration would become more dependent on frame duration.

### 5. Look per frame, movement per tick

Mouse movement changes the view in the next frame, whatever the simulation is doing. The tick uses the newest angles. Two runs with different frame timing can therefore sample slightly different angles, which replays or networking will need to record.

### 6. Engine-owned kinematic collision with convex shapes (original 0.1.0 decision)

Movement uses swept boxes against convex shapes, a method long used by the Quake family. The implementation is original, and it sits behind the `CollisionWorld` interface.

| Alternative | Why not for the player controller |
| --- | --- |
| Babylon.js `moveWithCollisions` | Ties player movement to the renderer and gives little control over steps, slopes and ground contact |
| A Havok/Rapier character body | A rigid-body backend adds asynchronous initialization and backend-specific character behaviour; a custom controller is still needed for the desired movement feel. Havok is now used separately for dynamic bodies (ADR-004). |

A rigid-body engine was deliberately deferred in 0.1.0. In 0.2.0, Havok was added beside—not in place of—this system for dynamic rigid bodies, constraints, triggers, moving platforms, and impulses. The current separation and integration are recorded in [ADR-004](ADR-004-PHYSICS-BACKEND.md).

### 7. Shared convex shapes for brush geometry (0.1.0 scope)

For authored brush solids in the original movement system, the same `ConvexShape` data can drive the visible brush and its static collision, preventing mismatched invisible walls or gaps. This is not a universal rule for every 0.2.0 object: imported/complex visuals and Havok rigid bodies can use separate simplified collision shapes, as documented in the physics specification.

### 8. Movement modes and modifiers

Quake-style movement code tends to become one large function with many conditions. Here, a mode is a whole style of movement and a modifier is an adjustment. Noclip is a mode, which shows that the mechanism works.

## Consequences

- The player remains a kinematic controller using the engine-owned convex collision system. Dynamic rigid-body simulation is provided separately through the Havok adapter described in ADR-004.
- Assembling an engine by hand takes about twenty lines. `createFirstPersonEngine` does it for the common case.
- Most of the engine can be tested in Node.js.
- The player's hull does not rotate, so its corners reach further than its sides. Quake made the same compromise.
