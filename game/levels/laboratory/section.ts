import { vec3, type BoxPiece, type DecalDefinition, type LevelPiece, type LevelProp } from '../../../engine';

/** A box given by its extents, which is easier to read than centre and size. */
export const block = (
  name: string,
  material: string,
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  [z0, z1]: readonly [number, number],
): BoxPiece => ({
  kind: 'box',
  name,
  material,
  position: vec3((x0 + x1) / 2, y0, (z0 + z1) / 2),
  size: vec3(x1 - x0, y1 - y0, z1 - z0),
});

/** Part of the laboratory, kept separate so each area can be read on its own. */
export interface LevelSection {
  pieces?: readonly LevelPiece[];
  props?: readonly LevelProp[];
  decals?: readonly DecalDefinition[];
}

export function mergeSections(...sections: readonly LevelSection[]): Required<LevelSection> {
  return {
    pieces: sections.flatMap((section) => section.pieces ?? []),
    props: sections.flatMap((section) => section.props ?? []),
    decals: sections.flatMap((section) => section.decals ?? []),
  };
}
