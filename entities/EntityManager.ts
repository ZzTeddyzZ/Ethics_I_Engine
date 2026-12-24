import { Signal } from '../core/Signal';

/** Typed key for a component. Compare by reference, not by name. */
export interface ComponentType<T> {
  readonly name: string;
  /** Exists only to carry T through the type system. */
  readonly __type?: T;
}

export const defineComponent = <T>(name: string): ComponentType<T> => ({ name });

/** An identity with tags and attached data. Behaviour lives in systems. */
export class Entity {
  private readonly components = new Map<ComponentType<unknown>, unknown>();

  constructor(
    readonly id: number,
    readonly name: string,
    readonly tags: ReadonlySet<string>,
  ) {}

  get<T>(type: ComponentType<T>): T | undefined {
    return this.components.get(type) as T | undefined;
  }

  has(type: ComponentType<unknown>): boolean {
    return this.components.has(type);
  }

  set<T>(type: ComponentType<T>, value: T): this {
    this.components.set(type, value);
    return this;
  }

  remove(type: ComponentType<unknown>): boolean {
    return this.components.delete(type);
  }

  /** Names of attached components, for inspection. */
  get componentNames(): string[] {
    return [...this.components.keys()].map((type) => type.name);
  }
}

export class EntityManager {
  /** Emitted before removal, while components are still readable. */
  readonly onDestroying = new Signal<Entity>();
  private readonly entities = new Map<number, Entity>();
  private nextId = 1;

  create(name: string, tags: Iterable<string> = []): Entity {
    const entity = new Entity(this.nextId++, name, new Set(tags));
    this.entities.set(entity.id, entity);
    return entity;
  }

  get(id: number): Entity | undefined {
    return this.entities.get(id);
  }

  destroy(id: number): boolean {
    const entity = this.entities.get(id);
    if (!entity) return false;
    this.onDestroying.emit(entity);
    return this.entities.delete(id);
  }

  /** Entities that have every listed component. Safe to destroy while iterating. */
  withComponents(...types: ComponentType<unknown>[]): Entity[] {
    return this.all.filter((entity) => types.every((type) => entity.has(type)));
  }

  withTag(tag: string): Entity[] {
    return this.all.filter((entity) => entity.tags.has(tag));
  }

  get all(): Entity[] {
    return [...this.entities.values()];
  }

  get size(): number {
    return this.entities.size;
  }
}
