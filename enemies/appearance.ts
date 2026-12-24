import { boxShape, prismShape, transformShape } from '../core/ConvexShape';
import { vec3 } from '../core/math';
import type { VisualData } from '../entities';
import type { EnemyDefinition } from './types';

/** A simple figure whose visor and weapon show which way it faces. */
export function enemyVisual({ body, visor }: EnemyDefinition['appearance']): VisualData {
  const part = (x: number, y: number, z: number, w: number, h: number, d: number, material: string) => ({
    shape: transformShape(boxShape(vec3(w, h, d)), vec3(x, y, z)),
    material,
  });
  return {
    shape: prismShape({ sides: 8, height: 1.3, bottomRadius: 0.26, topRadius: 0.38 }),
    material: body,
    parts: [
      part(0, 1.36, 0, 0.42, 0.4, 0.42, body),
      part(0, 1.54, 0.2, 0.34, 0.09, 0.06, visor),
      part(0.42, 0.9, 0.2, 0.12, 0.14, 0.6, visor),
    ],
    dynamic: true,
  };
}
