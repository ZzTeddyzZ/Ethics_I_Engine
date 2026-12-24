# Moving platforms

The engine supports translational and rotating kinematic surfaces through `MovingPlatforms` and `SupportTracker`.

## Platform motion

`MovingPlatforms.attach(bodyId, options)` requires an existing kinematic body. A platform can follow a path, spin about a configured axis, or do both. `PlatformHandle` exposes activation/deactivation and its current position/rotation; `MovingPlatforms` emits `onArrived` when a path waypoint is reached.

`linkTrigger` can connect a trigger body to a platform so that occupancy activates it. With `deactivateOnExit`, the platform stops after the last occupant leaves.

## Player support

`SupportTracker` remembers the supporting collider's previous position and rotation. It transforms the character's point through the change in the surface transform:

```text
localPoint = inverse(previousSurfaceTransform) * playerPoint
carriedPoint = currentSurfaceTransform * localPoint
carryDelta = carriedPoint - playerPoint
```

The tracker also exposes the surface velocity at the character's support point. This allows the controller to carry the player without rotating the player's view, and to account for platform velocity when leaving the surface.

`PlayerSystem` / `FirstPersonController` integrate this support data. The platform system remains separate from the controller itself.

## Evidence

- `engine/physics/platforms.ts`
- `engine/player/support.ts`
- `engine/player/PlayerSystem.ts`
- `tests/physics/platforms.test.ts`
- `tests/physics/phase3.test.ts`
- Browser check named `carries the player on turntables and shuttles without turning the view` in `tests/integration/browser/run.mjs`

The previous milestone notes reported less than 5 mm player drift at tested angular speeds up to 3 rad/s. This is an archived result, not a new benchmark from the documentation audit.

## Validation scenarios

Test the player at the platform centre and edge, on clockwise and counterclockwise rotation, during acceleration/deceleration, and when jumping or walking off. Also test translating shuttles and elevators. Confirm the player remains grounded while carried, the view yaw/pitch do not inherit platform rotation, and appropriate platform velocity is inherited at take-off.
