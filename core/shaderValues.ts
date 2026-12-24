/**
 * Values that materials and shaders accept. Plain data, so that levels and
 * entities can carry them without knowing anything about rendering.
 */

/** A texture, named by where it comes from. */
export type TextureRef =
  | 'white'
  | 'noise'
  | { readonly url: string }
  /** The base colour texture of another material. */
  | { readonly material: string };

/** A number, a "#rrggbb" colour, two to four numbers, or a texture. */
export type ShaderValue = number | string | readonly number[] | TextureRef;
export type ShaderValues = Readonly<Record<string, ShaderValue>>;
