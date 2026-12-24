# Creating levels

**Status: implemented.** Levels are plain `LevelDefinition` data. The engine validates and expands them without requiring level-authored Babylon objects.

## Minimal level

```ts
import { vec3, type LevelDefinition } from '../../engine';

export const room: LevelDefinition = {
  id: 'room',
  name: 'Room',
  killY: -10,
  environment: {
    skyZenith: '#5f86a3',
    skyHorizon: '#cfdadd',
    sun: { direction: vec3(0.5, -1, 0.4), color: '#fff1d6', intensity: 2 },
    ambient: { sky: '#dbe7ee', ground: '#6d746f', intensity: 0.85 },
  },
  materials: {
    floor: { color: '#87918c', accent: '#1f2a28', pattern: 'grid' },
    wall: { color: '#c3c8c2' },
  },
  spawns: [{ id: 'start', position: vec3(0, 0, -4) }],
  pieces: [
    { kind: 'box', name: 'floor', material: 'floor', position: vec3(0, -1, 0), size: vec3(12, 1, 12) },
    { kind: 'box', name: 'wall', material: 'wall', position: vec3(0, 0, 6), size: vec3(12, 3, 0.5) },
  ],
};
```

The example imports from the engine entry point. If copying this into a different folder, adjust the relative import path accordingly.

## Coordinates and placement

- Units are metres; Y is up; +Z is forward.
- The authored level piece/prop position is defined at the base of the object unless the specific physics-body pose says otherwise.
- Yaw in level data is in degrees; runtime math uses radians.

## Static pieces and props

`pieces` describe static level geometry such as boxes, ramps, stairs and convex prisms. `props` are named entities that can carry tags, visual definitions and optional physics configuration. Physics-enabled props can request static, dynamic or kinematic motion and a named physics material. Use explicit simple collision shapes and avoid using detailed visual meshes as physics colliders without a reason.

See `engine/world/LevelDefinition.ts` for the exact union of supported piece, prop, surface, material and physics fields.

## Built-in level geometry

| Kind | Data | Notes |
| --- | --- | --- |
| `box` | `size` | Rectangular solid |
| `ramp` | `size` | Rises toward local +Z |
| `stairs` | `size`, `steps` | Rises toward local +Z; `size.y` is total rise |
| `prism` | `sides`, `height`, `radius`, optional `topRadius` | Convex column/taper/point |

All brush collision pieces are convex. Compose concave structures from multiple convex pieces.

## Materials and rendering

Level materials can select procedural patterns and surface/PBR properties. The renderer owns the actual material objects. Physics materials are separate definitions: visual metal is not automatically high-friction metal. See the physics and rendering guides in the Technical Specification and source types.

## Validation

Use `validateLevel(definition)` before loading when generating levels. `WorldSystem.loadLevel` and its builder validate structure and preserve the current level if a replacement is invalid. The facility and original laboratory tests in `tests/integration/` show the expected approach for checking spawn positions, routes, stairs, slopes, clearances and serialized level data.

Avoid overlapping coplanar faces, narrow visual gaps that cannot be traversed, and spawn points inside solids. Use the F4 collision view and V noclip during development, but validate ordinary movement without noclip.
