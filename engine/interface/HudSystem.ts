import { EngineError } from '../core/errors';
import type { FrameInfo, System } from '../core/System';
import './interface.css';

/** An element shown over the game view. */
export interface HudWidget {
  readonly element: HTMLElement | SVGElement;
  update?(frame: FrameInfo): void;
  dispose?(): void;
}

/** Hosts widgets above the canvas. Knows nothing about what they display. */
export class HudSystem implements System {
  readonly id = 'hud';
  readonly root: HTMLElement;
  private readonly widgets = new Map<string, HudWidget>();

  constructor(private readonly container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'ethics-hud';
  }

  initialize(): void {
    this.container.append(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  add(id: string, widget: HudWidget): void {
    if (this.widgets.has(id)) {
      throw new EngineError('invalid-config', `HUD already has a widget called "${id}"`);
    }
    this.widgets.set(id, widget);
    this.root.append(widget.element);
  }

  remove(id: string): void {
    const widget = this.widgets.get(id);
    if (!widget) return;
    widget.dispose?.();
    widget.element.remove();
    this.widgets.delete(id);
  }

  has(id: string): boolean {
    return this.widgets.has(id);
  }

  update(frame: FrameInfo): void {
    if (this.root.hidden) return;
    for (const widget of this.widgets.values()) widget.update?.(frame);
  }

  dispose(): void {
    for (const id of [...this.widgets.keys()]) this.remove(id);
    this.root.remove();
  }
}
