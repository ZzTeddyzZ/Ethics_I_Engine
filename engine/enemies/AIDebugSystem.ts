/** Makes senses, decisions and paths visible, so behaviour need not be guessed. */
import { Health } from '../combat';
import { add, degToRad, directionFromAngles, vec3, type ReadonlyVec3 } from '../core/math';
import type { FrameInfo, System } from '../core/System';
import type { HudSystem } from '../interface';
import type { DebugDraw, LineSegment, RenderSystem } from '../rendering';
import { distanceTo, type Agent } from './Agent';
import type { EnemySystem } from './EnemySystem';

const REDRAW = 0.1;
/** Approximate size of a label, in pixels, for keeping them apart. */
const LABEL = { width: 170, height: 34 };
const SETS = {
  range: '#5d7f99',
  view: '#ffd84a',
  clear: '#4dff7a',
  blocked: '#ff4d4d',
  path: '#40d8ff',
  patrol: '#b48cff',
  memory: '#ff9f2e',
} as const;

type Lines = Record<keyof typeof SETS, LineSegment[]>;

export class AIDebugSystem implements System {
  readonly id = 'ai-debug';
  private visible = false;
  private gridVisible = false;
  private elapsed = 0;
  private readonly layer = document.createElement('div');
  private readonly labels = new Map<number, HTMLElement>();

  constructor(
    private readonly enemies: EnemySystem,
    private readonly renderer: RenderSystem,
    private readonly hud: HudSystem,
    private readonly draw: DebugDraw,
  ) {}

  initialize(): void {
    this.hud.add('ai-labels', { element: this.layer });
  }

  get enabled(): boolean {
    return this.visible;
  }

  toggle(): boolean {
    this.visible = !this.visible;
    this.elapsed = REDRAW;
    if (!this.visible) this.clear();
    return this.visible;
  }

  toggleNavigation(): boolean {
    this.gridVisible = !this.gridVisible;
    const grid = this.enemies.navigation;
    if (!this.gridVisible || !grid) {
      this.draw.clear('nav');
      return (this.gridVisible = false);
    }
    const size = grid.cellSize * 0.2;
    const lines: LineSegment[] = [];
    for (const { x, y, z } of grid.cells()) {
      lines.push([vec3(x - size, y + 0.03, z), vec3(x + size, y + 0.03, z)]);
      lines.push([vec3(x, y + 0.03, z - size), vec3(x, y + 0.03, z + size)]);
    }
    this.draw.setLines('nav', lines, '#2fbf9f');
    return true;
  }

  update({ delta }: FrameInfo): void {
    if (!this.visible) return;
    this.placeLabels();
    this.elapsed += delta;
    if (this.elapsed < REDRAW) return;
    this.elapsed = 0;

    const lines: Lines = { range: [], view: [], clear: [], blocked: [], path: [], patrol: [], memory: [] };
    for (const agent of this.enemies.agents) {
      if (agent.deadFor === null) this.collect(agent, lines);
    }
    for (const key of Object.keys(SETS) as (keyof typeof SETS)[]) {
      this.draw.setLines(`ai-${key}`, lines[key], SETS[key]);
    }
  }

  dispose(): void {
    this.clear();
    this.draw.clear('nav');
    this.hud.remove('ai-labels');
  }

  private collect(agent: Agent, lines: Lines): void {
    const feet = add(agent.body.motion.position, vec3(0, 0.06, 0));
    const eye = add(feet, vec3(0, 1.5, 0));
    const { range, fov } = agent.definition.perception;
    const around = (angle: number, radius: number): ReadonlyVec3 => {
      const d = directionFromAngles(angle);
      return vec3(feet.x + d.x * radius, feet.y, feet.z + d.z * radius);
    };
    for (let i = 0; i < 32; i++) {
      lines.range.push([around((i / 32) * Math.PI * 2, range), around(((i + 1) / 32) * Math.PI * 2, range)]);
    }
    const half = degToRad(fov / 2);
    const reach = Math.min(range, 8);
    lines.view.push([feet, around(agent.yaw - half, reach)], [feet, around(agent.yaw + half, reach)]);
    for (let i = 0; i < 8; i++) {
      const at = (k: number) => around(agent.yaw - half + (k / 8) * half * 2, reach);
      lines.view.push([at(i), at(i + 1)]);
    }

    const sighting = agent.sighting;
    if (sighting?.result === 'visible') lines.clear.push([eye, sighting.point]);
    if (sighting?.result === 'blocked') lines.blocked.push([eye, sighting.point]);

    let from: ReadonlyVec3 = feet;
    for (const point of agent.path) {
      const to = add(point, vec3(0, 0.08, 0));
      lines.path.push([from, to]);
      from = to;
    }
    agent.patrol.forEach((point, i) => {
      const next = agent.patrol[(i + 1) % agent.patrol.length];
      lines.patrol.push([add(point, vec3(0, 0.04, 0)), add(next, vec3(0, 0.04, 0))]);
    });
    if (agent.lastKnown) {
      const { x, y, z } = agent.lastKnown;
      lines.memory.push(
        [vec3(x - 0.5, y + 0.1, z - 0.5), vec3(x + 0.5, y + 0.1, z + 0.5)],
        [vec3(x - 0.5, y + 0.1, z + 0.5), vec3(x + 0.5, y + 0.1, z - 0.5)],
        [vec3(x, y, z), vec3(x, y + 1.8, z)],
      );
    }
  }

  private placeLabels(): void {
    const seen = new Set<number>();
    const placed: { x: number; y: number }[] = [];
    const shown = this.enemies.agents
      .filter((agent) => agent.deadFor === null)
      .map((agent) => ({
        agent,
        point: this.renderer.project(add(agent.body.motion.position, vec3(0, 2.25, 0))),
      }))
      .filter((entry) => entry.point !== null)
      // Nearest first, so that it keeps the natural position.
      .sort((a, b) => a.point!.depth - b.point!.depth);
    for (const { agent, point } of shown) {
      let { x, y } = point!;
      // Stack labels that would cover one another.
      while (placed.some((other) => Math.abs(other.x - x) < LABEL.width && Math.abs(other.y - y) < LABEL.height)) {
        y -= LABEL.height;
      }
      placed.push({ x, y });
      seen.add(agent.entity.id);
      let label = this.labels.get(agent.entity.id);
      if (!label) {
        label = document.createElement('div');
        label.className = 'ethics-label';
        this.labels.set(agent.entity.id, label);
        this.layer.append(label);
      }
      const text = `${agent.definition.name}: ${agent.machine.current}\n${describeSenses(agent)}`;
      if (label.textContent !== text) label.textContent = text;
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
    for (const [id, label] of this.labels) {
      if (seen.has(id)) continue;
      label.remove();
      this.labels.delete(id);
    }
  }

  private clear(): void {
    for (const key of Object.keys(SETS)) this.draw.clear(`ai-${key}`);
    for (const label of this.labels.values()) label.remove();
    this.labels.clear();
  }
}

export function describeSenses(agent: Agent): string {
  const hp = `${Math.ceil(agent.entity.get(Health)?.current ?? 0)} HP`;
  const { sighting } = agent;
  if (!sighting) return `${hp}, senses off`;
  const why = sighting.result === 'blocked' ? 'view blocked' : sighting.result;
  const known = agent.lastKnown ? `, mark ${distanceTo(agent, agent.lastKnown).toFixed(0)} m` : '';
  return `${hp}, ${why}, ${sighting.distance.toFixed(0)} m${known}`;
}
