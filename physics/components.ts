import { defineComponent } from '../entities';

/** Links an entity to the physics body that moves it. */
export interface PhysicsBodyData {
  readonly bodyId: number;
}

export const PhysicsBodyRef = defineComponent<PhysicsBodyData>('physics-body');
