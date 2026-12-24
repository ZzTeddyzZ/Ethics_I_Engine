import { Signal } from '../core/Signal';
import type { CaptureMode, InputSink, InputSource } from './InputSource';

/** In drag mode, pointer travel beyond this many counts is a look, not a click. */
const DRAG_SLOP = 6;
/** In drag mode, a button held still this long counts as held down. */
const DRAG_HOLD_MS = 350;
/** Time allowed for the browser to answer a pointer lock request. */
const LOCK_TIMEOUT_MS = 1000;

/** Keyboard and mouse input from the DOM, with pointer capture. */
export class BrowserInputSource implements InputSource {
  readonly onCaptureChanged = new Signal<CaptureMode>();
  private sink: InputSink | null = null;
  private listeners: AbortController | null = null;
  private mode: CaptureMode = 'none';
  private dragging = false;
  /** A button pressed in drag mode whose meaning is not yet known. */
  private pending: { button: number; travel: number; timer: number; held: boolean } | null = null;

  constructor(private readonly element: HTMLElement) {}

  get captureMode(): CaptureMode {
    return this.mode;
  }

  connect(sink: InputSink): void {
    this.disconnect();
    this.sink = sink;
    this.listeners = new AbortController();
    const { signal } = this.listeners;

    window.addEventListener('keydown', (event) => this.handleKeyDown(event), { signal });
    window.addEventListener('keyup', (event) => sink.codeUp(event.code), { signal });
    window.addEventListener('blur', () => this.releaseHeld(), { signal });
    this.element.addEventListener('mousedown', (event) => this.handleMouseDown(event), { signal });
    window.addEventListener('mouseup', (event) => this.handleMouseUp(event), { signal });
    window.addEventListener('mousemove', (event) => this.handleMouseMove(event), { signal });
    this.element.addEventListener('wheel', (event) => this.handleWheel(event), {
      signal,
      passive: false,
    });
    this.element.addEventListener(
      'contextmenu',
      (event) => {
        if (this.mode !== 'none') event.preventDefault();
      },
      { signal },
    );
    document.addEventListener('pointerlockchange', () => this.handleLockChange(), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.releaseHeld();
      },
      { signal },
    );
  }

  disconnect(): void {
    this.listeners?.abort();
    this.listeners = null;
    this.sink = null;
    this.mode = 'none';
    this.dragging = false;
    this.clearPending();
  }

  /**
   * Requests pointer lock, falling back to drag-to-look when it is refused.
   * Must be called from a user gesture. Embedded frames without the
   * `allow-pointer-lock` permission always use the fallback.
   */
  async requestCapture(): Promise<CaptureMode> {
    if (!this.sink) return 'none';
    const locked = await this.tryPointerLock();
    // The source may have been disconnected while the browser was deciding.
    if (!this.sink) {
      if (locked) document.exitPointerLock();
      return 'none';
    }
    this.setMode(locked ? 'locked' : 'drag');
    return this.mode;
  }

  releaseCapture(): void {
    if (document.pointerLockElement === this.element) document.exitPointerLock();
    this.setMode('none');
  }

  private async tryPointerLock(): Promise<boolean> {
    if (document.pointerLockElement === this.element) return true;
    if (typeof this.element.requestPointerLock !== 'function') return false;

    return new Promise((resolve) => {
      const settle = new AbortController();
      const finish = (locked: boolean): void => {
        settle.abort();
        clearTimeout(timer);
        resolve(locked);
      };
      const timer = setTimeout(
        () => finish(document.pointerLockElement === this.element),
        LOCK_TIMEOUT_MS,
      );
      const { signal } = settle;
      document.addEventListener(
        'pointerlockchange',
        () => finish(document.pointerLockElement === this.element),
        { signal },
      );
      document.addEventListener('pointerlockerror', () => finish(false), { signal });
      try {
        // Older browsers return undefined and report only through events.
        const request = this.element.requestPointerLock() as Promise<void> | undefined;
        request?.catch(() => finish(false));
      } catch {
        finish(false);
      }
    });
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.code === 'Escape' && this.mode === 'drag') {
      this.releaseCapture();
      return;
    }
    // Leave browser and OS shortcuts such as Ctrl+R alone.
    if (event.metaKey || (event.ctrlKey && !event.code.startsWith('Control'))) return;
    if (this.sink?.codeDown(event.code)) event.preventDefault();
  }

  private handleMouseDown(event: MouseEvent): void {
    if (this.mode === 'none') return;
    event.preventDefault();
    if (this.mode === 'locked') {
      this.sink?.codeDown(`Mouse${event.button}`);
      return;
    }
    // Dragging looks around, so report the button only once it is clearly a click or a hold.
    this.dragging = true;
    this.clearPending();
    const pending = { button: event.button, travel: 0, held: false, timer: 0 };
    pending.timer = window.setTimeout(() => {
      if (pending.travel > DRAG_SLOP) return;
      pending.held = true;
      this.sink?.codeDown(`Mouse${pending.button}`);
    }, DRAG_HOLD_MS);
    this.pending = pending;
  }

  private handleMouseUp(event: MouseEvent): void {
    this.dragging = false;
    const code = `Mouse${event.button}`;
    const pending = this.pending;
    if (pending?.button === event.button) {
      if (!pending.held && pending.travel <= DRAG_SLOP) this.sink?.codeDown(code);
      this.clearPending();
    }
    this.sink?.codeUp(code);
  }

  private handleMouseMove(event: MouseEvent): void {
    if (this.pending) this.pending.travel += Math.abs(event.movementX) + Math.abs(event.movementY);
    if (this.mode === 'locked' || (this.mode === 'drag' && this.dragging)) {
      this.sink?.look(event.movementX, event.movementY);
    }
  }

  /** Each wheel notch is reported as a tap of "WheelUp" or "WheelDown". */
  private handleWheel(event: WheelEvent): void {
    if (this.mode === 'none' || event.deltaY === 0) return;
    const code = event.deltaY < 0 ? 'WheelUp' : 'WheelDown';
    this.sink?.codeDown(code);
    this.sink?.codeUp(code);
    event.preventDefault();
  }

  private clearPending(): void {
    if (this.pending) window.clearTimeout(this.pending.timer);
    this.pending = null;
  }

  private handleLockChange(): void {
    if (this.mode === 'locked' && document.pointerLockElement !== this.element) {
      this.setMode('none');
    }
  }

  private releaseHeld(): void {
    this.dragging = false;
    this.clearPending();
    this.sink?.releaseAll();
  }

  private setMode(mode: CaptureMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.dragging = false;
    this.clearPending();
    this.onCaptureChanged.emit(mode);
  }
}
