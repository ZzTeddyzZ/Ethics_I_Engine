/**
 * Turns weapon and damage events into sight and sound. Simulation never waits on
 * it, and without it everything still works, silently.
 */
import type { AudioSystem } from '../audio';
import { addScaled, cross, directionFromAngles, rightFromYaw } from '../core/math';
import { Signal } from '../core/Signal';
import type { System } from '../core/System';
import { Highlight, type EntityManager } from '../entities';
import type { PlayerSystem } from '../player';
import type { EffectsSystem, Marker } from '../rendering';
import type { Armory } from './Armory';
import type { WeaponController } from './WeaponController';

export interface FeedbackDependencies {
  armory: Armory;
  player: PlayerSystem;
  entities: EntityManager;
  wielded: WeaponController;
  audio?: AudioSystem;
  effects?: EffectsSystem;
}

const DEFAULT_COLOR = '#ffd86b';

export class WeaponFeedback implements System {
  readonly id = 'weapon-feedback';
  /** The player harmed something. `killed` when that finished it off. */
  readonly onPlayerHit = new Signal<{ killed: boolean }>();
  /** The player was harmed. */
  readonly onPlayerHurt = new Signal<{ amount: number }>();
  private readonly markers = new Map<number, Marker>();
  private readonly unsubscribe: (() => void)[] = [];

  constructor(private readonly deps: FeedbackDependencies) {}

  initialize(): void {
    const { armory, player, entities, wielded, audio, effects } = this.deps;
    const { damage, projectiles } = armory;
    const me = player.entity.id;

    this.unsubscribe.push(
      armory.onAttack.subscribe(({ mode, origin, ownerId }) => {
        audio?.play(mode.effects?.sounds?.fire, ownerId === me ? undefined : origin);
      }),
      armory.onTracer.subscribe(({ from, to, attack }) => {
        // Drawn from below and right of the eye, roughly where a muzzle would be.
        const yaw = Math.atan2(attack.direction.x, attack.direction.z);
        const right = rightFromYaw(yaw);
        const down = cross(right, directionFromAngles(yaw));
        const muzzle = addScaled(addScaled(addScaled(from, right, 0.18), down, 0.14), attack.direction, 0.6);
        effects?.tracer(muzzle, to, attack.mode.effects?.color ?? DEFAULT_COLOR);
      }),
      armory.onImpact.subscribe(({ point, mode }) => {
        effects?.flash(point, mode.effects?.impactColor ?? DEFAULT_COLOR);
        audio?.play(mode.effects?.sounds?.impact, point);
      }),
      projectiles.onSpawn.subscribe(({ id, mode, spec }) => {
        const marker = effects?.createMarker(mode.effects?.color ?? DEFAULT_COLOR, Math.max(0.07, spec.radius));
        if (marker) this.markers.set(id, marker);
      }),
      projectiles.onDetonate.subscribe(({ point, projectile: { mode, spec } }) => {
        const color = mode.effects?.impactColor ?? DEFAULT_COLOR;
        if (spec.splash) effects?.blast(point, spec.splash.radius, color);
        else effects?.flash(point, color);
        audio?.play(mode.effects?.sounds?.impact, point);
      }),
      projectiles.onRemove.subscribe(({ id }) => {
        this.markers.get(id)?.dispose();
        this.markers.delete(id);
      }),
      damage.onDamaged.subscribe((event) => {
        if (event.targetId === me) {
          this.onPlayerHurt.emit({ amount: event.applied });
          return;
        }
        entities.get(event.targetId)?.set(Highlight, { color: '#ffffff', remaining: 0.09 });
        if (event.sourceId === me) this.onPlayerHit.emit({ killed: event.killed });
      }),
      wielded.onReloadStarted.subscribe((weapon) => audio?.play(weapon.primary.effects?.sounds?.reload)),
      wielded.onEmpty.subscribe((weapon) => audio?.play(weapon.primary.effects?.sounds?.empty)),
    );
  }

  update(): void {
    for (const projectile of this.deps.armory.projectiles.projectiles) {
      this.markers.get(projectile.id)?.move(projectile.position);
    }
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribe.splice(0)) unsubscribe();
    for (const marker of this.markers.values()) marker.dispose();
    this.markers.clear();
    this.onPlayerHit.clear();
    this.onPlayerHurt.clear();
  }
}
