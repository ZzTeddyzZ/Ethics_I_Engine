/**
 * Text painted on floors and walls.
 *
 * All labels are packed into shared atlas textures and drawn as one mesh per
 * atlas and colour, so a level with a hundred labels costs a few draw calls.
 */
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { addScaled, degToRad, directionFromAngles, rightFromYaw, vec3 } from '../core/math';
import type { DecalDefinition } from '../world';

const LINE = 96;
const PAGE = 2048;
/** Keeps neighbouring labels from bleeding into one another when minified. */
const MARGIN = 8;
const FONT = '"DIN Condensed", "Bahnschrift", "Roboto Condensed", "Arial Narrow", sans-serif';
const MAIN_FONT = `700 ${LINE}px ${FONT}`;
const CAPTION_FONT = `500 ${LINE * 0.42}px ${FONT}`;
/** Lifts labels off their surface so the two do not flicker. */
const OFFSET = 0.004;

interface Placed {
  readonly decal: DecalDefinition;
  readonly width: number;
  readonly height: number;
  page: number;
  x: number;
  y: number;
}

/** Measures every label and arranges them on pages, tallest first, in rows. */
function pack(decals: readonly DecalDefinition[]): { placed: Placed[]; pages: number } {
  const measure = document.createElement('canvas').getContext('2d')!;
  const placed: Placed[] = decals.map((decal) => {
    measure.font = MAIN_FONT;
    let width = measure.measureText(decal.text).width;
    measure.font = CAPTION_FONT;
    width = Math.max(width, measure.measureText(decal.caption ?? '').width);
    const height = Math.ceil(LINE * 1.1 + (decal.caption ? LINE * 0.6 : 0));
    return { decal, width: Math.min(PAGE - MARGIN * 2, Math.ceil(width) + 12), height, page: 0, x: 0, y: 0 };
  });

  let page = 0;
  let x = MARGIN;
  let y = MARGIN;
  let row = 0;
  for (const label of [...placed].sort((a, b) => b.height - a.height)) {
    if (x + label.width + MARGIN > PAGE) {
      x = MARGIN;
      y += row + MARGIN;
      row = 0;
    }
    if (y + label.height + MARGIN > PAGE) {
      page++;
      x = MARGIN;
      y = MARGIN;
      row = 0;
    }
    Object.assign(label, { page, x, y });
    x += label.width + MARGIN;
    row = Math.max(row, label.height);
  }
  return { placed, pages: placed.length ? page + 1 : 0 };
}

function paint(labels: readonly Placed[], name: string, scene: Scene): DynamicTexture {
  const texture = new DynamicTexture(name, PAGE, scene, true);
  const context = texture.getContext() as CanvasRenderingContext2D;
  context.clearRect(0, 0, PAGE, PAGE);
  context.fillStyle = '#ffffff';
  context.textBaseline = 'middle';
  for (const { decal, x, y, width } of labels) {
    context.font = MAIN_FONT;
    context.fillText(decal.text, x + 6, y + LINE * 0.55, width - 12);
    if (!decal.caption) continue;
    context.font = CAPTION_FONT;
    context.fillText(decal.caption, x + 6, y + LINE * 1.4, width - 12);
  }
  texture.update();
  texture.hasAlpha = true;
  texture.anisotropicFilteringLevel = 8;
  return texture;
}

/** Appends one label's quad to the vertex arrays. */
function addQuad(data: Required<Pick<VertexData, 'positions' | 'normals' | 'uvs' | 'indices'>>, label: Placed): void {
  const { decal, x, y, width, height } = label;
  const yaw = degToRad(decal.yaw ?? 0);
  const right = rightFromYaw(yaw);
  const onFloor = decal.surface === 'floor';
  const up = onFloor ? directionFromAngles(yaw) : vec3(0, 1, 0);
  const normal = onFloor ? vec3(0, 1, 0) : directionFromAngles(yaw + Math.PI);
  const center = addScaled(decal.position, normal, OFFSET);

  const metres = decal.height / LINE;
  const positions = data.positions as number[];
  const first = positions.length / 3;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = addScaled(addScaled(center, right, (sx * width * metres) / 2), up, (sy * height * metres) / 2);
    positions.push(p.x, p.y, p.z);
    (data.normals as number[]).push(normal.x, normal.y, normal.z);
  }
  // Canvas rows run downward, texture coordinates upward.
  const u0 = x / PAGE;
  const u1 = (x + width) / PAGE;
  const v0 = 1 - (y + height) / PAGE;
  const v1 = 1 - y / PAGE;
  (data.uvs as number[]).push(u0, v0, u1, v0, u1, v1, u0, v1);
  (data.indices as number[]).push(first, first + 1, first + 2, first, first + 2, first + 3);
}

export function createDecals(decals: readonly DecalDefinition[], scene: Scene): Mesh[] {
  const { placed, pages } = pack(decals);
  const meshes: Mesh[] = [];
  for (let page = 0; page < pages; page++) {
    const labels = placed.filter((label) => label.page === page);
    const texture = paint(labels, `decal-atlas-${page}`, scene);
    const colors = new Set(labels.map(({ decal }) => decal.color ?? '#ffffff'));

    for (const color of colors) {
      const name = `decal-${page}-${color}`;
      const material = new StandardMaterial(name, scene);
      material.diffuseColor = Color3.FromHexString(color);
      material.opacityTexture = texture;
      material.specularColor = Color3.Black();
      material.backFaceCulling = false;

      const data = { positions: [], normals: [], uvs: [], indices: [] };
      for (const label of labels) {
        if ((label.decal.color ?? '#ffffff') === color) addQuad(data, label);
      }
      const vertices = Object.assign(new VertexData(), data);
      const mesh = new Mesh(name, scene);
      vertices.applyToMesh(mesh);
      mesh.material = material;
      mesh.receiveShadows = true;
      mesh.isPickable = false;
      meshes.push(mesh);
    }
  }
  return meshes;
}
