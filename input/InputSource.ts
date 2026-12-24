import type { Signal } from '../core/Signal';

/**
 * Physical control identifier: a KeyboardEvent.code ("KeyW", "Space"),
 * "Mouse0".."Mouse4", "WheelUp" or "WheelDown". Codes describe key positions, so bindings are unaffected
 * by keyboard layout.
 */
export type InputCode = string;

/** Receives raw events from a device. Returning true marks an event as consumed. */
export interface InputSink {
  codeDown(code: InputCode): boolean;
  codeUp(code: InputCode): boolean;
  /** Relative pointer movement, in device counts. */
  look(deltaX: number, deltaY: number): void;
  /** All held controls must be treated as released, e.g. after losing focus. */
  releaseAll(): void;
}

/**
 * How the pointer is currently captured for aiming.
 * - `locked`: hidden and unbounded through the Pointer Lock API.
 * - `drag`: fallback for contexts that refuse pointer lock; hold a button to look.
 */
export type CaptureMode = 'none' | 'locked' | 'drag';

/** A device layer. Implement this to add gamepads, touch, replays or test input. */
export interface InputSource {
  readonly captureMode: CaptureMode;
  readonly onCaptureChanged: Signal<CaptureMode>;
  connect(sink: InputSink): void;
  disconnect(): void;
  requestCapture(): Promise<CaptureMode>;
  releaseCapture(): void;
}
