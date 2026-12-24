# Physics refinement record

This record describes the current implementation and preserves the measurements recorded in the previous development milestone. The measurements below were reported in the archived milestone notes; they were not independently rerun during the documentation audit.

## Collision responsibilities

The engine deliberately keeps two collision/motion systems separate:

- `BrushCollisionWorld` and `KinematicMover` handle the player controller's swept-box movement against convex brush geometry.
- `PhysicsWorld` and the Havok backend handle rigid bodies, contacts, constraints and physics queries for physical props.

`PlayerPhysicsInteraction` bridges the kinematic player and selected dynamic objects. The player is not converted into a Havok rigid body.

## Rectangular box interaction

The implementation includes a dedicated player/physics interaction system, collision contact handling and overlap recovery. Relevant code is in:

- `engine/player/physicsInteraction.ts`
- `engine/physics/recovery.ts`
- `engine/physics/CollisionWorld.ts`
- `engine/physics/PhysicsWorld.ts`

The archived milestone record reports 53 stuck outcomes in 436 approaches before the fix and 0 in 1,308 approaches after the fix, at three tested speeds. The browser acceptance script includes a repeatable test that resets the box chamber, approaches the box at multiple angles, pushes, then checks that the player can walk away.

Evidence files:

- `tests/physics/boxInteraction.test.ts`
- `tests/integration/browser/run.mjs` — check named `pushes boxes at bad angles in the physics laboratory without getting stuck`

## Rigid-body service

`PhysicsService` owns the backend lifecycle and advances `PhysicsWorld` on the engine's fixed tick. The Havok backend is isolated in `engine/physics/backend/babylon/`. The engine uses an engine-owned `PhysicsBackend` contract rather than exposing Havok types throughout gameplay code.

The physics world provides body/constraint registries, body motion, shape/material resolution, entity-transform synchronization, event dispatch, forces/impulses, queries and cleanup. Havok physics is not claimed to be deterministic.

## Remaining boundaries

- The general interaction framework is not implemented; physics triggers and platform links are available, but they are not a universal player-use system.
- WebGPU rendering is not implemented; this is independent of the Havok backend.
- The physics test suite and the browser acceptance suite should be re-run in the release environment before distribution.
