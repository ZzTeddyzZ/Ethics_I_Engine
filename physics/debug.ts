/**
 * Physics debug drawing: body shapes coloured by motion type, joints, and recent
 * contact points. Toggled by the developer tools; costs nothing while off.
 */
import type { FrameInfo, System } from '../core/System';
import { edgesOf } from '../core/ConvexShape';
import { vec3 } from '../core/math';
import type { DebugDraw, LineSegment } from '../rendering/DebugDraw';
import { PhysicsLayer } from './layers';
import type { PhysicsWorld } from './PhysicsWorld';
import type { PhysicsService } from './PhysicsService';

const REDRAW = 0.1;
type DebugSet = 'dynamic' | 'kinematic' | 'static' | 'trigger' | 'joints' | 'contacts';
const COLOURS: Record<DebugSet, string> = {
  dynamic: '#ffd84a',
  kinematic: '#ff5bd1',
  static: '#2fbf9f',
  trigger: '#5ad7ff',
  joints: '#9be36b',
  contacts: '#ff4d4d',
};
const CROSS = 0.12;

export class PhysicsDebugSystem implements System {
  readonly id = 'physics-debug';
  readonly requires = ['physics'];
  private on = false;
  private elapsed = REDRAW;

  constructor(
    private readonly physics: () => PhysicsService,
    private readonly draw: DebugDraw,
  ) {}

  get enabled(): boolean {
    return this.on;
  }

  toggle(): boolean {
    this.on = !this.on;
    this.elapsed = REDRAW;
    if (!this.on) this.clear();
    return this.on;
  }

  update({ delta }: FrameInfo): void {
    if (!this.on || !this.physics().ready) return;
    this.elapsed += delta;
    if (this.elapsed < REDRAW) return;
    this.elapsed = 0;
    this.redraw(this.physics().world);
  }

  dispose(): void {
    this.clear();
  }

  private redraw(world: PhysicsWorld): void {
    const sets: Record<DebugSet, LineSegment[]> = {
      dynamic: [], kinematic: [], static: [], trigger: [], joints: [], contacts: [],
    };
    for (const { spec } of world.constraints()) {
      if (!world.has(spec.bodyA) || !world.has(spec.bodyB)) continue;
      sets.joints.push([world.poseOf(spec.bodyA).position, world.poseOf(spec.bodyB).position]);
    }
    for (const contact of world.recentContacts()) {
      const p = contact.point;
      sets.contacts.push(
        [vec3(p.x - CROSS, p.y, p.z), vec3(p.x + CROSS, p.y, p.z)],
        [vec3(p.x, p.y, p.z - CROSS), vec3(p.x, p.y, p.z + CROSS)],
      );
    }
    for (const body of world.debugShapes()) {
      // The player's own body would only surround the camera.
      if (body.layer === PhysicsLayer.Player) continue;
      const set: DebugSet = body.trigger ? 'trigger' : body.motion;
      for (const shape of body.shapes) sets[set].push(...edgesOf(shape));
    }
    for (const key of Object.keys(sets) as DebugSet[]) {
      this.draw.setLines(`physics-${key}`, sets[key], COLOURS[key]);
    }
  }

  private clear(): void {
    for (const key of Object.keys(COLOURS)) this.draw.clear(`physics-${key}`);
  }
}

