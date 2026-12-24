# ADR-004: Isolated Havok physics backend

**Status:** Accepted in the 0.2.0 source snapshot.

## Context

The engine began with an engine-owned convex brush collision system and a kinematic first-person controller. The later laboratory required dynamic rigid bodies, constraints, triggers, moving platforms, and physical impulses. Replacing the player controller with a general rigid-body character would have put the established movement feel and static collision behaviour at risk.

The project also wanted to keep Babylon.js backend details out of general gameplay code.

## Decision

Use Babylon.js Physics V2 with Havok as the current rigid-body backend, isolated in `engine/physics/backend/babylon/` behind the engine-owned `PhysicsBackend` interface.

Keep the existing `CollisionWorld` / `BrushCollisionWorld` and `KinematicMover` responsible for the player's kinematic movement against brush geometry. Add `PhysicsService` and `PhysicsWorld` for rigid-body simulation, and use explicit bridges for player pushing/support and weapon/explosion interactions.

The Havok backend is advanced by `PhysicsService` on the engine's fixed tick. Babylon's ordinary render-driven physics stepping is disabled in the adapter so there is one source of simulation time.

The Havok WebAssembly binary is vendored in source to support the single-file browser build. `tools/vendor-havok.mjs` regenerates the vendored data from the pinned dependency; the vendored-binary test checks consistency.

## Consequences

- Gameplay code uses engine-owned physics types and does not import Havok classes.
- The player controller remains kinematic and independently testable.
- Dynamic objects can use rigid bodies, collision shapes, material properties, constraints and physics events.
- Babylon.js imports are permitted in the renderer and the isolated Havok adapter; the architecture test enforces this exception.
- The package must keep `@babylonjs/havok`, the vendored WASM data, and the lockfile version synchronized.
- The current Havok configuration does not promise deterministic simulation or lockstep networking.
- Backend-specific capabilities still need to be represented accurately; do not imply that every backend implements every shape/query/constraint feature.

## Alternatives considered

| Alternative | Reason not selected |
| --- | --- |
| Replace player controller with Havok character body | Would couple established player movement to backend behaviour and risk regressions |
| Move all collision queries into Havok | Brush collision remains useful for the kinematic controller and is already engine-owned |
| Expose Havok types throughout gameplay | Would make a future backend replacement a broad API rewrite |
| Keep only static collision | Cannot support the laboratory's dynamic-object, constraints and destruction demonstrations |
